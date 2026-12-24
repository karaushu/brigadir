import {
	coordinatorFactsKey,
	coordinatorSummaryPrompt,
	isCoordinatorFacts,
	isCoordinatorSummaryState,
	isRecord,
	parseCoordinatorSummary,
	type CoordinatorFacts,
	type CoordinatorLook,
	type CoordinatorSummaryState,
} from '@brigadir/core';
import { atomicJson, readDocument, safePath, SessionStore } from '@brigadir/persistence';

type Doc = { looks: Record<string, CoordinatorLook>; summary: CoordinatorSummaryState | null };
type Deps = {
	dataDir?: string;
	/** The Helper agent's one-shot answer; null — it is off or out of quota. */
	write(prompt: string, signal: AbortSignal): Promise<string | null>;
	language(): string;
};
/**
 * spec/coordinator#all-projects: the overview's words and what the person saw last, in `coordinator.json`. The window asks when its facts
 * changed; nothing here runs by a timer, and equal facts never ask the agent twice.
 */
export class CoordinatorSummaries {
	private tail: Promise<unknown> = Promise.resolve();
	private writing: { key: string; work: Promise<CoordinatorSummaryState | null> } | null = null;
	constructor(private deps: Deps) {}
	private async path() {
		return safePath((await SessionStore.at(this.deps.dataDir)).root, 'coordinator.json');
	}
	private async read(): Promise<Doc> {
		// What is lost with a damaged file is a text and a time: both come back by themselves.
		const doc = await readDocument(await this.path()).catch(() => null);
		const looks = isRecord(doc?.looks) ? doc.looks : {};
		return {
			looks: Object.fromEntries(
				Object.entries(looks).filter(
					(entry): entry is [string, CoordinatorLook] =>
						isRecord(entry[1]) &&
						typeof entry[1].at === 'string' &&
						isCoordinatorFacts(entry[1].facts)
				)
			),
			summary: isCoordinatorSummaryState(doc?.summary) ? doc.summary : null,
		};
	}
	private update<T>(change: (doc: Doc) => { doc: Doc; result: T }): Promise<T> {
		const work = this.tail
			.catch(() => {})
			.then(async () => {
				const { doc, result } = change(await this.read());
				await atomicJson(await this.path(), { schemaVersion: 1, ...doc });
				return result;
			});
		this.tail = work;
		return work;
	}
	/** spec/coordinator#while-away: the person looks at a coordinator (`*` — all projects) now; what they saw the last time. */
	look(scope: string, facts: CoordinatorFacts): Promise<CoordinatorLook | null> {
		return this.update((doc) => ({
			doc: { ...doc, looks: { ...doc.looks, [scope]: { at: new Date().toISOString(), facts } } },
			result: doc.looks[scope] ?? null,
		}));
	}
	/** The last text, whatever it was written from. */
	async last(): Promise<CoordinatorSummaryState | null> {
		return (await this.read()).summary;
	}
	/** A text for these facts; null — the agent gave none, and the window keeps its own words. */
	async summary(facts: CoordinatorFacts): Promise<CoordinatorSummaryState | null> {
		const key = `${this.deps.language()}\n${coordinatorFactsKey(facts)}`;
		if (this.writing?.key === key) return this.writing.work;
		const work = (async () => {
			const last = await this.last();
			if (last?.key === key) return last;
			const said = await this.deps
				.write(coordinatorSummaryPrompt(facts, this.deps.language()), AbortSignal.timeout(90_000))
				.catch(() => null);
			const summary = parseCoordinatorSummary(said, facts);
			if (!summary) return null;
			const state = { summary, key, at: new Date().toISOString() };
			await this.update((doc) => ({ doc: { ...doc, summary: state }, result: null }));
			return state;
		})().finally(() => {
			if (this.writing?.work === work) this.writing = null;
		});
		this.writing = { key, work };
		return work;
	}
}
