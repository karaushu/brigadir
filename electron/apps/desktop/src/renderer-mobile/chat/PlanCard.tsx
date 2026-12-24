import { useMemo } from 'react';
import {
	planNoteLines,
	planRejectOption,
	type Locale,
	type PermissionRequest,
	type SessionCommand,
} from '@brigadir/core';
import { markdown } from '../../renderer/markdown';
import { PlanView, planVisuals } from '../../renderer/PlanView';
import {
	clearPlanNotes,
	planAnswerPrompt,
	planNotesOf,
	sendEditsLabel,
	setPlanNotes,
	usePlanNotes,
} from '../../renderer/plan-notes';
import { Button } from '../../renderer/ui/Controls';
import { PermissionCard } from '../../renderer/ui/SessionInputs';
import cards from './Cards.module.css';

/** spec/remote-access-and-mobile#phone-app: a plan for approval on the phone — the plan's page, its notes and the agent's options. */
export function PlanCard({
	request,
	text,
	locale,
	disabled,
	send,
	since,
}: {
	request: PermissionRequest;
	text: string;
	locale: Locale;
	disabled: boolean;
	send(command: SessionCommand): Promise<boolean>;
	since: number;
}) {
	const tokens = useMemo(() => markdown.parse(text, {}), [text]),
		blocks = useMemo(() => planVisuals(tokens), [tokens]),
		notes = usePlanNotes(planNotesOf(request.id)),
		lines = planNoteLines(notes, blocks),
		canNote = Boolean(planRejectOption(request));
	const submit = async () => {
		const prompt = planAnswerPrompt(text, null, lines);
		if (prompt && (await send({ kind: 'prompt', text: prompt, answersPlan: true })))
			clearPlanNotes(request.id);
	};
	return (
		<PermissionCard
			touch
			request={request}
			body={
				<div className={cards.planText} data-plan-text>
					<PlanView
						touch
						tokens={tokens}
						locale={locale}
						{...(canNote ? { notes, onNotes: (next) => setPlanNotes(request.id, next) } : {})}
						render={(html) => <div dangerouslySetInnerHTML={{ __html: html }} />}
					/>
				</div>
			}
			answer={
				lines.length > 0 && canNote ? (
					<Button appearance="primary" disabled={disabled} onClick={() => void submit()}>
						{sendEditsLabel(locale, lines.length)}
					</Button>
				) : undefined
			}
			locale={locale}
			disabled={disabled}
			send={(command) => void send(command)}
			since={since}
		/>
	);
}
