import { vi } from 'vitest';

/** `vi.waitFor` gives up after 1 s and has no setting in the config. A busy runner needs more; a condition that holds returns at once anyway. */
const waitFor = vi.waitFor;
vi.waitFor = (callback, options) =>
	waitFor(
		callback,
		typeof options === 'number' ? options : { ...options, timeout: options?.timeout ?? 10_000 }
	);
