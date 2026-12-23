import type { ComponentProps, ReactNode } from 'react';
import { ListCard } from './ListCard';
import s from './SummaryPage.module.css';

/** spec/appearance#summary-page (rule 17): the page of a pull request section with nothing chosen and a task's Overview. */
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
