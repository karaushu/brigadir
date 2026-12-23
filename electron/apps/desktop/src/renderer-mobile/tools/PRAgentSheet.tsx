/**
 * spec/remote-access-and-mobile#phone-pr-list: work for the PR's one agent (spec/pull-requests-and-ci#pr-agent) — a review, a conflict, a
 * question about a thread. Resolving a conflict by hand stays on the computer. After the start the agent's chat opens.
 */
import { useEffect, useState } from 'react';
import {
	agentOptionKind,
	catalogOptions,
	liveReviewTask,
	resolveConflictsPrompt,
	selectOption,
	t,
	type AgentOption,
	type AgentProvider,
	type AgentTask,
	type Locale,
	type PRRefKey,
	type PullRequestDetail,
} from '@brigadir/core';
import { Button } from '../../renderer/ui/Controls';
import { Glyph } from '../../renderer/ui/Glyph';
import { Caption, Group, RowIcon, Sheet, SheetRow } from '../ui/Sheet';
import { Icon } from '../ui/Icon';
import { back, navigate } from '../router';
import { useMobile, useOffline } from '../store';
import { loadPRList } from './prs';
import type { PRContext } from './PullRequest';
import sheets from '../screens/Sheets.module.css';
import s from './PullRequest.module.css';

const message = (error: unknown) =>
	(error instanceof Error ? error.message : String(error)).replace(
		/^Error invoking remote method '[^']+': (Error: )?/,
		''
	);
/** A new agent starts with the message; the one that is there gets it in its chat. */
export async function deliver(
	work: Awaited<ReturnType<typeof window.brigadir.startPullRequestAgent>>
): Promise<AgentTask> {
	if (!work.created && work.prompt) {
		const key = { projectId: work.task.projectId, id: work.task.id };
		await window.brigadir.startSession(key).catch(() => null);
		await window.brigadir.sendCommand(key, { kind: 'prompt', text: work.prompt });
	}
	return work.task;
}
export const tellPRAgent = async (context: PRContext, ref: PRRefKey, text: string) =>
	deliver(
		await window.brigadir.startPullRequestAgent(
			await context.key(),
			ref,
			'ask',
			false,
			null,
			false,
			null,
			text
		)
	);
export const openChat = (task: AgentTask) =>
	navigate({ screen: 'task', projectId: task.projectId, taskId: task.id });
/** The agent a new task starts with: the machine's provider and its catalog's default model and effort. */
function useDefaultAgent() {
	const [agent, setAgent] = useState<{ provider: AgentProvider; name: string } | null>(null);
	useEffect(() => {
		let live = true;
		void (async () => {
			try {
				const provider = (await window.brigadir.readSettings()).settings.agents.provider;
				// The provider at once; its default model and effort when the catalog answers.
				if (live) setAgent({ provider, name: provider === 'claude' ? 'Claude' : 'Codex' });
				const catalog = await window.brigadir.readProviderCatalog(provider);
				if (!catalog) return;
				const model = selectOption(catalog.options, 'model');
				const options: AgentOption[] = catalogOptions(catalog, model?.value);
				const effort = options.find(
					(option): option is Extract<AgentOption, { kind: 'select' }> =>
						option.kind === 'select' && agentOptionKind(option) === 'effort'
				);
				const name = [
					model?.choices.find((choice) => choice.value === model.value)?.name ?? model?.value,
					effort?.choices.find((choice) => choice.value === effort.value)?.name ?? effort?.value,
				]
					.filter(Boolean)
					.join(' · ');
				if (live)
					setAgent({ provider, name: name || (provider === 'claude' ? 'Claude' : 'Codex') });
			} catch {
				// The row says the provider only when the catalog cannot be read.
			}
		})();
		return () => {
			live = false;
		};
	}, []);
	return agent;
}
export function PRAgentSheet({
	mode,
	context,
	prRef,
	detail,
	locale,
}: {
	mode: 'review' | 'conflict';
	context: PRContext;
	prRef: PRRefKey;
	detail: PullRequestDetail;
	locale: Locale;
}) {
	const offline = useOffline(),
		agent = useDefaultAgent();
	const live = useMobile((state) =>
		liveReviewTask(state.workspace?.tasks ?? [], {
			projectId: context.projectId,
			scopeId: prRef.scopeId,
			number: prRef.number,
		})
	);
	const [busy, setBusy] = useState(false),
		[error, setError] = useState<string | null>(null);
	const pr = detail.summary,
		review = mode === 'review';
	const start = async () => {
		setBusy(true);
		setError(null);
		try {
			const task = review
				? await deliver(
						await window.brigadir.startPullRequestAgent(await context.key(), prRef, 'review', false)
					)
				: await tellPRAgent(context, prRef, resolveConflictsPrompt(pr.number));
			void loadPRList(context.projectId, false);
			// The sheet's entry becomes the chat: «back» from it leads to the PR, as after any other step forward.
			openChat(task);
		} catch (reason) {
			setError(message(reason));
		} finally {
			setBusy(false);
		}
	};
	const title = `${t(locale, review ? 'Review with an agent' : 'Resolve conflicts')} · #${pr.number}`;
	return (
		<Sheet label={title} title={title} locale={locale} close={back}>
			<div data-pr-agent-sheet={mode}>
				<p className={`${sheets.dialogText} ${s.lead}`}>
					{review
						? t(
								locale,
								'The agent rereads the PR and leaves comments on the lines. They become drafts of your review: nothing goes to GitHub without you.'
							)
						: t(
								locale,
								'The PR’s agent merges {base} into {head} in its worktree, resolves the conflict and says what it chose. It pushes after you agree.'
							)
								.replace('{base}', pr.base)
								.replace('{head}', pr.head)}
				</p>
				<Group>
					<SheetRow
						icon={
							<RowIcon>
								<Glyph name={agent?.provider === 'codex' ? 'openai' : 'claude'} size={16} />
							</RowIcon>
						}
						title={agent?.name ?? '…'}
						sub={t(
							locale,
							live
								? 'It is there already and remembers this pull request'
								: 'The project’s default agent'
						)}
					/>
				</Group>
				{!review && (
					<Caption className={sheets.captionTop}>
						{t(
							locale,
							'Resolving by hand is on the computer: the merge strip and the editor are there.'
						)}
					</Caption>
				)}
				{error && <p className={s.error}>{error}</p>}
				<div className={s.send} data-size="xl">
					<Button
						appearance="primary"
						className={s.wide}
						data-pr-agent-start
						disabled={busy || offline}
						onClick={() => void start()}>
						<Icon name="spark" size={18} />
						{t(locale, review ? 'Start the review' : 'Hand to the agent (conflict)')}
					</Button>
				</div>
			</div>
		</Sheet>
	);
}
