import { isMessageKey, t, type Locale, type MessageKey } from '@brigadir/core';
/** spec/remote-access-and-mobile#phone-task-tools: the phone shows an error in translated words — main's own text when the catalog has it, else `fallback`, never the raw message (gh's stderr). */
export function errorText(
	locale: Locale,
	error: unknown,
	fallback: MessageKey = 'The request failed.'
) {
	const text = (error instanceof Error ? error.message : String(error)).replace(
		/^Error invoking remote method '[^']+': (Error: )?/,
		''
	);
	return t(locale, isMessageKey(text) ? text : fallback);
}
