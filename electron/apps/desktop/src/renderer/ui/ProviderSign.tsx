import type { AgentProvider } from '@brigadir/core';
import { Glyph } from './Glyph';
import s from './ProviderSign.module.css';
/** An agent's sign without a tile, in its provider's colour, for a chip or a button. */
export function ProviderSign({ provider, size = 13 }: { provider: AgentProvider; size?: number }) {
	return (
		<span className={s.sign} data-provider={provider}>
			<Glyph name={provider === 'codex' ? 'openai' : 'claude'} size={size} />
		</span>
	);
}
