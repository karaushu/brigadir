import {
	designerTemplateId,
	developerTemplateId,
	foremanTemplateId,
	reviewerTemplateId,
	securityReviewerTemplateId,
	seniorDeveloperTemplateId,
	technicalWriterTemplateId,
	testerTemplateId,
	type AgentTemplate,
	type MessageKey,
} from '@brigadir/core';
import type { StatusTone } from './ui/StatusTile';
/** spec/crew-templates-and-editor#agent-cards: the role guide — the app's advice for each built-in role (spec/crew#model-ladder), no model named (rule 7). */
export const roleGuide: readonly {
	id: string;
	name: string;
	glyph:
		'helmet' | 'code' | 'review' | 'check-pass' | 'note' | 'settings-appearance' | 'scope-lock';
	tone: StatusTone;
	hint: MessageKey;
}[] = [
	{
		id: foremanTemplateId,
		name: 'Foreman',
		tone: 'amber',
		glyph: 'helmet',
		hint: 'Strongest · Medium',
	},
	{
		id: developerTemplateId,
		name: 'Developer',
		tone: 'accent',
		glyph: 'code',
		hint: 'Faster · Medium',
	},
	{
		id: seniorDeveloperTemplateId,
		name: 'Senior developer',
		tone: 'accent',
		glyph: 'code',
		hint: 'Strong · High',
	},
	{
		id: reviewerTemplateId,
		name: 'Reviewer',
		tone: 'teal',
		glyph: 'review',
		hint: "Author's model or stronger",
	},
	{
		id: testerTemplateId,
		name: 'Tester',
		tone: 'green',
		glyph: 'check-pass',
		hint: 'Faster · Medium',
	},
	{
		id: technicalWriterTemplateId,
		name: 'Technical writer',
		tone: 'neutral',
		glyph: 'note',
		hint: 'Faster · Medium',
	},
	{
		id: designerTemplateId,
		name: 'Designer',
		tone: 'purple',
		glyph: 'settings-appearance',
		hint: "Author's model or stronger",
	},
	{
		id: securityReviewerTemplateId,
		name: 'Security reviewer',
		tone: 'red',
		glyph: 'scope-lock',
		hint: 'Strong · High',
	},
];
/** A role's tile: the role guide's for a built-in one, the glyph of its rights for an own one. */
export function roleTile(item: Pick<AgentTemplate, 'id' | 'role' | 'builtin'>) {
	const guide = item.builtin ? roleGuide.find((role) => role.id === item.id) : undefined;
	return guide
		? { glyph: guide.glyph, tone: guide.tone }
		: item.role === 'foreman'
			? { glyph: 'helmet' as const, tone: 'amber' as const }
			: item.role === 'reviewer'
				? { glyph: 'review' as const, tone: 'teal' as const }
				: { glyph: 'code' as const, tone: 'accent' as const };
}
