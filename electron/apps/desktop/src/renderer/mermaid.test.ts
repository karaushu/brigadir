import { expect, it } from 'vitest';
import { answerDrawing } from './answer-drawing';
import { cleanSvg, drawsMermaid, loadMermaid, mermaidSource } from './mermaid';
import { markdown } from './markdown';

const drawing = (text: string, info = 'mermaid') =>
	answerDrawing(markdown.parse(`\`\`\`${info}\n${text}\n\`\`\``, {}), 'en');
const flow =
	'flowchart LR\nA[Cart] --> B{"<img src=x onerror=alert(1)>"}\nB -->|yes| C[Bank]\nstyle C fill:#f96\nclick A "javascript:alert(1)"';

it('waits for the library, then draws every kind it knows in our tokens (spec/chat#answer-mermaid)', async () => {
	expect(drawing(flow)!.load).toBe(loadMermaid);
	expect(drawing('pie\n"a": 1')).toBeNull();
	await loadMermaid();
	for (const text of [
		flow,
		'sequenceDiagram\nA->>B: hi\nNote over A: x\nB-->>A: ok',
		'stateDiagram-v2\n[*] --> A\nA --> [*]',
		'classDiagram\nclass A{\n+int x\n}\nA <|-- B',
		'erDiagram\nA ||--o{ B : has',
	]) {
		const html = drawing(text)!.html('x');
		expect(html).toContain('<svg');
		expect(html).not.toMatch(
			/<style| style=|<script|<img|<a |href|javascript|https?:(?!\/\/www\.w3)|#f96|undefined|NaN/
		);
		for (const [, id] of html.matchAll(/url\(#([\w-]+)\)/g)) expect(html).toContain(`id="${id}"`);
	}
	expect(drawing('flowchart LR\nstyle')?.html('x') ?? '').not.toContain('undefined');
});
it('takes the title from the fence, then from the diagram', () => {
	expect(drawing(flow, 'mermaid Payment path')!.title).toBe('Payment path');
	const titled = `---\ntitle: "Orders"\n---\n${flow}`;
	expect(mermaidSource(titled).title).toBe('Orders');
	expect(drawsMermaid(titled)).toBe(true);
	expect(drawing(titled)!.title).toBe('Orders');
	expect(drawing(flow)!.title).toBe('Diagram');
});
it('keeps only allowed shapes and attributes', () => {
	expect(
		cleanSvg(
			'<svg width="10" onload="x()" style="a"><style>b</style><script>alert(1)</script><a href="x"><rect fill="red" onclick="x"/></a><text x="1">a &lt;b&gt; <image href="y"/>c</text>',
			'i',
			'"L"'
		).replace(/ class="[^"]*"/, '')
	).toBe(
		'<svg width="10" data-fit="always" role="img" aria-label="&quot;L&quot;"><rect fill="var(--_node-fill)"/><text x="1">a &lt;b&gt; c</text></svg>'
	);
});
