/**
 * spec/remote-access-and-mobile#phone-more: the More tab — the machine and what is left of the limits, the sections as tiles, then this
 * phone's own settings.
 */
import { useState } from 'react';
import {
	liveWindows,
	personTasks,
	sectionCount,
	t,
	type Locale,
	type Project,
} from '@brigadir/core';
import { Switch } from '../../renderer/ui/Controls';
import { Glyph } from '../../renderer/ui/Glyph';
import { StatusTile } from '../../renderer/ui/StatusTile';
import { TitleBar } from '../ui/Nav';
import { Group, RowIcon, SectionHead, Sheet, SheetRow } from '../ui/Sheet';
import { ProjectDot, useProjects } from '../ui/Groups';
import { Icon } from '../ui/Icon';
import { SectionTiles } from '../ui/SectionTiles';
import { percent, shownWindow } from '../ui/Header';
import { back, navigate, openSheet, useRouter } from '../router';
import { useMobile, useOffline } from '../store';
import { loadWorkspace } from '../data';
import { themeName, usePush } from './HomeSheets';
import s from './More.module.css';
import screen from './Screen.module.css';

const working: readonly string[] = ['working', 'preparing'];
export function MoreScreen({ locale }: { locale: Locale }) {
	const { machine, link, quota, quotaShown, workspace, theme, lastProject } = useMobile(),
		{ projects, colors } = useProjects(),
		{ sheet } = useRouter(),
		offline = useOffline(),
		push = usePush();
	const [failed, setFailed] = useState(false);
	const agents = personTasks(workspace?.tasks ?? []).filter((task) =>
		working.includes(task.status)
	).length;
	const limits = (quota?.providers ?? []).flatMap((entry) => {
		const window =
			entry.access === 'api-key' ? null : shownWindow(entry, quotaShown[entry.provider]);
		return window && liveWindows(entry).length
			? [`${entry.provider === 'claude' ? 'Claude' : 'Codex'} ${percent(window.remaining)}%`]
			: [];
	});
	const state =
		link === 'off'
			? t(locale, 'Unavailable (machine)')
			: link === 'connecting'
				? t(locale, 'Connecting…')
				: [sectionCount(locale, 'agent', agents), ...limits].join(' · ');
	/** The project's own files are its main tree: main makes the hidden record the reads go by. */
	const files = async (project: Project) => {
		setFailed(false);
		try {
			const tree = await window.brigadir.openMainTree(project.id);
			await loadWorkspace();
			navigate({ screen: 'tool', projectId: tree.projectId, taskId: tree.id, tool: 'files' });
		} catch {
			if (sheet) back();
			setFailed(true);
		}
	};
	const nearest = projects.find((project) => project.id === lastProject) ?? projects[0];
	return (
		<div className={screen.screen} data-screen="more">
			<TitleBar title={t(locale, 'More')} />
			<div className={screen.scroll}>
				<div className={s.body}>
					<button
						type="button"
						className={s.machine}
						data-more-machine={link}
						onClick={() => openSheet({ kind: 'machine' })}>
						<StatusTile
							glyph="laptop"
							tone={link === 'off' ? 'neutral' : link === 'on' ? 'green' : 'amber'}
						/>
						<span className={s.two}>
							<b className="ell">{machine}</b>
							<small className="ell">{state}</small>
						</span>
						<Icon name="chevr" size={16} />
					</button>
					<SectionTiles
						locale={locale}
						files={
							nearest && {
								sub: projects.length > 1 ? null : nearest.name,
								disabled: offline,
								open: () =>
									projects.length > 1 ? openSheet({ kind: 'files-project' }) : void files(nearest),
							}
						}
					/>
					{failed && (
						<p className={s.failed} role="alert">
							{t(locale, 'The folder could not be read.')}
						</p>
					)}
				</div>
				<SectionHead>{t(locale, 'This phone')}</SectionHead>
				<Group flat>
					{push.offered && (
						<SheetRow
							icon={<Glyph name="bell" size={20} />}
							title={t(locale, 'Notifications')}
							tail={
								<Switch
									size="l"
									label={t(locale, 'Notifications')}
									checked={Boolean(push.on)}
									disabled={push.on === null}
									onChange={push.set}
								/>
							}
						/>
					)}
					<SheetRow
						icon={<Glyph name="gauge" size={20} />}
						title={t(locale, 'Limits')}
						chevron
						data={{ 'more-limits': '' }}
						onClick={() => openSheet({ kind: 'quota' })}
					/>
					<SheetRow
						icon={<Glyph name="settings-appearance" size={20} />}
						title={t(locale, 'Theme')}
						tail={themeName(locale, theme)}
						chevron
						onClick={() => openSheet({ kind: 'theme' })}
					/>
				</Group>
			</div>
			{sheet?.kind === 'files-project' && (
				<Sheet label={t(locale, 'Files')} title={t(locale, 'Files')} locale={locale} close={back}>
					<Group>
						{projects.map((project) => (
							<SheetRow
								key={project.id}
								icon={
									<RowIcon>
										<ProjectDot slot={colors.get(project.id) ?? 0} />
									</RowIcon>
								}
								title={project.name}
								chevron
								data={{ 'files-project': project.id }}
								onClick={() => void files(project)}
							/>
						))}
					</Group>
				</Sheet>
			)}
		</div>
	);
}
