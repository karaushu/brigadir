import { useState, type ReactNode } from 'react';
import {
	brigadirSecretGuides,
	brigadirSecretPage,
	brigadirSecretScopes,
	t,
	type BrigadirCard,
	type BrigadirStep,
	type BrigadirSecretKind,
	type Locale,
} from '@brigadir/core';
import { ChatCard } from './ChatCard';
import { Glyph } from './Glyph';
import { Button } from './Controls';
import { TextInput } from './Input';
import { WebLink } from './WebLink';
import s from './SetupCards.module.css';

export function SetupSteps({
	locale,
	steps,
	title,
	glyph,
	actions,
	note,
}: {
	locale: Locale;
	steps: BrigadirStep[];
	title: string;
	glyph: 'slack' | 'remote';
	actions?: ReactNode;
	note?: ReactNode;
}) {
	const done = steps.filter((step) => step.done).length,
		current = steps.findIndex((step) => !step.done);
	return (
		<ChatCard
			className={s.card}
			plainGlyph
			glyph={glyph}
			title={title}
			actions={actions}
			note={note}
			noteWraps
			aside={
				current < 0
					? t(locale, 'Done')
					: t(locale, '{n} of {total}')
							.replace('{n}', String(done))
							.replace('{total}', String(steps.length))
			}
			data-brigadir-card="steps">
			<ol className={s.steps}>
				{steps.map((step, index) => (
					<li
						key={step.name}
						data-state={step.done ? 'done' : index === current ? 'current' : 'waiting'}>
						<span className={s.dot}>{step.done ? <Glyph name="tick" size={11} /> : index + 1}</span>
						<span>
							<b>{step.name}</b>
							<small>{step.detail}</small>
						</span>
					</li>
				))}
			</ol>
		</ChatCard>
	);
}
/**
 * spec/settings-modules-and-onboarding#secret-guide: what the token is and how to get it, so the card explains itself whatever the agent
 * wrote. The first step links the app's page (or the list of the person's apps while the app's id is unknown).
 */
function SecretGuide({
	kind,
	page,
	locale,
	clipboard,
}: {
	kind: BrigadirSecretKind;
	page: string | undefined;
	clipboard: boolean;
	locale: Locale;
}) {
	const guide = brigadirSecretGuides[kind];
	const href = page ?? brigadirSecretPage(kind, null);
	const known = href !== brigadirSecretPage(kind, null);
	const [before, after = ''] = t(
		locale,
		known ? 'Open {page} in your Slack app.' : 'Open {page} in your Slack app: pick the app first.'
	).split('{page}');
	return (
		<div className={s.guide} data-secret-guide>
			<p>{t(locale, guide.what)}</p>
			<ol>
				<li>
					{before}
					<WebLink href={href} data-secret-page>
						{guide.pageName}
					</WebLink>
					{after}
				</li>
				{guide.steps.map((step) => (
					<li key={step}>
						{t(
							locale,
							clipboard && step === guide.steps.at(-1)
								? kind === 'slackBotToken'
									? 'Copy the Bot User OAuth Token (xoxb-…).'
									: 'Copy the app-level token (xapp-…).'
								: step
						).replace('{scopes}', brigadirSecretScopes(kind))}
					</li>
				))}
			</ol>
		</div>
	);
}

export function SealedSecret({ locale, label }: { locale: Locale; label?: string }) {
	return (
		<div className={s.sealed}>
			<Glyph name="agent-key" size={13} />
			{label && label + ' · '}
			{t(locale, 'Token in Keychain')}
		</div>
	);
}

/** The secret field: the value goes from here to main and the key store; the log keeps only the check's result. */
export function SecretCard({
	card,
	locale,
	onAnswer,
	paste,
}: {
	paste?: ReactNode;
	card: Extract<BrigadirCard, { type: 'secret' }>;
	locale: Locale;
	onAnswer(card: string, action: 'secret' | 'close', value?: string | null): void;
}) {
	const [value, setValue] = useState('');
	const label = t(
		locale,
		card.kind === 'slackBotToken'
			? 'Bot token (field)'
			: card.kind === 'slackUserToken'
				? 'User token (field)'
				: 'App-level token (field)'
	);
	const open = card.state === 'waiting' || card.state === 'error' || card.state === 'scopes';
	const result =
		card.state === 'checking' ? (
			<span className={s.result}>
				{t(locale, paste ? 'Checking the token…' : 'Checking with Slack…')}
			</span>
		) : card.state === 'connected' ? (
			<span className={s.result} data-tone="green">
				{t(locale, 'Connected as {who}').replace('{who}', card.result ?? '')}
			</span>
		) : card.state === 'scopes' ? (
			<span className={s.result} data-tone="amber">
				{card.result} · {t(locale, 'Add them in OAuth & Permissions, then Reinstall to Workspace.')}
			</span>
		) : card.state === 'error' ? (
			<span className={s.result} data-tone="red">
				{card.result}
			</span>
		) : card.state === 'closed' ? (
			<span className={s.result}>{t(locale, 'Cancelled')}</span>
		) : (
			<span className={s.result}>{t(locale, 'Goes to the Keychain, not to the agent.')}</span>
		);
	return (
		<ChatCard
			className={s.card}
			plainGlyph
			glyph="agent-key"
			title={label}
			aside={t(locale, 'Secret')}
			waiting={card.state === 'waiting'}
			data-brigadir-card="secret">
			{(card.state === 'waiting' || card.state === 'error') && (
				<SecretGuide kind={card.kind} page={card.page} locale={locale} clipboard={!!paste} />
			)}
			{open && paste ? (
				paste
			) : open ? (
				<form
					className={s.secret}
					data-size="m"
					onSubmit={(event) => {
						event.preventDefault();
						if (!value.trim()) return;
						onAnswer(card.id, 'secret', value.trim());
						setValue('');
					}}>
					<TextInput
						type="password"
						autoComplete="off"
						spellCheck={false}
						placeholder={
							card.kind === 'slackBotToken'
								? 'xoxb-…'
								: card.kind === 'slackUserToken'
									? 'xoxp-…'
									: 'xapp-…'
						}
						value={value}
						aria-label={label}
						onChange={(event) => setValue(event.currentTarget.value)}
					/>
					<Button appearance="primary" type="submit" disabled={!value.trim()}>
						{t(locale, 'Connect')}
					</Button>
					<Button onClick={() => onAnswer(card.id, 'close')}>{t(locale, 'Cancel')}</Button>
				</form>
			) : card.state === 'connected' ? (
				<SealedSecret locale={locale} />
			) : null}
			{result}
			{card.state === 'scopes' && card.link && (
				<WebLink href={card.link}>OAuth & Permissions</WebLink>
			)}
		</ChatCard>
	);
}
