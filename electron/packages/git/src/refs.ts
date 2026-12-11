import { gitText } from './command';
/**
 * spec/tasks#sheet-base-ref: branches a task can start from — local first, then remote-tracking, newest commit
 * first. `origin/HEAD` is a pointer, not a branch, so it never appears.
 */
export async function listRefs(path: string, limit = 60): Promise<string[]> {
	const text = await gitText(path, [
		'for-each-ref',
		'--sort=-committerdate',
		'--count',
		String(limit),
		'--format=%(refname:short)',
		'refs/heads',
		'refs/remotes',
	]).catch(() => '');
	const refs = text
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => line.length > 0 && !line.endsWith('/HEAD'));
	return [...new Set(refs)];
}
/**
 * spec/tasks#sheet-base-ref: a repo's own default base — the remote's default branch, else `origin/main` or `origin/master` when they
 * exist, else the checkout's `HEAD` (a repo without a remote).
 */
export async function defaultBaseRef(path: string): Promise<string> {
	const remote = await gitText(path, [
		'symbolic-ref',
		'--quiet',
		'--short',
		'refs/remotes/origin/HEAD',
	]).catch(() => '');
	if (/^origin\/[\w./-]+$/.test(remote)) return remote;
	for (const name of ['origin/main', 'origin/master'])
		if (
			await gitText(path, ['rev-parse', '--verify', '--quiet', `refs/remotes/${name}`]).catch(
				() => ''
			)
		)
			return name;
	return 'HEAD';
}
