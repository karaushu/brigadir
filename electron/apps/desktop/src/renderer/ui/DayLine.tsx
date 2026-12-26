import { useSyncExternalStore, type ReactNode } from 'react';
import { chatDayLabel, dayKey, type Locale } from '@brigadir/core';
import s from './DayLine.module.css';

function subscribe(listener: () => void) {
	// A minute is enough for a day; a computer that slept catches up when its window is seen again.
	const timer = setInterval(listener, 60_000);
	document.addEventListener('visibilitychange', listener);
	return () => {
		clearInterval(timer);
		document.removeEventListener('visibilitychange', listener);
	};
}
const today = () => dayKey(Date.now());
/** The local day, `yyyy-mm-dd`; renders again only when it changes (spec/chat#day-lines). */
export const useToday = () => useSyncExternalStore(subscribe, today, today);

/** spec/chat#day-lines: the line between the messages of two days, the same in every chat. The chat gives it its margins. */
export function DayLine({
	day,
	locale,
	className = '',
}: {
	day: string;
	locale: Locale;
	className?: string | undefined;
}) {
	return (
		<ChatLine className={className} data-day-line={day}>
			<time dateTime={day}>{chatDayLabel(locale, day, useToday())}</time>
		</ChatLine>
	);
}
/** A line across the chat that names what begins under it: a day, or another agent (spec/tasks#hand-over). */
export function ChatLine({
	className = '',
	children,
	...rest
}: {
	className?: string | undefined;
	children: ReactNode;
	[key: `data-${string}`]: string | undefined;
}) {
	return (
		<div {...rest} className={`${s.line} ${className}`}>
			{children}
		</div>
	);
}
