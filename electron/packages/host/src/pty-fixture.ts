import { chmod } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

/** For tests: published node-pty archives may omit spawn-helper's executable bit. Only macOS has the helper. */
export async function preparePty(): Promise<void> {
	if (process.platform !== 'darwin') return;
	const require = createRequire(import.meta.url);
	await chmod(
		join(
			dirname(require.resolve('node-pty/package.json')),
			'prebuilds',
			`${process.platform}-${process.arch}`,
			'spawn-helper'
		),
		0o755
	);
}
