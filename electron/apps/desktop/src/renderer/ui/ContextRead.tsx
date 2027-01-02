import { promptContextText, type Locale, type PromptContext } from '@brigadir/core';
import { Glyph } from './Glyph';

/** spec/composer#chat-context: what the bot read of the message's tasks and pull requests; the row around it is the host's. */
export function ContextRead({
	context,
	locale,
	size,
}: {
	context: readonly PromptContext[];
	locale: Locale;
	size: number;
}) {
	return (
		<>
			<Glyph name="tick" size={size} />
			<span>{promptContextText(locale, context)}</span>
		</>
	);
}
