import { ReviewerSettings } from './ReviewerSettings';
import { useEffect, useRef, useState } from 'react';
import {
	botLimits,
	botNameValid,
	botPermissionLevels,
	brigadirBotId,
	t,
	type AgentTask,
	type BotPanelTab,
	type BotPatch,
	type BotPermissions,
	type BotView,
	type BrigadirChatMeta,
	type Locale,
	type MessageKey,
	type Project,
} from '@brigadir/core';
import { Button, Switch, Chip, IconButton, Choice, Segments } from './ui/Controls';
import { ConfirmDialog } from './ui/ConfirmDialog';

import { Glyph } from './ui/Glyph';
import { TextArea, TextInput } from './ui/Input';
import { MenuItem, MenuPopover } from './ui/Popover';
import { BotIcon, ProjectIcon } from './ui/ProjectIcon';
import { toastError } from './ui/Toast';
import { SettingsOption, SettingsRow, SettingsSection } from './SettingsForm';
import { SlackPeople } from './ui/SlackPeople';
import { BotAgentField } from './BotAgentField';
import { TriggerPanel } from './BotTriggers';
import { BotOverview } from './BotOverview';
import { useBrigadirMemory } from './brigadir-data';
import { memoryActive } from '@brigadir/core';
import memoryStyle from './MemoryScreen.module.css';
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
/**
 * spec/bots#panel: the bot panel — `Overview · Triggers · Memory · Settings` as M segments 8 px from the top and sides; they stay while
 * the panel scrolls. `wide` — the chat is hidden and the panel's content is a centred 760 px column.
 */
export function BotPanel({
	bots,
	onOpenBot,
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
	onOpenSlack,
	onAutonomy,
	onShowSetup,
}: {
	locale: Locale;
	bots: readonly BotView[];
	onOpenBot(id: string, chat: string | null): void;
	view: BotView;
	tab: BotPanelTab;
	wide: boolean;
	/** The memory entry `Open memory` came for. */
	lit: string | null;
	projects: readonly Project[];
	tasks: readonly AgentTask[];
	/** All chats, for the memory rows’ provenance. */
	brigadirChats: readonly BrigadirChatMeta[];
	onTab(tab: BotPanelTab): void;
	onOpenChat(chat: string): void;
	onOpenTask(task: { projectId: string; id: string }): void;
	onIcon(anchor: HTMLElement | null): void;
	/** Brigadir's own settings live in the Settings window. */
	onOpenSettings(): void;
	onOpenSlack(): void;
	onAutonomy?(): void;
	onShowSetup(): void;
}) {
	const shared = useBrigadirMemory(),
		own = useBrigadirMemory(true, view.bot.id);
	const unseen = [shared, own].some((doc) =>
		doc?.entries.some((entry) => memoryActive(entry) && !entry.seen)
	);
	return (
		<div className={s.panel} data-wide={wide || undefined} data-bot-panel={view.bot.id}>
			<div className={s.tabs} data-size="m">
				<Segments
					stretch
					fitLabels
					tablist
					label={t(locale, 'Bot panel')}
					value={tab}
					options={(['overview', 'triggers', 'memory', 'settings'] as const).map((value) => ({
						value,
						label: t(locale, tabNames[value]),
						badge:
							value === 'memory' && unseen ? (
								<i className={memoryStyle.dot} aria-label={t(locale, 'New')} />
							) : null,
					}))}
					onChange={(value) => onTab(value as BotPanelTab)}
				/>
			</div>
			{tab === 'triggers' ? (
				<TriggerPanel />
			) : tab === 'memory' ? (
				<div className={s.memory}>
					<MemoryScreen
						inPanel
						bot={view.bot}
						locale={locale}
						lit={lit}
						projects={projects}
						chats={brigadirChats}
						tasks={tasks}
						onOpenChat={onOpenChat}
						onOpenTask={onOpenTask}
					/>
				</div>
			) : (
				<div className={s.scroll} key={tab}>
					<div className={s.column} data-settings={tab === 'settings' || undefined}>
						{tab === 'overview' && (
							<BotOverview
								onOpenSlack={onOpenSlack}
								bots={bots}
								onOpenBot={onOpenBot}
								wide={wide}
								onTriggers={() => onTab('triggers')}
								locale={locale}
								view={view}
								tasks={tasks}
								projects={projects}
								onOpenChat={onOpenChat}
								onOpenTask={onOpenTask}
							/>
						)}

						{tab === 'settings' &&
							(view.bot.id === brigadirBotId ? (
								<BrigadirSettings locale={locale} view={view} onOpenSettings={onOpenSettings} />
							) : (
								<BotSettings
									onAutonomy={() => onAutonomy?.()}
									onOpenSlack={onOpenSlack}
									onShowSetup={onShowSetup}
									locale={locale}
									view={view}
									projects={projects}
									onIcon={onIcon}
								/>
							))}
					</div>
				</div>
			)}
		</div>
	);
}
/** spec/bots#bot-settings: both Brigadir and project bots can check for suggestions. */
function Checks({ locale, view }: { locale: Locale; view: BotView }) {
	const label = t(locale, 'Scheduled checks');
	return (
		<SettingsSection title={t(locale, 'Suggestions')}>
			<SettingsRow label={label} hint={t(locale, 'Once a day while Brigadir is open.')}>
				<Switch
					checked={view.bot.scheduledChecks}
					label={label}
					onChange={(scheduledChecks) =>
						void window.brigadir
							.botAction({ kind: 'update', id: view.bot.id, patch: { scheduledChecks } })
							.catch(() => toastError(t(locale, 'Could not change the bot.')))
					}
				/>
			</SettingsRow>
		</SettingsSection>
	);
}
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
				<SettingsRow size="m" label={t(locale, 'Icon')}>
					<BotIcon bot={view.bot} size={28} />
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
			<Checks locale={locale} view={view} />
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
	onOpenSlack,
	onAutonomy,
	onShowSetup,
}: {
	locale: Locale;
	view: BotView;
	projects: readonly Project[];
	onIcon(anchor: HTMLElement | null): void;
	onOpenSlack(): void;
	onAutonomy?(): void;
	onShowSetup(): void;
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
	const actSlack = (action: 'add' | 'remove' | 'disconnect' | 'continue', member = '') => {
		void window.brigadir
			.botAction({
				kind: 'slack',
				id: bot.id,
				...(action === 'add' || action === 'remove' ? { action, member } : { action }),
			})
			.then((ok) => {
				if (ok && (action === 'continue' || action === 'disconnect')) onShowSetup();
				if (!ok) toastError(t(locale, 'Could not change the bot.'));
			})
			.catch(() => toastError(t(locale, 'Could not change the bot.')));
	};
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
					size="m"
					label={t(locale, 'Icon')}
					hint={
						bot.icon?.kind === 'lucide' && bot.icon.by === 'agent'
							? t(locale, 'Picked by the agent')
							: undefined
					}>
					<span className={s.iconRow}>
						<IconButton
							label={t(locale, 'Bot icon') + ' · ' + bot.name}
							onClick={(event) => onIcon(event.currentTarget)}>
							<BotIcon bot={bot} size={28} />
						</IconButton>
						<Button ref={change} onClick={() => onIcon(change.current)}>
							{t(locale, 'Change…')}
						</Button>
					</span>
				</SettingsRow>
				<SettingsRow label={t(locale, 'Name')}>
					<TextInput
						className={s.name}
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
						layout="compact"
						rows={2}
						onChange={(event) => setInstructions(event.target.value)}
						onBlur={() => instructions !== bot.instructions && void save({ instructions })}
					/>
				</div>
			</SettingsSection>
			<SettingsSection title={t(locale, 'Projects')}>
				<div className={s.chips} data-size="s">
					{!projects.length && !bot.projects.length && (
						<span className={s.value}>{t(locale, 'No projects')}</span>
					)}
					{bot.projects.map((id) => {
						const project = projects.find((item) => item.id === id);
						return (
							<Chip
								key={id}
								tone="selected"
								aria-label={`${t(locale, 'Remove')} · ${project?.name ?? id}`}
								onClick={() => void save({ projects: bot.projects.filter((item) => item !== id) })}>
								<Glyph name="close" size={9} />
								{project?.name ?? id}
							</Chip>
						);
					})}
					{free.length > 0 && (
						<Button ref={add} onClick={() => setAdding(true)}>
							<Glyph name="plus" size={12} />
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
			{bot.template === 'prReviewer' && (
				<ReviewerSettings
					view={view}
					locale={locale}
					projects={projects}
					autonomy={() => onAutonomy?.()}
					save={(settings, confirm) =>
						confirm
							? setWiden({
									patch: { settings },
									title: t(locale, 'Let {bot} do more?').replace('{bot}', bot.name),
									text: confirm,
								})
							: void save({ settings })
					}
				/>
			)}
			<SettingsSection title={t(locale, 'Agent')}>
				<SettingsRow label={t(locale, 'Agent')}>
					<BotAgentField
						locale={locale}
						value={bot.agent}
						onChange={(agent) => void save({ agent })}
					/>
				</SettingsRow>
			</SettingsSection>
			<SettingsSection title={t(locale, 'Slack')} role="radiogroup">
				{(['brigadir', 'own'] as const).map((mode) => {
					const label = t(locale, mode === 'brigadir' ? 'Through Brigadir' : 'Own Slack app');
					return (
						<SettingsOption
							key={mode}
							title={label}
							detail={t(
								locale,
								mode === 'brigadir'
									? 'People reach {bot} by asking Brigadir in Slack.'
									: '{bot} gets its own Slack app: its first chat walks you through it.'
							).replace('{bot}', bot.name)}>
							<Choice
								type="radio"
								name={'bot-slack-' + bot.id}
								label={label}
								checked={bot.slack.mode === mode}
								onChange={() => void save({ slack: mode })}
							/>
						</SettingsOption>
					);
				})}
				{bot.slack.mode === 'own' && (
					<>
						{bot.slack.handle && (
							<SettingsRow label={t(locale, 'Slack handle')}>@{bot.slack.handle}</SettingsRow>
						)}
						{bot.slack.team && (
							<SettingsRow label={t(locale, 'Slack workspace')}>{bot.slack.team}</SettingsRow>
						)}
						<SettingsRow label={t(locale, view.slack?.state ?? 'Offline')}>
							{view.slack?.enabled === false ? (
								<Button onClick={onOpenSlack}>{t(locale, 'Open Slack settings')}</Button>
							) : bot.slack.step === 'done' && !view.slack?.replace ? (
								<Button disabled={!!view.slack?.checking} onClick={() => actSlack('disconnect')}>
									{t(locale, 'Disconnect Slack')}
								</Button>
							) : (
								<Button onClick={() => actSlack('continue')}>{t(locale, 'Continue setup')}</Button>
							)}
						</SettingsRow>
						{(view.slack?.enabled === false || bot.slack.step !== 'done' || view.slack?.replace) &&
							bot.slack.appId && (
								<SettingsRow label={t(locale, 'Slack app')}>
									<Button disabled={!!view.slack?.checking} onClick={() => actSlack('disconnect')}>
										{t(locale, 'Disconnect Slack')}
									</Button>
								</SettingsRow>
							)}
					</>
				)}
			</SettingsSection>
			{bot.slack.mode === 'own' ? (
				<SettingsSection title={t(locale, 'Slack access')}>
					<SlackPeople
						Row={SettingsRow}
						key={bot.id}
						locale={locale}
						busy={!!view.slack?.checking}
						owner={bot.slack.memberId ?? null}
						limit={botLimits.people}
						people={bot.access.people}
						add={(member) => actSlack('add', member)}
						remove={(member) => actSlack('remove', member)}
					/>
				</SettingsSection>
			) : (
				<SettingsSection title={t(locale, 'Slack access')}>
					<SettingsRow label={t(locale, 'Brigadir’s Slack access')}>
						<Button variant="ghost" appearance="primary" onClick={onOpenSlack}>
							{t(locale, 'Open Settings')}
						</Button>
					</SettingsRow>
				</SettingsSection>
			)}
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
			<Checks locale={locale} view={view} />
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
			{!brigadir && (
				<SettingsRow label={t(locale, 'Duplicate bot…')}>
					<Button onClick={() => act({ kind: 'duplicate', id: bot.id })}>
						{t(locale, 'Duplicate…')}
					</Button>
				</SettingsRow>
			)}
			<SettingsRow label={t(locale, bot.paused ? 'Resume bot' : 'Pause bot')}>
				<Button onClick={() => act({ kind: 'pause', id: bot.id, paused: !bot.paused })}>
					{t(locale, bot.paused ? 'Resume (schedule)' : 'Pause')}
				</Button>
			</SettingsRow>
			{!brigadir && (
				<SettingsRow label={t(locale, 'Delete bot…')}>
					<Button appearance="danger" variant="outline" onClick={() => setDeleting(true)}>
						{t(locale, 'Delete…')}
					</Button>
				</SettingsRow>
			)}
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
