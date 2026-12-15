import { expect, it } from 'vitest';
import type { QueuedPrompt, SessionEvent } from '@brigadir/core';
import { takesComposerText } from './composer-seed';
const started = (text: string, queuedPromptId?: string): SessionEvent => ({
	kind: 'turn.started',
	text,
	...(queuedPromptId ? { queuedPromptId } : {}),
});
const queued = (command: QueuedPrompt['command']): SessionEvent => ({
	kind: 'prompt.queued',
	prompt: { id: 'q1', command, attachments: [] },
});
it('a turn of its own takes the text it sent', () => {
	expect(takesComposerText(started('fix the build'), 'fix the build', undefined)).toBe(true);
	expect(takesComposerText(started('fix the build'), 'fix the build', 'another prompt')).toBe(true);
});
it('a turn of its own leaves a different text', () => {
	expect(takesComposerText(started('fix the build'), 'fix the tests', undefined)).toBe(false);
	expect(takesComposerText(started('fix the build'), 'fix the tests', 'fix the tests')).toBe(false);
});
it('a turn started from the queue takes the stored prompt', () => {
	expect(takesComposerText(started('fix the build', 'q1'), 'fix the build', 'fix the build')).toBe(
		true
	);
});
it('a turn started from the queue leaves a text that is not the stored prompt', () => {
	expect(takesComposerText(started('fix the build', 'q1'), 'fix the build', undefined)).toBe(false);
	expect(takesComposerText(started('fix the build', 'q1'), 'fix the build', 'another prompt')).toBe(
		false
	);
});
it('a turn started from the queue leaves a text other than its own', () => {
	expect(takesComposerText(started('fix the build', 'q1'), 'fix the tests', 'fix the tests')).toBe(
		false
	);
});
it('a queued prompt takes the stored prompt', () => {
	expect(
		takesComposerText(
			queued({ kind: 'prompt', text: 'fix the build' }),
			'fix the build',
			'fix the build'
		)
	).toBe(true);
});
it('a queued prompt leaves a text that is not the stored prompt', () => {
	const event = queued({ kind: 'prompt', text: 'fix the build' });
	expect(takesComposerText(event, 'fix the build', undefined)).toBe(false);
	expect(takesComposerText(event, 'fix the build', 'another prompt')).toBe(false);
	expect(takesComposerText(event, 'fix the tests', 'fix the tests')).toBe(false);
});
it('a queued review takes nothing', () => {
	const event = queued({
		kind: 'submitReview',
		text: 'fix the build',
		review: { id: 'r1', comments: [] },
	});
	expect(takesComposerText(event, 'fix the build', 'fix the build')).toBe(false);
});
it('an empty composer gives nothing', () => {
	expect(takesComposerText(started(''), '', undefined)).toBe(false);
	expect(takesComposerText(started('', 'q1'), '', '')).toBe(false);
	expect(takesComposerText(queued({ kind: 'prompt', text: '' }), '', '')).toBe(false);
});
it('another event takes nothing', () => {
	const event: SessionEvent = { kind: 'host.stopped', reason: 'fix the build' };
	expect(takesComposerText(event, 'fix the build', 'fix the build')).toBe(false);
});
