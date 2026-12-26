import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import {
	formatAccelerator,
	t,
	type AttachmentHolder,
	type Locale,
	type MessageKey,
	type PromptAttachment,
} from '@brigadir/core';
import { SwatchPicker } from './AccentPicker';
import { Button, IconButton } from './Controls';
import { Glyph, type GlyphName } from './Glyph';
import {
	arrowOf,
	insidePicture,
	markColors,
	markTools,
	markedPng,
	paintMarks,
	rectOf,
	textLine,
	type Mark,
	type MarkColor,
	type MarkStyle,
	type MarkTool,
	type Point,
} from './image-marks';
import styles from './ImageDrawing.module.css';

/** spec/chat#image-marks: marks not yet in the message, by the picture's id, so closing the viewer does not lose them. */
const kept = new Map<string, Mark[]>();
export function keptMarks(id: string, next?: Mark[]): readonly Mark[] {
	if (next?.length) kept.set(id, next);
	else if (next) kept.delete(id);
	return kept.get(id) ?? [];
}
/** The tool and the pen the person used last, until the app closes. */
let lastTool: MarkTool = 'pen',
	lastColor: MarkColor = 'red';
/** On the screen: the line's width and the text's size at any zoom of the picture. */
const lineWidth = 4,
	fontSize = 18;
const tools: Record<MarkTool, { glyph: GlyphName; label: MessageKey }> = {
	pen: { glyph: 'edit', label: 'Pencil' },
	arrow: { glyph: 'mark-arrow', label: 'Arrow' },
	box: { glyph: 'mark-box', label: 'Frame (drawing)' },
	text: { glyph: 'mark-text', label: 'Text (drawing)' },
	mask: { glyph: 'mark-mask', label: 'Hide an area' },
};
const colorNames: Record<MarkColor, MessageKey> = { red: 'Red', yellow: 'Yellow', blue: 'Blue' };

export function useDrawing(id: string) {
	const [tool, setTool] = useState(lastTool),
		[color, setColor] = useState(lastColor),
		[typing, setTyping] = useState(false),
		[, redraw] = useState(0);
	const change = (next: Mark[]) => {
		keptMarks(id, next);
		redraw((value) => value + 1);
	};
	return {
		tool,
		color,
		marks: keptMarks(id),
		/** A text is being typed; it becomes a mark when the field loses the focus. */ typing,
		setTyping,
		setTool(value: MarkTool) {
			lastTool = value;
			setTool(value);
		},
		setColor(value: MarkColor) {
			lastColor = value;
			setColor(value);
		},
		add(mark: Mark) {
			change([...keptMarks(id), mark]);
		},
		undo() {
			change(keptMarks(id).slice(0, -1));
		},
	};
}
export type Drawing = ReturnType<typeof useDrawing>;

function markStyle(element: Element): MarkStyle & { ground: string } {
	const style = getComputedStyle(element),
		value = (name: string) => style.getPropertyValue(name).trim();
	return {
		colors: {
			red: value('--mark-red'),
			yellow: value('--mark-yellow'),
			blue: value('--mark-blue'),
		},
		font: value('--ui-family') || style.fontFamily,
		ground: value('--win'),
	};
}
/** The attachment's full picture with its kept marks, as PNG in base64. */
export async function savedPicture(
	holder: AttachmentHolder,
	item: PromptAttachment,
	element: Element,
	room: number
) {
	const input = await window.brigadir.readAttachment(holder, item.id);
	if (input.kind !== 'image') throw new Error('Not an image');
	const picture = new Image();
	picture.src = `data:${input.mimeType};base64,${input.data}`;
	await picture.decode();
	return markedPng(
		picture,
		keptMarks(item.id),
		markStyle(element),
		Math.min(4 * 1024 * 1024, room)
	);
}

/** The surface over the whole stage: marks may lie beside the picture. */
export function DrawingLayer({
	locale,
	picture,
	drawing,
	disabled,
}: {
	locale: Locale;
	picture: RefObject<HTMLImageElement | null>;
	drawing: Drawing;
	disabled: boolean;
}) {
	const canvas = useRef<HTMLCanvasElement>(null);
	/** Where the picture stands on the surface and how much it is reduced. */
	const [place, setPlace] = useState<{
		x: number;
		y: number;
		scale: number;
		width: number;
		height: number;
	} | null>(null);
	const [draft, setDraft] = useState<Mark | null>(null),
		[text, setText] = useState<Point | null>(null);
	const path = useRef<Point[] | null>(null);
	useLayoutEffect(() => {
		const surface = canvas.current!,
			image = picture.current;
		if (!image) return;
		const measure = () => {
			const box = surface.getBoundingClientRect(),
				own = image.getBoundingClientRect();
			if (own.width > 0)
				setPlace({
					x: own.x - box.x,
					y: own.y - box.y,
					scale: own.width / image.naturalWidth,
					width: surface.clientWidth,
					height: surface.clientHeight,
				});
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(surface);
		observer.observe(image);
		return () => observer.disconnect();
	}, []);
	useLayoutEffect(() => {
		const surface = canvas.current!,
			image = picture.current;
		if (!place || !image) return;
		const ratio = window.devicePixelRatio || 1,
			ctx = surface.getContext('2d')!;
		surface.width = Math.round(place.width * ratio);
		surface.height = Math.round(place.height * ratio);
		const scale = place.scale * ratio;
		ctx.setTransform(scale, 0, 0, scale, place.x * ratio, place.y * ratio);
		paintMarks(ctx, image, draft ? [...drawing.marks, draft] : drawing.marks, markStyle(surface));
	}, [place, drawing.marks, draft]);
	const point = (event: { clientX: number; clientY: number }): Point => {
		const box = canvas.current!.getBoundingClientRect();
		return {
			x: (event.clientX - box.x - place!.x) / place!.scale,
			y: (event.clientY - box.y - place!.y) / place!.scale,
		};
	};
	const markOf = (points: Point[]): Mark | null => {
		const scale = place!.scale,
			width = lineWidth / scale,
			color = drawing.color,
			from = points[0]!,
			to = points.at(-1)!;
		if (drawing.tool === 'pen') return { kind: 'pen', color, width, points: [...points] };
		// A click without a drag draws nothing.
		if (Math.hypot(to.x - from.x, to.y - from.y) * scale < 4) return null;
		if (drawing.tool === 'arrow') return { kind: 'arrow', color, width, ...arrowOf(points) };
		if (drawing.tool === 'box') return { kind: 'box', color, width, rect: rectOf(from, to) };
		const image = picture.current!,
			rect = insidePicture(rectOf(from, to), {
				width: image.naturalWidth,
				height: image.naturalHeight,
			});
		return rect && { kind: 'mask', rect };
	};
	const finish = () => {
		if (!path.current) return;
		const mark = markOf(path.current);
		path.current = null;
		setDraft(null);
		if (mark) drawing.add(mark);
	};
	return (
		<>
			<canvas
				ref={canvas}
				className={styles.surface}
				data-tool={drawing.tool}
				data-image-marks={drawing.marks.length}
				onPointerDown={(event) => {
					if (event.button !== 0 || disabled || !place) return;
					// The press ends a text being typed; it does not start another one.
					if (drawing.tool === 'text') {
						if (text) return;
						event.preventDefault();
						const at = point(event);
						setText({ x: at.x, y: at.y - (fontSize * textLine) / 2 / place.scale });
						drawing.setTyping(true);
						return;
					}
					event.currentTarget.setPointerCapture(event.pointerId);
					path.current = [point(event)];
					setDraft(markOf(path.current));
				}}
				onPointerMove={(event) => {
					if (!path.current) return;
					path.current.push(point(event));
					setDraft(markOf(path.current));
				}}
				onPointerUp={finish}
				onPointerCancel={() => {
					path.current = null;
					setDraft(null);
				}}
			/>
			{text && place && (
				<MarkText
					key={`${text.x}:${text.y}`}
					locale={locale}
					x={place.x + text.x * place.scale}
					y={place.y + text.y * place.scale}
					color={drawing.color}
					done={(value) => {
						setText(null);
						drawing.setTyping(false);
						if (value)
							drawing.add({
								kind: 'text',
								color: drawing.color,
								size: fontSize / place.scale,
								at: text,
								text: value,
							});
					}}
				/>
			)}
		</>
	);
}
/** The text of a mark while it is typed: ↩ or a click elsewhere puts it on the picture, ⇧↩ starts a line, Esc drops it. */
function MarkText({
	locale,
	x,
	y,
	color,
	done,
}: {
	locale: Locale;
	x: number;
	y: number;
	color: MarkColor;
	done(value: string): void;
}) {
	const field = useRef<HTMLTextAreaElement>(null),
		ended = useRef(false);
	const end = (value: string) => {
		if (ended.current) return;
		ended.current = true;
		// The viewer keeps the keys (⌘Z, ←/→, Esc) once the field is gone.
		if (document.activeElement === field.current)
			field.current?.closest('dialog')?.focus({ preventScroll: true });
		done(value);
	};
	useEffect(() => field.current?.focus({ preventScroll: true }), []);
	return (
		<textarea
			ref={field}
			className={styles.text}
			aria-label={t(locale, 'Text on the picture')}
			style={{ left: x, top: y, color: `var(--mark-${color})`, fontSize, lineHeight: textLine }}
			rows={1}
			maxLength={500}
			spellCheck={false}
			onBlur={(event) => end(event.currentTarget.value.trimEnd())}
			onKeyDown={(event) => {
				if (event.nativeEvent.isComposing) return;
				if (event.key === 'Escape') {
					event.preventDefault();
					event.stopPropagation();
					end('');
				} else if (event.key === 'Enter' && !event.shiftKey) {
					event.preventDefault();
					end(event.currentTarget.value.trimEnd());
				}
			}}
		/>
	);
}
export function DrawingBar({
	locale,
	drawing,
	ready,
	saving,
	failed,
	save,
}: {
	locale: Locale;
	drawing: Drawing;
	ready: boolean;
	saving: boolean;
	/** A toast would lie under the modal viewer, so the error stands over the bar. */ failed: boolean;
	save(): void;
}) {
	const undo = t(locale, 'Undo (drawing)');
	return (
		<div className={styles.foot}>
			{failed && (
				<p className={styles.error} role="alert">
					{t(locale, 'Could not save the drawing.')}
				</p>
			)}
			<div className={styles.bar} data-size="l" data-drawing-bar>
				<div className={styles.group} role="group" aria-label={t(locale, 'Drawing tools')}>
					{markTools.map((tool) => (
						<IconButton
							key={tool}
							label={t(locale, tools[tool].label)}
							aria-pressed={drawing.tool === tool}
							onClick={() => drawing.setTool(tool)}>
							<Glyph name={tools[tool].glyph} size={16} />
						</IconButton>
					))}
				</div>
				<span className={styles.line} aria-hidden="true" />
				<SwatchPicker
					label={t(locale, 'Drawing color')}
					values={markColors}
					value={drawing.color}
					onChange={drawing.setColor}
					name={(color) => t(locale, colorNames[color])}
					color={(color) => `var(--mark-${color})`}
				/>
				<span className={styles.line} aria-hidden="true" />
				<IconButton
					label={undo}
					hint={`${undo} (${formatAccelerator('CmdOrCtrl+Z')})`}
					disabled={!drawing.marks.length || saving}
					onClick={drawing.undo}>
					<Glyph name="undo" size={16} />
				</IconButton>
				<Button appearance="primary" disabled={!ready || saving} aria-busy={saving} onClick={save}>
					{t(locale, 'Add to message')}
				</Button>
			</div>
		</div>
	);
}
