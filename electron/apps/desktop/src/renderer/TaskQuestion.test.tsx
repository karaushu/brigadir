import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { QuickAskEvent } from '@brigadir/core';
import { askTaskQuestion, openTaskQuestion, taskQuestionText } from './TaskQuestion';
import { ComposerSend } from './ComposerSend';
import { useQuickAsk } from './quick-ask-store';

const key = { projectId: 'p', id: 't' },
	threads = () => Object.values(useQuickAsk.getState().threads);
let emit: (event: QuickAskEvent) => void = () => {};
const bridge = {
	onQuickAskEvent: (listener: (event: QuickAskEvent) => void) => {
		emit = listener;
	},
	askTaskQuestion: vi.fn(async () => {}),
	askQuickFollowUp: vi.fn(async () => {}),
	closeQuickQuestion: vi.fn(async () => {}),
};
beforeEach(() => vi.stubGlobal('window', { brigadir: bridge }));
afterEach(() => vi.unstubAllGlobals());

const finish = (text: string) => {
	const { id } = threads()[0]!;
	emit({ id, kind: 'started', provider: 'claude', forked: true, readOnly: true, lockedBy: null });
	emit({ id, kind: 'text', text });
	emit({ id, kind: 'done', milliseconds: 10, stopped: false });
};

it('asks once at a time, follows up in the same session and starts over on a new quote', () => {
	expect(askTaskQuestion(key, '  ', 'en')).toBe(false);
	expect(askTaskQuestion(key, 'Why a limit?', 'en')).toBe(true);
	expect(bridge.askTaskQuestion).toHaveBeenCalledWith(
		key,
		expect.objectContaining({ question: 'Why a limit?', quote: null, language: 'en' })
	);
	// The first answer is still on its way.
	expect(askTaskQuestion(key, 'And then?', 'en')).toBe(false);
	finish('Because.');
	expect(askTaskQuestion(key, 'And then?', 'en')).toBe(true);
	expect(bridge.askQuickFollowUp).toHaveBeenCalledWith(key, threads()[0]!.id, 'And then?');
	finish('Nothing.');
	expect(taskQuestionText(threads()[0]!.turns)).toBe(
		'Question: Why a limit?\nAnswer:\nBecause.\n\nQuestion: And then?\nAnswer:\nNothing.'
	);
	// The session closed: the next one is told the answers above, and they stay in the window.
	const { id } = threads()[0]!;
	expect(askTaskQuestion(key, 'Sure?', 'en')).toBe(true);
	emit({ id, kind: 'failed', message: 'gone', quota: false });
	expect(askTaskQuestion(key, 'Sure?', 'en')).toBe(true);
	expect(bridge.askTaskQuestion).toHaveBeenLastCalledWith(
		key,
		expect.objectContaining({ question: 'Sure?', quote: expect.stringContaining('Because.') })
	);
	expect(threads()[0]!.turns.map((turn) => turn.question)).toEqual([
		'Why a limit?',
		'And then?',
		'Sure?',
	]);
	finish('Yes.');
	openTaskQuestion(key, 'const limit = 5');
	expect(askTaskQuestion(key, 'Who set it?', 'en')).toBe(true);
	expect(bridge.askTaskQuestion).toHaveBeenLastCalledWith(
		key,
		expect.objectContaining({ question: 'Who set it?', quote: 'const limit = 5' })
	);
	expect(threads()[0]!.turns).toHaveLength(1);
});

it('puts a chevron beside Send only where a quick question can be asked and there is text', () => {
	const send = (filled: boolean, onQuick?: () => void) =>
		renderToStaticMarkup(
			<ComposerSend
				locale="en"
				busy={false}
				steers={false}
				filled={filled}
				stopDisabled
				sendDisabled={!filled}
				stopShortcut={undefined}
				queueShortcut={undefined}
				onStop={() => {}}
				onSendNow={() => {}}
				onQueue={() => {}}
				onQuick={onQuick}
			/>
		);
	expect(send(true, () => {})).toContain('Ways to send');
	expect(send(false, () => {})).not.toContain('Ways to send');
	expect(send(true)).not.toContain('Ways to send');
});
