import { createContext, useContext, useRef, useState } from 'react';
import { t, type Suggestion, type Project, type BotView, type Locale } from '@brigadir/core';
import { Button, IconButton } from './Controls';
import { MenuItem, MenuPopover, Popover } from './Popover';
import { Glyph } from './Glyph';
import { ProjectIcon, BotIcon } from './ProjectIcon';
import { toastError } from './Toast';
import { useWorkspace } from '../store';
import { botName } from '../bots-data';
import s from './BotRequestRow.module.css';

export const SuggestionActions = createContext<{ todo: boolean; start(row: Suggestion): void }>({
	todo: false,
	start: () => {},
});
export function FindSuggestions({
	view,
	locale,
	open,
}: {
	view: BotView;
	locale: Locale;
	open?: () => void;
}) {
	return (
		<Button
			variant="ghost"
			disabled={view.bot.paused || view.checking}
			onClick={() => {
				open?.();
				void window.brigadir
					.botAction({ kind: 'suggest', id: view.bot.id })
					.catch(() => toastError(t(locale, 'Could not find suggestions.')));
			}}>
			<Glyph name={view.checking ? 'agent-spinner' : 'generate'} size={14} />
			{t(locale, view.checking ? 'Checking' : 'Find suggestions')}
		</Button>
	);
}

export function SuggestionRow({
	row,
	view,
	locale,
	project,
	all,
}: {
	row: Suggestion;
	view: BotView;
	locale: Locale;
	project: Project;
	all: boolean;
}) {
	const { todo, start } = useContext(SuggestionActions);
	const [menu, show] = useState(false),
		[evidence, read] = useState(false);
	const more = useRef<HTMLButtonElement>(null),
		anchor = useRef<HTMLButtonElement>(null);
	const act = (op: 'dismiss' | 'never' | 'todo' | 'undo') =>
		void window.brigadir
			.botAction({ kind: 'suggestion', id: view.bot.id, suggestion: row.id, op })
			.catch(() => toastError(t(locale, 'Could not change the bot.')));
	const target = row.todo;
	const date = new Date(row.at).toLocaleDateString(locale, { month: 'short', day: 'numeric' });
	const detail = [project.name, row.evidence, date].join(' · ');
	return (
		<div className={s.row} data-suggestion>
			<button
				type="button"
				ref={anchor}
				className={s.main}
				title={detail}
				aria-expanded={evidence}
				onClick={() => read(true)}>
				<Glyph name="generate" size={16} />
				<span>
					<b>
						<ProjectIcon project={project} size={16} /> {row.title}
					</b>
					<small>
						<span className={s.origin}>
							{all && (
								<>
									<BotIcon bot={view.bot} size={14} /> {botName(view.bot, locale)} ·{' '}
								</>
							)}
							{project.name}
						</span>
						{' · '}
						<span className={s.excerpt}>{row.evidence}</span>
						{' · '}
						<time dateTime={row.at}>{date}</time>
					</small>
				</span>
			</button>
			<div className={s.actions} data-size="s">
				{target && todo ? (
					<>
						<span>
							{t(locale, 'In Todo · {target}').replace(
								'{target}',
								project.name + ' › ' + target.listName
							)}
						</span>
						<Button onClick={() => useWorkspace.getState().openTodo(target.listId, target.itemId)}>
							{t(locale, 'Open')}
						</Button>
						<Button onClick={() => act('undo')}>{t(locale, 'Undo')}</Button>
					</>
				) : (
					<>
						{todo && <Button onClick={() => act('todo')}>{t(locale, 'Add to Todo')}</Button>}
						<Button onClick={() => start(row)}>
							<Glyph name="task-new" size={13} />
							{t(locale, 'Start task (action)')}
						</Button>
						<IconButton
							ref={more}
							label={t(locale, 'More')}
							aria-expanded={menu}
							onClick={() => show(true)}>
							<Glyph name="more" size={14} />
						</IconButton>
					</>
				)}
			</div>
			<MenuPopover
				open={menu}
				anchor={more}
				align="end"
				label={t(locale, 'Suggestions')}
				locale={locale}
				onClose={() => show(false)}>
				<MenuItem onSelect={() => act('dismiss')}>{t(locale, 'Dismiss')}</MenuItem>
				<MenuItem onSelect={() => act('never')}>{t(locale, 'Don’t suggest this again')}</MenuItem>
				<MenuItem hands onSelect={() => read(true)}>
					{t(locale, 'View evidence')}
				</MenuItem>
			</MenuPopover>
			<Popover
				open={evidence}
				anchor={anchor}
				label={t(locale, 'View evidence')}
				locale={locale}
				onClose={() => read(false)}
				width={340}>
				<div className={s.evidence}>
					<b>{row.title}</b>
					<p>{detail}</p>
				</div>
			</Popover>
		</div>
	);
}
