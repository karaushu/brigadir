import type { ReactNode } from 'react';
import styles from './LayoutSettings.module.css';
/** spec/appearance#settings-form: every Settings page is built from the same parts — a titled card of rows, labels on the left, controls at the right end, notes under the card. */
export function SettingsSection({
	title,
	label,
	role,
	disabled,
	footnote,
	warning = false,
	actions,
	plain = false,
	children,
}: {
	title?: string;
	label?: string;
	role?: 'radiogroup';
	disabled?: boolean;
	footnote?: ReactNode;
	warning?: boolean;
	/** Buttons at the end of the title's line (`Stop list`). */ actions?: ReactNode;
	/** No card: the control draws itself (the theme's pictures, the autonomy level's segments). */ plain?: boolean;
	children: ReactNode;
}) {
	return (
		<section className={styles.section}>
			{title &&
				(actions ? (
					<div className={styles.sectionHead} data-size="s">
						<h2 className={styles.sectionTitle}>{title}</h2>
						{actions}
					</div>
				) : (
					<h2 className={styles.sectionTitle}>{title}</h2>
				))}
			<fieldset
				className={plain ? styles.plain : styles.group}
				role={role}
				aria-label={label ?? title}
				disabled={disabled}>
				{children}
			</fieldset>
			{footnote && (
				<div className={styles.footnote} data-warning={warning}>
					{footnote}
				</div>
			)}
		</section>
	);
}
/** spec/composer-steering-queue-and-ghost#ghost-headless: `inactive` dims the control while another switch keeps it off; `warning` turns the line under it amber (spec/appearance#settings-form).
 *  spec/appearance#settings-form: the label on the left with `text` (a status, a switch's sentence) and `hint` under it, the control at the right
 *  end. `lead` is a tile before the label. */
export function SettingsRow({
	label,
	lead,
	text,
	hint,
	size = 'm',
	wide = false,
	inactive = false,
	warning = false,
	children,
}: {
	label: string;
	lead?: ReactNode;
	text?: ReactNode;
	hint?: ReactNode;
	size?: 's' | 'm';
	wide?: boolean;
	inactive?: boolean;
	warning?: boolean;
	children: ReactNode;
}) {
	return (
		<div
			className={styles.row}
			data-size={size}
			data-settings-row={label}
			data-lead={lead !== undefined || undefined}
			data-lines={text !== undefined || Boolean(hint) || undefined}>
			{lead !== undefined && <span className={styles.lead}>{lead}</span>}
			<span className={styles.label}>{label}</span>
			{text !== undefined && <span className={styles.text}>{text}</span>}
			<div className={styles.control} data-wide={wide} data-inactive={inactive || undefined}>
				{children}
			</div>
			{hint && (
				<small className={styles.hint} data-warning={warning || undefined}>
					{hint}
				</small>
			)}
		</div>
	);
}
export function SettingsOption({
	title,
	detail,
	icon,
	children,
}: {
	title: string;
	detail: string;
	icon?: ReactNode;
	children: ReactNode;
}) {
	return (
		<label className={styles.option}>
			{children}
			{icon}
			<span>
				<strong>{title}</strong>
				<small>{detail}</small>
			</span>
		</label>
	);
}
