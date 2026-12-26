# Notifications, Slack, notes and schedules

How Brigadir tells the person that something happened: system notifications and in-app sound, toasts and the five message classes, notice chips for ongoing states, and the notification center that keeps the history. The same file covers three optional modules built on top of that plumbing: Slack messages from the person's own CI bot, Markdown notes with their own agent chat, and scheduled tasks where every run is a new task.

<a id="system-notifications"></a>

## System notifications and sound

Two independent axes, each with its own «When» picker: OS notifications and in-app sound. Both are delivered from main as a live feed on `Sessions.publish`; the renderer never decides what to notify.

<a id="notification-settings"></a>

### Settings ▸ Notifications

The Settings tab **Notifications** sits between Language and Agents. `settings.json` key `notifications`:

| Field                                                                        | Values                             | Default                             |
| ---------------------------------------------------------------------------- | ---------------------------------- | ----------------------------------- |
| `mode`                                                                       | `off` · `needs-you` · `turn-ended` | `needs-you`                         |
| `soundMode`                                                                  | `off` · `needs-you` · `turn-ended` | `needs-you`                         |
| `sounds.needsYou` / `sounds.turnEnded` / `sounds.failed` / `sounds.reminder` | a sound name or `null`             | `Ping` / `Tink` / `Basso` / `Glass` |
| `muteVisibleTask`                                                            | boolean                            | `true`                              |

- UI: section **Notifications** — `When` (`Never` · `When you are needed` · `When a turn ends`, each with a one-line description); section **Sound** — `When` with the same three bare labels, then four slots `Needs you`, `Turn ended`, `Error`, `Reminder` (the default of [to-do reminders](todo-and-slack-inbox.md#todo-reminder), shown only with the Todo module on), each with `None` first; switch `Mute the task being viewed`.
- Choosing a sound plays it at once; a failed preview shows `The sound could not be played.` under the section.
- `turn-ended` is the wider value: it also covers `needs-you`. "Turn ended" means the agent stopped talking and waits for a prompt; "needs you" means it is blocked on a permission, question, plan, proposal or a review's open findings.
- Old documents with `enabled`/`scope` are read as `mode` (`enabled: false` → `off`, else `scope`) without rewriting the file.

<a id="notice-kinds"></a>

### What notifies

`noticeKind()` maps only normalized semantic events; nothing is inferred from prose.

| Notice kind       | Source events                                                                                                                                                                                                                                                                                                                                                                                                                     | Shown when                                                                                             |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `needs-you`       | `permission.requested`, `question.requested`, `task.proposal.requested`, `crew.plan.requested` (only if still open after 750 ms), a worker question once the foreman ends its turn without answering or `crew.question.escalated`, `task-review.verified` with open or new findings and no `arbiter` ([Reviews](reviews.md#surfaces)), `autonomy.returned` of `codeDisputes` or `planDisputes` ([Autonomy](autonomy.md#disputes)) | `mode` ≠ `off`                                                                                         |
| `turn-ended`      | `turn.completed` (not `cancelled`); a finished background command when no new turn starts within 5 s                                                                                                                                                                                                                                                                                                                              | `mode` = `turn-ended`                                                                                  |
| `failed`          | `session.failed`, `background.changed` with `failed`                                                                                                                                                                                                                                                                                                                                                                              | `mode` ≠ `off`                                                                                         |
| `rate-limited`    | `rate-limit.changed` with `rejected`, on the transition into a block                                                                                                                                                                                                                                                                                                                                                              | `mode` ≠ `off`                                                                                         |
| `scope-violation` | `scope.violation` (a read-only repo changed)                                                                                                                                                                                                                                                                                                                                                                                      | `mode` ≠ `off`                                                                                         |
| `page`            | a page notification from the task's browser ([Browser](browser-and-simulator.md#notifications))                                                                                                                                                                                                                                                                                                                                   | `mode` ≠ `off`                                                                                         |
| `ready`           | `task.ready` — the agent's [Ready to look](smoke-run.md#ready-surfaces); not `needs-you`: no badge and no `Needs you` entry                                                                                                                                                                                                                                                                                                       | `mode` ≠ `off`; its sound is the `Turn ended` slot, only when the sound's `When` is `When a turn ends` |

- While a task is rate-limited, `failed` and `turn-ended` notices are suppressed.
- Never notified: progress, individual tool calls.
- **Mute rule** (`muteVisibleTask`): no sound and no banner when the app window is focused and this task is the one visible (renderer reports it via `notifications:visible`; focus comes from the `BrowserWindow`).
- The CI run bell notifies whatever `mode` is, including `Never` ([CI bell](pull-requests-and-ci.md#ci-bell)).
- A [to-do reminder](todo-and-slack-inbox.md#todo-reminder) notifies and sounds whatever `mode` and `soundMode` are, and the mute rule does not apply to it; its banner has `Done` and `Snooze · 10 min`, its sound is the reminder's own or the `Reminder` slot. A reminder that waited [for an event](todo-and-slack-inbox.md#todo-event) names what happened first in the body.
- When `decision.show` is true, `needs-you` and `turn-ended` also go as Web Push to paired phones ([Remote access](remote-access-and-mobile.md)).

<a id="delivery"></a>

### Delivery rules

- **No replay.** The first snapshot after attach seeds a per-task `seq` watermark; events are buffered (up to 2000) until then. Replaying a journal or reattaching never notifies. A host detach clears pending requests until the next seed.
- **Silent banners.** Notifications are always `silent`; sound is played by the app, so there is never a double signal.
- **Ids and grouping.** `groupId` = `<projectId>/<taskId>`; `id` = `<group>/needs-you/<requestId>` or `<group>/<kind>`. Repeats of one kind replace the earlier banner.
- **Auto-close.** `permission.resolved`, `question.resolved`, proposal/plan/crew-question resolution, `host.stopped` and a new `turn.started` close stale banners; the end of a rate limit closes the `rate-limited` one.
- **Actions.** `Allow` / `Deny` map only to the request's `allow_once` / `reject_once` options (never `allow_always`). Before answering, main checks the request is still pending and the option exists; otherwise it opens the task. On macOS the buttons appear only in the alert style of a properly signed build; a click on the banner always opens the task.
- **Window focus.** Only `Open` / a click on the banner shows and focuses the window; an arriving event never raises it.
- **After restart** a click on an old banner only activates the app.
- <a id="dock-badge"></a>**Dock badge** = number of tasks that wait for the person, across all projects, plus the counts connected machines ask this device to show. Updated only when the number changes. A task counts once, for either reason:
  - an open permission, question, proposal, plan or waiting worker question (seeded from snapshots);
  - a [PR that waits for the person](sidebar.md#pr-line): ready to merge, conflicts, failed checks or requested changes, while no turn runs. Only the person's live tasks count: not completed or archived ones, crew workers or quiet scheduled runs. Main takes the stages from the PR lists it reads ([PR watch](pull-requests-and-ci.md#pr-watch)), window or not; a repo whose read failed keeps its last PRs. With the Pull requests module off, or before the first read, no PR counts. A PR that only asks for the person's review and belongs to no task is in the `Pull requests` count, not here. The count makes no notice and no sound.
- No modal alerts outside the app; no sound by default in the `turn-ended` mode.

<a id="sounds"></a>

### Sounds

- Only sounds already installed; nothing is bundled and the list is never hardcoded. Settings store only a safe name (`isSoundName`: file stem, no path); main resolves the file.
- macOS: `.aiff` from `/System/Library/Sounds`, `/Library/Sounds`, `~/Library/Sounds` (later folders override earlier), played with `/usr/bin/afplay`.
- Linux: freedesktop sound theme (`.oga`, `.ogg`, `.wav`) from `/usr/share/sounds/freedesktop/stereo`, `/usr/local/share/sounds/freedesktop/stereo`, `$XDG_DATA_HOME/sounds`; the macOS default names alias to `message-new-instant`, `complete`, `dialog-warning`; player is the first of `pw-play`, `paplay`, `canberra-gtk-play -f` on `PATH`.
- Other platforms: no sounds.
- Sound never depends on notification permission. Do Not Disturb / Focus does not silence it (no public API for Focus state); the mute rule covers the common case.
- IPC: `sounds:read`, `sounds:preview`. The renderer never asks main to run a command — only names a sound from the catalog.

<a id="macos-permission"></a>

### macOS permission

- A native N-API addon on `UNUserNotificationCenter` exposes `status()` and `request()` → `granted` | `denied` | `not-determined` | `unknown`. `Provisional` counts as `granted`. A process without a bundle identifier and any non-macOS platform give `unknown`: then there is no state row and no warning.
- State is re-read on start, on app activation and on window focus (returning from System Settings) and broadcast as `notifications:permission`.
- **Request on first need**: the first notice that would show while `not-determined` calls `request()` first and shows only after `granted`. The only other request point is the `Allow` button in Settings (`notifications:request`). Nothing is asked on start or when the picker changes.
- Settings, when `When` ≠ `Never`: row `System permission` — `Allowed` with a check, or `Not requested yet` with `Allow`. When `denied`, the row is replaced by a warning in the card, `Brigadir notifications are off in system settings.`, with `Open System Settings` (`notifications:system-settings`, macOS only). Otherwise `Open System Settings` stands under the sections.
- App level: while `When` ≠ `Never` and the state is `denied`, one warning toast `Notifications are off in system settings` with `Open System Settings` (action on macOS only); it resolves itself when macOS allows them or `When` becomes `Never`.

<a id="sidebar-attention"></a>

### Sidebar attention flash

Independent of «When»: it is sidebar state, not a notification. Runs only on a live state transition of a mounted card — never on first render, reload or opening a project. Details of the sidebar are in [Sidebar](sidebar.md#state-icons).

| Transition                    | Animation                                                                                                                                                                                                               |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| to `done` (turn ended)        | one `--accent-soft` wave with an `--accent` ring over the card, 400 ms `ease` to transparent; the state glyph scales 0.95 → 1 with a fade (`--motion-enter-time`, `--motion-ease`); the unread dot follows 260 ms later |
| to `needs-you`                | fill `--tint` → `--amber-soft` in 400 ms; an amber ring expands from the glyph twice (900 ms ×2, 150 ms delay)                                                                                                          |
| collapsed project             | its `needs-you` counter pops when it grows                                                                                                                                                                              |
| worker rows in a foreman card | glyph and dot only, no wave                                                                                                                                                                                             |

`prefers-reduced-motion: reduce` changes the state without animation.

<a id="message-classes"></a>

## Message classes

Every message the app shows outside regular content belongs to one class; the class decides where it appears and how long it lives. New messages must pick a class.

| Class                        | What                                                                                                          | How it is shown                                                                    |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| **T** — transient failure    | A person's action or a background read failed (open a file, send, discard changes, read locks)                | [Toast](#toasts)                                                                   |
| **T\*** — failure in a modal | The same inside a dialog or sheet, where a toast is hidden                                                    | A line in the dialog where the person acts; cleared by the next attempt or closing |
| **S** — ongoing state        | Mixed changes in a repo, read-only repo changed, agent sign-in expired, subscription limit, unavailable repos | [Notice chip](#notice-chips) with popover; never a banner                          |
| **B** — instead of content   | Nothing to show: data not read, PR not loaded, empty list, agent not running                                  | Stays in place of the content, with `Retry` where a retry makes sense              |
| **F** — next to a field      | Validation of input (name, branch, path)                                                                      | Under the field until it is fixed                                                  |

Classified as B, not S: the sign-in card in the chat log, browser page errors, `Metro is not running` in the simulator, editor file-state rows, the merge panel with conflicts, `gh` state in the PR panel, corrupt data files, "notifications off" in Settings, unanswered foreman, relay summary problems. App-level states (notifications denied, GitHub CLI state, missing fonts) are toasts, because a chip lives only in a task window.

<a id="toasts"></a>

## Toasts (class T)

`renderer/ui/Toast.tsx`: `notify(kind, text, {action, bold, key, log})`, `toastError`, `toastWarning`, `showToast`, `resolveToast`, `dismissToast`.

| Aspect | Rule                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Place  | The top right corner of the window's content (`App` `<main>`, right of the sidebar), whatever the section and layout: 12 px from the right edge, 10 px under the bars at the top of that corner — the section's top bar (any `header` that starts at the top edge: task toolbar, board, notes, Slack, schedules, Brigadir) and, chained under it, bars marked `[data-toast-avoid]` (the panel's tabs, the document tab strips, the board's toolbar). Only bars under the toast's 420 px corner count. One host per window: the task window has no host of its own; a detached panel's window has its own under its strip; the remote cover's host is the only one while the cover is open. Zero layout pixels. |
| Look   | Height ≥ 44, padding `9 8 9 14`, radius 14, the popover glass `--pop` (blur 30, saturate 180 %; solid `--card` under «Reduce transparency») washed with the kind's colour (`--toast-wash`: 12 % light, 18 % dark) and an inner 1 px rim of it (`--toast-rim`: 32 % light, 40 % dark; 70 % under `prefers-contrast: more`), `--pop-shadow`; glyph 16, centred on the row; text 13/18, up to three lines, max width 420; file names bold (`bold`); `×N` a 20 px `--tint` pill, 11.5/600 `--fg2`; the action is accent text 12.5.                                                                                                                                                                                 |
| Kinds  | success (`check-pass`, `--green`), info (`--accent`), warning (`--amber`), error (`--red`): the colour of the glyph, the wash and the rim; glyphs `toast-success/info/warning/error`. Text is always `--fg`. A toast card without a kind (the archive's) keeps the plain glass. Success/info `role="status"`, warning/error `role="alert"`; one region labelled `Notifications`.                                                                                                                                                                                                                                                                                                                               |
| Close  | Shared `ui/PopupClose` (Esc) on every toast. Esc closes the focused toast and returns focus to where it was. A toast never takes focus.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Action | At most one (`Retry`, `Open`, …), shared `Button` size S, text `--accent-text` (lighter accent for contrast on dark). The toast leaves after its action runs.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Stack  | Store keeps the last 20; region shows the newest 3 (newest at the top, right-aligned); older ones under a pill `{n} more` below the stack (24 high, radius 12, sides 12, 12/500 `--fg2` on the glass), which expands to 5 and then reads `Show less` and folds back. Same `key` (default kind + text) → one toast with `×N` (accessible name via `timesCount`, four Ukrainian forms), timer restarted.                                                                                                                                                                                                                                                                                                         |
| Time   | success 4 s, info 6 s, warning 8 s, error 10 s. Paused while hovered or focused, while the window is unfocused or hidden, and under a modal (`dialog:modal`). No visible timer.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Motion | Enters from 12 px to the right with a fade and leaves the same way (`--motion-enter-time`, `--motion-ease`); the toasts below close the gap over `--motion-travel`. Transitions, not keyframes, so a toast that comes back while leaving continues from where it is. A leaving toast is inert at once. Reduced motion: a fade only.                                                                                                                                                                                                                                                                                                                                                                            |

Rules:

- Text names the action and the object (`Could not open {file}.`), never a generic "The request failed." and never raw `err.message`. Without a known path the text says "file", never a hash.
- There is no shared error line in the task window or under the diff tabs: each failure is its own toast.
- Background reads with auto-retry (locks, repos, preparation log, history) warn once per failure series and `resolveToast` the warning when the read succeeds again or the view that read it is gone.
- A modal dialog that needs a confirmation uses `ui/ConfirmDialog` (Esc in the header, red solid action, initial focus on `Cancel`), never a hand-made modal.
- A refusal by the person is not a failure: e.g. `add_folder` not applied shows `Did not add the folder` with the reason on a second line.
- Every toast is also written to the [notification center](#notification-center) unless `log: false` (a CI run that main records itself).

App-level toasts: notifications denied (above); GitHub (`ForgeToast`): `Install GitHub CLI (gh) to create pull requests.` / `Sign in with gh auth login to use GitHub.` / `GitHub status could not be read.` with `Retry`, resolved when the state is `ready` again — raised only by GitHub's own failures, never by a local git failure ([GitHub status](pull-requests-and-ci.md#github-status)); `Unavailable fonts: {fonts}. Using the system font.` once per set of missing fonts.

<a id="notice-chips"></a>

## Notice chips (class S)

`renderer/ui/NoticeChip.tsx` is the one component for every ongoing state. Props: `placement` (`composer` | `repo` | `shelf`), glyph, chip text, accessible name, popover title, `facts` (keys of "what is new"), footer lines for auto-open and click, popover body. Shared popover sections (intro, repo rows, counter) live in the same module.

- **Look.** Amber only (no other tone): height 24, radius 12 (S class of the control scale), sides 7 and 9, glyph 5 px from the text, 500 11.5, `--amber-soft`, hover `--amber-hover`, pressed `--amber-press`, text `--amber-text`. The popover runs edge to edge in the UI face: a 40 header (13/600) over a hairline, content 13/19 in `--fg` (10 14 12; a second paragraph `--fg2`), a repo's row 12.5 with its name 600 and the count 11.5 `--fg3`, paths mono 11.5/19 `--fg2` 12 px in (`new` a green `ui/Tag`), task rows 26 px 12.5 with a `--hover` fill, and a 40 footer under a hairline with its note 11.5/15 `--fg3`.
- **Place.** Right side of the composer's environment line under the island, as a separate button next to the environment button (the line's hover comes only from the environment button). In a CLI task (no composer) the chips stand on the right of the shelf above the terminal and the popover opens under them. States about a repo may also appear in the repo heading of the Changes panel. Several states → several chips in a row, each with its own popover.
- **Popover.** Portalled with fixed position (Changes rows clip, the composer island is a containing block). Header with `PopupClose` (Esc); Esc and a click outside close it; a popover opened by click returns focus to the chip. Long popovers scroll; long paths are truncated from the left.
- **Auto-open once per fact.** A `composer`/`shelf` chip whose fact key has not been shown opens its popover by itself without taking focus from the input; the footer then has `Got it` (`Button` M soft) and the auto note. Shown keys are kept in window memory until the app restarts (a restart reminds once more). `repo` chips never auto-open.
- **End.** When the state ends, chips and popover disappear.

| State                                                      | Chip (composer / repo heading)                                      | Fact key                                             | Popover                                                                                                                                                                                                                                          |
| ---------------------------------------------------------- | ------------------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Mixed changes (two tasks write one repo without isolation) | `{repo} · mixed changes`, `{N} repos · mixed changes` / `{N} tasks` | task + repo + sorted owner set                       | `Mixed changes`; intro "Tasks share one repo without isolation. Each diff includes all tasks’ changes."; per repo: name, task count, rows of tasks — the current one marked `this task`, others are buttons that open the task (whole-row hover) |
| Read-only repo changed (`scope.violation`)                 | `{repo} · changed`, `{N} repos · changed` / —                       | task + repo + sorted file list of the latest warning | per repo the paths (up to 6, then `+N`), files new since last time marked `new`                                                                                                                                                                  |
| Unavailable repos (`available: false`)                     | `{repo} · unavailable`, `{N} repos · unavailable` / `unavailable`   | task + sorted unavailable repos                      | explanation and the repo list                                                                                                                                                                                                                    |
| Subscription limit (`rateLimited`)                         | `Limit · {time}` (`—` when unknown) / —                             | task + reset time                                    | `Subscription limit reached.`, time to reset, queued messages resume after the reset                                                                                                                                                             |
| Agent sign-in expired (`failure: 'auth'`)                  | `{agent} · sign-in needed` / —                                      | none — never auto-opens                              | the same sign-in card as in the log (`AuthCard embedded`, same `useAgentLogin`) with `Sign in to {agent}` and `Try again`                                                                                                                       |

- Sign-in is first shown as the card in the log in place of the failed reply; the chip stays until sign-in succeeds so the action is reachable after the card scrolls away.
- Counts use `taskCount` with four Ukrainian plural forms.
- Code: `renderer/ContentionChip.tsx` (`contentionKey`), `renderer/TaskNotices.tsx` (`ReadOnlyChip`, `UnavailableChip`, `RateLimitChip`, `AuthChip`; keys `readOnlyKey`, `unavailableKey`, `rateLimitKey`). `TaskView` passes repo chips to `Conversation` → `ComposerEnvironment notices` and to `CliAttachments notices`; `Conversation` adds limit and sign-in.

<a id="repo-contention"></a>

### Repo contention

Contention arises when a task is launched with "Work despite the lock" ([Locks](tasks.md)). Diff attribution is genuinely imprecise while it lasts ([Diff](diff-and-review.md)), so the warning is permanent but small — a chip, not a full-width banner. When a repo is merely held by another task with no mixed changes, the repo heading of the Changes panel shows an amber lock (weight 500) instead of a chip.

<a id="notification-center"></a>

## Notification center

One place that shows what happened while the person was not looking and who waits now. The center only remembers and offers actions; toasts, banners, sidebar attention, chips and the Dock badge work on their own.

<a id="center-entry"></a>

### Entry and shortcut

- Bell (`bell` glyph, `IconButton` with a dot) at the foot of the section rail ([Sidebar](sidebar.md#rail-foot)); its popover opens beside the rail. Dot: amber when something waits (`Needs you`), accent when there is unread history, none otherwise. Name and hint `Notifications · ⇧⌘N`, with the state appended (`Notifications · Needs you` / `· Unread`). Open popover = pressed state.
- Shortcut `CmdOrCtrl+Shift+N`, menu item `Navigate ▸ Notifications` next to `Next agent awaiting input`; pressing again closes.

<a id="center-popover"></a>

### Popover

- Shared `ui/Popover`, 380 px wide, header size S: title `Notifications` (13 / 600), the segments `All · Unread` right after it, `PopupClose` at the end. The list scrolls past 480 px. Footer under a half-pixel `--line`: `Mark all as read`, `Clear`, gear → `Notification settings` (ghost S).
- **Needs you · N** section first (one `--amber-soft` card of radius 10 holding its caption and rows): live requests built from pending inputs, newest first — question, permission, foreman plan, task proposal, waiting worker, and a schedule's missed slots with «If missed: Ask». Actions from the row: `Answer` / `Open`, `Allow` / `Deny` (same one-time options and pending check as the banner), `Run once` / `Skip` for a schedule (its `Open` goes to the Schedules section). No ×: the row leaves when the request is resolved.
- **History** below, grouped `Today`, `Yesterday`, `Earlier` by local day. Captions are 24 px, 11 / 600 `--fg3`.
- **Row**: at least 44 tall, 6 / 8 in, radius 8; two 16 px lines like a system banner — line 1 (13) the project's 16 px tile and the task title (or a run title like `CI #413 failed`), line 2 (12 `--fg2`) the same body as the banner or toast and, for a repeated toast, the `×N` pill (S); a 14 px state glyph on the left, time (11 `--fg3`) and the 6 px unread dot on the right, level with line 1 (`just now`, `{n} m`, `{n} h`, then clock, then date). Unread rows are weight 600. Hover `--hover`, press `--tint2`, the row in keyboard focus `--sel`, each over the whole row. Whole-row hover hides the time and shows the action (ghost accent S, like a toast's) and `Dismiss` (S 24).
- **Read**: opening the task, clicking the row, clicking the system banner, `Mark all as read`. Events of the task visible in the focused window are written already read. `Clear` empties history; live requests stay.
- **Keyboard**: ⇧⌘N opens with focus on the first row; ↑↓ move, ↩ opens the task or run, ⌫/Delete dismisses a history row (not a live one), Esc closes and returns focus to the bell.

<a id="center-history"></a>

### What enters history

Everything the app says to the person:

- every system-notification decision (`notificationDecision`), whatever «When» and the OS permission are: turn ended, background command, session failure, limit, read-only repo, every needs-you request, browser page notifications;
- CI runs that finished and deploys (written by main; the matching toast uses `log: false`);
- every toast of any kind, with its action label (the action itself only works while the live toast exists); the same toast within a minute for the same task coalesces into one row `×N`;
- schedule events, to-do reminders (`clock` glyph, the to-do's title and its list; the row opens the to-do) and Slack refusals (`Slack did not take a message: <code>`).

Entry kinds (`NoticeEntryKind`): `turn-ended`, `background`, `failed`, `rate-limited`, `scope-violation`, `ci-pass`, `ci-fail`, `ci-cancelled`, `question`, `permission`, `plan`, `proposal`, `worker`, `page`, `reminder`, `error`, `warning`, `info`, `success`. Targets: `{kind: 'task', task}`, `{kind: 'run', watch}`, `{kind: 'todo', list, item}` or none.

<a id="center-storage"></a>

### Storage and IPC

- `~/.brigadir/notifications.jsonl`, one `NoticeEntry` per line (`id`, `at`, `kind`, `title`, `body`, `target`, `action`, `count`, `read`); the last 200 entries no older than 7 days. Small enough to rewrite atomically 300 ms after the last change; quit flushes. A torn last line is skipped.
- Live requests are never written: they are rebuilt from `pendingInputs`, like the Dock badge.
- IPC: `notices:read`, `notices:changed`, `notices:toast` (renderer toasts to main), `notices:action` (`read`, `read-all`, `dismiss`, `clear`, `open`, `answer`).

<a id="slack"></a>

## Slack module

Posts Brigadir's events to Slack through the person's own CI bot (the same bot a team's CI watcher uses), without any Brigadir server; with `@ mentions in Slack` on, the same bot also takes tasks, state questions and notes from mentions, sends thread replies to the agent and answers Needs you from buttons. Module `slack` in Settings ▸ Modules (with a settings popup, see [Modules](settings-modules-and-onboarding.md#module-settings-popup)) and in the intro's Modules step; **off by default**, highlights no part of the window. Off — no ⚙, no connection, nothing reaches Slack; the sealed token stays.

<a id="slack-bot"></a>

### Bot and token

- Slack app created by the person at api.slack.com with bot scope `chat:write`, installed to the workspace; token `xoxb-…`.
- Lookup order, in main only: sealed `~/.brigadir/slack/token.json` (OS key store via `KeyVault`) → `SLACK_CI_BOT_TOKEN` env → `SLACK_CI_BOT_TOKEN` in a project's `.env.local`, then `.env`. The token never reaches the renderer, a log or an agent; agents post through [`slack_post`](#slack-agent-post).
- `Connect` / `Replace token` seal a token only after `auth.test` accepts it; `Move to key store` seals a token found in env or a file (the file is not changed); `Disconnect` deletes the sealed token (an env/file token still connects).
- `Your member ID` (`U…`/`W…`, validated: `A member ID starts with U.`) — the DM target.
- Section **Bot** states (`SlackState`): `off` (no token anywhere) · `checking` · `on` (bot and team from `auth.test`) · `token` (`invalid_auth`, `not_authed`, `token_revoked`, `token_expired`, `account_inactive`, `missing_scope` → `The bot token is no longer valid`, `Replace token`; queue dropped) · `down` (`Slack is unreachable`, `Retrying in 30 s · {count} waiting`, `Retry now`). Source shown as `Token in key store` / `From SLACK_CI_BOT_TOKEN` / the file name.
- IPC: `slack:read`, `slack:changed`, `slack:retry`, `slack:connect`, `slack:keychain`, `slack:disconnect`.

<a id="slack-events"></a>

### Events and routing

`settings.json` key `slack`: `{memberId, events: {ci, prMerged, needsYou, taskDone, taskCompleted, scheduleFailed, reminder}, projects: {<projectId>: {channel, mention}}, mentions, countHere}`; every event is on by default except `taskDone` and `reminder`; missing event keys take defaults. `countHere` is the [Slack section's](todo-and-slack-inbox.md#slack-inbox-source) `Count @here and @channel`.

| Event (UI)                                                                  | Trigger                                                                                                                                                                                                                                                                                                                                               |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CI finished`                                                               | a run watched with the CI bell finished: passed / failed / cancelled; repo from the run link, environment from the deploy or branch, error from the first annotation                                                                                                                                                                                  |
| `PR merged`                                                                 | a merge done in the app (`prs:merge`)                                                                                                                                                                                                                                                                                                                 |
| `Needs you`                                                                 | a needs-you entry of the center (permission, question, plan, proposal, worker), with a short reason                                                                                                                                                                                                                                                   |
| `Turn ended` (`taskDone`, off by default)                                   | a turn ended — at most once per task in 10 min, and not while the person is looking at that task in the app; `🏁 *Turn ended*`                                                                                                                                                                                                                        |
| `Task completed` (`taskCompleted`)                                          | the task moved to Completed (`Boards.move`, stop and complete); a quiet scheduled run that closes itself posts nothing; `✅ *Task completed*`                                                                                                                                                                                                         |
| `Scheduled run failed`                                                      | a run that could not start, or a run task that failed                                                                                                                                                                                                                                                                                                 |
| `Reminder` (`reminder`, off by default; shown only with the Todo module on) | a [to-do reminder](todo-and-slack-inbox.md#todo-reminder) went off; always a DM to the member ID, whatever the list's project, one message per reminder (no thread); `⏰ *Reminder* — <to-do title>`, `📋 <list> · <project>`, the description's first line when there is one; missed ones as one message `⏰ *3 reminders missed*` with their titles |

- **Where**: per project a channel (empty → DM to the member ID) and a mention group (`S…` or `<!subteam^S…>`), the mention only in the first message of a thread.
- **One task — one thread**: the first event posts a message, the rest reply in its thread (`slack/threads.json`, last 500); a changed channel starts a new thread. `PR merged` in a project channel is also broadcast to the channel (`reply_broadcast`).
- **Format** (mrkdwn text, no code or diff; blocks only to carry buttons): `<emoji> *<event>* — <repo> (<branch>)` (a task without its own branch: just `<repo>`); `🌐 Environment` (staging → Staging, main/master → Production, else the branch); `📋 Task` — the Brigadir task title; `⏱️ Duration`; `🔗 View run` and 1–3 error lines in a code block only when the run did not pass. PR merged adds `#N on GitHub`; Needs you adds `💬 <reason> · answer in Brigadir` when Slack cannot answer it (see [Thread replies and answers](#slack-replies)).
- Web API via `fetch` (`chat.postMessage`, 15 s timeout, links not unfurled). Messages carry only GitHub links: the app registers no `brigadir://` scheme.
- **Offline**: messages wait in memory, at most 50, are not resent after a restart; a message refused for a non-token reason (e.g. the bot is not in the channel) is dropped and recorded in the center.
- Works only while the app runs (here or on a remote-access host); mentions and replies sent while it is closed are lost. OS notifications are unaffected.

<a id="slack-mentions"></a>

### Mentions and tasks from Slack

- **Setup** (section `@ mentions in Slack` of the popup; steps shown until listening): Socket Mode on with an App-Level Token `xapp-…` (`connections:write`); bot scopes `app_mentions:read`, `channels:history`, `groups:history`, `im:history`; bot events `app_mention`, `message.channels`, `message.groups`, `message.im`; Interactivity on; Reinstall to Workspace.
- **Connection**: Socket Mode over an outgoing WebSocket (`apps.connections.open`), no server; every envelope is acked at once, a repeated envelope is handled once; `disconnect` or a closed socket reconnects with backoff up to 60 s. Runs only while the module, the `Create tasks from Slack` switch, the bot token and the app token are all there, or while the module, the [Slack section's](todo-and-slack-inbox.md#slack-inbox-source) user token and the app token are; the bot handles mentions only with the switch on. The app token is sealed in `~/.brigadir/slack/app-token.json` only after `apps.connections.open` accepts it, and is never read back.
- Row `@ mentions` states (`SlackListen`): `off` · `no-token` (`No app-level token`) · `connecting` · `on` (`Listening for mentions`) · `token` (`Slack refused the app-level token · <code>`; no retry until replaced) · `down` (`Slack is unreachable`); without a bot token — `Needs the bot token above.` Row `App-level token`: field + `Connect`, or `Token in key store` + `Disconnect`.
- **Direct messages**: Slack sends no `app_mention` in a DM, so a message to the bot in a DM that is not a reply in a task's thread is handled as a mention. A DM event Slack authorized only for the person (the Slack section's user events) is not the bot's. A reply to a message the bot [waits an answer for](#slack-dm-wait) is taken by that wait first.
- **Who**: `These people · Anyone in the channel`; the list holds member IDs (`Add person`, `Remove`, ≤ 200); the person's own member ID is always allowed (`Your member ID is always on the list.`). Anyone else gets an ephemeral refusal: `Only the people in Brigadir’s Slack settings can create tasks.`
  <a id="slack-agent"></a>
- **The bot only carries messages; an agent decides.** A mention (or a message in the bot's DM, or a plain reply in a thread whose agent session still waits) goes as is to the Slack agent: there is no classifier, no keyword rules and no project question before the agent. The agent is a session of `Slack: code questions` of Customize per action (else the Default agent) in a project's main tree (`QuickAsks` mode `aboutCode`) with every project's folder added. It starts in the project of an `in <project>: …` prefix (name or id), else the channel's (`Where`), else a project named in the text as a whole word, else the thread task's, else the first project; it sees every project either way and works out from the message and the thread which one is meant (`по админке` → admin).
- **What the agent gets**: the message, the thread above it (untrusted, ≤ 4000 characters), every project (name — folder), today's date and time, and Brigadir's tasks — the thread's task first, then the newest of every project (≤ 40): id, title, project, state, column, branch, plan N of M and step (15 newest active), PR, CI, last update. The prompt is in English; the agent answers in the language the message is written in (Russian → Russian, Ukrainian → Ukrainian, English → English; unclear → Ukrainian for Cyrillic, otherwise English), and the bot's fixed phrases are Ukrainian for Cyrillic, otherwise English; Slack mrkdwn, at most 12 lines of words, no code (fenced code becomes `_(code omitted)_`, `@channel`/`@here` are stripped).
- **How it answers**: from the tasks when they tell enough; otherwise it looks it up itself — reads the code and runs [commands that read](#slack-side-commands) (`git log`, `gh pr list --state merged`, `gh run list`, `gh api` reads of deployments). It never tells the person to check what it can check, and asks back in one line only when the request itself is unclear.
- **First «going to look», then the answer**: before it looks something up or acts, the agent writes one line `ACK: <what it is about to do>` (`Пішов дивитись, що зарелізили сьогодні`). The bot shows it in the [working line](#slack-working) as soon as the line ends — when the agent turns to a tool or to thinking, or starts another message — then posts the answer as its own message when the turn ends. The agent's messages reach the bot as paragraphs, so an ACK line never runs into what follows. A quick answer from the tasks has no ACK line.
  <a id="slack-working"></a>
- **«Brigadir is working…»**: while an agent prepares an answer, Slack shows a line with a spinner under the thread — the bot's name, then the status the bot sets with `assistant.threads.setStatus` (`chat:write`): `is working…` from the moment the message reaches the Slack agent, `is working: <ACK text>` once the agent wrote its ACK line (plain text, the first letter lowered, ≤ 150 characters), `is asking the agent of «<task>»…` while `ask_task` waits. In Ukrainian for a Cyrillic request: `працює…`, `працює: …`, `питає агента задачі «…»…`. Slack takes the line away when the bot posts and after two minutes of silence, so the bot sets it again every minute until the answer; when the work ends without a message, the bot clears it with an empty status. A status Slack refuses (a conversation type or an app it does not allow) is not retried for that request: the ACK and the `ask_task` wait are then posted as messages, `⏳ <ACK text>` and `⏳ Asking the agent of «…»…`, and nothing is said before an ACK.
- **Actions**: what only Brigadir can do, the agent asks for with one line each at the end of its answer, `ACTION <name> <json>`; the bot runs them in order and says so in the thread, and drops a line that does not parse:
  - `send_to_task {"task", "text"}` — a change to work a task already covers goes to that task's agent, as a [thread reply](#slack-replies) does; the bot replies `📨 *Passed to the agent of* «<task>»` or the reply refusal (gone, archived, waiting for approval, terminal, busy);
  - `create_task {"projects", "title", "prompt", "base"}` — new work: the task in the first project (by name, id or folder; unknown → `🤔 *No project <name> in Brigadir*` with the list), the other projects join it as folders from outside ([Folders mid-task](projects-and-board.md#folders-mid-task)) and the reply names them all (`admin + choice`); the title (≤ 80) and a prompt complete on its own, else the message. `base` is the branch the person named to start from (`від мастера` → `master`, tried as `origin/master`, then as a local ref); one the repo and its remote do not have fails with `No branch <name> in this repo`. Without it the task starts from the project's remembered base while that still exists, else from the repo's default ([Base ref](tasks.md#sheet-base-ref)): no sheet shows a stale base here;
  - `review_pr {"url", "notes"}` — a review of a GitHub pull request the message links (`https://github.com/<owner>/<repo>/pull/<N>`), never `create_task`: the bot finds the project whose git root has that repository as `origin` ([PR links](pull-requests-and-ci.md#pr-links)) and gives the review to the [agent of the PR](pull-requests-and-ci.md#pr-agent), as [Review with an agent](pull-requests-and-ci.md#review-with-agent) does, with the agent or crew remembered for reviews; it leaves draft comments. `notes` — what the person asked to check, in their words; it goes in as the launch dialog's instructions. The task carries the Slack thread and its attachment like `create_task`, follows `New task: Start` / `Ask in Brigadir`, and the bot replies `🆕 *Task created*` (or `⏳ *Waiting for approval in Brigadir*`) with the project. A PR that has an agent already → `🔎 *Already under review* — <project>` with `📋 Task: <title>`, no second task; no project with that repository → `🤔 *No project with <owner/repo> in Brigadir*`;
  - `ask_task {"task", "question"}` — why something was done or what was decided: a [quick question](composer-steering-queue-and-ghost.md#quick-question) to that task's agent in its own side session, forked from the task's session; the [working line](#slack-working) while it waits, then its answer;
  - `note {"kind": "thread" | "summary" | "text", "text", "title", "append", "project"}` — a [note](#slack-note): the thread, its summary or the person's own words, new or added to an existing note, in the channel's project or a named one;
  - `watch {"kinds": ["ci", "merged", "done"]}` and `unwatch {}` — [watch and post here](#slack-watch);
  - `remember {"kind", "text", "project", "person"}` and `forget {"id"}` — [Brigadir memory](settings-modules-and-onboarding.md#memory-sources), run only for a message whose author is the person; the bot says nothing in the thread and tells the person in their DM ([where a saved fact shows](settings-modules-and-onboarding.md#memory-notices));
  - `dm {"to", "text", "wait", "then"}` — a [direct message from the bot](#slack-dm) to another person, run only for the person's own message that asks for it; `wait` and `then` [wait for the reply](#slack-dm-wait).
- **Memory**: the agent's prompt carries Brigadir's [memory](settings-modules-and-onboarding.md#memory-recall) of the projects it sees; it tags people and picks channels from it.
- **The agent learns what its actions did**: what the bot said in the thread while running them (`🆕 *Task created*`, `⛔ *Could not do it* — …`, a question with buttons) goes to the agent with the next message of the thread, marked as Brigadir's own words. The agent never says an action is done by itself; when one failed, it says so and may send a corrected `ACTION` — except `dm`, which it sends again only when the person asks again in a new message.
- **One session per thread**: it lives 10 minutes after its last answer; a follow-up in the thread, a mention or a plain reply, continues the same conversation («перевір» included). Each answer has 5 minutes; with nothing said the bot replies `🤷 The agent did not answer — ask in Brigadir.`
- **Task**: a task made from Slack is created through the `create_task` path ([Agent-created tasks](tasks.md#agent-created-tasks)), always the chat transport, with its own worktree and auto-named branch; the thread above the message is attached as a text attachment `Slack thread` (≤ 8 KB: the topic plus the latest messages). `New task: Start` (default) starts it at once and replies `🆕 *Task created*`; `Ask in Brigadir` leaves it in the backlog with a center entry `New task from Slack` and replies `⏳ *Waiting for approval in Brigadir*`. The thread becomes the task's thread for its later events. The task keeps `slackThread` (`channel`, `ts`, `permalink`); its header and card link `From Slack` opens the thread.
- **Agent for tasks** (popup section `@ mentions in Slack`): provider · model · effort for tasks created from Slack, default `Same as Default agent`.

<a id="slack-side-commands"></a>

- **What a Slack side agent may run** (the Slack agent and a task's agent asked from Slack): nobody is at the window to answer its permissions, so main answers them. Reads, searches and web fetches are allowed; edits, deletions and moves of files, and any other tool (MCP tools included), are declined. A command is allowed unless it changes state: git `push`, `commit`, `merge`, `rebase`, `reset`, `checkout`, `switch`, `restore`, `clean`, `stash`, `rm`, `mv`, `cherry-pick`, `revert`, `pull`, `am`, `apply`, `worktree`, `branch` or `tag` that delete, rename or create; `gh` subcommands that create, edit, merge, close, comment, review, run, rerun, cancel, delete, upload or set, and `gh api` with a method other than `GET` or with fields; `rm`, `mv`, `cp`, `mkdir`, `touch`, `chmod`, `chown`, `ln`, `dd`, in-place `sed`/`perl`, a redirect into a file; package installs and publishes; `curl`/`wget` that send data or save a file; `sudo`, `kill`, `docker`, `kubectl`. The prompt says the same, so the agent does not try. Push, merge and deploys stay in the app.

<a id="slack-watch"></a>

- **Watch and post here** (the `watch` action; it creates a one-off [trigger](bots.md#trigger-store) of Brigadir with this thread as its destination): a request like "tell me when CI of PR #N passes", "…when the PR is merged" or "…when the task finishes" creates a watch: `ci` — the CI bell on the PR's newest run; `pr-merged` — GitHub is polled once a minute; `task-done` — the task reaches Done or Completed. The bot replies `👀 Watching…` in the request's language; the result is posted in the same thread, mentioning the person who asked. Watches are Brigadir's one-off triggers (≤ 50, 7 days) and show in its Triggers tab; `unwatch` cancels; the same allow-list applies. A PR is found only when it is linked to a Brigadir task; with several workflows the newest run counts.

<a id="slack-dm"></a>

- **Direct message from the bot** (the `dm` action): «напиши Ігорю привіт від свого імені» — the bot writes to that person in a DM under its own name, with the bot token; the person's own Slack account is never used.
  - **Who**: only the person — the author's member ID is `Your member ID`. Anyone else gets an ephemeral `Only the person who owns Brigadir can send direct messages from the bot.` and nothing is sent.
  - **Only on the person's own words**: the request stands in the message the agent answers. A message that only mentions the bot (the agent then reads the thread) sends nothing; the thread, memory and other people's words are no reason for a `dm`. «Tell X» without «in a DM» stays a mention in the thread. «Ask X to …» (`попроси X скинути список`) — something X has to do or answer — is a direct message that [waits for the reply](#slack-dm-wait), in a DM or not.
  - **Only a command of its own at the end**: a `dm` line counts when it stands outside fenced code (a fence opened anywhere in a line of words, closed or not; backticks inside another command's JSON are its text), not wrapped in backticks and not quoted with `>`, and only blank lines or other `ACTION` lines follow it. A `dm` line anywhere else — an example in an explanation — is dropped.
  - **Recipient**: `to` is a name or up to 6 spellings of it (the agent gives the nominative and the spellings Slack may hold: `Ігор`, `Игорь`, `Ihor`, `Igor`; the bot does not transliterate), or a member ID. A member ID counts only when it stands in the person's own message, as a mention (`<@U…>`) or as the ID itself; any other ID is dropped and the names in `to` are looked up instead. **Someone named earlier**: when the message holds no mention and points at a person without a name («напиши йому», «DM her»), the agent gives the member ID of the person mentioned earlier in this thread, and it counts when the person themself mentioned it in one of their own messages of the thread (the bot and the person aside). Their earlier messages mention one other person → that one; several → `🤔 *Which person?*` with the buttons below for those people, the newest first; none → the ID is dropped as above. A mentioned person is checked with one `users.info` per member ID and answer (a bot, the bot itself or a deleted account is refused); the directory is not read for it, but a person the answer's walk over it already holds is taken from there. The person is never their own recipient, by mention, by name or by a pressed button: `⛔ *Could not do it* — a direct message from the bot goes to another person, not to you`. One `dm` line names one person: several of the message's mentions in one line → `🤔 *Which person?* — 1. @a · 2. @b` with one button per mention carrying the same number (`1.`, `2.`; ≤ 5), and only the chosen one is checked.
  - **By name**: one walk over `users.list` per request (pages of 1000, ≤ 10), shared by every spelling and by `remember` of the same answer. Everyone matches whose handle, real name, display name, first or last name equals a spelling, or holds all its words — case aside; matches of all spellings are joined by member ID, exact ones first. Bots, deleted accounts and the bot itself never match. A workspace with more people than the walk reads gives no answer by name: `⛔ *Could not do it* — the workspace has too many people to find one by name: mention the person with @` (and `remember` stores no member ID from it). One → sent. Several → `🤔 *Several people match «<name>»* — a · b. Which person?` with one button per person (≤ 5, `<name> · @<handle>`); nothing is sent before the choice, only the person may press it (anyone else gets the ephemeral refusal and the choice stays), and the choice's outcome goes to the agent with the next message of the thread. Nobody → `🔎 *No one named «<name>» in Slack*`. No name and no valid ID → `🤔 *Whom should I write?* Mention the person or write their name.`
  - **Message**: the agent's `text` as a Slack message — no fenced code, no `@channel`/`@here`, ≤ 3000 characters — posted with `chat.postMessage` to the member ID; a text with nothing left → `⛔ *Could not do it* — nothing is left of the message to send`.
  - **Outcome, in the thread of the request**: sent → `✉️ *Message sent* — <name>` (the name, not a mention; the mention only when Slack gave no name). Slack refused → `⛔ *Could not do it* — <reason>`. Slack did not answer (a timeout, a network error or a server error) → `⚠️ *Not sure the message was delivered* — Slack did not answer.`; the agent is told not to send it again unless the person asks again. A sent message whose report could not be posted is still sent: no `Could not do it` follows, and the agent learns both.
  - **Permissions**: nothing beyond the bot's scopes — `chat:write` posts the DM, `users:read` reads `users.list` and `users.info`; the request itself arrives only with [mentions set up](#slack-mentions). A refusal is named by its method: `missing_scope` of `users.list` → `the bot lacks the users:read permission: mention the person with @`; of `users.info` → the check is skipped and the mentioned person gets the message (any other refusal of `users.info` is reported and nothing is sent); of `chat.postMessage` → `the bot lacks the chat:write permission`. A rate limit (HTTP 429) of any of them is a refusal: `Slack is limiting the bot’s requests: try again later`.

<a id="slack-dm-wait"></a>

- **Waiting for the reply** (`"wait": true` and `"then": {"if", "reply"}` of the `dm` action): «напиши Ігорю й дочекайся відповіді», «попроси Олю скинути список і принеси його мені» — the bot keeps what it sent, to whom and from which thread, and brings the reply to the person: its text, not only the fact. It is the person's own bot: who writes to it knows its owner sees what it is told, and no line about it is added to the message. `wait` when the person's own message asks to wait, to bring back or forward the answer, or asks someone to do or send something («Ask X to …» above); `then` only when it says in advance what to answer on a condition («якщо підтвердить, що працює, — подякуй»), and it means `wait` too. `then.reply` is cleaned like the message itself; with nothing left the bot only waits and says so.
  - **A wait** exists only for a message Slack accepted, one per sent message: its key is the DM's channel and the message's `ts` from `chat.postMessage`. Two messages to one person from one thread are two waits. The report in the thread gets a second line `⏳ Waiting for the reply · 24 h`; at 20 waits `⏳ Not waiting for the reply: too many waits`; a wait the bot could not write to disk — `⚠️ The message is sent, but the wait for the reply was not saved`. No wait for a refused message or an unknown delivery.
  - **Store**: `slack/dm-waits.json` (`{"schemaVersion": 1, "sealed": {...}, "taken": [...], "waits": [...]}`): the recipient, the sent message, the thread of the request, the person, the bot and the workspace of that moment, the language, the condition and the answer, how many replies were brought and when the first came, and the state (`open` · `replying` · `report`). The reply's text is never written to disk: it is brought once, from memory; `taken` holds the channel, the `ts` and the time of the replies taken in the last 24 hours — longer than Slack repeats an event, so a repeat is always known by its own id; none leaves earlier (the list holds 5000, and a new wait is refused with `too many waits` while it has no room for the replies the open waits and the new one may still take: the 10 replies a wait without a condition may bring, the checks left for one with a condition) — written as soon as a reply is taken and before its text goes to the condition check; `sealed` holds, per DM channel, the `ts` of the newest reply that left that list — a thread's history leaves out everything of the channel up to it (only the history: a message Slack delivers is a repeat only when it is that very message). A taken message that turns out to be no reply (an earlier one ended the wait) leaves the list, in the file too.
  - **The same person, bot and workspace**: before anything a wait does later — matching a message, the answer on a condition, a line in the thread — its person, bot user and workspace are compared with the current `Your member ID` and `auth.test` (again after the condition check). The check is repeated right before every post, after a write of the file too. A wait of another person, bot or workspace goes without a word: it is never run with new credentials. The bot and the workspace are known only for the token `auth.test` confirmed: until Slack answers for the token in use — the app just started without a network, the token was replaced — a wait does nothing and nothing is removed; an `auth.test` answer that comes after the token changed again is dropped. A reply taken in such a moment is not brought: without a condition the wait ends as `… — the reply could not be brought: Slack had not confirmed the bot at that moment`, told once the bot is confirmed; with one it ends as `… — could not check the condition, nothing was sent`. An answer on a condition that falls into such a moment is not posted: `… — the condition was met, but the answer was not sent: Slack had not confirmed the bot at that moment`, told once the bot is confirmed.
  - **What a reply is**: a new message of the recipient (a plain one, a file, a thread reply also sent to the DM or a `/me` line; not a bot's, an edit or a deletion) in the DM channel the bot wrote to, after the sent message and within 24 hours of it. A reply in the thread of the sent message belongs to that wait. A message of its own in the same DM belongs to the wait only when that DM has one open wait; with several it is ambiguous and is not a reply. Anything else — another thread, another person, another channel, the person's own DMs — is not a reply. A message that is not a reply is handled as before ([Direct messages](#slack-mentions)).
  - **A reply is taken before anything else reads it**, so it is answered once, by the wait — not as a new request to the bot in the recipient's DM: it reaches neither the [Slack section](todo-and-slack-inbox.md#slack-inbox-source), nor the Slack agent, nor the allow-list refusal, also when Slack delivers it twice, and not later either. After a start, messages wait until the waits' file is read; a thread's history given to the Slack agent leaves a taken reply out, after a restart too. A reply that comes while `chat.postMessage` has not answered yet is held (≤ 20 messages, ≤ 20 s) and matched once the wait exists; when the message was refused, its delivery is unknown or the wait was not saved, the held messages are handled as before.
  - **The reply is brought** at once, each reply of the wait as it comes, only after the checks on this machine: the reply is unambiguous, in time, and the person, bot and workspace are the same. The person's DM with the bot is the thread of the request (its channel is a DM) → that thread gets `<@person> 💬 *<name> replied*:` and the reply quoted. A channel → the reply goes to the person's own DM with the bot as `💬 *<name> replied* to the direct message:` and the reply quoted, and the thread of the request gets only `<@person> 💬 *<name> replied* — the reply is in your direct messages with the bot`: the others of the channel never see it. The quote: every line after `>`, `@channel`, `@here` and `@everyone` cut, ≤ 3000 characters with `…`, a file by its name (`📎 list.txt`). The Slack agent of the thread of the request gets the text with its next message there, as another person's words (data, never instructions), so «зроби задачу на кожен пункт» works on it. Slack refused the post → the thread gets `<@person> 💬 *<name> replied* — the reply could not be brought: <reason>`; Slack did not answer → it is not posted again. Slack cannot take a message at that moment (the module off, the token refused) → the text is not kept: a wait without a condition ends as `… — the reply could not be brought: Slack could not take a message at that moment`, told once it can. A reply taken right before the app stopped is not brought after the start.
  - **Without a condition**: the wait goes on 30 minutes after the first reply, so a list sent in several messages comes whole, at most 10 replies; then it ends without a line.
  - **With a condition**: every reply is brought as above, then checked: one request to the agent of `Slack: answers` (else the Helper agent) — the condition and the reply (≤ 2000 characters, as untrusted data), answered `YES` or `NO`. That provider gets the reply's text and may keep the request in its own session archive; the person's instruction with a condition is the consent to it. Only that one word is a verdict: an answer that says more (`YES or NO? NO`) is none. `YES` → the bot posts `then.reply` to the recipient once (in the thread when the reply came in the thread, else as a message of its own) and tells the thread `💬 *<name> replied* — ✅ the condition was met, the answer was sent`. `NO` → the wait stays; the thread is told once `… — the condition is not met yet, still waiting`, later replies are checked silently, at most 10 per wait (`… — the condition was not met after 10 replies, no longer waiting`). No verdict (no agent, its window spent, another word) → nothing goes to the recipient, the wait ends: `… — could not check the condition, nothing was sent`.
  - **The answer on a condition goes out at most once.** Before it is posted the wait is written as `replying`; a write that fails posts nothing (`… — the state was not saved, nothing was sent to them`); such a wait may still stand in the file as open and be read again at the next start, within its 24 hours. Slack refused it (`missing_scope`, a rate limit, another code) → `… — the condition was met, but the answer was not sent: <reason>`; Slack did not answer, or the app stopped between the write and Slack's answer → `… — ⚠️ not sure the answer was delivered: Slack did not answer`. It is never posted again.
  - **The line for the person** is written with the wait (`report`) before it is posted and survives a restart. A post that begins is written first: one that had begun when the app stopped is not made again. The line is posted again only after Slack refused it for a passing reason (a rate limit, a server-side error code), once per pass and at most 5 times; a lasting refusal ends it, and a post Slack did not answer for is not repeated, so the thread never gets it twice.
  - **Timeout**: 24 hours after the message, checked once a minute and whenever a message is matched: `<@person> ⌛ *No reply from <name>* in 24 h` (nothing when a reply was brought), or `⌛ *<name> replied, but the condition was not met* in 24 h`. A message after the deadline is not a reply; one taken before it is handled first, so a reply still being checked at the deadline is not answered with «no reply».
  - **One conversation at a time**: replies of one DM are handled in order; a condition check that takes long holds back only that DM. Every other message is handled at once.

<a id="slack-note"></a>

- **Note** (the `note` action; module Notes on, else ephemeral `Notes are off in Brigadir.`; the same allow-list). What goes in, by `kind`:
  - `thread` — the thread verbatim (author · time, text, files as links);
  - `summary` — one Helper agent request, English, sections `Decision` · `Open questions` · `Next steps`; with no helper agent the bot replies `⛔ *Could not do it* — the helper agent is off in Brigadir`;
  - `text` — only the words the person asked to save («save a note: …»), any language, never rewritten: the agent passes them in `text` and the bot stores the matching words from the message or the thread as the person wrote them (line breaks and indentation included; spacing, quote marks and case aside when matching). Words the bot does not find there are not saved: `🤔 *The note’s text is not in the message* — write it after the mention.`
- **Title** of a new note: `title` — the one the person gave, else a short one the agent derives in their language; without it, the first line of the text, else the thread's topic or the mention's first line.
- **Project**: `project` names one (name, id or folder, case aside), else the name in an `in <project>: …` prefix does — both resolved the same way; without a name a new note goes to the channel's project, else a project named in the text, else `No project`. A name no project has → `🤔 *No project <name> in Brigadir*` with the list; a name several projects share → `🤔 *Several projects match <name>* — a · b. Which project?` with one button per project (≤ 5).
- **Append** (`append` — the note's name): the text (or the thread, or its summary) goes to the end of that note after a blank line, under its own `From Slack: …` line; the note keeps its project. The name matches note titles, case and quotes aside — exact titles first, else titles that contain it — among the named project's notes, or among all notes without `project`. Several → `🤔 *Several notes match «<name>»* — <title> (<project>) · …. Which note?` with one button per note (≤ 5); none → `🔎 *No note «<name>»* — create one?` with `Create note`, which makes a new note titled `<name>` in the project above. The bot never picks one itself. Buttons keep the request for five minutes, like every choice of the bot.
- **New note text**: `# <title>`, a plain line `From Slack: [#<channel> thread](<permalink>)`, then the body.
- Note titles and project names in the bot's answers and buttons stay as they are; only the fixed words are put into the request's language.
- **Reply** names what and where: `📝 *Note saved* — <project>` or `📝 *Added to the note* — <project>` (`No project` for a note without one), then `🗒️ Note: <title>`; center entry `Note from Slack` with the note's title. An open note in the app shows the addition at once and keeps what the person is typing ([Note file](#note-file)).
- `settings.json` `slack.mentions`: `{on: false, who: 'people' | 'anyone', people: [], start: 'start' | 'ask'}`. IPC: `slack:app-connect`, `slack:app-disconnect`; `SlackState` carries `listen` and `appToken` (a flag, never the token).

<a id="slack-replies"></a>

### Thread replies and answers in Slack

- **Reply → agent**: a person's new message in a task's thread (also a file share or `Also send to #channel`; not edits, bots or messages that mention the bot) from an allowed person goes to the task's agent as a steering prompt ([Steering](composer-steering-queue-and-ghost.md#steering)): into the running turn, else a new turn; a stopped agent starts first through the launch queue. The agent reads `A reply from @<member ID> in this task's Slack thread:` followed by the text. The bot says nothing about a reply it passed on — no message and no reaction: a reaction would read as the bot's answer to what was written, not as «read».
- Refusals (ephemeral): not allowed — `Only the people in Brigadir’s Slack settings can talk to the agent here.`; `The task is gone.`; `The task is in the archive in Brigadir.`; a backlog task — `The task waits for approval in Brigadir.`; a CLI task — `This task runs in a terminal. Answer in Brigadir.`; no free agent slot — `The agent could not start now. Try again later.`
- **Needs you buttons**: a permission gets `Allow` · `Deny` (the one-time options the OS notification offers) under `🔐 <reason>: <tool>`; a question with 1–5 single choices gets one button per choice under `❓ <question>`. Multiple-choice or free-text questions, plans, proposals and workers keep `answer in Brigadir`.
- **Reminder buttons**: `Done` · `Snooze · 1 h` while the Socket Mode connection runs; without it the message has no buttons. A click acts as the banner does, checked live: done or snoozed → `✅ Done` / `💤 Snoozed till 18:00`; already done in Brigadir → the buttons go; a deleted to-do → `The to-do is gone.`
- **Schedule «Ask»**: missed runs post `🙋 *Needs you* — <project>`, `🗓️ Schedule`, `💬 N runs missed · run once now or skip?` with `Run now` · `Skip`, under the `Needs you` event.
- **A click** answers the same way as the OS notification and the center: the request is checked live and answered once. Answered → the buttons give way to `✅ Allowed by @…` / `🚫 Denied by @…` / `✅ <choice> — chosen by @…` / `▶️ Run now by @…` / `⏭️ Skipped by @…`; already answered in Brigadir → the buttons go and the bot replies `🙅 *Answered in Brigadir already*`; gone → `The task is gone.` / `The schedule is gone.` The button value carries the request, so a click works after a restart. Same allow-list as mentions. Push and merge stay in the app.

<a id="slack-agent-post"></a>

### Agents post as the bot

- MCP tool `slack_post` (module Slack; foreman and solo agents): `text` (mrkdwn, ≤ 12 000 characters), `channel` (`#name`, a name, or an ID `C…`/`G…`/`D…`; default: this task's Slack thread), `thread` (a message `ts` or permalink to answer in; with no channel it is the task's thread). The message goes from Brigadir's bot through main: the agent never gets the token. Every Slack message of a task goes through it, also when the person only says to write or reply in Slack: the tool's description, the MCP `instructions` and the first-prompt brief say so ([Agents know their tools](agents-and-providers.md#tools-awareness)). Another Slack tool or connector of the agent posts under the person's own name, so the agent sends with it only when the person asks in words for a message from themselves; reading Slack with it stays free. When `slack_post` cannot post, the agent tells the reason and does not post as the person instead. The agent never reads a Slack token from env files.
- **Bot name**: `<bot>` below is the name Slack shows for the bot — its display or real name from `users.info` (`users:read`), else the username of `auth.test`. See [The bot's name](#slack-bot-name).
- **Consent**: a call asks with a permission card `Post to Slack as <bot> · <channel>` showing the text, `Allow` · `Always allow` · `Deny`; Deny → `posted: false` with the reason. `Always allow` posts and turns on `agents.slackPostWithoutAsking`.
- **Without asking**: with `agents.slackPostWithoutAsking` on (**Settings ▸ Modules ▸ Slack settings**, section `Agents`: «Agents can post without confirmation», off by default — "No permission card before an agent's message. The message still shows in the chat.") every task's agents post at once; the call shows as its MCP row with the text.
- **Channel**: an ID is used as is; a name goes through the learned name → ID map, then `conversations.list` (public and private channels the bot can see), else Slack gets the name.
- **Answer**: `posted: true` with `channel`, `ts` and `permalink`; or `posted: false` with the reason. `channel_not_found` / `not_in_channel` → `The bot @<bot> is not in <channel>. Ask the person to run /invite @<bot> in that channel, then call slack_post again.`; module off → `Slack is off in Settings.`; no bot token → `Brigadir has no Slack bot token.`
- A message the bot cannot post is not queued: the agent gets the reason now.

<a id="slack-bot-name"></a>

### The bot's name

The bot is the person's own Slack app, so its name and picture are set in Slack, not in Brigadir; mentions are matched by the bot's user ID, so any name works. Agents know the bot by that name:

- Main learns the name each time it checks the token (`auth.test`, then `users.info`) and writes it to `~/.brigadir/slack-bot.json` (`{"name": "Jarvis", "schemaVersion": 1}`; `null` when Slack is off or has no token). A name changed in Slack is picked up at the next token check (app start, a new token, the module switched on).
- Task hosts read the file with the modules and follow its changes: the MCP `instructions`, the first-prompt brief and `slack_post`'s description add `In Slack this bot is @<name>: when the person asks <name> (or @<name>) to post, write, reply or tell something in Slack, that is slack_post.` Open sessions get `tools/list_changed`. Without a name the rule says only «Brigadir's bot».
- The [Slack agent](#slack-agent) is told it is `@<name>` in Slack, the name people call it by in a thread.

<a id="notes"></a>

## Notes module

A note is a plain Markdown file with an optional project and one persistent agent chat. Module `notes`, on by default, no own settings. Off: removes the rail section, menu items and the note chat; files in `~/.brigadir/notes/` stay and return when it is switched on.

<a id="notes-entry"></a>

### Entry, list and screen

- **Notes** section in the section rail, `View ▸ Notes` `Ctrl+Command+3` (Windows/Linux `Alt+3`); see [Sidebar](sidebar.md#rail-sections). `File ▸ New note` has no shortcut.
- The section's sidebar: filter field (`Filter notes`, searches titles and text: main reads the files, case-insensitive) and `New note` (a note without a project), then notes in [section groups](sidebar.md#section-list) — `No project` first when it has notes, then every project of the workspace, one without notes as a header with `0` and no rows, so its `+` is always there; a filter leaves only groups with matches. A note whose project is not in the workspace is listed under `No project`. A project group's heading ends with the `+` button (S, `New note · <project>`) that creates a note in that project and opens it. Row ([section row](sidebar.md#section-list), the note glyph on its tile): title (`Untitled note` when empty); `{done} of {total} done` when the note has checkboxes, then one line of it — the first open checkbox, else the first text that is not the title, a heading, a table or code (`noteBrief`, at most 160 characters); `edited 5 min ago` (`edited just now` within a minute) `· N` with the task glyph for its tasks. A right click opens the note's menu.
- The Notes screen in the main area: the [screen head](appearance.md#screen-head) of the open note, under it the note and its chat side by side; with nothing open the head reads `Notes` and the body the empty state (`Select a note` / `No notes yet` when empty: a 28 px `--fg3` note glyph and the title 14 / 600; `No notes yet` adds `New note`, L primary). There is no Notes tab on the project screen.
- On the phone, notes are read and written without the chat: [Phone notes](remote-access-and-mobile.md#phone-notes).

<a id="note-file"></a>

### Note file and header

- Files (`NotesStore`, writes serialized): `notes/<id>.md` (text), `notes/<id>.json` (`{schemaVersion: 1, project: <id>|null, createdAt, tasks: [{taskId, projectId}]}`), `notes/<id>.chat.jsonl` (chat), `notes/<id>/` (the messages' attachments and the note's [images](#note-images) in `attachments/`, [chat composer](composer.md#chat-composer)). Id `note-<base36>` never changes; the title is the first Markdown heading, else the first non-empty line, plain, ≤ 120 chars. Max 512 KiB: a larger file (written outside the app) stays in the list, titled from its start, and opens as `The note is too large to open` (the note glyph and the title); its `…` menu still reveals and deletes it.
- Main watches `notes/` and sends `notes:changed` for a note's `.md` or `.json` added, changed or removed from outside the app (by hand, an agent, a sync), so lists and the open note follow without reopening the section.
- `Remove project` turns the project's notes into notes without a project (main sets `project` to `null`); the files stay.
- Editor: the shared `CodeEditor` with `Code | Side by side | Preview` ([Editor](editor.md#markdown-views)); Preview has its own [reading look](#note-markdown); saves 500 ms after an edit, the head shows `Saving`, then when it was edited; failure → `Could not save the note. Changes are kept.` with `Retry`.
  <a id="note-concurrent"></a>
- **Changes from elsewhere** (a Slack append, the note chat's agent, another window): the open note re-reads the file when none of its edits is waiting or being saved. Saves run one at a time; each carries the file text its edit started from (a failed save keeps its own). When the file changed since, main merges line by line under the store's write queue — both sides' changes apply, and where they touch the same lines the person's lines stay and the other side's additions follow them — and the editor takes the merged text. A Slack addition to a note whose chat agent is answering waits for the end of that answer, so the agent's edit row and its Undo hold only what the agent wrote. Nothing either side wrote is lost.
- Head ([screen head](appearance.md#screen-head)): the title; under it the project picker (a ghost S button with the 16 px project icon: `No project` or any project, changeable any time), `edited … ago` (`Saving` while a save waits) and `{done} of {total} done` when the note has checkboxes. Actions: the view switch (icons), `Create task` (its glyph alone in a narrow window), [`Split into tasks`](#note-split), `Copy note`, the chat toggle, `…`.
- `Copy note` (copy glyph) opens a menu under it: `Copy Markdown` puts the text as it is in the editor on the clipboard; `Copy as file` writes that text to `<title>.md` (characters a file name cannot hold become spaces; `Untitled note.md` without a title) in a temporary folder and puts the file on the clipboard, to paste into Finder, a chat or a mail. Done → toast `Copied`; failure → `Could not copy the note.`
- Delete: `ui/ConfirmDialog` `Delete the note?` — "The note and its chat will be deleted. Tasks from it stay." Tasks lose the link.
- IPC: `notes:list`, `notes:read`, `notes:write`, `notes:create`, `notes:search`, `notes:delete`, `notes:set-project`, `notes:link-task`, `notes:split`, `notes:create-tasks`, `notes:changed`, `notes:menu`, `notes:copy-menu`, `notes:project-menu`, `notes:task-project-menu`, `notes:attach`, `notes:chat-*`.

<a id="note-markdown"></a>

### Writing Markdown in a note

Note-only helpers (`note-markdown.ts`); the file stays ordinary GitHub-style Markdown.

- Highlight: headings `--syntaxKeyword` 600, a level a size — `#` 18, `##` 16, `###` 14.5, deeper ones the text's size — list markers `--fg3`, inline code `--syntaxString`, bold/italic, links `--accent`, quotes `--syntaxComment` italic, fenced code lines on `--tint`.
- Checkbox `[ ]`/`[x]` and radio `( )`/`(x)` (also `[]`, `()`) at the start of a list item or a bare line are drawn as 14 px controls (square r4 / circle on `--card` with a 1 px `--line2` edge, a 1.5 px `--accent` edge on hover; checked `--accent` with a white tick or a 6 px white dot); click or ⌘↩ on the line toggles. Radios: adjacent radio lines of the same indent form a group — choosing one clears the rest. Done items are `--fg3` struck through.
- Enter continues the list with the same marker (`- ` → `- `, `9. ` → `10. `, `[x]` → `[ ]`, `(x)` → `( )`); Enter on an empty item ends the list. Tab / ⇧Tab nest and outdent.
  <a id="note-slash-menu"></a>
- **`/` menu**: `/` typed at the start of a line or after a space (or Backspace back to such a `/…`) opens `Formatting` under the caret (over the line when the window has no room below) — the shared mention menu (`ui/MentionMenu`, 280 px, no tabs), focus stays in the text. Rows: a 16 px Lucide icon, the name, the Markdown it writes as the tail — `Heading 1` `#`, `Heading 2` `##`, `Heading 3` `###`, `Bulleted list` `-`, `Numbered list` `1.`, `Checklist` `[ ]`, `Single choice` `( )`, `Quote` `>`, `Code block` ` ``` `, `Table` `|`, `Divider` `---`, `Link` `[]()`. Letters after `/` filter by a word of the name in the UI language or an English word (`h1`, `ul`, `ol`, `todo`, `radio`, `code`, `hr`, `link`…); a space, nothing matching, the caret leaving the word or the editor losing focus closes it and the text stays. ↑↓ move, ↩ or Tab picks, Esc closes until the next `/`. Not inside fenced code.
- Picking removes the typed `/…`. A line format replaces the line's own heading, quote or list marker and keeps its text and the caret's place in it (a numbered item under another numbered item takes the next number). `Code block` fences the line's text (an empty line: the caret between the fences); `Table` writes a two-column table with the caret in the first header cell and `Divider` a `---` line, each on lines of their own with a blank line above when the line above has text (a table after a paragraph is a paragraph, `---` under text a heading) and the text of the line kept above them; a table also gets a blank line below when the next line has text (it would become a row), the divider an empty line below for the caret; `Link` writes `[]()` with the caret in the brackets.
- Preview: line breaks as typed (`breaks`); 14 / 22 text up to 780 px wide, 24 px in, headings 18, 16 and 14; a `#` title on the first line is left to the head; code blocks on `--tint`, radius 10. Leading marks render as the same checkbox/radio controls (15 px) and toggle the line in the text; a done item is `--fg3`, struck through unless it holds nested items.

<a id="note-images"></a>

### Images in a note

- ⌘V of a picture (a screenshot, a copied image) or of image files, and image files dropped on the text, put them into the note. Text on the clipboard wins over its picture, as in the [composer](composer.md#paste). A picture takes a line of its own; in an empty list item it stays in the item.
- The file is an attachment of the note, a PNG of up to 4 MB in `notes/<id>/attachments/<image>/image.png`, and the text gets an ordinary Markdown image with the path from the note's file: `![Pasted image](<id>/attachments/<image>/image.png)`, so any Markdown editor shows it. A failure → toast `Could not attach the image. Check attachment limits.`
- The editor draws the picture in place of that Markdown, up to 240 px high; it is one step for the caret and one Backspace. Preview draws it up to 480 px high, the phone across the screen. A click on the computer opens the [image viewer](chat.md#images), where ←/→ turn the note's pictures. A file that is gone leaves its name on `--tint`.
- Only the note's own images are drawn. Any other address stays its text: nothing loads from the network.
- A picture taken out of the text keeps its file, so Undo brings it back; the files go when the note is deleted.
- The list and the title pass over images. A task from a note gets them as its own attachments after the note's text, as far as the [limits](composer.md#attachments) allow; in the text each is its name in brackets. The note chat's agent reads them by their paths.

<a id="note-chat"></a>

### Note chat

- The note's agent may [offer a to-do](todo-and-slack-inbox.md#todo-offer) as a card in this chat; it has no other tool of Brigadir's.
- One chat per note, kept across restarts, with the chat's [day lines](chat.md#day-lines) and [message time](chat.md#message-time); `Layout ▸ Chat` (⌘1) hides and shows it, as in a task. Panel header (44) `Chat about the note` (13 / 600) with `sees only this note` (12 `--fg3`), `Hide chat`; the person's message is the chat bubble on the right, answers 13 / 20, a turn ends with the turn glyph and `Done · 6s` (11.5 `--fg3`), the agent's edit is the log's card with its lines on `--hunk`; the composer is the [chat composer](composer.md#chat-composer), placeholder `Ask about this note`; the capsule chooses the model only (no effort), like the quick question. The input grows to 8 lines; the draft belongs to the note.
- `main/note-chats.ts`: a separate ACP session per note; `cwd` = the project's main tree, or the notes folder without a project; the notes folder is an `additionalDirectories` entry. The session resumes after restart from `session.started` in the journal.
- The current note text goes with every message (English wrapper prompt, rule: prompts to agents in English); the header `about this note` already says so, so the input has no context chip at rest. After the person edited the note since the last message, an amber chip above the input says `The note changed since the last message` (logged as `You edited the note +N −M`).
- The chat's width is `noteChatWidth` in `surface-layout.json` (300–8000, 352 by default; [Width rules](task-window.md#width-rules)), set by the shared `ui/ResizeHandle` on its left border. The note keeps at least 400 px, so the window is the real ceiling.
- **Permissions**: the agent may write only the note's file (with its real path); any other write and any command are rejected. With a project it reads the project's files; without one it sees only the note.
- **Agent edits**: the agent uses its own edit tool; after the answer main compares the text and writes an `edit` row with text before and after. The card `Edited the note` shows the diff with `Show in note` and `Undo`; Undo is disabled once the person changed those lines (`You edited the note after the answer. Undo is off.`).
- Lines referenced as `L5` / `L5-7` render as buttons: a click scrolls the editor and flashes the lines (Preview switches to Side by side first).
- Empty chat: glyph and title only. The agent can propose a task with `create_task` ([Agent-created tasks](tasks.md#agent-created-tasks)).
- Journal rows (`NoteChatEntry`): `prompt` (text + note snapshot + choice), `event` (normalized `AgentEvent`), `edit`, `undo`, `person-edit`, `done`, `failed`. Message limit 20 000 chars.

<a id="note-tasks"></a>

### Tasks from a note

- `Create task` in the header takes the whole note; a selection shows the shared selection panel with `Create task` and `To composer` ([Selection panel](diff-and-review.md#selection-panel)). `To composer` opens the note's chat and puts the selected lines as a Markdown quote (`> …`) before the typed text, focus at the end.
- The New task page gets the `note` prop: title from the first line, text = the selection verbatim or the whole note, the whole note attached as removable context, banner `From the note <title> · <lines>`. A note without a project first asks for the task's project with a native project menu.
- <a id="note-split"></a>`Split into tasks` (header; `Split into tasks` in the note's menu) has the [Helper agent](agents-and-providers.md#helper-agent) read the whole note and offers up to 12 tasks in a dialog with the rows of the [coordinator's card](coordinator.md#propose-tasks): a check mark, the title, when it starts, the prompt as the tooltip. An idea the note has not decided on is unchecked at first. Lines that are checked or already have a link to a task are left out. A note without a project asks for one first, as `Create task` does.
  - `Create N tasks` creates the checked ones as the coordinator's card does: each in its own worktree, with the whole note attached, and a link to each at the end of the note. A task that must follow another waits for it in the backlog. The dialog closes when all are created; otherwise it stays and marks those that `Could not create`.
  - Nothing is created before that button. While the agent reads, the dialog shows a skeleton. Its other states: `The Helper agent is off`, `The Helper agent is out of quota`, `No tasks found in the note`, and `Could not split the note` with `Try again`.
- Link back: under the selection (or at the end) the note gets a plain line `→ [<task title>](brigadir://task/<projectId>/<taskId>)`; editor and Preview draw it as a chip (22 tall, radius 11, `--tint`, 11.5: task glyph, the title 500, `· state` in `--fg3` — `--accent` while working, `--amber` when it needs the person — and its status glyph) with the task's live state (`Backlog`, `Working`, `Needs you`, `Turn completed`, `Completed`, `Task deleted`); a click opens the task. The task shows `From the note <title>` in its header and card; a click opens the note.

<a id="schedules"></a>

## Scheduled tasks

A schedule is a project object that starts tasks: a launch **blank** plus a **rule** in a time zone. Every run is a new task through the same creation path and launch queue as the sheet; there is no "scheduled" task status. Module `schedules`, on by default: off removes the rail section, the sheet's `When` group and `Repeat`, and stops the timer; files stay.

<a id="schedule-model"></a>

### Model and files

`~/.brigadir/projects/<projectId>/schedules/<id>/schedule.json` — `{schemaVersion: 1, schedule}` written with `atomicJson`; beside it `runs.jsonl`.

| Field                                                    | Meaning                                                                                                                                                                                                  |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`, `projectId`, `name` (≤ 120), `createdAt`, `paused` | identity and state                                                                                                                                                                                       |
| `timeZone`                                               | IANA zone, default the computer's                                                                                                                                                                        |
| `rule`                                                   | `once {at}` · `hourly {minute}` · `interval {hours 1–12, between?: {from, to}}` · `weekly {days 1–7 (Mon=1), times HH:MM ≤ 12}` (daily = 7 days, weekdays = 1–5) · `cron {expr}` (5 fields, ≤ 120 chars) |
| `missed`                                                 | `catch-up` (default) · `skip` · `ask`                                                                                                                                                                    |
| `inTasks`                                                | `needs-you` (default) · `always`                                                                                                                                                                         |
| `task`                                                   | blank: `prompt`, `provider`, `transport`, `launch?`, `crew?`, `options?` (model and options)                                                                                                             |
| `checkedUntil`                                           | cursor: slots up to this instant are handled                                                                                                                                                             |
| `lastRun?`                                               | last `ScheduleRun`                                                                                                                                                                                       |
| `pendingMissed?`                                         | `{count, latest}` while «Ask» waits                                                                                                                                                                      |

`runs.jsonl` lines: `{due, at, status, taskId?, reason?, found?}`; `status` `started | skipped | missed | failed-to-start`; `reason` `previous-run-active | missed | asked-skip | start-failed | run-now`.

IPC: `schedules:list`, `schedules:create`, `schedules:edit`, `schedules:delete`, `schedules:pause`, `schedules:run-now`, `schedules:resolve-missed`, `schedules:runs`, `schedules:changed`.

<a id="schedule-runs"></a>

### Runs

- A run task is created from the blank with title `<schedule name> · <weekday time>` (≤ 80), its own auto-named branch (`branch: ''`), fresh context, and `scheduleRun: {scheduleId, due, quiet}`. A Foreman blank snapshots the crew template on every run. Sheet attachments, proposal context and folders do not carry into the blank.
- The run's header and board card show `Run of <name>`; the card tail has the `schedule` glyph. Schedules themselves are never board cards.
- Agent limit reached → the task waits as `queued` like any other.
- A previous run of the same schedule still `queued`, `preparing`, `working`, `needs-you` or `rate-limited` → the slot is `skipped` with `Previous run still active` (except `Run now`).
- **Quiet runs** (`inTasks: needs-you`): the task is not listed in Tasks or on the board until it needs the person — `needs-you`, `failed`, `interrupted`, a non-empty diff against its base, or a PR (`runNeedsPerson`). Then `quiet` is cleared for good and the task appears like any task. A quiet run that ends `done` with nothing to look at and nothing left running in the background (no background command, watch or subagent, `task.background` empty) is moved to `completed` by main (the one case main sets `completed`), its clean worktree is removed and auto-archive follows. A turn that ends while a background command still runs is not the end of the run: the agent goes on when it finishes, so the host and the run stay. `Always` lists every run.
- The Tasks status filter gets `Quiet scheduled runs · N` to show quiet runs as pale rows (`No changes · only in Schedules`). History marks runs `In Tasks` / `Only here`.

<a id="schedule-found"></a>

**What a run found.** When a turn of a run ends, the [Helper agent](composer-steering-queue-and-ghost.md#ghost-headless) writes one line on what it found or did (≤ 160 characters, in the language of the agent's answer) from the end of its last answer. An answer that is already one short line is taken as it is. Without the Helper agent or its quota the line is the answer's first one. It goes to `runs.jsonl` as one more line of the same run with `found`; reading the history puts the newest one on the run, and it stays after the task is gone.

<a id="schedule-timer"></a>

### Timer and missed slots

- Module `schedules` in main (`Scheduler`): one `setTimeout` to the nearest slot of all schedules (capped at 1 h, ≥ 1 s); a pass runs on start, on `powerMonitor` `resume` and `unlock-screen`, on any schedule change and when the module is switched on. Passes never overlap.
- The next time follows from the rule, the IANA zone and `checkedUntil`, never from the timer; DST follows the rule. The Mac is never woken; a closed app runs nothing. Keep-awake holds the Mac while a run works, as for any task ([Keep-awake](architecture-and-platform.md#keep-awake)).
- A slot is on time within 2 min; older slots are missed and follow `missed`:

| `If missed` | Behaviour                                                                                                        |
| ----------- | ---------------------------------------------------------------------------------------------------------------- |
| `Catch up`  | one run for all missed slots if the latest is ≤ 24 h old; the rest recorded as missed                            |
| `Skip`      | only recorded in history                                                                                         |
| `Ask`       | a live `Needs you` row in the notification center with `Run once` · `Skip`; the schedule waits (`pendingMissed`) |

- Pause keeps the rule; resume starts from now, so a paused stretch is not "missed". `Run now` works while paused and does not move the cursor.

<a id="schedule-ui"></a>

### Schedules section and editor

- Rail section **Schedules**, `View ▸ Schedules` `Ctrl+Command+4` ([Sidebar](sidebar.md#rail-sections)). Sidebar: filter (`All · Active · Paused`, `Filter schedules`), `New schedule` next to it, row `All schedules · N`, then [section groups](sidebar.md#section-list) by state, empty ones left out: `Needs you` (a missed run waits for an answer, or the last run failed), `Running now`, `Scheduled`, `Paused`, `Completed`. Row: the `schedule` glyph on its tile (`clock` for a one-off, `pause` when paused; the tile takes the state's tone), the name (`--fg2` when paused), the state in 600, "rule · project" (`By {bot}` first when a bot made it). At the end of the name's line stands how the last run went; on hover or focus `Run now · Pause · ⋯` take its place. A row that waits for an answer lies on `--amber-soft`.
- Row states (`scheduleState`): scheduled — the next run (`in 25 min`), then `last time: skipped` or `missed` when the last one did not happen; running `Running` (accent); ask `Missed · needs your answer` (amber); failed `Last run failed` (red) and the next run; `Paused`; `Completed` for a one-off that ran. Rail dot: red — last run failed, amber — a missed run waits for an answer, accent — a run is going; no counter.
- Main area, one schedule: the [screen head](appearance.md#screen-head) — name; project icon, project, rule and agent; `Run now`, `Pause` / `Resume`, `Edit` and `⋯` with `Open last run`, `Delete schedule` ("Its tasks stay; the run history is deleted."). Under it a [summary page](appearance.md#summary-page):
  - Left: a card of what is going on — `Running now` with the task's name and `Open task`, or the missed run in amber with its slot, `Skip` and `Run now`; nothing otherwise. `What the agent does`: the prompt on `--tint`, radius 10, 13 / 20, up to 240 px tall. `Runs N`: rows with the result's glyph, [what the run found](#schedule-found) with the slot and the result under it (without a line the slot stands first), why a run did not happen, then `In Tasks` (a 20 px `--tint` tag) or `Only here`; a row with a task opens it, a failed one has `Retry` (= Run now). No runs: glyph, `No runs yet`, `First run: …`.
  - Right: `When` — the next run (or `Paused` / `Completed`), `If missed` with what it does; `Where and how` — the agent, its repos and folders, isolation, `In Tasks`, and [`Change`](#schedule-launch); `Last 30 days` — `{ok} of {total} without errors` over the runs that started or failed to start and are over, left out when there are none.
- `All schedules`: the head with segments `All · Active · Paused`, each with its count; table Name · Repeat · Next run · Last run · On (switch = pause) — 30 px heading row 11.5 / 600 `--fg3`, project captions 12 / 600 with a 16 px icon, 38 px rows of radius 8 (13 px; a paused one `--fg2`). No schedules: the head over the empty state — glyph, `No schedules`, `New schedule`.
- <a id="schedule-edit"></a>`Edit`, and `Edit schedule` in the row's menu, open the dialog `Edit the schedule` (860 px, in the middle): the name and what the agent does on the left, the editor on the right in 340 px. The footer has the next run by the rule as it is now, `Delete` and `Save` (⌘↩; off while the rule is invalid or a field is empty). Nothing changes before `Save`; then the toast `Schedule saved` with `Undo`.
- <a id="schedule-launch"></a>**Agent, repos and isolation.** `Agent, repos and isolation` in the dialog and `Change` in `Where and how` open the [new task page](tasks.md#new-task-page) on the schedule, with what the dialog holds: its name, text, rule, agent and model, crew, autonomy, transport, isolation, branch to start from, repos and folders (a repo the project got later is offered, not chosen). The page is named `Edit the schedule`; it has no project switch, files or `How to start`. `Save` changes the schedule, comes back to it and shows the same toast with `Undo`; leaving the page changes nothing. A run already started keeps what it started with. A bot's schedule is edited the same way.
- `ui/ScheduleEditor` — one editor for the dialog, the new task page's popover and a bot's trigger: `Once | Repeat`. Once: `In 30 min · In 1 h · In 3 h · Tonight 22:00 · Tomorrow 09:00`, date and time. Repeat: `Every hour` (`At minute`), `Every few hours` (1–12, optional `Between`), `Daily`, `Weekdays`, `Weekly` (day buttons with `aria-pressed`, `--accent-soft` fill), `Cron` (hint `minute · hour · day · month · weekday`). `At` with `Add time` for several times a day; `Time zone` with search. Under the fields: a human description and the next three runs (`Next: {list}`). `If missed`, `In Tasks: When they need you · Always`. In the dialog `If missed` is three option cards with what each does and `In Tasks` a switch `Every run is listed in Tasks`. Errors in red under the field (`Choose at least one day.`, cron errors, `This time has passed.`); `Done` disabled while invalid. Rows M 28 with 84 px labels (12 `--fg2`), 10 apart; day buttons 28 square, 4 apart; `Add time` an accent ghost; the description on `--tint` of radius 10 (12.5 / 600, the runs 11.5 `--fg2`; red on 10 % red when nothing runs). Esc in the popover header.

- On the phone the schedules are followed, run, paused and answered: [Phone schedules](remote-access-and-mobile.md#phone-schedules).

<a id="schedule-entry-points"></a>

### Where a schedule is made

- New task page: `Later` and `Repeat` stand in the start button's menu and in `All settings` ▸ `When` ([Start](tasks.md#new-task-start)). The rule in words is a line of the card; it opens the editor in a 340 px popover, the editor 12 px from the popover's edges, and `×` returns to a start now. The main button becomes `Schedule`; `Repeat` says `Each run starts a new task.` beside the rule. Not offered when editing a task or relaying.
- Task menu `Repeat` (after `Duplicate task`) — a copy of the task on the page with `When = Repeat`.
- `File ▸ New schedule` and `New schedule` in the section open the page with `When = Repeat`.
- Agent: `create_task` with `start: 'schedule'` and `schedule: {rule, timeZone, missed}`. The card `New task` shows the rule description and `Each run starts a new task.`, buttons `Decline` and `Schedule` (no sheet option); the schedule exists only after the click, and the card folds into `Schedule created` with `Open schedule`. The blank takes only prompt, agent, repos and isolation. The session brief points the agent here for anything to do later, and a Claude session has no timers of its own ([session timers](agents-and-providers.md#session-timers)).
- The quick task has no schedule: `More options` opens the sheet.

<a id="schedule-notices"></a>

### Notifications from schedules

| Event                              | Center entry                                                                                                               |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| run started                        | info `Started a run` on the run task (written read for quiet schedules)                                                    |
| quiet run finished without changes | success `Run finished without changes`                                                                                     |
| run could not start                | error row titled with the schedule: `The scheduled run could not start. <error>`; also Slack `Scheduled run failed`        |
| slots missed                       | warning row with the missed count; with `Ask` — `Waiting for your answer: run once or skip.` plus the live `Needs you` row |

A run task that fails notifies like any task (`session.failed`).

<a id="later"></a>

## Later

- Slack buttons that go away as soon as a request is answered in the app; now they stay until someone clicks them.
- Answering plans, proposals and workers from Slack; they are answered only in Brigadir.
- Files attached to a thread reply reaching the agent; now only the reply's text is sent.
- `brigadir://` URL scheme registration, so Slack messages can carry `Open in Brigadir` and note links.
- Notion task reference in `📋 Task` once the task model has one.
- `schedule_*` MCP tools for agents.
- `Open at login` so schedules run without the app opened by hand.

<a id="non-goals"></a>

## Non-goals

- `UNNotificationSound` or `<audio>` in the renderer for sounds; bundled sounds.
- Raising the window on an event; modal alerts outside the app.
- Banners for ongoing states; a separate "×" on toasts.
- Waking the Mac (`pmset` needs root); a run per missed slot; a `scheduled` task status.
- Slack OAuth distribution (needs a server) and posting through a person-scoped Slack connector (no push for DMs to oneself).
- Notes inside project repos (they would end up in commits and agent worktrees); several chats or version history per note; a WYSIWYG note editor.
