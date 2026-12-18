/**
 * spec/chat#context-menu «Reply with quote»: the selection as a Markdown quote added at the end of a draft — `> ` on every
 * line (an empty line `>`), blank lines around the selection dropped, indentation kept, a blank line after the text already
 * there. `caret` — where the caret goes: the line under the quote.
 */
export function quoteDraft(
	selection: string,
	draft: string
): { insert: string; caret: number } | null {
	const lines = selection.replace(/\r\n?/g, '\n').split('\n');
	while (lines.length && !lines[0]!.trim()) lines.shift();
	while (lines.length && !lines.at(-1)!.trim()) lines.pop();
	if (!lines.length) return null;
	const quote = lines.map((line) => (line.trim() ? `> ${line.trimEnd()}` : '>')).join('\n'),
		lead = !draft || draft.endsWith('\n\n') ? '' : draft.endsWith('\n') ? '\n' : '\n\n',
		insert = `${lead}${quote}\n\n`;
	return { insert, caret: draft.length + insert.length };
}
