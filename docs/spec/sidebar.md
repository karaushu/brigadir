# Sidebar

The sidebar is the only place that tells the person about every other agent while one task fills the main area, so it is
built to be read at a glance: project groups under one header each, one row per task, a state glyph that never moves, and colour only
where something needs attention. A 48 px sections rail on its left switches what the sidebar lists (Tasks, Pull
requests, Notes, Schedules) and carries the global tools (notifications, Remote, limits, Settings).

<a id="layout"></a>
## Layout

```
┌rail┬─ strip (traffic lights · toggle) ─────────┐  ← one 48 px strip, --hair hairline under rail and list
│ ▦  │ [Filter tasks ………………]  [▭|☰]  [≡]          │  ← text filter, grouping, «Filter by status»
│ ⑂  │ ──────────────────────────────────────────── │  ← --hair line over every project
│ ✎  │ ◼ web-app                  (!2)  ⌂3   +      │  ← 40 px project header; on hover ◼ becomes ⌄
│ ◷  │  In progress · 2                             │  ← section heading
│    │  ! Fix kit Button focus ring        ●  ✱     │  ← task row: glyph · title · tail
│    │    Permission · git push                     │     activity line (live tasks)
│    │    ⑂ brigadir/kit-focus   +12 −3  #503 👁    │     tree line
│    │ ┌ ◌ ⛑ Split kit exports          3   ⌄ ┐     │  ← crew card (soft fill), workers under the title
│    │ │      ◌ Developer · tokens          ✱ │     │
│    │ └─────────────────────────────────────┘     │
│    │  Completed · 1                               │  ← section heading; the chevron shows on hover
│    │  ✓ Migrate pnpm workspace          2h       │  ← quiet 32 px completed row
│    │ ──────────────────────────────────────────── │
│    │ ◼ mobile                   (!1)  ⌂4   +      │  ← collapsed project: needs-you pill, archive, «+»
│ 🔔 │                                              │
│ ⇄  │                                              │  ← rail foot: Notifications, Remote,
│ ◔  │                                              │     limits, Settings
│ ⚙  │                                              │
└────┴──────────────────────────────────────────────┘
```

- The sidebar runs the full window height. The window buttons sit on its strip; the task or project toolbar covers only
  the main area to its right. The strip (`--strip-h`, 48 px) is a window drag region; on macOS the traffic lights are
  centred in it (`trafficLightPosition`), on one line with the toggle and the main area's title.
- Background is the flat opaque `--sb` token, not a translucent material, so the frame never changes tone with what is
  behind the window. Colours are semantic tokens with light/dark variants, never hardcoded.
- Lines are drawn inside the box so they take no layout pixels: half a pixel of `--line` on the sidebar's right edge and
  of `--hair` under the strip (rail and list) and over every project group; 1 px of `--hair` between the rail and the
  list, so it stays visible on any screen. The list starts 10 px under the strip.
- There is no footer: the limits, Remote, notifications and Settings live at the foot of the rail.
- There is no tree indentation for tasks. Grouping is done by the project header with the hairline over it, and by the
  crew card. Project groups have no frame.

<a id="grid"></a>
### One grid

Everything in the list stands on one grid, so nothing looks shifted (measured from the list's left and right edges):

| Line | Value |
| --- | --- |
| Content edge | 12 px from both edges; rounded controls (filter field, `Add a project`, the crew card) start 8 px in |
| Glyph column | centre at 23 px: `Add a project`, the project tile, task, completed and crew glyphs |
| Text column | 41 px: project names, task titles, `Add a project`, completed titles; `Completed · N` starts on the glyph column (15 px) |
| Right edge | every trailing glyph ends 12 px from the right edge: provider, `+`, archive, age, `Filter by status`; inside the crew card everything trailing (count, chevron glyph, worker providers) ends 11 px from the card's edge |
| Project header | 40 px, the 22 px tile centred: 9 px above and below |

<a id="window-chrome"></a>
### Strip and sidebar toggle

- One toggle button for both states, `Hide sidebar · ⌃⌘S` / `Show sidebar · ⌃⌘S` in its hint (`View ▸ Toggle sidebar`,
  command `sidebar-toggle`, `Ctrl+Command+S`; the VS Code keymap preset uses `CmdOrCtrl+B`).
- The toggle is a 28 px icon button, radius 8, `--fg2`; under the pointer `--hover` and `--fg`.
- Sidebar shown: the toggle sits on the sidebar's top edge, 10 px from its right edge; it follows the edge when the width
  changes.
- Sidebar hidden: the toggle moves into the main area's header right after the traffic lights (`left: 84px`), and the
  header title moves over to clear it. On Windows and Linux the ☰ app-menu button stays at the top of the rail and the
  toggle stands 10 px after the rail. When the Remote chip is shown it follows the toggle.
- The toggle and the resize grip are placed last in the DOM: Electron resolves `-webkit-app-region` in document order,
  so a `no-drag` control before a drag strip would be swallowed.
- The toggle and the Remote chip stand above the strip they are in: the task toolbar and the project header are raised
  over the work area, and a toggle under them could not be seen or clicked.
- Hiding snaps ([appearance#motion](appearance.md#motion)): the list is gone at once and its width is 0; the hidden list
  is `inert` and `aria-hidden`. The rail stays.

<a id="width"></a>
### Width

| Rule | Value |
| --- | --- |
| Range | 220–480 px, default 280 |
| Stored | `sidebarWidth` in `surface-layout.json`; a file without it reads 280, an out-of-range value is rejected |
| Grip | shared `ui/ResizeHandle` on the right border: zero layout pixels, 4 px grab zone each side, `col-resize`, a 2 px `--accent` line only on hover and keyboard focus; runs the full height including the strip (`no-drag`) |
| Keyboard | ←/→ by 20 px, Home/End to the limits |
| Narrow window | effective width `min(saved, max(220, 100vw − 540px))`; the saved value is kept and comes back when the window widens |
| Hidden sidebar | no grip; the width is kept for the next show |

Why: long task and project names truncate at 280 px on wide screens, while laptops want the pixels for the chat; every
other column already resizes by its edge, so no separate setting exists.

<a id="section-rail"></a>
## Sections rail

A 48 px column left of the list, `--sb` ground, `ui/Rail` (`Rail`, `RailSection`) built from `IconButton`s. The whole
column is one control size: `data-size="xl"`, tiles 40 px, glyph 18, radius 10 (one-row-one-height rule), 4 px apart; the
first tile stands 8 px under the strip, the last 10 px over the window's bottom edge. A half-pixel `--hair` vertical line
separates it from the list, starting under the strip.

| State | Look |
| --- | --- |
| Hover | `--tint` over the whole tile |
| Open section | `--sel` fill, glyph `--accent` (hover keeps it) |
| Pressed / popover open | `--tint2` |
| Focus | accent focus ring |

No labels: the name and shortcut are in the hint (`Pull requests · ⌃⌘2`), shown after 500 ms, immediately while the
pointer travels along the rail. No stripes or borders.

<a id="rail-sections"></a>
### Sections (top)

| Tile (EN label) | Glyph | Opens | Count / dot | Shortcut (macOS · Win/Linux) |
| --- | --- | --- | --- | --- |
| `Tasks` | `tasks` | the task list below (default section) | amber pill: listed tasks in `needs-you` | `⌃⌘1` · `Alt+1` |
| `Pull requests` | `pr-branch` | the PR queue, see [Pull requests](pull-requests-and-ci.md#pr-queue) | accent pill: PRs in `Needs you` | `⌃⌘2` · `Alt+2` |
| `Notes` | `note` | Notes screen and the notes list, see [Notes](notifications-slack-notes-and-schedules.md) | none | `⌃⌘3` · `Alt+3` |
| `Schedules` | `schedule` | Schedules screen and list, see [Schedules](notifications-slack-notes-and-schedules.md) | dot: red — last run failed, amber — missed run waits, accent — a run is working | `⌃⌘4` · `Alt+4` |
| `Bots` | `bots` | bots and their chats — Brigadir first — with the bot panel, see [Bots](bots.md#section) | amber pill: bots' Needs you requests; else accent dot: a setup is left unfinished | `⌃⌘5` · `Alt+5` |
| `Todo` | `todo` | to-do lists and the open list, see [Todo](todo-and-slack-inbox.md#todo-entry) | none | `⌃⌘6` · `Alt+6` |
| `Slack` | `slack` | Slack conversations by folder, day and week summaries, see [Slack section](todo-and-slack-inbox.md#slack-inbox-entry) | amber pill: conversations in `Needs reply` | `⌃⌘7` · `Alt+7` |

- Count pill: 14 px high, 3 px from the tile's top and 2 px from its right edge, 9 / 700, ringed 2 px in the rail colour;
  amber is `--amber-fill` under `--on-amber`, accent is `--accent-fill` under `--selfg`; above 9 it reads `9+`.
- Dots (Schedules, Brigadir, the foot's tiles): 7 px, 8 px in from the tile's top-right corner, ringed 2 px in the rail colour.
- Shortcuts are `View` menu items (commands `section-tasks`, `section-prs`, `notes`, `schedules`, `section-bots`, `section-todo`, `section-slack`); ☰ on Windows/Linux has
  the same items.
- A module that is off (Pull requests, Notes, Schedules, Todo, Slack) removes its tile; the other shortcuts do not shift.
- <a id="all-projects"></a>`Tasks` also leads to [all projects](projects-and-board.md#all-projects): with Tasks open, its tile or shortcut shows
  their screen in place of a task or one project's screen. The sidebar has no row for it.
- Clicking the open section's tile, or pressing its shortcut again (for `Tasks`, on the screen of all projects), hides/shows the sidebar. Another section's tile shows
  the sidebar with that section.
- `Pull requests` shows the queue of all projects, or of the one its filter names. What Tasks showed (a task or a
  project board) is remembered and restored on return to Tasks. Opening a task from anywhere (⌘J, a notification) while
  in Pull requests switches back to Tasks.
- Persisted: `sidebarSection` in `surface-layout.json` (`tasks` | `prs`); a missing or unknown value opens Tasks. Notes,
  Schedules, Brigadir, Todo and Slack are screens of their own and are not stored there.
- The other sections' lists use the same look as tasks (one look, one component): a filter row, a 36 px «All …» row where it
  makes sense, project groups under a header, rows with a 14 px glyph and a second line, hover and selection on the whole row.
  A group that is not a project (`No project`, `Chats`, `Inbox`, `People`, `In the archive`) has its glyph on a grey
  22 px tile in the project icon's place.
  Empty sections show one sentence and one action (`No notes yet` · `New note`, `No schedules` · `New schedule`,
  `No pull requests`). The section's `+` action sits in its filter row.
- <a id="section-list"></a>A section list (Notes, Schedules, Todo, Slack) is `ui/SectionList`. `ListGroup`: a 32 px heading, no lines between the groups — the name 12 / 600 `--fg2` 14 px in, an avatar before it where the group is a person's, its count `--fg3`, the group's action at the end; the whole heading folds the group and hovers in `--hover`, the chevron shows on hover, on focus and while the group is folded. `ListRow`: edge to edge, 8 / 13 px in — a 20 px [status tile](appearance.md#status-tile) (accent when chosen) or a person's 22 px avatar, the title 13 / 500 with quiet words after it where they help, a line in 12 `--fg2` that starts with the state in 600, a line in 11.5 `--fg3`; hover `--hover`, chosen `--sel`. A row may end its title's line with a 7 px amber dot (something there waits for the person) or with a 14 px mark, which size S actions replace on hover or focus.
- The Notes, Schedules, Todo, Slack and Bots screens have a [screen head](appearance.md#screen-head) with the live agents and
  Search Everywhere behind a rule at its end. The Brigadir chat's head has `Open Settings` and `New chat`. An
  empty screen is the section's glyph (22, `--fg3`), the title 13 / 600 and its action.
- Notes has no «All notes» row (the right side always shows one note).

<a id="rail-foot"></a>
### Rail foot

| Tile | Behaviour |
| --- | --- |
| `Autonomy` | glyph `gauge`, its needle at the global level; opens the level popover, see [Autonomy](autonomy.md#tile) |
| `Talk to Brigadir` | glyph `mic`; starts a [voice session](voice.md#voice-start) and opens its popover (`⌃⌥⌘Space` starts or ends one); while one is live the tile shows its [state](voice.md#voice-tile) — level bars, a spinner, `mic-muted` — and a click opens the popover; absent when the Voice module is off |
| `Notifications` | bell; opens the notification center popover to the right, see [Notification center](notifications-slack-notes-and-schedules.md) (`⇧⌘N`) |
| Remote | the machine button with a state dot (green: connected, grey: listening); absent when remote access is off; see [Remote access](remote-access-and-mobile.md) (`⌥⌘O`) |
| Limits | one taller tile: per provider a 30 px ring with the provider glyph inside and the shown window's percent under it (10 / 600; `--amber` < 25 %, `--red` < 10 %, else `--fg2`). Claude: 5-hour ring outside, weekly inside; Codex: one ring. Click opens the quota popover to the right; see [Usage and quota](agents-and-providers.md) |
| `Settings` | gear glyph `settings`, opens Settings (`⌘,`) |

Popovers from the foot open with `Popover side="right"`: 12 px right of the tile (8 past the rail's edge), their bottom on the tile's; the tile stays pressed (`--tint2`) while its popover is open.

<a id="tasks-section"></a>
## Tasks section

<a id="filter-row"></a>
### Filter row

- The row is M (28 px, `data-size="m"`), padding `0 8px 6px`, the same in every section.
- `Filter tasks` — shared `ui/SearchField`, always visible. `View ▸ Filter tasks` (`⌥⌘⇧F`, command `sidebar-filter`;
  `Ctrl+Alt+Shift+T` on Windows/Linux) shows the sidebar and focuses and selects the field. In the field, Esc clears the
  text; Esc on an empty field moves focus to the main area. `⌘F` stays the find of the focused surface.
- [Task grouping](#task-grouping) and the `Filter by status` button beside it — see [Status filter](#status-filter).
- <a id="add-project"></a>`Add a project` (folder-plus) is the last row under the list, in both groupings: 36 px, radius 8, 13.5 / 400 `--fg2`, hover over the
  whole row.
- `Add a project` adds the folder to the persisted project list and selects it; adding an already listed project just
  selects it. Several open projects are the normal case, not a mode.

<a id="task-grouping"></a>

### Grouping: by project or together

Two glyph segments in the filter row, between the field and `Filter by status` (`Task grouping`): `folder` for `By project`,
`list-bullets` for `Together`; the names are their tooltips and accessible names. The field takes the rest of the row, also at
the sidebar's smallest width.

- `By project` (default): project groups, each with its own [sections](#task-sections).
- `Together`: one set of sections with the tasks of every project; no project groups. A row carries its project's name in the title
  line, before the provider glyph (11 px, `--fg3`, at most 38 % of the line).
- The choice is one for the app and persists (`grouping` in `sidebar.json`).

<a id="hierarchy"></a>
### Hierarchy

`Project → Task`, with crew workers living inside their foreman's card. A worker whose foreman is gone shows as an
ordinary task. Repos are not parents of tasks (a task spans several repos), so they are not part of the sidebar tree.

<a id="project-groups"></a>
### Project groups

| Element | Rule |
| --- | --- |
| Group | no frame and no fill: a half-pixel `--hair` line over every project across the full width, 8 px under the last row of an open project, none under a collapsed one; the last project, collapsed, has the same line under it; rows and their hover run edge to edge |
| Header | 40 px, padding `0 7px 0 12px`, gap 7, name 14 / 600 `--fg`. The name button stretches over the whole header, so the empty space opens the project board too; whole-row hover `--hover` |
| Selected header | `--sel` when that project's board is open and no task is ; hover does not remove it. Opening a task removes it: there is one selection in the sidebar |
| Project tile | 22 px, radius 6 (`ProjectIcon` size 22) |
| Chevron | no chevron at rest. Under the pointer anywhere on the header, or with keyboard focus on it, the tile shows the chevron in its place: the `Expand project` / `Collapse project` button lies over the tile, drawn as the tile's own tone (`--project-tone` 16 %) with the chevron in the tone, and fades in with `--motion-fast`; the glyph rotates −90° when collapsed (`--motion-travel`). A click on the tile folds the project |
| Project icon | the picker opens from `Project icon` in the project menu, or with Enter on the tile's own button (`Project icon · {project}`), which keyboard focus still reaches; while the agent picks, a spinner stands in the tile and `Picking an icon` replaces the archive counter and `+`. See [Project icon](projects-and-board.md) |
| Tail | open or collapsed, the same: amber `Needs you` pill when anyone waits (20 px, radius 10, padding `0 7px 0 5px`, `--amber-soft`, 11.5 / 600, the bare `!` mark 11 px; pops when it grows, never on first render), the archive counter (opens the Archive window for this project) and `+` `New task` |
| Empty project | muted `No tasks` row on the text column |
| Disclosure | animated `grid-template-rows` 0fr → 1fr with opacity; hidden content is `inert` |

Collapse state is persisted per project (`collapsed` in `sidebar.json`) and outlives relaunch.

<a id="project-menu"></a>
### Project context menu

Right click, the context-menu key or Shift+F10 on a header opens a native menu (with glyphs):
`New task`, `Conversations from the terminal`, `Coordinator`, `Open main tree`, `Project knowledge`, `Project icon`, `Review notes`, `Autonomy ▸` ([a project's level](autonomy.md#project-level)), `Show in file manager`, `Copy path`, —,
`Remove project`. `Open main tree` opens the project's main working tree, as the button in the project screen's title
strip does (see [Projects](projects-and-board.md#screen-layout)).

<a id="task-rows"></a>
## Task rows

A task is a full-width row inside its group (`.task`), no card of its own and **no fill by state**: the only fills are
hover (`--hover`, drawn as a `::after` layer so it adds to whatever is under it) and selection (`--sel`). State is carried
by the leading glyph and, for needs-you, the amber second line.

| Part | Content |
| --- | --- |
| Row | padding `8px 12px 9px 15px`, gap 10, edge to edge, no radius |
| Glyph | state glyph, 16 px, on the glyph column (see [State glyphs](#state-icons)) |
| Title | 13.5 / 18 (`--text-13-5`), weight 400 (500 when selected), one line with ellipsis. Auto-title from the first prompt; a manual title always wins |
| Title-line tail | in order: rate-limit reset time (`rate-limited`), unread dot, «Archives today / tomorrow» clock, schedule glyph (a run of a schedule), accent browser glyph `Agent in the browser`, provider glyph (`claude` / `openai`, 11 px, `--fg3`, monochrome). The title truncates before the tail |
| Sign-in line | `failed` with `failure: 'auth'`: amber `{agent} sign-in needed`, and the glyph becomes the amber key |
| Activity line | only for `working`, `needs-you`, `preparing`, or a task blocked by a lock; amber in `needs-you` |
| Background line | after the turn, while background work continues: `In the background · {name}` with a slow spinner |
| PR line | the task's pull request and what it waits for: `PR #N · {stage}` and the checks glyph (see [PR line](#pr-line)); under the activity or background line when there is one |
| Crew summary | collapsed crew without an activity line: `{n} working · {n} done` |
| Tree line | branch/worktree, change counts, open PR when there is no PR line, unreviewed mark (see [Tree line](#tree-line)) |
| Backlog line | backlog without a tree: `no branch · queued`, plus a paperclip with the attachment count |

- The second lines are 12 / 16, 3 px apart, and run the full width of the row, under the tail: the tail lives in the
  title line only.
- Native `title` of the row: `{title} · Pinned · {status}`.
- Click opens the task; right click / context-menu key / Shift+F10 opens the [task menu](#task-menu); a swipe or a
  drag to the left shows the [row actions](tasks.md#row-actions). All actions address the clicked row, not the current selection.
- Rows are memoised per task, locale and selection; a workspace reload keeps unchanged task objects.
- Reordering animates retained rows only (`useSidebarOrder`, FLIP with `--motion-travel` and `--motion-ease-move`); new, filtered or disclosed rows
  never replay an entrance; reduced motion disables it.
- A quiet scheduled run shown through the filter is drawn at 0.7 opacity.

<a id="task-sections"></a>

### Sections by phase

Tasks stand in sections by their [phase](tasks.md#task-phases), in this order: `In progress`, `In review`, `Completed`, `Backlog`, `Snoozed`. A
section with no task is not drawn.

- Heading: 28 px, `{phase} · N` (12 / 600, `--fg2`) on the glyph column; the whole row is one button (`ui/FoldButton`,
  tone `section`) with whole-row hover, `aria-expanded` and the hint `Collapse section` / `Expand section`. The chevron stays while the
  section is folded and shows under the pointer or focus while it is open.
- A fold is kept per project and phase, and separately for the sections of `Together` (`sectionsCollapsed` in `sidebar.json`:
  `<project id>/<phase>` or `*/<phase>`). Sections are open by default,
  except `Snoozed`: it is folded, and the file keeps its key while it is open. A filter opens every section while it is on.
- In `Together`, `In review` splits into the two [review states](tasks.md#review-states), `Awaiting review` (`clock`) and `In review` (`eye`),
  each on a 24 px line with its count. In a project group the split is left to the row's [PR line](#pr-line).
- A row in `Snoozed` ends its title line with when it comes back (`Tomorrow 9:00`, `After the PR merge`; 11 px, `--fg3`), before the
  provider glyph.
- The order inside a section is the [list's order](#task-order).

<a id="task-order"></a>
### Order

`sidebarTasks` (core), one predicate shared with the board:

1. Tasks not `completed`: those the person [put off](tasks.md#task-later) last; pinned first, then `needs-you` → a [PR that waits for the person](#pr-line) → `working`/`preparing`
   → unreviewed changes → the rest, newest `updatedAt` first.
2. Then `completed` tasks: pinned first, then newest `completedAt` (falls back to `updatedAt`).

Archived tasks, crew workers (whose foreman exists) and the [agents of PRs](pull-requests-and-ci.md#pr-agent) are excluded (`personTasks`); quiet scheduled runs are excluded
unless the filter's `Quiet scheduled runs` is on. There is no manual drag ordering. The PR stages come from the PR list;
before it is read, or with the Pull requests module off, no task ranks by its PR and none is `In review`.

<a id="activity-line"></a>
### Activity line

The «what is it doing now» line, derived in main and never written to `task.json`:

| `activity.kind` | Source event | Text |
| --- | --- | --- |
| `tool` | `tool.changed` (title + first `locations[].path`; a partial patch of the same tool keeps title/path) | `Edit · Cart.tsx` (MCP tools get their readable title) |
| `permission` | `permission.requested` | `Permission · {tool title}` |
| `plan` | `permission.requested` that is a plan approval | `Plan for approval` |
| `question` | `question.requested` | `Question · {text}` |
| `proposal` | `task.proposal.requested` | `New task · {title}` |
| `review` | `task-review.verified` with open or new findings and no `arbiter` ([Autonomy](autonomy.md#disputes)) | `Review · {N findings} open` ([Reviews](reviews.md#surfaces)) |
| `ready` | `task.ready` | `Ready to look` in `--accent`; a tool activity after it does not replace it, a request does ([Ready to look](smoke-run.md#ready-surfaces)) |
| — | `tokenHold` in `task.json` while the [budget question](agents-and-providers.md#budget-reached) waits | `{Provider} budget reached` (amber, like a question) |
| none | — | `Waiting for the repo` when blocked by a lock, else the state label |

- `TaskActivities` reads only tasks in `working`/`needs-you`: at most the last 64 KiB of `events.jsonl`, whole JSONL
  records only (the first partial line is dropped, symlinks are not followed), cached by file identity (≤ 1024 entries),
  4 parallel readers. The Live agents popup shares this reader.
- Reset on `turn.started`, `turn.completed`, `session.failed`, `host.stopped`, `permission.resolved`, `question.resolved`,
  `task.proposal.resolved`. `task-review.decided` and `task-review.finished` end the `review` line and give it back to the
  request that still waits (a plan for approval, a permission, a question, a proposal), else to nothing: a plan whose
  review passed or was accepted reads `Plan for approval` again. A `needs-you` task drops a tool activity; a `working` task drops a non-tool one other than `ready`.
- Titles are capped at 240 characters, paths at 1024. Subagent events do not drive the foreman's line.
- The renderer refreshes on a bounded throttle so a continuous tool stream cannot postpone the update forever. It re-reads the workspace after every event that changes a card (`workspaceEventKinds`): turns, requests and their answers, crew events — hires, model questions and dismissals included — and every `task-review.*` event.

<a id="pr-line"></a>
### PR line

A task whose branch has a pull request says what the pull request waits for. Main does not derive it: the renderer
matches the task's recorded pull requests (`task.pullRequests`, by URL) to the PR list it already reads for the
projects on screen ([Reading, cache and Refresh](pull-requests-and-ci.md#reading-and-refresh)), so every row learns
the stage within a minute without opening the task; a read error keeps the last stages. `taskPR` in core picks the
stage, one per task.

| Stage | When (first match) | Text | Stage colour | Glyph when `done` |
| --- | --- | --- | --- | --- |
| `merged` | the PR is merged | `Merged` | `--fg2` | `pr-merged`, `--purple` |
| `draft` | a draft | `Draft` | `--fg2` | `pr-draft`, `--fg2` |
| `conflict` | GitHub reports a merge conflict | `Conflicts with {base}` | `--amber` | `pr-branch`, `--amber` |
| `failed` | the checks failed | `Checks failed` | `--amber` | `pr-branch`, `--amber` |
| `changes` | a reviewer requested changes | `Changes requested` | `--amber` | `pr-branch`, `--amber` |
| `checks` | checks are running | `Checks are running` | `--fg2` | `pr-branch`, `--accent` |
| `blocked` | GitHub blocks the merge, or it is still computing the merge state while a review is required | `Behind {base}` · `Waiting for {name}` (a review was asked of somebody who has not started) or `Review required` · `Merge blocked` (another branch rule) | `--fg2` | `pr-branch`, `--fg2` |
| `ready` | otherwise: checks passed or none, nothing blocks it | `Ready to merge` | `--accent` | `pr-branch`, `--green` |

- **Line.** `PR` and `#N` (monospace 11 px), `·`, the stage text in its colour, then the checks glyph 12 px:
  `check-pass` `--green`, `check-fail` `--red`, `check-run` `--accent` while running; none when the PR has no checks
  or is merged. 12 / 16 like the other second lines, one line; the stage text is cut with an ellipsis first, `PR #N`
  and the checks glyph keep their size. Native `title`: `PR #N · {PR title} · {stage}`.
- **Glyph.** While the task is `done`, the leading glyph is the stage's glyph instead of the idle tick: the shape says
  «it has a pull request», the colour what it waits for. Every other state keeps its own glyph and the PR line stays
  under the activity line: a turn that fixes CI shows the spinner, `CI fix · 1 of 2`, and the PR line below it.
- **Waits for the person:** `ready`, `conflict`, `failed`, `changes`, while no turn runs and the PR is not [put off](pull-requests-and-ci.md#pr-later). These rank right after
  `needs-you` in the [order](#task-order) and count in the [Dock badge](notifications-slack-notes-and-schedules.md#dock-badge).
- **Which PR.** A closed PR shows nothing. Of several repos' PRs the line shows the one that waits for the person
  first (`conflict`, `failed`, `changes`, `ready`), then `checks`, `blocked`, `draft`, `merged`; one put off comes last; the rest are in the
  PR panel.
- **No list, no line.** With the Pull requests module off, before the first read, or for a PR
  the list does not hold, the row has no PR line and the tree line keeps `#N` of an open PR.
- **Age.** A PR a day old or older ends its line with its age, right-aligned: since it was opened, or since it was
  merged. `relativeAge` as in the completed rows (`3 d`), 11 px, `--fg3`, tabular digits; it keeps its size and never
  takes a colour. The age does not change the order.
- **A task with an open PR** stays in Tasks, in the section of its [phase](tasks.md#task-phases), and its PR has a row in
  [Pull requests](pull-requests-and-ci.md#pr-queue) too: Tasks says what the task waits for, Pull requests is where the PR is
  read and answered. The [agent of a PR](pull-requests-and-ci.md#pr-agent) has no row in Tasks.
- [The merge completes the task](tasks.md#merge-completes). Where it does not, a merged PR keeps its line until the person
  marks the task completed; the completed row stays quiet.
- **Mark completed.** A `done` task whose PR is merged shows a 24 × 24 `Mark completed` button (`check-pass`) under the
  pointer or keyboard focus, at the end of the title line. The provider glyph gives way to it, and the title truncates
  before it. The button is a sibling raised over the row button with its own hover; the row keeps its whole-row hover
  under it. A click marks the task completed as the board and the row actions do, and the toast offers Restore.
  On a crew card the button stands left of the collapse chevron, after the worker count (`1 ✓ ⌄`): the chevron
  keeps the card's edge and both stay clickable.

<a id="tree-line"></a>
### Tree line: worktree, branch and changes

| Part | Rule |
| --- | --- |
| Glyph | `sidebar-worktree` for a task in its own worktree, `sidebar-branch` for work in place |
| Branch | `ui/BranchName` (`--fg3`), title `Worktree · {branch}` / `Branch · {branch}`; detached HEAD shows amber `Detached HEAD` |
| Planned branch | a `preparing`/`queued` worktree task shows the planned branch before the tree exists, or `brigadir/…` while the agent is still naming it |
| Counts | `+N −M` from the task's snapshot diff (`changeSummary`), monospace 11 px tabular digits, right after the branch; compact form `1.2k` |
| PR | `#N` of the task branch's **open** (or draft) PR only, monospace 11 px; absent when the row has a [PR line](#pr-line) |
| Tokens | <a id="card-tokens"></a>the task's [token count](agents-and-providers.md#task-tokens) after the counts: the sum over providers and over a crew's members, mono 11 px, `--fg3`, `≈` while a turn runs; `--amber` when any provider is [near its budget](agents-and-providers.md#task-budget), `--red` when one reached it. Never the budget itself: it is in the task's `Task usage` popover. Title: `{n} tokens` |
| Unreviewed | eye glyph `sidebar-unreviewed`, independent of the counts |

- **No zero counts.** `+0 −0` is never shown (task row, repo rows, sums). When anything changed both numbers show,
  zero included (`+0 −3`): the pair reads as one value. Mode-only or binary changes can give `+0 −0` with the unreviewed
  eye still on.
- **Nothing overlaps.** The line gives way in a fixed order: the branch middle → the PR → the branch tail (kept from the
  start, `brigadir/…support`) → the counts as whole parts (`−M` first, then `+N`). The token count keeps its size. The branch prefix up to the first `/`
  and the unreviewed eye keep their size; the parts follow one another from the branch on, 6 px apart; nothing is cut
  mid-letter. Verified down to 220 px.
- Data: `TaskDiffs` in main caches per `snapshots.json` identity; a changed snapshot runs a bounded `git numstat` between
  immutable trees (no patches, blobs or index writes); unchanged histories run no Git. A new repo's baseline is its first
  appearance; nested repos are not counted again in their parent. Under the HEAD diff base the cache key includes each
  HEAD. `hasUnreviewedChanges` is «the task diff has files». Worktree and branch come from `launch.isolation`,
  `launch.branch`, `worktreeBranch` (`taskTree`).

Why: the counts matter most while the agent works (how far it got), and the branch/worktree says where it works without
opening the task.

<a id="state-icons"></a>
## State glyphs

One leading glyph per row. **Shape distinguishes, colour reinforces** — colour is never the only carrier.

| Status (`AgentTask['status']`) | EN label | Glyph | Colour |
| --- | --- | --- | --- |
| `working`, `preparing` | `Working`, `Preparing` | `agent-run` (spinner) | `--accent` |
| `needs-you` (permission / plan) | `Needs you` | `agent-permission` | `--amber` |
| `needs-you` (question) | `Needs you` | `agent-question` | `--amber` |
| `done` (turn finished, waits for the person) | `Done` | `agent-idle` (tick in a circle) | `--green` |
| `completed` (person marked it completed) | `Completed` | `agent-completed` (tick without circle) | `--fg3` |
| `failed` | `Error` | `agent-failed` | `--red` |
| `failed` with auth failure | `{agent} sign-in needed` | `agent-key` | `--amber` |
| `interrupted` | `Interrupted` | `agent-stopped` | `--fg2` |
| `rate-limited` | `Rate limited` | `agent-hourglass` | `--fg2` |
| `queued` | `Queued` | `agent-queued` | `--fg2` |
| `backlog` | `Backlog` | `agent-backlog` (broken outline of the idle circle) | `--fg2` |

- A `done` task with a [PR line](#pr-line) shows its stage's glyph instead of `agent-idle`; the status and its label
  stay `Done`.
- `StatusIcon` / `StatusGlyph` (`ui/Controls`) are the one implementation, used by sidebar rows, crew workers (12 px),
  board cards and list, Search Everywhere, the Live agents popup and the Archive window.
- Only the glyph is coloured; titles and state captions keep their own colours.
- Only running states animate: one CSS rotation at `--motion-spin`, `steps(8)`, no per-row timers; `prefers-reduced-motion` slows it to 2.4 s.
- `needs-you` is the only state allowed to be loud. Failed and other coloured states get no fill: fill would mean «live»,
  not «important».
- Arrival of `done` / `needs-you` plays the attention flash, and a waiting row repeats it every 30 s until seen; see
  [Attention](notifications-slack-notes-and-schedules.md). It never plays on first render, reload or expansion.
- The Dock badge (macOS) / app badge count is the number of tasks across projects that wait for the person: `needs-you`,
  or a [PR that waits for the person](#pr-line) (plus what connected machines report); see
  [Dock badge](notifications-slack-notes-and-schedules.md#dock-badge). A collapsed project shows its own `needs-you`
  count in the header.

<a id="unread-dot"></a>
### Unread dot

A 6 px `--accent` dot in the title line means **«the agent wrote something since you last looked»** — not «there is an
unreviewed diff» (that is the separate eye on the tree line).

- The host stores `activitySeq` (the journal seq of the last status-bearing event, excluding `*.resolved` events) on the
  task.
- Main keeps `task-reads.json` (`seen: { "<projectId>/<taskId>": seq }`). When a task becomes visible
  (`notifications:visible`) its current `activitySeq` is marked seen.
- `hasUnread = activitySeq > seen`, computed on every `workspace:read`. A task that was never opened and has no activity
  is not unread. If `task-reads.json` cannot be read, the workspace reports an issue for it.

<a id="done-rows"></a>
## Completed tasks

Completed tasks are quiet rows, not cards, in their own [section](#task-sections).

- Row: 32 px, padding `0 12px 0 15px`, gap 10, text 13.5 `--fg2`, one line with ellipsis. Content: the quiet tick (16),
  title, unread dot, archive-soon clock, completion age (`relativeAge` of `completedAt`, `--text-11`, `--fg3`, tabular
  digits). No branch, counts or provider glyph.
- Whole-row hover `--hover`. Under the pointer or on keyboard focus (`:focus-visible`) the age and clock give way to a
  24 × 24 `Archive` button with its own hover (hint `Archive · ⌃⌘A`); it is absent when the task cannot be archived. The
  archive button is a sibling raised over the row button, so it never opens the task.
- Selected (task open): `--sel`, text `--fg`; the row does not grow.
- Click opens; right click opens the task menu; a swipe or a drag to the left shows the [row actions](tasks.md#row-actions).
- A completed foreman or Auto task is the same row; its workers are not listed.
- Filters and search show completed tasks as these rows too.

<a id="crew-card"></a>
## Crew card

A foreman task, and an Auto task from its first hire on, is a soft card inside its group: `--tint` fill, radius 10, margin `2px 8px 4px`,
6 px under the last worker. The fill means «container» and
is the same in every state, except that a foreman in `needs-you` (e.g. its plan awaits approval) tints the whole card
`--amber-soft`. A worker waiting for the person colours only its own glyph and lifts the attention flash onto the header.
See [Crew](crew.md) for what a crew is.

| Part | Rule |
| --- | --- |
| Header | a task row (padding `8px 11px 6px 7px`, so the glyph stays on the glyph column) with the helmet (15) before the title; title and activity in a task row's weights |
| Header tail | collapsed: up to two provider glyphs; always: the worker count as plain digits (11 / 500, `--fg3`, `Workers`); space for the chevron |
| Chevron | absolute 24 × 24 target on the title line, 4 px inside the card's right edge, `Expand crew` / `Collapse crew`, `--fg3`; open, it shows only under the pointer on the header or with keyboard focus (`--motion-fast` fade), folded it stays; `--tint` on hover; a mouse click does not take focus, the keyboard does (`:focus-visible` ring) |
| Workers | straight under the header, no plate, rows across the whole card: 33 px in from the card's edge, so their glyphs stand on the text column |
| Worker row | 26 px, 12 px text `{Agent} · {part}` (agent name in `--fg2`), 12 px state glyph in a 12 px slot, gap 8, 11 px to the card's right edge, no radius; tail: unread dot, then the member's own token count (mono, `--fg3`, `≈` while its turn runs) in place of the provider glyph, the glyph while it has no count. Hover `--hover`, pressed `--tint2`, selected `--sel`. Lead depth indents 14 px per level; a nested foreman shows its helmet before its glyph |
| Worker extra line | `Waiting for the simulator` while it waits for the project's one device |
| Auto worker | `{role} · {part}`: the role the part was hired with, not its unique node name. Over its budget: `{role} · over budget`, the text and the glyph in amber (`needs-you`), the unread dot; the card's fill does not change. Dismissed: a quiet row in its place, the tick glyph, text `--fg3`, and the worker's `+N −M` instead of the provider glyph; a click opens the worker and its diff. The context menu of a worker that is not dismissed has `Dismiss worker` ([Auto](crew.md#auto-dismiss)) |
| Branch of a worker | not shown; it derives from the crew worktree |

- **Selection.** A selected expanded crew is selected whole: `--sel` in place of the card's fill (header and the area around the workers);
  the header button stretches over the card so its hover covers the same area, while the workers and chevron lie above with
  their own hover. A selected worker highlights only its row.
- **Collapsed.** Folded, the card is the header alone (8 px under its activity line) in the same tone (`--amber-soft` for
  needs-you, `--sel` when selected), drawn as a deck: two edges of the card's tone stick out under it (7 px in, 5 px
  down at 75 %; 15 px in, 9 px down at 45 %), and 12 px to the next row.
- **Auto.** An Auto task with no workers is an ordinary task row. Its first hire turns it into this card, with the
  helmet, the count and the tray, in the moment the hire is approved. Dismissed workers keep their quiet rows until the task
  ends; the count counts them too. When all are dismissed the tray stays, folding with the chevron.

<a id="crew-collapse"></a>
### Collapse persists

Folding a crew card is the person's choice, like folding a project: opening the foreman or a worker, switching tasks,
reload and relaunch never unfold it. Default is expanded. Stored as `crewCollapsed` (foreman task ids) in
`sidebar.json` via `sidebar:crew-collapse`; a failed write shows an error toast and re-reads. Attention does not unfold
the card — only the chevron does.

<a id="worker-preview"></a>
### Full text of a truncated worker row

When a worker title is really truncated (`scrollWidth > clientWidth`), hovering anywhere on the row for 1000 ms (or
keyboard focus) opens the shared `ui/Popover` (width 420) without moving focus: full task title, agent name, state, and
when known provider, model, effort, branch, repo and the full task description (`TaskPreviewContent`). Text wraps, is
selectable and copyable, and scrolls within the window. The pointer may move onto the popover; leaving both closes it
after the usual 120 ms. Esc, an outside click, scrolling the sidebar or selecting a task close it; leaving, clicking, Esc,
scroll or resize before the second elapses cancels the timer. Untruncated rows never open it and have no native title.

<a id="selection"></a>
## Selection and hover

- Selection is the soft fill alone — `--sel` — with no accent border (the 1 px border stays transparent, so sizes do not
  change). Selection wins over every other row fill.
- There is one selection in the sidebar: a task row, or a project header (its board); neither while the screen of all projects is open.
- Hover covers the same area as selection (whole row, including the empty space); nested buttons sit above with their
  own hover; rows reach both edges of the list with no empty padding beside them.

<a id="status-filter"></a>
## Status filter

One `Filter by status` ghost `IconButton` (`filter` glyph) next to `Filter tasks`; `aria-expanded` while open. Click opens
a `ui/MenuPopover` below it (header with title and `Esc`), focused on the checked row:

| Row | Matches | Count |
| --- | --- | --- |
| `All tasks` | everything (clears the filter) | live tasks |
| — | | |
| `Needs you` | `needs-you` | |
| `Running` | `working`, `preparing` | |
| `Unreviewed` | `hasUnreviewedChanges` | |
| — (Schedules module on) | | |
| `Quiet scheduled runs` (check) | also lists quiet scheduled runs | quiet runs |

- Rows are radios with the same state glyphs as rows and global counts across projects. Choosing the active filter
  again clears it. ↑/↓, Home/End, Space/Enter come from the shared menu.
- Active filter: a 6 px dot over the glyph's top-right corner in the state's colour (`--amber` for Needs you, `--accent`
  for Running and Unreviewed, `--accent` for quiet runs), with a 1.5 px ring of the sidebar colour; it scales/fades in
  (`--motion-enter-time`; instant without motion). Accessible name `Filter by status · Needs you`. The dot is the
  `IconButton` `dot` prop.
- The Pull requests section has the same button for `All pull requests · Yours` and the project (`PR filter`).

<a id="filter-behaviour"></a>
### Filter behaviour

- Text filter: case-insensitive title substring (locale-aware). It combines with the status filter.
- Only projects with matching tasks are listed; a foreman stays when any of its workers matches. `No matches` when
  nothing does.
- While a filter is active, groups are temporarily expanded with their own collapse state; the saved collapse is not
  rewritten and comes back when the filter clears.
- Hidden tasks are not reachable by keyboard.
- Filters are never persisted: a fresh launch never hides work.
- Unread and unreviewed are separate: reading a message does not mean the diff was reviewed.

<a id="task-menu"></a>
## Task context menu

Native menu with glyphs; right click, the context-menu key or Shift+F10; it acts on the clicked task.

| Group | Items (shown when applicable) |
| --- | --- |
| Open | `Open task` |
| Continue | `Continue with a new agent` (stopped task whose session started; `Start task` if it never started), `Continue in a new task` (not backlog/preparing) |
| Copy | `Duplicate task`, `Repeat` (Schedules module), `Show task diff` |
| Board | `Edit task` (unstarted backlog), `Hand to a bot` ▸ the bots, a bot that cannot take it disabled with the reason ([Bots](bots.md#hand-task); backlog), [`Ask a bot`](bots.md#ask-bot) ▸ the bots that work in the project (not for a crew worker), `Add to backlog` / `Start task` / `Move to in progress` / `Mark completed` (allowed board moves), `Rename task`, `Pin task` / `Unpin task`, `Snooze` ▸ the times ([Tasks](tasks.md#task-later)) or `Bring back`, `Copy task title`, `Move to a worktree` (a solo or Auto task without a worktree; disabled with the reason where it cannot move, [Tasks](tasks.md#move-to-worktree)), `Autonomy` ▸ `As in Settings · <level>` and the levels (a GUI task that is not in the main tree, [Autonomy](autonomy.md#task-level)), `Stop` (connected, running or queued) |
| End | `Archive` (`⌃⌘A`, disabled while an agent works in it or its crew), `Delete task` |

- `Duplicate task` opens an editable launch draft with the same initial prompt, provider/transport and repo/isolation
  settings; a new worktree gets a new branch; a backlog task duplicates into backlog. Nothing is created until submit;
  journal, session and diff are not copied; a live host is never cloned.
- `Show task diff` opens that task's change list without starting an agent.
- `Continue with a new agent` goes through the normal launch queue, locks and recovery, keeping the task id, journal and
  diff baseline; a supported transport resume is kept (a CLI task is not switched to ACP).
- A stopped task offers the same continue actions over its composer: state text on the left, `Resume`/`Start` and
  `Continue in a new task` grouped on the right, 8 px apart (wrapping keeps the right alignment).
- An archived task's menu: `Open task`, `Restore from archive`, `Show task diff`, `Copy task title`, `Delete task`.

<a id="delete"></a>
### Delete and remove

- `Delete task` / `Remove project` confirm with the name and warnings: running agents and terminals stop, task
  worktrees are removed (branches stay), crew workers are deleted too, uncommitted worktree changes are lost (file count),
  unsaved editor buffers are listed. Where possible the dialog offers `Archive` instead (archive deletes nothing).
- Hosts are closed before the task's or project's local data moves to the system Trash. Repository files are never
  deleted. Concurrent commands on the project are blocked while removal runs.

<a id="open-last"></a>
## Opening the last task

On launch the app reopens what was open last: a task (in its project), a project board, or `All projects`.

- Stored as `selected: { project, task? }` in `sidebar.json` (`project` is an id or `*`; `*` never has a task). Every
  selection change is written through `sidebar:select`; an unchanged selection does not rewrite the file.
- Restored once, on the first workspace load, and only if the person has not chosen something meanwhile. The last task's
  `surface.json` and the shared widths are preloaded with the workspace (up to 1.5 s) so the first frame is the restored
  layout; the content area stays empty until then.
- A task that is gone or archived falls back to its project; a missing project falls back to the first project. The
  project's main tree is not restored. Filters are not restored.

<a id="persistence"></a>
## Persistence

| File (`~/.brigadir/`) | Fields | Notes |
| --- | --- | --- |
| `sidebar.json` | `schemaVersion: 1`, `collapsed` (project ids), `archiveOpen`, `crewCollapsed` (foreman ids), `sectionsCollapsed` (`<project id or *>/<phase>`), `grouping` (`project` by default, `together`), `selected` | empty optional fields are not written; ids validated, ≤ 10 000 each; a file without `sectionsCollapsed` may hold `completedCollapsed` (project ids), read as folded `Completed` sections; writes are serialised; IPC `sidebar:read`, `sidebar:collapse`, `sidebar:crew-read`, `sidebar:crew-collapse`, `sidebar:sections-read`, `sidebar:section-collapse`, `sidebar:grouping-read`, `sidebar:grouping-save`, `sidebar:selection-read`, `sidebar:select`, `sidebar:archive-read`, `sidebar:archive-open` |
| `surface-layout.json` | `sidebarWidth`, `sidebarSection` | shared with other column widths |
| `task-reads.json` | `seen` | unread baseline |

A failed read of `sidebar.json` shows `Could not read the sidebar state.` with a retry; collapse controls stay disabled
until it is read.

<a id="repos"></a>
## Repos

The sidebar has no repos block: a task's repos live in its header (the main repo chip and `+N ▾` opening the
`Repos k/n` popover) and as roots of its Files and Changes panels; see [Task window](task-window.md) and [Git](git.md).
The display rules that the old sidebar block defined still hold there:

- Visible term is **repo** (`Repo` / `Repos`, `1 repo` / `2 repos`); code, IPC and JSON keep `scope`/`scopeId`.
- The root repo is shown under the project's name, never `.`; one function gives the display name everywhere
  (the domain keeps `.`). A folder without git is a row with the folder glyph, no branch and no counts.
- A repo row shows state only: name, kind (`Submodule`), branch (a branch-picker button on the main tree), `↑N` / `↓N`,
  lock, `+N −M` (never `+0 −0`), PR mark. A repo outside the task is dimmed with `outside the task` and an
  `Add to the task` button.
- Lock: the owner task's name, and when several tasks write the same repo, amber with `+N`; the full list in the tooltip
  (`Busy · …`). See [Locks](tasks.md).
- All control lives in the `Repo actions` menu (`⋯`), every item with a glyph, e.g. `Commit`, `Resolve conflicts`,
  `Remove from the task` / `Add to the task`, `Push commits`, `Create PR` or (PR exists) `Checks` and
  `Open on GitHub`, `Open first change`, and on the main tree a Git group (`Switch branch`, `New branch`, `Pull`,
  `Stash changes`, `Restore from stash`, `Undo last commit`, `Discard changes`). A blocked item stays visible and
  shows its reason as a line under it (e.g. `Stop the task before changing its repos.`), so the reason is keyboard
  reachable. `Remove worktree` sits in the worktree actions.
- Repos discovered after setup arrive read-only (outside the task) — a security boundary no default overrides.
- The PR badge (`#N` with checks state) shows only while the branch's PR is open or draft; after merge or close there is
  no badge and `Create PR` is available again — the repo's open/closed counter and the PR panel carry the history.
  The PR state is still read with `--state all` and stored on the task.
- Push, Create PR and the PR badge share one height (24 px), vertically centred content and a 4 px radius in every state,
  in the header and in Changes; PR buttons use the shared outline pull-request glyph (`currentColor`, 11 px in compact
  actions). `Create PR` creates the topic branch itself when the current branch equals the base; see
  [Pull requests](pull-requests-and-ci.md).
- Repo choices are per task; project defaults never change other tasks' rights. Write-access changes apply on the next
  start (ACP `additionalDirectories` are negotiated at new/load), through the normal lock conflict flow.

<a id="i18n"></a>
## Text and localisation

State labels and action names are localised (see [UI text](appearance.md)). Branch names, paths, repo names and
agent-generated titles are not. Tooltips carry the words where the row shows only a glyph or a number.

<a id="later"></a>
## Later

- Shared long-lived worktree as a child level under a project (`Project → worktree → Task`), only if shared worktrees appear.
- `contextExhausted` state glyph (amber triangle) once the state exists.
- A [PR that waits for the person](#pr-line) in the attention flash.
- Rail keyboard model: ↑/↓ between tiles, → into the section's list, ←/→ to fold groups in lists.
- Per-section memory of selection, folded groups and scroll position across relaunch.
- Agent and crew template library as a rail section, once it has its own list.

<a id="non-goals"></a>
## Non-goals

- Manual drag ordering of tasks.
- A project switcher that hides other projects' tasks; several projects at once are the norm.
- A separate «Needs you» section duplicating rows.
- Fills by task state on rows, a coloured state stripe, or a coloured provider glyph — colour in a row belongs to state.
- Archive or search as rail sections (Archive is a counter; search is a popup over everything).
- A separate settings field for the sidebar width.
