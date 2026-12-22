/**
 * spec/architecture-and-platform#perf-startup: the TypeScript compiler, loaded on first use. It is a chunk of its own next to main's bundle:
 * the rest of the code only imports its types.
 */
export const loadTypescript = async () => (await import('typescript')).default;
