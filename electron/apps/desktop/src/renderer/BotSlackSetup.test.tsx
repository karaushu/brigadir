import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { brigadirBot, type BotSlack, type BotSlackView, type Locale } from '@brigadir/core';
import { BotSlackSetup } from './BotSlackSetup';

function render(
	slack: Partial<BotSlack> = {},
	view: Partial<BotSlackView> = {},
	locale: Locale = 'en'
) {
	return renderToStaticMarkup(
		<BotSlackSetup
			bot={{ ...brigadirBot(null), name: 'Scout', id: 'scout', slack: { mode: 'own', ...slack } }}
			locale={locale}
			view={{ state: 'Offline', enabled: true, ...view }}
			onSettings={() => {}}
		/>
	);
}

it('shows five steps, deferral, approval and the localized setup actions', () => {
	const first = render();
	expect(first).toContain('Slack app for Scout');
	expect(first).toContain('0 of 5');
	expect(first).toContain('Create in Slack');
	expect(first).toContain('Set up later');
	expect(render({ deferred: true })).toContain('Continue setup');
	expect(render({ step: 'approval' })).toContain('Check again');
	expect(render({ step: 'approval' }, {}, 'uk')).toContain('Перевірити знову');
});
it('keeps secrets out of the window and shows only the state of a check', () => {
	const bot = render({ step: 'bot' });
	expect(bot).toContain('data-brigadir-card="secret"');
	expect(bot).toContain('Paste and connect');
	expect(bot).not.toContain('<input');
	expect(render({ step: 'bot' }, { checking: true })).toContain('Checking the token…');
	expect(render({ step: 'app' }, { issue: 'unreachable' })).toContain('Retry now');
	expect(render({ step: 'app' }, { issue: 'refused' })).toContain('Replace token…');
	expect(render({ step: 'bot' }, { issue: 'duplicate', conflict: 'Docs' })).toContain(
		'This Slack app is connected to Docs.'
	);
	const done = render({ step: 'done', team: 'acme', handle: 'scout' }, { state: 'Listening' });
	expect(done).toContain('@scout · acme');
	expect(done).toContain('Listening for mentions');
	expect(done).not.toContain('data-secret-guide');
});

it('distinguishes an app mismatch from a workspace mismatch in both languages', () => {
	expect(render({ step: 'app' }, { issue: 'app' })).toContain(
		'This token belongs to another Slack app.'
	);
	expect(render({ step: 'app' }, { issue: 'app' }, 'uk')).toContain(
		'Цей токен належить іншому застосунку Slack.'
	);
	expect(render({ step: 'bot' }, { issue: 'workspace' })).toContain(
		'This token belongs to another workspace.'
	);
});
