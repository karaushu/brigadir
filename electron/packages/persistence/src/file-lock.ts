import { randomUUID } from 'node:crypto';
import { link, open, rename, stat, unlink } from 'node:fs/promises';

import { isRecord } from '@brigadir/core';
import { safePath } from './session';
const staleLockMs = 15_000;
/**
 * A stale lock goes under a second lock file (`.break`, taken with `wx`), so one process at a time removes one, and only after it read
 * again that the lock is still the same stale file: a process that found it stale a moment ago cannot remove the fresh lock another took
 * since. The removal renames it to a name of this process first; a file that turns out not to be that stale lock is put back.
 */
async function takeStale(path: string, ino: number) {
	const breaker = `${path}.break`;
	try {
		await (await open(breaker, 'wx', 0o600)).close();
	} catch (error) {
		if (!isRecord(error) || error.code !== 'EEXIST') return;
		// A breaker left by a process that died while it removed a lock goes after the same time.
		const info = await stat(breaker).catch(() => null);
		if (info && Date.now() - info.mtimeMs > staleLockMs) await unlink(breaker).catch(() => {});
		return;
	}
	try {
		const now = await stat(path).catch(() => null);
		if (!now || now.ino !== ino || Date.now() - now.mtimeMs <= staleLockMs) return;
		const aside = `${path}.${process.pid}-${randomUUID()}`;
		try {
			await rename(path, aside);
		} catch {
			return;
		}
		const taken = await stat(aside).catch(() => null);
		if (taken && (taken.ino !== ino || Date.now() - taken.mtimeMs <= staleLockMs))
			await link(aside, path).catch(() => {});
		await unlink(aside).catch(() => {});
	} finally {
		await unlink(breaker).catch(() => {});
	}
}
/** Runs `work` while this process holds the lock file `name` of the data root; a lock left by a process that died goes after 15 s. */
export async function withFileLock<T>(
	root: string,
	name: string,
	busy: string,
	work: () => Promise<T>,
	waitMs = 20_000
): Promise<T> {
	const path = await safePath(root, name),
		until = Date.now() + waitMs;
	for (;;) {
		try {
			const handle = await open(path, 'wx', 0o600);
			await handle.close();
			break;
		} catch (error) {
			if (!isRecord(error) || error.code !== 'EEXIST') throw error;
			const info = await stat(path).catch(() => null);
			if (info && Date.now() - info.mtimeMs > staleLockMs) await takeStale(path, info.ino);
			else if (Date.now() > until) throw new Error(busy);
			else await new Promise((resolve) => setTimeout(resolve, 25));
		}
	}
	try {
		return await work();
	} finally {
		await unlink(path).catch(() => {});
	}
}
