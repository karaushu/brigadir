import { useMemo, useRef, useState } from 'react';
import {
	planAllowOptions,
	planNoteLines,
	planRejectOption,
	samePlanText,
	t,
	type Locale,
	type PermissionRequest,
	type PlanApproveChoice,
	type SessionCommand,
} from '@brigadir/core';
import { markdown } from './markdown';
import {
	clearPlanNotes,
	planAnswerPrompt,
	planNotesOf,
	sendEditsLabel,
	usePlanNotes,
} from './plan-notes';
import { planVisuals } from './PlanView';
import { Button, SplitButton } from './ui/Controls';
import { MenuItem, MenuPopover } from './ui/Popover';
import s from './PlanBar.module.css';

/** spec/chat-turns-plans-and-questions#plan-approval: `Approve plan` with the agent's options behind the chevron, in the card and in the plan's tab. */
export function ApprovePlanButton({
	request,
	choice,
	locale,
	disabled,
	send,
}: {
	request: PermissionRequest;
	choice: PlanApproveChoice;
	locale: Locale;
	disabled: boolean;
	send(command: SessionCommand): void;
}) {
	const [menu, setMenu] = useState(false),
		toggle = useRef<HTMLButtonElement>(null),
		allow = planAllowOptions(request);
	// An option from the chevron is the person's own choice and asks for no mode back.
	const answer = (optionId: string, returnMode?: string | null) => {
		setMenu(false);
		send({
			kind: 'answerPermission',
			id: request.id,
			optionId,
			...(returnMode ? { returnMode } : {}),
		});
	};
	return (
		<SplitButton
			appearance="primary"
			disabled={disabled}
			onClick={() => answer(choice.option.id, choice.returnMode)}
			second={
				allow.length > 1
					? {
							label: t(locale, 'How to approve'),
							ref: toggle,
							expanded: menu,
							onClick: () => setMenu((value) => !value),
						}
					: undefined
			}
			menu={
				<MenuPopover
					open={menu}
					onClose={() => setMenu(false)}
					anchor={toggle}
					side="top"
					align="end"
					width={330}
					label={t(locale, 'How to approve')}
					title={t(locale, 'How to approve · the agent’s options')}
					locale={locale}>
					{allow.map((option) => (
						<MenuItem
							key={option.id}
							kind="radio"
							checked={option.id === choice.option.id}
							onSelect={() => answer(option.id)}>
							{option.name}
						</MenuItem>
					))}
				</MenuPopover>
			}>
			{t(locale, 'Approve plan')}
		</SplitButton>
	);
}
export type WaitingPlan = {
	request: PermissionRequest;
	/** The plan as the agent sent it; the copy is compared with it. */ text: string;
	choice: PlanApproveChoice | null;
	agent: string;
	disabled: boolean;
	send(command: SessionCommand): Promise<boolean>;
};
/** spec/chat-turns-plans-and-questions#plan-page: the answer under the plan's tab while the plan waits. */
export function PlanBar({
	plan,
	text,
	current,
	locale,
}: {
	plan: WaitingPlan;
	/** The copy as the page shows it. */ text: string;
	/** The copy as it is now. */ current(): string;
	locale: Locale;
}) {
	const notes = usePlanNotes(planNotesOf(plan.request.id)),
		blocks = useMemo(() => planVisuals(markdown.parse(text, {})), [text]),
		lines = planNoteLines(notes, blocks),
		reject = planRejectOption(plan.request);
	const submit = async () => {
		const prompt = planAnswerPrompt(plan.text, current(), lines);
		if (prompt && (await plan.send({ kind: 'prompt', text: prompt, answersPlan: true })))
			clearPlanNotes(plan.request.id);
	};
	return (
		<footer className={s.bar} data-size="m" data-plan-bar>
			<small>
				{plan.agent && t(locale, '{agent} is waiting for approval').replace('{agent}', plan.agent)}
			</small>
			{lines.length > 0 || !samePlanText(text, plan.text)
				? reject && (
						<Button appearance="primary" disabled={plan.disabled} onClick={() => void submit()}>
							{sendEditsLabel(locale, lines.length)}
						</Button>
					)
				: plan.choice && (
						<ApprovePlanButton
							request={plan.request}
							choice={plan.choice}
							locale={locale}
							disabled={plan.disabled}
							send={(command) => void plan.send(command)}
						/>
					)}
		</footer>
	);
}
