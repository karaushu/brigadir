import type { ReactNode } from 'react';
import service from '../Crew.module.css';
import s from './LogRow.module.css';

/**
 * spec/chat#layout: a service row of the chat log that names what was done to the files or the conversation: a sign, the fact with its dim
 * detail, and, when it leads somewhere, the whole row as one button with the action's name at its end.
 */
export function LogRow({
	icon,
	label,
	detail,
	title,
	action,
	onOpen,
	...data
}: {
	icon: ReactNode;
	label: ReactNode;
	detail?: ReactNode;
	title?: string | undefined;
	action?: string | undefined;
	onOpen?: (() => void) | undefined;
} & { [key: `data-${string}`]: string | boolean | undefined }) {
	const body = (
		<>
			{icon}
			<span className={s.label}>
				{label}
				{detail && <span> · {detail}</span>}
			</span>
		</>
	);
	return onOpen ? (
		<button
			{...data}
			type="button"
			className={`${service.service} ${s.row}`}
			title={title}
			onClick={onOpen}>
			{body}
			<small>{action}</small>
		</button>
	) : (
		<div {...data} className={`${service.service} ${s.row}`} title={title}>
			{body}
		</div>
	);
}
