import { _electron } from '@playwright/test';
import { resolve } from 'node:path';

/** docs/guides/testing.md «Playwright e2e»: on Linux every app under test loads linux-main.cjs before its own code. */
if (process.platform === 'linux') {
	const launch = _electron.launch.bind(_electron);
	_electron.launch = (options = {}) =>
		launch({
			...options,
			args: ['-r', resolve('tests/linux-main.cjs'), ...(options.args ?? [])],
		});
}
