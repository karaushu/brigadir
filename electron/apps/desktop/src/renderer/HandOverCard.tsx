import { useEffect, useMemo, useRef, useState } from 'react';
import {
	displayWindow,
	handOverPlan,
	providerName,
	quotaPercent,
	selectOption,
	t,
	type AgentTask,
	type EventRecord,
	type Locale,
} from '@brigadir/core';
import { useQuota } from './Quota';
import { useModelName } from './TeamMenu';
import { AgentTile } from './ui/AgentTile';
import { ChatCard, ChatCardChip, ChatCardChips } from './ui/ChatCard';
import { Button } from './ui/Controls';
import { Glyph } from './ui/Glyph';
import { PopupClose } from './ui/PopupClose';
import s from './HandOverCard.module.css';

/** spec/tasks#hand-over: who takes the task over, what is left of its limit and what it reads first. */
export function HandOverCard({
	task,
	records,
	busy,
	locale,
	onClose,
}: {
	task: AgentTask;
	records: readonly EventRecord[];
	/** A turn runs: the hand-over waits for its end. */ busy: boolean;
	locale: Locale;
	/** `opener`: the button that opened the card, when it still stands. */ onClose(
		opener: HTMLElement | null
	): void;
}) {
	const card = useRef<HTMLDivElement>(null),
		{ enabled, catalogs, name } = useModelName(),
		quota = useQuota(),
		[pending, setPending] = useState(false),
		[failed, setFailed] = useState(false),
		provider = task.provider === 'claude' ? ('codex' as const) : ('claude' as const),
		agent = providerName(provider),
		off = enabled !== null && !enabled[provider],
		plan = useMemo(() => handOverPlan(records), [records]),
		number = new Intl.NumberFormat(locale);
	const options = catalogs[provider]?.options ?? [],
		detail = name(
			provider,
			selectOption(options, 'model')?.value ?? null,
			selectOption(options, 'effort')?.value ?? null
		),
		entry = quota?.providers.find((item) => item.provider === provider),
		window_ = entry ? displayWindow(entry) : null,
		changes = task.changeSummary;
	const opener = useRef<HTMLElement | null>(null);
	useEffect(() => {
		if (document.activeElement instanceof HTMLElement) opener.current = document.activeElement;
		card.current?.focus();
	}, []);
	const close = () => onClose(opener.current?.isConnected ? opener.current : null);
	const run = async () => {
		setPending(true);
		setFailed(false);
		try {
			await window.brigadir.handOverTask({ projectId: task.projectId, id: task.id }, provider);
			close();
		} catch {
			setFailed(true);
			setPending(false);
		}
	};
	return (
		<div
			ref={card}
			tabIndex={-1}
			className={s.wrap}
			onKeyDown={(event) => {
				if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
				event.preventDefault();
				event.stopPropagation();
				close();
			}}>
			<ChatCard
				glyph="relay"
				aria-label={t(locale, 'Hand over to another agent')}
				data-hand-over-card
				title={t(locale, 'Hand over to another agent')}
				hint={t(locale, 'Same task and chat. The new agent reads what is done and goes on.')}
				aside={<PopupClose locale={locale} close={close} />}
				noteWraps
				note={
					failed ? (
						<span role="alert">{t(locale, 'Could not hand over the task.')}</span>
					) : pending ? (
						<span role="status">
							{t(locale, '{agent} reads the conversation').replace('{agent}', agent)}
						</span>
					) : off ? (
						t(locale, 'Turn {agent} on in Settings ▸ Agents.').replace('{agent}', agent)
					) : busy ? (
						t(locale, 'Wait for the end of the turn.')
					) : null
				}
				actions={
					<Button
						appearance="primary"
						disabled={pending || busy || !enabled || off}
						onClick={() => void run()}>
						{pending && <Glyph name="agent-spinner" size={12} />}
						{t(locale, 'Hand over')}
					</Button>
				}>
				<div className={s.agent} data-hand-over-agent={provider}>
					<AgentTile provider={provider} />
					<b>{agent}</b>
					<span className={s.detail}>{detail}</span>
					<span className={s.left}>
						{window_
							? t(locale, '{percent} left').replace(
									'{percent}',
									quotaPercent(locale, window_.exhausted ? 0 : window_.remaining)
								)
							: t(locale, 'No limit data')}
					</span>
				</div>
				<p className={s.gets}>{t(locale, '{agent} gets').replace('{agent}', agent)}</p>
				<ChatCardChips>
					<ChatCardChip>
						<Glyph name="relay-summary" size={12} />
						{t(locale, 'Conversation summary')}
					</ChatCardChip>
					{changes && changes.additions + changes.deletions > 0 && (
						<ChatCardChip>
							<Glyph name="relay-diff" size={12} />
							{t(locale, 'Changes')} +{number.format(changes.additions)} −
							{number.format(changes.deletions)}
						</ChatCardChip>
					)}
					{plan && (
						<ChatCardChip>
							<Glyph name="plan" size={12} />
							{t(locale, 'Plan · {done} of {total}')
								.replace('{done}', number.format(plan.done))
								.replace('{total}', number.format(plan.total))}
						</ChatCardChip>
					)}
				</ChatCardChips>
			</ChatCard>
		</div>
	);
}
