import { useState } from 'react';
import { t, type BotCase, type BotsState, type Locale, type Project } from '@brigadir/core';
import { caseGroupLabels, caseProject, caseReason, type CaseGroups } from './bot-cases';
import { botName } from './bots-data';
import { BotIcon } from './ui/ProjectIcon';
import { QueueGroup } from './ui/QueueGroup';
import { QueueRow } from './ui/QueueRow';
import app from './App.module.css';

/** spec/bots#cases: the cases of every bot by whose turn they are, the finished ones folded. */
export function SidebarCases({
	locale,
	bots,
	groups,
	projects,
	needle,
	selected,
	open,
}: {
	locale: Locale;
	bots: BotsState['bots'];
	groups: CaseGroups;
	projects: readonly Project[];
	needle: string;
	selected: string | null;
	open(item: BotCase): void;
}) {
	const [done, showDone] = useState(false),
		now = Date.now();
	const shown = needle
		? groups.flatMap(({ group, cases }) => {
				const hits = cases.filter((item) =>
					[item.title, botName(item.view.bot, locale), caseProject(item, projects)].some((text) =>
						text.toLowerCase().includes(needle)
					)
				);
				return hits.length ? [{ group, cases: hits }] : [];
			})
		: groups;
	if (needle && !shown.length) return <p className={app.muted}>{t(locale, 'No matches')}</p>;
	return (
		<>
			{!needle && !groups.some(({ group }) => group === 'needs') && (
				<QueueGroup group="needs" label={t(locale, 'Needs you')} count={0} locale={locale} />
			)}
			{shown.map(({ group, cases }) => {
				const folds = group === 'done' && !needle;
				return (
					<QueueGroup
						key={group}
						group={group}
						label={t(locale, caseGroupLabels[group])}
						count={cases.length}
						locale={locale}
						open={!folds || done}
						toggle={folds ? () => showDone(!done) : undefined}>
						{cases.map((item) => {
							const why = caseReason(locale, item),
								finished = group === 'done';
							return (
								<QueueRow
									key={item.id}
									data-bot-case={item.id}
									mark={<BotIcon bot={item.view.bot} slot={bots.indexOf(item.view)} size={20} />}
									title={item.title}
									why={finished ? undefined : why}
									meta={[
										finished && why.text,
										botName(item.view.bot, locale),
										caseProject(item, projects),
									]
										.filter(Boolean)
										.join(' · ')}
									at={item.at}
									now={now}
									locale={locale}
									done={finished}
									selected={item.id === selected}
									open={() => open(item)}
								/>
							);
						})}
					</QueueGroup>
				);
			})}
		</>
	);
}
