import type { NotionEvent, GithubEvent, SlackTriggerEvent } from './trigger-sources';
import type { MessageKey } from './messages';
import type { ProjectIconColor } from './project-icon';
import type { BotPermissions, BotTemplateId } from './bots';

/** spec/bots#trigger-sources: what a trigger listens to; the glyph of its row. */
export type BotTriggerSource = 'schedule' | 'github' | 'notion' | 'slack' | 'brigadir';
/** A trigger a template brings: shown off in the New bot sheet (spec/bots#new-bot). */
export type BotTemplateTrigger = {
	source: BotTriggerSource;
	name: MessageKey;
	line: MessageKey;
	event?: NotionEvent | GithubEvent | SlackTriggerEvent;
	task?: boolean;
	fromTasks?: boolean;
};
import { reviewerDefaults, type ReviewerSettings } from './pr-reviewer';
export type BotTemplate = {
	settings?: ReviewerSettings;
	id: BotTemplateId;
	name: MessageKey;
	/** The popup's second line. */
	purpose: MessageKey;
	/** The popup row's glyph (`ui/Glyph`). */
	glyph: 'plus' | 'check-pass' | 'review' | 'schedule' | 'history' | 'file' | 'note';
	/** The instructions a new bot starts with, in the interface language; the person's words from then on. */
	instructions: MessageKey | null;
	permissions: BotPermissions;
	triggers: BotTemplateTrigger[];
	/** spec/bots#main-area: the first chat's three example prompts; `{project}` is the bot's first project. */
	examples: {
		glyph: 'search' | 'history' | 'agents' | 'file' | 'github' | 'schedule' | 'check-pass';
		text: MessageKey;
	}[];
	/** spec/bots#icon: the tile the agent picked for the template — a Lucide icon and colour — and the suggestions beside it. */
	icon: { name: string; color: ProjectIconColor; suggested: string[] };
};

/** spec/bots#templates: the templates, in the popup's order. */
export const botTemplates: readonly BotTemplate[] = [
	{
		id: 'blank',
		name: 'Blank',
		purpose: 'Your own instructions',
		glyph: 'plus',
		instructions: null,
		permissions: 'read',
		triggers: [],
		examples: [
			{ glyph: 'agents', text: 'What can you do?' },
			{ glyph: 'search', text: 'What is up with my tasks in {project}?' },
			{ glyph: 'history', text: 'What changed in {project} this week?' },
		],
		icon: { name: 'bot', color: 'gray', suggested: ['bot', 'sparkles', 'message-circle', 'star'] },
	},
	{
		id: 'prReviewer',
		settings: reviewerDefaults,
		name: 'PR reviewer',
		purpose: 'Reviews PRs, follows fixes, says when a PR is ready',
		glyph: 'review',
		instructions: 'PR reviewer instructions',
		permissions: 'tasks',
		triggers: [
			{
				source: 'github',
				name: 'Review requested',
				event: 'Review requested from you',
				task: true,
				line: 'Requested from you · Start a task',
			},
			{
				source: 'github',
				name: 'PR opened',
				event: 'PR opened',
				task: true,
				fromTasks: true,
				line: 'From Brigadir tasks · Start a task',
			},
			{
				source: 'github',
				name: 'PR ready for review',
				event: 'Ready for review',
				task: true,
				fromTasks: true,
				line: 'From Brigadir tasks · Start a task',
			},
		],
		examples: [
			{ glyph: 'github', text: 'Which PRs are waiting for me?' },
			{ glyph: 'search', text: 'What is left on my open PRs?' },
			{ glyph: 'check-pass', text: 'Suggest a trigger for review requests' },
		],
		icon: {
			name: 'git-pull-request',
			color: 'teal',
			suggested: [
				'eye',
				'git-pull-request',
				'scan-eye',
				'shield-check',
				'bot',
				'radar',
				'inbox',
				'list-checks',
			],
		},
	},
	{
		id: 'ciWatcher',
		name: 'CI watcher',
		purpose: 'Explains CI failures: flaky or caused by a change',
		glyph: 'check-pass',
		instructions: 'CI watcher instructions',
		permissions: 'read',
		triggers: [
			{
				source: 'github',
				name: 'CI failed',
				event: 'CI failed',
				line: 'Your projects · Reply in chat',
			},
			{ source: 'schedule', name: 'CI digest', line: 'Weekdays at 9:00 · Reply in chat' },
			{
				source: 'slack',
				name: 'Slack mentions',
				event: 'Bot mentioned',
				line: 'Bot mentioned · Reply in chat',
			},
		],
		examples: [
			{ glyph: 'check-pass', text: 'Why did CI fail last time?' },
			{ glyph: 'search', text: 'Which tests are flaky?' },
			{ glyph: 'schedule', text: 'Suggest a trigger for CI failures' },
		],
		icon: {
			name: 'activity',
			color: 'red',
			suggested: ['activity', 'siren', 'radar', 'shield-check'],
		},
	},
	{
		id: 'dailyStandup',
		name: 'Daily standup',
		purpose: 'A morning summary of tasks, PRs and CI',
		glyph: 'schedule',
		instructions: 'Daily standup instructions',
		permissions: 'read',
		triggers: [
			{ source: 'schedule', name: 'Morning summary', line: 'Weekdays at 9:30 · Reply in chat' },
		],
		examples: [
			{ glyph: 'history', text: 'What happened yesterday?' },
			{ glyph: 'agents', text: 'What is blocked right now?' },
			{ glyph: 'schedule', text: 'Suggest a morning schedule' },
		],
		icon: {
			name: 'sunrise',
			color: 'yellow',
			suggested: ['sunrise', 'coffee', 'calendar', 'list-checks'],
		},
	},
	{
		id: 'releaseNotes',
		name: 'Release notes',
		purpose: 'Drafts release notes from merged PRs',
		glyph: 'history',
		instructions: 'Release notes instructions',
		permissions: 'read',
		triggers: [
			{
				source: 'github',
				name: 'PR merged (event)',
				event: 'PR merged',
				line: 'Your projects · Reply in chat',
			},
			{ source: 'schedule', name: 'Release notes draft', line: 'Fridays at 17:00 · Reply in chat' },
		],
		examples: [
			{ glyph: 'file', text: 'Draft release notes for this week' },
			{ glyph: 'history', text: 'What was merged since the last release?' },
			{ glyph: 'schedule', text: 'Suggest a weekly schedule' },
		],
		icon: {
			name: 'scroll-text',
			color: 'green',
			suggested: ['scroll-text', 'megaphone', 'tag', 'newspaper'],
		},
	},
	{
		id: 'docsUpkeep',
		name: 'Docs upkeep',
		purpose: 'Finds docs that need an update after merges',
		glyph: 'file',
		instructions: 'Docs upkeep instructions',
		permissions: 'tasks',
		triggers: [
			{
				source: 'github',
				name: 'PR merged (event)',
				event: 'PR merged',
				task: true,
				line: 'Your projects · Start a task',
			},
			{ source: 'schedule', name: 'Weekly docs check', line: 'Mondays at 10:00 · Reply in chat' },
		],
		examples: [
			{ glyph: 'file', text: 'Which docs need an update?' },
			{ glyph: 'history', text: 'What changed in {project} this week?' },
			{ glyph: 'github', text: 'Suggest a trigger for merged PRs' },
		],
		icon: {
			name: 'book-open',
			color: 'purple',
			suggested: ['book-open', 'file-text', 'notebook-pen', 'library'],
		},
	},
	{
		id: 'notionTriage',
		name: 'Notion triage',
		purpose: 'Sorts new Notion tasks by project and priority',
		glyph: 'note',
		instructions: 'Notion triage instructions',
		permissions: 'read',
		triggers: [
			{ source: 'notion', event: 'New page', name: 'New page', line: 'A database · Reply in chat' },
			{
				source: 'notion',
				event: 'Assigned to {bot}',
				name: 'Assigned to {bot}',
				line: 'A database · Reply in chat',
			},
		],
		examples: [
			{ glyph: 'search', text: 'Which new tasks need a project?' },
			{ glyph: 'agents', text: 'What is assigned to me?' },
			{ glyph: 'schedule', text: 'Suggest a trigger for new pages' },
		],
		icon: { name: 'inbox', color: 'orange', suggested: ['inbox', 'list-filter', 'tags', 'kanban'] },
	},
];
export function botTemplate(id: BotTemplateId): BotTemplate {
	return botTemplates.find((item) => item.id === id) ?? botTemplates[0]!;
}
