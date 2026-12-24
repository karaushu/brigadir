/**
 * Preloaded into the app's main process by linux.ts. A task's host outlives the app on purpose. On Linux it also inherits every descriptor
 * Electron leaves open, among them the pipes and the debugging socket Playwright waits on, so `app.close()` would never return.
 * A detached process therefore starts with its own stdio only.
 */
const childProcess = require('node:child_process');
const spawn = childProcess.spawn;
const closeInherited =
	'for fd in /proc/self/fd/*; do fd=${fd##*/}; [ "$fd" -gt 2 ] && eval "exec $fd>&-"; done; exec "$@"';
childProcess.spawn = (command, args, options) =>
	Array.isArray(args) && options?.detached
		? spawn('/bin/bash', ['-c', closeInherited, 'bash', command, ...args], options)
		: spawn(command, args, options);
