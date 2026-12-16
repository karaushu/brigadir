import { redactSecrets } from './brigadir-memory';
import type { BotView } from './bots';
import type { BrigadirChatMeta, HandoffOrigin } from './brigadir-chat';
import { t, type Locale } from './messages';
import { botToken, promptParts } from './prompt-tokens';

export type Member = { id: string; name: string };
export type JointChat = {
	members: Member[];
	projects: Member[];
	state: 'running' | 'limit' | 'choice' | 'stopped' | 'done';
	count: number;
	start: number;
	origin?: Extract<HandoffOrigin, { channel: string }> & { event?: string; closed?: boolean };
	decision?: string;
};
export type JointSummary = { dateRange?: string; changed: string; risks: string; findings: string };
export type JointCard = { id: string } & (
	| { type: 'joint-plan'; lines: (Member & { work: string; paused: boolean })[] }
	| { type: 'joint-message'; speaker: Member; text: string; at: string }
	| { type: 'joint-summary'; summary: JointSummary }
	| { type: 'joint-limit'; closed?: boolean }
	| { type: 'joint-choice'; text: string; closed?: boolean }
);
export function jointLabel(j: JointChat, projects = true) {
	return [
		j.members.map((m) => m.name).join(' + '),
		projects ? j.projects.map((m) => m.name).join(', ') : '',
	]
		.filter(Boolean)
		.join(' · ');
}
export function summaryText(s: JointSummary, l: Locale) {
	return [
		[t(l, 'What changed'), s.changed],
		[t(l, 'Risks'), s.risks],
		[t(l, 'Open findings'), s.findings],
	]
		.map((parts) => parts.join('\n'))
		.join('\n\n');
}
export const jointBudget = 12;
export const escapedName = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const nameEnd = '(?![\\p{L}\\p{N}_])';
export const longestNamesFirst = (members: readonly Member[]) =>
	[...members].sort((a, b) => b.name.length - a.name.length);
// Preserve offsets so rendering can replace a mention without changing code samples.
export function jointProse(text: string) {
	return text.replace(
		/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\1[`~]*[ \t]*$|(?![\s\S]))|(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\2(?!`)/gm,
		(code) => code.replace(/[^\n]/g, ' ')
	);
}
function mentionPattern(people: readonly Member[], slack = false) {
	const choices = longestNamesFirst(people)
		.map((m) => escapedName(m.name))
		.join('|');
	return new RegExp(
		(slack ? '^\\s*(' + choices + ')(?=,)|' : '') +
			'(?<![\\p{L}\\p{N}_/@])@(' +
			choices +
			')' +
			nameEnd,
		'giu'
	);
}
function named(people: readonly Member[], name: string) {
	return people.find((m) => m.name.toLowerCase() === name.toLowerCase());
}
// spec/bots#joint-chats: never treat Slack text as an internal ID token.
export function addresses(
	text: string,
	people: readonly Member[],
	source: 'chat' | 'slack' | 'bot' | 'project' = 'chat'
) {
	if (!people.length) return [];
	const found = new Map<string, Member>();
	const pattern = mentionPattern(people, source === 'slack');
	const visible = jointProse(text);
	const parts =
		source === 'chat' || source === 'project'
			? promptParts(visible)
			: [{ kind: 'text' as const, text: visible }];
	for (const part of parts) {
		if (part.kind === 'token') {
			const token = part.token;
			if (token.kind !== 'bot' && token.kind !== 'project') continue;
			const m =
				token.kind === (source === 'project' ? 'project' : 'bot') &&
				people.find((n) => n.id === token.id);
			if (m) found.set(m.id, m);
		} else
			for (const match of part.text.matchAll(pattern)) {
				const m = named(people, (match[1] ?? match[2])!);
				if (m) found.set(m.id, m);
			}
	}
	return [...found.values()].map(({ id, name }) => ({ id, name: redactSecrets(name) }));
}
export function jointMessageTokens(text: string, members: readonly Member[]) {
	if (!members.length) return text;
	let result = '',
		from = 0;
	for (const match of jointProse(text).matchAll(mentionPattern(members))) {
		const m = named(members, match[1]!);
		if (!m) continue;
		result += text.slice(from, match.index) + botToken(m.id);
		from = match.index! + match[0].length;
	}
	return result + text.slice(from);
}

export function questions(text: string, members: Member[], speaker: Member, recipient?: Member) {
	const visible = jointProse(text).replace(/(?:https?:\/\/|www\.)[^\s<>\])]+/giu, ' ');
	const pattern = mentionPattern(members);
	const keys: string[] = [];
	for (const sentence of visible.matchAll(/[^.!?？\n]+[?？]/gu)) {
		const targets = addresses(sentence[0], members, 'bot')
			.map((m) => m.id)
			.sort();
		const question = sentence[0]
			.replace(pattern, ' ')
			.normalize('NFKC')
			.toLowerCase()
			.replace(/^[\s\p{P}]+|[\s\p{P}]+$/gu, '')
			.replace(/\s+/gu, ' ');
		if (question)
			keys.push(JSON.stringify([speaker.id, targets.length ? targets : [recipient?.id], question]));
	}
	return keys;
}
export function shareChats(views: BotView[]) {
	for (const key of ['chats', 'archived'] as const) {
		const all = views.flatMap((v) => v[key]).filter((c) => c.joint);
		for (const view of views) {
			const own = view[key];
			view[key] = [
				...own,
				...all.filter(
					(c) => !own.includes(c) && c.joint?.members.some((m) => m.id === view.bot.id)
				),
			].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
		}
	}
	return views;
}
export function runningJoints(views: BotView[]) {
	const chats = new Map<string, BrigadirChatMeta & { joint: JointChat }>();
	for (const v of views)
		for (const chat of v.chats)
			if (chat.joint?.state === 'running') chats.set(chat.id, { ...chat, joint: chat.joint });
	return [...chats.values()];
}
