import type { AgentProvider } from '@brigadir/core';
import { StatusTile } from './StatusTile';
/** spec/appearance#status-tile: an agent by its provider's sign: Claude on its own colour, Codex on the neutral one. */
export function AgentTile({
	provider,
	size = 's',
}: {
	provider: AgentProvider;
	size?: 'm' | 's' | 'xs';
}) {
	return provider === 'codex' ? (
		<StatusTile glyph="openai" tone="neutral" size={size} />
	) : (
		<StatusTile glyph="claude" tone="claude" size={size} />
	);
}
