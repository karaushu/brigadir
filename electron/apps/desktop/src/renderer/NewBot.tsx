import { useEffect, useRef, useState } from 'react';
import {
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
import { Button, Popup, PopupMarks, Segments, Switch } from './ui/Controls';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { Glyph, type GlyphName } from './ui/Glyph';
import { TextArea, TextInput } from './ui/Input';
import { MenuItem, MenuPopover } from './ui/Popover';
import { PopupClose } from './ui/PopupClose';
import { ProjectIcon } from './ui/ProjectIcon';
import { toastError } from './ui/Toast';
import { BotAgentField } from './BotAgentField';
import { permissionNames } from './BotPanel';
import { IconPicker, type IconOwner } from './ProjectIconPicker';
import styles from './NewTask.module.css';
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
	const valid = botNameValid(trimmed) && !botNameTaken(trimmed, bots);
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
		generate: async () => 'off',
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
				await window.brigadir.botAction({ kind: 'iconImage', id: bot.id, png }).catch(() => {});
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
			<dialog
				ref={dialog}
				className={styles.sheet}
				aria-label={t(locale, 'New bot')}
				data-new-bot
				onCancel={(event) => {
					event.preventDefault();
					close();
				}}>
				<form
					onSubmit={(event) => {
						event.preventDefault();
						void submit();
					}}>
					<fieldset disabled={busy} className={styles.body}>
						<header className={styles.heading} data-size="l">
							<TextInput
								size="l"
								autoFocus
								className={styles.name}
								aria-label={t(locale, 'Bot name')}
								placeholder={t(locale, 'Bot name')}
								maxLength={botLimits.name}
								value={name}
								onChange={(event) => setName(event.target.value)}
							/>
							<PopupClose locale={locale} close={close} />
						</header>
						<div className={styles.columns}>
							<div className={`${styles.left} ${s.left}`}>
								<label className={s.label}>{t(locale, 'Template')}</label>
								<Popup
									filled
									size="m"
									label={t(locale, 'Template')}
									header={{ title: t(locale, 'Template'), locale }}
									menuWidth={360}
									icon={<Glyph name={botTemplate(template).glyph} size={13} />}
									value={template}
									options={botTemplates.map((item) => ({
										value: item.id,
										label: t(locale, item.name),
										icon: <Glyph name={item.glyph} size={13} />,
										description: t(locale, item.purpose),
										...(item.triggers.length
											? { tail: new Intl.NumberFormat(locale).format(item.triggers.length) }
											: {}),
									}))}
									onChange={chooseTemplate}
								/>
								<label className={s.label} htmlFor="new-bot-instructions">
									{t(locale, 'Instructions')}
								</label>
								<TextArea
									id="new-bot-instructions"
									className={s.instructions}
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
										<div className={s.triggers} data-size="s">
											{triggers.map((trigger) => (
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
														label={t(locale, trigger.name)}
														checked={false}
														disabled
														onChange={() => {}}
													/>
												</div>
											))}
										</div>
									</>
								)}
							</div>
							<aside className={styles.rail} aria-label={t(locale, 'Bot options')} data-size="m">
								<div className={styles.group}>
									<span className={styles.railLabel}>{t(locale, 'Icon')}</span>
									<div className={s.icon}>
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
											<Button ref={iconButton} size="s" onClick={() => setPicker(true)}>
												{t(locale, 'Change…')}
											</Button>
										</span>
									</div>
								</div>
								<div className={styles.group}>
									<span className={styles.railLabel}>{t(locale, 'Projects')}</span>
									<div className={s.chips}>
										{chosen.map((id) => {
											const index = projects.findIndex((project) => project.id === id),
												project = projects[index];
											return (
												<button
													key={id}
													type="button"
													className={s.chip}
													data-on
													aria-label={`${t(locale, 'Remove')} · ${project?.name ?? id}`}
													onClick={() => setChosen((list) => list.filter((item) => item !== id))}>
													<Glyph name="close" size={9} />
													{project?.name ?? id}
												</button>
											);
										})}
										{projects
											.filter((project) => !chosen.includes(project.id))
											.slice(0, 4)
											.map((project) => (
												<button
													key={project.id}
													type="button"
													className={s.chip}
													onClick={() => setChosen((list) => [...list, project.id])}>
													<Glyph name="plus" size={9} />
													{project.name}
												</button>
											))}
									</div>
									{projects.length > 4 && (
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
								</div>
								<div className={styles.group}>
									<span className={styles.railLabel}>{t(locale, 'Agent')}</span>
									<div className={s.agent}>
										<BotAgentField locale={locale} value={agent} onChange={setAgent} />
									</div>
								</div>
								<div className={styles.group}>
									<span className={styles.railLabel}>{t(locale, 'Permissions')}</span>
									<Popup
										filled
										label={t(locale, 'Permissions')}
										value={permissions}
										menuWidth={280}
										options={(['read', 'tasks'] as const).map((value) => ({
											value,
											label: t(locale, permissionNames[value].name),
											description: t(locale, permissionNames[value].line),
										}))}
										onChange={(value) => setPermissions(value as BotPermissions)}
									/>
									<p className={s.note}>{t(locale, permissionNames[permissions].line)}</p>
								</div>
								<div className={styles.group}>
									<span className={styles.railLabel}>{t(locale, 'Slack app')}</span>
									<Segments
										stretch
										label={t(locale, 'Slack app')}
										value={slack}
										options={[
											{ value: 'brigadir', label: t(locale, 'Through Brigadir') },
											{ value: 'own', label: t(locale, 'Own Slack app') },
										]}
										onChange={(value) => setSlack(value as 'brigadir' | 'own')}
									/>
									<p className={s.note}>
										{t(
											locale,
											slack === 'brigadir'
												? 'People reach {bot} by asking Brigadir in Slack.'
												: '{bot} gets its own Slack app: its first chat walks you through it.'
										).replace('{bot}', trimmed || t(locale, 'Bot name'))}
									</p>
								</div>
							</aside>
						</div>
					</fieldset>
					<footer className={styles.footer} data-size="m">
						<Button onClick={close} disabled={busy}>
							{t(locale, 'Cancel')}
						</Button>
						<Button appearance="primary" type="submit" disabled={!valid || busy}>
							{t(locale, 'Create bot')}
						</Button>
					</footer>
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
			</dialog>
		</PopupMarks.Provider>
	);
}
