import { useId, type KeyboardEventHandler, type ReactNode } from 'react';
import { Glyph, type GlyphName } from './Glyph';
import { useSecondTick } from './second-tick';
import { TextArea, TextInput } from './Input';
import {
	t,
	ageShort,
	toolHeadline,
	validAnswer,
	type UserQuestion,
	type QuestionAnswer,
	type SessionCommand,
	type Locale,
	type PermissionRequest,
	browserShowCard,
	stopCardTask,
	stopCardText,
	worktreeCard,
	worktreeCardName,
	stopListEntryKey,
} from '@brigadir/core';
import { Badge, Button, Choice, Segments } from './Controls';
import { StatusTile } from './StatusTile';
import styles from './SessionInputs.module.css';
/** One choice of a list, each a row with its consequence: the model question, a plan's decision (spec/chat-turns-plans-and-questions#plan-blocks). */
export function RadioOptions({
	label,
	name,
	rows,
	selected,
	disabled,
	onSelect,
}: {
	label: string;
	name: string;
	rows: readonly { key: string; name: string; note?: ReactNode; tag?: ReactNode }[];
	selected: string | null;
	disabled: boolean;
	onSelect(key: string): void;
}) {
	return (
		<div className={styles.options} role="radiogroup" aria-label={label}>
			{rows.map((row) => (
				<label key={row.key} className={styles.questionOption} data-selected={selected === row.key}>
					<Choice
						type="radio"
						name={name}
						label={row.name}
						disabled={disabled}
						checked={selected === row.key}
						onChange={() => onSelect(row.key)}
					/>
					<span>
						<strong>
							{row.name}
							{row.tag}
						</strong>
						{row.note && <span className={styles.description}>{row.note}</span>}
					</span>
				</label>
			))}
		</div>
	);
}
export function Question({
	question,
	locale,
	disabled,
	answer,
	onChange,
	send,
	since,
	submitShortcut = null,
	touch = false,
	skip = true,
	body,
	title,
	aside,
}: {
	/** spec/coordinator#coordinator-decisions: who asks, in place of the word `Question`, which goes under it. */ title?: string;
	/** The head's right end: a button. */ aside?: ReactNode;
	/** spec/chat-turns-plans-and-questions#question-card: the question as Markdown, rendered by the caller (the chat's MarkdownBlock, the phone's card Markdown); plain text without it. */ body?: ReactNode;
	/** «Skip»: a crew question on the phone (spec/crew#attention) has no skip — the worker waits for an answer. */ skip?: boolean;
	/** spec/remote-access-and-mobile#phone-app: the phone's card — each option a card of 56, 44 buttons that share the footer, no key hint. */ touch?: boolean;
	question: UserQuestion;
	locale: Locale;
	disabled: boolean;
	answer: QuestionAnswer;
	onChange(a: QuestionAnswer): void;
	send(c: SessionCommand): void;
	/** When the agent asked: the card's «waiting 3 min». */ since?: number;
	/** View ▸ Submit as the keymap shows it (spec/chat#tool-calls). */ submitShortcut?:
		string | null;
}) {
	const chosen = answer.labels.length + (answer.text.trim() ? 1 : 0);
	const now = useSecondTick(since !== undefined),
		waited =
			since !== undefined && now - since >= 60_000
				? t(locale, 'waiting {age}').replace('{age}', ageShort(locale, since, now))
				: null;
	return (
		<section
			className={styles.question}
			data-question-id={question.id}
			data-menu-answer={!disabled && validAnswer(question, answer)}
			data-touch={touch || undefined}
			aria-label={t(locale, 'Question')}>
			<header>
				<StatusTile glyph="agent-question" tone="amber" />
				{touch ? (
					<span className={styles.heading}>
						<strong>{title || question.header || t(locale, 'Question')}</strong>
						{(title || question.header || waited) && (
							<small>
								{[
									(title || question.header) && t(locale, 'Question'),
									title && question.header,
									waited,
								]
									.filter(Boolean)
									.join(' · ')}
							</small>
						)}
					</span>
				) : (
					<span className={styles.heading}>
						<strong>{title ?? t(locale, 'Question')}</strong>
						{(title || question.header) && (
							<small>
								{[title && t(locale, 'Question'), question.header].filter(Boolean).join(' · ')}
							</small>
						)}
					</span>
				)}
				{/* spec/autonomy#stop-list: a question about a stop list entry says so; it reaches the person at every level. */}
				{question.stop && (
					<Badge danger>
						<Glyph name="stop" size={11} />
						{t(locale, 'Stop list · {entry}').replace(
							'{entry}',
							stopListEntryKey(question.stop)
								? t(locale, stopListEntryKey(question.stop)!)
								: question.stop
						)}
					</Badge>
				)}
				{waited && !touch && <span className={styles.waited}>{waited}</span>}
				{aside}
			</header>
			{body ? <div className={styles.text}>{body}</div> : <h3>{question.question}</h3>}
			<div className={styles.options}>
				{question.options.map((option) => (
					<label
						key={option.label}
						className={styles.questionOption}
						data-selected={answer.labels.includes(option.label)}>
						<Choice
							type={question.allowsMultiple ? 'checkbox' : 'radio'}
							name={question.id}
							label={option.label}
							disabled={disabled}
							checked={answer.labels.includes(option.label)}
							onChange={(event) =>
								onChange({
									...answer,
									labels: question.allowsMultiple
										? event.currentTarget.checked
											? [...answer.labels, option.label]
											: answer.labels.filter((l) => l !== option.label)
										: [option.label],
								})
							}
						/>
						<span>
							<strong>{option.label}</strong>
							{option.description && (
								<span className={styles.description}>{option.description}</span>
							)}
						</span>
					</label>
				))}
				{/* spec/chat-turns-plans-and-questions#question-card: on the phone the own answer is the list's last row, a circle (or box) and the field, accent while it holds text. */}
				{touch && question.allowsFreeText && (
					<label
						className={`${styles.questionOption} ${styles.ownAnswer}`}
						data-selected={Boolean(answer.text.trim())}
						data-multiple={question.allowsMultiple}>
						<TextArea
							embedded
							rows={1}
							aria-label={t(locale, 'Answer')}
							placeholder={t(locale, 'Your answer…')}
							value={answer.text}
							disabled={disabled}
							onChange={(e) => onChange({ ...answer, text: e.target.value })}
						/>
						<Choice
							type={question.allowsMultiple ? 'checkbox' : 'radio'}
							label={t(locale, 'Answer')}
							aria-hidden="true"
							tabIndex={-1}
							readOnly
							checked={Boolean(answer.text.trim())}
							onChange={() => {}}
						/>
					</label>
				)}
			</div>
			<footer className={styles.actions} data-size={touch ? 'l' : 'm'}>
				{/* On the desktop it is a field in the foot, one row with the buttons. */}
				{!touch && question.allowsFreeText && (
					<TextArea
						className={styles.ownField}
						rows={1}
						aria-label={t(locale, 'Answer')}
						placeholder={t(locale, 'Your answer…')}
						value={answer.text}
						disabled={disabled}
						onChange={(e) => onChange({ ...answer, text: e.target.value })}
					/>
				)}
				{/* One option: the key that answers; several options: how many are chosen. «Skip» has no key. */}
				{touch ? null : question.allowsMultiple && chosen > 0 ? (
					<small className={styles.footHint}>
						{t(locale, '{n} selected').replace('{n}', new Intl.NumberFormat(locale).format(chosen))}
					</small>
				) : submitShortcut ? (
					<small className={styles.footHint}>
						{t(locale, '{key} to answer').replace('{key}', submitShortcut)}
					</small>
				) : null}
				{skip && (
					<Button
						variant={touch ? 'soft' : 'ghost'}
						disabled={disabled}
						onClick={() => send({ kind: 'answerQuestion', id: question.id, answer: null })}>
						{t(locale, 'Skip')}
					</Button>
				)}
				<Button
					appearance="primary"
					disabled={disabled || !validAnswer(question, answer)}
					onClick={() => send({ kind: 'answerQuestion', id: question.id, answer })}>
					{t(locale, 'Submit answer')}
				</Button>
			</footer>
		</section>
	);
}
/** spec/chat-turns-plans-and-questions#model-card: one model of a catalog on the model question card. */
export type ModelRow = { key: string; name: string; note?: string };
/** A provider's models on the card; `rows` null while its catalog loads. */
export type ModelGroup = { label: string; glyph?: GlyphName; rows: ModelRow[] | null };
/**
 * spec/chat-turns-plans-and-questions#model-card: the Auto agent asks for a model outside its roles. An `InputCard` (rule 17): the reason,
 * the catalog models grouped by provider, the effort of the chosen model, `Save as role`, and `Keep {role}` / `Use this model`.
 * `groups` null — the providers are not known yet; a group's `rows` null — its catalog loads; all empty — no other models.
 */
export function ModelQuestion({
	title,
	part,
	reason,
	groups,
	selected,
	onSelect,
	efforts,
	effort,
	onEffort,
	saveAs,
	onSaveAs,
	keepLabel,
	onKeep,
	onUse,
	onSettings,
	since,
	submitShortcut = null,
	disabled,
	locale,
}: {
	title: string;
	part?: string | undefined;
	reason: string;
	groups: ModelGroup[] | null;
	selected: string | null;
	onSelect(key: string): void;
	efforts: { value: string; name: string }[] | null;
	effort: string | null;
	onEffort(value: string): void;
	/** null — `Save as role` is off; a string — on, with the role's name. */ saveAs: string | null;
	onSaveAs(value: string | null): void;
	keepLabel: string;
	onKeep(): void;
	onUse(): void;
	onSettings(): void;
	/** When the agent asked: `waiting 3 min` after a minute. */ since?: number;
	submitShortcut?: string | null;
	disabled: boolean;
	locale: Locale;
}) {
	// One radio group per card: two waiting model questions in one chat must not share `name`.
	const radios = useId(),
		loading = groups === null || groups.some((group) => group.rows === null),
		empty = !loading && groups.every((group) => !group.rows?.length),
		ready = !disabled && !loading && !!selected,
		loadingText = <p className={styles.description}>{t(locale, 'Loading models…')}</p>;
	return (
		<InputCard
			glyph="agent-question"
			title={title}
			hint={part}
			{...(since !== undefined ? { since } : {})}
			label={title}
			locale={locale}
			data-model-question
			onKeyDown={(event) => {
				if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && ready) {
					event.preventDefault();
					onUse();
				}
			}}
			actions={
				empty ? (
					<>
						<Button className={styles.footStart} disabled={disabled} onClick={onSettings}>
							{t(locale, 'Settings…')}
						</Button>
						<Button appearance="primary" disabled={disabled} onClick={onKeep}>
							{keepLabel}
						</Button>
					</>
				) : (
					<>
						{submitShortcut && (
							<small className={styles.footHint}>
								{t(locale, '{key} to answer').replace('{key}', submitShortcut)}
							</small>
						)}
						<Button disabled={disabled} onClick={onKeep}>
							{keepLabel}
						</Button>
						<Button appearance="primary" disabled={!ready} onClick={onUse}>
							{t(locale, 'Use this model')}
						</Button>
					</>
				)
			}>
			<h3>{reason}</h3>
			{groups === null ? (
				loadingText
			) : empty ? (
				<p className={styles.description}>{t(locale, 'No other models.')}</p>
			) : (
				groups.map((group) =>
					group.rows === null || group.rows.length ? (
						<div key={group.label} className={styles.modelGroup}>
							<span className={styles.modelGroupLabel}>
								{group.glyph && <Glyph name={group.glyph} size={12} />}
								{group.label}
							</span>
							{group.rows === null ? (
								loadingText
							) : (
								<RadioOptions
									label={group.label}
									name={radios}
									disabled={disabled}
									selected={selected}
									rows={group.rows}
									onSelect={onSelect}
								/>
							)}
						</div>
					) : null
				)
			)}
			{!empty && groups !== null && efforts && efforts.length > 0 && (
				<div className={styles.modelGroup}>
					<span className={styles.modelGroupLabel}>{t(locale, 'Effort')}</span>
					<div className={styles.modelRow} data-size="s">
						<Segments
							size="s"
							label={t(locale, 'Effort')}
							value={effort ?? ''}
							disabled={disabled}
							options={efforts.map((level) => ({ value: level.value, label: level.name }))}
							onChange={onEffort}
						/>
					</div>
				</div>
			)}
			{!empty && groups !== null && (
				<div className={styles.modelRow} data-size="s">
					<label className={styles.saveAs}>
						<Choice
							type="checkbox"
							label={t(locale, 'Save as role')}
							disabled={disabled}
							checked={saveAs !== null}
							onChange={(event) => onSaveAs(event.currentTarget.checked ? '' : null)}
						/>
						<span>{t(locale, 'Save as role')}</span>
					</label>
					{saveAs !== null && (
						<TextInput
							size="s"
							aria-label={t(locale, 'Role name')}
							placeholder={t(locale, 'Role name')}
							maxLength={80}
							value={saveAs}
							disabled={disabled}
							onChange={(event) => onSaveAs(event.target.value)}
						/>
					)}
				</div>
			)}
		</InputCard>
	);
}
/**
 * spec/chat-turns-plans-and-questions#budget-card: a card of the question family — the amber tile and frame of `Question`, any body, actions at the
 * foot. The budget question and the model question are this card (rule 17).
 */
export function InputCard({
	glyph,
	title,
	hint,
	since,
	label,
	locale,
	actions,
	children,
	onKeyDown,
	...data
}: {
	glyph: GlyphName;
	title: ReactNode;
	hint?: ReactNode;
	/** When it was asked: `waiting 3 min` after a minute. */ since?: number;
	label: string;
	locale: Locale;
	actions: ReactNode;
	children: ReactNode;
	/** A card's own keys, such as `⌘↩` that answers the model question. */ onKeyDown?: KeyboardEventHandler<HTMLElement>;
} & { [key: `data-${string}`]: string | boolean | undefined }) {
	const now = useSecondTick(since !== undefined),
		waited =
			since !== undefined && now - since >= 60_000
				? t(locale, 'waiting {age}').replace('{age}', ageShort(locale, since, now))
				: null;
	return (
		<section {...data} className={styles.question} aria-label={label} onKeyDown={onKeyDown}>
			<header>
				<StatusTile glyph={glyph} tone="amber" />
				<span className={styles.heading}>
					<strong>{title}</strong>
					{hint && <small>{hint}</small>}
				</span>
				{waited && <span className={styles.waited}>{waited}</span>}
			</header>
			{children}
			<footer className={styles.actions} data-size="m">
				{actions}
			</footer>
		</section>
	);
}
/** A permission in the person's words: its headline, the names of its options and the one that stands first. */
export function permissionCopy(locale: Locale, request: PermissionRequest) {
	// spec/browser-and-simulator#background: the host's own «Needs you» request of `browser_show` reads in the person's language.
	const showPage = request.tool.name === browserShowCard.tool,
		// spec/tasks#agent-worktrees: the host's worktree card reads in the person's language too.
		worktree = worktreeCardName(request.tool),
		// spec/autonomy#stop-guard: the host's card for a held command.
		stop = stopCardText(locale, request.tool),
		head = showPage
			? { name: t(locale, browserShowCard.title), target: '' }
			: worktree !== null
				? { name: t(locale, worktreeCard.title).replace('{name}', worktree), target: '' }
				: stop
					? {
							name: stop,
							target: '',
						}
					: toolHeadline(request.tool),
		optionName = (option: PermissionRequest['options'][number]) =>
			showPage && option.id === 'show'
				? t(locale, 'Show')
				: showPage && option.id === 'decline'
					? t(locale, 'Decline (show the page)')
					: (worktree !== null && option.id === 'add') || (stop && option.id === 'allow')
						? t(locale, 'Allow')
						: (worktree !== null || stop) && option.id === 'deny'
							? t(locale, 'Deny')
							: stop && option.id === stopCardTask.id
								? t(locale, stopCardTask.name)
								: option.name,
		primary =
			request.options.find((option) => option.kind === 'allow_once') ??
			request.options.find((option) => option.kind.startsWith('allow'));
	return { head, optionName, primary };
}
export function PermissionCard({
	request,
	locale,
	disabled,
	send,
	touch = false,
	since,
	body,
	answer,
	onChat,
}: {
	/** spec/chat-turns-plans-and-questions#checklist-tools on the phone: the agent's plan in place of the edit's first lines, read before «Approve plan». */ body?: ReactNode;
	/** spec/chat-turns-plans-and-questions#plan-notes: the answer in place of the agent's options, while the plan has notes to send. */ answer?: ReactNode;
	/** spec/task-window-workspace#two-columns: the request over a file in two columns ends with `Open chat`, the way back to the Chat tab. */
	onChat?: () => void;
	request: PermissionRequest;
	locale: Locale;
	disabled: boolean;
	send(command: SessionCommand): void;
	/** spec/remote-access-and-mobile#phone-app: the phone's card — the path and the edit's first lines in the body, the actions one under another. */ touch?: boolean;
	since?: number;
}) {
	const now = useSecondTick(touch && since !== undefined),
		waited =
			touch && since !== undefined && now - since >= 60_000
				? t(locale, 'waiting {age}').replace('{age}', ageShort(locale, since, now))
				: null;
	const preview = touch
		? (request.tool.content ?? []).flatMap((content) =>
				content.kind === 'diff'
					? content.after
							.split('\n')
							.filter((line) => !(content.before ?? '').split('\n').includes(line) && line.trim())
							.slice(0, 4)
					: []
			)
		: [];
	// One line «⚠ Permission: Write  apps/admin/…/flags.ts», the agent's options under it, the first «allow once» primary.
	// The raw input shows only when the title names no target; «Reject» only when the agent gives no reject option of its own.
	const { head, optionName, primary } = permissionCopy(locale, request);
	return (
		<section
			className={`${styles.question} ${styles.permission}`}
			data-permission-id={request.id}
			data-menu-allow-once={
				!disabled && request.options.some((option) => option.kind === 'allow_once')
			}
			data-menu-allow-always={
				!disabled && request.options.some((option) => option.kind === 'allow_always')
			}
			data-menu-deny={!disabled}
			data-touch={touch || undefined}
			aria-label={t(locale, 'Permission')}>
			<h3 className={styles.permissionHead} title={request.tool.title ?? undefined}>
				<StatusTile glyph="agent-permission" tone="amber" />
				<span className={styles.heading}>
					<strong>
						{t(locale, 'Permission')}
						{head.name ? `: ${head.name}` : ''}
					</strong>
					{touch
						? waited && <small>{waited}</small>
						: head.target && <span className={styles.target}>{head.target}</span>}
				</span>
			</h3>
			{touch && head.target && <p className={styles.permissionPath}>{head.target}</p>}
			{body}
			{!body && preview.length > 0 && (
				<div className={styles.preview} aria-hidden="true">
					{preview.map((line, index) => (
						<div key={index}>+ {line}</div>
					))}
				</div>
			)}
			{request.tool.input && !head.target && <pre>{request.tool.input}</pre>}
			<div className={styles.actions} data-size={touch ? 'l' : 'm'}>
				{answer}
				{(answer ? [] : request.options).map((option) => (
					<Button
						key={option.id}
						appearance={
							option === primary
								? 'primary'
								: touch && option.kind.startsWith('reject')
									? 'danger'
									: 'neutral'
						}
						disabled={disabled}
						onClick={() => send({ kind: 'answerPermission', id: request.id, optionId: option.id })}>
						{optionName(option)}
					</Button>
				))}
				{!answer && !request.options.some((option) => option.kind.startsWith('reject')) && (
					<Button
						disabled={disabled}
						onClick={() => send({ kind: 'answerPermission', id: request.id, optionId: null })}>
						{t(locale, 'Dismiss')}
					</Button>
				)}
				{onChat && (
					<Button onClick={onChat}>
						<Glyph name="chat" size={12} />
						{t(locale, 'Open chat')}
					</Button>
				)}
			</div>
		</section>
	);
}
