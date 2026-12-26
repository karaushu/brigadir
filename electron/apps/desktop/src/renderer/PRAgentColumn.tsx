import { useEffect, useRef, useState } from 'react';
import {
	isOpenPR,
	liveReviewTask,
	t,
	type AgentTask,
	type Locale,
	type MessageKey,
	type PRRefKey,
} from '@brigadir/core';
import { archiveTask } from './Archive';
import { Conversation } from './Conversation';
import { reviewWithPRAgent, tellPRAgent, usePRColumn } from './pr-agent';
import { usePRReview } from './pr-review';
import { taskStatusLabel } from './ProjectBoard';
import { openReviewLaunch } from './ReviewLaunch';
import { useWorkspace } from './store';
import { useTaskState } from './task-state';
import { ActionRow } from './ui/ActionRow';
import { ComposerBar, ComposerIsland, ComposerText } from './ui/ComposerIsland';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { Button, IconButton, StatusIcon } from './ui/Controls';
import { SurfaceBoundary } from './ui/ErrorBoundary';
import { Glyph, type GlyphName } from './ui/Glyph';
import { MenuItem, MenuPopover } from './ui/Popover';
import { toastError } from './ui/Toast';
import s from './PRAgentColumn.module.css';

const busyStatuses: readonly string[] = ['queued', 'preparing', 'working', 'needs-you'];

/**
 * spec/pull-requests-and-ci#pr-agent-column: the PR's one agent beside its page — the chat of its session, or, while there is none, what
 * it can start with. The session is the same task the host runs; it has no row of its own in Tasks.
 */
export function PRAgentColumn({
	task,
	target,
	locale,
	over,
}: {
	/** The key of the PR's page: the main tree's record. */ task: AgentTask;
	target: PRRefKey;
	locale: Locale;
	/** No room beside the page: the column stands over it. */ over: boolean;
}) {
	const agent = useWorkspace((state) =>
			liveReviewTask(state.workspace?.tasks ?? [], {
				projectId: task.projectId,
				scopeId: target.scopeId,
				number: target.number,
			})
		),
		{ detail, review: draft } = usePRReview(task, target),
		[menu, setMenu] = useState(false),
		[restart, setRestart] = useState(false),
		more = useRef<HTMLButtonElement>(null);
	const open = !detail || isOpenPR(detail.summary),
		status = agent && taskStatusLabel(agent, locale),
		review = () =>
			openReviewLaunch({
				projectId: task.projectId,
				scopeId: target.scopeId,
				number: target.number,
				title: detail?.summary.title ?? '',
				action: 'review',
				start: (choice) => reviewWithPRAgent(task, target, locale, choice),
			});
	return (
		<aside
			className={s.column}
			data-pr-agent={target.number}
			data-over={over || undefined}
			aria-label={t(locale, 'The PR’s agent')}>
			<header className={s.header} data-size="m">
				{agent ? (
					<StatusIcon status={agent.status} label={status!} size={14} />
				) : (
					<Glyph name="generate" size={14} />
				)}
				<h2>{t(locale, 'Agent')}</h2>
				{status && <small>{status}</small>}
				<span className={s.space} />
				{agent && agent.status !== 'backlog' && open && !busyStatuses.includes(agent.status) && (
					<Button data-pr-review-again onClick={review}>
						{t(locale, draft.agentReview?.head ? 'Review again' : 'Review with an agent')}
					</Button>
				)}
				{agent && (
					<>
						<IconButton ref={more} label={t(locale, 'More')} onClick={() => setMenu(true)}>
							<Glyph name="more" size={14} />
						</IconButton>
						<MenuPopover
							open={menu}
							onClose={() => setMenu(false)}
							anchor={more}
							label={t(locale, 'Agent')}
							locale={locale}>
							<MenuItem
								onSelect={() =>
									useWorkspace.getState().selectTask(agent.projectId, agent.id, { full: true })
								}>
								{t(locale, 'Files and changes of the agent')}
							</MenuItem>
							<MenuItem
								disabled={busyStatuses.includes(agent.status)}
								onSelect={() => setRestart(true)}>
								{t(locale, 'Start with a new agent')}
							</MenuItem>
						</MenuPopover>
					</>
				)}
				<IconButton
					label={t(locale, 'Hide the agent’s chat')}
					className={s.hide}
					data-pr-agent-hide
					onClick={() => usePRColumn.setState({ open: false })}>
					<Glyph name="sidebar-toggle" size={14} />
				</IconButton>
			</header>
			{!agent ? (
				<Start
					task={task}
					target={target}
					locale={locale}
					review={review}
					base={detail?.summary.base ?? ''}
				/>
			) : agent.status === 'backlog' && !agent.hasStarted ? (
				<Waiting agent={agent} locale={locale} />
			) : (
				<SurfaceBoundary surface="chat" locale={locale} resetKey={agent.id}>
					<Chat key={agent.id} agent={agent} locale={locale} />
				</SurfaceBoundary>
			)}
			{restart && agent && (
				<ConfirmDialog
					locale={locale}
					title={t(locale, 'Start with a new agent?')}
					action={t(locale, 'Archive the chat')}
					error={t(locale, 'Could not archive the task.')}
					cancel={() => setRestart(false)}
					confirm={async () => {
						await archiveTask(agent);
						setRestart(false);
					}}>
					<p>
						{t(
							locale,
							'This chat goes to the archive with its history. A new agent does not remember it. Comments and drafts stay in the pull request.'
						)}
					</p>
				</ConfirmDialog>
			)}
		</aside>
	);
}
/** A file or a diff the chat opens needs the work area: the agent's full view, where it is already on screen. */
function Chat({ agent, locale }: { agent: AgentTask; locale: Locale }) {
	const [{ surface }, setTask] = useTaskState(agent),
		here = useRef(false);
	useEffect(() => {
		if (surface === 'chat') here.current = true;
		else if (here.current)
			useWorkspace.getState().selectTask(agent.projectId, agent.id, { full: true });
		else setTask({ surface: 'chat' });
	}, [surface]);
	return (
		<div className={s.chat}>
			<Conversation task={agent} locale={locale} />
		</div>
	);
}
/** Asked from Slack with a card: the session is there and waits for the person's word. */
function Waiting({ agent, locale }: { agent: AgentTask; locale: Locale }) {
	const [busy, setBusy] = useState(false);
	return (
		<div className={s.start}>
			<h3>{t(locale, 'The review waits to start')}</h3>
			<p>{t(locale, 'It was asked in Slack.')}</p>
			<div data-size="m">
				<Button
					appearance="primary"
					disabled={busy}
					onClick={() => {
						setBusy(true);
						void window.brigadir
							.startSession(agent)
							.then(() => useWorkspace.getState().load())
							.catch(() => toastError(t(locale, 'Could not reach the agent.')))
							.finally(() => setBusy(false));
					}}>
					{t(locale, 'Start review')}
				</Button>
			</div>
		</div>
	);
}
function Start({
	task,
	target,
	locale,
	review,
	base,
}: {
	task: AgentTask;
	target: PRRefKey;
	locale: Locale;
	review(): void;
	base: string;
}) {
	const draft = usePRColumn((state) => state.draft),
		[text, setText] = useState(''),
		[busy, setBusy] = useState(false),
		field = useRef<HTMLTextAreaElement>(null);
	useEffect(() => {
		if (!draft) return;
		setText((value) => [value, draft].filter(Boolean).join('\n\n'));
		usePRColumn.setState({ draft: '' });
		field.current?.focus();
	}, [draft]);
	const tell = async (value: string) => {
		if (busy || !value.trim()) return false;
		setBusy(true);
		try {
			await tellPRAgent(task, target, locale, value);
			return true;
		} catch {
			toastError(t(locale, 'Could not reach the agent.'));
			return false;
		} finally {
			setBusy(false);
		}
	};
	const send = async () => {
		if (await tell(text)) setText('');
	};
	// Prompts are English whatever the language (rule 12).
	const actions: { id: string; glyph: GlyphName; label: MessageKey; run(): void }[] = [
		{ id: 'review', glyph: 'review', label: 'Review this pull request', run: review },
		{
			id: 'tests',
			glyph: 'check-pass',
			label: 'Run the tests with two testers',
			run: () =>
				void tell(
					`Check with tests that pull request #${target.number} works. Hire two testers in one hire_workers call and split the change between them: each runs the tests that cover its part and adds the ones that are missing. Then tell me what passed, what failed and what no test covers.`
				),
		},
		{
			id: 'explain',
			glyph: 'bubble',
			label: 'Explain the changes',
			run: () =>
				void tell(
					`Explain pull request #${target.number}: what changes for a person who uses the app, how the change is built, and where I should look closely. Read the diff against ${base || 'its base branch'} first. Change nothing.`
				),
		},
	];
	return (
		<>
			<div className={s.start} data-pr-agent-start>
				<h3>{t(locale, 'One agent for this pull request')}</h3>
				<p>
					{t(
						locale,
						'It reviews, answers and fixes in this chat and remembers what it found. It can ask the agent of the original task and bring in testers and reviewers.'
					)}
				</p>
				<div className={s.actions} data-size="m">
					{actions.map((action) => (
						<ActionRow
							key={action.id}
							disabled={busy}
							data-pr-agent-action={action.id}
							icon={<Glyph name={action.glyph} size={14} />}
							onClick={action.run}>
							{t(locale, action.label)}
						</ActionRow>
					))}
				</div>
			</div>
			<ComposerIsland
				className={s.composer}
				onSubmit={(event) => {
					event.preventDefault();
					void send();
				}}>
				<ComposerText>
					<textarea
						ref={field}
						className={s.field}
						rows={text.includes('\n') ? 5 : 2}
						aria-label={t(locale, 'Write to the agent (action)')}
						placeholder={t(locale, 'Write to the agent (action)')}
						value={text}
						disabled={busy}
						onChange={(event) => setText(event.target.value)}
						onKeyDown={(event) => {
							if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
								event.preventDefault();
								void send();
							}
						}}
					/>
				</ComposerText>
				<ComposerBar attach={null}>
					<IconButton
						type="submit"
						appearance="primary"
						variant="solid"
						label={t(locale, 'Send')}
						disabled={busy || !text.trim()}>
						<Glyph name="send-plane" size={13} />
					</IconButton>
				</ComposerBar>
			</ComposerIsland>
		</>
	);
}
