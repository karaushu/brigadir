import { useEffect, useMemo, useRef, useState } from 'react';
import {
	addTasksLabel,
	filterTerminalChats,
	slackInboxCount,
	t,
	terminalChatKey,
	terminalChatWhen,
	type Locale,
	type TaskKey,
	type TerminalChat,
} from '@brigadir/core';
import { message } from './pr-review';
import { Button, Choice, Segments } from './ui/Controls';
import { SkeletonRows, Spinner } from './ui/Loading';
import { ModalDialog } from './ui/ModalDialog';
import { SearchField } from './ui/PanelSearch';
import { ProviderSign } from './ui/ProviderSign';
import { showToast } from './ui/Toast';
import s from './TerminalChats.module.css';

/** spec/tasks#terminal-chats-dialog: the conversations begun in a terminal; the checked ones become tasks. */
export function TerminalChats({
	locale,
	projectId,
	close,
	added,
}: {
	locale: Locale;
	/** The project it was opened from; null — only `All`. */ projectId: string | null;
	close(): void;
	/** The tasks are on disk; the window reads the workspace again, and opens `open`. */
	added(open: TaskKey | null): Promise<void>;
}) {
	const [chats, setChats] = useState<TerminalChat[] | null>(null),
		[scope, setScope] = useState<'project' | 'all'>(projectId ? 'project' : 'all'),
		[query, setQuery] = useState(''),
		[checked, setChecked] = useState<ReadonlySet<string>>(new Set()),
		[errors, setErrors] = useState<string[]>([]),
		[adding, setAdding] = useState(false),
		search = useRef<HTMLInputElement>(null);
	useEffect(() => {
		let active = true;
		window.brigadir.readTerminalChats(projectId).then(
			(value) => active && setChats(value),
			() => {
				if (!active) return;
				setChats([]);
				setErrors([t(locale, 'Could not read the conversations.')]);
			}
		);
		return () => {
			active = false;
		};
	}, []);
	const shown = useMemo(
		() => filterTerminalChats(chats ?? [], scope === 'project' ? projectId : null, query),
		[chats, scope, projectId, query]
	);
	function toggle(key: string) {
		setChecked((before) => {
			const next = new Set(before);
			if (!next.delete(key)) next.add(key);
			return next;
		});
	}
	async function add() {
		const chosen = (chats ?? []).filter((chat) => checked.has(terminalChatKey(chat)));
		if (!chosen.length || adding) return;
		setAdding(true);
		setErrors([]);
		try {
			const result = await window.brigadir.addTerminalChats(
				chosen.map(({ provider, id }) => ({ provider, id })),
				projectId
			);
			const failed = new Map(result.failed.map((item) => [terminalChatKey(item), item.message]));
			const done = new Set(chosen.map(terminalChatKey).filter((key) => !failed.has(key)));
			const only = !failed.size && result.tasks.length === 1 ? result.tasks[0]! : null;
			if (result.tasks.length) await added(only);
			if (result.tasks.length && !only)
				showToast(t(locale, 'Tasks added: {n}').replace('{n}', String(result.tasks.length)));
			if (!failed.size) return close();
			setChats((before) => (before ?? []).filter((chat) => !done.has(terminalChatKey(chat))));
			setChecked(new Set(failed.keys()));
			setErrors(
				chosen
					.filter((chat) => failed.has(terminalChatKey(chat)))
					.map((chat) =>
						t(locale, 'Could not add “{title}”: {reason}').replace(
							/\{(title|reason)\}/g,
							(_, name) => (name === 'title' ? chat.title : failed.get(terminalChatKey(chat))!)
						)
					)
			);
		} catch (error) {
			setErrors([message(error)]);
		}
		setAdding(false);
	}
	return (
		<ModalDialog
			data-terminal-chats
			title={t(locale, 'Conversations from the terminal')}
			locale={locale}
			width={680}
			initialFocus={search}
			close={() => {
				if (!adding) close();
			}}
			footer={
				<>
					<span className={s.promise}>
						{t(locale, 'The conversation files in the terminal do not change')}
					</span>
					<Button
						appearance="primary"
						disabled={!checked.size || adding}
						aria-busy={adding || undefined}
						onClick={() => void add()}>
						{adding && <Spinner />}
						{addTasksLabel(locale, checked.size)}
					</Button>
				</>
			}>
			<p className={s.about}>
				{t(
					locale,
					'Claude Code and Codex keep conversations on this computer. Choose the ones to continue in Brigadir.'
				)}
			</p>
			<div className={s.find} data-size="m">
				<SearchField
					locale={locale}
					label={t(locale, 'Search conversations')}
					value={query}
					inputRef={search}
					className={s.search}
					onChange={setQuery}
				/>
				{projectId && (
					<Segments
						label={t(locale, 'Which conversations')}
						options={[
							{ value: 'project', label: t(locale, 'This project') },
							{ value: 'all', label: t(locale, 'All (conversations)') },
						]}
						value={scope}
						onChange={(value) => setScope(value === 'all' ? 'all' : 'project')}
					/>
				)}
			</div>
			{errors.length > 0 && (
				<div className={s.errors} role="alert">
					{errors.map((text, index) => (
						<p key={index}>{text}</p>
					))}
				</div>
			)}
			<div className={s.list} aria-busy={chats === null || adding || undefined}>
				{chats === null ? (
					<SkeletonRows count={4} height={53} />
				) : shown.length ? (
					<ul>
						{shown.map((chat) => {
							const key = terminalChatKey(chat);
							return (
								<li key={key}>
									<label
										className={s.row}
										data-size="s"
										data-checked={checked.has(key) || undefined}
										data-locked={adding || undefined}>
										<Choice
											type="checkbox"
											label={chat.title}
											checked={checked.has(key)}
											disabled={adding}
											onChange={() => toggle(key)}
										/>
										<ProviderSign provider={chat.provider} size={14} />
										<span className={s.text}>
											<b title={chat.title}>{chat.title}</b>
											<small>
												{terminalChatWhen(locale, chat.at)} ·{' '}
												{slackInboxCount(locale, 'message', chat.messages).text}
											</small>
										</span>
										<span className={s.place}>
											{chat.branch ? `${chat.folder} · ${chat.branch}` : chat.folder}
										</span>
									</label>
								</li>
							);
						})}
					</ul>
				) : (
					<p className={s.empty} role="status">
						{t(locale, query.trim() ? 'Nothing found' : 'No conversations')}
					</p>
				)}
			</div>
		</ModalDialog>
	);
}
