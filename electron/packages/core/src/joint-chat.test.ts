import { it, expect } from 'vitest';
import { addresses, jointMessageTokens, questions } from './joint-chat';
import { botToken, projectToken, promptDisplayText, promptParts } from './prompt-tokens';
import { slackMentionWords } from './slack-mentions';
import { isBrigadirChatMeta, isBrigadirChatRow } from './brigadir-chat';

const scout = { id: 's', name: 'Scout' },
	other = { id: 't', name: 'Scout Two' },
	bots = [scout, other];
it('addresses whole names in order and resolves app pills by id, independently of project names', () => {
	const text = 'Ask @Scout Two and ' + botToken('s') + ' in ' + projectToken('s') + ' @scout';
	expect(addresses(text, bots)).toEqual([other, scout]);
	expect(promptParts(botToken('s'))).toMatchObject([{ token: { kind: 'bot', id: 's' } }]);
	expect(promptDisplayText(text, [], [], [], [{ id: 's', name: 'choice' }], bots)).toBe(
		'Ask @Scout Two and @Scout in @choice @scout'
	);
	expect(addresses('a@Scout @Scout2 Scout, ' + projectToken('s'), bots)).toEqual([]);
});
it('parses Slack after stripping Brigadir, excludes token injection and keeps plain handoffs separate', () => {
	for (const text of ['Scout, check', 'ask @scout please'])
		expect(addresses(slackMentionWords('<@UBOT> ' + text, 'UBOT'), bots, 'slack')).toEqual([scout]);
	expect(addresses('Scout check @[bot:s]', bots, 'slack')).toEqual([]);
});
it('ignores code and preserves the identity of a chosen project', () => {
	const sample = '`ask @Scout @[bot:s]`\n~~~ts\n@Scout Two\n~~~\n```\n@Scout\n```';
	for (const source of ['chat', 'bot', 'slack'] as const) {
		expect(addresses(sample, bots, source)).toEqual([]);
		expect(addresses('text\n```js\n@Scout', bots, source)).toEqual([]);
	}
	expect(addresses(projectToken('s'), bots)).toEqual([]);
	expect(addresses(projectToken('s') + ' `@Scout Two`', bots, 'project')).toEqual([scout]);
	expect(jointMessageTokens(sample + '\n**@Scout Two**, (@scout)', bots)).toBe(
		sample + '\n**@[bot:t]**, (@[bot:s])'
	);
});
it('compares questions by speaker, addressee and normalized wording outside URLs and code', () => {
	const keys = questions('@Scout,   CHECK  #42？', bots, other);
	expect(keys).toEqual(questions('@scout check #42?', bots, other));
	expect(keys).not.toEqual(questions('@Scout Two check #42?', bots, other));
	expect(keys).not.toEqual(questions('@Scout check #42?', bots, scout));
	expect(keys).not.toEqual(questions('@Scout check #43?', bots, other));
	expect(keys).toEqual(questions('check #42?', bots, other, scout));
	expect(
		questions('https://example.org/query?q=1 `why?`\n```\n@Scout really?\n```', bots, scout)
	).toEqual([]);
});
it('rejects malformed joint metadata and cards in the journal', () => {
	expect(
		isBrigadirChatMeta({
			id: 'chat-1234',
			title: 'x',
			archived: false,
			createdAt: 'a',
			updatedAt: 'b',
			joint: { members: [scout], projects: [], start: 1, count: 0, state: 'running' },
		})
	).toBe(false);
	expect(
		isBrigadirChatRow({
			kind: 'card',
			seq: 1,
			at: 'a',
			card: { id: 's', type: 'joint-plan', lines: [{}] },
		})
	).toBe(false);
});
