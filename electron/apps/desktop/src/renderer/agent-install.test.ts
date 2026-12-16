import { expect, it } from 'vitest';
import { installLabel, agentFailure } from './agent-install';

it('names only the active installation in the current language and preserves diagnostics', () => {
	const event = { kind: 'session.installing', provider: 'claude', active: true } as const;
	expect(installLabel('en', { event })).toBe('Installing Claude…');
	expect(installLabel('uk', { event })).toBe('Встановлення Claude…');
	expect(installLabel('uk', { event: { ...event, active: false } })).toBeNull();
	expect(installLabel('en', { kind: 'failed' })).toBeNull();
	expect(agentFailure('uk', 'The agent installation is incomplete.')).toBe(
		'Встановлення агента не завершено.'
	);
	expect(agentFailure('uk', 'npm error ENOSPC')).toBe('npm error ENOSPC');
});
