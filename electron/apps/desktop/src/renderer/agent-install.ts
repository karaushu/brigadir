import { providerName, t, type Locale, type SessionEvent } from '@brigadir/core';

/** spec/agents-and-providers#adapter-launch: use the same progress text for task and chat journals. */
export function installLabel(locale: Locale, row?: { event: SessionEvent } | { kind: string }) {
	const event = row && 'event' in row ? row.event : undefined;
	return event?.kind === 'session.installing' && event.active
		? t(locale, 'Installing {agent}…').replace('{agent}', providerName(event.provider))
		: null;
}

export function agentFailure(locale: Locale, message: string) {
	return message === 'The agent installation is incomplete.' ? t(locale, message) : message;
}
