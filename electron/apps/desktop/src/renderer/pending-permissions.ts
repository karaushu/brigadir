import { useEffect, useState } from 'react';
import {
	pendingRequestId,
	waitingPermission,
	type PendingNotice,
	type TaskKey,
} from '@brigadir/core';

/**
 * spec/coordinator#now-permission: the live requests of the tasks, as the notification center has them. Shared by the computer's `Now` and the
 * phone's, so it keeps its own copy instead of the window's store. `link` — read again when the connection came back.
 */
export function usePendingPermissions(link: unknown = null) {
	const [pending, setPending] = useState<readonly PendingNotice[]>([]);
	useEffect(() => {
		let active = true,
			heard = false;
		const off = window.brigadir.onNoticeCenter((center) => {
			heard = true;
			setPending(center.pending);
		});
		void window.brigadir.readNoticeCenter().then(
			(center) => active && !heard && setPending(center.pending),
			() => {}
		);
		return () => {
			active = false;
			off();
		};
	}, [link]);
	return (task: TaskKey) => waitingPermission(pending, task);
}
/** The answer goes to the task's agent the way its own card sends it. */
export const answerPending = (item: PendingNotice, optionId: string) =>
	window.brigadir.sendCommand(item.task, {
		kind: 'answerPermission',
		id: pendingRequestId(item),
		optionId,
	});
