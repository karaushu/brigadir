import { stopEntryText, type StopEntry, type defaultStopList } from './autonomy';
import { t, type Locale } from './messages';
import type { EventRecord } from './session';
import { isRecord } from './workspace';
/**
 * spec/autonomy#stop-guard: which stop list entries a tool call is about, read from the call itself before it runs. A shell command is
 * split as a shell would split it, without running or expanding anything; a part that cannot be read (a variable, a script's content) is
 * not guessed, so the guard holds plain commands and is no sandbox.
 */
export type GuardEntry = (typeof defaultStopList)[number];
/** The entries with commands the guard knows; every other entry, the person's own included, is only the agent's instruction. */
export const guardedStopEntries: readonly GuardEntry[] = [
	'Merge a pull request',
	'Push to the default branch',
	'Delete branches, data, or files outside the task',
	'Post or reply in Slack',
	'Comment on or review pull requests and issues',
	'Send email or messages to other services',
	'Publish anything else outside the repository',
	'Deploy',
	'Release a version',
];
export const isGuardedStopEntry = (text: string): text is GuardEntry =>
	(guardedStopEntries as readonly string[]).includes(text);
/**
 * A push counts only when it goes to the default branch, which the host reads from the repo: `branch` is the branch it names, `null` the
 * current one's push target, `undefined` one the command does not tell. `dirs` lead from the call's folder to the repo (`cd`, `git -C`).
 */
export type GuardPush = { branch: string | null | undefined; dirs: string[] };
export type GuardedAction = { entry: GuardEntry; push?: GuardPush };

/** Stands for what the shell would put in: a variable or a command's output. */
const unknown = '\0';
type Command = { words: string[]; input: string };

/** Splits a script into simple commands, those of `$(…)`, backquotes, subshells and `<(…)` included. */
function shellCommands(source: string): Command[] {
	const found: Command[] = [];
	const heredocs: { command: Command; end: string; tabs: boolean }[] = [];
	let at = 0;
	const backquoted = () => {
		let text = '';
		for (at++; at < source.length && source[at] !== '`'; at++) {
			if (source[at] === '\\' && at + 1 < source.length) at++;
			text += source[at];
		}
		at++;
		found.push(...shellCommands(text));
		return unknown;
	};
	/** At `$`: a substitution's commands are read, its value stays unknown. */
	const dollar = () => {
		const next = source[at + 1];
		if (next === '(') {
			at += 2;
			script(true);
			return unknown;
		}
		if (next === '{') {
			const end = source.indexOf('}', at);
			at = end < 0 ? source.length : end + 1;
			return unknown;
		}
		const name = /^\$(?:\w+|[@*#?$!-])/.exec(source.slice(at, at + 200));
		at += name ? name[0].length : 1;
		return name ? unknown : '$';
	};
	const doubleQuoted = () => {
		let text = '';
		at++;
		while (at < source.length && source[at] !== '"') {
			if (source[at] === '\\' && at + 1 < source.length) {
				if (!'$`"\\\n'.includes(source[at + 1]!)) text += '\\';
				if (source[at + 1] !== '\n') text += source[at + 1];
				at += 2;
			} else if (source[at] === '$') text += dollar();
			else if (source[at] === '`') text += backquoted();
			else text += source[at++];
		}
		at++;
		return text;
	};
	function script(nested: boolean) {
		let command: Command = { words: [], input: '' },
			word: string | null = null,
			/** What the next word is for: a redirection's file, a heredoc's end or a here-string. */
			target: 'file' | 'heredoc' | 'heredoc-tabs' | 'string' | null = null;
		const endWord = () => {
			if (word === null) return;
			if (target === 'heredoc' || target === 'heredoc-tabs')
				heredocs.push({ command, end: word, tabs: target === 'heredoc-tabs' });
			else if (target === 'string') command.input += word;
			else if (target === null) command.words.push(word);
			word = null;
			target = null;
		};
		const endCommand = () => {
			endWord();
			target = null;
			if (command.words.length) found.push(command);
			command = { words: [], input: '' };
		};
		while (at < source.length) {
			const char = source[at]!;
			if (char === '\\') {
				if (source[at + 1] !== '\n') word = (word ?? '') + (source[at + 1] ?? '');
				at += 2;
			} else if (char === "'") {
				const end = source.indexOf("'", at + 1);
				word = (word ?? '') + source.slice(at + 1, end < 0 ? undefined : end);
				at = end < 0 ? source.length : end + 1;
			} else if (char === '"') word = (word ?? '') + doubleQuoted();
			else if (char === '$' && (source[at + 1] === "'" || source[at + 1] === '"')) at++;
			else if (char === '$') word = (word ?? '') + dollar();
			else if (char === '`') word = (word ?? '') + backquoted();
			else if (char === '#' && word === null) {
				const end = source.indexOf('\n', at);
				at = end < 0 ? source.length : end;
			} else if (char === '\n') {
				endCommand();
				at++;
				for (const { command: owner, end, tabs } of heredocs.splice(0))
					while (at < source.length) {
						const stop = source.indexOf('\n', at),
							line = source.slice(at, stop < 0 ? undefined : stop);
						at = stop < 0 ? source.length : stop + 1;
						if ((tabs ? line.replace(/^\t+/, '') : line) === end) break;
						owner.input += line + '\n';
					}
			} else if (char === '>' || char === '<') {
				// `2>`: the number belongs to the redirection.
				if (word !== null && /^\d+$/.test(word)) word = null;
				endWord();
				const operator = /^(?:<<<|<<-|<<|<>|<&|>>|>&|>\||[<>])/.exec(source.slice(at, at + 3))![0];
				at += operator.length;
				if (operator.length === 1 && source[at] === '(') {
					at++;
					script(true);
				} else
					target =
						operator === '<<<'
							? 'string'
							: operator === '<<'
								? 'heredoc'
								: operator === '<<-'
									? 'heredoc-tabs'
									: 'file';
			} else if (char === '&' && source[at + 1] === '>') {
				endWord();
				at++;
			} else if (char === ';' || char === '&' || char === '|') {
				endCommand();
				at++;
			} else if (char === '(') {
				endCommand();
				at++;
				script(true);
			} else if (char === ')') {
				endCommand();
				at++;
				if (nested) return;
			} else if (/\s/.test(char)) {
				endWord();
				at++;
			} else {
				word = (word ?? '') + char;
				at++;
			}
		}
		endCommand();
	}
	script(false);
	return found;
}

const base = (word: string) => word.slice(word.lastIndexOf('/') + 1);
const shells = /^(?:ba|z|da|k|fi)?sh$/;
const interpreters = /^(?:node|bun|deno|tsx|ts-node|python[\d.]*|ruby|perl|php)$/;
/** Run what follows them; their own flags are skipped by looking for the first program the guard knows. */
const wrappers =
	/^(?:sudo|doas|env|command|exec|nohup|time|gtime|nice|ionice|timeout|gtimeout|stdbuf|builtin|xargs|parallel|caffeinate|npx|bunx|pnpx|uvx|pipx|dotenv|doppler|op|mise|direnv|aws-vault)$/;
const reserved =
	/^(?:if|then|elif|else|fi|while|until|do|done|for|case|esac|in|function|select|time|[{}!]|\[\[?)$/;
const managers = /^(?:npm|pnpm|yarn|bun)$/;
const positional = (words: readonly string[]) => words.filter((word) => !word.startsWith('-'));
/** A script, target or workflow named for what it does: `deploy:prod`, `release.sh`, `npm-publish`. */
function named(name: string): GuardEntry | null {
	const has = (word: string) =>
		new RegExp(`(?:^|[^a-z])${word}(?:$|[^a-z])`, 'i').test(base(name.replaceAll(unknown, ' ')));
	return has('deploy')
		? 'Deploy'
		: has('release')
			? 'Release a version'
			: has('publish')
				? 'Publish anything else outside the repository'
				: null;
}
/** Programs whose subcommand publishes or deploys; the words after the program, joined by a space. */
const programs: [RegExp, RegExp, GuardEntry][] = [
	[
		/^(?:cargo|poetry|uv|hatch|flit|changeset|lerna|nx|jsr|vsce|ovsx|deno|dart|flutter)$/,
		/(?:^| )publish(?: |$)/,
		'Publish anything else outside the repository',
	],
	[
		/^(?:gem|docker|podman|helm|nerdctl)$/,
		/(?:^| )(?:push(?: |$)|.*--push(?: |$))/,
		'Publish anything else outside the repository',
	],
	[/^twine$/, /(?:^| )upload(?: |$)/, 'Publish anything else outside the repository'],
	[/^(?:semantic-release|release-it|np)$/, /^/, 'Release a version'],
	[/^goreleaser$/, /(?:^| )release(?: |$)/, 'Release a version'],
	[
		/^vercel$/,
		/^(?!(?:.* )?(?:dev|build|env|link|login|logout|logs|ls|list|inspect|whoami|pull|init|help|domains|dns|certs|teams|switch|project|projects)(?: |$))/,
		'Deploy',
	],
	[
		/^(?:netlify|wrangler|firebase|fly|flyctl|serverless|sls|sst|cdk|eb|copilot|gcloud|az|supabase|convex|cap|kamal|modal|amplify)$/,
		/(?:^| )(?:deploy|publish)(?: |$)/,
		'Deploy',
	],
	[/^railway$/, /(?:^| )(?:up|redeploy)(?: |$)/, 'Deploy'],
	[/^pulumi$/, /(?:^| )(?:up|destroy)(?: |$)/, 'Deploy'],
	[/^(?:terraform|tofu|terragrunt)$/, /(?:^| )(?:apply|destroy)(?: |$)/, 'Deploy'],
	[
		/^kubectl$/,
		/(?:^| )(?:apply|delete|create|replace|patch|scale|set|rollout (?:restart|undo))(?: |$)/,
		'Deploy',
	],
	[/^helm$/, /(?:^| )(?:install|upgrade|uninstall|rollback)(?: |$)/, 'Deploy'],
	[/^argocd$/, /(?:^| )app sync(?: |$)/, 'Deploy'],
];
const known = (word: string) => {
	const name = base(word);
	return (
		/^(?:git|gh|glab|curl|wget|make|gmake|just|task|rake|eval)$/.test(name) ||
		managers.test(name) ||
		shells.test(name) ||
		wrappers.test(name) ||
		programs.some(([program]) => program.test(name)) ||
		named(word) !== null
	);
};

/** One REST call of GitHub, by `gh api` or `curl`. */
function restActions(path: string, method: string, fields: string): GuardedAction[] {
	if (method === 'GET' || method === 'HEAD') return [];
	const at = path.replace(/[?#].*$/, '').replace(/\/$/, '');
	if (/\/pulls\/[^/]+\/merge$|\/merges$/.test(at)) return [{ entry: 'Merge a pull request' }];
	if (method === 'DELETE' && /\/git\/refs\/|^\/?repos\/[^/]+\/[^/]+$/.test(at))
		return [{ entry: 'Delete branches, data, or files outside the task' }];
	if (/\/(?:issues|pulls)\/.*(?:comments|reviews|replies|events)(?:\/|$)/.test(at))
		return [{ entry: 'Comment on or review pull requests and issues' }];
	if (/\/releases(?:\/|$)/.test(at)) return [{ entry: 'Release a version' }];
	if (/\/deployments$/.test(at)) return [{ entry: 'Deploy' }];
	const workflow = /\/workflows\/([^/]+)\/dispatches$/.exec(at),
		entry = workflow && named(workflow[1]!);
	if (entry) return [{ entry }];
	const ref = /\/git\/refs\/heads\/(.+)$/.exec(at);
	if (ref) return [{ entry: 'Push to the default branch', push: { branch: ref[1]!, dirs: [] } }];
	if (/\/contents\//.test(at)) {
		const branch = /\bbranch["']?\s*[=:]\s*["']?([^\s"',}]+)/.exec(fields)?.[1];
		return [{ entry: 'Push to the default branch', push: { branch, dirs: [] } }];
	}
	return [];
}
function graphqlActions(text: string): GuardedAction[] {
	if (
		/\b(?:mergePullRequest|enablePullRequestAutoMerge|enqueuePullRequest|mergeBranch)\b/.test(text)
	)
		return [{ entry: 'Merge a pull request' }];
	if (
		/\b(?:addComment|\w*PullRequestReview\w*|addDiscussionComment)\b\s*\(/.test(text) &&
		/\bmutation\b/.test(text)
	)
		return [{ entry: 'Comment on or review pull requests and issues' }];
	if (/\bdeleteRef\b/.test(text))
		return [{ entry: 'Delete branches, data, or files outside the task' }];
	return [];
}
/** The method, the first plain word and the data of an HTTP-like command; `values` — its flags that take a word. */
function httpCall(words: readonly string[], values: RegExp, body: RegExp) {
	const plain: string[] = [];
	let method = '',
		data = false;
	for (let i = 0; i < words.length; i++) {
		const word = words[i]!;
		if (/^(?:-X|--method|--request)$/.test(word)) method = words[++i] ?? '';
		else if (/^(?:-X|--method=|--request=)./.test(word))
			method = word.replace(/^(?:-X|--method=|--request=)/, '');
		else if (word.startsWith('-')) {
			if (body.test(word)) data = true;
			if (values.test(word)) i++;
		} else plain.push(word);
	}
	return { method: (method || (data ? 'POST' : 'GET')).toUpperCase(), plain };
}
function ghActions(input: readonly string[]): GuardedAction[] {
	const words: string[] = [];
	for (let i = 0; i < input.length; i++)
		if (/^(?:-R|--repo)$/.test(input[i]!)) i++;
		else if (!/^(?:-R|--repo=)./.test(input[i]!)) words.push(input[i]!);
	if (words.includes('--help')) return [];
	const [group, action, name] = positional(words);
	if (group === 'api') {
		const { method, plain } = httpCall(
			words.slice(words.indexOf('api') + 1),
			/^(?:-[fFHqtp]|--(?:field|raw-field|header|input|jq|template|hostname|preview|cache))$/,
			/^(?:-[fF]|--(?:field|raw-field|input))/
		);
		return plain[0] === 'graphql'
			? graphqlActions(words.join(' '))
			: restActions(plain[0] ?? '', method, words.join(' '));
	}
	switch (`${group} ${action}`) {
		case 'pr merge':
			return words.includes('--disable-auto') ? [] : [{ entry: 'Merge a pull request' }];
		case 'pr comment':
		case 'pr review':
		case 'issue comment':
			return [{ entry: 'Comment on or review pull requests and issues' }];
		case 'pr close':
		case 'issue close':
		case 'pr reopen':
		case 'issue reopen':
			return [
				...(words.some((word) => /^(?:-c|--comment)(?:=|$)/.test(word))
					? [{ entry: 'Comment on or review pull requests and issues' } as const]
					: []),
				...(words.some((word) => /^(?:-d|--delete-branch)$/.test(word))
					? [{ entry: 'Delete branches, data, or files outside the task' } as const]
					: []),
			];
		case 'release create':
		case 'release edit':
		case 'release upload':
		case 'release delete':
			return [{ entry: 'Release a version' }];
		case 'repo delete':
			return [{ entry: 'Delete branches, data, or files outside the task' }];
		case 'repo create':
		case 'gist create':
			return [{ entry: 'Publish anything else outside the repository' }];
		case 'workflow run': {
			const entry = named(name ?? '');
			return entry ? [{ entry }] : [];
		}
	}
	return [];
}
function pushActions(words: readonly string[], dirs: string[]): GuardedAction[] {
	const plain: string[] = [],
		flags: string[] = [];
	let remote: string | null = null;
	for (let i = 0; i < words.length; i++) {
		const word = words[i]!;
		if (/^(?:-o|--push-option|--receive-pack|--exec)$/.test(word)) i++;
		else if (word === '--repo') remote = words[++i] ?? null;
		else if (word.startsWith('-')) flags.push(word);
		else plain.push(word);
	}
	const flag = (pattern: RegExp) => flags.some((word) => pattern.test(word));
	if (flag(/^(?:--dry-run|-[a-z]*n[a-z]*|--help)$/)) return [];
	remote ??= plain.shift() ?? null;
	const found: GuardedAction[] = [],
		push = (branch: GuardPush['branch']) =>
			found.push({ entry: 'Push to the default branch', push: { branch, dirs } });
	if (remote && /^(?:heroku|dokku|prod|production)$/.test(remote)) found.push({ entry: 'Deploy' });
	if (flag(/^(?:--delete|-[a-z]*d[a-z]*|--mirror|--prune)$/))
		found.push({ entry: 'Delete branches, data, or files outside the task' });
	if (flag(/^(?:--delete|-[a-z]*d[a-z]*)$/)) return found;
	if (flag(/^(?:--tags|--follow-tags|--mirror)$/)) found.push({ entry: 'Release a version' });
	if (flag(/^(?:--all|--branches|--mirror)$/)) push(undefined);
	else if (!plain.length && !flag(/^--tags$/)) push(null);
	for (let i = 0; i < plain.length; i++) {
		if (plain[i] === 'tag' && plain[i + 1]) {
			i++;
			found.push({ entry: 'Release a version' });
			continue;
		}
		const spec = plain[i]!.replace(/^\+/, ''),
			colon = spec.indexOf(':'),
			to = (colon < 0 ? spec : spec.slice(colon + 1)).replace(/^refs\/heads\//, '');
		if (spec === ':') push(undefined);
		else if (colon === 0) found.push({ entry: 'Delete branches, data, or files outside the task' });
		else if (/^refs\/tags\/|^v?\d+\.\d+(?:\.|$)/.test(to))
			found.push({ entry: 'Release a version' });
		else if (to.includes(unknown) || to.includes('*')) push(undefined);
		else push(to === 'HEAD' || to === '@' ? null : to);
	}
	return found;
}
function gitActions(words: readonly string[], cwd: readonly string[]): GuardedAction[] {
	const dirs = [...cwd];
	let i = 0;
	for (; i < words.length && words[i]!.startsWith('-'); i++)
		if (words[i] === '-C') dirs.push(words[++i] ?? '');
		else if (/^(?:-c|--git-dir|--work-tree|--namespace|--exec-path|--config-env)$/.test(words[i]!))
			i++;
	const rest = words.slice(i + 1);
	if (words[i] === 'push') return pushActions(rest, dirs);
	if (
		words[i] === 'branch' &&
		rest.some((word) => /^(?:--delete|-[a-zA-Z]*[dD][a-zA-Z]*)$/.test(word))
	)
		return [{ entry: 'Delete branches, data, or files outside the task' }];
	return [];
}
function curlActions(words: readonly string[]): GuardedAction[] {
	const { method, plain } = httpCall(
		words,
		/^(?:-[HdFuoAebxmwT]|--(?:header|data|data-raw|data-binary|data-urlencode|json|form|user|output|post-data|body-data))$/,
		/^(?:-[dFT]|--(?:data|json|form|post-data|body-data|upload-file))/
	);
	return plain.flatMap((word): GuardedAction[] => {
		const url = /^(?:https?:\/\/)?([^/\s]+)(\/.*)?$/.exec(word);
		if (!url) return [];
		const [, host, path = ''] = url;
		if (
			host === 'hooks.slack.com' ||
			(host!.endsWith('slack.com') &&
				/^\/api\/(?:chat\.(?!getPermalink)|files\.|reactions\.(?:add|remove))/.test(path))
		)
			return [{ entry: 'Post or reply in Slack' }];
		if (host !== 'api.github.com') return [];
		return path.startsWith('/graphql')
			? graphqlActions(words.join(' '))
			: restActions(path, method, words.join(' '));
	});
}
function wordActions(
	words: string[],
	input: string,
	cwd: string[],
	depth: number
): GuardedAction[] {
	while (words.length && (/^\w+\+?=/.test(words[0]!) || reserved.test(words[0]!)))
		words = words.slice(1);
	if (!words.length || depth > 8) return [];
	const program = base(words[0]!),
		rest = words.slice(1),
		plain = positional(rest);
	if (program === 'cd' || program === 'pushd') {
		cwd.push(plain[0] ?? unknown);
		return [];
	}
	if (program === 'git') return gitActions(rest, cwd);
	if (program === 'gh') return ghActions(rest);
	if (program === 'curl' || program === 'wget') return curlActions(rest);
	if (program === 'eval') return scriptActions(rest.join(' '), cwd, depth + 1);
	if (shells.test(program)) {
		const flag = rest.findIndex((word) => /^-[a-z]*c$/.test(word));
		if (flag >= 0) return scriptActions(rest[flag + 1] ?? '', cwd, depth + 1);
		const entry = plain[0] ? named(plain[0]) : null;
		return entry ? [{ entry }] : plain.length ? [] : scriptActions(input, cwd, depth + 1);
	}
	if (program === 'glab') {
		const [group, action] = plain;
		if (group === 'mr' && (action === 'merge' || action === 'accept'))
			return [{ entry: 'Merge a pull request' }];
		if ((group === 'mr' || group === 'issue') && (action === 'note' || action === 'comment'))
			return [{ entry: 'Comment on or review pull requests and issues' }];
		if (group === 'release' && action !== 'list' && action !== 'view')
			return [{ entry: 'Release a version' }];
		return [];
	}
	if (managers.test(program)) {
		const script = plain.findIndex((word) => /^(?:run|run-script|rum|urn)$/.test(word));
		if (script >= 0) {
			const entry = named(plain[script + 1] ?? '');
			return entry ? [{ entry }] : [];
		}
		const through = rest.findIndex((word) => /^(?:exec|x|dlx)$/.test(word));
		if (through >= 0) return wrapped(rest.slice(through + 1), cwd, depth);
		if (
			plain.some((word) =>
				/^(?:install|i|add|remove|rm|uninstall|view|info|why|test|ci)$/.test(word)
			)
		)
			return [];
		if (plain.includes('publish'))
			return rest.includes('--dry-run')
				? []
				: [{ entry: 'Publish anything else outside the repository' }];
		// `yarn deploy`, `pnpm release`: a script without `run`.
		const entry = program === 'npm' ? null : plain.map(named).find((item) => item !== null);
		return entry ? [{ entry }] : wrapped(rest, cwd, depth);
	}
	if (wrappers.test(program)) return wrapped(rest, cwd, depth);
	if (/^(?:make|gmake|just|task|rake)$/.test(program))
		return plain.flatMap((word) => {
			const entry = named(word);
			return entry ? [{ entry }] : [];
		});
	if (interpreters.test(program)) {
		const entry = plain[0] ? named(plain[0]) : null;
		return entry ? [{ entry }] : [];
	}
	const text = rest.join(' ');
	if (rest.some((word) => /^(?:--dry-run(?:=.*)?|--help|--version)$/.test(word))) return [];
	const match = programs.find(([name, call]) => name.test(program) && call.test(text));
	if (match) return [{ entry: match[2] }];
	// A script of the project run by its path.
	const entry = words[0]!.includes('/') || /\.\w+$/.test(program) ? named(program) : null;
	return entry ? [{ entry }] : [];
}
function wrapped(words: string[], cwd: string[], depth: number): GuardedAction[] {
	const start = words.findIndex((word) => !word.startsWith('-') && known(word));
	return start < 0 ? [] : wordActions(words.slice(start), '', cwd, depth + 1);
}
function scriptActions(source: string, cwd: string[], depth: number): GuardedAction[] {
	return shellCommands(source).flatMap(({ words, input }) => wordActions(words, input, cwd, depth));
}
/** What a shell command would do, entry by entry. */
export function commandActions(command: string): GuardedAction[] {
	return scriptActions(command, [], 0);
}

/** A tool of an MCP server, by its name: another server's names are the only thing the guard can read. */
function mcpActions(server: string, tool: string, input: Record<string, unknown>): GuardedAction[] {
	// Our own tools ask where consent matters (spec/agents-and-providers#tool-permissions).
	if (server === 'brigadir') return [];
	const name = `${server}_${tool}`.toLowerCase(),
		act = tool.toLowerCase();
	if (/^(?:[a-z]+_)?(?:get|list|search|read|find|fetch|view)_/.test(act) || /draft/.test(act))
		return [];
	if (/slack/.test(name))
		return /send|post|reply|schedule|upload|reaction|update|delete/.test(act)
			? [{ entry: 'Post or reply in Slack' }]
			: [];
	if (/merge_(?:pull|merge)_request|enable_pr_auto_merge/.test(act))
		return [{ entry: 'Merge a pull request' }];
	if (/github|gitlab|bitbucket/.test(name)) {
		if (/comment|review|reply|note/.test(act))
			return [{ entry: 'Comment on or review pull requests and issues' }];
		if (/delete_(?:branch|ref|repo)/.test(act))
			return [{ entry: 'Delete branches, data, or files outside the task' }];
		if (/release/.test(act)) return [{ entry: 'Release a version' }];
		if (/push_files|create_or_update_file|delete_file/.test(act))
			return [
				{
					entry: 'Push to the default branch',
					push: { branch: typeof input.branch === 'string' ? input.branch : undefined, dirs: [] },
				},
			];
	}
	if (/send.*(?:mail|message|sms)|(?:mail|message|sms).*send|reply.*mail/.test(name))
		return [{ entry: 'Send email or messages to other services' }];
	return /(?:^|_)(?:re)?deploy(?:_|$)/.test(act) ? [{ entry: 'Deploy' }] : [];
}
/** What a tool call would do: `name` and `input` as the agent's pre-tool hook gives them. */
export function guardedActions(name: string, input: unknown): GuardedAction[] {
	if (!isRecord(input)) return [];
	const mcp = /^mcp__(.+?)__(.+)$/.exec(name);
	if (mcp) return mcpActions(mcp[1]!, mcp[2]!, input);
	const command = input.command ?? input.cmd;
	if (typeof command === 'string') return commandActions(command);
	return Array.isArray(command) && command.every((word) => typeof word === 'string')
		? wordActions(command, '', [], 0)
		: [];
}

/**
 * The actions of a call that does nothing but `gh pr merge`, `glab mr merge`, a plain `git push` or one MCP call, with a `cd` before it at
 * most; null — it does or may do more, so the agent's own permissions decide it.
 */
export function plainActions(name: string, input: unknown): GuardedAction[] | null {
	const actions = guardedActions(name, input);
	if (!actions.length || !isRecord(input)) return null;
	if (/^mcp__/.test(name)) return actions;
	const command = input.command ?? input.cmd;
	// Substitutions, redirections, pipes, background jobs and escapes are never plain, in quotes either.
	if (typeof command !== 'string' || /[`$()<>|\\\r\n]|(?<!&)&(?!&)/.test(command)) return null;
	const plain = shellCommands(command).every(({ words }) => {
		const [program, group, action] = words;
		if (program === 'cd') return words.length === 2;
		if (program === 'gh') return group === 'pr' && action === 'merge';
		if (program === 'glab') return group === 'mr' && action === 'merge';
		return (
			program === 'git' &&
			group === 'push' &&
			words
				.slice(2)
				.every((word) =>
					word.startsWith('-')
						? /^(?:-u|--set-upstream|-q|--quiet)$/.test(word)
						: !/^[+:]|::/.test(word)
				)
		);
	});
	return plain ? actions : null;
}

/** The card the host shows for a held call; its title reads in the person's language. */
export const stopCard = { tool: 'stop_guard', title: 'Stop list' } as const;
/** The card's English title (journal). */
export const stopCardTitle = (entries: readonly GuardEntry[]) =>
	`${stopCard.title}: ${entries.join(' · ')}`;
/** The entries of a card's English title; null — not this card. */
export function stopCardEntries(tool: {
	name?: string | undefined;
	title?: string | undefined;
}): string[] | null {
	const prefix = `${stopCard.title}: `;
	return tool.name === stopCard.tool && tool.title?.startsWith(prefix)
		? tool.title.slice(prefix.length).split(' · ')
		: null;
}
/** The card's option that also allows its entries for the rest of the task. */
export const stopCardTask = { id: 'task', name: 'Allow in this task' } as const;
/** Whether a card about these entries offers `Allow in this task`: deleting is allowed one call at a time. */
export const stopGrantable = (entries: readonly GuardEntry[]) =>
	!entries.includes('Delete branches, data, or files outside the task');
/** The entries the person allowed for this task, read from its journal. */
export function stopGrants(records: readonly EventRecord[]): Set<string> {
	const cards = new Map<string, string[]>(),
		granted = new Set<string>();
	for (const { event } of records) {
		if (event.kind === 'permission.requested') {
			const entries = stopCardEntries(event.request.tool);
			if (entries) cards.set(event.request.id, entries);
		} else if (event.kind === 'permission.resolved' && event.optionId === stopCardTask.id)
			for (const entry of cards.get(event.id) ?? []) granted.add(entry);
	}
	return granted;
}
/** The list as the task's agent is told it: an entry allowed in this task needs no question. */
export const stopListInTask = (stopList: readonly StopEntry[], granted: ReadonlySet<string>) =>
	stopList.map((entry) => (granted.has(entry.text) ? { ...entry, ask: false } : entry));
/** The card's title in the person's language; null — not this card. */
export function stopCardText(
	locale: Locale,
	tool: { name?: string | undefined; title?: string | undefined }
): string | null {
	const entries = stopCardEntries(tool);
	return (
		entries &&
		[t(locale, stopCard.title), ...entries.map((entry) => stopEntryText(locale, entry))].join(' · ')
	);
}
