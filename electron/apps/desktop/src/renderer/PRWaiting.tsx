import { useContext, useState } from 'react';
import {
	t,
	threadsForAuthor,
	type Locale,
	type PRDraft,
	type PullRequestDetail,
} from '@brigadir/core';
import { ThreadAgentContext } from './pr-proposals';
import { PRThreadCard, type PRDiffActions } from './PRThreads';
import { Button } from './ui/Controls';
import { Glyph } from './ui/Glyph';
import styles from './PRWaiting.module.css';

/**
 * spec/pull-requests-and-ci#pr-waiting: the first block on the Overview of one's own PR — the review threads that wait for the person, each with
 * what the agent suggests (spec/pull-requests-and-ci#pr-proposals), and the chosen ones to the agent in one go. Nothing waits — no block.
 */
export function PRWaiting({
	detail,
	drafts,
	locale,
	actions,
	open,
}: {
	detail: PullRequestDetail;
	drafts: readonly PRDraft[];
	locale: Locale;
	actions: PRDiffActions;
	open(path: string, line: number | null): void;
}) {
	const agent = useContext(ThreadAgentContext),
		threads = threadsForAuthor(detail),
		// The ticks the person took off; a new thread comes ticked.
		[left, setLeft] = useState<ReadonlySet<string>>(new Set()),
		[handing, setHanding] = useState(false);
	if (!threads.length) return null;
	const rows = threads.map((thread) => ({ thread, help: agent.of(thread) })),
		free = rows.filter(({ help }) => !help.handed),
		chosen = free.filter(({ thread }) => !left.has(thread.id)).map(({ thread }) => thread),
		unread = free
			.filter(({ help }) => help.state === 'idle' || help.state === 'failed')
			.map(({ thread }) => thread),
		busy = rows.some(({ help }) => help.state === 'busy');
	const toggle = (id: string) =>
		setLeft((value) => {
			const next = new Set(value);
			if (!next.delete(id)) next.add(id);
			return next;
		});
	return (
		<section className={styles.block} data-pr-waiting aria-label={t(locale, 'Waiting for you')}>
			<div className={styles.head} data-size="m">
				<b>{t(locale, 'Waiting for you')}</b>
				<small>{threads.length}</small>
				<span className={styles.space} />
				{busy ? (
					<Button onClick={agent.stop}>{t(locale, 'Stop')}</Button>
				) : (
					unread.length > 0 && (
						<Button
							data-ask-threads
							title={t(locale, 'The agent reads the threads and the code and suggests what to do')}
							onClick={() => agent.ask(unread)}>
							<Glyph name="generate" size={11} />
							{t(locale, 'Ask the agent')} · {unread.length}
						</Button>
					)
				)}
				{agent.fix && free.length > 0 && (
					<Button
						appearance="primary"
						data-hand-threads
						disabled={!chosen.length || handing}
						onClick={() => {
							setHanding(true);
							void agent.fix!(chosen).finally(() => setHanding(false));
						}}>
						<Glyph name="send-plane" size={12} />
						{t(locale, 'Hand to the agent')}
						{chosen.length > 0 && ` · ${chosen.length}`}
					</Button>
				)}
			</div>
			{rows.map(({ thread, help }) => (
				<PRThreadCard
					key={thread.id}
					thread={thread}
					drafts={drafts.filter((draft) => draft.replyTo === thread.comments[0]?.databaseId)}
					locale={locale}
					actions={actions}
					listed={{
						open: () => open(thread.path, thread.line),
						pick:
							agent.fix && free.length > 1 && !help.handed
								? { checked: !left.has(thread.id), toggle: () => toggle(thread.id) }
								: null,
					}}
				/>
			))}
		</section>
	);
}
