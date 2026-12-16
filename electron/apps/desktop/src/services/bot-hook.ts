import { createConnection } from 'node:net';
import { Peer } from '@brigadir/host/peer';

// spec/bots#agent: only main has the live project list. Exit 2 blocks the tool
// and returns stderr to the agent, including when the session has closed.
function refuse(reason: string) {
	process.stderr.write(reason + '\n');
	process.exitCode = 2;
}

async function check() {
	const [, , socket, token] = process.argv;
	if (!socket || !token) throw new Error();
	let text = '';
	for await (const chunk of process.stdin.setEncoding('utf8')) {
		text += chunk;
		if (text.length > 1024 * 1024) throw new Error();
	}
	const peer = new Peer(createConnection(socket));
	const timer = setTimeout(() => peer.close(), 5000);
	try {
		const result = await peer.request('bot_check', { token, hook: JSON.parse(text) });
		if (result !== true) refuse(typeof result === 'string' ? result : 'Tool denied.');
	} finally {
		clearTimeout(timer);
		peer.close();
	}
}

void check().catch(() => refuse('Cannot verify this bot’s access.'));
