import { useState } from 'react';
import {
	brigadirSecretPage,
	isSlackMemberId,
	t,
	type Bot,
	type BotSlackAction,
	type BotSlackIssue,
	type BotSlackView,
	type Locale,
	type MessageKey,
} from '@brigadir/core';
import { SetupSteps, SecretCard, SealedSecret } from './ui/SetupCards';
import { ChatCard } from './ui/ChatCard';
import { Button } from './ui/Controls';
import { TextInput } from './ui/Input';
import { toastError } from './ui/Toast';
import s from './BrigadirChat.module.css';

const errors: Record<BotSlackIssue, MessageKey> = {
	refused: 'Slack refused the token.',
	permissions: 'The app needs additional permissions.',
	app: 'This token belongs to another Slack app.',
	workspace: 'This token belongs to another workspace.',
	unreachable: 'Slack is unreachable.',
	duplicate: 'This Slack app is connected to {bot}.',
	member: 'Slack could not verify this member ID.',
	failed: 'Could not change the bot.',
};
const labels: MessageKey[] = [
	'Create the Slack app',
	'Install it in your workspace',
	'Connect the bot token',
	'Connect the app-level token',
	'Verify your Slack account',
];

// spec/bots#own-slack-app: only progress and public identity are projected into chat.
export function BotSlackSetup({
	bot,
	view,
	locale,
	onSettings,
}: {
	bot: Bot;
	view: BotSlackView;
	locale: Locale;
	onSettings(): void;
}) {
	const { slack } = bot;
	const [member, setMember] = useState('');
	const [sending, setSending] = useState(false);
	const [sent, setSent] = useState(false);
	const step = view.replace ?? slack.step ?? 'create';
	const active = view.enabled && !bot.paused;
	const error = view.issue
		? t(locale, errors[view.issue]).replace('{bot}', view.conflict ?? '')
		: view.replace
			? t(locale, 'Slack refused the token.')
			: null;
	const busy = !!view.checking;
	type SetupAction = Exclude<BotSlackAction['action'], 'add' | 'remove'>;
	const act = async (action: SetupAction) => {
		const input = { kind: 'slack' as const, id: bot.id };
		try {
			const ok = await window.brigadir.botAction(
				action === 'member' ? { ...input, action, member: member.trim() } : { ...input, action }
			);
			if (ok && action === 'test') {
				setSending(false);
				setSent(true);
			}
		} catch {
			toastError(t(locale, 'Could not change the bot.'));
		}
	};
	const button = (label: MessageKey, action: SetupAction, primary = false) => (
		<Button
			appearance={primary ? 'primary' : 'neutral'}
			disabled={busy || (!active && action === 'create')}
			onClick={() => void act(action)}>
			{t(locale, label)}
		</Button>
	);
	const moduleButton = !view.enabled ? (
		<Button onClick={onSettings}>{t(locale, 'Open Slack settings')}</Button>
	) : null;
	const title = t(locale, 'Slack app for {bot}').replace('{bot}', bot.name);
	if (slack.deferred)
		return (
			<ChatCard
				className={s.card}
				glyph="slack"
				title={t(locale, 'Slack setup unfinished')}
				actions={<span data-size="m">{button('Continue setup', 'continue', true)}</span>}>
				{title}
			</ChatCard>
		);
	if (step === 'done')
		return (
			<ChatCard
				className={s.card}
				glyph="tick"
				title={t(locale, 'Slack connected')}
				hint={`@${slack.handle} · ${slack.team}`}
				actions={
					<div className={s.setupActions} data-size="m">
						{moduleButton}
						{active &&
							(sending ? (
								<>
									<Button onClick={() => setSending(false)}>{t(locale, 'Cancel')}</Button>
									{button('Send', 'test', true)}
								</>
							) : (
								<>
									{button('Open in Slack', 'open')}
									{view.state === 'Offline' && button('Retry now', 'retry')}
									<Button
										disabled={busy}
										onClick={() => {
											setSending(true);
											setSent(false);
										}}>
										{t(locale, 'Send test message…')}
									</Button>
								</>
							))}
					</div>
				}>
				<span role="status">
					{error ??
						(sending
							? t(locale, 'Send a test message to {member}?').replace(
									'{member}',
									slack.memberId ?? ''
								)
							: sent
								? t(locale, 'Test message sent.')
								: t(
										locale,
										view.state === 'Listening'
											? 'Listening for mentions'
											: active && view.state === 'Offline'
												? 'Slack is unreachable.'
												: view.state
									))}
				</span>
				<SealedSecret locale={locale} label={t(locale, 'Bot token (field)')} />
				<SealedSecret locale={locale} label={t(locale, 'App-level token (field)')} />
			</ChatCard>
		);
	const token = step === 'bot' || step === 'app';
	const kind = step === 'app' ? 'slackAppToken' : 'slackBotToken';
	const count = { create: 0, install: 1, approval: 1, bot: 2, app: 3, member: 4 }[step];
	const details = [
		'',
		t(locale, 'In OAuth & Permissions, choose Install to Workspace, then Allow.'),
		slack.handle ? `@${slack.handle} · ${slack.team}` : 'xoxb-…',
		'xapp-…',
		slack.memberId ?? t(locale, 'Profile ▸ ⋯ ▸ Copy member ID'),
	];
	return (
		<div className={s.setup}>
			<SetupSteps
				title={title}
				locale={locale}
				glyph="slack"
				steps={labels.map((key, i) => ({
					name: t(locale, key),
					detail: details[i] ?? '',
					done: i < count || (i === 4 && !!slack.memberId),
				}))}
				note={
					!active
						? t(locale, bot.paused ? 'Paused' : 'Slack is off.')
						: step === 'approval'
							? t(locale, 'Waiting for workspace approval')
							: !token
								? error
								: null
				}
				actions={
					<div data-size="m" className={s.setupActions}>
						{button('Set up later', 'later')}
						{moduleButton}
						{(active || step === 'create') &&
							(step === 'create' ? (
								button('Create in Slack', 'create', true)
							) : step === 'install' ? (
								<>
									{button('Waiting for workspace approval', 'approval')}
									{button('Installed', 'installed', true)}
								</>
							) : step === 'approval' ? (
								button('Check again', 'check', true)
							) : null)}
					</div>
				}
			/>
			{active && token && (
				<SecretCard
					key={kind}
					locale={locale}
					card={{
						id: step,
						type: 'secret',
						kind,
						page: brigadirSecretPage(kind, slack.appId),
						state: busy ? 'checking' : error ? 'error' : 'waiting',
						...(error ? { result: error } : {}),
					}}
					onAnswer={() => {}}
					paste={
						<div data-size="m" className={s.setupActions}>
							{view.issue === 'permissions' && button('Open in Slack', 'open')}
							{button(
								view.issue === 'unreachable'
									? 'Retry now'
									: error
										? 'Replace token…'
										: 'Paste and connect',
								step,
								true
							)}
						</div>
					}
				/>
			)}
			{active && step === 'member' && (
				<form
					className={s.setupActions}
					data-size="m"
					onSubmit={(event) => {
						event.preventDefault();
						if (isSlackMemberId(member.trim())) void act('member');
					}}>
					<TextInput
						autoComplete="off"
						spellCheck={false}
						aria-label={t(locale, 'Your member ID')}
						placeholder={t(locale, 'Your member ID')}
						value={member}
						maxLength={40}
						onChange={(event) => setMember(event.currentTarget.value)}
					/>
					<Button
						type="submit"
						appearance="primary"
						disabled={busy || !isSlackMemberId(member.trim())}>
						{t(locale, view.issue === 'unreachable' ? 'Retry now' : 'Verify account')}
					</Button>
				</form>
			)}
		</div>
	);
}
