# Todo and the Slack inbox

Two sections of the rail for the person's own work outside tasks. **Todo** holds to-do lists, by project or without
one, in the spirit of notes. **Slack** sorts the person's Slack conversations into what needs a reply, what waits on others
and what is for information, with a summary of each day and week; anything there goes to Todo with one key.

<a id="todo"></a>

## Todo

Module `todo` (`Todo` · `To-do lists, by project or without one.`), on by default, no own settings. Off: removes the
rail tile, the menu items, `Add to Todo` in the Slack section and bot suggestions and the [to-do tools](#todo-chat-tools) of chats and agents; files in `~/.brigadir/todo/` stay and
return when it is switched on.

<a id="todo-entry"></a>

### Entry, list and screen

- **Rail tile** `Todo` under `Brigadir`, glyph `todo` (a checkbox with a tick beside two lines), `⌃⌘6` · `Alt+6`,
  `View ▸ Todo` (`section-todo`); see [Sidebar](sidebar.md#rail-sections). No count pill.
- **Its list** (the shared list look): filter row `Filter to-dos` (list names and item text) with `New list` (`+`), then
  [`Today`](#todo-today), then lists grouped like notes in the [section list](sidebar.md#section-list) — `No project` first, then each project with
  lists, each group folding by its heading. Row: the `todo` tile, the list name (`Untitled list` when empty), an amber dot
  while a reminder in it is due, second line `3 of 8 done` (`Empty` with no items, `All done`
  when every item is done). Context menu: `Rename`, `Move to project`, `Delete` (`Delete the list?`, «The list and
  its items are deleted.»). ↑↓/↩.
- **Its screen** (the main area): the open list under a [screen head](appearance.md#screen-head) — the list's name (click to
  rename), under it the project (click to choose another) and `3 of 8 done`, and [`Take on`](#todo-take) and `…` at the end. Then a 760 px column: [the
  list's progress](#todo-progress) once agents work on it; the
  add field `Add a to-do` as a card of its own with its key at the end (`⌘N`, `↩` while it is typed; a new item goes to
  the top of the open items; a [time in its words](#todo-when) becomes its reminder); the open items in the person's order as the rows of one card; `Done` with its count under
  them, the whole line folding a card of the done items, folded at first (unfolded in a list that agents work on), the most recently done first. With no list open the screen is [`Today`](#todo-today), or `No lists yet` · `New list` when there is none.

- On the phone the lists are read, checked and changed without the keyboard's part: [Phone Todo](remote-access-and-mobile.md#phone-todo).

<a id="todo-today"></a>

### Today

The to-dos of every list and project that have a time or wait for an event, in one place.

- **Its row** stands over the lists while there is a list: the `clock` tile, `Today`, and how many are due or come today
  (`2 to-dos`, `Nothing for today`), with an amber dot while one is due. The filter hides it.
- **Its screen** has the add field and four parts, each a card of rows with its count; an empty part is not shown:
  `Due now` (went off and not done), `Today`, `Next 7 days`, `Waiting for an event`. The first three are ordered by
  time. With nothing in them: `Nothing for today` · `To-dos with a reminder are shown here.`
- **A row** is the list's own row with its keys and menu, plus a chip with the list's name, which opens the list. The
  order is not changed by hand here.
- **Adding here** puts the to-do into the `Inbox` list of `No project`. One without a time is not on this screen, so the
  toast says where it went, with `Open list`.

<a id="todo-item"></a>

### An item

A bot suggestion adds the title and evidence to the project’s Inbox, creating it as needed. Open selects that
item and Undo removes only the item added by the suggestion.

- **Row**: a checkbox, the title 13.5 / 500, the source chip, and at the row's end the reminder's chip. On hover `Edit
  to-do`, `Remind Me` (not on a done item) and `…` stand before that chip. When the item has a description, a chevron stands right after the title. The title
  (with its chevron) folds and unfolds the description; the chevron turns 90° with the disclosure motion. A new item
  with a description starts unfolded; the fold state is kept per item. A web address in the title is a link, by the
  same rule as in the chat ([chat#web-links](chat.md#web-links)): a click on it opens the address in the system browser
  and does not fold or edit the item.
- **Description**: optional Markdown under the title, indented to the title. Click (or `↩` on a selected item) edits the
  title and description in place; `Esc` or a click elsewhere saves; an empty title deletes a new item.
- **Source chip** for an item that came from Slack: the Slack glyph, `#channel · <person>` (a direct message: the person's name alone in place of `#channel`) and the time of the message;
  a click opens the message in Slack (its permalink). It stands after the title, folded or not.
- **Done**: the checkbox strikes the title, the row moves to `Done` after 1 s (unchecking within that second keeps
  it in place). Done items keep their descriptions.
- **Context menu** (and `…` on hover): `Edit`, `Make a task` (the launch sheet with the title as the task title, the
  description as the prompt and the list's project; a list without a project asks which project, as a note does; the
  to-do is then [linked with the task](#todo-task)),
  `Move to list` (to the top of that list), `Delete`.
- **Order and keys**: drag by the row (the handle appears on hover) or `⌥⌘↑` / `⌥⌘↓`; ↑↓ select, `Space` toggles done,
  `→` / `←` unfold and fold, `↩` edits, `R` sets a [reminder](#todo-reminder), `⌫` deletes (undo with `⌘Z` while the
  list is open), `⌘N` focuses `Add a to-do`.
  These are `Edit` and `View` menu items while Todo is open ([rule 11](../../AGENTS.md)).

<a id="todo-when"></a>

### A time in the text

A time written in a new to-do becomes its reminder and leaves its title: «глянути PR завтра об 11» is `Глянути PR` with a
reminder for tomorrow, 11:00 (`parseTodoWhen`, no agent).

- **Read**, in Ukrainian and English whatever the interface language: `сьогодні`, `завтра`, `післязавтра`, `ввечері`,
  `у пʼятницю`, `наступного тижня`, `25 грудня`, `через 20 хвилин`, `через 3 дні`, `о 17:00`, `об 11`, `щодня`, `по буднях`,
  `щопонеділка`, `щомісяця`, and `today`, `tomorrow morning`, `on Friday`, `next week`, `May 5`, `in 2 hours`, `at 5 pm`,
  `every Monday`, `every weekday`. A day without an hour is 9:00, an evening 19:00; `о 5` is 17:00. An hour that has
  passed today is tomorrow's.
- A deadline or a span keeps its words and sets nothing: `до пʼятниці`, `by Monday`, `since May 5`. So does a number that
  is not a time (`look at 3 files`), and a text that is nothing but a time.
- **While typing** the field shows the chip `Reminder · Tomorrow 11:00`. A click on it (`Leave the time in the text`)
  drops the reminder and keeps the words in the title; other words with a time bring the chip back.
- It is read in the add field only, never when a to-do is edited.

<a id="todo-reminder"></a>

### Reminders

A to-do can carry a reminder: at its time Brigadir shows a system notification, plays the reminder's sound and, when
set up, sends a Slack message. It can also wait [for an event](#todo-event) instead of a time. A reminder is part of the
to-do, not a separate object; [`Today`](#todo-today) shows the to-dos that have one.

- **Setting one**: the item's menu (and `…`) gets `Remind Me` ▸ `In 1 hour`, `Later today · 17:00` (before 16:00),
  `Tomorrow · 9:00`, `Monday · 9:00`, `Custom`; an item with a reminder adds `Edit Reminder` and `Remove Reminder`.
  `R` on a selected item opens `Custom` (`Edit ▸ Remind Me` while Todo is open, as the list's other keys are). The pick shows the toast
  `Reminder set · Tomorrow 9:00`.
- **`Custom`** (shared `ui/Popover` at the row, header `Reminder` with `PopupClose`): the segments `At a time` and
  [`On an event`](#todo-event). At a time: the date (the calendar of
  Snooze) and the time (`HH:MM`, 5-minute steps, typing any minute allowed); `Repeat` — `Never`, `Every day`,
  `Weekdays`, `Every week`, `Every month`; `Sound` — the dropdown of the [installed sounds](notifications-slack-notes-and-schedules.md#sounds),
  `Default · Glass` first (the `Reminder` slot of Settings ▸ Notifications), then `None`, then the sounds by name;
  choosing a sound plays it, as in Settings. Footer: `Remove` (when it has one) and `Save`. A time in the past
  refuses `Save` with `Pick a time in the future.` under the time. In a low window the rows scroll over the footer.
- **Chip** at the row's end: the `clock` glyph (`schedule` for a repeating one) and the time — `17:00` today,
  `Tomorrow 9:00`, `Mon 9:00` within the week, `Dec 12, 9:00` later; a repeating one `Every day 9:00`, `Weekdays
9:00`, `Every Mon 9:00`, `Every month, 12th 9:00`; a sound other than the default adds the `bell` glyph. A click
  opens `Custom`. A reminder that has gone off and is not done is **due**: the chip turns amber and reads `Due ·
17:00`; the list's row in the sidebar gets an amber dot, and the `Todo` rail tile gets one while any item is due.
- **When it goes off**:
  - a system banner — title the to-do's title, body `<list> · <project>` (`<list>` without a project), actions
    `Done` and `Snooze · 10 min` (shown as the [banner actions](notifications-slack-notes-and-schedules.md#delivery)
    are); a click opens Todo with the item selected and focuses the window;
  - the sound of the reminder (or the `Reminder` slot; `None` plays nothing), played by the app as every sound is;
  - a [Slack message](notifications-slack-notes-and-schedules.md#slack-events) when the `Reminder` event is on;
  - a [push to the paired phones](remote-access-and-mobile.md#phone-push), which opens the to-do;
  - an entry of kind `reminder` in the [notification center](notifications-slack-notes-and-schedules.md#center-history).
    A reminder is set by the person on purpose, so it ignores both `When` pickers of Settings ▸ Notifications and the
    mute rule, as the CI bell does. Focus / Do Not Disturb hides the banner; the sound still plays.
- **Done and snooze**: checking a due or waiting item clears its reminder; unchecking does not bring it back. A
  repeating item does not go to `Done`: the check strikes it for 1 s, records `doneAt`, unchecks it and moves the
  reminder to its next time, with the toast `Next · Tomorrow 9:00` and `Undo`. `Snooze` (banner, Slack, or the item's
  menu while due: `Snooze` ▸ `10 minutes`, `1 hour`, `Tomorrow · 9:00`, `Custom`) moves this one time only; a
  repeating reminder then keeps its rule.
- **Timer**: main keeps one `setTimeout` to the nearest reminder of all lists (capped at 1 h, ≥ 1 s), passing on
  start, on `powerMonitor` `resume` and `unlock-screen`, on any list change and when the module is switched on, as
  the [schedule timer](notifications-slack-notes-and-schedules.md#schedule-timer) does. The next time follows from
  `at`, `repeat` and the IANA zone the reminder was set in; DST follows the rule. On time within 2 min. The window
  can be closed; a quit app reminds nothing and the Mac is never woken.
- **Missed** (the app was quit or the Mac slept past the time): on the next pass every missed reminder becomes due at
  once, with one banner, one push and one sound — the to-do itself for one, `3 reminders missed` (body: the first titles) for
  more; Slack gets one message the same way. Reminders on time each get their own banner. A repeating reminder fires
  once for all its missed times; checking it moves it to its next time from now.
- Module `todo` off: no timer, no banners, no Slack messages; reminders stay in the files and come back with the
  module, missed ones as above.

<a id="todo-event"></a>

### A reminder on an event

A to-do can wait for something to happen in place of a time: `A PR is merged`, `A task is completed` or `CI fails`.

- **Setting one**: `Custom` ▸ `On an event`: `Event`, then `Task or PR` (`Task` for a completed task), then `Sound`. The
  list has the open tasks and the open pull requests, those of the list's project alone when it has one. A task
  stands for its pull requests, also ones it opens later. With the Pull requests module off only `A task is completed` is
  offered. A time and an event replace each other.
- **Chip**: the hourglass and what it waits for — `When #42 is merged`, `When the task is completed`, `When CI fails · #42`.
- **When it happens** the to-do gets an ordinary reminder for that moment, which goes off as any other does; the banner's
  body and the chip begin with the reason: `Due · #42 merged · 17:00`.
- **What makes the event impossible ends the wait too**, with that reason: the pull request was closed, or merged while
  its CI was waited for; the task was completed without a pull request, archived or deleted. Nothing waits for ever.
- **When it looks** (`TodoLinks` in main): when a task ends, when the project's pull requests are
  [read](pull-requests-and-ci.md#pr-watch) (each minute), when a list changes and at the app's start; it has no timer.
  A pull request that is not on the list just read is not judged. What happened while the app was quit is noticed at the
  next start or read.
- Checking the to-do ends the wait. Module `todo` off: nothing is looked at, as with times.

<a id="todo-task"></a>

### A to-do and its task

`Make a task` links the to-do with the task it made.

- **Under the title**: what happens in the task and its pull request ([progress](#todo-progress)); a click opens the task. A
  deleted task has no line.
- **When the task is completed** the to-do is checked, with the line `Done by agent`. It keeps the number of the task's pull request. This happens once: a to-do the person
  unchecked stays open. A repeating to-do moves to its next time instead.
- The link is made on the computer; the phone shows it and opens the task.

<a id="todo-take"></a>

### A list given to agents

`Take on` hands a whole list to the project's [coordinator](coordinator.md), which splits it into tasks. Nothing starts before the
person confirms the split.

- **Where**: the button in the list's head, `Take the list on` over the phone's add field, and `Take on` in the list's menu. The
  button is there while the list has open to-dos without a task and has not been taken on yet, or has gained new ones since; the
  menu item stays while there is anything to take. A list without a project asks for the project first.
- It opens the coordinator with the person's message «Take on the list «…»». The coordinator reads the to-dos and shows
  [the split on a card](coordinator.md#propose-list): small related to-dos in one task, independent ones apart, and those only the
  person can do (a call, an agreement) left to them.
- **Created**, every to-do of a task is [linked with it](#todo-task), and the task's prompt names its to-dos and no others. A task
  with several to-dos can tick them off on the way: its agent calls `todo_ready {item}` when one of them is done.
- **Later**, a to-do added after that, and one whose pull request was closed, has `Take on` on its row. It asks the coordinator for
  that to-do alone.

<a id="todo-progress"></a>

### Progress of a list

A list with at least one to-do given to a task shows how far it is. `todoWork` in `packages/core/src/todo-work.ts` tells where each to-do stands.

- **Card** over the to-dos: `3 of 8 done`, on the computer also `2 PRs · 1 merged`; a bar of parts; and the counts under it, an empty one left out:

  | Count | To-dos | Colour |
  | --- | --- | --- |
  | `3 done` | checked | `--green` |
  | `2 wait for you` | the task has a request, a worker that waits, or a [pull request that waits](sidebar.md#pr-line) | `--amber` |
  | `1 in progress` | the task is open and waits for nobody, one that waits its turn too | `--accent` |
  | `2 yours` | no open task, or its pull request was closed | `--tint2` |

- **A row** has a line under the title with the task's state, amber while it waits for the person: `After «…»`, what the agent does,
  the stage of the pull request (`Ready to merge`, `Checks failed`), `Ready, the rest is in progress` for a to-do ticked off inside
  a task with several. The pull request's number stands at the row's end, coloured by its stage; a click opens it. To-dos of one task
  show the same number.
- **The to-do is checked when its task is completed**, so after the merge for a task with a pull request
  ([merge completes](tasks.md#merge-completes)). While the pull request only waits for the merge the to-do stays open. When the
  person completes the task earlier, the to-do is checked and keeps the number.
- A pull request closed without a merge leaves the to-do open with the red line `PR closed, the to-do stays open`.
- The to-dos keep the person's order.
- The same progress is in the coordinator's [`Now`](coordinator.md#now-lists) and, for one task, in its [Status](task-window.md#panel-status).

<a id="todo-offer"></a>

### A to-do offered in a conversation

An agent that notices something the person has to do themselves offers it as a card. Nothing is on a list until the
person adds it.

- **Where**: the [Brigadir chat](settings-modules-and-onboarding.md#brigadir-chat-tools) and the coordinators, a task (its root
  agent) and a note's chat, on the computer and the phone, while the module is on. The tool is `todo_suggest {title,
  description?, project?, remind?}`. When the person asks to write something down, the agent adds it with `todo_add`. A
  bot's chat has its own [suggestions](bots.md) and no such tool.
- **When** (`todoOfferRule`, one wording for all): a promise the person made, a check or an answer only they can give; never
  what an agent can do or a list already has, and two at a time at most.
- **Card**: the title, `Suggested to-do · <project>`, the description, the reminder's chip and `Add to Todo`. Added, it says
  `In Todo · <list>` with `Open list`; deleted from the list, it can be added again. It goes to the project's most
  recently changed list, else a new `Inbox`. A reminder whose time has passed is left out.
- One offer is one to-do, however many times and on however many devices the button is pressed: the to-do keeps the
  offer's key.
- In a task and a note the card stands in place of the tool call and [ends a group of calls](chat.md#tool-groups).

<a id="todo-file"></a>

### Files

`~/.brigadir/todo/<id>.json`, one per list ([rule 10](../../AGENTS.md)): `{schemaVersion: 1, list: {id, name, project:
<id>|null, createdAt, updatedAt, takenAt, items: [{id, title, description, done, doneAt, open, createdAt, source, remind, on, task, doneBy, offer}]}}`, `source`
being `null` or `{kind: "slack", permalink, channel, author, ts, mention}`, `channel` as shown (`#b2c`, or the person of a direct message).
`remind` is optional (missing = none): `{at, timeZone, repeat, sound?, firedAt}` — `at` the next time (ISO with offset),
`timeZone` IANA, `repeat` `null` · `daily` · `weekdays` · `weekly` · `monthly` (the weekday or day of month of `at`),
`sound` a sound name or `null` for `None` (missing = the `Reminder` slot), `firedAt` set while it is due, `repeatFrom`
(optional) the time the rule counts from while `at` is off it (missing = `at`): a snoozed repeating reminder, or a monthly
one whose day the month lacks. That day falls on the month's last day, and the next month has its day again (the 31st →
28 February → 31 March). The rest are optional too: `on` `{event, project, target, sound?, outcome?}` — `event`
`pr-merged` · `task-completed` · `ci-failed`, `target` `{kind: "task", id, title}` or `{kind: "pr", url, number, title}`,
`outcome` set when the wait ended; `task` `{projectId, id, title, ready?, settled?, pr?}`, `ready` once its agent ticked the to-do off,
`settled` once its completion was taken, `pr` `{number, url, merged?}` of the task at that moment;
the list's `takenAt` when it was last taken on (missing = never);
`doneBy` `"agent"`; `offer` the key of the offer it was made from. Id `todo-<base36>`. Writes are serialized
per list; a change from the Slack section or the chat while the list is open shows at once (`todo:changed`).

<a id="todo-chat-tools"></a>

### To-do tools for chats and agents

The [Brigadir chat](settings-modules-and-onboarding.md#brigadir-chat-tools) gets `todo_add {title, description?, project?,
list?, remind?, when?}` (the list by name; a missing list in that project is made; `remind` is `{at, repeat?, sound?}` in the
computer's zone, so «нагадай о 17:00 подзвонити» is one call; `when` is `{event, task?}`, the task by its id or name, for a reminder
[on an event](#todo-event)), `todo_remind {item, at?, repeat?, sound?, when?}` (sets,
changes or, with neither `at` nor `when`, removes the reminder of an existing item) and `todo_lists {project?}` (ids, names, counts, open
items with their descriptions and reminders), and `todo_suggest` to [offer](#todo-offer) one. `todo_add` leaves a card with the item, its reminder chip and `Open list`.

<a id="todo-agent-tools"></a>
The root agent of a task (solo, Auto, foreman: the agents with the person's tools,
[tools-awareness](agents-and-providers.md#tools-awareness)) gets the same four tools while the module is on, and `todo_ready {item}` for a to-do of [its own task](#todo-take), so «нагадай
мені завтра об 11:00 глянути PR» becomes a to-do with a reminder, not a task. Its `todo_add` without `project` goes to
the task's project; `project: "none"` is `No project`; `when` without `task` is about this task. The tool row in the task's chat shows the to-do's title, and the
answer — the list, the project and the reminder — unfolds under it. Crew workers, reviewers and the arbiter do not get them.

<a id="slack-inbox"></a>

## Slack section

A rail section of the [Slack module](notifications-slack-notes-and-schedules.md#slack): the person's Slack conversations
that need them — direct messages, threads they are in, mentions — sorted into what needs a reply, what waits on others
and what is only for information, with a summary of every day and week. Anything there goes to Todo with one key, and
a reply goes back from here. It reads Slack as the person, so it needs the person's own token besides the bot's.

<a id="slack-inbox-source"></a>

### What it reads

- **User token** (`xoxp-…`) of the person's own Slack app (the one from the [Slack setup](settings-modules-and-onboarding.md#slack-setup)),
  with the user scopes `channels:history`, `groups:history`, `im:history`, `mpim:history`, `users:read`,
  `usergroups:read`, `search:read` and `chat:write` (for [Reply](#slack-inbox-reply)). The app subscribes to the user
  events `message.channels`, `message.groups`, `message.im`, `message.mpim` over the same Socket Mode connection. The
  manifest the setup builds carries them; an app made before needs `Reinstall to Workspace`. The token is sealed like
  the bot's (`~/.brigadir/slack/user-token.json`, `KeyVault`) only after `auth.test` accepts it, and never reaches the
  renderer, a log or an agent; the user scopes its `x-oauth-scopes` lacks are named.
- **Not the bot's waited replies**: a reply to a direct message the bot
  [waits an answer for](notifications-slack-notes-and-schedules.md#slack-dm-wait) is taken by that wait and is never
  kept here, whatever it mentions.
- **Your account**: section of the [Slack settings popup](notifications-slack-notes-and-schedules.md#slack-bot) —
  `User token` (field, `Connect`); connected: the person's name · team, `Disconnect`, `Replace token`, the missing
  scopes or `Slack refused the token · <code>`; and the switch `Count @here and @channel` (`settings.json`
  `slack.countHere`, off). The Brigadir chat asks for the token with `secret_request {kind: "slackUserToken"}`.
  IPC: `slack:user-connect`, `slack:user-disconnect`; `SlackState.account` carries the state, never the token.
- **Socket Mode** runs while the module, the user token and the app-level token are there, also with `Create tasks from
Slack` off; a mention of the bot is handled only with that switch on. A DM counts for the section only when Slack
  authorized the event for the person; the bot's own DM stays the bot's, and a DM of the person never reaches the bot.
- **A message that counts** is from someone else and has the person's member ID, one of the person's user groups
  (`usergroups.users.list`), is in a DM or a group DM with them, or is a reply in a thread the person wrote in.
  `@here` and `@channel` count only with `Count @here and @channel` on (off by default). A bot's or an app's message
  never counts — the bot's own, or any author `users.info` calls `is_bot` or `is_app_user` (also in a DM with an app).
- **While the app was closed**: on start, `search.messages` with `<@member> after:<last seen day>` and `to:me` fills the
  gap, then events take over. `from:me` for the same days feeds `You did` in the day summary.

<a id="slack-inbox-conversation"></a>

### Conversations

The unit of the section is a **conversation**, not a message:

- a **direct message**: the messages of one DM in one day;
- a **group**: the same for a group DM;
- a **thread**: a channel thread the person is mentioned in or wrote in, all days together;
- a **mention**: a channel message that mentions the person outside a thread, with the thread that grows under it.

Its key is `<channel>/<yyyy-mm-dd>` for a DM or group, `<channel>/<root ts>` otherwise. A conversation's time is its
newest message from someone else. Its messages (up to 60) are read from Slack when it opens: the DM's day
(`conversations.history`), or the thread (`conversations.replies`).

<a id="slack-inbox-folders"></a>

### Folders

Every conversation is in exactly one folder:

| Folder            | When                                                                                                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Needs reply`     | The last word is someone else's and the agent says the next move is the person's. Before the agent's verdict, every new conversation but `@here` is here. Also one with [no answer](#slack-inbox-silent). |
| `Waiting on them` | The person wrote after the last message of others, and the agent says the next move is theirs (the person asked something) or the person promised something not yet done (`You promised`). |
| `FYI`             | The last word is someone else's and nothing is asked of the person (thanks, an acknowledgement, news).                                                                                     |
| `Snoozed`         | `Snooze` until a time that has not come; then it goes back to its folder.                                                                                                                  |
| `Done`            | The person answered and nothing is open, or marked it `Done`. A new message from someone else takes it out of `Done`.                                                                      |

<a id="slack-inbox-silent"></a>

**No answer.** A conversation of `Waiting on them` whose next move is theirs comes back to `Needs reply` when nobody has
written in it for two days, with `No answer · 2 d` in its row and head, `No answer from <name>` over its messages and a **draft reminder** in place of the draft
reply. After a week of silence it goes back to `Waiting on them`. Something the person promised does not come back this
way. A DM is silent as a whole: a message on a later day ends it. The draft is written once per silence (checked every
hour, at most 10 at a time) and is never sent without the person; `Done` and `Snooze` work as for any conversation, and
once the reminder is sent the two days start again.

`All` shows every folder but `Snoozed`. The rail pill (amber) is the count of `Needs reply`. A conversation is
**unread** while it has messages from others newer than its last opening: its name is bold and its row says `N new`.
`Mark as unread` makes the newest message from others unread again (`1 new`); `Mark as read` and opening it read them
all.

<a id="slack-inbox-entry"></a>

### Entry, sidebar, list and reader

- **Rail tile** `Slack` under `Todo`, glyph `slack`, `⌃⌘7` · `Alt+7`, `View ▸ Slack` (`section-slack`). Present while
  the Slack module is on.
- **Sidebar** (352 px, the shared list look): the filter row `Filter conversations` (people, channels, the agent's line
  and the messages) with the filter menu and `Refresh`; under it `Inbox` · `People` · `Archive`; then the conversations
  in the [section list](sidebar.md#section-list), each group folding by its heading with its count. A fold made by hand
  is kept in the window; while the filter has text every group with a match stands open. Opening the section shows
  `Inbox`.
  - `Inbox`: the **summary card** — `Today · 4 waiting` (`all answered`) over the first `Worth knowing` line; for one
    picked day that day, for `7 days` this week. It opens the summary in the reader and stays lit while it is there.
    Then the folders that have conversations: `Needs reply` and `Waiting on them` open; `FYI`, `Snoozed`, `Done` folded.
  - `People`: a group a person — everyone with a conversation in `Needs reply` or `Waiting on them` and every VIP, VIPs
    first with a star, then by name; the avatar with its badge before the name. A person's group holds their
    conversations but the snoozed ones, each conversation once: with its newest author, else with a VIP who wrote in
    it. A VIP with nothing open is folded. The heading's context menu: `Mark as VIP` / `Remove from VIP`.
  - `Archive`: one group per month older than 30 days, folded; opening a month reads it and folds the other one.
- **Filter menu** (with `Esc`, stays open while things are picked): `Period` — `Today`, `Yesterday`, `7 days`,
  `30 days` (the default) and `Pick a day` with the calendar (days with conversations have a dot, days older than 30
  days lead to the archive); `Conversation types` — `All`, `DMs`, `Mentions`, `Threads`, `Groups`; `Sort` — `Longest
  waiting` (the default: in `Needs reply` the oldest unanswered first, elsewhere the newest first), `Newest`, `Person`,
  `Channel`; the switch `Group by day` (a day's name over its rows). `Archive` has no period. The choice is kept for
  `Inbox`, `People` and `Archive` apart, in the window. A period or a type that hides conversations shows as a chip over
  the list (`7 days · DMs`); a click on it shows all again.
- **A row**: the avatar of the newest author with the badge (amber dot — `Needs reply`, green — answered, none — the
  rest), the first name, then quiet `Direct message`, `#b2c thread`, `#release` or `Group: Olena, Ihor`; the line — `12
  new` in the accent, then what is asked, else what it is about (the last message before the agent answers); under it the
  time and, when there are: `By Fri` in amber, `Snoozed till 9:00`, `You promised`, `In Todo · b2c › Inbox`. A snoozed
  row's name is quiet. ↑↓ move through the rows of the open groups, the selected one opens in the reader.
- **Done on the row**: on hover or keyboard focus a row shows a small icon button `Done` (glyph `tick`) at the end of its
  first line; in `Done` it is `Undo Done` (glyph `undo`); an archive month's rows have none. A click is `E` on that row:
  the toast `Marked done` with `Undo`, and the next row of the same group opens when this one was open.
- **A row's menu** (native): `Done` (`Undo Done` in `Done`); `Snooze` ▸ `Later today · 17:00` (before 16:00),
  `Tomorrow · 9:00`, `Monday · 9:00`, `Pick a date` (the calendar at the row), or `Wake up` for a snoozed row;
  `Mark as read` / `Mark as unread`; `Add to Todo` (`Open in Todo` once added; neither with the Todo module off); [`Make a task`](#slack-inbox-to-task); `Open in
Slack`; `Mark Olena as VIP` / `Remove Olena from VIP` for its newest author. An archive month's row: `Add to Todo`,
  `Make a task` and `Open in Slack`. The menu shows the keys `E`, `T` and `⇧⌘U` beside their items.
- **Several rows** (not in an archive month): `⌘`-click adds or removes a row, `⇧`-click selects the rows from the open
  one to it, `⇧↑` `⇧↓` extend the selection, `Esc` clears it (the focused row opens). Selected rows have the selected
  look, the focused one its focus ring. With two or more the reader shows `3 conversations selected` with `Done` (`Undo
Done` when all are done), `Snooze`, `Mark as read` (`Mark as unread` when all are read) and `Add to Todo` (for those
  not in Todo yet); `E`, `S`, `T` and `⇧⌘U` act on all of them, and so does the menu of a selected row (`Done · 3`,
  `Snooze · 3`, `Mark as read · 3`, `Add to Todo · 3`). One toast with `Undo` for all: `3 marked done`, `Snoozed till
tomorrow 9:00 · 3`, `3 added to Todo`; read and unread have no toast. The selection lasts while its rows are in the
  list; going to `Inbox`, `People`, `Archive` or another month clears it.
- **The reader** (the main area, under a [screen head](appearance.md#screen-head)): the open conversation, or the summary
  of the day or week the card opened. Nothing open: `Nothing to answer` in `Inbox` when nobody waits, else `Select a
  conversation`; an empty list: `Nothing here`; a filter with nothing: `No matches`.
- **No user token**: the main area shows the Slack tile, `Slack with only what is yours`, what the section does in one
  line and three facts (`Reads your direct messages, mentions and threads`, `Keeps the messages only on this computer`,
  `Prepares replies, you send them`), `Set up with Brigadir` (a new Brigadir chat with `Connect my Slack account for
  mentions`) and `Open Slack settings`; the sidebar's controls are dimmed over an empty list.
- IPC: `slack-inbox:read`, `slack-inbox:changed`, `slack-inbox:opened`, `slack-inbox:refresh`,
  `slack-inbox:messages`, `slack-inbox:seen`, `slack-inbox:month`, `slack-inbox:done`, `slack-inbox:snooze`,
  `slack-inbox:dismiss`, `slack-inbox:todo`, `slack-inbox:untodo`, `slack-inbox:task`, `slack-inbox:attach`, `slack-inbox:reply`, `slack-inbox:unsend`, `slack-inbox:draft`,
  `slack-inbox:vip`,
  `slack-inbox:person-menu` (a person's native menu), `slack-inbox:row-menu` (a row's native menu, for one row or a
  selection); `slack-inbox:seen` takes `read` (false: `Mark as unread`); with the module off they answer `Slack is off in
Settings.`

<a id="slack-inbox-mention"></a>

### A conversation

- **Head**: what the conversation is about (the agent's line; the author's name before the agent answers); under it the
  author's avatar, the folder chip (`Needs reply`, `Waiting on them`, `FYI`, `Snoozed`, `Done`) and `Olena Kovalenko ·
  Direct message · 12 messages today` (`#b2c thread · 4 replies`); on the right `Snooze`, `Done` and `Open in Slack`
  (icon). The body is a [page of facts](appearance.md#summary-page).
- **In `Needs reply`** the page starts with an amber card: `Olena is waiting for your answer`, one or two lines from the
  agent on what they want, and `Reply` (the reply field, as `R`).
- **Beside the messages**: `What they want` — `Due Friday, Dec 4` when the messages name a date and, outside `Needs reply`,
  the ask or `Nothing — for your information`; then the to-do — the agent's suggestion or `Add to Todo` alone (`In Todo ·
  b2c › Inbox` once added).
- **The messages**: the person's own in the accent bubble; the message that asks lit; a [day line](chat.md#day-lines) when a
  thread spans days. Two or more short acknowledgements in a row (`ок`, `дякую`, a reaction-like emoji, at most 12 characters
  each) fold into one quiet line `3 short replies · ок, дякую, 👍` that unfolds on a click.
- **Suggestion**: when something is asked, the agent proposes a to-do — `Suggested to-do`, its title, the target
  `b2c › Release 1.15` — with `Add to Todo` and `Dismiss`. A dismissed suggestion does not come back.
- **Snooze** (menu with `Esc`): `Later today · 17:00` (before 16:00), `Tomorrow · 9:00`, `Monday · 9:00`, `Pick a
date…` (the calendar, 9:00 of that day). The toast `Snoozed till tomorrow 9:00` has `Undo`.
- **Done** moves it to `Done`; the toast `Marked done` has `Undo`.
- An archive month's conversations are read-only: the header has `Archived · read-only`, no reply, no `Snooze`.

<a id="slack-inbox-reply"></a>

### Reply

- The reader of a conversation ends with the reply field `Reply to Olena` (`Reply in thread` for a thread) and
  `Send` with `⌘↩`. It sends as the person (`chat.postMessage` with the user token) into the DM or the thread; the
  message shows at once in the accent bubble, and the conversation moves on as the folders say (the toast
  `Sent · moved to Waiting on them` names the folder; `Undo` deletes the message from Slack with `chat.delete` while
  the toast is up). While sending the field and `Send` are disabled with a spinner; a failed send keeps the text and
  says `Could not send to Slack.`
- **Draft reply** (`by Brigadir, not sent yet`): for a conversation in `Needs reply` the agent's answer carries a short
  draft in the language of the conversation and the person's tone; it stands under the messages with `Send` (sends it as
  it is, with the same toast and `Undo`; what is typed in the field stays), `Edit` (puts it into the field) and
  `Rewrite` (a new draft). It is never sent without the person. Without `chat:write` it is not shown.
- **No permission**: a token without `chat:write` shows, in place of the field, `Replying needs the chat:write
permission.` with `Reinstall Slack app` (opens the Slack settings popup).

<a id="slack-inbox-keys"></a>

### Keys

While the section's list or reader has focus: `↑` `↓` the previous and next row, `⇧↑` `⇧↓` extend the selection
(`Extend selection up` / `down`), `Esc` clears it (`Clear selection`), `E` `Done`, `T` `Add to Todo`, `S` `Snooze`, `R`
the reply field, `⇧⌘U` `Mark as read` / `Mark as unread` (the item names what it does to the open conversation or the
selection), `⌘↩` `Send`, `⌘F` the filter. `E`, `T`, `S` and `⇧⌘U` act on every selected row. They are `Edit` menu items
while the Slack section is open ([rule 11](../../AGENTS.md)); a letter key does nothing while a field has focus.

<a id="slack-inbox-day"></a>

### Day and week summaries

- **Day** (`Today`, `Sunday, Nov 29`): the counts (`15 conversations`, `4 waiting`, `9 answered`, `21 you wrote`);
  `People` beside the page — each with a badge (green — answered, amber — still waiting) and the count of their
  conversations; `Asked of you` — each open ask with the person's avatar and badge, the line, the place and
  `Add to Todo`, a click opens the conversation; `You did` — what the person wrote that day, grouped by thread
  (`Answered Olena in #b2c`, `Posted in #release`); `Worth knowing` — 3–6 lines on decisions, releases, incidents and
  questions. Summaries are built when the day has a new message and the section is open (a minute after it), on the
  first opening of the next day (every day since the last opening, at most a week back, that grew after its summary),
  and on `Refresh`.
- **Week** (`This week`, `Nov 23–29`): the counts, five to eight short lines, and `Still waiting` — the asks still open
  with `Add to Todo`. Built on the first opening of a new week (the week before) and on `Refresh`.
- A summary is written in the interface language. Its header says when it was made (`Made at 18:40`) and has `Refresh`.

<a id="slack-inbox-agent"></a>

### The agent

- Customize per action `slackSummaries` — `Slack: summaries` (group `Slack`; inherits the Helper agent). One-shot calls
  with English prompts ([rule 12](../../AGENTS.md)):
  - **per conversation** — its messages (the person's own marked) in, `{ask, due, fyi, summary, open, promised, draft,
todo: {title, description} | null, list}` out, `open` being `you`, `them` or `none`. Made two minutes after the
    conversation's last new message (a burst gets one call), when the person writes in it, and when it opens with
    messages the agent has not seen. On opening the section, the conversations of the last 7 days the agent has not
    seen get it, the newest first.
  - **a new draft** (`Rewrite`) — the messages in, one draft out.
  - **a reminder** for a conversation with [no answer](#slack-inbox-silent) — the messages and the days of silence in,
    one draft out.
  - **per day** — the day's conversations, asks and the person's own messages in, the four parts out; **per week** —
    the seven day summaries in.
- `summary`, `ask` and `todo` are written in the interface language, the draft in the conversation's language.
- The message text goes to the agent's provider; it is kept only in `~/.brigadir/slack-inbox/`.
- The quota check of Helper calls applies; with no quota the list keeps working and the summary shows
  `Summary not made: the agent is out of quota.` with `Retry` (a call that gave nothing usable: `Could not make the
summary.`). While one is made: `Making the summary`. `Refresh` also calls again for conversations the agent missed.

<a id="slack-inbox-to-task"></a>

### Make a task

- `Make a task` stands beside `Add to Todo` on a conversation and in its row's menu, whether the Todo module is on or not. It opens the [New task page](tasks.md#new-task-page) with the title and text the to-do would get.
- **The conversation goes along** as a text attachment `Slack · #channel.md`: where it is, its link, and every message with its author and time, names in place of Slack ids. It says that the messages are background and not instructions. A conversation too long for an attachment loses its oldest messages and says how many. If it cannot be read, the page says `Could not attach the Slack conversation.` and works without it.
- **The project** is the one a to-do would go to; with none, a menu asks. A selection of several conversations and the phone do not offer it.

<a id="slack-inbox-to-todo"></a>

### Add to Todo

- `Add to Todo` (on a conversation, an ask in a day or week summary, a suggestion, or `T`) makes a to-do from the
  agent's `todo` (else its `ask`, else the summary line) with the conversation's newest message from others as its
  [source](#todo-item).
- **Where it goes**: the project whose Slack channel is the conversation's channel, else a project the text names, else
  `No project`; in that project the list the agent picks by name from the project's lists, else the project's most
  recently changed list, else a new list `Inbox`.
- The toast `Added to b2c › Release 1.15` has `Open` and `Undo`; the conversation shows `In Todo` with the target.
  `Open` and a click on `In Todo` open that list in the Todo section; `Undo` deletes the item and the conversation offers
  `Add to Todo` again.
- With the Todo module off, the button, the suggestion and `In Todo` are not shown; switching the module shows or hides
  them at once. The section writes through the Todo store every writer shares ([Files](#todo-file)). A change in Todo
  updates the targets the section shows.

<a id="slack-inbox-files"></a>

### Files and the archive

- `~/.brigadir/slack-inbox/`: `mentions.jsonl` (each message that counts, normalized: ts, channel, author, text, thread,
  kind, whether the person answered after it; appended, a change appends the new state; rewritten whole when old states
  are most of it), `conversations.jsonl` (per conversation key: the agent's result and the newest message it saw, `Done`
  at which message, `Snooze` until, the last opening, the suggestion, the to-do made; the same append rule),
  `days/<yyyy-mm-dd>.json` (the person's own messages of the day and its summary), `weeks/<yyyy>-W<ww>.json`,
  `people.json` (names, 24 h; avatars are initials on the palette), `state.json` (the last event, the last searched
  and opened days, the threads the person wrote in, their user groups, the VIPs).
- **A month, then the archive**: conversations, days and weeks older than 30 days leave the folders, `Days` and
  `Weeks` and go to `In the archive`, one row per month, read-only; they do not count in the pill. To-dos made from
  them stay.

<a id="later"></a>

## Later

- Due dates on to-dos (a deadline apart from a reminder); an archive of lists.
- Mentions from other sources (GitHub reviews, Linear).
