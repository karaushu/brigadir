import { NotionPicker } from './ui/NotionPicker';
import { useEffect, useRef, useState } from 'react';
import {
	botCount,
	botLimits,
	botNameTaken,
	botNameValid,
	botTemplate,
	botTemplates,
	t,
	type Bot,
	type BotPermissions,
	type BotTemplateId,
	type HelperRun,
	type Locale,
	type Project,
	type ProjectIcon as Icon,
} from '@brigadir/core';
import { Button, Chip, Popup, PopupMarks, Segments, Switch } from './ui/Controls';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { Glyph, type GlyphName } from './ui/Glyph';
import { TextArea } from './ui/Input';
import { MenuItem, MenuPopover } from './ui/Popover';
import {
	Sheet,
	SheetBody,
	SheetColumns,
	SheetMain,
	SheetRail,
	SheetGroup,
	SheetLabel,
	SheetFooter,
} from './ui/Sheet';
import { ProjectIcon } from './ui/ProjectIcon';
import { toastError } from './ui/Toast';
import { BotAgentField } from './BotAgentField';
import { permissionNames } from './BotTrust';
import { IconPicker, type IconOwner } from './ProjectIconPicker';
import s from './NewBot.module.css';

const sourceGlyphs: Record<string, GlyphName> = {
	github: 'github',
	ci: 'check-pass',
	schedule: 'schedule',
	notion: 'note',
	slack: 'slack',
};
/** A PNG as a data URL, for the sheet's tile before the bot exists. */
const dataUrl = (png: Uint8Array) =>
	new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result));
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(new Blob([png as BlobPart], { type: 'image/png' }));
	});
/**
 * spec/bots#new-bot: `New bot…` — a sheet in the New task sheet's look (780 wide, header 52, footer 56, a 248 px rail): the name and `Esc`
 * in the header; `Template`, `Instructions` and the template's triggers (off) on the left; `Icon`, `Projects`, `Agent`, `Permissions` and
 * `Slack` in the rail; `Cancel` · `Create bot`. Switching templates asks before it replaces edited instructions.
 */
export function NewBot({
	locale,
	bots,
	projects,
	onClose,
	onCreated,
}: {
	locale: Locale;
	bots: readonly Bot[];
	projects: readonly Project[];
	onClose(): void;
	onCreated(bot: Bot): void;
}) {
	const dialog = useRef<HTMLDialogElement>(null),
		iconButton = useRef<HTMLButtonElement>(null),
		projectButton = useRef<HTMLButtonElement>(null),
		[name, setName] = useState(''),
		[enabledTriggers, setEnabledTriggers] = useState<number[]>([]),
		[template, setTemplate] = useState<BotTemplateId>('prReviewer'),
		[instructions, setInstructions] = useState(() => templateText('prReviewer')),
		[edited, setEdited] = useState(false),
		[replacing, setReplacing] = useState<BotTemplateId | null>(null),
		[icon, setIcon] = useState<Icon | null>(() => templateIcon('prReviewer')),
		[iconMine, setIconMine] = useState(false),
		[png, setPng] = useState<Uint8Array | null>(null),
		[picker, setPicker] = useState(false),
		[chosen, setChosen] = useState<string[]>([]),
		[choosing, setChoosing] = useState(false),
		[agent, setAgent] = useState<HelperRun | null>(null),
		[permissions, setPermissions] = useState<BotPermissions>(botTemplate('prReviewer').permissions),
		[slack, setSlack] = useState<'brigadir' | 'own'>('brigadir'),
		[busy, setBusy] = useState(false);
	function templateText(id: BotTemplateId) {
		const key = botTemplate(id).instructions;
		return key ? t(locale, key) : '';
	}
	function templateIcon(id: BotTemplateId): Icon | null {
		const pick = botTemplate(id).icon;
		return pick.name ? { kind: 'lucide', name: pick.name, color: pick.color, by: 'agent' } : null;
	}
	useEffect(() => {
		dialog.current?.showModal();
	}, []);
	const apply = (id: BotTemplateId) => {
		setTemplate(id);
		setEnabledTriggers([]);
		setInstructions(templateText(id));
		setEdited(false);
		setPermissions(botTemplate(id).permissions);
		if (!iconMine) setIcon(templateIcon(id));
	};
	const chooseTemplate = (id: string) => {
		const next = id as BotTemplateId;
		if (next === template) return;
		if (edited && instructions.trim()) setReplacing(next);
		else apply(next);
	};
	const trimmed = name.trim();
	const [database, setDatabase] = useState('');
	const valid =
		(template !== 'notionTriage' || !enabledTriggers.length || !!database) &&
		botNameValid(trimmed) &&
		!botNameTaken(trimmed, bots);
	const color = icon?.color ?? botTemplate(template).icon.color;
	const owner: IconOwner = {
		id: 'new-bot',
		name: trimmed || t(locale, 'Bot name'),
		icon,
		...(botTemplate(template).icon.name
			? {
					iconPick: {
						name: botTemplate(template).icon.name,
						color: botTemplate(template).icon.color,
						reason: '',
						suggested: botTemplate(template).icon.suggested,
					},
				}
			: {}),
		color,
		title: 'Bot icon',
		saveError: 'Could not change the bot.',
		save: async (next) => {
			setIcon(next);
			setIconMine(true);
			if (next.kind !== 'image') setPng(null);
		},
		pick: async () => {
			setPng(null);
			setIcon(templateIcon(template));
			setIconMine(false);
			return 'picked';
		},
		readImage: async () => (icon?.kind === 'image' ? icon.image : null),
		setImage: async (bytes) => {
			setPng(bytes);
			setIcon({ kind: 'image', image: await dataUrl(bytes), color, by: 'person' });
			setIconMine(true);
		},
		generate: async (hint) => {
			const drawn = (await window.brigadir.botAction({
				kind: 'iconDraw',
				name: trimmed.slice(0, botLimits.name),
				instructions: instructions.slice(0, botLimits.instructions),
				hint,
			})) as { png: Uint8Array } | 'failed' | 'off';
			if (typeof drawn === 'string') return drawn;
			setPng(drawn.png);
			setIcon({ kind: 'image', image: await dataUrl(drawn.png), color, by: 'agent' });
			setIconMine(true);
			return 'generated';
		},
	};
	const close = () => {
		if (!busy) {
			dialog.current?.close();
			onClose();
		}
	};
	const submit = async () => {
		if (!valid || busy) return;
		setBusy(true);
		try {
			const bot = (await window.brigadir.botAction({
				kind: 'create',
				draft: {
					name: trimmed,
					enabledTriggers,
					...(template === 'notionTriage' && database ? { notionDatabase: database } : {}),
					template,
					instructions,
					// The person's image is saved once the bot has its folder.
					icon: icon?.kind === 'image' ? null : icon,
					projects: chosen,
					agent,
					permissions,
					slack,
				},
			})) as Bot;
			if (png && icon?.kind === 'image')
				await window.brigadir
					.botAction({ kind: 'iconImage', id: bot.id, png, by: icon.by })
					.catch(() => {});
			dialog.current?.close();
			onCreated(bot);
		} catch {
			toastError(t(locale, 'Could not create the bot.'));
			setBusy(false);
		}
	};
	const triggers = botTemplate(template).triggers;
	return (
		<PopupMarks.Provider value>
			<Sheet
				ref={dialog}
				className={s.newBot}
				aria-label={t(locale, 'New bot')}
				data-new-bot
				close={close}>
				<form
					onSubmit={(event) => {
						event.preventDefault();
						void submit();
					}}>
					<SheetBody
						locale={locale}
						close={close}
						disabled={busy}
						nameField={{
							autoFocus: true,
							'aria-label': t(locale, 'Bot name'),
							placeholder: t(locale, 'Bot name'),
							maxLength: botLimits.name,
							value: name,
							onChange: (event) => setName(event.target.value),
						}}>
						<SheetColumns>
							<SheetMain className={s.left}>
								<label className={s.label}>{t(locale, 'Template')}</label>
								<Popup
									filled
									label={t(locale, 'Template')}
									header={{ title: t(locale, 'Template'), locale }}
									compactMenu
									menuWidth={300}
									icon={<Glyph name={botTemplate(template).glyph} size={13} />}
									value={template}
									options={botTemplates.map((item) => ({
										value: item.id,
										label: t(locale, item.name),
										icon: <Glyph name={item.glyph} size={13} />,
										description: t(locale, item.purpose),
										tail: botCount(locale, 'trigger', item.triggers.length),
									}))}
									onChange={chooseTemplate}
								/>
								<label className={s.label} htmlFor="new-bot-instructions">
									{t(locale, 'Instructions')}
								</label>
								<TextArea
									id="new-bot-instructions"
									layout="instructions"
									value={instructions}
									maxLength={botLimits.instructions}
									onChange={(event) => {
										setInstructions(event.target.value);
										setEdited(true);
									}}
								/>
								{triggers.length > 0 && (
									<>
										<span className={s.label}>
											{t(locale, 'Triggers')} ·{' '}
											{new Intl.NumberFormat(locale).format(triggers.length)}
										</span>
										{template === 'notionTriage' && (
											<NotionPicker locale={locale} value={database} change={setDatabase} />
										)}
										<div className={s.triggers} data-size="s">
											{triggers.map((trigger, index) => (
												<div
													key={trigger.name}
													className={s.trigger}
													data-new-bot-trigger={trigger.name}>
													<Glyph name={sourceGlyphs[trigger.source] ?? 'schedule'} size={14} />
													<span className={s.triggerCopy}>
														<span>
															{t(locale, trigger.name).replace(
																'{bot}',
																trimmed || t(locale, 'Bot name')
															)}
														</span>
														<small>{t(locale, trigger.line)}</small>
													</span>
													<Switch
														label={t(locale, trigger.name).replace(
															'{bot}',
															trimmed || t(locale, 'Bot name')
														)}
														checked={enabledTriggers.includes(index)}

														onChange={(on) =>
															setEnabledTriggers((ids) =>
																on ? [...ids, index] : ids.filter((i) => i !== index)
															)
														}
													/>
												</div>
											))}
										</div>
									</>
								)}
							</SheetMain>
							<SheetRail label={t(locale, 'Bot options')}>
								<SheetGroup>
									<SheetLabel>{t(locale, 'Icon')}</SheetLabel>
									<div className={s.icon} data-size="s">
										<ProjectIcon
											project={{ name: trimmed || '?', icon: icon ?? { kind: 'monogram', color } }}
											size={36}
										/>
										<span className={s.iconCopy}>
											{icon?.kind === 'lucide' && icon.by === 'agent' && (
												<small className={s.picked}>
													<Glyph name="generate" size={10} />
													{t(locale, 'Picked by the agent')}
												</small>
											)}
											<Button ref={iconButton} onClick={() => setPicker(true)}>
												{t(locale, 'Change…')}
											</Button>
										</span>
									</div>
								</SheetGroup>
								<SheetGroup>
									<SheetLabel>{t(locale, 'Projects')}</SheetLabel>
									<div className={s.chips} data-size="s">
										{!projects.length && <span className={s.note}>{t(locale, 'No projects')}</span>}
										{chosen.map((id) => {
											const index = projects.findIndex((project) => project.id === id),
												project = projects[index];
											return (
												<Chip
													key={id}
													tone="selected"
													aria-label={`${t(locale, 'Remove')} · ${project?.name ?? id}`}
													onClick={() => setChosen((list) => list.filter((item) => item !== id))}>
													<Glyph name="close" size={9} />
													{project?.name ?? id}
												</Chip>
											);
										})}
										{projects
											.filter((project) => !chosen.includes(project.id))
											.slice(0, 4)
											.map((project) => (
												<Chip
													key={project.id}
													onClick={() => setChosen((list) => [...list, project.id])}>
													<Glyph name="plus" size={9} />
													{project.name}
												</Chip>
											))}
									</div>
									{projects.length > 0 && (
										<Button
											ref={projectButton}
											variant="ghost"
											size="s"
											className={s.choose}
											onClick={() => setChoosing(true)}>
											{t(locale, 'Choose projects…')}
										</Button>
									)}
									<MenuPopover
										open={choosing}
										onClose={() => setChoosing(false)}
										anchor={projectButton}
										label={t(locale, 'Choose projects…')}
										locale={locale}>
										{projects.map((project, index) => (
											<MenuItem
												key={project.id}
												kind="check"
												keepOpen
												checked={chosen.includes(project.id)}
												icon={<ProjectIcon project={project} slot={index} size={14} />}
												onSelect={() =>
													setChosen((list) =>
														list.includes(project.id)
															? list.filter((item) => item !== project.id)
															: [...list, project.id]
													)
												}>
												{project.name}
											</MenuItem>
										))}
									</MenuPopover>
								</SheetGroup>
								<SheetGroup>
									<SheetLabel>{t(locale, 'Agent')}</SheetLabel>
									<div className={s.agent}>
										<BotAgentField filled locale={locale} value={agent} onChange={setAgent} />
									</div>
								</SheetGroup>
								<SheetGroup>
									<SheetLabel>{t(locale, 'Permissions')}</SheetLabel>
									<Popup
										filled
										label={t(locale, 'Permissions')}
										value={permissions}
										compactMenu
										menuWidth={280}
										options={(['read', 'tasks'] as const).map((value) => ({
											value,
											label: t(locale, permissionNames[value].name),
											description: t(locale, permissionNames[value].line),
										}))}
										onChange={(value) => setPermissions(value as BotPermissions)}
									/>
									<p className={s.note}>{t(locale, permissionNames[permissions].line)}</p>
								</SheetGroup>
								<SheetGroup>
									<SheetLabel>{t(locale, 'Slack')}</SheetLabel>
									<Segments
										fitLabels
										stretch
										label={t(locale, 'Slack')}
										value={slack}
										options={[
											{ value: 'brigadir', label: t(locale, 'Through Brigadir') },
											{ value: 'own', label: t(locale, 'Own Slack app') },
										]}
										onChange={(value) => setSlack(value as 'brigadir' | 'own')}
									/>
									<p className={s.note}>
										{trimmed
											? t(
													locale,
													slack === 'brigadir'
														? 'People reach {bot} by asking Brigadir in Slack.'
														: '{bot} gets its own Slack app: its first chat walks you through it.'
												).replace('{bot}', trimmed)
											: t(
													locale,
													slack === 'brigadir'
														? 'People reach the bot by asking Brigadir in Slack.'
														: 'The bot gets its own Slack app: its first chat walks you through it.'
												)}
									</p>
								</SheetGroup>
							</SheetRail>
						</SheetColumns>
					</SheetBody>
					<SheetFooter>
						<Button onClick={close} disabled={busy}>
							{t(locale, 'Cancel')}
						</Button>
						<Button appearance="primary" type="submit" disabled={!valid || busy}>
							{t(locale, 'Create bot')}
						</Button>
					</SheetFooter>
				</form>
				<IconPicker
					owner={owner}
					anchor={iconButton}
					open={picker}
					locale={locale}
					onClose={() => setPicker(false)}
				/>
				{replacing && (
					<ConfirmDialog
						title={t(locale, 'Replace your instructions?')}
						locale={locale}
						action={t(locale, 'Replace')}
						error={t(locale, 'Could not change the bot.')}
						cancel={() => setReplacing(null)}
						confirm={async () => {
							apply(replacing);
							setReplacing(null);
						}}>
						{t(locale, 'The {template} template has its own instructions.').replace(
							'{template}',
							t(locale, botTemplate(replacing).name)
						)}
					</ConfirmDialog>
				)}
			</Sheet>
		</PopupMarks.Provider>
	);
}
