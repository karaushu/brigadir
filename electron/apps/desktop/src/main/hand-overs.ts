import {
	canHandOver,
	handOverPlanText,
	handOverPrompt,
	isBusy,
	relayJournal,
	withoutRewound,
	type AgentProvider,
	type PromptAttachment,
	type RelayDiff,
	type TaskKey,
} from '@brigadir/core';
import { randomUUID } from 'node:crypto';
import { Attachments, SessionStore } from '@brigadir/persistence';
import type { handoffSummary } from './relays';
import type { Sessions } from './sessions';

type Deps = {
	dataDir: string | undefined;
	sessions: Pick<Sessions, 'read' | 'changeAgent'>;
	enabled(provider: AgentProvider): boolean;
	diff(store: SessionStore, key: TaskKey): Promise<RelayDiff>;
	summary: typeof handoffSummary;
	/** Starts the task's agent through the launch queue. */
	launch(key: TaskKey): Promise<unknown>;
};
/**
 * spec/tasks#hand-over: another agent goes on in the same task and chat. What it reads is written first, while the old agent's session is still
 * whole; only then the old one stops, so a failure on the way leaves the task as it was.
 */
export class HandOvers {
	private running = new Map<string, Promise<void>>();
	constructor(private deps: Deps) {}
	handOver(key: TaskKey, provider: AgentProvider): Promise<void> {
		const id = `${key.projectId}/${key.id}`,
			current = this.running.get(id);
		if (current) return current;
		const work = this.run({ projectId: key.projectId, id: key.id }, provider).finally(() =>
			this.running.delete(id)
		);
		this.running.set(id, work);
		return work;
	}
	private async free(store: SessionStore, key: TaskKey, provider: AgentProvider) {
		const task = await store.task(key);
		if (!canHandOver(task) || !task.provider || task.provider === provider)
			throw new Error('The task cannot be handed over');
		const { records, issue } = await this.deps.sessions.read(key);
		if (issue) throw new Error(issue);
		if (isBusy(records)) throw new Error('The agent is working');
		if (!records.some((record) => record.event.kind === 'turn.started'))
			throw new Error('The agent has not worked in the task');
		return { task, from: task.provider, records };
	}
	private async run(key: TaskKey, provider: AgentProvider) {
		if (!this.deps.enabled(provider)) throw new Error('The agent is turned off');
		const store = await SessionStore.at(this.deps.dataDir),
			{ task, from, records } = await this.free(store, key, provider),
			journal = relayJournal(withoutRewound(records)),
			diff = await this.deps.diff(store, key),
			plan = handOverPlanText(withoutRewound(records));
		// The next agent writes the summary: the one that leaves may be out of its limit. Without a summary the end of the chat goes itself.
		const summary = await this.deps
			.summary({ title: task.title, journal, diff: diff.stat }, { provider })
			.catch(() => null);
		const texts = [
			summary
				? { name: 'Summary of the conversation', text: summary }
				: { name: 'End of the conversation', text: journal },
			{ name: 'Changes so far', text: diff.stat },
			...(plan ? [{ name: 'Plan', text: plan }] : []),
		].filter((item) => item.text.trim());
		// The summary took a while: the person may have written to the old agent meanwhile.
		await this.free(store, key, provider);
		const assets = new Attachments(store),
			attachments: PromptAttachment[] = [];
		for (const item of texts) attachments.push(await assets.create(key, { kind: 'text', ...item }));
		await this.deps.sessions.changeAgent(
			key,
			{ from, provider },
			{
				id: randomUUID(),
				command: {
					kind: 'prompt',
					text: handOverPrompt(from),
					attachmentIds: attachments.map((item) => item.id),
					crew: { kind: 'hand-over' },
				},
				attachments,
			}
		);
		await this.deps.launch(key);
	}
}
