# Coordinator

Each project has a coordinator: an agent that knows the project's tasks, pull requests and agents, and one permanent chat with it. One more coordinator knows [all projects](#all-projects). It is the first view of the [project screen](projects-and-board.md#board), beside `Route` and `Team`. The person gives it work, asks how things stand and answers what the tasks wait for, without opening each task. The coordinator never writes code: agents in tasks do.

<a id="coordinator-view"></a>
## The view

`CoordinatorView.tsx`, in the body of the project screen when its switch stands on `Coordinator`. On `All projects` the same segment shows the [overview of all projects](#all-projects).

- The [chat](#coordinator-chat) in the middle, 680 px at most, and [Now](#coordinator-now) on the right, 348 px behind a half-pixel `--hair`.
- In a window up to 1050 px wide, `Now` is a strip over the chat: how many tasks wait for the person, are in progress and were completed today, and the button `Now`, which unfolds the same list between the strip and the chat.
- The toolbar keeps `Archive`, the switch and `New task`. The status filter and the knowledge counter are not there: `Now` always shows every task of the person's.
- **Ways in**: the switch; `Coordinator` in the project's context menu, right after `New task`; the first row of the Search Everywhere `Brigadir` group, `Ask the coordinator of {project}: «{query}»`, which sends the query. The coordinator's chat asked for from anywhere else (a request in the bots' list, a memory notice, a task it created) opens this view.

<a id="coordinator-chat"></a>
## The chat

A [Brigadir chat](settings-modules-and-onboarding.md#brigadir-chat) bound to the project ([project chat](settings-modules-and-onboarding.md#project-chat)), with the same log ([day lines](chat.md#day-lines) and [message time](chat.md#message-time) included), cards and composer, and these differences:

- **One per project, permanent.** Its id is `coordinator-<project id>` (a hash of the id when it does not fit a chat id), in `~/.brigadir/assistant/chats/` like any other. It is made the first time the view opens. It is not in the list of Brigadir's chats, and it is not renamed, archived or deleted.
- **No message yet**: the helmet, `Coordinator of {project}`, what it does in two sentences, and four example tiles in a 2 × 2 grid: `What is happening now?`, `What should come first?`, `Split the work into tasks`, `What do you decide yourself?`. `Split the work into tasks` puts its text in the composer, to be finished with the goal; the others are sent at once. [Decision cards](#coordinator-decisions) that already wait stand under the tiles. Once a [bot's case](#bot-matters) is in the chat, this block is not shown, and the chat opens at the latest row.
- The composer's placeholder is `Assign work, ask, change the order`. `@` lists this project's pull requests and tasks ([what the coordinator reads of them](composer.md#chat-context)); it has no projects and no bots, because a [joint chat](bots.md#joint-chats) would take the permanent chat over.
- While Brigadir is paused, the composer is the `Bot paused` card, as in its other chats.

<a id="coordinator-agent"></a>
## The agent

The [Brigadir chat agent](settings-modules-and-onboarding.md#brigadir-chat-session) with its tools and its read-only rights, in the project's main tree, without the folders of other projects.

- Its prompt says that it coordinates this project: it breaks work into tasks ([`propose_tasks`](#propose-tasks), `create_task` for a single one), sets their [order](#task-order) (`task_after`), keeps the [goals](#goals) (`goal_set`), writes to the agents of tasks (`send_to_task`), asks them (`ask_task`), and says what to do first and why. It never writes code and never merges; merging is the person's. It answers with the outcome first and names tasks by their titles.
- It gets the project's tasks only, refreshed with each message: up to 40 open ones, the newest first, then the 10 latest completed ones, and how many are not listed. The goals, the tasks that start after other ones and the [files that several tasks change](#shared-files) go apart from the list, so a long list never cuts them.
- Its tools find a task by id or title only in its own project; the coordinator of all projects finds the tasks of every project.
- `propose_tasks`, `task_after` and `goal_set` are served to coordinators only.
- A session that starts anew (after a restart that could not resume, or another agent in Customize per action) gets the end of the conversation: the last 20 messages and answered decisions, 8 000 characters at most.
- After the agent [compacts its context](agents-and-providers.md#compaction-signal), the next message brings its rules and the same end of the conversation once more. Tasks, their order and the decisions live in Brigadir, not in the agent's context, so a compaction never changes them.

<a id="coordinator-decisions"></a>
## Decision cards

What a task of the project asks the person stands in the chat as a card (`decision`), and the answer goes straight to the task's agent, not through the coordinator.

| Asks | The card | Answers |
| --- | --- | --- |
| A [question](chat-turns-plans-and-questions.md#question-card) of the agent | the question card, titled with the task, with the agent's options and the own answer | `Submit answer`, `Skip` |
| A [plan for approval](chat-turns-plans-and-questions.md#plan-approval) | the plan, folded to six lines, titled with the task | `Approve plan`, with the mode the task had before the plan |

- Every card has `Open task`: changing a plan or answering anything else happens there.
- Only what reaches the person is a card: a plan that Brigadir may still approve itself ([autonomy](autonomy.md#plan)) is not one. Permissions, proposed tasks, splits and workers' questions stand in [Now](#coordinator-now) only.
- An answered card becomes one row: a green tick, the answer (`Plan approved`, `Plan sent back`, `Skipped`) and the question. It is answered wherever the person did it: here, in the task, in the notification center, in Slack or on the phone.
- A request that ended without an answer (the agent stopped, the task is gone) becomes the row `The agent withdrew the question` or `The agent withdrew the plan`.
- The cards are kept in the chat's journal. `Coordinators` (`main/coordinator.ts`) matches them with the live requests ([notification center](notifications-slack-notes-and-schedules.md#notification-center)) and the tasks' journals when the view opens and whenever the requests change. A request's id is the task and the journal number of the request, so the same request is never a card twice.
- A new card is not a message to the agent and starts no turn. The decisions made since are in the next prompt through the tasks' states.

<a id="bot-matters"></a>
## Cases from bots

A case a bot [hands over](bots.md#to-coordinator) is a card in the coordinator's chat (`matter`): the bot's icon, the title, `From {bot}`, the trigger and the time, what was found and why the bot does not do it. Another bot with the same case is one more line on the card.

- **The coordinator sorts it out** in a session of its own: no folders, no project files, and only `ask_task`, `bots_list`, `memory_search` and the tools that settle the case. The person's conversation with the coordinator goes on meanwhile. The case's text goes to the agent as untrusted data. One case is sorted out at a time.
- **It settles a case once**, with one of: a message into an existing task (`send_to_task`), another bot (`bot_handoff`), a new task (`create_task`), or nothing more to do (`matter_close`, with the reason).
- **What it asks about.** A new task always waits for the person. A message into a task and another bot wait when the bot that handed the case over may not write to running tasks, when the task is of a project that is not the bot's, or when the case comes from Slack, GitHub or Notion: other people's words never reach an agent that writes without the person. So a handover adds no rights.
- The question stands on the card with the coordinator's reason and the whole text: `Create the task «{title}»?`, `Write to «{title}»?`, `Give it to {bot}?`, with `Decline` and the action. It is answered there, on the phone, and after a restart too. It counts in [Now](#coordinator-now) and comes as a notification.
- **A settled card** becomes one row with the outcome, `From {bot}`, the title and the time, and a button that opens the task or the bot's chat.
- **Waiting.** While Brigadir is paused or its agent is out of quota, the case waits on its card and goes on by itself. Cases over the bot's [daily limit](bots.md#daily-limits) stand as one card, `{n} more cases from {bot}`. A case the coordinator could not sort out is tried again after an hour, three times in all. Each of them has `Sort out now` and `Close`.
- `Matters` (`main/matters.ts`) keeps the order, the limit and the answers; the cards live in the chats' journals.

<a id="coordinator-now"></a>
## Now

What the project is doing, from the task model and the pull request list the window already has; it reads nothing itself. The project's [goals](#goals) stand first, then the [to-do lists](#now-lists) in work, then the sections, in this order; an empty one is not shown:

| Section | Tasks | A row |
| --- | --- | --- |
| `Needs you` | wait for the person: an open request, a worker of the crew that waits, or a [pull request that waits](sidebar.md#pr-line) | on `--card-wait`: state, title, what it waits for, and a button. After them the project's [due to-dos](todo-and-slack-inbox.md#todo-reminder): title, why it is due and the list, with `Done` and `Snooze · 10 min` under them |
| `In progress` | the rest of the sidebar's `In progress` and `In review` | state, title, what happens now, and the five [stages](projects-and-board.md#route-stages) as bars |
| `The same files` | pairs of tasks that change the [same files](#shared-files) | both titles, the files, and `Which goes first?` |
| `Next` | the backlog, five at most, then `Show all`, which opens the route | title, and `After «{title}»` when it [waits for another task](#task-order) |
| `Completed today` | completed since midnight | title and the pull request's number |
| `Decided without you` | today's [decisions](#decided-itself) | what was decided, the task, the time, and `Undo` for an order |

- <a id="now-lists"></a>A card per to-do list of the project with a to-do whose task is open: the list's name, `3 of 8`, the bar and the counts of [its progress](todo-and-slack-inbox.md#todo-progress) without the done ones. A click opens the list.
- <a id="now-permission"></a>A task that waits for a permission is answered on its row: the line says what the agent asks for, and `Allow` and `Deny` stand under it. They are the one-time answers of the task's own permission card, sent to its agent. A standing permission is given only in the task. With several requests the row shows the one asked first. A plan for approval and a request without a one-time answer keep the buttons below. The row leaves with the request; a failed answer says `Could not send the answer to the agent.`, and the buttons work again.
- The button of any other waiting row is `Answer` or `View plan` while the task's decision card waits in the chat, and brings the card into view; `Merge` for a pull request that is ready, and `Open PR` for one with conflicts, failed checks or requested changes, both on the pull request's page, where the [merge card](pull-requests-and-ci.md#merge-card) asks; `Open task` for the rest.
- A click on a row opens the task, the to-do on its list, or the sheet of a backlog task that has not started; the context menu is the task's.
- A [case from a bot](#bot-matters) that asks the person stands first in `Needs you`: the title, what is asked, and `Show`, which brings its card into view. In the coordinator of all projects' chat it stands in the project it is about.
- Due to-dos count as waiting in the strip and on the phone. They come from the lists of this project while the Todo module is on.
- With no tasks at all the list says `No tasks yet`.

<a id="propose-tasks"></a>
## Several tasks on one card

`propose_tasks {project?, title, tasks, list?}` shows a split of the work on one card (`tasks`), up to 12 tasks, and waits for the person as `create_task` does. `project` is needed in the chat of all projects only.

- The card asks `Which tasks to create?`, with what the split is for and the project. A row has a check mark, the title and when it starts (`Starts now`, `After «{title}»`, `Waits in the backlog`) with the agent's note. The whole row switches the check mark; the prompt is its tooltip. A task the agent marked optional is unchecked at first.
- `Create N tasks` creates the checked ones, one after another, each as a [task from a chat](settings-modules-and-onboarding.md#brigadir-chat-tools): its own worktree, the agent of the Slack and chat tasks. `Decline` creates none. In the notification center the proposal is started with the first choice.
- `after` names an earlier task of the list or an open task of the project. When the earlier task is unchecked, what that one waited for takes its place; when it could not be created, the task stays in the backlog.
- Then the card is titled with the split, and a row opens its task or says `Not created` or `Could not create`. The agent hears which are which.

<a id="propose-list"></a>
### A to-do list on the card

When the split is of a [to-do list](todo-and-slack-inbox.md#todo-take), `list` is its id and each task names its `todos`. A to-do is in one task at most; one that is done, not on the list or already in an open task is refused.

- The card names the list and how many of its open to-dos are in the tasks (`Release 2.0 · 6 of 8 to-dos`). A task made of several to-dos lists them under its title; `Left for you` names the open to-dos in no task, whatever the agent said about them.
- **`…` on a to-do** changes the split before it is created: `As a separate task` (its own agent and its own PR), `Move to a task` with the other tasks, `Leave it to me`. The menu is headed by the to-do and says where it is now. A to-do left for the person can be given to a task the same way. A task with no to-dos left is unchecked. Nothing is sent to the agent until `Create N tasks`.
- An unchecked task leaves its to-dos without a task.
- The created task's prompt ends with its to-dos, their descriptions and ids, as the card had them at that moment; this wins over what the agent's own text says about the list.
- The agent's rules: read the list with `todo_lists`; small to-dos about the same thing go in one task, independent ones apart; when two change the same files, the second starts after the first; what only the person can do is left out.

<a id="task-order"></a>
## Order of tasks

A backlog task can start by itself once another task of its project is completed, by the person or by [the merge of its pull request](tasks.md#merge-completes). `task.after` holds the first task's id and title.

- The coordinator sets it with `task_after {task, after?, reason}` when the person asks for an order or agrees to one, or with `after` of a proposed task. Without `after` the task no longer waits and stays in the backlog. Only a backlog task can wait; a circle, a completed task and a task of another project are refused.
- The chat gets a row (`order`): `«B» starts after «A»`, the reason, `Undo` and `Open task`. `Undo` puts back what the task waited for before, while the order is still the one on the card.
- The task's line in the lists is `After «{title}»`. The person starts it at any time as any backlog task, or chooses `Do not wait for another task` in its menu.
- `TaskOrder` (`main/task-order.ts`) looks when a task is completed, when an order changes and when the app starts. The start goes through the [launch queue](tasks.md#launch-queue). When the first task is gone or archived without being completed, only the wait ends.

<a id="goals"></a>
## Goals

A goal is several tasks of one project under one name and, if the person wants, a due date: «Release 2.0», by Monday. It belongs to the project, so every chat, the window and the phone show the same one.

- **Setting it.** The coordinator sets and changes it with `goal_set {goal?, title?, due?, add?, remove?, close?}` when the person names a goal, a release or a deadline for several tasks, and adds the tasks created for it later. The coordinator of all projects takes the project from the tasks; a goal never holds tasks of two projects. While a project with two open tasks or more has no goal, `Set a goal` under the list of `Now` asks the coordinator for one. A project has 5 open goals at most, a goal 40 tasks.
- **In the chat** each change is a row (`goal`): `Goal «{title}»`, how many tasks and the date, with `Undo`, which puts the goal back as it was.
- **The card** stands over the sections of [Now](#coordinator-now): the title, `by {date}` (red after that day), how many of its tasks are completed and the bar. Then its tasks, the open ones first, each with its state and what happens now; five, then `And {n} more`. A click opens the task.
- **`Held back by`** names one open task: one that waits for the person, with the words and the buttons of its row in `Needs you`; otherwise the one that other tasks of the goal [start after](#task-order). With several, the one that more tasks start after. When nothing waits, there is no such line.
- **Progress** comes from the tasks: a completed one counts, also after it is archived or deleted. An open task that is deleted leaves the goal.
- **The end.** When every task is completed the card says `Goal reached`, with `Close`. `Remove goal` in the window takes any goal away, with `Undo`; the tasks stay as they are.
- **The task's menu** has `Goal` with the goals of its project: a tick puts the task in or takes it out.
- `Goals` (`main/goals.ts`) keeps them in `~/.brigadir/goals.json`, with the last 20 closed ones for `Undo`.

<a id="shared-files"></a>
## Tasks that change the same files

- Two open tasks of a project that changed the same file, each in its own copy of the repo, stand in [Now](#coordinator-now) as a pair with the files' names (all paths in the tooltip). `Which goes first?` asks the coordinator about them.
- The files are the difference between each task's first and last [snapshot](diff-and-review.md#snapshot-engine), for the 20 open tasks changed last. Crew workers are not compared, and neither are tasks in one folder: the [lock](tasks.md#locks) speaks of those.
- It is read when the view opens, after the tasks change, and for each message to the coordinator.

<a id="decided-itself"></a>
## Decided without you

Today's decisions the person was not asked about, the newest first, five and then `Show all`, in `Now` and under the overview of all projects, where each names its project.

- What [autonomy decided](autonomy.md#decisions) in the tasks, in the words of its [row](autonomy.md#rows). A click opens the task: it is changed there.
- Orders the coordinators set, with [`Undo`](#task-order).
- [Cases from bots](#bot-matters) the coordinator settled without asking: what it did, the bot and the time. A click opens the task, or the card.

<a id="all-projects"></a>
## All projects

`AllCoordinator.tsx`, the `Coordinator` segment of `All projects`: an overview, 860 px at most, and one more permanent chat, `coordinator-all-projects`.

- **The headline** says the main point and a sentence under it adds to it. `Updated {time}` stands over them while the words are the agent's.
- **A row per project** on one card, waiting projects first, on `--card-wait`: the project's icon and name, how many tasks wait, are in progress and were completed today, and the main point. A project where nothing waits, runs or was completed today has no row. A click on the row opens the project's coordinator.
- **`Due to-dos`** stand over the projects: those of every list, also without a project, with the project's name. While no project waits, the window's own headline counts them: `2 to-dos wait for you`.
- **`From bots`** stands over the projects too: the [cases](#bot-matters) of every coordinator that ask the person, with the project's name and `Show`. The window's own headline counts them while no project waits.
- **Buttons of a row**: for the first two tasks that wait, `Answer` or `View plan`, which open the project's coordinator at that card, `Merge #N` or `Open PR #N` with the pull request's page, and `Open task` for the rest. A row where nothing waits has `Open project`.
- **The words** are written by the [Helper agent](agents-and-providers.md#helper-agent) in the interface language from facts the window already has: titles, states, what a task waits for, the pull request's stage. They are asked for only while the overview is open and the facts changed: three seconds after the last change and once a minute at most, never by a timer. The last text is kept, so equal facts never ask again.
- Words that no longer fit the facts are not shown. Until new ones come, and when the agent is off, out of quota or gives nothing usable, the window says it itself: how many projects wait, and the titles of the tasks.
- **The chat** is collapsed under the overview: the last exchange in one line with `Whole conversation`, and the composer, `Ask about any project or assign work`. A sent message or the button opens it on the right, 400 px, with `Conversation` and `Esc` in its header; in a window up to 1050 px wide it takes the overview's place. Its agent gets the tasks of every project, and `@` lists projects, pull requests and tasks. It has no decision cards: they stand with their projects.

<a id="while-away"></a>
## While you were away

A card with what changed since the person last looked at this coordinator: tasks that began to wait first, then the completed ones, five at most and `And {n} more`. A click on a row opens the task.

- It is shown after an hour or more away, at the end of a project's chat and under the headline of `All projects`, where each row names its project.
- A look is the view opening or the window coming back to the front, and leaving either. What was seen last is kept per coordinator in `~/.brigadir/coordinator.json`, with the text of the overview. Tasks completed up to a week ago count, so the night does not hide them.
- The card is made from the states of the tasks, without an agent. It stays for an hour, also after a visit to one of its tasks.

<a id="coordinator-phone"></a>
## On the phone

The same coordinators on the [phone](remote-access-and-mobile.md#phone): one chat, the same cards and the same lists, whichever device they are read on.

- **A project** opens on three segments, `Coordinator | Tasks N | PR N`. The coordinator has the chat with its tiles until the first message, and the field; the header keeps `New task`. The address is `#/p/<project>/coordinator`.
- **`Now`** is a card over the chat: how many tasks wait and are in progress. A tap unfolds [the list](#coordinator-now) in the chat's place, and the field stays. `Allow` and `Deny` answer a permission on the row, except while the machine is away. `Answer` and `View plan` fold it and bring the card into view, `Merge` and `Open PR` open the task's pull request, `Show all` switches to `Tasks`. A reached goal has `Close`; removing one is for the window.
- **Home** has two segments, `Coordinator | Tasks`. The coordinator is the [overview of all projects](#all-projects): the headline, [what changed](#while-away), the due to-dos, a card per project with the number that waits, and the decisions made without the person. A tap on a card opens the project's coordinator. A message from the field at the foot, or `Whole conversation`, opens the chat as a screen of its own, `#/coordinator`. Every field of a coordinator has the [paperclip](remote-access-and-mobile.md#phone-bot-context); a project's coordinator takes tasks and pull requests of its project.
- Home and each project open on the segment chosen last on this phone, `Tasks` at first.
- **Cards.** A question and a plan are answered in place, and the answer goes to the task's agent. A split of the work is chosen, [changed](#propose-list) and created, and an order and a goal have `Undo`. A tap on an answered decision opens its task.
- A coordinator's chat opened from the bots' requests or a notification leads to these screens.
- The overview's words are written in the machine's language. A look on the phone counts as a look for [While you were away](#while-away); the app coming back to the screen is one.

<a id="non-goals"></a>
## Non-goals

- Writing code or merging by the coordinator.
- A setting of its own for what it may decide: [autonomy](autonomy.md) says that.
- Updates by a timer.
