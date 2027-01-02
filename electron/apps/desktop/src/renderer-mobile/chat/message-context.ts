/**
 * spec/remote-access-and-mobile#phone-bot-context: the tasks, pull requests and projects of a message to a bot on the phone, before it
 * is sent. The message carries them as tokens before its text; main builds what the bot reads (spec/composer#chat-context).
 */
import {
	attachmentToken,
	isOpenPR,
	contextToken,
	projectToken,
	promptContextLimit,
	t,
	type Locale,
	type PromptContext,
	type PullRequestSummary,
	type WorkspaceSnapshot,
} from '@brigadir/core';
import { create } from 'zustand';

export type ContextTab = 'task' | 'pr' | 'project';
export type ContextItem = PromptContext | { kind: 'project'; id: string; title: string };
export const itemToken = (item: ContextItem) =>
	item.kind === 'project' ? projectToken(item.id) : contextToken(item);

/** One more item; the same one twice and the eleventh change nothing. */
export const withItem = (items: readonly ContextItem[], item: ContextItem) =>
	items.length >= promptContextLimit || items.some((one) => itemToken(one) === itemToken(item))
		? [...items]
		: [...items, item];
export const messageText = (
	items: readonly ContextItem[],
	attachments: readonly string[],
	text: string
) =>
	[
		...items.map(itemToken),
		...(attachments.length ? [attachments.map(attachmentToken).join(' ')] : []),
		text.trim(),
	]
		.filter(Boolean)
		.join('\n');

/** Where a pull request stands, in two words. */
export function pullWords(locale: Locale, pr: PullRequestSummary): string {
	if (!isOpenPR(pr)) return t(locale, pr.state === 'MERGED' ? 'PR merged' : 'PR closed');
	if (pr.state === 'DRAFT') return t(locale, 'Draft');
	if (pr.checks === 'fail') return t(locale, 'Checks failed');
	if (pr.merge === 'conflict') return t(locale, 'Conflict');
	if (pr.checks === 'pending') return t(locale, 'Checks are running');
	return t(
		locale,
		pr.merge === 'clean' ? 'Ready to merge' : pr.checks === 'pass' ? 'Checks passed' : 'PR open'
	);
}
/** The projects a chat can name: the bot's own; every one for Brigadir; its one for a project's coordinator. */
export const seenProjects = (workspace: WorkspaceSnapshot | null, only: readonly string[] | null) =>
	(workspace?.projects ?? []).filter((project) => !only || only.includes(project.id));

/** «Ask a bot»: what the new chat's composer starts with, until it takes it. */
export const useAskedContext = create<{ items: ContextItem[] }>(() => ({ items: [] }));
