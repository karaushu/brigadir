import { mkdir } from 'node:fs/promises';
import { compareVersions, type WhatsNewState } from '@brigadir/core';
import { SessionStore, atomicJson, readDocument, safePath } from '@brigadir/persistence';
export type WhatsNewDeps = {
	current: string;
	/** Only a packaged app is updated; a development build opens the window from the menu. */
	packaged: boolean;
	/** The first-run setup was never finished: a new installation, not an update. */
	firstRun(): Promise<boolean>;
};
/** spec/architecture-and-platform#whats-new: the last version whose changes the person saw, in `whats-new.json`. */
export class WhatsNew {
	private writing: Promise<void> = Promise.resolve();
	constructor(
		private dataDir: string | undefined,
		private deps: WhatsNewDeps
	) {}
	private async shown(): Promise<string | null> {
		try {
			const store = await SessionStore.at(this.dataDir);
			const doc = await readDocument(await safePath(store.root, 'whats-new.json'));
			return typeof doc.shown === 'string' ? doc.shown : null;
		} catch {
			/* never written, or unreadable: the window shows once more and writes it again */
			return null;
		}
	}
	async read(): Promise<WhatsNewState> {
		await this.writing;
		const { current, packaged } = this.deps;
		const state = { current, since: await this.shown(), unreleased: !packaged };
		if (!packaged) return { ...state, updated: false };
		if (state.since !== null)
			return { ...state, updated: compareVersions(state.since, current) < 0 };
		if (!(await this.deps.firstRun())) return { ...state, updated: true };
		await this.mark();
		return { ...state, since: current, updated: false };
	}
	/** An older copy on the same data does not take the mark back. */
	mark(): Promise<void> {
		const { current, packaged } = this.deps;
		if (!packaged) return Promise.resolve();
		const write = this.writing.then(async () => {
			const shown = await this.shown();
			if (shown !== null && compareVersions(shown, current) >= 0) return;
			const store = await SessionStore.at(this.dataDir);
			await mkdir(store.root, { recursive: true, mode: 0o700 });
			await atomicJson(await safePath(store.root, 'whats-new.json'), {
				schemaVersion: 1,
				shown: current,
			});
		});
		this.writing = write.catch(() => {});
		return write;
	}
}
