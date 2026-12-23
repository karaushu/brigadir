import { useState } from 'react';
import {
	t,
	triggerRuleLimits,
	type Locale,
	type TriggerRun,
	type TriggerView,
} from '@brigadir/core';
import { Button } from './Controls';
import { TextArea } from './Input';
import { toastError } from './Toast';
import s from './RunFeedback.module.css';

/**
 * spec/bots#not-right, spec/bots#undo: what the person can do about a finished run — take its message back, or say what was wrong and
 * save the proposed rule. The feed and the case page share it (rule 17).
 */
export function RunFeedback({
	bot,
	trigger,
	run,
	locale,
}: {
	bot: string;
	trigger: TriggerView;
	run: TriggerRun;
	locale: Locale;
}) {
	const [step, setStep] = useState<'closed' | 'say' | 'rule'>('closed'),
		[text, setText] = useState(''),
		[busy, setBusy] = useState(false);
	if (run.outcome !== 'Completed' || trigger.watch) return null;
	const command = { kind: 'trigger', id: bot, trigger: trigger.id } as const;
	const act = async (work: () => Promise<void>, failed: Parameters<typeof t>[1]) => {
		setBusy(true);
		try {
			await work();
		} catch {
			toastError(t(locale, failed));
		} finally {
			setBusy(false);
		}
	};
	const undo = () =>
		void act(async () => {
			await window.brigadir.botAction({ ...command, op: 'undo', key: run.eventKey });
		}, 'Could not delete the message.');
	const next = () =>
		void act(
			async () => {
				if (step === 'say') {
					const rule = await window.brigadir.botAction({
						...command,
						op: 'correct',
						key: run.eventKey,
						text: text.trim(),
					});
					if (typeof rule !== 'string') throw Error('No rule');
					setText(rule);
					setStep('rule');
				} else {
					await window.brigadir.botAction({ ...command, op: 'rule', text: text.trim() });
					setText('');
					setStep('closed');
				}
			},
			step === 'say' ? 'Could not propose a rule.' : 'Could not save the rule.'
		);
	if (step === 'closed')
		return (
			<span className={s.actions} data-size="s">
				{run.undone ? (
					<small>{t(locale, 'Deleted from Slack')}</small>
				) : (
					run.post &&
					run.link && (
						<Button variant="ghost" disabled={busy} onClick={undo}>
							{t(locale, 'Delete message')}
						</Button>
					)
				)}
				<Button variant="ghost" onClick={() => setStep('say')}>
					{t(locale, 'Not right…')}
				</Button>
			</span>
		);
	const label = t(locale, step === 'say' ? 'What should be different?' : 'Rule for this trigger');
	return (
		<form
			className={s.form}
			data-size="s"
			onSubmit={(event) => {
				event.preventDefault();
				next();
			}}
			onKeyDown={(event) => {
				if (event.key !== 'Escape') return;
				event.stopPropagation();
				setStep('closed');
			}}>
			<label>
				<b>{label}</b>
				<TextArea
					key={step}
					autoFocus
					rows={2}
					maxLength={step === 'say' ? 2000 : triggerRuleLimits.length}
					value={text}
					disabled={busy}
					onChange={(event) => setText(event.target.value)}
				/>
			</label>
			<span className={s.actions}>
				<Button type="button" onClick={() => setStep('closed')}>
					{t(locale, 'Cancel')}
				</Button>
				<Button type="submit" appearance="primary" disabled={busy || !text.trim()}>
					{t(locale, busy ? 'Thinking…' : step === 'say' ? 'Propose a rule' : 'Save rule')}
				</Button>
			</span>
		</form>
	);
}
