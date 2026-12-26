import {
	isRecord,
	isWebURL,
	agentCommentSignature,
	checksState,
	type PullRequestSummary,
	type IssueSummary,
	type PullRequestDetail,
	type PRState,
	type PRReviewDecision,
	type PRReviewState,
	type PRReviewer,
	type PRChecksState,
	type PRMergeState,
	type PRThread,
	type PRFile,
	type PRFileChange,
	type PRCheckRun,
	type PRCheckState,
	type PRMergeMethod,
	type PRAwaitingRun,
} from '@brigadir/core';

/** spec/pull-requests-and-ci#reading-and-refresh: GitHub is read only through `gh api graphql`; one query for a repo's list, one for a PR. */
const summaryFields = `number title url state isDraft author{login __typename} headRefName headRefOid isCrossRepository baseRefName createdAt updatedAt closedAt mergedAt reviewDecision mergeable mergeStateStatus totalCommentsCount additions deletions
 reviewRequests(first:20){nodes{requestedReviewer{... on User{login}}}}
 latestReviews(first:100){nodes{author{login} state submittedAt body commit{oid}}}
 commits(last:1){nodes{commit{statusCheckRollup{state}}}}`;
/**
 * spec/pull-requests-and-ci#reading-and-refresh: only open PRs carry their recent comments (the bots' triggers read open PRs only). Each thread is a
 * connection per PR, and GitHub charges for every one of them.
 */
const recentFields = ` recent:comments(last:20){nodes{id createdAt body author{login __typename}}}
 recentThreads:reviewThreads(last:10){nodes{comments(last:5){nodes{id createdAt body author{login __typename}}}}}`;
/** spec/pull-requests-and-ci#github-limit: every query asks what it cost and what is left. */
const rateFields = 'rateLimit{cost remaining resetAt}';
export const listQuery = `query($owner:String!,$name:String!){viewer{login} ${rateFields}
 repository(owner:$owner,name:$name){
  open:pullRequests(states:OPEN,first:100,orderBy:{field:UPDATED_AT,direction:DESC}){pageInfo{hasNextPage} nodes{${summaryFields}
${recentFields}}}
  closed:pullRequests(states:[CLOSED,MERGED],first:30,orderBy:{field:UPDATED_AT,direction:DESC}){ nodes{${summaryFields}}}}}`;
export const detailQuery = `query($owner:String!,$name:String!,$number:Int!){viewer{login} ${rateFields}
 repository(owner:$owner,name:$name){viewerPermission mergeCommitAllowed squashMergeAllowed rebaseMergeAllowed viewerDefaultMergeMethod
  pullRequest(number:$number){${summaryFields}
${recentFields} id body createdAt headRefOid baseRefOid mergeCommit{oid} mergeStateStatus mergeable maintainerCanModify
   baseRef{branchProtectionRule{requiredApprovingReviewCount}}
   reviewThreads(first:100){nodes{id path line startLine diffSide isResolved isOutdated comments(first:50){nodes{id databaseId author{login} body createdAt url diffHunk}}}}
   comments(first:100){nodes{id author{login} body createdAt url}}
   reviews(first:100){nodes{id author{login} state body submittedAt}}
   files(first:100){nodes{path additions deletions changeType viewerViewedState}}
   allCommits:commits(first:100){nodes{commit{oid messageHeadline authoredDate author{name user{login}}}}}
   lastCommit:commits(last:1){nodes{commit{statusCheckRollup{contexts(first:100){nodes{__typename
    ... on CheckRun{name status conclusion detailsUrl startedAt completedAt checkSuite{workflowRun{workflow{name}}}}
    ... on StatusContext{context state targetUrl}}}}
    checkSuites(first:50){nodes{conclusion app{slug} workflowRun{databaseId workflow{name}}}}}}}}}}`;

class Invalid extends Error {}
const str = (value: unknown, max = 100_000): string => {
	if (typeof value !== 'string' || value.length > max) throw new Invalid('text');
	return value;
};
const optStr = (value: unknown, max = 100_000): string | null =>
	value === null || value === undefined ? null : str(value, max);
const int = (value: unknown): number => {
	if (!Number.isSafeInteger(value) || Number(value) < 0) throw new Invalid('number');
	return Number(value);
};
const nodes = (value: unknown): unknown[] =>
	isRecord(value) && Array.isArray(value.nodes) ? value.nodes : [];
const login = (value: unknown) =>
	isRecord(value) && typeof value.login === 'string' ? value.login : 'ghost';
const url = (value: unknown) => {
	if (!isWebURL(value)) throw new Invalid('url');
	return value;
};
const reviewStates = ['APPROVED', 'CHANGES_REQUESTED', 'COMMENTED', 'PENDING', 'DISMISSED'];
function rollup(value: unknown): PRChecksState {
	const state = isRecord(value) ? value.state : null;
	return state === 'SUCCESS'
		? 'pass'
		: state === 'FAILURE' || state === 'ERROR'
			? 'fail'
			: state === 'PENDING' || state === 'EXPECTED'
				? 'pending'
				: 'none';
}
/** spec/sidebar#pr-line: a conflict wins; then what blocks the merge; `unknown` while GitHub is still computing it. */
function mergeState(value: Record<string, unknown>): PRMergeState {
	const status = value.mergeStateStatus;
	if (value.mergeable === 'CONFLICTING' || status === 'DIRTY') return 'conflict';
	if (status === 'BEHIND') return 'behind';
	if (status === 'BLOCKED') return 'blocked';
	if (status === 'CLEAN' || status === 'HAS_HOOKS' || status === 'UNSTABLE') return 'clean';
	return 'unknown';
}
export function summary(value: unknown, viewer: string): PullRequestSummary {
	if (!isRecord(value)) throw new Invalid('pull request');
	const raw = str(value.state),
		state: PRState =
			raw === 'MERGED'
				? 'MERGED'
				: raw === 'CLOSED'
					? 'CLOSED'
					: value.isDraft === true
						? 'DRAFT'
						: 'OPEN',
		author = login(value.author);
	const requested = nodes(value.reviewRequests)
		.map((node) =>
			isRecord(node) &&
			isRecord(node.requestedReviewer) &&
			typeof node.requestedReviewer.login === 'string'
				? node.requestedReviewer.login
				: null
		)
		.filter((name): name is string => name !== null);
	const opinions = nodes(value.latestReviews).filter(isRecord);
	const own = opinions.find((x) => login(x.author) === viewer);
	const changes = opinions.filter((x) => x.state === 'CHANGES_REQUESTED');
	const reviewers: PRReviewer[] = [
		...requested.map((name) => ({ login: name, state: 'REQUESTED' as const })),
		...nodes(value.latestReviews).flatMap((node) =>
			isRecord(node) &&
			reviewStates.includes(String(node.state)) &&
			!requested.includes(login(node.author))
				? [{ login: login(node.author), state: node.state as PRReviewState }]
				: []
		),
	];
	const decision =
		value.reviewDecision === 'APPROVED' ||
		value.reviewDecision === 'CHANGES_REQUESTED' ||
		value.reviewDecision === 'REVIEW_REQUIRED'
			? (value.reviewDecision as PRReviewDecision)
			: null;
	const commit = nodes(value.commits)[0],
		status = isRecord(commit) && isRecord(commit.commit) ? commit.commit.statusCheckRollup : null;
	const recentComments = [
		...nodes(value.recent),
		...nodes(value.recentThreads).flatMap((thread) =>
			isRecord(thread) ? nodes(thread.comments) : []
		),
	]
		.flatMap((comment) => {
			if (
				!isRecord(comment) ||
				typeof comment.id !== 'string' ||
				typeof comment.createdAt !== 'string'
			)
				return [];
			const author = login(comment.author);
			return [
				{
					id: comment.id,
					at: comment.createdAt,
					fromTask:
						author === viewer &&
						typeof comment.body === 'string' &&
						comment.body.trimEnd().endsWith(agentCommentSignature),
					bot:
						(isRecord(comment.author) && comment.author.__typename === 'Bot') ||
						/\[bot\]$/i.test(author),
				},
			];
		})
		.sort((a, b) => a.at.localeCompare(b.at));
	return {
		...(value.recent ? { recentComments } : {}),
		...(isRecord(value.author) && value.author.__typename === 'Bot' ? { botAuthor: true } : {}),
		number: int(value.number),
		title: str(value.title, 2000),
		url: url(value.url),
		state,
		author,
		mine: author === viewer,
		waiting: author !== viewer && requested.includes(viewer),
		head: str(value.headRefName, 512),
		...(value.isCrossRepository === true ? { fork: true } : {}),
		base: str(value.baseRefName, 512),
		updatedAt: str(value.updatedAt, 64),
		...(typeof value.createdAt === 'string' && value.createdAt.length <= 64
			? { createdAt: value.createdAt }
			: {}),
		closedAt: optStr(value.mergedAt ?? value.closedAt, 64),
		reviewDecision: decision,
		...(changes.some((x) => login(x.author) === viewer) ? { ownChanges: true } : {}),
		...(changes.some((x) => login(x.author) !== viewer) ? { otherChanges: true } : {}),
		...(own &&
		['APPROVED', 'CHANGES_REQUESTED', 'COMMENTED'].includes(String(own.state)) &&
		typeof own.submittedAt === 'string' &&
		(own.state !== 'COMMENTED' || (typeof own.body === 'string' && !!own.body.trim())) &&
		!(typeof own.body === 'string' && own.body.trimEnd().endsWith(agentCommentSignature))
			? {
					viewerVerdict: own.submittedAt,
					...(isRecord(own.commit) && typeof own.commit.oid === 'string'
						? { viewerVerdictHead: own.commit.oid }
						: {}),
				}
			: {}),
		reviewers,
		comments: int(value.totalCommentsCount ?? 0),
		checks: rollup(status),
		merge: mergeState(value),
		additions: int(value.additions ?? 0),
		deletions: int(value.deletions ?? 0),
		...(typeof value.headRefOid === 'string' && /^[0-9a-f]{7,64}$/.test(value.headRefOid)
			? { headSha: value.headRefOid }
			: {}),
	};
}
function data(value: unknown) {
	if (!isRecord(value) || !isRecord(value.data)) throw new Invalid('response');
	return value.data;
}
export function parseList(value: unknown): {
	viewer: string;
	prs: PullRequestSummary[];
	partial?: boolean;
} {
	const root = data(value),
		viewer = login(root.viewer),
		repository = root.repository;
	if (!isRecord(repository)) throw new Invalid('repository');
	return {
		viewer,
		...(isRecord(repository.open) &&
		isRecord(repository.open.pageInfo) &&
		repository.open.pageInfo.hasNextPage === true
			? { partial: true }
			: {}),
		prs: [...nodes(repository.open), ...nodes(repository.closed)].map((node) =>
			summary(node, viewer)
		),
	};
}
/** spec/bots#issue-events: the open issues changed last, with the labels they have and when each was added. */
export const issuesQuery = `query($owner:String!,$name:String!){${rateFields}
 repository(owner:$owner,name:$name){issues(states:OPEN,first:50,orderBy:{field:UPDATED_AT,direction:DESC}){nodes{
  number title url createdAt body author{login __typename} labels(first:20){nodes{name}}
  timelineItems(last:20,itemTypes:LABELED_EVENT){nodes{... on LabeledEvent{createdAt label{name}}}}}}}}`;
/** The agent gets the start of a long issue; the whole of it is on GitHub. */
const issueText = 8000;
export function parseIssues(value: unknown): IssueSummary[] {
	const { repository } = data(value);
	if (!isRecord(repository)) throw new Invalid('repository');
	return nodes(repository.issues).map((node) => {
		if (!isRecord(node)) throw new Invalid('issue');
		const labels = nodes(node.labels).map((label) => str(isRecord(label) ? label.name : null, 400));
		const added = new Map<string, string>();
		for (const event of nodes(node.timelineItems))
			if (isRecord(event) && isRecord(event.label) && labels.includes(String(event.label.name)))
				added.set(str(event.label.name, 400), str(event.createdAt, 40));
		return {
			number: int(node.number),
			title: str(node.title, 2000),
			url: url(node.url),
			author: login(node.author),
			...(isRecord(node.author) && node.author.__typename === 'Bot' ? { botAuthor: true } : {}),
			createdAt: str(node.createdAt, 40),
			text: (optStr(node.body, 1_000_000) ?? '').slice(0, issueText),
			labels,
			labeled: [...added].map(([name, at]) => ({ name, at })),
		};
	});
}
const changes: PRFileChange[] = ['ADDED', 'DELETED', 'MODIFIED', 'RENAMED', 'COPIED', 'CHANGED'];
function check(node: unknown): PRCheckRun | null {
	if (!isRecord(node)) return null;
	if (node.__typename === 'StatusContext') {
		const state =
			node.state === 'SUCCESS'
				? 'pass'
				: node.state === 'FAILURE' || node.state === 'ERROR'
					? 'fail'
					: 'pending';
		return {
			name: str(node.context, 2000),
			workflow: null,
			state,
			link: isWebURL(node.targetUrl) ? node.targetUrl : '',
			seconds: null,
		};
	}
	if (node.__typename !== 'CheckRun') return null;
	const conclusion = node.conclusion,
		state: PRCheckState =
			node.status !== 'COMPLETED'
				? 'pending'
				: conclusion === 'SUCCESS' || conclusion === 'NEUTRAL'
					? 'pass'
					: conclusion === 'SKIPPED'
						? 'skipping'
						: conclusion === 'CANCELLED'
							? 'cancel'
							: 'fail';
	const run =
		isRecord(node.checkSuite) &&
		isRecord(node.checkSuite.workflowRun) &&
		isRecord(node.checkSuite.workflowRun.workflow)
			? node.checkSuite.workflowRun.workflow.name
			: null;
	const started = typeof node.startedAt === 'string' ? Date.parse(node.startedAt) : NaN,
		completed = typeof node.completedAt === 'string' ? Date.parse(node.completedAt) : NaN;
	return {
		name: str(node.name, 2000),
		workflow: typeof run === 'string' ? run : null,
		state,
		link: isWebURL(node.detailsUrl) ? node.detailsUrl : '',
		seconds:
			Number.isFinite(started) && Number.isFinite(completed)
				? Math.max(0, Math.round((completed - started) / 1000))
				: null,
	};
}
export function parseDetail(value: unknown): PullRequestDetail {
	const root = data(value),
		viewer = login(root.viewer),
		repository = root.repository;
	if (!isRecord(repository) || !isRecord(repository.pullRequest)) throw new Invalid('pull request');
	const pr = repository.pullRequest,
		base = summary(pr, viewer),
		write = ['ADMIN', 'MAINTAIN', 'WRITE'].includes(String(repository.viewerPermission));
	const methods: PRMergeMethod[] = [
		...(repository.squashMergeAllowed === true ? ['squash' as const] : []),
		...(repository.mergeCommitAllowed === true ? ['merge' as const] : []),
		...(repository.rebaseMergeAllowed === true ? ['rebase' as const] : []),
	];
	const preferred = String(repository.viewerDefaultMergeMethod).toLowerCase(),
		defaultMergeMethod = (
			methods.includes(preferred as PRMergeMethod) ? preferred : (methods[0] ?? 'merge')
		) as PRMergeMethod;
	const threads: PRThread[] = nodes(pr.reviewThreads)
		.filter(isRecord)
		.map((node) => ({
			id: str(node.id, 200),
			path: str(node.path, 4096),
			line: node.line === null ? null : int(node.line),
			startLine:
				node.startLine === null || node.startLine === undefined ? null : int(node.startLine),
			side: node.diffSide === 'LEFT' ? 'LEFT' : 'RIGHT',
			resolved: node.isResolved === true,
			outdated: node.isOutdated === true,
			comments: nodes(node.comments)
				.filter(isRecord)
				.map((comment) => ({
					id: str(comment.id, 200),
					databaseId: int(comment.databaseId),
					author: login(comment.author),
					body: str(comment.body),
					createdAt: str(comment.createdAt, 64),
					url: url(comment.url),
				})),
			hunk: (() => {
				const first = nodes(node.comments)[0];
				return isRecord(first) && typeof first.diffHunk === 'string'
					? first.diffHunk.slice(-4000)
					: null;
			})(),
		}));
	const files: PRFile[] = nodes(pr.files)
		.filter(isRecord)
		.map((node) => ({
			path: str(node.path, 4096),
			additions: int(node.additions),
			deletions: int(node.deletions),
			change: (changes.includes(node.changeType as PRFileChange)
				? node.changeType
				: 'MODIFIED') as PRFileChange,
			viewed: node.viewerViewedState === 'VIEWED',
		}));
	const last = nodes(pr.lastCommit)[0],
		contexts =
			isRecord(last) && isRecord(last.commit) && isRecord(last.commit.statusCheckRollup)
				? nodes(last.commit.statusCheckRollup.contexts)
				: [];
	const checks = contexts.map(check).filter((item): item is PRCheckRun => item !== null);
	// spec/pull-requests-and-ci#approve-workflows: a GitHub Actions run that waits for approval is a check suite finished as ACTION_REQUIRED, with no check runs.
	const awaitingRuns: PRAwaitingRun[] = (
		isRecord(last) && isRecord(last.commit) ? nodes(last.commit.checkSuites) : []
	).flatMap((node) => {
		if (
			!isRecord(node) ||
			node.conclusion !== 'ACTION_REQUIRED' ||
			!isRecord(node.app) ||
			node.app.slug !== 'github-actions' ||
			!isRecord(node.workflowRun) ||
			!Number.isSafeInteger(node.workflowRun.databaseId) ||
			Number(node.workflowRun.databaseId) <= 0
		)
			return [];
		const workflow = isRecord(node.workflowRun.workflow) ? node.workflowRun.workflow.name : null;
		return [
			{
				id: Number(node.workflowRun.databaseId),
				workflow: typeof workflow === 'string' ? workflow.slice(0, 2000) : null,
			},
		];
	});
	const protection =
		isRecord(pr.baseRef) &&
		isRecord(pr.baseRef.branchProtectionRule) &&
		Number.isSafeInteger(pr.baseRef.branchProtectionRule.requiredApprovingReviewCount)
			? Number(pr.baseRef.branchProtectionRule.requiredApprovingReviewCount)
			: null;
	return {
		id: str(pr.id ?? '', 200),
		summary: { ...base, checks: checks.length ? checksState(checks) : base.checks },
		body: str(pr.body ?? ''),
		createdAt: str(pr.createdAt, 64),
		headSha: str(pr.headRefOid, 64),
		mergeSha:
			isRecord(pr.mergeCommit) &&
			typeof pr.mergeCommit.oid === 'string' &&
			/^[0-9a-f]{40,64}$/.test(pr.mergeCommit.oid)
				? pr.mergeCommit.oid
				: null,
		baseSha:
			typeof pr.baseRefOid === 'string' && /^[0-9a-f]{40,64}$/.test(pr.baseRefOid)
				? pr.baseRefOid
				: null,
		additions: int(pr.additions),
		deletions: int(pr.deletions),
		mergeState: String(pr.mergeStateStatus ?? 'UNKNOWN'),
		awaitingRuns,
		mergeable: String(pr.mergeable ?? 'UNKNOWN'),
		requiredApprovals: protection,
		canPush: write && (pr.isCrossRepository !== true || pr.maintainerCanModify === true),
		crossRepository: pr.isCrossRepository === true,
		canMerge: write,
		mergeMethods: methods,
		defaultMergeMethod,
		threads,
		comments: nodes(pr.comments)
			.filter(isRecord)
			.map((node) => ({
				id: str(node.id, 200),
				author: login(node.author),
				body: str(node.body),
				createdAt: str(node.createdAt, 64),
				url: url(node.url),
			})),
		reviews: nodes(pr.reviews)
			.filter(isRecord)
			.flatMap((node) =>
				reviewStates.includes(String(node.state))
					? [
							{
								id: str(node.id, 200),
								author: login(node.author),
								state: node.state as PRReviewState,
								body: str(node.body ?? ''),
								submittedAt: str(node.submittedAt ?? pr.createdAt, 64),
							},
						]
					: []
			),
		files,
		commits: nodes(pr.allCommits)
			.filter(isRecord)
			.flatMap((node) =>
				isRecord(node.commit)
					? [
							{
								sha: str(node.commit.oid, 64),
								subject: str(node.commit.messageHeadline, 2000),
								author: isRecord(node.commit.author)
									? isRecord(node.commit.author.user)
										? login(node.commit.author.user)
										: str(node.commit.author.name ?? '', 200)
									: '',
								at: str(node.commit.authoredDate, 64),
							},
						]
					: []
			),
		checks,
	};
}
export { Invalid as InvalidResponse };
