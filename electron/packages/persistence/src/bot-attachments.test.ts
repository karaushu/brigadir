import { expect, it } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Attachments, SessionStore } from './index';

// spec/bots#agent: a bot's chat lives in `bots/<bot>/chats/<id>/` and keeps its attachments there; Brigadir's stay in `assistant/chats/`.
it('keeps a bot chat’s attachments in the bot’s chat folder, only while the chat exists', async () => {
	const root = await mkdtemp(join(tmpdir(), 'brigadir-bot-attachments-'));
	try {
		const store = await SessionStore.at(join(root, 'data'));
		const assets = new Attachments(store);
		const chat = { chat: 'brigadir' as const, id: '0b1c2d3e-0000-4000-8000-000000000002' };
		const add = () => assets.create(chat, { kind: 'text', name: 'a.ts', text: 'ref' });
		// No bots folder at all, then a bot without that chat: the chat is gone.
		await expect(add()).rejects.toThrow('gone');
		await mkdir(join(store.root, 'bots', 'scout-1', 'chats'), { recursive: true });
		await writeFile(join(store.root, 'bots', 'bots.json'), '{}');
		await expect(add()).rejects.toThrow('gone');
		// A folder without chat.json is not a chat.
		await mkdir(join(store.root, 'bots', 'scout-1', 'chats', chat.id), { recursive: true });
		await expect(add()).rejects.toThrow('gone');
		await writeFile(join(store.root, 'bots', 'scout-1', 'chats', chat.id, 'chat.json'), '{}');
		const one = await add();
		const read = await assets.read(chat, one.id);
		expect(read.path).toContain(join('bots', 'scout-1', 'chats', chat.id, 'attachments', one.id));
		expect(read.input).toEqual({ kind: 'text', name: 'a.ts', text: 'ref' });
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});

it('keeps Brigadir’s chat in assistant/ first, and finds a chat under any bot', async () => {
	const root = await mkdtemp(join(tmpdir(), 'brigadir-bot-attachments-'));
	try {
		const store = await SessionStore.at(join(root, 'data'));
		const assets = new Attachments(store);
		const brigadir = { chat: 'brigadir' as const, id: '0b1c2d3e-0000-4000-8000-000000000003' };
		const second = { chat: 'brigadir' as const, id: '0b1c2d3e-0000-4000-8000-000000000004' };
		await mkdir(join(store.root, 'assistant', 'chats', brigadir.id), { recursive: true });
		await writeFile(join(store.root, 'assistant', 'chats', brigadir.id, 'chat.json'), '{}');
		for (const bot of ['aaa', 'zzz'])
			await mkdir(join(store.root, 'bots', bot, 'chats'), { recursive: true });
		await mkdir(join(store.root, 'bots', 'zzz', 'chats', second.id), { recursive: true });
		await writeFile(join(store.root, 'bots', 'zzz', 'chats', second.id, 'chat.json'), '{}');
		const one = await assets.create(brigadir, { kind: 'text', name: 'a', text: 'b' });
		const two = await assets.create(second, { kind: 'text', name: 'c', text: 'd' });
		expect((await assets.read(brigadir, one.id)).path).toContain(
			join('assistant', 'chats', brigadir.id, 'attachments')
		);
		expect((await assets.read(second, two.id)).path).toContain(
			join('bots', 'zzz', 'chats', second.id, 'attachments')
		);
		// One chat's attachment is not another's.
		await expect(assets.read(second, one.id)).rejects.toThrow();
		await expect(
			assets.create({ chat: 'brigadir', id: '../x' } as never, {
				kind: 'text',
				name: 'a',
				text: 'b',
			})
		).rejects.toThrow();
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});
