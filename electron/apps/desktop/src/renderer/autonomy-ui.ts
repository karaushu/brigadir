import {
	autonomyLevelLabel,
	autonomyPresets,
	autonomyShare,
	autonomyTable,
	t,
	type AutonomyLevel,
	type AutonomyPoint,
	type AutonomySettings,
	type AutonomyTable,
	type Locale,
	type MessageKey,
} from '@brigadir/core';

/** spec/autonomy#tile: the needle of a preset; Custom's stands at the share of points its table gives away from the person. */
const presetShare = { off: 0, light: 0.2, medium: 0.6, full: 1 } as const;
export function autonomyGaugeShare(level: AutonomyLevel, custom: AutonomyTable | null): number {
	return level === 'custom' ? autonomyShare(autonomyTable('custom', custom)) : presetShare[level];
}
/** spec/autonomy#tile, spec/autonomy#task-level: the levels a list offers — the presets, and Custom once the table exists. */
export function autonomyChoices(custom: AutonomyTable | null): AutonomyLevel[] {
	return custom ? [...autonomyPresets, 'custom'] : [...autonomyPresets];
}
export function autonomyLevelName(locale: Locale, level: AutonomyLevel): string {
	return t(locale, autonomyLevelLabel[level]);
}
/** The global settings as a window knows them before the first appearance arrives: Off, no table. */
export const autonomyFallback: Pick<AutonomySettings, 'level' | 'custom' | 'projects'> = {
	level: 'off',
	custom: null,
};
/** spec/autonomy#points: the decision points by their names in Settings and in the chat's rows. */
export const autonomyPointLabel = {
	plan: 'Plan approval',
	planDisputes: 'Open findings of the plan review',
	gaps: 'Gaps in the ticket',
	questions: "The agent's question",
	hire: 'Hiring workers',
	model: 'A model outside the roles',
	codeDisputes: 'Open findings of a code review',
	workerQuestions: "A worker's question nobody answered",
	pullRequest: 'Opening the pull request',
	ci: 'A failed CI check',
	budget: 'The task budget',
	prComments: 'PR review comments',
} as const satisfies Record<AutonomyPoint, MessageKey>;
