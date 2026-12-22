/**
 * What the phone's sections share (spec/remote-access-and-mobile#phone-notes, spec/remote-access-and-mobile#phone-todo, spec/remote-access-and-mobile#phone-schedules): a
 * list grouped by project with the group's head and «+», the empty state, the sheet that picks a project, the sheet that
 * asks before deleting.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { projectColors, t, type Locale, type Project } from '@brigadir/core';
import { Button } from '../../renderer/ui/Controls';
import { Glyph, type GlyphName } from '../../renderer/ui/Glyph';
import { Group, RowIcon, Sheet, SheetRow } from './Sheet';
import { Icon } from './Icon';
import { back } from '../router';
import { useMobile } from '../store';
import sheets from '../screens/Sheets.module.css';
import s from './Groups.module.css';

const noProjects: Project[] = [];
export function useProjects() {
	const projects = useMobile((state) => state.workspace?.projects ?? noProjects);
	const colors = useMemo(() => projectColors(projects.map((project) => project.id)), [projects]);
	return { projects, colors };
}
/** Items under their projects in Home's order, «No project» first — with those of a project that is gone. */
export function groupByProject<T>(
	items: readonly T[],
	projects: readonly Project[],
	projectOf: (item: T) => string | null
): { id: string; project: Project | undefined; items: T[] }[] {
	const known = new Set(projects.map((project) => project.id));
	const at = (item: T) => {
		const id = projectOf(item);
		return id && known.has(id) ? id : '';
	};
	return [
		{ id: '', project: undefined },
		...projects.map((project) => ({ id: project.id, project })),
	]
		.map((group) => ({ ...group, items: items.filter((item) => at(item) === group.id) }))
		.filter((group) => group.items.length);
}
export function ProjectDot({ slot }: { slot: number }) {
	return <i className={s.dot} style={{ background: `var(--project-${slot})` }} />;
}
/** The section's glyph on a 30 pt tile, as a row's icon. */
export function GlyphTile({ name, tone }: { name: GlyphName; tone?: string }) {
	return (
		<RowIcon>
			<span style={{ display: 'flex', color: tone }}>
				<Glyph name={name} size={18} />
			</span>
		</RowIcon>
	);
}
export function GroupHead({
	name,
	slot,
	glyph,
	count,
	add,
}: {
	name: string;
	/** The project's color; null — «No project», which shows `glyph`. */
	slot: number | null;
	glyph: GlyphName;
	count: number;
	add?: { label: string; disabled: boolean; run(): void; data: Record<`data-${string}`, string> };
}) {
	return (
		<div className={s.head}>
			{slot === null ? <Glyph name={glyph} size={14} /> : <ProjectDot slot={slot} />}
			<span className="ell">{name}</span>
			<span className={s.headCount}>{count}</span>
			<span className={s.space} />
			{add && (
				<button
					type="button"
					className={s.headNew}
					aria-label={`${add.label} · ${name}`}
					disabled={add.disabled}
					{...add.data}
					onClick={add.run}>
					<Icon name="plus" size={20} />
				</button>
			)}
		</div>
	);
}
export function Empty({
	glyph,
	title,
	children,
}: {
	glyph: GlyphName;
	title: string;
	children?: ReactNode;
}) {
	return (
		<div className={s.empty}>
			<Glyph name={glyph} size={28} />
			<b>{title}</b>
			{children}
		</div>
	);
}
export function ProjectSheet({
	label,
	locale,
	glyph,
	value,
	choose,
	data,
}: {
	label: string;
	locale: Locale;
	glyph: GlyphName;
	value: string | null;
	choose(project: string | null): void;
	data: (id: string) => Record<string, string>;
}) {
	const { projects, colors } = useProjects();
	const chosen = projects.some((project) => project.id === value) ? value : null;
	return (
		<Sheet label={label} title={t(locale, 'Project')} locale={locale} close={back}>
			<Group>
				{[null, ...projects].map((item) => {
					const id = item?.id ?? null,
						on = id === chosen;
					return (
						<SheetRow
							key={id ?? '-'}
							icon={
								<RowIcon>
									{item ? (
										<ProjectDot slot={colors.get(item.id) ?? 0} />
									) : (
										<Glyph name={glyph} size={18} />
									)}
								</RowIcon>
							}
							title={item?.name ?? t(locale, 'No project')}
							role="menuitemradio"
							checked={on}
							selected={on}
							tail={on ? <Icon name="tick" size={18} className={s.tick} /> : undefined}
							data={data(id ?? 'none')}
							onClick={() => {
								choose(id);
								back();
							}}
						/>
					);
				})}
			</Group>
		</Sheet>
	);
}
/** Deleting asks first; a failure stays in the sheet. */
export function DeleteSheet({
	title,
	text,
	error,
	locale,
	run,
	data,
}: {
	title: string;
	text: string;
	error: string;
	locale: Locale;
	/** Deletes and leaves the screen. */ run(): Promise<void>;
	data: { sheet: Record<`data-${string}`, string>; confirm: Record<`data-${string}`, string> };
}) {
	const [state, setState] = useState<'ask' | 'busy' | 'failed'>('ask');
	return (
		<Sheet label={title} title={title} locale={locale} close={back}>
			<div {...data.sheet}>
				<p className={sheets.dialogText}>{text}</p>
				{state === 'failed' && (
					<p className={`${sheets.dialogText} ${s.failed}`} role="alert">
						{error}
					</p>
				)}
				<div className={sheets.dialogButtons} data-size="xl">
					<Button
						appearance="danger"
						className={sheets.wide}
						disabled={state === 'busy'}
						{...data.confirm}
						onClick={() => {
							setState('busy');
							void run().catch(() => setState('failed'));
						}}>
						{t(locale, 'Delete')}
					</Button>
					<Button className={sheets.wide} onClick={back}>
						{t(locale, 'Cancel')}
					</Button>
				</div>
			</div>
		</Sheet>
	);
}
