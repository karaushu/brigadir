import type { ReactNode } from 'react';
import {
	formatTime,
	matterAskTitle,
	matterOutcomeText,
	matterWaits,
	t,
	type Locale,
	type Matter,
	type Project,
	type TaskKey,
} from '@brigadir/core';
import { MatterBot, openMatter } from './MatterCard';
import { useWorkspace } from './store';
import { Button } from './ui/Controls';
import { Glyph } from './ui/Glyph';
import { TextLink } from './ui/TextLink';
import s from './BotCase.module.css';

const coordinatorOf = (locale: Locale, { card }: Matter, projects: readonly Project[]) => {
	const name = projects.find((project) => project.id === card.scope)?.name;
	return name
		? t(locale, 'Coordinator of {project}').replace('{project}', () => name)
		: t(locale, 'Coordinator of all projects');
};
/** spec/bots#case-page: the head's buttons of a case handed to a coordinator. */
export function MatterCaseTools({ matter, locale }: { matter: Matter; locale: Locale }) {
	const { card } = matter;
	return (
		<>
			<Button
				onClick={() =>
					useWorkspace.getState().openCoordinator(card.scope, {
						draft: `${t(locale, 'About the case «{title}» from {bot}:')
							.replace('{title}', () => card.title)
							.replace('{bot}', () => card.name)} `,
					})
				}>
				{t(locale, 'Not right (case)')}
			</Button>
			<Button appearance="primary" onClick={() => openMatter(matter)}>
				{t(locale, 'Open in the coordinator')}
			</Button>
		</>
	);
}
/** What the bot handed over and what happened next: facts of the card, in the order they came. */
export function MatterCase({ matter, locale }: { matter: Matter; locale: Locale }) {
	const { card } = matter,
		l = (key: Parameters<typeof t>[1]) => t(locale, key),
		last: [ReactNode, ReactNode] = card.outcome
			? [
					card.answered ? l('You answered') : matterOutcomeText(locale, card),
					[
						card.answered && matterOutcomeText(locale, card),
						card.note,
						formatTime(card.decided ?? card.at),
					]
						.filter(Boolean)
						.join(' · '),
				]
			: card.ask
				? [
						l('The coordinator asks you'),
						[matterAskTitle(locale, card.ask), card.note].filter(Boolean).join(' '),
					]
				: [matterWaits(locale, card), null];
	return (
		<>
			<section>
				<div className={s.title} data-size="s">
					<h2>{l('What the bot handed over')}</h2>
				</div>
				<p className={s.text}>{card.text}</p>
			</section>
			<section>
				<div className={s.title}>
					<h2>{l('What happened next')}</h2>
				</div>
				<ol className={s.steps}>
					<li>
						<b>{l('Handed over to the coordinator')}</b>
						<small>
							{[card.why, card.source, formatTime(card.at)].filter(Boolean).join(' · ')}
							{card.link && (
								<>
									{' · '}
									<TextLink onClick={() => void window.brigadir.openWebLink(card.link!)}>
										{card.link.replace(/^https:\/\//, '')}
									</TextLink>
								</>
							)}
						</small>
					</li>
					{card.also?.map((item) => (
						<li key={item.bot}>
							<b>
								{l('The same from {bot}, {time}')
									.replace('{bot}', () => item.name)
									.replace('{time}', formatTime(item.at))}
							</b>
							<small>{item.text}</small>
						</li>
					))}
					<li>
						<b>{last[0]}</b>
						{last[1] && <small>{last[1]}</small>}
					</li>
				</ol>
			</section>
		</>
	);
}
/** At the side: whose coordinator has it, and who else handed it over. */
export function MatterCaseSide({
	matter,
	projects,
	locale,
	onOpenTask,
}: {
	matter: Matter;
	projects: readonly Project[];
	locale: Locale;
	onOpenTask(task: TaskKey): void;
}) {
	const { outcome, also, chat, bot } = matter.card;
	return (
		<>
			<div className={s.card}>
				<h3>{t(locale, 'Where to')}</h3>
				<p className={s.who}>
					<Glyph name="helmet" size={16} />
					{coordinatorOf(locale, matter, projects)}
				</p>
			</div>
			{!!also?.length && (
				<div className={s.card}>
					<h3>{t(locale, 'Also handed over by')}</h3>
					{also.map((item) => (
						<p key={item.bot} className={s.who}>
							<MatterBot bot={item.bot} name={item.name} size={16} />
							{item.name}, {formatTime(item.at)}
						</p>
					))}
				</div>
			)}
			<div className={s.links} data-size="s">
				{outcome && 'task' in outcome && (
					<Button onClick={() => onOpenTask(outcome.task)}>{t(locale, 'Open task')}</Button>
				)}
				<Button onClick={() => useWorkspace.getState().openBot(bot, chat)}>
					{t(locale, 'Open chat')}
				</Button>
			</div>
		</>
	);
}
