import { describe, expect, it, vi } from 'vitest';
import { type Bot, type Matter, type MatterCard, type RosterEntry } from '@brigadir/core';
import { Matters, type Handover, type MattersDeps } from './matters';

const bot = (id: string, over: Partial<Bot> = {}) =>
	({ id, name: id, permissions: 'tasks', projects: ['choice'], ...over }) as Bot;
const found: Handover = {
	chat: 'scout-chat',
	title: 'Payment fails in Safari',
	text: 'Three clients say the button does nothing.',
	why: 'I answer clients; this needs code.',
};
type Act = (method: string, args: Record<string, unknown>) => Promise<string>;
function desk(decide: (act: Act, card: MatterCard) => Promise<unknown>, bots = [bot('scout')]) {
	const stored = new Map<string, Matter>();
	const world = {
		hold: null as 'paused' | 'quota' | null,
		now: Date.parse('2030-05-06T12:00:00'),
		sent: vi.fn(async () => 'sent'),
		created: vi.fn(async () => ({ projectId: 'choice', id: 'new' })),
		given: vi.fn(async () => ({ chat: 'release-chat' })),
		asks: vi.fn(),
		settled: vi.fn(async () => {}),
		runs: 0,
	};
	const deps: MattersDeps = {
		chats: {
			coordinator: async (project) =>
				({ id: `coordinator-${project === '*' ? 'all-projects' : project}` }) as never,
			matters: async () => [...stored.values()],
			postMatter: async (chat, card) => void stored.set(card.id, { chat, card }),
			sortOut: async (_chat, card, act) => {
				world.runs++;
				await decide(act, card);
			},
			taskFor: async (_chat, ref) => ({
				task: { projectId: ref === 'other' ? 'crm' : 'choice', id: ref },
				title: `Task ${ref}`,
			}),
			giveTo: world.given,
		},
		bot: async (id) => bots.find((item) => item.id === id) ?? null,
		roster: async () =>
			['scout', 'release'].map((id) => ({ id, name: id, state: 'idle' }) as RosterEntry),
		projects: async () => [
			{ id: 'choice', name: 'Choice' },
			{ id: 'crm', name: 'CRM' },
		],
		createTask: world.created,
		sendToTask: world.sent,
		hold: async () => world.hold,
		changed: () => {},
		asks: world.asks,
		handed: async () => {},
		settled: world.settled,
		now: () => world.now,
	};
	const matters = new Matters(deps);
	return {
		world,
		matters,
		restart: () => new Matters(deps),
		card: async (title = found.title) =>
			(await matters.list()).find(({ card }) => card.title === title)!.card,
	};
}
const send: Parameters<typeof desk>[0] = (act) =>
	act('send_to_task', { task: 'pay', text: 'Also in Safari', reason: 'The same button' });

describe('spec/bots#to-coordinator', () => {
	it('gives the case to the project’s coordinator, and without one project to that of all', async () => {
		const own = desk(send);
		await own.matters.take(bot('scout'), found);
		await own.matters.kick();
		expect((await own.card()).scope).toBe('choice');
		const wide = desk(send, [bot('scout', { projects: ['choice', 'crm'] })]);
		await wide.matters.take(bot('scout', { projects: ['choice', 'crm'] }), found);
		expect((await wide.card()).scope).toBe('*');
		await expect(
			own.matters.take(bot('scout'), { ...found, title: 'Other', project: 'CRM' })
		).rejects.toThrow('not one of your projects');
	});
	it('refuses a bot that may not hand over', async () => {
		const { matters } = desk(send);
		await expect(matters.take(bot('scout', { trust: { hand: 'never' } }), found)).rejects.toThrow(
			'may not hand'
		);
	});
	it('puts the same case of another bot on the same card and runs no agent for it', async () => {
		const { matters, world, card } = desk(send);
		await matters.take(bot('scout'), { ...found, link: 'https://github.com/a/b/pull/4' });
		await matters.kick();
		const told = await matters.take(bot('ci'), {
			...found,
			title: 'Red checks',
			link: 'https://github.com/a/b/pull/4#issuecomment-1',
		});
		await matters.take(bot('ci'), { ...found, title: found.title.toUpperCase() });
		await matters.kick();
		expect(told).toContain('already has this case');
		expect(await matters.list()).toHaveLength(1);
		expect((await card()).also?.map((item) => item.bot)).toEqual(['ci']);
		expect(world.runs).toBe(1);
		expect(await matters.today('ci')).toBe(0);
		world.now += 25 * 3_600_000;
		await matters.take(bot('scout'), found);
		expect(await matters.list()).toHaveLength(2);
	});
	it('holds what is over the day’s limit, lets it in the next day or at once when asked', async () => {
		const limited = bot('scout', { limits: { hands: 1 } }),
			{ matters, world, card } = desk(send, [limited]);
		await matters.take(limited, found);
		await matters.take(limited, { ...found, title: 'Second' });
		await matters.take(limited, { ...found, title: 'Third' });
		await matters.kick();
		expect(world.runs).toBe(1);
		expect(await card('Second')).toMatchObject({ state: 'waiting', hold: 'limit' });
		expect(await matters.answer('coordinator-choice', (await card('Third')).id, 'start')).toBe(
			true
		);
		await matters.kick();
		expect((await card('Third')).state).toBe('done');
		expect((await card('Second')).state).toBe('waiting');
		world.now += 24 * 3_600_000;
		await matters.kick();
		expect((await card('Second')).state).toBe('done');
	});
});
describe('spec/coordinator#bot-matters', () => {
	it('settles without asking within the bot’s rights', async () => {
		const { matters, world, card } = desk(send);
		await matters.take(bot('scout'), found);
		await matters.kick();
		expect(world.sent).toHaveBeenCalledWith({ projectId: 'choice', id: 'pay' }, 'Also in Safari');
		expect(await card()).toMatchObject({
			state: 'done',
			outcome: { kind: 'sent', title: 'Task pay' },
			note: 'The same button',
		});
		expect(world.asks).not.toHaveBeenCalled();
		expect(world.settled).toHaveBeenCalledOnce();
	});
	it.each([
		['other people’s words', bot('scout'), { external: true }, 'pay'],
		['a bot that may not write to tasks', bot('scout', { permissions: 'read' }), {}, 'pay'],
		['a project that is not the bot’s', bot('scout'), {}, 'other'],
	])('asks before writing to a task: %s', async (_name, from, more, task) => {
		const { matters, world, card, restart } = desk(
			(act) => act('send_to_task', { task, text: 'Also in Safari' }),
			[from]
		);
		await matters.take(from, { ...found, ...more });
		await matters.kick();
		expect(world.sent).not.toHaveBeenCalled();
		expect(world.asks).toHaveBeenCalledOnce();
		const { id, state } = await card();
		expect(state).toBe('asks');
		// The answer needs nothing but the card, so it works after a restart; only the first one counts.
		const later = restart();
		expect(
			await Promise.all([
				later.answer('coordinator-choice', id, 'start'),
				later.answer('coordinator-choice', id, 'start'),
			])
		).toEqual([true, false]);
		expect(world.sent).toHaveBeenCalledOnce();
		expect((await later.list())[0]!.card).toMatchObject({ state: 'done', answered: true });
		expect(await later.answer('coordinator-choice', id, 'decline')).toBe(false);
	});
	it('always asks before a new task, and a failed creation leaves the question', async () => {
		const { matters, world, card } = desk((act) =>
			act('create_task', { projects: ['Choice'], title: 'Fix Safari', prompt: 'Do it' })
		);
		await matters.take(bot('scout'), found);
		await matters.kick();
		const { id } = await card();
		expect(world.created).not.toHaveBeenCalled();
		world.created.mockRejectedValueOnce(new Error('no disk'));
		await expect(matters.answer('coordinator-choice', id, 'start')).rejects.toThrow('no disk');
		expect((await card()).state).toBe('asks');
		expect(await matters.answer('coordinator-choice', id, 'start')).toBe(true);
		expect((await card()).outcome).toMatchObject({ kind: 'task', task: { id: 'new' } });
	});
	it('takes one decision, and never gives the case back to its bot', async () => {
		const errors: string[] = [];
		const { matters, world } = desk(async (act) => {
			await act('bot_handoff', { bot: 'scout', text: 'Yours' }).catch((e: Error) =>
				errors.push(e.message)
			);
			await act('bot_handoff', { bot: 'release', text: 'The list of changes' });
			await act('matter_close', { reason: 'Done' }).catch((e: Error) => errors.push(e.message));
		});
		await matters.take(bot('scout'), found);
		await matters.kick();
		expect(world.given).toHaveBeenCalledOnce();
		expect(errors).toEqual([
			'scout handed this case over. Choose something else.',
			'This case is already settled. End the turn.',
		]);
	});
	it('waits while paused or out of quota, and tries a case it could not sort out three times', async () => {
		const { matters, world, card } = desk(async () => {});
		world.hold = 'paused';
		await matters.take(bot('scout'), found);
		await matters.kick();
		expect(world.runs).toBe(0);
		expect((await card()).hold).toBe('paused');
		world.hold = null;
		for (let i = 0; i < 6; i++) {
			await matters.kick();
			world.now += 61 * 60_000;
		}
		expect(world.runs).toBe(3);
		expect(await card()).toMatchObject({ hold: 'failed', tries: 3 });
		expect(await matters.answer('coordinator-choice', (await card()).id, 'decline')).toBe(true);
		expect((await card()).outcome).toEqual({ kind: 'declined' });
	});
});
