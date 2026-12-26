import { createElement } from 'react';
import {
	planSize,
	planStepColumns,
	t,
	type Locale,
	type PlanMark,
	type PlanMapEdge,
	type PlanTreeNode,
	type PlanVisual,
} from '@brigadir/core';
import { markdown } from './markdown';
import { glyphMarkup } from './ui/glyph-markup';
import { Glyph } from './ui/Glyph';
import s from './plan-visual.module.css';

/**
 * spec/chat-turns-plans-and-questions#plan-blocks: a plan's visual block as markup, one look for the card, the plan's tab, the changes view and the phone.
 * Every text of the agent is escaped or goes through the chat's Markdown renderer (no raw HTML), so a block adds no markup of its own.
 */
const esc = markdown.utils.escapeHtml,
	inline = (text: string) => markdown.renderInline(text),
	glyph = (name: Parameters<typeof Glyph>[0]['name'], size = 14) =>
		glyphMarkup(createElement(Glyph, { name, size })),
	count = (locale: Locale, value: number) => new Intl.NumberFormat(locale).format(value),
	width = (value: number, top: number) => `${Math.max(0.5, (value / Math.max(top, 1)) * 100)}%`,
	markAttr = (mark: PlanMark) => (mark ? ` data-mark="${mark}"` : ''),
	number = (value: number, risk = false) =>
		`<span class="${s.number}"${risk ? ' data-risk' : ''}>${value}</span>`;

function legend(locale: Locale, marks: readonly PlanMark[]) {
	const shown = (['new', 'changed', 'weak', null] as const).filter((mark) => marks.includes(mark));
	if (!shown.some(Boolean)) return '';
	return `<div class="${s.legend}">${shown
		.map(
			(mark) =>
				`<span${markAttr(mark)}>${esc(t(locale, mark === 'new' ? 'New (plan)' : mark === 'changed' ? 'Changes (plan)' : mark === 'weak' ? 'Weak spot (plan)' : 'Stays (plan)'))}</span>`
		)
		.join('')}</div>`;
}

type Drawn = { x: number; y: number };
/** The map's order: the flow's own (a depth-first walk), and the links that lead back in it. */
export function planMapOrder(nodes: number, edges: readonly PlanMapEdge[]) {
	const state: (0 | 1 | 2)[] = Array.from({ length: nodes }, () => 0),
		back = new Set<PlanMapEdge>(),
		order: number[] = [];
	const visit = (node: number) => {
		state[node] = 1;
		for (const edge of edges.filter((item) => item.from === node).reverse()) {
			if (state[edge.to] === 1) back.add(edge);
			else if (state[edge.to] === 0) visit(edge.to);
		}
		state[node] = 2;
		order.unshift(node);
	};
	const incoming = new Set(edges.map((edge) => edge.to));
	const starts = Array.from({ length: nodes }, (_, node) => node);
	for (const node of [
		...starts.filter((item) => !incoming.has(item)).reverse(),
		...starts.reverse(),
	])
		if (!state[node]) visit(node);
	return { order, back };
}
const cut = (text: string, room: number) =>
	text.length > room ? `${text.slice(0, room - 1).trimEnd()}…` : text;
/** The map as a still drawing: lanes as rows (wide) or as columns (narrow, up to three lanes); no part of it reacts to a click. */
function mapSvg(map: Extract<PlanVisual, { kind: 'map' }>, narrow: boolean, id: string) {
	const { order, back } = planMapOrder(map.nodes.length, map.edges),
		lanes = map.lanes.length,
		w = narrow ? 108 : 150,
		h = narrow ? 50 : 58,
		at: Drawn[] = [];
	let W: number,
		H: number,
		columns = 1;
	if (narrow) {
		const step = 358 / lanes;
		order.forEach((node, row) => {
			at[node] = { x: map.nodes[node]!.lane * step + (step - w) / 2, y: 30 + row * 84 };
		});
		W = 358;
		H = 30 + order.length * 84 - 20;
	} else {
		const column: number[] = [],
			taken = new Set<string>();
		for (const node of order) {
			const lane = map.nodes[node]!.lane;
			let place = Math.max(
				0,
				...map.edges
					.filter((edge) => edge.to === node && !back.has(edge))
					.map((edge) => (column[edge.from] ?? 0) + (map.nodes[edge.from]!.lane === lane ? 1 : 0))
			);
			while (taken.has(`${lane}/${place}`)) place++;
			taken.add(`${lane}/${place}`);
			column[node] = place;
			at[node] = { x: 14 + place * 204, y: 36 + lane * 156 };
		}
		columns = Math.max(...column) + 1;
		W = 28 + w + (columns - 1) * 204;
		H = lanes * 156 - 30;
	}
	const mid = (value: number, size: number) => value + size / 2;
	const paths: string[] = [],
		labels: string[] = [],
		taken: { left: number; right: number; y: number }[] = [];
	/** The nearest free height for a label, so two links side by side keep both readable; the width is an estimate. */
	const free = (text: string, x: number, y: number, middle: boolean) => {
		const width = text.length * 6.8,
			left = middle ? x - width / 2 : x,
			clear = (at: number) =>
				!taken.some(
					(box) => box.left < left + width + 6 && left < box.right + 6 && Math.abs(box.y - at) < 14
				);
		const at = [0, 15, -15, 30, -30].map((by) => y + by).find(clear) ?? y;
		taken.push({ left, right: left + width, y: at });
		return at;
	};
	for (const edge of map.edges) {
		const p = at[edge.from]!,
			q = at[edge.to]!,
			px = mid(p.x, w),
			qx = mid(q.x, w),
			py = mid(p.y, h),
			qy = mid(q.y, h),
			isBack = back.has(edge);
		let d: string,
			lx: number,
			ly: number,
			anchor = 'middle',
			halo = false;
		const between = map.nodes.some(
			(_, index) =>
				index !== edge.from &&
				index !== edge.to &&
				(narrow
					? at[index]!.x === p.x && p.x === q.x && (at[index]!.y - p.y) * (at[index]!.y - q.y) < 0
					: at[index]!.y === p.y && p.y === q.y && (at[index]!.x - p.x) * (at[index]!.x - q.x) < 0)
		);
		if (narrow) {
			if (p.x === q.x && !between && !isBack) {
				d = `M${px} ${p.y + h}V${q.y - 2}`;
				lx = px + 8;
				ly = (p.y + h + q.y) / 2 + 4;
				anchor = 'start';
			} else if (isBack || p.x === q.x) {
				// Round the nodes between, on the left side of both.
				const side = Math.max(2, Math.min(p.x, q.x) - 7);
				d = `M${p.x} ${py}H${side + 5}Q${side} ${py} ${side} ${py + (qy > py ? 5 : -5)}V${qy + (qy > py ? -5 : 5)}Q${side} ${qy} ${side + 5} ${qy}H${q.x - 2}`;
				lx = side + 5;
				ly = (py + qy) / 2 + 4;
				anchor = 'start';
			} else {
				const y = q.y - 17,
					sign = qx > px ? 1 : -1;
				d = `M${px} ${p.y + h}V${y - 8}Q${px} ${y} ${px + 8 * sign} ${y}H${qx - 8 * sign}Q${qx} ${y} ${qx} ${y + 8}V${q.y - 2}`;
				lx = (px + qx) / 2;
				ly = y - 5;
			}
		} else if (p.y === q.y) {
			if (between || isBack) {
				const top = p.y + h + 22;
				d = `M${px} ${p.y + h}C${px} ${top} ${qx} ${top} ${qx} ${q.y + h + 2}`;
				lx = (px + qx) / 2;
				ly = top + 2;
			} else {
				d = `M${p.x + w} ${py}H${q.x - 2}`;
				lx = (p.x + w + q.x) / 2;
				ly = p.y - 7;
			}
		} else {
			const down = q.y > p.y,
				y1 = down ? p.y + h : p.y,
				y2 = down ? q.y - 2 : q.y + h + 2,
				half = (y1 + y2) / 2;
			if (px === qx) {
				d = `M${px} ${y1}V${y2}`;
				lx = px + 9;
				ly = half + 4;
				anchor = 'start';
			} else {
				d = `M${px} ${y1}C${px} ${half} ${qx} ${half} ${qx} ${y2}`;
				lx = (px + qx) / 2;
				ly = half + 4;
				halo = true;
			}
		}
		paths.push(
			`<path class="${s.edge}"${isBack ? ' data-back' : ''} d="${d}" marker-end="url(#${id})"/>`
		);
		if (edge.label) {
			const text = cut(edge.label, narrow ? 18 : 24);
			labels.push(
				`<text class="${s.edgeLabel}"${halo ? ' data-halo' : ''} x="${lx}" y="${free(text, lx, ly, anchor === 'middle')}" text-anchor="${anchor}">${esc(text)}</text>`
			);
		}
	}
	const laneShapes = map.lanes
		.map((lane, index) => {
			if (narrow) {
				const step = 358 / lanes;
				return `<rect class="${s.lane}" x="${index * step + 1}" y="0" width="${step - 2}" height="${H}" rx="12"/><text class="${s.laneLabel}" x="${(index + 0.5) * step}" y="18" text-anchor="middle">${esc(cut(lane, 16))}</text>`;
			}
			return `<rect class="${s.lane}" x="0" y="${index * 156}" width="${W}" height="126" rx="14"/><text class="${s.laneLabel}" x="14" y="${index * 156 + 21}">${esc(cut(lane, 40))}</text>`;
		})
		.join('');
	const nodes = map.nodes
		.map((node, index) => {
			const { x, y } = at[index]!,
				center = x + w / 2,
				full = node.note ? `${node.name}: ${node.note}` : node.name;
			return `<g class="${s.node}"${markAttr(node.mark)}><title>${esc(full)}</title><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="11"/><text x="${center}" y="${node.note ? y + h / 2 - 3 : y + h / 2 + 4}" text-anchor="middle">${esc(cut(node.name, narrow ? 14 : 19))}</text>${node.note ? `<text class="${s.nodeNote}" x="${center}" y="${y + h / 2 + 14}" text-anchor="middle">${esc(cut(node.note, narrow ? 17 : 24))}</text>` : ''}</g>`;
		})
		.join('');
	const label = map.edges
		.map(
			(edge) =>
				`${map.nodes[edge.from]!.name} → ${map.nodes[edge.to]!.name}${edge.label ? `: ${edge.label}` : ''}`
		)
		.join('; ');
	return `<div class="${s.map}" data-width="${narrow ? 'narrow' : 'wide'}"><svg viewBox="0 0 ${W} ${H}" width="${narrow ? '100%' : W}"${narrow ? '' : ` data-columns="${Math.min(6, columns)}"`} role="img" aria-label="${esc(label)}"><defs><marker id="${id}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path class="${s.arrow}" d="M0 0L8 4L0 8z"/></marker></defs>${laneShapes}${paths.join('')}${labels.join('')}${nodes}</svg></div>`;
}

type ChartPoint = Extract<PlanVisual, { kind: 'chart' }>['points'][number];
/** A round step so that three or four lines cover the top value. */
function tick(top: number) {
	const base = 10 ** Math.floor(Math.log10(top / 3));
	return [1, 2, 2.5, 5, 10].map((by) => by * base).find((step) => step * 4 >= top) ?? top;
}
/** A trend as a still line from zero: hairline grid, the highest and the last value named, every point's value in its tooltip. */
function lineSvg(points: readonly ChartPoint[], locale: Locale, narrow: boolean) {
	const W = narrow ? 358 : 760,
		H = narrow ? 180 : 200,
		left = 44,
		right = 20,
		top = 26,
		bottom = 26,
		highest = Math.max(...points.map((point) => point.amount)),
		step = tick(highest),
		ceiling = Math.ceil(highest / step - 1e-9) * step,
		gap = (W - left - right) / (points.length - 1),
		x = (index: number) => Math.round((left + index * gap) * 10) / 10,
		y = (amount: number) =>
			Math.round((H - bottom - (amount / ceiling) * (H - top - bottom)) * 10) / 10,
		number = new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 2 });
	const grid = Array.from({ length: Math.round(ceiling / step) + 1 }, (_, index) => index * step)
		.map(
			(amount) =>
				`<line class="${s.grid}" x1="${left}" x2="${W - right}" y1="${y(amount)}" y2="${y(amount)}"/><text class="${s.tick}" x="${left - 8}" y="${y(amount) + 4}" text-anchor="end">${esc(number.format(amount))}</text>`
		)
		.join('');
	// As many labels as fit side by side, the first and the last among them.
	const longest = Math.min(12, Math.max(...points.map((point) => point.label.length))),
		each = Math.ceil((longest * 7 + 14) / gap),
		last = points.length - 1,
		labels = points
			.map((point, index) =>
				index === last || (index % each === 0 && last - index >= each)
					? `<text class="${s.tick}" x="${index === last ? W - 4 : x(index)}" y="${H - 6}" text-anchor="${index === last ? 'end' : index ? 'middle' : 'start'}">${esc(cut(point.label, 12))}</text>`
					: ''
			)
			.join('');
	const peak = points.findIndex((point) => point.amount === highest),
		near = (last - peak) * gap < 90,
		named = near && peak !== last ? [last] : [...new Set([peak, last])],
		value = (index: number) => {
			const point = points[index]!,
				room = point.value.length * 4,
				anchor = x(index) + room > W - 4 ? 'end' : x(index) - room < left ? 'start' : 'middle';
			return `<circle class="${s.dot}" cx="${x(index)}" cy="${y(point.amount)}" r="4"/><text class="${s.pointValue}" x="${anchor === 'end' ? W - 4 : x(index)}" y="${y(point.amount) - 10}" text-anchor="${anchor}">${esc(cut(point.value, 18))}</text>`;
		};
	const hits = points
		.map(
			(point, index) =>
				`<g class="${s.hit}"><title>${esc(`${point.label}: ${point.value}`)}</title><rect x="${x(index) - gap / 2}" y="0" width="${gap}" height="${H - bottom}"/><circle cx="${x(index)}" cy="${y(point.amount)}" r="4"/></g>`
		)
		.join('');
	return `<svg data-width="${narrow ? 'narrow' : 'wide'}" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(points.map((point) => `${point.label}: ${point.value}`).join('; '))}">${grid}${labels}<polyline class="${s.trend}" points="${points.map((point, index) => `${x(index)},${y(point.amount)}`).join(' ')}"/>${named.map(value).join('')}${hits}</svg>`;
}
const treeHtml = (nodes: readonly PlanTreeNode[]): string =>
	`<ul>${nodes
		.map(
			(node) =>
				`<li><div${markAttr(node.mark)}>${glyph(node.folder ? 'folder' : node.mark === 'new' ? 'file-new' : 'file', 14)}<code>${esc(node.name)}</code>${node.note ? `<span>${inline(node.note)}</span>` : ''}</div>${node.children.length ? treeHtml(node.children) : ''}</li>`
		)
		.join('')}</ul>`;
const treeMarks = (nodes: readonly PlanTreeNode[]): PlanMark[] =>
	nodes.flatMap((node) => [node.mark, ...treeMarks(node.children)]);

function stepsHtml(block: Extract<PlanVisual, { kind: 'steps' }>, locale: Locale) {
	const { steps } = block,
		columns = planStepColumns(steps),
		size = planSize(steps),
		top = size[0]?.additions ?? 0;
	const counts = (additions: number, deletions: number) =>
		`${additions ? `<span class="${s.added}">+${count(locale, additions)}</span>` : ''}${deletions ? `<span class="${s.removed}">−${count(locale, deletions)}</span>` : ''}`;
	const list = `<ol class="${s.steps}">${steps
		.map(
			(step, index) =>
				`<li>${number(index + 1)}<div><strong>${inline(step.title)}</strong>${step.note ? `<p>${inline(step.note)}</p>` : ''}${step.files
					.map(
						(file) =>
							`<div class="${s.file}"${markAttr(file.mark)}>${glyph(file.mark === 'new' ? 'file-new' : 'file', 13)}<code>${esc(file.path)}</code>${counts(file.additions, file.deletions)}</div>`
					)
					.join('')}</div></li>`
		)
		.join('')}</ol>`;
	// The order is a picture only when something runs at once; otherwise the numbers already say it.
	const order = columns.some((column) => column.length > 1)
		? `<h4 class="${s.caption}">${esc(t(locale, 'Order (plan)'))}</h4><div class="${s.order}">${columns
				.map(
					(column) =>
						`<div>${column
							.map(
								(index) => `<span>${number(index + 1)}<b>${inline(steps[index]!.title)}</b></span>`
							)
							.join('')}</div>`
				)
				.join(
					''
				)}</div><p class="${s.hint}">${esc(t(locale, 'Steps in one group run at the same time.'))}</p>`
		: '';
	const amount =
		size.length > 1
			? `<h4 class="${s.caption}">${esc(t(locale, 'New lines by folder'))}</h4><div class="${s.size}">${size
					.slice(0, 8)
					.map(
						(item) =>
							`<div><code>${esc(item.name)}</code><i><svg width="${width(item.additions, top)}" height="100%" aria-hidden="true"></svg></i><b>${count(locale, item.additions)}</b></div>`
					)
					.join('')}</div>`
			: '';
	return list + order + amount;
}

/**
 * The block's markup, without `style` attributes: the phone's page refuses them (spec/remote-access-and-mobile#phone-network), so a size
 * from the data is an SVG's `width` or `height`. A decision here is only shown; `PlanView` makes it a list of radios.
 */
export function planVisualHtml(block: PlanVisual, locale: Locale, id: string): string {
	const wrap = (html: string) =>
		`<div class="${s.block}" data-plan-block="${block.kind}">${html}</div>`;
	switch (block.kind) {
		case 'compare': {
			const top = Math.max(...block.rows.map((row) => row.amount));
			return wrap(
				`<div class="${s.compare}">${block.rows
					.map(
						(row, index) =>
							`<div><span>${inline(row.label)}</span><b>${inline(row.value)}</b><i><svg${index === block.rows.length - 1 ? ' data-last' : ''} width="${width(row.amount, top)}" height="100%" aria-hidden="true"></svg></i></div>`
					)
					.join('')}</div>`
			);
		}
		case 'flow':
			return wrap(
				`<div class="${s.flow}">${block.nodes
					.map(
						(node, index) =>
							`${index ? `<span class="${s.next}" aria-hidden="true">${glyph('forward', 12)}</span>` : ''}<div class="${s.flowNode}"${markAttr(node.mark)}><strong>${inline(node.name)}</strong>${node.note ? `<span>${inline(node.note)}</span>` : ''}</div>`
					)
					.join('')}</div>${legend(
					locale,
					block.nodes.map((node) => node.mark)
				)}`
			);
		case 'map':
			return wrap(
				`<div class="${s.maps}"${block.lanes.length <= 3 ? ' data-both' : ''}>${mapSvg(block, false, `${id}-w`)}${block.lanes.length <= 3 ? mapSvg(block, true, `${id}-n`) : ''}</div>${legend(
					locale,
					block.nodes.map((node) => node.mark)
				)}`
			);
		case 'screen':
			return wrap(
				`<div class="${s.screen}"><div class="${s.screenHead}"><i></i><i></i><i></i><span>${inline(block.title)}</span></div><div class="${s.screenBody}">${block.items
					.map((item) =>
						item.type === 'row'
							? `<div class="${s.row}"${item.warn ? ' data-warn' : ''}>${item.cells.map((cell) => `<span>${inline(cell)}</span>`).join('')}</div>`
							: item.type === 'button'
								? `<span class="${s.drawnButton}">${inline(item.label)}</span>`
								: `<p>${inline(item.text)}</p>`
					)
					.join('')}</div></div>`
			);
		case 'steps':
			return wrap(stepsHtml(block, locale));
		case 'risks':
			return wrap(
				`<div class="${s.risks}"><div class="${s.matrix}" aria-hidden="true"><span>${esc(t(locale, 'Harm (plan)'))}</span><div>${[
					3, 2, 1,
				]
					.flatMap((harm) =>
						[1, 2, 3].map(
							(chance) =>
								`<i data-level="${chance + harm - 1}">${block.risks
									.map((risk, index) =>
										risk.harm === harm && risk.chance === chance ? number(index + 1, true) : ''
									)
									.join('')}</i>`
						)
					)
					.join(
						''
					)}</div><span>${esc(t(locale, 'Chance (plan)'))}</span></div><ol class="${s.riskList}">${block.risks
					.map(
						(risk, index) =>
							`<li>${number(index + 1, true)}<div><strong>${inline(risk.title)}</strong>${risk.note ? `<p>${inline(risk.note)}</p>` : ''}</div></li>`
					)
					.join('')}</ol></div>`
			);
		case 'rollout':
			return wrap(
				`<div class="${s.rollout}">${block.stages
					.map(
						(stage) =>
							`<div><b>${stage.percent}%</b><i><svg width="22" height="${stage.percent}%" aria-hidden="true"></svg></i><strong>${inline(stage.label)}</strong>${stage.note ? `<span>${inline(stage.note)}</span>` : ''}</div>`
					)
					.join('')}</div>`
			);
		case 'chart': {
			if (block.line)
				return wrap(
					`<div class="${s.trendBox}">${lineSvg(block.points, locale, false)}${lineSvg(block.points, locale, true)}</div>`
				);
			const top = Math.max(...block.points.map((point) => point.amount));
			return wrap(
				`<div class="${s.size}" data-chart>${block.points
					.map(
						(point) =>
							`<div><span>${inline(point.label)}</span><i><svg width="${point.amount ? width(point.amount, top) : '0'}" height="100%" aria-hidden="true"></svg></i><b>${inline(point.value)}</b></div>`
					)
					.join('')}</div>`
			);
		}
		case 'tree':
			return wrap(
				`<div class="${s.tree}">${treeHtml(block.nodes)}</div>${legend(locale, treeMarks(block.nodes))}`
			);
		case 'decision':
			return wrap(
				`<div class="${s.stillDecision}"><strong>${inline(block.question)}</strong><ul>${block.options
					.map(
						(option) =>
							`<li${option.recommended ? ' data-advised' : ''}><b>${inline(option.label)}</b>${option.recommended ? `<em>${esc(t(locale, 'the agent advises'))}</em>` : ''}${option.note ? `<span>${inline(option.note)}</span>` : ''}</li>`
					)
					.join('')}</ul></div>`
			);
	}
}
