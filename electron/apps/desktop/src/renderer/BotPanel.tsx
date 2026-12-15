import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
	botNameValid,
	botPermissionLevels,
	botStartedTasks,
	botTemplate,
	brigadirBotId,
	relativeAge,
	t,
	type AgentTask,
	type BotActivity,
	type BotPanelTab,
	type BotPatch,
	type BotPermissions,
	type BotView,
	type BrigadirChatMeta,
	type Locale,
	type MessageKey,
	type Project,
} from '@brigadir/core';
import { Button, Choice, Segments, StatusGlyph, Switch } from './ui/Controls';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { EmptyState } from './ui/EmptyState';
import { Glyph, type GlyphName } from './ui/Glyph';
import { TextArea, TextInput } from './ui/Input';
import { MenuItem, MenuPopover } from './ui/Popover';
import { BotIcon, ProjectIcon } from './ui/ProjectIcon';
import { toastError } from './ui/Toast';
import { SettingsOption, SettingsRow, SettingsSection } from './SettingsForm';
import { BotAgentField } from './BotAgentField';
import { MemoryScreen } from './MemoryScreen';
import { DeleteBotDialog } from './SidebarBots';
import s from './BotPanel.module.css';
import { botName } from './bots-data';

const tabNames: Record<BotPanelTab, MessageKey> = {
	overview: 'Overview',
	triggers: 'Triggers',
	memory: 'Memory',
	settings: 'Settings',
};
/** spec/bots#permissions: each level's name and its consequence. */
export const permissionNames: Record<BotPermissions, { name: MessageKey; line: MessageKey }> = {
	read: { name: 'Read-only', line: 'Answers questions and suggests work.' },
	tasks: {
		name: 'Can start tasks',
		line: 'Starts tasks in its projects. Asks before posting to Slack.',
	},
	post: {
		name: 'Can post to Slack without asking',
		line: 'Starts tasks and posts to its Slack channels.',
	},
};
const sourceGlyphs: Record<string, GlyphName> = {
	github: 'github',
	ci: 'check-pass',
	schedule: 'schedule',
	notion: 'note',
	slack: 'slack',
};
/** spec/bots#overview: three rows of a section, then `Show all {n}`. */
const sectionRows = 3;
/**
 * spec/bots#panel: the bot panel — `Overview · Triggers · Memory · Settings` as M segments 8 px from the top and sides; they stay while
 * the panel scrolls. `wide` — the chat is hidden and the panel's content is a centred 760 px column.
 */
export function BotPanel({
	locale,
	view,
	tab,
	wide,
	lit,
	projects,
	tasks,
	brigadirChats,
	onTab,
	onOpenChat,
	onOpenTask,
	onIcon,
	onOpenSettings,
}: {
	locale: Locale;
	view: BotView;
	tab: BotPanelTab;
	wide: boolean;
	/** The memory entry `Open memory` came for. */
	lit: string | null;
	projects: readonly Project[];
	tasks: readonly AgentTask[];
	/** Brigadir's chats, for the memory rows' provenance. */
	brigadirChats: readonly BrigadirChatMeta[];
	onTab(tab: BotPanelTab): void;
	onOpenChat(chat: string): void;
	onOpenTask(task: { projectId: string; id: string }): void;
	onIcon(anchor: HTMLElement | null): void;
	/** Brigadir's own settings live in the Settings window. */
	onOpenSettings(): void;
}) {
	return (
		<div className={s.panel} data-wide={wide || undefined} data-bot-panel={view.bot.id}>
			<div className={s.tabs} data-size="m">
				<Segments
					size="m"
					stretch
					tablist
					label={t(locale, 'Bot panel')}
					value={tab}
					options={(['overview', 'triggers', 'memory', 'settings'] as const).map((value) => ({
						value,
						label: t(locale, tabNames[value]),
					}))}
					onChange={(value) => onTab(value as BotPanelTab)}
				/>
			</div>
			{tab === 'memory' ? (
				<div className={s.memory}>
					<MemoryScreen
						inPanel
						locale={locale}
						lit={lit}
						projects={projects}
						chats={[...brigadirChats, ...view.chats, ...view.archived]}
						tasks={tasks}
						onOpenChat={onOpenChat}
						onOpenTask={onOpenTask}
					/>
				</div>
			) : (
				<div className={s.scroll}>
					<div className={s.column}>
						{tab === 'overview' && (
							<Overview
								locale={locale}
								view={view}
								tasks={tasks}
								projects={projects}
								onOpenChat={onOpenChat}
								onOpenTask={onOpenTask}
							/>
						)}
						{tab === 'triggers' && (
							<EmptyState glyph="schedule" title={t(locale, 'No triggers yet')} />
						)}
						{tab === 'settings' &&
							(view.bot.id === brigadirBotId ? (
								<BrigadirSettings locale={locale} view={view} onOpenSettings={onOpenSettings} />
							) : (
								<BotSettings locale={locale} view={view} projects={projects} onIcon={onIcon} />
							))}
					</div>
				</div>
			)}
		</div>
	);
}
/** A section of Overview: its name and count, its rows; three until `Show all {n}`. */
function Section({
	locale,
	title,
	rows,
	data,
}: {
	locale: Locale;
	title: string;
	rows: ReactNode[];
	data: string;
}) {
	const [all, setAll] = useState(false);
	if (!rows.length) return null;
	return (
		<section className={s.section} data-bot-section={data}>
			<h3 className={s.sectionTitle}>
				{title} · {new Intl.NumberFormat(locale).format(rows.length)}
			</h3>
			{all ? rows : rows.slice(0, sectionRows)}
			{!all && rows.length > sectionRows && (
				<button type="button" className={s.showAll} onClick={() => setAll(true)}>
					{t(locale, 'Show all {n}').replace(
						'{n}',
						new Intl.NumberFormat(locale).format(rows.length)
					)}
				</button>
			)}
		</section>
	);
}
function Overview({
	locale,
	view,
	tasks,
	projects,
	onOpenChat,
	onOpenTask,
}: {
	locale: Locale;
	view: BotView;
	tasks: readonly AgentTask[];
	projects: readonly Project[];
	onOpenChat(chat: string): void;
	onOpenTask(task: { projectId: string; id: string }): void;
}) {
	const projectName = (id: string) => projects.find((item) => item.id === id)?.name ?? '';
	const time = (at: string) => (
		<time className={s.time} dateTime={at}>
			{relativeAge(locale, at)}
		</time>
	);
	const open = (entry: BotActivity) =>
		entry.task ? onOpenTask(entry.task) : entry.chat ? onOpenChat(entry.chat) : undefined;
	const recent = view.activity.map((entry, index) => (
		<button
			key={`${entry.at}-${index}`}
			type="button"
			className={s.row}
			data-bot-activity={entry.kind}
			onClick={() => open(entry)}>
			<Glyph name={entry.kind === 'failed' ? 'check-fail' : 'check-pass'} size={14} />
			<span className={s.copy}>
				<b>{entry.outcome}</b>
				<small>
					{[entry.task ? projectName(entry.task.projectId) : '', entry.destination ?? '']
						.filter(Boolean)
						.join(' · ')}
				</small>
			</span>
			{time(entry.at)}
		</button>
	));
	// In progress: tasks the bot started that are still live.
	const live = botStartedTasks(view.activity).flatMap((key) => {
		const task = tasks.find((item) => item.projectId === key.projectId && item.id === key.id);
		return task && !task.archived && task.status !== 'done' ? [task] : [];
	});
	const progress = live.map((task) => (
		<button
			key={`${task.projectId}/${task.id}`}
			type="button"
			className={s.row}
			data-bot-task={task.id}
			onClick={() => onOpenTask({ projectId: task.projectId, id: task.id })}>
			<StatusGlyph status={task.status} size={14} />
			<span className={s.copy}>
				<b>{task.title}</b>
				<small>{projectName(task.projectId)}</small>
			</span>
		</button>
	));
	// spec/bots#templates: the template's triggers, off until the person turns them on (spec/bots#triggers).
	const triggers = botTemplate(view.bot.template).triggers.map((trigger) => (
		<div key={trigger.name} className={s.row} data-bot-trigger={trigger.name} data-size="s">
			<Glyph name={sourceGlyphs[trigger.source] ?? 'schedule'} size={14} />
			<span className={s.copy}>
				<span>{t(locale, trigger.name).replace('{bot}', view.bot.name)}</span>
				<small>{t(locale, trigger.line)}</small>
			</span>
			<Switch label={t(locale, trigger.name)} checked={false} disabled onChange={() => {}} />
		</div>
	));
	if (!recent.length && !progress.length && !triggers.length)
		return <EmptyState glyph="bots" title={t(locale, 'Nothing here yet')} />;
	return (
		<>
			<Section locale={locale} title={t(locale, 'Recent activity')} rows={recent} data="activity" />
			<Section locale={locale} title={t(locale, 'In progress')} rows={progress} data="progress" />
			<Section locale={locale} title={t(locale, 'Triggers')} rows={triggers} data="triggers" />
		</>
	);
}
/** spec/bots#bot-settings: Brigadir's own settings are in the Settings window; here only `Pause bot` and why it cannot be deleted. */
function BrigadirSettings({
	locale,
	view,
	onOpenSettings,
}: {
	locale: Locale;
	view: BotView;
	onOpenSettings(): void;
}) {
	return (
		<>
			<SettingsSection title={t(locale, 'Bot')}>
				<SettingsRow label={t(locale, 'Icon')}>
					<BotIcon bot={view.bot} size={22} />
				</SettingsRow>
				<SettingsRow label={t(locale, 'Name')}>
					<span className={s.value}>{botName(view.bot, locale)}</span>
				</SettingsRow>
				<SettingsRow label={t(locale, 'Agent')}>
					<Button variant="ghost" onClick={onOpenSettings}>
						{t(locale, 'Open Settings')}
					</Button>
				</SettingsRow>
			</SettingsSection>
			<Management locale={locale} view={view} />
		</>
	);
}
/** spec/bots#bot-settings: every field saves at once; a change that widens what the bot may do asks first. */
function BotSettings({
	locale,
	view,
	projects,
	onIcon,
}: {
	locale: Locale;
	view: BotView;
	projects: readonly Project[];
	onIcon(anchor: HTMLElement | null): void;
}) {
	const { bot } = view,
		[name, setName] = useState(bot.name),
		[instructions, setInstructions] = useState(bot.instructions),
		[widen, setWiden] = useState<{ patch: BotPatch; title: string; text: string } | null>(null),
		[adding, setAdding] = useState(false),
		change = useRef<HTMLButtonElement>(null),
		add = useRef<HTMLButtonElement>(null);
	useEffect(() => setName(bot.name), [bot.id, bot.name]);
	useEffect(() => setInstructions(bot.instructions), [bot.id, bot.instructions]);
	const save = (patch: BotPatch) =>
		window.brigadir
			.botAction({ kind: 'update', id: bot.id, patch })
			.catch(() => toastError(t(locale, 'Could not change the bot.')));
	const saveName = () => {
		const next = name.trim();
		if (next === bot.name) return;
		if (!botNameValid(next)) {
			setName(bot.name);
			return;
		}
		void save({ name: next });
	};
	const level = (value: BotPermissions) => botPermissionLevels.indexOf(value);
	const permission = (value: BotPermissions) => {
		if (value === bot.permissions) return;
		if (level(value) > level(bot.permissions))
			setWiden({
				patch: { permissions: value },
				title: t(locale, 'Let {bot} do more?').replace('{bot}', bot.name),
				text: `${t(locale, permissionNames[value].name)}: ${t(locale, permissionNames[value].line)}`,
			});
		else void save({ permissions: value });
	};
	const free = projects.filter((project) => !bot.projects.includes(project.id));
	return (
		<>
			<SettingsSection title={t(locale, 'Bot')}>
				<SettingsRow
					label={t(locale, 'Icon')}
					hint={
						bot.icon?.kind === 'lucide' && bot.icon.by === 'agent'
							? t(locale, 'Picked by the agent')
							: undefined
					}>
					<span className={s.iconRow}>
						<BotIcon bot={bot} size={22} />
						<Button ref={change} onClick={() => onIcon(change.current)}>
							{t(locale, 'Change…')}
						</Button>
					</span>
				</SettingsRow>
				<SettingsRow label={t(locale, 'Name')}>
					<TextInput
						aria-label={t(locale, 'Name')}
						value={name}
						maxLength={40}
						onChange={(event) => setName(event.target.value)}
						onBlur={saveName}
						onKeyDown={(event) => {
							if (event.key === 'Enter') event.currentTarget.blur();
							if (event.key === 'Escape') setName(bot.name);
						}}
					/>
				</SettingsRow>
				<div className={s.instructions}>
					<span className={s.fieldLabel}>{t(locale, 'Instructions')}</span>
					<TextArea
						aria-label={t(locale, 'Instructions')}
						value={instructions}
						rows={4}
						onChange={(event) => setInstructions(event.target.value)}
						onBlur={() => instructions !== bot.instructions && void save({ instructions })}
					/>
				</div>
			</SettingsSection>
			<SettingsSection title={t(locale, 'Projects')}>
				<div className={s.chips}>
					{bot.projects.map((id) => {
						const project = projects.find((item) => item.id === id);
						return (
							<button
								key={id}
								type="button"
								className={s.chip}
								aria-label={`${t(locale, 'Remove')} · ${project?.name ?? id}`}
								onClick={() => void save({ projects: bot.projects.filter((item) => item !== id) })}>
								<Glyph name="close" size={9} />
								{project?.name ?? id}
							</button>
						);
					})}
					{free.length > 0 && (
						<Button ref={add} size="s" onClick={() => setAdding(true)}>
							<Glyph name="folder" size={12} />
							{t(locale, 'Add project…')}
						</Button>
					)}
				</div>
				<MenuPopover
					open={adding}
					onClose={() => setAdding(false)}
					anchor={add}
					label={t(locale, 'Add project…')}
					locale={locale}>
					{free.map((project) => (
						<MenuItem
							key={project.id}
							icon={<ProjectIcon project={project} slot={projects.indexOf(project)} size={14} />}
							onSelect={() =>
								setWiden({
									patch: { projects: [...bot.projects, project.id] },
									title: t(locale, 'Let {bot} do more?').replace('{bot}', bot.name),
									text: t(locale, '{bot} will read {project} and start tasks there.')
										.replace('{bot}', bot.name)
										.replace('{project}', project.name),
								})
							}>
							{project.name}
						</MenuItem>
					))}
				</MenuPopover>
			</SettingsSection>
			<SettingsSection title={t(locale, 'Agent')}>
				<SettingsRow label={t(locale, 'Agent')}>
					<BotAgentField
						locale={locale}
						value={bot.agent}
						onChange={(agent) => void save({ agent })}
					/>
				</SettingsRow>
			</SettingsSection>
			<SettingsSection title={t(locale, 'Slack')}>
				<SettingsRow label={t(locale, 'Slack app')}>
					<Segments
						size="s"
						label={t(locale, 'Slack app')}
						value={bot.slack.mode}
						options={[
							{ value: 'brigadir', label: t(locale, 'Through Brigadir') },
							{ value: 'own', label: t(locale, 'Own Slack app') },
						]}
						onChange={(value) => void save({ slack: value as 'brigadir' | 'own' })}
					/>
				</SettingsRow>
			</SettingsSection>
			<SettingsSection title={t(locale, 'Permissions')} role="radiogroup">
				{botPermissionLevels.map((value) => (
					<SettingsOption
						key={value}
						title={t(locale, permissionNames[value].name)}
						detail={t(locale, permissionNames[value].line)}>
						<Choice
							type="radio"
							name={`bot-permissions-${bot.id}`}
							label={t(locale, permissionNames[value].name)}
							checked={bot.permissions === value}
							onChange={() => permission(value)}
						/>
					</SettingsOption>
				))}
			</SettingsSection>
			<Management locale={locale} view={view} />
			{widen && (
				<ConfirmDialog
					title={widen.title}
					locale={locale}
					action={t(locale, 'Allow')}
					error={t(locale, 'Could not change the bot.')}
					cancel={() => setWiden(null)}
					confirm={async () => {
						await window.brigadir.botAction({ kind: 'update', id: bot.id, patch: widen.patch });
						setWiden(null);
					}}>
					{widen.text}
				</ConfirmDialog>
			)}
		</>
	);
}
/** spec/bots#lifecycle: `Duplicate bot…`, `Pause bot` / `Resume bot`, `Delete bot…`; Brigadir has only the pause. */
function Management({ locale, view }: { locale: Locale; view: BotView }) {
	const { bot } = view,
		brigadir = bot.id === brigadirBotId,
		[deleting, setDeleting] = useState(false);
	const act = (action: Parameters<typeof window.brigadir.botAction>[0]) =>
		void window.brigadir
			.botAction(action)
			.catch(() => toastError(t(locale, 'Could not change the bot.')));
	return (
		<SettingsSection
			title={t(locale, 'Bot management')}
			footnote={
				brigadir ? t(locale, 'Brigadir is the main bot: it cannot be deleted.') : undefined
			}>
			<div className={s.management} data-size="s">
				{!brigadir && (
					<Button onClick={() => act({ kind: 'duplicate', id: bot.id })}>
						{t(locale, 'Duplicate bot…')}
					</Button>
				)}
				<Button onClick={() => act({ kind: 'pause', id: bot.id, paused: !bot.paused })}>
					{t(locale, bot.paused ? 'Resume bot' : 'Pause bot')}
				</Button>
				{!brigadir && (
					<Button appearance="danger" onClick={() => setDeleting(true)}>
						{t(locale, 'Delete bot…')}
					</Button>
				)}
			</div>
			{deleting && (
				<DeleteBotDialog
					locale={locale}
					view={view}
					close={() => setDeleting(false)}
					deleted={() => {}}
				/>
			)}
		</SettingsSection>
	);
}
