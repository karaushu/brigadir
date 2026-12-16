import { describe, expect, it } from 'vitest';
import { defaultSlackSettings, isAppToken, isSlackSettings, withSlackDefaults } from './slack';
import {
	slackActionOf,
	slackAckOf,
	slackAgentSteps,
	slackButtons,
	slackFindTasks,
	slackFindMembers,
	slackMemberId,
	slackMemberOf,
	slackMentionedIds,
	slackMentionText,
	slackFindNotes,
	slackNoteAddition,
	slackNoteAppended,
	slackNoteText,
	slackProjectPrefix,
	slackProjectsNamed,
	slackVerbatim,
	slackReply,
	slackActions,
	slackName,
	type SlackMember,
	slackStatus,
	slackThreadText,
	type SlackTaskInfo,
	slackNamedProject,
	slackLocalize,
	slackLanguage,
	slackTitleKey,
	slackWithoutAck,
} from './slack-mentions';

const projects = [
	{ id: 'p1', name: 'business' },
	{ id: 'p2', name: 'Acme App' },
];
const info = (patch: Partial<SlackTaskInfo>): SlackTaskInfo => ({
	projectId: 'p1',
	id: 't1',
	title: 'Phone validation',
	status: 'working',
	branch: null,
	prs: [],
	updatedAt: '2026-10-30T10:00:00.000Z',
	...patch,
});

it('keeps old settings loading and checks the mentions part', () => {
	const old = { memberId: '', events: {}, projects: {} };
	expect(withSlackDefaults(old)).toEqual(defaultSlackSettings);
	expect(isSlackSettings(withSlackDefaults(old))).toBe(true);
	const mentions = {
		on: true,
		who: 'people',
		people: ['U1AB', 'W2CD'],
		start: 'ask',
		agent: null,
	};
	expect(isSlackSettings({ ...defaultSlackSettings, mentions })).toBe(true);
	expect(
		isSlackSettings({ ...defaultSlackSettings, mentions: { ...mentions, people: ['bob'] } })
	).toBe(false);
	expect(
		isSlackSettings({
			...defaultSlackSettings,
			mentions: { ...mentions, people: ['U1AB', 'U1AB'] },
		})
	).toBe(false);
	expect(isAppToken('xapp-1-A0-123-abcdef')).toBe(true);
	expect(isAppToken('xoxb-1234567890-abc')).toBe(false);
});

it('reads the mention without the bot and Slack markup', () => {
	expect(
		slackMentionText('<@UBOT> fix <#C1|deploys> for <@U2> &amp; see <https://x.io/a|this>', 'UBOT')
	).toBe('fix #deploys for @U2 & see this (https://x.io/a)');
	expect(slackMentionText('<@UBOT>   status of #12', null)).toBe('status of #12');
});

it('picks the project from `in <project>:` and says when it names none', () => {
	expect(slackProjectPrefix('in business: fix the phone field', projects)).toEqual({
		project: 'p1',
		name: 'business',
		rest: 'fix the phone field',
	});
	expect(slackProjectPrefix('In acme app: add a test', projects)).toEqual({
		project: 'p2',
		name: 'acme app',
		rest: 'add a test',
	});
	expect(slackProjectPrefix('в business: що в роботі?', projects)).toMatchObject({ project: 'p1' });
	expect(slackProjectPrefix('in mobile: x', projects)).toEqual({ unknown: 'mobile', rest: 'x' });
	expect(slackProjectPrefix('fix it: now', projects)).toBeNull();
});

it('writes the thread as plain text and keeps it under 8 KB', () => {
	const text = slackThreadText([
		{ user: 'U1', ts: '1793354520.000100', text: 'Phone field drops <@U2>' },
		{
			user: 'U2',
			ts: '1793354580.0002',
			text: 'see',
			files: [{ name: 'a.png', url: 'https://f/a' }],
		},
	]);
	expect(text).toBe(
		'U1 · 2026-10-30 10:02 UTC\nPhone field drops @U2\n\nU2 · 2026-10-30 10:03 UTC\nsee\n📎 a.png: https://f/a'
	);
	const long = slackThreadText(
		Array.from({ length: 100 }, (_, index) => ({
			user: 'U1',
			ts: String(1793354520 + index),
			text: `${index} ${'x'.repeat(200)}`,
		}))
	);
	expect(new TextEncoder().encode(long).length).toBeLessThanOrEqual(8 * 1024);
	expect(long.startsWith('U1 · ')).toBe(true);
	expect(long).toContain('messages left out');
	expect(long).toContain('99 x');
});

it('finds a task by PR number, branch or title words', () => {
	const tasks = [
		info({ id: 'a', title: 'Phone validation', prs: [{ number: 421, url: 'u', state: 'OPEN' }] }),
		info({ id: 'b', title: 'Login page redesign', branch: 'claude/login' }),
		info({ id: 'c', title: 'Login rate limit', updatedAt: '2026-10-30T11:00:00.000Z' }),
	];
	expect(slackFindTasks('how is #421?', tasks).map((task) => task.id)).toEqual(['a']);
	expect(slackFindTasks('status of claude/login', tasks).map((task) => task.id)).toEqual(['b']);
	expect(slackFindTasks('where is phone validation', tasks).map((task) => task.id)).toEqual(['a']);
	expect(slackFindTasks('login', tasks).map((task) => task.id)).toEqual(['c', 'b']);
	expect(slackFindTasks('status of the payment export', tasks)).toEqual([]);
	// A quoted title is found whole, quotes and case aside.
	const quoted = [...tasks, info({ id: 'd', title: 'New printer library' })];
	for (const text of [
		'чому „New printer library" робилась так довго?',
		'why did «new printer library» take so long?',
		'"NEW PRINTER LIBRARY" — what is left?',
	])
		expect(slackFindTasks(text, quoted).map((task) => task.id)).toEqual(['d']);
	expect(slackTitleKey(' „New  printer library" ')).toBe('new printer library');
});

it('writes replies, notes and buttons', () => {
	expect(slackReply.taskCreated('business', 'Fix <b>')).toBe(
		'🆕 *Task created* — business\n📋 Task: Fix &lt;b&gt;'
	);
	expect(slackReply.taskWaiting('business', 'Fix')).toBe(
		'⏳ *Waiting for approval in Brigadir* — business\n📋 Task: Fix'
	);
	expect(slackLocalize(slackReply.noteSaved('admin', 'Release plan'), 'en')).toBe(
		'📝 *Note saved* — admin\n🗒️ Note: Release plan'
	);
	expect(slackLocalize(slackReply.noteAdded(null, 'Плани'), 'uk')).toBe(
		'📝 *Додано до нотатки* — Без проєкту\n🗒️ Нотатка: Плани'
	);
	expect(
		slackLocalize(
			slackReply.severalNotes('план', [
				{ title: 'План релізу', project: 'admin' },
				{ title: 'План', project: null },
			]),
			'uk'
		)
	).toBe(
		'🤔 *Підходить кілька нотаток «план»* — План релізу (admin) · План (Без проєкту). Яку нотатку?'
	);
	expect(
		slackLocalize(
			slackReply.severalProjects('admin', ['admin (admin-web)', 'admin (admin-api)']),
			'en'
		)
	).toBe(
		'🤔 *Several projects match admin* — admin (admin-web) · admin (admin-api). Which project?'
	);
	expect(slackLocalize(slackReply.agentSilent, 'uk')).toBe(
		'🤷 *Агент не відповів* — спитай у Бригадирі.'
	);
	// Names are never translated: a note titled like a fixed phrase stays as it is.
	expect(slackLocalize(slackReply.noteChoice('Create note', null), 'uk')).toBe(
		'Create note · Без проєкту'
	);
	expect(slackLocalize(slackReply.noteSaved('R&D <x>', 'Which note?'), 'uk')).toBe(
		'📝 *Нотатку збережено* — R&amp;D &lt;x&gt;\n🗒️ Нотатка: Which note?'
	);
	expect(slackLocalize(slackReply.noteChoice('R&D', 'admin'), 'en')).toBe('R&D · admin');
	expect(slackLocalize(slackReply.noNote('Ideas'), 'uk')).toBe(
		'🔎 *Немає нотатки «Ideas»* — створити?'
	);
	expect(
		slackNoteAppended(
			'# Plan\n\n- ship\n\n\n',
			slackNoteAddition({ channel: '#deploys', permalink: null, body: 'freeze at noon' })
		)
	).toBe('# Plan\n\n- ship\n\nFrom Slack: #deploys thread\n\nfreeze at noon\n');
	expect(
		slackNoteText({
			title: 'Release plan',
			channel: 'deploys',
			permalink: 'https://x.slack.com/archives/C1/p1',
			body: 'U1 · …\nhi',
		})
	).toBe(
		'# Release plan\n\nFrom Slack: [#deploys thread](https://x.slack.com/archives/C1/p1)\n\nU1 · …\nhi\n'
	);
	const message = slackButtons('Which one?', [
		{ action: 'brigadir_watch', label: 'A', value: 'k:a' },
		{ action: 'brigadir_watch', label: 'B', value: 'k:b' },
	]);
	expect(message.blocks[1]).toMatchObject({
		type: 'actions',
		elements: [{ action_id: 'brigadir_watch:0' }, { action_id: 'brigadir_watch:1' }],
	});
	expect(slackActionOf('brigadir_watch:1')).toBe('brigadir_watch');
	expect(slackActionOf('other')).toBeNull();
});

it('finds a project named as a whole word, only when one is named', () => {
	const projects = [
		{ id: 'p', name: 'business' },
		{ id: 'q', name: 'admin' },
	];
	expect(slackNamedProject('що зараз у роботі в business?', projects)).toBe('p');
	expect(slackNamedProject('business vs admin', projects)).toBeNull();
	expect(slackNamedProject('businesses', projects)).toBeNull();
});

it('answers in the request’s language', () => {
	expect(slackLanguage('що зараз у роботі?')).toBe('uk');
	expect(slackLanguage('what is in progress?')).toBe('en');
	expect(
		slackLocalize('🛠️ *In progress* — business\n• Done button — Done (`b`)\n… and 3 more', 'uk')
	).toBe('🛠️ *В роботі* — business\n• Done button — Готово (`b`)\n… і ще 3');
	expect(slackLocalize('🗺️ Plan: 1 of 3 · Write tests\n🕒 Updated 5m ago', 'uk')).toBe(
		'🗺️ План: 1 з 3 · Write tests\n🕒 Оновлено 5 хв тому'
	);
});

describe('the Slack agent’s answer (spec/notifications-slack-notes-and-schedules#slack-agent)', () => {
	// spec/settings-modules-and-onboarding#memory-sources: the Slack agent asks for memory with action lines.
	it('reads ACTION remember and ACTION forget and drops the ones that do not parse', () => {
		const { text, actions } = slackAgentSteps(
			[
				'Добре.',
				'ACTION remember {"kind": "person", "text": " Olia leads QA ", "project": "b2c", "person": {"name": "Olia", "slackId": "<@U3QA>"}}',
				'`ACTION remember {"kind": "place", "text": "Releases go to #qa"}`',
				'ACTION remember {"kind": "person", "text": "Petro", "person": {"name": "Petro", "slackId": "petro"}}',
				'ACTION remember {"kind": "rumor", "text": "x"}',
				'ACTION remember {"kind": "fact", "text": "   "}',
				`ACTION remember {"kind": "fact", "text": "${'a'.repeat(600)}"}`,
				'ACTION forget {"id": "entry-0001"}',
				'ACTION forget {}',
				'ACTION forget {broken',
			].join('\n')
		);
		expect(text).toBe('Добре.');
		expect(actions).toEqual([
			{
				kind: 'remember',
				fact: 'person',
				text: 'Olia leads QA',
				project: 'b2c',
				person: { name: 'Olia', slackId: 'U3QA' },
			},
			{ kind: 'remember', fact: 'place', text: 'Releases go to #qa', project: null, person: null },
			{ kind: 'remember', fact: 'person', text: 'Petro', project: null, person: { name: 'Petro' } },
			{ kind: 'remember', fact: 'fact', text: 'a'.repeat(500), project: null, person: null },
			{ kind: 'forget', id: 'entry-0001' },
		]);
	});
	it('posts the ACK line as soon as it is finished, and never twice', () => {
		expect(slackAckOf('ACK: Пішов дивитись')).toBeNull();
		expect(slackAckOf('ACK: Пішов дивитись, що зарелізили сьогодні\nСьогодні')).toEqual({
			ack: 'Пішов дивитись, що зарелізили сьогодні',
			rest: 'Сьогодні',
		});
		expect(slackAckOf('Сьогодні нічого\n')).toBeNull();
		expect(slackWithoutAck('ACK: Дивлюсь')).toBe('');
		expect(slackWithoutAck('Відповідь')).toBe('Відповідь');
	});
	it('takes the ACTION lines out of the words and drops the ones that do not parse', () => {
		const { text, actions } = slackAgentSteps(
			[
				'Передаю агенту задачі «Кнопка».',
				'ACTION send_to_task {"task": "t1", "text": "Make the button blue"}',
				'`ACTION create_task {"project": "admin", "title": "Нова кнопка", "prompt": "Add a button"}`',
				'ACTION create_task {"projects": ["b2c"], "title": "ATT", "base": "master"}',
				'ACTION create_task {"projects": ["b2c"], "title": "Bad base", "base": "--upload-pack=x"}',
				'ACTION watch {"kinds": ["ci", "merged"]}',
				'ACTION note {"kind": "summary"}',
				'ACTION note {"kind": "text", "text": "  купити  молоко ", "title": "Покупки", "append": "Списки", "project": "home"}',
				'ACTION note {"kind": "text"}',
				'ACTION create_task {"title": "no project"}',
				'ACTION send_to_task {broken',
			].join('\n')
		);
		expect(text).toBe('Передаю агенту задачі «Кнопка».');
		expect(actions).toEqual([
			{ kind: 'send_to_task', task: 't1', text: 'Make the button blue' },
			{
				kind: 'create_task',
				projects: ['admin'],
				title: 'Нова кнопка',
				prompt: 'Add a button',
				base: null,
			},
			{ kind: 'create_task', projects: ['b2c'], title: 'ATT', prompt: null, base: 'master' },
			{ kind: 'create_task', projects: ['b2c'], title: 'Bad base', prompt: null, base: null },
			{ kind: 'watch', kinds: ['ci', 'pr-merged'] },
			{
				kind: 'note',
				note: 'summary',
				text: null,
				title: null,
				append: null,
				project: null,
			},
			{
				kind: 'note',
				note: 'text',
				text: '  купити  молоко ',
				title: 'Покупки',
				append: 'Списки',
				project: 'home',
			},
		]);
	});
	it('reads ACTION review_pr with a PR link and the notes, and drops one without a PR link', () => {
		const { text, actions } = slackAgentSteps(
			[
				'Беру на рев’ю.',
				'ACTION review_pr {"url": "https://github.com/acme/business/pull/42", "notes": " перевір міграції "}',
				'`ACTION review_pr {"url": "https://github.com/acme/business/pull/43/files"}`',
				'ACTION review_pr {"url": "https://github.com/acme/business/pull/44", "notes": "   "}',
				'ACTION review_pr {"url": "https://github.com/acme/business/issues/42"}',
				'ACTION review_pr {"url": "https://github.com/acme/business"}',
				'ACTION review_pr {"url": "https://gitlab.com/acme/business/-/merge_requests/42"}',
				'ACTION review_pr {"url": "not a link /pull/42"}',
				'ACTION review_pr {"url": 42}',
				'ACTION review_pr {"notes": "no url"}',
				'ACTION review_pr {}',
				'ACTION review_pr {broken',
			].join('\n')
		);
		expect(text).toBe('Беру на рев’ю.');
		expect(actions).toEqual([
			{
				kind: 'review_pr',
				url: 'https://github.com/acme/business/pull/42',
				notes: 'перевір міграції',
			},
			{ kind: 'review_pr', url: 'https://github.com/acme/business/pull/43/files', notes: null },
			{ kind: 'review_pr', url: 'https://github.com/acme/business/pull/44', notes: null },
		]);
	});
	it('writes the review_pr replies in the request’s language', () => {
		expect(slackReply.underReview('business', 'Review #42 <x>')).toBe(
			'🔎 *Already under review* — business\n📋 Task: Review #42 &lt;x&gt;'
		);
		expect(slackReply.noRepository('acme/business')).toBe(
			'🤔 *No project with acme/business in Brigadir*'
		);
		expect(slackLocalize(slackReply.underReview('business', 'Review #42'), 'uk')).toBe(
			'🔎 *Уже на рев’ю* — business\n📋 Задача: Review #42'
		);
		expect(slackLocalize(slackReply.noRepository('acme/business'), 'uk')).toBe(
			'🤔 *Немає проєкту з acme/business у Бригадирі*'
		);
	});
});

describe('notes from Slack', () => {
	it('finds the person’s words as they wrote them, spacing, quotes and case aside', () => {
		const message = 'save a note: Deploy “after” 6 pm —\n  ask Olha first';
		expect(slackVerbatim('deploy "after" 6 pm - ask olha first', [message])).toBe(
			'Deploy “after” 6 pm —\n  ask Olha first'
		);
		expect(slackVerbatim('Купити молоко', ['', 'тред: купити   молоко!'])).toBe('купити   молоко');
		expect(slackVerbatim('Buy milk tomorrow', [message])).toBeNull();
		expect(slackVerbatim('   ', [message])).toBeNull();
	});
	it('names notes by exact title first, else by a part of it; several stay several', () => {
		const notes = [
			{ id: 'n1', title: 'Release plan', project: 'p1' },
			{ id: 'n2', title: 'Release plan v2', project: null },
			{ id: 'n3', title: '', project: null },
			{ id: 'n4', title: 'Ideas', project: 'p2' },
		];
		expect(slackFindNotes('«release plan»', notes).map((note) => note.id)).toEqual(['n1']);
		expect(slackFindNotes('release', notes).map((note) => note.id)).toEqual(['n1', 'n2']);
		expect(slackFindNotes('roadmap', notes)).toEqual([]);
		expect(slackFindNotes('', notes)).toEqual([]);
	});
	it('names projects by name, id or folder, case aside', () => {
		const list = [
			{ id: 'p1', name: 'admin', folder: 'admin-web' },
			{ id: 'p2', name: 'Admin', folder: 'admin-api' },
			{ id: 'p3', name: 'business' },
		];
		expect(slackProjectsNamed('ADMIN', list).map((item) => item.id)).toEqual(['p1', 'p2']);
		expect(slackProjectsNamed('admin-api', list).map((item) => item.id)).toEqual(['p2']);
		expect(slackProjectsNamed('p3', list).map((item) => item.id)).toEqual(['p3']);
		expect(slackProjectsNamed('shop', list)).toEqual([]);
	});
});

describe('the working line under a thread (spec/notifications-slack-notes-and-schedules#slack-working)', () => {
	it('says the agent is working or asking a task’s agent, in the request’s language', () => {
		expect(slackStatus.working('en')).toBe('is working…');
		expect(slackStatus.working('uk')).toBe('працює…');
		expect(slackStatus.asking('Phone validation', 'en')).toBe(
			'is asking the agent of «Phone validation»…'
		);
		expect(slackStatus.asking('Phone validation', 'uk')).toBe(
			'питає агента задачі «Phone validation»…'
		);
	});
	it('puts the agent’s ACK after «is working:» with the sentence start lowered', () => {
		expect(slackStatus.doing('Пішов дивитись, що зарелізили сьогодні', 'uk')).toBe(
			'працює: пішов дивитись, що зарелізили сьогодні'
		);
		expect(slackStatus.doing('Going to look at today’s releases', 'en')).toBe(
			'is working: going to look at today’s releases'
		);
		// An abbreviation is no sentence start: it keeps its capitals.
		expect(slackStatus.doing('CI is red, reading the run', 'en')).toBe(
			'is working: CI is red, reading the run'
		);
		expect(slackStatus.doing('PR #12 дивлюсь', 'uk')).toBe('працює: PR #12 дивлюсь');
	});
	it('keeps the ACK plain: a link’s label, no mrkdwn marks, one space between words', () => {
		expect(
			slackStatus.doing(
				'Reading <https://github.com/acme/app/pull/12|PR #12> and *the* `deploy`   log\t now ',
				'en'
			)
		).toBe('is working: reading PR #12 and the deploy log now');
	});
	it('cuts a long ACK to 150 characters with an ellipsis', () => {
		const whole = 'x'.repeat(150);
		expect(slackStatus.doing(whole, 'en')).toBe(`is working: ${whole}`);
		expect(slackStatus.doing(`${whole}x`, 'en')).toBe(`is working: ${'x'.repeat(149)}…`);
		const cut = slackStatus.doing(`Дивлюсь ${'реліз '.repeat(60)}`, 'uk').slice('працює: '.length);
		expect(cut).toHaveLength(150);
		expect(cut.startsWith('дивлюсь реліз реліз')).toBe(true);
		expect(cut.endsWith('…')).toBe(true);
	});
});

describe('a direct message from the bot (spec/notifications-slack-notes-and-schedules#slack-dm)', () => {
	const hi = 'ACTION dm {"to": "Igor", "text": "hi"}',
		sent = { kind: 'dm', to: ['Igor'], text: 'hi' };
	it('reads ACTION dm with a name, up to six spellings or a member ID, and drops the ones that do not parse', () => {
		const { text, actions } = slackAgentSteps(
			[
				'Пишу.',
				'ACTION dm {"to": "Igor", "text": " привіт від Бригадира "}',
				'ACTION dm {"to": ["Ігор", "Игорь", "Ihor", "Igor", "Igar", "Ihar", "Seventh"], "text": "hi"}',
				'ACTION dm {"to": "<@U01ABCDEF>", "text": "hi"}',
				'ACTION dm {"to": [42, " Olia ", "", null], "text": "hi"}',
				'ACTION dm {"to": [], "text": "hi"}',
				'ACTION dm {"to": 42, "text": "hi"}',
				'ACTION dm {"to": "Igor"}',
				'ACTION dm {"to": "Igor", "text": "   "}',
				'ACTION dm {"text": "hi"}',
				'ACTION dm {}',
				'ACTION dm {broken',
			].join('\n')
		);
		expect(text).toBe('Пишу.');
		expect(actions).toEqual([
			{ kind: 'dm', to: ['Igor'], text: 'привіт від Бригадира' },
			{ kind: 'dm', to: ['Ігор', 'Игорь', 'Ihor', 'Igor', 'Igar', 'Ihar'], text: 'hi' },
			{ kind: 'dm', to: ['<@U01ABCDEF>'], text: 'hi' },
			{ kind: 'dm', to: ['Olia'], text: 'hi' },
		]);
	});
	it('takes a dm line only as a command of its own at the end', () => {
		// In backticks: an example, even as the last line.
		expect(slackAgentSteps(`I would write:\n\`${hi}\``).actions).toEqual([]);
		// Inside fenced code, closed or not.
		expect(slackAgentSteps(`Like this:\n\`\`\`\n${hi}`).actions).toEqual([]);
		expect(slackAgentSteps(`Like this:\n\`\`\`\n${hi}\n\`\`\``).actions).toEqual([]);
		// Words after it.
		expect(slackAgentSteps(`${hi}\nThat is the line I would send.`).actions).toEqual([]);
		expect(slackAgentSteps(`Пишу.\n${hi}\n\nГотово.`).actions).toEqual([]);
		// A quoted line is words, not a command.
		const quoted = slackAgentSteps(`They wrote:\n> ${hi}`);
		expect(quoted.actions).toEqual([]);
		expect(quoted.text).toBe(`They wrote:\n> ${hi}`);
	});
	it('takes a dm line followed only by blank lines and other ACTION lines', () => {
		expect(slackAgentSteps(hi).actions).toEqual([sent]);
		expect(slackAgentSteps(`Пишу Ігорю.\n\n  ${hi}  \n\n \n`)).toEqual({
			text: 'Пишу Ігорю.',
			actions: [sent],
		});
		expect(
			slackAgentSteps(
				['Пишу.', hi, '', 'ACTION watch {"kinds": ["ci"]}', 'ACTION forget {broken', ''].join('\n')
			).actions
		).toEqual([sent, { kind: 'watch', kinds: ['ci'] }]);
		// Fenced code that ended before it does not hide it.
		expect(slackAgentSteps(`\`\`\`\nconst a = 1;\n\`\`\`\nSending.\n${hi}`).actions).toEqual([
			sent,
		]);
		// Every dm line at the end counts; one before the words does not.
		expect(
			slackAgentSteps(
				[
					hi,
					'First the example above, now for real:',
					'ACTION dm {"to": "Olia", "text": "one"}',
					'ACTION dm {"to": "Petro", "text": "two"}',
				].join('\n')
			).actions
		).toEqual([
			{ kind: 'dm', to: ['Olia'], text: 'one' },
			{ kind: 'dm', to: ['Petro'], text: 'two' },
		]);
	});
	it('keeps the other actions as they were: in backticks, in fenced code or before more words', () => {
		expect(
			slackAgentSteps(
				[
					'ACTION watch {"kinds": ["ci"]}',
					'`ACTION unwatch {}`',
					'```',
					'ACTION send_to_task {"task": "t1", "text": "go"}',
					'```',
					hi,
					'I will tell you here.',
				].join('\n')
			)
		).toEqual({
			text: '```\n```\nI will tell you here.',
			actions: [
				{ kind: 'watch', kinds: ['ci'] },
				{ kind: 'unwatch' },
				{ kind: 'send_to_task', task: 't1', text: 'go' },
			],
		});
	});

	const user = (id: string, name: string, patch: Record<string, unknown> = {}) => ({
		id,
		name,
		...patch,
	});
	const people = (...items: unknown[]) =>
		items.map(slackMemberOf).filter((item): item is SlackMember => item !== null);
	it('reads a member of the workspace and drops bots, Slackbot and deleted accounts', () => {
		expect(
			slackMemberOf(
				user('U5IG0001', 'ihor.k', {
					real_name: ' Igor Eremenko ',
					profile: { display_name: 'Igor', first_name: 'Igor', last_name: 'Eremenko' },
				})
			)
		).toEqual({
			id: 'U5IG0001',
			handle: 'ihor.k',
			name: 'Igor Eremenko',
			names: ['ihor.k', 'igor eremenko', 'igor', 'eremenko'],
		});
		// The name the bot says: the real name (the profile's too), else the display name, else the handle, else the ID.
		expect(slackMemberOf(user('U1', 'a', { profile: { real_name: 'Olia B' } }))?.name).toBe(
			'Olia B'
		);
		expect(slackMemberOf(user('U1', 'a', { profile: { display_name: 'olia' } }))?.name).toBe(
			'olia'
		);
		expect(slackMemberOf(user('U1', 'olia.b'))?.name).toBe('olia.b');
		expect(slackMemberOf({ id: 'U1' })).toEqual({ id: 'U1', handle: '', name: 'U1', names: [] });
		for (const gone of [
			user('U2', 'ci', { is_bot: true }),
			user('U3', 'left', { deleted: true }),
			user('USLACKBOT', 'slackbot'),
			{ name: 'no id' },
			{ id: '' },
			null,
			'U1',
		])
			expect(slackMemberOf(gone)).toBeNull();
	});
	it('finds people by any spelling in any field, joined by member ID, exact matches first', () => {
		const all = people(
			// Only the real name holds the name.
			user('U6IE0001', 'ieremenko', { real_name: 'Igor Eremenko' }),
			// Only the display name holds it.
			user('U5IG0001', 'ihor.k', { profile: { display_name: 'Igor' } }),
			user('U7IP0001', 'ipetrov', { real_name: 'Игорь Петров' }),
			user('U8OL0001', 'olia', { real_name: 'Olia Bondar', profile: { first_name: 'Olia' } }),
			user('U9BT0001', 'igor', { real_name: 'Igor', is_bot: true }),
			user('U9DL0001', 'igor', { real_name: 'Igor', deleted: true })
		);
		const ids = (spellings: string[], list = all) =>
			slackFindMembers(spellings, list).map((member) => member.id);
		// The exact one first, whatever the order in Slack; the Cyrillic spelling adds its own match once.
		expect(ids(['Игорь', 'Igor'])).toEqual(['U5IG0001', 'U6IE0001', 'U7IP0001']);
		expect(ids(['Igor'])).toEqual(['U5IG0001', 'U6IE0001']);
		// One person matched by several spellings stands once.
		expect(ids(['Igor', 'IGOR', 'igor eremenko', 'Eremenko'])).toEqual(['U6IE0001', 'U5IG0001']);
		expect(ids(['Igor'], [...all, ...all])).toEqual(['U5IG0001', 'U6IE0001']);
		// All the words of a spelling, in any order and case; a part of a word is no match.
		expect(ids(['eremenko IGOR'])).toEqual(['U6IE0001']);
		expect(ids(['Igor Bondar'])).toEqual([]);
		expect(ids(['Ig'])).toEqual([]);
		// A handle, with or without `@`.
		expect(ids(['@olia'])).toEqual(['U8OL0001']);
		expect(ids([' ihor.k '])).toEqual(['U5IG0001']);
		expect(ids(['Ігор'])).toEqual([]);
		expect(ids([])).toEqual([]);
		expect(ids(['', ' ', '@', '.'])).toEqual([]);
	});
	it('reads the member IDs a message itself holds: mentions and bare IDs, never a label or a link', () => {
		expect(
			slackMentionedIds(
				'<@UBOT> напиши <@U3QA0001> і <@W7PE0001|U1FAKE0001>, також U9ZZ0001, (W2AB0001). <https://x.test/U5LINK001|U8LABEL01> U3QA0001'
			)
		).toEqual(['UBOT', 'U3QA0001', 'W7PE0001', 'U9ZZ0001', 'W2AB0001']);
		// A word in capitals, a short one, a part of a word and lower case are not IDs.
		expect(slackMentionedIds('URGENT for U2 xU9ZZ0001 U9ZZ0001x u9zz0001 U9ZZ_0001')).toEqual([]);
		expect(slackMentionedIds('')).toEqual([]);
	});
	it('tells a member ID from a name', () => {
		for (const id of [
			'U01ABCDEF',
			'@U01ABCDEF',
			'<@U01ABCDEF>',
			'<@U01ABCDEF|igor>',
			' W01ABCDEF ',
		])
			expect(slackMemberId(id)).toBe(id.replace(/[^A-Z0-9]/g, ''));
		for (const name of [
			'Igor',
			'Ігор',
			'URSULA',
			'u01abcdef',
			'Igor U01ABCDEF',
			'U01',
			'@igor',
			'',
		])
			expect(slackMemberId(name)).toBeNull();
	});
	it('writes the replies and the buttons', () => {
		expect(slackLocalize(slackReply.dmSent(slackName('Igor & Co <x>')), 'en')).toBe(
			'✉️ *Message sent* — Igor &amp; Co &lt;x&gt;'
		);
		expect(slackReply.dmSent('<@U01ABCDEF>')).toBe('✉️ *Message sent* — <@U01ABCDEF>');
		expect(slackReply.dmUnknown).toBe(
			'⚠️ *Not sure the message was delivered* — Slack did not answer.'
		);
		expect(slackLocalize(slackReply.noPerson('Igor <x>'), 'en')).toBe(
			'🔎 *No one named «Igor &lt;x&gt;» in Slack*'
		);
		expect(slackLocalize(slackReply.severalPeople('Игорь', ['Igor', 'Igor Eremenko']), 'en')).toBe(
			'🤔 *Several people match «Игорь»* — Igor · Igor Eremenko. Which person?'
		);
		expect(
			slackLocalize(slackReply.severalPeople('Igor', ['a', 'b', 'c', 'd', 'e', 'f', 'g']), 'en')
		).toBe('🤔 *Several people match «Igor»* — a · b · c · d · e … and 2 more. Which person?');
		expect(slackLocalize(slackReply.personChoice('Igor Eremenko', 'ieremenko'), 'en')).toBe(
			'Igor Eremenko · @ieremenko'
		);
		expect(slackLocalize(slackReply.personChoice('igor', 'igor'), 'en')).toBe('igor');
		expect(slackLocalize(slackReply.personChoice('U01ABCDEF', ''), 'en')).toBe('U01ABCDEF');
		expect(slackReply.dmWhich(['UA0000001'])).toBe('🤔 *Which person?* — 1. <@UA0000001>');
		expect([0, 1, 4].map(slackReply.dmNumber)).toEqual(['1.', '2.', '5.']);
		expect(slackLocalize(slackReply.dmNumber(1), 'uk')).toBe('2.');
		expect(slackActions.dm).toBe('brigadir_dm');
		expect(slackActionOf('brigadir_dm:1')).toBe('brigadir_dm');
	});
	it('writes them in Ukrainian for a Ukrainian request, names untouched', () => {
		const uk = (text: string) => slackLocalize(text, 'uk');
		expect(uk(slackReply.dmSent(slackName('Ігор Єременко')))).toBe(
			'✉️ *Повідомлення надіслано* — Ігор Єременко'
		);
		expect(uk(slackReply.dmSent('<@U01ABCDEF>'))).toBe(
			'✉️ *Повідомлення надіслано* — <@U01ABCDEF>'
		);
		expect(uk(slackReply.dmUnknown)).toBe(
			'⚠️ *Не певен, що повідомлення доставлено* — Slack не відповів.'
		);
		expect(uk(slackReply.dmOwnerOnly)).toBe(
			'Особисті повідомлення від бота може надсилати лише власник Бригадира.'
		);
		expect(uk(slackReply.dmWhom)).toBe('🤔 *Кому написати?* Згадай людину або напиши її імʼя.');
		expect(uk(slackReply.failed(slackReply.dmNoDirectory))).toBe(
			'⛔ *Не вийшло* — боту бракує дозволу users:read: згадай людину через @'
		);
		expect(uk(slackReply.failed(slackReply.dmNoWrite))).toBe(
			'⛔ *Не вийшло* — боту бракує дозволу chat:write'
		);
		expect(uk(slackReply.failed(slackReply.dmNotPerson))).toBe(
			'⛔ *Не вийшло* — особисте повідомлення йде лише людині'
		);
		expect(uk(slackReply.noPerson('Ігор'))).toBe('🔎 *Немає людини на імʼя «Ігор» у Slack*');
		expect(uk(slackReply.severalPeople('Ігор', ['Igor', 'Igor Eremenko']))).toBe(
			'🤔 *Підходить кілька людей «Ігор»* — Igor · Igor Eremenko. Кого саме?'
		);
		expect(uk(slackReply.severalPeople('Ігор', ['a', 'b', 'c', 'd', 'e', 'f']))).toBe(
			'🤔 *Підходить кілька людей «Ігор»* — a · b · c · d · e … і ще 1. Кого саме?'
		);
		// A name that reads like a fixed phrase stays as it is, in the line and on the button.
		expect(uk(slackReply.noPerson('Which person?'))).toBe(
			'🔎 *Немає людини на імʼя «Which person?» у Slack*'
		);
		expect(uk(slackReply.dmSent(slackName('Message sent')))).toBe(
			'✉️ *Повідомлення надіслано* — Message sent'
		);
		expect(uk(slackReply.personChoice('Message sent', 'in Slack*'))).toBe(
			'Message sent · @in Slack*'
		);
	});
	it('reads a fence wherever it opens in a line, and lets backticks stand inside the message', () => {
		// Opened after words and never closed: the line under it is code.
		expect(slackAgentSteps(`Example: \`\`\`\n${hi}`).actions).toEqual([]);
		expect(slackAgentSteps(`Example: \`\`\`\n${hi}\n\`\`\``).actions).toEqual([]);
		// Opened and closed on one line: what follows is outside it.
		expect(slackAgentSteps(`It was \`\`\`const a = 1\`\`\` before.\n${hi}`).actions).toEqual([
			sent,
		]);
		expect(slackAgentSteps(`\`\`\`a\`\`\` and \`\`\`b\`\`\`\n\n${hi}\n`).actions).toEqual([sent]);
		// Closed after words on a later line.
		expect(slackAgentSteps(`\`\`\`\ncode\nend \`\`\`\n${hi}`).actions).toEqual([sent]);
		// Inline code in the message itself does not make the line an example; a line wrapped in backticks is one.
		expect(
			slackAgentSteps('ACTION dm {"to": "Igor", "text": "run `pnpm i` first"}').actions
		).toEqual([{ kind: 'dm', to: ['Igor'], text: 'run `pnpm i` first' }]);
		expect(slackAgentSteps(`  \`${hi}\``).actions).toEqual([]);
	});
	it('reads backticks in a command’s own JSON as its text, not as a fence', () => {
		// A note whose text ends with three backticks does not hide the dm after it.
		expect(
			slackAgentSteps(`Saving.\nACTION note {"kind": "text", "text": "x \`\`\`"}\n${hi}`).actions
		).toEqual([
			{ kind: 'note', note: 'text', text: 'x ```', title: null, append: null, project: null },
			sent,
		]);
		// Nor does a dm whose own text holds them.
		expect(
			slackAgentSteps(`ACTION dm {"to": "Olia", "text": "paste \`\`\` here"}\n${hi}`).actions
		).toEqual([{ kind: 'dm', to: ['Olia'], text: 'paste ``` here' }, sent]);
		// Words that open a fence still do.
		expect(slackAgentSteps(`Example: \`\`\`\n${hi}`).actions).toEqual([]);
		// A line that is no command (its JSON is broken) is words to the fence: it opens one.
		expect(slackAgentSteps(`ACTION dm {"to": "Olia", "text": \`\`\`\n${hi}`).actions).toEqual([]);
		// Inside an open fence a command is code; its backticks close the fence for the lines after it.
		expect(
			slackAgentSteps(`\`\`\`\nACTION dm {"to": "Olia", "text": "in code \`\`\`"}\n${hi}`).actions
		).toEqual([sent]);
		expect(
			slackAgentSteps(
				`\`\`\`\nACTION watch {"kinds": ["ci"]}\nACTION dm {"to": "Olia", "text": "in code"}\n\`\`\``
			).actions
		).toEqual([{ kind: 'watch', kinds: ['ci'] }]);
	});
	it('takes an ID the message holds as an ID whatever it looks like', () => {
		expect(slackMemberId('UABCDEFGH', ['UABCDEFGH'])).toBe('UABCDEFGH');
		expect(slackMemberId('<@UABCDEFGH>', ['U3QA0001', 'UABCDEFGH'])).toBe('UABCDEFGH');
		expect(slackMemberId('@UBOT', ['UBOT'])).toBe('UBOT');
		// Not held: only what looks like an ID is one.
		expect(slackMemberId('UABCDEFGH')).toBeNull();
		expect(slackMemberId('UABCDEFGH', ['U3QA0001'])).toBeNull();
		expect(slackMemberId('URSULA')).toBeNull();
		expect(slackMemberId('<@URSULA>')).toBeNull();
		expect(slackMemberId('U01ABCDEF', [])).toBe('U01ABCDEF');
		// A name stays a name even when the message holds the same letters in another case or with more words.
		expect(slackMemberId('Ursula', ['URSULA'])).toBeNull();
		expect(slackMemberId('URSULA K', ['URSULA'])).toBeNull();
	});
	it('writes the choice among mentions and the new reasons, in both languages', () => {
		expect(slackReply.dmWhich(['U3QA0001', 'UABCDEFGH'])).toBe(
			'🤔 *Which person?* — 1. <@U3QA0001> · 2. <@UABCDEFGH>'
		);
		expect(slackLocalize(slackReply.dmWhich(['U3QA0001', 'UABCDEFGH']), 'uk')).toBe(
			'🤔 *Кого саме?* — 1. <@U3QA0001> · 2. <@UABCDEFGH>'
		);
		expect(slackReply.failed(slackReply.dmDirectoryPartial)).toBe(
			'⛔ *Could not do it* — the workspace has too many people to find one by name: mention the person with @'
		);
		expect(slackLocalize(slackReply.failed(slackReply.dmDirectoryPartial), 'uk')).toBe(
			'⛔ *Не вийшло* — у просторі забагато людей, щоб знайти когось за іменем: згадай людину через @'
		);
		expect(slackReply.failed(slackReply.dmRateLimited)).toBe(
			'⛔ *Could not do it* — Slack is limiting the bot’s requests: try again later'
		);
		expect(slackLocalize(slackReply.failed(slackReply.dmRateLimited), 'uk')).toBe(
			'⛔ *Не вийшло* — Slack обмежує запити бота: спробуй пізніше'
		);
		expect(slackReply.failed(slackReply.dmEmpty)).toBe(
			'⛔ *Could not do it* — nothing is left of the message to send'
		);
		expect(slackLocalize(slackReply.failed(slackReply.dmEmpty), 'uk')).toBe(
			'⛔ *Не вийшло* — від повідомлення нічого не лишилося для надсилання'
		);
	});
	// spec/notifications-slack-notes-and-schedules#slack-dm-wait
	it('reads `wait` and `then` of a dm line: `then` with both fields means `wait`, a broken one is dropped', () => {
		const step = (json: string) => slackAgentSteps(`ACTION dm ${json}`).actions[0];
		expect(step('{"to": "Igor", "text": "hi", "wait": true}')).toEqual({
			kind: 'dm',
			to: ['Igor'],
			text: 'hi',
			wait: true,
		});
		// `then` alone means `wait` too; its fields are trimmed.
		expect(
			step(
				'{"to": "Igor", "text": "hi", "then": {"if": " confirms it works ", "reply": " Дякую! "}}'
			)
		).toEqual({
			kind: 'dm',
			to: ['Igor'],
			text: 'hi',
			wait: true,
			then: { if: 'confirms it works', reply: 'Дякую!' },
		});
		expect(
			step(
				'{"to": "Igor", "text": "hi", "wait": true, "then": {"if": "confirms", "reply": "Thanks"}}'
			)
		).toEqual({
			kind: 'dm',
			to: ['Igor'],
			text: 'hi',
			wait: true,
			then: { if: 'confirms', reply: 'Thanks' },
		});
		// `then` missing a field is dropped; it then asks for no wait by itself.
		for (const then of [
			'{"if": "confirms"}',
			'{"reply": "Thanks"}',
			'{"if": "  ", "reply": "Thanks"}',
			'{"if": "confirms", "reply": ""}',
			'{"if": 42, "reply": "Thanks"}',
			'{}',
			'"Thanks"',
			'null',
			'["confirms", "Thanks"]',
		]) {
			const alone = step(`{"to": "Igor", "text": "hi", "then": ${then}}`);
			expect(alone, then).toEqual(sent);
			expect(alone && 'wait' in alone, then).toBe(false);
			expect(alone && 'then' in alone, then).toBe(false);
			const waited = step(`{"to": "Igor", "text": "hi", "wait": true, "then": ${then}}`);
			expect(waited, then).toEqual({ ...sent, wait: true });
			expect(waited && 'then' in waited, then).toBe(false);
		}
		// Without `wait` the fields are absent; only `true` asks to wait.
		const plain = step('{"to": "Igor", "text": "hi"}');
		expect(plain).toEqual(sent);
		expect(Object.keys(plain ?? {}).sort()).toEqual(['kind', 'text', 'to']);
		for (const wait of ['false', '"true"', '1', 'null', '{}']) {
			const not = step(`{"to": "Igor", "text": "hi", "wait": ${wait}}`);
			expect(not, wait).toEqual(sent);
			expect(not && 'wait' in not, wait).toBe(false);
		}
		// `wait: false` beside a full `then` still waits: the condition needs the reply.
		expect(
			step(
				'{"to": "Igor", "text": "hi", "wait": false, "then": {"if": "confirms", "reply": "Thanks"}}'
			)
		).toEqual({ ...sent, wait: true, then: { if: 'confirms', reply: 'Thanks' } });
		// The condition is cut to 500 characters.
		const long = step(
			`{"to": "Igor", "text": "hi", "then": {"if": "${'c'.repeat(600)}", "reply": "Thanks"}}`
		);
		expect(long).toMatchObject({ then: { if: 'c'.repeat(500), reply: 'Thanks' } });
		// A line without its recipient or text is still dropped, whatever it waits for.
		expect(slackAgentSteps('ACTION dm {"to": "Igor", "wait": true}').actions).toEqual([]);
		expect(
			slackAgentSteps('ACTION dm {"text": "hi", "then": {"if": "a", "reply": "b"}}').actions
		).toEqual([]);
	});
	it('says the person is never their own recipient, in both languages', () => {
		expect(slackLocalize(slackReply.failed(slackReply.dmNotSelf), 'en')).toBe(
			'⛔ *Could not do it* — a direct message from the bot goes to another person, not to you'
		);
		expect(slackLocalize(slackReply.failed(slackReply.dmNotSelf), 'uk')).toBe(
			'⛔ *Не вийшло* — особисте повідомлення від бота йде іншій людині, не тобі'
		);
	});
	it('writes the wait lines of a sent message in Ukrainian', () => {
		const uk = (text: string) => slackLocalize(text, 'uk');
		expect(uk('⏳ Waiting for the reply · 24 h')).toBe('⏳ Чекаю на відповідь · 24 год');
		expect(uk('⏳ Not waiting for the reply: too many waits')).toBe(
			'⏳ Не чекаю на відповідь: забагато очікувань'
		);
		expect(uk('⚠️ The message is sent, but the wait for the reply was not saved')).toBe(
			'⚠️ Повідомлення надіслано, але очікування відповіді не збереглося'
		);
		expect(
			uk('⚠️ Nothing is left of the answer to send on the condition: only waiting for the reply')
		).toBe('⚠️ Від відповіді за умовою нічого не лишилося: лише чекаю на відповідь');
		expect(uk(`💬 *${slackName('Олія Бондар')} replied* to the direct message`)).toBe(
			'💬 *Олія Бондар відповів(-ла)* на особисте повідомлення'
		);
		expect(uk(`⌛ *No reply from ${slackName('Олія Бондар')}* in 24 h`)).toBe(
			'⌛ *Немає відповіді від Олія Бондар* за 24 год'
		);
		// The older lines read as before beside the new phrases.
		expect(uk(slackReply.dmUnknown)).toBe(
			'⚠️ *Не певен, що повідомлення доставлено* — Slack не відповів.'
		);
	});
});
