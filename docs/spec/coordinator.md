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

A [Brigadir chat](settings-modules-and-onboarding.md#brigadir-chat) bound to the project ([project chat](settings-modules-and-onboarding.md#project-chat)), with the same log, cards and composer, and these differences:

- **One per project, permanent.** Its id is `coordinator-<project id>` (a hash of the id when it does not fit a chat id), in `~/.brigadir/assistant/chats/` like any other. It is made the first time the view opens. It is not in the list of Brigadir's chats, and it is not renamed, archived or deleted.
- **No message yet**: the helmet, `Coordinator of {project}`, what it does in two sentences, and four example tiles in a 2 × 2 grid: `What is happening now?`, `What should come first?`, `Split the work into tasks`, `What do you decide yourself?`. `Split the work into tasks` puts its text in the composer, to be finished with the goal; the others are sent at once. [Decision cards](#coordinator-decisions) that already wait stand under the tiles.
- The composer's placeholder is `Assign work, ask, change the order`. `@` lists this project's tasks; it has no projects and no bots, because a [joint chat](bots.md#joint-chats) would take the permanent chat over.
- While Brigadir is paused, the composer is the `Bot paused` card, as in its other chats.

<a id="coordinator-agent"></a>
## The agent

The [Brigadir chat agent](settings-modules-and-onboarding.md#brigadir-chat-session) with its tools and its read-only rights, in the project's main tree, without the folders of other projects.

- Its prompt says that it coordinates this project: it breaks work into tasks (`create_task`), writes to the agents of tasks (`send_to_task`), asks them (`ask_task`), and says what to do first and why. It never writes code and never merges; merging is the person's. It answers with the outcome first and names tasks by their titles.
- It gets the project's tasks only, refreshed with each message.
- A session that starts anew (after a restart that could not resume, or another agent in Customize per action) gets the end of the conversation: the last 20 messages and answered decisions, 8 000 characters at most.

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

<a id="coordinator-now"></a>
## Now

What the project is doing, from the task model and the pull request list the window already has; it reads nothing itself. Sections, in this order; an empty one is not shown:

| Section | Tasks | A row |
| --- | --- | --- |
| `Needs you` | wait for the person: an open request, a worker of the crew that waits, or a [pull request that waits](sidebar.md#pr-line) | on `--card-wait`: state, title, what it waits for, and a button |
| `In progress` | the rest of the sidebar's `In progress` and `In review` | state, title, what happens now, and the five [stages](projects-and-board.md#route-stages) as bars |
| `Next` | the backlog, five at most, then `Show all`, which opens the route | title |
| `Completed today` | completed since midnight | title and the pull request's number |

- The button of a waiting row is `Answer` or `View plan` while the task's decision card waits in the chat, and brings the card into view; `Merge…` for a pull request that is ready, and `Open PR` for one with conflicts, failed checks or requested changes, both on the pull request's page, where the [merge card](pull-requests-and-ci.md#merge-card) asks; `Open task` for the rest.
- A click on a row opens the task, or the sheet of a backlog task that has not started; the context menu is the task's.
- With no tasks at all the list says `No tasks yet`.

<a id="all-projects"></a>
## All projects

`AllCoordinator.tsx`, the `Coordinator` segment of `All projects`: an overview, 860 px at most, and one more permanent chat, `coordinator-all-projects`.

- **The headline** says the main point and a sentence under it adds to it. `Updated {time}` stands over them while the words are the agent's.
- **A row per project** on one card, waiting projects first, on `--card-wait`: the project's icon and name, how many tasks wait, are in progress and were completed today, and the main point. A project where nothing waits, runs or was completed today has no row. A click on the row opens the project's coordinator.
- **Buttons of a row**: for the first two tasks that wait, `Answer` or `View plan`, which open the project's coordinator at that card, `Merge #N…` or `Open PR #N` with the pull request's page, and `Open task` for the rest. A row where nothing waits has `Open project`.
- **The words** are written by the [Helper agent](agents-and-providers.md#helper-agent) in the interface language from facts the window already has: titles, states, what a task waits for, the pull request's stage. They are asked for only while the overview is open and the facts changed: three seconds after the last change and once a minute at most, never by a timer. The last text is kept, so equal facts never ask again.
- Words that no longer fit the facts are not shown. Until new ones come, and when the agent is off, out of quota or gives nothing usable, the window says it itself: how many projects wait, and the titles of the tasks.
- **The chat** is collapsed under the overview: the last exchange in one line with `Whole conversation`, and the composer, `Ask about any project or assign work`. A sent message or the button opens it on the right, 400 px, with `Conversation` and `Esc` in its header; in a window up to 1050 px wide it takes the overview's place. Its agent gets the tasks of every project, and `@` lists tasks and projects. It has no decision cards: they stand with their projects.

<a id="while-away"></a>
## While you were away

A card with what changed since the person last looked at this coordinator: tasks that began to wait first, then the completed ones, five at most and `And {n} more`. A click on a row opens the task.

- It is shown after an hour or more away, at the end of a project's chat and under the headline of `All projects`, where each row names its project.
- A look is the view opening or the window coming back to the front, and leaving either. What was seen last is kept per coordinator in `~/.brigadir/coordinator.json`, with the text of the overview. Tasks completed up to a week ago count, so the night does not hide them.
- The card is made from the states of the tasks, without an agent. It stays for an hour, also after a visit to one of its tasks.

<a id="later"></a>
## Later

- A task that starts after another one, a warning when two tasks change the same files, and a list of what the coordinator decided itself, with `Undo`.
- Several tasks proposed on one card.
- The coordinator on the phone.

<a id="non-goals"></a>
## Non-goals

- Writing code or merging by the coordinator.
- A setting of its own for what it may decide: [autonomy](autonomy.md) says that.
- Updates by a timer.
