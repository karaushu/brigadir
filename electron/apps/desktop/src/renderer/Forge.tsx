import { HelperSplit, useHelperRun } from './HelperAgent';
import { ReviewReminder, reviewBeforePR } from './TaskReview';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { onSessionEvent } from './session-events';
import {
	commitsAhead,
	repoBlockers,
	t,
	validBranch,
	type AgentTask,
	type Locale,
	type ForgeSnapshot,
	type ForgeScope,
	type PushDraft,
	type PushStep,
	type PullRequestDraft,
	type PullRequestPair,
	type PRCheck,
} from '@brigadir/core';
import { Button, Popup } from './ui/Controls';
import { BranchName } from './ui/BranchName';
import { branchTail } from './BranchPicker';
import { TextInput, TextArea } from './ui/Input';
import { ModalDialog } from './ui/ModalDialog';
import { Popover } from './ui/Popover';
import { Glyph } from './ui/Glyph';
import { CIGlyph, checkCIState } from './ui/RunSteps';
import { useWorkspace } from './store';
import { openTaskPR } from './task-state';
import { resolveToast, toastWarning } from './ui/Toast';
import styles from './Forge.module.css';
import { SkeletonRows } from './ui/Loading';
type Action = 'push' | 'pr' | 'checks';
type Context = {
	data: ForgeSnapshot | null;
	error: string;
	locale: Locale;
	refresh(remote: boolean, fresh?: boolean): Promise<ForgeSnapshot | undefined>;
	/** `returnFocus`: where focus goes when the dialog closes, for a dialog opened from a menu row that leaves with the menu.
	 *  `done`: after the dialog's push or PR went through, with the new snapshot (spec/pull-requests-and-ci#ready-card: the new PR becomes the selected row). */
	open(
		action: Action,
		/** Several repos — one push of all of them (spec/git#push). */ id: string | string[],
		returnFocus?: HTMLElement | null,
		done?: (value: ForgeSnapshot) => void
	): void;
	/** spec/pull-requests-and-ci#ready-card: × on the card of a branch ready for a PR — hidden until that branch is pushed again. */
	hide(id: string): Promise<void>;
};
const ForgeContext = createContext<Context | null>(null);
export const useForge = () => useContext(ForgeContext);
const failure = (error: unknown) =>
	(error instanceof Error ? error.message : String(error)).replace(
		/^Error invoking remote method '[^']+': (Error: )?/,
		''
	);
/** spec/git#pull: ↑N in a repo row without the main tree open opens the main tree first; its provider opens the dialog. */
let pendingAction: { projectId: string; id: string; action: Action; scopeId: string } | null = null;
export function requestForgeAction(
	task: { projectId: string; id: string },
	action: Action,
	scopeId: string
) {
	pendingAction = { projectId: task.projectId, id: task.id, action, scopeId };
}
/** spec/architecture-and-platform#read-issues: the workspace shows a `Git` or `Worktree` read issue of this task. */
const hasGitIssue = (task: AgentTask) =>
	Boolean(
		useWorkspace.getState().workspace?.issues.some((issue) => {
			const path = issue.path.split(/[\\/]/).join('/');
			return (
				(issue.code === 'git_failed' &&
					path === `projects/${task.projectId}/tasks/${task.id}/git`) ||
				(issue.code === 'worktree_not_ready' &&
					path === `projects/${task.projectId}/tasks/${task.id}/worktree`)
			);
		})
	);
export function ForgeProvider({
	task,
	locale,
	children,
}: {
	task: AgentTask | undefined;
	locale: Locale;
	children: ReactNode;
}) {
	const [data, setData] = useState<ForgeSnapshot | null>(null),
		[error, setError] = useState(''),
		[modal, setModal] = useState<{
			action: Action;
			ids: string[];
			returnFocus?: HTMLElement | null;
			done?: ((value: ForgeSnapshot) => void) | undefined;
		} | null>(null),
		mounted = useRef(true),
		revision = useRef(0),
		// spec/architecture-and-platform#read-issues: a read that failed locally is a read issue in main; the workspace is read again to show or clear it.
		failedLocally = useRef(false);
	async function refresh(remote: boolean, fresh = false) {
		if (!task) return;
		const id = ++revision.current;
		try {
			const value = await window.brigadir.readForge(task, remote, fresh);
			// The issue may stand from an earlier read (another visit of the task): a good read clears it in main, so read the workspace again.
			if (failedLocally.current || hasGitIssue(task)) {
				failedLocally.current = false;
				void useWorkspace.getState().load();
			}
			if (mounted.current && id === revision.current) {
				setData(value);
				setError('');
				if (
					pendingAction &&
					pendingAction.projectId === task.projectId &&
					pendingAction.id === task.id &&
					value.scopes.some((item) => item.scope.id === pendingAction!.scopeId)
				) {
					setModal({ action: pendingAction.action, ids: [pendingAction.scopeId] });
					pendingAction = null;
				}
			}
			return value;
		} catch (error) {
			if (!failedLocally.current) {
				failedLocally.current = true;
				void useWorkspace.getState().load();
			}
			if (mounted.current && id === revision.current) setError(failure(error));
		}
	}
	useEffect(() => {
		mounted.current = true;
		if (!task) return;
		void refresh(true);
		let timer: ReturnType<typeof setTimeout> | undefined;
		const focus = () => {
			void refresh(true, true);
		};
		window.addEventListener('focus', focus);
		const stop = onSessionEvent(({ key, record }) => {
			if (
				key.id === task.id &&
				key.projectId === task.projectId &&
				(!record ||
					[
						'turn.completed',
						'checkpoint.created',
						'file.saved',
						'scopes.changed',
						'pull-request.changed',
					].includes(record.event.kind))
			) {
				clearTimeout(timer);
				timer = setTimeout(() => {
					void refresh(false);
				}, 2000);
			}
		});
		return () => {
			mounted.current = false;
			revision.current++;
			stop();
			clearTimeout(timer);
			window.removeEventListener('focus', focus);
		};
	}, [task?.id, task?.projectId]);
	return (
		<ForgeContext.Provider
			value={{
				data,
				error,
				locale,
				refresh,
				open: (action, id, returnFocus, done) => {
					const next = {
						action,
						ids: typeof id === 'string' ? [id] : id,
						returnFocus: returnFocus ?? null,
						done,
					};
					// spec/reviews#before-pr: `Create PR` on changes no review before the PR covered starts that review instead of the dialog.
					if (action === 'pr' && task)
						void reviewBeforePR(task, locale).then((opens) => {
							if (opens && mounted.current) setModal(next);
						});
					else setModal(next);
				},
				hide: async (id) => {
					if (!task) return;
					const value = await window.brigadir.hidePullRequestSuggestion(task, id);
					if (mounted.current) {
						revision.current++;
						setData(value);
					}
				},
			}}>
			{children}
			{task && modal && (
				<ForgeDialog
					key={`${modal.action}/${modal.ids.join()}`}
					task={task}
					action={modal.action}
					scopeIds={modal.ids}
					returnFocus={modal.returnFocus ?? null}
					locale={locale}
					refresh={refresh}
					accept={(value) => {
						revision.current++;
						setData(value);
						setError('');
						modal.done?.(value);
					}}
					close={() => setModal(null)}
				/>
			)}
		</ForgeContext.Provider>
	);
}
/**
 * spec/notifications-slack-notes-and-schedules#toasts: GitHub state is a warning toast once per state, with Retry; the raw error never reaches the person. It
 * leaves when GitHub is ready again. Only GitHub's own failures raise it (gh, network, auth: the snapshot's `auth` and `error`); a read that failed
 * locally is a read issue (spec/architecture-and-platform#read-issues), not this toast.
 */
const FORGE_TEXTS = [
	'Install GitHub CLI (gh) to create pull requests.',
	'Sign in with gh auth login to use GitHub.',
	'GitHub status could not be read.',
] as const;
export function forgeToastText(
	data: Pick<ForgeSnapshot, 'auth' | 'error'> | null | undefined
): (typeof FORGE_TEXTS)[number] | null {
	if (!data) return null;
	if (data.error) return FORGE_TEXTS[2];
	if (data.auth === 'missing') return FORGE_TEXTS[0];
	if (data.auth === 'login') return FORGE_TEXTS[1];
	return data.auth !== 'ready' ? FORGE_TEXTS[2] : null;
}
export function ForgeToast() {
	const context = useForge(),
		data = context?.data,
		locale = context?.locale,
		refresh = useRef(context?.refresh);
	refresh.current = context?.refresh;
	const message = !context ? null : forgeToastText(data);
	useEffect(() => {
		if (!locale) return;
		for (const text of FORGE_TEXTS) if (text !== message) resolveToast(t(locale, text));
		if (message)
			toastWarning(t(locale, message), {
				action: {
					label: t(locale, 'Retry'),
					run: () => {
						void refresh.current?.(true, true);
					},
				},
			});
	}, [message, locale]);
	return null;
}
function checkState(item: ForgeScope) {
	if (item.pr?.state === 'MERGED') return 'merged';
	if (item.pr?.state === 'CLOSED') return 'closed';
	if (item.checksError) return 'unknown';
	if (
		item.details?.mergeable === 'CONFLICTING' ||
		item.details?.checks.some((check) => check.bucket === 'fail' || check.bucket === 'cancel')
	)
		return 'fail';
	if (item.details?.checks.some((check) => check.bucket === 'pending')) return 'pending';
	return item.details?.checks.length ? 'pass' : 'none';
}
export function ScopeForgeActions({
	scopeId,
	scopeName,
}: {
	scopeId?: string;
	scopeName?: string;
}) {
	const context = useForge();
	if (!context) return null;
	const { data, locale, open } = context,
		item = data?.scopes.find((item) =>
			scopeId ? item.scope.id === scopeId : item.scope.name === scopeName
		);
	if (!item) return null;
	const state = checkState(item),
		blockers = [
			...item.blockers,
			...(data?.auth !== 'ready' ? [t(locale, 'GitHub is unavailable')] : []),
		],
		reason = blockers.length
			? blockers.map((value) => t(locale, value as Parameters<typeof t>[1]) || value).join('\n')
			: item.git.warnings.length
				? `${t(locale, 'Submodule commits must be available upstream before merging:')} ${item.git.warnings.join(', ')}`
				: '';
	return (
		<div className={styles.scopeActions} data-size="s" data-forge-scope={item.scope.name}>
			{item.git.pushAhead > 0 && (
				<Button
					title={t(locale, 'Push commits')}
					aria-label={`${t(locale, 'Push commits')} · ${item.scope.name}`}
					onClick={() => open('push', item.scope.id)}>
					↑{item.git.pushAhead}
				</Button>
			)}
			{/* spec/sidebar#repos: the badge is for an open PR only; a merged or closed one lives in the repo's PR counter and the PR panel. */}
			{item.pr?.state === 'OPEN' && (
				<Button
					appearance="primary"
					className={styles.badge}
					data-state={state}
					title={`${item.pr.title} · ${item.pr.state}`}
					aria-label={`PR #${item.pr.number} · ${t(locale, 'Checks')}`}
					onClick={() => open('checks', item.scope.id)}>
					<Glyph name="pr-branch" size={11} />#{item.pr.number}
					{state === 'pending' ? (
						<Glyph name="check-pending" size={11} />
					) : state === 'pass' ? (
						<Glyph name="badge-pass" size={11} />
					) : state === 'fail' ? (
						<Glyph name="badge-fail" size={11} />
					) : state === 'unknown' ? (
						<span>?</span>
					) : null}
				</Button>
			)}
			{item.pr?.state !== 'OPEN' && (
				<span title={reason}>
					<Button
						variant="ghost"
						title={reason || undefined}
						disabled={repoBlockers(blockers).length > 0}
						onClick={() => open('pr', item.scope.id)}>
						<Glyph name="pr-branch" size={11} />
						{t(locale, 'Create PR')}
					</Button>
				</span>
			)}
		</div>
	);
}
/** Sidebar row and its menu read the same forge snapshot as the diff header (spec/sidebar#layout). */
export function useScopeForge(scopeId: string) {
	const context = useForge();
	if (!context) return null;
	const { data, locale, open } = context,
		item = data?.scopes.find((entry) => entry.scope.id === scopeId);
	if (!item) return null;
	const blockers = [
		...item.blockers,
		...(data?.auth !== 'ready' ? [t(locale, 'GitHub is unavailable')] : []),
	];
	const reason = blockers.length
		? blockers.map((value) => t(locale, value as Parameters<typeof t>[1]) || value).join('\n')
		: item.git.warnings.length
			? `${t(locale, 'Submodule commits must be available upstream before merging:')} ${item.git.warnings.join(', ')}`
			: '';
	return {
		push: item.git.pushAhead,
		/** spec/git#push: every repo of the task with commits to push. */
		pushAll: (data?.scopes ?? [])
			.filter((entry) => entry.git.pushAhead > 0)
			.map((entry) => entry.scope.id),
		pr: item.pr,
		state: checkState(item),
		// spec/pull-requests-and-ci#from-into: a branch's own reason does not shut the dialog — its pickers choose another pair.
		blocked: repoBlockers(blockers).length > 0,
		reason,
		open: (action: Action, returnFocus?: HTMLElement | null) =>
			open(action, item.scope.id, returnFocus),
		openPushAll: (ids: string[], returnFocus?: HTMLElement | null) =>
			open('push', ids, returnFocus),
	};
}
function PushList({ steps, locale }: { steps: PushStep[]; locale: Locale }) {
	return (
		<div className={styles.commits} tabIndex={0} aria-label={t(locale, 'Commits to push')}>
			{steps.map((step) => (
				<section key={step.scopeId}>
					<div className={styles.pushHeading}>
						<strong>{step.name}</strong>
						<span>
							{step.published ? t(locale, 'Update branch') : t(locale, 'First push')} · ↑
							{step.count}
						</span>
					</div>
					<p className={styles.branch} title={step.remote}>
						{step.branch} → origin
					</p>
					{step.commits.map((commit) => (
						<div className={styles.commit} key={commit.sha}>
							<code>{commit.sha.slice(0, 7)}</code>
							<span title={commit.subject}>{commit.subject}</span>
						</div>
					))}
					{step.count > step.commits.length && (
						<p>{t(locale, 'Showing the most recent 100 commits.')}</p>
					)}
				</section>
			))}
		</div>
	);
}
function ForgeDialog({
	task,
	action,
	scopeIds,
	locale,
	refresh,
	accept,
	close,
	returnFocus,
}: {
	task: AgentTask;
	action: Action;
	/** One repo for a PR and its checks; a push may take several. */ scopeIds: string[];
	locale: Locale;
	refresh: Context['refresh'];
	accept(value: ForgeSnapshot): void;
	close(): void;
	returnFocus: HTMLElement | null;
}) {
	const scopeId = scopeIds[0]!;
	// spec/pull-requests-and-ci#new-pr-dialog: the control that opened it — Checks stands by it, and focus goes back there.
	const anchor = useRef<HTMLElement | null>(
			returnFocus?.isConnected ? returnFocus : (document.activeElement as HTMLElement | null)
		),
		active = useRef(true),
		draftRef = useRef<string | null>(null),
		[push, setPush] = useState<PushDraft | null>(null),
		/** Repos of this push that went out before one failed. */
		[pushed, setPushed] = useState<string[]>([]),
		[pr, setPR] = useState<PullRequestDraft | null>(null),
		[scope, setScope] = useState<ForgeScope | null>(null),
		[loading, setLoading] = useState(true),
		[busy, setBusy] = useState(false),
		[error, setError] = useState(''),
		[generating, setGenerating] = useState(false),
		[generationError, setGenerationError] = useState(false),
		[title, setTitle] = useState(''),
		[body, setBody] = useState(''),
		[branch, setBranch] = useState(''),
		// spec/pull-requests-and-ci#from-into: the `From → Into` pair and the check main made of it.
		[head, setHead] = useState(''),
		[base, setBase] = useState(''),
		[pair, setPair] = useState<PullRequestPair | null>(null),
		[pairError, setPairError] = useState(''),
		pairSeq = useRef(0),
		[expanded, setExpanded] = useState(false),
		editRevision = useRef(0);
	async function readChecks() {
		setLoading(true);
		setError('');
		const value = await refresh(true, true);
		if (active.current) {
			const item = value?.scopes.find((item) => item.scope.id === scopeId);
			setScope(item ?? null);
			setError(item?.checksError ?? (!item ? t(locale, 'GitHub status could not be read.') : ''));
			setLoading(false);
		}
	}
	useEffect(() => {
		active.current = true;
		void (async () => {
			try {
				if (action === 'checks') {
					await readChecks();
					return;
				}
				if (action === 'push' || action === 'pr') {
					const draft =
						action === 'push'
							? await window.brigadir.preparePush(task, scopeIds)
							: await window.brigadir.preparePullRequest(task, scopeId);
					if (!active.current) {
						await window.brigadir.discardForgeDraft(task, draft.id).catch(() => {});
						return;
					}
					draftRef.current = draft.id;
					if ('title' in draft) {
						setPR(draft);
						setTitle(draft.title);
						setBody(draft.body);
						setBranch(draft.branch);
						setHead(draft.branch);
						setBase(draft.base);
					} else setPush(draft);
				}
			} catch (error) {
				if (active.current) setError(failure(error));
			} finally {
				if (active.current) setLoading(false);
			}
		})();
		return () => {
			active.current = false;
			if (draftRef.current)
				void window.brigadir.discardForgeDraft(task, draftRef.current).catch(() => {});
			const previous = anchor.current;
			requestAnimationFrame(() => {
				if (
					document.activeElement === document.body &&
					previous?.isConnected &&
					!previous.matches(':disabled')
				)
					previous.focus({ preventScroll: true });
			});
		};
	}, []);
	// spec/pull-requests-and-ci#from-into: each pair is checked by main; until the person edits the text, it follows `From`.
	useEffect(() => {
		if (!pr || !head || !base) return;
		const seq = ++pairSeq.current;
		setPair(null);
		setPairError('');
		window.brigadir.checkPullRequest(task, pr.id, { head, base }).then(
			(value) => {
				if (!active.current || seq !== pairSeq.current) return;
				setPair(value);
				if (editRevision.current === 0) {
					setTitle(value.title);
					setBody(value.body);
				}
			},
			(error) => {
				if (active.current && seq === pairSeq.current) setPairError(failure(error));
			}
		);
	}, [pr?.id, head, base]);
	const dismiss = () => {
		if (!busy) close();
	};
	async function submit(web = false) {
		if (busy) return;
		setBusy(true);
		setError('');
		try {
			let result: ForgeSnapshot;
			if (action === 'push' && push) result = await window.brigadir.pushChanges(task, push.id);
			else if (action === 'pr' && pr)
				result = await window.brigadir.createPullRequest(task, pr.id, {
					title,
					body,
					branch,
					head,
					base,
					web,
				});
			else return;
			draftRef.current = null;
			if (active.current) {
				accept(result);
				close();
			}
		} catch (error) {
			if (active.current) setError(failure(error));
			if (push && push.steps.length > 1) await pushRest(push);
		} finally {
			if (active.current) setBusy(false);
		}
	}
	/** spec/git#push: after a failure the list keeps what has not gone out; the repos that did are named above it. */
	async function pushRest(before: PushDraft) {
		const rest = await window.brigadir.preparePush(task, scopeIds).catch(() => null);
		if (!rest) return;
		if (!active.current) {
			await window.brigadir.discardForgeDraft(task, rest.id).catch(() => {});
			return;
		}
		void window.brigadir.discardForgeDraft(task, before.id).catch(() => {});
		draftRef.current = rest.id;
		setPush(rest);
		setPushed((value) => [
			...value,
			...before.steps
				.filter((step) => !rest.steps.some((item) => item.scopeId === step.scopeId))
				.map((step) => step.name),
		]);
	}
	const helper = useHelperRun('prText');
	async function generate() {
		if (!pr) return;
		setGenerating(true);
		setGenerationError(false);
		const revision = editRevision.current;
		try {
			const result = await window.brigadir.generatePullRequest(task, pr.id, helper.run);
			if (active.current && editRevision.current === revision) {
				setTitle(result.title);
				setBody(result.body);
			}
		} catch {
			if (active.current) setGenerationError(true);
		} finally {
			if (active.current) setGenerating(false);
		}
	}
	const pullRequests = useWorkspace((state) => state.appearance.modules.pullRequests);
	const heading = t(
			locale,
			action === 'push' ? 'Push commits' : action === 'pr' ? 'New pull request' : 'Checks'
		),
		checks = scope?.details?.checks ?? [],
		own = !!pr && !!head && head === pr.branch,
		branchSearch = {
			placeholder: t(locale, 'Search branches'),
			empty: t(locale, 'No branches match'),
			clear: t(locale, 'Clear the field'),
		},
		steps = pair ? pair.steps : own ? (pr?.steps ?? []) : [],
		// spec/pull-requests-and-ci#from-into: Create PR takes the pair main checked last — no reason, the same `From` and `Into`.
		paired =
			!!pair &&
			pair.head === head &&
			pair.base === base &&
			!pair.reason &&
			(!own || validBranch(branch)),
		counts = checks.reduce(
			(sum, check) => ({ ...sum, [check.bucket]: (sum[check.bucket] ?? 0) + 1 }),
			{} as Partial<Record<PRCheck['bucket'], number>>
		);
	const content = (
			<div className={`${styles.content} ${action === 'checks' ? styles.checksContent : ''}`}>
				{loading && <SkeletonRows count={4} height={34} />}
				{error && (
					<p className={styles.error} role="alert">
						{error}
					</p>
				)}
				{action === 'push' && push && (
					<>
						{pushed.length > 0 && (
							<p>{t(locale, 'Already pushed: {repos}.').replace('{repos}', pushed.join(', '))}</p>
						)}
						<PushList steps={push.steps} locale={locale} />
						{push.prs.length > 0 && (
							<p>
								{t(locale, 'This push updates PR')}{' '}
								{push.prs
									.map((item) =>
										push.steps.length > 1 ? `#${item.number} (${item.name})` : `#${item.number}`
									)
									.join(', ')}
								.
							</p>
						)}
					</>
				)}
				{action === 'pr' && pr && (
					<>
						<p className={styles.branch}>
							<Glyph name="pr-branch" size={11} />
							{pr.name}
						</p>
						{/* spec/pull-requests-and-ci#from-into: `From → Into` — the sheet's branch list (spec/git#main-tree-branches, rule 17), a row of M as the fields. */}
						<div className={styles.pair} data-size="m" data-pr-pair>
							<div className={styles.end}>
								<span className={styles.endLabel}>{t(locale, 'From')}</span>
								<Popup
									label={t(locale, 'From')}
									disabled={busy}
									value={head}
									displayValue={head ? <BranchName name={head} /> : t(locale, 'Detached HEAD')}
									search={branchSearch}
									groups={{
										local: { label: t(locale, 'Local branches') },
										remote: { label: t(locale, 'Remote branches') },
									}}
									menuWidth={300}
									options={[
										...(pr.createsBranch
											? [
													{
														value: pr.branch,
														label: pr.branch,
														branch: true,
														group: 'local',
														tail: t(locale, 'New branch'),
													},
												]
											: []),
										...pr.heads.map((entry) => {
											const tail = entry.worktree ? 'worktree' : branchTail(locale, entry);
											return {
												value: entry.name,
												label: entry.name,
												branch: true,
												group: entry.remote ? 'remote' : 'local',
												...(tail ? { tail } : {}),
											};
										}),
									]}
									onChange={setHead}
								/>
							</div>
							<span className={styles.arrow} aria-hidden>
								→
							</span>
							<div className={styles.end}>
								<span className={styles.endLabel}>{t(locale, 'Into')}</span>
								<Popup
									label={t(locale, 'Into')}
									disabled={busy}
									align="end"
									value={base}
									displayValue={base ? <BranchName name={base} /> : '—'}
									search={branchSearch}
									menuWidth={300}
									options={pr.bases.map((name) => ({ value: name, label: name, branch: true }))}
									onChange={setBase}
								/>
							</div>
						</div>
						{own && pr.createsBranch && (
							<p>{t(locale, 'A branch will be created automatically.')}</p>
						)}
						{(pairError || !head || pair?.reason) && (
							<p className={styles.warning} data-pr-pair-reason>
								{(pairError && (t(locale, pairError as Parameters<typeof t>[1]) || pairError)) ||
									(!head
										? t(locale, 'Detached HEAD')
										: `${t(locale, pair!.reason as Parameters<typeof t>[1]) || pair!.reason}${pair!.open ? ` · #${pair!.open}` : ''}`)}
							</p>
						)}
						{pair && !pair.reason && (
							<p className={styles.ahead} data-pr-pair-ahead>
								{commitsAhead(locale, pair.ahead, pair.base)}
							</p>
						)}
						{own && pr.hasUncommittedChanges && (
							<p className={styles.warning}>
								{t(locale, 'Uncommitted changes stay local and are not included in this PR.')}
							</p>
						)}
						{/* spec/reviews#before-pr: whether the agents reviewed these changes; Create PR stays available. */}
						<ReviewReminder task={task} locale={locale} onLeave={close} />
						{own && pr.canRename && (
							<label className={styles.field}>
								{t(locale, 'Branch')}
								<TextInput
									value={branch}
									disabled={busy}
									onChange={(event) => setBranch(event.target.value)}
								/>
							</label>
						)}
						<label className={styles.field}>
							{t(locale, 'Title')}
							<TextInput
								value={title}
								disabled={busy}
								onChange={(event) => {
									editRevision.current++;
									setTitle(event.target.value);
								}}
							/>
						</label>
						<div className={styles.field}>
							{/* spec/pull-requests-and-ci#ci-segment: the label and Generate are a row of S — Generate is 24. */}
							<div className={styles.descriptionHeading} data-size="s">
								<label htmlFor="pr-description">{t(locale, 'Description')}</label>
								{/* spec/appearance#evolution-redesign: `Generate | ✳ Haiku 4.5 ▾` — the Helper agent, another one for this run in place. */}
								<HelperSplit
									locale={locale}
									state={helper}
									disabled={busy || generating}
									title={t(locale, 'Generate the title and description')}
									label={t(
										locale,
										generating ? 'Generating' : generationError ? 'Generate again' : 'Generate'
									)}
									onClick={() => {
										void generate();
									}}
								/>
							</div>
							<TextArea
								id="pr-description"
								className={styles.description}
								value={body}
								disabled={busy}
								onChange={(event) => {
									editRevision.current++;
									setBody(event.target.value);
								}}
							/>
						</div>
						{generationError && (
							<p className={styles.warning}>
								{t(
									locale,
									'The description could not be generated. You can edit it and create the PR.'
								)}
							</p>
						)}
						{own && pr.warnings.length > 0 && (
							<p className={styles.warning}>
								{t(locale, 'Submodule commits must be available upstream before merging:')}{' '}
								{pr.warnings.join(', ')}
							</p>
						)}
						{steps.some((step) => step.count > 0) && (
							<div>
								<Button
									variant="ghost"
									size="s"
									className={styles.disclosure}
									aria-expanded={expanded}
									onClick={() => setExpanded(!expanded)}>
									<span data-open={expanded}>
										<Glyph name="commit-disclosure" size={9} />
									</span>
									{t(locale, 'Commits to push')}
								</Button>
								<div
									className={styles.reveal}
									data-open={expanded}
									inert={!expanded}
									aria-hidden={!expanded}>
									<div>
										<PushList
											steps={steps.map((step) =>
												own && step.scopeId === pr.scopeId ? { ...step, branch } : step
											)}
											locale={locale}
										/>
									</div>
								</div>
							</div>
						)}
					</>
				)}
				{action === 'checks' && scope?.pr && (
					<>
						<div className={styles.prSummary}>
							<strong>{scope.pr.title}</strong>
							<span>
								{t(
									locale,
									scope.pr.state === 'MERGED'
										? 'Merged'
										: scope.pr.state === 'CLOSED'
											? 'Closed'
											: 'Open'
								)}
							</span>
							<p className={styles.branch}>
								{scope.pr.head} → {scope.pr.base}
							</p>
						</div>
						{scope.details && (
							<>
								{checks.length > 0 && (
									<div className={styles.checkCounts}>
										{(['pass', 'fail', 'pending', 'skipping', 'cancel'] as const)
											.filter((bucket) => counts[bucket])
											.map((bucket) => (
												<span key={bucket}>
													{counts[bucket]}{' '}
													{t(
														locale,
														bucket === 'pass'
															? 'passed'
															: bucket === 'fail'
																? 'failed'
																: bucket === 'pending'
																	? 'pending'
																	: bucket === 'skipping'
																		? 'skipped'
																		: 'cancelled'
													)}
												</span>
											))}
									</div>
								)}
								{checks.length === 0 && <p>{t(locale, 'No checks')}</p>}
								{checks.length > 0 && (
									<div className={styles.checks}>
										{checks.map((check, index) => (
											<div
												className={styles.check}
												data-state={check.bucket}
												key={`${check.name}/${index}`}>
												<CIGlyph state={checkCIState(check.bucket)} />
												<span className={styles.checkName} title={check.name}>
													{check.name}
												</span>
												<small>
													{t(
														locale,
														check.bucket === 'pass'
															? 'passed'
															: check.bucket === 'fail'
																? 'failed'
																: check.bucket === 'pending'
																	? 'pending'
																	: check.bucket === 'skipping'
																		? 'skipped'
																		: 'cancelled'
													)}
												</small>
											</div>
										))}
									</div>
								)}
								{scope.details.mergeable === 'CONFLICTING' && (
									<p className={styles.warning}>
										{t(locale, 'This pull request has merge conflicts.')}
									</p>
								)}
							</>
						)}
					</>
				)}
			</div>
		),
		footer = (
			<>
				{action === 'checks' ? (
					<>
						<Button
							disabled={loading}
							onClick={() => {
								void readChecks();
							}}>
							{t(locale, 'Refresh')}
						</Button>
						<Button
							disabled={!scope?.pr}
							onClick={() => {
								void window.brigadir
									.openPullRequest(task, scopeId)
									.catch((error) => setError(failure(error)));
							}}>
							{t(locale, 'Open on GitHub')}
						</Button>
						{/* spec/pull-requests-and-ci#task-pr-badge: the PR opens in the task's PR panel, beside the code. */}
						{pullRequests && (
							<Button
								appearance="primary"
								disabled={!scope?.pr}
								onClick={() => {
									if (!scope?.pr) return;
									openTaskPR(task, { scopeId, number: scope.pr.number });
									close();
								}}>
								{t(locale, 'Open PR')}
							</Button>
						)}
					</>
				) : (
					<>
						{action === 'pr' && pr && (
							<Button
								disabled={busy || generating || !title.trim() || !paired}
								onClick={() => {
									void submit(true);
								}}>
								{t(locale, 'Open form in browser')}
							</Button>
						)}
						<span className={styles.space} />
						<Button disabled={busy} onClick={dismiss}>
							{t(locale, 'Cancel')}
						</Button>
						<Button
							appearance="primary"
							disabled={
								busy ||
								loading ||
								generating ||
								(action === 'pr' && (!pr || !title.trim() || !paired)) ||
								(action === 'push' && !push)
							}
							onClick={() => {
								void submit();
							}}>
							{action === 'pr' && <Glyph name="pr-branch" size={11} />}{' '}
							{t(
								locale,
								busy
									? 'Working (action)'
									: action === 'push'
										? push && push.steps.length > 1
											? 'Push all'
											: 'Push'
										: 'Create PR'
							)}
						</Button>
					</>
				)}
			</>
		);
	if (action === 'checks')
		return (
			<Popover
				open
				onClose={dismiss}
				anchor={anchor}
				label={heading}
				note={scope?.pr ? `#${scope.pr.number}` : undefined}
				locale={locale}
				width={400}
				side="bottom"
				align="end"
				data-forge-dialog={action}>
				{content}
				<div className={styles.popoverFooter} data-size="m">
					{footer}
				</div>
			</Popover>
		);
	return (
		<ModalDialog
			locale={locale}
			title={heading}
			width={action === 'push' ? 420 : 560}
			top={64}
			close={dismiss}
			footer={footer}
			data-forge-dialog={action}>
			{content}
		</ModalDialog>
	);
}
