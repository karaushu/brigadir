import { useEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import {
	isOpenPR,
	nudgeTextLimit,
	nudgeWho,
	t,
	type Locale,
	type NudgePeople,
	type PRQueueEntry,
} from '@brigadir/core';
import { queueReason } from './pr-queue-view';
import { message } from './pr-review';
import { Button, Popup } from './ui/Controls';
import { FormRow } from './ui/FormRow';
import { Glyph } from './ui/Glyph';
import { TextArea } from './ui/Input';
import { SkeletonText, Spinner } from './ui/Loading';
import { ModalDialog } from './ui/ModalDialog';
import { showToast, toastError } from './ui/Toast';
import styles from './NudgeDialog.module.css';

/** spec/pull-requests-and-ci#pr-nudge: the PR a reminder is written about; the Pull requests section draws the dialog. */
export const useNudge = create<{ entry: PRQueueEntry | null }>(() => ({ entry: null }));
/** Offered for an open PR that waits for others; an app's PR has nobody to remind. */
export const canNudge = ({ group, item: { pr } }: PRQueueEntry) =>
	group === 'waiting' && isOpenPR(pr) && (pr.mine || !pr.botAuthor);

/** Whether the person's Slack account can write: only then the reminder is offered. */
export function useCanNudge(enabled: boolean) {
	const [can, setCan] = useState(false);
	useEffect(() => {
		if (!enabled) return setCan(false);
		let active = true;
		void window.brigadir.readSlackInbox().then(
			(view) => active && setCan(view.connected && view.canReply),
			() => {}
		);
		return () => {
			active = false;
		};
	}, [enabled]);
	return can;
}

export function NudgeDialog({ locale }: { locale: Locale }) {
	const entry = useNudge((state) => state.entry);
	return entry && <Nudge key={entry.item.pr.url} entry={entry} locale={locale} />;
}
function Nudge({ entry, locale }: { entry: PRQueueEntry; locale: Locale }) {
	const { pr } = entry.item,
		{ role, logins } = nudgeWho(pr),
		[people, setPeople] = useState<NudgePeople | null>(null),
		[failed, setFailed] = useState(''),
		[to, setTo] = useState(''),
		[text, setText] = useState(''),
		[writing, setWriting] = useState(false),
		[sending, setSending] = useState(false),
		run = useRef(0),
		drafted = useRef(''),
		field = useRef<HTMLTextAreaElement>(null),
		close = () => useNudge.setState({ entry: null });
	const person = people?.people.find((item) => item.id === to);
	/** A draft for `name`; the newest ask wins, and what the person typed meanwhile stays. */
	async function write(name: string, before: string | null) {
		const id = ++run.current;
		setWriting(true);
		setFailed('');
		try {
			const said = await window.brigadir.nudgeDraft({
				title: pr.title,
				number: pr.number,
				url: pr.url,
				days: Math.max(0, (Date.now() - Date.parse(pr.updatedAt)) / 86_400_000) || 0,
				why: queueReason('en', entry).text,
				role,
				person: name,
				before: before || null,
			});
			if (id !== run.current) return;
			drafted.current = said;
			setText(said);
		} catch (error) {
			if (id === run.current) setFailed(t(locale, 'Could not write a draft.') + detail(error));
		} finally {
			if (id === run.current) setWriting(false);
		}
	}
	const detail = (error: unknown) =>
		message(error) === 'The agent is out of quota.'
			? ` ${t(locale, 'The agent is out of quota.')}`
			: '';
	useEffect(() => {
		let active = true;
		void window.brigadir.nudgePeople(logins).then(
			(value) => {
				if (!active) return;
				setPeople(value);
				const picked = value.people.find((item) => item.id === value.picked);
				setTo(picked?.id ?? '');
				void write(picked?.name ?? logins[0] ?? pr.author, null);
			},
			() => active && setFailed(t(locale, 'Could not read the people of your Slack.'))
		);
		return () => {
			active = false;
			run.current++;
		};
	}, []);
	async function send() {
		if (!person || !text.trim() || sending || writing) return;
		setSending(true);
		setFailed('');
		try {
			const sent = await window.brigadir.sendNudge(person.id, text.trim(), logins[0] ?? null);
			close();
			showToast(t(locale, 'Sent to {name}').replace('{name}', person.name), {
				label: t(locale, 'Undo (Slack)'),
				run: () =>
					void window.brigadir
						.unsendNudge(sent.channel, sent.ts)
						.catch(() => toastError(t(locale, 'Could not delete the message from Slack.'))),
			});
		} catch {
			setFailed(t(locale, 'Could not send to Slack.'));
			setSending(false);
		}
	}
	return (
		<ModalDialog
			data-nudge={pr.number}
			title={t(locale, 'Remind about #{n}').replace('{n}', String(pr.number))}
			note={pr.title}
			icon={<Glyph name="slack" size={14} />}
			locale={locale}
			width={480}
			close={() => {
				if (!sending) close();
			}}
			onKeyDown={(event) => {
				if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
					event.preventDefault();
					void send();
				}
			}}
			footer={
				<>
					<Button
						variant="ghost"
						disabled={writing || sending || !people}
						onClick={() => void write(person?.name ?? logins[0] ?? pr.author, text)}>
						{writing ? <Spinner size={12} /> : <Glyph name="refresh" size={13} />}
						{t(locale, 'Rewrite')}
					</Button>
					<Button disabled={sending} onClick={close}>
						{t(locale, 'Cancel')}
					</Button>
					<Button
						appearance="primary"
						disabled={!person || !text.trim() || writing || sending}
						aria-busy={sending || undefined}
						data-nudge-send
						onClick={() => void send()}>
						{sending && <Spinner size={12} />}
						{t(locale, sending ? 'Sending' : 'Send in Slack')}
					</Button>
				</>
			}>
			<div className={styles.form}>
				<FormRow label={t(locale, 'To (message)')}>
					<Popup
						label={t(locale, 'To (message)')}
						disabled={!people || sending}
						value={to}
						options={(people?.people ?? []).map((item) => ({
							value: item.id,
							label: item.name,
							...(item.handle ? { description: `@${item.handle}` } : {}),
						}))}
						displayValue={person?.name ?? t(locale, 'Choose a person')}
						search={{
							placeholder: t(locale, 'Find a person'),
							empty: t(locale, 'Nobody found'),
							clear: t(locale, 'Clear the field'),
						}}
						onChange={(value) => {
							setTo(value);
							// The draft names the person it was written to; an edited text stays.
							const next = people?.people.find((item) => item.id === value);
							if (next && value !== to && text === drafted.current) void write(next.name, null);
							field.current?.focus();
						}}
					/>
				</FormRow>
				{writing && !text ? (
					<div className={styles.loading}>
						<SkeletonText lines={3} />
					</div>
				) : (
					<TextArea
						ref={field}
						aria-label={t(locale, 'Message text')}
						rows={5}
						value={text}
						maxLength={nudgeTextLimit}
						disabled={sending || writing}
						onChange={(event) => setText(event.target.value)}
					/>
				)}
				<p className={styles.note}>
					{t(locale, 'Goes from your Slack account as a direct message.')}
				</p>
				{failed && (
					<p className={styles.error} role="alert">
						{failed}
					</p>
				)}
			</div>
		</ModalDialog>
	);
}
