# Bots

A bot is a named Brigadir: a chat agent with its own name, icon, instructions, projects, agent, permissions, triggers
and memory. It talks in the app and, when the person wants, in Slack; it watches what it was told to watch and acts by
answering, posting to Slack or starting tasks. **A bot never edits code itself**: work on code is always a task, run by
an agent, Auto or a crew as any task is. Brigadir is the first bot and the main one: it cannot be deleted, it knows
every other bot and what each is doing, and it hands requests over to them.

The running example below is **Scout**, a PR reviewer made from the `PR reviewer` template.

<a id="concept"></a>

## What a bot is

| Part        | What it holds                                                                                             |
| ----------- | --------------------------------------------------------------------------------------------------------- |
| Identity    | name, [icon](#icon), instructions (what it is for and how it works, in the person's words)                |
| Scope       | the projects it may read and act in; none — general conversation only                                     |
| Agent       | provider · model · effort, default `Same as Default agent`                                                |
| Permissions | what it may do on its own: [Read-only · Can start tasks · Can post to Slack without asking](#permissions) |
| Triggers    | rules that make it act without being asked ([Triggers](#triggers))                                        |
| Chats       | its conversations with the person and with other bots ([Joint chats](#joint-chats))                       |
| Memory      | the shared layer plus its own ([Memory](#memory))                                                         |
| Slack       | `Through Brigadir` (default) or its own Slack app ([Slack](#slack))                                       |

- **Brigadir** is the bot every installation has (id `brigadir`): the [Brigadir chat](settings-modules-and-onboarding.md#brigadir-chat)
  with its settings tools and setups, the existing Slack bot and the dispatcher of the others
  ([Brigadir, the main bot](#brigadir)). Its chats, memory and Slack connection are the ones Brigadir had before bots.
- A bot is not a task, a crew member or a [Role](crew-templates-and-editor.md): it does not run inside a task and is
  never a foreman. Tasks it starts belong to their project as any task does ([Tasks from bots](#bot-tasks)).
- Bots work only while the app runs ([Offline](#offline)).

<a id="section"></a>

## The Bots section

- **Rail tile** `Bots` (Ukrainian `Боти`), glyph `bots` — the robot in a hard hat, a new drawing in `ui/Glyph.tsx`
  (16 grid, stroke 1.25, round caps: a hard-hat dome with a brim over a rounded face with two eyes). It takes the place
  of the `Brigadir` tile in the [sections rail](sidebar.md#rail-sections): `⌃⌘5` · `Alt+5`, `View ▸ Bots`
  (`section-bots`). Not a module; no off switch.
- **Count**: an amber pill with the number of [cases](#cases) of all bots that need the person (`9+` above 9);
  without one, the accent dot while a setup the person began is left unfinished.
- Leaving for Tasks brings back the task that was open, as Pull requests does. The section is not persisted in
  `sidebarSection`.

<a id="sidebar"></a>

### The list

Under the filter row, segments `Cases · Bots` (Ukrainian `Справи · Боти`) choose what the sidebar lists. `Cases` is the
default; the choice is kept across restarts (`panel.list` in Brigadir's [`bot.json`](#storage)). Changing it leaves the
main area as it is.

`Bots`, from the top, in the shared list look:

1. **Filter row**: `Filter bots and chats` and `+` (`New bot`). The filter matches bot names and chat titles; a match
   in a folded bot unfolds it while the filter holds. No match → `No matches`.
2. **`All bots`** (only with more than one bot): the `bots` glyph, `All bots`, the amber count of all requests. Opens
   [All bots](#all-bots).
3. **Bot rows**, Brigadir first, then the others in the order the person drags them to (new ones last). A row is
   52 px: the bot's 22 px [icon](#icon) on the glyph column, the name (13.5), the second line (12) — the newest
   actionable reason in amber when something waits (`Ready for you · choice #412`), else the latest chat title, else
   setup progress (`Slack · 3 of 5 · Bot token`) or `No chats yet` — and the amber `Needs you` pill at the trailing
   edge. Whole-row hover and selection, [rule 15](../../AGENTS.md).
4. Under an **open** bot, its chats: the five most recent (title, age), `Show more`, then `In the archive` with its
   count, folded. A selected chat stays visible even when it is older than the five. A [joint chat](#joint-chats) shows
   under every bot in it, with the participants' tiles stacked in the glyph column; selecting it in one bot's list
   lights only that row.

<a id="cases"></a>

### Cases

A **case** is one thing a bot is busy with: a request to the person, a task it started, a pull request it follows, a
joint chat, or a message it sent today. `Cases` lists the cases of every bot by whose turn it is, in the look of the
[pull request queue](pull-requests-and-ci.md#pr-queue) (`ui/QueueRow`, `ui/QueueGroup`), the newest first in each group:

| Group               | What is in it                                                                                                                      |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `Needs you`         | every live [request](#attention); a task a bot started that waits for the person                                                   |
| `In progress`       | tasks a bot started that run, reviews in progress, running joint chats                                                             |
| `Waiting on others` | queued and rate-limited tasks, reviews that wait for an author or CI; a ready PR while the bot's `Needs you` notifications are off; what it [handed to a coordinator](#to-coordinator) |
| `Done` (folded)     | today's: tasks that ended, reviews that ended, messages that were sent, handed cases the coordinator settled                       |

- A case shows once, in its highest group. A task held for approval is its request; a task that is a supervised review
  is its PR.
- A case handed to a coordinator stays with its bot under `Waiting on others`, also while the coordinator asks the person
  about it: that question stands in the coordinator's [Now](coordinator.md#coordinator-now) and is not counted here too.
- **A row**: the bot's 20 px icon, the title, the reason (`Asks to post a message`, `Asks to start a task`, `Has a
question`, `Missed run`, `Access lost`, the PR's [state](#pr-reviewer-home), the task's status), then the bot's name,
  the project and the age.
- `Needs you` always shows, `Nothing right now` when empty. The filter matches the title, the bot and the project.
- `All bots` stands above the groups (with more than one bot), without its count: `Needs you` under it has one.
- Entering the section with `Cases` chosen opens the first case that needs the person, else [All bots](#all-bots), or
  Brigadir's last chat when it is the only bot. With `Bots` it opens Brigadir's last chat.

<a id="case-page"></a>

### The case page

A case opens in the main area; a joint chat opens as its chat.

- **Head**: the [screen head](appearance.md#screen-head) with the case's title; its facts are the bot's icon and
  `<bot> · <reason> · <age>`; then `2 of 5` with `Previous case` / `Next case` over the open cases, and the case's answers: `Decline` and `Send`
  or `Start` for an approval, `Skip` and `Run once` for a missed run. A question keeps its answers under its text.
- **What the bot wants to do**: the whole message, the task's prompt or the question. A message has `Edit text`: the
  text turns into a field, `Restore the original` takes the change back, `Send` sends exactly what the field holds. An
  empty message cannot be sent. An unsent edit is kept while the app runs.
- **How it got here** (a trigger's case): the event it heard, with a link when it is a PR; what the bot prepared; why it
  stopped. These are facts of the run, never a generated explanation.
- **At the side**: where the message goes, with the bot that sends it; `Earlier messages` — the trigger's last 12
  answered posts as marks (sent as written, edited, declined) with `Sent without changes: 11 of 12`; links `Open
trigger`, `Open chat`, `Open task`. Below 760 px of the page's width the side goes under the text.
- A message that was sent has the feed's [actions](#feed) under its text.
- **A case handed to a coordinator**: `What the bot handed over`; `What happened next` — numbered steps: handed over, with
  the bot's reason; each bot that handed over the same; what the coordinator did or asks. At the side `Where to` (whose
  coordinator) and `Also handed over by`. The head has `Open in the coordinator` and `Not right`, which opens the
  coordinator with the start of a message about this case in the composer.
- An answered case leads to the next one that needs the person; after the last one, to where entering the
  section leads.

<a id="fold"></a>

- **Folding** is a project group's ([sidebar](sidebar.md#project-groups)): no chevron at rest; under the pointer or
  keyboard focus the fold button lies over the bot's tile in the tile's tone, chevron down = open, right = folded;
  accessible names `Collapse bot` / `Expand bot`. A click folds or unfolds that bot; **⌥-click folds or unfolds all
  bots**. Open or folded is kept per bot (`collapsed` in [`bot.json`](#storage)) and survives relaunch; selecting a bot
  does not unfold it. A folded bot keeps its pill and second line. When the selected chat's bot is folded, the bot's
  row carries the selection.
- **Click** on a bot row opens its last chat; a click on its pill opens the [panel](#panel) on the first waiting
  request.
- **Context menu** of a bot row: `New chat`, `Bot icon`, `Bot settings`, `Pause bot` / `Resume bot`, `Delete bot`.
  Brigadir's has no `Delete bot`. A chat's menu keeps `Rename`, `Archive` / `Restore` and `Delete` of the
  [Brigadir chat](settings-modules-and-onboarding.md#brigadir-chat-entry).

<a id="main-area"></a>

### The window

At the reference size 1368 × 860: rail 48 · sidebar 280 (220–480) · chat (flexible, transcript ≤ 680) · bot panel 400.

- **Head** (over the chat and the panel): the [screen head](appearance.md#screen-head) with the chat's title; its facts
  are the bot's icon and the bot's name, `choice · Scout` for a chat bound to a project, `Brigadir + Scout · choice` for a joint chat
  (its tiles stacked) — then `New chat` and the task window's layout control with `Chat` and `Panel`.
- **Chat**: the Brigadir chat's log and cards (`ui/ChatCard`), the [chat composer](composer.md#chat-composer) with the
  placeholder `Ask <bot>`.
- **First chat** of a bot with no chats: the bot's 48 px icon, its name, three example prompts from its template (Docs:
  `Which docs need an update?`, `What changed in choice this week?`, `Suggest a trigger for merged PRs`) and the
  composer ready; the panel beside it. Brigadir keeps its six examples.
- **Panel**: [below](#panel). `ui/ResizeHandle` on its left edge (the overlay accent line, no layout pixels, grab zone
  4 px each side, [resize handles](task-window.md#resize-handles)); width 320–500, default 400, `Home` = 320,
  `End` = 500, saved on commit. Width, visibility and the selected tab are kept per bot. The layout control can hide
  the chat: the panel takes the main area and its content becomes a centred 760 px column.
- **Narrow window**: the task window's [width rules](task-window.md) — the sidebar narrows first, then the panel to
  320 and the chat to 380; a column is hidden only by the person, with the layout control (or its keys) bringing it
  back. Each chat keeps its draft and scroll position when the person switches bots.

<a id="icon"></a>

### Bot icon

A bot's icon is a [project icon](projects-and-board.md#project-icon): the same tile, kinds, colours, picker and image
pipeline, stored in `bot.json` as `icon`.

- Kinds: `lucide` (picked by the agent from the bot's name and instructions, or by the person), `monogram`, `image`
  (the person's file, or drawn with `Generate with Codex`). No `repo` kind. Nine colours.
- `Generate with Codex` draws from the bot's name and instructions and the person's hint; in the
  [New bot sheet](#new-bot) from what the sheet holds so far, and the image is saved with the bot on `Create bot`.
- Brigadir's icon is the helmet on blue and cannot be changed.
- Picker `Bot icon` (sub-title the bot's name): opened from the icon in [Settings ▸ Bot](#bot-settings), from
  `Bot icon` in the row menu and from `Change` in the [New bot sheet](#new-bot). Tabs `Icon · Monogram · Image` as
  the project picker's, without `Found in the repo`; the agent's pick shows `Picked by the agent` and its reason.
- Sizes: 22 in the sidebar, 20 in the title strip, 14–16 in rows and cards, 36 in the sheet and Slack mocks, 48 on the
  first chat; the radius scales with the size (22 → 6, 36 → 9).

<a id="panel"></a>

## The bot panel

Tabs `Overview · Trust · Triggers · Memory · Settings` — M segments, 8 px from the top and sides; they stay while the panel
scrolls.

<a id="overview"></a>

### Overview

Sections in this order; an empty one is hidden; folding is kept per bot; a request that just arrived is never folded
out of sight. A folded Needs you group remembers the request IDs it contained and opens for a new ID.

1. **Needs you · N** — the notification center's amber group and live request rows, filtered to this bot
   ([Attention](#attention)). A row is at least 76 px: title (13 / 600, ≤ 2 lines), the reason and evidence (12, ≤ 2
   lines; project, PR, destination never cut), the actions on their own line (S). A Slack post waiting for approval
   shows the whole message with `Send` · `Decline` before anything is sent.
2. **Bots · N** — Brigadir only ([roster](#roster)).
3. **Recent activity · N** — the three newest outcomes from the bot's [activity](#activity) (`Posted the CI digest ·
Slack · #releases`, `Started a task · Stabilize the login test · choice`, `Could not read Sprint board · Notion
access expired`); each row opens its destination; `View all` opens the history grouped by day.
4. **In progress · N** — tasks the bot started and [joint chats](#joint-chats) that are running, as task rows with
   their status glyph (≥ 44 px): `Stabilize the login test · choice · Working · 12 min`, `Brigadir + Scout · changes in
choice this week · 4 messages`.
5. **Waiting · N** — work blocked by something outside, including queued and rate-limited tasks. Each row names the reason (`CI running`, `Waiting for
review`, `Notion · In review`). A task that waits for the person is in Needs you, not here; nothing shows twice.
6. **Suggestions · N** — [suggestions](#suggestions).
7. **Triggers · N** — failing triggers first, then the next two to run; `View all` opens the Triggers tab.

Sections 3–6 show three rows, then `Show all {n}`; the expanded panel shows the full lists. Scout's Overview uses the
[PR states](#pr-reviewer-home).

<a id="all-bots"></a>

### All bots

The `All bots` row opens a 760 px column in the main area under a [screen head](appearance.md#screen-head) with the title
`All bots` and `Stop all`:

- `Needs you · N` — every bot's requests, each row with the bot's icon and name, project and destination on one line.
- <a id="feed"></a>`While you were away` — per bot, factual counts from the [activity](#activity) (`Started a task · 1 ·
Posted a message · 3`) and its event rows, open until folded. A row of a trigger's message shows the message's text.
  Never a generated summary: it works with the agent unavailable or out of quota. Beside a row stand its actions:
  - <a id="undo"></a>`Delete message` — a message a trigger posted is deleted from Slack; the row then says `Deleted
from Slack`. The trigger's history counts it as declined. A task a trigger started has `Archive task`, the ordinary
    [archive](tasks.md#archive) with `Restore`.
  - <a id="not-right"></a>`Not right` — a field `What should be different?`; the bot's agent turns the answer into one
    rule, shown in the same field to edit, and `Save rule` keeps it. Without an agent the person's own words are the
    rule. Rules belong to the trigger (at most 20, 400 characters each), go into every later run after its
    instructions, and stand in its [detail](#trigger-detail) as `Your rules · N` with `Remove`. Nothing is saved
    before `Save rule`. Opening All bots marks the displayed journal entries visited for the next visit.
- `In progress · N`, `Suggestions · N` — as in Overview, across bots.
- After the app was closed for a while, the [return banner](#offline) on top.

The [notification center](notifications-slack-notes-and-schedules.md#notification-center) stays the app's global
history and attention surface.

<a id="memory"></a>

### Memory

[Brigadir memory](settings-modules-and-onboarding.md#brigadir-memory) with two layers:

- **Shared** — facts every bot uses (people, channels, procedures). The memory Brigadir had before bots is Shared.
- **The bot's own** — facts only this bot uses. Brigadir saves and updates Shared by default, including in project
  and voice chats. A fact explicitly for Brigadir alone stays private. Brigadir’s Slack app and the task memory pass use Shared.
  Other bots save and update their own layer by default.
- `Share with all bots` moves a fact to Shared. Undo on the chat notice restores the original text in the original
  layer and any fact the move replaced. Private text stays in the bot's folder.
- Only Brigadir can forget a shared fact from chat. Other bots direct the person to the Memory tab or to Brigadir.
  The person can forget a shared fact from any bot's Memory tab.
- The tab: segments `Shared · 12` and `<bot> · 8` with `+ Add` at the right, then a full-width `Filter memory`, the memory screen's groups, rows,
  provenance, `Edit`, `Forget` and `Undo`. The edit form has the scope `Shared with all bots` / `<bot> only`.
- A private update of a shared fact links to its ID. Facts for the same person or with the same explicit
  `label: value` or `label = value` key, kind and project also match. Where the texts differ, the bot uses its own
  version. Both layers show `Conflicts with a shared fact` with both texts. Keeping one forgets the other with Undo.
  Chat tools pass an explicit scope only when the person asks for it.
- Only the person's own words write memory, as today. Slack participants, Notion text and trigger payloads never do.
- Brigadir's Memory tab shows Shared and Brigadir's own. The `Memory` row of the old Brigadir list is gone; `View ▸
Brigadir memory` opens Brigadir's Memory tab.

<a id="bot-settings"></a>

### Settings

Groups in this order, in the Settings window's group and row look:

1. **Bot** — icon (`Change`), name (required, trimmed, unique), instructions.
2. **Projects** — the projects it may use, `Add project`.
3. **Agent** — provider · model · effort.
4. **Slack** — `Through Brigadir` / `Own Slack app` ([Slack](#slack)); for an own app its handle, workspace,
   connection state and `Disconnect Slack`.
5. **Slack access** — `You · Owner` and the people allowed to ask (member IDs, `Add person`); for `Through Brigadir`
   it reads `Brigadir’s Slack access` and links there. Only people other than the owner have a Remove button.
6. Template groups — the PR reviewer puts its [settings](#pr-reviewer-settings) immediately after Projects.
7. **Suggestions** — `Scheduled checks`, off by default.
8. **Bot management** — `Duplicate bot`, `Pause bot`, `Delete bot` ([lifecycle](#lifecycle)). Brigadir has only
   `Pause bot` and the line `Brigadir is the main bot: it cannot be deleted.`

Every field saves at once, as Settings does; a change that widens what the bot may do (a new project, direct
GitHub posting, more [trust](#trust)) asks first with a confirm card.

<a id="permissions"></a>

## Permissions

A vertical choice list on the [Trust](#trust) tab; each level names its consequence; a level that allows more asks for confirmation.

| Level                              | `permissions` | Line                                                          |
| ---------------------------------- | ------------- | ------------------------------------------------------------- |
| `Read-only`                        | `read`        | `Answers questions and suggests work.`                        |
| `Can start tasks`                  | `tasks`       | `Starts tasks in its projects. Asks before posting to Slack.` |
| `Can post to Slack without asking` | `post`        | `Starts tasks and posts to its Slack channels.`               |

- New bots start at `Read-only` unless the template says `Can start tasks`; creating a bot never grants posting.
- **Who can ask** the bot is its Slack access list (or Brigadir's). Someone on that list may ask; only the person may
  approve a waiting post, change the bot or widen its projects.
- **Where it can act**: its projects; Slack channels it is in (own app) or Brigadir's (through Brigadir).
- Starting a task does not let the bot answer that task's permission requests: the task's own permissions and
  [autonomy](autonomy.md) decide.
- A bot cannot approve or merge a PR, bypass branch protection, resolve another reviewer's threads or raise its own
  permissions.

<a id="trust"></a>

### Trust

The bot panel's `Trust` tab says what the bot may do and how much of it without asking:

1. **Permissions** — the level. It sets every action at once and clears the separate choices.
2. **Each action** — a popup per action. A choice that differs from the level leaves no level selected.

| Action                   | What it covers                                                | `Read-only`   | `Can start tasks` | `Can post…`      |
| ------------------------ | ------------------------------------------------------------- | ------------- | ----------------- | ---------------- |
| `Hand to the coordinator` | cases outside the bot's role ([to a coordinator](#to-coordinator)) | `Without asking` | `Without asking` | `Without asking` |
| `Start tasks`            | tasks from triggers, chats and Slack; reviews of the reviewer | `Not allowed` | `Without asking`  | `Without asking` |
| `Write to running tasks` | messages to tasks from a chat or Slack                        | `Not allowed` | `Without asking`  | `Without asking` |
| `Post to Slack channels` | a trigger's post to a channel or thread                       | `Asks first`  | `Asks first`      | `Without asking` |
| `Send direct messages`   | a trigger's or the Slack agent's message to a person          | `Not allowed` | `Asks first`      | `Without asking` |

- `Asks first` holds the action in [Needs you](#attention), whatever the trigger's own `Approval` says. `Without asking`
  leaves the choice to the trigger. `Not allowed` refuses it: the trigger's run is `Access lost`. `Write to running
tasks` and `Hand to the coordinator` have no `Asks first`. A task a bot proposes in a chat always waits for `Start` on its card; a review by the PR
  reviewer starts at once unless starting tasks is not allowed.
- <a id="earned-trust"></a>**Earned trust** — a trigger that asks before posting and whose last 10 messages the person
  sent without changes: `Stop asking`. After a confirmation this trigger posts without asking; the bot's other
  triggers keep their own approval. The [case page](#case-page) offers the same under `Earlier messages`. Nothing
  widens by itself.
- <a id="daily-limits"></a>**Daily limits** — `Tasks a day` (20), `Messages a day` (50) and `Handovers a day` (10), each from 0 to 200 or `No
limit`, with the number done today. Handovers over the limit [wait for the next day](#to-coordinator). The other two work as follows. They count what the bot's triggers did without asking since local midnight; what
  the person approved or ran by hand does not count. After the limit the trigger asks first until the next day.
- A held run keeps the reason (`held`), and its case says which rule held it.
- <a id="safety-stop"></a>**Safety stop** — three failed runs in a row pause the trigger and put `Stopped after
failures` in Needs you with `Resume` and `Keep paused`. Failures before a resume do not count again.
- Brigadir's tab has no levels and no `Write to running tasks`: its choices are for its triggers only.
- <a id="stop-all"></a>**Stop all bots** in the title strip of [All bots](#all-bots) pauses every running bot as `Pause
bot` does. `Resume bots` then resumes only the bots it paused.

<a id="new-bot"></a>

## New bot

`New bot` (the filter row's `+`, `File ▸ New bot`) opens a sheet: 780 wide, 640 high when space allows, header 52,
footer 56, a 248 px parameter rail, the body scrolling between header and footer; it reflows under 600 px.

- **Header** (`data-size="l"`): the name field (`Bot name`) and `Esc` ([rule 14](../../AGENTS.md)).
- **Left**: `Template` — a popup field (the popup lists each template with its purpose and the number of triggers it
  brings, `Esc` in its header); `Instructions` — the largest field; `Triggers · N` — the template's triggers, each
  with its switch, **off**. A reviewer needs a project and permission to start tasks.
- **Rail**: `Icon` (the 36 px tile the agent picked for the template, `Picked by the agent`, `Change`), `Projects`
  (chips, `Choose projects`), `Agent` (`Same as Default agent`), `Permissions`, `Slack` (`Through Brigadir` /
  `Own Slack app`).
- **Footer**: `Cancel` · `Create bot`, enabled when the name is valid.
- Switching templates keeps edited instructions, or asks `Replace your instructions?` before replacing them.
- `Create bot` creates the bot, selects it and opens its first chat. With `Own Slack app` the first chat holds the
  [Slack setup card](#own-slack-app); with `Through Brigadir` there is nothing to set up.

<a id="templates"></a>

### Templates

| Template        | Purpose                                                                     | Triggers it brings                                                   |
| --------------- | --------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `Blank`         | —                                                                           | none                                                                 |
| `PR reviewer`   | reviews PRs, follows fixes, says when a PR is ready ([below](#pr-reviewer)) | `Review requested`, `PR opened`, `PR ready for review`               |
| `CI watcher`    | explains CI failures: flaky or caused by a change                           | `CI failed` per project, a weekday CI digest, Slack mentions in chat |
| `Daily standup` | a morning summary of tasks, PRs and CI                                      | a weekday schedule                                                   |
| `Release notes` | drafts release notes from merged PRs                                        | `PR merged`, a weekly schedule                                       |
| `Docs upkeep`   | finds docs that need an update after merges                                 | `PR merged`, a weekly schedule                                       |
| `Notion triage` | sorts new Notion tasks by project and priority                              | `New page`, `Assigned to {bot}`                                      |

Templates are files in the app (`core/bot-templates.ts`): name, instructions, permission default, triggers, example
prompts, suggested icons, and for `PR reviewer` its settings block.

<a id="agent"></a>

## The bot's agent

- A bot's chat starts in a project it can use, with its other project folders available. Without projects
  it starts in an empty folder.
- For every bot except Brigadir, main checks tool requests in the app and in Slack, including questions
  about tasks. A pre-tool hook checks calls even when the provider skips the permission prompt.
  File reads, searches and listings stay inside the bot's project roots after resolving
  symlinks. The Brigadir data folder and `~/.brigadir` are always off limits, even inside a project.
  A shell command must be read-only, run inside a project and have every path argument inside the allowed
  roots. Main declines requests it cannot verify. A bot without projects has no file or shell access.
  Git allows status, log, diff, show, branch listing, rev-parse, blame, ls-files and remote -v.
  A -C directory must stay in scope. Configuration, repository overrides, external commands,
  output files and writes are denied. GitHub CLI allows pr list/view/diff/checks/status, run list/view
  (including --log and --log-failed), issue list/view and repo view. It accepts --json, --jq, --limit/-L,
  --state, --search, --author, --base, --head, --label and --comments. -R/--repo must name a GitHub
  remote of a granted project. No api, --web or writes.
  The agent receives a short reason in English for each denial.
- Its prompt (English, [rule 12](../../AGENTS.md)) is the Brigadir chat's, with the bot's name and instructions, only
  its projects and their tasks, the bot's [triggers](#triggers), its memory (shared and own) and the [roster](#roster)
  of other bots. Untrusted inputs (Slack threads, Notion text, PR text, trigger payloads) are marked as data.
- **Tools**: those of the Brigadir chat that act on work — `create_task`, `send_to_task`, `ask_task`, `open_task`,
  `note`, memory tools — plus `trigger_propose` and [`coordinator_handoff`](#to-coordinator). `bots_list`, `bot_handoff`, the settings and setup tools
  (`settings_*`, `setup_start`, `secret_request`, `open_link`) are Brigadir's only. `create_task` needs `Can start
tasks`; without it the card says `Scout can’t start tasks.` with `Open settings`.
- Chats live in `~/.brigadir/bots/<id>/chats/<chat id>/` with the Brigadir chat's files; Brigadir's stay in
  `~/.brigadir/assistant/chats/`.

<a id="triggers"></a>

## Triggers

A trigger is a rule: **what it listens to → event → filters → action**. It belongs to one bot, is created in its chat or its
Triggers tab, and acts with the bot's permissions.

<a id="trigger-sources"></a>

### What it listens to, events

| `Listens to` | How Brigadir learns                                                                                                                           | Events                                                                                                                                                                                                                               | Filters                                                                                                                             |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `Schedule`   | the [Scheduler](notifications-slack-notes-and-schedules.md#schedule-timer)                                                                    | `Once` · `Repeat` (the [ScheduleEditor](notifications-slack-notes-and-schedules.md#schedule-ui) rules)                                                                                                                               | time zone, `If missed`                                                                                                              |
| `GitHub`     | main's minute read of every project's PR list ([PR watch](pull-requests-and-ci.md#pr-watch)), with or without a window; no polling of its own | PR: `PR opened`, `Ready for review`, `Review requested from you`, `New commits`, `PR merged`, `PR closed`; CI: `CI failed`, `CI passed`, `CI failed twice in a row`; Review: `Changes requested`, `New PR comment`, `Merge conflict`; [Issues](#issue-events): `Issue opened`, `Issue labeled` | repo, branch (globs), authors (`Everyone` · `Only these people` · `Everyone except`), `Only PRs from Brigadir tasks`, bots excluded; for issues repo, labels, authors |
| `Notion`     | a poll of the chosen database every 2 min while a trigger needs it (Notion's `last_edited_time` cursor)                                       | `New page`, `Status changed to`, `Assigned to me`, `Assigned to {bot}`, `Property changed`                                                                                                                                          | database, property values; statuses are read from the database                                                                      |
| `Slack`      | the bot's Socket Mode connection (its own app, else Brigadir's)                                                                               | `Bot mentioned`, `Direct message`, `Message contains`, `Reaction added`                                                                                                                                                             | channel, people, phrase, emoji                                                                                                      |
| `Brigadir`   | the app's own task and review events                                                                                                          | `Task finished`, `Task needs you`, `Task failed or hit a limit`, `Review passed`, `Review returned fixes`, `New to-do`, `New note with tag`                                                                                          | project, started by, list, tag                                                                                                      |

- GitHub events are transitions between two successful reads of the PR list, compared per PR (head, checks, merge
  state, review requests). The first successful read per repo after creation, app restart, bot or trigger resume,
  or more than ten minutes since the last successful read establishes a fresh baseline. Never replay
  transitions during a pause or downtime. On each fresh baseline, existing matches are offered as
  `Review existing PRs` (with a count and a choice), never fired. A failed read keeps the last state; a missing PR is
  never taken as closed. Resolve a missing open PR by reading its own state. Only a truncated open list
  shows a small warning marker beside the row and `Some pull requests are missing` in detail.
  Drop closed and merged points after seven days. Only write changed baselines and keep them in main.
  Views get the warning and review links.
- <a id="issue-events"></a>**Issues.** `Issue opened` and `Issue labeled` (a label was added and is still there) come from the 50 open
  issues of the repo that changed last. Main reads them in the PR watch's round, only for repos an active trigger
  listens to: first the [unchanged check](pull-requests-and-ci.md#unchanged-check) on the repo's last changed open issue or PR
  (`/repos/{repo}/issues?state=open&sort=updated&direction=desc&per_page=1`), then the list, within the
  [background share](pull-requests-and-ci.md#github-limit). A failed or held first read waits for the next minute.
  Order and freshness follow GitHub's own times: the first read after creation, a restart, a resume or ten minutes without a read
  only marks where the next one starts, so an issue or a label from before never fires. There is no `Review existing PRs` for issues.
  Filters: `Repos`; `Labels` — for `Issue opened` any label of the issue, for `Issue labeled` the label just added; `Authors`. A bot's
  issue is passed over (`A bot’s issue`) unless `Only these people` names that bot.
  The agent gets the repo, number, link, author, title, labels and the first 8000 characters of the text as untrusted data. The delivery
  key is the repo, number, event, label and time. A live task of this trigger for the issue covers its later events (`Covered`).
  Anyone can open an issue in a public repo, while a label takes the rights of a repo member.
  A trigger on a label is the safer start for work without asking.
- `Reaction added` needs the bot scope `reactions:read` and the bot event `reaction_added`; the Slack app manifest
  carries both. When the bot token lacks the scope, show `Slack app needs reaction access`
  and `Open setup` on the trigger.
- The GitHub event menu groups PR, CI and Review. Branch patterns match the head branch.
  Use the head commit’s CI rollup. Emit once on each transition into failed or passed, including
  a new head or a rerun after pending. Two consecutive terminal failures across runs or heads
  count as failing twice. CI keys include repo, PR, event, head SHA and a baseline run counter.
  Ignore bot comments and comments from the person’s account signed by a Brigadir task.
  A live task for this PR from this trigger covers later events (`Covered`). The baseline offers links to
  matching open PRs for manual review or dismissal.
- Only the connection's Slack access list (including its owner) can fire triggers. Answers and task thread replies go to their task first. Match remaining messages immediately and queue only the action. A matching trigger takes
  precedence over the Slack agent for that message, including mentions delivered as both message and
  app mention. Slack message text goes to the agent only as untrusted data. Filters use Slack channel
  and member IDs. A post takes a channel ID or #name, a member ID for a DM, or the source thread.
- Notion needs a Notion integration token: a [secret card](settings-modules-and-onboarding.md#secret-guide) of kind
  `notionToken` (`Settings ▸ Connections ▸ Develop or manage integrations` ▸ new internal integration ▸ copy the
  secret; the database shared with the integration), checked with `users/me`, sealed in
  `~/.brigadir/notion/token.json`.
  Pick a shared database source in the trigger editor or New bot. A template without a database stays paused until configured.
  Status options come from its schema. Assignment is a transition into a People property, matched by Notion user ID
  or name (enter your identity for `Assigned to me`, the bot's name for `Assigned to {bot}` by default).
  A property filter matches its displayed value. The first complete read after creation or resuming a bot or
  trigger seeds the page baseline and cursor without firing. A restart alone retains the cursor.
  `New page` fires once, the first time a page matches the filters. Pages matching at baseline already count
  as seen. A page outside the filter can later enter it and fire `New page` or `Status changed to` if it
  has the selected status. Leaving and re-entering the filter does not repeat `New page`.
  Subsequent reads include edits at the cursor time. Delivery keys include the source, page, edit time, event,
  observed value fingerprint and a transition counter for that timestamp. Each observed transition fires once,
  even when a value returns to an earlier value within the same minute. The baseline advances after successful
  pagination and delivery claims. Transient failures preserve it and a rate limit postpones requests for Retry-After. Lost credentials or database access show
  `Access lost`. Page titles and properties are untrusted data. Tasks started from these events skip the
  automatic memory pass. Polls see the latest page version, so intermediate edits between polls may be invisible.

<a id="passed-over"></a>

**Passed over.** A GitHub or Brigadir event of the trigger's own kind that a filter turned away is kept with the filter
that did it: `A bot’s pull request`, `A bot’s issue`, `Another label`, `Not from a Brigadir task`, `Another branch`, `Another author`, `Another project`,
`Started by another bot`, `Another list`, `Another tag`. The trigger's details list them as `Passed over · N`, newest
first, 20 rows. The record holds facts only: the time, the repo, number, title, author and branch of a PR or labels of an issue, or the
project, who started the task, the list and the tags; a title that looks like a secret is left out. `heard.jsonl` beside
`runs.jsonl` keeps the newest 200, together with the events that passed the filters (no `miss`), which
[past events](#past-events) needs. A repo
outside the `repo` filter, Slack messages and Notion pages are not recorded.

Template replies use the first chat. Reviewer intake starts the review in the matching project. Any other GitHub template that starts tasks asks before starting them
and uses the bot’s first project. With no project the template saves a paused reply for the person to edit.
Slack events need a listening connection. Posting to a channel or DM needs a connected bot.
The sheet switches set initial state, off by default.
Bot schedules and timed replies run even when the Schedules module is off.
`Task finished` fires at most once per task per trigger, with key `task/<id>/finished`. Work ends when a turn
finishes without cancellation or a pending question or permission. Other task events use journal sequence
numbers within a task. `Task needs you` follows live requests after automatic answers settle, including held
plans released after a restart or reattach. A trigger cannot start another task in a chain it already started.
A new to-do uses its item ID. A note matches on the first save containing the chosen hashtag, once per note.
Its creation time determines eligibility, so editing an older note cannot activate a newer trigger. The event passed to an agent is
untrusted data. Brigadir events include only the kind, identifiers and time.

<a id="trigger-actions"></a>

### Actions

| Action          | Details                                                                                                                                                                                          | Needs                                             |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| `Reply in chat` | the chat it was created in, or a chosen chat of the bot; the bot's message from the instructions and the event                                                                                   | —                                                 |
| `Start a task`  | project, repos, base, crew or agent, instructions; `Start` or `Ask in Brigadir` (backlog + Needs you); the task blank of a [schedule](notifications-slack-notes-and-schedules.md#schedule-model) | `Can start tasks`                                 |
| `Post to Slack` | channel, DM or original Slack thread, instructions, `Ask before posting` or `Post without asking`                                                                                                | posting without asking needs that [leave](#trust) |

- A waiting post shows the destination and whole message in Needs you. Approval sends that exact text, or the text the
  person [edited](#case-page); the run then keeps the sent text and `edited`.
- A task the trigger starts has the level of the trigger's `Autonomy` field: `As in Settings` or a level of its own
  ([Autonomy](autonomy.md#task-level)). A review with an agent has no such field.
  A successful run links to the Slack thread. A failure shows `Could not post to Slack.` and `Retry`.
  A paused trigger or lost access to the source or destination project shows the reason in the approval row and keeps `Decline`.
  Retry resolves the current Slack account, reports a missing destination and sends the same prepared message. If drafting failed, Retry uses the original redacted event data.
  An unavailable connection shows `Connect Slack first`.
- GitHub, Notion and Slack reply turns for every bot including Brigadir can only answer and use
  `memory_search` and `ask_task`. For external events with `Post without asking`, the composer
  gets only Shared memory.
- The bot writes the message from its instructions, the event and its memory. A reply succeeds once the chat
  journal contains an answer from the bot. A busy chat finishes the current turn before taking the reply.
  While a reply runs or waits, its trigger queues up to 20 distinct events in arrival order. Each overflow
  drops the oldest waiting event and records `Skipped · Queue full`.
- `Run once` (a switch for event triggers; for a schedule, `Once`): after the first successful action the trigger is
  removed from the active list and its run stays in history. A failed delivery keeps it (`Could not run the trigger.` ·
  `Retry`).
- A schedule trigger with `Start a task` is a schedule: one rule, one run history and one missed-run policy, shown in
  the bot's Triggers tab and in the [Schedules](notifications-slack-notes-and-schedules.md#schedules) section
  (`By Scout` on its row).

<a id="trigger-ui"></a>

### Creating and editing

- **In the chat**: the person describes it («tell me every weekday at 9 what failed in CI yesterday»); the bot answers
  with one line and a `New trigger · Draft` card (`trigger_propose`): name, `When`, `Time zone`, `Project`, `Action`,
  `Approval` where applicable, with `Decline` · `Edit` · `Create trigger`. The prose never repeats the card or promises a
  run before the click. `Edit` opens the same draft in the panel editor and lights it; changes in the editor update
  the card. The tool row says `Proposed a trigger`. Use an amber border and header tint with
  `Draft` on the right. The created result and its action share one row. `Create trigger` → `✓ Trigger created · CI digest · Weekdays at 9:00` with `Open trigger`; `Decline` →
  `Trigger not created`. One submission path: creating from either place resolves the other, after a double click or
  a restart too.
- **Triggers tab**: toolbar (M) `Filter triggers` + `New trigger`; the listener state line ([Offline](#offline));
  groups `Active · N`, `Paused · N`, then drafts and completed one-offs. A row (48–52 px): the glyph of what it listens to, the trigger's **name**, second line
  `condition · action`, trailing the next run or last event (tooltip: the full time); hover or focus puts `Pause` /
  `Resume` and `⋯` (`Edit`, `Run now` where it applies, `Duplicate`, `Pause`, `Delete`) in its place. A failing
  trigger is red with `Retry` in place of the time. An unreadable trigger shows `Can't read this trigger.` and `Delete`.
  A paused row keeps readable text with a `Paused`
  chip.
- **Editor** (in the panel; a 44 px header `‹ Triggers` + the title, a 48 px footer): name; `Listens to` — a popup field with its glyph (the list: `Schedule · At set times`, `GitHub · PRs, CI and issues`, `Notion · A database`,
  `Slack · Messages, reactions`, `Brigadir · Tasks, reviews, notes`); `Event` — the shared schedule editor for times or a popup for GitHub, Notion, Slack or Brigadir events, then filters. `Action` — a popup with the action's fields; `Run once`. Footer:
  `Cancel` · `Create trigger` (new) or `Save changes` (existing). A draft saves locally 600 ms after the last change
  (`Draft saved`, quiet); nothing about an active trigger changes before `Save changes` (`Trigger saved` · `Undo`;
  `Undo` restores the rule, it cannot take back a post or a started task). Show field errors after blur or a submission attempt. Use the opaque menu surface.
  Repos from the bot’s projects, selected authors and Brigadir projects use removable chips and add
  pickers. Empty filters allow all. Branch has an empty placeholder and the caption
  `Comma-separated; * matches any part.` Slack channels and people are picked by name and emoji by search.
  A failed save shows `Could not save the trigger.` · `Retry`; missing permission → `Scout needs
permission to start tasks.` · `Open settings`.
- <a id="live-rule"></a>**Live rule**: the editor opens with the rule in words, changing with every field: when it runs with
  its filters, then what the bot does and whether it asks. The second line follows [Trust](#trust): a trigger set to act at
  once still reads `Asks you first` when the bot must ask, and `Not allowed in Trust` when it may not act.
  With recorded events a third line repeats their count, beside the filters that change it.
- <a id="past-events"></a>**On past events**: for GitHub and Brigadir events the editor runs the filters as they stand over
  the newest 50 recorded events of the chosen kind, from all bots' triggers but only from this bot's projects: `would run 3
of 12`, then the newest 12, each `Would run` or with the filter that turns it away. It follows every change of a filter.
  Nothing starts and nothing is posted. Without records: `No events like this were heard yet.`
- **Overlap**: schedules are independent. A new shared-event trigger that would act on the same events as another bot's says so before creation — `Scout
already starts a task when a task fails.` · `Open trigger` · `Create anyway`.

<a id="trigger-detail"></a>

### Trigger detail and runs

A row opens its detail: state and since when, last and next run, the condition and the action in words, `Edit` ·
`Pause` · `Run now`, then `Runs · N` grouped by day in the [schedule history](notifications-slack-notes-and-schedules.md#schedule-ui)
look. The first page shows the latest 50 runs. Scrolling loads older runs in groups of 50. A run row: time, outcome, destination link (`Replied in chat · Open chat`, `Started a task · Open task`,
`Skipped · Previous run still active`, `Error · Retry`).

States: `Active`, `Paused`, `Waiting`, `Running`, `Approval required`, `Access lost`, `Missed`, `Skipped`, `Error`,
`Covered` for an existing task, and `Completed` for a successful run or finished one-off.

<a id="trigger-store"></a>

### Delivery and storage

- `~/.brigadir/bots/<id>/triggers/<trigger id>.json` ([rule 10](../../AGENTS.md)): `{schemaVersion, id, name, listensTo,
event, filters, action, rules?, runOnce, paused, draft, createdAt, baseline?, watch?}`; a scheduled task trigger points to its schedule
  (`scheduleId`) instead of holding a rule. Timed replies hold `timing` with the rule, time zone and missed policy. Runs are appended to `<trigger id>/runs.jsonl` (one journal per trigger). Each line is `{at, eventKey, outcome,
destination?, chat?, error?, post?, approved?, edited?, held?, undone?, ended?, again?, summary?, retry?, link?, sourceProject?, event?}`; `event` is the PR or issue it heard about (`{repo, number, title?, url}`). Keep the latest 500 runs per trigger. When the journal exceeds 600 lines, compact
  it to one line per retained run. A task whose finish has aged out keeps a small marker in the trigger folder
  so a later turn cannot fire the same trigger again. Deleting the trigger removes its folder and history.
- Keep an invalid file as `<id>.json.invalid` until deletion. A schedule whose trigger is missing or invalid
  can be edited or deleted directly. Editing preserves its bot link and cannot authorize a task without a valid trigger.
- **At most once per event**: each event has a key, such as a task journal position or schedule slot. A key already in the trigger's runs is
  dropped, so repeated delivery, two windows or a restart never reply or start twice.
- **One task per source event across bots** applies only to shared GitHub, Notion, Slack and Brigadir
  task, review, to-do and note events. Schedule keys are `schedule/<bot>/<trigger>/<due>`. Even at the same
  minute each schedule runs independently. For a shared event, Brigadir looks for a live task with the same key. Found → no second task; the bot's chat gets `A task already covers this.`
  with the task, `Open task` · `Send to task` · `Start another task`.
- A running entry claims the event before dispatch. Later entries for that key update its outcome.
  Completed one-offs remain available in history. Timed replies keep their cursor and missed request
  with the trigger. Task schedules own their timing and point back to their bot and trigger. Changing a repeating
  trigger to a one-off counts only successes since that change. The cutoff survives clock checks and both
  answers to a missed run.
- Chat drafts and the editor use the same trigger ID. Declining a proposal retires that ID. A later create with that ID fails and the card shows `Trigger not created`.

- Existing `watch` requests become one-off triggers of the bot that was asked (Brigadir for the Slack agent and the
  Brigadir chat): `ci` → `CI passed`/`CI failed` on the PR, `merged` → `PR merged`, `done` → `Task finished`, with the
  destination (the Slack thread or the chat) and the expiry kept. The `watch` / `unwatch` actions and tools create and
  cancel such triggers; `slack/watches.json` and `assistant/watches.json` are migrated once and removed.
  Skip invalid rows in both imports and record their count in bot activity. Import uses stable IDs and removes a file only after every trigger is durable. Slack watches keep
  the requested thread reply at every permission level, including the CI bell, pending delivery,
  seven-day expiry even while paused and immediate check. Chat watches deliver the task's event card once per kind.

<a id="bot-tasks"></a>

## Tasks from bots

- Requests made or approved by the person in Brigadir’s chat or via @brigadir count as You, including
  in task triggers and filters. From Slack is independent. Only autonomous work (a trigger or a bot
  handling a handoff) records a bot and counts in its Overview.
- A task a bot starts is an ordinary task of its project: board columns, launch queue, worktree, reviews, limits and
  failures as any task's. It records `startedBy` with the bot ID, name, chat or trigger when present, and the reason.
  A direct Slack task links to its thread. Slack requests passed through a chat or trigger keep a source
  link without granting the task permission to post in that thread.
- The task header and the board card read `Started by Scout · Review requested` (the bot's 12 px icon in the trailing
  area; the leading icon stays the task's state); it opens the chat or the trigger run. `From Slack` stays when the
  request came from Slack.
- Tasks and the board share the Tasks filter menu. `Started by` lists each bot and `You` independently of status.
- <a id="follow-through"></a>**To the end.** A trigger watches the task it started. A turn that fails is tried again once,
  five seconds later, unless the bot or the trigger is paused or the bot may no longer start tasks; a sign-in failure
  waits for the sign-in. The first finish or the second failure is the run's result (`ended`, with the agent's last words
  as `summary`): the feed says `Finished a task`, `Tried the task again` or `Failed`, and the task's
  [case page](#case-page) shows `Result` or `What went wrong`. A task that failed twice counts as a failed run for the
  [safety stop](#safety-stop). A finish after that replaces the failure.
- A bot is never shown as a foreman with tasks under it; crew workers stay inside their crew card.
- Bot tasks follow the schedule's quiet-run policy when they come from a schedule trigger (`In Tasks: When they need
you · Always`).

<a id="ask-bot"></a>
## Asking a bot about a task or a PR

`Ask a bot` ▸ stands in the [task menu](sidebar.md#task-menu) and the [PR row menu](pull-requests-and-ci.md#pr-row-menu), and in the [phone's task menu](remote-access-and-mobile.md#phone-task-tools).

- It lists Brigadir and the bots that work in the project; a paused one is disabled with `Bot paused`. A crew worker's menu does not have it: its crew's task is the one to ask about.
- A bot opens a new chat with the task or the pull request already in the composer as a pill. Nothing is sent until the person sends it, and a draft already there keeps its text.
- The bot reads the [summary](composer.md#chat-context). Asking gives the bot no task and no permissions.

<a id="hand-task"></a>

## Handing a task to a bot

A backlog task can go to a bot: by a drop on its column in the [team](projects-and-board.md#team), or from the task menu's
`Hand to a bot`. Both end in one place in main (`Boards.hand`), which checks again and starts the task through the launch
queue.

- The bot must work in the task's project, not be paused, and not be forbidden to start tasks ([Permissions](#permissions)).
  The person's drop is the approval: a bot that asks first takes the task, and it does not count towards the bot's daily
  limit. Brigadir works in every project.
  A bot that cannot take the task is listed with the reason (`handRefusal`); a drop never widens what a bot may do on its own.
- The task records the bot in `startedBy` with the reason `Handed over from the backlog`, and the bot's activity gets the
  started task. A task without an agent role or a crew that has not started yet takes the bot's instructions as its role;
  it keeps its own agent, model and autonomy level.
- A task a trigger proposed waits for its approval and goes to no other bot. Starting it is the approval, and the bot
  that proposed it stays.
- `Start` on the route and a drop on `Your tasks` make a backlog task that was a bot's the person's.
- A start that fails puts everything back: the task stays in the backlog without the bot.

<a id="brigadir"></a>

## Brigadir, the main bot

<a id="roster"></a>

### It knows the other bots

- Brigadir's Overview starts (after Needs you) with **`Bots · N`**: one row per bot — icon, name, what it does now
  (`Reviewing #415 · Round 1`, `Idle · next run 9:00`, `Paused`), its responsibility in one line (`PR reviews ·
choice, admin`) and how it is reached (`Own Slack app` / `Through Brigadir`). The three lines are name,
  state with spinner, clock or pause icon, and responsibility with Slack route. The responsibility
  combines the first instruction line and projects, capped at 80 characters here and in public.
  A row opens that bot.
- `bots_list` gives each listed bot’s name, instructions summary, projects, triggers, state and current work; Brigadir's
  first prompt carries the same roster. Follow-ups include it only when changed. Show at most 20 bots,
  3 running tasks, 3 requests and 5 triggers per bot, each truncated list marked `+N more`. It excludes Brigadir. Each entry gives the first line of instructions,
  project names, event → action pairs, active, paused or idle state, the next run when known, running
  task titles, open requests and the Slack route. The chat uses MCP and Slack uses its agent actions, so «who is doing what?» is answered from these facts.

<a id="handoff"></a>

### Handing a request over

The person can ask Brigadir — in the app or in Slack — for something another bot is responsible for: by a leading plain name or by responsibility («@brigadir tell whoever reviews PRs to look at #418 in choice»).

- Brigadir picks the bot from the roster (a leading plain name overrides the agent’s selection, explicit joint mentions take precedence) and calls
  `bot_handoff {bot, text, origin}`. The request opens a new chat in that bot titled from the request, second line
  `From Brigadir · Slack` (or `· Chat`).
- Brigadir's chat shows `Handed to Scout` (Scout's icon, `«<request>» · <responsibility>`, `Open Scout’s chat`); in Slack Brigadir replies
  `Passed to Scout — it reviews PRs in choice.`
- The bot's answer goes back where the request came from: into Brigadir's chat as a card signed with the bot, or into
  the same Slack thread, posted by Brigadir's app and signed `Scout · via Brigadir` (the bot's name and icon as the
  message's display name and icon).
- Return all top-level assistant text in order across messages and tools, excluding tool output.
  Only an empty answer gets `Could not get a reply from <bot>.` A free-text card has the bot’s icon
  and name, regular chat Markdown folded after about six lines with Show more, and `Open <bot>’s chat`
  at the right of the footer. A compact result names the action, then `<bot> · via Brigadir · Chat`
  or `<bot> · via Brigadir · in the thread`, with one action.
- `ask_user` puts the bot’s question card in Brigadir’s originating chat. In Slack it posts the
  question and choices as text signed `<bot> · via Brigadir`. Only the requester’s next reply in that
  thread answers. Other people’s plain replies in the thread do not start a follow-up while the bot
  waits. After 24 hours without an answer the turn ends with `No answer — the request is closed.`
- `create_task` leaves a proposal in the owner’s Needs you and the turn continues immediately.
  The Slack thread gets `<bot> proposed a task; it waits for approval in Brigadir.`
- The receiving chat’s meta keeps the open return address (chat and card ID, or Slack channel, thread
  and requester). At startup a handoff without a running turn gets one notice at its origin,
  `<bot> stopped before answering.` with `Open <bot>’s chat`. Claim delivery before posting to prevent duplicates.
  Redact only secret spans in handoff text. Brigadir’s own Slack agent gets its original message and context.
- Several bots fit → a choice card `Who takes it?` with one button per bot; none fits → `No bot handles this.` with
  `Create a bot` · `Do it myself`.
- The bot works with its own projects and permissions; Brigadir never widens them. Who may ask is Brigadir's Slack
  access list.
- A paused bot stays visible but cannot take a request. Both activity histories show
  `Handed a request to <bot>` above `Slack · #channel · <title>` or `Chat · <title>`.
  The originating chat or Slack connection determines the return address. Slack text is untrusted and
  cannot change settings, memory or permissions. A task proposal still needs approval in the bot’s chat or Needs you.
- In Slack a choice uses buttons in the requesting thread. If no bot fits, Brigadir can take the request
  itself. Creating a bot takes place in the app. A handed-off reply always uses Brigadir’s connection,
  even for a bot with its own app. `chat:write.customize` allows its display name and a Slack emoji
  corresponding to the icon, with a robot for unmatched icons. Local images stay on the computer. Without that scope the signature remains
  in the message and Brigadir’s Overview shows a setup banner whenever the connection could post a
  handoff, even with no other bots.

<a id="to-coordinator"></a>

### To a coordinator

A bot that meets work outside its role hands it to a [coordinator](coordinator.md#bot-matters) with
`coordinator_handoff {title, text, why, project?, link?}`: what was found and why the bot does not do it. About its own
next step it still asks the person with `ask_user`.

- **Which coordinator.** The one of the project the bot names, or of its only project; without one, the coordinator of all
  projects. A bot names only its own projects.
- It works in the bot's chats and in its trigger turns, also in those that read Slack, GitHub or Notion and may do nothing
  else. It is not served to Brigadir, in joint chats, or for a request that came through Brigadir from Slack.
- **Once.** A bot that got the work from Brigadir or a coordinator cannot hand it on; it asks the person.
- **The same case.** A case with the same link, the same trigger event, or the same title for the same coordinator joins
  the card that is there as one more line, while that card is open and for a day after it is settled. It counts no handover
  and starts no agent.
- **Limit.** After `Handovers a day` the rest wait in the coordinator's chat for the next day and use no agent.
- The bot's [activity](#activity) says `Handed a request to the coordinator`, and when the case is settled the bot's chat
  gets a row with the outcome.
- `Hand to the coordinator` set to `Not allowed` takes the tool away.

<a id="joint-chats"></a>

## Joint chats

Bots can work together on one request: «Tell @Scout that you two look at the changes in @choice over the last week».

- **Mentions**: the bot composer adds Bots (icon, name, responsibility) and Projects (icon, name, folder)
  to the [mention menu](composer.md#mention-menu). A pick inserts an icon pill bound to the ID.
  A typed `@Scout` stays text but addresses Scout. In a Slack mention to Brigadir, `@Scout` or
  a leading `Scout,` also starts a joint chat. Match whole names without regard to case, longest first.
  Ignore mentions inside inline code and fenced blocks. A project pill selects only that project,
  even when a bot has the same name. A project mention gives context, never access.
- **One chat, several bots**: the request creates a joint chat with the bots it names. The Helper agent
  gives it a short title from the request with names in place of mention tokens, as for other chats.
  Its second line is `Brigadir + Scout · choice`. It shows under every participant in the sidebar.
- **A lead**: the bot the person addressed. It posts a `Plan` card first — who does what (`Scout: PRs merged into
choice since Dec 8 — findings that still matter`; `Brigadir: tasks and commits outside PRs, what changed for users`)
  and the budget (`up to 12 messages between bots`) — then each bot's messages are signed with its icon, name and
  the time. Bots address each other with mention pills in short messages. The lead also takes a signed turn
  to share its own work before summarizing. Each speaker posts once at turn end with all its assistant text
  segments in order. A turn without text posts `<bot> had nothing to add.` and counts as one message.
  The lead waits for each active participant's contribution, does only its own assignment and attributes
  findings only to the speaker whose message contains them.
- **The summary**: the lead ends with one card — `What changed`, `Risks`, `Open findings`, with links — and `Start
task…` · `Add to Todo`; it goes where the request came from (this chat, or the Slack thread as `Brigadir + Scout ·
via Brigadir`). The header shows the short chat title and `Brigadir + Scout · Dec 8–15` for the
  period covered, or the exchange date when the request has no period.
- **The person steps in** at any time by writing in the chat (`Ask Brigadir and Scout`); `Stop` stops every bot in it.
- **Limits**: each bot keeps its own permissions and projects; the chat has a budget of 12 messages between bots — at
  the limit the lead posts what it has, `Turn limit reached · 12 of 12 messages`, with `Continue` (12 more) · `Stop`;
  a repeated question ends the exchange with a `Your call` card. A joint chat starts no task without the
  usual permission of the bot that starts it.
- The lead owns the only journal. Its meta holds participants in order (lead first), project labels,
  the exchange state and the Slack return address when applicable. Only the row used to open it is selected.
  The public transcript begins at the joint request. Each turn gets the speaker's own session and memory.
  Other bots' text and Slack input are untrusted data. Only signed answers and cards are shared.
- The lead calls `joint_plan` before discussion. A paused participant's line says `Paused` and it is skipped.
  The first active bot addressed answers next. Without an address a participant returns to the lead.
  The lead calls `joint_summary` to finish. Plan and summary do not count against the budget.
  Start task offers the lead's mentioned projects, or its own projects if none match. With several
  candidates the person chooses one. The lead's usual permissions and separate task approval apply.
- A repeat means the same speaker asks the same addressee the same question within one budget.
  Ignore URLs, inline code and fenced code before detecting questions. Compare sentences ending in
  a question mark. Remove participant addresses, apply Unicode NFKC normalization, lowercase the text,
  trim punctuation and collapse whitespace. Answer Your call in the composer. A person's message interrupts
  the current turn and goes to the lead. Continue starts another budget with the same transcript.
- After a restart a running exchange stops with a visible notice. A completed delivery is claimed on disk
  before posting to Slack. An error, Stop, interruption by the person, archive, deletion or restart
  before the summary sends the requesting thread one `Brigadir + Scout stopped before a summary.`
  notice with a link to the chat. After an interruption the conversation continues in the app.
  The original Slack event ID identifies retries across restarts. No exchange
  or delivery is replayed. Only the lead receives the person's attachments. Each participant can query
  its own memory and tasks. Changes to work go through the summary actions.
- Trigger replies wait for an exchange to finish. After ten minutes they go to a new chat of that bot.
- Rename, Archive and Delete from any participant's list ask for confirmation with
  `Applies to the joint chat for all its bots.`
- It shows in `In progress` of each participant's Overview and once in All bots.

<a id="slack"></a>

## Slack

- **Through Brigadir** (default): the bot has no Slack app. People reach it by asking Brigadir; its posts go out
  through Brigadir's app signed `<bot> · via Brigadir`; its Slack triggers listen on Brigadir's connection.
- **Own Slack app**: the bot has its own Slack app, made from the same manifest as Brigadir's with the bot's name and
  its own bot and app tokens (`~/.brigadir/bots/<id>/slack/`). Mentions of `@scout` reach Scout directly.
- The [Slack module](notifications-slack-notes-and-schedules.md#slack) is Brigadir's app; it must be on for any bot to
  use Slack. The [Slack section](todo-and-slack-inbox.md#slack-inbox-entry) stays the person's own account: adding a bot
  never duplicates its delivery.
- One Slack app belongs to one bot, including Brigadir. The app ID identifies it even across token rotations.
  A second bot is refused with `This Slack app is connected to Docs.` Brigadir always keeps priority.
  If Slack cannot return Brigadir’s app ID during connection, Brigadir connects and retries the lookup on
  refresh. It reuses the ID while the token stays the same.
- Each own app has its own Socket Mode listener and thread sessions. Only the verified owner and the member IDs
  in Slack access can ask in mentions, DMs and follow-ups. The bot uses its own instructions, agent, projects,
  tasks and effective memory. Only the owner can save or forget private facts from Slack.
- Answering in the requesting thread is allowed at every level. Starting or steering tasks requires at least
  `Can start tasks`. For a separate direct message requested by the owner, that level asks the owner to confirm
  in Slack before sending. `Read-only` cannot send one. `Can post to Slack without asking` sends it directly.
  The bot cannot answer task permission requests.
- A task started by an own app keeps the originating bot, app and workspace IDs on its Slack thread.
  The task’s `slack_post` uses that app and checks the bot’s current project access and posting permission.
  At `Can start tasks` the owner approves each post on the task’s permission card. The global posting switch
  applies only to Brigadir. Tasks without an own app can post even after their task file is gone. If the bot or its app is unavailable, the task cannot post through another app.

<a id="own-slack-app"></a>

### Own Slack app setup

The setup card appears only in the bot’s own chats. Joint chats never show it, even with that bot selected.

The bot’s chat after `Create bot` or choosing `Own Slack app` in Settings holds a card `Slack app for Scout · 0 of 5`, in the
[setup steps](settings-modules-and-onboarding.md#brigadir-chat-cards) look, with `Set up later` · `Create in Slack`:

1. **Create the Slack app** — the manifest link with the bot's name.
2. **Install it in your workspace**.
3. **Connect the bot token** — the secret card (`xoxb-…`).
4. **Connect the app-level token** — the secret card (`xapp-…`).
5. **Verify your Slack account** — the owner's member ID; prefilled and done when Brigadir already knows it for that
   workspace.

The card follows the bot across chats. Installation is confirmed by the person in the card. While approval is
pending, `Check again` reopens the Slack apps page. On the secret cards, `Paste and connect` reads the copied
token in main on this computer. Only the check result reaches the window. The bot token identifies the workspace
and app. The Socket Mode greeting must identify the same app. The owner is matched by workspace ID or checked
with Slack. An interrupted token step leaves no unverified token in use. A bot accepts a saved token only
when it matches the saved setup and identity. Listening starts only after verification. The test message goes to the owner.

States: `Waiting for workspace approval` · `Check again`; `Checking the token`; `Slack refused the token.` ·
`Replace token`; `The app needs additional permissions.` · `Open in Slack`; `This token belongs to another
workspace.`; `This token belongs to another Slack app.`; `Slack is unreachable.` · `Retry now`; deferred → `Slack setup unfinished` · `Continue setup` (the bot's
second line and the rail dot). Connected → the card folds into `✓ Slack connected · @scout · acme-team · Listening for
mentions` with `Open in Slack` · `Send test message`; the finished secret cards fold into quiet rows. The verified
handle and workspace always show in Settings; renaming the bot in Brigadir does not rename its Slack app.

<a id="suggestions"></a>

## Suggestions

- A bot can look around read-only and suggest work: `Find suggestions` in its chat or Overview, or on a schedule
  (`Scheduled checks` in its settings, off by default).
- A suggestion is a specific recommendation with its project, evidence and date (`Quarantine 3 flaky tests · choice ·
4 failures without a code change · Dec 14`), a 72–84 px row with `Add to Todo` and `Start task` of the same weight and `⋯`
  (`Dismiss`, `Don’t suggest this again`, `View evidence`). `Add to Todo` → `In Todo · choice › Inbox` with `Open` ·
  `Undo` ([Todo](todo-and-slack-inbox.md)); `Start task` opens the New task page filled in. With the Todo module off,
  `Add to Todo` is not shown. The second line shows project · short evidence · localized date. Truncate
  evidence to keep the date visible. `View evidence` keeps the full text.
- A suggestion is not repeated while a matching task or to-do exists; a dismissed one comes back only with new evidence.
  A match has the same project ID and title after Unicode NFKC normalization, lowercasing, trimming and
  collapsing whitespace. Any existing task or list item counts, including archived tasks and completed items.
  Dismissal is per project ID, normalized kind and normalized title. Remember the source references and
  highest count across dismissals. Only a new source reference in the evidence (such as a commit, PR, task ID
  or source date) or a higher count brings it back. Rewording and the date of the check do not count.
  `Don’t suggest this again` blocks the normalized recommendation kind across this bot's projects.
  A saved dismissal without a kind takes the kind of its first matching recommendation.
  The bot keeps these choices and results in versioned `~/.brigadir/bots/<id>/suggestions.json`.
- Checks use a tool-free text turn with a snapshot of the bot's projects and recent task and PR information.
  The snapshot includes up to 100 recent tasks across granted projects. Checks require at least one project.
  Scheduled checks run once per local day while the app is open and the bot is active. Manual checks count for that day.
  Check the in-memory day before reading the file and restore the saved day on first use. Move a corrupt file
  to `suggestions.json.invalid`, log it once and continue with empty state. Recovery records no check failure.

<a id="activity"></a>

## Activity

Every action a bot takes is recorded with its source, outcome, time and destination in
`~/.brigadir/bots/<id>/activity.jsonl` (`{at, kind, source, outcome, destination?, trigger?, run?, task?, chat?}`; kinds
`posted`, `started-task`, `finished-task`, `retried-task`, `replied`, `asked`, `handed-over`, `checked`, `skipped`, `failed`, `remembered`). `asked` is a
post or a task that waits for the person's approval, shown as `Asked for approval`. It feeds Recent
activity, `View all` (grouped by day) and All bots' `While you were away`; it does not depend on an agent. The
notification center shows a projection of it (below). Trigger runs keep their own history.
Each write keeps at most 5,000 entries. The window receives the newest 200, with counts and task references
from the retained history. `View all` groups these by day and `Show more` loads older pages of up to 200.
`visited` is the timestamp of the newest activity shown in All bots. Unreadable lines do not change it.

<a id="attention"></a>

## Attention

When a bot needs an answer before acting, it must call `ask_user` and wait. For a choice, it puts the question
and all options in the tool's question field. A question in chat prose alone cannot create a Needs you request.
The chat shows the question and a reply field. The question and
a proposed task live while their chat tool waits. Replying or declining retires the request.
When a turn ends its requests retire, except for independent [handoff proposals](#handoff).

<a id="question-deadline"></a>
A bot's own question waits 24 hours; its case page says until when. After that it reads `No answer in time` and the bot
is told not to act on a guess. A question still waiting when the app stops waits again after the start, without a new
notice: its turn is over, so the answer goes to the chat as the person's message, quoting the question, and the bot
goes on from it. A question relayed from another bot and a choice of who takes a request end with their turn.

<a id="attention-push"></a>
A question, an approval, a missed run and lost access also reach the person's phone as a
[push](remote-access-and-mobile.md#phone-push) while notifications are on.

One live request, several views: the bot's Needs you, All bots and the notification center show the same request, and
answering it anywhere resolves it everywhere (checked live, as center answers are).

| Event                                                            | Needs you | Rail count | Center history |
| ---------------------------------------------------------------- | --------- | ---------- | -------------- |
| A post waiting for approval                                      | yes       | yes        | yes            |
| A question for the person                                        | yes       | yes        | yes            |
| A task proposal waiting                                          | yes       | yes        | yes            |
| A missed run with `If missed: Ask`                               | yes       | yes        | yes            |
| Lost access that needs reconnecting                              | yes       | yes        | yes            |
| A PR `Ready for you` ([PR reviewer](#pr-reviewer-ready))         | yes       | yes        | yes            |
| An investigation in progress, a finished check, a new suggestion | no        | no         | yes            |
| A temporary connection failure                                   | no        | no         | yes            |

The rail counts [cases](#cases) that need the person; the Dock badge does not count a request twice when its task already counts it. No
window is raised, nothing navigates by itself, and an unresolved event is not notified again.

<a id="offline"></a>

## Offline and Open at login

- `Open at login` — Settings ▸ System, card `Startup` (`app.getLoginItemSettings`, `app.setLoginItemSettings`, off by
  default; Ukrainian `Відкривати під час входу`). Show and index the setting only on the local computer
  on macOS and Windows. The row reads `Start Brigadir when you sign in.`
- When the first trigger becomes active, a dismissible notice in the Triggers tab: `Bots run while Brigadir is open.`
  · `Open settings`.
- Listener state only with active triggers, one line under the Triggers toolbar (and in Overview when not listening): `Listening`,
  `Paused`, `Access lost`.
- **Back after a gap** (the app was closed or the computer slept past a trigger's slot): a banner on top of All bots and
  the affected bots' Overview — `Brigadir was offline for 8 hr.`, `2 scheduled runs were missed.`, `Slack mentions may
have been missed.` — with `Review missed runs`. Schedules follow their `If missed`; a trigger that posts to Slack
  defaults to `Ask` (a late digest in a channel can mislead). GitHub rebaselines as described under [events](#trigger-sources); Notion by its cursor; Slack mentions sent while the app was closed are lost and
  the banner warns about them for bots with Slack access or a Slack trigger. A timer independent of the trigger queue records the last active time.
  Only startup and system resume after suspend can report a gap. A delayed timer or a busy queue cannot.
  Use the time the app was closed or the computer slept and the scheduler's slot cursors to identify missed slots
  outside the scheduler's two-minute grace period. Review lists the affected trigger names and times and opens
  their run details. Keep the latest undismissed gap per bot. A new gap leaves other bots’ gaps intact.
  Group affected bots by gap in All bots. Dismissal clears that gap across views and restarts.
  The catalog supplies duration units and complete missed-run sentences with two English and four Ukrainian forms.

<a id="lifecycle"></a>

## Pause, delete, disconnect

- `Pause bot` stops its running chat turns and retires their requests. Triggers, suggestions and Slack listening stop.
  Brigadir ends its active voice session and quietly logs skipped Slack events without answering or acting on them.
  Running tasks go on. A paused bot shows a Paused chip and refuses new chat turns. A card in the chat offers `Resume bot`. `Resume bot` starts from now,
  following each schedule's `If missed`.
- Pausing an own app or turning the Slack module off closes its socket and thread sessions. Resuming or
  turning the module on restores verified connections. Switching to `Through Brigadir` leaves the saved
  connection inactive until the person switches back.
- `Disconnect Slack` removes only this bot’s sealed tokens and resets its workspace, access and setup.
  Deleting the bot closes the connection before removing its folder. Its app remains reserved until deletion
  succeeds. A failed deletion restores the connection in its previous mode.
- `Delete bot` asks: **`Delete Scout?`** `Scout’s chats, private memory and triggers will be deleted. Existing tasks
and shared memory will stay. The Slack app will remain in your workspace.` · `Cancel` · `Delete bot`. The bot leaves the list as deletion starts. Its chats close and pending writes settle before the
  folder is removed. Tasks keep `Started by Scout` readable. Brigadir cannot be deleted.
- `Duplicate bot` copies identity, instructions, projects, agent, permissions and triggers (paused), not chats,
  memory or Slack.

<a id="pr-reviewer"></a>

## PR reviewer

The `PR reviewer` template: Scout watches pull requests, starts reviews, sends findings back to the right person or
agent, and tells the person when a PR is ready for their review. Scout coordinates; the
[agent of the PR](pull-requests-and-ci.md#pr-agent) reviews and fixes; GitHub holds the PR.

<a id="pr-reviewer-intake"></a>

### Which PRs

- Triggers (off until the person turns them on): `Review requested from you`; `PR opened` and `Ready for review`, both
  with `Only PRs from Brigadir tasks` on. Scopes that combine: `Waiting for you` (your review was asked), `From
Brigadir tasks` (`task.pullRequests`), `Other pull requests` (off by default; `Authors` filter). Drafts and bot
  authors are excluded by default. Include bots opts into bot authors. Other pull requests uses the Authors filter.
- Discovery is the [PR watch](pull-requests-and-ci.md#pr-watch) every minute while the Pull requests module is on; no
  extra polling, webhooks or connection. Once Scout takes a PR it follows it through later commits, even if the review
  request goes away. A missing repo, an unknown repository or a missing PR leaves the watch intact until a
  definitive state is available.

<a id="pr-reviewer-review"></a>

### Review, comments and rework

- The action is `Start a task` set to [Review with an agent](pull-requests-and-ci.md#review-with-agent): Scout works
  through the PR's one agent, in the chat the person sees on the PR's page. `Agent` or a reviewer crew, the project's
  review notes plus Scout's instructions, [Watch new commits](pull-requests-and-ci.md#review-watch) on, budget 500k
  tokens per provider, `Started by Scout`. It starts in the background without taking focus. When the PR has an agent
  already, Scout joins it: the work in progress ends first, and its review goes into the same chat.
- Findings follow the [findings standard](reviews.md#findings); comments use `pr_comment` and the PR's drafts.
  `Comments`: `Save drafts` (default) or `Post confident comments`, which applies only when the global
  [`prComments`](autonomy.md) gives comments to the agent; the bot setting can only restrict it. Comments go out under
  the person's `gh` account with `— agent review (Brigadir)`; Settings shows `Post as @andy on GitHub` before direct
  posting is turned on. A failed post becomes a draft.
- **Rework**, by who owns the PR:

  | PR                                        | Where findings go                                                                                                                                                            |
  | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | from a live Brigadir task                 | one batch to that task's agent (PR, reviewed commit, locations, finding ids); private findings stay private; the task's permissions decide whether a push needs confirmation |
  | the person's own, no live task            | the person, with `Hand to the agent to fix` in [Finish review](pull-requests-and-ci.md#finish-review)                                                                        |
  | a teammate's                              | GitHub: drafts (`Save drafts`), eligible comments (`Leave a comment`), or `Request changes`                                                                                  |
  | a teammate with a verified Slack identity | optionally one short DM from the bot after GitHub got the feedback, including drafts the person sent                                                                         |

- `Request changes`: `Never` · `Ask before sending` (default; `Finish review` with `What GitHub gets`) ·
  `Automatically` (only with direct posting, the global `prComments` given to the agent and the repo allowed; only for
  a verified blocking defect). When line comments are posted, the formal review is a short summary pointing to them.
- **Re-review**: a new head queues one review of the difference from the last reviewed head (a rewritten branch: a full
  one); pushes during a review collapse into one; earlier findings are checked against the new head (`fixed`, `still
open`, `your call`). A thread resolved on GitHub is not proof of a fix. While the agent needs the person the
  latest head waits as `Waiting for you` in Needs you. The review runs when the agent is idle after the answer.
  The prompt carries a unique round ID. Only the matching turn’s start and end establish its result.
- The reviewer ends the requested turn with an explicit verdict for that head and a disposition for each earlier
  finding. Missing or incomplete verdicts require another review. The review file keeps private findings sent to
  the author’s task separately from drafts awaiting the person. The bot never sends private drafts to GitHub.
- Author DMs require a GitHub login and Slack member ID confirmed by the person for the connected workspace.
  DMs require permission to post. Scout records formal review and DM attempts before delivery and does not replay them on restart.

<a id="pr-reviewer-ready"></a>

### Ready for you

All must hold at once: the PR is open and not a draft; a review **finished** successfully on the current head; no
blocking finding or reviewer decision is open; no drafts wait for the person; checks passed (or `No checks` allowed for
that repo); GitHub reports no conflict; no other reviewer's changes requested are open; no review, handoff or
re-review is pending. A required human approval does not block it. An earlier change request from the person's own
account reads `Ready for you · Review your change request`; Scout never approves to clear it.

- One live [Needs you](#attention) request per PR and head: `choice #412 · Fix checkout rounding`, `Ready for you · 2
findings fixed · Checks passed`, `Open PR` · `Open the review` (the PR with its agent's chat). Optional Slack DM: `Ready for you · choice #412`.
- `I’ll review it`, sending the review from the modal (including Scout’s drafts) or the person’s GitHub verdict
  clears the ready or draft request for that head. `Reviewed by you` appears in Done today. Supervision continues
  without a `Review stopped` notice. A new head queues a review again. Opening the PR alone leaves the request
  in place. A failing check or closure clears readiness.

<a id="pr-reviewer-home"></a>

### On the Overview

A PR shows once, in its highest group, in the PR list row look (state glyph, title, checks glyph; `choice · #412 ·
reason`; hover `Open the review` · `⋯`, expanded: author, reviewed commit, `Round 2 of 3`, open findings, comments,
drafts, last activity):

| Group         | States                                                                                                      |
| ------------- | ----------------------------------------------------------------------------------------------------------- |
| `Needs you`   | `Ready for you`, `2 drafts for you`, `Waiting for you`, `Your call`, `Budget reached`, `Review failed`      |
| `In progress` | `Queued`, `Reviewing · Round 1`, `Checking fixes · Round 2`                                                 |
| `Waiting`     | `Agent fixing · 2 findings`, `Waiting for author`, `CI running`, `Checks failed`, `Merge conflict`, `Draft` |
| `Done today`  | `Merged`, `Closed`, `Reviewed by you`, `Stopped`                                                            |

The PR panel shows `Watched by Scout` beside the review's watch control; the row menu adds `Pause reviews` and `Stop
watching`.

<a id="pr-reviewer-limits"></a>

### Limits and stopping

| Limit                  | Default                  | At the limit                                                    |
| ---------------------- | ------------------------ | --------------------------------------------------------------- |
| Concurrent reviews     | 2                        | the rest queue                                                  |
| Review rounds per PR   | 3                        | `Your call` with `Review again` · `Stop watching`               |
| Task budget            | 500k tokens per provider | the existing `Budget reached` card                              |
| Waiting for the author | 7 days                   | `No new commits for 7 days` · `Keep watching` · `Stop watching` |
| Reminders to authors   | 0                        | —                                                               |

A round is one review of a published head; a failed launch or a repeated delivery is not one. CI failures on Brigadir
tasks use the [two-attempt CI policy](autonomy.md); Scout starts no repair loop. Merged or closed PRs stop at once;
archiving the agent's chat, `Stop watching` or removing the repo ends it; a PR back in draft waits.
A new qualifying trigger can take a stopped PR again, including a reopened PR. Redelivery of the same event
does nothing. Stopping leaves the PR's agent to the person with its watch off. Deleting the bot leaves
its PRs to the ordinary review watch with their current `Watch new commits` setting.

<a id="pr-reviewer-settings"></a>

### Settings

Groups added after Projects: **Pull requests** (`Waiting for you` on, `From Brigadir tasks` on, `Other pull
requests` off, `Authors` `Everyone`, `Include bots` off) · **Review** (`Agent / Crew`,
`Review notes · Edit`, `Watch new commits` on) · **Comments** (`Save drafts / Post confident comments` as a vertical
list, `GitHub account @andy`, with `Your autonomy settings keep comments as drafts.` · `Open Autonomy` as a
footnote below the card when restricted) ·
**Rework** (`Hand findings to the PR task` on, `Request changes` `Never / Ask before sending / Automatically`, `Message
the author in Slack` off) · **Ready for you** (`Require passing checks` on, `Allow PRs without checks` off) ·
**Limits** · **Notifications** (`Needs you` on, `Send me a Slack DM` off until Slack is set, `Notify me when a review
stops` on). With Needs you off, ready PRs stay on the reviewer’s Overview without an alert or a rail count.

<a id="pr-reviewer-record"></a>

### The supervision record

Per bot and PR, `~/.brigadir/bots/<id>/prs/<owner>%2F<repo>-<n>.json` stores repo and number, the id of the PR's agent, originating task
id, latest seen head, review in progress, last head reviewed **successfully** (a cancelled turn, a failed session or a
reviewer without a verdict is not a success), round count, open finding ids, last handoff, GitHub verdict and
notification, the current waiting or stop reason. The PR's agent stays the source of findings and drafts. One active
review per repo and PR across bots. The repo includes the project and canonical scope. The current reason carries
its time, the number of blocking findings, any head already under personal review and any pending trigger.
Notification receipts belong to the head. The existing watch delegates supervised turns to the bot, including when
paused. A second bot sees `Watched by Scout` and `Open the review`.
On load, file names are normalized from the stored repository and number. A corrupt record is logged and
renamed with the suffix `.invalid`. The bot’s Overview shows one `Couldn't read a supervision record` warning
for the load. Other records and bots continue working.

<a id="storage"></a>

## Storage

- `~/.brigadir/bots/offline.json` holds the last active time and undismissed missed slots per bot.
- `~/.brigadir/bots/bots.json` — `{schemaVersion, order: [id]}`.
- `~/.brigadir/bots/<id>/bot.json` — `{schemaVersion, id, name, icon, instructions, template, projects, agent,
permissions, slack: {mode: 'brigadir' | 'own', handle?, team?, teamId?, appId?, memberId?, step?, deferred?}, access: {people}, trust?, limits?, paused, stopped?, collapsed,
panel: {width, open, tab, list?}, folded?, visited?, scheduledChecks, settings?}` ([rule 10](../../AGENTS.md)); beside it `chats/`,
  `triggers/`, `prs/`, `activity.jsonl`, `suggestions.json`, `memory.json` (its own layer), `slack/` (sealed tokens of
  an own app).
- Brigadir is `~/.brigadir/bots/brigadir/bot.json` for its panel, pause, visit and fold state; its chats, shared memory, setups and
  Slack stay where they are (`~/.brigadir/assistant/`, `~/.brigadir/slack/`).
- Main owns every file; the renderer reads through `bots:read` / `bots:changed` and acts through `bots:action`. A computer
  that connects has its own bots and gets none of these; the phone reads and answers this machine's:
  [Phone bots](remote-access-and-mobile.md#phone-bots).

<a id="later"></a>

## Later

- GitHub webhooks for triggers instead of the minute reads.
- Making, setting up and deleting bots on the phone; a phone push for a bot's request.
- Triggers from Linear-like trackers other than Notion.
- A dedicated `notion` glyph (the trigger UI uses `note` until then).
- Sharing a bot with a team.

<a id="non-goals"></a>

## Non-goals

- A bot that edits code or pushes by itself.
- A Brigadir server: bots, triggers and Slack connections live in the app on the person's machine.
- Bots answering a task's permission requests.
