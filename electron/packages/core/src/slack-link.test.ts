import { expect, it } from 'vitest';
import { slackMessageOf } from './slack-link';

// spec/bots#undo
it('reads the message from a permalink, a thread reply and an app address, and nothing else', () => {
	const at = { channel: 'C0AB', ts: '1700000000.000200' };
	expect(slackMessageOf('https://acme.slack.com/archives/C0AB/p1700000000000200')).toEqual(at);
	expect(
		slackMessageOf('https://acme.slack.com/archives/C0AB/p1700000000000200?thread_ts=1.2&cid=C0AB')
	).toEqual(at);
	expect(slackMessageOf('https://app.slack.com/client/T1/C0AB/1700000000.000200')).toEqual(at);
	for (const link of [
		'https://app.slack.com/client/T1/C0AB/',
		'https://slack.com.example.org/archives/C0AB/p1700000000000200',
		'https://acme.slack.com/archives/C0AB',
	])
		expect(slackMessageOf(link)).toBeNull();
});
