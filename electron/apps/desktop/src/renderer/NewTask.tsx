import { shortcutHint } from './ui/shortcut-hint';
import { snapshotPage, windowSnapshot } from './window-snapshot';
import { launchLocked, promptDisplayText } from '@brigadir/core';
import { RelayChips } from './RelayChips';
import { momentText } from './RewindPopover';
import { QuotaButton } from './Quota';
import type {
	RelayDraft,
	RelayPoint,
	RelaySelection,
	CrewLibrary,
	CrewTemplate,
	CrewSpec,
	ScopeChoice,
} from '@brigadir/core';
import {
	resolveCrew,
	templateLookup,
	autoCrewId,
	composeCrewId,
	rememberedCrewId,
} from '@brigadir/core';
import { CrewRoster, crewLabel, crewTemplateTail, crewModel } from './Crew';
import { CrewEditor } from './CrewEditor';
import {
	agentOptionKind,
	catalogOptions,
	offeredValue,
	orderAgentOptions,
	selectOption,
	soloRoleChecks,
	soloRoleTemplates,
	specAgents,
	type AgentOption,
	type ProviderCatalog,
} from '@brigadir/core';
import { TextInput } from './ui/Input';
import { PromptEditor, type PromptEditorHandle } from './PromptEditor';
import { useSlashCatalog } from './use-slash-catalog';
import { slashEntries } from '@brigadir/core';
import type { MentionOption } from './prompt-mentions';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
	suggestedBranch,
	validBranch,
	t,
	attachmentTotalLimit,
	type TaskLaunch,
	type AgentTask,
	type Locale,
	type AttachmentOwner,
	type PromptAttachment,
	type TaskSheet,
	type TaskProposal,
	type Project,
} from '@brigadir/core';
import {
	Button,
	Chip,
	IconButton,
	Popup,
	PopupMarks,
	Segments,
	SplitButton,
	Switch,
} from './ui/Controls';
import { SheetTeam, type NamedPick } from './TeamMenu';
import { ComposerBar, ComposerDropZone, ComposerIsland } from './ui/ComposerIsland';
import { PopupClose } from './ui/PopupClose';
import { ProjectIcon } from './ui/ProjectIcon';
import { ProjectTitlebar } from './ProjectBoard';
import { LaunchCell, LaunchRow, LaunchSection } from './NewTaskParts';
import { SheetBranches, type SheetSwitches } from './SheetBranches';
import { commitFirst } from './BranchPicker';
import { AutonomyPopup } from './AutonomyPopup';
import { Glyph } from './ui/Glyph';
import { autonomyInProject, autonomyNeedsWorktree, type AutonomyLevel } from '@brigadir/core';
import { autonomyFallback } from './autonomy-ui';
import { OptionIcon, optionChoices } from './ui/OptionIcon';
import { MenuItem, MenuPopover, Popover } from './ui/Popover';
import { ScheduleEditor, type ScheduleTiming } from './ui/ScheduleEditor';
import { describeRule, type Schedule, type ScheduleDraft } from '@brigadir/core';
import { scheduleSaved } from './schedule-save';
import { useWorkspace } from './store';
import styles from './NewTask.module.css';
import { SkeletonText, Spinner } from './ui/Loading';

/** spec/notifications-slack-notes-and-schedules#schedules: the sheet's «When» — now, once later, or on repeat; a schedule is made in the zone of this computer. */
type When = 'now' | 'later' | 'repeat';
const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
function initialTiming(when: When, now = Date.now()): ScheduleTiming {
	return {
		rule:
			when === 'later'
				? {
						kind: 'once',
						at: new Date(Math.ceil((now + 3_600_000) / 60_000) * 60_000).toISOString(),
					}
				: { kind: 'weekly', days: [1, 2, 3, 4, 5], times: ['09:00'] },
		timeZone: localZone(),
		missed: 'catch-up',
		inTasks: 'needs-you',
	};
}

/** spec/tasks#sheet-rail: a git ref in a list is mono 11.5, as in the field. */
const refStyle = { fontFamily: 'var(--mono-family)', fontSize: 'var(--text-11-5)' };
/** spec/tasks#new-task-draft: what the person left on the page, per project, while the window lives. */
/** The blank's repos, and the ones the project got since, not chosen. */
const withNewScopes = (launch: TaskLaunch, defaults: Pick<TaskLaunch, 'scopes'>): TaskLaunch => ({
	...launch,
	branch: '',
	scopes: [
		...launch.scopes,
		...defaults.scopes
			.filter((scope) => !launch.scopes.some((own) => own.id === scope.id))
			.map((scope) => ({ ...scope, selected: false })),
	],
});
type KeptDraft = { text: string; name: string; attachments: PromptAttachment[]; id: string };
const keptDrafts = new Map<string, KeptDraft>();
export function NewTask({
	projectId,
	projectName,
	projects,
	projectSlots,
	onProject,
	locale,
	close,
	created,
	backlog: initialBacklog = false,
	editing,
	relaySource,
	relayPoint,
	duplicateSource,
	proposal,
	note,
	seed,
	when: initialWhen = 'now',
	scheduled,
	rescheduling,
}: {
	/** spec/notifications-slack-notes-and-schedules#schedules: `New schedule` and a task's `Repeat` open the sheet on Repeat. */ when?: When;
	/** The sheet made a schedule instead of a task, or saved one. */ scheduled?(
		schedule: Schedule
	): void;
	/** spec/notifications-slack-notes-and-schedules#schedule-launch: the page edits this schedule; `draft` — what its dialog held. */ rescheduling?: {
		schedule: Schedule;
		draft: ScheduleDraft;
	};
	projectId: string;
	projectName: string;
	/** The projects the page can switch to; the text goes along. */ projects?: Project[];
	/** The colour slots of their icons, as in the sidebar. */ projectSlots?: ReadonlyMap<
		string,
		number
	>;
	/** `typed`: a page opened from a link takes its text along; it has no draft to carry it. */
	onProject?(id: string, typed?: { name: string; prompt: string }): void;
	locale: Locale;
	backlog?: boolean;
	editing?: AgentTask;
	relaySource?: AgentTask;
	/** spec/tasks#relay-message: from this message of the source; the page opens on its text. */ relayPoint?: RelayPoint;
	duplicateSource?: AgentTask;
	/** spec/tasks#agent-created-tasks: `Відкрити в аркуші…` on a proposed task's card. */ proposal?: {
		source: AgentTask;
		proposal: TaskProposal;
	};
	/** spec/notifications-slack-notes-and-schedules#notes: a task from a note — the text and title from it, the whole note as context, its banner. */ note?: {
		id: string;
		title: string;
		prompt: string;
		name: string;
		range: string | null;
	};
	/** spec/todo-and-slack-inbox#todo-item: `Make a task` from a to-do — its title as the task's title, its description as the prompt. */ seed?: {
		name: string;
		prompt: string;
		/** spec/todo-and-slack-inbox#slack-inbox-to-task: the conversation that goes along as context. */ slack?: string;
		/** spec/tasks#app-links: the text came from a `brigadir://` link; the page says so and keeps the focus out of the prompt. */ link?: true;
	};
	close(): void;
	created(task: AgentTask): Promise<void>;
}) {
	const [relay, setRelay] = useState<RelayDraft | null>(null),
		[selection, setSelection] = useState<RelaySelection>({
			summary: !relayPoint,
			diff: !relayPoint,
			fullPatch: false,
		}),
		[summaryPending, setSummaryPending] = useState(false);
	const relayId = useRef<string | null>(null),
		loadRevision = useRef(0);
	const plainNew =
			!editing && !relaySource && !duplicateSource && !proposal && !note && !seed && !rescheduling,
		blank = rescheduling?.draft.task;
	const [draft] = useState(() => (plainNew ? keptDrafts.get(projectId) : undefined));
	const [transport, setTransport] = useState<'gui' | 'terminal'>('gui');
	const [text, setText] = useState(
		editing?.prompt ??
			duplicateSource?.prompt ??
			duplicateSource?.title ??
			note?.prompt ??
			seed?.prompt ??
			blank?.prompt ??
			draft?.text ??
			''
	);
	const [backlog, setBacklog] = useState(initialBacklog || !!editing);
	const schedulesModule = useWorkspace((state) => state.appearance.modules.schedules);
	const [when, setWhen] = useState<When>(initialWhen),
		[timing, setTiming] = useState<ScheduleTiming>(() => {
			if (rescheduling) {
				const { rule, timeZone, missed, inTasks } = rescheduling.draft;
				return { rule, timeZone, missed, inTasks };
			}
			const proposed = proposal?.proposal.schedule;
			return proposed
				? {
						rule: proposed.rule,
						timeZone: proposed.timeZone,
						missed: proposed.missed,
						inTasks: 'needs-you',
					}
				: initialTiming(initialWhen === 'now' ? 'repeat' : initialWhen);
		}),
		[timingValid, setTimingValid] = useState(true),
		[timingOpen, setTimingOpen] = useState(false);
	const whenField = useRef<HTMLButtonElement>(null);
	const scheduling = when !== 'now';
	const [provider, setProvider] = useState<'claude' | 'codex'>('claude');
	// spec/settings-modules-and-onboarding#settings-keys: a provider turned off in Settings ▸ Agents is not offered for a new task; an edited or continued task keeps its own.
	const [enabledProviders, setEnabledProviders] = useState<Record<'claude' | 'codex', boolean>>({
		claude: true,
		codex: true,
	});
	// spec/tasks#sheet-rail: the `Crew` group comes first: `Auto` (spec/crew#auto) unless an edited or duplicated task has a named crew.
	const [library, setLibrary] = useState<CrewLibrary | null>(null),
		[crewTemplateId, setCrewTemplateId] = useState<string>(() => {
			const own = editing?.crew?.templateId ?? duplicateSource?.crew?.templateId;
			return own && own !== composeCrewId ? own : autoCrewId;
		}),
		// spec/tasks#sheet-rail: the edited or duplicated task's crew left the library; one line says so until the first choice.
		[goneCrew, setGoneCrew] = useState<string | null>(null),
		// The isolation of Settings ▸ Agents: where a CLI task starts (an Auto task in the GUI starts in a worktree).
		[settingsIsolation, setSettingsIsolation] = useState<TaskLaunch['isolation']>('in-place'),
		// spec/autonomy#worktree: whether the project has a git repository now; null until its launch settings are read.
		[projectGit, setProjectGit] = useState<boolean | null>(null);
	// spec/tasks#sheet-rail: a named crew (a library crew or a one-off) replaces the agent's own controls.
	const brigadir = crewTemplateId !== autoCrewId;
	// spec/autonomy#task-level: the task's own level; null — `As in Settings`. Not remembered per project; an edit or a duplicate opens with the task's.
	const [autonomy, setAutonomyLevel] = useState<AutonomyLevel | null>(
		editing?.autonomy ?? duplicateSource?.autonomy ?? blank?.autonomy ?? null
	);
	const globalAutonomy = autonomyInProject(
		useWorkspace((state) => state.appearance.autonomy) ?? autonomyFallback,
		projectId
	);
	// spec/tasks#sheet-role: the template a solo agent works as; an edited or duplicated task opens with its own.
	const [roleId, setRoleId] = useState<string | null>(
		editing?.agentRole?.templateId ?? duplicateSource?.agentRole?.templateId ?? null
	);
	// spec/tasks#sheet-rail «Налаштувати»: edits go to the task, not the library, until «Зберегти як шаблон».
	const [oneOff, setOneOff] = useState<CrewTemplate | null>(null),
		[editorOpen, setEditorOpen] = useState(false),
		[catalogs, setCatalogs] = useState<Record<string, ProviderCatalog | null>>({});
	// spec/tasks#sheet-model: an optional manual title beats the auto one, and the model choice starts the session.
	// spec/tasks#backlog-edit: a title the person typed comes back into the field; one made from the text (or «New task») does not.
	const manualTitle = (task: AgentTask) => {
		const text = task.prompt ?? '';
		return task.title !== text &&
			task.title !== text.trim().slice(0, 80) &&
			task.title !== promptDisplayText(text).trim().slice(0, 80) &&
			task.title !== t(locale, 'New task')
			? task.title
			: '';
	};
	const [name, setName] = useState(
		editing
			? manualTitle(editing)
			: duplicateSource
				? manualTitle(duplicateSource)
				: (note?.name ?? seed?.name ?? rescheduling?.draft.name ?? draft?.name ?? '')
	);
	// spec/agents-and-providers#catalog: a pick is kept with the provider (and every other option with the model) it was made for, so a switch falls back to the catalog without an effect.
	const [modelPick, setModelPick] = useState<{ provider: string; value: string } | null>(null),
		[picks, setPicks] = useState<
			Record<string, { provider: string; model: string; value: string }>
		>({});
	const [refs, setRefs] = useState<string[]>([]);
	const [busy, setBusy] = useState(false);
	const [ready, setReady] = useState(false),
		[loading, setLoading] = useState(true),
		[settingsError, setSettingsError] = useState(false);
	const mounted = useRef(false),
		prompt = useRef<PromptEditorHandle>(null),
		form = useRef<HTMLFormElement>(null),
		question = useRef<HTMLHeadingElement>(null),
		startRoot = useRef<HTMLSpanElement>(null);
	const [panel, setPanel] = useState(false),
		[startMenu, setStartMenu] = useState(false),
		[base, setBase] = useState<{
			launch: TaskLaunch;
			provider: 'claude' | 'codex';
			transport: 'gui' | 'terminal';
		} | null>(null);
	const [error, setError] = useState('');
	const [launch, setLaunch] = useState<TaskLaunch | null>(null),
		[branchEdited, setBranchEdited] = useState(
			!!editing?.launch?.branch && !editing.launch.branchAuto
		);
	const draftId = useRef(draft?.id ?? crypto.randomUUID());
	// spec/git#main-tree-branches: branches to switch to before the start, per repo; never remembered for the project.
	const [switches, setSwitches] = useState<SheetSwitches>(() =>
		Object.fromEntries((editing?.launch?.switches ?? []).map((item) => [item.scopeId, item]))
	);
	// spec/git#pull: repos left on their branch pull before the start unless turned off here; an edited task keeps its own choice.
	const [pullOff, setPullOff] = useState<ReadonlySet<string>>(
		() =>
			new Set(
				editing?.launch?.isolation === 'in-place' && editing.launch.pull
					? editing.launch.scopes
							.filter((scope) => scope.selected && !editing.launch!.pull!.includes(scope.id))
							.map((scope) => scope.id)
					: []
			)
	);
	// spec/tasks#backlog-edit: a new task's attachments wait in the sheet's draft; an edited task keeps them as its own from the first one.
	const owner = useRef<AttachmentOwner>(
		editing
			? { projectId: editing.projectId, id: editing.id }
			: { projectId, id: draftId.current, draft: true }
	).current;
	const [attachments, setAttachments] = useState<PromptAttachment[]>(
			editing?.attachments ?? draft?.attachments ?? []
		),
		[attachError, setAttachError] = useState(''),
		[dropOver, setDropOver] = useState(false),
		[attaching, setAttaching] = useState(false);
	const attachmentsRef = useRef(attachments);
	attachmentsRef.current = attachments;
	const draftUsed = useRef(!!draft?.attachments.length),
		adopted = useRef(false),
		moved = useRef(false),
		done = useRef(false),
		left = useRef<KeptDraft | null>(null),
		noteAttached = useRef(false);
	// spec/git#agent-branch-names: an empty field is an auto name — the agent names the branch at preparation, the name from the text holds its place.
	const branch = branchEdited ? (launch?.branch ?? '') : '';
	// What stays when the page closes: read by the unmount, so it is always the last render's.
	left.current =
		plainNew && (text.trim() || name.trim() || attachments.length)
			? { text, name, attachments, id: draftId.current }
			: null;
	const crewTemplate: CrewTemplate | undefined =
		oneOff ??
		(brigadir
			? (library?.crews.find((item) => item.id === crewTemplateId) ?? library?.crews[0])
			: undefined);
	const crewSpec: CrewSpec | null = (() => {
		if (!library || !crewTemplate) return null;
		try {
			return resolveCrew(crewTemplate, {
				lookup: templateLookup(library.agents),
				defaultProvider: provider,
			});
		} catch {
			return null;
		}
	})();
	useEffect(() => {
		const wanted = brigadir ? (['claude', 'codex'] as const) : [provider];
		for (const p of wanted)
			if (!(p in catalogs))
				void window.brigadir.readProviderCatalog(p).then(
					(catalog) => setCatalogs((current) => ({ ...current, [p]: catalog })),
					() => setCatalogs((current) => ({ ...current, [p]: null }))
				);
	}, [brigadir, provider]);
	// spec/tasks#sheet-base-ref: the project's own branches; a ref the settings remember stays in the list even when it is gone.
	useEffect(() => {
		let active = true;
		void window.brigadir.readBaseRefs(projectId).then(
			(value) => {
				if (active) setRefs(value);
			},
			() => {}
		);
		return () => {
			active = false;
		};
	}, [projectId]);
	// A model id missing from the provider catalog is shown in amber, never silently replaced.
	// spec/agents-and-providers#catalog: each value is checked against the options of the agent's own model (effort differs per model).
	const unavailable = crewSpec
		? specAgents(crewSpec.root).filter((agent) => {
				const catalog = catalogs[agent.provider];
				if (!catalog) return false;
				const configOptions = agent.requestedChoices.configOptions ?? {},
					model = selectOption(catalog.options, 'model'),
					options = catalogOptions(
						catalog,
						model ? offeredValue(model, configOptions[model.id]) : undefined
					);
				return Object.entries(configOptions).some(([id, value]) => {
					const option = options.find((item) => item.id === id);
					return (
						option?.kind === 'select' &&
						!option.choices.some((choice) => choice.value === offeredValue(option, value))
					);
				});
			})
		: [];
	const modelOption = selectOption(catalogs[provider]?.options ?? [], 'model');
	const models = modelOption?.choices ?? [];
	// spec/agents-and-providers#catalog: the list is the provider's catalog and its first entry is chosen; spec/agents-and-providers#transport: a Codex id never lands on a Claude task.
	const model =
		modelPick?.provider === provider && models.some((choice) => choice.value === modelPick.value)
			? modelPick.value
			: (models[0]?.value ?? '');
	// spec/agents-and-providers#catalog: every select the provider shows for the chosen model (effort, mode, fast, …),
	// in the composer's order; each keeps the provider's own value until the person picks one.
	const launchSelects = orderAgentOptions(catalogOptions(catalogs[provider], model)).filter(
		(option): option is Extract<AgentOption, { kind: 'select' }> =>
			option.kind === 'select' && agentOptionKind(option) !== 'model' && option.choices.length > 0
	);
	// An on/off option (Fast mode) is a segmented toggle like «Transport», On first, not a popup.
	const isToggle = (option: Extract<AgentOption, { kind: 'select' }>) =>
		agentOptionKind(option) === 'fast' &&
		option.choices.length === 2 &&
		option.choices.some((choice) => /\b(on|true)\b/i.test(`${choice.value} ${choice.name}`));
	const toggleChoices = (option: Extract<AgentOption, { kind: 'select' }>) =>
		[...option.choices].sort(
			(a, b) =>
				Number(/\b(on|true)\b/i.test(`${b.value} ${b.name}`)) -
				Number(/\b(on|true)\b/i.test(`${a.value} ${a.name}`))
		);
	const picked = (option: Extract<AgentOption, { kind: 'select' }>) => {
		const pick = picks[option.id];
		return pick &&
			pick.provider === provider &&
			pick.model === model &&
			option.choices.some((choice) => choice.value === pick.value)
			? pick.value
			: null;
	};
	// spec/tasks#sheet-model: asking the agent takes a moment on a cold workspace — the chip waits in place.
	const askingModels = !(provider in catalogs);
	// spec/tasks#backlog-edit: the edit sheet is the new task page — name, model, effort and the rest until the task starts. A relay keeps its source's.
	const canName = !relay;
	// A schedule's blank holds no files.
	const canAttach = (!relaySource || !!relayPoint) && !rescheduling;
	// spec/tasks#backlog-edit: the edited task's model and options come back once the provider's catalog is there.
	// spec/tasks#agent-created-tasks: a proposed task brings its source's model and options the same way.
	const [proposalSeed, setProposalSeed] = useState<{
			provider: 'claude' | 'codex';
			launchOptions: { id: string; value: string | boolean }[];
		} | null>(blank ? { provider: blank.provider, launchOptions: blank.options ?? [] } : null),
		// spec/tasks#sheet-role: a role with a provider brings its model and effort the same way, over the task's own.
		[roleSeed, setRoleSeed] = useState<typeof proposalSeed>(null),
		seedTask = roleSeed ?? editing ?? proposalSeed;
	const seeded = useRef(!editing && !proposal && !blank);
	const roles = soloRoleTemplates(library?.agents ?? []),
		role = roles.find((item) => item.id === roleId),
		// A role whose template is gone stays chosen by the name the task keeps.
		goneRole =
			roleId && library && !role && editing?.agentRole?.templateId === roleId ? editing : undefined,
		// A duplicate of a task whose template is gone opens with no role.
		chosenRole = role || goneRole || !library ? roleId : null,
		canRole = !brigadir && !relay && !scheduling,
		// spec/tasks#sheet-role: a checker runs in the GUI.
		checking =
			canRole && (role ? soloRoleChecks(role) : !!goneRole && goneRole.readOnlyAgent === true),
		sheetTransport = checking ? 'gui' : transport;
	// spec/autonomy#task-level: a CLI task, a relay and a checker (spec/autonomy#levels: a read-only agent runs at Off) have no level; spec/autonomy#worktree: without a git repository no Medium or Full.
	const autonomyShown = !relay && sheetTransport === 'gui' && !checking,
		hasGit = !!launch?.scopes.some((scope) => scope.name === '.'),
		/** The project has no git repository now: its current scopes, not the ones an edited or duplicated task saved; the task's
		 *  launch answers only until the project's are read. */ noGit =
			projectGit !== null ? !projectGit : !!launch && !hasGit,
		/** spec/tasks#backlog-edit: a prepared task's launch settings are locked; the host's move into a worktree covers its level at
		 *  run time (spec/autonomy#worktree). */ launchFixed = !!editing && launchLocked(editing);
	const [team, setTeam] = useState<NamedPick[]>([]),
		/** spec/team#adding: one agent in its own chat takes others; a crew, a checker, a schedule and an edited task do not. */
		teamShown =
			!brigadir &&
			!relay &&
			!scheduling &&
			!rescheduling &&
			!editing &&
			!checking &&
			sheetTransport === 'gui';
	// spec/autonomy#worktree: a level whose pull request is the agent's runs in a worktree (one rule with the host, `autonomyNeedsWorktree`).
	const levelNeedsWorktree = (level: AutonomyLevel | null) =>
		autonomyNeedsWorktree(level ?? globalAutonomy.level, globalAutonomy.custom);
	function pickRole(id: string | null) {
		setRoleId(id);
		const template = roles.find((item) => item.id === id);
		if (!template?.provider || !enabledProviders[template.provider]) return;
		seeded.current = false;
		setProvider(template.provider);
		setRoleSeed({
			provider: template.provider,
			launchOptions: Object.entries(template.choices?.configOptions ?? {}).map(([key, value]) => ({
				id: key,
				value,
			})),
		});
	}
	useEffect(() => {
		if (seeded.current || !seedTask || provider !== seedTask.provider || !catalogs[provider])
			return;
		seeded.current = true;
		const chosen = seedTask.launchOptions ?? [],
			modelId = selectOption(catalogs[provider]!.options, 'model')?.id,
			choices = selectOption(catalogs[provider]!.options, 'model')?.choices ?? [];
		const pickedModel = chosen.find(
			(option) =>
				option.id === modelId &&
				typeof option.value === 'string' &&
				choices.some((choice) => choice.value === option.value)
		)?.value as string | undefined;
		if (pickedModel) setModelPick({ provider, value: pickedModel });
		const modelValue = pickedModel ?? choices[0]?.value ?? '';
		setPicks(
			Object.fromEntries(
				chosen
					.filter((option) => option.id !== modelId && typeof option.value === 'string')
					.map((option) => [
						option.id,
						{ provider, model: modelValue, value: option.value as string },
					])
			)
		);
	}, [catalogs, provider, proposalSeed, roleSeed]);
	function addAttachments(added: PromptAttachment[]) {
		if (!added.length) return;
		const next = [...attachmentsRef.current, ...added];
		if (
			next.length > 10 ||
			next.reduce((sum, item) => sum + item.bytes, 0) > attachmentTotalLimit
		) {
			setAttachError(t(locale, 'The files could not be attached. Check the attachment limits.'));
			return;
		}
		attachmentsRef.current = next;
		setAttachments(next);
	}
	async function attach(
		work: () => Promise<PromptAttachment[]>,
		failure:
			| 'The files could not be attached. Check the attachment limits.'
			| 'The image could not be attached. Check the attachment limits.'
	) {
		setAttachError('');
		if (!editing) draftUsed.current = true;
		try {
			addAttachments(await work());
		} catch {
			setAttachError(t(locale, failure));
		}
	}
	const takeSnapshot = useRef(() => {});
	takeSnapshot.current = () =>
		void attach(async () => {
			const added = await windowSnapshot(locale, owner);
			return added ? [added] : [];
		}, 'The image could not be attached. Check the attachment limits.');
	useEffect(() => snapshotPage(() => takeSnapshot.current()), []);
	const pasteFiles = ({ files, text }: { files: File[]; text: string }) => {
		void attach(async () => {
			// spec/composer#paste: a Finder copy shows its files and no text; a picture on the clipboard is a file without a path and goes on to main.
			if (!text && files.length) {
				const added = await window.brigadir.attachDroppedFiles(owner, files);
				if (added.length) return added;
			}
			const image = await window.brigadir.pasteAttachment(owner, 'Pasted image');
			if (!image && text) prompt.current?.insertText(text);
			return image ? [image] : [];
		}, 'The image could not be attached. Check the attachment limits.');
	};
	async function openAttachMenu(button: HTMLElement) {
		const box = button.getBoundingClientRect(),
			choice = await window.brigadir.sheetAttachMenu(box.left, box.bottom + 4).catch(() => null);
		if (choice === 'files') {
			setAttaching(true);
			await attach(
				() => window.brigadir.pickAttachments(owner),
				'The files could not be attached. Check the attachment limits.'
			);
			setAttaching(false);
		}
		if (choice === 'markdown') {
			setAttachError('');
			try {
				const file = await window.brigadir.readMarkdownDescription();
				if (file) prompt.current?.insertText(file.text);
			} catch {
				setAttachError(t(locale, 'The .md file could not be read.'));
			}
		}
	}
	// spec/tasks#backlog-edit: Finder files over the left column show the composer's drop zone; the rail and the footer take no drop.
	const dropHandlers = canAttach
		? {
				onDragOver(event: React.DragEvent) {
					if (!event.dataTransfer.types.includes('Files')) return;
					event.preventDefault();
					event.dataTransfer.dropEffect = 'copy';
					setDropOver(true);
				},
				onDragLeave(event: React.DragEvent) {
					const next = event.relatedTarget;
					if (!(next instanceof Node && event.currentTarget.contains(next))) setDropOver(false);
				},
				onDrop(event: React.DragEvent) {
					if (!event.dataTransfer.types.includes('Files')) return;
					event.preventDefault();
					setDropOver(false);
					const files = Array.from(event.dataTransfer.files);
					if (files.length)
						void attach(
							() => window.brigadir.attachDroppedFiles(owner, files),
							'The files could not be attached. Check the attachment limits.'
						);
				},
			}
		: {};
	// spec/tasks#isolation: an Auto task in the GUI starts in a worktree when the project has a git repository to make one from.
	const guiIsolation = (scopes: readonly { name: string }[], fallback: TaskLaunch['isolation']) =>
		scopes.some((scope) => scope.name === '.') ? ('worktree' as const) : fallback;
	// spec/tasks#sheet-rail: a named crew always runs in a worktree, and so does an Auto task in the GUI (hiring needs one).
	const chooseCrew = (value: string) => {
		setOneOff(null);
		setGoneCrew(null);
		setCrewTemplateId(value);
		if (value !== autoCrewId && launch && launch.isolation !== 'worktree' && !editing)
			setLaunch({ ...launch, isolation: 'worktree' });
	};
	// spec/tasks#isolation: an Auto task in the GUI starts in a worktree; a CLI task, one agent, starts where Settings ▸ Agents says.
	const chooseTransport = (value: 'gui' | 'terminal') => {
		setTransport(value);
		if (launch && !editing && !relay)
			setLaunch({
				...launch,
				isolation:
					value === 'gui' ? guiIsolation(launch.scopes, settingsIsolation) : settingsIsolation,
			});
	};
	// spec/autonomy#worktree: the sheet switches Isolation to Worktree for a level that needs one, as it does for Auto — on a pick, and when an
	// edited or duplicated task opens with such a level.
	const isolateForLevel = (level: AutonomyLevel | null, current: TaskLaunch) =>
		!launchFixed && !noGit && levelNeedsWorktree(level) && current.isolation !== 'worktree'
			? { ...current, isolation: 'worktree' as const }
			: null;
	const chooseAutonomy = (level: AutonomyLevel | null) => {
		setAutonomyLevel(level);
		const isolated = launch && isolateForLevel(level, launch);
		if (isolated) setLaunch(isolated);
	};
	const levelChecked = useRef(false);
	useEffect(() => {
		if (!launch || levelChecked.current) return;
		levelChecked.current = true;
		if (!autonomyShown) return;
		// spec/autonomy#worktree: a project without a git repository has no Medium or Full — a duplicate or an edit that carried one runs at
		// Light, and a worktree it carried has nothing to be made from.
		if (noGit) {
			if (autonomy && levelNeedsWorktree(autonomy)) setAutonomyLevel('light');
			if ((editing || duplicateSource) && !launchFixed && launch.isolation === 'worktree')
				setLaunch({ ...launch, isolation: 'in-place' });
			return;
		}
		const isolated = isolateForLevel(autonomy, launch);
		if (isolated) setLaunch(isolated);
	}, [launch]);
	async function loadDefaults() {
		const revision = ++loadRevision.current;
		setLoading(true);
		setSettingsError(false);
		try {
			const [{ settings }, defaults, templates] = await Promise.all([
				window.brigadir.readSettings(),
				window.brigadir.readLaunchSettings(projectId),
				window.brigadir.readTemplates(),
			]);
			if (relayPoint) draftUsed.current = true;
			const draft = !relaySource
				? null
				: relayPoint
					? await window.brigadir.prepareRelayFrom(relaySource, relayPoint, owner)
					: await window.brigadir.prepareRelay(relaySource);
			if (proposal) draftUsed.current = true;
			const proposed = proposal
				? await window.brigadir.draftProposedTask(proposal.source, proposal.proposal.id, owner)
				: null;
			if (!mounted.current || revision !== loadRevision.current) {
				if (draft) void window.brigadir.discardRelay(draft.id);
				return;
			}
			if (draft) {
				relayId.current = draft.id;
				setRelay(draft);
				if (draft.from) {
					setText(draft.from.text);
					attachmentsRef.current = draft.from.attachments;
					setAttachments(draft.from.attachments);
				}
			}
			if ((note || seed?.slack) && !noteAttached.current) {
				noteAttached.current = true;
				draftUsed.current = true;
				try {
					const context = note
						? await window.brigadir.attachNote(owner, note.id)
						: [await window.brigadir.attachSlackConversation(owner, seed!.slack!)];
					if (mounted.current && revision === loadRevision.current) {
						attachmentsRef.current = [...attachmentsRef.current, ...context];
						setAttachments(attachmentsRef.current);
					}
				} catch {
					// The note's text is in the prompt anyway; a Slack conversation is not, so its absence is said.
					if (seed?.slack && mounted.current)
						setAttachError(t(locale, 'Could not attach the Slack conversation.'));
				}
			}
			if (proposed) {
				setText(proposed.prompt);
				if (proposed.title) setName(proposed.title);
				attachmentsRef.current = proposed.attachments;
				setAttachments(proposed.attachments);
				setProposalSeed({ provider: proposed.provider, launchOptions: proposed.options });
			}
			setLibrary(templates);
			// spec/tasks#sheet-rail: the crew is not remembered for the project; an edited or duplicated task opens on its own crew, and on `Auto`
			// when that crew left the library (spec/crew-templates-and-editor#unshipped-crew-ids).
			const ownCrew = editing?.crew ?? duplicateSource?.crew;
			const blankCrew = blank?.crew;
			const kept =
				ownCrew?.templateId && ownCrew.templateId !== composeCrewId
					? ownCrew.templateId
					: blankCrew && 'templateId' in blankCrew
						? blankCrew.templateId
						: null;
			const chosenCrew = kept ? rememberedCrewId(kept, templates.crews) : autoCrewId;
			setCrewTemplateId(chosenCrew);
			if (kept && chosenCrew === autoCrewId && (ownCrew || blankCrew))
				setGoneCrew(ownCrew?.name ?? kept);
			if (blankCrew && 'template' in blankCrew && blankCrew.template) {
				setOneOff(blankCrew.template);
				setCrewTemplateId(blankCrew.template.id);
			}
			const startTransport =
				proposed?.transport ??
				draft?.source.transport ??
				editing?.transport ??
				duplicateSource?.transport ??
				blank?.transport ??
				settings.agents.transport;
			setSettingsIsolation(defaults.isolation);
			setProjectGit(defaults.scopes.some((scope) => scope.name === '.'));
			// spec/tasks#isolation: a new Auto task in the GUI starts in a worktree; a CLI task where Settings ▸ Agents says.
			const own: TaskLaunch = {
					...defaults,
					isolation:
						startTransport === 'gui'
							? guiIsolation(defaults.scopes, defaults.isolation)
							: defaults.isolation,
					branch: '',
				},
				startLaunch =
					proposed?.launch ??
					draft?.launch ??
					editing?.launch ??
					(duplicateSource?.launch
						? { ...duplicateSource.launch, branch: '' }
						: blank?.launch
							? withNewScopes(blank.launch, defaults)
							: own),
				startProvider =
					proposed?.provider ??
					draft?.source.provider ??
					editing?.provider ??
					duplicateSource?.provider ??
					blank?.provider ??
					settings.agents.provider;
			setLaunch(startLaunch);
			setBase({
				launch: own,
				provider: settings.agents.provider,
				transport: settings.agents.transport,
			});
			setEnabledProviders(settings.agents.enabled);
			setProvider(startProvider);
			setTransport(startTransport);
			setReady(true);
		} catch {
			if (mounted.current) setSettingsError(true);
		} finally {
			if (mounted.current) setLoading(false);
		}
	}
	useEffect(() => {
		mounted.current = true;
		void loadDefaults();
		const previous = document.activeElement;
		return () => {
			mounted.current = false;
			loadRevision.current++;
			if (relayId.current) void window.brigadir.discardRelay(relayId.current).catch(() => {});
			const kept = !adopted.current && !done.current ? left.current : null;
			if (kept && !moved.current) keptDrafts.set(projectId, kept);
			else if (plainNew) keptDrafts.delete(projectId);
			if (draftUsed.current && !adopted.current && !kept?.attachments.length)
				void window.brigadir.discardAttachmentDraft(owner).catch(() => {});
			// Only when the focus went with the page: a click elsewhere has already moved it.
			const now = document.activeElement;
			if (
				(!now || now === document.body) &&
				previous instanceof HTMLElement &&
				previous.isConnected
			)
				previous.focus();
		};
	}, []);
	// Focus only after React has enabled the fieldset in the committed DOM — and not over a field the person already
	// focused in that frame: otherwise the frame after `ready` pulls the caret out of «Task name» mid-typing.
	useEffect(() => {
		if (!ready) return;
		// spec/tasks#app-links: a page nobody asked for by hand must not catch a key meant for something else.
		if (seed?.link) {
			question.current?.focus();
			return;
		}
		const before = document.activeElement;
		const frame = requestAnimationFrame(() => {
			if (document.activeElement === before) prompt.current?.focus();
		});
		return () => cancelAnimationFrame(frame);
	}, [ready]);
	// `Esc` leaves the page; a menu, a list or a dialog over it takes the key first.
	const leave = useRef(close);
	leave.current = () => {
		if (!busy) close();
	};
	useEffect(() => {
		const key = (event: KeyboardEvent) => {
			if (event.key !== 'Escape' || event.defaultPrevented) return;
			if (document.querySelector('dialog[open], [popover]:popover-open')) return;
			leave.current();
		};
		window.addEventListener('keydown', key);
		return () => window.removeEventListener('keydown', key);
	}, []);
	async function submit(how?: 'start' | 'backlog') {
		// In an edit `start` saves and starts; a new task's menu names the way, the button follows where the page was opened from.
		const startNow = !!editing && how === 'start',
			toBacklog = editing || !how ? backlog : how === 'backlog';
		if (busy || !ready || !launch || ((summaryBlocks || teamBlocks) && !toBacklog && !startNow))
			return;
		if (launch.isolation === 'worktree' && branchEdited && !validBranch(branch)) {
			setError(t(locale, 'Enter a valid ASCII branch name.'));
			return;
		}
		setBusy(true);
		setError('');
		try {
			if (scheduling && how !== 'backlog' && !editing && !relay) {
				// The page has no name for a blank of one agent or of a composed crew: untouched, it stays as it is.
				const ownCrew =
					blank?.transport === 'gui' && (!blank.crew || 'compose' in blank.crew)
						? { crew: blank.crew }
						: null;
				// spec/notifications-slack-notes-and-schedules#schedules: the blank — this sheet's arguments to `task:create`; every run takes an auto branch of its own.
				const { branchAuto: _a, switches: _s, pull: _p, ...base } = launch;
				const choices = [
					...(model && modelOption ? [{ id: modelOption.id, value: model }] : []),
					...launchSelects.flatMap((option) => {
						const value = picked(option);
						return value ? [{ id: option.id, value }] : [];
					}),
				];
				const crewProvider = brigadir ? (crewSpec?.root.provider ?? provider) : provider;
				const draft: ScheduleDraft = {
					name: (
						name.trim() ||
						promptDisplayText(text).trim().split('\n')[0] ||
						t(locale, 'New task')
					).slice(0, 120),
					timeZone: timing.timeZone,
					rule: timing.rule,
					missed: timing.missed,
					inTasks: timing.inTasks,
					task: {
						prompt: text,
						provider: crewProvider,
						transport: brigadir ? 'gui' : transport,
						launch: { ...base, branch: '' },
						...(brigadir
							? { crew: oneOff ? { template: oneOff } : { templateId: crewTemplateId } }
							: transport === 'gui'
								? ownCrew
									? ownCrew.crew
										? { crew: ownCrew.crew }
										: {}
									: { crew: { auto: true as const } }
								: {}),
						...(choices.length ? { options: choices } : {}),
						...(autonomyShown && autonomy ? { autonomy } : {}),
					},
				};
				const schedule = rescheduling
					? await window.brigadir.editSchedule(projectId, rescheduling.schedule.id, draft)
					: await window.brigadir.createSchedule(projectId, draft);
				if (rescheduling) scheduleSaved(locale, rescheduling.schedule);
				done.current = true;
				if (plainNew) keptDrafts.delete(projectId);
				scheduled?.(schedule);
				close();
				return;
			}
			const { branchAuto: _auto, switches: _switches, pull: _pull, ...rest } = launch,
				chosenSwitches = launch.isolation === 'in-place' ? Object.values(switches) : [],
				pulls =
					launch.isolation === 'in-place'
						? rest.scopes
								.filter(
									(scope) =>
										scope.selected &&
										scope.kind !== 'folder' &&
										scope.kind !== 'external' &&
										!pullOff.has(scope.id) &&
										!switches[scope.id]
								)
								.map((scope) => scope.id)
						: [],
				chosen = {
					...rest,
					...(chosenSwitches.length ? { switches: chosenSwitches } : {}),
					...(pulls.length ? { pull: pulls } : {}),
				},
				options = branchEdited
					? { ...chosen, branch }
					: {
							...chosen,
							branch: suggestedBranch(name, text, editing?.id ?? draftId.current),
							branchAuto: true,
						};
			const crewProvider = brigadir ? (crewSpec?.root.provider ?? provider) : provider;
			const choices = [
				...(model && modelOption ? [{ id: modelOption.id, value: model }] : []),
				...launchSelects.flatMap((option) => {
					const value = picked(option);
					return value ? [{ id: option.id, value }] : [];
				}),
			];
			const ids = attachments.map((item) => item.id);
			const sheet: TaskSheet = {
				...(name.trim() ? { name: name.trim() } : {}),
				...(choices.length ? { options: choices } : {}),
				...(!editing && ids.length ? { attachments: ids, draftId: draftId.current } : {}),
				// spec/tasks#sheet-role: a new task names its role; the edit says what it is now, unless its template is gone.
				// spec/team#adding
				...(teamShown && team.length ? { team: team.map((item) => item.pick) } : {}),
				...(canRole && (editing ? !goneRole : chosenRole) ? { role: chosenRole } : {}),
				// spec/autonomy#task-level: a new task names its own level; an edit sends it only when it changed.
				...(autonomyShown && (editing ? autonomy !== (editing.autonomy ?? null) : autonomy !== null)
					? { autonomy }
					: {}),
			};
			// spec/tasks#backlog-edit: the edit sends the whole sheet — an emptied name gives the title back to the text, the list is the task's.
			if (!editing && ids.length) adopted.current = true;
			const task = relay
				? await window.brigadir.createRelayTask({
						draftId: relay.id,
						text,
						provider,
						transport,
						backlog: toBacklog,
						launch: options,
						selection,
						...(ids.length ? { attachments: ids, attachmentDraft: draftId.current } : {}),
					})
				: editing
					? await window.brigadir.editBacklogTask(
							editing,
							text,
							provider,
							sheetTransport,
							options,
							{
								...sheet,
								attachments: ids,
							}
						)
					: await window.brigadir.createTask(
							projectId,
							text,
							crewProvider,
							brigadir ? 'gui' : sheetTransport,
							toBacklog,
							options,
							// spec/crew#auto: a GUI task that is not a named crew's is an Auto task; a CLI task is one agent.
							brigadir
								? oneOff
									? { template: oneOff }
									: { templateId: crewTemplateId }
								: sheetTransport === 'gui'
									? { auto: true }
									: undefined,
							Object.keys(sheet).length ? sheet : undefined
						);
			if (proposal)
				await window.brigadir
					.adoptProposedTask(proposal.source, proposal.proposal.id, task)
					.catch(() => {});
			done.current = true;
			if (plainNew) keptDrafts.delete(projectId);
			await created(task);
			// One launch path (spec/projects-and-board#project-screen rule 6): main starts the agent and delivers the stored prompt, now or when a slot frees (spec/tasks#launch-sheet).
			// spec/tasks#backlog-edit: «Почати задачу» in the edit sheet saves and starts the same way.
			try {
				if (!toBacklog || startNow) await window.brigadir.startSession(task);
			} catch {
				/* Startup failures are journaled and shown in the selected task. */
			}
		} catch (error) {
			adopted.current = false;
			setError(String(error));
			setBusy(false);
		}
	}
	// The editor is a second modal above the sheet: the sheet stays mounted, so its dialog stays open and its draft survives.
	// spec/tasks#sheet-layout: the «Бригада» group of the `@` menu is only for the «Бригадир» type. The token is the node's English name.
	const crewMentions: MentionOption[] =
		brigadir && crewSpec
			? specAgents(crewSpec.root).map((agent, index) => ({
					kind: 'crew',
					token: agent.name.replace(/\s+/g, '-'),
					label: crewLabel(locale, agent.name),
					icon: index === 0 ? 'helmet' : 'person',
					...(crewModel(agent) ? { tail: crewModel(agent)! } : {}),
				}))
			: [];
	// spec/composer#slash-menu: `/` in the sheet is the same list as the task composer's before the agent starts: the agent's disk and our MCP tools.
	const [slashOpen, setSlashOpen] = useState(false),
		slashProvider = brigadir ? (crewSpec?.root.provider ?? provider) : provider;
	const slashCatalog = useSlashCatalog(
		{ projectId, provider: slashProvider, crew: brigadir },
		slashOpen
	);
	const slash = { ...slashEntries({ catalog: slashCatalog, agent: null }), onOpen: setSlashOpen };
	// spec/tasks#sheet-layout: two columns. The task text on the left, the parameter rail on the right; no disclosure strip.
	const scopeChips = launch?.scopes ?? [];
	const toggleScope = (id: string) => {
		if (!launch) return;
		setLaunch({
			...launch,
			scopes: launch.scopes.map((scope) =>
				scope.id === id ? { ...scope, selected: !scope.selected } : scope
			),
		});
	};
	// spec/notifications-slack-notes-and-schedules#message-classes T*: a failed add is a line in the sheet under the chips (a toast would stay under the modal sheet);
	// the next attempt or closing the sheet clears it.
	const [folderError, setFolderError] = useState(false);
	// spec/tasks#worktree-preparation: the folder just added carries an accent ring
	// that fades after ~2 s.
	const [freshScope, setFreshScope] = useState<string | null>(null);
	useEffect(() => {
		if (!freshScope) return;
		const timer = window.setTimeout(() => setFreshScope(null), 2000);
		return () => window.clearTimeout(timer);
	}, [freshScope]);
	async function addFolder() {
		if (!launch) return;
		setFolderError(false);
		let added: ScopeChoice | null;
		try {
			added = await window.brigadir.addProjectFolder(
				projectId,
				launch.scopes.map((scope) => scope.name)
			);
		} catch {
			setFolderError(true);
			return;
		}
		if (!added) return;
		setFreshScope(added.id);
		setLaunch((current) =>
			current && current.scopes.some((scope) => scope.id === added.id)
				? current
				: current
					? { ...current, scopes: [...current.scopes, added] }
					: current
		);
	}
	// spec/tasks#new-task-settings: what the person changed on this page, against the project's own launch settings.
	const own = {
		launch: base?.launch,
		provider: base?.provider ?? provider,
		transport: base?.transport ?? transport,
	};
	const changedAgent = provider !== own.provider || !!modelPick || Object.keys(picks).length > 0,
		changedWho = brigadir || !!chosenRole,
		changedPlace =
			!!launch &&
			!!own.launch &&
			(launch.isolation !== own.launch.isolation ||
				launch.baseRef !== own.launch.baseRef ||
				launch.setupCommand !== own.launch.setupCommand ||
				(launch.copyEnvFiles === true) !== (own.launch.copyEnvFiles === true) ||
				branchEdited ||
				Object.keys(switches).length > 0),
		scopeKey = (value: TaskLaunch | undefined) =>
			(value?.scopes ?? [])
				.filter((scope) => scope.selected)
				.map((scope) => scope.id)
				.sort()
				.join('\n'),
		changedRepos = !!launch && !!own.launch && scopeKey(launch) !== scopeKey(own.launch),
		changedAny =
			changedAgent ||
			changedWho ||
			changedPlace ||
			changedRepos ||
			!!autonomy ||
			transport !== own.transport;
	const resetChanges = () => {
		if (!base) return;
		setOneOff(null);
		setGoneCrew(null);
		setCrewTemplateId(autoCrewId);
		setRoleId(null);
		setRoleSeed(null);
		setAutonomyLevel(null);
		setProvider(base.provider);
		setTransport(base.transport);
		setModelPick(null);
		setPicks({});
		setBranchEdited(false);
		setSwitches({});
		setPullOff(new Set());
		setLaunch(base.launch);
	};
	const pickWhen = (next: When) => {
		setWhen(next);
		if (next !== 'now' && (next === 'later') !== (timing.rule.kind === 'once')) {
			setTiming(initialTiming(next));
			setTimingValid(true);
		}
		if (next !== 'now') setBacklog(false);
	};
	const canSchedule = schedulesModule && !editing && !relay && !rescheduling,
		blocked =
			busy ||
			!ready ||
			(launch?.isolation === 'worktree' &&
				((branchEdited && !validBranch(branch)) ||
					!launch.scopes.some((scope) => scope.name === '.'))),
		summaryBlocks = summaryPending && selection.summary,
		/** spec/team#adding: several agents have nothing to agree on without a text or a file. */
		teamBlocks = teamShown && team.length > 0 && !text.trim() && !attachments.length;
	const crewPopup = (
		<Popup
			filled
			label={t(locale, 'Crew')}
			align="end"
			value={
				!brigadir || sheetTransport === 'terminal'
					? autoCrewId
					: oneOff
						? 'one-off'
						: (crewTemplate?.id ?? '')
			}
			{...(oneOff && brigadir
				? {
						displayValue: `${crewLabel(locale, oneOff.name)} · ${t(locale, 'own')}`,
					}
				: brigadir && crewTemplate?.builtin
					? // The empty slot of a built-in stays in the list; the closed popup shows the name alone.
						{ icon: false }
					: {})}
			groups={{ crews: { label: t(locale, 'Crews') } }}
			options={[
				{
					value: autoCrewId,
					label: t(locale, 'Auto'),
					icon: (
						<span className={styles.crewGlyph}>
							<Glyph name="generate" size={11} />
						</span>
					),
				},
				// spec/crew-templates-and-editor#editor-inspector: one column of names, a built-in keeps the slot empty.
				...(library?.crews ?? []).map((item) => ({
					value: item.id,
					label: crewLabel(locale, item.name),
					icon: (
						<span className={styles.crewGlyph}>
							{item.builtin ? null : <Glyph name="edit" size={10} />}
						</span>
					),
					tail: crewTemplateTail(locale, item),
					group: 'crews',
				})),
			]}
			onChange={chooseCrew}
			// spec/tasks#backlog-edit: an edited task keeps its crew; a CLI task is one agent.
			disabled={!library || !!editing || sheetTransport === 'terminal'}
		/>
	);
	const autonomyPopup = (
		<AutonomyPopup
			locale={locale}
			level={autonomy}
			global={globalAutonomy}
			noGit={noGit}
			disabled={!launch}
			onChange={chooseAutonomy}
		/>
	);
	const rolePopup = (
		<Popup
			filled
			align="end"
			label={t(locale, 'Role')}
			value={chosenRole ?? ''}
			options={[
				{
					value: '',
					label: t(locale, 'No role'),
					icon: <Glyph name="person" size={13} />,
				},
				...roles.map((item) => ({
					value: item.id,
					label: crewLabel(locale, item.name),
					icon: <Glyph name={soloRoleChecks(item) ? 'review' : 'code'} size={13} />,
				})),
				...(goneRole?.agentRole
					? [
							{
								value: goneRole.agentRole.templateId,
								label: crewLabel(locale, goneRole.agentRole.name),
								icon: <Glyph name={goneRole.readOnlyAgent ? 'review' : 'code'} size={13} />,
							},
						]
					: []),
			]}
			onChange={(value) => pickRole(value || null)}
		/>
	);
	const agentName = (value: 'claude' | 'codex') => (value === 'claude' ? 'Claude' : 'Codex'),
		agents = (['claude', 'codex'] as const).filter(
			(value) => enabledProviders[value] || value === provider
		);
	// The model chip under the text also switches the agent: its other providers stand after the models.
	const modelPopup = (withAgents: boolean) =>
		canName && askingModels ? (
			<Popup
				filled
				disabled
				align="end"
				label={t(locale, 'Model')}
				value=""
				displayValue={<Spinner size={10} />}
				options={[]}
				onChange={() => {}}
			/>
		) : canName && (models.length > 0 || withAgents) ? (
			<Popup
				filled
				align={withAgents ? 'start' : 'end'}
				label={t(locale, 'Model')}
				value={models.length ? model : `agent:${provider}`}
				groups={{
					models: { label: agentName(provider) },
					agents: { label: t(locale, 'Agent') },
				}}
				options={[
					...models.map((choice) => ({
						value: choice.value,
						label: choice.name,
						group: 'models',
						...(withAgents
							? { icon: <Glyph name={provider === 'claude' ? 'claude' : 'openai'} size={13} /> }
							: {}),
					})),
					...(withAgents
						? agents
								.filter((value) => value !== provider || !models.length)
								.map((value) => ({
									value: `agent:${value}`,
									label: agentName(value),
									group: 'agents',
									icon: <Glyph name={value === 'claude' ? 'claude' : 'openai'} size={13} />,
								}))
						: []),
				]}
				onChange={(value) => {
					if (value.startsWith('agent:')) setProvider(value.slice(6) as 'claude' | 'codex');
					else setModelPick({ provider, value });
				}}
			/>
		) : null;
	const optionName = (option: (typeof launchSelects)[number]) => {
		const kind = agentOptionKind(option);
		return kind === 'effort'
			? t(locale, 'Effort')
			: kind === 'mode'
				? t(locale, 'Mode')
				: option.name;
	};
	const optionPopup = (option: (typeof launchSelects)[number]) => (
		<Popup
			filled
			key={option.id}
			align="end"
			label={optionName(option)}
			value={picked(option) ?? option.value}
			options={optionChoices(agentOptionKind(option), option.choices)}
			onChange={(next) =>
				setPicks((current) => ({ ...current, [option.id]: { provider, model, value: next } }))
			}
		/>
	);
	const effort = launchSelects.find((option) => agentOptionKind(option) === 'effort');
	const whoRows = (
		<>
			{!relay && (
				<LaunchRow label={t(locale, 'Crew')} changed={brigadir} locale={locale} data-crew-row>
					{crewPopup}
				</LaunchRow>
			)}
			{sheetTransport === 'terminal' && !brigadir && (
				<p className={styles.crewHint}>{t(locale, 'A CLI task runs one agent.')}</p>
			)}
			{goneCrew && !brigadir && (
				<p className={styles.crewHint} role="status" data-crew-gone>
					{t(locale, 'Crew “{name}” was deleted.').replace('{name}', crewLabel(locale, goneCrew))}
				</p>
			)}
			{brigadir && (
				<>
					<Button disabled={!library || !crewTemplate} onClick={() => setEditorOpen(true)}>
						{t(locale, 'Set up')}
					</Button>
					{crewSpec && (
						<div className={styles.crewRoster}>
							<CrewRoster
								spec={crewSpec}
								locale={locale}
								unavailable={unavailable.map((agent) => agent.id)}
							/>
						</div>
					)}
					{unavailable.map((agent) => (
						<p key={agent.id} className={styles.crewWarning} role="status">
							<Glyph name="review-warning" size={11} />
							{t(
								locale,
								'Model «{model}» is unavailable in {provider} — {agent} starts with the provider default.'
							)
								.replace('{model}', crewModel(agent) ?? '')
								.replace('{provider}', agent.provider === 'claude' ? 'Claude' : 'Codex')
								.replace('{agent}', crewLabel(locale, agent.name))}
						</p>
					))}
				</>
			)}
			{!brigadir && canRole && (
				<LaunchRow label={t(locale, 'Role')} changed={!!chosenRole} locale={locale} data-role-row>
					{rolePopup}
				</LaunchRow>
			)}
		</>
	);
	const isolationControl = launch && (
		<Segments
			label={t(locale, 'Isolation')}
			value={launch.isolation}
			options={[
				{ value: 'in-place', label: t(locale, 'No isolation') },
				{ value: 'worktree', label: t(locale, 'Worktree') },
			]}
			onChange={(value) => setLaunch({ ...launch, isolation: value as TaskLaunch['isolation'] })}
		/>
	);
	const placeRows = launch && (
		<fieldset disabled={!!editing && launchLocked(editing)} className={styles.settings}>
			<LaunchRow
				label={t(locale, 'Isolation')}
				changed={!!own.launch && launch.isolation !== own.launch.isolation}
				locale={locale}
				stacked>
				{isolationControl}
			</LaunchRow>
			<p className={styles.crewHint}>
				{t(
					locale,
					launch.isolation === 'worktree'
						? 'The agent works in its own copy. Your branch does not change.'
						: 'The agent writes straight into your project folder.'
				)}
			</p>
			{launch.isolation === 'worktree' && !launch.scopes.some((scope) => scope.name === '.') && (
				<p role="alert" className={styles.caption}>
					{t(locale, 'A Git repository is required for worktree isolation.')}
				</p>
			)}
			{/* spec/tasks#isolation: the worktree fields exist only for a worktree, the branch of each repo only without one. */}
			{launch.isolation === 'worktree' ? (
				<>
					<LaunchRow
						label={t(locale, 'From (branch)')}
						changed={!!own.launch && launch.baseRef !== own.launch.baseRef}
						locale={locale}
						data-mono>
						<Popup
							filled
							align="end"
							search={{
								placeholder: t(locale, 'Search branches'),
								empty: t(locale, 'No branches match'),
								clear: t(locale, 'Clear the field'),
							}}
							label={t(locale, 'Base ref')}
							value={launch.baseRef}
							options={[...(refs.includes(launch.baseRef) ? [] : [launch.baseRef]), ...refs].map(
								(ref) => ({ value: ref, label: ref, labelStyle: refStyle })
							)}
							onChange={(value) => setLaunch({ ...launch, baseRef: value })}
						/>
					</LaunchRow>
					<LaunchRow label={t(locale, 'Branch name')} changed={branchEdited} locale={locale}>
						<TextInput
							className={styles.ref}
							aria-label={t(locale, 'Branch name')}
							placeholder={t(locale, 'brigadir/auto')}
							value={branch}
							onChange={(event) => {
								setBranchEdited(!!event.target.value);
								setLaunch({ ...launch, branch: event.target.value });
							}}
						/>
					</LaunchRow>
					<LaunchRow
						label={t(locale, 'Setup command')}
						changed={!!own.launch && launch.setupCommand !== own.launch.setupCommand}
						locale={locale}>
						<TextInput
							className={styles.ref}
							aria-label={t(locale, 'Setup command')}
							placeholder={t(locale, 'Setup command')}
							value={launch.setupCommand}
							onChange={(event) => setLaunch({ ...launch, setupCommand: event.target.value })}
						/>
					</LaunchRow>
					{/* spec/git#worktree-env: starts from Settings ▸ Editor ▸ Git; the choice belongs to this task. */}
					<LaunchRow
						label={t(locale, 'Copy .env')}
						changed={
							!!own.launch && (launch.copyEnvFiles === true) !== (own.launch.copyEnvFiles === true)
						}
						locale={locale}
						data-copy-env>
						<Switch
							label={t(locale, 'Copy .env')}
							checked={launch.copyEnvFiles === true}
							onChange={(copyEnvFiles) => setLaunch({ ...launch, copyEnvFiles })}
						/>
					</LaunchRow>
				</>
			) : (
				<SheetBranches
					projectId={projectId}
					projectName={projectName}
					locale={locale}
					scopes={launch.scopes.filter(
						(scope) => scope.selected && scope.kind !== 'folder' && scope.kind !== 'external'
					)}
					value={switches}
					onChange={setSwitches}
					pullOff={pullOff}
					onPullOff={(id, off) =>
						setPullOff((current) => {
							const next = new Set(current);
							if (off) next.add(id);
							else next.delete(id);
							return next;
						})
					}
					onCommitFirst={(scopeId) => {
						const scope = launch.scopes.find((item) => item.id === scopeId);
						void submit('backlog').then(() =>
							commitFirst({
								projectId,
								scopeId,
								name: scope?.name === '.' ? projectName : (scope?.name ?? ''),
							})
						);
					}}
				/>
			)}
		</fieldset>
	);
	const repoRows = launch && (
		<fieldset disabled={!!editing && launchLocked(editing)} className={styles.settings}>
			<div className={styles.chips}>
				{scopeChips.map((scope) => (
					<Chip
						key={scope.id}
						tone={scope.selected ? 'selected' : 'normal'}
						fresh={scope.id === freshScope}
						aria-pressed={scope.selected}
						aria-label={`${scope.selected ? t(locale, 'Remove from the task') : t(locale, 'Add to the task')} · ${scope.name === '.' ? projectName : scope.name}`}
						onClick={() => toggleScope(scope.id)}>
						<Glyph
							name={
								scope.kind === 'folder' || scope.kind === 'external'
									? 'folder'
									: scope.selected
										? 'close'
										: 'plus'
							}
							size={10}
						/>
						<code>{scope.name === '.' ? projectName : scope.name}</code>
						{scope.kind === 'folder' && <small>{t(locale, 'no git')}</small>}
					</Chip>
				))}
				{/* spec/tasks#sheet-rail: a chip of the row, dashed. */}
				<Chip
					className={styles.addFolder}
					onClick={() => {
						void addFolder();
					}}>
					<Glyph name="folder-plus" size={10} />
					{t(locale, 'Add folder')}
				</Chip>
			</div>
			{folderError && (
				<p className={styles.fieldError} role="alert">
					{t(locale, 'The folder could not be added.')}
				</p>
			)}
		</fieldset>
	);
	const selectedScopes = (launch?.scopes ?? [])
			.filter((scope) => scope.selected)
			.map((scope) => (scope.name === '.' ? projectName : scope.name)),
		whoValue = relay
			? relay.source.title
			: brigadir
				? crewLabel(locale, (oneOff ?? crewTemplate)?.name ?? '')
				: sheetTransport === 'terminal'
					? `${agentName(provider)} · CLI`
					: [
							t(locale, 'Auto'),
							role
								? crewLabel(locale, role.name)
								: goneRole?.agentRole
									? crewLabel(locale, goneRole.agentRole.name)
									: null,
						]
							.filter(Boolean)
							.join(' · '),
		placeValue =
			launch?.isolation === 'worktree'
				? launch.baseRef
					? t(locale, 'Own copy from {ref}').replace('{ref}', launch.baseRef)
					: t(locale, 'Own copy')
				: t(locale, 'In the project folder');
	const pageTitle = editing ? 'Edit task' : rescheduling ? 'Edit the schedule' : 'New task';
	// spec/tasks#new-task-page: a page of the main area; the sidebar beside it stays in use.
	return (
		<PopupMarks.Provider value>
			<section className={styles.page} data-new-task aria-label={t(locale, pageTitle)}>
				<ProjectTitlebar
					title={
						<span className={styles.pageTitle}>
							<Glyph name="edit" size={14} />
							{t(locale, pageTitle)}
							{plainNew && <small>{t(locale, 'The draft is kept')}</small>}
						</span>
					}>
					<PopupClose locale={locale} close={close} />
				</ProjectTitlebar>
				<div className={styles.columns}>
					<div className={styles.center}>
						<div className={styles.column}>
							<h1
								ref={question}
								className={styles.question}
								data-size="l"
								{...(seed?.link ? { tabIndex: -1 } : {})}>
								<span>
									{t(locale, editing || relay || rescheduling ? 'The task in' : 'What do we do in')}
								</span>
								{(plainNew || seed?.link) && projects && projects.length > 1 && onProject ? (
									<Popup
										filled
										label={t(locale, 'Project')}
										value={projectId}
										icon={false}
										options={projects.map((project) => ({
											value: project.id,
											label: project.name,
											icon: (
												<ProjectIcon
													project={project}
													slot={projectSlots?.get(project.id) ?? 0}
													size={18}
												/>
											),
										}))}
										// An attached file lies in this project's draft: the text moves to another project, a file does not.
										disabled={busy || attachments.length > 0}
										onChange={(id) => {
											if (id === projectId) return;
											if (seed?.link) {
												onProject(id, { name, prompt: text });
												return;
											}
											// A project with a draft of its own opens it; this one then stays here.
											if ((text.trim() || name.trim()) && !keptDrafts.has(id)) {
												keptDrafts.set(id, {
													text,
													name,
													attachments: [],
													id: crypto.randomUUID(),
												});
												moved.current = true;
											}
											onProject(id);
										}}
									/>
								) : (
									<b>{projectName}</b>
								)}
							</h1>
							<ComposerIsland
								ref={form}
								className={styles.island}
								data-drop-over={dropOver || undefined}
								{...dropHandlers}
								onSubmit={(event) => {
									event.preventDefault();
									void submit();
								}}>
								{canAttach && (
									<ComposerDropZone
										title={t(locale, 'Release to attach')}
										note={t(locale, 'Up to 10 files, 8 MB together; images up to 4 MB')}
									/>
								)}
								<fieldset disabled={busy || !ready} className={styles.settings}>
									<div
										className={styles.text}
										onMouseDown={(event) => {
											// The empty rest under the text still puts the caret in it.
											if (event.target !== event.currentTarget || busy || !ready) return;
											event.preventDefault();
											prompt.current?.focus();
										}}>
										{relay && (
											<div className={styles.relay}>
												<Glyph name="relay" size={12} />
												<span>
													{t(locale, 'Continuation of')} <strong>{relay.source.title}</strong>
													{relay.from &&
														` · ${t(
															locale,
															relay.from.files && launch?.isolation === 'worktree'
																? 'the conversation and the files as of {time}'
																: 'the conversation as of {time}'
														).replace('{time}', momentText(Date.parse(relay.from.at)))}`}
												</span>
											</div>
										)}
										{note && (
											<div className={styles.relay} data-note-source>
												<Glyph name="note" size={12} />
												<span>
													{t(locale, 'From the note')} <strong>{note.title}</strong>
													{note.range ? ` · ${note.range}` : ''}
												</span>
											</div>
										)}
										{seed?.link && (
											<div className={styles.relay} data-link-source>
												<Glyph name="link" size={12} />
												<span>{t(locale, 'From a link. Read the text before you start.')}</span>
											</div>
										)}
										{proposal && (
											<div className={styles.relay} data-proposal-source>
												<Glyph name="task-new" size={12} />
												<span>
													{t(locale, 'Proposed in')} <strong>{proposal.source.title}</strong>
												</span>
											</div>
										)}

										{canName && (
											<input
												className={styles.name}
												aria-label={t(locale, rescheduling ? 'Name' : 'Task name')}
												placeholder={t(locale, rescheduling ? 'Name' : 'Task name (optional)')}
												value={name}
												onChange={(event) => setName(event.target.value)}
											/>
										)}
										<PromptEditor
											ref={prompt}
											value={text}
											onChange={setText}
											locale={locale}
											ariaLabel={t(locale, 'Message')}
											placeholder={t(
												locale,
												'Describe the task: @ a file, an agent or someone from the crew'
											)}
											crew={crewMentions}
											slash={slash}
											searchFiles={(query) => window.brigadir.searchProjectFiles(projectId, query)}
											onSubmit={() => form.current?.requestSubmit()}
											disabled={busy || !ready}
											{...(canAttach
												? {
														attachments: {
															owner,
															items: attachments,
															onRemove: (id) =>
																setAttachments((current) =>
																	current.filter((item) => item.id !== id)
																),
															onPaste: pasteFiles,
															onReplace: (item, next) => {
																attachmentsRef.current = attachmentsRef.current.map((entry) =>
																	entry.id === item.id ? next : entry
																);
																setAttachments(attachmentsRef.current);
															},
														},
													}
												: {})}
										/>

										{attachError && (
											<p role="alert" className={styles.attachError}>
												{attachError}
											</p>
										)}
										{relay && !relay.from && (
											<RelayChips
												draft={relay}
												selection={selection}
												setSelection={setSelection}
												locale={locale}
												onPending={setSummaryPending}
											/>
										)}
									</div>
									{/* spec/notifications-slack-notes-and-schedules#schedules: a later or repeated start stands in the card as its rule. */}
									{scheduling && (
										<div className={styles.schedule} data-size="m" data-when-row>
											<Button
												ref={whenField}
												aria-haspopup="dialog"
												aria-expanded={timingOpen}
												opensPopover
												className={styles.whenField}
												data-invalid={!timingValid || undefined}
												onClick={() => setTimingOpen(true)}>
												<Glyph name={when === 'later' ? 'clock' : 'schedule'} size={13} />
												<span>{describeRule(locale, timing.rule, timing.timeZone)}</span>
												<Glyph name="chevron-down" size={9} />
											</Button>
											{!rescheduling && (
												<IconButton label={t(locale, 'Start now')} onClick={() => pickWhen('now')}>
													<Glyph name="close" size={11} />
												</IconButton>
											)}
											{when === 'repeat' && (
												<small>{t(locale, 'Each run starts a new task.')}</small>
											)}
											<Popover
												open={timingOpen}
												onClose={() => setTimingOpen(false)}
												anchor={whenField}
												label={t(locale, 'Schedule')}
												locale={locale}
												side="bottom"
												width={340}
												overflow="visible">
												<div className={styles.timing}>
													<ScheduleEditor
														locale={locale}
														value={timing}
														allowOnce={!rescheduling || rescheduling.schedule.rule.kind === 'once'}
														onChange={(next, valid) => {
															setTiming(next);
															setTimingValid(valid);
															setWhen(next.rule.kind === 'once' ? 'later' : 'repeat');
														}}
													/>
												</div>
											</Popover>
										</div>
									)}
									{teamShown && (
										<SheetTeam
											picks={team}
											locale={locale}
											beside={provider}
											disabled={busy || !ready}
											onChange={setTeam}
										/>
									)}
									<ComposerBar
										attach={
											canAttach && (
												<IconButton
													label={t(locale, 'Attach files')}
													// spec/tasks#sheet-rail: the «+» tooltip is the name, and the limits on a line under it.
													hint={`${t(locale, 'Attach files')}\n${t(locale, 'Up to 10 files, 8 MB total; images up to 4 MB.')}`}
													disabled={busy || !ready || attaching}
													onClick={(event) => {
														void openAttachMenu(event.currentTarget);
													}}>
													<Glyph name="plus" size={14} />
												</IconButton>
											)
										}
										options={
											<div className={styles.chipsRow}>
												{!brigadir && modelPopup(true)}
												{!brigadir && canName && models.length > 0 && effort && optionPopup(effort)}
												{autonomyShown && autonomyPopup}
											</div>
										}>
										<Button
											variant="ghost"
											aria-pressed={panel}
											aria-controls="new-task-settings"
											data-all-settings
											onClick={() => setPanel((shown) => !shown)}>
											<Glyph name="settings" size={14} />
											<span className={styles.allSettings}>{t(locale, 'All settings')}</span>
										</Button>
										{rescheduling ? (
											<Button
												appearance="primary"
												type="submit"
												disabled={blocked || !timingValid || !text.trim() || !name.trim()}>
												{t(locale, 'Save')}
											</Button>
										) : editing ? (
											<>
												<Button
													data-start-now
													disabled={blocked}
													onClick={() => {
														void submit('start');
													}}>
													<Glyph name="resume" size={11} />
													{t(locale, 'Start task')}
												</Button>
												<Button appearance="primary" type="submit" disabled={blocked}>
													{t(locale, 'Save')}
												</Button>
											</>
										) : (
											<SplitButton
												rootRef={startRoot}
												appearance="primary"
												type="submit"
												disabled={
													blocked ||
													((summaryBlocks || teamBlocks) && !backlog && !scheduling) ||
													(scheduling && (!timingValid || !text.trim()))
												}
												second={{
													label: t(locale, 'How to start'),
													expanded: startMenu,
													disabled: blocked,
													onClick: () => setStartMenu((shown) => !shown),
												}}
												menu={
													<MenuPopover
														open={startMenu}
														onClose={() => setStartMenu(false)}
														anchor={startRoot}
														label={t(locale, 'How to start')}
														locale={locale}
														align="end"
														width={300}>
														<MenuItem
															icon={<Glyph name="resume" size={14} />}
															description={t(locale, 'The agent gets to work at once.')}
															disabled={summaryBlocks || teamBlocks}
															onSelect={() => {
																if (scheduling) {
																	pickWhen('now');
																	return;
																}
																void submit('start');
															}}>
															{t(locale, 'Start now')}
														</MenuItem>
														<MenuItem
															icon={<Glyph name="archive-box" size={14} />}
															description={t(locale, 'You start it when you have time.')}
															onSelect={() => {
																if (scheduling) setWhen('now');
																void submit('backlog');
															}}>
															{t(locale, 'Add to backlog')}
														</MenuItem>
														{canSchedule && (
															<MenuItem
																icon={<Glyph name="clock" size={14} />}
																description={t(locale, 'Once, at the time you choose.')}
																onSelect={() => pickWhen('later')}>
																{t(locale, 'Later')}
															</MenuItem>
														)}
														{canSchedule && (
															<MenuItem
																icon={<Glyph name="schedule" size={14} />}
																description={t(locale, 'Each run starts a new task.')}
																onSelect={() => pickWhen('repeat')}>
																{t(locale, 'Repeat (schedule)')}
															</MenuItem>
														)}
													</MenuPopover>
												}>
												{t(
													locale,
													scheduling
														? 'Schedule (verb)'
														: backlog
															? 'Add to backlog'
															: busy
																? 'Starting (action)'
																: 'Start'
												)}
											</SplitButton>
										)}
									</ComposerBar>
									<div className={styles.cells}>
										<LaunchCell
											glyph={brigadir ? 'helmet' : 'generate'}
											label={t(locale, 'Who does it')}
											value={whoValue}
											changed={changedWho}
											disabled={!!relay}
											locale={locale}
											data-cell="who">
											{whoRows}
										</LaunchCell>
										<LaunchCell
											glyph="pr-branch"
											label={t(locale, 'Where it works')}
											value={placeValue}
											changed={changedPlace}
											disabled={!launch}
											locale={locale}
											data-cell="place">
											{placeRows}
										</LaunchCell>
										<LaunchCell
											glyph="folder"
											label={t(locale, 'Repos and folders')}
											value={selectedScopes.join(', ') || t(locale, 'None chosen')}
											changed={changedRepos}
											disabled={!launch}
											locale={locale}
											data-cell="repos">
											{repoRows}
										</LaunchCell>
									</div>
								</fieldset>
							</ComposerIsland>
							{loading ? (
								<div className={styles.loading}>
									<SkeletonText lines={2} />
								</div>
							) : (
								!settingsError &&
								!editing &&
								!rescheduling && (
									<p className={styles.under}>
										{scheduling || backlog
											? t(locale, 'Files and images can be pasted or dragged in.')
											: shortcutHint(
													locale,
													'⌘↩ starts the task. Files and images can be pasted or dragged in.'
												)}
									</p>
								)
							)}
							{error && (
								<p role="alert" className={styles.error}>
									{t(locale, 'The request failed.')} {error}
								</p>
							)}
							{settingsError && (
								<div className={`${styles.error} ${styles.loadError}`}>
									<p role="alert">{t(locale, 'The settings could not be loaded.')}</p>
									<Button
										onClick={() => {
											void loadDefaults();
										}}>
										{t(locale, 'Retry')}
									</Button>
								</div>
							)}
						</div>
					</div>
					{panel && (
						<aside
							id="new-task-settings"
							className={styles.panel}
							aria-label={t(locale, 'Launch options')}
							data-size="m">
							<fieldset disabled={busy || !ready} className={styles.settings}>
								<header className={styles.panelHead}>
									<h2>{t(locale, 'All settings')}</h2>
									{changedAny && !editing && !relay && !rescheduling && (
										<Button variant="ghost" size="s" onClick={resetChanges}>
											{t(locale, 'Reset changes')}
										</Button>
									)}
								</header>
								{relay && (
									<p className={styles.inherited}>
										{t(locale, 'As in')} {relay.source.title}
									</p>
								)}
								<LaunchSection title={t(locale, 'Who does it')}>
									{whoRows}
									{!brigadir && (
										<>
											<LaunchRow
												label={t(locale, 'Agent')}
												changed={provider !== own.provider}
												locale={locale}
												stacked
												tail={<QuotaButton locale={locale} placement="below" />}>
												<Segments
													label={t(locale, 'Agent')}
													value={provider}
													options={agents.map((value) => ({
														value,
														label: agentName(value),
														icon: (
															<Glyph name={value === 'claude' ? 'claude' : 'openai'} size={13} />
														),
													}))}
													onChange={(value) => setProvider(value as 'claude' | 'codex')}
												/>
											</LaunchRow>
											{canName && (askingModels || models.length > 0) && (
												<LaunchRow label={t(locale, 'Model')} changed={!!modelPick} locale={locale}>
													{modelPopup(false)}
												</LaunchRow>
											)}
											{canName &&
												models.length > 0 &&
												launchSelects.map((option) => (
													<LaunchRow
														key={option.id}
														label={optionName(option)}
														changed={!!picked(option)}
														locale={locale}
														data-sheet-toggle={isToggle(option) ? option.id : undefined}>
														{isToggle(option) ? (
															<Segments
																label={option.name}
																value={picked(option) ?? option.value}
																options={toggleChoices(option).map((choice) => ({
																	value: choice.value,
																	label: choice.name,
																	icon: (
																		<OptionIcon
																			kind="fast"
																			choice={choice}
																			choices={option.choices}
																		/>
																	),
																}))}
																onChange={(next) =>
																	setPicks((current) => ({
																		...current,
																		[option.id]: { provider, model, value: next },
																	}))
																}
															/>
														) : (
															optionPopup(option)
														)}
													</LaunchRow>
												))}
										</>
									)}
									{autonomyShown && (
										<LaunchRow
											label={t(locale, 'Autonomy')}
											changed={!!autonomy}
											locale={locale}
											data-autonomy-row>
											{autonomyPopup}
										</LaunchRow>
									)}
									{!brigadir && !checking && (
										<LaunchRow
											label={t(locale, 'Transport')}
											changed={transport !== own.transport}
											locale={locale}>
											<Segments
												label={t(locale, 'Transport')}
												value={transport}
												options={[
													{ value: 'gui', label: 'GUI' },
													{ value: 'terminal', label: 'CLI' },
												]}
												onChange={(value) => chooseTransport(value as 'gui' | 'terminal')}
											/>
										</LaunchRow>
									)}
								</LaunchSection>
								<LaunchSection title={t(locale, 'Where it works')}>{placeRows}</LaunchSection>
								<LaunchSection title={t(locale, 'Repos and folders')}>{repoRows}</LaunchSection>
								{canSchedule && (
									<LaunchSection title={t(locale, 'When')}>
										<Segments
											label={t(locale, 'When')}
											options={[
												{ value: 'now', label: t(locale, 'Now (when)') },
												{ value: 'later', label: t(locale, 'Later') },
												{ value: 'repeat', label: t(locale, 'Repeat (schedule)') },
											]}
											value={when}
											onChange={(value) => pickWhen(value as When)}
										/>
									</LaunchSection>
								)}
								{!rescheduling && (
									<p className={styles.caption}>
										{t(
											locale,
											'Where it works and the repos are remembered for the project. The rest is for this task only.'
										)}
									</p>
								)}
							</fieldset>
						</aside>
					)}
				</div>
			</section>
			{editorOpen && library && crewTemplate && (
				<CrewEditor
					key={crewTemplate.id}
					template={oneOff ?? crewTemplate}
					library={library}
					locale={locale}
					oneOff
					close={() => setEditorOpen(false)}
					done={(template) => {
						// No library id: the one-off crew is what launches.
						setOneOff(template);
						setEditorOpen(false);
					}}
					libraryChanged={(value) => {
						setLibrary(value);
					}}
				/>
			)}
		</PopupMarks.Provider>
	);
}
