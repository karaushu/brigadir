/// <reference types="vite/client" />
import { changeVersions } from '@brigadir/core';
/** spec/architecture-and-platform#changelog: the entries of this build, bundled from `electron/changelog/`. */
export const appChanges = changeVersions(
	import.meta.glob('../../../../changelog/*/*.json', { eager: true, import: 'default' })
);
