import { afterEach, beforeEach, expect, it } from 'vitest';
import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zstdCompressSync } from 'node:zlib';
import { StoredChats } from './stored-chats';

let root: string;
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), 'brigadir-stored-chats-'));
});
afterEach(() => rm(root, { recursive: true, force: true }));
const jsonl = (records: unknown[]) => records.map((item) => `${JSON.stringify(item)}\n`).join('');
const stored = () =>
	new StoredChats(() => ({ claude: join(root, 'claude'), codex: join(root, 'codex') }));
async function put(path: string, content: string | Buffer) {
	await mkdir(join(root, path, '..'), { recursive: true });
	await writeFile(join(root, path), content);
	return join(root, path);
}
const claude = (
	id: string,
	type: 'user' | 'assistant',
	uuid: string,
	at: string,
	content: unknown,
	patch: Record<string, unknown> = {}
) => ({
	type,
	uuid,
	timestamp: at,
	sessionId: id,
	cwd: '/p/choice',
	gitBranch: 'main',
	entrypoint: 'cli',
	isSidechain: false,
	message: { role: type, ...(type === 'assistant' ? { id: `m-${uuid}` } : {}), content },
	...patch,
});
const codex = (id: string, originator: string, prompt: string) => [
	{
		timestamp: '2026-12-25T10:00:00.000Z',
		type: 'session_meta',
		payload: { id, cwd: '/p/kit', originator, source: 'vscode', git: { branch: 'deps' } },
	},
	{
		timestamp: '2026-12-25T10:00:01.000Z',
		type: 'event_msg',
		payload: {
			type: 'item_completed',
			item: { type: 'UserMessage', id: 'u1', content: [{ type: 'text', text: prompt }] },
		},
	},
	{
		timestamp: '2026-12-25T10:00:02.000Z',
		type: 'event_msg',
		payload: { type: 'item_completed', item: { type: 'AgentMessage', id: 'a1', content: [] } },
	},
];

it('reads a Claude Code conversation: its first prompt, the last branch and the talk alone', async () => {
	const path = await put(
		'claude/projects/-p-choice/c1.jsonl',
		jsonl([
			claude('c1', 'user', 'u0', '2026-12-26T07:00:00.000Z', '<command-name>/clear</command-name>'),
			claude('c1', 'user', 'u1', '2026-12-26T07:00:01.000Z', 'Why is\nthe report slow'),
			claude('c1', 'assistant', 'a1', '2026-12-26T07:00:02.000Z', [{ type: 'text', text: 'Hm' }]),
			claude('c1', 'user', 'r1', '2026-12-26T07:00:03.000Z', [
				{ type: 'tool_result', tool_use_id: 'x', content: 'out' },
			]),
			claude('c1', 'user', 'u2', '2026-12-26T07:00:04.000Z', 'more', { gitBranch: 'fix' }),
		]) + '{"half'
	);
	const chats = stored(),
		[chat] = await chats.list();
	expect(chat).toMatchObject({
		provider: 'claude',
		id: 'c1',
		title: 'Why is the report slow',
		cwd: '/p/choice',
		branch: 'fix',
		messages: 3,
		at: '2026-12-26T07:00:04.000Z',
		terminal: true,
	});
	expect((await chats.times(chat!)).get('m-a1')).toBe('2026-12-26T07:00:02.000Z');
	// A changed file is read again; the name the person gave wins.
	await appendFile(path, `\n${JSON.stringify({ type: 'custom-title', customTitle: 'Report' })}\n`);
	expect((await chats.list())[0]!.title).toBe('Report');
});
it('reads Codex rollouts, plain and packed, with the names Codex gave them', async () => {
	await put(
		'codex/sessions/2026/12/25/rollout-a.jsonl',
		jsonl(codex('x1', 'codex-tui', 'Update the deps'))
	);
	await put(
		'codex/sessions/2026/12/24/rollout-b.jsonl.zst',
		zstdCompressSync(Buffer.from(jsonl(codex('x2', 'codex-tui', 'Packed'))))
	);
	await put('codex/session_index.jsonl', jsonl([{ id: 'x1', thread_name: 'Deps in kit' }]));
	const chats = await stored().list();
	expect(chats.map(({ id, title }) => [id, title]).sort()).toEqual([
		['x1', 'Deps in kit'],
		['x2', 'Packed'],
	]);
	expect(chats[0]).toMatchObject({ cwd: '/p/kit', branch: 'deps', messages: 2, terminal: true });
});
it('tells a terminal from an extension or an app, and leaves out what it cannot read', async () => {
	await put(
		'codex/sessions/2026/12/25/rollout-a.jsonl',
		jsonl(codex('x1', 'codex_vscode', 'From an editor'))
	);
	await put(
		'claude/projects/-p/c2.jsonl',
		jsonl([claude('c2', 'user', 'u', '2026-12-26T07:00:00.000Z', 'hi', { entrypoint: 'sdk-ts' })])
	);
	await put('claude/projects/-p/broken.jsonl', 'not json "role":"user"\n');
	await put('codex/sessions/2026/12/25/rollout-c.jsonl.zst', 'not packed');
	expect((await stored().list()).map(({ id, terminal }) => [id, terminal]).sort()).toEqual([
		['c2', false],
		['x1', false],
	]);
});
it('only reads: the files stay byte for byte', async () => {
	const text = jsonl([claude('c1', 'user', 'u', '2026-12-26T07:00:00.000Z', 'hi')]);
	const path = await put('claude/projects/-p/c1.jsonl', text);
	const chats = stored();
	await chats.times((await chats.list())[0]!);
	expect(await readFile(path, 'utf8')).toBe(text);
	expect(await new StoredChats(() => ({ claude: '/no', codex: '/no' })).list()).toEqual([]);
});
