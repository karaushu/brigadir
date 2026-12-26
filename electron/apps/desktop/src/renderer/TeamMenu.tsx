import { useEffect, useRef, useState } from 'react';
import {
	crewAgentCountLabel,
	crewLabel,
	modelDisplayName,
	selectOption,
	t,
	teamLimits,
	teamPartners,
	type AgentProviderId,
	type AgentTask,
	type CrewTemplate,
	type HelperRun,
	type Locale,
	type TeamMember,
	type TeamPick,
} from '@brigadir/core';
import { BotAgentField } from './BotAgentField';
import { useHelperSettings, useProviderCatalogs } from './HelperAgent';
import { useTeamAct } from './team-data';
import { AgentTile } from './ui/AgentTile';
import { Button, IconButton } from './ui/Controls';
import { Glyph } from './ui/Glyph';
import { MenuItem, MenuList, Popover } from './ui/Popover';
import { ProviderSign } from './ui/ProviderSign';
import s from './TeamMenu.module.css';

/** A pick with the words that show it. */
export type NamedPick = {
	pick: TeamPick;
	name: string;
	detail: string;
	provider: AgentProviderId | null;
	/** How many agents it adds. */ size: number;
};
const providerNames: Record<AgentProviderId, string> = { claude: 'Claude', codex: 'Codex' };
const crewSize = (root: CrewTemplate['root']): number =>
	1 + (root.agents ?? []).reduce((sum, agent) => sum + crewSize(agent), 0);
/** The catalog's words for a model and its effort. */
export function useModelName() {
	const enabled = useHelperSettings()?.enabled ?? null,
		catalogs = useProviderCatalogs(enabled);
	return {
		enabled,
		catalogs,
		name: (provider: AgentProviderId, model: string | null, effort: string | null) => {
			const options = catalogs[provider]?.options ?? [],
				choice = selectOption(options, 'model')?.choices.find((item) => item.value === model),
				level = selectOption(
					(model && catalogs[provider]?.byModel?.[model]) || options,
					'effort'
				)?.choices.find((item) => item.value === effort);
			return [
				model && modelDisplayName(choice?.name ?? model, provider),
				effort && (level?.name ?? effort),
			]
				.filter(Boolean)
				.join(' · ');
		},
	};
}
/** spec/team#adding: one agent with its model, or a whole saved crew. */
export function AddAgent({
	locale,
	beside,
	disabled,
	onAdd,
}: {
	locale: Locale;
	/** The provider that is already in the task: the other one is offered first. */
	beside: AgentProviderId;
	disabled: boolean;
	onAdd(picked: NamedPick): void;
}) {
	const { enabled, catalogs, name } = useModelName(),
		[run, setRun] = useState<HelperRun | null>(null),
		[crews, setCrews] = useState<CrewTemplate[]>([]);
	useEffect(() => {
		let live = true;
		void window.brigadir.readTemplates().then(
			(library) => {
				if (live) setCrews(library.crews);
			},
			() => {}
		);
		return () => {
			live = false;
		};
	}, []);
	const other = beside === 'claude' ? 'codex' : 'claude',
		provider = enabled?.[other] ? other : beside,
		shown: HelperRun = run ?? {
			provider,
			model: selectOption(catalogs[provider]?.options ?? [], 'model')?.value ?? '',
			effort: null,
		};
	return (
		<div className={s.add} data-team-add>
			<div className={s.one} data-size="m">
				<BotAgentField
					locale={locale}
					value={shown}
					filled
					inherits={false}
					disabled={disabled}
					onChange={(next) => next && setRun(next)}
				/>
				<Button
					appearance="primary"
					disabled={disabled || !enabled}
					onClick={() =>
						onAdd({
							pick: {
								provider: shown.provider,
								model: shown.model || null,
								effort: shown.effort,
							},
							name: providerNames[shown.provider],
							detail: name(shown.provider, shown.model || null, shown.effort),
							provider: shown.provider,
							size: 1,
						})
					}>
					{t(locale, 'Add')}
				</Button>
			</div>
			{crews.length > 0 && (
				<>
					<h4>{t(locale, 'Whole crew')}</h4>
					<MenuList label={t(locale, 'Whole crew')}>
						{crews.map((crew) => (
							<MenuItem
								key={crew.id}
								keepOpen
								disabled={disabled}
								icon={<Glyph name="helmet" size={14} />}
								tail={`+${crewSize(crew.root)}`}
								onSelect={() =>
									onAdd({
										pick: { crew: crew.id },
										name: crewLabel(locale, crew.name),
										detail: '',
										provider: null,
										size: crewSize(crew.root),
									})
								}>
								{crewLabel(locale, crew.name)}
							</MenuItem>
						))}
					</MenuList>
				</>
			)}
		</div>
	);
}
/** The tasks that take more agents: work of one agent in its own chat. */
export const takesTeam = (task: AgentTask): boolean =>
	task.transport !== 'terminal' &&
	!task.archived &&
	!task.crew &&
	!task.crewTaskId &&
	!task.readOnlyAgent &&
	!task.prReview;
/** spec/team#roles: the task's agents in the toolbar: who they are, who writes, and one more. */
export function TeamButton({
	task,
	locale,
	started,
	failed,
	onHandOver,
}: {
	task: AgentTask;
	/** spec/tasks#hand-over */ onHandOver?: (() => void) | undefined;
	locale: Locale;
	/** The agent has worked in the task, so it stays the one who writes. */ started: boolean;
	failed(): void;
}) {
	const anchor = useRef<HTMLButtonElement>(null),
		[open, setOpen] = useState(false);
	const members: Pick<TeamMember, 'id' | 'provider'>[] = task.team?.members ?? [
		{ id: 'writer', provider: task.provider ?? 'claude' },
	];
	const title = t(locale, 'Agents of the task');
	return (
		<>
			<Button
				ref={anchor}
				variant="ghost"
				className={s.trigger}
				title={title}
				aria-label={`${title} · ${members.length}`}
				aria-haspopup="dialog"
				aria-expanded={open}
				data-team-button
				onClick={() => setOpen(!open)}>
				<span className={s.signs}>
					{members.slice(0, 3).map((member) => (
						<AgentTile key={member.id} provider={member.provider} size="xs" />
					))}
				</span>
				{members.length > 1 && <span className={s.count}>{members.length}</span>}
			</Button>
			<Popover
				open={open}
				onClose={() => setOpen(false)}
				anchor={anchor}
				align="end"
				width={340}
				label={title}
				title={title}
				locale={locale}>
				<TeamPanel task={task} locale={locale} started={started} failed={failed} />
				{onHandOver && (
					<MenuList label={t(locale, 'Hand over to another agent')}>
						<MenuItem
							icon={<Glyph name="relay" size={14} />}
							onSelect={() => {
								setOpen(false);
								onHandOver();
							}}>
							{t(locale, 'Hand over to another agent')}
						</MenuItem>
					</MenuList>
				)}
			</Popover>
		</>
	);
}
function TeamPanel({
	task,
	locale,
	started,
	failed,
}: {
	task: AgentTask;
	locale: Locale;
	started: boolean;
	failed(): void;
}) {
	const { name } = useModelName(),
		act = useTeamAct(task, failed),
		[busy, setBusy] = useState(false),
		team = task.team,
		provider = task.provider ?? 'claude',
		list = team?.members ?? [
			{ id: 'writer', name: providerNames[provider], provider, model: null, effort: null },
		],
		writer = team?.writer ?? 'writer',
		canChoose = !started && !!team && team.stage !== 'code' && team.stage !== 'review';
	const run = async (command: Parameters<typeof act>[0]) => {
		setBusy(true);
		await act(command);
		setBusy(false);
	};
	return (
		<div className={s.panel}>
			<ul>
				{list.map((member) => (
					<li key={member.id} data-team-member={member.id}>
						<AgentTile provider={member.provider} />
						<span className={s.who}>
							<b>{member.name}</b>
							<small>
								{[
									name(member.provider, member.model, member.effort),
									member.id === writer && teamPartners(team).length > 0
										? t(locale, 'Writes the code')
										: '',
								]
									.filter(Boolean)
									.join(' · ')}
							</small>
						</span>
						{member.id !== writer && (
							<>
								{canChoose && (
									<Button
										size="s"
										variant="ghost"
										disabled={busy}
										onClick={() => void run({ kind: 'writer', member: member.id })}>
										{t(locale, 'Let it write')}
									</Button>
								)}
								<IconButton
									size="s"
									label={t(locale, 'Remove {name}').replace('{name}', member.name)}
									disabled={busy}
									onClick={() => void run({ kind: 'remove', member: member.id })}>
									<Glyph name="close" size={12} />
								</IconButton>
							</>
						)}
					</li>
				))}
			</ul>
			<h4>{t(locale, 'Add agent')}</h4>
			<AddAgent
				locale={locale}
				beside={provider}
				disabled={busy || list.length >= teamLimits.members}
				onAdd={(picked) => void run({ kind: 'add', pick: picked.pick })}
			/>
			<p>
				{t(
					locale,
					'One writes the code, the others agree on the plan with it and check the work. Each of them spends tokens.'
				)}{' '}
				{started && t(locale, 'The new agent reads the chat and the changes first.')}
			</p>
		</div>
	);
}
/** spec/team#adding: `Add agent` of the new task sheet and the agents added there. */
export function SheetTeam({
	picks,
	locale,
	beside,
	disabled,
	onChange,
}: {
	picks: readonly NamedPick[];
	locale: Locale;
	beside: AgentProviderId;
	disabled: boolean;
	onChange(next: NamedPick[]): void;
}) {
	const anchor = useRef<HTMLButtonElement>(null),
		[open, setOpen] = useState(false),
		size = picks.reduce((sum, item) => sum + item.size, 1);
	return (
		<div className={s.sheet} data-size="s" data-sheet-team>
			{picks.map((item, index) => (
				<span key={index} className={s.chip} data-team-pick>
					{item.provider ? (
						<ProviderSign provider={item.provider} size={12} />
					) : (
						<Glyph name="helmet" size={12} />
					)}
					<span className={s.name}>
						{item.name}
						{(item.detail || item.size > 1) && (
							<small>{item.size > 1 ? `+${item.size}` : item.detail}</small>
						)}
					</span>
					<IconButton
						label={t(locale, 'Remove {name}').replace('{name}', item.name)}
						disabled={disabled}
						onClick={() => onChange(picks.filter((_, at) => at !== index))}>
						<Glyph name="close" size={11} />
					</IconButton>
				</span>
			))}
			<Button
				ref={anchor}
				variant="ghost"
				disabled={disabled}
				aria-haspopup="dialog"
				aria-expanded={open}
				data-add-agent
				onClick={() => setOpen(!open)}>
				<Glyph name="plus" size={12} />
				{t(locale, 'Add agent')}
			</Button>
			{size > 1 && <small className={s.total}>{crewAgentCountLabel(locale, size)}</small>}
			<Popover
				open={open}
				onClose={() => setOpen(false)}
				anchor={anchor}
				width={320}
				label={t(locale, 'Add agent')}
				title={t(locale, 'Add agent')}
				locale={locale}>
				<div className={s.panel}>
					<AddAgent
						locale={locale}
						beside={beside}
						disabled={disabled}
						onAdd={(picked) => {
							if (size + picked.size > teamLimits.members) return;
							onChange([...picks, picked]);
							setOpen(false);
						}}
					/>
					<p>
						{t(
							locale,
							'One writes the code, the others agree on the plan with it and check the work. Each of them spends tokens.'
						)}
					</p>
				</div>
			</Popover>
		</div>
	);
}
