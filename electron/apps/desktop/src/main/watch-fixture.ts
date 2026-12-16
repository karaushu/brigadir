import { brigadirBot } from '@brigadir/core';
import { SchedulesStore } from '@brigadir/persistence';
import { TriggerEngine } from './bot-triggers';
export function watchFixture(root: string) {
	const unused = async (): Promise<never> => {
		throw Error('Unexpected delivery');
	};
	return new TriggerEngine({
		root,
		bots: async () => [brigadirBot(null)],
		tasks: async () => [],
		clock: new SchedulesStore(root),
		locale: () => 'en',
		chat: unused,
		reply: unused,
		covered: unused,
		create: unused,
		start: unused,
		send: unused,
		record: async () => {},
		attention: () => {},
		changed: () => {},
		kick: () => {},
	});
}
