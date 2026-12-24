import { useEffect, useRef, useState } from 'react';
import {
	t,
	type AgentTask,
	type ChangedFile,
	type FileDiff,
	type Locale,
	type ReviewSnapshot,
} from '@brigadir/core';
import { DiffView } from './DiffView';
import { SkeletonText } from './ui/Loading';
import { toastError } from './ui/Toast';

const fileName = (path: string) => path.split('/').at(-1) || path;
/**
 * A change of the task: its diff with syntax and review comments, read here as the work area reads it — beside the list of a tab in
 * its own window (spec/task-window#detached-panel) and of a panel left alone (spec/task-window-workspace#one-column).
 */
export function ChangeDiff({
	task,
	file,
	locale,
	onOpenEditor,
	onReload,
	compose,
}: {
	task: AgentTask;
	file: ChangedFile;
	locale: Locale;
	onOpenEditor(fileId: string, line: number | undefined): void;
	/** The file went back: the changes are read again. */ onReload(): void;
	compose(
		text: string,
		focus?: boolean,
		immediate?: boolean,
		name?: string,
		after?: string
	): Promise<boolean>;
}) {
	const [diff, setDiff] = useState<FileDiff | null>(null);
	const [review, setReview] = useState<ReviewSnapshot>({ comments: [] });
	const reviewRequest = useRef(0);
	const reloadReview = async () => {
		const request = ++reviewRequest.current;
		try {
			const value = await window.brigadir.readReview(task, file.id);
			if (request === reviewRequest.current) setReview(value);
		} catch {
			if (request === reviewRequest.current)
				toastError(t(locale, 'Could not read the review comments.'));
		}
	};
	useEffect(() => {
		let live = true;
		void window.brigadir.readFileDiff(task, file.id).then(
			(value) => {
				if (!live) return;
				setDiff(value);
				if (!value.binary && !value.tooLarge && !value.file.gitlink)
					void window.brigadir.readFileSyntax(task, value.file.id).then(
						(syntax) => {
							if (live)
								setDiff((current) => (current === value ? { ...value, ...syntax } : current));
						},
						() => {}
					);
			},
			() => {
				if (live)
					toastError(
						t(locale, 'Could not read the changes in {file}.').replace(
							'{file}',
							fileName(file.path)
						)
					);
			}
		);
		void reloadReview();
		const stop = window.brigadir.onReviewChanged((key) => {
			if (key.projectId === task.projectId && key.id === task.id) void reloadReview();
		});
		return () => {
			live = false;
			reviewRequest.current++;
			stop();
		};
	}, [task.projectId, task.id, file.id]);
	if (!diff) return <SkeletonText lines={12} />;
	return (
		<DiffView
			diff={diff}
			locale={locale}
			task={task}
			onOpenEditor={(line) => onOpenEditor(diff.file.id, line)}
			onRevert={() => {
				void window.brigadir
					.revertFile(task, diff.file.id)
					.then(onReload, () =>
						toastError(
							t(locale, 'Could not revert {file}.').replace('{file}', fileName(diff.file.path))
						)
					);
			}}
			comments={review.comments}
			onReviewChanged={reloadReview}
			onCompose={compose}
		/>
	);
}
