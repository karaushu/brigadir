import { t, type Locale } from '@brigadir/core';
import { ChatCard } from './ui/ChatCard';
import { Button, Switch } from './ui/Controls';
import { Glyph } from './ui/Glyph';
import { rateResetLabel } from './RateLimit';
import s from './LimitCard.module.css';

/** spec/agents-and-providers#limit-resume: `Continue after the reset` — in the log's card and in the composer chip's popover. */
export function LimitResume({
	locale,
	on,
	disabled,
	onChange,
}: {
	locale: Locale;
	on: boolean;
	disabled: boolean;
	onChange(on: boolean): void;
}) {
	return (
		<div className={s.row} data-limit-resume={on ? 'on' : 'off'}>
			<div className={s.text}>
				<strong>{t(locale, 'Continue after the reset')}</strong>
				<small>{t(locale, 'The agent continues the turn that the limit interrupted.')}</small>
			</div>
			<Switch
				label={t(locale, 'Continue after the reset')}
				checked={on}
				disabled={disabled}
				onChange={onChange}
			/>
		</div>
	);
}
/** spec/agents-and-providers#limit-resume: the card on the place of the turn the subscription limit cut. */
export function LimitCard({
	provider,
	resetsAt,
	onHandOver,
	...resume
}: {
	provider: 'claude' | 'codex';
	resetsAt: number | null;
	/** spec/tasks#hand-over: do not wait, let another agent go on. */ onHandOver?:
		(() => void) | undefined;
} & Parameters<typeof LimitResume>[0]) {
	const { locale } = resume;
	return (
		<ChatCard
			role="alert"
			data-limit-card
			glyph="agent-hourglass"
			waiting
			title={t(locale, '{agent} limit reached').replace(
				'{agent}',
				provider === 'codex' ? 'Codex' : 'Claude'
			)}
			hint={rateResetLabel(resetsAt, locale)}
			note={onHandOver && t(locale, 'Or do not wait:')}
			actions={
				onHandOver && (
					<Button data-hand-over onClick={onHandOver}>
						<Glyph name="relay" size={12} />
						{t(locale, 'Hand over to another agent')}
					</Button>
				)
			}>
			<LimitResume {...resume} />
		</ChatCard>
	);
}
