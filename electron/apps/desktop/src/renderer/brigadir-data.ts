import { useEffect, useState } from 'react';
import type {
	BrigadirChatMeta,
	BrigadirChatRow,
	BrigadirSetupState,
	MemoryDoc,
} from '@brigadir/core';

/** spec/settings-modules-and-onboarding#brigadir-chat-entry: the section's chats and setups, kept in step with main by `brigadir:event`. */
export function useBrigadirList() {
	const [list, setList] = useState<{
		chats: BrigadirChatMeta[];
		archived: BrigadirChatMeta[];
		setups: BrigadirSetupState[];
	} | null>(null);
	useEffect(() => {
		let active = true;
		const off = window.brigadir.onBrigadirEvent((event) => {
			if (event.kind === 'list')
				setList({ chats: event.chats, archived: event.archived, setups: event.setups });
		});
		void window.brigadir.readBrigadirChats().then(
			(value) => active && setList(value),
			() => active && setList({ chats: [], archived: [], setups: [] })
		);
		return () => {
			active = false;
			off();
		};
	}, []);
	return list;
}
/**
 * One chat's rows and whether its agent answers now; rows that arrive while it loads are kept. `again` — the phone's link: with a
 * new value the chat is read again and the rows it has stay meanwhile. `failed`: the last read did not work.
 */
export function useBrigadirChat(id: string | null, again: unknown = null) {
	const [rows, setRows] = useState<BrigadirChatRow[] | null>(null),
		[busy, setBusy] = useState(false),
		[title, setTitle] = useState(''),
		[project, setProject] = useState<string | null>(null),
		[failed, setFailed] = useState(false);
	useEffect(() => {
		setRows(null);
		setBusy(false);
		setTitle('');
		setProject(null);
		setFailed(false);
	}, [id]);
	useEffect(() => {
		if (!id) return;
		let active = true,
			loaded = false;
		const pending: BrigadirChatRow[] = [];
		const off = window.brigadir.onBrigadirEvent((event) => {
			if (event.kind === 'list') {
				const meta = event.chats.find((chat) => chat.id === id);
				if (meta) {
					setTitle(meta.title);
					setProject(meta.project ?? null);
				}
				return;
			}
			if (event.kind === 'open-bot' || event.id !== id) return;
			if (event.kind === 'busy') setBusy(event.busy);
			else if (loaded)
				setRows((current) =>
					current && !current.some((row) => row.seq === event.row.seq)
						? [...current, event.row]
						: current
				);
			else pending.push(event.row);
		});
		void window.brigadir.readBrigadirChat(id).then(
			(state) => {
				if (!active) return;
				loaded = true;
				const known = new Set(state.rows.map((row) => row.seq));
				setRows([...state.rows, ...pending.filter((row) => !known.has(row.seq))]);
				setBusy(state.busy);
				setTitle((current) => current || state.meta.title);
				setProject(state.meta.project ?? null);
				setFailed(false);
			},
			() => {
				if (!active) return;
				setRows((current) => current ?? []);
				setFailed(true);
			}
		);
		return () => {
			active = false;
			off();
		};
	}, [id, again]);
	return { rows, busy, title, project, failed };
}
/**
 * spec/settings-modules-and-onboarding#memory-store: Brigadir memory as main keeps it, in step with `memory:changed`; null while it loads.
 * Each subscription is scoped so a late read or broadcast cannot replace a different bot’s layer.
 */
export function useBrigadirMemory(
	active = true,
	bot: string | null = null
): (MemoryDoc & { error?: boolean }) | null {
	const [state, setState] = useState<{
		bot: string | null;
		doc: MemoryDoc & { error?: boolean };
	} | null>(null);
	useEffect(() => {
		if (!active) return;
		let current = true,
			changed = false;
		const off = window.brigadir.onMemoryChanged((doc) => {
			if ((doc.bot ?? null) !== bot) return;
			changed = true;
			setState({ bot, doc });
		});
		void window.brigadir.readMemory(bot).then(
			(doc) => {
				if (current && !changed) setState({ bot, doc });
			},
			() => {
				if (current && !changed)
					setState({ bot, doc: { schemaVersion: 1, entries: [], error: true } });
			}
		);
		return () => {
			current = false;
			off();
		};
	}, [active, bot]);
	return active && state?.bot === bot ? state.doc : null;
}
