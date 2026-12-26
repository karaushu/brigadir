import {
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import {
	answerFiles,
	noQuickSelection,
	providerName,
	quickAskLimits,
	t,
	type AgentTask,
	type FilePathLink,
	type Locale,
	type TaskKey,
} from '@brigadir/core';
import { create } from 'zustand';
import { openTaskFile } from './FileLinks';
import { readFileLinksQueued } from './file-link-queue';
import { QuickError, QuickMarkdown, QuickStatus } from './QuickAsk';
import {
	anchorKey,
	askQuick,
	closeQuick,
	followQuick,
	useQuickAsk,
	type QuickAnchor,
	type QuickThread,
	type QuickTurn,
} from './quick-ask-store';
import { CodeQuote } from './ui/CodeQuote';
import { Button, IconButton } from './ui/Controls';
import { FileIcon } from './ui/FileIcon';
import { Glyph } from './ui/Glyph';
import { TextArea } from './ui/Input';
import { PopupClose } from './ui/PopupClose';
import { useSecondTick } from './ui/second-tick';
import styles from './TaskQuestion.module.css';

/**
 * spec/composer-steering-queue-and-ghost#task-question: the open windows by task, so one survives a look at another task. `quote` — the
 * chat text the next question is about.
 */
const useOpen = create<Record<string, { quote: string | null }>>(() => ({}));
const taskKey = (key: TaskKey) => `${key.projectId}/${key.id}`;
const anchor: QuickAnchor = { surface: 'chat', path: '', side: 'new', start: 1, end: 1 };
const answering = (thread: QuickThread | undefined) => {
	const status = thread?.turns.at(-1)?.status;
	return status === 'starting' || status === 'writing';
};

export function openTaskQuestion(key: TaskKey, quote: string | null = null) {
	useOpen.setState({ [taskKey(key)]: { quote: quote?.slice(0, quickAskLimits.quote) ?? null } });
}
function closeTaskQuestion(key: TaskKey) {
	const thread = useQuickAsk.getState().threads[anchorKey(key, anchor)];
	if (thread) closeQuick(thread);
	useOpen.setState(({ [taskKey(key)]: _, ...rest }) => rest, true);
}
/**
 * A follow-up while the window's session is open and the question brings no new quote; else a new session. In an open window that session is
 * told the answers above, so «Try again» and a late «Ask more» still know them. False while an answer is on its way.
 */
export function askTaskQuestion(key: TaskKey, question: string, language: Locale) {
	const text = question.trim(),
		thread = useQuickAsk.getState().threads[anchorKey(key, anchor)],
		open = useOpen.getState()[taskKey(key)],
		quote = open?.quote ?? null;
	if (!text || text.length > quickAskLimits.question || answering(thread)) return false;
	openTaskQuestion(key);
	if (open && thread?.live && !quote) {
		void followQuick(thread, text);
		return true;
	}
	const earlier = open && !quote ? thread : undefined,
		keep = earlier?.turns.filter((turn) => turn.answer.trim() && !turn.error) ?? [],
		about = quote ?? earlier?.selection.text ?? '',
		told = [about, taskQuestionText(keep)].filter(Boolean).join('\n\n');
	void askQuick(
		key,
		anchor,
		{ ...noQuickSelection, text: about },
		text,
		language,
		{},
		{
			keep,
			ask: (id) =>
				window.brigadir.askTaskQuestion(key, {
					id,
					question: text,
					quote: told.slice(-quickAskLimits.quote) || null,
					language,
				}),
		}
	);
	return true;
}
export const useTaskQuestionBusy = (key: TaskKey) =>
	useQuickAsk((state) => answering(state.threads[anchorKey(key, anchor)]));

/** The questions and answers as the agent of a task reads them: in English around the person's own words (rule 12). */
export function taskQuestionText(turns: readonly QuickTurn[]) {
	return turns
		.filter((turn) => turn.answer.trim())
		.map((turn) => `Question: ${turn.question}\nAnswer:\n${turn.answer.trim()}`)
		.join('\n\n');
}

/** The window over the chat: the question, the answer as it comes, and what to do with it. It never enters the task's conversation. */
export function TaskQuestion({
	task,
	locale,
	busy,
	bottom,
	onAdd,
	onNewTask,
	onClosed,
}: {
	task: AgentTask;
	locale: Locale;
	/** The task's agent works. */ busy: boolean;
	/** The height of the composer the window stays above. */ bottom: number;
	/** «Add to the task»: the text goes to the composer. */ onAdd(text: string): void;
	onNewTask?: ((seed: { name: string; prompt: string }) => void) | undefined;
	onClosed(): void;
}) {
	const open = useOpen((state) => state[taskKey(task)]),
		stored = useQuickAsk((state) => state.threads[anchorKey(task, anchor)]);
	const [draft, setDraft] = useState('');
	const field = useRef<HTMLTextAreaElement>(null),
		list = useRef<HTMLDivElement>(null),
		pinned = useRef(true);
	const quote = open?.quote ?? null,
		// A new quote starts over: the answers about another text are not its context.
		thread = quote ? undefined : stored,
		turns = thread?.turns ?? [],
		current = turns.at(-1),
		running = answering(stored);
	const shown = Boolean(open);
	useEffect(() => {
		if (shown) field.current?.focus({ preventScroll: true });
	}, [shown, quote]);
	// The newest lines stay in view while they stream, unless the person scrolled up to read.
	const follow = () => {
		const node = list.current;
		if (node && pinned.current) node.scrollTop = node.scrollHeight;
	};
	useLayoutEffect(follow, [turns.length, current?.answer, current?.status]);
	useLayoutEffect(() => {
		const node = field.current;
		if (!node) return;
		node.style.height = 'auto';
		node.style.height = `${node.scrollHeight}px`;
	}, [draft, shown]);
	const now = useSecondTick(Boolean(current?.error?.resetsAt));
	if (!open) return null;
	const close = () => {
		closeTaskQuestion(task);
		onClosed();
	};
	const send = (question = draft) => {
		pinned.current = true;
		if (askTaskQuestion(task, question, locale) && question === draft) setDraft('');
	};
	const key = (event: ReactKeyboardEvent) => {
		if (event.nativeEvent.isComposing) return;
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			close();
		} else if (event.key === 'Enter' && !event.shiftKey && event.target === field.current) {
			event.preventDefault();
			event.stopPropagation();
			send();
		}
	};
	const answered = !running && turns.some((turn) => turn.answer.trim());
	const limited = Boolean(
		current?.error?.quota && current.error.resetsAt && current.error.resetsAt * 1000 > now
	);
	return (
		<section
			data-task-question
			data-chat-text
			role="dialog"
			aria-label={t(locale, 'Quick question')}
			className={styles.window}
			style={{ maxHeight: `max(220px, calc(100% - ${bottom + 132}px))` }}
			onKeyDown={key}
			// The chat's own right click and focus stay with the chat.
			onPointerDown={(event) => event.stopPropagation()}>
			<header className={styles.header}>
				<Glyph name="comment" size={14} />
				<strong>{t(locale, 'Quick question')}</strong>
				{busy && <span>{t(locale, 'the agent keeps working')}</span>}
				<PopupClose locale={locale} close={close} />
			</header>
			{quote && <CodeQuote text={quote} path="" locale={locale} className={styles.draftQuote} />}
			{turns.length > 0 && (
				<div
					ref={list}
					className={styles.thread}
					onScroll={(event) => {
						const node = event.currentTarget;
						pinned.current = node.scrollHeight - node.scrollTop - node.clientHeight < 24;
					}}>
					{turns.map((turn, index) => (
						<article key={index} className={styles.turn} data-quick-answer={turn.status}>
							{index === 0 && thread?.selection.text && (
								<CodeQuote
									text={thread.selection.text}
									path=""
									locale={locale}
									className={styles.quote}
								/>
							)}
							<p className={styles.question}>{turn.question}</p>
							{turn.answer && (
								<QuickMarkdown
									text={turn.answer}
									id={`task-question:${thread!.id}:${index}`}
									task={task}
									locale={locale}
									revision={turn.answer.length}
								/>
							)}
							{turn.status === 'done' && (
								<AnswerFiles answer={turn.answer} task={task} locale={locale} onShown={follow} />
							)}
							{turn.error ? (
								<QuickError turn={turn} locale={locale}>
									{index === turns.length - 1 && (
										<div className={styles.retry} data-size="s">
											<Button disabled={limited} onClick={() => send(turn.question)}>
												{t(locale, 'Try again')}
											</Button>
										</div>
									)}
								</QuickError>
							) : (
								<QuickStatus
									id={thread!.id}
									turn={turn}
									provider={providerName(turn.provider ?? task.provider ?? 'claude')}
									locale={locale}
								/>
							)}
						</article>
					))}
				</div>
			)}
			<div className={styles.ask} data-size="m">
				<TextArea
					ref={field}
					embedded
					rows={1}
					className={styles.field}
					aria-label={t(locale, 'Question to the agent')}
					placeholder={t(locale, turns.length ? 'Ask more' : 'Ask about the task')}
					maxLength={quickAskLimits.question}
					value={draft}
					onChange={(event) => setDraft(event.target.value)}
				/>
				<IconButton
					label={t(locale, 'Ask')}
					appearance="primary"
					variant="solid"
					disabled={!draft.trim() || running}
					onClick={() => send()}>
					<Glyph name="send" size={13} />
				</IconButton>
			</div>
			<footer className={styles.footer} data-size="m">
				<span>{t(locale, 'The answer stays out of the chat')}</span>
				<Button
					disabled={!answered}
					onClick={() => {
						const text = taskQuestionText(turns);
						closeTaskQuestion(task);
						onAdd(`A quick question beside the chat (another session answered it):\n${text}`);
					}}>
					{t(locale, 'Add to the task')}
				</Button>
				{onNewTask && (
					<Button
						disabled={!answered}
						onClick={() => {
							closeTaskQuestion(task);
							onNewTask({
								name: turns[0]!.question.split('\n')[0]!.slice(0, 80),
								prompt: taskQuestionText(turns),
							});
						}}>
						<Glyph name="task-new" size={14} />
						{t(locale, 'To a new task')}
					</Button>
				)}
			</footer>
		</section>
	);
}
/** The places an answer names, as buttons; only the ones that are files of the task. */
function AnswerFiles({
	answer,
	task,
	locale,
	onShown,
}: {
	answer: string;
	task: AgentTask;
	locale: Locale;
	onShown(): void;
}) {
	const [links, setLinks] = useState<FilePathLink[]>([]);
	useEffect(() => {
		const places = answerFiles(answer);
		if (!places.length) return;
		let active = true;
		void readFileLinksQueued(
			task,
			places.map((text) => ({ text, literal: true })),
			() => active
		).then(
			(groups) => {
				if (active && groups)
					setLinks(groups.flatMap((group) => group.slice(0, 1)).filter((link) => !link.folder));
			},
			() => {
				/* The paths stay as text in the answer. */
			}
		);
		return () => {
			active = false;
		};
	}, [answer, task.id, task.projectId]);
	useLayoutEffect(() => {
		if (links.length) onShown();
	}, [links]);
	if (!links.length) return null;
	return (
		<div className={styles.files} data-size="s">
			{links.map((link) => {
				const place = `${link.path}${link.line ? `:${link.line}` : ''}`,
					name = place.split('/').at(-1)!;
				return (
					<Button
						key={place}
						title={`${t(locale, 'Open in editor')} · ${place}`}
						onClick={() => openTaskFile(task, locale, link)}>
						<FileIcon name={link.path.split('/').at(-1)!} />
						<span className={styles.place}>{name}</span>
					</Button>
				);
			})}
		</div>
	);
}
