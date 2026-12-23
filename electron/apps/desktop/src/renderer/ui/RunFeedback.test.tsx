import { expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { TriggerRun, TriggerView } from '@brigadir/core';
import { RunFeedback } from './RunFeedback';

vi.stubGlobal('window', { brigadir: {} });
const sent = {
	eventKey: 'k',
	at: '2020-01-01T00:00:00.000Z',
	outcome: 'Completed',
	post: { channel: '#releases', account: 'T/U', text: 'CI is red' },
	link: 'https://acme.slack.com/archives/C1/p1700000000000200',
} as TriggerRun;
const show = (run: Partial<TriggerRun> = {}, trigger: Partial<TriggerView> = {}) =>
	renderToStaticMarkup(
		<RunFeedback
			bot="scout"
			trigger={{ id: 'ci', ...trigger } as TriggerView}
			run={{ ...sent, ...run }}
			locale="en"
		/>
	);

// spec/bots#undo
it('offers to delete only a message that is still in Slack', () => {
	expect(show()).toContain('Delete message');
	const gone = show({ undone: sent.at });
	expect(gone).toContain('Deleted from Slack');
	expect(gone).not.toContain('Delete message');
	expect(show({ link: undefined })).not.toContain('Delete message');
});
// spec/bots#not-right
it('takes a correction for a finished run only', () => {
	expect(show()).toContain('Not right…');
	expect(show({ post: undefined, link: undefined })).toContain('Not right…');
	expect(show({ outcome: 'Approval required' })).toBe('');
});
