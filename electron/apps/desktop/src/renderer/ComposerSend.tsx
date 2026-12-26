import { useEffect, useId, useRef, useState } from 'react';
import { withPlatformKeys, formatAccelerator, t, type Locale } from '@brigadir/core';
import { SplitButton, Button } from './ui/Controls';
import { Glyph } from './ui/Glyph';
import { MenuItem, MenuPopover } from './ui/Popover';
import styles from './ComposerSend.module.css';

const LONG_PRESS_MS = 500;
type Props = {
	locale: Locale;
	busy: boolean;
	interruptible?: boolean;
	/** spec/composer-steering-queue-and-ghost#steering-hold: ↩ goes into the running turn, ⌘↩ to the queue. */ steers: boolean;
	filled: boolean;
	stopDisabled: boolean;
	sendDisabled: boolean;
	stopShortcut: string | undefined;
	queueShortcut: string | undefined;
	onStop(): void;
	onSendNow(): void;
	onQueue(): void;
	/** spec/composer-steering-queue-and-ghost#task-question: asks the text beside the chat; without it Send has no menu while the agent is idle. */
	onQuick?: (() => void) | undefined;
	quickDisabled?: boolean;
	quickShortcut?: string | undefined;
};
/** The island's right end (spec/composer#island, spec/composer-steering-queue-and-ghost#steering-hold): Stop while the agent works, Send once there is something to send; while a turn runs
 *  with steering Stop steps back to secondary. The chevron beside Send — its right click and long press too — opens the ways to send:
 *  into the turn, to the queue, or as a quick question beside the chat. */
export function ComposerSend({
	locale,
	busy,
	interruptible = false,
	steers,
	filled,
	stopDisabled,
	sendDisabled,
	stopShortcut,
	queueShortcut,
	onStop,
	onSendNow,
	onQueue,
	onQuick,
	quickDisabled = false,
	quickShortcut,
}: Props) {
	const [open, setOpen] = useState<false | 'keyboard' | 'pointer'>(false),
		id = useId();
	const sendButton = useRef<HTMLButtonElement>(null),
		chevron = useRef<HTMLButtonElement>(null),
		// The button that opened the menu: it stands over it and gets the focus back.
		opener = useRef<HTMLButtonElement>(null);
	const press = useRef<{ timer: ReturnType<typeof setTimeout> | null; opened: boolean }>({
		timer: null,
		opened: false,
	});
	const steered = busy && steers,
		quick = Boolean(onQuick) && filled;
	const offered = quick || (steered && filled && !sendDisabled);
	const queueKey = queueShortcut ? formatAccelerator(queueShortcut) : '';
	const aria = (shortcut: string | undefined) => shortcut?.replace('CmdOrCtrl', 'Meta');
	const items = [
		...(busy && !steers && !interruptible
			? []
			: [
					{
						label: t(locale, busy ? 'Send now' : 'Send'),
						detail: steered ? t(locale, 'The agent sees it at its next step') : undefined,
						key: formatAccelerator('Enter'),
						shortcut: 'Enter',
						icon: 'send-now' as const,
						disabled: sendDisabled,
						run: onSendNow,
					},
				]),
		...(busy && !interruptible
			? [
					{
						label: t(locale, 'Add to queue'),
						detail: t(locale, 'Waits until the agent finishes'),
						key: steers ? queueKey : formatAccelerator('Enter'),
						shortcut: steers ? aria(queueShortcut) : 'Enter',
						icon: 'clock' as const,
						disabled: sendDisabled,
						run: steers ? onQueue : onSendNow,
					},
				]
			: []),
		...(quick
			? [
					{
						label: t(locale, 'Quick question'),
						detail: t(
							locale,
							busy ? 'The agent keeps working' : 'The answer stays out of the chat'
						),
						key: quickShortcut ? formatAccelerator(quickShortcut) : '',
						shortcut: aria(quickShortcut),
						icon: 'comment' as const,
						disabled: quickDisabled,
						run: onQuick!,
					},
				]
			: []),
	];
	function show(keyboard: boolean) {
		if (!offered) return;
		opener.current = sendButton.current;
		setOpen(keyboard ? 'keyboard' : 'pointer');
	}
	useEffect(() => {
		if (!offered) setOpen(false);
	}, [offered]);
	const clearPress = () => {
		if (press.current.timer) clearTimeout(press.current.timer);
		press.current.timer = null;
	};
	useEffect(() => clearPress, []);
	const stopTitle = stopShortcut
		? `${t(locale, 'Stop')} · ${formatAccelerator(stopShortcut)}`
		: t(locale, 'Stop');
	const sendTitle =
		busy && !interruptible
			? steers
				? withPlatformKeys(t(locale, 'Send now · ↩ · To the queue · {queue}')).replace(
						'{queue}',
						queueKey
					)
				: t(locale, 'Add to queue')
			: t(locale, 'Send');
	return (
		<span className={styles.send}>
			{busy && (
				<Button
					size="m"
					className={styles.button}
					appearance={filled ? 'neutral' : 'primary'}
					aria-label={t(locale, 'Stop')}
					title={stopTitle}
					disabled={stopDisabled}
					onClick={onStop}>
					<Glyph name="stop" size={11} />
				</Button>
			)}
			{(!busy || filled) && (
				<SplitButton
					ref={sendButton}
					size="m"
					className={styles.main ?? ''}
					aria-label={t(locale, busy && !steers && !interruptible ? 'Add to queue' : 'Send')}
					title={sendTitle}
					appearance="primary"
					type="submit"
					disabled={sendDisabled}
					second={
						quick
							? {
									label: t(locale, 'Ways to send'),
									ref: chevron,
									disabled: false,
									expanded: !!open,
									// A click with the keyboard has no pointer: the menu then starts on its first item.
									onClick: () => {
										opener.current = chevron.current;
										setOpen(open ? false : 'keyboard');
									},
								}
							: undefined
					}
					onContextMenu={(event) => {
						if (!offered) return;
						event.preventDefault();
						show(false);
					}}
					onKeyDown={(event) => {
						if (
							offered &&
							(event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))
						) {
							event.preventDefault();
							show(true);
						}
					}}
					onPointerDown={(event) => {
						press.current.opened = false;
						if (event.button !== 0 || !offered) return;
						clearPress();
						press.current.timer = setTimeout(() => {
							press.current.timer = null;
							press.current.opened = true;
							show(false);
						}, LONG_PRESS_MS);
					}}
					onPointerUp={clearPress}
					onPointerLeave={clearPress}
					onPointerCancel={clearPress}
					onClick={(event) => {
						if (press.current.opened) {
							press.current.opened = false;
							event.preventDefault();
						}
					}}>
					<Glyph name="send" size={13} />
				</SplitButton>
			)}
			{offered && (
				<MenuPopover
					id={id}
					open={!!open}
					onClose={() => setOpen(false)}
					anchor={opener}
					side="top"
					align="end"
					width={318}
					label={t(locale, 'Send')}
					locale={locale}
					initialFocus={open === 'pointer' ? (popover) => popover : undefined}>
					{items.map((item) => (
						<MenuItem
							key={item.icon}
							icon={<Glyph name={item.icon} size={14} />}
							description={item.detail}
							kbd={item.key || undefined}
							keyshortcuts={item.shortcut}
							disabled={item.disabled}
							onSelect={item.run}>
							{item.label}
						</MenuItem>
					))}
				</MenuPopover>
			)}
		</span>
	);
}
