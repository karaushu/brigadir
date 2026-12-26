# Tasks

A task is one unit of agent work inside a project: a prompt, the repos it may touch, an isolation mode, and one agent session (or a crew, see [Crew](crew.md)). This file covers the task model and its states, how a task is created and started (the New task sheet, fast start, backlog, quick tasks, agent proposals), how its workspace is prepared and locked, and how it ends (stop, delete, worktree removal, archive, and cleaning up old branches and worktrees).

<a id="task-model"></a>
## Task model

A task is stored as `projects/<projectId>/tasks/<taskId>/task.json` (`{schemaVersion: 1, task}`, pretty-printed with sorted keys) under `~/.brigadir/`. The type is `AgentTask` in `packages/core/src/workspace.ts`. Fields that matter for this file:

| Field | Meaning |
| --- | --- |
| `id`, `projectId`, `title`, `status` | Identity, display title, state (see [States](#task-states)). |
| `prompt` | The first message; may be empty (a backlog task can be a name only). |
| `provider`, `transport` | `claude` \| `codex`; `gui` \| `terminal` ([CLI tasks](terminal-and-cli-agents.md)). |
| `launch` (`TaskLaunch`) | `isolation` (`in-place` \| `worktree`), `branch`, `branchAuto`, `baseRef`, `setupCommand`, `copyEnvFiles`, `scopes[]` (`ScopeChoice`: `id`, `name`, `kind`, `selected`, `path`, `worktreeOf`), and for in-place starts `switches[]` / `pull[]`. |
| `preparation` | `{state: 'preparing' \| 'failed' \| 'ready', step, error?}` while/after the workspace is prepared. |
| `blockedBy` | Task keys holding the locks this queued task waits for. |
| `after` | `{id, title}` of the task this backlog task [starts after](coordinator.md#task-order), or `null`. |
| `launchOptions`, `modelName`, `effortName` | Model/effort/mode picked before start; applied with `setOption` before the first prompt. |
| `attachments[]` | Attachments of a backlog or new task sent with the first prompt. |
| `hasStarted` | The journal has a `turn.started`. |
| `continuesTaskId` | Relay source (one-way link, see [Relay](#relay)). |
| `originTaskId` | The task whose agent proposed this one with `create_task`. |
| `startedBy` | `{bot, trigger?, chat?}` — the [bot](bots.md#bot-tasks) that started the task; the header and card read `Started by <bot>`. |
| `relaySelection`, `relayIssue` | Which relay attachments were chosen; `summary-failed` \| `source-unavailable`. |
| `archived`, `completedAt` | See [Archive](#archive). |
| `agentRole` | The role a solo agent works as: `{templateId, name, instructions}`, a snapshot taken at creation ([Role](#sheet-role)). |
| `crew`, `crewTaskId`, `crewNodeId`, `parentTaskId` | Foreman snapshot and worker links ([Crew](crew.md)). |
| `scheduleRun` | A run of a schedule ([Schedules](notifications-slack-notes-and-schedules.md)). |

Manual title and pin are **not** in `task.json`: main owns them in `~/.brigadir/task-labels.json` keyed by project/task, because a live host may rewrite `task.json` at any moment. The workspace snapshot, search, header, menus, Active agents and notifications show the manual title over `task.json`. `Rename task` rejects empty or multi-line names and keeps the input on a failed write; an unknown schema in the file is never overwritten. A title typed on the sheet is the manual title and always beats the auto title derived from the prompt.

Task-directory files: `task.json`, `events.jsonl` (normalized journal), `host.json` / `host.lock` (live host), `worktree.json` (worktree manifest), `worktree-released.json`, `worktree-setup.log`, `relay.json`, `attachments/<id>/`. Data-wide: `scope-locks.json`, `launch-queue.json`, `task-labels.json`, `drafts/`. Per-project launch defaults live in `projects/<projectId>/workspace.json`.

`task.json` writes inside one process are serialized per file (`SessionStore`): every read-modify-write waits for the previous one, so a status write at `turn.completed` cannot drop a concurrent `launch` update.

<a id="task-states"></a>
## States

`TaskStatus`: `backlog`, `queued`, `preparing`, `working`, `needs-you`, `done`, `interrupted`, `failed`, `rate-limited`, `completed`.

| State | Meaning |
| --- | --- |
| `backlog` | Saved intent; nothing is initialized (no host, session, worktree, locks, baselines or journal). Set only by the person. |
| `queued` | Waits for a concurrency slot or a scope lock (`blockedBy`). Never means "started without a prompt". Sidebar line: `Waiting for the repo` when lock-blocked. |
| `preparing` | Worktree or in-place preparation runs (`preparation.step`). |
| `working` | A turn runs. |
| `needs-you` | A permission, a question, a plan, a task proposal or a [crew merge stopped at a conflict](crew.md#open-merge) waits for the person. The most important state: it is never hidden. |
| `done` | The turn ended; the host may still be alive and waits for the person. |
| `interrupted` | Stopped by the person. |
| `failed` | Start, preparation or agent failure. |
| `rate-limited` | Subscription limit hit; resumes at reset. |
| `completed` | The person marked it completed (menu / [row actions](#row-actions)), or [the merge of its pull request](#merge-completes) did. |

Rules:

- Agents never write `backlog` or `completed`.
- `needs-you(permission)` is a protocol fact; a "question" in plain end-of-turn text is a heuristic on top of a finished turn.
- Orthogonal markers: unread (`hasUnread`) and unreviewed changes (`hasUnreviewedChanges`: done with a non-empty diff not yet opened). Their presentation is in [Sidebar](sidebar.md).
- A GUI start that did not send a first prompt (empty or whitespace-only) and is still `queued` after `start()` becomes `done`: the host is up and the person writes next. CLI tasks keep the status their hooks report.
- Stop on a backlog task never marks it `interrupted`: nothing was running, and the intent must stay in the backlog.

<a id="task-phases"></a>

### Phases

A phase says where a task is on its way; the state says what its agent does. It is derived (`taskPhase` in core), never stored.

| Phase         | When (first match)                                                                             |
| ------------- | ---------------------------------------------------------------------------------------------- |
| `Backlog`     | the state is `backlog`                                                                         |
| `Completed`   | the state is `completed`                                                                       |
| `Snoozed`     | the person [put the task off](#task-later)                                                     |
| `In review`   | the task's pull request ([which one](sidebar.md#pr-line)) has a [review state](#review-states) |
| `In progress` | everything else                                                                                |

<a id="review-states"></a>

### Review states

GitHub has no "in review" state, so it is read from what people and bots did (`prReviewState`). Only an open, non-draft pull request has one.

| State                   | When (first match)                                                                                                            |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `In review`             | a reviewer other than the author commented, approved or requested changes, or a bot has read the pull request or reads it now |
| — (stays `In progress`) | checks fail or run, or the pull request has conflicts: there is nothing to review yet                                         |
| `Awaiting review`       | nobody has started; the [PR line](sidebar.md#pr-line) names whom it waits for                                                 |

A started review keeps the task `In review` while its fixes are checked.

<a id="merge-completes"></a>

### A merge completes the task

When GitHub reports the merge of a task's pull request, main moves the task to `completed` (`mergedTaskPR`, on every read of the pull requests).

- The agent is `done` and no other pull request of the task is open. A task at work, stopped or failed stays as it is; it completes on the read after its turn ends.
- Only the person's tasks: not a crew's worker, not an agent of a pull request, not an archived task.
- Once per pull request (`mergedPR` in `task.json`): a task the person takes back stays in progress.
- A merge older than three days completes nothing, so an old task the person left open stays open.

<a id="launch-sheet"></a>
## New task page

One page (`NewTask.tsx`) serves New task, Edit task (backlog), Duplicate task, Continue in a new task, schedule creation, a bot suggestion (project, title and evidence), a task from a note, a to-do or a [Slack conversation](todo-and-slack-inbox.md#slack-inbox-to-task), and "Task options…" from an agent proposal.

<a id="new-task-page"></a>
### The page

- It fills the main area; the sidebar beside it stays in use. It is not a modal: going anywhere else (a task, a project, a section) closes it, and closing it shows what stood there before.
- `Esc` (the shared `PopupClose` at the end of the title strip, or the key) closes the page. An open menu, list or dialog takes the key first; while the task is being created the key does nothing.
- The title strip is the project screen's, 48 px: the edit glyph, `New task` or `Edit task`, and for a plain new task `The draft is kept` in `--fg3`.

<a id="new-task-draft"></a>
### The draft

- A plain new task keeps its text, name and attachments when the page closes, one draft per project, until the task is created or the window closes. The next `New task` in that project opens on it. The settings are not part of the draft.
- An edit, a duplicate, a continuation, a proposal, a note and a to-do open on their own text and leave no draft.
- Choosing another project carries the text and the name there; a project with a draft of its own opens that one, and this draft stays with its project. While files are attached the project does not change: they lie in this project's draft.

<a id="sheet-layout"></a>
### Layout

- The middle: a 780 px column at most. The heading `What do we do in` with the project after it (20 / 600), a popup of all projects with their icons when there is more than one; `The task in` with the project's name for an edit and a continuation.
- Under it the composer's island ([Composer](composer.md#island)). Top to bottom: where the task comes from (a band for a continuation, a note, a proposal), the task name (15 / 600, no box, placeholder `Task name (optional)`), the prompt, the rule of a later or repeated start, the row of buttons, the [summary](#new-task-summary).
- Prompt: the shared CodeMirror prompt editor, 13.5 / 21, at least 84 px, growing to 40% of the window and scrolling inside. Markdown is rendered in place; markers hide except on the caret line. `@` inserts mentions (files of selected repos and folders, crew nodes when a named crew is chosen, agents `Claude` / `Codex`), shown as pills; mentions go to the agent as paths or English template names ([Composer](composer.md)).
- The row of buttons, M 28: `+` ([Attachments](#sheet-attachments)), the model, the effort, the autonomy, then at the right `All settings` and the [start button](#new-task-start). The model's popup lists the chosen agent's models and, under `Agent`, the other enabled agent. A named crew has no model and effort of its own here.
- A line under the card says which key starts the task and that files can be pasted or dropped. Errors stand there too.
- A task can be created with only a name (backlog) or only a prompt. Focus opens in the prompt.

<a id="app-links"></a>
### Links to Brigadir

A `brigadir://` link opens the app from a page, a README or another program. Anyone can write one, so a link only shows something: it starts, creates and sends nothing.

| Link | What it opens |
| --- | --- |
| `brigadir://new?prompt=…&name=…&project=…` | The New task page with this text, name and project. Every part is optional; the values are URL-encoded. |
| `brigadir://task/<projectId>/<taskId>` | The task. |

- The task starts only with the page's own button or key. The focus goes to the page's heading, not to the prompt, so a key meant for something else does not start it. Its band says `From a link. Read the text before you start.`
- The link sets the text, the name and the project, nothing else: the agent, the autonomy, the isolation and the repos stay the project's own, and other parameters are ignored.
- The text shows everything the agent gets. Characters that draw nothing or change the direction of the line are removed, and long gaps close up. A text over 8000 characters is refused, not cut.
- `project` is a project's name in any case. Without it the page opens in the current project. An unknown name does the same and says `No project “<name>”. Choose one on the page.` The project can be changed on the page; the text goes along.
- While a New task page is open, the link waits until it closes: `Close this page to open the link`. A newer link replaces the waiting one.
- Anything else says `Brigadir cannot open this link`; a missing task, `The task from the link was not found`; no projects, `Add a project to open the link`.
- The link opens in this computer's window, which comes to the front. The app does not have to run: the link starts it. After the start the person lands in the new task, as after a plain one.

<a id="new-task-summary"></a>
### The summary

Three equal cells at the foot of the card say what happens after the start. Each opens its own settings in a popover and says `changed` in the accent when they differ from the project's.

| Cell | Says | Opens |
| --- | --- | --- |
| `Who does it` | `Auto`, `Auto · <role>`, the crew's name, `<agent> · CLI`, or the source task of a continuation (closed there) | Crew, its setup and members, role |
| `Where it works` | `Own copy from <ref>` or `In the project folder` | Isolation and its fields |
| `Repos and folders` | The names of the selected ones | The chips |

<a id="new-task-settings"></a>
### All settings

<a id="sheet-rail"></a>
`All settings` opens a 340 px column at the right of the page with every setting at once; below a 1000 px window it stands under the card. A setting is one row: its name on the left, its control at the right end. A 5 px accent dot stands before a setting that differs from the project's own; `Reset changes` returns all of them. The controls are the same as in the summary's popovers.

| Section | Rows |
| --- | --- |
| `Who does it` | `Crew`: `Auto` ([Auto](crew.md#auto)) first, then under the label `Crews` the library's crews (the built-in `Review crew` and the person's own, own ones with the edit glyph and their size tail). Disabled on `Auto` while `Transport` is `CLI`, with the hint `A CLI task runs one agent.` |
| | `Role`: `No role` first, then the agent templates ([Role](#sheet-role)). |
| | `Agent` (a segment, with the subscription limits button), `Model`, effort, mode, Fast mode and the agent's other options. |
| | `Autonomy`: `As in Settings · <level>` first, then the levels ([Autonomy](autonomy.md#task-level)). Not shown while `Transport` is `CLI`. |
| | `Transport`: `GUI` \| `CLI`. |
| `Where it works` | `Isolation`: `No isolation` \| `Worktree` (data value `in-place` / `worktree`) with one line on what it means. Worktree only: `From` (the base ref), `Branch name` (empty = auto, placeholder `brigadir/auto`), `Setup command`, `Copy .env`. No isolation only: a `Branch` group per git repo (current branch, switchable before start; pull and dirty-tree handling, see [Git](git.md)). |
| `Repos and folders` | Chip row (see [Repos](#sheet-repos)). |
| `When` | `Now` \| `Later` \| `Repeat` ([Start](#new-task-start)); not for an edit and a continuation. |

A named crew replaces `Role`, `Agent`, its options and `Transport` with the crew under the popup (`Set up`, the crew tree with provider marks and models); a crew always runs in the GUI. Choosing a crew switches isolation to `Worktree`. The choice is not remembered ([Choosing the crew](crew.md#launch)). Details: [Crew templates](crew-templates-and-editor.md).

- Starting isolation: `Worktree` for `Auto` on GUI, for a named crew (hiring and crews need a worktree, [Isolation](#isolation)) and for a task whose autonomy lets the agent open the pull request ([Autonomy](autonomy.md#worktree)); for `CLI` it comes from `agents.isolation` (Settings ▸ Agents). It is never the last choice in the project.
- Repos, isolation, base ref, setup command and `.env` copying are remembered per project (`workspace.json`); a caption at the column's end says so. The branch is generated per task and never becomes a default. The crew is not remembered; a `crewTemplateId` that older data keeps in `launchDefaults` is ignored and dropped on the next save.
- Git refs (branch, setup command, base ref) are mono 11.5. Popups are filled field popups and show `PopupMarks` (✓).
- A project with no git repo shows `A Git repository is required for worktree isolation.` in red under the isolation.

<a id="sheet-role"></a>
### Role

An `Auto` task can give its agent a **role**: an agent template from the library, so a task that is only documents, only tests or only a look at a screen goes to a specialist without a crew.

- The popup lists `No role` (the default: an agent with no role text), then every template of the library that is not a foreman, built-in ones first, in the library's order. Each item carries the template's glyph: code for one that writes, review for a checker.
- Picking a template that has a provider sets the page's provider, model and effort to the template's; the person can change them after. A template without a provider, or with a provider turned off in Settings ▸ Agents, leaves the page's agent as it is. `No role` changes nothing.
- A checker (a template with reviewer rights) writes no code: the task gets `readOnlyAgent`, takes no repo lock and runs in the GUI, so `Transport` is not offered. It hires nobody (it gets no `auto`, and an Auto task edited to a checker's role runs as a solo checker) and reports what it found to the person.
- The role is a snapshot (`agentRole`): the task never reads the library again. It is not remembered for the project: the next page opens with `No role`. Edit task and Duplicate task open with the task's role. In the edit page a role whose template is gone stays chosen by its name; a duplicate of such a task opens with `No role`.
- Schedules and Continue in a new task have no role control.
- The role text goes to the agent in the session brief ([What the agent is told](#agent-context)).

<a id="sheet-team"></a>
### More agents

`Add agent` under the text gives an `Auto` task more agents or a whole saved crew: [Several agents on one task](team.md#adding).

<a id="sheet-model"></a>
### Model and effort

- The model popup lists exactly the provider's catalog (first item selected); there is no synthetic `Default` item. The catalog is the same as for crews and the backlog card (`templates:catalog`).
- If no task taught the catalog yet, the app probes the agent (`probeAgentCatalog`): starts the transport in a temporary folder, reads `session.started`, closes it — no prompt, task or journal. The result is cached for the app run; a failed probe is forgotten after five minutes. While loading, the same popup is shown disabled with `Loading`; if the agent never answers, the control disappears.
- Changing the provider resets the model pick. Choices go to `launchOptions` and are applied at session start. Effort levels per model: [Agents and providers](agents-and-providers.md).

<a id="sheet-base-ref"></a>
### Base ref

A searchable popup, not a text field. List: `for-each-ref refs/heads refs/remotes` of the **root** repo, sorted by last commit date, without `*/HEAD`, at most 60 (`listRefs`). A remembered value that no longer exists stays first rather than being silently replaced. The list scrolls on its own and opens where there is room; the search field `Search branches` on top handles arrows, `Enter`, `Esc`; empty result `No branches match`. In a monorepo the one base name is tried in every root during preparation; a root other than the project's own whose remote and local refs lack that branch starts from its own default (below) instead of failing the task (`apps/couriers` on `master` while the project starts from `main`). A project with no remembered base starts from its root repo's default: the remote's default branch (`origin/HEAD`), else `origin/main` or `origin/master` when they exist, else `HEAD` (a repo without a remote starts from its checkout).

<a id="sheet-repos"></a>
### Repos and folders

- One chip row: a selected repo is `× name`, an unselected one `+ name`. Order is the project's discovery order, root first, and never jumps on selection.
- Folders from outside the project stand in the same row with a folder glyph; an external git repo carries `↗`, a folder without git carries `no git` (read-only).
- Repo chips are mono 11. `Add folder` (a chip with no fill and a 1 px `--line2` ring, 11.5, last in the row) opens the system folder picker. The folder joins **this task only**; project launch defaults include only repos under the project root. A just-added chip shows an accent ring that fades in about 2 s.
- A selected repo always takes a lock (see [Locks](#locks)), so the lock conflict check runs whenever a repo is chosen.
- Repo selection model, discovery and read-only rules: [Projects](projects-and-board.md).

<a id="sheet-attachments"></a>
### Attachments

`+` ▸ `Attach files`, `⌘V` and drag from Finder onto the card (the settings column does not accept drops). Same paste kind detection, main-side path (`attachment:paste`, `attachment:paths`) and limits as the composer: **10 attachments, 8 MB total, images up to 4 MB**. Attachments render as pills/thumbnails inside the text. `+` ▸ `Description from a .md file` inserts the text of a `.md`/`.markdown` file (≤ 1 MB) at the caret, once — the file is not linked or attached.

Storage: for a task that does not exist yet, files go to `drafts/<projectId>/<draftId>/attachments/`; creating the task moves them into the task (`rename`). Closing the page keeps the files of a [kept draft](#new-task-draft) and deletes any other; leftovers are removed at app start. Task attachments live in `attachments/<id>/` with metadata in `task.json` `attachments[]`. An attachment removed in the edit page leaves the list; its file stays until the task is deleted.

<a id="sheet-footer"></a>
<a id="new-task-start"></a>
### Start

A split button. Its main part starts the task (`Start`, `Starting` while busy); it reads `Add to backlog` when the page was opened to add one, and `Schedule` when a time is set. Its menu `How to start`:

| Item | What it does |
| --- | --- |
| `Start now` | Starts at once. With a time set, removes the time instead. |
| `Add to backlog` | Creates the task without starting it. |
| `Later`, `Repeat` | Put the rule in words on its own line of the card; the line opens the schedule editor and `×` returns to a start now ([Schedules](notifications-slack-notes-and-schedules.md#schedules)). Not for an edit and a continuation. |

An edited backlog task has two buttons instead: `Start task` (saves, then starts) and the primary `Save`.

<a id="fast-start"></a>
## Fast start

`⌘N` (File ▸ New task) or `+` on a project opens the page with focus in the prompt; typing and `⌘↩` starts an `Auto` task with the project's defaults, `↩` is a new line. Nothing on the page lengthens this path: every setting is pre-filled. Prompt templates are not a feature: `/command` text is passed to the agent, which runs its own custom commands.

<a id="branch-names"></a>
## Branch names

- Empty branch field = auto: the agent names the branch at the preparation step (one-shot call, 2–4 English kebab-case words, `branchFromAnswer`); see [Git](git.md). Until then the task holds a derived name (`withAutoBranch`, `branchAuto: true`).
- Derivation (`deriveBranch`, `suggestedBranch`): ASCII only, `brigadir/<slug>` from the title, else the prompt; Ukrainian text is transliterated by the national table (KMU 2010); stop words of both languages are dropped; one-letter words are dropped except digits; up to 6 words / 48 chars. Without usable words: `brigadir/task-<6 chars of id>`.
- Crew worker branches: `<foreman branch>-<agent>`, with `-2`, `-3` only on collision.
- Validity is checked by the app before start (`Enter a valid ASCII branch name.`), not by git at `worktree add`.

<a id="isolation"></a>
## Isolation

| Mode | Where the agent writes | Locks |
| --- | --- | --- |
| `No isolation` (`in-place`) | The project's working trees on their current branches (optionally switched/pulled before start). | Takes a write lock on every selected repo. |
| `Worktree` | `~/.brigadir/worktrees/<projectId>/<taskId>`: one worktree tree for all roots, outside every repo. | Takes no source locks. |

A worktree task's root is used by the host, files, editor, terminals and snapshots. Managed nested copies keep the source scope's kind; other nested worktrees are not discovered as scopes.

- An `Auto` task on GUI starts in `Worktree` on the page when the project has a git repository: hiring workers needs one, since workers start from the task's branch ([Auto](crew.md#auto-isolation)). A project without one starts from Settings ▸ Agents ▸ `Isolation`. The person may pick `No isolation`; when such a task hires, the host moves it into a worktree first, with its own changes ([Moving into a worktree](#worktree-move)). A CLI task starts from Settings ▸ Agents ▸ `Isolation`.

<a id="worktree-preparation"></a>
### Worktree preparation

Order is fixed: **root → submodules → nested repos → `.env` copy → setup command**. In a fresh root worktree, submodule folders exist as empty gitlinks and `git worktree add` refuses a non-empty folder, so the reverse order is impossible.

- A branch is created in **every** repository (root, each submodule, each nested repo), selected in the task or not, so a repo outside the task stays visible in the worktree and can be added later ([repo selection](projects-and-board.md#repo-selection)).
- The root and the repos in the task start at the base (`baseRef`, fetched from `origin` when it names `origin/…`); a repo in the task other than the project's root that lacks that branch starts from its own default ([Base ref](#sheet-base-ref)). A repo outside the task fetches nothing and never takes the base, whose branch may not exist there: a submodule starts at the commit its prepared parent records for it (its own `HEAD` when that commit is not in the submodule), an independent nested repo at its own `HEAD`. A repo outside the task never fails the preparation: when it is unavailable, already holds the branch or cannot be copied, it stays out of the worktree, and a failed `.env` copy into it is skipped. A fetch of the base does not recurse into submodules; each repo fetches for itself.
- A durable manifest (`worktree.json`) records the copies. On a first run an existing branch is rejected (`Branch already exists in <repo>`); a retry after partial failure reuses the copies of its own manifest; after `Remove worktree` the branch named in `worktree-released.json` is accepted in the repos whose copies held it (listed there), any other existing branch is still refused. When that branch was deleted in the archive's [Branches](#branch-cleanup) view, it is recreated at the SHA logged in `branch-cleanup.jsonl` if the commit still exists, else from the task's base.
- Preparation is a task state (`preparing` with `preparation.step`), not a modal spinner. The task window shows `Preparing workspace` with the current step: `Naming the branch`, `Switching the branch`, `Pulling from origin`, `Creating working copies`, `Copying .env`, `Running setup`; plus `Cancel` and, after failure, `Retry`. A start waiting for a slot shows `Waiting for a free slot.`
- `Setup log` (soft disclosure button) shows `worktree-setup.log`, polled every second while preparing: raw host output with `--- time ---` markers, no wrapping (horizontal scroll), mono 11 / 18 on a `--tint` plate of radius 10, bounded size. The preparation view is 24 / 28 / 26 px in: the title 15 / 20 / 600, the step 12.5 `--fg2`.
- Setup failure → preparation `failed` with `Setup command failed (<code>). See worktree-setup.log.`; the copies are already usable and stay.
- The setup supervisor kills its process group if the controlling process dies; its kernel identity is recorded before the shell starts, so a retry never overlaps a still-exiting previous command.
- Removal walks copies in reverse order, leaves source files and branches, refuses to traverse symlinks, and never adopts an unregistered existing folder as its own.
- `.env` copying: [Git](git.md). An interrupted preparation is recovered at app start.

<a id="worktree-move"></a>
### Moving a running task into a worktree

An `Auto` task without isolation that hires is moved into a worktree in the middle of the task ([Crew](crew.md#auto-move)): the same preparation as above, each repo from its own `HEAD`, then only the task's own changes (by snapshots) move from the project folder into the copies; what was dirty there before the task stays, and the project folder returns to its state at the task's start. After the switch the task is a worktree task in every respect: `launch.isolation` is `worktree`, the composer and the sidebar card show `Worktree · <branch>`, its diff counts from the worktree's start (`changeBase` = the `move` checkpoint), it holds no repo locks, and `Remove worktree`, the PR and archiving work as for any worktree task. The person starts the same move with [Move to a worktree](#move-to-worktree); nothing else moves a task between isolation modes.

<a id="move-to-worktree"></a>
### Move to a worktree

The person frees the project folder for other work: `Move to a worktree` moves a running solo or `Auto` task that works in the project folder into a worktree of its own. It is exactly the move an `Auto` hire makes ([Crew](crew.md#auto-move), steps 2–8): one implementation with two starters, the hire and the person.

- **Where.** The task's context menu in the sidebar ([Sidebar](sidebar.md#task-menu)), the `Task repos` popover of the environment line under the composer (where the branch stands, [Composer](composer.md)), and File ▸ `Move to a worktree` in the menu bar, which also makes it an action of Search Everywhere ([Menus](search-menus-and-commands.md#menu-structure)). No default shortcut.
- **For which task.** A task without a worktree whose project folder is a Git repository. Refused with the reason, in the menu as a disabled item and from the host as an error:

| Case | Reason |
| --- | --- |
| A crew worker, a reviewer, a named crew's foreman | `Only a solo or Auto task moves into a worktree.` |
| The agent runs in the terminal | `A task in the terminal cannot move: its agent would stop.` |
| A task that is preparing, queued or already moving | `The task cannot restart now.` |
| The project folder has no Git repository | `The project has no Git repository.` |
| The task already has a worktree | not shown |

- **When.** At once when no turn runs; the host starts for a task whose host sleeps. While a turn runs the move waits for it to end: the chat row reads `Waiting for the turn to end` with `Cancel`, and the composer queues the person's messages as during any move. `Cancel` drops a waiting move (row `Move to a worktree cancelled`); once the move started it cannot be cancelled.
- **What.** The `workspace` chat row in its states (`waiting`, `moving`, `moved` with or without paths that stayed, `failed`, `cancelled`) with the lines of what the restart stopped ([Crew](crew.md#auto-move)), the same failure rule: nothing is lost, the task stays in the project folder, the reason is shown. After a move the agent's next prompt starts with one English sentence naming the worktree's path and branch and the paths that stayed, so it works there; no turn starts for it.
- The journal event is `workspace.move` with `by: 'person'` and no `hireId`; the move a task's [autonomy level](autonomy.md#worktree)
  asks for is the same move with `by: 'autonomy'`, started before the task's next turn, never waiting and with no `Cancel`.

<a id="agent-worktrees"></a>
### Worktrees the agent creates

A git worktree the agent makes itself joins the task, so the diff, the snapshots, the host's reviews and the review before the PR cover the work in it.

- **The look.** After every finished tool whose input names `worktree`, at the end of every turn and when the host starts, the host lists the linked worktrees (`git worktree list`) of every writable git repo of the task. A worktree it has not judged yet is judged once (`agent-worktrees.json` in the task's folder keeps what it judged and what joined, so a restart judges nothing twice).
- **Whose it is.** The creating process is not known, so the host goes by time and by what the agent ran:
  - never joined: Brigadir's own worktrees (under `~/.brigadir/worktrees`: tasks, crew workers, reviewers, moves), worktrees inside the project folder (discovery owns them), a worktree another task already holds as a folder, and a worktree made outside this task's turns;
  - joins without asking: a worktree made surely inside one of the task's turns when a tool of that turn named `worktree`, its folder or its branch. When it was made: its git folder's birth time (exact), else the first entry of its `HEAD` reflog (whole seconds). A turn runs from `turn.started` to its end; a turn cut by a host that went down ends with its last journaled record, so the downtime is nobody's turn;
  - asks: a worktree made during a turn without such a tool, one whose time may lie on either side of a turn's edge (the reflog's rounding), or one whose time git does not tell. A card `Add worktree <name> · <branch> to the task` with `Allow` and `Deny`, title and buttons in the person's language; `Deny` leaves it out for good. A card left unanswered when the host stops is asked again at its next look.
- **Joining** is `add_folder` without the card; a window that attaches later makes the host look again, and a join cut by a stop is finished at the next look ([Projects](projects-and-board.md#folders-mid-task)): the folder joins `launch.scopes` (with a lock for a task without isolation), the write policy and the repo manifest at once, and the ACP roots from the next turn. Its diff counts from the commit the worktree was made at (its first `HEAD` reflog entry, else its branch's first entry, else where it forks from the repo's `HEAD`), not from the moment it joined: a `join` checkpoint holds that commit's tree, then the folder is captured, so commits and edits the agent made there before the join are the task's ([Diff and review](diff-and-review.md#snapshots)).
- **The row.** `worktree · <name> · <branch> · joined the task` (`· you allowed it` after a card); for a checkout of the root's repo the row adds `holds the task’s work`.
- **The task's branch.** A joined checkout of the task root's repo (same `git-common-dir`) gets `worktreeOf` = root id, whether it joined by itself or by the person's `Add folder` or `add_folder`. From then on its branch is the task's branch: the composer footer and the sidebar card show `Worktree · <its branch>`, the Diff and Repos show both repos (the root keeps its own changes, if any), a review reads the joined worktree's tree in place of the root's ([Reviews](reviews.md#reviewer-sessions)), and `Create PR` offers the joined branch; the root's own PR card stays only while the root has changes of its own in the task ([Pull requests](pull-requests-and-ci.md)). The newest such checkout wins; when it disappears the root's branch returns.
- **Gone again.** A joined worktree the agent removes (`git worktree remove`), or one git still lists whose folder is gone (after a restart too), leaves the task (the host joined it, so the host lets it go; an unavailable folder the person added stays theirs to remove, [Projects](projects-and-board.md#external-folders)), with a row `worktree · <name> · removed` and either `branch <branch> kept` (its commits are still there) or `branch deleted`. Its snapshots stay in the task's history; the roots follow at the next turn.
- **The brief** tells the agent that a worktree it makes joins the task when its turn ends, so it need not tell the person where the work is (`worktreeBrief`).

<a id="agent-context"></a>
### What the agent is told

- Scope boundaries go structurally through `additionalDirectories` of the session.
- An English repository-context block (type, branch, writable/read-only) is added to the first GUI prompt or the initial CLI prompt. User files such as `CLAUDE.md` are never edited.
- A task with a role starts its session brief with the role: one sentence that the agent works alone and answers to the person, then the role text. For a built-in template the text is its solo variant (`soloInstructions` in `packages/core/src/solo-role.ts`): what the role does, without the crew tools; a developer reports which checks it ran and what they showed. For an own role it is the solo text of its rights (Developer's or Reviewer's), then the role's Instructions as written, with a sentence to turn to the person wherever they name a foreman, a crew or crew tools. A checker is also told it changes no files.
- Read-only repos: the policy layer rejects writes; writes that bypass it through shell commands are caught by snapshots and surface as the notice `The task only reads these repos, but files in them changed during the turn.`
- Commit and push across submodules run in dependency order (submodule before parent): [Git](git.md).

<a id="locks"></a>
## Locks and conflicts

<a id="lock-registry"></a>
### Lock registry

- One registry for all projects, `~/.brigadir/scope-locks.json`, keyed by canonical scope paths (`LockHolder`: `key`, `title`, `acquiredAt`).
- Mutations are serialized by `flock` in a child helper whose stdin belongs to the controlling process; EOF releases the system lock. The guard file is never deleted. Main and host wait asynchronously.
- A conflicting claim takes nothing; an explicit override records both owners. Corrupt or newer-schema JSON and a failed process-identity read are never overwritten.
- Owner identity = PID + kernel start identity + random instance. A small C helper reads `sysctl(KERN_PROC_PID)` on macOS; Linux reads `/proc` start ticks with the boot id. Records without kernel identity are released only when the PID disappears. Why: a reused PID must not make a dead lock look alive.

Who holds a lock:

- Main checks locks before start; the host repeats an atomic claim before creating the agent, so two racing starts cannot both write.
- An idle GUI host keeps its lock until it stops. Stop, park and delete end the host and release the lock. A GUI host with nothing to do stops after 15 min (`hostIdleMs`), as after Stop; the next message resumes the session. A CLI task releases its lock when its process exits.
- Refreshing an unchanged PR record writes no journal event and does not reset the idle clock (`samePullRequest` compares fields, not serialized JSON), so a `done` task's host can fall asleep and free its lock.

<a id="lock-conflict"></a>
### Lock conflict dialog

Shown at launch (and when a busy repo is chosen), before anything starts. Title `Repo is busy`; one line per owner: "`<repo>` is busy with the task **X**. Locked N min ago." — N counts from that owner's `acquiredAt`, not from the task's start.

| Option | Effect |
| --- | --- |
| `Isolate in a worktree` | Separate repo copies without locks. Disabled with `This task has already used its workspace. Create a new task to use a worktree.` when the task cannot switch. |
| `Wait in queue` | `queued` with `blockedBy`; starts by itself when the repo is free; a dead owner is noticed within 3 s. |
| `Work despite the lock` | Override for this one launch. Both tasks write to one repo; their diffs mix; both show the contention marker. |
| `Cancel` / `Esc` | Nothing starts; focus returns. |

- Look: the shared dialog (`ui/ModalDialog`) with the amber warning glyph before its name. The owners read 13 / 20 with the repo in mono. The options are `--tint` cards of radius 10 (9 / 12 inside, 6 apart, 12.5 / 600 title over 11.5 / 16 `--fg2`), the whole card `--tint2` under the pointer; the override's glyph is amber.
- There is no "don't ask again": this is the one place where a silent default is dangerous.
- While an override lasts, the repo is **contended**: both tasks carry the amber contention chip in the composer footer and the repo group header ([Notice chips](notifications-slack-notes-and-schedules.md)); the scope heading shows the lock marker with its owners.

<a id="launch-queue"></a>
### Launch queue and concurrency

- `agents.maxConcurrent` (Settings ▸ Agents ▸ `Concurrent agents`; `null` = `Unlimited`, max 99). Starts beyond the limit wait as `queued`. Backlog tasks occupy no slot.
- The queue is durable (`launch-queue.json`) and resumes after restart. An observer runs every 3 s **only while someone waits**, because slots and locks free up without any action of ours (an owner may just die). A busy head is skipped. A start counts as an occupied slot for 15 s until its status is visible.
- Two different queues: the prompt queue inside a task ([Composer queue](composer-steering-queue-and-ghost.md)) and this task queue.

<a id="backlog"></a>
## Backlog

- `Add to backlog` on the page saves the task as `backlog`. Nothing is initialized; the tree snapshot is taken at `Start task`, as for any task. A backlog task holds no lock and no concurrency slot.
- `Start task` (card menu, board, edit page) runs the same launch path as New task from the stored state (prompt, options, repos, crew, attachments) — there is no second launch code. An empty stored prompt is not delivered and never clears what the person typed in the composer. The composer of a task that has not run shows the stored prompt; it empties once the host takes that prompt — as the first turn, or into the prompt queue when the turn has to wait (a [move to a worktree](autonomy.md#worktree) first, a held workspace).
- Empty-task cleanup (`prompt` empty) never removes a backlog task.
- Only the person creates backlog tasks; crew workers are never in the backlog.
- The project screen shows backlog as its own last section, after recent tasks, outside the `⌘J` attention queue; the sidebar has no backlog chip — the card itself (open outline) carries it. See [Projects and board](projects-and-board.md), [Sidebar](sidebar.md).

<a id="backlog-edit"></a>
### Editing a backlog task

- `Edit task` exists only for a backlog task the agent has not seen (`!hasStarted`). It opens the same page with the stored manual title, model, options (`launchOptions`) and attachments; saving writes the same `task.json` and validates options against the chosen model's catalog. An empty name returns to the auto title.
- After a workspace preparation the launch settings (isolation, branches, repos) stay as they were prepared and dim. A failed preparation without isolation changed nothing, so it locks nothing: the settings stay editable, and saving changed ones forgets that preparation, so the next start prepares anew.
- First prompt: the host adds the task's `attachments[]` to the first prompt together with relay attachments — GUI as ACP blocks (`image`, `attached_context` with a file link), CLI as `<attached_image>` / `<attached_context>`. A task with no text but with attachments still sends a first prompt. Total with relay ≤ 10.
- A backlog card with attachments shows a paperclip with a count (board, list, sidebar second line); it disappears after start.
- `Duplicate task` opens the page seeded from the source (name, prompt, repos, crew) but does not copy attachments.

<a id="relay"></a>
## Continue in a new task

A new task that starts with the knowledge of a previous one. Entry points: the stopped-task banner (next to `Continue with a new agent`, a different action: same task, new agent), the task context menu (`Continue in a new task`), the archived-task strip, and File ▸ `Continue in a new task` (menu item without a shortcut). Not offered for `backlog` or `preparing` tasks (a backlog task has no journal).

- The page opens with launch options inherited (shown `As in X`) and always a **new** branch, plus two removable chips: `Task summary` and `Task diff`, each with a short token estimate (`≈ 4.2k`, chars / 4, no context percentage). A total line sits under the chips.
- Summary: generated only after an explicit continuation, by a disposable ACP call without tools/MCP/fs, with timeout, cancel and output bounds (`relayJournal` caps input). A crew worker's summary is its ready report (no model call). Failure is visible (`The summary could not be generated. You can start without it.` + `Generate again`) and never blocks the start.
- Diff: a snapshot-tree diff against the source task's baseline (includes new files). Default is `--stat` plus up to 20 file links; `Full patch` adds the patch (shortened to the attachment limit with a notice).
- Delivery: attachments go as `.context` blocks with English framing; the person's text is sent as typed. GUI sends `ResourceLink`s only for regular files that exist in the **new** task's tree; CLI uses `additionalContext`. The initial prompt is not rewritten; later turns and reconnects do not repeat the handoff. Text assets and `relay.json` are written before the task is queued.
- A worker is continued as an ordinary task.
- Backlog keeps the link and the selection, not the attachments; current context is prepared at `Start task` (note `Backlog keeps the link…`).
- Link: `continuesTaskId` only, one-way. `Continued in` is derived by searching the project's tasks. The new task shows `Continuation of X` in its header and on its board card (the one exception to the four-line card); the sidebar does not show it. A deleted source or failed summary keeps a visible warning (`relayIssue`; `Previous task unavailable`).

<a id="relay-message"></a>
### From a message

A new task can also start from any message of the person's that a conversation can [go back to](chat-turns-plans-and-questions.md#rewind). The conversation before it goes along, and the source task, its files and its agent stay as they are, even while it works.

- **Where.** `To a new task` in the popover of `Go back to this message`, at its left, and in the message's [context menu](chat.md#context-menu). The popover's choice says whether the files go along. From the menu, and when the files have not changed since the message, they do whenever their state was saved.
- **The page** opens with the message's text and attachments in the prompt, ready to be changed, and with the source's launch options. Beside `Continuation of X` stands what goes along: `the conversation and the files as of 14:02`, or `the conversation as of 14:02`. There are no summary and diff chips: the conversation itself is there.
- **The files** need a folder of their own, so the task opens as a new worktree. Each repo starts at the commit it was on at that moment, and its working files become those of the last [checkpoint](diff-and-review.md#snapshots) before the message (`reposAt`, `files` of the [preparation](#worktree-preparation)): what was not committed then shows as changes. When the person picks another isolation, only the conversation goes along and the line says so.
- **The conversation** is a copy of the source's session cut before the message ([cursors](agents-and-providers.md#session-cursors)), opened in the new folder; the first prompt tells the agent that it is a copy and which folder is its own now (`copiedConversation`). Another provider, a place without a cursor or a failed copy gets it as text (`Brigadir conversation`, `relayJournal`); a CLI task gets that text as an attachment. The new task's log starts empty and its header leads to the source.
- `relay.json` keeps the place (`from {seq, provider, fork, repos}`), so a backlog task starts from it too.

<a id="hand-over"></a>
## Hand over to another agent

Another agent goes on in the **same** task and chat: the folder, branch, changes and history stay, only the agent changes.

- Entry points: `Hand over to another agent` on the card of a turn [cut by the limit](agents-and-providers.md#limit-resume), after `Or do not wait:`, and in the toolbar's popover `Agents of the task`. Offered (`canHandOver`) for a task of one agent in its own chat that has worked: not for CLI tasks, crews and their members, teams, pull request reviews, archived, completed, waiting or queued tasks, nor while the token budget holds the task.
- Both open one card over the composer (`renderer/HandOverCard.tsx`, `ui/ChatCard`): the other agent with its default model and effort and what is left of its limit (`No limit data` without a reading), then `{agent} gets` with chips: `Conversation summary`, `Changes +N −N`, `Plan · {done} of {total}`; the last two only when there are any. `Hand over` is off while a turn runs and while the other agent is turned off in Settings; the foot says why. `Esc` closes the card and returns the focus to the button that opened it, else to the composer; a hand-over that has begun goes on.
- What the next agent reads is written before the old one stops, so a failure on the way changes nothing. The **new** agent writes the summary, by the same disposable call as [Continue in a new task](#relay), because the old one may be out of its limit. Without a summary the end of the conversation goes itself (`relayJournal`). Changes are the snapshot stat; the plan is the checklist with its states and the plan document behind it.
- Then the old host stops and the journal takes `agent.changed {from, provider}` and one queued prompt in English with these texts attached and the turn marker `hand-over`, placed before the person's queued messages; a paused queue goes on. The task's `provider` changes, its model choice is cleared, and the task starts through the [launch queue](#launch-queue).
- After `agent.changed` the old session is never resumed, the old agent's limit no longer blocks the task, and options, modes and context come only from the new session. The chat shows the line `{agent} goes on from here` between hairlines (`ui/DayLine.tsx` `ChatLine`); the prompt under it has no row.
- Used tokens stay with the agent that used them ([Tokens of a task](agents-and-providers.md#task-tokens)).
- The phone shows the line and the new agent; the hand-over itself is on the computer.

<a id="agent-created-tasks"></a>
## Tasks proposed by the agent (`create_task`)

An agent can propose a new task in the **same** project with context and extra folders; the person decides.

- Available to a plain task (GUI and CLI) and the root foreman; not to workers, leads or reviewers (`humanToolsAllowed`). The root foreman loses it while its crew plan exists (see [Crew](crew.md#roles)).
- Arguments: `title?` (≤ 80), `prompt` (English, a complete brief), `context[]` (≤ 10: `summary`, `diff` with `full?`, `file` (absolute path), `text` (`name`, `text`)), `folders[]` (≤ 5 absolute paths outside the project root), `agent?` (`provider`, `model?`, `effort?`), `start` (`now` default \| `backlog` \| `schedule` with `schedule.rule`, see [Schedules](notifications-slack-notes-and-schedules.md)).
- Inheritance: repos, isolation, transport and folders from the current task; the branch is always new. Without `agent`, provider/model/effort are inherited; with it, the named provider and the provider defaults for whatever is left out.
- Validation before the card: the host refuses without an active turn, for a folder inside the project root, and for missing folders or files. The host asks main (`ui.request('task_agent')`) to resolve `agent` against the provider's catalog (model by value or case-insensitive name; effort among the model's levels). Unknown model/effort, a disabled provider or an empty catalog fail the call with the available values; no card appears.
- Proposal is a journal event, not a task field: `task.proposal.requested` / `task.proposal.resolved` (`core/task-proposal.ts`). The source task is `needs-you` while the card waits; sidebar line `New task · <title>`; notification `The agent proposes a new task.`
- Card `{agent} proposes a task` (plan-card family): title, first prompt lines, context and folder chips; when `agent` was given, the first chip is the agent (`Codex · <model> · <effort>`). Actions: `Create`, `Task options` (opens the sheet pre-filled via `proposal:draft`; a task created there is linked via `proposal:adopt`; closing the sheet keeps the card), `Decline`. Stop, restart or host death answer `null` (declined).
- Main creates the task (`main/task-proposals.ts`): first into the backlog, then attachments (summary without a model call, diff as in relay, files by link, notes as text), `originTaskId`, the resolved agent; then it answers the host and, for `start: now`, queues the launch. Folders are added as `external` (git) or `folder` (no git) to the new task only.
- The new task shows `Created from X` in its header and board card. The agent gets the new id and title but cannot drive it (no `prompt_task` / `accept_task`); it can write to it with `task_send` ([Messages between tasks](#task-messages)).

<a id="task-messages"></a>
## Messages between tasks (`tasks_list`, `task_send`)

An agent can write to another task of the **same** project. The person names the task with an `@` pill ([Composer](composer.md#mention-menu)); the pill's summary carries the task ID and says which tool to call, so the agent never guesses from names.

- Available to a plain task (GUI and CLI) and the root foreman, like `create_task` (`humanToolsAllowed`); no consent card: the person asked for it, and the message shows in the other task's chat.
- `tasks_list` (read only): the project's live tasks except this one and crew workers, newest first, up to 100: `id`, `title`, `state`, `branch`, `agent`. Main tree tasks are not listed.
- `task_send {taskId, text}` (text ≤ 100 000, English like any prompt to an agent): main delivers the text to that task as a steering prompt, the path of a Slack reply ([Steering](composer-steering-queue-and-ghost.md#steering)): into the running turn, else a new turn; a stopped agent starts first through the launch queue. The agent there reads `A message from the agent of task "<title>" (task ID <id>) in this project. To answer, call task_send with that task ID.` followed by the text.
- Answers: `sent: true` with the task's `id` and `title`, or `sent: false` with the reason: unknown ID (`call tasks_list`), this task itself, a crew worker (`write to its crew's task <id>`), archived, a backlog task (not started), a CLI (terminal) task, or the agent could not start (`busy`).
- The ID is the task's `id`, as `create_task` returns it and as a task summary names it.

<a id="quick-tasks"></a>
## Main tree and quick tasks

<a id="main-tree"></a>
### Main tree

Clicking a repo row in the sidebar opens the project's main working tree for that repo on its current local branch, even with no tasks: editor (saves write straight into the working tree) and the right panel `Files | Changes | PR`. The row is highlighted, no task card is. The toolbar shows the project name and `main tree · <repo>`, without the Chat | Editor switch; changes are against the last commit and the commit strip works.

- Implementation: a hidden task record `main-tree` (`MAIN_TREE_ID`) per project — no provider, never launched, status `done`, all project repos. Sidebar, board and search skip it (`readWorkspace` without `includeMainTrees`); project removal includes it. It cannot be archived.
- Its diff base is always `head` (`Changes.baseFor`). No host runs (`session:start` and prompts are refused), so its snapshot refreshes on open and window focus.

<a id="quick-task"></a>
### Quick task

Every "send to agent" without a task (editor selection, PR comments, the field `New quick task in {branch}` at the bottom of the main tree, `⌘N` there) opens the `New quick task` sheet: name and prompt (`What should the agent do?`) prefilled with context chips, the agent from Settings, `No isolation`. `More options` opens the full New task sheet. After start the person stays in the main tree; the task appears as a sidebar card with an `Open` toast. Locks apply as for any in-place task.

Look: the sheet is the shared dialog (`ui/ModalDialog`), 460 wide; the name a 32 px field, the prompt a `--tint` box of radius 10 (at least 76 px) with context chips as 26 px pills on the window's colour, the facts 22 px `--tint` tags of radius 6. The field under the main tree is a 40 px band under a hairline, 12.5 `--fg2`, `--hover` under the pointer, the branch 11.5 `--fg3` after an amber branch glyph.

PR branch ≠ current branch: if the main tree is clean, the quick task fetches the PR branch and `git switch`es to it, and the sheet says so; if dirty, the sheet offers a worktree from `origin/<head>`. The person can also switch the main tree's branch from the repo row picker ([Git](git.md)).

<a id="terminal-chats"></a>
## Conversations from the terminal

`File ▸ Conversations from the terminal` and the same item of the [project menu](sidebar.md#project-menu) open a dialog
with the conversations the person had with Claude Code or Codex in a terminal. The checked ones become tasks that go on
from where the conversation stopped.

<a id="terminal-chats-dialog"></a>
### The dialog

The shared dialog, 680 wide: one line of text, a search field with `This project | All` beside it, the list, and a
footer with `The conversation files in the terminal do not change` and the primary `Add {n} tasks`.

- A row is one target with a checkbox: the provider's glyph, the title, then when it was last active and its message
  count; at the end the folder's name and the branch in mono. A checked row rests on `--sel`. Newest first.
- The title is the name the person or the agent gave the conversation, else its first prompt.
- `This project` shows the conversations whose folder is inside the project; `All` shows every one. With no project open
  only `All` exists and the switch is not drawn. The search looks in the title, the folder and the branch. A checked row
  stays checked while a search or the switch hides it, and the button counts it.
- Loading shows skeleton rows. An empty list is `No conversations`, a search with no match `Nothing found`.
- While the tasks are being added the button is busy and the list is locked. Added conversations leave the list. When
  all are added the dialog closes; a single one opens its task, several show a toast. The ones that failed stay checked
  under an error line with the agent's reason.

<a id="terminal-chats-list"></a>
### What is listed

- Main reads the agents' own files (`packages/transport/src/stored-chats.ts`), only ever for reading: Claude Code's
  `projects/*/*.jsonl` in its config folder (`CLAUDE_CONFIG_DIR`, else `~/.claude`), Codex's rollouts under `sessions/`
  (`.jsonl`, or `.jsonl.zst` once Codex packed an old one) and the names in `session_index.jsonl` in `CODEX_HOME`, else
  `~/.codex`. A file it cannot understand is left out; the others are still listed.
- Only conversations typed in a terminal: Claude Code's `entrypoint` `cli`; Codex's `originator` `codex-tui` or
  `codex_cli_rs`, or `source` `cli`. Editor extensions, `claude -p`, `codex exec`, subagents and Brigadir's own sessions
  are not. A task's [CLI](terminal-and-cli-agents.md) session and the copy an added task works in are left out by id.
- A conversation already added is not listed while its task exists (`terminal-chats.json` in the data folder).
- The 300 most recently changed files of each agent are read. A read file is kept in memory until it changes.
- A conversation whose folder is gone is listed only when that folder was inside a project.

<a id="terminal-chats-add"></a>
### Adding

- **The project** is the one whose folder contains the conversation's folder, the nearest when several do. Without one,
  the conversation's git root (else its folder) is opened as a project. A conversation from the home folder or `/` goes
  to the project the dialog was opened from, and is not listed when there is none.
- **The agent reads and copies.** Main starts the provider's adapter once: it [reads the conversation and
  forks it](agents-and-providers.md#read-and-fork). The task works in the copy, so the conversation in the terminal
  stays as it was and can go on there separately. No prompt is sent and no tokens are spent.
- **The journal** gets the copy's `session.started`, then the conversation as ordinary turns with the times the agent
  recorded, then an idle stop. The task is `done` with a working composer; the first message starts the host, which
  loads the copy like any stopped session. Images of the person's messages are not carried into the chat; the agent
  still has them.
- **The task** has the conversation's title and provider, no isolation and the project's default repos. It works on the
  branch the project is on now, which may differ from the branch in the row.
- A task is created only after the agent answered, so a failure leaves nothing behind.

<a id="live-agents"></a>
## Active agents popup

A button in the title strip of the task window, the project screen and the Notes screen (also in the toolbar `…` overflow): pulse glyph `activity` + live count; an amber dot on the pulse when someone needs you; tooltip `Active agents`. The count area is stable; `—` before the first read, `?` on error. No keyboard shortcut.

The popup (`Active sessions across all projects`) lists **live host processes** of every saved project, including idle ones between turns, workers and tasks whose project is not open. It is independent of the sidebar status filter.

- Source: every task's `host.json` / `host.lock`, kernel start identity check, and the last 64 KiB of `events.jsonl` for the current activity. Observation never attaches to a task socket. PID and token never reach the renderer.
- Refresh: on open, every 1 s while open, every 5 s otherwise (only while the document is visible), and 200 ms after session events (`session.started`, `turn.*`, `question.requested`, `permission.requested`, `task.proposal.requested`, `crew.plan.requested`, `host.stopped`).
- Rows grouped by project (section heading = project name): state icon, title, provider glyph, second line (current activity or the state label: `Working`, `Needs you`, `Preparing`, `Queued`, `Rate limited`, `Error`, `Interrupted`, `Waiting for a prompt`), age. Clicking a row opens the task (and its project).
- Loading: skeleton rows; read errors: `Some agents could not be read.` + `Retry`; empty: `No active agents`.
- Look (canvas v4): the popover glass (`--pop` with blur, radius 12, `--pop-shadow`), 420 wide; controls S. Header 42 (sides 14 / 6) over a half-pixel `--hair`: the name 12 / 600, the count `--fg3` right after it, `Esc`. Project headings 28 high, 11 / 600 `--fg2`. Rows 42 high, radius 9, `--hover` under the pointer; a row that needs the person rests on `--amber-soft` (16 % `--amber` on hover). The state icon in a 16 px box at the title's line, the title 13 / 18 with the provider glyph at .85, the second line 11.5 / 15 `--fg3`, the age mono 11 `--fg3` at the row's end; under the pointer or focus `Stop` and `…` take its place. The confirmation and a failed action stand 34 px in under the title. Footer 44 over a half-pixel `--hair`: the note 11.5 `--fg3` and `Stop all`.

| Action | Mechanism | Result |
| --- | --- | --- |
| `Stop` | Pauses the prompt queue and cancels the turn through the task socket | Process lives; the next prompt goes into the same session |
| `Force quit process…` | Inline confirmation `End this session?` (`Cancel` / `Force quit process`), then an authenticated shutdown of exactly the shown instance (same cleanup as SIGTERM) | Session ends |
| `Stop all` (footer) | `Stop` for every active row | — |

There is no "force quit all". A row's actions menu also opens with right-click, `ContextMenu` or `⇧F10`. The instance check means a process replaced between display and action is never hit.

A worker stopped from outside is recorded by the person's action (`interrupted` in its `task.json`), so the foreman's report says it was stopped rather than "still working".

<a id="ending-tasks"></a>
## Stopping, deleting and removing worktrees

<a id="task-menu"></a>
### Task context menu

Native menu on a sidebar card (`sidebar-menu.ts`): `Open task` | `Continue with a new agent` / `Start task` (when not connected) · `Continue in a new task` | `Duplicate task` · `Repeat` · `Show task diff` | `Edit task` (backlog) · board moves (`Add to backlog`, `Mark completed`, `Start task`, `Move to in progress`) · `Rename task` · `Pin task` / `Unpin task` · `Copy task title` · `Stop` | `Archive ⌃⌘A` (disabled while not archivable) · `Delete task`.

`Stop` cancels a preparation, dequeues a queued start, or pauses the prompt queue, stops the host and sets `interrupted`.

<a id="task-later"></a>
### Snooze

`Snooze` in the [task's menu](sidebar.md#task-menu) takes a task out of the way until it matters again; its agent goes on working.

- `For 1 hour`, `Until this evening` (18:00, offered before 17:00), `Until tomorrow` and `Until Monday` (9:00; on a Sunday only
  tomorrow), each with its time; `After the PR merge` for a task with an open pull request while the Pull requests module is on.
- Not offered for a task in the backlog or completed, a crew's worker, and a task that waits for the person now.
- The toast says until when (`Snoozed · Tomorrow 9:00`) and has `Undo`. `Bring back` in the menu ends it at once.
- Meanwhile the task is in the [phase](#task-phases) `Snoozed`, its row says when it comes back, and its pull request does not wait
  for the person: not in the order of the list, the coordinator's [`Now`](coordinator.md#coordinator-now) or the
  [Dock badge](notifications-slack-notes-and-schedules.md#dock-badge). A pull request in Pull requests keeps its own
  [`Not now`](pull-requests-and-ci.md#pr-later). Notifications about the task still come.
- It comes back at its time, or once every pull request of the task is merged or closed. It comes back at once when its agent or a
  worker of its crew needs the person, when it fails, when it is completed, and when the person writes to its agent. The end of a
  turn does not bring it back.
- A return is final: a question that brought the task back does not put it off again once answered.
- Kept in `task-later.json` of the data folder, `<project id>/<task id>` → `{until, from}`: `until` is `null` for a merge, `from`
  the state the task had. Main marks the task in the workspace it hands out and wakes for the nearest time.
- The phone shows put-off tasks after the others that go on, and does not put off.

<a id="foreign-branch-release"></a>
### A completed task lets go of other branches

A worktree copy that the agent switched to a branch other than the task's own (`stage` to merge into it, say) would keep that branch checked out after the task, and git would refuse it to every other tree. A completed task does not hold such a branch: its copy is detached at the same commit (`switch --detach`; files and uncommitted changes stay). The task's own branch stays checked out.

- It happens when the task moves to Completed, and when a branch list of the main tree is read ([git#branch-picker](git.md#branch-picker), [git#sheet-branches](git.md#sheet-branches)), so a task completed in any other way lets go no later than the next look at the branches.
- Not while the task's agent is working.

<a id="remove-worktree"></a>
### Remove worktree

`Remove worktree` removes a worktree task's copies without deleting the task. It lives in the `Worktree actions` (`…`) menu in the header of the Repos popover, and in the repo menu of a single-repo task — never as a per-repo action, because the worktree is one tree for all roots and a partial removal breaks the task.

- Present only when the task has a prepared worktree; disabled while the task is live with `Stop the task before removing its worktree.`
- In-app confirmation (`ConfirmDialog`, danger): `Remove the worktree?` — "Removes the task's repo copies. Branches and commits stay. The next start creates worktrees." — `Cancel` / red `Remove`.
- Afterwards the task keeps its history; `worktree.json` is gone and `worktree-released.json` holds the branch, so the next start prepares a new worktree on the same branch.

<a id="released-worktree"></a>
### Tasks whose worktree was removed

A removed worktree (`worktree-released.json` present, `worktree.json` absent; `SessionStore.releasedWorktree`) is an expected state, derived on read, never a failure. `SessionStore.workspace(key)` returns `{path, released}` with the former path.

| Surface | Behavior |
| --- | --- |
| Snapshots, chat, Diff (Turns/Changes), `+N −M`, change attribution | Work from snapshots: missing scope folders are `available: false`, `Scope.source` points at the project repo at the same relative path (objects and refs live there); comparison uses the task base even when `head` is chosen. |
| Files tree | Empty list with `released: true` and the calm note `Worktree removed` / "Resuming the task recreates its worktree and files."; polling continues, so the tree returns by itself. |
| File search, Text search, file links, code navigation | Empty results, no errors. |
| Editor open from diff/anchor | Refused with `WorkspaceReleased` ("The task worktree was removed"). |
| Agent context (`context-state`) | Repo paths stay absolute. |
| Slash catalog | The project's catalog. |
| Quick Ask | A `failed` event with an explanation; the agent never starts in the main tree instead. |

<a id="delete-task"></a>
### Deleting a task

- Native confirmation. Lines added as applicable: `Task worktrees will be removed; branches stay.`, `Crew workers are deleted too: {n}.`, `Uncommitted changes in worktrees will be lost: {files}.` (sum of `git status --porcelain` over every repo of every worktree, submodules counted by themselves, not by the parent).
- For an archivable task the dialog offers `Archive` (default, `↩`), `Delete task`, `Cancel`, with the line "Keeps the task and history. Removes its clean worktree; preserves uncommitted changes."
- Cascade: deleting a task deletes every task under it — workers (`crewTaskId`) and sub-foremen (`parentTaskId`). Each goes the same way: stop, `git worktree remove --force` in every repo plus folder removal, task data to the Trash. Same for project removal.
- A worker whose crew no longer exists shows in the sidebar as an ordinary task so it can be opened and deleted; nothing is deleted automatically at start.
- Branches are never deleted here; branch deletion lives in the git interface.
- The completed tasks on the project screen have no trash: they archive (see below). Delete stays in the context menu and the Archive window.

<a id="archive"></a>
## Archive

Hide finished tasks without losing anything.

<a id="archive-model"></a>
### Model

- `task.archived = {at, by: 'manual' | 'auto', status, worktree: 'removed' | 'kept' | 'none', uncommitted?}` (`TaskArchive`). Archive is a field, not a status: the status is unchanged, so host, board, notifications and Active agents need no archive knowledge. `status` is the status at archiving; Restore puts the task back into the same column.
- `personTasks` returns only non-archived tasks: sidebar, board, project list and Clear the list never see archived ones. A worker archived with its foreman is shown inside the foreman (`archivedTasks`).
- `task.completedAt` is set by `setStatus('completed')` and cleared by any other status. Migration: completed tasks without it are stamped with the current time on the first auto-archive pass (`unstampedCompleted`), so they leave after N days rather than all at once.

<a id="archive-actions"></a>
### Archiving and restoring

- Archivable (`canArchive`): status in `done`, `completed`, `interrupted`, `failed`, `backlog`; not in the launch queue; no descendant `working`, `needs-you`, `preparing`, `queued`, `rate-limited`; not the main tree. Otherwise the menu item and shortcut are disabled (`Cannot archive while the agent is working.`) and the [row actions](#row-actions) have neither Archive nor Mark completed.
- Archiving takes the task with its descendants, stops the host (`stopForRemoval`) and the task browser; journal, snapshots and drafts stay; nothing goes to the Trash; no confirmation.
- Worktree: clean → removed like `Remove worktree` (`worktree: 'removed'`); with uncommitted changes → **kept** (`worktree: 'kept'`, `uncommitted: N`, amber mark in the row); no worktree → `'none'`.
- Restore (`Restore`, `Restore from archive`) clears `archived` on the task and descendants and restores each status. The worktree is not recreated immediately; normal preparation recreates it when the task continues (branch from `worktree-released.json`).
- Main refuses to launch or continue an archived task.

Entry points:

| Where | What |
| --- | --- |
| File ▸ `Archive task` | `⌃⌘A` (Windows/Linux `Ctrl+Alt+Shift+A`); always in the menu bar, disabled without an archivable open task |
| Card menu | `Archive ⌃⌘A` before `Delete task` |
| Sidebar row | A swipe or a drag to the left shows the task's [row actions](#row-actions), with Archive among them when the task can go |
| Board Completed column | Header `Archive the list` (native dialog with the count: "Keeps tasks and history. Removes clean worktrees; preserves uncommitted changes."), per-card archive button (no question) |
| Toast | Bottom of the sidebar, 10 px from its edges and 14 px from the bottom, 6 s, in the shared toast's look (`ui/ToastCard`: the popover glass, radius 14, one line): `«<title>» is in the archive` or `“<title>” completed`, with `Restore` (undo; for complete it moves the task back to in progress → `done`) |

<a id="row-actions"></a>
### Row actions

A sidebar row or crew card moved to the left opens round buttons beside it (`rowActions` in `core`, `TaskSwipe`). They are
the [task menu](sidebar.md#task-menu)'s own actions under the same names; nothing runs until one is clicked.

| Task | Buttons, left to right |
| --- | --- |
| Backlog | `Start task`, `Pin task`, `Archive`, `Delete task` |
| In progress, no agent at work (`done`, `interrupted`, `failed`) | `Pin task`, `Mark completed`, `Archive`, `Delete task` |
| Agent at work or waiting (`working`, `needs-you`, `preparing`, `queued`) | `Pin task`, `Stop` |
| `rate-limited`, or an agent works in a task under it | `Pin task` |
| Completed | `Move to in progress`, `Archive`, `Delete task` |

- **Ways in.** Two fingers left on a trackpad, or a press and drag to the left with the mouse. A drag starts after 6 px and
  only when it is more sideways than vertical, so a click still opens the task. The keyboard's way to the same actions is the task
  menu.
- **Open or closed.** At the end of the gesture the row stays open when it passed half the buttons' width or ended in a
  flick to the left (> 0.11 px/ms over the last 80 ms, at least 24 px); otherwise it slides back. Past the buttons it follows
  at a quarter of the distance, up to 15 px.
- **Closing.** One row is open at a time. A click on the moved row, a press anywhere else, `Esc`, a move to the right and any of the
  buttons close it. The click that closes it does not open the task.
- **Look.** `IconButton` M, `shape="round"`, 6 px apart, 12 px from the edge: `Start task`, `Mark completed` and
  `Move to in progress` primary, `Delete task` danger, the rest neutral; glyphs from the menu, except `command-play` for `Start task` and `resume` for `Move to in progress`; a pinned task's button is pressed and says `Unpin task`. The
  buttons slide in with the row over the sidebar's own background.
- **Undo.** Mark completed and Archive show the toast with `Restore`. Delete asks first, in the same dialog as the
  menu, which offers Archive. A failure is an error toast.
- Main checks `Stop` again: a task with nothing to stop keeps its status.

<a id="auto-archive"></a>
### Auto-archive

Settings ▸ Agents ▸ Tasks ▸ `Archive completed`: `Never`, `After 1 day`, `After 3 days` (default), `After 7 days`, `After 30 days` (`agents.archiveAfterDays`: `1 | 3 | 7 | 30 | null`; a missing key reads as 3; a stored value is never migrated). Hint: `Only tasks marked completed.`

- Main runs a pass at start, hourly and right after the setting changes. Candidates: the person's tasks (not workers), status `completed`, not pinned, `completedAt` at least N days old; archived with `by: 'auto'` through the same path.
- A card leaving within a day shows a clock in its title line: `Archives today` / `Archives tomorrow`.

<a id="archive-window"></a>
### Archive window

Opened by: View ▸ `Archive` `⌥⌘A` (Windows/Linux `Alt+Shift+A`); the mini button in a project row (that project's count, hidden at 0); the `Archive N` button in the project screen toolbar left of Board / List (the project, or all on All projects); a Search Everywhere group `In the archive` (only for a typed query, under live tasks; `↩` opens read-only, `⌘↩` restores; data from `archiveSearch` in `core`).

- Modal over the window, `min(880, 100vw − 48) × min(600, 100vh − 80)`, `PopupClose`; the window colour, radius 14, `--pop-shadow`. The header is 52 px under a half-pixel hair, the footer 40 px over one (11.5 `--fg3`, `Delete all` a red ghost pill); an action's error is a 30 px red band under the header.
- Header: the `Tasks · Branches · Worktrees` segment (the window's accessible name stays `Archive`; [Branches and worktrees](#branch-cleanup)), search `Search the archive: title, prompt, branch` (focused), a filled project popup 170 wide (`All projects` or one, with ✓, opens below), segments `All` / `Manually` / `Auto`.
- List grouped by archive time: `Today`, `This week`, then months. Row: status mark in the archived status's color (Done green, failed red, completed `--fg3`, interrupted/backlog `--fg2`), project icon, title, project · branch, way mark (box = manual, clock = auto) with `manual · yesterday`, provider glyph; `Restore from archive` on hover/selection (hidden by opacity, so Tab reaches it). Rows are 44 px of radius 9 under 30 px group captions (11 / 600 `--fg3`): the title 13 / 500, the second line 11.5 `--fg3`, the way 11.5 `--fg3` in 156 px. Hovered row `--hover`, selected row `--sel`. Right-click opens the native row menu (`Open task`, `Restore from archive`, `Show diff`, `Copy task title`, `Delete task`).
- Preview (372 px behind a half-pixel hair, 16 / 18 px in): title 15 / 600, `project · agent · in the archive <when>` 12 `--fg2`, prompt 13 / 19, then on a radius-10 tint the facts (12.5 / 18, `--fg3` glyphs) — branch, worktree state (removed / kept with N uncommitted files / main tree), colored `+N −M`; `Restore` (primary), `Open`, `Delete` (danger outline button).
- Multi-select with `⌘`-click / `⇧`-click: full-height panel `Selected {n}` with `Restore {n}` and `Delete`.
- Keys: `↑↓` select, `↩` restore (only from the search field or a row; a focused button keeps its own Enter), `⌘O` open, `⌘⌫` delete, `Esc` close. The footer repeats them and says `Completed tasks archive after {days}` with a `Settings` link (Agents tab); `Delete all` deletes every shown row after one count confirmation.
- No matches: `The archive has no «{query}».` + `Search all tasks` (Search Everywhere with the same query).
- Delete from the window: in-app dialog on the popover glass (radius 14, a 44 px head, the footer under a half-pixel hair) opened with `Delete` focused over `--modal-scrim` — "Delete N tasks from the archive?", "Chat logs and change snapshots go to the Trash", `Branches stay: …`, worktree state; `Cancel` / red `Delete`; then the normal deletion path without a second question. A task that cannot be deleted (its worktree or folder will not go, it is changing) stays in the archive and the rest are still deleted; the red band then says `Could not delete N tasks: they stay in the archive.`

<a id="branch-cleanup"></a>
### Branches and worktrees in the archive

Find old local branches and worktrees, and delete them. Deletion is always the person's action: there is no automatic
pass and no deletion offered anywhere else.

Opened by: the `Tasks · Branches · Worktrees` segment that stands in place of the `Archive` title in the window's
header; View ▸ `Clean up branches` (no shortcut), which opens the window on `Branches`. The window remembers the last
segment until the app quits. Both views read one list (`core/branch-cleanup.ts`); the project popup is shared with
`Tasks`.

<a id="branch-cleanup-model"></a>
#### What is listed

- **Branches.** A branch row is one branch name in one project (`BranchCleanupRow`). A task's worktree has the same
  branch in every root, so the row gathers the name from every git root of the project (root repo, submodules, nested
  repos) and lists the repos it is in. Rows come from local refs (`refs/heads`) only; a branch that exists only on
  origin is not listed.
- **Worktrees.** A worktree row is one linked worktree folder (`WorktreeCleanupRow`) from `git worktree list` of every
  root: Brigadir's own under `~/.brigadir/worktrees/<projectId>/<taskId>` (one row for the task's whole tree, all
  roots), and worktrees other tools made (for example `.claude/worktrees/*`). A row knows its branch, or `detached`.
- **Owner:** the task whose `launch.branch` or `worktree-released.json` names the branch, or whose folder holds the
  worktree, with crew branches (`<foreman branch>-<agent>`) under their foreman; otherwise none. A Brigadir worktree
  whose task no longer exists is `Worktree without a task`.
- **Merged** when, in every repo that has the branch, its tip is reachable from the default branch (`origin/HEAD`,
  else `main`, else `master`; local or on origin), or a PR of the same repo with this head branch is merged (a squash
  merge is not reachable, the PR says it). PR state comes from the forge's PR cache; without `gh` only reachability
  counts. A detached worktree is merged when its commit is in the default branch.
- **Last used** is the latest of the tip's committer date, the owner's last activity (`task.updatedAt`) and the
  modification time of the worktree's git index (`git rev-parse --git-path index` in it).
- **Worktree size** is the size on disk of the folder, counted in main in the background after a view opens (`…`
  meanwhile) and kept while the window is open.
- **In use**, never deleted or removed here: the default branch; the branch checked out in the project folder of any
  repo; a branch or worktree of a task that is not archived (`Remove worktree` is in the task); a worktree a process
  works in (a process's working folder is inside it; main reads the working folders of the person's processes when
  the view opens); a locked worktree (`git worktree lock`). A branch checked out in a worktree is in use while that
  worktree is. Worktrees whose folder is gone are pruned (`git worktree prune`) before the list is read.
- Opening reads local refs at once; `fetch --prune origin` runs in the background for every repo of the shown
  projects (at most once a minute per repo, as in the [branch picker](git.md#branch-picker)) and refreshes merged
  state and origin presence.

<a id="branch-cleanup-window"></a>
#### The Branches view

- Header row (`data-size="s"`): the view segment, search `Search branches: name, task, repo` with the count of shown
  rows, the project popup, segments `Merged` / `Not merged` / `All`, `Esc`. `Merged` is the default and lists merged
  branches that are not in use. `Not merged` lists the rest that are not in use. `All` adds the branches in use,
  dimmed, with the reason on their second line.
- List grouped by last use: `This month`, `Older than a month`, `Older than three months`; oldest last within a group.
  Row (44 px, the archive row's look): the `sidebar-branch` glyph, the branch name (mono 13 / 500); second line: the
  project tile and name, `· {n} repos` when the branch is in more than one, `· {task}` when it has an owner, with the
  owner's archive mark (`archive-box`) when it is archived. Right: the merge mark (`PR #N merged`, `merged`, or amber
  `↑N` — commits not in the default branch, summed over repos), the size of its worktree with the `sidebar-worktree`
  glyph when it is checked out in one, the last use (`3 weeks ago`).
- Preview: the branch name 15 / 600 (mono), `project · last commit {when}` 12 `--fg2`, the last commit's subject
  13 / 19, then the facts on the tinted plate:
  - merge: `Merged into main`, `PR #N merged {when}`, `PR #N closed without merge`, or amber
    `{commits} are not in main` (per repo when they differ);
  - owner: `Task «{title}» · in the archive` with `Open task`, `Task «{title}»` for a live one, or `No task`;
  - worktree: `Worktree {path} · {size}`, amber `Worktree {path} · {size} · {files} uncommitted`, or `No worktree`;
  - origin: `Also on origin`, `Only local`, or `Deleted from origin`;
  - in use: the reason (`The default branch.`, `Checked out in the project folder.`, `The task is not archived.`,
    `A process works in {path}.`, `The worktree is locked.` with git's lock reason when it has one).
  Under the facts, the checkbox `Also delete on origin` (off each time the preview opens), offered only for a merged
  branch that exists on origin and is not the default branch there. Buttons: `Delete branch` (danger outline), which
  removes its worktree too, and `Open task` when there is an owner. A branch in use has no buttons.
- Multi-select with `⌘`-click / `⇧`-click: `Selected {n}` with the names, the summed worktree size, `Also delete on
  origin` (applies to the rows where it is offered) and `Delete`. Rows in use cannot be selected.
- Footer: `Delete all merged` (a red ghost pill, only on `Merged`, disabled when empty) and the keys `↑↓` select,
  `⌘⌫` delete, `⌘O` open task; on the right `Worktrees {size}`, the sum over the shown rows.
- Empty: `No merged branches` / `No branches`; a query without matches: `No branches match «{query}».`
- Keyboard and errors as in the [Archive window](#archive-window); `↩` does nothing on this view.

<a id="worktree-cleanup-window"></a>
#### The Worktrees view

- Header row: the view segment, search `Search worktrees: path, branch, task` with the count, the project popup, `Esc`.
  No filter segments: every worktree is listed, in use included.
- List without groups, largest first. Row (44 px): the `sidebar-worktree` glyph, the branch (mono 13 / 500), or the
  folder name with a `detached` mark; second line: the project tile and name, then `· {task}` with its archive mark
  for Brigadir's own, `· Worktree without a task` for a leftover, or `· {path}` (mono, from the project folder, the
  home folder as `~`) for another tool's. Right: the size (`--fg2`, amber when the worktree is dirty), the last use.
  Rows in use are dimmed, with the `lock-branch` glyph and the reason in place of the second line's tail.
- Preview: the full path 15 / 600 (mono), `project · {n} repos · last used {when}`, then the facts: branch and its
  merge state, owner, `{files} uncommitted` (amber) or `No uncommitted changes`, `Made by Brigadir` or `Made by another
  tool`, the in-use reason. Buttons: `Remove worktree` (danger outline; the branch stays) and `Open task` when there
  is an owner. A worktree in use has no buttons.
- Multi-select: `Selected {n}` with the paths, `Frees {size}` and `Remove`.
- Footer: the keys `↑↓` select, `⌘⌫` remove…, `⌘O` open task; on the right `{n} worktrees · {size}`, all shown rows,
  in use included, and `· {size} can be removed` for the rest.
- Empty: `No worktrees`; a query without matches: `No worktrees match «{query}».`

<a id="branch-cleanup-delete"></a>
#### Deleting and removing

- One in-app confirmation for every deletion (the archive's delete dialog), `Delete` or `Remove` focused:
  - branches: `Delete the branch?` / `Delete {n} branches?`; facts: the names; `Worktrees are removed: {size}` when
    any; red `Commits only on these branches are lost: {commits}` for a not merged one; red `Uncommitted worktree
    changes are lost: {files}` when a worktree is dirty; `Also deleted on origin: {names}` when chosen. `Cancel` /
    red `Delete`.
  - worktrees: `Remove the worktree?` / `Remove {n} worktrees?`; facts: the paths, `Frees {size}`, `Branches stay:
    {names}`, red `Uncommitted worktree changes are lost: {files}` when one is dirty. `Cancel` / red `Remove`.
- A worktree goes first. An owner's worktree takes the path of `Remove worktree` and leaves the task
  `worktree-released.json`; any other worktree goes with `git worktree remove` (`--force` only for a dirty one the
  dialog named), and main checks again just before that no process works in it and it is not locked.
- A branch, in every repo that has it: `git branch -d`, or `git branch -D` when it is merged only by its PR or not
  merged. With `Also delete on origin`: `git push origin --delete <branch>`.
- A failure in one repo stops that row, reports `Could not delete {branch} in {repo}.` or `Could not remove the
  worktree {path}.` in the window's error band and leaves the other rows as they went.
- Before deleting a branch, main appends `{at, projectId, repo, branch, sha, origin, taskId?}` per repo to
  `~/.brigadir/branch-cleanup.jsonl` (an append stream, [rule 10](../../AGENTS.md)).
- After deleting branches, a toast in the window: `Deleted {branches}` with `Restore` (6 s), which recreates the local
  branches at their logged SHAs. It does not bring back a worktree or a branch on origin. Removing worktrees shows
  `Removed {worktrees} · freed {size}` without `Restore`.
- An archived task whose branch was deleted keeps its `worktree-released.json`. When it is restored and continues,
  [preparation](#worktree-preparation) recreates the branch at the logged SHA if the commit still exists, else from the
  task's base.

<a id="archived-task"></a>
### An archived task when opened

The log reads as usual; above the composer a strip `The task is in the archive. The transcript is read-only.` with `Restore from archive` (primary) and `Continue in a new task`. The composer is `inert` at 50 %.

<a id="later"></a>
## Later

- `contextExhausted` state with its card and sidebar icon.
- Active agents: worker rows nested under their foreman's chevron, auto-expanding when a worker needs you; foreman row reading "Leads N workers".
- Central approval inbox: one batched permission queue across all agents, deny with a reason, remembered decisions per `(tool, pattern, scope)`.
- `Other…` in the Base ref popup for starting from a tag or SHA.
- `create_task` into another project or across several projects.
- Copying attachments with `Duplicate task`.
- A role for scheduled tasks and for Continue in a new task; the role shown in the task header.
- Bounded snapshot history for the main tree (it currently grows with every save, up to two checkpoints each).

<a id="non-goals"></a>
## Non-goals

- Own prompt templates with placeholders: agents' slash commands already cover it, and a second concept would fight over the `/` prefix.
- "Don't ask again" on the lock conflict dialog; force-quitting all agents at once.
- Removing the worktree of a single repo of a task.
- Asking about worktree cleanup after a PR merge; a "also delete branch" option in delete dialogs; auto-deleting orphan workers at start.
- Archiving or silently removing a worktree with uncommitted changes.
- Deleting branches automatically or on a timer; deleting a branch that exists only on origin; deleting a not merged
  branch on origin.
- Automatic relay when context runs out; passing the full transcript to the new task.
- An agent driving a task it proposed outside a crew, or writing `task.json` / `workspace.json` directly.
- Branch names with non-ASCII characters.
