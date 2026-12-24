import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
	rowActions,
	t,
	taskMenuIcons,
	withShortcut,
	type AgentTask,
	type Locale,
	type MessageKey,
	type RowAction,
} from '@brigadir/core';
import { archiveTask, completeTask, showArchiveToast } from './Archive';
import {
	clampSwipe,
	dampSwipe,
	dragIntent,
	swipeOpens,
	swipeSpeed,
	type SwipeSample,
} from './row-swipe';
import { useWorkspace } from './store';
import { IconButton, type Appearance } from './ui/Controls';
import { Glyph, type GlyphName } from './ui/Glyph';
import { motionTime } from './ui/motion';
import { toastError } from './ui/Toast';
import { useCommandShortcut } from './ui/use-command-shortcut';
import s from './TaskSwipe.module.css';

/** A trackpad says nothing when the fingers leave it: the gesture is over after this long without a wheel event. */
const wheelEndMs = 160;
/** One row is open at a time: how the open one closes. */
let closeOpen: (() => void) | null = null;

type Look = {
	label: MessageKey;
	icon: GlyphName;
	appearance?: Appearance;
	failed: MessageKey;
};
const looks: Record<RowAction, Look> = {
	start: {
		label: 'Start task',
		icon: 'command-play',
		appearance: 'primary',
		failed: 'Could not start the task.',
	},
	reopen: {
		label: 'Move to in progress',
		// Not the menu's column glyph: alone on a button the running mark reads as loading.
		icon: taskMenuIcons.resume,
		appearance: 'primary',
		failed: 'Could not move the task.',
	},
	pin: { label: 'Pin task', icon: taskMenuIcons.pin, failed: 'Could not pin the task.' },
	complete: {
		label: 'Mark completed',
		icon: taskMenuIcons['move:completed'],
		appearance: 'primary',
		failed: 'Could not complete the task.',
	},
	stop: { label: 'Stop', icon: taskMenuIcons.stop, failed: 'Could not stop the task.' },
	archive: {
		label: 'Archive',
		icon: taskMenuIcons.archive,
		failed: 'Could not archive the task.',
	},
	delete: {
		label: 'Delete task…',
		icon: taskMenuIcons.delete,
		appearance: 'danger',
		failed: 'Could not delete the task.',
	},
};
const unpin: Look = { ...looks.pin, label: 'Unpin task', failed: 'Could not unpin the task.' };

async function run(action: RowAction, task: AgentTask) {
	const key = { projectId: task.projectId, id: task.id };
	if (action === 'complete') return completeTask(task);
	if (action === 'archive') return archiveTask(task);
	if (action === 'start' || action === 'reopen') await window.brigadir.moveTask(key, 'progress');
	else {
		const done = await window.brigadir.taskRowAction(
			key,
			action === 'pin' && task.pinned ? 'unpin' : action
		);
		if (done === 'archived') showArchiveToast(task);
	}
	await useWorkspace.getState().load();
}

/** spec/tasks#row-actions: a sidebar row that a swipe or a drag to the left moves off its buttons. */
export function TaskSwipe({
	task,
	tasks,
	locale,
	children,
}: {
	task: AgentTask;
	tasks: readonly AgentTask[];
	locale: Locale;
	children: ReactNode;
}) {
	const [offset, setOffset] = useState(0),
		[open, setOpen] = useState(false),
		[settling, setSettling] = useState(false),
		[dragging, setDragging] = useState(false);
	const root = useRef<HTMLDivElement>(null),
		buttons = useRef<HTMLDivElement>(null),
		/** Where the gesture is, before damping. */ raw = useRef(0),
		samples = useRef<SwipeSample[]>([]),
		drag = useRef<{ x: number; y: number; last: number; from: number; moved: boolean } | null>(
			null
		),
		swallow = useRef(false),
		wheelTimer = useRef<ReturnType<typeof setTimeout>>(undefined),
		settleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
	const actions = rowActions(task, tasks),
		archiveKey = useCommandShortcut()('archive-task');
	// Before the first move the buttons are not drawn, so nothing is past them yet.
	const width = () => buttons.current?.offsetWidth ?? Infinity;

	const settle = (next: boolean) => {
		clearTimeout(wheelTimer.current);
		clearTimeout(settleTimer.current);
		samples.current = [];
		// The focus goes back to the row before its buttons are gone.
		if (!next && buttons.current?.contains(document.activeElement))
			root.current
				?.querySelector<HTMLElement>('[data-sidebar-task]')
				?.focus({ preventScroll: true });
		raw.current = next ? width() : 0;
		setSettling(true);
		setOffset(raw.current);
		setOpen(next);
		settleTimer.current = setTimeout(() => setSettling(false), motionTime('--motion-travel'));
	};
	const close = useRef(() => {});
	close.current = () => settle(false);
	const [closeRow] = useState(() => () => close.current());

	const begin = () => {
		if (closeOpen !== closeRow) closeOpen?.();
		closeOpen = closeRow;
		clearTimeout(settleTimer.current);
		setSettling(false);
	};
	const move = (dx: number, at: number) => {
		raw.current = clampSwipe(raw.current + dx, width());
		samples.current = [...samples.current.slice(-31), { at, dx }];
		setOffset(dampSwipe(raw.current, width()));
	};
	const end = (at: number) =>
		settle(swipeOpens(raw.current, width(), swipeSpeed(samples.current, at)));

	useEffect(
		() => () => {
			clearTimeout(wheelTimer.current);
			clearTimeout(settleTimer.current);
			if (closeOpen === closeRow) closeOpen = null;
		},
		[]
	);
	useEffect(() => {
		if (!open) return;
		const press = (event: PointerEvent) => {
			if (!root.current?.contains(event.target as Node)) closeRow();
		};
		const key = (event: KeyboardEvent) => {
			if (event.key !== 'Escape' || document.querySelector('dialog:modal')) return;
			event.preventDefault();
			event.stopPropagation();
			closeRow();
		};
		document.addEventListener('pointerdown', press, true);
		document.addEventListener('keydown', key, true);
		return () => {
			document.removeEventListener('pointerdown', press, true);
			document.removeEventListener('keydown', key, true);
		};
	}, [open]);
	// The task's state changed under an open row: other buttons, another width.
	const set = actions.join();
	useLayoutEffect(() => {
		if (!open) return;
		if (set) settle(true);
		else settle(false);
	}, [set]);

	const moved = offset > 0 || settling;
	return (
		<div
			ref={root}
			className={s.swipe}
			data-swipe={task.id}
			data-moved={moved || undefined}
			data-open={open || undefined}
			data-settling={settling || undefined}
			data-dragging={dragging || undefined}
			onWheel={(event) => {
				if (!actions.length || drag.current?.moved) return;
				if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
				if (event.deltaX < 0 && raw.current === 0) return;
				begin();
				move(event.deltaX, event.timeStamp);
				const at = event.timeStamp;
				clearTimeout(wheelTimer.current);
				wheelTimer.current = setTimeout(() => end(at), wheelEndMs);
			}}
			onPointerDown={(event) => {
				swallow.current = false;
				if (event.button !== 0 || !actions.length) return;
				if (buttons.current?.contains(event.target as Node)) return;
				drag.current = {
					x: event.clientX,
					y: event.clientY,
					last: event.clientX,
					from: raw.current,
					moved: false,
				};
			}}
			onPointerMove={(event) => {
				const state = drag.current;
				if (!state) return;
				if (!state.moved) {
					const intent = dragIntent(event.clientX - state.x, event.clientY - state.y, open);
					if (intent === 'other') drag.current = null;
					if (intent !== 'drag') return;
					state.moved = true;
					event.currentTarget.setPointerCapture(event.pointerId);
					clearTimeout(wheelTimer.current);
					begin();
					setDragging(true);
				}
				move(state.last - event.clientX, event.timeStamp);
				state.last = event.clientX;
			}}
			onPointerUp={(event) => {
				const state = drag.current;
				drag.current = null;
				if (!state?.moved) return;
				swallow.current = true;
				setDragging(false);
				end(event.timeStamp);
			}}
			onPointerCancel={() => {
				const state = drag.current;
				drag.current = null;
				if (!state?.moved) return;
				setDragging(false);
				settle(state.from > 0);
			}}
			onClickCapture={(event) => {
				const dragged = swallow.current;
				swallow.current = false;
				if (!dragged && buttons.current?.contains(event.target as Node)) return;
				// A click on the moved row only closes it; Enter (`detail` 0) still opens the task.
				if (!dragged && open) closeRow();
				if (dragged || (open && event.detail > 0)) {
					event.preventDefault();
					event.stopPropagation();
				}
			}}>
			<div style={offset > 0 ? { translate: `${-offset}px 0` } : undefined}>{children}</div>
			{moved && actions.length > 0 && (
				<div
					ref={buttons}
					className={s.actions}
					role="group"
					aria-label={t(locale, 'Task menu')}
					inert={!open}
					style={{ translate: `calc(100% - ${offset}px) 0` }}>
					{actions.map((action) => {
						const look = action === 'pin' && task.pinned ? unpin : looks[action],
							label = t(locale, look.label);
						return (
							<IconButton
								key={action}
								size="m"
								shape="round"
								variant={look.appearance === 'primary' ? 'solid' : 'soft'}
								appearance={look.appearance ?? 'neutral'}
								label={label}
								hint={action === 'archive' ? withShortcut(label, archiveKey) : label}
								aria-pressed={action === 'pin' ? !!task.pinned : undefined}
								data-row-action={action}
								onClick={() => {
									closeRow();
									void run(action, task).catch(() => toastError(t(locale, look.failed)));
								}}>
								<Glyph name={look.icon} size={16} />
							</IconButton>
						);
					})}
				</div>
			)}
		</div>
	);
}
