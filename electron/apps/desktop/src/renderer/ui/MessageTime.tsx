import { formatDateTime, formatTime } from '@brigadir/core';
import s from './MessageTime.module.css';

/**
 * spec/chat#message-time: when the person sent a message, left of its bubble. It takes no room in the log: the bubble is its positioned
 * parent and leaves it 44 px. It is not part of the message's text: not selected, copied or found.
 */
export function MessageTime({ at }: { at: string | number }) {
	const moment = new Date(at);
	if (Number.isNaN(moment.getTime())) return null;
	return (
		<time
			className={s.time}
			dateTime={moment.toISOString()}
			title={formatDateTime(moment)}
			data-message-time>
			{formatTime(moment)}
		</time>
	);
}
