import { mkdir } from 'node:fs/promises';
import {
	isPRLater,
	isRecord,
	laterUntil,
	putOff,
	type PRLater,
	type PullRequestSummary,
	type PullRequestsSnapshot,
} from '@brigadir/core';
import { SessionStore, atomicJson, readDocument, safePath } from '@brigadir/persistence';

const file = 'pr-later.json';
/**
 * spec/pull-requests-and-ci#pr-later: the pull requests the person put off, by their GitHub address, in `pr-later.json`. A list main hands out
 * carries it on the PR, so the queue, the tasks and the Dock badge read it in one place, on the phone too.
 */
export class PRLaterStore {
	private items: Promise<Record<string, PRLater>> | null = null;
	private writes: Promise<unknown> = Promise.resolve();
	constructor(
		private dataDir?: string,
		private now = () => Date.now()
	) {}
	private read() {
		return (this.items ??= SessionStore.at(this.dataDir)
			.then(async (store): Promise<Record<string, PRLater>> => {
				const { items } = await readDocument(await safePath(store.root, file));
				return isRecord(items)
					? Object.fromEntries(
							Object.entries(items).filter((entry): entry is [string, PRLater] =>
								isPRLater(entry[1])
							)
						)
					: {};
			})
			// Nothing was put off yet, or the file does not read: every PR stands where it belongs.
			.catch((): Record<string, PRLater> => ({})));
	}
	/** Puts a PR off until tomorrow, or takes it back; what is over leaves the file. */
	set(pr: Pick<PullRequestSummary, 'url' | 'headSha'>, on: boolean): Promise<void> {
		const write = this.writes.then(async () => {
			const now = this.now(),
				items = Object.fromEntries(
					Object.entries(await this.read()).filter(
						([url, later]) => url !== pr.url && Date.parse(later.until) > now
					)
				);
			if (on) items[pr.url] = { until: laterUntil(now), head: pr.headSha ?? null };
			const store = await SessionStore.at(this.dataDir);
			await mkdir(store.root, { recursive: true, mode: 0o700 });
			await atomicJson(await safePath(store.root, file), { schemaVersion: 1, items });
			this.items = Promise.resolve(items);
		});
		this.writes = write.catch(() => {});
		return write;
	}
	/** The list with the PRs still put off marked; the read list itself is shared and stays as it is. */
	async mark(snapshot: PullRequestsSnapshot): Promise<PullRequestsSnapshot> {
		const items = await this.read(),
			now = this.now();
		if (!Object.keys(items).length) return snapshot;
		return {
			...snapshot,
			repos: snapshot.repos.map((repo) => ({
				...repo,
				prs: repo.prs.map((pr) => {
					const later = items[pr.url];
					return later && putOff({ ...pr, later }, now) ? { ...pr, later } : pr;
				}),
			})),
		};
	}
}
