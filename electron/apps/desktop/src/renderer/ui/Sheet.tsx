import type { ComponentProps, ReactNode } from 'react';
import type { Locale } from '@brigadir/core';
import { TextInput } from './Input';
import { PopupClose } from './PopupClose';
import s from './Sheet.module.css';

// spec/tasks#sheet-layout, spec/bots#new-bot. The owner opens the native dialog and restores focus.
export function Sheet({
	close,
	className = '',
	...props
}: ComponentProps<'dialog'> & { close(): void }) {
	return (
		<dialog
			{...props}
			className={`${s.sheet} ${className}`}
			onCancel={(event) => {
				event.preventDefault();
				close();
			}}
		/>
	);
}

export function SheetBody({
	locale,
	close,
	disabled,
	nameField,
	title,
	titleId,
	project,
	children,
	error,
}: {
	locale: Locale;
	close(): void;
	disabled: boolean;
	nameField?: ComponentProps<typeof TextInput> | undefined;
	title?: string;
	titleId?: string;
	project?: string;
	children: ReactNode;
	error?: ReactNode;
}) {
	return (
		<fieldset disabled={disabled} className={s.body}>
			<header className={s.heading} data-size="l">
				{nameField ? (
					<label className={s.nameField}>
						<TextInput id={titleId} {...nameField} className={s.name} />
					</label>
				) : (
					<h1 id={titleId} className={s.name}>
						{title}
					</h1>
				)}
				{project !== undefined && (
					<span className={s.project} title={project}>
						{project}
					</span>
				)}
				<PopupClose locale={locale} close={close} />
			</header>
			{children}
			{error && (
				<div className={s.error} role="alert">
					{error}
				</div>
			)}
		</fieldset>
	);
}

export function SheetColumns({ children }: { children: ReactNode }) {
	return <div className={s.columns}>{children}</div>;
}

export function SheetMain({ className = '', ...props }: ComponentProps<'div'>) {
	return <div {...props} className={`${s.left} ${className}`} />;
}

export function SheetRail({ label, children }: { label: string; children: ReactNode }) {
	return (
		<aside className={s.rail} aria-label={label} data-size="m">
			{children}
		</aside>
	);
}

export function SheetGroup(props: ComponentProps<'div'>) {
	return <div {...props} className={s.group} />;
}

export function SheetLabel({ children }: { children: ReactNode }) {
	return <span className={s.railLabel}>{children}</span>;
}

export function SheetFooter({ children }: { children: ReactNode }) {
	return (
		<footer className={s.footer} data-size="m">
			{children}
		</footer>
	);
}
