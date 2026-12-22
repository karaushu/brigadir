import type { ReactNode } from 'react';
import { Icon } from './Icon';
import s from './Toast.module.css';

export function Toast({
	children,
	refused = false,
	action,
	data,
}: {
	children: ReactNode;
	refused?: boolean;
	action?: { label: string; run(): void } | undefined;
	data?: Record<`data-${string}`, string>;
}) {
	return (
		<div
			className={s.toast}
			data-refused={refused || undefined}
			data-action={action ? '' : undefined}
			role="status"
			{...data}>
			{!action && <Icon name={refused ? 'x2' : 'tick'} size={16} />}
			<span className="ell">{children}</span>
			{action && (
				<button type="button" className={s.action} onClick={action.run}>
					{action.label}
				</button>
			)}
		</div>
	);
}
