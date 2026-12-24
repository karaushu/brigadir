import {
	useEffect,
	useRef,
	useState,
	type ButtonHTMLAttributes,
	type ReactNode,
	type Ref,
} from 'react';
import { Button } from './Controls';
import { Glyph } from './Glyph';
import s from './ScreenHead.module.css';
/**
 * spec/appearance#screen-head: the head of a section's screen — what is open in 20 / 700 with one line of facts under it, its actions, then
 * the window's own tools. It is the window's title strip too: it drags the window and leaves room for the OS buttons.
 */
export function ScreenHead({
	title,
	heading,
	facts,
	tools,
	children,
}: {
	title: string;
	/** In the title's place: a name the person renames by a click (`HeadName`). */ heading?: ReactNode;
	/** The line under the title; its parts stand 7 px apart. */ facts?: ReactNode;
	/** The live agents and search, behind a rule after the actions. */ tools?: ReactNode;
	/** The actions of what is open, size L. */ children?: ReactNode;
}) {
	return (
		<header className={s.head} data-toolbar data-screen-head>
			<div className={s.copy}>
				{heading ? <h1>{heading}</h1> : <h1 title={title}>{title}</h1>}
				{facts && (
					<div className={s.facts} data-size="s">
						{facts}
					</div>
				)}
			</div>
			{children && (
				<div className={s.actions} data-size="l">
					{children}
				</div>
			)}
			{children && tools && <span className={s.rule} aria-hidden="true" />}
			{tools && <div className={s.tools}>{tools}</div>}
		</header>
	);
}
/** spec/appearance#screen-head: what is open belongs to a project — the first of the facts, a quiet button with the project's icon. */
export function HeadPick({
	icon,
	children,
	...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
	ref?: Ref<HTMLButtonElement>;
	icon?: ReactNode;
	children: string;
}) {
	return (
		<Button size="s" variant="ghost" className={s.pick} {...props}>
			{icon}
			<span>{children}</span>
			<Glyph name="chevron-down" size={10} />
		</Button>
	);
}
/**
 * spec/appearance#screen-head: the name of what is open, renamed in its place — a click makes it a field; ↩ or a click elsewhere keeps the
 * text, Esc puts the old name back.
 */
export function HeadName({
	name,
	untitled,
	label,
	hint,
	renaming,
	onRenaming,
	onName,
}: {
	/** The name as it is saved; empty shows `untitled`. */ name: string;
	untitled: string;
	/** The field's accessible name. */ label: string;
	/** The name's tooltip. */ hint: string;
	renaming: boolean;
	onRenaming(value: boolean): void;
	onName(name: string): void;
}) {
	if (renaming)
		return (
			<NameField
				initial={name}
				untitled={untitled}
				label={label}
				onDone={(value) => {
					onRenaming(false);
					if (value !== null && value.trim() !== name) onName(value);
				}}
			/>
		);
	return (
		<button
			type="button"
			className={s.name}
			data-untitled={!name.trim() || undefined}
			title={hint}
			onClick={() => onRenaming(true)}>
			{name.trim() ? name : untitled}
		</button>
	);
}
function NameField({
	initial,
	untitled,
	label,
	onDone,
}: {
	initial: string;
	untitled: string;
	label: string;
	onDone(value: string | null): void;
}) {
	const [value, setValue] = useState(initial),
		ref = useRef<HTMLInputElement>(null),
		ended = useRef(false);
	useEffect(() => {
		ref.current?.focus();
		ref.current?.select();
	}, []);
	const end = (result: string | null) => {
		if (ended.current) return;
		ended.current = true;
		onDone(result);
	};
	return (
		<input
			ref={ref}
			className={s.nameInput}
			value={value}
			maxLength={120}
			placeholder={untitled}
			aria-label={label}
			onChange={(event) => setValue(event.target.value)}
			onBlur={() => end(value)}
			onKeyDown={(event) => {
				if (event.key === 'Enter') {
					event.preventDefault();
					end(value);
				}
				if (event.key === 'Escape') {
					event.preventDefault();
					end(null);
				}
			}}
		/>
	);
}
