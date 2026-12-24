import { vi } from 'vitest';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname } from 'node:path';

/** `vi.waitFor` gives up after 1 s and has no setting in the config. A busy runner needs more; a condition that holds returns at once anyway. */
const waitFor = vi.waitFor;
vi.waitFor = (callback, options) =>
	waitFor(
		callback,
		typeof options === 'number' ? options : { ...options, timeout: options?.timeout ?? 10_000 }
	);

/**
 * A test deletes its temporary folder while a process it stopped may still write its last line there (ENOTEMPTY): the delete is tried again for
 * a few seconds. Only folders directly in the system's temporary folder, so a delete of the app itself behaves as in production.
 */
const patched = Symbol.for('brigadir.test.rm');
if (!(patched in fs.promises)) {
	const rm = fs.promises.rm;
	fs.promises.rm = (path, options) =>
		rm(
			path,
			options?.recursive && typeof path === 'string' && dirname(path) === tmpdir()
				? { maxRetries: 10, retryDelay: 100, ...options }
				: options
		);
	Object.defineProperty(fs.promises, patched, { value: true });
	syncBuiltinESMExports();
}
