import type { ReactNode } from 'react';
import s from './ScreenHead.module.css';
/**
 * spec/appearance#screen-head: the head of a section's screen — what is open in 20 / 700 with one line of facts under it, its actions, then
 * the window's own tools. It is the window's title strip too: it drags the window and leaves room for the OS buttons.
 */
export function ScreenHead({
	title,
	facts,
	tools,
	children,
}: {
	title: string;
	/** The line under the title; its parts stand 7 px apart. */ facts?: ReactNode;
	/** The live agents and search, behind a rule after the actions. */ tools?: ReactNode;
	/** The actions of what is open, size L. */ children?: ReactNode;
}) {
	return (
		<header className={s.head} data-toolbar data-screen-head>
			<div className={s.copy}>
				<h1 title={title}>{title}</h1>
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
