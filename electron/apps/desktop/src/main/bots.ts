import { randomUUID } from 'node:crypto';
import { open, lstat, mkdir, readdir, readFile, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { atomicJson, atomicText, readDocument, safePath } from '@brigadir/persistence';
import {
	botLimits,
	botNameTaken,
	botStartedTasks,
	type BotActivityKind,
	botTemplate,
	brigadirBot,
	brigadirBotId,
	clampBotPanelWidth,
	defaultBotPanel,
	isId,
	isRecord,
	parseBotActivity,
	projectIconFromAnswer,
	projectIconPrompt,
	projectImagePrompt,
	readBot,
	type Bot,
	type BotActivity,
	type BotDraft,
	type BotPanel,
	type BotPatch,
	type OverviewSection,
	isBotActivity,
	type ProjectIcon,
} from '@brigadir/core';

/** What the bots store needs from the rest of main for icons; injected so a test runs without Electron. */
export type BotIconDeps = {
	/** The hint model's answer to an icon prompt; null — no model. */
	write(prompt: string, signal: AbortSignal): Promise<string | null>;
	/** Codex's image; null — off, missing or out of quota. */
	draw?(prompt: string, signal: AbortSignal): Promise<Uint8Array | null>;
	normalize(bytes: Uint8Array): { png: Uint8Array; image: string } | null;
	thumbnail(path: string, size: number): string | null;
	lucide: ReadonlySet<string>;
};
export type BotStoreDeps = {
	/** `~/.brigadir/bots` */
	root: string;
	/** A bot, its order or its activity changed: the windows read them again. */
	changed(): void;
	icons?: BotIconDeps;
};
/** Names a bot may not take: Brigadir's, in both languages. */
const brigadirNames = [
	{ id: brigadirBotId, name: 'Brigadir' },
	{ id: brigadirBotId, name: 'Бригадир' },
];
const activityPageSize = 200;
const journalLimit = 5000;
const missing = (error: unknown) => isRecord(error) && error.code === 'ENOENT';

/**
 * spec/bots#storage: the bots on disk — `bots.json` holds the order, `<id>/bot.json` each bot (rule 10, atomic, sorted keys). Brigadir is the
 * bot `brigadir`, made on first run; its chats, shared memory and setups stay in `~/.brigadir/assistant/`. Main owns every file: writes go through
 * one queue so two windows never interleave.
 */
export class BotStore {
	private queue: Promise<unknown> = Promise.resolve();
	private cache: Bot[] | null = null;
	private removing = new Set<string>();
	available(id: string) {
		return !this.removing.has(id);
	}
	requireAvailable(id: string) {
		if (!this.available(id)) throw new Error('This bot is gone.');
	}
	private picking = new Set<string>();
	private drawing = new Set<string>();
	constructor(private deps: BotStoreDeps) {}
	private serial<T>(work: () => Promise<T>): Promise<T> {
		const next = this.queue.catch(() => {}).then(work);
		this.queue = next;
		return next;
	}
	private async botPath(id: string, ...rest: string[]) {
		if (!isId(id)) throw new Error('Invalid bot id');
		return safePath(this.deps.root, id, ...rest);
	}
	/** A missing file is an empty order; an unreadable one throws, so nothing rewrites it from the folders. */
	private async readOrder(): Promise<string[]> {
		const doc = await readDocument(join(this.deps.root, 'bots.json')).catch((error: unknown) => {
			if (missing(error)) return null;
			throw error;
		});
		return isRecord(doc) && Array.isArray(doc.order) ? doc.order.filter(isId) : [];
	}
	private async writeOrder(order: string[]) {
		await mkdir(this.deps.root, { recursive: true, mode: 0o700 });
		await atomicJson(join(this.deps.root, 'bots.json'), {
			schemaVersion: 1,
			order: [...new Set(order)],
		});
	}
	/** null — no `bot.json`; an unreadable one throws instead of passing for a new bot. */
	private async readOne(id: string): Promise<Bot | null> {
		const doc = await readDocument(await this.botPath(id, 'bot.json')).catch((error: unknown) => {
			if (missing(error)) return null;
			throw error;
		});
		return doc ? readBot(doc, id) : null;
	}
	private async write(bot: Bot) {
		await mkdir(await this.botPath(bot.id), { recursive: true, mode: 0o700 });
		await atomicJson(await this.botPath(bot.id, 'bot.json'), { schemaVersion: 1, ...bot });
		this.cache = null;
	}
	/** Brigadir first, then the order the person dragged; a bot folder missing from the order comes last. */
	async list(): Promise<Bot[]> {
		const bots = this.cache ?? (await this.serial(async () => this.cache ?? this.load()));
		return bots.filter((bot) => this.available(bot.id));
	}
	/** The list itself; runs inside the queue. */
	private async load(): Promise<Bot[]> {
		await mkdir(this.deps.root, { recursive: true, mode: 0o700 });
		// An unreadable order is left as it is: the folders still list, in name order.
		const order = await this.readOrder().catch(() => null);
		// spec/bots#storage: Brigadir's own `bot.json` is made on first run, for its panel and fold state. Only a missing file is
		// made: an unreadable one keeps its bytes and Brigadir runs on defaults.
		const exists = await lstat(await this.botPath(brigadirBotId, 'bot.json')).then(
			() => true,
			(error: unknown) => !missing(error)
		);
		let brigadir = exists ? await this.readOne(brigadirBotId).catch(() => null) : null;
		if (!exists) {
			brigadir = brigadirBot(null);
			await this.write(brigadir);
		}
		const names = await readdir(this.deps.root, { withFileTypes: true }).catch(() => []);
		const folders = names
			.filter((entry) => entry.isDirectory() && isId(entry.name) && entry.name !== brigadirBotId)
			.map((entry) => entry.name);
		const ids = [
			...(order ?? []).filter((id) => folders.includes(id)),
			...folders.filter((id) => !order?.includes(id)).sort(),
		];
		const bots: Bot[] = [brigadirBot(brigadir)];
		for (const id of ids) {
			const bot = await this.readOne(id).catch(() => null);
			if (bot) bots.push(bot);
		}
		if (order && ids.join() !== order.filter((id) => id !== brigadirBotId).join())
			await this.writeOrder(ids);
		this.cache = bots;
		return bots;
	}
	async get(id: string): Promise<Bot> {
		const bot = (await this.list()).find((item) => item.id === id);
		if (!bot) throw new Error('This bot is gone.');
		return bot;
	}
	/** Runs inside the queue, so two creates never both take one name. */
	private async taken(name: string, self?: string) {
		return botNameTaken(name, [...brigadirNames, ...(this.cache ?? (await this.load()))], self);
	}
	/** spec/bots#new-bot: the New bot sheet's bot, last in the list. */
	async create(draft: BotDraft): Promise<Bot> {
		const template = botTemplate(draft.template);
		const bot: Bot = {
			id: randomUUID(),
			name: draft.name.trim(),
			icon: draft.icon,
			...(draft.icon?.kind === 'lucide' && draft.icon.by === 'agent'
				? {
						iconPick: {
							name: draft.icon.name,
							color: draft.icon.color,
							// The template picked it: the picker names the template instead of a reason.
							reason: '',
							suggested: template.icon.suggested,
						},
					}
				: {}),
			instructions: draft.instructions,
			template: draft.template,
			...(template.settings ? { settings: template.settings } : {}),
			projects: draft.projects,
			agent: draft.agent,
			// spec/bots#permissions: creating a bot never grants posting.
			permissions: draft.permissions === 'post' ? 'tasks' : draft.permissions,
			slack: { mode: draft.slack },
			access: { people: [] },
			paused: false,
			collapsed: false,
			panel: defaultBotPanel(),
			scheduledChecks: false,
			createdAt: new Date().toISOString(),
		};
		await this.serial(async () => {
			if (await this.taken(draft.name)) throw new Error('A bot with this name exists.');
			await this.write(bot);
			await this.writeOrder([...(await this.readOrder()), bot.id]);
		});
		this.changed();
		return bot;
	}
	private changed() {
		this.cache = null;
		this.deps.changed();
	}
	private async edit(id: string, change: (bot: Bot) => Bot | Promise<Bot>): Promise<Bot> {
		const next = await this.serial(async () => {
			const bot =
				id === brigadirBotId ? brigadirBot(await this.readOne(id)) : await this.readOne(id);
			if (!bot) throw new Error('This bot is gone.');
			const next = await change(bot);
			await this.write(next);
			return next;
		});
		this.changed();
		return next;
	}
	/** spec/bots#bot-settings: every field saves at once; Brigadir's name, icon, projects and permissions are not its own to change. */
	async update(id: string, patch: BotPatch): Promise<Bot> {
		if (
			id === brigadirBotId &&
			Object.keys(patch).some((k) => !['scheduledChecks', 'trust', 'limits'].includes(k))
		)
			throw new Error('Brigadir’s settings are in Settings.');
		return this.edit(id, async (bot) => {
			if (patch.name !== undefined && (await this.taken(patch.name, id)))
				throw new Error('A bot with this name exists.');
			return {
				...bot,
				...(patch.scheduledChecks !== undefined ? { scheduledChecks: patch.scheduledChecks } : {}),
				...(patch.settings && bot.template === 'prReviewer' ? { settings: patch.settings } : {}),
				...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
				...(patch.instructions !== undefined ? { instructions: patch.instructions } : {}),
				...(patch.icon !== undefined ? { icon: patch.icon } : {}),
				...(patch.projects !== undefined ? { projects: [...new Set(patch.projects)] } : {}),
				...(patch.agent !== undefined ? { agent: patch.agent } : {}),
				// spec/bots#trust: a chosen level is the whole answer; the leaves set before it go.
				...(patch.permissions !== undefined
					? { permissions: patch.permissions, trust: patch.trust ?? {} }
					: patch.trust !== undefined
						? { trust: patch.trust }
						: {}),
				...(patch.limits !== undefined ? { limits: patch.limits } : {}),
				...(patch.slack !== undefined ? { slack: { ...bot.slack, mode: patch.slack } } : {}),
			};
		});
	}
	// spec/bots#own-slack-app: only main can set the verified identity.
	saveSlack(id: string, slack: Bot['slack'], reset = false) {
		return this.edit(id, (bot) => {
			if (id === brigadirBotId || bot.slack.mode !== 'own') throw new Error('No own app');
			return {
				...bot,
				slack,
				access: {
					people: reset ? [] : bot.access.people.filter((person) => person !== slack.memberId),
				},
			};
		});
	}
	slackPerson(id: string, member: string, add: boolean) {
		return this.edit(id, (bot) => {
			if (id === brigadirBotId || bot.slack.mode !== 'own' || member === bot.slack.memberId)
				throw new Error('Invalid member');
			const people = bot.access.people.filter((person) => person !== member);
			if (add) people.push(member);
			if (people.length > botLimits.people) throw new Error('Too many people');
			return { ...bot, access: { people } };
		});
	}
	fold(id: string, section: OverviewSection, requests: string[] | null) {
		return this.edit(id, (bot) => {
			const folded = { ...bot.folded };
			if (requests) folded[section] = requests;
			else delete folded[section];
			return { ...bot, folded };
		});
	}
	visit(id: string, at: number) {
		return this.edit(id, (bot) => ({ ...bot, visited: Math.max(bot.visited ?? 0, at) }));
	}
	/** `stopped` — by `Stop all bots` (spec/bots#stop-all); a pause of one bot forgets it. */
	pause(id: string, paused: boolean, stopped = false) {
		return this.edit(id, ({ stopped: _, ...bot }) => ({
			...bot,
			paused,
			...(paused && stopped ? { stopped } : {}),
		}));
	}
	/** spec/bots#fold: one bot, or every bot (⌥-click). */
	async collapse(id: string | null, collapsed: boolean) {
		if (id) return void (await this.edit(id, (bot) => ({ ...bot, collapsed })));
		for (const bot of await this.list())
			if (bot.collapsed !== collapsed)
				await this.serial(async () => {
					const saved =
						bot.id === brigadirBotId
							? brigadirBot(await this.readOne(bot.id))
							: await this.readOne(bot.id);
					if (saved) await this.write({ ...saved, collapsed });
				});
		this.changed();
	}
	/** spec/bots#main-area: the panel's width, visibility and tab, kept per bot. */
	panel(id: string, panel: Partial<BotPanel>) {
		return this.edit(id, (bot) => ({
			...bot,
			panel: {
				...bot.panel,
				...panel,
				width: clampBotPanelWidth(panel.width ?? bot.panel.width),
			},
		}));
	}
	/** spec/bots#sidebar: the person drags a bot; Brigadir stays first. */
	async move(id: string, index: number) {
		if (id === brigadirBotId) return;
		await this.serial(async () => {
			const order = (await this.readOrder()).filter((item) => item !== id);
			order.splice(Math.min(index, order.length), 0, id);
			await this.writeOrder(order);
		});
		this.changed();
	}
	/** spec/bots#lifecycle: copies identity, instructions, projects, agent and permissions — not chats, memory or Slack. */
	async duplicate(id: string): Promise<Bot> {
		if (id === brigadirBotId) throw new Error('Brigadir cannot be duplicated.');
		const source = await this.get(id);
		// The suffix stays whole: a long name gives up its end, so the name checked is the name saved.
		const named = (n: number) => `${source.name.slice(0, 40 - ` ${n}`.length).trimEnd()} ${n}`;
		const { stopped: _, ...rest } = source;
		const copy: Bot = {
			...rest,
			scheduledChecks: false,
			folded: {},
			visited: 0,
			id: randomUUID(),
			name: named(2),
			slack: { mode: 'brigadir' },
			access: { people: [] },
			paused: false,
			collapsed: false,
			panel: defaultBotPanel(),
			createdAt: new Date().toISOString(),
		};
		await this.serial(async () => {
			let n = 2;
			while (await this.taken(named(n))) n++;
			copy.name = named(n);
			await this.write(copy);
			if (source.icon?.kind === 'image')
				await readFile(await this.botPath(id, 'icon.png'))
					.then(async (png) => atomicText(await this.botPath(copy.id, 'icon.png'), png))
					.catch(() => {});
			const order = await this.readOrder();
			order.splice(order.indexOf(id) + 1 || order.length, 0, copy.id);
			await this.writeOrder(order);
		});
		this.changed();
		return copy;
	}
	/** spec/bots#lifecycle: its chats, private memory and triggers go; tasks and shared memory stay. Brigadir cannot be deleted. */
	async remove(id: string, close?: () => Promise<void>) {
		if (id.toLowerCase() === brigadirBotId)
			throw new Error('Brigadir is the main bot: it cannot be deleted.');
		// The exact stored id: a differently cased one on a case-insensitive disk is not this bot.
		await this.get(id);
		this.requireAvailable(id);
		this.removing.add(id);
		try {
			await close?.();
			await this.serial(async () => {
				const order = await this.readOrder();
				const folder = await this.botPath(id);
				// Recursive removal can fail after unlinking part of the folder.
				const restore = new Map<string, string>();
				for (const name of ['bot.json', 'slack/token.json', 'slack/app-token.json']) {
					const path = await this.botPath(id, name);
					const text = await readFile(path, 'utf8').catch((error: unknown) => {
						if (missing(error)) return null;
						throw error;
					});
					if (text !== null) restore.set(path, text);
				}
				await this.writeOrder(order.filter((item) => item !== id));
				try {
					await rm(folder, { recursive: true, force: true });
					this.histories.delete(id);
				} catch (error) {
					for (const [path, text] of restore) {
						if (await lstat(path).catch(() => null)) continue;
						await mkdir(dirname(path), { recursive: true, mode: 0o700 });
						await atomicText(path, text);
					}
					await this.writeOrder(order);
					throw error;
				}
			});
		} catch (error) {
			this.removing.delete(id);
			throw error;
		} finally {
			this.changed();
		}
	}
	/** spec/bots#activity: the journal is oldest first on disk, newest first in memory. */
	private histories = new Map<string, { rows: BotActivity[]; lines: number }>();
	private async history(id: string) {
		this.requireAvailable(id);
		const cached = this.histories.get(id);
		if (cached) return cached;
		const text = await readFile(await this.botPath(id, 'activity.jsonl'), 'utf8').catch(
			(error: unknown) => {
				if (missing(error)) return '';
				throw error;
			}
		);
		const lines = text.split('\n');
		if (!lines.at(-1)) lines.pop();
		const rows = parseBotActivity(lines.slice(-journalLimit).join('\n'));
		// A timestamp is also a paging cursor. Break same-millisecond ties in journal order.
		let previous = 0;
		for (let i = rows.length - 1; i >= 0; i--) {
			const row = rows[i]!;
			previous = Math.max(previous + 1, Date.parse(row.at));
			row.at = new Date(previous).toISOString();
		}
		const history = { rows, lines: lines.length };
		this.histories.set(id, history);
		return history;
	}
	activity(id: string, before = Infinity) {
		return this.serial(async () => {
			const { rows } = await this.history(id);
			const start = rows.findIndex((row) => Date.parse(row.at) < before);
			return start < 0 ? [] : rows.slice(start, start + activityPageSize);
		});
	}
	activityState(bot: Bot) {
		return this.serial(async () => {
			const { rows } = await this.history(bot.id);
			const sinceVisit: Partial<Record<BotActivityKind, number>> = {};
			for (const row of rows) {
				if (Date.parse(row.at) <= (bot.visited ?? 0)) break;
				sinceVisit[row.kind] = (sinceVisit[row.kind] ?? 0) + 1;
			}
			return {
				activity: rows.slice(0, activityPageSize),
				activityTotal: rows.length,
				sinceVisit,
				startedTasks: botStartedTasks(rows),
			};
		});
	}
	async record(id: string, entry: Omit<BotActivity, 'at'>) {
		await this.serial(async () => {
			this.requireAvailable(id);
			if (!(await this.readOne(id))) throw new Error('This bot is gone.');
			const history = await this.history(id);
			const lastAt = history.rows[0]?.at;
			const at = new Date(Math.max(Date.now(), lastAt ? Date.parse(lastAt) + 1 : 0)).toISOString();
			const row = { ...entry, at };
			if (!isBotActivity(row)) throw new Error('Invalid bot activity');
			const file = await this.botPath(id, 'activity.jsonl');
			this.requireAvailable(id);
			const line = (item: BotActivity) => JSON.stringify({ ...item, schemaVersion: 1 }) + '\n';
			if (history.lines >= journalLimit) {
				// Leave room for another page of appends between atomic rewrites.
				const rows = [row, ...history.rows.slice(0, journalLimit - activityPageSize - 1)];
				await atomicText(file, rows.slice().reverse().map(line).join(''));
				this.histories.set(id, { rows, lines: rows.length });
				return;
			}
			const handle = await open(file, 'a+', 0o600);
			try {
				const { size } = await handle.stat();
				const last = Buffer.alloc(1);
				if (size) await handle.read(last, 0, 1, size - 1);
				const separator = size && last[0] !== 10 ? '\n' : '';
				await handle.appendFile(separator + line(row));
			} finally {
				await handle.close();
			}
			history.rows.unshift(row);
			history.lines++;
		});
		this.deps.changed();
	}
	/** The folder of the bot's chats (`<id>/`); Brigadir's chats live in `assistant/`. */
	folder(id: string) {
		return this.botPath(id);
	}
	// ---------- spec/bots#icon ----------
	iconBusy(id: string) {
		return { picking: this.picking.has(id), generating: this.drawing.has(id) };
	}
	/** `Pick again`: the hint model picks a Lucide icon from the bot's name and instructions. */
	async pickIcon(id: string): Promise<'picked' | 'failed' | 'off'> {
		const icons = this.deps.icons;
		if (!icons || this.picking.has(id)) return 'failed';
		const bot = await this.get(id);
		this.picking.add(id);
		this.deps.changed();
		try {
			const answer = await icons
				.write(
					projectIconPrompt({ name: bot.name, description: bot.instructions, readme: '' }),
					AbortSignal.timeout(30_000)
				)
				.catch(() => '');
			if (answer === null) return 'off';
			const pick = projectIconFromAnswer(answer ?? '', icons.lucide);
			if (!pick) return 'failed';
			await this.edit(id, (current) => ({
				...current,
				icon: { kind: 'lucide', name: pick.name, color: pick.color, by: 'agent' },
				iconPick: pick,
			}));
			return 'picked';
		} finally {
			this.picking.delete(id);
			this.deps.changed();
		}
	}
	/** `Your image`, or Codex's: `icon.png` beside `bot.json`, its 72 px copy in the icon. */
	async setImage(id: string, bytes: Uint8Array, by: 'agent' | 'person' = 'person') {
		const made = this.deps.icons?.normalize(bytes);
		if (!made) throw new Error('The file is not an image');
		await this.get(id);
		await atomicText(await this.botPath(id, 'icon.png'), made.png);
		return this.edit(id, (bot) => ({
			...bot,
			icon: { kind: 'image', image: made.image, color: bot.icon?.color ?? 'blue', by },
		}));
	}
	async readImage(id: string): Promise<string | null> {
		try {
			const path = await this.botPath(id, 'icon.png');
			return (await lstat(path)).isFile() ? (this.deps.icons?.thumbnail(path, 72) ?? null) : null;
		} catch {
			return null;
		}
	}
	/** `Generate with Codex`: an image from the bot's name, instructions and the person's hint. */
	async generateIcon(id: string, hint: string): Promise<'generated' | 'failed' | 'off'> {
		const draw = this.deps.icons?.draw;
		if (!draw) return 'off';
		if (this.drawing.has(id)) return 'failed';
		const bot = await this.get(id);
		this.drawing.add(id);
		this.deps.changed();
		try {
			const image = await draw(
				projectImagePrompt({ name: bot.name, description: bot.instructions, readme: '', hint }),
				AbortSignal.timeout(300_000)
			);
			if (!image) return 'off';
			await this.setImage(id, image, 'agent');
			return 'generated';
		} catch {
			return 'failed';
		} finally {
			this.drawing.delete(id);
			this.deps.changed();
		}
	}
	/** `Generate with Codex` in the New bot sheet: the drawn PNG, saved with the bot on `Create bot`. */
	async drawIcon(
		name: string,
		instructions: string,
		hint: string
	): Promise<{ png: Uint8Array } | 'failed' | 'off'> {
		const draw = this.deps.icons?.draw;
		if (!draw) return 'off';
		try {
			const image = await draw(
				projectImagePrompt({ name, description: instructions, readme: '', hint }),
				AbortSignal.timeout(300_000)
			);
			if (!image) return 'off';
			const made = this.deps.icons?.normalize(image);
			return made ? { png: made.png } : 'failed';
		} catch {
			return 'failed';
		}
	}
	setIcon(id: string, icon: ProjectIcon | null) {
		return this.update(id, { icon });
	}
}
