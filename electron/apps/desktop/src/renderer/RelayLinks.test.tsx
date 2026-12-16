import { renderToStaticMarkup } from 'react-dom/server';
import { it, expect, vi } from 'vitest';
import type { AgentTask } from '@brigadir/core';
import { RelayLinks, TaskLinksChip } from './RelayLinks';
vi.mock('./notes-index', () => ({ useNoteOfTask: () => null }));
vi.mock('./SchedulesScreen', () => ({ useSchedules: () => [] }));
const task: AgentTask = {
	projectId: 'p',
	id: 't',
	title: 'Check',
	status: 'working',
	startedBy: {
		bot: 'scout',
		name: 'Scout',
		trigger: 'review',
		reason: 'Review requested',
		slack: 'https://example.slack.com/archives/C123/p1',
	},
};
it('puts the bot and reason on the board card and task header with a 12 px tile', () => {
	for (const Links of [RelayLinks, TaskLinksChip]) {
		const html = renderToStaticMarkup(<Links task={task} locale="en" open={() => {}} />);
		expect(html).toContain('Started by Scout · Review requested');
		expect(html).toContain('--icon-size:12px');
		expect(html).toContain('data-started-by');
		expect(html).toContain('From Slack');
	}
});

it('keeps From Slack on personal tasks without adding a bot', () => {
	const { startedBy, ...mine } = task;
	for (const permalink of [startedBy!.slack!, null]) {
		const html = renderToStaticMarkup(
			<RelayLinks
				task={{ ...mine, slackThread: { channel: 'C123', ts: '1.0', permalink } }}
				locale="en"
				open={() => {}}
			/>
		);
		expect(html).toContain('From Slack');
		expect(html).not.toContain('data-started-by');
	}
});
