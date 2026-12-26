import { useId, useMemo, useState, type ReactNode } from 'react';
import {
	parsePlanBlock,
	planBlockTitle,
	planTotalLabel,
	planTotals,
	t,
	type Locale,
	type PlanNotes,
	type PlanVisual,
} from '@brigadir/core';
import { markdown, type MarkdownTokens } from './markdown';
import { planVisualHtml } from './plan-visual';
import { Button, IconButton } from './ui/Controls';
import { TextArea } from './ui/Input';
import { Glyph } from './ui/Glyph';
import { RadioOptions } from './ui/SessionInputs';
import s from './PlanView.module.css';

type Token = MarkdownTokens[number];
type Decision = Extract<PlanVisual, { kind: 'decision' }>;
type Part =
	| { kind: 'markdown'; tokens: MarkdownTokens }
	| { kind: 'decision'; block: Decision; line: string | null };
export type PlanSection = {
	/** The heading's text; `null` for what stands before the first one. */
	name: string | null;
	heading: Token | null;
	level: number;
	line: string | null;
	parts: Part[];
	decides: boolean;
};

/** A token that prints ready markup: the block's own, never the agent's (`plan-visual.ts`). */
function markupToken(source: Token, html: string): Token {
	const token = new (
		source.constructor as new (type: string, tag: string, nesting: number) => Token
	)('html_block', '', 0);
	const line = source.attrGet('data-line');
	token.content = line ? `<div data-line="${markdown.utils.escapeHtml(line)}">${html}</div>` : html;
	token.block = true;
	token.map = source.map;
	return token;
}
/** A plan block's token: its title, when the agent gave one, stands over the drawing. */
function drawnToken(token: Token, block: PlanVisual, locale: Locale, id: string): Token {
	const title = planBlockTitle(token.info);
	return markupToken(
		token,
		`${title ? `<h4>${markdown.utils.escapeHtml(title)}</h4>` : ''}${planVisualHtml(block, locale, id)}`
	);
}
/** The tokens with every readable plan block drawn; other fences stay code. */
export function planVisualTokens(
	tokens: MarkdownTokens,
	locale: Locale,
	id: string
): MarkdownTokens {
	return tokens.map((token, index) => {
		const block = token.type === 'fence' ? parsePlanBlock(token.info, token.content) : null;
		return block ? drawnToken(token, block, locale, `${id}-${index}`) : token;
	});
}
export function planVisuals(tokens: MarkdownTokens): PlanVisual[] {
	return tokens.flatMap((token) => {
		const block = token.type === 'fence' ? parsePlanBlock(token.info, token.content) : null;
		return block ? [block] : [];
	});
}
/** spec/chat-turns-plans-and-questions#plan-page: the plan cut at its first two heading levels; `lift` puts the sections that ask for a decision right after the opening. */
export function planSections(
	tokens: MarkdownTokens,
	locale: Locale,
	id: string,
	lift: boolean
): PlanSection[] {
	const sections: PlanSection[] = [];
	const open = (
		name: string | null,
		heading: Token | null,
		level: number,
		line: string | null
	): PlanSection => {
		const section = { name, heading, level, line, parts: [], decides: false };
		sections.push(section);
		return section;
	};
	let current: PlanSection | null = null;
	for (let i = 0; i < tokens.length; i++) {
		const token = tokens[i]!;
		if (token.level === 0 && token.type === 'heading_open' && /^h[12]$/.test(token.tag)) {
			const title = tokens[i + 1]!;
			current = open(
				title.content.replace(/[*_`]/g, ''),
				title,
				Number(token.tag[1]),
				token.attrGet('data-line')
			);
			i += 2;
			continue;
		}
		current ??= open(null, null, 1, null);
		const block =
			token.level === 0 && token.type === 'fence'
				? parsePlanBlock(token.info, token.content)
				: null;
		if (block?.kind === 'decision') {
			current.parts.push({ kind: 'decision', block, line: token.attrGet('data-line') });
			current.decides = true;
			continue;
		}
		const last = current.parts.at(-1),
			shown = block ? drawnToken(token, block, locale, `${id}-${i}`) : token;
		if (last?.kind === 'markdown') last.tokens.push(shown);
		else current.parts.push({ kind: 'markdown', tokens: [shown] });
	}
	const [first, ...rest] = sections;
	if (!lift || !first) return sections;
	return [
		first,
		...rest.filter((section) => section.decides),
		...rest.filter((section) => !section.decides),
	];
}

/**
 * spec/chat-turns-plans-and-questions#plan-page: a plan as a page — the opening with its numbers, the decisions, then the sections in the plan's order. The chat's
 * card, the plan's tab and the phone draw the same one; `render` is the Markdown body of the place. With `notes` a section takes a
 * comment and a decision takes an answer (spec/chat-turns-plans-and-questions#plan-notes).
 */
export function PlanView({
	tokens,
	locale,
	render,
	notes,
	onNotes,
	touch = false,
	lift = true,
	page = false,
}: {
	tokens: MarkdownTokens;
	locale: Locale;
	render(html: string, tokens: MarkdownTokens, key: string): ReactNode;
	notes?: PlanNotes | undefined;
	onNotes?: ((notes: PlanNotes) => void) | undefined;
	touch?: boolean;
	lift?: boolean;
	/** The plan's own tab: a document's measure and air. */ page?: boolean;
}) {
	const id = useId().replace(/[^\w-]/g, '');
	const [writing, setWriting] = useState<{ section: string; text: string } | null>(null);
	const totals = useMemo(() => planTotals(planVisuals(tokens)), [tokens]);
	const sections = useMemo(
		() =>
			planSections(tokens, locale, id, lift).map((section) => ({
				...section,
				title: section.heading
					? markdown.renderer.renderInline(section.heading.children ?? [], markdown.options, {})
					: '',
				parts: section.parts.map((part) =>
					part.kind === 'markdown'
						? { ...part, html: markdown.renderer.render(part.tokens, markdown.options, {}) }
						: part
				),
			})),
		[tokens, locale, id, lift]
	);
	const save = () => {
		if (!writing || !notes || !onNotes) return;
		const { [writing.section]: _old, ...comments } = notes.comments,
			text = writing.text.trim();
		onNotes({ ...notes, comments: text ? { ...comments, [writing.section]: text } : comments });
		setWriting(null);
	};
	const shownTotals = (['steps', 'files', 'risks', 'decisions'] as const).filter(
		(key) => totals[key] > 0
	);
	return (
		<div
			className={s.plan}
			data-plan-view
			data-page={page || undefined}
			data-touch={touch || undefined}>
			{sections.map((section, index) => {
				const name = section.name ?? t(locale, 'Introduction'),
					comment = notes?.comments[name],
					Heading = section.level === 1 ? 'h1' : 'h2';
				return (
					<section
						key={index}
						className={s.section}
						data-decides={section.decides || undefined}
						data-plan-section={name}>
						{(section.heading || notes) && (
							<div className={s.head} data-size={touch ? 'l' : 's'}>
								{section.heading ? (
									<Heading
										{...(section.line ? { 'data-line': section.line } : {})}
										dangerouslySetInnerHTML={{ __html: section.title }}
									/>
								) : (
									<span className={s.space} />
								)}
								{notes && onNotes && (
									<IconButton
										label={t(locale, 'Comment on “{section}”').replace('{section}', name)}
										className={s.comment}
										data-noted={comment ? true : undefined}
										aria-expanded={writing?.section === name}
										onClick={() =>
											setWriting(
												writing?.section === name ? null : { section: name, text: comment ?? '' }
											)
										}>
										<Glyph name="comment" size={touch ? 17 : 14} />
									</IconButton>
								)}
							</div>
						)}
						{writing?.section === name ? (
							<form
								className={s.writing}
								onSubmit={(event) => {
									event.preventDefault();
									save();
								}}>
								<TextArea
									autoFocus
									rows={2}
									value={writing.text}
									aria-label={t(locale, 'Comment on “{section}”').replace('{section}', name)}
									placeholder={t(locale, 'What should change here?')}
									onChange={(event) => setWriting({ section: name, text: event.target.value })}
									onKeyDown={(event) => {
										if (event.key === 'Escape') {
											event.preventDefault();
											event.stopPropagation();
											setWriting(null);
										} else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
											event.preventDefault();
											save();
										}
									}}
								/>
								<div className={s.actions} data-size={touch ? 'l' : 'm'}>
									<Button onClick={() => setWriting(null)}>{t(locale, 'Cancel')}</Button>
									<Button
										appearance="primary"
										type="submit"
										disabled={!writing.text.trim() && !comment}>
										{t(locale, comment && !writing.text.trim() ? 'Remove' : 'Add')}
									</Button>
								</div>
							</form>
						) : (
							comment && <p className={s.noted}>{comment}</p>
						)}
						{section.parts.map((part, at) =>
							part.kind === 'markdown' ? (
								<div key={at} className={s.body}>
									{render(part.html, part.tokens, `${index}-${at}`)}
								</div>
							) : (
								<div
									key={at}
									className={s.decision}
									data-plan-block="decision"
									{...(part.line ? { 'data-line': part.line } : {})}>
									<strong
										dangerouslySetInnerHTML={{ __html: markdown.renderInline(part.block.question) }}
									/>
									<RadioOptions
										label={part.block.question}
										name={`${id}-${index}-${at}`}
										disabled={!notes || !onNotes}
										selected={
											notes?.picks[part.block.question] ??
											part.block.options.find((option) => option.recommended)!.label
										}
										rows={part.block.options.map((option) => ({
											key: option.label,
											name: option.label,
											note: option.note,
											tag: option.recommended && (
												<small className={s.advised}>{t(locale, 'the agent advises')}</small>
											),
										}))}
										onSelect={(label) =>
											notes &&
											onNotes?.({
												...notes,
												picks: { ...notes.picks, [part.block.question]: label },
											})
										}
									/>
								</div>
							)
						)}
						{index === 0 && shownTotals.length > 0 && (
							<dl className={s.totals}>
								{shownTotals.map((key) => (
									<div key={key} data-total={key}>
										<dd>{new Intl.NumberFormat(locale).format(totals[key])}</dd>
										<dt>{planTotalLabel(locale, key, totals[key])}</dt>
									</div>
								))}
							</dl>
						)}
					</section>
				);
			})}
		</div>
	);
}
