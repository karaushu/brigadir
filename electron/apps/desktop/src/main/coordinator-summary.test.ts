import { afterEach, expect, it, vi } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CoordinatorFacts } from '@brigadir/core';
import { CoordinatorSummaries } from './coordinator-summary';

const roots: string[] = [];
afterEach(async () => {
	for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
const facts = (title: string): CoordinatorFacts => [
	{ id: 'p1', name: 'b2c', backlog: 0, tasks: [{ id: 't', title, state: 'progress' }] },
];
async function setup() {
	const dataDir = await mkdtemp(join(tmpdir(), 'brigadir-summary-'));
	roots.push(dataDir);
	const write = vi.fn(async (): Promise<string | null> => '{"title":"All is well","text":""}');
	const make = () => new CoordinatorSummaries({ dataDir, write, language: () => 'English' });
	return { dataDir, write, make };
}
it('asks the agent once for the same facts, also after a restart (spec/coordinator#all-projects)', async () => {
	const { write, make } = await setup(),
		first = make();
	const [one, two] = await Promise.all([first.summary(facts('A')), first.summary(facts('A'))]);
	expect(one?.summary.title).toBe('All is well');
	expect(two).toEqual(one);
	const next = make();
	expect(await next.last()).toEqual(one);
	expect(await next.summary(facts('A'))).toEqual(one);
	expect(write).toHaveBeenCalledTimes(1);
	write.mockResolvedValueOnce(null);
	expect(await next.summary(facts('B'))).toBeNull();
	expect(await next.last()).toEqual(one);
	expect((await next.summary(facts('B')))?.key).not.toBe(one?.key);
});
it('remembers each look and starts over from a damaged file (spec/coordinator#while-away)', async () => {
	const { dataDir, make } = await setup(),
		summaries = make();
	expect(await summaries.look('p1', facts('A'))).toBeNull();
	expect((await summaries.look('p1', facts('B')))?.facts).toEqual(facts('A'));
	expect(await summaries.look('*', facts('B'))).toBeNull();
	await writeFile(join(dataDir, 'coordinator.json'), '{');
	expect(await make().look('p1', facts('B'))).toBeNull();
});
