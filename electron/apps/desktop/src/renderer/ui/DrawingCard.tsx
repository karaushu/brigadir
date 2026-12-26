import type { ReactNode } from 'react';
import s from './DrawingCard.module.css';

/**
 * spec/chat#answer-drawings: a drawing in the log — its title on the left, its buttons on the right, the drawing under them. The chat and the
 * phone share it; the phone gives no buttons (rule 17).
 */
export function DrawingCard({
	title,
	actions,
	className = '',
	children,
	...data
}: {
	title: string;
	actions?: ReactNode;
	className?: string | undefined;
	children: ReactNode;
} & { [key: `data-${string}`]: string | boolean | undefined }) {
	return (
		<figure {...data} className={`${s.card} ${className}`} aria-label={title}>
			<figcaption className={s.head}>
				<strong>{title}</strong>
				{actions && (
					<span className={s.actions} data-size="s">
						{actions}
					</span>
				)}
			</figcaption>
			{children}
		</figure>
	);
}
