import { afterEach, expect, it } from 'vitest';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { QueuedPrompt } from '@brigadir/core';
import { Attachments, SessionStore } from '@brigadir/persistence';
import { HandOvers } from './hand-overs';

const roots: string[] = [];
afterEach(async () => {
	for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
async function setup(summary: () => Promise<string>, busy = false) {
	const root = await mkdtemp(join(tmpdir(), 'brigadir-hand-over-'));
	roots.push(root);
	await mkdir(join(root, 'repo'));
	const store = await SessionStore.at(join(root, 'data')),
		project = await store.addProject(join(root, 'repo')),
		task = await store.createTask(project.id, 'Move payments', 'claude', 'gui', 'Task', 'queued'),
		key = { projectId: project.id, id: task.id },
		writer = await store.writer(key);
	await writer.append({ kind: 'turn.started', text: 'Move payments' });
	if (!busy) await writer.append({ kind: 'turn.completed', reason: 'end_turn' });
	await writer.close();
	await store.setStatus(key, 'done');
	const prompts: QueuedPrompt[] = [],
		providers: unknown[] = [];
	let launched = 0;
	const handOvers = new HandOvers({
		dataDir: store.root,
		sessions: {
			read: async () => ({ key, connected: false, ...(await store.journal(key)) }),
			changeAgent: async (_key, change, prompt) => {
				expect(change).toEqual({ from: 'claude', provider: 'codex' });
				prompts.push(prompt);
			},
		},
		enabled: () => true,
		diff: async () => ({ stat: '"a.ts" | +1 -0', patch: '', files: [], truncated: false }),
		summary: async (_source, options) => {
			providers.push(options.provider);
			return summary();
		},
		launch: async () => launched++,
	});
	const texts = async () =>
		Promise.all(
			prompts[0]!.attachments.map(async (item) => {
				const { input } = await new Attachments(store).read(key, item.id);
				return [input.name, 'text' in input ? input.text : ''];
			})
		);
	return { key, handOvers, prompts, providers, texts, launched: () => launched };
}
it('gives the new agent its own summary and the changes, once for two clicks (spec/tasks#hand-over)', async () => {
	const h = await setup(async () => 'Client done, refunds left.');
	await Promise.all([h.handOvers.handOver(h.key, 'codex'), h.handOvers.handOver(h.key, 'codex')]);
	expect(h.providers).toEqual(['codex']);
	expect(h.prompts).toHaveLength(1);
	expect(h.prompts[0]!.command).toMatchObject({ kind: 'prompt', crew: { kind: 'hand-over' } });
	expect(await h.texts()).toEqual([
		['Summary of the conversation', 'Client done, refunds left.'],
		['Changes so far', '"a.ts" | +1 -0'],
	]);
	expect(h.launched()).toBe(1);
});
it('sends the end of the conversation when the summary fails', async () => {
	const h = await setup(async () => {
		throw new Error('no summary');
	});
	await h.handOvers.handOver(h.key, 'codex');
	const [first] = await h.texts();
	expect(first![0]).toBe('End of the conversation');
	expect(first![1]).toContain('User: Move payments');
});
it('refuses the same agent and a running turn without touching the task', async () => {
	const h = await setup(async () => 'x', true);
	await expect(h.handOvers.handOver(h.key, 'codex')).rejects.toThrow('working');
	await expect(h.handOvers.handOver(h.key, 'claude')).rejects.toThrow('cannot be handed over');
	expect(h.prompts).toEqual([]);
	expect(h.launched()).toBe(0);
});
