import { useCallback, useEffect, useState } from 'react';
import type { TaskKey, TeamCommand, TeamTalk } from '@brigadir/core';

const none: TeamTalk[] = [];
/** spec/team#talk: what the task's agents said to each other, the newest talk last; it follows the talk while it goes. */
export function useTeamTalks(task: TaskKey): TeamTalk[] {
	const [held, setHeld] = useState<{ id: string; talks: TeamTalk[] } | null>(null),
		id = `${task.projectId}/${task.id}`;
	useEffect(() => {
		let active = true;
		const key = { projectId: task.projectId, id: task.id };
		const read = () =>
			void window.brigadir.readTeam(key).then(
				(talks) => {
					if (active) setHeld({ id, talks });
				},
				() => {}
			);
		read();
		const stop = window.brigadir.onTeamChanged((changed) => {
			if (changed.id === key.id && changed.projectId === key.projectId) read();
		});
		return () => {
			active = false;
			stop();
		};
	}, [id]);
	return held?.id === id ? held.talks : none;
}
export type TeamAct = (command: TeamCommand) => Promise<boolean>;
/** Sends the person's word to the team; false — it was refused, and `failed` is shown. */
export function useTeamAct(task: TaskKey, failed: () => void): TeamAct {
	return useCallback(
		async (command) => {
			try {
				await window.brigadir.teamCommand({ projectId: task.projectId, id: task.id }, command);
				return true;
			} catch {
				failed();
				return false;
			}
		},
		[task.projectId, task.id, failed]
	);
}
