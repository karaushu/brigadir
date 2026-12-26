import { randomUUID } from 'node:crypto';
import {
	isRecord,
	isTeamTalk,
	namedMembers,
	providerName,
	quickSlackAllows,
	readObjections,
	readProposal,
	readSharedPlan,
	selectOption,
	specAgents,
	teamAnswer,
	teamDecidedPrompt,
	teamDirectPrompt,
	teamIntro,
	teamJsonPrompt,
	teamLimits,
	teamPartnerPrompt,
	teamPartners,
	teamPlanText,
	teamProposalPrompt,
	teamSaid,
	teamTalkLive,
	teamWriterPrompt,
	type AgentEvent,
	type AgentOption,
	type AgentTask,
	type CrewSpec,
	type EventRecord,
	type ProviderCatalog,
	type PermissionRequest,
	type TaskKey,
	type TaskTeam,
	type TeamCommand,
	type TeamEntry,
	type TeamMember,
	type TeamPick,
	type TeamTalk,
} from '@brigadir/core';
import { AgentTransport } from '@brigadir/transport';
import { atomicJson, readDocument, safePath, type SessionStore } from '@brigadir/persistence';
import { botMode } from './bot-tools';

const id = (key: TaskKey) => `${key.projectId}/${key.id}`;
const now = () => new Date().toISOString();
/** How many agents read and answer at once. */
const together = 4;
/** One answer of one agent: it reads the project first. */
const answerTimeout = 15 * 60_000;
const answerLimit = 120_000;

/** One agent of the talk: a session that remembers what it heard. */
export type TeamSession = {
	ask(prompt: string, signal: AbortSignal): Promise<string>;
	close(): void;
};
type Deps = {
	store(): Promise<SessionStore>;
	open(task: AgentTask, member: TeamMember, signal: AbortSignal): Promise<TeamSession>;
	/** The members a pick adds: one agent, or everyone in a saved crew. */
	members(pick: TeamPick): Promise<Omit<TeamMember, 'id'>[]>;
	/** The task's text; for one that has worked, its conversation too. */
	brief(task: AgentTask, joined: boolean): Promise<string>;
	language(): string;
	/** The task has turns; a turn runs now. */
	turns(key: TaskKey): Promise<{ any: boolean; busy: boolean }>;
	/** The task's folder is ready for the agents to read. */
	prepare(key: TaskKey): Promise<void>;
	/** The writer changed: its provider, model and effort become the task's. */
	writer(key: TaskKey, member: TeamMember): Promise<void>;
	/** Gives the plan to the writer; the id of the attachment that carries it. */
	deliver(task: AgentTask, plan: string | null, joined: boolean): Promise<string | undefined>;
	/** The code is written: the partners review it; false — nothing to review yet. */
	review(task: AgentTask): Promise<boolean>;
	/** The agents wait for the person. */
	waits(task: AgentTask, talk: TeamTalk): void;
	changed(key: TaskKey): void;
};
type Run = {
	controller: AbortController;
	sessions: Map<string, Promise<TeamSession>>;
	/** How many entries each member has heard. */ heard: Map<string, number>;
};
/**
 * spec/team: runs the talk of a task's agents, one at a time per task. Everything said is on disk before the next step, so a talk the app
 * was closed in goes on from there with new sessions.
 */
export class Teams {
	private runs = new Map<string, Run>();
	private tails = new Map<string, Promise<unknown>>();
	constructor(private deps: Deps) {}

	private async file(key: TaskKey) {
		return safePath(await (await this.deps.store()).taskDir(key), 'team.json');
	}
	async talks(key: TaskKey): Promise<TeamTalk[]> {
		const doc = await readDocument(await this.file(key), 16 * 1024 * 1024).catch(() => null);
		return Array.isArray(doc?.talks) ? doc.talks.filter(isTeamTalk) : [];
	}
	private serial<T>(key: TaskKey, work: () => Promise<T>): Promise<T> {
		const next = (this.tails.get(id(key)) ?? Promise.resolve()).catch(() => {}).then(work);
		this.tails.set(id(key), next);
		return next;
	}
	/** Changes the latest talk; null — there is none. */
	private change(key: TaskKey, change: (talk: TeamTalk) => TeamTalk): Promise<TeamTalk | null> {
		return this.serial(key, async () => {
			const talks = await this.talks(key),
				last = talks.at(-1);
			if (!last) return null;
			const next = change(last);
			if (next !== last) {
				await atomicJson(await this.file(key), {
					schemaVersion: 1,
					talks: [...talks.slice(0, -1), next],
				});
				this.deps.changed(key);
			}
			return next;
		});
	}
	private async task(key: TaskKey) {
		return (await this.deps.store()).task(key);
	}
	private async setTeam(key: TaskKey, team: TaskTeam | null) {
		await (await this.deps.store()).updateTask(key, { team });
		this.deps.changed(key);
	}
	private async stage(
		key: TaskKey,
		stage: TaskTeam['stage'],
		status?: AgentTask['status']
	): Promise<void> {
		const store = await this.deps.store(),
			task = await store.task(key);
		if (task.team) await store.updateTask(key, { team: { ...task.team, stage: stage ?? null } });
		if (status) await store.setStatus(key, status);
		this.deps.changed(key);
	}
	/** A task with a team starts with the talk: true — the talk runs, the agent starts after it. */
	async hold(key: TaskKey): Promise<boolean> {
		const task = await this.task(key);
		if (!teamPartners(task.team).length || task.transport === 'terminal') return false;
		if (this.runs.has(id(key))) return true;
		const last = (await this.talks(key)).at(-1);
		if (last?.state === 'agreed' || (last && !teamTalkLive(last))) return false;
		if (!last && (await this.deps.turns(key)).any) return false;
		if (!last) await this.begin(key, false);
		else void this.go(key);
		return true;
	}
	/** A person opened the task while its agents talk: nothing to start. */
	talking(key: TaskKey) {
		return this.runs.has(id(key));
	}
	/** Who a pick adds. */
	pick(pick: TeamPick) {
		return this.deps.members(pick);
	}
	private async begin(key: TaskKey, joined: boolean) {
		const task = await this.task(key);
		if (!task.team) return;
		// The person may have given the task another agent before it started.
		const own = task.provider ?? 'claude',
			team: TaskTeam = {
				...task.team,
				members: namedMembers(
					task.team.members.map((item) =>
						item.id === task.team!.writer && item.provider !== own
							? { ...item, name: providerName(own), provider: own, model: null, effort: null }
							: item
					)
				),
			};
		if (JSON.stringify(team) !== JSON.stringify(task.team)) await this.setTeam(key, team);
		await this.serial(key, async () => {
			const talk: TeamTalk = {
				id: `talk-${randomUUID().slice(0, 8)}`,
				startedAt: now(),
				state: joined && (await this.deps.turns(key)).busy ? 'waiting' : 'proposing',
				round: 0,
				rounds: teamLimits.rounds,
				members: team.members,
				writer: team.writer,
				busy: [],
				out: [],
				entries: [],
				points: [],
				plan: null,
				...(joined ? { joined } : {}),
			};
			await atomicJson(await this.file(key), {
				schemaVersion: 1,
				talks: [...(await this.talks(key)), talk].slice(-teamLimits.talks),
			});
		});
		void this.go(key);
	}
	/** Talks an earlier run of the app left open. */
	async restore(tasks: readonly AgentTask[]) {
		for (const task of tasks) if (!task.archived && task.team?.stage === 'talk') void this.go(task);
	}
	private async go(input: TaskKey): Promise<void> {
		const key: TaskKey = { projectId: input.projectId, id: input.id };
		if (this.runs.has(id(key))) return;
		const run: Run = {
			controller: new AbortController(),
			sessions: new Map(),
			heard: new Map(),
		};
		this.runs.set(id(key), run);
		try {
			await this.talk(key, run);
		} catch (error) {
			if (!run.controller.signal.aborted) {
				const message = error instanceof Error ? error.message : String(error);
				await this.change(key, (talk) => ({
					...talk,
					state: 'failed',
					busy: [],
					failure: message.slice(0, teamLimits.say),
					finishedAt: now(),
				}));
				await this.stage(key, null, 'failed');
			}
		} finally {
			if (this.runs.get(id(key)) === run) this.end(key);
		}
	}
	private end(key: TaskKey) {
		const run = this.runs.get(id(key));
		this.runs.delete(id(key));
		run?.controller.abort(new Error('The talk ended'));
		for (const session of run?.sessions.values() ?? [])
			void session.then((item) => item.close()).catch(() => {});
	}
	private async talk(key: TaskKey, run: Run) {
		const first = (await this.talks(key)).at(-1);
		if (!first || !teamTalkLive(first) || first.state === 'yours') return;
		if (first.state === 'waiting') {
			await this.stage(key, 'talk');
			if ((await this.deps.turns(key)).busy) return;
			await this.change(key, (talk) => ({ ...talk, state: 'proposing' }));
		}
		await this.stage(key, 'talk', 'working');
		await this.deps.prepare(key);
		run.controller.signal.throwIfAborted();
		// A prepared folder leaves the task queued.
		await this.stage(key, 'talk', 'working');
		const talk = (await this.talks(key)).at(-1)!;
		const missing = talk.members.filter(
			(item) =>
				!talk.out.some((out) => out.member === item.id) &&
				!talk.entries.some((entry) => entry.by === item.id && entry.kind === 'proposal')
		);
		if (talk.state === 'proposing') {
			await this.each(missing, async (item) => {
				const proposal = await this.ask(key, run, item, () => teamProposalPrompt, readProposal);
				// A proposal is made without the others' words: the member hears them all in the first round.
				run.heard.delete(item.id);
				if (proposal) await this.say(key, item.id, 'proposal', proposal.text, proposal.plan);
			});
			run.controller.signal.throwIfAborted();
			const after = (await this.talks(key)).at(-1)!;
			if (after.out.some((out) => out.member === after.writer))
				throw new Error(after.out.find((out) => out.member === after.writer)!.reason);
			await this.change(key, (item) => ({ ...item, state: 'arguing', round: 1 }));
		}
		await this.argue(key, run);
	}
	private async argue(key: TaskKey, run: Run) {
		for (;;) {
			run.controller.signal.throwIfAborted();
			const talk = (await this.talks(key)).at(-1)!,
				writer = talk.members.find((item) => item.id === talk.writer)!,
				partners = talk.members.filter(
					(item) => item.id !== writer.id && !talk.out.some((out) => out.member === item.id)
				);
			let objections = 0;
			await this.each(partners, async (item) => {
				const answer = await this.ask(key, run, item, teamPartnerPrompt, readObjections);
				if (!answer) return;
				objections += answer.objections.length;
				const wants = answer.objections.map((point) => `${point.question} ${point.option}`);
				await this.say(key, item.id, 'say', answer.say || wants.join('\n'), undefined, wants);
			});
			run.controller.signal.throwIfAborted();
			const heard = (await this.talks(key)).at(-1)!,
				// Whenever it was said: during the proposals, in this round or while the writer was answering the last one.
				asked = heard.entries
					.slice(run.heard.get(writer.id) ?? 0)
					.some((entry) => entry.by === 'person' && !entry.to);
			// Nobody objects and the person added nothing: the plan stands as it is.
			if (!objections && !asked) {
				await this.agree(
					key,
					heard.plan ??
						heard.entries.find((entry) => entry.by === writer.id && entry.kind === 'proposal')
							?.plan ??
						null
				);
				return;
			}
			const shared = await this.ask(key, run, writer, teamWriterPrompt, (value) =>
				readSharedPlan(value, heard.members)
			);
			if (!shared) throw new Error('The writer gave no plan.');
			await this.say(key, writer.id, 'say', shared.say);
			const open = shared.points.filter((point) => !point.settled).length;
			const next = await this.change(key, (item) => ({
				...item,
				plan: shared.plan,
				points: shared.points,
				...(item.round < item.rounds
					? { round: item.round + 1 }
					: open
						? { state: 'yours' as const }
						: {}),
			}));
			if (next?.state === 'yours') {
				await this.stage(key, 'yours', 'needs-you');
				this.deps.waits(await this.task(key), next);
				return;
			}
			if (heard.round >= heard.rounds) {
				await this.agree(key, shared.plan);
				return;
			}
		}
	}
	/** The person decided what was open: the writer writes the final plan. */
	private async decide(key: TaskKey, run: Run) {
		await this.stage(key, 'talk', 'working');
		const talk = await this.change(key, (item) => ({ ...item, state: 'arguing' })),
			writer = talk?.members.find((item) => item.id === talk.writer);
		if (!talk || !writer) return;
		const shared = await this.ask(key, run, writer, teamDecidedPrompt, (value) =>
			readSharedPlan(value, talk.members)
		);
		if (!shared) throw new Error('The writer gave no plan.');
		await this.say(key, writer.id, 'say', shared.say);
		await this.agree(key, shared.plan);
	}
	private async agree(key: TaskKey, plan: string | null) {
		if (!plan) throw new Error('The agents gave no plan.');
		const talk = await this.change(key, (item) => ({
			...item,
			state: 'agreed',
			plan,
			busy: [],
			finishedAt: now(),
			points: item.points.map((point) =>
				point.settled || point.answer !== undefined ? point : { ...point, answer: null }
			),
		}));
		if (!talk) return;
		this.end(key);
		await this.start(key, teamPlanText(talk), talk.joined === true);
	}
	private async start(key: TaskKey, plan: string | null, joined: boolean) {
		await this.stage(key, 'code', joined ? 'done' : 'queued');
		const attachment = await this.deps.deliver(await this.task(key), plan, joined);
		if (attachment) await this.change(key, (item) => ({ ...item, attachment }));
	}
	private async each(members: readonly TeamMember[], work: (member: TeamMember) => Promise<void>) {
		const left = [...members];
		await Promise.all(
			Array.from({ length: Math.min(together, left.length) }, async () => {
				for (let next = left.shift(); next; next = left.shift()) await work(next);
			})
		);
	}
	private say(
		key: TaskKey,
		by: string,
		kind: TeamEntry['kind'],
		text: string,
		plan?: string,
		/** What the member wants, for the others: a few words the person reads in the shared plan's points. */
		wants: readonly string[] = [],
		to?: string
	) {
		if (!text.trim()) return Promise.resolve(null);
		const tail = wants.length && !wants.every((item) => text.includes(item)) ? wants : [];
		return this.change(key, (talk) =>
			talk.entries.length >= teamLimits.entries
				? talk
				: {
						...talk,
						entries: [
							...talk.entries,
							{
								id: `e${talk.entries.length + 1}`,
								at: now(),
								by,
								kind,
								text: [text, ...tail.map((item) => `- ${item}`)]
									.join('\n')
									.slice(0, teamLimits.message),
								...(plan !== undefined ? { plan } : {}),
								...(to ? { to } : {}),
								round: talk.round,
							},
						],
					}
		);
	}
	/** One answer of a member as its fields; null — the member is out of the talk from now on. */
	private async ask<T>(
		key: TaskKey,
		run: Run,
		self: TeamMember,
		prompt: (talk: TeamTalk, said: string) => string,
		read: (value: Record<string, unknown>) => T | null
	): Promise<T | null> {
		const busy = (add: boolean) =>
			this.change(key, (talk) => ({
				...talk,
				busy: [...talk.busy.filter((item) => item !== self.id), ...(add ? [self.id] : [])],
			}));
		await busy(true);
		try {
			const talk = (await this.talks(key)).at(-1)!,
				fresh = !run.sessions.has(self.id);
			if (fresh)
				run.sessions.set(
					self.id,
					this.deps.open(await this.task(key), self, run.controller.signal)
				);
			const session = await run.sessions.get(self.id)!;
			// A new session of a talk that has begun hears everything again, its own words too.
			const said = fresh
				? teamSaid(talk, '', 0)
				: teamSaid(talk, self.id, run.heard.get(self.id) ?? 0);
			run.heard.set(self.id, talk.entries.length);
			const words = prompt(talk, said),
				text = await session.ask(
					fresh
						? `${teamIntro({
								talk,
								self,
								brief: await this.deps.brief(await this.task(key), talk.joined === true),
								language: this.deps.language(),
							})}\n\n${words}`
						: words,
					run.controller.signal
				);
			const parse = (value: string) => {
				const answer = teamAnswer(value);
				return answer ? read(answer) : null;
			};
			const answer = parse(text) ?? parse(await session.ask(teamJsonPrompt, run.controller.signal));
			if (!answer) throw new Error('The agent’s answer could not be read.');
			return answer;
		} catch (error) {
			if (run.controller.signal.aborted) throw error;
			const reason = (error instanceof Error ? error.message : String(error)).slice(
				0,
				teamLimits.say
			);
			void run.sessions
				.get(self.id)
				?.then((item) => item.close())
				.catch(() => {});
			run.sessions.delete(self.id);
			await this.change(key, (talk) => ({
				...talk,
				out: [...talk.out.filter((item) => item.member !== self.id), { member: self.id, reason }],
			}));
			return null;
		} finally {
			await busy(false);
		}
	}

	async command(input: TaskKey, command: TeamCommand): Promise<void> {
		const key: TaskKey = { projectId: input.projectId, id: input.id },
			task = await this.task(key),
			talk = (await this.talks(key)).at(-1) ?? null,
			live = teamTalkLive(talk);
		switch (command.kind) {
			case 'add':
				return this.add(key, task, command.pick, live);
			case 'remove': {
				if (!task.team || command.member === task.team.writer)
					throw new Error('The agent that writes the code stays.');
				const members = task.team.members.filter((item) => item.id !== command.member);
				await this.setTeam(key, members.length > 1 ? { ...task.team, members } : null);
				if (live && talk) {
					await this.change(key, (item) => ({
						...item,
						members: members.length ? item.members.filter((one) => one.id !== command.member) : [],
					}));
					await this.restart(key);
				}
				return;
			}
			case 'writer': {
				const member = task.team?.members.find((item) => item.id === command.member);
				if (!task.team || !member) throw new Error('This agent is not in the task.');
				if ((await this.deps.turns(key)).any || task.team.stage === 'code')
					throw new Error('The code has begun, so the agent that writes it stays.');
				await this.deps.writer(key, member);
				const fresh = (await this.task(key)).team ?? task.team;
				await this.setTeam(key, { ...fresh, writer: member.id });
				if (live) {
					await this.change(key, (item) => ({ ...item, writer: member.id }));
					await this.restart(key);
				}
				return;
			}
			case 'say': {
				if (!talk || !live) throw new Error('The agents are not talking now.');
				await this.say(key, 'person', 'say', command.text, undefined, [], command.to ?? undefined);
				if (command.to) return void this.direct(key, command.to, command.text);
				// The agents waited for the person: they go one more round with what was said.
				if (talk.state === 'yours') {
					await this.change(key, (item) => ({
						...item,
						state: 'arguing',
						round: item.round + 1,
						rounds: Math.max(item.rounds, item.round + 1),
					}));
					void this.go(key);
				}
				return;
			}
			case 'answer': {
				if (talk?.state !== 'yours') throw new Error('This question is already closed.');
				const next = await this.change(key, (item) => ({
					...item,
					points: item.points.map((point) =>
						point.id === command.point && !point.settled
							? {
									...point,
									answer:
										command.option === null ? null : (point.options[command.option]?.text ?? null),
								}
							: point
					),
				}));
				if (next?.points.every((point) => point.settled || point.answer !== undefined))
					void this.finish(key);
				return;
			}
			case 'stop':
				if (!live) return;
				this.end(key);
				await this.change(key, (item) => ({
					...item,
					state: 'stopped',
					busy: [],
					finishedAt: now(),
				}));
				return this.stage(key, null, 'interrupted');
			case 'retry': {
				if (live || !talk || !teamPartners(task.team).length) return;
				const joined = (await this.deps.turns(key)).any;
				return this.begin(key, joined);
			}
			case 'skip':
				this.end(key);
				await this.change(key, (item) =>
					teamTalkLive(item) ? { ...item, state: 'stopped', busy: [], finishedAt: now() } : item
				);
				return this.start(key, null, talk?.joined === true);
		}
	}
	/** The same talk with other members or another writer: new sessions hear it from the beginning. */
	private async restart(key: TaskKey) {
		const talk = (await this.talks(key)).at(-1);
		if (!talk || talk.state === 'yours') return;
		this.end(key);
		await this.change(key, (item) => ({ ...item, busy: [] }));
		void this.go(key);
	}
	private async finish(key: TaskKey) {
		await this.alone(key, (run) => this.decide(key, run));
	}
	/** A run of its own while the talk waits for the person. */
	private async alone(key: TaskKey, work: (run: Run) => Promise<void>) {
		if (this.runs.has(id(key))) return;
		const run: Run = { controller: new AbortController(), sessions: new Map(), heard: new Map() };
		this.runs.set(id(key), run);
		try {
			await work(run);
		} catch (error) {
			if (!run.controller.signal.aborted) {
				await this.change(key, (item) => ({
					...item,
					state: 'failed',
					busy: [],
					failure: (error instanceof Error ? error.message : String(error)).slice(
						0,
						teamLimits.say
					),
					finishedAt: now(),
				}));
				await this.stage(key, null, 'failed');
			}
		} finally {
			if (this.runs.get(id(key)) === run) this.end(key);
		}
	}
	/** The person asks one member: it answers beside the talk, and the others hear both. */
	private async direct(key: TaskKey, to: string, message: string) {
		const talk = (await this.talks(key)).at(-1),
			self = talk?.members.find((item) => item.id === to);
		if (!talk || !self) return;
		const run: Run = { controller: new AbortController(), sessions: new Map(), heard: new Map() };
		const answer = await this.ask(
			key,
			run,
			self,
			(now, said) => teamDirectPrompt(now, said, message),
			(value) => (typeof value.say === 'string' && value.say.trim() ? value.say.trim() : null)
		).catch(() => null);
		for (const session of run.sessions.values())
			void session.then((item) => item.close()).catch(() => {});
		if (answer) await this.say(key, self.id, 'say', answer.slice(0, teamLimits.say));
	}
	private async add(key: TaskKey, task: AgentTask, pick: TeamPick, live: boolean) {
		if (task.transport === 'terminal') throw new Error('A task in the terminal has one agent.');
		if (task.crewTaskId || task.crew) throw new Error('This task has a crew of its own.');
		const team = joinTeam(task, await this.deps.members(pick));
		await this.setTeam(key, team);
		if (live) {
			await this.change(key, (item) => ({
				...item,
				// Someone new speaks from the proposals on.
				state: item.state === 'waiting' ? 'waiting' : 'proposing',
				members: team.members,
			}));
			this.end(key);
			await this.change(key, (item) => ({ ...item, busy: [] }));
			void this.go(key);
			return;
		}
		if ((await this.deps.turns(key)).any) await this.begin(key, true);
	}
	/** A turn of the task's agent ended: a talk that waited for it begins; the code is done, so the partners review it. */
	async turnEnded(key: TaskKey) {
		const task = await this.task(key).catch(() => null);
		if (!task?.team) return;
		const talk = (await this.talks(key)).at(-1);
		if (talk?.state === 'waiting') return void this.go(key);
		if (
			task.team.stage === 'code' &&
			teamPartners(task.team).length &&
			(await this.deps.review(task))
		)
			await this.stage(key, 'review');
	}
	closeAll() {
		for (const run of this.runs.values()) {
			run.controller.abort(new Error('Brigadir is closing'));
			for (const session of run.sessions.values())
				void session.then((item) => item.close()).catch(() => {});
		}
		this.runs.clear();
	}
}
/** The task's team with more members; the first call makes the task's own agent its first member and the writer. */
export function joinTeam(
	task: Pick<AgentTask, 'team' | 'provider' | 'launchOptions'>,
	added: readonly Omit<TeamMember, 'id'>[]
): TaskTeam {
	const option = (kind: string) => {
		const value = task.launchOptions?.find((item) => item.id === kind)?.value;
		return typeof value === 'string' ? value : null;
	};
	const provider = task.provider ?? 'claude';
	const team: TaskTeam = task.team ?? {
		writer: 'writer',
		members: [
			{
				id: 'writer',
				name: providerName(provider),
				provider,
				model: option('model'),
				effort: option('effort') ?? option('reasoning_effort'),
			},
		],
	};
	const members = [
		...team.members,
		...added.map((item) => ({ ...item, id: `m-${randomUUID().slice(0, 8)}` })),
	];
	if (members.length > teamLimits.members)
		throw new Error(`A task takes ${teamLimits.members} agents at most.`);
	return { ...team, members: namedMembers(members) };
}

/** Everyone in a saved crew, its foreman too, with the model and the instructions each has there. */
export function crewTeam(
	crew: CrewSpec,
	catalogs: Partial<Record<TeamMember['provider'], ProviderCatalog | null>>
): Omit<TeamMember, 'id'>[] {
	return specAgents(crew.root).map((agent) => {
		const picked = agent.requestedChoices.configOptions ?? {},
			own = (kind: 'model' | 'effort') => {
				const option = selectOption(catalogs[agent.provider]?.options ?? [], kind),
					value = picked[option?.id ?? kind];
				return typeof value === 'string' ? value : null;
			};
		const role = agent.extraInstructions.trim() || agent.whenToUse?.trim();
		return {
			name: agent.name,
			provider: agent.provider,
			model: own('model'),
			effort: own('effort'),
			...(role ? { role: role.slice(0, teamLimits.role) } : {}),
		};
	});
}
/** What a member reads about the task before it speaks: the task's text and files, and for a task that has worked, its last messages. */
export function teamBrief(
	task: Pick<AgentTask, 'title' | 'prompt'>,
	records: readonly EventRecord[],
	files: readonly ({
		input: { kind: string; text?: string };
		path: string;
		attachment: { name: string };
	} | null)[]
): string {
	const limit = 24_000,
		lines: { by: string; text: string }[] = [];
	for (const { event } of records) {
		if (event.kind === 'turn.started') lines.push({ by: 'Person', text: event.text });
		else if (
			event.kind === 'message.delta' &&
			event.role === 'assistant' &&
			!event.subagentId &&
			event.content.kind === 'text'
		) {
			const last = lines.at(-1);
			if (last?.by === 'Agent') last.text += event.content.text;
			else lines.push({ by: 'Agent', text: event.content.text });
		}
	}
	const talk = lines
		.map((line) => `${line.by}: ${line.text}`)
		.join('\n\n')
		.slice(-limit);
	return [
		task.prompt?.trim() || task.title,
		...files.flatMap((file) =>
			file
				? [
						file.input.kind === 'text'
							? `File «${file.attachment.name}»:\n${(file.input.text ?? '').slice(0, limit)}`
							: `Image «${file.attachment.name}»: ${file.path}`,
					]
				: []
		),
		...(talk
			? [
					`The work has begun. The conversation of the task's agent with the person, its end:\n${talk}`,
					'What is written so far is in this folder: read `git status`, `git log` and `git diff`. Propose what to do next and what to change in what is there.',
				]
			: []),
	].join('\n\n');
}

/** A member's session: the agent in the task's folder, with a coordinator's rights — it reads, and nothing it asks to change is allowed. */
export async function openTeamSession(input: {
	member: TeamMember;
	cwd: string;
	directories: readonly string[];
	signal: AbortSignal;
	adapter?: { command: string; args: string[] } | undefined;
	timeoutMs?: number;
}): Promise<TeamSession> {
	let options: AgentOption[] = [],
		text = '',
		size = 0,
		done: { resolve(value: string): void; reject(error: Error): void } | null = null;
	const own = new AbortController(),
		signal = AbortSignal.any([input.signal, own.signal]);
	const permission = (request: PermissionRequest) =>
		quickSlackAllows(request.tool)
			? (request.options.find((option) => option.kind === 'allow_once')?.id ?? null)
			: (request.options.find((option) => option.kind.startsWith('reject'))?.id ?? null);
	const onEvent = (event: AgentEvent) => {
		if (event.kind === 'session.started' || event.kind === 'options.changed')
			options = event.options;
		if (!done) return;
		if (
			event.kind === 'message.delta' &&
			event.role === 'assistant' &&
			!event.subagentId &&
			event.content.kind === 'text'
		) {
			size += event.content.text.length;
			if (size <= answerLimit) text += event.content.text;
		}
		// What it says before and between its reads is not the answer.
		if (event.kind === 'tool.changed') text = '';
		if (event.kind === 'session.failed') done.reject(new Error(event.message));
		if (event.kind === 'turn.completed')
			if (event.reason === 'end_turn') done.resolve(text);
			else done.reject(new Error('The agent did not finish its answer.'));
	};
	const transport = await AgentTransport.start({
		provider: input.member.provider,
		cwd: input.cwd,
		signal,
		...(input.directories.length ? { additionalDirectories: [...input.directories] } : {}),
		...(input.adapter ? { adapter: input.adapter } : {}),
		requestPermission: async (request) => permission(request),
		onEvent,
	});
	await botMode(transport, options).catch(() => {});
	for (const [kind, value] of [
		['model', input.member.model],
		['effort', input.member.effort],
	] as const) {
		const option = value ? selectOption(options, kind) : undefined;
		if (option?.choices.some((item) => item.value === value))
			await transport.send({ kind: 'setOption', id: option.id, value: value! });
	}
	return {
		ask(prompt, turn) {
			text = '';
			size = 0;
			return new Promise<string>((resolve, reject) => {
				const timer = setTimeout(
					() => finish(() => reject(new Error('The agent did not answer in time.'))),
					input.timeoutMs ?? answerTimeout
				);
				const abort = () => finish(() => reject(new Error('The talk was stopped.')));
				const finish = (end: () => void) => {
					clearTimeout(timer);
					turn.removeEventListener('abort', abort);
					done = null;
					end();
				};
				done = {
					resolve: (value) => finish(() => resolve(value)),
					reject: (error) => finish(() => reject(error)),
				};
				if (turn.aborted) return abort();
				turn.addEventListener('abort', abort, { once: true });
				transport
					.send({ kind: 'prompt', text: prompt })
					.catch((error: unknown) =>
						done?.reject(
							error instanceof Error
								? error
								: new Error(String(isRecord(error) ? error.message : error))
						)
					);
			});
		},
		close() {
			own.abort(new Error('The talk ended'));
			void transport.deleteSession().finally(() => transport.close());
		},
	};
}
