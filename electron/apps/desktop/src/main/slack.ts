import { mkdir, readFile, rm } from 'node:fs/promises';
import { basename, join } from 'node:path';
import {
	dotenvToken,
	slackAllowed,
	slackSignal,
	type SlackSignal,
	type SlackPost,
	isAppToken,
	isBotToken,
	isRecord,
	isUserToken,
	missingUserScopes,
	missingSlackScopes,
	brigadirBotId,
	slackButtons,
	slackMention,
	slackNoticeButtons,
	slackNoticeEvent,
	slackPermalinkTarget,
	slackText,
	slackThreadReplyOf,
	type BotSlack,
	type SlackAccount,
	type SlackBotState,
	type SlackListen,
	type SlackNotice,
	type SlackSettings,
	type SlackState,
	type SlackTokenSource,
	type TaskKey,
	type CIFinished,
	type CIRunDetail,
	slackMessageOf,
} from '@brigadir/core';
import { atomicJson, readDocument, safePath } from '@brigadir/persistence';
import type { KeyVault } from '@brigadir/remote';
import { SlackAnswers } from './slack-answers';
import { SlackInbox, type SlackInboxDeps } from './slack-inbox';
import { SlackMentions, type SlackBrigadir } from './slack-mentions';
import { SlackConflict, type SlackApps } from './slack-apps';
import { SlackSocket, socketAppId, type SocketFactory } from './slack-socket';
import { SlackWatches, type SlackWatching } from './slack-watches';
import { SlackDmWaits } from './slack-dm-waits';

/** A project whose `.env.local` / `.env` may hold `SLACK_CI_BOT_TOKEN`, as watch-ci reads it. */
export type SlackProject = { id: string; name: string; path: string };
export type SlackDeps = {
	apps?: SlackApps;
	own?: { id: string; identity(): BotSlack };
	dataRoot(): Promise<string>;
	vault(): KeyVault;
	env: Record<string, string | undefined>;
	projects(): Promise<SlackProject[]>;
	settings(): SlackSettings;
	enabled(): boolean;
	changed(state: SlackState): void;
	/** A message Slack refused for a reason other than the token (a channel the bot is not in) — the center shows it. */
	refused(error: string): void;
	fetch?: typeof fetch;
	retryMs?: number;
	/** spec/notifications-slack-notes-and-schedules#slack: what the `@bot` mentions do in Brigadir; without it the app never listens. */
	brigadir?: SlackBrigadir;
	/** spec/notifications-slack-notes-and-schedules#slack «watch and tell me here»: the PR, CI and task reads of a watch; without it no watches. */
	watching?: SlackWatching;
	watchEngine?(): Promise<import('./bot-triggers').TriggerEngine>;
	trigger?(signal: SlackSignal): boolean | Promise<boolean>;
	watchPollMs?: number;
	/** spec/notifications-slack-notes-and-schedules#slack-dm-wait: tests — the pass over the waits, how long a reply is held, the clock. */
	dmWaitPollMs?: number;
	dmHoldMs?: number;
	now?(): number;
	/** spec/notifications-slack-notes-and-schedules#slack-working: how often the working line is set again (tests shorten it). */
	workingEveryMs?: number;
	/** Socket Mode's WebSocket; the global one of Electron's main by default, a fake in tests. */
	socket?: SocketFactory;
	backoff?: (attempt: number) => number;
	/**
	 * spec/todo-and-slack-inbox#slack-inbox: the Slack section — what it needs beyond Slack itself (the agent, the projects, Todo); without it
	 * there is no section and the user token is never read.
	 */
	inbox?: Omit<
		SlackInboxDeps,
		'dataRoot' | 'api' | 'account' | 'botUser' | 'countHere' | 'channelProject' | 'channelName'
	>;
};
type Token = { value: string; source: SlackTokenSource; file: string | null };
type Thread = { channel: string; ts: string };
type Pending = { notice: SlackNotice; projectId: string | null };
/** Slack's errors that mean the token itself is gone; any other error drops only that message. */
const tokenErrors = new Set([
	'invalid_auth',
	'not_authed',
	'token_revoked',
	'token_expired',
	'account_inactive',
	'missing_scope',
]);
const appTokenId = (token: string) => /^xapp-\d+-(A[A-Z0-9]+)-/.exec(token)?.[1];
const queueLimit = 50,
	threadLimit = 500,
	retryMs = 30_000;
/** The app token's own refusals: Socket Mode waits for a new one. */
const appTokenErrors = new Set([
	'invalid_auth',
	'not_authed',
	'token_revoked',
	'token_expired',
	'account_inactive',
	'missing_scope',
	'not_allowed_token_type',
	'invalid_token_type',
]);
export class SlackError extends Error {
	constructor(
		readonly code: string,
		readonly network = false
	) {
		super(code);
	}
}

/**
 * spec/notifications-slack-notes-and-schedules#slack: the person's CI bot posts the app's events. One task — one thread (the first event a message, the rest
 * replies, kept in `slack/threads.json`); offline messages wait in memory, at most 50, and are not resent after a restart.
 * The token is read in main only — sealed in `slack/token.json` by the OS key store, else `SLACK_CI_BOT_TOKEN`, else a
 * project's `.env.local` / `.env`; it never reaches the renderer, a log or an agent.
 */
export class Slack {
	// spec/bots#lifecycle: the personal inbox shares this socket. Only the bot stops listening.
	private closed = false;
	private threadWrite: Promise<void> = Promise.resolve();
	private identified: { token: string; appId: string } | null = null;
	private userTeamId = '';
	private get id() {
		return this.deps.own?.id ?? brigadirBotId;
	}
	ownerFor(teamId: string) {
		return teamId && this.userTeamId === teamId && this.user
			? this.user.id
			: teamId && this.teamId === teamId
				? this.deps.settings().memberId
				: '';
	}
	async verifyMember(member: string, teamId: string) {
		const { user } = await this.call('users.info', { user: member }, { form: true });
		if (
			!isRecord(user) ||
			user.id !== member ||
			user.is_bot ||
			user.deleted ||
			user.team_id !== teamId
		)
			throw new SlackError('user_not_found');
	}
	async testMessage(member: string, text: string) {
		await this.call('chat.postMessage', { channel: member, text });
	}
	private listeningBot = new AbortController();
	setBotPaused(paused: boolean) {
		if (paused) this.listeningBot.abort();
		else if (this.listeningBot.signal.aborted) this.listeningBot = new AbortController();
	}
	private token: Token | null = null;
	private current: SlackBotState = { state: 'off' };
	private listening: SlackListen = { state: 'off' };
	private queue: Pending[] = [];
	private threads = new Map<string, Thread>();
	/** A `Where` channel typed by name → its ID, learned from `chat.postMessage` and `conversations.info`. */
	private channels = new Map<string, string>();
	private channelNames = new Map<string, string | null>();
	private loaded: Promise<void>;
	private sending: Promise<void> = Promise.resolve();
	private timer: ReturnType<typeof setTimeout> | null = null;
	private botUser: string | null = null;
	/** The workspace of the last `auth.test` (`team_id`): a wait for a DM's reply is run only in the one it was made in. */
	private teamId: string | null = null;
	/** The bot token `auth.test` answered `botUser` and `teamId` for: with another token in use they say nothing yet. */
	private confirmedToken: string | null = null;
	/** spec/notifications-slack-notes-and-schedules#slack-agent-post: the bot's name as Slack shows it (display name), else its username. */
	private botName: string | null = null;
	/** The name last written to `slack-bot.json`; `undefined` — not written in this run. */
	private published: string | null | undefined = undefined;
	private appToken: string | null | undefined = undefined;
	private readonly socket: SlackSocket;
	private readonly mentions: SlackMentions | null;
	private readonly answers: SlackAnswers | null;
	private readonly watches: SlackWatches | null;
	/** spec/notifications-slack-notes-and-schedules#slack-dm-wait: the direct messages the bot waits a reply for. */
	private readonly dmWaits: SlackDmWaits | null;
	/** spec/todo-and-slack-inbox#slack-inbox-source: the person's own token and who it is; never leaves main. */
	private user: { token: string; id: string; name: string; team: string } | null = null;
	private account: SlackAccount = { state: 'off' };
	/** The bot's DM channels with people (learned from its own posts): a message there is for the bot, not a DM of the person. */
	private botDms = new Set<string>();
	readonly inbox: SlackInbox | null;
	constructor(private readonly deps: SlackDeps) {
		this.loaded = this.loadThreads();
		this.inbox = deps.inbox
			? new SlackInbox({
					...deps.inbox,
					dataRoot: () => deps.dataRoot(),
					api: (method, body) => this.call(method, body, { form: true, user: true }),
					account: () =>
						this.user && this.deps.enabled()
							? {
									user: this.user.id,
									team: this.user.team,
									// spec/todo-and-slack-inbox#slack-inbox-reply: the reply field needs `chat:write`.
									reply: !(
										this.account.state === 'on' && this.account.missing.includes('chat:write')
									),
								}
							: null,
					botUser: () => this.botUser,
					countHere: () => this.deps.settings().countHere,
					channelProject: (channel) => this.channelProject(channel),
					channelName: (channel) => this.channelName(channel),
				})
			: null;
		this.watches =
			deps.brigadir && deps.watching && deps.watchEngine
				? new SlackWatches({
						...deps.watching,
						engine: deps.watchEngine,
						bot: deps.own?.id ?? brigadirBotId,
						post: (thread, text) =>
							this.call('chat.postMessage', {
								channel: thread.channel,
								thread_ts: thread.ts,
								text,
								unfurl_links: false,
								unfurl_media: false,
							}),
						ready: () =>
							this.deps.enabled() &&
							!!this.token &&
							this.current.state !== 'off' &&
							this.current.state !== 'token',
						...(deps.watchPollMs ? { pollMs: deps.watchPollMs } : {}),
					})
				: null;
		const watches = this.watches;
		this.dmWaits = deps.brigadir
			? new SlackDmWaits({
					file: (write) => this.file('dm-waits.json', write),
					api: (method, body) => this.call(method, body),
					helper: (prompt, limit) => deps.brigadir!.helper(prompt, limit),
					// Known only for the token `auth.test` confirmed: a replaced token says nothing until Slack answers for it.
					identity: () =>
						this.token && this.token.value === this.confirmedToken && this.botUser && this.teamId
							? { by: this.deps.settings().memberId, bot: this.botUser, team: this.teamId }
							: null,
					ours: (payload) => isRecord(payload.event) && this.botDm(payload, payload.event),
					pass: (payload) => void this.route('events_api', payload),
					told: (channel, ts, lines) => deps.brigadir!.actionResults?.(channel, ts, lines),
					ready: () =>
						this.deps.enabled() &&
						!!this.token &&
						this.current.state !== 'off' &&
						this.current.state !== 'token',
					...(deps.dmWaitPollMs ? { pollMs: deps.dmWaitPollMs } : {}),
					...(deps.dmHoldMs ? { holdMs: deps.dmHoldMs } : {}),
					...(deps.now ? { now: deps.now } : {}),
				})
			: null;
		const dmWaits = this.dmWaits;
		this.socket = new SlackSocket({
			open: async () => {
				const value = await this.call('apps.connections.open', {}, { app: true, form: true });
				if (typeof value.url !== 'string' || !value.url.startsWith('wss://'))
					throw new SlackError('bad_response', true);
				return value.url;
			},
			socket: deps.socket ?? ((url) => new WebSocket(url) as unknown as ReturnType<SocketFactory>),
			envelope: (envelope) => void this.envelope(envelope.type, envelope.payload),
			changed: (state) =>
				this.setListen(
					state === 'connecting'
						? { state: 'connecting' }
						: state === 'on'
							? { state: 'on' }
							: state === 'down'
								? { state: 'down' }
								: { state: 'token', error: state.token }
				),
			isTokenError: (error) => error instanceof SlackError && appTokenErrors.has(error.code),
			...(deps.backoff ? { backoff: deps.backoff } : {}),
		});
		this.mentions = deps.brigadir
			? new SlackMentions({
					...deps.brigadir,
					canCustomize: () => !this.missingCustomize(),
					botSignal: () => this.listeningBot.signal,
					api: (method, body, form) => this.call(method, body, { form: !!form }),
					settings: () => this.deps.settings(),
					projects: async () =>
						(await this.deps.projects()).map(({ id, name, path }) => ({
							id,
							name,
							folder: basename(path),
						})),
					botUser: () => this.botUser,
					channelProject: (channel) => this.channelProject(channel),
					channelName: (channel) => this.channelName(channel),
					taskOfThread: (channel, ts) => this.taskOfThread(channel, ts),
					threadStarted: (task, thread) => this.threadStarted(task, thread),
					...(deps.workingEveryMs ? { workingEveryMs: deps.workingEveryMs } : {}),
					...(dmWaits
						? {
								dmSending: (to: string) => dmWaits.sending(to),
								dmTaken: (channel: string, ts: string) => dmWaits.taken(channel, ts),
								dmLoaded: () => dmWaits.loaded,
							}
						: {}),
					...(watches
						? {
								watch: (inputs) => watches.add(inputs),
								unwatch: (channel, ts) => watches.cancel(channel, ts),
								watchNow: () => void watches.poll().catch(() => {}),
							}
						: {}),
				})
			: null;
		this.answers = deps.brigadir
			? new SlackAnswers({
					sendToTask: (task, text) => deps.brigadir!.sendToTask(task, text),
					answer: (answer) => deps.brigadir!.answer(answer),
					api: (method, body) => this.call(method, body),
					settings: () => this.deps.settings(),
					botUser: () => this.botUser,
					taskOfThread: (channel, ts) => this.taskOfThread(channel, ts),
				})
			: null;
	}
	canPostHandoff() {
		return this.mentionsOn() && !this.closed;
	}
	async jointReply(...args: Parameters<SlackMentions['jointReply']>) {
		if (!this.mentionsOn() || !this.mentions) throw Error('Slack unavailable');
		await this.mentions.jointReply(...args);
	}
	async stoppedJoint(...args: Parameters<SlackMentions['stoppedJoint']>) {
		if (!this.canPostHandoff() || !this.mentions) throw Error('Slack unavailable');
		await this.mentions.stoppedJoint(...args);
	}
	async stoppedHandoff(...args: Parameters<SlackMentions['stoppedHandoff']>) {
		if (this.mentionsOn()) await this.mentions?.stoppedHandoff(...args);
	}
	private customizeAccessMissing = false;
	missingCustomize() {
		return this.customizeAccessMissing;
	}
	threadLink(channel: string, ts: string) {
		return this.teamId
			? 'https://app.slack.com/client/' + this.teamId + '/' + channel + '/' + ts
			: null;
	}
	private reactionAccessMissing = false;
	missingReactions() {
		return this.reactionAccessMissing;
	}
	async triggerDirectory(): Promise<import('@brigadir/core').SlackDirectory> {
		const account = this.triggerAccount();
		if (!account) throw Error('Slack unavailable');
		const list = async (people: boolean) => {
			const result: { value: string; label: string }[] = [];
			let cursor = '';
			do {
				const data = await this.call(
					people ? 'users.list' : 'conversations.list',
					{
						limit: 500,
						cursor,
						...(people ? {} : { types: 'public_channel,private_channel', exclude_archived: true }),
					},
					{ form: true }
				);
				const rows = people ? data.members : data.channels;
				if (!Array.isArray(rows)) break;
				for (const row of rows) {
					if (
						!isRecord(row) ||
						typeof row.id !== 'string' ||
						typeof row.name !== 'string' ||
						row.deleted ||
						row.is_bot ||
						row.is_archived
					)
						continue;
					const display = isRecord(row.profile) && row.profile.display_name;
					result.push({
						value: row.id,
						label:
							(people ? '@' : '#') + (typeof display === 'string' && display ? display : row.name),
					});
				}
				cursor =
					isRecord(data.response_metadata) && typeof data.response_metadata.next_cursor === 'string'
						? data.response_metadata.next_cursor
						: '';
			} while (cursor && account === this.triggerAccount());
			return result.sort((a, b) => a.label.localeCompare(b.label));
		};
		const [channels, people, emoji] = await Promise.all([
			list(false),
			list(true),
			this.call('emoji.list', {})
				.then((d) => (isRecord(d.emoji) ? Object.keys(d.emoji) : []))
				.catch(() => []),
		]);
		if (account !== this.triggerAccount()) throw Error('Connection changed');
		return { channels, people, emoji };
	}
	triggerListening() {
		return this.mentionsOn() && this.listening.state === 'on' && !this.listeningBot.signal.aborted;
	}
	triggerAccount() {
		return !this.closed &&
			this.deps.enabled() &&
			this.current.state === 'on' &&
			this.teamId &&
			this.botUser
			? this.teamId + '/' + this.botUser
			: undefined;
	}
	async triggerPost(post: SlackPost) {
		const channel = post.channel.startsWith('#')
			? await this.channelId(post.channel.slice(1))
			: post.channel;
		if (!channel) throw new SlackError('channel_not_found');
		if (this.triggerAccount() !== post.account) throw Error('Connection unavailable');
		const sent = await this.call('chat.postMessage', {
			channel,
			text: post.text,
			...(post.thread ? { thread_ts: post.thread } : {}),
			unfurl_links: false,
			unfurl_media: false,
		});
		const target = typeof sent.channel === 'string' ? sent.channel : channel;
		const ts = typeof sent.ts === 'string' ? sent.ts : post.thread;
		const link = await this.call(
			'chat.getPermalink',
			{ channel: target, message_ts: ts },
			{ form: true }
		).catch(() => null);
		return typeof link?.permalink === 'string' &&
			/^https:\/\/(?:[\w-]+\.)*slack\.com\//i.test(link.permalink)
			? link.permalink
			: 'https://app.slack.com/client/' + this.teamId + '/' + target + '/' + (ts ?? '');
	}
	/** spec/bots#undo: a bot may delete only its own message; Slack refuses anything else. */
	async triggerUnpost(post: SlackPost, link: string) {
		if (this.triggerAccount() !== post.account) throw Error('Connection unavailable');
		const at = slackMessageOf(link);
		if (!at) throw Error('Unknown message');
		await this.call('chat.delete', at);
	}
	state(): SlackState {
		return {
			...this.current,
			listen: this.listening,
			appToken: !!this.appToken,
			account: this.account,
		};
	}
	/** `<dataRoot>/slack/<name>`, the folder made on first write; a symlink on the way is refused. */
	private async file(name: string, write = false) {
		const root = await this.deps.dataRoot();
		if (write) await mkdir(join(root, 'slack'), { recursive: true, mode: 0o700 });
		return safePath(root, 'slack', name);
	}
	private async loadThreads() {
		try {
			const value = await readDocument(await this.file('threads.json'));
			if (isRecord(value) && isRecord(value.channels))
				for (const [name, id] of Object.entries(value.channels))
					if (typeof id === 'string') this.channels.set(name, id);
			if (isRecord(value) && isRecord(value.threads))
				for (const [key, thread] of Object.entries(value.threads))
					if (
						isRecord(thread) &&
						typeof thread.channel === 'string' &&
						typeof thread.ts === 'string'
					)
						this.threads.set(key, { channel: thread.channel, ts: thread.ts });
		} catch {
			// No file yet or not ours — threads start again.
		}
	}
	private async saveThreads() {
		if (this.closed) return;
		const entries = [...this.threads].slice(-threadLimit);
		this.threads = new Map(entries);
		await atomicJson(await this.file('threads.json', true), {
			schemaVersion: 1,
			threads: Object.fromEntries(entries),
			channels: Object.fromEntries([...this.channels].slice(-100)),
		});
	}
	private set(state: SlackBotState) {
		this.current = state;
		this.deps.changed(this.state());
	}
	private setListen(state: SlackListen) {
		this.listening = state;
		this.deps.changed(this.state());
	}
	private async sealed(
		name = 'token.json',
		valid: (token: string) => boolean = isBotToken
	): Promise<string | null> {
		try {
			const value = await readDocument(await this.file(name));
			if (!isRecord(value) || typeof value.sealed !== 'string') return null;
			if (this.deps.own) {
				const identity = this.deps.own.identity();
				if (
					!identity.appId ||
					!identity.teamId ||
					value.appId !== identity.appId ||
					!['app', 'member', 'done'].includes(identity.step ?? '')
				)
					return null;
				if (name === 'app-token.json' && identity.step !== 'member' && identity.step !== 'done')
					return null;
			}
			const token = this.deps.vault().open(Buffer.from(value.sealed, 'base64'));
			return valid(token) ? token : null;
		} catch {
			return null;
		}
	}
	private async findToken(): Promise<Token | null> {
		const sealed = await this.sealed();
		if (sealed) return { value: sealed, source: 'keychain', file: null };
		if (this.deps.own) return null;
		const env = this.deps.env.SLACK_CI_BOT_TOKEN?.trim();
		if (env && isBotToken(env)) return { value: env, source: 'env', file: null };
		for (const project of await this.deps.projects().catch(() => []))
			for (const name of ['.env.local', '.env']) {
				const text = await readFile(join(project.path, name), 'utf8').catch(() => null),
					value = text && dotenvToken(text);
				if (value) return { value, source: 'file', file: `${project.name}/${name}` };
			}
		return null;
	}
	/** Reads the token again and asks Slack who it is; the module turned off forgets the token. */
	async refresh(verified?: { token: string; appId: string | null }): Promise<SlackState> {
		await this.refreshUser();
		if (!this.deps.enabled()) {
			this.token = null;
			this.identified = null;
			this.queue = [];
			this.set({ state: 'off' });
			await this.publishName(null);
			await this.listen();
			return this.state();
		}
		this.reactionAccessMissing = false;
		this.customizeAccessMissing = false;
		this.token = await this.findToken();
		if (!this.token) {
			this.identified = null;
			if (this.deps.own?.identity().appId) {
				this.set({ state: 'token', source: 'keychain', file: null, error: 'not_authed' });
				await this.listen();
				return this.state();
			}
			this.teamId = null;
			if (!this.deps.own) this.deps.apps?.release(this.id, 'bot');
			this.set({ state: 'off' });
			await this.publishName(null);
			await this.listen();
			return this.state();
		}
		const { source, file, value } = this.token;
		this.set({ state: 'checking', source, file });
		try {
			// The answer belongs to the token it was asked with: one that comes after the token changed says nothing.
			const checked = value,
				auth = await this.call('auth.test', {}, { token: checked });
			if (this.closed || this.token?.value !== checked) return this.state();
			const team = typeof auth.team_id === 'string' ? auth.team_id : '';
			const expected = this.deps.own?.identity();
			if (expected?.teamId && expected.teamId !== team) throw new SlackError('invalid_auth');
			if (this.deps.apps) {
				const appId =
					verified?.token === checked ? verified.appId : await this.identify(auth, checked);
				if (this.closed || this.token?.value !== checked) return this.state();
				if (expected?.appId && appId !== expected.appId) throw new SlackError('invalid_auth');
				if (appId) {
					this.deps.apps.reserve(this.id, 'bot', appId);
					this.identified = { token: checked, appId };
				} else if (!this.deps.own) {
					this.identified = null;
					this.deps.apps.release(this.id, 'bot');
				}
			}
			this.botUser = typeof auth.user_id === 'string' ? auth.user_id : null;
			this.teamId = typeof auth.team_id === 'string' ? auth.team_id : null;
			this.confirmedToken = checked;
			this.botName = null;
			this.set({
				state: 'on',
				source,
				file,
				bot: typeof auth.user === 'string' ? auth.user : 'bot',
				team: typeof auth.team === 'string' ? auth.team : '',
			});
			this.flush();
			await this.publishName(await this.shownName());
		} catch (error) {
			this.fail(error);
		}
		await this.listen();
		return this.state();
	}
	/**
	 * spec/notifications-slack-notes-and-schedules#slack: Socket Mode runs while the module, the `Create tasks from Slack` switch, the bot token and the App-Level
	 * Token are all there; anything missing stops it. Called after every change of these.
	 */
	async listen(): Promise<SlackState> {
		if (this.closed) return this.state();
		if (this.appToken === undefined)
			this.appToken = await this.sealed('app-token.json', isAppToken);
		if (this.closed) return this.state();
		const appId = this.appToken && appTokenId(this.appToken);
		if (this.deps.own && appId && appId !== this.deps.own.identity().appId) this.appToken = null;
		if (this.appToken && appId && this.deps.apps) {
			try {
				this.deps.apps.reserve(this.id, 'app', appId);
			} catch {
				this.socket.stop();
				this.setListen({ state: 'token', error: 'invalid_auth' });
				return this.state();
			}
		}
		// spec/todo-and-slack-inbox#slack-inbox-source: the Slack section's user events come over the same connection.
		const wanted = this.mentionsOn() || (!!this.inbox && this.deps.enabled() && !!this.user);
		if (!wanted) {
			this.socket.stop();
			if (this.listening.state !== 'off') this.setListen({ state: 'off' });
			return this.state();
		}
		if (!this.appToken) {
			this.socket.stop();
			if (this.listening.state !== 'no-token') this.setListen({ state: 'no-token' });
			return this.state();
		}
		// A refused app token waits for a new one instead of asking Slack again on every settings change.
		if (!this.socket.active && this.listening.state !== 'token') this.socket.start();
		return this.state();
	}
	private mentionsOn() {
		return (
			!!this.mentions &&
			(!this.deps.own || this.current.state === 'on') &&
			this.deps.enabled() &&
			this.deps.settings().mentions.on &&
			!!this.token &&
			this.current.state !== 'token'
		);
	}
	/** spec/todo-and-slack-inbox#slack-inbox-source: the sealed user token, asked who it is; the module off forgets it. */
	private async refreshUser() {
		if (!this.inbox) return;
		const before = this.user?.token ?? null;
		if (!this.deps.enabled()) {
			this.user = null;
			this.account = { state: 'off' };
		} else {
			const token = await this.sealed('user-token.json', isUserToken);
			if (!token) {
				this.user = null;
				this.account = { state: 'off' };
			} else
				try {
					await this.checkUser(token);
				} catch (error) {
					const code = error instanceof SlackError ? error.code : 'error';
					if (error instanceof SlackError && error.network) {
						// Slack is unreachable: the same token keeps who it was; a new one waits for the next check.
						if (this.user?.token !== token) {
							this.user = null;
							this.account = { state: 'checking' };
						}
					} else {
						this.user = null;
						this.account = { state: 'token', error: code };
					}
				}
		}
		this.deps.changed(this.state());
		if ((this.user?.token ?? null) !== before) this.inbox.accountChanged();
	}
	/** `auth.test` with the person's token: who it is, and the user scopes Slack did not grant. */
	private async checkUser(token: string) {
		let response: Response;
		try {
			response = await (this.deps.fetch ?? fetch)('https://slack.com/api/auth.test', {
				method: 'POST',
				headers: {
					authorization: `Bearer ${token}`,
					'content-type': 'application/x-www-form-urlencoded',
				},
				body: '',
				signal: AbortSignal.timeout(15_000),
			});
		} catch {
			throw new SlackError('unreachable', true);
		}
		const auth: unknown = await response.json().catch(() => null);

		if (!isRecord(auth)) throw new SlackError('bad_response', true);
		if (auth.ok !== true)
			throw new SlackError(typeof auth.error === 'string' ? auth.error : 'error');
		if (typeof auth.user_id !== 'string') throw new SlackError('bad_response', true);
		this.userTeamId = typeof auth.team_id === 'string' ? auth.team_id : '';
		this.user = {
			token,
			id: auth.user_id,
			name: typeof auth.user === 'string' ? auth.user : auth.user_id,
			team: typeof auth.team === 'string' ? auth.team : '',
		};
		this.account = {
			state: 'on',
			user: this.user.name,
			team: this.user.team,
			missing: missingUserScopes(response.headers.get('x-oauth-scopes')),
		};
		return this.account;
	}
	/**
	 * spec/todo-and-slack-inbox#slack-inbox-source: `Connect` of `Your account` and the Brigadir chat's `slackUserToken` card — sealed in
	 * `slack/user-token.json` only after `auth.test` accepted it.
	 */
	async connectUser(value: string): Promise<SlackState> {
		const token = value.trim();
		if (!isUserToken(token)) throw new Error('This is not a user token (xoxp-…).');
		if (!this.inbox) throw new Error('The Slack section is not available.');
		const before = this.user?.token ?? null;
		this.account = { state: 'checking' };
		this.deps.changed(this.state());
		try {
			await this.checkUser(token);
		} catch (error) {
			if (before) await this.refreshUser();
			else this.account = { state: 'off' };
			this.deps.changed(this.state());
			throw error;
		}
		await atomicJson(await this.file('user-token.json', true), {
			schemaVersion: 1,
			sealed: this.deps.vault().seal(token).toString('base64'),
		});
		this.deps.changed(this.state());
		this.inbox.accountChanged();
		return this.listen();
	}
	/** `Disconnect` of `Your account`: the sealed user token is deleted; the section's files stay. */
	async disconnectUser(): Promise<SlackState> {
		await rm(await this.file('user-token.json'), { force: true });
		this.user = null;
		this.account = { state: 'off' };
		this.deps.changed(this.state());
		this.inbox?.accountChanged();
		return this.listen();
	}
	/** The App-Level Token (`xapp-…`): sealed only after `apps.connections.open` accepted it; never shown again. */
	async setAppToken(value: string, commit?: () => Promise<void>): Promise<SlackState> {
		const token = value.trim();
		if (!isAppToken(token))
			throw this.deps.own
				? new SlackError('invalid_auth')
				: new Error('This is not an app-level token (xapp-…).');
		const hint = appTokenId(token);
		if (this.deps.own && hint && hint !== this.deps.own.identity().appId)
			throw new SlackError('app');
		if (hint) this.deps.apps?.check(this.id, hint);
		const opened = await this.call('apps.connections.open', {}, { app: true, form: true, token });
		let appId = hint;
		if (this.deps.apps && (this.deps.own || !hint)) {
			if (typeof opened.url !== 'string' || !opened.url.startsWith('wss://'))
				throw new SlackError('unreachable', true);
			const id = await socketAppId(
				this.deps.socket?.(opened.url) ??
					(new WebSocket(opened.url) as unknown as ReturnType<SocketFactory>),
				this.deps.own ? this.listeningBot.signal : AbortSignal.timeout(15000)
			);
			if (this.deps.own && id !== this.deps.own.identity().appId) throw new SlackError('app');
			this.deps.apps.check(this.id, id);
			appId = id;
		}
		await this.seal(token, appId, 'app', commit);
		this.appToken = token;
		this.socket.stop();
		this.listening = { state: 'connecting' };
		return this.listen();
	}
	/** Forgets the App-Level Token; the app stops listening. */
	async disconnectApp(): Promise<SlackState> {
		await rm(await this.file('app-token.json'), { force: true });
		this.appToken = null;
		this.deps.apps?.release(this.id, 'app');
		this.socket.stop();
		return this.listen();
	}
	/** spec/notifications-slack-notes-and-schedules#slack: a mention or a reply in a task's thread; a click on the mentions' buttons or on an answer's. */
	private envelope(type: 'events_api' | 'interactive', payload: Record<string, unknown>) {
		if (!this.socket.active) return;
		// An own app's socket carries only its own app and workspace.
		if (this.deps.own) {
			const { appId, teamId } = this.deps.own.identity();
			const team = isRecord(payload.team) ? payload.team.id : payload.team_id;
			if ((team && team !== teamId) || (payload.api_app_id && payload.api_app_id !== appId)) return;
		}
		// The waits are read first: until then a waited reply could not be told from any other message.
		const waits = this.dmWaits;
		if (waits && !waits.ready) {
			void waits.loaded.then(() => this.envelope(type, payload));
			return;
		}
		// spec/notifications-slack-notes-and-schedules#slack-dm-wait: a reply the bot waits for is taken before the Slack section or the agent reads it.
		if (
			type === 'events_api' &&
			isRecord(payload.event) &&
			payload.event.type === 'message' &&
			this.dmWaits?.claim(payload)
		)
			return;
		return this.route(type, payload);
	}
	private route(type: 'events_api' | 'interactive', payload: Record<string, unknown>) {
		if (!this.socket.active) return;
		const event = isRecord(payload.event) ? payload.event : null;
		// spec/todo-and-slack-inbox#slack-inbox-source: every message event also goes to the Slack section, which keeps only the person's mentions.
		if (type === 'events_api' && event?.type === 'message' && this.inbox && this.user)
			void this.inbox.event(payload).catch(() => {});
		if (!this.mentions || !this.answers || !this.mentionsOn()) return;
		if (this.listeningBot.signal.aborted) {
			console.debug('Brigadir paused, skipped Slack event', type, event?.type);
			return;
		}
		return (
			type === 'events_api'
				? this.dispatchEvent(payload, event)
				: this.answers.owns(payload)
					? this.answers.interactive(payload)
					: this.mentions.interactive(payload)
		).catch(() => {});
	}
	/**
	 * A message event: a reply in a task's thread goes to its agent. Slack sends no `app_mention` in the bot's DM — a new
	 * message there, or a reply in a DM thread that is not a task's, is a mention.
	 */
	private async dispatchEvent(
		payload: Record<string, unknown>,
		event: Record<string, unknown> | null
	) {
		const signal = this.listeningBot.signal;
		if (signal.aborted || this.closed) return;
		if (event?.type === 'message' || event?.type === 'app_mention') {
			if (this.mentions!.handoffReply(event)) return;
			const normalized =
				event.type === 'message' ? payload : { ...payload, event: { ...event, type: 'message' } };
			if ((await this.answers!.message(normalized)) || signal.aborted) return;
			const reply = slackThreadReplyOf(normalized, this.botUser);
			if (reply && this.mentions!.listens(reply.channel, reply.threadTs)) {
				await this.mentions!.event({ ...payload, event: { ...event, type: 'app_mention' } });
				return;
			}
		}
		const taskMention =
			event &&
			typeof event.channel === 'string' &&
			typeof event.thread_ts === 'string' &&
			this.taskOfThread(event.channel, event.thread_ts);
		if (!taskMention && this.deps.trigger && this.botDm(payload, event ?? {})) {
			const incoming = slackSignal(payload, this.botUser);
			if (
				incoming &&
				slackAllowed(this.deps.settings(), incoming.user) &&
				(await this.deps.trigger(incoming))
			)
				return;
		}
		if (signal.aborted || this.closed) return;
		if (event?.type === 'message') await this.message(payload, event);
		else await this.mentions!.event(payload);
	}
	private async message(payload: Record<string, unknown>, event: Record<string, unknown>) {
		if (event.channel_type !== 'im' || event.bot_id || typeof event.subtype === 'string') return;
		// With the Slack section's user events, a DM between the person and someone else arrives here too: only the bot's DM is a mention.
		if (!this.botDm(payload, event)) return;
		await this.mentions!.event({ ...payload, event: { ...event, type: 'app_mention' } });
	}
	/** A DM event is the bot's: Slack authorized it for the bot, or the channel is a DM the bot posted to; no authorizations — the bot's. */
	private botDm(payload: Record<string, unknown>, event: Record<string, unknown>): boolean {
		if (typeof event.channel === 'string' && this.botDms.has(event.channel)) return true;
		if (!Array.isArray(payload.authorizations)) return true;
		return payload.authorizations.some(
			(item) =>
				isRecord(item) &&
				(item.is_bot === true || (!!this.botUser && item.user_id === this.botUser))
		);
	}
	/** The project whose `Where` channel this is: typed as the ID, or a name the bot learned or Slack names. */
	private async channelProject(channel: string): Promise<string | null> {
		const routes = Object.entries(this.deps.settings().projects).filter(
			([, route]) => route.channel.trim() !== ''
		);
		const id = channel.toUpperCase(),
			bare = (value: string) => value.trim().replace(/^#/, '');
		for (const [project, route] of routes)
			if (
				bare(route.channel).toUpperCase() === id ||
				this.channels.get(bare(route.channel)) === channel
			)
				return project;
		const name = await this.channelName(channel);
		if (!name) return null;
		for (const [project, route] of routes)
			if (bare(route.channel).toLowerCase() === name.toLowerCase()) return project;
		return null;
	}
	/** `conversations.info` once per channel; without `channels:read` Slack refuses and the name stays unknown. */
	private async channelName(channel: string): Promise<string | null> {
		if (this.channelNames.has(channel)) return this.channelNames.get(channel) ?? null;
		let name: string | null = null;
		try {
			const value = await this.call('conversations.info', { channel }, { form: true });
			name =
				isRecord(value.channel) && typeof value.channel.name === 'string'
					? value.channel.name
					: null;
		} catch {
			name = null;
		}
		this.channelNames.set(channel, name);
		if (name) this.channels.set(name, channel);
		return name;
	}
	private taskOfThread(channel: string, ts: string): TaskKey | null {
		for (const [key, thread] of this.threads)
			if (thread.channel === channel && thread.ts === ts) {
				const [projectId = '', id = ''] = key.split('/');
				return { projectId, id };
			}
		return null;
	}
	private threadStarted(task: TaskKey, thread: Thread) {
		if (this.closed) return;
		const key = `${task.projectId}/${task.id}`;
		this.threads.delete(key);
		this.threads.set(key, thread);
		this.threadWrite = this.threadWrite.then(() => this.saveThreads()).catch(() => {});
	}
	/** `Connect` and `Replace token…`: the token is sealed only after Slack accepted it. */
	async setToken(value: string): Promise<SlackState> {
		const token = value.trim();
		if (!isBotToken(token))
			throw this.deps.own
				? new SlackError('invalid_auth')
				: new Error('This is not a bot token (xoxb-…).');
		const auth = await this.call('auth.test', {}, { token });
		const appId = this.deps.apps ? await this.identify(auth, token) : null;
		await this.seal(token, appId);
		return this.refresh({ token, appId });
	}
	/**
	 * spec/settings-modules-and-onboarding#slack-setup: a bot token from the Brigadir chat's secret card — sealed as `Connect` seals it, with the
	 * scopes Slack granted (`x-oauth-scopes`) and the app's id (`bots.info`, needs `users:read`) for the links to the app's pages.
	 */
	private async identify(auth: Record<string, unknown>, token: string) {
		if (this.identified?.token === token) return this.identified.appId;
		if (typeof auth.app_id === 'string') return auth.app_id;
		if (typeof auth.bot_id === 'string') {
			try {
				const info = await this.call('bots.info', { bot: auth.bot_id }, { form: true, token });
				if (isRecord(info.bot) && typeof info.bot.app_id === 'string') return info.bot.app_id;
			} catch (error) {
				if (this.deps.own) throw error;
			}
		}
		return null;
	}
	async connectBot(
		value: string,
		commit?: (info: { bot: string; team: string; teamId: string; appId: string }) => Promise<void>
	): Promise<{
		bot: string;
		team: string;
		scopes: string | null;
		appId: string | null;
		teamId: string;
	}> {
		const token = value.trim();
		if (!isBotToken(token))
			throw this.deps.own
				? new SlackError('invalid_auth')
				: new Error('This is not a bot token (xoxb-…).');
		let response: Response;
		try {
			response = await (this.deps.fetch ?? fetch)('https://slack.com/api/auth.test', {
				method: 'POST',
				headers: {
					authorization: `Bearer ${token}`,
					'content-type': 'application/json; charset=utf-8',
				},
				body: '{}',
				signal: AbortSignal.timeout(15_000),
			});
		} catch {
			throw new SlackError('unreachable', true);
		}
		const auth: unknown = await response.json().catch(() => null);
		if (response.status === 429 || response.status >= 500)
			throw new SlackError('unreachable', true);
		if (!isRecord(auth)) throw new SlackError('bad_response', true);
		if (auth.ok !== true)
			throw new SlackError(typeof auth.error === 'string' ? auth.error : 'error');
		const scopes = response.headers.get('x-oauth-scopes');
		const teamId = typeof auth.team_id === 'string' ? auth.team_id : '';
		const appId = await this.identify(auth, token);
		if (appId) this.deps.apps?.check(this.id, appId);
		if (this.deps.own) {
			if (
				!teamId ||
				!appId ||
				!/^A[A-Z0-9]+$/.test(appId) ||
				missingSlackScopes(scopes).some(
					(scope) => scope !== 'reactions:read' && scope !== 'chat:write.customize'
				)
			)
				throw new SlackError('missing_scope');
			const expected = this.deps.own.identity();
			if (expected.teamId && expected.teamId !== teamId) throw new SlackError('workspace');
			if (expected.appId && expected.appId !== appId) throw new SlackError('app');
		}
		if (this.closed) throw new SlackError('closed');
		await this.seal(
			token,
			appId,
			'bot',
			commit && appId
				? () =>
						commit({
							bot: typeof auth.user === 'string' ? auth.user : 'bot',
							team: typeof auth.team === 'string' ? auth.team : '',
							appId,
							teamId,
						})
				: undefined
		);
		if (!this.closed) await this.refresh({ token, appId });
		return {
			bot:
				this.deps.own && typeof auth.user === 'string'
					? auth.user
					: await this.shownName().catch(() => (typeof auth.user === 'string' ? auth.user : 'bot')),
			team: typeof auth.team === 'string' ? auth.team : '',
			scopes,
			teamId,
			appId,
		};
	}
	/** What the Brigadir chat's Slack setup has done: the tokens, the member ID and whether mentions are heard. */
	setupState() {
		return {
			bot: this.current.state === 'on',
			app: Boolean(this.appToken),
			memberId: Boolean(this.deps.settings().memberId),
			listening: this.listening.state === 'on',
			user: this.account.state === 'on',
		};
	}
	/** `Move to Keychain`: the token found in the environment or a file is sealed; the file is not changed. */
	async moveToKeychain(): Promise<SlackState> {
		if (this.token && this.token.source !== 'keychain') await this.seal(this.token.value);
		return this.refresh();
	}
	/** `Disconnect`: forgets the sealed token; one in the environment or a file still connects. */
	async disconnect(): Promise<SlackState> {
		await rm(await this.file('token.json'), { force: true });
		this.deps.apps?.release(this.id, 'bot');
		this.queue = [];
		return this.refresh();
	}
	private async seal(
		token: string,
		appId?: string | null,
		key: 'bot' | 'app' = 'bot',
		commit?: () => Promise<void>
	) {
		if (this.closed || (this.deps.own && !commit)) throw new SlackError('closed');
		const write = async () => {
			const path = await this.file(key === 'bot' ? 'token.json' : 'app-token.json', true);
			const previous = commit
				? await readDocument(path).catch((error: unknown) => {
						if (isRecord(error) && error.code === 'ENOENT') return null;
						throw error;
					})
				: null;
			await atomicJson(path, {
				schemaVersion: 1,
				...(this.deps.own ? { appId } : {}),
				sealed: this.deps.vault().seal(token).toString('base64'),
			});
			if (!commit) return;
			try {
				if (this.closed || !this.deps.enabled()) throw new SlackError('closed');
				if (appId) this.deps.apps?.check(this.id, appId);
				await commit();
			} catch (error) {
				if (previous) await atomicJson(path, previous);
				else await rm(path, { force: true });
				throw error;
			}
		};
		if (this.deps.apps && appId) await this.deps.apps.save(this.id, key, appId, write);
		else await write();
	}
	/** An app event: posted when its kind is on, to the project's channel or the person's DM. */
	post(notice: SlackNotice, projectId: string | null) {
		if (!this.deps.enabled() || !this.deps.settings().events[slackNoticeEvent(notice)]) return;
		if (this.current.state === 'off' || this.current.state === 'token') return;
		this.queue.push({ notice, projectId });
		if (this.queue.length > queueLimit) this.queue.splice(0, this.queue.length - queueLimit);
		this.flush();
	}
	private flush() {
		this.sending = this.sending.then(() => this.drain()).catch(() => {});
	}
	private async drain() {
		await this.loaded;
		while (this.queue.length && this.token && this.current.state !== 'token') {
			const next = this.queue[0]!;
			try {
				await this.send(next);
				this.queue.shift();
				if (this.current.state === 'down') await this.refresh();
			} catch (error) {
				if (error instanceof SlackError && !error.network && !tokenErrors.has(error.code)) {
					this.queue.shift();
					this.deps.refused(error.code);
					continue;
				}
				this.fail(error);
				return;
			}
		}
	}
	private fail(error: unknown) {
		if (this.closed || !this.token) return;
		const { source, file } = this.token;
		if (this.deps.own && error instanceof SlackConflict) error = new SlackError('invalid_auth');
		if (error instanceof SlackError && tokenErrors.has(error.code)) {
			this.queue = [];
			this.set({ state: 'token', source, file, error: error.code });
			return;
		}
		this.set({ state: 'down', source, file, waiting: this.queue.length });
		if (!this.timer) {
			this.timer = setTimeout(() => {
				this.timer = null;
				void this.refresh();
			}, this.deps.retryMs ?? retryMs);
			this.timer.unref?.();
		}
	}
	private async send({ notice, projectId }: Pending) {
		const settings = this.deps.settings(),
			route = projectId ? settings.projects[projectId] : undefined,
			channel = route?.channel.trim() || settings.memberId;
		if (!channel) throw new SlackError('no_member_id');
		const task =
				'task' in notice && notice.task ? `${notice.task.projectId}/${notice.task.id}` : null,
			thread = task ? this.threads.get(task) : undefined,
			// The thread lives where it began: a changed route starts a new one.
			reply = thread && (thread.channel === channel || !route?.channel) ? thread : undefined,
			text = slackText(notice, reply ? '' : slackMention(route?.mention ?? '')),
			// spec/notifications-slack-notes-and-schedules#slack: Needs you and a schedule's «Ask» carry their answers as buttons.
			buttons = slackNoticeButtons(notice);
		const sent = await this.call('chat.postMessage', {
			channel: reply?.channel ?? channel,
			...(buttons ? slackButtons(text, buttons) : { text }),
			unfurl_links: false,
			unfurl_media: false,
			...(reply
				? {
						thread_ts: reply.ts,
						...(notice.kind === 'prMerged' && route?.channel ? { reply_broadcast: true } : {}),
					}
				: {}),
		});
		const typed = route?.channel.trim().replace(/^#/, '');
		if (typed && typeof sent.channel === 'string' && typed !== sent.channel)
			this.channels.set(typed, sent.channel);
		if (!route?.channel.trim() && typeof sent.channel === 'string' && sent.channel.startsWith('D'))
			this.botDms.add(sent.channel);
		if (task && !reply && typeof sent.channel === 'string' && typeof sent.ts === 'string') {
			this.threads.delete(task);
			this.threads.set(task, { channel: sent.channel, ts: sent.ts });
			await this.saveThreads().catch(() => {});
		}
	}
	/**
	 * One Web API call: the bot token by default, the App-Level Token for `apps.connections.open`; `form` — the read
	 * methods (`conversations.*`, `chat.getPermalink`) take form fields, not JSON.
	 */
	private async call(
		method: string,
		body: Record<string, unknown>,
		options: { app?: boolean; form?: boolean; token?: string; user?: boolean } = {}
	): Promise<Record<string, unknown>> {
		if (this.closed) throw new SlackError('closed');
		const token =
			options.token ??
			(options.app ? this.appToken : options.user ? this.user?.token : this.token?.value);
		if (!token) throw new SlackError('not_authed');
		let response: Response;
		try {
			response = await (this.deps.fetch ?? fetch)(`https://slack.com/api/${method}`, {
				method: 'POST',
				headers: {
					authorization: `Bearer ${token}`,
					'content-type': options.form
						? 'application/x-www-form-urlencoded'
						: 'application/json; charset=utf-8',
				},
				body: options.form
					? new URLSearchParams(
							Object.entries(body).map(([key, value]) => [key, String(value)])
						).toString()
					: JSON.stringify(body),
				signal: AbortSignal.timeout(15_000),
			});
		} catch {
			throw new SlackError('unreachable', true);
		}
		if (response.status === 429 || response.status >= 500)
			throw new SlackError(`http_${response.status}`, true);
		const value: unknown = await response.json().catch(() => null);
		if (!isRecord(value)) throw new SlackError('bad_response', true);
		if (
			method === 'auth.test' &&
			// The bot's own token, also when asked for it by name: its scopes are the bot's.
			token === this.token?.value &&
			value.ok === true
		) {
			const scopes = response.headers?.get?.('x-oauth-scopes');
			this.customizeAccessMissing =
				scopes != null && missingSlackScopes(scopes).includes('chat:write.customize');
			this.reactionAccessMissing =
				scopes != null && missingSlackScopes(scopes).includes('reactions:read');
		}
		if (value.ok !== true) {
			const error = new SlackError(typeof value.error === 'string' ? value.error : 'error');
			if (
				this.deps.own &&
				!options.token &&
				!options.app &&
				method !== 'auth.test' &&
				tokenErrors.has(error.code) &&
				error.code !== 'missing_scope'
			) {
				this.fail(error);
				this.socket.stop();
			}
			throw error;
		}
		return value;
	}
	/**
	 * spec/notifications-slack-notes-and-schedules#slack-agent-post: where an agent's `slack_post` goes and as whom — checked before the
	 * person is asked. A channel by ID as is, by name through the learned map or `conversations.list`; none — the task's thread.
	 */
	async agentTarget(
		task: TaskKey,
		input: { channel?: string | undefined; thread?: string | undefined; origin?: Thread }
	): Promise<{ bot: string; label: string; channel: string; threadTs: string | null }> {
		if (!this.deps.enabled()) throw new Error('Slack is off in Settings.');
		if (!this.token || this.current.state === 'off') await this.refresh();
		if (!this.token || this.current.state === 'off')
			throw new Error('Brigadir has no Slack bot token.');
		if (this.current.state === 'token')
			throw new Error(
				'The Slack bot token is no longer valid. The person replaces it in Settings.'
			);
		await this.loaded;
		const bot = await this.shownName(),
			link = slackPermalinkTarget(input.thread ?? ''),
			threadTs = link?.ts ?? (input.thread?.trim() || null);
		if (threadTs && !/^\d{9,}\.\d{1,9}$/.test(threadTs))
			throw new Error('thread must be a message ts like 1793884455.669649 or its Slack link.');
		const typed = input.channel?.trim().replace(/^#/, '') || link?.channel || '';
		if (!typed) {
			const own = input.origin ?? this.threads.get(`${task.projectId}/${task.id}`);
			if (!own) throw new Error('This task has no Slack thread: name a channel.');
			const name = await this.channelName(own.channel);
			return {
				bot,
				label: `${name ? `#${name}` : own.channel} · this task's thread`,
				channel: own.channel,
				threadTs: threadTs ?? own.ts,
			};
		}
		const channel = /^[CGD][A-Z0-9]{6,}$/.test(typed)
			? typed
			: (this.channels.get(typed) ?? (await this.channelId(typed)) ?? typed);
		if (this.deps.own && !/^[CG][A-Z0-9]+$/.test(channel) && channel !== input.origin?.channel)
			throw new Error('Choose a channel the bot belongs to.');
		const name =
			channel === typed && !/^[CGD][A-Z0-9]{6,}$/.test(typed)
				? typed
				: await this.channelName(channel);
		return {
			bot,
			label: `${name ? `#${name}` : channel}${threadTs ? ' · thread' : ''}`,
			channel,
			threadTs,
		};
	}
	/** spec/notifications-slack-notes-and-schedules#slack-agent-post: the agent's message, sent now as the bot; the reason when Slack refuses. */
	async agentPost(
		task: TaskKey,
		input: {
			channel?: string | undefined;
			thread?: string | undefined;
			origin?: Thread;
			text: string;
		}
	): Promise<
		| { posted: true; channel: string; ts: string; permalink: string | null }
		| { posted: false; reason: string }
	> {
		const target = await this.agentTarget(task, input);
		let sent: Record<string, unknown>;
		try {
			sent = await this.call('chat.postMessage', {
				channel: target.channel,
				text: input.text,
				unfurl_links: false,
				unfurl_media: false,
				...(target.threadTs ? { thread_ts: target.threadTs } : {}),
			});
		} catch (error) {
			const code = error instanceof SlackError ? error.code : String(error);
			if (error instanceof SlackError && tokenErrors.has(code)) this.fail(error);
			const where = target.label.split(' · ')[0];
			return {
				posted: false,
				reason:
					code === 'channel_not_found' || code === 'not_in_channel'
						? `The bot @${target.bot} is not in ${where}. Ask the person to run /invite @${target.bot} in that channel, then call slack_post again.`
						: code === 'is_archived'
							? `${where} is archived.`
							: code === 'msg_too_long'
								? 'The message is too long for Slack.'
								: `Slack refused the message: ${code}.`,
			};
		}
		const channel = typeof sent.channel === 'string' ? sent.channel : target.channel,
			ts = typeof sent.ts === 'string' ? sent.ts : '';
		const typed = input.channel?.trim().replace(/^#/, '');
		if (typed && typed !== channel && !/^[CGD][A-Z0-9]{6,}$/.test(typed)) {
			this.channels.set(typed, channel);
			await this.saveThreads().catch(() => {});
		}
		let permalink: string | null = null;
		try {
			const value = await this.call(
				'chat.getPermalink',
				{ channel, message_ts: ts },
				{ form: true }
			);
			permalink = typeof value.permalink === 'string' ? value.permalink : null;
		} catch {
			permalink = null;
		}
		return { posted: true, channel, ts, permalink };
	}
	/** spec/notifications-slack-notes-and-schedules#slack-bot-name: the bot's name while it is on, `null` — no bot. */
	async botHandle(): Promise<string | null> {
		return this.current.state === 'on' ? this.shownName() : null;
	}
	/** spec/notifications-slack-notes-and-schedules#slack-bot-name: `slack-bot.json` tells the task hosts what their agents call the bot. */
	private async publishName(name: string | null) {
		if (this.deps.own || name === this.published) return;
		try {
			await atomicJson(await safePath(await this.deps.dataRoot(), 'slack-bot.json'), {
				schemaVersion: 1,
				name,
			});
			this.published = name;
		} catch {
			/* Agents keep calling it Brigadir's bot. */
		}
	}
	/** The name people see and type after `@` in Slack: the bot user's display or real name (`users.info`), else the username of `auth.test`. */
	private async shownName(): Promise<string> {
		if (this.botName) return this.botName;
		const fallback = this.current.state === 'on' ? this.current.bot : 'bot';
		if (!this.botUser) return fallback;
		try {
			const value = await this.call('users.info', { user: this.botUser }, { form: true }),
				user = isRecord(value.user) ? value.user : {},
				profile = isRecord(user.profile) ? user.profile : {},
				name = [profile.display_name, profile.real_name, user.real_name].find(
					(item): item is string => typeof item === 'string' && item.trim() !== ''
				);
			this.botName = name?.trim() ?? fallback;
		} catch {
			// Without users:read Slack refuses; the username stays.
			this.botName = fallback;
		}
		return this.botName;
	}
	/** A channel name → its ID through `conversations.list` (public and private channels the bot sees); `null` without the scope or a match. */
	private async channelId(name: string): Promise<string | null> {
		const key = name.toLowerCase();
		let cursor = '';
		try {
			for (let page = 0; page < 5; page++) {
				const value = await this.call(
					'conversations.list',
					{
						types: 'public_channel,private_channel',
						exclude_archived: true,
						limit: 1000,
						...(cursor ? { cursor } : {}),
					},
					{ form: true }
				);
				for (const item of Array.isArray(value.channels) ? value.channels : [])
					if (
						isRecord(item) &&
						typeof item.id === 'string' &&
						typeof item.name === 'string' &&
						item.name.toLowerCase() === key
					) {
						this.channels.set(name, item.id);
						return item.id;
					}
				cursor =
					isRecord(value.response_metadata) &&
					typeof value.response_metadata.next_cursor === 'string'
						? value.response_metadata.next_cursor
						: '';
				if (!cursor) break;
			}
		} catch {
			// Without channels:read / groups:read Slack refuses; the name goes to Slack as it is.
		}
		return null;
	}
	/** A bell's run ended: the watches on it answer; `true` — the bell was a watch's own (no second CI message). */
	ciFinished(event: CIFinished, detail: CIRunDetail): Promise<boolean> {
		return this.watches?.ciFinished(event, detail) ?? Promise.resolve(false);
	}
	/** A task's turn ended: a «tell me when it is done» watch on it may fire. */
	taskEnded(task: TaskKey): Promise<void> {
		return this.watches?.taskEnded(task) ?? Promise.resolve();
	}
	dispose() {
		this.closed = true;
		this.listeningBot.abort();
		this.inbox?.dispose();
		void this.watches?.dispose();
		void this.dmWaits?.dispose();
		if (this.timer) clearTimeout(this.timer);
		this.timer = null;
		this.socket.stop();
		return this.threadWrite;
	}
}
