import { describe, expect, it } from 'vitest';
import { clampSwipe, dampSwipe, dragIntent, swipeOpens, swipeSpeed } from './row-swipe';

describe('the gesture of a row (spec/tasks#row-actions)', () => {
	it('stays open past half the buttons, slides back before it', () => {
		expect(swipeOpens(80, 160, 0)).toBe(true);
		expect(swipeOpens(79, 160, 0)).toBe(false);
	});
	it('opens on a flick left of at least 24 px and closes on a flick right', () => {
		expect(swipeOpens(24, 160, 0.2)).toBe(true);
		expect(swipeOpens(23, 160, 0.2)).toBe(false);
		expect(swipeOpens(150, 160, -0.2)).toBe(false);
	});
	it('takes the speed of the last 80 ms, none after a stop', () => {
		const samples = [0, 20, 40, 60].map((at) => ({ at, dx: 10 }));
		expect(swipeSpeed(samples, 60)).toBeCloseTo(0.5);
		expect(swipeSpeed(samples, 300)).toBe(0);
	});
	it('follows at a quarter past the buttons, up to 15 px', () => {
		expect(dampSwipe(100, 160)).toBe(100);
		expect(dampSwipe(clampSwipe(900, 160), 160)).toBe(175);
		expect(clampSwipe(-5, 160)).toBe(0);
	});
	it('leaves a click, a vertical move and a move right of a closed row alone', () => {
		expect(dragIntent(-5, 2, false)).toBeNull();
		expect(dragIntent(-6, 2, false)).toBe('drag');
		expect(dragIntent(-6, 9, false)).toBe('other');
		expect(dragIntent(9, 0, false)).toBe('other');
		expect(dragIntent(9, 0, true)).toBe('drag');
	});
});
