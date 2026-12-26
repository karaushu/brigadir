import { expect, it } from 'vitest';
import { appendFile, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dayKey, type AgentTask, type SessionEvent } from '@brigadir/core';
import { SessionStore } from './session';
import { TokenSpendReader } from './token-spend';

const now = new Date(2026, 11, 26, 15).getTime(),
	ago = (days: number) => new Date(2026, 11, 26 - days, 12).toISOString(),
	model = (name: string) => [
		{
			id: 'model',
			name: 'Model',
			category: 'model',
			description: null,
			kind: 'select' as const,
			value: name.toLowerCase(),
			choices: [{ value: name.toLowerCase(), name, description: null, group: null }],
		},
	],
	usage = (input: number): SessionEvent => ({
		kind: 'turn.usage',
		input,
		output: 1,
		cacheRead: 5000,
		cacheWrite: 0,
	});

it('sums journals by day and model, crew members under their root', async () => {
	const root = await mkdtemp(join(tmpdir(), 'brigadir-token-spend-'));
	try {
		const store = await SessionStore.at(join(root, 'data')),
			project = await store.addProject(root),
			lead = await store.createTask(project.id, 'Lead', 'claude'),
			worker = {
				...(await store.createTask(project.id, 'Worker', 'codex')),
				crewTaskId: lead.id,
			} as AgentTask,
			quiet = await store.createTask(project.id, 'Quiet', 'claude'),
			old = await store.createTask(project.id, 'Old', 'claude'),
			path = async (task: AgentTask) => join(await store.taskDir(task), 'events.jsonl'),
			seq = new Map<string, number>(),
			line = (task: AgentTask, at: string, event: SessionEvent) => {
				const next = (seq.get(task.id) ?? 0) + 1;
				seq.set(task.id, next);
				return `${JSON.stringify({ schemaVersion: 1, seq: next, at, event })}\n`;
			},
			tasks = [lead, worker, quiet, old],
			reader = new TokenSpendReader(),
			rows = async () => (await reader.read(store, tasks, now)).rows;
		await writeFile(
			await path(lead),
			line(lead, ago(70), usage(900)) +
				line(lead, ago(3), { kind: 'options.changed', options: model('Opus') }) +
				line(lead, ago(3), usage(99)) +
				line(lead, ago(3), usage(199)) +
				line(lead, ago(1), { kind: 'options.changed', options: model('Haiku') }) +
				'not json "kind":"turn.usage"\n' +
				line(lead, ago(1), usage(9))
		);
		await writeFile(await path(worker), line(worker, ago(1), usage(49)));
		await writeFile(await path(old), line(old, ago(2), usage(5)));
		const stale = new Date(2026, 5, 1);
		await utimes(await path(old), stale, stale);
		expect(await rows()).toEqual([
			{ ...opus(lead), tokens: 300 },
			{ ...opus(lead), day: dayKey(Date.parse(ago(1))), model: 'Haiku', tokens: 10 },
			{
				...opus(lead),
				day: dayKey(Date.parse(ago(1))),
				provider: 'codex',
				model: null,
				tokens: 50,
			},
		]);
		// A grown journal keeps its model; a half-written line waits for its end.
		const next = line(lead, ago(0), usage(19));
		await appendFile(await path(lead), next.slice(0, 40));
		expect(await rows()).toHaveLength(3);
		await appendFile(await path(lead), next.slice(40));
		expect(await rows()).toContainEqual({
			...opus(lead),
			day: '2026-12-26',
			model: 'Haiku',
			tokens: 20,
		});
		await rm(await path(lead));
		expect(await rows()).toHaveLength(1);
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});
const opus = (task: AgentTask) => ({
	projectId: task.projectId,
	taskId: task.id,
	day: dayKey(Date.parse(ago(3))),
	provider: 'claude',
	model: 'Opus',
});
