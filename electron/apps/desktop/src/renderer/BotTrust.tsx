import { useState } from 'react';
import {
	actLeaves,
	botActs,
	botLeave,
	botLeaves,
	botLimitKinds,
	botPermissionLevels,
	brigadirBotId,
	dailyLimit,
	earnedAnswers,
	earnedTrust,
	editableTrigger,
	t,
	type Bot,
	type BotAct,
	type BotLeave,
	type BotLimitKind,
	type BotPatch,
	type BotPermissions,
	type BotView,
	type Locale,
	type MessageKey,
	type TriggerView,
} from '@brigadir/core';
import { SettingsOption, SettingsRow, SettingsSection } from './SettingsForm';
import { botName } from './bots-data';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { Button, Choice, Popup } from './ui/Controls';
import { toastError } from './ui/Toast';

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
export const actNames: Record<BotAct, MessageKey> = {
	hand: 'Hand to the coordinator',
	tasks: 'Start tasks',
	steer: 'Write to running tasks',
	posts: 'Post to Slack channels',
	dms: 'Send direct messages',
};
export const leaveNames: Record<BotLeave, MessageKey> = {
	never: 'Not allowed',
	ask: 'Asks first',
	auto: 'Without asking',
};
const limitNames: Record<BotLimitKind, MessageKey> = {
	tasks: 'Tasks a day',
	posts: 'Messages a day',
	hands: 'Handovers a day',
};
const limitChoices = [0, 5, 10, 20, 50, 100, 200];

const update = (id: string, patch: BotPatch) =>
	window.brigadir.botAction({ kind: 'update', id, patch });

/** spec/bots#earned-trust: one trigger stops asking; the bot's other triggers keep their own approval. */
export function StopAsking({
	locale,
	bot,
	trigger,
}: {
	locale: Locale;
	bot: Bot;
	trigger: TriggerView;
}) {
	const [confirming, setConfirming] = useState(false),
		{ action } = trigger;
	if (action.kind !== 'post') return null;
	const act = action.target === 'dm' ? 'dms' : 'posts';
	return (
		<>
			<Button onClick={() => setConfirming(true)}>{t(locale, 'Stop asking')}</Button>
			{confirming && (
				<ConfirmDialog
					title={t(locale, 'Post without asking?')}
					locale={locale}
					action={t(locale, 'Allow')}
					error={t(locale, 'Could not change the bot.')}
					cancel={() => setConfirming(false)}
					confirm={async () => {
						if (botLeave(bot, act) !== 'auto')
							await update(bot.id, { trust: { ...bot.trust, [act]: 'auto' } });
						await window.brigadir.botAction({
							kind: 'trigger',
							id: bot.id,
							op: 'save',
							value: { ...editableTrigger(trigger), action: { ...action, approval: 'post' } },
						});
						setConfirming(false);
					}}>
					{t(
						locale,
						'“{trigger}” will send its messages at once. Triggers set to ask keep asking, and the daily limit still applies.'
					).replace('{trigger}', trigger.name)}
				</ConfirmDialog>
			)}
		</>
	);
}

/** spec/bots#trust: the tab — the level, a leave for each action, what triggers earned, the day's limits. */
export function BotTrust({ locale, view }: { locale: Locale; view: BotView }) {
	const { bot } = view,
		brigadir = bot.id === brigadirBotId,
		[widen, setWiden] = useState<{ patch: BotPatch; text: string } | null>(null);
	const save = (patch: BotPatch) =>
		void update(bot.id, patch).catch(() => toastError(t(locale, 'Could not change the bot.')));
	const own = Object.keys(bot.trust ?? {}).length > 0;
	const level = (value: BotPermissions) => {
		if (value === bot.permissions && !own) return;
		const next = { permissions: value, trust: {} };
		const wider = botActs.some(
			(act) => botLeaves.indexOf(botLeave(next, act)) > botLeaves.indexOf(botLeave(bot, act))
		);
		if (wider)
			setWiden({
				patch: { permissions: value },
				text: `${t(locale, permissionNames[value].name)}: ${t(locale, permissionNames[value].line)}`,
			});
		else save({ permissions: value });
	};
	const leave = (act: BotAct, value: BotLeave) => {
		const before = botLeave(bot, act);
		if (value === before) return;
		const patch = { trust: { ...bot.trust, [act]: value } };
		if (botLeaves.indexOf(value) > botLeaves.indexOf(before))
			setWiden({ patch, text: `${t(locale, actNames[act])}: ${t(locale, leaveNames[value])}` });
		else save(patch);
	};
	const earned = (view.triggers ?? []).filter(earnedTrust);
	return (
		<>
			{!brigadir && (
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
								checked={!own && bot.permissions === value}
								onChange={() => level(value)}
							/>
						</SettingsOption>
					))}
				</SettingsSection>
			)}
			<SettingsSection
				title={t(locale, 'Each action')}
				footnote={t(
					locale,
					brigadir
						? 'For Brigadir’s triggers. What you ask for in a chat follows Settings.'
						: 'A trigger that asks keeps asking.'
				)}>
				{botActs
					.filter((act) => !brigadir || (act !== 'steer' && act !== 'hand'))
					.map((act) => (
						<SettingsRow
							key={act}
							label={t(locale, actNames[act])}
							hint={act === 'hand' ? t(locale, 'Cases outside the bot’s role') : undefined}>
							<Popup
								header={{ title: t(locale, actNames[act]), locale }}
								label={t(locale, actNames[act])}
								value={botLeave(bot, act)}
								options={actLeaves(act).map((value) => ({
									value,
									label: t(locale, leaveNames[value]),
								}))}
								onChange={(value) => leave(act, value as BotLeave)}
							/>
						</SettingsRow>
					))}
			</SettingsSection>
			{earned.length > 0 && (
				<SettingsSection title={t(locale, 'Earned trust')}>
					{earned.map((trigger) => (
						<SettingsRow
							key={trigger.id}
							size="m"
							label={trigger.name}
							hint={t(locale, 'You sent the last {n} messages without changes.').replace(
								'{n}',
								earnedAnswers.toLocaleString(locale)
							)}>
							<StopAsking locale={locale} bot={bot} trigger={trigger} />
						</SettingsRow>
					))}
				</SettingsSection>
			)}
			<SettingsSection
				title={t(locale, 'Daily limits')}
				footnote={t(
					locale,
					'After the limit triggers ask first. Three failures in a row pause a trigger.'
				)}>
				{botLimitKinds
					.filter((kind) => !brigadir || kind !== 'hands')
					.map((kind) => {
						const limit = dailyLimit(bot, kind),
							choices =
								limit === null || limitChoices.includes(limit)
									? limitChoices
									: [limit, ...limitChoices];
						return (
							<SettingsRow
								key={kind}
								size="m"
								label={t(locale, limitNames[kind])}
								hint={t(
									locale,
									kind === 'hands' ? 'Handed over today: {n}' : 'Without asking today: {n}'
								).replace('{n}', (view.today?.[kind] ?? 0).toLocaleString(locale))}>
								<Popup
									header={{ title: t(locale, limitNames[kind]), locale }}
									label={t(locale, limitNames[kind])}
									value={String(limit)}
									options={[
										...choices.map((n) => ({ value: String(n), label: n.toLocaleString(locale) })),
										{ value: 'null', label: t(locale, 'No limit') },
									]}
									onChange={(value) =>
										save({
											limits: { ...bot.limits, [kind]: value === 'null' ? null : Number(value) },
										})
									}
								/>
							</SettingsRow>
						);
					})}
			</SettingsSection>
			{widen && (
				<ConfirmDialog
					title={t(locale, 'Let {bot} do more?').replace('{bot}', botName(bot, locale))}
					locale={locale}
					action={t(locale, 'Allow')}
					error={t(locale, 'Could not change the bot.')}
					cancel={() => setWiden(null)}
					confirm={async () => {
						await update(bot.id, widen.patch);
						setWiden(null);
					}}>
					{widen.text}
				</ConfirmDialog>
			)}
		</>
	);
}
