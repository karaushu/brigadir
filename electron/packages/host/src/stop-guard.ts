import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import {
	guardedActions,
	isRecord,
	mcpCall,
	stopCard,
	stopCardTitle,
	type GuardEntry,
	type GuardPush,
	type PermissionRequest,
	type ToolPatch,
} from '@brigadir/core';
import { defaultBaseRef, gitText } from '@brigadir/git';
import { readAutonomySettings } from './autonomy';

/** Whether a push goes to its repo's default branch; one the command or the repo does not tell counts as such. */
async function pushesDefault(push: GuardPush, cwd: string): Promise<boolean> {
	if (push.branch === undefined || push.dirs.some((dir) => dir.includes('\0'))) return true;
	const dir = push.dirs.reduce(
		(from, to) => resolve(from, to.replace(/^~(?=\/|$)/, homedir())),
		cwd
	);
	const base = await defaultBaseRef(dir),
		defaults = base === 'HEAD' ? ['main', 'master'] : [base.replace(/^origin\//, '')];
	const branch =
		push.branch ??
		(await gitText(dir, ['rev-parse', '--abbrev-ref', '@{push}'])
			.then(
				(ref) => ref.trim().replace(/^[^/]+\//, ''),
				() => gitText(dir, ['symbolic-ref', '--short', '-q', 'HEAD']).then((name) => name.trim())
			)
			.catch(() => ''));
	return !branch || defaults.includes(branch);
}

/** The answer of the agent's pre-tool hook; nothing — the call goes on as it would without the guard. */
type HookReply = {
	hookSpecificOutput: {
		hookEventName: 'PreToolUse';
		permissionDecision: 'allow' | 'deny';
		permissionDecisionReason?: string;
	};
} | null;
const decision = (permissionDecision: 'allow' | 'deny', reason?: string): HookReply => ({
	hookSpecificOutput: {
		hookEventName: 'PreToolUse',
		permissionDecision,
		...(reason ? { permissionDecisionReason: reason } : {}),
	},
});

export type StopGuardDeps = {
	/** The data root that holds `settings.json`. */
	root: string;
	/** spec/autonomy#pr-comments: a review task was started to comment on its pull request. */
	comments: boolean;
	/** Shows the card and waits for the person; true — they allowed it. */
	ask(request: PermissionRequest, signal: AbortSignal): Promise<boolean>;
	/** The session runs commands the guard does not see. */
	unguarded(): Promise<void>;
};
/**
 * spec/autonomy#stop-guard: a task host's hold on stop list actions. The agent's pre-tool hook asks here before every shell command and MCP
 * call and waits; a call that would do what an entry with `Ask` on names stands until the person answers a card.
 */
export class StopGuard {
	/** Cards that wait; a stopped turn takes them down. */
	private waiting = new Set<AbortController>();
	/** Calls the person allowed: the agent's own permission request for the same call needs no second card. */
	private allowed = new Set<string>();
	private commands = new Set<string>();
	private heard = false;
	private told = false;
	constructor(private deps: StopGuardDeps) {}
	/** The entries with `Ask` on that a call would do. */
	private async entries(name: string, input: unknown, cwd: string): Promise<GuardEntry[]> {
		const actions = guardedActions(name, input);
		if (!actions.length) return [];
		const { stopList } = await readAutonomySettings(this.deps.root),
			asked = new Set(stopList.filter((entry) => entry.ask).map((entry) => entry.text)),
			found = new Set<GuardEntry>();
		for (const { entry, push } of actions) {
			if (!asked.has(entry) || found.has(entry)) continue;
			if (this.deps.comments && entry === 'Comment on or review pull requests and issues') continue;
			if (!push || (await pushesDefault(push, cwd))) found.add(entry);
		}
		return [...found];
	}
	/** One call of the hook. An error reaches the hook as a failure, which refuses the call. */
	async check(hook: unknown, signal: AbortSignal): Promise<HookReply> {
		this.heard = true;
		if (!isRecord(hook) || typeof hook.tool_name !== 'string') throw new Error('Invalid tool call');
		const cwd = typeof hook.cwd === 'string' ? hook.cwd : homedir(),
			entries = await this.entries(hook.tool_name, hook.tool_input, cwd);
		if (!entries.length) return null;
		const input = isRecord(hook.tool_input) ? hook.tool_input : {},
			command = input.command ?? input.cmd;
		const request: PermissionRequest = {
			id: randomUUID(),
			tool: {
				id: randomUUID(),
				name: stopCard.tool,
				title: stopCardTitle(entries),
				category: 'other',
				input:
					typeof command === 'string'
						? command
						: `${hook.tool_name}\n${JSON.stringify(command ?? input, null, 2)}`,
			},
			options: [
				{ id: 'allow', name: 'Allow', kind: 'allow_once' },
				{ id: 'deny', name: 'Deny', kind: 'reject_once' },
			],
		};
		const card = new AbortController();
		this.waiting.add(card);
		try {
			if (!(await this.deps.ask(request, AbortSignal.any([signal, card.signal]))))
				return decision(
					'deny',
					`The person did not allow this action of the stop list (${entries.join('; ')}). Do not reach the same result another way. Go on without it, or end your turn and say what is left for the person.`
				);
		} finally {
			this.waiting.delete(card);
		}
		if (typeof hook.tool_use_id === 'string') this.allowed.add(hook.tool_use_id);
		// Codex knows no `allow` here: its own request, if one follows, is answered by `answers`.
		return typeof hook.turn_id === 'string' ? null : decision('allow');
	}
	/** Whether the agent's own permission request is about a call the person has just allowed. */
	answers(tool: ToolPatch): boolean {
		return this.allowed.delete(tool.id);
	}
	/** The turn stops: nothing waits for the person any more. */
	cancel() {
		for (const card of this.waiting) card.abort();
	}
	/** A session opened; `guarded` — the transport could install the hook. */
	async opened(guarded: boolean) {
		this.heard = this.told = false;
		if (!guarded) await this.tell();
	}
	/** A shell command that ended while the hook has never called: the person's settings or the agent's version keep it off. */
	async ran(tool: ToolPatch) {
		if (tool.category === 'execute' && !mcpCall(tool)) this.commands.add(tool.id);
		if (tool.status === 'completed' && this.commands.delete(tool.id) && !this.heard)
			await this.tell();
	}
	private async tell() {
		if (this.told) return;
		this.told = true;
		await this.deps.unguarded();
	}
}
