/**
 * spec/remote-access-and-mobile#phone-app: what the phone keeps in step with the machine — the workspace (re-read after the same session events
 * as the computer's sidebar), the quota, the link (a ping every 10 s; a drop is «підключення…», 5 s later «недоступна»).
 */
import { useEffect } from 'react';
import { onSessionEvent } from '../renderer/session-events';
import { workspaceEventKinds } from '../renderer/workspace-events';
import { sectionModules, useMobile, type SectionModule } from './store';
import type { Connection } from './connection';

export async function loadWorkspace() {
	try {
		useMobile.getState().setWorkspace(await window.brigadir.readWorkspace());
	} catch {
		// The machine is away: the cache stays and the link says so.
	}
}
/** What each section reads while its module is on. */
const readers = {
	notes: async () => ({ notes: await window.brigadir.listNotes() }),
	schedules: async () => ({ schedules: await window.brigadir.listSchedules() }),
	bots: async () => ({ bots: await window.brigadir.readBots() }),
	todo: async () => ({ todo: await window.brigadir.todoLists() }),
};
/** The newest read of a section wins: an older answer that comes later is dropped. */
const asked = { notes: 0, schedules: 0, bots: 0, todo: 0 };
/** To-do changes on their way: a read begun before one lands would put the old state back for a moment. */
let writing = 0;
export async function reload(section: SectionModule) {
	if (!useMobile.getState().modules[section]) return;
	const turn = ++asked[section];
	try {
		const value = await readers[section]();
		if (turn !== asked[section] || (section === 'todo' && writing)) return;
		useMobile.getState().setSections(value);
	} catch {
		// The machine is away: the cache stays.
	}
}
export const loadSchedules = () => reload('schedules');
/**
 * spec/remote-access-and-mobile#phone-sections: which of the machine's modules have a section here (read at sign-in and at each reconnect) and, for those
 * that are on, what they hold — re-read on every change. Away, the lists stay as they were.
 */
export async function loadSections() {
	try {
		const { notes, schedules, todo, pullRequests } = (await window.brigadir.readSettings()).settings
			.modules;
		useMobile.getState().setSections({
			// The bots have no module: the section is always there.
			modules: { notes, schedules, bots: true, todo, prs: pullRequests },
			...(notes ? {} : { notes: null }),
			...(schedules ? {} : { schedules: null }),
			...(todo ? {} : { todo: null }),
		});
		await Promise.all(sectionModules.map(reload));
	} catch {
		// The machine is away: the cache stays.
	}
}
/**
 * spec/remote-access-and-mobile#phone-todo: a to-do change — `shown` puts it on the screen at once, `send` asks the machine. The lists are read again after the
 * last change on its way, so a refused one goes back. Null when it failed.
 */
export async function writeTodo<T>(
	send: () => Promise<T>,
	shown?: () => void
): Promise<{ value: T } | null> {
	shown?.();
	writing++;
	try {
		return { value: await send() };
	} catch {
		return null;
	} finally {
		writing--;
		if (!writing) await reload('todo');
	}
}
export function useMachineSync(connection: Connection) {
	useEffect(() => {
		const { setLink, setQuota } = useMobile.getState();
		void loadSections();
		const stopSections = [
			window.brigadir.onNotesChanged(() => void reload('notes')),
			window.brigadir.onSchedulesChanged(() => void reload('schedules')),
			window.brigadir.onBotsChanged((bots) => {
				// The event carries the state: a read begun before it is older.
				asked.bots++;
				useMobile.getState().setSections({ bots });
			}),
			window.brigadir.onTodoChanged(() => void reload('todo')),
		];
		let refresh: ReturnType<typeof setTimeout> | undefined,
			away: ReturnType<typeof setTimeout> | undefined;
		void loadWorkspace();
		const readQuota = () => void window.brigadir.readQuota().then(setQuota, () => {});
		readQuota();
		const stopQuota = window.brigadir.onQuotaChanged(setQuota);
		const stopEvents = onSessionEvent(({ record }) => {
			if (record && !workspaceEventKinds.has(record.event.kind)) return;
			const wait = record?.event.kind === 'tool.changed' ? 1000 : 150;
			if (!refresh)
				refresh = setTimeout(() => {
					refresh = undefined;
					void loadWorkspace();
				}, wait);
		});
		const measure = async () => {
			const rtt = await connection.ping();
			if (rtt < 0) return;
			setLink(rtt > 300 ? 'slow' : 'on', rtt);
		};
		void measure();
		const pinger = setInterval(() => void measure(), 10_000);
		connection.onLink = (state) => {
			clearTimeout(away);
			if (state === 'down') {
				setLink('connecting');
				away = setTimeout(() => setLink('off'), 5000);
			} else {
				setLink('on');
				useMobile.getState().setSections({ links: useMobile.getState().links + 1 });
				void loadWorkspace();
				void loadSections();
				readQuota();
				void measure();
			}
		};
		// A phone woken from the lock screen reconnects and measures at once instead of waiting for the backoff or the tick.
		const wake = () => {
			if (document.visibilityState !== 'visible') return;
			void connection.wake().then(() => measure());
		};
		document.addEventListener('visibilitychange', wake);
		addEventListener('pageshow', wake);
		addEventListener('online', wake);
		return () => {
			clearTimeout(refresh);
			clearTimeout(away);
			clearInterval(pinger);
			stopQuota();
			for (const stop of stopSections) stop();
			stopEvents();
			connection.onLink = null;
			document.removeEventListener('visibilitychange', wake);
			removeEventListener('pageshow', wake);
			removeEventListener('online', wake);
		};
	}, [connection]);
}
/** «Повторити» on the offline banner: a ping now; the socket's own reconnect keeps trying meanwhile. */
export async function retryLink(connection: Connection) {
	const { setLink } = useMobile.getState();
	setLink('connecting');
	await connection.wake();
	const rtt = await connection.ping();
	if (rtt < 0) setLink('off');
	else {
		setLink(rtt > 300 ? 'slow' : 'on', rtt);
		void loadWorkspace();
		void loadSections();
	}
}
