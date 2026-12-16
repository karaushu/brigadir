import { useEffect, useState } from 'react';
import {
	reviewerSettings,
	tokenBudgetChoices,
	reviewerCount,
	crewLabel,
	formatTokenCount,
	prCommentsAnswer,
	defaultAutonomySettings,
	t,
	type BotView,
	type Locale,
	type MessageKey,
	type Project,
	type ReviewerSettings as Settings,
} from '@brigadir/core';
import { Button, Switch, Segments, Popup, Choice, Stepper } from './ui/Controls';
import { TextInput } from './ui/Input';
import { SettingsOption, SettingsRow, SettingsSection } from './SettingsForm';
import { openReviewNotes } from './ReviewLaunch';
import { reviewerCrews } from './review-crews';
import { useWorkspace } from './store';

export function ReviewerSettings({
	view,
	locale,
	projects,
	save,
	autonomy,
}: {
	view: BotView;
	locale: Locale;
	projects: readonly Project[];
	save(s: Settings, confirm?: string): void;
	autonomy(): void;
}) {
	const s = reviewerSettings(view.bot),
		l = (k: MessageKey) => t(locale, k);
	const global = useWorkspace((state) => state.appearance.autonomy);
	const restricted = prCommentsAnswer({ ...defaultAutonomySettings, ...global }) !== 'agent';
	const [crews, setCrews] = useState<ReturnType<typeof reviewerCrews>>([]);
	useEffect(() => {
		let active = true;
		void window.brigadir.readTemplates().then(
			(x) => {
				if (active) setCrews(reviewerCrews(x));
			},
			() => {}
		);
		return () => {
			active = false;
		};
	}, []);
	const update = (patch: Partial<Settings>, confirm?: string) => save({ ...s, ...patch }, confirm);
	const toggle = (key: keyof Settings, name: MessageKey, hint?: MessageKey, disabled = false) => (
		<SettingsRow label={l(name)} hint={hint && l(hint)}>
			<Switch
				label={l(name)}
				checked={!!s[key]}
				disabled={disabled}
				onChange={(value) => update({ [key]: value })}
			/>
		</SettingsRow>
	);
	const options = (items: [string, MessageKey][]) =>
		items.map(([value, name]) => ({ value, label: l(name) }));
	const limit = (key: 'concurrent' | 'rounds', label: MessageKey) => (
		<SettingsRow label={l(label)}>
			<Stepper
				label={l(label)}
				value={s[key]}
				onChange={(n) => update({ [key]: n })}
				increaseLabel={l('Increase')}
				decreaseLabel={l('Decrease')}
			/>
		</SettingsRow>
	);
	const choice = (
		name: MessageKey,
		detail: MessageKey | undefined,
		checked: boolean,
		group: string,
		change: () => void,
		disabled = false
	) => (
		<SettingsOption title={l(name)} detail={detail ? l(detail) : ''}>
			<Choice
				type="radio"
				name={group + view.bot.id}
				label={l(name)}
				checked={checked}
				disabled={disabled}
				onChange={change}
			/>
		</SettingsOption>
	);
	const viewer = view.githubViewer;
	const account = l('Post as @{login} on GitHub').replace('{login}', viewer ?? '');
	const slackOff = !view.slackReady || view.bot.permissions !== 'post';
	const [team, user, member] = s.verified.split('/');
	const workspace = view.slackAccount?.split('/')[0];
	return (
		<>
			<SettingsSection title={l('Pull requests')}>
				{toggle('waiting', 'Waiting for you', 'Review requested from you')}
				{toggle('fromTasks', 'From Brigadir tasks')}
				{toggle('other', 'Other pull requests')}
				<SettingsRow label={l('Authors')}>
					<Popup
						header={{ title: l('Authors'), locale }}
						label={l('Authors')}
						value={s.authorMode}
						onChange={(authorMode) => update({ authorMode })}
						options={options([
							['everyone', 'Everyone'],
							['only', 'Only these people'],
							['except', 'Everyone except'],
						])}
					/>
				</SettingsRow>
				{s.authorMode !== 'everyone' && (
					<SettingsRow label={l('GitHub')}>
						<TextInput
							key={s.authors}
							aria-label={l('Authors')}
							defaultValue={s.authors}
							maxLength={512}
							onBlur={(e) => update({ authors: e.target.value })}
						/>
					</SettingsRow>
				)}
				{toggle('includeBots', 'Include bots')}
			</SettingsSection>
			<SettingsSection title={l('Review')}>
				<SettingsRow label={l('Where')}>
					<Segments
						label={l('Where')}
						value={s.where}
						onChange={(where) => update({ where })}
						options={options([
							['quick', 'Quickly'],
							['worktree', 'In a worktree'],
						])}
					/>
				</SettingsRow>
				<SettingsRow label={l('Who')}>
					<Segments
						label={l('Who')}
						value={s.crew ? 'crew' : 'agent'}
						onChange={(who) => update({ crew: who === 'crew' ? (crews[0]?.id ?? '') : '' })}
						options={[
							{ value: 'agent', label: l('Agent') },
							{ value: 'crew', label: l('Crew'), disabled: !crews.length },
						]}
					/>
				</SettingsRow>
				{s.crew && (
					<SettingsRow label={l('Crew')}>
						<Popup
							label={l('Crew')}
							header={{ title: l('Crew'), locale }}
							value={s.crew}
							onChange={(crew) => update({ crew })}
							options={crews.map((x) => ({ value: x.id, label: crewLabel(locale, x.name) }))}
						/>
					</SettingsRow>
				)}
				{projects
					.filter((p) => view.bot.projects.includes(p.id))
					.map((project) => (
						<SettingsRow
							key={project.id}
							label={l('Review notes')}
							hint={view.bot.projects.length > 1 ? project.name : l('Project notes')}>
							<Button
								variant="ghost"
								appearance="primary"
								onClick={() => openReviewNotes(project.id)}>
								{l('Edit…')}
							</Button>
						</SettingsRow>
					))}
				{toggle('watch', 'Watch new commits')}
			</SettingsSection>
			<SettingsSection
				title={l('Comments')}
				footnote={
					restricted && (
						<>
							<span>{l('Your autonomy settings keep comments as drafts.')}</span>
							<Button size="s" variant="ghost" appearance="primary" onClick={autonomy}>
								{l('Open Autonomy')}
							</Button>
						</>
					)
				}>
				{choice('Save drafts', 'Drafts wait in the review for you.', !s.direct, 'comments', () =>
					update({ direct: false })
				)}
				{choice(
					'Post confident comments',
					'Posts findings it is sure about.',
					s.direct,
					'comments',
					() => update({ direct: true }, account),
					!viewer
				)}
				<SettingsRow
					label={l('GitHub account')}
					hint={viewer && l('GitHub reviews appear under @{login}.').replace('{login}', viewer)}>
					{viewer ? '@' + viewer : '—'}
				</SettingsRow>
			</SettingsSection>
			<SettingsSection title={l('Rework')}>
				{toggle(
					'hand',
					'Hand findings to the PR task',
					'The agent of the task that opened the PR fixes them.'
				)}
				<SettingsRow label={l('Request changes')}>{null}</SettingsRow>
				{choice('Never', undefined, s.request === 'never', 'request', () =>
					update({ request: 'never' })
				)}
				{choice('Ask before sending', undefined, s.request === 'ask', 'request', () =>
					update({ request: 'ask' })
				)}
				{choice(
					'Automatically',
					'Requesting changes can prevent a PR from merging.',
					s.request === 'auto',
					'request',
					() =>
						update(
							{ request: 'auto' },
							account + ' · ' + l('Requesting changes can prevent a PR from merging.')
						),
					!viewer || !s.direct || restricted
				)}
				{toggle('authorDM', 'Message the author in Slack', undefined, slackOff)}
				{s.authorDM && (
					<SettingsRow label={l('Verified teammate')} hint={l('GitHub login and Slack member ID')}>
						<TextInput
							aria-label={l('Verified teammate')}
							key={s.verified}
							defaultValue={team === workspace ? user + ' ' + member : ''}
							onBlur={(e) => {
								const [login, id] = e.target.value.trim().replace(/^@/, '').split(/\s+/);
								if (!login) update({ verified: '' });
								else if (workspace && /^[\w-]+$/.test(login) && id && /^[UW][A-Z0-9]+$/.test(id))
									update(
										{ verified: [workspace, login, id].join('/') },
										l('Confirm this Slack account belongs to @{login}.').replace('{login}', login) +
											' ' +
											id
									);
							}}
						/>
					</SettingsRow>
				)}
			</SettingsSection>
			<SettingsSection title={l('Ready for you')}>
				{toggle('requireChecks', 'Require passing checks')}
				{toggle('allowNone', 'Allow PRs without checks')}
			</SettingsSection>
			<SettingsSection title={l('Limits')}>
				{limit('concurrent', 'Concurrent reviews')}
				{limit('rounds', 'Rounds per PR')}
				<SettingsRow label={l('Task budget')} hint={l('Per provider')}>
					<Popup
						label={l('Task budget')}
						header={{ title: l('Task budget'), locale }}
						value={String(s.budget)}
						options={tokenBudgetChoices.map((x) => ({
							value: String(x),
							label: formatTokenCount(x),
						}))}
						onChange={(n) => update({ budget: Number(n) })}
					/>
				</SettingsRow>
				<SettingsRow label={l('Waiting for author')}>
					<Popup
						label={l('Waiting for author')}
						header={{ title: l('Waiting for author'), locale }}
						value={String(s.days)}
						options={[1, 3, 7, 14, 30].map((x) => ({
							value: String(x),
							label: reviewerCount(locale, 'days', x),
						}))}
						onChange={(n) => update({ days: Number(n) })}
					/>
				</SettingsRow>
			</SettingsSection>
			<SettingsSection title={l('Notifications')}>
				{toggle('needs', 'Needs you')}
				{toggle('dm', 'Send me a Slack DM', undefined, slackOff)}
				{toggle('stopped', 'Notify me when a review stops')}
			</SettingsSection>
		</>
	);
}
