import { isId } from './workspace';
/** spec/tasks#app-links: what a `brigadir://` link asks for. Any page can open one, so it only shows something; it never starts anything. */
export type AppLink =
	| { kind: 'new'; prompt: string; name: string; project: string }
	| { kind: 'task'; projectId: string; id: string }
	| { kind: 'unknown' };
export const appLinkScheme = 'brigadir';
/** Characters of the text; a longer one is refused, not cut: a cut text could read as a different task. */
export const appLinkPromptLimit = 8000;
const nameLimit = 80,
	linkLimit = 65_536;
export const isAppLink = (value: unknown): value is string =>
	typeof value === 'string' && value.toLowerCase().startsWith(`${appLinkScheme}://`);
/**
 * The person must see everything the agent would get: characters that draw nothing or reorder the line go away, and gaps that
 * push the rest of the text out of view close up. U+FE0F stays, it only picks the look of an emoji.
 */
function visibleText(value: string) {
	return value
		.replace(/\r\n?|[\u2028\u2029\v\f\u0085]/g, '\n')
		.replace(/(?!\ufe0f)[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, '')
		.replace(/(?![\n\t])\p{Cc}/gu, '')
		.replace(/[^\S\n]{40,}/g, ' ')
		.replace(/\n(?:[^\S\n]*\n){2,}/g, '\n\n')
		.trim();
}
const line = (value: string | undefined) =>
	[...visibleText(value ?? '').replace(/\s+/g, ' ')].slice(0, nameLimit).join('').trim();
/** spec/tasks#app-links: `brigadir://new?prompt=…&name=…&project=…` and `brigadir://task/<project>/<task>`. */
export function parseAppLink(value: string): AppLink {
	const unknown = { kind: 'unknown' } as const;
	if (!isAppLink(value) || value.length > linkLimit) return unknown;
	const [address, query = ''] = value
		.slice(appLinkScheme.length + 3)
		.split('#')[0]!
		.split(/\?(.*)/s);
	const path = address!.replace(/\/$/, '').split('/');
	path[0] = path[0]!.toLowerCase();
	const values = new Map<string, string>();
	try {
		for (const pair of query.split('&')) {
			const [name, text = ''] = pair.split(/=(.*)/s);
			if (name && !values.has(name)) values.set(name, decodeURIComponent(text.replace(/\+/g, ' ')));
		}
	} catch {
		return unknown;
	}
	if (path[0] === 'task') {
		const [, projectId, id] = path;
		return path.length === 3 && isId(projectId) && isId(id)
			? { kind: 'task', projectId, id }
			: unknown;
	}
	if (path[0] !== 'new' || path.length !== 1) return unknown;
	const prompt = visibleText(values.get('prompt') ?? '');
	if (prompt.length > appLinkPromptLimit) return unknown;
	return {
		kind: 'new',
		prompt,
		name: line(values.get('name')),
		project: line(values.get('project')),
	};
}
/** The project a link names, in any case; null when it names none of these. */
export function appLinkProject<T extends { name: string }>(
	projects: readonly T[],
	name: string
): T | null {
	const wanted = name.toLowerCase();
	return (
		(wanted && projects.find((project) => project.name.trim().toLowerCase() === wanted)) || null
	);
}
