import { proposedAfter, type ProposedTask, type TaskKey } from '@brigadir/core';

/**
 * spec/coordinator#propose-tasks: creates the chosen tasks of a card one after another, since a later one may wait for an earlier one.
 * Returns the card's items with what became of each; a task that could not be created does not stop the rest.
 */
export async function createProposed(
	items: readonly ProposedTask[],
	chosen: readonly number[],
	projectId: string,
	create: (
		input: {
			title: string;
			prompt: string;
			start: boolean;
			after: TaskKey | null;
		},
		item: ProposedTask
	) => Promise<TaskKey>
): Promise<ProposedTask[]> {
	const made = items.map((item, index) => ({ ...item, chosen: chosen.includes(index) }));
	for (const index of chosen) {
		const item = made[index]!,
			after = proposedAfter(items, index, chosen),
			first = typeof after === 'number' ? made[after]!.task : after && { projectId, id: after.id };
		try {
			item.task = await create(
				{
					title: item.title,
					prompt: item.prompt,
					// A task whose first one could not be created waits in the backlog for the person.
					start: item.start === 'now' && after === null,
					after: first ? { projectId: first.projectId, id: first.id } : null,
				},
				item
			);
		} catch {
			item.failed = true;
		}
	}
	return made;
}
