import { expect, it } from 'vitest';
import { planPromptEdits, planPromptFeedback } from '@brigadir/core';
import {
	clearPlanNotes,
	planAnswerPrompt,
	planNotesOf,
	setPlanNotes,
	usePlanNotes,
} from './plan-notes';

it('sends notes as feedback, edits as edits, and both together (spec/chat-turns-plans-and-questions#plan-notes)', () => {
	expect(planAnswerPrompt('# A', '# A\n', [])).toBeNull();
	expect(planAnswerPrompt('# A', null, [])).toBeNull();
	expect(planPromptFeedback(planAnswerPrompt('# A', null, ['On "B": x\ny'])!)).toBe(
		'- On "B": x\n  y'
	);
	expect(planPromptEdits(planAnswerPrompt('# A', '# C', [])!)).toBe('# C');
	expect(planPromptEdits(planAnswerPrompt('# A', '# C', ['On "B": x'])!)).toBe(
		'# C\n\n## My notes on this version\n\n- On "B": x'
	);
});
it('keeps the notes of each request apart', () => {
	setPlanNotes('r1', { comments: { A: 'x' }, picks: {} });
	expect(planNotesOf('r1')(usePlanNotes.getState()).comments).toEqual({ A: 'x' });
	expect(planNotesOf('r2')(usePlanNotes.getState()).comments).toEqual({});
	clearPlanNotes('r1');
	expect(planNotesOf('r1')(usePlanNotes.getState()).comments).toEqual({});
});
