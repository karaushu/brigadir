import { expect, it } from 'vitest';
import { messageText, withItem, type ContextItem } from './message-context';

const task: ContextItem = {
	kind: 'task',
	id: 't1',
	projectId: 'p1',
	title: 'Pay later',
	project: 'choice',
};
it('puts what was added before the text, each once, ten at most (spec/remote-access-and-mobile#phone-bot-context)', () => {
	const pr: ContextItem = {
		kind: 'pr',
		projectId: 'p1',
		scopeId: 's1',
		number: 421,
		title: 'X',
		project: 'choice',
	};
	expect(withItem([task], { ...task })).toHaveLength(1);
	const items = withItem([pr], task);
	expect(messageText(items, ['a1'], ' check ')).toBe(
		'@[pr:p1:s1:421]\n@[task:t1]\n@[att:a1]\ncheck'
	);
	expect(messageText([task], [], '  ')).toBe('@[task:t1]');
	const many = Array.from({ length: 12 }, (_, index) => ({ ...task, id: `t${index}` }));
	expect(many.reduce<ContextItem[]>(withItem, [])).toHaveLength(10);
});
