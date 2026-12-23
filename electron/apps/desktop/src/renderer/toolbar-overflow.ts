/** spec/task-window#narrow-toolbar, spec/task-window-workspace#work-area: the task toolbar is title · Search · tabs · Commands · Agents · Tools · Layout. Search, the tabs, Tools
 *  and Layout always stay; when the toolbar is narrow, Commands fold and then Agents and Commands leave for «…». */
export type OverflowKey = 'agents' | 'commands';
export type CommandsSize = 'full' | 'compact' | 'minimal';
/** The toolbar's order, which the «…» menu keeps too. */
export const toolbarOrder: readonly OverflowKey[] = ['commands', 'agents'];
export type ToolbarStep = { commands: CommandsSize; out: readonly OverflowKey[] };
/** The steps from the widest to the narrowest: Commands lose their name, Agents leave (right to left), Commands keep
 *  only their glyph, then they leave too. Absent buttons take no step. */
export function toolbarSteps(present: readonly OverflowKey[]): ToolbarStep[] {
	const steps: ToolbarStep[] = [
		{ commands: 'full', out: [] },
		{ commands: 'compact', out: [] },
	];
	if (present.includes('agents')) steps.push({ commands: 'compact', out: ['agents'] });
	const agentsOut: OverflowKey[] = present.includes('agents') ? ['agents'] : [];
	if (present.includes('commands')) {
		steps.push({ commands: 'minimal', out: agentsOut });
		steps.push({ commands: 'minimal', out: [...agentsOut, 'commands'] });
	}
	return steps;
}
export type ToolbarWidths = {
	padding: number;
	gap: number;
	title: number;
	more: number;
	/** Search, Tools and Layout: always in the toolbar. */ fixed: number;
	commands: Record<CommandsSize, number> | null;
	items: Record<'agents', number>;
};
/** How the toolbar is drawn beside the step: the title's minimum (180 with labels, spec/task-window#narrow-toolbar) and the Commands
 *  size the width rule already folds them to (spec/search-menus-and-commands#project-commands), so the fit measures what is drawn. */
export type ToolbarFitOptions = {
	title?: number;
	commands?: CommandsSize;
	/** The least width of the tabs (spec/task-window-workspace#tabs-in-the-toolbar); 0 or absent — there are none. */ tabs?: number;
};
/** The width the toolbar needs at a step. */
export function toolbarWidth(
	step: ToolbarStep,
	present: readonly OverflowKey[],
	widths: ToolbarWidths,
	options: ToolbarFitOptions = {}
): number {
	const shown = (key: OverflowKey) => present.includes(key) && !step.out.includes(key);
	const parts = [
		options.title ?? widths.title,
		...(options.tabs ? [options.tabs] : []),
		...(widths.commands && shown('commands')
			? [widths.commands[narrower(step.commands, options.commands ?? 'full')]]
			: []),
		...(shown('agents') ? [widths.items.agents] : []),
		...(step.out.some((key) => present.includes(key)) ? [widths.more] : []),
		widths.fixed,
	];
	return (
		widths.padding + parts.reduce((sum, width) => sum + width, 0) + widths.gap * (parts.length - 1)
	);
}
/** The first step that fits `available`, else the last; `floor` is the last step's width. */
export function fitToolbar(
	available: number,
	present: readonly OverflowKey[],
	widths: ToolbarWidths,
	options: ToolbarFitOptions = {}
): { step: ToolbarStep; floor: number } {
	const steps = toolbarSteps(present),
		last = steps.at(-1)!;
	return {
		step:
			steps.find((step) => toolbarWidth(step, present, widths, options) <= available + 0.5) ?? last,
		floor: Math.ceil(toolbarWidth(last, present, widths)),
	};
}
/** Typical widths until a button has been measured once: M (28) buttons (spec/appearance#control-scale). `fixed` is the two 1 px rules round
 *  Search 28, Tools ~56 and the Layout capsule 104 with the gaps between them. */
export const defaultToolbarWidths: ToolbarWidths = {
	padding: 28,
	gap: 8,
	title: 70,
	more: 28,
	fixed: 1 + 28 + 1 + 56 + 104 + 4 * 8,
	commands: { full: 141, compact: 65, minimal: 41 },
	items: { agents: 55 },
};
/** The tabs' width a button gives way for (spec/task-window-workspace#tabs-in-the-toolbar); with nothing left to give way they go down to their CSS minimum. */
export const toolbarTabsWish = 320;
/** What the tabs' slot asks for: its tabs at their full width, `+ ▾` and the pinned Chat tab, up to the wish. The list of the tabs past
 *  an edge does not count, or its coming would call itself back. */
export function tabsWish(slot: HTMLElement): number {
	const strip = slot.querySelector<HTMLElement>('[role=tablist]');
	if (!strip) return slot.firstElementChild?.getBoundingClientRect().width ?? 0;
	let width = 0;
	for (const child of strip.children)
		if (!child.matches('[data-tabs-menu]')) width += child.scrollWidth + 4;
	return Math.min(toolbarTabsWish, width);
}
const order: CommandsSize[] = ['full', 'compact', 'minimal'];
/** The narrower of two sizes: the fit and the older width rule of spec/search-menus-and-commands#project-commands both may fold Commands. */
export function narrower(a: CommandsSize, b: CommandsSize): CommandsSize {
	return order[Math.max(order.indexOf(a), order.indexOf(b))]!;
}
