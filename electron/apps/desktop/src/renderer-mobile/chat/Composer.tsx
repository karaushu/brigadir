/**
 * spec/composer-steering-queue-and-ghost#steering, spec/remote-access-and-mobile#phone-app: the phone's composer — the queue's row with
 * «Надіслати зараз», the field, the paperclip (camera, photo, file), the context %, the model chip, Send / Stop, and under it the task's
 * branch `⑂ гілка +N −M від база` (a tap opens Changes) or the limit's chip. A tap on Send during a turn sends into it; a long
 * press offers «Надіслати зараз» / «В чергу».
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
	formatDuration,
	t,
	teamAddress,
	teamNamesText,
	type AgentOption,
	type AgentTask,
	type Locale,
	type QueuedPrompt,
	type SessionCommand,
	type TeamCommand,
} from '@brigadir/core';
import { Glyph } from '../../renderer/ui/Glyph';
import { Counts } from '../ui/Cards';
import { Icon } from '../ui/Icon';
import { AttachMenu, ComposerMenu, MenuRow, Thumbs, useAttach } from './Attach';
import island from '../ui/Island.module.css';
import s from './Composer.module.css';

/** Older Safari has no `field-sizing: content` (spec/remote-access-and-mobile#phone-chat): the field then grows by its scroll height, up to 160. */
const sizesItself =
	typeof CSS !== 'undefined' &&
	typeof CSS.supports === 'function' &&
	CSS.supports('field-sizing', 'content');
const maxFieldHeight = 160;
const longPressMs = 500;
/** How long the limit lasts in whole minutes, by the shared formatter: «42 хв», «2 год», «1 год 5 хв»; unknown — «?». */
export function limitTime(locale: Locale, minutes: number | null) {
	return minutes ? formatDuration(locale, minutes * 60_000) : '?';
}
export function Composer({
	task,
	locale,
	machine,
	busy,
	steers,
	steering,
	talk,
	disabled,
	limitMinutes,
	planWaiting,
	queued,
	options,
	context,
	send,
	prepare,
	openChanges,
	openModel,
	openLimit,
}: {
	task: AgentTask;
	locale: Locale;
	machine: string;
	busy: boolean;
	/** The message goes into the running turn (spec/composer-steering-queue-and-ghost#steering); otherwise behind it. */ steers: boolean;
	/** A queued message can still go into the turn (the queue's «Надіслати зараз», spec/composer-steering-queue-and-ghost#steering-hold). */ steering: boolean;
	/** spec/team#words: the agents talk now, so a message and Stop are theirs. */ talk:
		((command: TeamCommand) => Promise<boolean>) | null;
	disabled: boolean;
	/** spec/remote-access-and-mobile#phone-app: the subscription limit with minutes to its reset; null — no limit. */ limitMinutes:
		number | null;
	/** spec/chat-turns-plans-and-questions#plan-chat: a plan waits for approval, so the message answers it. */ planWaiting: boolean;
	queued: readonly QueuedPrompt[];
	options: readonly AgentOption[];
	context: number | null;
	send(command: SessionCommand): Promise<boolean>;
	/** Starts an idle agent before the first message; false keeps the draft. */ prepare(): Promise<boolean>;
	openChanges(): void;
	openModel(): void;
	openLimit(): void;
}) {
	const [text, setText] = useState(''),
		[menu, setMenu] = useState<'send' | 'attach' | null>(null),
		[sending, setSending] = useState(false);
	const field = useRef<HTMLTextAreaElement>(null),
		press = useRef<{ timer: ReturnType<typeof setTimeout>; long: boolean } | null>(null),
		loaded = useRef(false);
	const key = { projectId: task.projectId, id: task.id },
		attach = useAttach(async () => key),
		{ picked } = attach;
	useEffect(() => {
		loaded.current = false;
		void window.brigadir.readComposer(key).then(
			(draft) => {
				if (draft) setText(draft);
				loaded.current = true;
			},
			() => (loaded.current = true)
		);
	}, [task.id]);
	useEffect(() => {
		if (!loaded.current) return;
		const timer = setTimeout(
			() => void window.brigadir.saveComposer(key, text).catch(() => {}),
			600
		);
		return () => clearTimeout(timer);
	}, [text]);
	useLayoutEffect(() => {
		const node = field.current;
		if (sizesItself || !node) return;
		node.style.height = 'auto';
		node.style.height = `${Math.min(node.scrollHeight, maxFieldHeight)}px`;
	}, [text]);
	const filled = Boolean(text.trim()) || picked.length > 0;
	const submit = async (steer: boolean) => {
		if (!filled || sending || disabled) return;
		setSending(true);
		try {
			if (talk) {
				const said = teamAddress(text, task.team!.members);
				if (said.text && (await talk({ kind: 'say', ...said }))) setText('');
				return;
			}
			if (!(await prepare())) return;
			const ids = picked.map((item) => item.attachment.id);
			if (
				await send({
					kind: 'prompt',
					text: text.trim(),
					...(ids.length ? { attachmentIds: ids } : {}),
					...(steer ? { steer: true as const } : {}),
				})
			) {
				setText('');
				attach.clear();
			}
		} finally {
			setSending(false);
		}
	};
	const model = options.find((option) => /model/i.test(option.id) && option.kind === 'select'),
		effort = options.find(
			(option) => /effort|reasoning/i.test(option.id) && option.kind === 'select'
		);
	const choiceName = (option: AgentOption | undefined) =>
		option?.kind === 'select'
			? (option.choices.find((choice) => choice.value === option.value)?.name ?? option.value)
			: null;
	const modelLabel = [choiceName(model), choiceName(effort)].filter(Boolean).join(' · ');
	const stop = busy && !filled;
	const branch = task.taskTree?.branch ?? task.worktreeBranch ?? null,
		base = task.launch?.baseRef.replace(/^origin\//, '') ?? null,
		counts = task.changeSummary;
	const first = queued[0];
	return (
		<div className={s.wrap} data-composer>
			{first && (
				<div className={s.queue} data-queue-row>
					<span className={s.queueText}>
						<small>
							{t(locale, 'Queued · {count}').replace('{count}', String(queued.length))}
							{limitMinutes !== null ? ` · ${t(locale, 'after the reset')}` : ''}
						</small>
						<span className="ell">{first.command.text}</span>
					</span>
					{steering && limitMinutes === null && (
						<button
							type="button"
							className={s.now}
							data-send-now
							onClick={() => void send({ kind: 'steerQueuedPrompt', id: first.id })}>
							<Icon name="up" size={15} />
							{t(locale, 'Send now')}
						</button>
					)}
				</div>
			)}
			<div className={`${island.island} ${s.pad}`}>
				<Thumbs attach={attach} locale={locale} />
				<textarea
					ref={field}
					className={s.field}
					rows={1}
					value={text}
					disabled={disabled}
					aria-label={t(locale, 'Message')}
					placeholder={
						disabled
							? t(locale, 'No connection to {machine}').replace('{machine}', machine)
							: talk
								? t(locale, 'Write to everyone · {names} to one only').replace(
										'{names}',
										teamNamesText(
											locale,
											task.team!.members.slice(0, 2).map((member) => ({ name: `@${member.name}` })),
											true
										)
									)
								: limitMinutes !== null
									? t(locale, 'What you send goes after the limit resets')
									: planWaiting
										? t(locale, 'Ask about the plan or say what to change')
										: t(locale, 'Write a message')
					}
					onChange={(event) => setText(event.target.value)}
				/>
				<div className={s.row}>
					<button
						type="button"
						className={s.attach}
						aria-label={t(locale, 'Add a photo or file')}
						aria-expanded={menu === 'attach'}
						disabled={disabled || !!talk}
						onClick={() => setMenu('attach')}>
						<Glyph name="paperclip" size={19} />
					</button>
					<span className={s.space} />
					{context !== null && (
						<span className={s.context} title={t(locale, 'Context')}>
							{context}%
						</span>
					)}
					{modelLabel && (
						<button
							type="button"
							className={s.model}
							data-model-chip
							disabled={disabled}
							onClick={openModel}>
							{task.provider && (
								<Glyph name={task.provider === 'claude' ? 'claude' : 'openai'} size={13} />
							)}
							{modelLabel}
							<Icon name="chev" size={12} />
						</button>
					)}
					{stop ? (
						<button
							type="button"
							className={island.send}
							aria-label={t(locale, 'Stop')}
							data-stop
							disabled={disabled}
							onClick={() => void (talk ? talk({ kind: 'stop' }) : send({ kind: 'cancel' }))}>
							<Icon name="stop" size={18} />
						</button>
					) : (
						<button
							type="button"
							className={island.send}
							data-idle={!filled || undefined}
							aria-label={t(locale, busy && !steers ? 'Add to queue' : 'Send')}
							aria-haspopup={busy ? 'menu' : undefined}
							disabled={disabled || sending}
							data-send
							onPointerDown={() => {
								if (!busy || !filled || talk) return;
								const timer = setTimeout(() => {
									if (press.current) press.current.long = true;
									setMenu('send');
									navigator.vibrate?.(10);
								}, longPressMs);
								press.current = { timer, long: false };
							}}
							onPointerUp={() => press.current && clearTimeout(press.current.timer)}
							onPointerCancel={() => {
								if (press.current) clearTimeout(press.current.timer);
								press.current = null;
							}}
							onContextMenu={(event) => event.preventDefault()}
							onClick={() => {
								const long = press.current?.long;
								press.current = null;
								if (long) return;
								void submit(steers || !busy || planWaiting);
							}}>
							<Glyph name="send-plane" size={19} />
						</button>
					)}
				</div>
			</div>
			{branch && (
				<button
					type="button"
					className={s.branch}
					data-branch-row
					onClick={limitMinutes !== null ? openLimit : openChanges}>
					<Icon name="branch" size={14} />
					<span className="mono ell">{branch}</span>
					{limitMinutes === null && counts && (counts.additions > 0 || counts.deletions > 0) && (
						<Counts additions={counts.additions} deletions={counts.deletions} />
					)}
					{limitMinutes === null && base && (
						<span className={s.base}>{t(locale, 'from {base}').replace('{base}', base)}</span>
					)}
					<span className={s.space} />
					{limitMinutes !== null ? (
						<span className={s.limit} data-limit-chip>
							<Icon name="clock" size={14} />
							{t(locale, 'Limit · {time}').replace('{time}', limitTime(locale, limitMinutes))}
						</span>
					) : (
						<Icon name="chevr" size={14} className={s.chevron} />
					)}
				</button>
			)}
			{menu === 'send' && (
				<ComposerMenu kind="send" label={t(locale, 'Send')} close={() => setMenu(null)}>
					<MenuRow
						icon={<Icon name="up" size={20} />}
						title={t(locale, 'Send now')}
						sub={t(locale, 'Into this turn, at the agent’s next step')}
						run={() => {
							setMenu(null);
							void submit(true);
						}}
					/>
					<MenuRow
						icon={<Icon name="list" size={20} />}
						title={t(locale, 'To the queue')}
						sub={t(locale, 'After the turn ends')}
						run={() => {
							setMenu(null);
							void submit(false);
						}}
					/>
				</ComposerMenu>
			)}
			{menu === 'attach' && (
				<AttachMenu attach={attach} locale={locale} close={() => setMenu(null)} />
			)}
			{attach.inputs}
		</div>
	);
}
