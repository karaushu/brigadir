/** spec/tasks#row-actions: the gesture of a row that moves left over its buttons, apart from the DOM. */
export type SwipeSample = { at: number; dx: number };
/** px per ms over the last `flickWindowMs` of the gesture. */
const flickSpeed = 0.11,
	flickWindowMs = 80,
	/** A flick still has to be a swipe: shorter than this it is a stray touch. */
	flickMin = 24;
/** Past the buttons the row follows at a quarter of the distance; what the gesture adds after this is dropped. */
export const swipeSlack = 60;
export const clampSwipe = (raw: number, width: number) =>
	Math.max(0, Math.min(raw, width + swipeSlack));
export const dampSwipe = (raw: number, width: number) =>
	raw <= width ? raw : width + (raw - width) * 0.25;
/** Leftward speed at `until`: a pointer that stopped before it was let go has none. */
export function swipeSpeed(samples: readonly SwipeSample[], until: number) {
	const recent = samples.filter(({ at }) => at >= until - flickWindowMs);
	if (recent.length < 2) return 0;
	const span = until - recent[0]!.at;
	return span > 0 ? recent.slice(1).reduce((sum, { dx }) => sum + dx, 0) / span : 0;
}
/** Whether the row stays open when the gesture ends. */
export function swipeOpens(offset: number, width: number, speed: number) {
	if (speed > flickSpeed && offset >= flickMin) return true;
	if (speed < -flickSpeed) return false;
	return offset >= width / 2;
}
/** A press becomes a drag after 6 px, and only sideways; `null` while it is too early to tell. */
export function dragIntent(dx: number, dy: number, open: boolean): 'drag' | 'other' | null {
	if (Math.max(Math.abs(dx), Math.abs(dy)) < 6) return null;
	return Math.abs(dx) > Math.abs(dy) && (dx < 0 || open) ? 'drag' : 'other';
}
