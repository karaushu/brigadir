import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { t, brigadirBot, type BotView, type AgentTask } from '@brigadir/core';
import { ReviewerSettings } from './ReviewerSettings';
import { AllBots, BotOverview } from './BotOverview';

const at = '2026-01-01T10:00:00Z';
const tasks: AgentTask[] = [
	{ projectId: 'p', id: 'a', title: 'Build', startedBy: { bot: 'scout' }, status: 'working' },
	{ projectId: 'p', id: 'b', title: 'Wait', startedBy: { bot: 'scout' }, status: 'queued' },
];
const props = {
	locale: 'en' as const,
	projects: [],
	tasks,
	onOpenChat: () => {},
	bots: [],
	onOpenBot: () => {},
	onOpenTask: () => {},
};
const view: BotView = {
	bot: {
		...brigadirBot(null),
		id: 'scout',
		name: 'Scout',
		template: 'ciWatcher',
		folded: { needs: ['old'] },
		visited: Date.parse(at) - 1,
	},
	chats: [],
	archived: [],
	requests: [{ kind: 'question', title: 'Which branch?', id: 'q', at, chat: 'c' }],
	activity: [
		...tasks.map((task) => ({
			kind: 'started-task' as const,
			source: 'chat',
			outcome: task.title,
			task,
			at,
		})),
		{ kind: 'failed', at, source: 'chat', outcome: 'Offline' },
		{
			kind: 'replied',
			at: new Date(Date.parse(at) - 1).toISOString(),
			source: 'chat',
			outcome: 'Old',
		},
	],
};
describe('spec/bots#overview', () => {
	it('opens for a fresh request, limits recent activity and leaves template triggers out', () => {
		const html = renderToStaticMarkup(
			<BotOverview {...props} view={view} wide={false} onTriggers={() => {}} />
		);
		expect([...html.matchAll(/data-bot-section="([^"]+)"/g)].map((match) => match[1])).toEqual([
			'needs',
			'activity',
			'progress',
			'waiting',
		]);
		expect(html).toMatch(/data-bot-section="needs".*?aria-expanded="true"/);
		expect(html.match(/data-bot-activity=/g)).toHaveLength(3);
		expect(html).toContain('View all');
		expect(html).toContain('Which branch?');
	});
	it('shows distinct requests and factual counts since the visit, without waiting work', () => {
		const html = renderToStaticMarkup(
			<AllBots
				{...props}
				state={{ bots: [view, { ...view, bot: brigadirBot(null), activity: [] }] }}
			/>
		);
		expect(html.match(/data-bot-request=/g)).toHaveLength(1);
		expect(html).toContain('Scout');
		expect(html).toContain('Started a task · 2');
		expect(html).not.toContain('Replied in chat');
		expect(html).toContain('data-bot-task="a"');
		expect(html).not.toContain('data-bot-task="b"');
	});
	it('uses retained counts and running tasks outside the activity window', () => {
		const historical = {
			...view,
			activity: view.activity.slice(2),
			startedTasks: [{ projectId: 'p', id: 'a' }],
			sinceVisit: { replied: 420, failed: 1 },
		};
		const html = renderToStaticMarkup(<AllBots {...props} state={{ bots: [historical] }} />);
		expect(html).toContain('Replied in chat · 420');
		expect(html).toContain('data-bot-task="a"');
	});
	it('keeps ongoing work visible even when the recent journal is empty', () => {
		const html = renderToStaticMarkup(
			<BotOverview
				{...props}
				wide={false}
				view={{ ...view, activity: [], requests: [], startedTasks: [{ projectId: 'p', id: 'a' }] }}
				onTriggers={() => {}}
			/>
		);
		expect(html).toContain('data-bot-task="a"');
		expect(html).not.toContain('Nothing here yet');
	});
	it('lists the other bots after Brigadir’s requests, before activity', () => {
		const main = { ...view, bot: brigadirBot(null) };
		const html = renderToStaticMarkup(
			<BotOverview {...props} view={main} bots={[main, view]} wide={false} onTriggers={() => {}} />
		);
		expect(html).toMatch(
			/data-bot-section="needs".*data-bot-section="bots".*Scout.*data-bot-section="activity"/
		);
		expect(html).toContain('Bots · 1');
	});
	it('shows Slack setup outside an empty roster and describes the destination and origin of handoffs', () => {
		const main: BotView = {
			bot: brigadirBot(null),
			missingCustomize: true,
			chats: [],
			archived: [],
			activity: [],
		};
		const html = (view: BotView) =>
			renderToStaticMarkup(
				<BotOverview
					{...props}
					view={view}
					wide={false}
					onTriggers={() => {}}
					onOpenSlack={() => {}}
				/>
			);
		expect(html(main)).toMatch(/data-banner="s".*chat:write.customize.*Open setup/);
		const event = {
			at,
			kind: 'handed-over' as const,
			destination: 'Scout',
			outcome: 'Review #418',
		};
		const recent = html({
			...main,
			activity: [
				{ ...event, source: 'chat' },
				{ ...event, channel: 'choice-dev', source: 'slack' },
			],
		});
		expect(recent).toContain('Handed a request to Scout');
		expect(recent).toContain('Slack · #choice-dev · Review #418');
		expect(recent).toContain('Chat · Review #418');
	});
	it('renders the localized failure state', () => {
		expect(
			renderToStaticMarkup(<AllBots {...props} locale="uk" state={{ error: true, bots: [] }} />)
		).toContain('Не вдалося завантажити ботів.');
	});
});
it('shows a running joint chat even on an empty Overview and only once across bots', () => {
	const bots: BotView[] = [brigadirBot(null), view.bot].map((bot) => ({
		bot,
		activity: [],
		archived: [],
		chats: [
			{
				id: 'chat-1234',
				createdAt: at,
				updatedAt: at,
				archived: false,
				title: 'Review changes',
				joint: {
					members: [
						{ id: 'brigadir', name: 'Brigadir' },
						{ id: 'scout', name: 'Scout' },
					],
					projects: [],
					count: 4,
					start: 1,
					state: 'running',
				},
			},
		],
	}));
	for (const item of bots)
		expect(
			renderToStaticMarkup(
				<BotOverview {...props} bots={bots} view={item} wide={false} onTriggers={() => {}} />
			)
		).toContain('Review changes');
	expect(
		renderToStaticMarkup(<AllBots {...props} state={{ bots }} />).match(/Review changes/g)
	).toHaveLength(1);
});
it('shows a ready PR once with both destinations in each language', () => {
	const row: import('@brigadir/core').ReviewerRow = {
		bot: 'scout',
		name: 'Scout',
		repo: 'x/choice',
		scopeId: 's',
		projectId: 'p',
		at,
		state: 'ready',
		rounds: 2,
		limit: 3,
		days: 7,
		reviewed: 'abc1234',
		open: 0,
		fixed: 2,
		comments: 1,
		drafts: 0,
		task: { projectId: 'p', id: 'a' },
		pr: {
			number: 412,
			title: 'Fix checkout rounding',
			url: 'https://github.com/x/choice/pull/412',
			state: 'OPEN',
			author: 'alice',
			mine: false,
			waiting: true,
			head: 'dev',
			headSha: 'abc1234',
			base: 'main',
			updatedAt: at,
			closedAt: null,
			reviewDecision: null,
			reviewers: [],
			comments: 1,
			checks: 'pass',
			merge: 'clean',
		},
	};
	const scout: BotView = {
		...view,
		bot: { ...view.bot, template: 'prReviewer' },
		reviews: [row],
		requests: [{ kind: 'review', row, at, id: 'ready', title: row.pr.title }],
	};
	for (const locale of ['en', 'uk'] as const) {
		const html = renderToStaticMarkup(
			<BotOverview {...props} locale={locale} view={scout} wide={false} onTriggers={() => {}} />
		);
		expect(html.match(/data-pr-row="412"/g)).toHaveLength(1);
		for (const key of ['Open PR', 'Open the review', 'Ready for you'] as const)
			expect(html).toContain(t(locale, key));
		row.state = 'waiting';
		const waiting = renderToStaticMarkup(
			<BotOverview {...props} locale={locale} view={scout} wide={false} onTriggers={() => {}} />
		);
		expect(waiting).toContain(t(locale, 'Waiting for you'));
		expect(waiting.match(/data-pr-row="412"/g)).toHaveLength(1);
		row.state = 'ready';
	}
	const yesterday = {
		...row,
		state: 'reviewed' as const,
		at: new Date(Date.now() - 86400000).toISOString(),
	};
	expect(
		renderToStaticMarkup(
			<BotOverview
				{...props}
				view={{ ...scout, reviews: [yesterday], requests: [] }}
				wide={false}
				onTriggers={() => {}}
			/>
		)
	).not.toContain('data-pr-row="412"');
});

it('shows a single localized record warning even on an empty Overview', () => {
	const empty = { ...view, invalidSupervision: true, activity: [], requests: [] };
	for (const locale of ['en', 'uk'] as const) {
		const html = renderToStaticMarkup(
			<BotOverview
				{...props}
				tasks={[]}
				locale={locale}
				view={empty}
				wide={false}
				onTriggers={() => {}}
			/>
		);
		expect(
			html.replaceAll('&#x27;', "'").split(t(locale, "Couldn't read a supervision record"))
		).toHaveLength(2);
	}
});
it('keeps the autonomy explanation and action below the Comments fieldset', () => {
	for (const locale of ['en', 'uk'] as const) {
		const html = renderToStaticMarkup(
			<ReviewerSettings
				view={view}
				locale={locale}
				projects={[]}
				save={() => {}}
				autonomy={() => {}}
			/>
		);
		const group = html
			.split('aria-label="' + t(locale, 'Comments') + '"')[1]!
			.split('</section>')[0]!;
		const [card, footnote] = group.split('</fieldset>');
		expect(card).toContain(t(locale, 'GitHub account'));
		expect(footnote).toContain(t(locale, 'Your autonomy settings keep comments as drafts.'));
		expect(footnote).toContain(t(locale, 'Open Autonomy'));
	}
});
