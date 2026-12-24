/**
 * spec/remote-access-and-mobile#phone-nav: the phone's two headers. A tab and a section have a large title with their
 * actions at its right; everything under them has the bar — «back», the title over one quiet line, the actions.
 */
import type { ReactNode } from 'react';
import { t, type Locale } from '@brigadir/core';
import { IconButton } from '../../renderer/ui/Controls';
import { Glyph, type GlyphName } from '../../renderer/ui/Glyph';
import { Icon, type IconName } from './Icon';
import s from './Nav.module.css';

export const android = /Android/.test(navigator.userAgent);
export function NavBar({
	left,
	title,
	sub,
	right,
	line = true,
}: {
	left?: ReactNode;
	title?: ReactNode;
	/** Where it belongs and what it does now; a state in it is a `NavState`. */ sub?: ReactNode;
	right?: ReactNode;
	/** The hairline under the bar; off when segments follow it. */ line?: boolean;
}) {
	return (
		<header className={s.bar} data-line={line || undefined} data-size="l">
			{left}
			<div className={s.title}>
				{title !== undefined && <b className="ell">{title}</b>}
				{sub !== undefined && <small className="ell">{sub}</small>}
			</div>
			{right}
		</header>
	);
}
/** The state at the start of the bar's second line, in its own colour. */
export function NavState({
	tone,
	children,
}: {
	tone: 'accent' | 'amber' | 'red' | 'green' | 'neutral';
	children: ReactNode;
}) {
	return (
		<span className={s.state} data-tone={tone}>
			{children}
		</span>
	);
}
/** `label` names where it leads, for a screen reader: on the screen the chevron is enough. */
export function BackButton({
	label,
	locale,
	onClick,
}: {
	label: string;
	locale: Locale;
	onClick(): void;
}) {
	return (
		<button
			type="button"
			className={s.back}
			aria-label={`${t(locale, 'Back')}: ${label}`}
			onClick={onClick}
			data-back>
			<Icon name={android ? 'arrow' : 'back'} size={20} />
		</button>
	);
}
export function NavIcon({
	icon,
	glyph,
	label,
	onClick,
	on,
	dot,
	disabled,
	data,
}: {
	icon?: IconName;
	/** In place of `icon`: a glyph of the computer's set. */ glyph?: GlyphName;
	label: string;
	onClick(): void;
	/** A mode this button turns on: in the accent while it is on. */ on?: boolean;
	dot?: string | null;
	disabled?: boolean;
	data?: Record<`data-${string}`, string>;
}) {
	return (
		<IconButton
			label={label}
			appearance="neutral"
			className={s.icon}
			disabled={disabled}
			{...(on === undefined ? {} : { 'aria-pressed': on })}
			{...(dot === undefined ? {} : { dot })}
			{...data}
			onClick={onClick}>
			{glyph && <Glyph name={glyph} size={20} />}
			{icon && <Icon name={android && icon === 'more' ? 'vmore' : icon} size={20} />}
		</IconButton>
	);
}
/** The head of a tab and of a section: a large title, its actions at the right. */
export function TitleBar({ title, right }: { title: string; right?: ReactNode }) {
	return (
		<header className={s.large} data-size="l">
			<h1 className="ell">{title}</h1>
			{right}
		</header>
	);
}
