import { useState } from 'react';
import { t, type AgentTask, type Locale, type SessionCommand } from '@brigadir/core';
import { Glyph, type GlyphName } from './ui/Glyph';
import { Button, IconButton } from './ui/Controls';
import { TextInput } from './ui/Input';
import { permissionCopy } from './ui/SessionInputs';
import type { AgentLineView } from './agent-line';
import styles from './AgentLine.module.css';

const stateGlyph: Record<Extract<AgentLineView, { kind: 'state' }>['state'], GlyphName> = {
	running: 'agent-spinner',
	waiting: 'agent-permission',
	unread: 'turn-done',
	failed: 'toast-warning',
	idle: 'chat',
};

/**
 * spec/task-window-workspace#agent-line: the conversation while the chat is not on screen — what the agent does, the answers it
 * waits for and a one-line field. `onSend` resolves to whether the text left; a text that did not stays in the field.
 */
export function AgentLine({
	task,
	locale,
	view,
	draft,
	disabled,
	requestsShown,
	onDraft,
	onAnswer,
	onSend,
	onStop,
	onRequests,
	onChat,
	onHide,
}: {
	task: AgentTask;
	locale: Locale;
	view: AgentLineView;
	draft: string;
	/** An answer is on its way, or the agent is not reachable. */ disabled: boolean;
	requestsShown: boolean;
	onDraft(text: string): void;
	onAnswer(command: SessionCommand): void;
	onSend(text: string): Promise<boolean>;
	onStop(): void;
	onRequests(): void;
	onChat(): void;
	onHide(): void;
}) {
	const [sending, setSending] = useState(false);
	const waiting = view.kind !== 'state',
		glyph: GlyphName =
			view.kind === 'state'
				? stateGlyph[view.state]
				: view.kind === 'question'
					? 'agent-question'
					: 'agent-permission',
		permission = view.kind === 'permission' ? permissionCopy(locale, view.request) : null;
	const field =
		task.transport === 'terminal' ||
		task.status === 'completed' ||
		view.kind === 'requests' ||
		(view.kind === 'state' && view.state === 'waiting') ||
		(view.kind === 'question' && !view.question.allowsFreeText)
			? null
			: t(
					locale,
					view.kind === 'permission'
						? 'Or write what to do instead'
						: view.kind === 'question'
							? 'Or write your answer'
							: view.state === 'running'
								? 'Add to the current turn'
								: 'Write to the agent'
				);
	const off = waiting && disabled;
	const ready = !!draft.trim() && !sending && !off;
	const submit = async () => {
		if (!ready) return;
		setSending(true);
		try {
			if (await onSend(draft.trim())) onDraft('');
		} finally {
			setSending(false);
		}
	};
	return (
		<section
			className={styles.line}
			data-agent-line={view.kind === 'state' ? view.state : view.kind}
			data-size="m"
			data-toast-avoid
			aria-label={t(locale, 'Agent line')}>
			<div
				className={styles.lead}
				{...(view.kind === 'permission'
					? {
							'data-permission-id': view.request.id,
							'data-menu-allow-once':
								!off && view.request.options.some((option) => option.kind === 'allow_once'),
							'data-menu-allow-always':
								!off && view.request.options.some((option) => option.kind === 'allow_always'),
							'data-menu-deny': !off,
						}
					: {})}>
				<button
					type="button"
					className={styles.text}
					title={t(locale, 'Open chat')}
					onClick={onChat}
					aria-live="polite">
					<span className={styles.glyph} data-state={waiting ? 'waiting' : view.state}>
						<Glyph name={glyph} size={16} />
					</span>
					{permission ? (
						<span className={styles.name}>
							<strong>
								{t(locale, 'Permission')}
								{permission.head.name ? `: ${permission.head.name}` : ''}
							</strong>
							{(permission.head.target ||
								(view.kind === 'permission' && view.request.tool.input)) && (
								<code>
									{permission.head.target ||
										(view.kind === 'permission' ? view.request.tool.input : '')}
								</code>
							)}
						</span>
					) : (
						<span className={styles.name}>
							<strong>
								{view.kind === 'question'
									? view.question.question
									: 'text' in view
										? view.text
										: ''}
							</strong>
						</span>
					)}
				</button>
				<span className={styles.actions}>
					{view.kind === 'permission' && permission && (
						<>
							{view.request.options.map((option) => (
								<Button
									key={option.id}
									appearance={option === permission.primary ? 'primary' : 'neutral'}
									disabled={off}
									onClick={() =>
										onAnswer({ kind: 'answerPermission', id: view.request.id, optionId: option.id })
									}>
									{permission.optionName(option)}
								</Button>
							))}
							{!view.request.options.some((option) => option.kind.startsWith('reject')) && (
								<Button
									disabled={off}
									onClick={() =>
										onAnswer({ kind: 'answerPermission', id: view.request.id, optionId: null })
									}>
									{t(locale, 'Dismiss')}
								</Button>
							)}
						</>
					)}
					{view.kind === 'question' &&
						view.question.options.map((option) => (
							<Button
								key={option.label}
								title={option.description || undefined}
								disabled={off}
								onClick={() =>
									onAnswer({
										kind: 'answerQuestion',
										id: view.question.id,
										answer: { labels: [option.label], text: '' },
									})
								}>
								{option.label}
							</Button>
						))}
					{view.kind === 'requests' && (
						<Button appearance="primary" aria-expanded={requestsShown} onClick={onRequests}>
							{t(locale, requestsShown ? 'Hide requests' : 'Show requests')}
						</Button>
					)}
					{view.kind === 'state' && view.state === 'running' && (
						<Button variant="ghost" onClick={onStop}>
							<Glyph name="stop" size={12} />
							{t(locale, 'Stop')}
						</Button>
					)}
					{view.kind === 'state' && view.state !== 'running' && view.state !== 'idle' && (
						<Button onClick={onChat}>{t(locale, 'Open chat')}</Button>
					)}
				</span>
			</div>
			{field !== null ? (
				<form
					className={styles.reply}
					onSubmit={(event) => {
						event.preventDefault();
						void submit();
					}}>
					<TextInput
						className={styles.field}
						aria-label={t(locale, 'Message to the agent')}
						placeholder={field}
						value={draft}
						readOnly={sending}
						onChange={(event) => onDraft(event.target.value)}
						onKeyDown={(event) => {
							// Enter that ends an input method's word is not a send.
							if (event.key === 'Enter' && event.nativeEvent.isComposing) event.preventDefault();
						}}
					/>
					<IconButton
						type="submit"
						variant="solid"
						appearance="primary"
						label={t(locale, 'Send')}
						disabled={!ready}>
						<Glyph name={sending ? 'agent-spinner' : 'send'} size={13} />
					</IconButton>
				</form>
			) : (
				<span className={styles.space} />
			)}
			<IconButton className={styles.hide} label={t(locale, 'Hide the agent line')} onClick={onHide}>
				<Glyph name="chevron-down" size={14} />
			</IconButton>
		</section>
	);
}
