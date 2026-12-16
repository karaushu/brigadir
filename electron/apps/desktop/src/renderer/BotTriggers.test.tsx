import { it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { brigadirBot, type BotView, type TriggerView } from '@brigadir/core';
import { TriggerCard, TriggerProvider, TriggerPanel } from './BotTriggers';
const trigger: TriggerView = {
	schemaVersion: 1,
	id: 'a',
	name: 'Digest',
	createdAt: '2026-03-10T00:00:00Z',
	event: 'Task finished',
	listensTo: 'brigadir',
	action: { kind: 'reply', chat: 'c', instructions: 'Summarize' },
	filters: {},
	draft: true,
	paused: false,
	runOnce: false,
	runs: [],
	failed: false,
	completed: false,
};
function render(
	change: Partial<TriggerView>,
	list = false,
	invalidTriggers: string[] = [],
	locale: 'en' | 'uk' = 'en'
) {
	const view: BotView = {
		bot: brigadirBot(null),
		activity: [],
		chats: [],
		archived: [],
		invalidTriggers,
		triggers: [{ ...trigger, ...change }],
	};
	const noop = () => {};
	return renderToStaticMarkup(
		<TriggerProvider
			view={view}
			locale={locale}
			bots={[view]}
			projects={[]}
			chat="c"
			lit={null}
			onOpenChat={noop}
			onOpenTask={noop}
			panel={noop}
			settings={noop}
			startup={noop}>
			{list ? <TriggerPanel /> : <TriggerCard card={{ type: 'trigger', id: 'a' }} />}
		</TriggerProvider>
	);
}
it('projects the same persisted draft into the card and the list, then retires both sets of actions', () => {
	expect(render({})).toContain('Create trigger');
	expect(render({ name: 'Edited' }, true)).toContain('Edited');
	expect(render({ draft: false })).toContain('Open trigger');
	expect(render({ draft: false })).not.toContain('Create trigger');
	expect(render({ declined: true })).toContain('Trigger not created');
	expect(render({ declined: true }, true)).not.toContain('Digest');
});
it('offers Delete for a failing unreadable trigger in both languages', () => {
	const html = render({ declined: true }, true, ['broken']);
	expect(html).toContain('Can&#x27;t read this trigger.');
	expect(html).toContain('Delete');
	expect(html).not.toContain('No triggers yet');
	expect(render({}, true, ['broken'], 'uk')).toContain('Не вдається прочитати цей тригер.');
});

it('hides the listener without active rules and keeps partial warnings out of subtitles', () => {
	expect(render({}, true)).not.toContain('data-status=');
	const list = render(
		{ draft: false, event: 'PR opened', listensTo: 'github', partial: true },
		true
	);
	expect(list).toContain('PR opened · Reply in chat');
	expect(list).toContain('aria-label="Some pull requests are missing"');
	expect(render({ draft: false })).not.toContain('<footer');
});
