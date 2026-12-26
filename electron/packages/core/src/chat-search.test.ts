import { describe, expect, it } from 'vitest';
import { chatHit, chatQuery, chatSearchReady, chatSnippet, wordStartAt } from './chat-search';

describe('spec/search-menus-and-commands#search-chats', () => {
	it('waits for three characters and only on All and Agents', () => {
		expect(chatSearchReady('po ', 'all')).toBe(false);
		expect(chatSearchReady('port', 'all')).toBe(true);
		expect(chatSearchReady('port', 'agents')).toBe(true);
		expect(chatSearchReady('port', 'files')).toBe(false);
	});
	it('matches only from the start of a word, in any language', () => {
		expect(wordStartAt('the report is ready', 'port')).toBe(-1);
		expect(wordStartAt('report the Ports', 'port')).toBe(11);
		expect(wordStartAt('перезапуск і запуск', 'запуск')).toBe(13);
		expect(wordStartAt('see .env', '.env')).toBe(4);
	});
	it('cuts one line around the match and marks it', () => {
		const text = `${'слово '.repeat(20)}платіж не пройшов ${'далі '.repeat(60)}`,
			found = chatSnippet(text, 'платіж')!;
		expect(found.snippet.startsWith('…слово')).toBe(true);
		expect(found.snippet.endsWith('…')).toBe(true);
		expect(found.snippet.slice(...found.range)).toBe('платіж');
		expect(found.snippet.length).toBeLessThanOrEqual(162);
	});
	it('shows the newest message of a chat and counts the rest', () => {
		const messages = [
			{ at: '1', text: 'fix the refund' },
			{ at: '2', text: 'nothing' },
			{ at: '3', text: 'refund fixed' },
		];
		expect(chatHit({ projectId: 'p', id: 't' }, messages, chatQuery(' Refund '))).toMatchObject({
			taskId: 't',
			at: '3',
			count: 2,
			snippet: 'refund fixed',
		});
		expect(chatHit({ projectId: 'p', id: 't' }, messages, 'invoice')).toBeNull();
	});
});
