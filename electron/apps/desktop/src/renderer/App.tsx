import { TriggerPRs } from './BotTriggers';
import { placeTaskAttachment, setTaskBrowser, setTaskSimulator, showTaskDiff } from './task-state';
import { followBoardFocus } from './board-focus';
import { onSessionEvent } from './session-events';
import { workspaceEventKinds } from './workspace-events';
import { statusLabels } from './task-line';
import { useSidebarOrder } from './use-sidebar-order';
import { openPRAgentTask } from './pr-agent';
import { RenameTask } from './RenameTask';
import { AgentsProvider, AgentsButton } from './LiveAgents';
import { RejectedKnowledge } from './Knowledge';
import { ForgeProvider, ForgeToast } from './Forge';
import { PullRequestsProvider } from './PullRequests';
import { CIWatchEvents } from './CIRuns';
import { NotificationBell, NotificationCenterEvents } from './NotificationCenter';
import { LockConflict } from './LockConflict';
import { appLinkProject, type AppLink } from '@brigadir/core';
import type { LaunchConflict, Schedule, ScheduleDraft, TaskProposal } from '@brigadir/core';
import { ProjectScreen } from './ProjectScreen';
import { NotesScreen } from './NotesScreen';
import type { NoteSelection } from './NoteEditor';
import {
	isPRAgent,
	isMessageKey,
	moveRefusal,
	relativeAge,
	projectColors,
	sidebarTasks,
	taskSnoozedText,
	type TaskGrouping,
	startedByMatches,
	sidebarMatches,
	type SidebarFilter,
	layoutLimits,
	setupInProgress,
	brigadirBotId,
	isCoordinatorChat,
	botPanelWidth,
	botCases,
	casesNeeding,
	mattersAsking,
	noteImagePattern,
	withoutNoteImages,
} from '@brigadir/core';
import {
	ArchiveHeaderButton,
	ArchiveToast,
	ArchiveWindow,
	archiveTask,
	showArchiveToast,
} from './Archive';
import {
	archivedTasks,
	archiveSoon,
	canArchive,
	defaultArchiveAfterDays,
	scheduleState,
} from '@brigadir/core';
import { TitleMark } from './ui/TitleMark';
import { ProjectIcon, projectToneStyle } from './ui/ProjectIcon';
import { IconPicker, ProjectIconPicker, botIconOwner } from './ProjectIconPicker';
import { usePresence } from './ui/use-presence';
import { QuotaButton } from './Quota';
import { TerminalChats } from './TerminalChats';
import { TokenSpendScreen } from './TokenSpendScreen';
import { SectionsRail, SettingsTile } from './SectionsRail';
import { SidebarPRs } from './SidebarPRs';
import { SidebarNotes } from './SidebarNotes';
import { AttentionPill } from './ui/AttentionPill';
import { SidebarBots } from './SidebarBots';
import { SuggestionActions } from './ui/SuggestionRow';
import { AllBots } from './BotOverview';
import { BotCase } from './BotCase';
import { BotWindow } from './BotWindow';
import { NewBot } from './NewBot';
import { BotDirectory, useBots } from './bots-data';
import { FoldButton } from './ui/FoldButton';
import { SidebarTodo } from './SidebarTodo';
import { TodoScreen, type TodoTaskSeed } from './TodoScreen';
import { useTodoDue } from './todo-data';
import { useBrigadirList } from './brigadir-data';
import { SidebarSlack } from './SidebarSlack';
import { SlackInboxScreen } from './SlackInbox';
import { useSlackInbox } from './slack-inbox-data';
import { SidebarSchedules } from './SidebarSchedules';
import { SchedulesScreen, useSchedules } from './SchedulesScreen';
import { loadSectionFilter, usePRSection } from './pr-section';
import { PRSection } from './PRSection';
import { useBoardPRs } from './ProjectPRs';
import { setTaskPRs, taskPRWaits, useTaskPRs } from './task-pr';
import { SidebarFilterButton } from './SidebarFilter';
import { announceMenuContext, useMenuContext } from './menu-context';
import { NoteSplitDialog, type NoteSplitSource } from './NoteSplit';
import { WhatsNew, useWhatsNew } from './WhatsNew';
import { askRemoteChip, followRemote, remoteMachine, useRemote } from './remote-store';
import { RemoteDialogs } from './RemoteDialogs';
import {
	RemoteCover,
	RemoteWindowChip,
	RemoteWindowState,
	remoteNoticeToast,
	type OpenRemoteSettings,
} from './RemoteChrome';
import { RemoteConnect } from './RemoteConnect';
import type { RemoteDialog, RemotePart } from './RemoteSettings';
import { useRestoreSelection } from './use-restore-selection';
import { SearchField } from './ui/PanelSearch';
import { useSurfaceLayout } from './surface-layout';
import { ResizeHandle } from './ui/ResizeHandle';
import { PopupClose } from './ui/PopupClose';
import {
	type CSSProperties,
	Fragment,
	memo,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from 'react';
import {
	type SettingsTab,
	formatAccelerator,
	prQueue,
	queueNeeds,
	withShortcut,
	commandAccelerator,
	defaultKeymap,
	matchesAccelerator,
	menuCommands,
	textSurfaces,
	resizedTypography,
	type TextSurface,
	type Locale,
	t,
	taskCount,
	type AgentTask,
	type RelayPoint,
	type NoteDocument,
	type ReadIssue,
	taskToken,
} from '@brigadir/core';
import { readIssueLine, readIssuesReport } from './read-issues';
import { setAgentPROpener, slackHome, useWorkspace } from './store';
import { useCommandShortcut } from './ui/use-command-shortcut';
import { TaskView } from './TaskView';
import { NewTask } from './NewTask';
import { QuickTask, type QuickTaskRequest } from './QuickTask';
import { resolveToast, showToast, toastError, toastWarning, ToastHost } from './ui/Toast';
import { AppUpdateToasts } from './AppUpdates';
import { snapshotToNextPage, snapshotToPage, windowSnapshot } from './window-snapshot';
import { LayoutSettings } from './LayoutSettings';
import { Intro } from './Intro';
import { AppMenuButton } from './ui/AppMenuButton';
import { useApplyAppearance } from './apply-appearance';
import { VoiceTile } from './VoiceTile';
import { AutonomyTile } from './AutonomyTile';
import { Search, type SearchMode } from './Search';
import { CommandEditorHost, useCommandEditor } from './ProjectCommands';
import { ReviewLaunchHost, openReviewNotes } from './ReviewLaunch';
import { Kit } from './Kit';
import { SurfaceBoundary } from './ui/ErrorBoundary';
import { EmptyState } from './ui/EmptyState';
import { Glyph } from './ui/Glyph';
import { StatusIcon, Button, IconButton, Segments } from './ui/Controls';
import { useNotificationPermission } from './use-notification-permission';
import styles from './App.module.css';
import { setSimulatorWaiting } from './simulator-waiting';
import { CrewCard, TaskRow } from './SidebarTasks';
import { loadSidebarSections, setTaskGrouping, useSidebarSections } from './section-collapse';
import { TaskSections } from './TaskSections';
import { SkeletonRows } from './ui/Loading';

/** spec/sidebar#pr-line: no PR list — one stable empty list, so the stages are not recomputed each render. */
const noBoardPRs: readonly never[] = [];

/** The read issues as one string: the strip hidden for one list comes back when the list changes. */
const issuesKey = (issues: { path: string; code: string }[]) =>
	issues
		.map((issue) => `${issue.code}:${issue.path}`)
		.sort()
		.join('\n');
/** spec/architecture-and-platform#read-issues: «Copy the details» copies the issues' paths for a bug report. */
function ReadIssuesCopy({ issues, locale }: { issues: ReadIssue[]; locale: Locale }) {
	const [copied, setCopied] = useState(false),
		timer = useRef(0);
	useEffect(() => () => clearTimeout(timer.current), []);
	return (
		<Button
			onClick={() => {
				void window.brigadir.copyText(readIssuesReport(issues)).then(
					() => {
						setCopied(true);
						clearTimeout(timer.current);
						timer.current = window.setTimeout(() => setCopied(false), 1500);
					},
					() => {}
				);
			}}>
			{t(locale, copied ? 'Copied' : 'Copy the details')}
		</Button>
	);
}
/** spec/notifications-slack-notes-and-schedules#macos-permission, spec/notifications-slack-notes-and-schedules#toasts: while notifications are wanted and macOS refuses them, one warning toast per refusal; it leaves when macOS allows them or «When» is Never. */
function NotificationToast({
	locale,
	mode,
}: {
	locale: Locale;
	mode: 'off' | 'needs-you' | 'turn-ended';
}) {
	const permission = useNotificationPermission(),
		shown = useRef(false);
	useEffect(() => {
		if (permission !== 'denied' || mode === 'off') {
			shown.current = false;
			resolveToast(t(locale, 'Notifications are turned off in macOS'));
			return;
		}
		if (shown.current) return;
		shown.current = true;
		toastWarning(t(locale, 'Notifications are turned off in macOS'), {
			action:
				window.brigadir.chromePlatform === 'darwin'
					? {
							label: t(locale, 'Open System Settings'),
							run: () => {
								void window.brigadir.openNotificationSettings().catch(() => {});
							},
						}
					: undefined,
		});
	}, [permission, mode, locale]);
	return null;
}
const pcChrome = window.brigadir.chromePlatform !== 'darwin';
export function App() {
	const [renaming, setRenaming] = useState<AgentTask | null>(null);
	const [knowledgeProject, setKnowledgeProject] = useState<string | null>(null);
	const knowledgePresent = usePresence(Boolean(knowledgeProject)),
		lastKnowledgeProject = useRef(knowledgeProject);
	if (knowledgeProject) lastKnowledgeProject.current = knowledgeProject;
	const [launchConflict, setLaunchConflict] = useState<LaunchConflict | null>(null);
	useEffect(() => {
		let active = true,
			received = false;
		const stop = window.brigadir.onLaunchConflict((value) => {
			received = true;
			setLaunchConflict(value);
		});
		void window.brigadir
			.readLaunchConflict()
			.then((value) => {
				if (active && !received) setLaunchConflict(value);
			})
			.catch(() => {});
		return () => {
			active = false;
			stop();
		};
	}, []);
	useEffect(() => {
		void useSurfaceLayout.getState().load();
	}, []);
	const {
		workspace,
		appearance,
		error,
		selectedTask,
		selectedProject,
		selectProject,
		projectVisits,
		load,
		setAppearance,
		mainTree,
		notes: notesRoute,
		openNotes,
		schedules: schedulesRoute,
		openSchedules,
		openScheduleTask,
		brigadir: brigadirRoute,
		openBrigadir,
		closeBrigadir,
		todo: todoRoute,
		openTodo,
		closeTodo,
		slack: slackRoute,
		openSlack,
		closeSlack,
	} = useWorkspace();
	// spec/todo-and-slack-inbox#slack-inbox-entry: the Slack section, while the Slack module is on; its view also feeds the rail's amber count.
	const slackOpen = !!slackRoute && appearance.modules.slack;
	const slackInbox = useSlackInbox(appearance.modules.slack);
	useEffect(() => {
		if (!slackOpen) return;
		void window.brigadir.slackInboxOpened(true).catch(() => {});
		return () => void window.brigadir.slackInboxOpened(false).catch(() => {});
	}, [slackOpen]);
	// spec/settings-modules-and-onboarding#brigadir-chat-entry: the Brigadir section — its chat in the main area, its list in the sidebar.
	const brigadirOpen = !!brigadirRoute;
	const brigadirList = useBrigadirList();
	// spec/bots#section: the bots, their chats and activity; the open bot (a gone one falls back to Brigadir).
	const bots = useBots(),
		[newBot, setNewBot] = useState(false),
		[botIcon, setBotIcon] = useState<string | null>(null),
		botIconAnchor = useRef<HTMLElement | null>(null);
	const directory = useMemo(
		() => ({ bots: bots?.bots ?? [], create: () => setNewBot(true) }),
		[bots]
	);
	const botIndex = brigadirRoute
		? Math.max(
				0,
				(bots?.bots ?? []).findIndex((view) => view.bot.id === brigadirRoute.bot)
			)
		: 0;
	const botView = bots?.bots[botIndex] ?? null;
	// spec/bots#cases: worked out once — the rail counts them, the sidebar lists them, the page walks them.
	const cases = useMemo(
			() => botCases(bots?.bots ?? [], workspace?.tasks ?? []),
			[bots, workspace?.tasks]
		),
		botList = bots?.bots.find(({ bot }) => bot.id === brigadirBotId)?.bot.panel.list ?? 'cases';
	const enterBots = useRef(() => {});
	enterBots.current = () => {
		const store = useWorkspace.getState(),
			first = casesNeeding(cases)[0];
		if (botList === 'bots') store.openBrigadir();
		else if (first?.kind === 'joint') store.openBot(first.view.bot.id, first.chat.id);
		else if (first) store.openCase(first.id);
		else if ((bots?.bots.length ?? 0) > 1) store.openAllBots();
		else store.openBrigadir();
	};
	const iconBot = botIcon ? bots?.bots.find((view) => view.bot.id === botIcon) : undefined;
	// spec/settings-modules-and-onboarding#brigadir-chat-entry: `Ask Brigadir` and `Set up with Brigadir` in Settings open the section; Settings closes.
	const brigadirOpened = useRef(brigadirRoute);
	useEffect(() => {
		if (brigadirRoute && brigadirRoute !== brigadirOpened.current) setSettings(false);
		brigadirOpened.current = brigadirRoute;
	}, [brigadirRoute]);
	// spec/coordinator#coordinator-view: a coordinator's chat asked for from anywhere opens on its project's screen.
	const coordinatorChat = isCoordinatorChat(brigadirRoute?.chat) ? brigadirRoute!.chat! : null;
	useEffect(() => {
		if (!coordinatorChat) return;
		void window.brigadir.readBrigadirChat(coordinatorChat).then(
			({ meta }) => {
				if (useWorkspace.getState().brigadir?.chat === coordinatorChat)
					useWorkspace.getState().openCoordinator(meta.project ?? '*');
			},
			() => {}
		);
	}, [coordinatorChat]);
	/** spec/sidebar#rail-sections: the tile's dot — a setup the person began and left unfinished. */
	const brigadirDot =
		!!brigadirList?.setups.some(setupInProgress) ||
		bots?.bots.some(({ bot }) => bot.slack.mode === 'own' && bot.slack.deferred) === true;
	// spec/todo-and-slack-inbox#todo-entry: the Todo section — its open list in the main area, its lists in the sidebar, while its module is on.
	const todoOpen = !!todoRoute && appearance.modules.todo;
	/** spec/todo-and-slack-inbox#todo-reminder: the Todo tile's dot — a reminder is due. */
	const todoDot = useTodoDue(appearance.modules.todo);
	// spec/notifications-slack-notes-and-schedules#notes: the Notes screen, while its module is on.
	const notesOpen = !!notesRoute && appearance.modules.notes;
	// spec/notifications-slack-notes-and-schedules#schedules: the Schedules section, while its module is on; a run's task opened from it keeps the section's sidebar.
	const schedulesOpen = !!schedulesRoute && appearance.modules.schedules;
	const allSchedules = useSchedules();
	/** spec/notifications-slack-notes-and-schedules#schedules: the rail's dot — red when a last run failed, amber when missed slots wait, accent while a run works. */
	const scheduleDot = (() => {
		if (!allSchedules || !workspace) return null;
		const states = allSchedules.map((item) => scheduleState(item, workspace.tasks));
		return states.includes('failed')
			? 'var(--red)'
			: states.includes('ask')
				? 'var(--amber)'
				: states.includes('running')
					? 'var(--accent)'
					: null;
	})();
	const [quietRuns, setQuietRuns] = useState(false);
	/** The list of read issues the person hid with `Esc` (spec/architecture-and-platform#read-issues). */
	const [issuesHidden, setIssuesHidden] = useState('');
	const [starter, setStarter] = useState<string | null>(null);
	const [statusFilter, setStatusFilter] = useState<SidebarFilter>(null),
		[collapsedProjects, setCollapsedProjects] = useState<string[]>([]),
		[filteredCollapsed, setFilteredCollapsed] = useState<string[]>([]),
		[sidebarReady, setSidebarReady] = useState(false);
	const sidebarRevision = useRef(0),
		sidebarWrites = useRef(Promise.resolve());
	// spec/sidebar#task-grouping: read once with the folded sections.
	const grouping = useSidebarSections((state) => state.grouping);
	useEffect(() => {
		void loadSidebarSections();
	}, []);
	async function loadSidebar() {
		try {
			const value = await window.brigadir.readSidebarState();
			setCollapsedProjects(value);
			setSidebarReady(true);
		} catch {
			toastError(t(locale, 'Could not read the sidebar state.'), {
				action: {
					label: t(locale, 'Retry'),
					run: () => {
						void loadSidebar();
					},
				},
			});
		}
	}
	useEffect(() => {
		void loadSidebar();
	}, []);
	// spec/task-window-workspace#restore-window: the content waits for the last task with its surface, not a board or a default.
	const restoring = useRestoreSelection();
	function collapseProject(id: string, collapsed: boolean) {
		if (starter !== null || statusFilter !== null || taskFilter.trim()) {
			setFilteredCollapsed((values) =>
				collapsed ? [...new Set([...values, id])] : values.filter((value) => value !== id)
			);
			return;
		}
		const revision = ++sidebarRevision.current;
		setCollapsedProjects((values) =>
			collapsed ? [...new Set([...values, id])] : values.filter((value) => value !== id)
		);
		sidebarWrites.current = sidebarWrites.current
			.then(async () => {
				const values = await window.brigadir.collapseProject(id, collapsed);
				if (sidebarRevision.current === revision) setCollapsedProjects(values);
			})
			.catch(() => {
				if (sidebarRevision.current === revision) {
					toastError(t(locale, 'Could not save the collapsed projects.'));
					setSidebarReady(false);
					void window.brigadir
						.readSidebarState()
						.then(setCollapsedProjects)
						.catch(() => {});
				}
			});
	}
	const [sidebarShut, setSidebarHidden] = useState(false),
		[iconPicker, setIconPicker] = useState<string | null>(null),
		[taskFilter, setTaskFilter] = useState('');
	const filterInput = useRef<HTMLInputElement>(null),
		iconAnchor = useRef<HTMLElement | null>(null);
	// ⌥⇧⌘F focuses the field after React commits it: a frame callback can run before a busy render mounts the input.
	const [filterFocus, setFilterFocus] = useState(0);
	useLayoutEffect(() => {
		if (filterFocus) {
			filterInput.current?.focus();
			filterInput.current?.select();
		}
	}, [filterFocus]);
	// spec/appearance#motion-frequency: hiding the sidebar is a shortcut, so the room comes back at once.
	// spec/agents-and-providers#token-history: the page has no list of its own, so the sidebar leaves while it is open.
	const spendOpen = useWorkspace((state) => state.spend),
		sidebarHidden = sidebarShut || spendOpen;
	const sidebarPresent = !sidebarHidden;
	const sidebarWidth = useSurfaceLayout((state) => state.layout.sidebarWidth);
	// spec/sidebar#section-rail: the rail's section — what the sidebar lists and which board the main area shows.
	const savedSection = useSurfaceLayout((state) => state.layout.sidebarSection);
	const prsModule = useWorkspace((state) => state.appearance.modules.pullRequests);
	const section = savedSection === 'prs' && !prsModule ? 'tasks' : savedSection;
	/** spec/sidebar#section-rail: the rail counts the PRs that wait for you — the board's data and cache (spec/pull-requests-and-ci#pr-queue). */
	const projectKey = workspace?.projects.map((item) => item.id).join('\0') ?? '';
	const projectIdList = useMemo(() => (projectKey ? projectKey.split('\0') : []), [projectKey]);
	const railPRs = useBoardPRs(projectIdList, prsModule, appearance.locale);
	// spec/pull-requests-and-ci#pr-queue: the queue is worked out once — the rail counts it, the sidebar lists it, the arrows walk it.
	const prProject = usePRSection((state) => state.project),
		prMine = usePRSection((state) => state.mine);
	useEffect(() => {
		if (projectIdList.length) void loadSectionFilter(projectIdList);
	}, [projectIdList]);
	const prFacts = useMemo(
		() => ({
			tasks: workspace?.tasks ?? [],
			reviews: (bots?.bots ?? []).flatMap((view) => view.reviews ?? []),
		}),
		[workspace?.tasks, bots]
	);
	const prAll = useMemo(() => prQueue(railPRs.items, prFacts), [railPRs.items, prFacts]),
		prGroups = useMemo(
			() =>
				prProject || prMine
					? prQueue(
							railPRs.items.filter(
								(item) => (!prProject || item.projectId === prProject) && (!prMine || item.pr.mine)
							),
							prFacts
						)
					: prAll,
			[prAll, prProject, prMine]
		);
	// spec/sidebar#pr-line: each row's PR stage from that same list; no list (module off, not read yet) — no line.
	const prItems = prsModule && railPRs.loaded ? railPRs.items : noBoardPRs;
	useEffect(
		() => setTaskPRs(workspace?.tasks ?? [], prItems, prFacts.reviews),
		[workspace?.tasks, prItems, prFacts]
	);
	const prByTask = useTaskPRs((state) => state.byTask);
	const prWaits = useCallback((task: AgentTask) => taskPRWaits(task, prByTask), [prByTask]);
	const shortcut = useCommandShortcut();
	/** The task left open in Tasks while Pull requests showed its board; Tasks brings it back. */
	const taskBeforePRs = useRef<{ projectId: string; id: string | null } | null>(null);
	const [route, setRoute] = useState(location.hash);
	// spec/settings-modules-and-onboarding#intro: the intro opens on the first start (no onboarding recorded) and from Brigadir ▸ Show the intro again
	const [intro, setIntro] = useState(false);
	useEffect(() => {
		void window.brigadir
			.readSettings()
			.then(({ settings }) => {
				if (settings.onboarding.completedVersion === null) setIntro(true);
			})
			.catch(() => {});
	}, []);
	const [whatsNew, openWhatsNew, closeWhatsNew] = useWhatsNew();
	const [settings, setSettings] = useState<false | SettingsTab>(false),
		[settingsTarget, setSettingsTarget] = useState<{
			setting?: string;
			keymap?: string;
			remote?: RemoteDialog;
			remotePart?: RemotePart;
			module?: 'slack';
		}>({});
	// spec/remote-access-and-mobile#module-and-settings: remote access — its settings (spec/settings-modules-and-onboarding#module-settings-popup: the Remote access popup of Settings ▸ Modules) with a dialog, File ▸ Connect, the chip, the cover and the notices.
	const [connect, setConnect] = useState<{ machine?: string; pair?: boolean } | null>(null),
		[remoteChipWidth, setRemoteChipWidth] = useState(0);
	const openRemoteSettings: OpenRemoteSettings = (dialog, part) => {
		setSettingsTarget({
			...(dialog ? { remote: dialog } : {}),
			...(part ? { remotePart: part } : {}),
		});
		setSettings('remote');
	};
	const remoteModule = appearance.modules.remoteAccess;
	// spec/remote-access-and-mobile#remote-button: «Go to» in another machine's window brings this one with the list «Connect» open.
	useEffect(
		() =>
			remoteModule && !remoteMachine
				? window.brigadir.onRemoteOpen((machine) =>
						setConnect(machine ? { machine } : { pair: true })
					)
				: undefined,
		[remoteModule]
	);
	useEffect(
		() =>
			followRemote(remoteModule, (notice) =>
				remoteNoticeToast(useWorkspace.getState().appearance.locale, notice, openRemoteSettings)
			),
		[remoteModule]
	);
	// spec/remote-access-and-mobile#pairing: main kept the visible task and the menu of the client in control; back in control, say them again.
	const remoteEpoch = useRemote((state) => state.epoch);
	useEffect(() => {
		if (remoteEpoch) announceMenuContext();
	}, [remoteEpoch]);
	const fontWrites = useRef(Promise.resolve());
	// spec/notifications-slack-notes-and-schedules#toasts: missing fonts are a warning toast once per set; the face-size failure is an error toast.
	const missingFonts = (appearance.missingFonts ?? []).join(', ');
	useEffect(() => {
		if (missingFonts)
			toastWarning(
				t(
					useWorkspace.getState().appearance.locale,
					'Unavailable fonts: {fonts}. Using the system font.'
				).replace('{fonts}', missingFonts)
			);
	}, [missingFonts]);
	useEffect(() => {
		const resize = (operation: 'increase' | 'decrease' | 'reset') => {
			const focus = document.activeElement;
			if (focus?.closest('dialog,input,textarea:not(.xterm-helper-textarea),[data-prompt],button'))
				return false;
			const surface = focus?.closest<HTMLElement>('[data-font-surface]')?.dataset.fontSurface as
				TextSurface | undefined;
			if (!surface || !textSurfaces.includes(surface)) return false;
			fontWrites.current = fontWrites.current
				.then(async () => {
					const { settings } = await window.brigadir.readSettings();
					await window.brigadir.saveSettings({
						...settings,
						typography: resizedTypography(settings.typography, surface, operation),
					});
				})
				.catch(() =>
					toastError(
						t(useWorkspace.getState().appearance.locale, 'The settings could not be saved.')
					)
				);
			return true;
		};
		const stop = window.brigadir.onWorkspaceAction((action) => {
			if (action === 'font-increase') resize('increase');
			if (action === 'font-decrease') resize('decrease');
			if (action === 'font-reset') resize('reset');
		});
		// Native menu accelerators consume their events before the DOM. Handle the
		// unshifted equals alias and keyboard events delivered directly to a surface.
		const key = (event: KeyboardEvent) => {
			/* spec/settings-modules-and-onboarding#settings-keys: the same shortcuts as the View menu, from the keymap. */ const keymap =
					useWorkspace.getState().appearance.keymap ?? defaultKeymap,
				shortcut = (id: string) => {
					const command = menuCommands.find((item) => item.id === id);
					return command ? commandAccelerator(command, keymap) : undefined;
				};
			const operation = matchesAccelerator(event, shortcut('font-increase'))
				? 'increase'
				: matchesAccelerator(event, shortcut('font-decrease'))
					? 'decrease'
					: matchesAccelerator(event, shortcut('font-reset'))
						? 'reset'
						: null;
			if (operation && resize(operation)) {
				event.preventDefault();
				event.stopPropagation();
			}
		};
		window.addEventListener('keydown', key, true);
		return () => {
			stop();
			window.removeEventListener('keydown', key, true);
		};
	}, []);
	// spec/search-menus-and-commands#search-tabs: ⇧⌘F opens Text with the editor's one-line selection as the query, ⇧⌘A opens Actions.
	const [search, setSearchState] = useState<{ mode: SearchMode; query: string } | null>(null);
	const setSearch = (
		action: 'search' | 'quick-open' | 'commands' | 'find-in-files' | 'find-action' | null
	) => {
		if (!action) {
			setSearchState(null);
			return;
		}
		const selection =
			action === 'find-in-files' ? (window.getSelection()?.toString() ?? '').trim() : '';
		setSearchState({
			mode:
				action === 'quick-open'
					? 'quick'
					: action === 'commands'
						? 'commands'
						: action === 'find-in-files'
							? 'text'
							: action === 'find-action'
								? 'actions'
								: 'all',
			query: selection.includes('\n') || selection.length > 200 ? '' : selection,
		});
	};
	useEffect(
		() =>
			window.brigadir.onBrigadirEvent((event) => {
				if (event.kind === 'open-bot') useWorkspace.getState().openBot(event.bot, event.id);
			}),
		[]
	);
	// spec/appearance#evolution-redesign: a surface of a task (the review's «Open Settings») opens a tab of Settings without a menu action.
	useEffect(() => {
		const open = (event: Event) => {
			const tab = (event as CustomEvent<string>).detail;
			// spec/pull-requests-and-ci#review-crew: `No crews` of «Review with an agent ▾» opens Settings ▸ Templates.
			// spec/notifications-slack-notes-and-schedules#notification-center: the notification center's gear opens Settings ▸ Notifications.
			if (tab === 'agents' || tab === 'templates' || tab === 'notifications') setSettings(tab);
		};
		window.addEventListener('brigadir:open-settings', open);
		return () => window.removeEventListener('brigadir:open-settings', open);
	}, []);
	// spec/tasks#terminal-chats: the dialog, and the project it was opened from.
	const [terminalChats, setTerminalChats] = useState<{ projectId: string | null } | null>(null);
	// spec/tasks#archive: the Archive window, all projects or one; the open archive sections of the sidebar.
	const [archiveWindow, setArchiveWindow] = useState<{
		projectId: string | null;
		view?: 'branches';
	} | null>(null);
	useEffect(() => {
		let shift = 0;
		const stop = window.brigadir.onWorkspaceAction((action) => {
			if (action === 'settings') setSettings('appearance');
			// spec/remote-access-and-mobile#remote-button: the chip's menu when the chip is in the bar, the list «Connect» otherwise.
			if (action === 'connect' && useWorkspace.getState().appearance.modules.remoteAccess)
				if (!askRemoteChip()) setConnect({});
			if (action === 'intro') setIntro(true);
			if (action === 'whats-new') openWhatsNew();
			if (action === 'settings-templates') setSettings('templates');
			if (
				action === 'search' ||
				action === 'quick-open' ||
				action === 'find-in-files' ||
				action === 'find-action' ||
				(action === 'commands' && useWorkspace.getState().appearance.modules.commands)
			)
				setSearch(action);
		});
		const key = (event: KeyboardEvent) => {
			if (event.repeat) return;
			if (event.key === 'Shift' && !event.altKey && !event.metaKey && !event.ctrlKey) {
				const now = performance.now();
				if (shift && now - shift <= 300) {
					setSearch('search');
					shift = 0;
				} else shift = now;
			} else shift = 0;
		};
		window.addEventListener('keydown', key);
		return () => {
			stop();
			window.removeEventListener('keydown', key);
		};
	}, []);
	const [newProject, setNewProject] = useState<string | null>(null);
	const [quickTask, setQuickTask] = useState<QuickTaskRequest | null>(null);
	const [newWhen, setNewWhen] = useState<'now' | 'later' | 'repeat'>('now');
	const [newBacklog, setNewBacklog] = useState(false),
		[editing, setEditing] = useState<AgentTask | undefined>(),
		[relaySource, setRelaySource] = useState<AgentTask | undefined>(),
		/** spec/tasks#relay-message: the message the continuation starts from. */
		[relayPoint, setRelayPoint] = useState<RelayPoint | undefined>(),
		[duplicateSource, setDuplicateSource] = useState<AgentTask | undefined>(),
		[proposalSheet, setProposalSheet] = useState<
			{ source: AgentTask; proposal: TaskProposal } | undefined
		>(),
		[noteSplit, setNoteSplit] = useState<NoteSplitSource | null>(null),
		[noteSheet, setNoteSheet] = useState<
			| {
					id: string;
					title: string;
					prompt: string;
					name: string;
					range: string | null;
					after: number | null;
			  }
			| undefined
		>();
	/** spec/todo-and-slack-inbox#todo-item: `Make a task` — the sheet with the to-do's title and description. */
	const [todoSheet, setTodoSheet] = useState<
		| {
				name: string;
				prompt: string;
				from?: TodoTaskSeed['from'];
				slack?: string;
				open?: true;
				link?: true;
		  }
		| undefined
	>();
	/** spec/tasks#app-links: a link waits here for the workspace and for an open page to close. */
	const [appLink, setAppLink] = useState<AppLink | null>(null);
	/** spec/notifications-slack-notes-and-schedules#schedule-launch: the page edits this schedule. */
	const [rescheduling, setRescheduling] = useState<
		{ schedule: Schedule; draft: ScheduleDraft } | undefined
	>();
	const showNew = (id: string, backlog = false) => {
		setNewWhen('now');
		setTodoSheet(undefined);
		setNoteSheet(undefined);
		setDuplicateSource(undefined);
		setRescheduling(undefined);
		setProposalSheet(undefined);
		setRelaySource(undefined);
		setEditing(undefined);
		setNewBacklog(backlog);
		setNewProject(id);
	};
	/** spec/notifications-slack-notes-and-schedules#schedules: `New schedule`, the section's «+» and its empty state — the sheet on When = Repeat. */
	const newSchedule = (projectId?: string) => {
		const id = projectId ?? activeProject?.id ?? workspace?.projects[0]?.id;
		if (!id) return;
		showNew(id);
		setNewWhen('repeat');
	};
	/** spec/notifications-slack-notes-and-schedules#schedules: a task's `Repeat` — a copy of it on When = Repeat. */
	const repeatTask = (source: AgentTask) => {
		showNew(source.projectId);
		setDuplicateSource(source);
		setNewWhen('repeat');
	};
	const editTask = (task: AgentTask) => {
		setDuplicateSource(undefined);
		setRescheduling(undefined);
		setProposalSheet(undefined);
		setRelaySource(undefined);
		setEditing(task);
		setNewBacklog(true);
		setNewProject(task.projectId);
	};
	// spec/tasks#agent-created-tasks: «Open in the sheet» on the card of a task the agent proposed.
	const proposalTask = (task: AgentTask, proposal: TaskProposal) => {
		setDuplicateSource(undefined);
		setRescheduling(undefined);
		setRelaySource(undefined);
		setEditing(undefined);
		setProposalSheet({ source: task, proposal });
		setNewBacklog(proposal.start === 'backlog');
		// spec/notifications-slack-notes-and-schedules#schedules: a proposed schedule opens the sheet on Repeat (Later for a once) with its rule.
		setNewWhen(
			proposal.start === 'schedule'
				? proposal.schedule?.rule.kind === 'once'
					? 'later'
					: 'repeat'
				: 'now'
		);
		setNewProject(task.projectId);
	};
	// spec/notifications-slack-notes-and-schedules#notes: a task from a whole note or its selected lines; a note without a project asks where the task goes.
	const noteTask = async (note: NoteDocument, part: NoteSelection | null) => {
		const projectId = note.project ?? (await window.brigadir.noteTaskProjectMenu());
		if (!projectId) return;
		const title = note.title || t(locale, 'Untitled note'),
			text = withoutNoteImages(part ? part.text : note.text),
			first =
				(part ? part.text : note.text)
					.replace(noteImagePattern, '')
					.split('\n')
					.map((line) => line.replace(/^\s*(#{1,6}|[-*+]|\d+\.)\s+/, '').trim())
					.find(Boolean) ?? '';
		setDuplicateSource(undefined);
		setRescheduling(undefined);
		setProposalSheet(undefined);
		setRelaySource(undefined);
		setEditing(undefined);
		setNoteSheet({
			id: note.id,
			title,
			prompt: text,
			name: first.slice(0, 80),
			range: part
				? part.startLine === part.endLine
					? `${part.startLine}`
					: `${part.startLine}–${part.endLine}`
				: null,
			after: part ? part.endLine : null,
		});
		setNewBacklog(false);
		setNewProject(projectId);
	};
	// spec/notifications-slack-notes-and-schedules#note-split: a note without a project asks where the tasks go, as one task does.
	const splitNote = async (note: NoteDocument) => {
		const projectId = note.project ?? (await window.brigadir.noteTaskProjectMenu());
		if (!projectId) return;
		setNoteSplit({
			id: note.id,
			title: note.title || t(locale, 'Untitled note'),
			text: note.text,
			projectId,
		});
	};
	// spec/todo-and-slack-inbox#todo-item: a to-do of a list without a project asks where the task goes, as a note does.
	const todoTask = async (seed: TodoTaskSeed) => {
		const projectId = seed.project ?? (await window.brigadir.noteTaskProjectMenu());
		if (!projectId) return;
		showNew(projectId);
		setTodoSheet({ name: seed.title.slice(0, 80), prompt: seed.prompt, from: seed.from });
	};
	// spec/todo-and-slack-inbox#slack-inbox-to-task: the conversation's task; without a project of its own it asks where it goes.
	const slackTask = async (key: string) => {
		try {
			const seed = await window.brigadir.slackInboxTask(key),
				projectId = seed.project ?? (await window.brigadir.noteTaskProjectMenu());
			if (!projectId) return;
			showNew(projectId);
			setTodoSheet({ name: seed.title.slice(0, 80), prompt: seed.prompt, slack: key });
		} catch {
			toastError(t(locale, 'Could not read Slack.'));
		}
	};
	/** spec/composer-steering-queue-and-ghost#task-question: the answer's own task; it opens once created. */
	const questionTask = (projectId: string, seed: { name: string; prompt: string }) => {
		showNew(projectId);
		setTodoSheet({ ...seed, open: true });
	};
	const suggestionActions = {
		todo: appearance.modules.todo,
		start: (row: import('@brigadir/core').Suggestion) =>
			void todoTask({
				project: row.project,
				title: row.title,
				prompt: row.title + '\n\n' + row.evidence,
			}),
	};
	const openNoteTask = (projectId: string, taskId: string) => {
		const found = workspace?.tasks.find(
			(item) => item.projectId === projectId && item.id === taskId
		);
		if (found) openTask(found);
	};
	const relayTask = (task: AgentTask, point?: RelayPoint) => {
		if (['backlog', 'preparing'].includes(task.status)) return;
		setDuplicateSource(undefined);
		setRescheduling(undefined);
		setProposalSheet(undefined);
		setEditing(undefined);
		setRelaySource(task);
		setRelayPoint(point);
		setNewBacklog(false);
		setNewProject(task.projectId);
	};
	useEffect(() => {
		const stop = window.brigadir.onAppearanceChanged(setAppearance);
		void load();
		let refresh: ReturnType<typeof setTimeout> | undefined,
			refreshAt = 0;
		const stopEvents = onSessionEvent(({ record }) => {
			if (!record || workspaceEventKinds.has(record.event.kind)) {
				// Tool updates stream with command output; the sidebar activity line can trail them by a second.
				const wait =
					record?.event.kind === 'tool.changed' || record?.event.kind === 'usage.changed'
						? 1000
						: 150;
				if (refresh && refreshAt > Date.now() + wait) {
					clearTimeout(refresh);
					refresh = undefined;
				}
				if (!refresh) {
					refreshAt = Date.now() + wait;
					refresh = setTimeout(() => {
						refresh = undefined;
						void load();
					}, wait);
				}
			}
		});
		const stopNavigation = window.brigadir.onNavigate((route) => {
			location.hash = route;
		});
		const handleHash = () => setRoute(location.hash);
		window.addEventListener('hashchange', handleHash);
		return () => {
			stopNavigation();
			stop();
			stopEvents();
			clearTimeout(refresh);
			window.removeEventListener('hashchange', handleHash);
		};
	}, [load, setAppearance]);
	useApplyAppearance(appearance);
	const locale = appearance.locale;
	const task = workspace?.tasks.find(
		(item) => item.id === selectedTask?.id && item.projectId === selectedTask.projectId
	);
	const launchProject = workspace?.projects.find((project) => project.id === newProject);
	// spec/tasks#new-task-page: going anywhere else closes the page; its draft stays for the next time.
	const place = [
			selectedTask,
			projectVisits,
			mainTree,
			notesRoute,
			schedulesRoute,
			brigadirRoute,
			todoRoute,
			slackRoute,
		],
		lastPlace = useRef({ place, newProject });
	useEffect(() => {
		const last = lastPlace.current;
		lastPlace.current = { place, newProject };
		if (newProject && last.newProject === newProject && place.some((at, i) => at !== last.place[i]))
			setNewProject(null);
		if (!newProject) setRescheduling(undefined);
	}, [...place, newProject]);
	const activeProject =
		workspace?.projects.find((project) => project.id === (task?.projectId ?? selectedProject)) ??
		(selectedProject === '*' ? undefined : workspace?.projects[0]);
	const colors = projectColors(workspace?.projects.map((project) => project.id) ?? []);
	const iconProject = workspace?.projects.find((project) => project.id === iconPicker);
	// spec/tasks#archive: archived tasks leave the cards, counts and filters; the archive section and window show them.
	const live =
			workspace?.tasks.filter(
				(item) => !item.archived && (quietRuns || !item.scheduleRun?.quiet)
			) ?? [],
		archived = archivedTasks(workspace?.tasks ?? []);
	// spec/pull-requests-and-ci#pr-agent: the agent of a PR lives in Pull requests, not in Tasks.
	const here = live.filter((item) => !isPRAgent(item));
	useSidebarOrder(
		sidebarTasks(workspace?.tasks ?? [], quietRuns, prWaits)
			.map((task) => `${task.projectId}/${task.id}`)
			.join('|'),
		`${route}/${sidebarHidden}/${grouping}/${statusFilter}/${starter}/${taskFilter}/${collapsedProjects.join(',')}/${filteredCollapsed.join(',')}`
	);
	const boardProject = selectedProject === '*' ? '*' : activeProject?.id;
	/** spec/sidebar#section-rail: a section's tile or key opens it with the sidebar; the open section's own hides and shows the sidebar. */
	const openSection = (next: typeof section) => {
		// spec/notifications-slack-notes-and-schedules#notes + spec/sidebar#section-rail: from the Notes screen a section's tile goes back to that section's board, the sidebar shown.
		if (notesOpen || schedulesOpen || brigadirOpen || todoOpen || slackOpen || spendOpen) {
			useWorkspace.getState().closeSpend();
			useWorkspace.getState().closeNotes();
			useWorkspace.getState().closeSchedules();
			closeBrigadir();
			closeTodo();
			closeSlack();
			setSidebarHidden(false);
			if (next === section) return;
		}
		// spec/sidebar#all-projects: the tile of the open Tasks leads to the board of all projects; there it hides the sidebar as any tile does.
		if (next === section && next === 'tasks' && (task || selectedProject !== '*')) {
			selectProject('*');
			setSidebarHidden(false);
			return;
		}
		if (next === section) {
			setSidebarHidden((value) => !value);
			return;
		}
		setSidebarHidden(false);
		const store = useWorkspace.getState();
		if (next === 'prs') {
			// What Tasks showed — a task or a project's board — comes back with Tasks.
			taskBeforePRs.current = task
				? { projectId: task.projectId, id: task.id }
				: { projectId: selectedProject ?? activeProject?.id ?? '*', id: null };
			// The section stands beside no task (spec/pull-requests-and-ci#pr-queue).
			store.selectProject(taskBeforePRs.current.projectId);
		} else {
			const from = usePRSection.getState().from,
				back = taskBeforePRs.current ?? from;
			taskBeforePRs.current = null;
			usePRSection.setState({ from: null });
			// The full view of a PR's agent belongs to Pull requests.
			if (task && isPRAgent(task)) store.selectProject(task.projectId);
			if (back?.id) {
				if (
					workspace?.tasks.some((item) => item.id === back.id && item.projectId === back.projectId)
				)
					store.selectTask(back.projectId, back.id);
			} else if (back) store.selectProject(back.projectId);
		}
		useSurfaceLayout.getState().setSection(next);
	};
	// spec/pull-requests-and-ci#pr-agent: a PR's agent opened from anywhere — a notification, ⌘J, the search — is its PR.
	useEffect(() => setAgentPROpener(openPRAgentTask), []);
	// spec/sidebar#section-rail: Pull requests shows no task but the full view of a PR's agent — a task opened from elsewhere (⌘J, a notification) opens Tasks.
	useEffect(() => {
		if (task && isPRAgent(task)) {
			if (prsModule && section !== 'prs') useSurfaceLayout.getState().setSection('prs');
		} else if (task && section === 'prs') {
			taskBeforePRs.current = null;
			useSurfaceLayout.getState().setSection('tasks');
		}
	}, [task?.id, task?.projectId, section]);
	const addProject = () => {
		void window.brigadir.addProject().then(
			async (project) => {
				if (project) selectProject(project.id);
				await load();
			},
			() => toastError(t(locale, 'Could not add the project.'))
		);
	};
	const openTask = (task: AgentTask) => {
		if (task.status === 'backlog' && !task.hasStarted) editTask(task);
		else useWorkspace.getState().selectTask(task.projectId, task.id);
	};
	// spec/tasks#app-links: nothing starts here. The page opens on the link's text, and only its own button starts the task.
	const pageOpen = useRef(false);
	pageOpen.current = !!newProject;
	useEffect(
		() =>
			window.brigadir.onAppLink((link) => {
				if (link.kind === 'unknown') {
					toastWarning(t(locale, 'Brigadir cannot open this link'));
					return;
				}
				setSettings(false);
				if (location.hash === '#kit') location.hash = 'workspace';
				if (pageOpen.current) toastWarning(t(locale, 'Close this page to open the link'));
				setAppLink(link);
			}),
		[locale]
	);
	useEffect(() => {
		if (!appLink || !workspace || newProject) return;
		setAppLink(null);
		if (appLink.kind === 'task') {
			const found = workspace.tasks.find(
				(item) => item.projectId === appLink.projectId && item.id === appLink.id
			);
			if (found) openTask(found);
			else toastWarning(t(locale, 'The task from the link was not found'));
			return;
		}
		if (appLink.kind !== 'new') return;
		const named = appLinkProject(workspace.projects, appLink.project),
			project = named ?? activeProject ?? workspace.projects[0];
		if (!project) {
			toastWarning(t(locale, 'Add a project to open the link'));
			return;
		}
		if (appLink.project && !named)
			toastWarning(
				t(locale, 'No project “{name}”. Choose one on the page.').replace(
					'{name}',
					() => appLink.project
				)
			);
		showNew(project.id);
		setTodoSheet({ name: appLink.name, prompt: appLink.prompt, open: true, link: true });
	}, [appLink, workspace, newProject]);
	/** spec/tasks#move-to-worktree: the host starts the move (or says why not); the chat row follows it. */
	const moveToWorktree = (target: AgentTask) =>
		window.brigadir.sendCommand(target, { kind: 'moveToWorktree' }).catch((error: unknown) => {
			const message =
				error instanceof Error
					? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
					: '';
			toastError(
				isMessageKey(message) ? t(locale, message) : t(locale, 'Could not move to a worktree')
			);
		});
	/** spec/tasks#task-later: says until when, with Undo. */
	const showSnoozedToast = (task: AgentTask) => {
		const later = useWorkspace
			.getState()
			.workspace?.tasks.find(
				(item) => item.projectId === task.projectId && item.id === task.id
			)?.later;
		if (!later) return;
		showToast(taskSnoozedText(locale, later), {
			label: t(locale, 'Undo (toast)'),
			run: () => {
				void window.brigadir
					.taskRowAction(task, 'wake')
					.then(load)
					.catch(() => toastError(t(locale, 'Could not bring the task back.')));
			},
		});
	};
	const taskMenu = (task: AgentTask): Promise<string | null> => {
		const focused = document.activeElement,
			fromBoard = !!focused?.closest('[data-board-task]');
		return window.brigadir
			.taskMenu(task)
			.then(async (action) => {
				if (action === 'rename') {
					setRenaming(task);
				}
				if (action === 'duplicate') {
					setEditing(undefined);
					setRelaySource(undefined);
					setDuplicateSource(task);
					setNewBacklog(task.status === 'backlog');
					setNewProject(task.projectId);
				}
				if (action === 'repeat') repeatTask(task);
				if (action === 'diff') {
					showTaskDiff(task);
					useWorkspace.getState().selectTask(task.projectId, task.id);
				}
				if (action === 'relay') relayTask(task);
				if (action === 'edit') editTask(task);
				if (action === 'open') openTask(task);
				if (action === 'archived') showArchiveToast(task);
				if (action === 'move') void moveToWorktree(task);
				await load();
				if (action === 'later') showSnoozedToast(task);
				if (action?.startsWith('ask:'))
					useWorkspace.getState().askBot(action.slice(4), taskToken(task.id));
				if (fromBoard) followBoardFocus(focused, task.id, '[data-project-screen] button');
				return action;
			})
			.catch(() => {
				toastError(t(locale, 'The task menu action failed.'));
				return null;
			});
	};
	// Stable identities for memoized sidebar rows; they always call the latest handlers.
	const handlers = useRef({ openTask, taskMenu });
	handlers.current = { openTask, taskMenu };
	const openTaskStable = useCallback((task: AgentTask) => handlers.current.openTask(task), []),
		taskMenuStable = useCallback((task: AgentTask) => handlers.current.taskMenu(task), []);
	/** Settings on a tab, at a module or a setting a chat's card names. */
	const openSettingsAt = (target: { tab: SettingsTab; setting?: string; module?: 'slack' }) => {
		setSettingsTarget(
			target.module ? { module: target.module } : target.setting ? { setting: target.setting } : {}
		);
		setSettings(target.tab);
	};
	const projectMenu = (id: string) => {
		void window.brigadir
			.projectMenu(id)
			.then(async (action) => {
				if (action === 'knowledge') setKnowledgeProject(id);
				// spec/pull-requests-and-ci#review-notes
				if (action === 'review-notes') openReviewNotes(id);
				// spec/sidebar#project-groups: «Project icon» opens the same picker as the icon, anchored to the group's icon.
				if (action === 'icon') {
					const button = document.querySelector<HTMLElement>(
						`[data-project-icon-button="${CSS.escape(id)}"]`
					);
					if (button) {
						iconAnchor.current = button;
						setIconPicker(id);
					}
				}
				if (action === 'new-task') showNew(id);
				// spec/tasks#terminal-chats
				if (action === 'terminal-chats') setTerminalChats({ projectId: id });
				// spec/coordinator#coordinator-view
				if (action === 'coordinator') useWorkspace.getState().openCoordinator(id);
				if (action === 'main-tree') await useWorkspace.getState().openMainTree(id, null);
				if (action === 'removed') setNewProject(null);
				await load();
			})
			.catch(() => toastError(t(locale, 'The project menu action failed.')));
	};
	// spec/sidebar#layout suppression needs the task that is actually visible, not the menu context.
	useEffect(() => {
		void window.brigadir
			.setVisibleTask(
				task && route !== '#kit' ? { projectId: task.projectId, id: task.id } : null,
				route === '#kit' ? null : (activeProject?.id ?? null)
			)
			.catch(() => {});
	}, [task?.id, task?.projectId, activeProject?.id, route, remoteEpoch]);
	useEffect(
		() =>
			window.brigadir.onNotificationOpen((key) => {
				if (location.hash === '#kit') location.hash = 'workspace';
				useWorkspace.getState().selectTask(key.projectId, key.id);
				void load().then(() => {
					// spec/smoke-run#ready-surfaces: Ready to look opens the screen as the chat row's `Show` does.
					const show = key.show,
						task = useWorkspace
							.getState()
							.workspace?.tasks.find(
								(item) => item.projectId === key.projectId && item.id === key.id
							);
					if (!show || !task) return;
					if (show.where === 'simulator') setTaskSimulator(task);
					else if (show.tab) setTaskBrowser(task, show.tab, '', 'front');
				});
			}),
		[load]
	);
	// spec/browser-and-simulator#simulator: «Commands» in the simulator column opens the Commands tab of Search Everywhere.
	useEffect(() => {
		const open = (event: Event) => {
			if (
				(event as CustomEvent).detail === 'commands' &&
				useWorkspace.getState().appearance.modules.commands
			)
				setSearch('commands');
		};
		addEventListener('brigadir:search', open);
		return () => removeEventListener('brigadir:search', open);
	}, []);
	// spec/browser-and-simulator#simulator: `simulator_open` opens the column in the agent's task, shown or parked.
	// spec/browser-and-simulator#opening-tabs: the browser column opens for the agent the same way.
	useEffect(
		() =>
			window.brigadir.onBrowserShow(({ key, tab, front }) => {
				const task = useWorkspace
					.getState()
					.workspace?.tasks.find((item) => item.projectId === key.projectId && item.id === key.id);
				if (task) setTaskBrowser(task, tab, '', front ? 'front' : 'agent');
			}),
		[]
	);
	useEffect(
		() =>
			window.brigadir.onSimulatorEvent((event) => {
				if ('waiting' in event) setSimulatorWaiting(event.projectId, event.waiting);
				if (!('show' in event)) return;
				const task = useWorkspace
					.getState()
					.workspace?.tasks.find(
						(item) => item.projectId === event.show.projectId && item.id === event.show.id
					);
				if (task) setTaskSimulator(task);
			}),
		[]
	);
	useEffect(
		() =>
			window.brigadir.onProjectOpen((id) => {
				if (location.hash === '#kit') location.hash = 'workspace';
				selectProject(id);
				void load();
			}),
		[load, selectProject]
	);
	const needsYou = live.filter((task) => task.status === 'needs-you');
	useMenuContext(
		// spec/todo-and-slack-inbox#todo-item: on the Todo screen ⌘N is Add a to-do, not New task.
		!!activeProject && route !== '#kit' && !todoOpen,
		!!(task || mainTree) && route !== '#kit',
		needsYou.length > 0 && route !== '#kit',
		!!task && !task.archived && !['backlog', 'preparing'].includes(task.status) && route !== '#kit',
		!!task && !!workspace && canArchive(task, workspace.tasks) && route !== '#kit',
		// spec/tasks#move-to-worktree: the same rule as the menus; the host repeats it with what only it knows.
		!!task &&
			moveRefusal(task, { moving: false, git: !!task.taskTree }) === null &&
			route !== '#kit'
	);
	// spec/todo-and-slack-inbox#todo-reminder: a reminder's banner or center row opens Todo at its to-do.
	useEffect(() => {
		if (!appearance.modules.todo) return;
		return window.brigadir.onTodoOpen(({ list, item }) => {
			setSettings(false);
			useWorkspace.getState().openTodo(list, item);
		});
	}, [appearance.modules.todo]);
	// spec/settings-modules-and-onboarding#brigadir-chat-tools: the chat's `settings_open` — Settings at the row, lit as from Search Everywhere.
	useEffect(
		() =>
			window.brigadir.onBrigadirOpenSettings((target) => {
				setSettingsTarget(target.setting ? { setting: target.setting } : {});
				setSettings(target.tab);
			}),
		[]
	);
	useEffect(
		() =>
			window.brigadir.onWorkspaceAction((action) => {
				// spec/composer#window-snapshot: the picture is already taken, so an open dialog does not lose it; the attachment waits in the composer.
				if (action === 'window-snapshot') {
					if (snapshotToPage()) return;
					if (task)
						void windowSnapshot(locale, { projectId: task.projectId, id: task.id })
							.then((added) => added && placeTaskAttachment(task, added))
							.catch(() =>
								toastError(
									t(locale, 'The image could not be attached. Check the attachment limits.')
								)
							);
					else if (activeProject) {
						snapshotToNextPage();
						showNew(activeProject.id);
					} else toastError(t(locale, 'Open a project to add a window snapshot.'));
					return;
				}
				if (document.querySelector('dialog[open]')) return;
				if (action === 'relay' && task) relayTask(task);
				if (action === 'open-project') addProject();
				if (action === 'close-task') useWorkspace.setState({ selectedTask: null });
				if (action === 'archive') setArchiveWindow({ projectId: null });
				// spec/tasks#branch-cleanup: View ▸ Clean up branches opens the window on Branches.
				if (action === 'branch-cleanup') setArchiveWindow({ projectId: null, view: 'branches' });
				// spec/sidebar#section-rail: ⌃⌘3 opens Notes; on the Notes screen it hides and shows the sidebar, like the other sections.
				if (action === 'notes' && useWorkspace.getState().appearance.modules.notes) {
					if (useWorkspace.getState().notes) setSidebarHidden((value) => !value);
					else openNotes();
				}
				if (action === 'note-new' && useWorkspace.getState().appearance.modules.notes)
					void window.brigadir
						.createNote(null, '')
						.then((id) => openNotes(id))
						.catch(() => toastError(t(locale, 'Could not create the note.')));
				if (action === 'move-worktree' && task) void moveToWorktree(task);
				if (action === 'archive-task' && task && workspace && canArchive(task, workspace.tasks))
					void archiveTask(task).catch(() => toastError(t(locale, 'Could not archive the task.')));
				if (action === 'new-task' && activeProject) {
					if (!task && mainTree?.task.projectId === activeProject.id)
						setQuickTask({ projectId: activeProject.id, scopeId: mainTree.scopeId });
					else showNew(activeProject.id);
				}
				if (
					action === 'command-new' &&
					activeProject &&
					useWorkspace.getState().appearance.modules.commands
				)
					useCommandEditor.getState().open({ projectId: activeProject.id, command: null, task });
				// spec/notifications-slack-notes-and-schedules#schedules: ⌃⌘4 opens Schedules (again — hides and shows the sidebar); File ▸ New schedule the sheet.
				if (action === 'schedules' && useWorkspace.getState().appearance.modules.schedules) {
					if (useWorkspace.getState().schedules) setSidebarHidden((value) => !value);
					else openSchedules();
				}
				if (action === 'schedule-new' && useWorkspace.getState().appearance.modules.schedules)
					newSchedule();
				// spec/tasks#terminal-chats: File ▸ Conversations from the terminal.
				if (action === 'terminal-chats') setTerminalChats({ projectId: activeProject?.id ?? null });
				// spec/agents-and-providers#token-history: View ▸ Token usage; the page itself has no key.
				if (action === 'token-usage') useWorkspace.getState().openSpend();
				if (action === 'section-tasks') openSection('tasks');
				if (action === 'section-prs' && prsModule) openSection('prs');
				// spec/settings-modules-and-onboarding#brigadir-chat-entry: ⌃⌘5 opens Brigadir; there it hides and shows the sidebar.
				// spec/todo-and-slack-inbox#todo-entry: ⌃⌘6 opens Todo; there it hides and shows the sidebar.
				if (action === 'section-todo' && useWorkspace.getState().appearance.modules.todo) {
					if (useWorkspace.getState().todo) setSidebarHidden((value) => !value);
					else {
						setSidebarHidden(false);
						useWorkspace.getState().openTodo();
					}
				}
				// spec/voice#voice-start: Talk to Brigadir from the menu or Search Everywhere; the system-wide key reaches main directly.
				if (action === 'voice' && useWorkspace.getState().appearance.modules.voice)
					void window.brigadir.voiceCommand('toggle').catch(() => {});
				if (action === 'brigadir-memory') {
					setSidebarHidden(false);
					useWorkspace.getState().openMemory();
				}
				if (action === 'bot-new') {
					setSidebarHidden(false);
					if (!useWorkspace.getState().brigadir) useWorkspace.getState().openBrigadir();
					setNewBot(true);
				}
				if (action === 'section-bots') {
					if (useWorkspace.getState().brigadir) setSidebarHidden((value) => !value);
					else {
						setSidebarHidden(false);
						enterBots.current();
					}
				}
				// spec/todo-and-slack-inbox#slack-inbox-entry: ⌃⌘7 opens Slack; there it hides and shows the sidebar.
				if (action === 'section-slack' && useWorkspace.getState().appearance.modules.slack) {
					if (useWorkspace.getState().slack) setSidebarHidden((value) => !value);
					else {
						setSidebarHidden(false);
						useWorkspace.getState().openSlack(slackHome);
					}
				}
				if (action === 'sidebar-toggle') {
					setSidebarHidden((value) => !value);
					if (document.activeElement?.closest('aside'))
						(document.querySelector('main') as HTMLElement | null)?.focus();
				}
				if (action === 'sidebar-filter') {
					setSidebarHidden(false);

					setFilterFocus((value) => value + 1);
				}
				if (action === 'needs-next' || action === 'needs-previous') {
					if (!needsYou.length) return;
					const index = needsYou.findIndex(
							(item) => item.id === task?.id && item.projectId === task.projectId
						),
						step = action === 'needs-next' ? 1 : -1,
						next =
							needsYou[
								index < 0
									? step === 1
										? 0
										: needsYou.length - 1
									: (index + step + needsYou.length) % needsYou.length
							]!;
					useWorkspace.getState().selectTask(next.projectId, next.id);
				}
			}),
		[activeProject?.id, task?.id, task?.projectId, workspace, mainTree, section, prsModule]
	);
	useEffect(() => setFilteredCollapsed([]), [statusFilter, taskFilter, starter]);
	const filtering = starter !== null || statusFilter !== null || !!taskFilter.trim();
	const isProjectCollapsed = (id: string) =>
		(filtering ? filteredCollapsed : collapsedProjects).includes(id);
	const matches = (item: AgentTask) =>
		!isPRAgent(item) &&
		startedByMatches(item, starter, live) &&
		sidebarMatches(item, statusFilter) &&
		(!taskFilter.trim() ||
			item.title.toLocaleLowerCase(locale).includes(taskFilter.trim().toLocaleLowerCase(locale)));
	// A foreman stays listed while any of its workers matches (spec/sidebar#filter-behaviour).
	const listed = (item: AgentTask) =>
		matches(item) ||
		live.some(
			(worker) =>
				worker.projectId === item.projectId && worker.crewTaskId === item.id && matches(worker)
		);
	const handleRetry = () => {
		void load();
	};
	const taskPage = launchProject && (
		<NewTask
			key={`${launchProject.id}/${newWhen}/${newBacklog}/${rescheduling?.schedule.id ?? editing?.id ?? duplicateSource?.id ?? (relaySource && `${relaySource.id}/${relayPoint?.seq ?? ''}`) ?? proposalSheet?.proposal.id ?? noteSheet?.id ?? todoSheet?.slack ?? todoSheet?.name ?? 'new'}`}
			backlog={newBacklog}
			{...(duplicateSource ? { duplicateSource } : {})}
			{...(relaySource ? { relaySource, ...(relayPoint ? { relayPoint } : {}) } : {})}
			{...(proposalSheet ? { proposal: proposalSheet } : {})}
			{...(noteSheet ? { note: noteSheet } : {})}
			{...(todoSheet ? { seed: todoSheet } : {})}
			{...(editing ? { editing } : {})}
			{...(rescheduling ? { rescheduling } : {})}
			when={newWhen}
			scheduled={(schedule) => {
				setNewProject(null);
				setDuplicateSource(undefined);
				setRescheduling(undefined);
				openSchedules({ projectId: schedule.projectId, id: schedule.id });
			}}
			projectId={launchProject.id}
			projectName={launchProject.name}
			projects={workspace?.projects ?? []}
			projectSlots={colors}
			onProject={(id, typed) => {
				if (typed) setTodoSheet((seed) => seed && { ...seed, ...typed });
				setNewProject(id);
			}}
			locale={locale}
			close={() => setNewProject(null)}
			created={async (task) => {
				// spec/notifications-slack-notes-and-schedules#notes: the link back goes into the note, under the lines the task came from.
				if (noteSheet)
					await window.brigadir
						.linkNoteTask(
							noteSheet.id,
							{ projectId: task.projectId, id: task.id, title: task.title },
							noteSheet.after
						)
						.catch(() => toastError(t(locale, 'Could not save the note. Changes are kept.')));
				// spec/todo-and-slack-inbox#todo-task: the to-do shows the task's state and is checked when it is completed.
				if (todoSheet?.from)
					await window.brigadir
						.linkTodoTask(todoSheet.from.list, todoSheet.from.item, {
							projectId: task.projectId,
							id: task.id,
							title: task.title.slice(0, 500),
						})
						.catch(() => toastError(t(locale, 'Could not link the task to the to-do.')));
				await load();
				/* spec/tasks#agent-created-tasks: a task from a proposal leaves you in the chat it came from; its row there opens it. */ if (
					proposalSheet
				) {
				} else if (noteSheet || (todoSheet && !todoSheet.open)) {
					// The person stays in the note or the list.
				} else if (task.status === 'backlog') selectProject(task.projectId);
				else useWorkspace.getState().selectTask(task.projectId, task.id);
				setNewProject(null);
				setEditing(undefined);
				setProposalSheet(undefined);
				setNoteSheet(undefined);
				setTodoSheet(undefined);
			}}
		/>
	);
	const content = (
		<AgentsProvider locale={locale}>
			<ForgeProvider
				key={`${(task ?? mainTree?.task)?.projectId}/${(task ?? mainTree?.task)?.id}`}
				task={task ?? mainTree?.task}
				locale={locale}>
				<PullRequestsProvider projectId={activeProject?.id} taskId={task?.id ?? mainTree?.task.id}>
					<CIWatchEvents locale={locale} />
					<div className={styles.window}>
						{launchConflict && (
							<LockConflict
								key={launchConflict.id}
								conflict={launchConflict}
								locale={appearance.locale}
							/>
						)}
						{knowledgePresent && lastKnowledgeProject.current && (
							<RejectedKnowledge
								key={lastKnowledgeProject.current}
								projectId={lastKnowledgeProject.current}
								locale={locale}
								open={Boolean(knowledgeProject)}
								close={() => setKnowledgeProject(null)}
							/>
						)}
						{connect && !remoteMachine && (
							<RemoteConnect
								key={JSON.stringify(connect)}
								locale={locale}
								machine={connect.machine}
								pair={connect.pair}
								close={() => setConnect(null)}
							/>
						)}
						<RemoteCover locale={locale} workspace={workspace} />
						{settings && (
							<LayoutSettings
								locale={locale}
								initialTab={settings}
								highlight={settingsTarget.setting}
								keymapQuery={settingsTarget.keymap}
								remoteDialog={settingsTarget.remote}
								remotePart={settingsTarget.remotePart}
								module={settingsTarget.module}
								close={() => {
									setSettings(false);
									setSettingsTarget({});
								}}
							/>
						)}
						{intro && (
							<Intro
								locale={locale}
								close={(projectId, newTask) => {
									setIntro(false);
									void load();
									if (projectId) useWorkspace.getState().selectProject(projectId);
									if (newTask && projectId) showNew(projectId);
								}}
							/>
						)}
						{noteSplit && (
							<NoteSplitDialog
								source={noteSplit}
								locale={locale}
								close={() => setNoteSplit(null)}
								created={() => void load()}
								onOpenTask={(task) => {
									setNoteSplit(null);
									openNoteTask(task.projectId, task.id);
								}}
							/>
						)}
						{whatsNew && <WhatsNew locale={locale} versions={whatsNew} close={closeWhatsNew} />}
						{search && (
							<Search
								mode={search.mode}
								initialQuery={search.query}
								workspace={workspace}
								task={task}
								mainTree={mainTree?.task ?? null}
								project={activeProject}
								locale={locale}
								close={() => setSearch(null)}
								openSettings={(tab, target) => {
									setSettingsTarget(target);
									setSettings(tab);
								}}
							/>
						)}
						{terminalChats && (
							<TerminalChats
								locale={locale}
								projectId={terminalChats.projectId}
								close={() => setTerminalChats(null)}
								added={async (open) => {
									await load();
									if (open) useWorkspace.getState().selectTask(open.projectId, open.id);
								}}
							/>
						)}
						{archiveWindow && workspace && (
							<ArchiveWindow
								taskMenu={taskMenu}
								workspace={workspace}
								locale={locale}
								projectId={archiveWindow.projectId}
								view={archiveWindow.view}
								close={() => setArchiveWindow(null)}
								openTask={(item) => {
									if (location.hash === '#kit') location.hash = 'workspace';
									useWorkspace.getState().selectTask(item.projectId, item.id);
								}}
								openSettings={() => {
									setSettingsTarget({});
									setSettings('agents');
								}}
								searchAll={(query) => setSearchState({ mode: 'all', query })}
							/>
						)}
						{appearance.modules.commands && <CommandEditorHost locale={locale} />}
						<ReviewLaunchHost locale={locale} />
						{route === '#kit' ? (
							<>
								<div className={styles.sidebarChrome} />
								<Kit locale={locale} />
							</>
						) : (
							<div
								className={styles.layout}
								style={
									{
										'--bot-panel-width': `${botView?.bot.panel.width ?? botPanelWidth.default}px`,
										'--sidebar-width': `${sidebarWidth}px`,
										'--remote-chip-w': `${remoteChipWidth}px`,
									} as CSSProperties
								}
								data-sidebar-hidden={sidebarHidden}
								data-sidebar-present={sidebarPresent}
								data-no-list={spendOpen || undefined}
								data-chip-shown={remoteChipWidth > 0 || undefined}>
								{/* spec/sidebar#section-rail: the sections rail left of the sidebar; it stays when the sidebar hides. The bell (spec/notifications-slack-notes-and-schedules#notification-center),
								    Remote (spec/sidebar#project-groups), the limits (spec/agents-and-providers#quota-sources) and Settings live here, not in the sidebar. */}
								<SectionsRail
									locale={locale}
									modules={{
										prs: prsModule,
										notes: appearance.modules.notes,
										schedules: appearance.modules.schedules,
										todo: appearance.modules.todo,
										slack: appearance.modules.slack,
									}}
									selected={
										todoOpen
											? 'todo'
											: slackOpen
												? 'slack'
												: brigadirOpen
													? 'brigadir'
													: notesOpen
														? 'notes'
														: schedulesOpen
															? 'schedules'
															: spendOpen
																? null
																: section
									}
									counts={{
										tasks:
											here.filter((item) => item.status === 'needs-you').length +
											mattersAsking(
												(bots?.bots ?? []).flatMap((view) => view.matters ?? []),
												'*'
											).length,
										bots: casesNeeding(cases).length,
										prs: railPRs.loaded ? queueNeeds(prAll) : 0,
										slack: slackInbox.view?.waiting ?? 0,
									}}
									scheduleDot={scheduleDot}
									brigadirDot={brigadirDot}
									todoDot={todoDot}
									onOpen={(id) => {
										if (id === 'notes') {
											if (notesOpen) setSidebarHidden((value) => !value);
											else openNotes();
										} else if (id === 'schedules') {
											if (schedulesOpen) setSidebarHidden((value) => !value);
											else {
												setSidebarHidden(false);
												openSchedules();
											}
										} else if (id === 'todo') {
											if (todoOpen) setSidebarHidden((value) => !value);
											else {
												setSidebarHidden(false);
												openTodo();
											}
										} else if (id === 'brigadir') {
											if (brigadirOpen) setSidebarHidden((value) => !value);
											else {
												setSidebarHidden(false);
												enterBots.current();
											}
										} else if (id === 'slack') {
											if (slackOpen) setSidebarHidden((value) => !value);
											else {
												setSidebarHidden(false);
												openSlack(slackHome);
											}
										} else openSection(id);
									}}
									tools={
										<>
											{/* spec/autonomy#tile: Autonomy, above Talk to Brigadir, in every section and layout. */}
											<AutonomyTile locale={locale} onCustomize={() => setSettings('autonomy')} />
											{/* spec/voice#voice-start: Talk to Brigadir, above Notifications, while the Voice module is on. */}
											{appearance.modules.voice && <VoiceTile locale={locale} />}
											<NotificationBell
												locale={locale}
												size="xl"
												placement="rail"
												bots={bots?.bots ?? []}
											/>
											{/* spec/remote-access-and-mobile#module-and-settings: this machine's button, or the chip of another machine's window. */}
											<RemoteWindowChip
												locale={locale}
												size="xl"
												placement="rail"
												openSettings={openRemoteSettings}
												openConnect={setConnect}
												onWidth={setRemoteChipWidth}
											/>
											<QuotaButton locale={locale} placement="rail" />
											<SettingsTile locale={locale} onClick={() => setSettings('appearance')} />
										</>
									}
								/>
								<aside
									data-app-sidebar
									className={styles.sidebar}
									inert={sidebarHidden}
									aria-hidden={sidebarHidden}
									aria-label={t(locale, 'Projects')}>
									<div className={styles.sidebarChrome} data-sidebar-strip />
									{/* spec/sidebar#section-rail: the section the rail picked — Tasks, or Pull requests in the same look. */}
									{todoOpen && workspace ? (
										<SidebarTodo
											locale={locale}
											projects={workspace.projects}
											tasks={workspace.tasks}
											selected={todoRoute.list}
											onOpen={(id) => openTodo(id)}
										/>
									) : slackOpen ? (
										<SidebarSlack
											locale={locale}
											view={slackInbox.view}
											place={slackRoute.place}
											filterRef={filterInput}
											onPlace={(place) => openSlack(place)}
										/>
									) : brigadirOpen ? (
										<SidebarBots
											locale={locale}
											state={bots}
											bot={botView?.bot.id ?? null}
											chat={brigadirRoute.chat}
											all={!!brigadirRoute.all}
											list={botList}
											groups={cases}
											projects={workspace?.projects ?? []}
											selectedCase={brigadirRoute.case ?? null}
											onList={(list) =>
												void window.brigadir
													.botAction({ kind: 'panel', id: brigadirBotId, panel: { list } })
													.catch(() => toastError(t(locale, 'Could not change the bot.')))
											}
											onCase={(item) =>
												item.kind === 'joint'
													? useWorkspace.getState().openBot(item.view.bot.id, item.chat.id)
													: useWorkspace.getState().openCase(item.id)
											}
											onOpen={(bot, chat) => useWorkspace.getState().openBot(bot, chat)}
											onAllBots={() => useWorkspace.getState().openAllBots()}
											onRequests={(bot, chat) =>
												useWorkspace.getState().openBot(bot, chat, 'overview')
											}
											onNewBot={() => setNewBot(true)}
											onIcon={(bot, anchor) => {
												botIconAnchor.current = anchor;
												setBotIcon(bot);
											}}
											onSettings={(bot) =>
												useWorkspace.getState().openBot(bot, undefined, 'settings')
											}
										/>
									) : schedulesOpen && workspace ? (
										<SidebarSchedules
											locale={locale}
											projects={workspace.projects}
											tasks={workspace.tasks}
											selected={task ? null : schedulesRoute.schedule}
											onSelect={(schedule) => openSchedules(schedule)}
											onNew={() => newSchedule()}
										/>
									) : notesOpen && workspace ? (
										<SidebarNotes
											locale={locale}
											projects={workspace.projects}
											selected={notesRoute.note}
											onOpen={(id) => openNotes(id)}
											onCreateTask={(note) => void noteTask(note, null)}
											onSplit={(note) => void splitNote(note)}
										/>
									) : section === 'prs' && workspace ? (
										<SidebarPRs
											prs={railPRs}
											groups={prGroups}
											workspace={workspace}
											locale={locale}
											colors={colors}
										/>
									) : (
										<>
											{/* spec/appearance#evolution-redesign: the task filter is always there, the status filter beside it. */}
											<div className={styles.taskFilter} data-size="m">
												<SearchField
													className={styles.taskFilterField}
													inputRef={filterInput}
													locale={locale}
													label={t(locale, 'Filter tasks')}
													value={taskFilter}
													onChange={setTaskFilter}
													data-task-filter
													onKeyDown={(event) => {
														if (event.key === 'Escape') {
															event.preventDefault();
															if (taskFilter) setTaskFilter('');
															else (document.querySelector('main') as HTMLElement | null)?.focus();
														}
													}}
												/>
												{/* spec/sidebar#task-grouping: by project or together, as glyphs beside the search. */}
												<Segments
													label={t(locale, 'Task grouping')}
													optionAttribute="task-grouping"
													iconOnly
													options={[
														{
															value: 'project',
															label: t(locale, 'By project'),
															icon: <Glyph name="folder" size={14} />,
														},
														{
															value: 'together',
															label: t(locale, 'Together'),
															icon: <Glyph name="list-bullets" size={14} />,
														},
													]}
													value={grouping}
													onChange={(value) => setTaskGrouping(value as TaskGrouping, locale)}
												/>
												<SidebarFilterButton
													starter={starter}
													onStarter={setStarter}
													locale={locale}
													live={here}
													value={statusFilter}
													onChange={setStatusFilter}
													quiet={
														appearance.modules.schedules
															? {
																	on: quietRuns,
																	count: (workspace?.tasks ?? []).filter(
																		(item) => !item.archived && item.scheduleRun?.quiet
																	).length,
																	toggle: () => setQuietRuns((value) => !value),
																}
															: null
													}
												/>
											</div>

											<div data-sidebar-list className={styles.projectList}>
												<NotificationToast locale={locale} mode={appearance.notificationMode} />
												<AppUpdateToasts locale={locale} />
												{!workspace && !error && <SkeletonRows count={4} height={32} single />}
												{workspace?.projects.length === 0 && (
													<p className={styles.muted}>{t(locale, 'No projects')}</p>
												)}
												{workspace && grouping === 'together' && (
													<TaskSections
														tasks={workspace.tasks.filter(listed)}
														all={workspace.tasks}
														projectId={null}
														projects={workspace.projects}
														filtered={filtering}
														quietRuns={quietRuns}
														locale={locale}
														onMenu={taskMenuStable}
														onOpen={openTaskStable}
													/>
												)}
												{workspace &&
													grouping === 'project' &&
													workspace.projects
														.filter(
															(project) =>
																!filtering ||
																live.some((item) => item.projectId === project.id && matches(item))
														)
														.map((project) => (
															<section
																key={project.id}
																className={styles.project}
																data-open={!isProjectCollapsed(project.id)}>
																<div
																	className={styles.projectHeader}
																	style={projectToneStyle(project, colors.get(project.id) ?? 0)}
																	data-selected={
																		(!task && boardProject === project.id) || undefined
																	}
																	tabIndex={0}
																	aria-label={project.name}
																	onContextMenu={(event) => {
																		event.preventDefault();
																		projectMenu(project.id);
																	}}
																	onKeyDown={(event) => {
																		if (
																			event.key === 'ContextMenu' ||
																			(event.shiftKey && event.key === 'F10')
																		) {
																			event.preventDefault();
																			projectMenu(project.id);
																		}
																	}}>
																	<button
																		className={styles.projectCollapse}
																		disabled={!sidebarReady}
																		aria-label={`${t(locale, isProjectCollapsed(project.id) ? 'Expand project' : 'Collapse project')} · ${project.name}`}
																		title={t(
																			locale,
																			isProjectCollapsed(project.id)
																				? 'Expand project'
																				: 'Collapse project'
																		)}
																		aria-expanded={!isProjectCollapsed(project.id)}
																		onClick={() =>
																			collapseProject(project.id, !isProjectCollapsed(project.id))
																		}>
																		<Glyph name="sidebar-chevron" size={10} />
																	</button>
																	{/* spec/appearance#evolution-redesign: the icon in place of the dot; a click opens «Project icon»; a spinner while the agent picks. */}
																	<button
																		type="button"
																		className={styles.projectIconButton}
																		aria-label={t(locale, 'Project icon · {project}').replace(
																			'{project}',
																			project.name
																		)}
																		title={t(locale, 'Project icon')}
																		aria-haspopup="dialog"
																		aria-expanded={iconPicker === project.id}
																		data-project-icon-button={project.id}
																		data-picking={project.iconPicking || undefined}
																		onClick={(event) => {
																			iconAnchor.current = event.currentTarget;
																			setIconPicker((value) =>
																				value === project.id ? null : project.id
																			);
																		}}>
																		{project.iconPicking ? (
																			<span className={styles.projectPicking}>
																				<Glyph name="agent-run" size={14} />
																			</span>
																		) : (
																			<ProjectIcon
																				project={project}
																				slot={colors.get(project.id) ?? 0}
																				size={22}
																			/>
																		)}
																	</button>
																	<h3 title={project.path}>
																		<button
																			className={styles.projectSelect}
																			aria-pressed={
																				!task && !mainTree && boardProject === project.id
																			}
																			onClick={() => selectProject(project.id)}>
																			{project.name}
																		</button>
																	</h3>
																	{project.iconPicking && (
																		<span className={styles.projectPickingText} data-icon-picking>
																			{t(locale, 'Picking an icon')}
																		</span>
																	)}
																	{!project.iconPicking && (
																		<AttentionPill
																			count={
																				live.filter(
																					(item) =>
																						item.projectId === project.id &&
																						item.status === 'needs-you'
																				).length
																			}
																			label={t(locale, 'Needs you')}
																		/>
																	)}
																	{/* spec/sidebar#project-groups: open or folded, the same tail — Needs you, the archive count and «New task». */}
																	{!project.iconPicking && (
																		<>
																			<ArchiveHeaderButton
																				count={
																					archived.filter((item) => item.projectId === project.id)
																						.length
																				}
																				locale={locale}
																				onClick={() => setArchiveWindow({ projectId: project.id })}
																			/>
																			<IconButton
																				size="s"
																				hint={t(locale, 'New task')}
																				label={`${t(locale, 'New task')} · ${project.name}`}
																				onClick={() => showNew(project.id)}>
																				<Glyph name="plus" size={14} />
																			</IconButton>
																		</>
																	)}
																</div>
																<div
																	className={styles.projectDisclosure}
																	data-project-disclosure={project.id}
																	data-open={!isProjectCollapsed(project.id)}
																	inert={isProjectCollapsed(project.id)}
																	aria-hidden={isProjectCollapsed(project.id)}>
																	<div>
																		<TaskSections
																			tasks={workspace.tasks.filter(
																				(item) => item.projectId === project.id && listed(item)
																			)}
																			all={workspace.tasks}
																			projectId={project.id}
																			projects={workspace.projects}
																			filtered={filtering}
																			quietRuns={quietRuns}
																			locale={locale}
																			onMenu={taskMenuStable}
																			onOpen={openTaskStable}
																		/>
																		{!workspace.tasks.some(
																			(item) => item.projectId === project.id
																		) && <p className={styles.muted}>{t(locale, 'No tasks')}</p>}
																	</div>
																</div>
															</section>
														))}
												{filtering && !live.some(matches) && (
													<p className={styles.muted}>{t(locale, 'No matches')}</p>
												)}
												{/* spec/sidebar#add-project */}
												<div className={styles.leadRow} data-quiet>
													<button className={styles.leadRowButton} onClick={addProject}>
														<Glyph name="folder-plus" size={16} />
														{t(locale, 'Add a project')}
													</button>
												</div>
											</div>
										</>
									)}
									<ArchiveToast locale={locale} />
									<ForgeToast />
									{iconBot && iconBot.bot.id !== brigadirBotId && (
										<IconPicker
											key={iconBot.bot.id}
											owner={botIconOwner(iconBot, bots?.bots.indexOf(iconBot) ?? 0)}
											anchor={botIconAnchor}
											open={!!botIcon}
											locale={locale}
											onClose={() => setBotIcon(null)}
										/>
									)}
									{newBot && (
										<NewBot
											locale={locale}
											bots={(bots?.bots ?? []).map((view) => view.bot)}
											projects={workspace?.projects ?? []}
											onClose={() => setNewBot(false)}
											onCreated={(bot) => {
												setNewBot(false);
												setSidebarHidden(false);
												useWorkspace.getState().openBot(bot.id, null);
											}}
										/>
									)}
									{iconProject && (
										<ProjectIconPicker
											key={iconProject.id}
											project={iconProject}
											slot={colors.get(iconProject.id) ?? 0}
											anchor={iconAnchor}
											open={!!iconPicker}
											locale={locale}
											onClose={() => setIconPicker(null)}
										/>
									)}
								</aside>
								<main className={styles.content} tabIndex={-1}>
									{!taskPage &&
										!task &&
										!boardProject &&
										!notesOpen &&
										!schedulesOpen &&
										!brigadirOpen &&
										!todoOpen &&
										!slackOpen &&
										!spendOpen && (
											<header className={styles.titlebar} data-toast-avoid>
												<span>{activeProject?.name ?? t(locale, 'Brigadir')}</span>
												<AgentsButton />
												<IconButton
													label={t(locale, 'Search Everywhere')}
													onClick={() => setSearch('search')}>
													<Glyph name="search" size={16} />
												</IconButton>
											</header>
										)}
									{taskPage ? (
										taskPage
									) : error ? (
										<div role="alert" className={styles.failed}>
											<EmptyState
												glyph="review-warning"
												title={t(locale, 'Some data could not be read.')}>
												<Button onClick={handleRetry}>{t(locale, 'Retry')}</Button>
											</EmptyState>
										</div>
									) : todoOpen && workspace ? (
										<SurfaceBoundary surface="project" locale={locale} resetKey="todo">
											<TodoScreen
												locale={locale}
												projects={workspace.projects}
												selected={todoRoute.list}
												focus={todoRoute.focus}
												tasks={workspace.tasks}
												pullRequests={appearance.modules.pullRequests}
												onOpenTask={openNoteTask}
												onSelect={(id) => openTodo(id)}
												onMakeTask={(seed) => void todoTask(seed)}
												onSearch={() => setSearch('search')}
											/>
										</SurfaceBoundary>
									) : slackOpen ? (
										<SurfaceBoundary surface="project" locale={locale} resetKey="slack">
											<SlackInboxScreen
												locale={locale}
												view={slackInbox.view}
												error={slackInbox.error}
												place={slackRoute.place}
												open={slackRoute.open}
												onPlace={(place, open) => openSlack(place, open)}
												onOpen={(open) => openSlack(undefined, open)}
												onOpenSettings={() => {
													setSettingsTarget({ module: 'slack' });
													setSettings('modules');
												}}
												onSearch={() => setSearch('search')}
												onMakeTask={(key) => void slackTask(key)}
											/>
										</SurfaceBoundary>
									) : brigadirOpen && brigadirRoute.all ? (
										<SurfaceBoundary surface="project" locale={locale} resetKey="all-bots">
											<SuggestionActions.Provider value={suggestionActions}>
												<AllBots
													locale={locale}
													onSearch={() => setSearch('search')}
													state={bots}
													tasks={workspace?.tasks ?? []}
													projects={workspace?.projects ?? []}
													onOpenTask={(key) =>
														useWorkspace.getState().selectTask(key.projectId, key.id)
													}
													onOpenChat={(id, bot) => useWorkspace.getState().openBot(bot, id)}
												/>
											</SuggestionActions.Provider>
										</SurfaceBoundary>
									) : brigadirOpen && brigadirRoute.case && bots ? (
										<SurfaceBoundary
											surface="project"
											locale={locale}
											resetKey={`case-${brigadirRoute.case}`}>
											<BotCase
												locale={locale}
												onSearch={() => setSearch('search')}
												bots={bots.bots}
												groups={cases}
												id={brigadirRoute.case}
												projects={workspace?.projects ?? []}
												tasks={workspace?.tasks ?? []}
												onOpenTask={(key) =>
													useWorkspace.getState().selectTask(key.projectId, key.id)
												}
											/>
										</SurfaceBoundary>
									) : brigadirOpen && botView ? (
										<SurfaceBoundary
											surface="project"
											locale={locale}
											resetKey={`bot-${botView.bot.id}`}>
											<SuggestionActions.Provider value={suggestionActions}>
												<TriggerPRs.Provider
													value={{
														repos: railPRs.repos,
														tasks: workspace?.tasks ?? [],
														loaded: railPRs.loaded && prsModule,
													}}>
													<BotWindow
														key={botView.bot.id}
														bots={bots?.bots ?? []}
														onOpenBot={(id, chat) => useWorkspace.getState().openBot(id, chat)}
														locale={locale}
														onSearch={() => setSearch('search')}
														view={botView}
														slot={botIndex}
														chat={brigadirRoute.bot === botView.bot.id ? brigadirRoute.chat : null}
														ask={brigadirRoute.ask ?? null}
														draft={brigadirRoute.draft ?? null}
														onDraft={() => useWorkspace.getState().draftTaken()}
														request={brigadirRoute.tab ?? null}
														project={activeProject?.name ?? workspace?.projects[0]?.name ?? null}
														projects={workspace?.projects ?? []}
														tasks={workspace?.tasks ?? []}
														brigadirChats={[
															...(bots?.bots.flatMap((item) => [...item.chats, ...item.archived]) ??
																[]),
														]}
														onOpenChat={(chat, ask) => {
															// A chat from Memory or Recent activity may be another bot's: it opens with the bot it belongs to.
															const owner = chat
																? (bots?.bots.find((item) =>
																		[...item.chats, ...item.archived].some(
																			(meta) => meta.id === chat
																		)
																	)?.bot.id ?? botView.bot.id)
																: botView.bot.id;
															if (owner === brigadirBotId) openBrigadir(chat, ask);
															else useWorkspace.getState().openBot(owner, chat);
														}}
														onOpenSettings={openSettingsAt}
														onOpenTask={(key) =>
															useWorkspace.getState().selectTask(key.projectId, key.id)
														}
														onIcon={(anchor) => {
															botIconAnchor.current = anchor;
															setBotIcon(botView.bot.id);
														}}
													/>
												</TriggerPRs.Provider>
											</SuggestionActions.Provider>
										</SurfaceBoundary>
									) : spendOpen && workspace ? (
										<SurfaceBoundary surface="project" locale={locale} resetKey="spend">
											<TokenSpendScreen
												locale={locale}
												projects={workspace.projects}
												tasks={workspace.tasks}
												onOpenTask={openTask}
												onSearch={() => setSearch('search')}
											/>
										</SurfaceBoundary>
									) : schedulesOpen && !task && workspace ? (
										<SurfaceBoundary surface="project" locale={locale} resetKey="schedules">
											<SchedulesScreen
												locale={locale}
												projects={workspace.projects}
												tasks={workspace.tasks}
												selected={schedulesRoute.schedule}
												onSelect={(schedule) => openSchedules(schedule)}
												onOpenTask={(projectId, id) => openScheduleTask(projectId, id)}
												onNew={() => newSchedule()}
												onLaunch={(schedule, draft) => {
													showNew(schedule.projectId);
													setRescheduling({ schedule, draft });
													setNewWhen(draft.rule.kind === 'once' ? 'later' : 'repeat');
												}}
												onSearch={() => setSearch('search')}
											/>
										</SurfaceBoundary>
									) : notesOpen && workspace ? (
										<SurfaceBoundary surface="project" locale={locale} resetKey="notes">
											<NotesScreen
												locale={locale}
												projects={workspace.projects}
												selected={notesRoute.note}
												onSelect={(id) => openNotes(id)}
												onSearch={() => setSearch('search')}
												tasks={workspace.tasks}
												onCreateTask={(note, part) => void noteTask(note, part)}
												onSplit={(note) => void splitNote(note)}
												onOpenTask={openNoteTask}
											/>
										</SurfaceBoundary>
									) : !task && mainTree && mainTree.task.projectId === activeProject?.id ? (
										<SurfaceBoundary
											surface="task"
											locale={locale}
											resetKey={`${mainTree.task.projectId}/main-tree`}>
											<TaskView
												key={`${mainTree.task.projectId}/main-tree`}
												task={mainTree.task}
												mainTree={mainTree}
												locale={locale}
												projectName={activeProject.name}
												onRelay={() => {}}
												onNewTask={(seed) => questionTask(activeProject.id, seed)}
												onProposal={(proposal) => proposalTask(mainTree.task, proposal)}
												onOpenTask={openTask}
												onSearch={() => setSearch('search')}
												onEditorSettings={() => setSettings('editor')}
												onQuickTask={(context) =>
													setQuickTask({ projectId: activeProject.id, ...context })
												}
											/>
										</SurfaceBoundary>
									) : task ? (
										<SurfaceBoundary
											surface="task"
											locale={locale}
											resetKey={`${task.projectId}/${task.id}`}>
											<TaskView
												key={`${task.projectId}/${task.id}`}
												task={task}
												locale={locale}
												projectName={activeProject?.name ?? ''}
												onRelay={() => relayTask(task)}
												onRelayFrom={(point) => relayTask(task, point)}
												onNewTask={(seed) => questionTask(task.projectId, seed)}
												onProposal={(proposal) => proposalTask(task, proposal)}
												onOpenTask={openTask}
												onSearch={() => setSearch('search')}
												onEditorSettings={() => setSettings('editor')}
											/>
										</SurfaceBoundary>
									) : restoring ? null : workspace && section === 'prs' ? (
										<SurfaceBoundary surface="project" locale={locale} resetKey="prs">
											<PRSection
												prs={railPRs}
												groups={prGroups}
												workspace={workspace}
												locale={locale}
												search={() => setSearch('search')}
											/>
										</SurfaceBoundary>
									) : workspace && boardProject ? (
										<SurfaceBoundary surface="project" locale={locale} resetKey={boardProject}>
											<ProjectScreen
												key={boardProject}
												archived={
													archived.filter(
														(item) => boardProject === '*' || item.projectId === boardProject
													).length
												}
												openArchive={() =>
													setArchiveWindow({
														projectId: boardProject === '*' ? null : boardProject,
													})
												}
												workspace={workspace}
												projectId={boardProject}
												locale={locale}
												newTask={(backlog) => {
													if (activeProject) showNew(activeProject.id, backlog);
												}}
												editTask={editTask}
												taskMenu={taskMenu}
												search={() => setSearch('search')}
												knowledgeMenu={() => projectMenu(boardProject)}
												statusFilter={statusFilter}
												starter={starter}
												onStarter={setStarter}
												onStatus={setStatusFilter}
												quietRuns={quietRuns}
												prs={railPRs}
												onOpenSettings={openSettingsAt}
											/>
										</SurfaceBoundary>
									) : (
										<EmptyState
											glyph={workspace?.projects.length ? 'tasks' : 'folder'}
											title={t(
												locale,
												workspace?.projects.length ? 'Select a task' : 'No projects'
											)}>
											<Button
												appearance="primary"
												onClick={() => (activeProject ? showNew(activeProject.id) : addProject())}>
												{t(locale, activeProject ? 'New task' : 'Open a project')}
											</Button>
										</EmptyState>
									)}
									<RemoteWindowState locale={locale} part="card" />
									<RemoteDialogs locale={locale} />
									<ToastHost locale={locale} />
									<NotificationCenterEvents />
									{!!workspace?.issues.length && issuesKey(workspace.issues) !== issuesHidden && (
										<section
											role="alert"
											className={styles.issues}
											onKeyDown={(event) => {
												if (event.key === 'Escape') setIssuesHidden(issuesKey(workspace.issues));
											}}>
											{/* spec/architecture-and-platform#read-issues: `Esc` hides the strip until the list changes. */}
											<header data-size="s">
												<h2>{t(locale, 'Some data could not be read.')}</h2>
												<ReadIssuesCopy issues={workspace.issues} locale={locale} />
												<PopupClose
													locale={locale}
													close={() => setIssuesHidden(issuesKey(workspace.issues))}
												/>
											</header>
											{/* The project and task by name; the data path stays in the title and in «Copy the details». */}
											{workspace.issues.map((issue) => {
												const line = readIssueLine(issue, workspace.projects, workspace.tasks),
													place = [line.project, line.task].filter(Boolean).join(' › ');
												return (
													<p key={`${issue.code}:${issue.path}`} title={issue.path}>
														{place && <strong>{place}</strong>}
														{place && ' · '}
														{t(locale, line.what)}: {t(locale, line.reason)}
													</p>
												);
											})}
										</section>
									)}
								</main>
								{/* Last in the layout: Electron resolves app-region in document order, so a no-drag button before the sidebar chrome or the title strip would be swallowed by their drag regions. */}
								{!spendOpen && (
									<button
										type="button"
										className={styles.sidebarToggle}
										aria-label={t(locale, sidebarHidden ? 'Show sidebar' : 'Hide sidebar')}
										title={((key) =>
											key
												? `${t(locale, sidebarHidden ? 'Show sidebar' : 'Hide sidebar')} · ${formatAccelerator(key)}`
												: t(locale, sidebarHidden ? 'Show sidebar' : 'Hide sidebar'))(
											commandAccelerator(
												menuCommands.find((item) => item.id === 'sidebar-toggle')!,
												appearance.keymap ?? defaultKeymap
											)
										)}
										onClick={() => setSidebarHidden((value) => !value)}>
										<Glyph
											name={sidebarHidden ? 'sidebar-toggle-off' : 'sidebar-toggle'}
											size={16}
										/>
									</button>
								)}
								<RemoteWindowState locale={locale} part="dim" />
								{/* spec/sidebar#width: the sidebar's edge, after the drag regions for the same reason as the toggle. */}
								{!sidebarHidden && sidebarPresent && (
									<div className={styles.sidebarResize}>
										<ResizeHandle
											label={t(locale, 'Resize sidebar')}
											value={sidebarWidth}
											min={layoutLimits.sidebarWidth[0]}
											max={layoutLimits.sidebarWidth[1]}
											edge="end"
											onChange={(value) =>
												useSurfaceLayout.getState().resize('sidebarWidth', value)
											}
											onCommit={() => useSurfaceLayout.getState().save()}
										/>
									</div>
								)}
							</div>
						)}
						{/* After every strip: Electron resolves app-region in document order. */}
						{pcChrome && <AppMenuButton locale={locale} />}
						{renaming && (
							<RenameTask
								key={`${renaming.projectId}/${renaming.id}`}
								task={renaming}
								locale={locale}
								close={() => setRenaming(null)}
								saved={load}
							/>
						)}
						{quickTask && (
							<QuickTask
								key={JSON.stringify(quickTask)}
								request={quickTask}
								locale={locale}
								close={() => setQuickTask(null)}
								more={(request) => {
									setQuickTask(null);
									showNew(request.projectId);
								}}
								started={(started) => {
									quickTask.onStarted?.();
									void load();
									showToast(t(locale, 'Quick task started'), {
										label: t(locale, 'Open'),
										run: () => openTask(started),
									});
								}}
							/>
						)}
					</div>
				</PullRequestsProvider>
			</ForgeProvider>
		</AgentsProvider>
	);
	return <BotDirectory.Provider value={directory}>{content}</BotDirectory.Provider>;
}
