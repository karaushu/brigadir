import type { ComponentProps, ReactNode } from 'react';
import { ListCard } from './ListCard';
import s from './SummaryPage.module.css';

/** spec/appearance#summary-page (rule 17): the page of a pull request section with nothing chosen and a task's Status. */
export function SummaryPage({ className = '', ...props }: ComponentProps<'div'>) {
	return <div {...props} className={`${s.page} ${className}`} />;
}
export function SummaryColumns({ side, children }: { side?: ReactNode; children: ReactNode }) {
	return (
		<div className={s.columns}>
			<div className={s.main}>{children}</div>
			{side && <div className={s.side}>{side}</div>}
		</div>
	);
}
/** A short fact of the side column: a mark, what it is and a quiet line under it; with `onClick` the whole fact is a button. */
export function SummaryFact({
	mark,
	title,
	note,
	wrap = false,
	onClick,
}: {
	mark: ReactNode;
	title: ReactNode;
	note?: ReactNode;
	/** The lines wrap instead of ending in «…». */ wrap?: boolean;
	onClick?: () => void;
}) {
	const body = (
		<>
			{mark}
			<span>
				<b>{title}</b>
				{note && <small>{note}</small>}
			</span>
		</>
	);
	return onClick ? (
		<button type="button" className={s.fact} onClick={onClick}>
			{body}
		</button>
	) : (
		<div className={s.fact} data-wrap={wrap || undefined}>
			{body}
		</div>
	);
}
/** A titled block of rows. */
export function SummaryBlock({
	title,
	note,
	children,
	...section
}: Omit<ComponentProps<'section'>, 'title'> & { title: string; note?: ReactNode }) {
	return (
		<section {...section}>
			<h2>
				{title} {note !== undefined && <small>{note}</small>}
			</h2>
			<ListCard data-size="m">{children}</ListCard>
		</section>
	);
}
