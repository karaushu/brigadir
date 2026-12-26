/**
 * spec/remote-access-and-mobile#phone-commit: commit and push from the phone — one commit per repo with its message and files, then
 * the commits that go out. The computer's commit dialog and push dialog run underneath; splitting into several commits stays there.
 */
import { useEffect, useMemo, useState } from 'react';
import {
	commitCount,
	fileCount,
	fileKey,
	t,
	type AgentTask,
	type CommitBasketsResult,
	type CommitPreview,
	type Locale,
	type PushDraft,
} from '@brigadir/core';
import { Button, IconButton } from '../../renderer/ui/Controls';
import { Glyph } from '../../renderer/ui/Glyph';
import { Counts } from '../ui/Cards';
import { ChangeMark, FileRow } from '../ui/FileRow';
import { Loading } from '../ui/Loading';
import { Caption, Group, SectionHead, Sheet } from '../ui/Sheet';
import { back } from '../router';
import { errorText } from '../error-text';
import { keyOf, loadChanges, loadForge, useRepoName } from './data';
import { fileFolder, fileName, phoneCommitPlan } from './logic';
import screen from '../screens/Screen.module.css';
import pr from './PullRequest.module.css';
import s from './Tools.module.css';

export function CommitSheet({
	task,
	locale,
	done,
}: {
	task: AgentTask;
	locale: Locale;
	done(result: CommitBasketsResult): void;
}) {
	const repoName = useRepoName(task);
	const [preview, setPreview] = useState<CommitPreview | null>(null),
		[error, setError] = useState<string | null>(null),
		/** What the person typed, by repo; a repo not in it shows its first text. */
		[typed, setTyped] = useState<Record<string, string>>({}),
		[aside, setAside] = useState<ReadonlySet<string>>(new Set()),
		[writing, setWriting] = useState<string | null>(null),
		[busy, setBusy] = useState(false),
		/** The hook's or Git's own text of the commit that stopped, by repo. */
		[failed, setFailed] = useState<{ scopeId: string; output: string } | null>(null);
	const read = async () => {
		try {
			setPreview((await window.brigadir.readCommits(keyOf(task))).preview);
		} catch {
			setError(t(locale, 'Could not read the commit list.'));
		}
	};
	useEffect(() => void read(), [task.projectId, task.id]);
	const repos = useMemo(
		() => (preview?.scopes ?? []).filter((item) => item.files.length),
		[preview]
	);
	const [first, setFirst] = useState<string | null>(null);
	useEffect(() => {
		if (first === null && repos[0]) setFirst(repos[0].scope.id);
	}, [repos]);
	// The computer's first opening: the task's title is the first repo's message, the rest are empty.
	const messages = Object.fromEntries(
		repos.map(({ scope }) => [scope.id, typed[scope.id] ?? (scope.id === first ? task.title : '')])
	);
	const { plan, missing, files } = phoneCommitPlan(repos, messages, aside);
	const generate = async (scopeId: string, paths: string[]) => {
		if (!preview) return;
		setWriting(scopeId);
		setError(null);
		try {
			const text = await window.brigadir.generateBasketMessage(
				keyOf(task),
				preview.revision,
				scopeId,
				paths
			);
			setTyped((value) => ({ ...value, [scopeId]: text }));
		} catch {
			setError(t(locale, 'Could not generate the commit message.'));
		} finally {
			setWriting(null);
		}
	};
	const commit = async () => {
		if (!preview) return;
		setBusy(true);
		setError(null);
		setFailed(null);
		try {
			const result = await window.brigadir.commitBaskets(keyOf(task), preview.revision, plan);
			void loadChanges(task);
			const stopped = result.baskets.find((basket) => basket.state === 'failed');
			if (!stopped && !result.error) {
				done(result);
				back();
				return;
			}
			const scopeId = plan.find((basket) => basket.id === stopped?.id)?.scopeId;
			if (scopeId) setFailed({ scopeId, output: stopped?.output ?? '' });
			setError(t(locale, 'Commit stopped: a hook or Git refused it.'));
			await read();
		} catch (reason) {
			setError(errorText(locale, reason, 'Could not commit the changes.'));
			await read();
		} finally {
			setBusy(false);
		}
	};
	return (
		<Sheet
			label={t(locale, 'Commit changes')}
			title={t(locale, 'Commit')}
			locale={locale}
			close={back}
			tall
			top={70}>
			<div className={pr.sheetBody} data-commit-sheet>
				{!preview && !error && <Loading locale={locale} />}
				{preview && !repos.length && (
					<p className={screen.empty}>{t(locale, 'No changes to commit.')}</p>
				)}
				{repos.map(({ scope, files }) => {
					const name = repoName(scope.name),
						taken = files.filter((file) => !aside.has(fileKey(scope.id, file.path)));
					return (
						<section key={scope.id} aria-label={name} data-commit-repo={scope.id}>
							<SectionHead count={files.length}>{name}</SectionHead>
							<div className={s.message} data-size="xl">
								<textarea
									className={pr.field}
									value={messages[scope.id]}
									disabled={busy || writing === scope.id}
									aria-label={`${t(locale, 'Commit message')} · ${name}`}
									placeholder={t(locale, 'Commit message')}
									onChange={(event) => {
										const text = event.target.value;
										setTyped((value) => ({ ...value, [scope.id]: text }));
									}}
								/>
								<IconButton
									label={t(locale, 'Generate message')}
									appearance="neutral"
									disabled={busy || writing !== null || !taken.length}
									aria-busy={writing === scope.id}
									data-commit-generate
									onClick={() =>
										void generate(
											scope.id,
											taken.map((file) => file.path)
										)
									}>
									<Glyph name="generate" size={18} />
								</IconButton>
							</div>
							{failed?.scopeId === scope.id && failed.output && (
								<pre className={`mono ${s.output}`}>{failed.output}</pre>
							)}
							{files.map((file) => {
								const key = fileKey(scope.id, file.path),
									checked = !aside.has(key);
								return (
									<FileRow
										key={file.path}
										lead={
											<ChangeMark mark={file.status.trim().slice(0, 1).replace('?', 'A') || 'M'} />
										}
										title={fileName(file.path)}
										sub={fileFolder(file.path) || '/'}
										tail={
											file.diff && (
												<Counts additions={file.diff.additions} deletions={file.diff.deletions} />
											)
										}
										check={{ checked, disabled: busy }}
										data={{ 'commit-file': file.path }}
										onClick={() =>
											setAside((value) => {
												const next = new Set(value);
												if (!next.delete(key)) next.add(key);
												return next;
											})
										}
									/>
								);
							})}
						</section>
					);
				})}
				<span className={pr.space} />
				<div className={s.sticky} data-size="xl">
					{error && (
						<p className={s.error} role="alert">
							{error}
						</p>
					)}
					{!error && missing.length > 0 && (
						<Caption className={s.center}>{t(locale, 'Write a message or generate one.')}</Caption>
					)}
					<Button
						appearance="primary"
						className={pr.wide}
						data-commit-run
						disabled={busy || writing !== null || !plan.length || missing.length > 0}
						onClick={() => void commit()}>
						{busy
							? t(locale, 'Committing')
							: plan.length > 1
								? `${t(locale, 'Commit changes')} · ${commitCount(locale, plan.length)}`
								: files
									? `${t(locale, 'Commit changes')} · ${fileCount(locale, files)}`
									: t(locale, 'Commit changes')}
					</Button>
				</div>
			</div>
		</Sheet>
	);
}

export function PushSheet({
	task,
	scopeIds,
	locale,
	done,
}: {
	task: AgentTask;
	scopeIds: string[];
	locale: Locale;
	done(): void;
}) {
	const repoName = useRepoName(task);
	const [draft, setDraft] = useState<PushDraft | null>(null),
		[error, setError] = useState<string | null>(null),
		[busy, setBusy] = useState(false);
	const prepare = async () => setDraft(await window.brigadir.preparePush(keyOf(task), scopeIds));
	useEffect(() => {
		void prepare().catch((reason: unknown) =>
			setError(errorText(locale, reason, 'Could not push the commits.'))
		);
	}, []);
	const push = async () => {
		if (!draft) return;
		setBusy(true);
		setError(null);
		try {
			await window.brigadir.pushChanges(keyOf(task), draft.id);
			await loadForge(task, false, true);
			done();
			back();
		} catch (reason) {
			setError(errorText(locale, reason, 'Could not push the commits.'));
			// The repos that went out leave the list; the next try goes on with the rest.
			await prepare().catch(() => {});
		} finally {
			setBusy(false);
		}
	};
	const many = (draft?.steps.length ?? 0) > 1;
	return (
		<Sheet
			label={t(locale, 'Push commits')}
			title={t(locale, 'Push commits')}
			locale={locale}
			close={back}>
			<div className={pr.sheetBody} data-push-sheet>
				{!draft && !error && <Loading locale={locale} />}
				{draft?.steps.map((step) => (
					<section key={step.scopeId} aria-label={repoName(step.name)}>
						<SectionHead count={step.count}>{repoName(step.name)}</SectionHead>
						<Caption className={s.branch}>
							<span className="mono">{step.branch}</span>
							{` · ${t(locale, step.published ? 'Update branch' : 'First push')}`}
						</Caption>
						<Group>
							{step.commits.map((commit) => (
								<div className={pr.commit} key={commit.sha}>
									<span className="mono">{commit.sha.slice(0, 7)}</span>
									<span className={pr.line}>{commit.subject}</span>
								</div>
							))}
						</Group>
						{step.count > step.commits.length && (
							<Caption>{t(locale, 'Showing the most recent 100 commits.')}</Caption>
						)}
					</section>
				))}
				<div className={s.sticky} data-size="xl">
					{error ? (
						<p className={s.error} role="alert">
							{error}
						</p>
					) : (
						!!draft?.prs.length && (
							<Caption className={s.center}>
								{`${t(locale, 'This push updates PR')} ${draft.prs.map((item) => `#${item.number}`).join(', ')}`}
							</Caption>
						)
					)}
					<Button
						appearance="primary"
						className={pr.wide}
						data-push-run
						disabled={busy || !draft}
						onClick={() => void push()}>
						{t(locale, busy ? 'Pushing' : many ? 'Push all' : 'Push')}
					</Button>
				</div>
			</div>
		</Sheet>
	);
}
