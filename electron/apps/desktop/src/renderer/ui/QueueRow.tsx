import type { ReactNode } from 'react';
import { relativeAge, type Locale } from '@brigadir/core';
import s from './QueueRow.module.css';

export type QueueTone = 'you' | 'good' | 'live' | 'quiet';
/** Rule 17: a row of a queue (spec/pull-requests-and-ci#pr-queue, spec/bots#cases) — who moves it, the title, why it stands here, a quiet line. */
export function QueueRow({
	mark,
	title,
	hint,
	trail,
	why,
	meta,
	at,
	now,
	locale,
	done,
	selected,
	open,
	menu,
	...data
}: {
	mark: ReactNode;
	title: string;
	hint?: string;
	/** After the title (a PR's checks). */ trail?: ReactNode;
	/** Left out for a finished row: its outcome stands in `meta`. */ why?:
		{ text: string; detail?: string; tone: QueueTone } | undefined;
	meta: ReactNode;
	at: string;
	now: number;
	locale: Locale;
	done?: boolean;
	selected: boolean;
	open(): void;
	/** The row's native menu: right-click, the ContextMenu key, `⇧F10`. */ menu?(): void;
} & Record<`data-${string}`, string | number | boolean | undefined>) {
	return (
		<button
			type="button"
			className={s.row}
			{...data}
			data-done={done || undefined}
			aria-pressed={selected}
			title={hint ?? title}
			onContextMenu={(event) => {
				if (!menu) return;
				event.preventDefault();
				menu();
			}}
			onKeyDown={(event) => {
				if (menu && (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) {
					event.preventDefault();
					menu();
				}
			}}
			onClick={open}>
			{mark}
			<span className={s.copy}>
				<span className={s.head}>
					<span className={s.title}>{title}</span>
					{trail}
				</span>
				{why && (
					<span className={s.why} data-tone={why.tone}>
						<b>{why.text}</b>
						{why.detail && ` · ${why.detail}`}
					</span>
				)}
				<small className={s.meta}>
					<span>{meta}</span>
					{at && <time dateTime={at}>{relativeAge(locale, at, now)}</time>}
				</small>
			</span>
		</button>
	);
}
