import type { AgentProvider } from './agent';
import { isRecord } from './workspace';

/**
 * spec/team: several agents on one task. All of them propose, argue and agree one plan; one writes the code, the rest review it. The talk is
 * kept in the task's `team.json`; `task.team` holds who takes part and where the work is.
 */
export type TeamMember = {
	id: string;
	name: string;
	provider: AgentProvider;
	/** null — the provider's own. */ model: string | null;
	effort: string | null;
	/** The instructions of a member of a saved crew. */ role?: string;
};
/** `talk` the agents agree a plan, `yours` they wait for the person's word, `code` the writer works by the plan, `review` the rest have
 *  begun to check it. Absent — the talk has not begun, or it was stopped. */
export const teamStages = ['talk', 'yours', 'code', 'review'] as const;
export type TeamStage = (typeof teamStages)[number];
export type TaskTeam = {
	/** Everyone, the writer included, in the order they were added. */ members: TeamMember[];
	/** The member who writes the code: the task's own agent. */ writer: string;
	stage?: TeamStage | null;
};
/** Who to add: one agent, or every member of a saved crew. */
export type TeamPick =
	{ provider: AgentProvider; model: string | null; effort: string | null } | { crew: string };
export type TeamEntry = {
	id: string;
	at: string;
	/** The member's id; `person` — the person's message. */ by: string;
	kind: 'proposal' | 'say';
	text: string;
	/** The whole proposal, Markdown. */ plan?: string;
	/** The person wrote to this member only. */ to?: string;
	round: number;
};
/** A question the agents did not agree on, with what each of them wants. */
export type TeamPoint = {
	id: string;
	question: string;
	settled: boolean;
	options: { by: string; text: string }[];
	/** The person's answer; `null` — the agents decide themselves. */ answer?: string | null;
};
export type TeamTalkState =
	| /** The task's agent finishes its turn first. */ 'waiting'
	| 'proposing'
	| 'arguing'
	| 'yours'
	| 'agreed'
	| 'stopped'
	| 'failed';
export type TeamTalk = {
	id: string;
	startedAt: string;
	finishedAt?: string;
	state: TeamTalkState;
	/** 0 — the proposals; then the rounds of the argument. */ round: number;
	rounds: number;
	/** As they were when the talk began. */ members: TeamMember[];
	writer: string;
	/** The members who answer now. */ busy: string[];
	/** Members who could not take part, and why. */ out: { member: string; reason: string }[];
	entries: TeamEntry[];
	points: TeamPoint[];
	/** The shared plan, Markdown. */ plan: string | null;
	/** The attachment that carried the plan to the writer: the talk stands beside the turn that has it. */ attachment?: string;
	/** The task had worked before the talk. */ joined?: boolean;
	failure?: string;
};
export type TeamDocument = { schemaVersion: 1; talks: TeamTalk[] };
export type TeamCommand =
	| { kind: 'add'; pick: TeamPick }
	| { kind: 'remove'; member: string }
	| { kind: 'writer'; member: string }
	| { kind: 'say'; text: string; to: string | null }
	/** `option` — the index of the chosen side; null — `Let them decide`. */
	| { kind: 'answer'; point: string; option: number | null }
	| { kind: 'stop' }
	/** Talks again after a stop or a failure. */
	| { kind: 'retry' }
	/** Starts the writer without a shared plan. */
	| { kind: 'skip' };
export const teamLimits = {
	members: 24,
	rounds: 3,
	talks: 10,
	entries: 300,
	points: 12,
	say: 2000,
	plan: 40_000,
	message: 20_000,
	role: 8000,
} as const;
const text = (value: unknown, limit: number): value is string =>
	typeof value === 'string' && value.length <= limit;
const filled = (value: unknown, limit: number): value is string =>
	text(value, limit) && value.trim().length > 0;
const choice = (value: unknown) => value === null || filled(value, 200);
const provider = (value: unknown) => value === 'claude' || value === 'codex';
export const isTeamPick = (value: unknown): value is TeamPick =>
	isRecord(value) &&
	('crew' in value
		? filled(value.crew, 200) && Object.keys(value).length === 1
		: provider(value.provider) && choice(value.model) && choice(value.effort));
export const isTeamMember = (value: unknown): value is TeamMember =>
	isRecord(value) &&
	filled(value.id, 100) &&
	filled(value.name, 100) &&
	provider(value.provider) &&
	choice(value.model) &&
	choice(value.effort) &&
	(value.role === undefined || text(value.role, teamLimits.role));
const isMembers = (value: unknown): value is TeamMember[] =>
	Array.isArray(value) &&
	value.length > 0 &&
	value.length <= teamLimits.members &&
	value.every(isTeamMember) &&
	new Set(value.map((item) => item.id)).size === value.length;
export const isTaskTeam = (value: unknown): value is TaskTeam =>
	isRecord(value) &&
	isMembers(value.members) &&
	value.members.some((member) => member.id === value.writer) &&
	(value.stage === undefined ||
		value.stage === null ||
		teamStages.includes(value.stage as TeamStage));
export function isTeamCommand(value: unknown): value is TeamCommand {
	if (!isRecord(value)) return false;
	switch (value.kind) {
		case 'add':
			return isTeamPick(value.pick);
		case 'remove':
		case 'writer':
			return filled(value.member, 100);
		case 'say':
			return filled(value.text, teamLimits.message) && (value.to === null || filled(value.to, 100));
		case 'answer':
			return (
				filled(value.point, 100) &&
				(value.option === null ||
					(Number.isSafeInteger(value.option) &&
						Number(value.option) >= 0 &&
						Number(value.option) < teamLimits.members))
			);
		case 'stop':
		case 'retry':
		case 'skip':
			return true;
		default:
			return false;
	}
}
const isEntry = (value: unknown): value is TeamEntry =>
	isRecord(value) &&
	filled(value.id, 100) &&
	text(value.at, 40) &&
	filled(value.by, 100) &&
	(value.kind === 'proposal' || value.kind === 'say') &&
	text(value.text, teamLimits.message) &&
	(value.plan === undefined || text(value.plan, teamLimits.plan)) &&
	(value.to === undefined || filled(value.to, 100)) &&
	Number.isSafeInteger(value.round);
const isPoint = (value: unknown): value is TeamPoint =>
	isRecord(value) &&
	filled(value.id, 100) &&
	text(value.question, teamLimits.say) &&
	typeof value.settled === 'boolean' &&
	Array.isArray(value.options) &&
	value.options.length <= teamLimits.members &&
	value.options.every(
		(item) => isRecord(item) && text(item.by, 100) && text(item.text, teamLimits.say)
	) &&
	(value.answer === undefined || value.answer === null || text(value.answer, teamLimits.say));
const talkStates: readonly TeamTalkState[] = [
	'waiting',
	'proposing',
	'arguing',
	'yours',
	'agreed',
	'stopped',
	'failed',
];
export const isTeamTalk = (value: unknown): value is TeamTalk =>
	isRecord(value) &&
	filled(value.id, 100) &&
	text(value.startedAt, 40) &&
	(value.finishedAt === undefined || text(value.finishedAt, 40)) &&
	talkStates.includes(value.state as TeamTalkState) &&
	Number.isSafeInteger(value.round) &&
	Number.isSafeInteger(value.rounds) &&
	isMembers(value.members) &&
	text(value.writer, 100) &&
	Array.isArray(value.busy) &&
	value.busy.every((item) => text(item, 100)) &&
	Array.isArray(value.out) &&
	value.out.every(
		(item) => isRecord(item) && text(item.member, 100) && text(item.reason, teamLimits.say)
	) &&
	Array.isArray(value.entries) &&
	value.entries.length <= teamLimits.entries &&
	value.entries.every(isEntry) &&
	Array.isArray(value.points) &&
	value.points.length <= teamLimits.points &&
	value.points.every(isPoint) &&
	(value.plan === null || text(value.plan, teamLimits.plan)) &&
	(value.attachment === undefined || text(value.attachment, 100)) &&
	(value.joined === undefined || typeof value.joined === 'boolean') &&
	(value.failure === undefined || text(value.failure, teamLimits.say));

export const teamTalkLive = (talk: TeamTalk | null | undefined): boolean =>
	!!talk && ['waiting', 'proposing', 'arguing', 'yours'].includes(talk.state);
/** The agents talk now, so the person's words go to them and not to the writer. */
export const teamTalking = (team: TaskTeam | null | undefined): boolean =>
	team?.stage === 'talk' || team?.stage === 'yours';
export const teamPartners = (team: TaskTeam | null | undefined): TeamMember[] =>
	team?.members.filter((member) => member.id !== team.writer) ?? [];
export const teamWriter = (team: TaskTeam): TeamMember =>
	team.members.find((member) => member.id === team.writer) ?? team.members[0]!;

/** Names that tell members apart: `Claude`, `Codex`; the same name twice becomes `Claude 1`, `Claude 2`. */
export function namedMembers(members: readonly TeamMember[]): TeamMember[] {
	const base = (name: string) => name.replace(/ \d+$/, ''),
		names = members.map((member) => base(member.name)),
		seen = new Map<string, number>();
	return members.map((member, at) => {
		const name = names[at]!;
		if (names.filter((item) => item === name).length < 2) return { ...member, name };
		const number = (seen.get(name) ?? 0) + 1;
		seen.set(name, number);
		return { ...member, name: `${name} ${number}` };
	});
}
/** The first two names, then how many more. */
export const teamNames = (members: readonly Pick<TeamMember, 'name'>[]) => ({
	names: members.slice(0, 2).map((member) => member.name),
	more: Math.max(0, members.length - 2),
});
/** `@Codex 2 …` at the start of a message: the member it is for and the rest. The longest name wins. */
export function teamAddress(
	message: string,
	members: readonly TeamMember[]
): { to: string | null; text: string } {
	const trimmed = message.trim(),
		found = [...members]
			.sort((a, b) => b.name.length - a.name.length)
			.find((member) => {
				const head = `@${member.name}`.toLowerCase();
				return (
					trimmed.toLowerCase().startsWith(head) &&
					!/^[\p{L}\p{N}]/u.test(trimmed.slice(head.length))
				);
			});
	const text = found ? trimmed.slice(found.name.length + 1).replace(/^[\s,:]+/, '') : trimmed;
	return found && text ? { to: found.id, text } : { to: null, text: trimmed };
}

// What the agents are told, in English (rule 12).
const member = (talk: TeamTalk, id: string) =>
	id === 'person' ? 'The person' : (talk.members.find((item) => item.id === id)?.name ?? id);
export function teamIntro(input: {
	talk: TeamTalk;
	self: TeamMember;
	/** The task's text; for a task that has worked, its conversation too. */ brief: string;
	language: string;
}): string {
	const { talk, self } = input,
		others = talk.members.filter((item) => item.id !== self.id).map((item) => item.name),
		writer = member(talk, talk.writer);
	return `You are ${self.name}, one of ${talk.members.length} agents working on one task in this folder. The others: ${others.join(', ')}.
First everyone proposes how to do the task, then you argue and agree on one shared plan. ${
		self.id === talk.writer
			? 'After that you write the code and the others review it.'
			: `After that ${writer} writes the code and the others review it.`
	}
Now nobody writes code: read the project as much as you need, change no files and run nothing that changes state.
Argue on substance: keep a position only when you can say why it is better for this task, and give it up when another one is better. Write plainly and briefly in ${input.language}; names, paths and commands stay as they are.
Every answer is exactly one JSON object with the fields asked for and nothing around it.${
		self.role ? `\n\nYour role:\n${self.role}` : ''
	}

The task:
${input.brief}`;
}
const proposalFields = `{"summary": "your approach in one to three sentences", "plan": "the whole proposal in Markdown: the steps, the files, how to check it"}`;
export const teamProposalPrompt = `Propose how to do this task. Do not wait for the others, you will read their proposals next. Answer with ${proposalFields}`;
/** What was said since the member spoke last, the proposals in full. */
export function teamSaid(talk: TeamTalk, self: string, from: number): string {
	return talk.entries
		.slice(from)
		.filter((entry) => entry.by !== self && (!entry.to || entry.to === self))
		.map(
			(entry) =>
				`${member(talk, entry.by)}${entry.kind === 'proposal' ? ' proposes' : ''}: ${entry.text}${
					entry.plan ? `\n${entry.plan}` : ''
				}`
		)
		.join('\n\n');
}
const openPoints = (talk: TeamTalk) =>
	talk.points
		.filter((point) => !point.settled)
		.map(
			(point) =>
				`- ${point.question}${point.options.map((option) => `\n  - ${member(talk, option.by)}: ${option.text}`).join('')}`
		)
		.join('\n');
export function teamPartnerPrompt(talk: TeamTalk, said: string): string {
	const open = openPoints(talk);
	return `Round ${talk.round} of ${talk.rounds}.${said ? `\n\nSaid since your last answer:\n${said}` : ''}${
		talk.plan ? `\n\nThe shared plan now:\n${talk.plan}` : ''
	}${open ? `\n\nNot agreed yet:\n${open}` : ''}

Say what you agree with and what you would change in ${talk.plan ? 'the shared plan' : `${member(talk, talk.writer)}'s proposal, which becomes the shared plan`}. Object only to what matters for the result. Answer with {"say": "your words to the others, one to four sentences", "objections": [{"question": "what has to be decided, as a question", "option": "what you want, a few words"}]}. An empty "objections" means you agree with the plan.`;
}
export function teamWriterPrompt(talk: TeamTalk, said: string): string {
	return `Round ${talk.round} of ${talk.rounds}. You keep the shared plan.${said ? `\n\nSaid since your last answer:\n${said}` : ''}${
		openPoints(talk) ? `\n\nNot agreed yet:\n${openPoints(talk)}` : ''
	}

Answer the others and update the plan: take what is better, keep what you can defend. In "points" list every question that was argued: "settled" is true when your new plan follows what the others asked for or they gave in; otherwise it is false, with what each side wants. The person decides what stays open. Answer with {"say": "your words to the others, one to four sentences", "plan": "the whole shared plan in Markdown", "points": [{"question": "what was argued", "settled": true, "options": [{"by": "agent name", "text": "what they want, a few words"}]}]}`;
}
export function teamDecidedPrompt(talk: TeamTalk, said: string): string {
	const answers = talk.points
		.filter((point) => !point.settled || point.answer !== undefined)
		.map(
			(point) =>
				`- ${point.question}: ${point.answer ? point.answer : 'decide it yourself, after what the others said'}`
		)
		.join('\n');
	return `The talk is over.${said ? `\n\nSaid since your last answer:\n${said}` : ''}${
		answers ? `\n\nThe person's decisions:\n${answers}` : ''
	}

Write the final shared plan by them. Answer with {"say": "one or two sentences on what was decided", "plan": "the whole shared plan in Markdown"}`;
}
export const teamDirectPrompt = (talk: TeamTalk, said: string, message: string) =>
	`${said ? `Said since your last answer:\n${said}\n\n` : ''}The person writes to you only: ${message}\n\nAnswer them. Answer with {"say": "your answer"}`;
export const teamJsonPrompt =
	'That was not one JSON object with the fields asked for. Send the same answer again as exactly one JSON object and nothing else.';
/**
 * What the person told the agents while they agreed on the plan, and what the person decided: it makes the task's text more exact, so the
 * writer and the reviewers read it beside that text. Empty — the person said nothing.
 */
export function teamPersonWords(talk: TeamTalk): string {
	const name = (id: string) => talk.members.find((item) => item.id === id)?.name ?? id;
	return [
		...talk.entries
			.filter((entry) => entry.by === 'person')
			.map((entry) => `- ${entry.to ? `To ${name(entry.to)}: ` : ''}${entry.text}`),
		...talk.points
			.filter((point) => point.answer)
			.map((point) => `- ${point.question}: ${point.answer}`),
	].join('\n');
}
const personWordsRule =
	'While the agents agreed on the plan, the person added this. It is part of the task: where it differs from the task’s first text, it decides.';
/** The same words of every talk that ended in a plan, for a reviewer of the task, after the task's text. */
export function teamReviewBrief(talks: readonly TeamTalk[]): string {
	const words = talks
		.filter((talk) => talk.state === 'agreed')
		.map(teamPersonWords)
		.filter(Boolean)
		.join('\n')
		.slice(0, 20_000);
	return words ? `\n${personWordsRule}\n<person_words>\n${words}\n</person_words>` : '';
}
/** The plan as the writer gets it: a file with its first message. */
export function teamPlanText(talk: TeamTalk): string {
	const words = teamPersonWords(talk);
	return `# The plan you agreed on\n\n${talk.members.map((item) => item.name).join(', ')} agreed on this plan for the task. Do the work by it. ${
		talk.members.length > 1
			? `When the code is done, ${talk.members
					.filter((item) => item.id !== talk.writer)
					.map((item) => item.name)
					.join(', ')} will review it.`
			: ''
	} If something in the plan turns out to be wrong, say so and why before you do it another way.\n\n${
		words ? `## What the person added\n\n${personWordsRule}\n\n${words}\n\n## The plan\n\n` : ''
	}${talk.plan ?? ''}\n`;
}

/** The JSON object an answer holds, also when words or a code fence stand around it. */
export function teamAnswer(value: string): Record<string, unknown> | null {
	const from = value.indexOf('{'),
		to = value.lastIndexOf('}');
	if (from < 0 || to <= from) return null;
	try {
		const parsed: unknown = JSON.parse(value.slice(from, to + 1));
		return isRecord(parsed) ? parsed : null;
	} catch {
		return null;
	}
}
const cut = (value: unknown, limit: number) =>
	typeof value === 'string' ? value.trim().slice(0, limit) : '';
export const readProposal = (value: Record<string, unknown>) => {
	const summary = cut(value.summary, teamLimits.say),
		plan = cut(value.plan, teamLimits.plan);
	return summary || plan ? { text: summary || plan.slice(0, 300), plan: plan || summary } : null;
};
export function readObjections(value: Record<string, unknown>) {
	const say = cut(value.say, teamLimits.say);
	if (!say && !Array.isArray(value.objections)) return null;
	return {
		say,
		objections: (Array.isArray(value.objections) ? value.objections : [])
			.filter(isRecord)
			.map((item) => ({ question: cut(item.question, 500), option: cut(item.option, 300) }))
			.filter((item) => item.question)
			.slice(0, teamLimits.points),
	};
}
/** The writer's answer: a point it left open keeps the sides that are members' own; a point without two sides is not a choice. */
export function readSharedPlan(value: Record<string, unknown>, members: readonly TeamMember[]) {
	const say = cut(value.say, teamLimits.say),
		plan = cut(value.plan, teamLimits.plan);
	if (!plan) return null;
	const by = (name: unknown) =>
		members.find((item) => item.name.toLowerCase() === cut(name, 100).toLowerCase())?.id;
	return {
		say,
		plan,
		points: (Array.isArray(value.points) ? value.points : [])
			.filter(isRecord)
			.map((item, at): TeamPoint => {
				const options = (Array.isArray(item.options) ? item.options : [])
					.filter(isRecord)
					.flatMap((option) => {
						const id = by(option.by),
							words = cut(option.text, 300);
						return id && words ? [{ by: id, text: words }] : [];
					});
				return {
					id: `p${at + 1}`,
					question: cut(item.question, 500),
					settled: item.settled !== false || options.length < 2,
					options,
				};
			})
			.filter((point) => point.question)
			.slice(0, teamLimits.points),
	};
}
