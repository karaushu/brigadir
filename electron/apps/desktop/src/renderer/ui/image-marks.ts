/** spec/chat#image-marks: marks drawn on a picture. All coordinates and sizes are in the picture's own pixels; a mark may lie outside it. */
export type Point = { x: number; y: number };
export type Rect = Point & { width: number; height: number };
export const markColors = ['red', 'yellow', 'blue'] as const;
export type MarkColor = (typeof markColors)[number];
export const markTools = ['pen', 'arrow', 'box', 'text', 'mask'] as const;
export type MarkTool = (typeof markTools)[number];
export type Mark =
	| { kind: 'pen'; color: MarkColor; width: number; points: Point[] }
	/** `bend`: the control point of the curve; null — a straight arrow. */
	| { kind: 'arrow'; color: MarkColor; width: number; from: Point; to: Point; bend: Point | null }
	| { kind: 'box'; color: MarkColor; width: number; rect: Rect }
	/** `at`: the top left corner; `size`: the font's. */
	| { kind: 'text'; color: MarkColor; size: number; at: Point; text: string }
	| { kind: 'mask'; rect: Rect };
export const textLine = 1.3;

export const rectOf = (a: Point, b: Point): Rect => ({
	x: Math.min(a.x, b.x),
	y: Math.min(a.y, b.y),
	width: Math.abs(a.x - b.x),
	height: Math.abs(a.y - b.y),
});
/** The part of `rect` over the picture, on whole pixels; null — none. */
export function insidePicture(rect: Rect, picture: { width: number; height: number }): Rect | null {
	const x = Math.max(0, Math.floor(rect.x)),
		y = Math.max(0, Math.floor(rect.y)),
		right = Math.min(picture.width, Math.ceil(rect.x + rect.width)),
		bottom = Math.min(picture.height, Math.ceil(rect.y + rect.height));
	return right > x && bottom > y ? { x, y, width: right - x, height: bottom - y } : null;
}
/** The arrow of a drag: straight, or a curve through the drag's farthest point when the hand clearly went round. */
export function arrowOf(points: readonly Point[]): { from: Point; to: Point; bend: Point | null } {
	const from = points[0]!,
		to = points.at(-1)!,
		length = Math.hypot(to.x - from.x, to.y - from.y);
	let far = 0,
		top: Point | null = null;
	if (length > 0)
		for (const point of points) {
			const off =
				Math.abs((to.x - from.x) * (from.y - point.y) - (from.x - point.x) * (to.y - from.y)) /
				length;
			if (off > far) {
				far = off;
				top = point;
			}
		}
	if (!top || far < length * 0.12) return { from, to, bend: null };
	// A quadratic passes its middle at a quarter of each end and half of the control point.
	return {
		from,
		to,
		bend: { x: 2 * top.x - (from.x + to.x) / 2, y: 2 * top.y - (from.y + to.y) / 2 },
	};
}
/** The two ends of an arrow's head, turned as the line arrives. */
export function arrowHead(arrow: {
	from: Point;
	to: Point;
	bend: Point | null;
	width: number;
}): [Point, Point] {
	const { to } = arrow,
		tail = arrow.bend ?? arrow.from,
		angle = Math.atan2(to.y - tail.y, to.x - tail.x),
		size = Math.min(
			arrow.width * 4.5,
			Math.max(arrow.width * 2, Math.hypot(to.x - arrow.from.x, to.y - arrow.from.y) * 0.6)
		);
	const end = (turn: number): Point => ({
		x: to.x - size * Math.cos(angle + turn),
		y: to.y - size * Math.sin(angle + turn),
	});
	return [end(0.6), end(-0.6)];
}
/** A mask's cell: about as tall as half of the hidden place, so a line of text under it cannot be read back. */
export const maskCell = (rect: Rect) =>
	Math.min(64, Math.max(16, Math.ceil(Math.min(rect.width, rect.height) / 2)));
export function markBounds(mark: Mark, textWidth: (text: string, size: number) => number): Rect {
	if (mark.kind === 'mask') return mark.rect;
	if (mark.kind === 'text') {
		const lines = mark.text.split('\n');
		return {
			...mark.at,
			width: Math.max(...lines.map((line) => textWidth(line, mark.size))),
			height: lines.length * mark.size * textLine,
		};
	}
	const points =
		mark.kind === 'pen'
			? mark.points
			: mark.kind === 'box'
				? [mark.rect, { x: mark.rect.x + mark.rect.width, y: mark.rect.y + mark.rect.height }]
				: [mark.from, mark.to, ...(mark.bend ? [mark.bend] : []), ...arrowHead(mark)];
	const half = mark.width / 2,
		xs = points.map((point) => point.x),
		ys = points.map((point) => point.y),
		x = Math.min(...xs) - half,
		y = Math.min(...ys) - half;
	return { x, y, width: Math.max(...xs) + half - x, height: Math.max(...ys) + half - y };
}
/** What goes into the message: the whole picture, grown to the marks beside it with a margin. A mask adds nothing outside. */
export function markedBounds(
	picture: { width: number; height: number },
	marks: readonly Mark[],
	textWidth: (text: string, size: number) => number
): Rect {
	let left = 0,
		top = 0,
		right = picture.width,
		bottom = picture.height;
	for (const mark of marks) {
		if (mark.kind === 'mask') continue;
		const box = markBounds(mark, textWidth),
			margin = mark.kind === 'text' ? mark.size : mark.width * 4;
		if (box.x < 0) left = Math.min(left, box.x - margin);
		if (box.y < 0) top = Math.min(top, box.y - margin);
		if (box.x + box.width > picture.width) right = Math.max(right, box.x + box.width + margin);
		if (box.y + box.height > picture.height) bottom = Math.max(bottom, box.y + box.height + margin);
	}
	const x = Math.floor(left),
		y = Math.floor(top);
	return { x, y, width: Math.ceil(right) - x, height: Math.ceil(bottom) - y };
}
export type MarkStyle = { colors: Record<MarkColor, string>; font: string };
/** Draws the marks over the picture that is already on `ctx`; masks go first, so they never cover a note. */
export function paintMarks(
	ctx: CanvasRenderingContext2D,
	picture: HTMLImageElement,
	marks: readonly Mark[],
	style: MarkStyle
) {
	for (const mark of marks) if (mark.kind === 'mask') paintMask(ctx, picture, mark.rect);
	ctx.lineCap = ctx.lineJoin = 'round';
	for (const mark of marks) {
		if (mark.kind === 'mask') continue;
		ctx.strokeStyle = ctx.fillStyle = style.colors[mark.color];
		if (mark.kind === 'text') {
			ctx.font = `600 ${mark.size}px ${style.font}`;
			ctx.textBaseline = 'middle';
			mark.text
				.split('\n')
				.forEach((line, index) =>
					ctx.fillText(line, mark.at.x, mark.at.y + (index + 0.5) * mark.size * textLine)
				);
			continue;
		}
		ctx.lineWidth = mark.width;
		ctx.beginPath();
		if (mark.kind === 'box') {
			const { x, y, width, height } = mark.rect;
			ctx.roundRect(x, y, width, height, Math.min(mark.width * 3, width / 2, height / 2));
		} else if (mark.kind === 'arrow') {
			const [left, right] = arrowHead(mark);
			ctx.moveTo(mark.from.x, mark.from.y);
			if (mark.bend) ctx.quadraticCurveTo(mark.bend.x, mark.bend.y, mark.to.x, mark.to.y);
			else ctx.lineTo(mark.to.x, mark.to.y);
			ctx.moveTo(left.x, left.y);
			ctx.lineTo(mark.to.x, mark.to.y);
			ctx.lineTo(right.x, right.y);
		} else {
			const [first, ...rest] = mark.points;
			ctx.moveTo(first!.x, first!.y);
			// Through the middles of the steps, so a hand-drawn line has no corners.
			rest.forEach((point, index) => {
				const next = rest[index + 1];
				if (next)
					ctx.quadraticCurveTo(point.x, point.y, (point.x + next.x) / 2, (point.y + next.y) / 2);
				else ctx.lineTo(point.x, point.y);
			});
			if (!rest.length) ctx.lineTo(first!.x, first!.y);
		}
		ctx.stroke();
	}
}
function paintMask(ctx: CanvasRenderingContext2D, picture: HTMLImageElement, area: Rect) {
	const rect = insidePicture(area, {
		width: picture.naturalWidth,
		height: picture.naturalHeight,
	});
	if (!rect) return;
	const cell = maskCell(rect),
		small = document.createElement('canvas');
	small.width = Math.max(1, Math.round(rect.width / cell));
	small.height = Math.max(1, Math.round(rect.height / cell));
	const mean = small.getContext('2d')!;
	mean.imageSmoothingQuality = 'high';
	mean.drawImage(picture, rect.x, rect.y, rect.width, rect.height, 0, 0, small.width, small.height);
	ctx.save();
	ctx.imageSmoothingEnabled = false;
	// A clear picture stays covered: its cells lie on their own opaque ground.
	ctx.clearRect(rect.x, rect.y, rect.width, rect.height);
	ctx.drawImage(small, rect.x, rect.y, rect.width, rect.height);
	ctx.restore();
}
/** The picture with its marks as PNG in base64, scaled down until it fits `limit` bytes (spec/composer#attachments). */
export async function markedPng(
	picture: HTMLImageElement,
	marks: readonly Mark[],
	style: MarkStyle & { ground: string },
	limit: number
): Promise<string> {
	const canvas = document.createElement('canvas'),
		ctx = canvas.getContext('2d')!;
	const area = markedBounds(
		{ width: picture.naturalWidth, height: picture.naturalHeight },
		marks,
		(text, size) => {
			ctx.font = `600 ${size}px ${style.font}`;
			return ctx.measureText(text).width;
		}
	);
	let scale = 1;
	for (let step = 0; step < 7; step++) {
		canvas.width = Math.max(1, Math.round(area.width * scale));
		canvas.height = Math.max(1, Math.round(area.height * scale));
		const wide = area.width > picture.naturalWidth || area.height > picture.naturalHeight;
		if (wide) {
			ctx.fillStyle = style.ground;
			ctx.fillRect(0, 0, canvas.width, canvas.height);
		}
		ctx.setTransform(scale, 0, 0, scale, -area.x * scale, -area.y * scale);
		ctx.imageSmoothingQuality = 'high';
		ctx.drawImage(picture, 0, 0);
		paintMarks(ctx, picture, marks, style);
		const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
		if (!blob) throw new Error('The picture could not be drawn');
		if (blob.size <= limit) return base64(blob);
		scale *= Math.min(0.9, Math.sqrt(limit / blob.size) * 0.95);
	}
	throw new Error('Image is too large');
}
const base64 = (blob: Blob) =>
	new Promise<string>((done, fail) => {
		const reader = new FileReader();
		reader.onload = () => done(String(reader.result).split(',', 2)[1]!);
		reader.onerror = () => fail(reader.error);
		reader.readAsDataURL(blob);
	});
