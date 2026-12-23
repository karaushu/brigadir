import { useRef, useState, type ReactNode } from 'react';
import { t, tabCount, type Locale } from '@brigadir/core';
import { Button, Chevron } from './ui/Controls';
import { MenuItem, MenuList, MenuSection, Popover } from './ui/Popover';
import { SearchField } from './ui/PanelSearch';
import styles from './TabsMenu.module.css';

export type TabsMenuRow = {
	id: string;
	name: string;
	/** The folder of a file, the number of a PR; searched too. */ detail?: string | undefined;
	icon: ReactNode;
	dirty: boolean;
	agent: boolean;
	shown: boolean;
	run(): void;
};
/**
 * spec/task-window-workspace#tabs-in-the-toolbar: every tab of the work area behind one button — `N more` after a strip that
 * hides tabs past its edges, `N tabs` in the place of a hidden work area.
 */
export function TabsMenu({
	locale,
	hidden,
	groups,
}: {
	locale: Locale;
	/** Tabs out of the strip's view; null — the work area itself is hidden. */ hidden: number | null;
	groups: { id: string; rows: TabsMenuRow[] }[];
}) {
	const [open, setOpen] = useState(false),
		[query, setQuery] = useState(''),
		anchor = useRef<HTMLButtonElement>(null),
		search = useRef<HTMLInputElement>(null);
	const rows = groups.flatMap((group) => group.rows),
		agent = rows.some((row) => row.agent),
		dirty = rows.some((row) => row.dirty);
	const wanted = query.trim().toLocaleLowerCase(),
		found = groups
			.map((group, index) => ({
				...group,
				number: index + 1,
				rows: group.rows.filter((row) =>
					`${row.name} ${row.detail ?? ''}`.toLocaleLowerCase().includes(wanted)
				),
			}))
			.filter((group) => group.rows.length > 0);
	const text =
		hidden === null
			? tabCount(locale, rows.length)
			: t(locale, '{count} more (tabs)').replace(
					'{count}',
					new Intl.NumberFormat(locale).format(hidden)
				);
	const note =
		hidden !== null
			? null
			: agent
				? t(locale, 'Agent in the browser')
				: dirty
					? t(locale, 'Unsaved changes in a tab')
					: null;
	const close = () => {
		setOpen(false);
		setQuery('');
	};
	const pick = (row: TabsMenuRow) => {
		close();
		row.run();
	};
	return (
		<>
			<Button
				ref={anchor}
				size={hidden === null ? 'm' : 's'}
				variant={hidden === null ? 'soft' : 'ghost'}
				className={styles.button}
				data-tabs-menu={hidden === null ? 'all' : 'more'}
				aria-label={`${text}${note ? ` · ${note}` : ''}`}
				title={t(locale, 'All tabs')}
				aria-haspopup="dialog"
				aria-expanded={open}
				onClick={() => (open ? close() : setOpen(true))}>
				{text}
				{note && <span className={styles.dot} data-agent={agent || undefined} aria-hidden="true" />}
				<Chevron />
			</Button>
			<Popover
				open={open}
				onClose={close}
				anchor={anchor}
				label={t(locale, 'All tabs')}
				title={t(locale, 'All tabs')}
				locale={locale}
				width={320}
				initialFocus={(popover) => popover.querySelector<HTMLElement>('input')}>
				<div className={styles.content}>
					<SearchField
						locale={locale}
						label={t(locale, 'Search tabs')}
						value={query}
						inputRef={search}
						size="m"
						className={styles.search}
						onChange={setQuery}
						onKeyDown={(event) => {
							if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
								event.preventDefault();
								const first = found[0]?.rows[0];
								if (first) pick(first);
							} else if (event.key === 'ArrowDown') {
								event.preventDefault();
								event.currentTarget
									.closest('[data-tabs-list]')
									?.querySelector<HTMLElement>('[role=menuitem]')
									?.focus({ preventScroll: true });
							}
						}}
						data-tabs-search
					/>
					<MenuList label={t(locale, 'All tabs')} before={search}>
						{found.map((group) => (
							<div key={group.id} role="presentation">
								{groups.length > 1 && (
									<MenuSection>
										{t(locale, 'Tab group {number}').replace('{number}', String(group.number))}
									</MenuSection>
								)}
								{group.rows.map((row) => (
									<MenuItem
										key={row.id}
										icon={row.icon}
										data-tab-row={row.id}
										data-shown={row.shown || undefined}
										title={row.detail ? `${row.detail} · ${row.name}` : row.name}
										tail={
											row.agent || row.dirty ? (
												<span
													className={styles.dot}
													data-agent={row.agent || undefined}
													role="img"
													aria-label={t(
														locale,
														row.agent ? 'Agent in the browser' : 'Unsaved changes in a tab'
													)}
												/>
											) : undefined
										}
										onSelect={() => pick(row)}>
										<span className={styles.row}>
											<span className={styles.name}>{row.name}</span>
											{row.detail && <span className={styles.detail}>{row.detail}</span>}
										</span>
									</MenuItem>
								))}
							</div>
						))}
						{!found.length && <p className={styles.empty}>{t(locale, 'No tabs match')}</p>}
					</MenuList>
				</div>
			</Popover>
		</>
	);
}
