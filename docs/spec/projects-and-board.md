# Projects, scope and the project screen

A project is a folder on disk together with every git root found under it. A task picks which of those repos it works in, and it can bring extra folders from outside the project. When a project is selected and no task is open, the project screen shows its [coordinator](coordinator.md), or the project's tasks by the stages of their route or by who works on them, proposals for the project's agent instructions, and the project icon.

<a id="projects"></a>
## Projects and repos

- A **project** (`Project` in `packages/core/src/workspace.ts`) has `id`, `name` and `path`, plus project-level data: `icon`, `iconPick`, `commands`, `simulator`, `pullRequestBases`, `formatter` and `reviewNotes` ([Project review notes](pull-requests-and-ci.md#review-notes)). Its data lives in `~/.brigadir/projects/<id>/` (`project.json`, `workspace.json`, `knowledge.json`, `icon.png`).
- The unit of work is a set of **repos** (internally `Scope`, `scopeId`, `scopes`), not a single repository. The UI always says `Repo` / `Repos` (`1 repo`, `2 repos`). The internal names stay in IPC, JSON and JSONL for compatibility.
- The project title shows the path with only the current user's home directory shortened to `~`, and the full path goes in a tooltip. Stored paths are never shortened. Desktop adds `homeDirectory` to the workspace snapshot only for display.
- `Add a project…` is the last row of the sidebar's project list. The project context menu has `New task`, `Coordinator` ([its view](coordinator.md#coordinator-view)), `Open main tree`, `Project knowledge…`, `Project icon…`, `Review notes…`, `Reveal in Finder`, `Copy path` and `Remove project…`. `Remove project…` moves the project's data folder to the Trash.

<a id="repo-discovery"></a>
### Discovery

`discoverScopes(projectPath, managed)` in `packages/git/src/scopes.ts` walks the tree from the project's real path:

| Rule | Value |
| --- | --- |
| `.gitignore` | Ignored on purpose. This is the only way to find independent repos that the parent ignores. |
| A candidate | A directory holding a non-symlink `.git` (a directory or a file) |
| Depth | `discoveryDepth = 4` levels below the root |
| Skipped directories | `.git`, `node_modules`, `.pnpm-store`, `dist`, `.next`, `.build`, `build`, `vendor`, and every `.brigadir*` |
| Walk cap | 10 000 directories. Above that, discovery fails. |
| Validity | `git rev-parse --show-toplevel` must equal the candidate path. An uninitialized or invalid `.git` is not a repo. |
| Linked worktrees | A `.git` file that `git worktree list` reports as a linked worktree of the candidate is excluded, together with everything under it. This keeps `.claude/worktrees/*` from showing up as new repos. Worktrees the app manages are passed in through `managed`. |
| `id` | The first 16 hex characters of sha256 over the canonical path |
| `name` | The path relative to the root (`.` for the root). The UI shows the root under the project's name. |
| `remote` | `remote.origin.url` with credentials, query and fragment removed |

Repo kinds (`ScopeKind` in `packages/core/src/launch.ts`):

| Kind | Meaning |
| --- | --- |
| `root` | The project folder itself |
| `submodule` | A repo for which `--show-superproject-working-tree` is non-empty |
| `nested` | An independent repo under the root, gitignored or not |
| `worktree` | A `.git` file that is not an excluded linked worktree |
| `external` | A git repo outside the root, added by hand ([Folders from outside](#external-folders)) |
| `folder` | A folder without git, added by hand. It is context the agent reads. |

<a id="discovery-refresh"></a>
### Refresh without rewriting history

- Refresh and the host's watcher, which watches for `.git` directories appearing or disappearing, re-run bounded discovery. Watch events are debounced. The app's own refs and indexes and the build and dependency trees are ignored.
- A new repo gets its baseline when it is first found. Earlier checkpoints are never rewritten.
- A repo that disappears stays in metadata with `available: false`. The other repos keep working.
- Paths are checked for symlinks and for escaping the project. Discovery does not follow symlinks.
- A metadata change emits `scopes.changed`, even when the tree delta is empty.
- An existing choice survives rediscovery. A repo found after the project was set up arrives **unselected**.

<a id="repo-selection"></a>
## Repo selection: in the task or not

A repo has one stored state per task, `selected` (`ScopeChoice.selected`). The app keeps no other per-repo flag. Everything else is a function of `selected` in `packages/core/src/scope-select.ts`, and no result of these functions is ever stored:

| Function | True when | Used for |
| --- | --- | --- |
| `inTask` | selected and a git repo | diff, lock, write access, manifest |
| `watched` | not selected, a git repo, still listed | snapshot that backs `scope.violation` |
| `contextOnly` | selected and `folder` | read-only context: no diff, no lock, no writes |
| `writableByAgent` | `inTask` and available | the host's write policy |
| `snapshotted` | a git repo that is available and listed | every git repo of the project is snapshotted, selected or not |

Rules:

- A selected git repo appears in the diff, takes a lock and is writable by the agent. An unselected repo gives no diff, takes no lock and cannot be written.
- "Writes but hidden" and "visible but read-only" do not exist. A verifier that must not write takes the same repos as its parent, and the host refuses its writes because of its role (`checks: true`), not because of its repo set. See [Crew](crew.md).
- Locks equal the task's selected git repos (`launch-locks.ts`), so a conflict shows up when the chip is picked, not after start.
- The unreviewed-changes dot counts only selected repos. Writes into an unselected repo surface as `scope.violation`, which is a different signal.
- The selection UI is a row of chips in the launch sheet: an unselected repo shows as `+ name`, a selected one as `× name`, and `Add folder…` ends the row. See [Tasks](tasks.md).
- The task's Repos panel keeps one menu item per row, `Add to the task` or `Remove from the task…`. While the agent runs, the item is disabled with the reason `Stop the task before changing its repos.` A repo outside the task shows a lock mark labelled `Outside the task` and no `+N −M`. See [Sidebar](sidebar.md).
- `Files` panel visibility follows `inTask`.

<a id="selection-compat"></a>
### Reading older records

`isScopeChoice` accepts either `selected` or the old pair `diffEnabled` / `agentWritable`. `normalizeScopeChoice` maps the old pair as follows: `selected = agentWritable`, so `diff: true, write: false` becomes unselected and `diff: false, write: true` becomes selected. The old fields are dropped when the record is read and never written back. Files take the new shape on their next save. `schemaVersion` does not change.

<a id="external-folders"></a>
## Folders from outside the project

A task can include a folder outside the project root:

- `external`: a git repo, for example a backend next to the frontend. It has a diff and the agent can write to it.
- `folder`: a folder without git. The agent only reads it.

**The folder belongs to one task.** Whether it comes from the launch sheet, the task's Repos panel, `add_folder` or `create_task`, the folder lives only in that task's `launch.scopes`. It is never written to the project's `workspace.json` and never becomes a project default. Old `folders` entries in `workspace.json` are not read and disappear with the next write of the project settings.

| Rule | Behaviour |
| --- | --- |
| Description | `LaunchSettingsStore.describeFolder` in `main/launch-settings.ts`: `realpath`, must be a directory, `id` = sha256(canonical path)[0..16], kind `external` when `rev-parse --show-toplevel` equals the path, otherwise `folder` |
| Name | The folder's own basename. If that name is taken in the project or task, the parent's name goes first (`parent/name`). The full path, shown with `~`, is the second line and the tooltip. |
| Storage | An absolute canonical path. It is never stored relative to the project or with `~`. `~` is only a display form. |
| Inside the root | Refused (`The folder is inside the project`). Discovery owns those repos. |
| No git | No tree, so no snapshot, checkpoint, `+N −M`, change list, lock, review or attribution. The chip carries the tail `no git`. The manifest gives it `writable: false` and the host write policy refuses writes to it. |
| Folder missing | The entry stays with `available: false`, and the row reads `Folder unavailable`. It takes no lock, gives no diff and is not passed to the agent. The task does not fail. Only the person removes the entry. A repo under the root that is missing fails the launch instead (`A selected repo is unavailable`). |
| Worktree isolation | An external repo is not copied into the worktree. An isolated task works on it in place and takes a normal lock on it. |
| Deselecting | Deselecting removes the folder from the task: the row disappears and the folder is no longer snapshotted or watched. Adding it again uses `Add folder…`. A repo under the root stays listed as unselected. |
| Launch revalidation | `resolve()` rechecks every outside folder's path and id at launch. |
| Content | The app never reads or injects the folder's contents. The manifest gets its path, name, kind and access, like any repo. |

The launch sheet lists only the repos under the project root and the folders added in that same sheet. A task proposed by `create_task` takes the source task's selected folders plus its own `folders`.

<a id="folders-mid-task"></a>
### Adding a folder to a running task

- **Person**: `Add folder…` is the last row of the task's Repos panel (IPC `scopes:add-folder`) and is not shown for the main tree. It opens the system folder picker (`Add a folder from {machine}`) and works while the agent is running. A failure shows a toast with `Retry`.
- **Agent**: the MCP tool `add_folder` takes an absolute path. The host refuses missing paths and paths inside the project, and answers `The folder is already in the task.` when the folder is already there. Otherwise main describes the folder and a permission card asks `Add <name> to the task` (with ` · read only` for a `folder`), with `Allow` and `Deny`. Both kinds ask. The tool returns `added`, `name`, `path` and `writable`.
- The folder joins the task at once: diff, lock (for in-place tasks), write policy and the repo manifest that goes with the next prompt. ACP roots change at the next turn boundary: before the next prompt the host reconnects the adapter with `session/load` and the new `additionalDirectories`. In `Terminal` mode the folder goes into the next prompt's `additionalContext` and the CLI keeps running.
- A git repo that another task holds locked is not added. A folder is removed through its row's menu, and only while the agent is stopped.

**Why.** The need for another folder comes up in the middle of work, and stopping the task for it loses the turn. Reconnecting at a turn boundary loses nothing, because `session/load` restores the session.

<a id="worktree-isolation"></a>
## Isolation is per repo

`git worktree add` does not populate submodules, and a gitignored nested repo never reaches a worktree. An isolated environment is therefore one worktree **per in-task git repo** under the root, assembled into the same path structure, followed by the project's `setupCommand`. External repos and `folder`s are excluded and stay in place. The order is fixed, because `git worktree add` refuses a non-empty directory:

1. the root's worktree (it leaves submodule directories empty);
2. submodule worktrees, created in those empty directories (the root then sees a valid gitlink and its `git status` stays clean);
3. worktrees of the nested independent repos;
4. `setupCommand`, for example `pnpm install`.

Unselected repos still go into the worktree as context. The UI shows each repo's isolation state, worktree or in place. Preparation, locks and cleanup are covered in [Tasks](tasks.md).

<a id="write-policy"></a>
## Write policy and violations

- ACP fs callbacks validate paths against the root and apply the policy of the **most specific** repo containing the path. A writable nested repo inside a read-only one is allowed.
- Writes to an unselected repo or a `folder` are refused with a reason. Writes to existing files use compare-and-swap, and new files are created exclusively, so a write never overwrites someone else's change. The host serializes agent writes with the person's Save and with checkpoints.
- Unselected git repos are still snapshotted. A change to one during a turn produces a durable `scope.violation` event with the changed paths. The UI keeps the latest warning for each repo. OS and sound notifications follow the notification preferences, and the in-app warning is always available. A Save by the person is not a violation. The signal records that a change happened. It does not name the process that made it and is not a shell sandbox. A `folder` has no tree, so it cannot be watched, which is one more reason the agent may not write to it.

<a id="agent-context"></a>
## Roots and repo context for the agent

- `additionalDirectories` (ACP `sessionCapabilities.additionalDirectories`) receives every selected, available, non-root repo path, `folder`s included. Without it the agent could not read them. It is sent on `session/new` and `session/load` only when the adapter negotiated it. It extends the cwd and is not a sandbox; the manifest and the host policy hold write access.
- The repo manifest (`packages/host/src/scope-context.ts`) lists each visible repo's name, kind, path, `writable` and the sanitized origin remote. GUI tasks send it with the first prompt, after metadata changes and after a reconnect. CLI tasks send it through the `UserPromptSubmit` hook's `additionalContext`. The person's prompt is never rewritten.
- Agent prompts are in English whatever the UI language.

<a id="project-screen"></a>
## Project screen

The detail area shows the project screen when a project or `All projects` is selected and no task is open. It is the project's home page, not a second sidebar.

<a id="screen-layout"></a>
### Layout

| Part | Contents |
| --- | --- |
| Title strip (`ProjectTitlebar`, 48 px, the look of the task toolbar over a half-pixel `--hair`) | The project's 20 px icon 9 px before its name, 13.5 / 600 (tooltip: the path shortened with `~`), or the tasks glyph and `All projects`; `Open main tree` (editor glyph, a single project only); the live agents button; a 1 × 16 `--line` rule; `Search Everywhere` |
| Toolbar (`ProjectToolbar`, row `data-size="m"`, 52 px, 20 / 16 px sides, 8 px gaps, a half-pixel `--hair` under it) | Left: the section title 15 / 600 with its `--fg2` glyph and a 13 `--fg3` count, `Tasks N`. The plain buttons are 500 with `--fg2` glyphs and `--fg3` counts. Then the knowledge counter (when there are proposals), the `Archive` button, the `Coordinator / Route / Team` segment (`Route / Team` on `All projects`), then `New task` with the shortcut hint (primary button, shown when there are tasks, on the team or while a status filter is active, never on `All projects`). |
| Knowledge strip | Under the toolbar, for a single project only: cards 10 px apart, 16 / 20 px in |
| Body | The [coordinator](coordinator.md), the [route](#route) or the [team](#team), an empty state, or skeletons while loading |

- `Open main tree` opens the project's main tree in the task window, the same as the project menu item ([Sidebar](sidebar.md#project-menu)): the Files tree, the editor and Git without a task. `All projects` has no such button, because a main tree belongs to one project.
- The screen shows tasks only; pull requests have [their own section](pull-requests-and-ci.md#pr-queue).
- In a window up to 1050 px wide, the switch shows glyphs with tooltips. The knowledge strip keeps the body's 16 px inset.
- The `Tasks` count is the number of tasks of the screen, the folded completed ones included.
- While `project-views.json` is being read, the switch is disabled and skeleton rows (columns when the team is the default) appear after 150 ms. A failed read leaves the current view and shows the toast `Could not read the project view.` with `Retry`. A failed save rolls back and shows `Could not save the project view.`.

<a id="screen-states"></a>
### States and rules

- **One state, the sidebar's.** Cards use the same status icon, status label and running predicate as the sidebar. Only the presentation is duplicated, never the source. Live progress comes from the task model, which journal events update, so the screen polls nothing.
- **No `+N −M` on cards.** It would cost a git call per task. The unread dot comes from comparing `activitySeq` with `task-reads.json` and costs nothing.
- **Empty state.** `No tasks yet` with a primary `New task` button and the shortcut beside it in the button's font. Under a status filter it reads `No matches` with no button. The team without a filter has no empty state: its columns say what each is for. Nothing is shown until the disk has been read.
- The status filter from the sidebar footer (and its "quiet scheduled runs" toggle) applies to the screen the same way it applies to the sidebar.

<a id="person-tasks"></a>
### Only the person's tasks

- The route and the team share one predicate with the sidebar: `personTasks` in `core/sidebar.ts`. A worker whose foreman is in the project (`crewTaskId`) lives inside its foreman. An orphaned worker is an ordinary task. Sub-foremen and their workers carry the root's `crewTaskId` and are hidden the same way.
- The [agent of a PR](pull-requests-and-ci.md#pr-agent) is not a task of the person's: it stands with its PR, never on the project screen.
- Under a status filter, a foreman stays if it or any of its workers matches. A foreman whose worker waits for the person gets the needs-you frame and sorts with needs-you (`crewNeedsYou`, see [Crew](crew.md)).
- A card of the team shows a helmet for a foreman and `person` for an agent; a row of the route says `{n} working`. Next to the helmet is the number of live workers (`working`, `needs-you`, `preparing`), with the tooltip `Active workers`. Zero is not shown.
- The `In progress` limit `N / M` counts every agent, workers included (`working` + `needs-you` across the scope against `agents.maxConcurrent`), and ignores the status filter. Its tooltip is `Concurrent agents`.
- Whatever the board shows, the `⌘J` / `⌘⇧J` queue, the sidebar footer chips, the collapsed-project badge, the Agents tab in Search Everywhere and the live agents popup still include workers.

<a id="board"></a>
## Tasks on the project screen

The switch in the toolbar holds the [coordinator](coordinator.md) and two views of the same tasks, `route` and `team`. The choice persists per project ([data](#board-data)). None answers for the other: the coordinator says what needs the person and takes work, the route says how far each task is and who decides next, the team says who has what.

<a id="route"></a>
### Route

A table with a sticky head and a row per task (`ProjectRoute.tsx`). The head and the rows share one grid: the task, then five equal stages; under 800 px the table scrolls sideways.

- **Head:** the task count over `Who decides · {level}`, then each stage's name over who answers there on the global [autonomy level](autonomy.md): `Approves`, `Questions`, `Disputes`, `CI failures` with `You`, `Brigadir`, `Agent` or `Arbiter`; merging is `Always you`.
- **Sections** are the sidebar's [task sections](sidebar.md#task-sections) in the same order: `In progress`, `In review`, `Completed`, `Backlog`. An empty section is not shown. A section folds on its heading for as long as the screen is open; `Completed` starts folded.
- **Section actions:** `In progress` carries the `N / M` limit, `Completed` `Archive the list`, `Backlog` the `+` (`New task in backlog`, not on `All projects`).

<a id="route-stages"></a>
### Stages

`taskRoute` in `packages/core/src/task-route.ts`. The stages are `Plan`, `Work`, `Review` (the agents' review of the changes), `PR and CI` and `Merge`.

| Where the task is | When (first match) |
| --- | --- |
| `Merge` | its pull request is ready to merge or merged |
| `PR and CI` | it has a pull request |
| `Plan` | its plan waits for an approval |
| `Review` | a review of its changes runs or waits |
| `Work` | everything else |

- Stages before it are `passed`, or `skipped` when the record says nobody passed them. Stages after it are ahead.
- The current stage shows what happens there: it waits for the person, an agent is on it, the turn ended and nothing waits, the agent stopped, or it failed. With the turn over, an open pull request is with its reviewers and checks.
- A completed task and one with a merged pull request stand past every stage.

<a id="route-record"></a>
### Who passed a stage

`task.json` keeps `route`, folded by the host from the journal (`foldTaskRoute`), so the screen reads no journal:

| Field | Values |
| --- | --- |
| `plan` | `you`, or `host` when autonomy approved the plan |
| `review` | `reviewing`; `passed` without open findings; `arbiter` or `you` — who settled the open ones |
| `ci` | how many CI failures the agent took by itself |

A task whose journal was written before the record has none: its passed stages stand as skipped.

<a id="route-row"></a>
### Row

- 60 px. The task: status glyph, title in one line with the unread dot, and under it the project (on `All projects`), the bot that started it, the task's own autonomy level when it differs from the global one, `{n} working` for a crew, and the age.
- The route: a 22 px mark per stage on one line and a word under it. A passed stage is green with the glyph of who passed it (`person`, `gauge` for Brigadir, `scales` for the arbiter, `bots` for the agent, a tick for nobody in particular); the current one is `--accent`, `--amber` with `!` when it waits for the person, `--red` when it failed, `--tint2` when the agent stopped; the rest are 7 px rings. The word is who passed it, or what the task does now. The whole of it is the mark's tooltip and accessible name.
- A row that waits for the person, or whose crew or pull request does, stands on `--card-wait`.
- A backlog row has the start of its prompt in place of the route, then `Edit` (a task that has not started) and `Start`. A completed row has `Archive`.
- The title is the row's button and covers the row: a click opens the task, or the sheet of a backlog task that has not started. The task's context menu opens on a right click, `Shift+F10` and the menu key.

<a id="team"></a>
### Team

A board with a column for everyone who works on tasks (`teamColumns` in `packages/core/src/board.ts`).

<a id="team-columns"></a>
<a id="board-columns"></a>

| Column | Tasks | Header |
| --- | --- | --- |
| `Backlog` | `backlog` | `+`: `New task in backlog` |
| `Your tasks` | the person's, and those of a bot that is gone | the `N / M` limit, `+`: `New task` |
| each bot of the project | the ones it started or was handed | its icon and name |

- Completed tasks have no card: a column says how many its owner completed in the last seven days. The route and the sidebar list them.
- On `All projects` every bot has a column. Brigadir's own column and one of a bot that no longer works in the project stand only while they have tasks.
- Under the heading of an owner: what it may do (the person's autonomy level; whether a bot starts tasks, `Start tasks · Asks first`, or `Paused`) and `Completed this week: {n}`.
- Cards sort by attention: `needs-you`, then `working`/`preparing`, `queued`, `rate-limited`/`failed`, `interrupted`, `done`. Ties go to the freshest `updatedAt`, then the title. `Backlog` sorts by freshness.
- Without a bot of one's own, a dashed panel after the columns says what a bot does and has `New bot`.
- The board stands 16 / 20 / 20 px in, columns 12 px apart on `--board-column` with radius 14 and 8 px inside; a column heading is 38 px over the list's 2 px top (room for the first card's ring), the name 12.5 / 600 and its count `--fg3`. A card is `--card`, radius 12, `--card-shadow`, 10 / 12 px in: an 18 px state line 11.5 `--fg2` (the state 600 in its colour), the title 13.5 / 18 500 in up to two lines 7 px under it, the description 12 / 16 `--fg2`, chips and the meta line (11 `--fg3`, the repo mono 11 `--fg2`) 9 px apart. Under the pointer the card takes `--card-hover-shadow`; dragged it drops to 40 %.
- Attention lives on the card: `needs-you` gets an amber ring (`--card-wait-line`) and an opaque warm fill (`--card-wait`, `--amber` at 6 %, 11 % dark, over `--card`) plus its status line, and unreviewed changes get the trailing unread dot.
- An empty column stays, drawn as a 56 px dashed `--line2` placeholder of radius 10 with its hint in 12 `--fg3`, because it is a drop target. The drop target is `--accent-soft` inside a 1.5 px dashed accent outline that takes no layout space.
- The board scrolls horizontally, and columns never collapse.
- The word "column" never appears in visible text. A column header is the section name with its count.
- `+` and `Archive` are quiet at rest and get a fill on hover. `All projects` has no `+` and no `New task`, because a task is created in a project.

<a id="board-moves"></a>
### Drops

The team's cards drag. Main validates the task key and the move (`Boards.move`, `Boards.hand` in `main/boards.ts`); the renderer never gets write paths.

| From → to | Action |
| --- | --- |
| `Backlog` → `Your tasks` | Start: through the main `LaunchQueue`, the same path the launch sheet uses |
| `Backlog` → a bot | [Hand the task to the bot](bots.md#hand-task) |
| at work → `Backlog` | Stop, release the host (`stopForRemoval`), then `backlog` |

- While a card is dragged, every place it can go says what the drop does. A bot that cannot take a backlog task is dimmed and says why.
- Any other drop is refused: the column does not highlight and the card returns to its place. A task at work does not change hands.
- The task menu has the same moves, and `Mark completed` and its way back (`boardMove`): complete stops the agent, then sets `completed`; back in progress runs nothing and sends no prompt, and the status becomes `done`.
- **Stop** cancels preparation, dequeues a queued task, pauses the prompt queue (`pausePromptQueue`), cancels the running turn and waits up to 15 s. The paused queue persists, and resuming it is the person's action. Without the pause, the queue would start its next prompt in a task that was just finished.
- A task moved back to `Backlog` keeps its journal and baseline. Starting it again resumes. Its card reads `Backlog` instead of `Not started` (`hasStarted`).
- `completed` is set by the person from a menu, or by [the merge of the task's pull request](tasks.md#merge-completes). Late agent events never overwrite it. A `failed` task moved to `Completed` loses its error line, but the reason stays in the journal.
- **A drop never navigates.** The screen stays where it is whatever the action does to the agent. A click right after a drag is swallowed (300 ms latch). Every drop has an equivalent in the task context menu or on the route, so dragging adds no capability.
- **Keyboard focus follows the card.** After a move from the context menu, the card that had focus gets it back in its new column, also when the move lands later than the menu action (a stop that waits for the turn, up to 16 s). If the person has focused something else meanwhile, focus stays there.
- First prompts are serialized in the main `LaunchQueue`. A duplicate request for the same task joins the one in flight. Cancelling a lock-conflict dialog keeps the task in the backlog. Starting a worktree that is already prepared again does not repeat setup or the first prompt.

<a id="board-card"></a>
### Card

`BoardCard` (`renderer/ProjectBoard.tsx`), the card of the [team](#team).

1. **State line**: the type glyph (helmet or `person`) with the live worker count, the status icon and label, the unread dot, and hover actions. Labels: `Not started`, `Backlog` (a backlog task that has started before), `Queued`, `Preparing…`, `Working`, `Needs you`, `Turn completed`, `Stopped`, `Error`, `Rate limited`, `Completed`. The label stays on one line.
2. **Title**: up to two lines, ending in an ellipsis.
3. **Description**: the start of the prompt, at most two lines. It is hidden when it equals the title. Empty lines are not reserved.
4. **Model and effort chips**: `Chip` S with the provider mark (Claude in `--providerClaude`, OpenAI for Codex) and the provider's names (`modelName`, `effortName`).
5. **Meta line**: one repo shows its name, several show a count (`3 repos`); the root shows the project name. Then the worktree branch (`ui/BranchName`, middle-truncated, never shrinking before the repos do), the attachment clip with a count for backlog tasks, the PR badges, and the relative age. On `All projects` the project icon and name replace the repos.
6. Relay links (`RelayLinks`) can follow under the card.

Hover lights the frame across the whole card and shows a grab cursor. Hover actions keep their space at all times (opacity changes, not layout) so the row does not jump:

| Action | Shown on |
| --- | --- |
| `Edit task` | `backlog` tasks that have not started. Opens the same launch sheet, filled in and titled `Edit task`. Saving rewrites the existing `task.json`; a prompt already sent can never be edited. Clicking such a card does the same. |

Deleting a completed task is done from the context menu or the Archive window, not the board. The main channels `board:delete` and `board:clear` still exist, and the latter opens a dialog that names the count, crew workers (`Crew workers are deleted too: {n}.`) and uncommitted worktree files. The UI does not call them. `Archive the list` opens `Archive the list… N tasks` (`Archive hides the tasks and deletes nothing.`) and archives every task in the column that can be archived, workers only together with their foreman. See [Tasks](tasks.md).

<a id="card-options"></a>
### Model and effort from the card

- Each chip opens the same native menu as the composer and launch-sheet chips (`Boards.optionMenu`, header `Model` / `Effort`).
- A chip is disabled while the task is `working` or `needs-you`, for terminal tasks, and when there is no select option. The disabled chip keeps its frame and has the tooltip `Agent options are available after the first launch.`.
- Catalog: the task's own `agentOptions`. A backlog task with no catalog borrows the most recent catalog already announced by a GUI task of the same provider. The app never starts an agent just to fill a chip.
- For a backlog task or a disconnected agent, the choice goes into `task.json` (`agentOptions`, `launchOptions`, `modelName` / `effortName`). On a live session it is sent as `setOption`. At launch the saved choice is applied through the provider before the first prompt, and a stale value the catalog rejects is not masked with an invented substitute. A CLI task gets model and effort from launch flags instead.

<a id="board-data"></a>
### Data the board reads

- The board reads only task metadata, never a journal or git per card. `task.json` carries the provider names of model and effort, the last announced catalog, chosen deferred options, `hasStarted`, `activitySeq`, `scopeNames` and `worktreeBranch`. `updatedAt` comes from the metadata file's mtime, with no migration write. Viewing a task does not rewrite the host-owned `task.json`.
- `project-views.json` (`ProjectViews` in `main/views.ts`, `schemaVersion: 1`) has two maps keyed by project id, with `*` for `All projects`:
  - `views`: `coordinator` (never for `*`) | `route` | `team`; the values `board` and `list` read as `route`. Default: `settings.projects.defaultView` (`route` | `team`), set in Settings ▸ Appearance ▸ Tasks.
  - `modes`: the record `*` keeps the filter of the [PR queue](pull-requests-and-ci.md#pr-queue), `{ tab, filter, project? }`: `filter` is `all` | `mine`, `project` a project id. Records of single projects are read and left as they are.
- Corrupt or newer documents are never overwritten. Writes are serialized, and quit waits for them to finish.

<a id="all-projects"></a>
## All projects

- The rail's `Tasks` tile (tasks glyph) or `⌃⌘1`, with Tasks open, leads here from a task or a project ([Sidebar](sidebar.md#all-projects)). It opens the **same** screen with the tasks of every open project: the same sections and columns, the same `Route / Team` and the same drops. This answers "who is waiting for me" across all projects.
- Sorting runs across all projects. The project is a property of the row or the card (its icon and name), not a grouping axis.
- Only one thing is selected in the sidebar at a time. While `All projects` is shown, no project is current: no project row is highlighted, the repo panel is hidden, and `New task` (button, `⌘N`, menu item) is unavailable. The screen is left when a task or a project is selected.
- `Archive the list` stays and acts on every project's completed tasks.

<a id="project-colors"></a>
### Project colour slots

- A slot is a pure function of the project id, never stored: FNV-1a over the id gives the preferred index among 9 slots (`projectColors`). The layout is computed over all open projects sorted by id, and a collision probes forward. Up to nine projects always get distinct slots. Adding a project can shift the slots of projects whose preferred index it takes.
- One layout serves the whole app, so the sidebar and the boards agree.
- The slot gives the default colour of a project icon (`projectIconColorAt`) and the board tokens `--project-0…8`. The palette avoids red, amber and the accent blue, which already mean failure, "needs you" and selection. Any two slots differ in saturation as well as hue.

<a id="pr-badge"></a>
## PR badge on task cards

A task card shows a badge for its branch's PR in the meta line, before the age: state mark, `#N`, a review glyph if a review has started, and checks. Only open PRs and drafts get a badge. A task with several repos shows up to two badges, then `+N`. Clicking a badge opens the PR in the [Pull requests section](pull-requests-and-ci.md#pr-queue) (reading GitHub first if needed). If GitHub does not list that PR, the task opens with its own PR panel. Clicking the rest of the card behaves as usual.

<a id="project-knowledge"></a>
## Project knowledge

Brigadir notices when agents in **different tasks** ask the person the same question, and proposes adding the answer to the project's agent instructions. Nothing is ever written without the person.

<a id="knowledge-mining"></a>
### Mining

- **Signal**: only structured `question.requested` / `question.resolved` pairs from task journals. A question is a protocol fact and the answer sits right beside it. Text heuristics are not used.
- **Clustering** (`packages/core/src/knowledge.ts`): tokens with stop words removed and light stemming. Two questions match with at least 2 shared tokens and Jaccard ≥ 0.34. A cluster with sources from two different `taskId`s becomes a proposal. Two turns of one task are not enough.
- **Rate**: at most one new proposal per project per day. Restoring a rejected proposal bypasses this limit; it restores the right to be shown, and the next run rebuilds the card.
- **Reading budget**: a byte cursor plus turn counter per task (`JournalCursor`), at most 256 KiB per task and 1 MiB per run, with journal rotation handled. Only lines that contain a `"question` marker are parsed. Runs happen when a project opens and after turns. State lives in `~/.brigadir/projects/<id>/knowledge.json` (32 MiB cap), which holds proposals, rejected signatures, restorations, receipts and cursors.
- Further detectors plug in as new suppliers of `KnowledgeExchange` pairs.

<a id="knowledge-card"></a>
### Proposal card

- The strip sits under the screen's toolbar in both views, for a single project's Tasks section, and not on `All projects`. With proposals present, the toolbar shows a knowledge button with their count. Clicking it expands the first card. Its context menu, and the project context menu's `Project knowledge…`, open `Rejected proposals` (a sheet with `Restore`, S buttons).
- A card is `--card`, radius 14, `--card-shadow`; its head 12 / 12 / 12 / 14 px in with the `--fg2` glyph, the title 13.5 / 600, the question 12.5 `--fg2`, the note 12 `--fg3`. Expanded, `Show text` turns into an accent-soft `Collapse` and the body stands 42 px in, parts 10 px apart. The rejected-proposals sheet and the file dialog hang under the title strip: 500 wide, the window colour, radius 14 at the bottom, a 46 px head and rows of 44 px between half-pixel hairs.
- **Collapsed**: `Repeated question · N tasks`, the question, the line `Add the answer to the project instructions so future tasks can use it.`, then `Show text`, `Reject` and `Add`. `Add` on a collapsed card expands it and never writes blind.
- **Expanded**:
  - `Destination`: a filled repo popup (root by default) and an editable `Instruction file` (default `CLAUDE.md`), `At the end of the file` (`· New file` when it does not exist).
  - `Current file` reveals the file's current text.
  - An editable `Addition` textarea, mono 12 / 19 on a tint of radius 10; `Current file` in `--fg2` inside a half-pixel `--line`.
  - The note `An agent writes this text using your subscription. You can edit it before adding.` with `Generate again`.
  - `Sources` under a half-pixel hair: 28 px ghost rows that open each source task at its turn, the task 12.5 / 500, the turn 11.5 `--fg3`.
  - A footer across the card under a half-pixel hair with the path (mono 11.5 `--fg3`), `Refresh preview`, `Reject` and `Add`.
- **Text generation**: a one-shot call to the helper agent, made only when the card is expanded or on `Generate again`, never during mining. The prompt is in English and treats the exchanges as untrusted data.
- **Write**: the addition is appended to the working tree and left uncommitted; the person commits it. The preview is bound to the whole file. `Add` and `Undo` compare the full file content again before changing it. If the file changed after the write, Undo is not offered, so nobody else's work is cut. Prepared receipts let an interrupted write recover.
- **After Add**: a receipt row shows a green check, `Added to CLAUDE.md`, the added lines inline (`DiffCode bare`), `Undo` and `Show the file`. The receipt is a row because it holds an action; a toast could not. The file dialog names the file, with the full path as the name's tooltip.
- **Reject** is permanent for that question signature until it is restored.

<a id="project-icon"></a>
## Project icon

The project icon (`Project.icon`, `packages/core/src/project-icon.ts`) appears in the sidebar, on boards and in the archive. Each icon has one of nine colours (`red`, `orange`, `yellow`, `green`, `teal`, `blue`, `purple`, `pink`, `gray`).

| Kind | Source |
| --- | --- |
| `lucide` | A Lucide name. `by: agent` (picked automatically) or `person` |
| `monogram` | Letters of the name |
| `repo` | An app icon found in the repo (Expo, React Native, web, Electron or Tauri locations, monorepo apps one level down), as a ≤ 96 px PNG |
| `image` | `~/.brigadir/projects/<id>/icon.png` (square PNG, at most 512 px). `image` in `project.json` holds a 72 px PNG data URL, so snapshots and remote windows never read the file. `by: agent` means Codex drew it. |

- **Automatic pick**: for a project without an icon, the hint model gets the name, the `package.json` `description` and the first README line as material, not as instructions, and returns a Lucide name, colour, reason and suggestions (`iconPick`, 30 s timeout). If it fails it falls back to a monogram in the project's slot colour. Asked projects are tracked in `project-icon-asks.json`. A background pick never replaces an existing icon.
- **Picker** (`Project icon`, from `Project icon…` in the project menu or Enter on the sidebar tile): tabs `Icon` / `Monogram` / `Image`, a `Colour` choice (not on `Image`) and `Reset to monogram`. Every choice saves at once.
  - `Icon`: the agent's pick with its reason and `Pick again`, `Search icons` over names and tags, `Suggested`, `All icons`.
  - `Image`: `Your image` (or `Drawn by Codex`) as a 36 px tile with `Or drag or paste it` and `Choose file…`. Drag onto the tab or `⌘V` also works. An existing `icon.png` stays offered after switching to another icon, and clicking the tile brings it back. Then `Generate with Codex` with an optional `What should it show?` field (`Enter` also generates) and `Generate`, which shows a spinner and `Generating…`; the result becomes the icon at once. Last comes `Found in the repo`. A read failure shows `Could not use this image.`.
- **Image pipeline**: the renderer decodes the image with `<img>` (PNG, JPEG, GIF, WebP, SVG, AVIF, BMP, ICO), crops it to a centered square of at most 512 px and encodes PNG. Main receives only PNG bytes (`setProjectImageIcon`, ≤ 8 MB), re-encodes them through `nativeImage` and writes `icon.png` plus the 72 px thumbnail. Bytes rather than a path, so a remote window works the same way. Copying makes the icon independent of the original file.
- **Generation**: `codex exec --json --ephemeral --skip-git-repo-check -s read-only --enable image_generation` runs in the helper directory with stdin closed and a 3-minute limit. The English prompt asks for a square app icon with one simple centred symbol, a solid background and no text, built from the name, `description`, README line and the person's hint. Main takes `thread_id` from `thread.started`, and after `turn.completed` it reads the newest PNG in `$CODEX_HOME/generated_images/<thread_id>/`, stores it and removes that directory. If Codex is turned off, missing from PATH or out of its weekly window, the toast is `Codex is not available.`. Other failures show `Could not generate an icon.`.
- `Reset to monogram` keeps `icon.png`. A new image or generation overwrites it. `Remove project…` sends it to the Trash with the project. A paired phone client cannot change icons.

<a id="later"></a>
## Later

- Choosing who decides at a stage from the route, for one task.
- The route and the team on the phone.
- A second knowledge detector based on repeated identical tool calls (`Grep`/`Read` on the same config files), added as another `KnowledgeExchange` supplier.
- History of generated icon variants.

<a id="non-goals"></a>
## Non-goals

- Bulk actions on the project screen (stop all, merge all).
- A separate filter or search on the project screen; the sidebar footer filter applies.
- Custom board lanes or a `lane` field; columns come only from who works on a task.
- A "show workers" toggle on the project screen.
- `+N −M` on board cards.
- A "mark as reviewed" drop; the unread marker clears when the diff is opened.
- Closing or merging PRs by dragging.
- Writing agent instructions automatically, committing them, analysing knowledge in real time during a turn, or keeping a separate knowledge file next to `CLAUDE.md`.
- Agent writes into a folder without git, or creating a git repo in an added folder.
- Storing added folders relative to the project, or removing missing folders automatically.
- A per-repo "show diff" flag that changes write access.
