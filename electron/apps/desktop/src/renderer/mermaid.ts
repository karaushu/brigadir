import type { renderMermaidSVG } from 'beautiful-mermaid';
import s from './mermaid.module.css';

/**
 * spec/chat#answer-mermaid: a Mermaid diagram as an SVG of our own look. The library lays the diagram out and is loaded with the first one;
 * its markup is rebuilt here from a list of allowed shapes and attributes, so neither the agent's text nor the library adds a style, a link, a
 * font from the network or a colour that is not a token.
 */
let render: typeof renderMermaidSVG | null = null,
	loading: Promise<void> | null = null;
/** Another kind of diagram stays code, without loading the library. */
export const drawsMermaid = (text: string) => kinds.test(mermaidSource(text).body);
export const mermaidReady = () => render !== null;
export const loadMermaid = () =>
	(loading ??= import('beautiful-mermaid').then(
		(module) => {
			render = module.renderMermaidSVG;
		},
		(error: unknown) => {
			loading = null;
			throw error;
		}
	));

const kinds =
		/^(?:graph|flowchart|stateDiagram|stateDiagram-v2|sequenceDiagram|classDiagram|erDiagram)\b/,
	tags = new Set(
		'svg g defs marker polygon polyline path rect circle ellipse line text tspan'.split(' ')
	),
	attributes = new Set(
		(
			'viewBox width height x y rx ry x1 y1 x2 y2 cx cy r d points transform dx dy text-anchor dominant-baseline font-size font-weight font-style ' +
			'fill stroke stroke-width stroke-dasharray stroke-linecap stroke-linejoin markerWidth markerHeight refX refY orient'
		).split(' ')
	),
	classes: Record<string, string | undefined> = { mono: s.mono, 'edge-label': s.label };

/** The diagram's own title, and its text without the front matter and the lines that make parts clickable. */
export function mermaidSource(text: string) {
	const front = /^\s*---\n([\s\S]*?)\n---\n/.exec(text),
		title = /^title:\s*(.+)$/m.exec(front?.[1] ?? '')?.[1]?.replace(/^["']|["']$/g, '') ?? '',
		body = text
			.slice(front?.[0].length ?? 0)
			.split('\n')
			.filter((line) => !/^\s*(?:click\s|%%)/.test(line))
			.join('\n')
			.trim();
	return { title: title.trim().slice(0, 120), body };
}
/** The library's markup rebuilt with only what is allowed; `id` keeps two drawings' arrowheads apart. */
export function cleanSvg(markup: string, id: string, label: string): string {
	const escape = (text: string) =>
			text
				.replace(/&(?!(?:amp|lt|gt|quot|#\d+|#x[\da-f]+);)/gi, '&amp;')
				.replace(/</g, '&lt;')
				.replace(/>/g, '&gt;')
				.replace(/"/g, '&quot;'),
		name = (value: string) => `${id}-${value.replace(/[^\w-]/g, '')}`,
		parents: string[] = [];
	/** The attributes of the group being drawn. */
	let group = '';
	const attribute = (tag: string, key: string, value: string): string => {
		if (key === 'id') return tag === 'marker' ? ` id="${escape(name(value))}"` : '';
		if (key === 'marker-start' || key === 'marker-end') {
			const target = /^url\(#([\w-]+)\)$/.exec(value)?.[1];
			return target ? ` ${key}="url(#${escape(name(target))})"` : '';
		}
		if (key === 'class') {
			const own = value.split(' ').flatMap((item) => classes[item] ?? []);
			return own.length ? ` class="${own.join(' ')}"` : '';
		}
		if (!attributes.has(key)) return '';
		// A colour the agent chose would not follow the theme: the part keeps its usual one.
		if ((key === 'fill' || key === 'stroke') && !/^(?:none|var\(--[\w-]+\))$/.test(value))
			value =
				key === 'stroke'
					? 'var(--_node-stroke)'
					: tag === 'text' || tag === 'tspan'
						? 'var(--_text)'
						: 'var(--_node-fill)';
		return ` ${key}="${escape(value)}"`;
	};
	let out = '';
	for (const [, close, tag, list, single, text] of markup
		.replace(/<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, '')
		.matchAll(/<(\/?)([a-zA-Z]+)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>|([^<]+)/g)) {
		if (text !== undefined) {
			// Only a text element shows text; the rest is the markup's own spacing.
			if (/^(?:text|tspan)$/.test(parents.at(-1) ?? '')) out += escape(text);
			continue;
		}
		if (!tag || !tags.has(tag)) continue;
		if (close) {
			if (parents.at(-1) !== tag) continue;
			parents.pop();
			out += `</${tag}>`;
			continue;
		}
		let kept = '';
		const rounded =
			tag === 'rect' && /class="(?:node|actor)"/.test(parents.at(-1) === 'g' ? group : '');
		for (const [, key, value] of list!.matchAll(/([\w:-]+)="([^"]*)"/g))
			if (!(rounded && (key === 'rx' || key === 'ry'))) kept += attribute(tag, key!, value!);
		if (rounded) kept += ' rx="10"';
		if (tag === 'g') group = list!;
		if (!parents.length) {
			if (tag !== 'svg') continue;
			const wide = Number(/\bwidth="([\d.]+)"/.exec(list!)?.[1] ?? 0);
			kept += ` class="${s.diagram}" data-fit="${wide <= 460 ? 'always' : wide <= 1000 ? 'wide' : 'never'}" role="img" aria-label="${escape(label)}"`;
		}
		out += `<${tag}${kept}${single ? '/' : ''}>`;
		if (!single) parents.push(tag);
	}
	while (parents.length) out += `</${parents.pop()}>`;
	return out;
}

const drawn = new Map<string, string | null>();
/** The library's drawing of a text, or `null` when it is another kind, too large or does not parse; the last 40 are kept. */
function layout(text: string): string | null {
	const held = drawn.get(text);
	if (held !== undefined) return held;
	const { body } = mermaidSource(text);
	let svg: string | null = null;
	if (render && kinds.test(body) && body.length <= 8000 && body.split('\n').length <= 150)
		try {
			// The card has its own margins; the library's words for an empty table are in English only.
			svg = render(body, { padding: 6, nodeSpacing: 24, layerSpacing: 36 }).replace(
				/\(no attributes\)/g,
				''
			);
		} catch {
			svg = null;
		}
	if (drawn.size >= 40) drawn.delete(drawn.keys().next().value!);
	drawn.set(text, svg);
	return svg;
}
/** Call it once `mermaidReady`. */
export function mermaidSvg(text: string, id: string, label: string): string | null {
	const markup = layout(text);
	return markup && `<div class="${s.scroll}" data-mermaid>${cleanSvg(markup, id, label)}</div>`;
}
