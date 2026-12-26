// Synthetic member of a team (spec/team) over real stdio: it proposes, objects once and keeps the shared plan. Never calls a provider.
import { agent, methods, ndJsonStream, PROTOCOL_VERSION } from '@agentclientprotocol/sdk';
import { Readable, Writable } from 'node:stream';
const pause = Number(process.env.BRIGADIR_FIXTURE_TEAM_PAUSE ?? 50);
const plan = '## Steps\n\n1. One dialog with every repo.\n2. Submodules first, then the root repo.\n\n## Check\n\n- `pnpm test`';
function answer(text) {
	const name = /You are ([^,]+),/.exec(text)?.[1];
	if (name) self = name;
	if (/Propose how to do this task/.test(text))
		return {
			summary: `${self}: one dialog with every repo; an error in one does not stop the rest.`,
			plan,
		};
	if (/You keep the shared plan/.test(text))
		return {
			say: 'Agreed about the errors: the rest go on. A submodule still goes before the root repo.',
			plan,
			points: [
				{ question: 'Does an error stop the rest?', settled: true, options: [] },
				{
					question: 'What to do when the server has new commits?',
					settled: false,
					options: [
						{ by: self, text: 'Pull first, then push' },
						{ by: peer(text), text: 'Skip the repo and say so' },
					],
				},
			],
		};
	if (/"objections"/.test(text))
		return {
			say: 'One by one takes long, and why should one error stop the rest?',
			objections: [
				{ question: 'What to do when the server has new commits?', option: 'Skip the repo and say so' },
			],
		};
	return { say: 'Done as you decided.', plan, points: [] };
}
let self = 'Claude',
	others = [];
const peer = (text) => {
	const found = /The others: ([^.]+)\./.exec(text)?.[1];
	if (found) others = found.split(', ');
	return others[0] ?? 'Codex';
};
agent({ name: 'team-fixture' })
	.onRequest(methods.agent.initialize, () => ({
		protocolVersion: PROTOCOL_VERSION,
		agentCapabilities: { promptCapabilities: { image: true }, sessionCapabilities: { delete: {} } },
		authMethods: [],
	}))
	.onRequest(methods.agent.session.new, () => ({ sessionId: 'team', configOptions: [] }))
	.onRequest(methods.agent.session.delete, () => ({}))
	.onNotification(methods.agent.session.cancel, () => {})
	.onRequest(methods.agent.session.prompt, async ({ params, client }) => {
		const text = params.prompt.map((item) => (item.type === 'text' ? item.text : '')).join('');
		peer(text);
		await new Promise((resolve) => setTimeout(resolve, pause));
		await client.notify(methods.client.session.update, {
			sessionId: 'team',
			update: {
				sessionUpdate: 'agent_message_chunk',
				content: { type: 'text', text: JSON.stringify(answer(text)) },
			},
		});
		return { stopReason: 'end_turn' };
	})
	.connect(ndJsonStream(Writable.toWeb(process.stdout), Readable.toWeb(process.stdin)));
