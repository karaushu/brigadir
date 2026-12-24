import { create } from 'zustand';
import {
	noPlanNotes,
	planEditsPrompt,
	planFeedbackPrompt,
	samePlanText,
	t,
	type Locale,
	type PlanNotes,
} from '@brigadir/core';

/**
 * spec/chat-turns-plans-and-questions#plan-notes: comments and answers on a plan that waits, by its request, in the window's memory: the card in the chat and
 * the plan's tab show the same ones.
 */
export const usePlanNotes = create<{ byRequest: Record<string, PlanNotes> }>(() => ({
	byRequest: {},
}));
export const planNotesOf =
	(requestId: string) => (state: { byRequest: Record<string, PlanNotes> }) =>
		state.byRequest[requestId] ?? noPlanNotes;
export function setPlanNotes(requestId: string, notes: PlanNotes) {
	usePlanNotes.setState((state) => ({ byRequest: { ...state.byRequest, [requestId]: notes } }));
}
export function clearPlanNotes(requestId: string) {
	usePlanNotes.setState((state) => {
		const { [requestId]: _sent, ...byRequest } = state.byRequest;
		return { byRequest };
	});
}
/** The one prompt that sends the person's edits of the text and their notes; `null` when there is nothing to send (English, rule 12). */
export function planAnswerPrompt(
	text: string,
	copy: string | null,
	lines: readonly string[]
): string | null {
	const list = lines.map((line) => `- ${line.replace(/\n/g, '\n  ')}`).join('\n');
	if (copy !== null && !samePlanText(copy, text))
		return planEditsPrompt(
			list ? `${copy.trimEnd()}\n\n## My notes on this version\n\n${list}` : copy
		);
	return list ? planFeedbackPrompt(list) : null;
}
/** `Send edits`, with how many notes it carries. */
export const sendEditsLabel = (locale: Locale, notes: number) =>
	notes ? t(locale, 'Send edits · {n}').replace('{n}', String(notes)) : t(locale, 'Send edits');
