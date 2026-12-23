import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { safePath } from '@brigadir/persistence';
import {
	botPromptIntro,
	defaultSlackSettings,
	isSlackMemberId,
	isSlackThreadRef,
	slackManifestLink,
	brigadirSecretPage,
	t,
	type Bot,
	type BotSlackAction,
	type BotSlackView,
	type Locale,
	type QuickAskChoice,
	botLeave,
} from '@brigadir/core';
import type { BotStore } from './bots';
import type { BotMemory } from './brigadir-memory';
import { Slack, SlackError, type SlackDeps } from './slack';
import { SlackConflict, type SlackApps } from './slack-apps';
import type { SlackBrigadir, SlackTaskInput } from './slack-mentions';
import type { SlackSessions } from './slack-sessions';

type Dependencies = Pick<SlackDeps, 'projects' | 'vault' | 'enabled' | 'fetch' | 'socket'> & {
	root: string;
	trigger?: NonNullable<SlackDeps['trigger']>;
	watching?: NonNullable<SlackDeps['watching']>;
	watchEngine?: NonNullable<SlackDeps['watchEngine']>;
	store: BotStore;
	apps: SlackApps;
	changed(): void;
	sessions(): SlackSessions;
	memory(id: string): BotMemory;
	choice(bot: Bot): QuickAskChoice;
	tasks: SlackBrigadir['tasks'];
	status: SlackBrigadir['status'];
	start(input: SlackTaskInput, bot: Bot): ReturnType<SlackBrigadir['createTask']>;
	send: SlackBrigadir['sendToTask'];
	owner(teamId: string): string;
	open(url: string): void;
	clipboard(): Promise<string>;
	locale(): Locale;
};

// spec/bots#own-slack-app: one lifetime per bot. Changes to the agent's scope
// retire the old thread sessions, including any turns waiting on Slack.
export class BotSlackConnection {
	private slack: Slack | null = null;
	private sessions: SlackSessions | null = null;
	private failure: Pick<BotSlackView, 'issue' | 'conflict'> = {};
	private pending: Promise<void> | null = null;
	private deleted = false;
	private writes: Promise<unknown> = Promise.resolve();
	private readonly root: string;
	constructor(
		private bot: Bot,
		private deps: Dependencies
	) {
		this.root = join(deps.root, bot.id);
		this.sync(bot);
	}
	private active() {
		return (
			!this.deleted &&
			this.deps.store.available(this.bot.id) &&
			this.deps.enabled() &&
			!this.bot.paused &&
			this.bot.slack.mode === 'own'
		);
	}
	private stop() {
		if (this.slack) this.writes = Promise.all([this.writes, this.slack.dispose()]).then(() => {});
		this.slack = null;
		this.sessions?.closeAll();
		this.sessions = null;
	}
	moduleChanged() {
		this.sync(this.bot);
	}
	sync(bot: Bot) {
		this.stop();
		if (this.deleted) return;
		this.bot = bot;
		this.deps.apps.register(bot.id, bot.name, bot.slack.appId);
		if (!this.active()) return;
		if (bot.slack.appId) {
			try {
				this.deps.apps.check(bot.id, bot.slack.appId);
			} catch (error) {
				this.failure = setupFailure(error);
				return;
			}
			if (this.failure.issue === 'duplicate') this.failure = {};
		}
		const sessions = (this.sessions = this.deps.sessions());
		const active = () => this.active() && this.sessions === sessions;
		const projects = async () => {
			const all = await this.deps.projects();
			if (!active()) return [];
			return bot.projects.flatMap((id) => all.filter((project) => project.id === id));
		};
		const memory = this.deps.memory(bot.id);
		const slack = (this.slack = new Slack({
			dataRoot: async () => this.root,
			vault: this.deps.vault,
			env: {},
			...(this.deps.watching && this.deps.watchEngine
				? { watching: this.deps.watching, watchEngine: this.deps.watchEngine }
				: {}),
			...(this.deps.trigger ? { trigger: this.deps.trigger } : {}),
			apps: this.deps.apps,
			own: { id: bot.id, identity: () => this.bot.slack },
			...(this.deps.fetch ? { fetch: this.deps.fetch } : {}),
			...(this.deps.socket ? { socket: this.deps.socket } : {}),
			projects,
			enabled: active,
			settings: () => ({
				...defaultSlackSettings,
				memberId: this.bot.slack.memberId ?? '',
				mentions: {
					...defaultSlackSettings.mentions,
					on: this.bot.slack.step === 'done' && !!this.bot.slack.memberId,
					people: bot.access.people,
				},
			}),
			changed: () => {
				if (active()) this.deps.changed();
			},
			refused: () => {},
			brigadir: {
				bot,
				notesOn: () => false,
				notes: async () => [],
				createNote: async () => {},
				appendNote: async () => {},
				helper: async () => null,
				answer: async () => 'gone',
				tasks: this.deps.tasks,
				status: this.deps.status,
				memory: {
					read: () => memory.read(),
					save: (input, source) => memory.save(input, source),
					forget: (id) => memory.forget(id),
					undo: (id, text) => memory.own.undo(id, text),
					used: (ids) => memory.used(ids),
				},
				askCode: async (projectId, question, language, thread, agent) => {
					const all = await projects();
					const home = all.find((p) => p.id === projectId) ?? all[0];
					if (!active()) return null;
					const empty = home ? null : await safePath(this.root, 'empty');
					if (empty) await mkdir(empty, { recursive: true, mode: 0o700 });
					if (!active()) return null;
					return sessions.askCode(home?.id ?? '', {
						...agent,
						thread,
						question,
						language,
						context: thread.context,
						choice: this.deps.choice(bot),
						bot: bot.name,
						intro: botPromptIntro(bot),
						botProjects: projects,
						...(empty ? { empty } : {}),
						projects: all.map(({ name, path }) => ({ name, path })),
					});
				},
				askAgent: (key, question, language, thread) =>
					active() && thread && bot.projects.includes(key.projectId)
						? sessions.askTask(key, {
								intro: botPromptIntro(bot),
								botProjects: projects,
								thread,
								question,
								language,
								choice: this.deps.choice(bot),
								context: thread.context,
							})
						: Promise.resolve(null),
				sideSession: (channel, ts) => sessions.session(channel, ts),
				actionResults: (channel, ts, said) => sessions.actionResults(channel, ts, said),
				createTask: async (input) => {
					if (
						!active() ||
						botLeave(bot, 'tasks') === 'never' ||
						![input.projectId, ...input.alsoProjects].every((id) => bot.projects.includes(id))
					)
						throw new Error('Permission denied');
					const { appId, teamId } = this.bot.slack;
					if (!input.thread || !appId || !teamId) throw new Error('Missing Slack thread');
					const task = await this.deps.start(
						{ ...input, thread: { ...input.thread, own: { botId: bot.id, appId, teamId } } },
						bot
					);
					await this.deps.store
						.record(bot.id, {
							kind: 'started-task',
							source: 'slack',
							outcome: task.title,
							task: { id: task.id, projectId: task.projectId },
						})
						.catch(() => {});
					return task;
				},
				sendToTask: async (key, text) =>
					active() && botLeave(bot, 'steer') !== 'never' && bot.projects.includes(key.projectId)
						? this.deps.send(key, text)
						: 'gone',
			},
		}));
		// A replaced connection must finish committing or rolling back its token first.
		if (bot.slack.appId)
			void Promise.resolve(this.pending)
				.then(async () => {
					if (active()) await slack.refresh();
				})
				.catch(() => {});
	}
	triggerConnection() {
		return this.active() && this.bot.slack.step === 'done' ? this.slack : null;
	}
	posting(projectId: string, origin: { appId: string; teamId: string }) {
		const { slack, projects } = this.bot,
			posts = botLeave(this.bot, 'posts');
		if (
			!this.active() ||
			!this.slack ||
			slack.step !== 'done' ||
			slack.appId !== origin.appId ||
			slack.teamId !== origin.teamId ||
			!projects.includes(projectId) ||
			posts === 'never' ||
			botLeave(this.bot, 'tasks') === 'never'
		)
			throw new Error('The originating bot cannot post to Slack.');
		return { connection: this.slack, ask: posts !== 'auto' };
	}
	view(): BotSlackView {
		const state = this.slack?.state(),
			listen = state?.listen;
		const replace =
			state?.state === 'token'
				? 'bot'
				: listen?.state === 'token' || listen?.state === 'no-token'
					? 'app'
					: null;
		return {
			enabled: this.deps.enabled(),
			state: this.bot.paused
				? 'Paused'
				: !this.active()
					? 'Offline'
					: replace
						? 'Access lost'
						: listen?.state === 'on'
							? 'Listening'
							: listen?.state === 'connecting' || state?.state === 'checking'
								? 'Connecting…'
								: 'Offline',
			...(replace ? { replace } : {}),
			...this.failure,
			...(this.pending ? { checking: true } : {}),
		};
	}
	async close() {
		this.deleted = true;
		this.stop();
		await this.pending;
		await this.writes;
	}
	async remove(close: () => Promise<void>) {
		let closing = false;
		try {
			await this.deps.store.remove(this.bot.id, async () => {
				closing = true;
				await this.close();
				await close();
			});
			this.deps.apps.release(this.bot.id);
		} catch (error) {
			if (closing) {
				this.deleted = false;
				this.sync(await this.deps.store.get(this.bot.id).catch(() => this.bot));
			}
			throw error;
		}
	}
	async act(input: BotSlackAction) {
		if (this.pending || this.deleted || input.id !== this.bot.id || this.bot.slack.mode !== 'own')
			throw new Error('Unavailable');
		this.failure = {};
		this.pending = this.run(input).catch((error) => {
			this.failure = setupFailure(error);
		});
		this.deps.changed();
		await this.pending;
		this.pending = null;
		this.deps.changed();
		return !this.failure.issue;
	}
	private async run(input: BotSlackAction) {
		const { id, slack: identity, name } = this.bot;
		const step = identity.step ?? 'create';
		const save = async (patch: Partial<Bot['slack']>, reset = false) => {
			if (this.deleted) throw new Error('Bot closed');
			this.bot = await this.deps.store.saveSlack(
				id,
				reset ? { mode: 'own' } : { ...identity, ...patch },
				reset
			);
		};
		const connection = this.slack;
		switch (input.action) {
			case 'later':
				return save({ deferred: true });
			case 'continue':
				return save({ deferred: false });
			case 'create':
				if (step !== 'create') return;
				this.deps.open(slackManifestLink(name, true));
				return save({ step: 'install' });
			case 'approval':
				if (step === 'install') await save({ step: 'approval' });
				return;
			case 'check':
				if (step === 'approval') {
					this.deps.open('https://api.slack.com/apps');
					await save({ step: 'install' });
				}
				return;
			case 'installed':
				if (step === 'install') await save({ step: 'bot' });
				return;
			case 'open':
				this.deps.open(
					step === 'done' && !this.view().replace && identity.appId && identity.teamId
						? 'https://slack.com/app_redirect?' +
								new URLSearchParams({ app: identity.appId, team: identity.teamId })
						: brigadirSecretPage('slackBotToken', identity.appId)
				);
				return;
			case 'add':
			case 'remove':
				this.sync(await this.deps.store.slackPerson(id, input.member, input.action === 'add'));
				return;
			case 'disconnect':
				this.stop();
				await this.writes;
				await rm(await safePath(this.root, 'slack'), { recursive: true, force: true });
				await save({}, true);
				this.deps.apps.release(id);
				if (!this.deleted) this.sync(this.bot);
				return;
		}
		if (!connection || !this.active()) throw new Error('Unavailable');
		switch (input.action) {
			case 'bot': {
				if (step !== 'bot' && this.view().replace !== 'bot') return;
				await connection.connectBot(await this.deps.clipboard(), async (info) => {
					const owner = identity.memberId || this.deps.owner(info.teamId);
					await save({
						handle: info.bot.replace(/^@/, '').slice(0, 120),
						team: info.team.slice(0, 120),
						teamId: info.teamId,
						appId: info.appId,
						step: step === 'bot' ? 'app' : step,
						...(isSlackMemberId(owner) ? { memberId: owner } : {}),
					});
				});
				break;
			}
			case 'app': {
				if (step !== 'app' && this.view().replace !== 'app') return;
				await connection.setAppToken(await this.deps.clipboard(), () =>
					save({ step: identity.memberId ? 'done' : 'member' })
				);
				break;
			}
			case 'member':
				if (step !== 'member' || !identity.teamId) return;
				await connection.verifyMember(input.member, identity.teamId);
				if (connection !== this.slack) return;
				await save({ memberId: input.member, step: 'done' });
				break;
			case 'retry':
				this.sync(this.bot);
				return;
			case 'test':
				if (step === 'done' && identity.memberId)
					await connection.testMessage(
						identity.memberId,
						t(this.deps.locale(), 'Test message from {bot}.').replace('{bot}', name)
					);
				return;
		}
		if (connection === this.slack) await connection.listen();
	}
}

// Never forward a Web API response, token or key store error to a window.
function setupFailure(error: unknown): Pick<BotSlackView, 'issue' | 'conflict'> {
	if (error instanceof SlackConflict) return { issue: 'duplicate', conflict: error.owner };
	if (error instanceof SlackError) {
		if (error.network) return { issue: 'unreachable' };
		switch (error.code) {
			case 'missing_scope':
				return { issue: 'permissions' };
			case 'workspace':
			case 'app':
				return { issue: error.code };
			case 'user_not_found':
				return { issue: 'member' };
			default:
				return { issue: 'refused' };
		}
	}
	if (error instanceof Error && error.message === 'unreachable') return { issue: 'unreachable' };
	return { issue: 'failed' };
}

// spec/bots#slack: the host supplies the original thread, never the agent.
// Recheck the bot's current access after approval without reopening the task.
export function taskSlackRoute(
	origin: unknown,
	projectId: string,
	bots: ReadonlyMap<string, BotSlackConnection>,
	primary: Slack,
	ask: boolean
) {
	if (origin === undefined) return { connection: primary, ask, origin: undefined };
	if (!isSlackThreadRef(origin) || !origin.own) throw new Error('Invalid Slack origin.');
	const bot = bots.get(origin.own.botId);
	if (!bot) throw new Error('The originating bot is unavailable.');
	return { ...bot.posting(projectId, origin.own), origin };
}
