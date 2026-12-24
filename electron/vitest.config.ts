import { defineConfig } from 'vitest/config';
export default defineConfig({
	test: {
		include: [
			'packages/**/*.test.ts',
			'scripts/**/*.test.ts',
			'apps/**/*.test.ts',
			'apps/**/*.test.tsx',
		],
		environment: 'node',
		setupFiles: ['./vitest.setup.ts'],
		// Limits for a test that hangs, not for a slow machine: the waits inside a test end as soon as their condition holds.
		testTimeout: 30_000,
		hookTimeout: 30_000,
		expect: { poll: { timeout: 10_000 } },
	},
});
