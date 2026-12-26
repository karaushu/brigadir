import { describe, expect, it } from 'vitest';
import { arrowOf, insidePicture, markedBounds, maskCell, rectOf, type Mark } from './image-marks';

const picture = { width: 400, height: 300 },
	textWidth = (text: string, size: number) => (text.length * size) / 2;

describe('spec/chat#image-marks', () => {
	it('keeps the picture as it is while every mark lies on it', () => {
		const marks: Mark[] = [
			{ kind: 'box', color: 'red', width: 4, rect: { x: 20, y: 20, width: 100, height: 40 } },
			{ kind: 'mask', rect: { x: 0, y: 0, width: 400, height: 300 } },
		];
		expect(markedBounds(picture, marks, textWidth)).toEqual({ x: 0, y: 0, ...picture });
	});
	it('grows to the marks beside the picture, only on their side', () => {
		const bounds = markedBounds(
			picture,
			[{ kind: 'text', color: 'red', size: 20, at: { x: 420, y: 100 }, text: 'first\nsecond' }],
			textWidth
		);
		expect(bounds).toEqual({ x: 0, y: 0, width: 420 + 60 + 20, height: 300 });
		const left = markedBounds(
			picture,
			[
				{
					kind: 'arrow',
					color: 'red',
					width: 4,
					from: { x: -80, y: 50 },
					to: { x: 10, y: 50 },
					bend: null,
				},
			],
			textWidth
		);
		expect(left.x).toBeLessThan(-80);
		expect(left.x + left.width).toBe(400);
		expect(left.y).toBe(0);
	});
	it('draws a straight arrow for a shaky hand and a curve for a round drag', () => {
		expect(
			arrowOf([
				{ x: 0, y: 0 },
				{ x: 50, y: 3 },
				{ x: 100, y: 0 },
			]).bend
		).toBeNull();
		// The curve passes through the farthest point of the drag.
		expect(
			arrowOf([
				{ x: 0, y: 0 },
				{ x: 50, y: 40 },
				{ x: 100, y: 0 },
			]).bend
		).toEqual({ x: 50, y: 80 });
	});
	it('hides only what is on the picture, in squares too coarse for its text', () => {
		expect(insidePicture(rectOf({ x: 390, y: 310 }, { x: 450, y: 200 }), picture)).toEqual({
			x: 390,
			y: 200,
			width: 10,
			height: 100,
		});
		expect(insidePicture({ x: 410, y: 0, width: 20, height: 20 }, picture)).toBeNull();
		expect(maskCell({ x: 0, y: 0, width: 300, height: 24 })).toBe(16);
		expect(maskCell({ x: 0, y: 0, width: 300, height: 60 })).toBe(30);
	});
});
