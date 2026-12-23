import type { ReactNode } from 'react';
import { t, type Locale } from '@brigadir/core';
import { Glyph } from './Glyph';
import app from '../App.module.css';
import s from './QueueGroup.module.css';

/** Rule 17: a group of a queue (spec/pull-requests-and-ci#pr-queue, spec/bots#cases) — its name and count, then its rows. With `toggle` it folds. */
export function QueueGroup({
	group,
	label,
	count,
	locale,
	open = true,
	toggle,
	children,
}: {
	group: string;
	label: string;
	count: number;
	locale: Locale;
	open?: boolean;
	toggle?: (() => void) | undefined;
	children?: ReactNode;
}) {
	const head = (
		<>
			{label} <small>{count.toLocaleString(locale)}</small>
		</>
	);
	return (
		<section className={s.group} data-queue-group={group}>
			<h3>
				{toggle ? (
					<button type="button" aria-expanded={open} onClick={toggle}>
						{head}
						<Glyph name="sidebar-chevron" size={10} />
					</button>
				) : (
					head
				)}
			</h3>
			{!count ? (
				<p className={s.none}>{t(locale, 'Nothing right now')}</p>
			) : (
				<div className={app.projectDisclosure} data-open={open} inert={!open} aria-hidden={!open}>
					<div>{children}</div>
				</div>
			)}
		</section>
	);
}
