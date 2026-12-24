/**
 * spec/remote-access-and-mobile#phone-app: the sheets of the home — the filter by state, the machine (link,
 * notifications, theme, signing out), the subscription limits, a new task.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
	agentOptionKind,
	catalogOptions,
	liveWindows,
	personTasks,
	projectColors,
	quotaAgeLabel,
	quotaObservedAt,
	quotaResetLabel,
	quotaWindowLabel,
	selectOption,
	sidebarMatches,
	suggestedBranch,
	t,
	type AgentOption,
	type AgentProvider,
	type Locale,
	type ProviderCatalog,
	type SidebarFilter,
} from '@brigadir/core';
import { Button, StatusIcon, Switch } from '../../renderer/ui/Controls';
import { Glyph } from '../../renderer/ui/Glyph';
import { Caption, Group, RowIcon, Sheet, SheetRow } from '../ui/Sheet';
import { ProjectDot } from '../ui/Groups';
import { Icon } from '../ui/Icon';
import { percent, quotaLevel, shownWindow } from '../ui/Header';
import { back, navigate } from '../router';
import { useMobile, type ThemeChoice } from '../store';
import { useConnection } from '../context';
import { pushSubscription, pushSupported, turnPushOff, turnPushOn } from '../push';
import s from './Sheets.module.css';

export function FilterSheet({ locale }: { locale: Locale }) {
	const workspace = useMobile((state) => state.workspace),
		filter = useMobile((state) => state.filter);
	const live = personTasks(workspace?.tasks ?? []).filter((task) => task.status !== 'completed');
	const rows: { value: SidebarFilter; label: string; icon: React.ReactNode }[] = [
		{ value: null, label: t(locale, 'All tasks'), icon: <Icon name="list" size={20} /> },
		{
			value: 'needs-you',
			label: t(locale, 'Needs you'),
			icon: <StatusIcon status="needs-you" label="" size={20} />,
		},
		{
			value: 'running',
			label: t(locale, 'Running'),
			icon: <StatusIcon status="working" label="" size={20} />,
		},
		{
			value: 'unreviewed',
			label: t(locale, 'Unreviewed'),
			icon: <StatusIcon status="done" label="" size={20} />,
		},
	];
	return (
		<Sheet
			label={t(locale, 'Filter by status')}
			title={t(locale, 'Filter by status')}
			locale={locale}
			close={back}>
			<Group>
				{rows.map((row) => (
					<SheetRow
						key={String(row.value)}
						role="menuitemradio"
						checked={filter === row.value}
						icon={
							<>
								<span className={s.check}>
									{filter === row.value && <Icon name="tick" size={18} />}
								</span>
								<span className={s.filterIcon}>{row.icon}</span>
							</>
						}
						title={row.label}
						tail={
							<span className={s.count}>
								{live.filter((task) => sidebarMatches(task, row.value)).length}
							</span>
						}
						onClick={() => {
							useMobile.getState().setFilter(row.value);
							back();
						}}
					/>
				))}
			</Group>
		</Sheet>
	);
}
/** This phone's notifications: `on` is null while the answer is on its way. */
export function usePush() {
	const connection = useConnection();
	const [on, setOn] = useState<boolean | null>(null);
	useEffect(() => {
		void pushSubscription().then(
			(value) => setOn(Boolean(value)),
			() => setOn(false)
		);
	}, []);
	const set = (next: boolean) => {
		setOn(null);
		void (next ? turnPushOn(connection) : turnPushOff(connection).then(() => false)).then(
			(value) => setOn(Boolean(value)),
			() => setOn(!next)
		);
	};
	return { offered: pushSupported() && Boolean(connection.welcome.push), on, set };
}
export function MachineSheet({ locale, openTheme }: { locale: Locale; openTheme(): void }) {
	const connection = useConnection();
	const machine = useMobile((state) => state.machine),
		link = useMobile((state) => state.link),
		rtt = useMobile((state) => state.rtt),
		theme = useMobile((state) => state.theme);
	const push = usePush();
	const linkTitle =
		link === 'off'
			? t(locale, 'Unavailable (machine)')
			: link === 'connecting'
				? t(locale, 'Connecting…')
				: t(locale, 'Connected');
	return (
		<Sheet
			label={machine}
			title={machine}
			icon={<Icon name="machine" size={22} className={s.headIcon} />}
			locale={locale}
			close={back}>
			<Group>
				<SheetRow
					icon={<i className={s.dot} data-link={link} />}
					title={linkTitle}
					sub={[
						'Tailscale',
						location.hostname,
						...(rtt !== null && link !== 'off' ? [`${rtt} ${t(locale, 'ms')}`] : []),
					].join(' · ')}
					data={{ link }}
				/>
				{push.offered && (
					<SheetRow
						icon={
							<RowIcon>
								<Icon name="bell" size={18} />
							</RowIcon>
						}
						title={t(locale, 'Notifications')}
						sub={t(locale, 'When an agent is waiting for you')}
						tail={
							<span data-size="l" className={s.switchTail}>
								<Switch
									label={t(locale, 'Notifications')}
									checked={Boolean(push.on)}
									disabled={push.on === null}
									onChange={push.set}
								/>
							</span>
						}
					/>
				)}
				<SheetRow
					icon={
						<RowIcon>
							<Icon name="theme" size={18} />
						</RowIcon>
					}
					title={t(locale, 'Theme')}
					tail={<span className={s.value}>{themeName(locale, theme)}</span>}
					chevron
					onClick={openTheme}
				/>
			</Group>
			<Group className={s.gap14}>
				<SheetRow
					danger
					icon={
						<RowIcon danger>
							<Icon name="out" size={18} />
						</RowIcon>
					}
					title={t(locale, 'Sign out on this phone')}
					data={{ signout: '' }}
					onClick={() => connection.close('signed-out')}
				/>
			</Group>
			<Caption className={s.captionNote}>
				{connection.welcome.version &&
					`${t(locale, 'Brigadir {version} on {machine}.')
						.replace('{version}', connection.welcome.version)
						.replace('{machine}', machine)} `}
				{t(
					locale,
					'The passkey of this phone can be revoked on {machine} in Settings ▸ Remote.'
				).replace('{machine}', machine)}
			</Caption>
		</Sheet>
	);
}
export const themeName = (locale: Locale, theme: ThemeChoice) =>
	t(locale, theme === 'system' ? 'Follow system' : theme === 'light' ? 'Light' : 'Dark');
export function ThemeSheet({ locale }: { locale: Locale }) {
	const theme = useMobile((state) => state.theme);
	return (
		<Sheet label={t(locale, 'Theme')} title={t(locale, 'Theme')} locale={locale} close={back}>
			<Group>
				{(['system', 'light', 'dark'] as const).map((value) => (
					<SheetRow
						key={value}
						role="menuitemradio"
						checked={theme === value}
						icon={<span className={s.radio} data-on={theme === value || undefined} />}
						title={themeName(locale, value)}
						onClick={() => {
							useMobile.getState().setTheme(value);
							back();
						}}
					/>
				))}
			</Group>
		</Sheet>
	);
}
/** The windows of the providers (or of one, in the limit's sheet) with % left, the reset and ⊙ «shown in the header». */
export function QuotaRows({ locale, only }: { locale: Locale; only?: AgentProvider }) {
	const quota = useMobile((state) => state.quota),
		shown = useMobile((state) => state.quotaShown);
	const now = Date.now();
	return (
		<>
			{(quota?.providers ?? [])
				.filter((entry) => !only || entry.provider === only)
				.map((entry) => {
					const windows = liveWindows(entry, now),
						header = shownWindow(entry, shown[entry.provider], now),
						observed = quotaObservedAt(entry);
					if (!windows.length) return null;
					return (
						<div key={entry.provider} data-quota-provider={entry.provider}>
							<div className={s.quotaHead}>
								<Glyph name={entry.provider === 'claude' ? 'claude' : 'openai'} size={16} />
								<b>{entry.provider === 'claude' ? 'Claude' : 'Codex'}</b>
								{entry.plan && <small>{entry.plan}</small>}
								<span className={s.space} />
								{observed !== null && <small>{quotaAgeLabel(locale, observed, now)}</small>}
							</div>
							<Group>
								{windows.map((window) => {
									const level = quotaLevel(window),
										on = header?.id === window.id;
									return (
										<div key={window.id} className={s.quotaRow} data-quota-window={window.id}>
											<div className={s.quotaTop}>
												<span>{quotaWindowLabel(locale, entry.provider, window)}</span>
												<span className={s.space} />
												<b>{percent(window.remaining)}%</b>
												<small>{t(locale, 'left')}</small>
												<button
													type="button"
													className={s.pin}
													data-on={on || undefined}
													aria-pressed={on}
													aria-label={t(locale, 'Show in the home header')}
													onClick={() =>
														useMobile.getState().showQuota(entry.provider, on ? null : window.id)
													}>
													<Icon name="eye" size={18} />
												</button>
											</div>
											<div className={s.bar}>
												<i data-level={level} style={{ width: `${percent(window.remaining)}%` }} />
											</div>
											<div className={s.reset}>{quotaResetLabel(locale, window, now)}</div>
										</div>
									);
								})}
							</Group>
						</div>
					);
				})}
		</>
	);
}
export function QuotaSheet({ locale }: { locale: Locale }) {
	useEffect(() => {
		void window.brigadir.refreshQuota().catch(() => {});
	}, []);
	return (
		<Sheet
			label={t(locale, 'Subscription limits')}
			title={t(locale, 'Subscription limits')}
			locale={locale}
			close={back}>
			<QuotaRows locale={locale} />
		</Sheet>
	);
}
/** spec/remote-access-and-mobile#phone: project, text, model, effort; the branch and isolation come from the project's last task. */
export function NewTaskSheet({
	locale,
	projectId: initial,
}: {
	locale: Locale;
	projectId: string | null;
}) {
	const workspace = useMobile((state) => state.workspace);
	const projects = workspace?.projects ?? [];
	const [chosen, setProjectId] = useState<string | null>(null);
	// The workspace may arrive after the sheet opens: the choice falls back to the sheet's project, then the first one.
	const projectId =
		[chosen, initial, projects[0]?.id].find(
			(id) => id && projects.some((item) => item.id === id)
		) ?? '';
	const last = useMemo(
		() =>
			(workspace?.tasks ?? [])
				.filter((task) => task.projectId === projectId)
				.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))[0],
		[workspace, projectId]
	);
	const [provider, setProvider] = useState<AgentProvider>(last?.provider ?? 'claude');
	const [catalogs, setCatalogs] = useState<Partial<Record<AgentProvider, ProviderCatalog>>>({});
	const [model, setModel] = useState<string | null>(null),
		[effort, setEffort] = useState<string | null>(null),
		[text, setText] = useState(''),
		[busy, setBusy] = useState(false),
		[error, setError] = useState<string | null>(null);
	useEffect(() => {
		for (const item of ['claude', 'codex'] as const)
			void window.brigadir.readProviderCatalog(item).then(
				(catalog) => setCatalogs((all) => ({ ...all, [item]: catalog })),
				() => {}
			);
	}, []);
	const catalog = catalogs[provider];
	const modelOption = catalog ? selectOption(catalog.options, 'model') : undefined;
	const chosenModel = model ?? modelOption?.value ?? null;
	const options: AgentOption[] = catalog ? catalogOptions(catalog, chosenModel ?? undefined) : [];
	const effortOption = options.find(
		(option): option is Extract<AgentOption, { kind: 'select' }> =>
			option.kind === 'select' && agentOptionKind(option) === 'effort'
	);
	const chosenEffort =
		effort && effortOption?.choices.some((choice) => choice.value === effort)
			? effort
			: (effortOption?.value ?? null);
	const colors = projectColors(projects.map((item) => item.id));
	const project = projects.find((item) => item.id === projectId);
	const models = (['claude', 'codex'] as const).flatMap((item) => {
		const option = catalogs[item] && selectOption(catalogs[item]!.options, 'model');
		return option ? option.choices.map((choice) => ({ provider: item, ...choice })) : [];
	});
	const modelName =
		modelOption?.choices.find((choice) => choice.value === chosenModel)?.name ?? chosenModel ?? '';
	const start = async () => {
		if (!project || !text.trim() || busy) return;
		setBusy(true);
		setError(null);
		try {
			const settings = await window.brigadir.readLaunchSettings(project.id);
			const launch = {
				isolation: settings.isolation,
				baseRef: settings.baseRef,
				setupCommand: settings.setupCommand,
				...(settings.copyEnvFiles === undefined ? {} : { copyEnvFiles: settings.copyEnvFiles }),
				scopes: settings.scopes,
				branch: suggestedBranch('', text, crypto.randomUUID()),
				branchAuto: true,
			};
			const choices = [
				...(modelOption && chosenModel ? [{ id: modelOption.id, value: chosenModel }] : []),
				...(effortOption && chosenEffort ? [{ id: effortOption.id, value: chosenEffort }] : []),
			];
			const task = await window.brigadir.createTask(
				project.id,
				text.trim(),
				provider,
				'gui',
				false,
				launch,
				undefined,
				choices.length ? { options: choices } : undefined
			);
			void window.brigadir.startSession(task).catch(() => {});
			useMobile.getState().setLastProject(project.id);
			navigate({ screen: 'task', projectId: task.projectId, taskId: task.id });
		} catch (failure) {
			setError(failure instanceof Error ? failure.message : String(failure));
			setBusy(false);
		}
	};
	return (
		<Sheet
			label={t(locale, 'New task')}
			title={t(locale, 'New task')}
			locale={locale}
			close={back}
			page={
				<label className={s.project}>
					<ProjectDot slot={colors.get(projectId) ?? 0} />
					<span className="ell">{project?.name}</span>
					<Icon name="chev" size={14} />
					<select
						aria-label={t(locale, 'Project')}
						value={projectId}
						onChange={(event) => setProjectId(event.target.value)}>
						{projects.map((item) => (
							<option key={item.id} value={item.id}>
								{item.name}
							</option>
						))}
					</select>
				</label>
			}>
			<div className={s.form} data-new-task>
				<textarea
					className={s.prompt}
					value={text}
					aria-label={t(locale, 'What to do')}
					placeholder={t(locale, 'What to do')}
					data-new-task-text
					onChange={(event) => setText(event.target.value)}
				/>
			</div>
			<div className={s.choices}>
				{error !== null && (
					<Caption className={s.error}>
						{/* spec/remote-access-and-mobile#remote-button: a translated line; the host's own words stay in the tooltip. */}
						<span title={error || undefined}>{t(locale, 'The task could not be created.')}</span>
					</Caption>
				)}
				{models.length > 0 && (
					<PickRow
						icon={<Glyph name={provider === 'claude' ? 'claude' : 'openai'} size={18} />}
						name={t(locale, 'Model')}
						shown={modelName}
						value={`${provider}/${chosenModel ?? ''}`}
						options={models.map((item) => ({
							value: `${item.provider}/${item.value}`,
							name: `${item.provider === 'claude' ? 'Claude' : 'Codex'} · ${item.name}`,
						}))}
						onChange={(value) => {
							const [nextProvider, ...rest] = value.split('/');
							setProvider(nextProvider as AgentProvider);
							setModel(rest.join('/'));
							setEffort(null);
						}}
					/>
				)}
				{effortOption && (
					<PickRow
						icon={<Glyph name="effort" size={18} />}
						name={t(locale, 'Effort')}
						shown={
							effortOption.choices.find((choice) => choice.value === chosenEffort)?.name ??
							chosenEffort ??
							''
						}
						value={chosenEffort ?? ''}
						options={effortOption.choices}
						onChange={setEffort}
					/>
				)}
			</div>
			<div className={s.start} data-size="xl">
				<Button
					appearance="primary"
					className={s.wide}
					disabled={!text.trim() || !project || busy}
					data-new-task-start
					onClick={() => void start()}>
					{t(locale, 'Start')}
				</Button>
			</div>
		</Sheet>
	);
}
/** What it is over what is chosen; the whole row opens the phone's own picker. */
function PickRow({
	icon,
	name,
	shown,
	value,
	options,
	onChange,
}: {
	icon: ReactNode;
	name: string;
	shown: string;
	value: string;
	options: readonly { value: string; name: string }[];
	onChange(value: string): void;
}) {
	return (
		<label className={s.pick}>
			{icon}
			<span>
				<small>{name}</small>
				<b className="ell">{shown}</b>
			</span>
			<Icon name="chevr" size={14} />
			<select aria-label={name} value={value} onChange={(event) => onChange(event.target.value)}>
				{options.map((option) => (
					<option key={option.value} value={option.value}>
						{option.name}
					</option>
				))}
			</select>
		</label>
	);
}
