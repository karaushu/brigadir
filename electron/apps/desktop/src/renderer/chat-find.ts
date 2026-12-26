import { create } from 'zustand';
import type { TaskKey } from '@brigadir/core';

/** spec/search-menus-and-commands#search-chats: a chat found by its text opens with Find on that text. */
export const useChatFind = create<{ asked: { task: string; query: string } | null }>(() => ({
	asked: null,
}));
const idOf = (key: TaskKey) => `${key.projectId}/${key.id}`;
export function findInChat(key: TaskKey, query: string) {
	useChatFind.setState({ asked: { task: idOf(key), query } });
}
/** The query to open Find with in this task's chat, once. */
export const askedFind = (
	asked: { task: string; query: string } | null,
	key: TaskKey
): string | null => (asked?.task === idOf(key) ? asked.query : null);
export const chatFindTaken = () => useChatFind.setState({ asked: null });
