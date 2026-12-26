# Autonomy

Autonomy says who answers at each decision point of a task: the person, the agent, Brigadir (the host) or an
[arbiter](#arbiter). It adds no step of its own. The plan, the plan review, the code, the reviews, the pull request and
CI run as [Reviews](reviews.md), [Crew](crew.md) and [Pull requests and CI](pull-requests-and-ci.md) describe them;
autonomy only changes who gives the answer the flow waits for. At the top level the person gets a pull request with its
review and a list of what was decided without them.

<a id="levels"></a>

## Levels

| Level  | `level`  | Line in the popover                                              | Ukrainian (name · line)                                                      |
| ------ | -------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Off    | `off`    | `Agents ask you at every decision.`                              | `Вимкнено` · `Агенти питають тебе на кожному рішенні.`                       |
| Light  | `light`  | `An arbiter settles review disputes; the rest asks you.`         | `Легкий` · `Суперечки ревʼю вирішує арбітр, решту питають тебе.`              |
| Medium | `medium` | `You approve the plan. Agents take it to the pull request.`      | `Середній` · `Ти погоджуєш план. Далі агенти самі доводять до pull request.` |
| Full   | `full`   | `Agents bring you a reviewed pull request.`                      | `Повний` · `Агенти приносять тобі pull request з ревʼю.`                      |
| Custom | `custom` | `Your own choices in Settings.`                                  | `Власний` · `Твій вибір у налаштуваннях.`                                     |

- **The default is Off:** the product as it is without autonomy.
- **Three places hold a level.** The global level (`autonomy.level` in Settings), a [project's](#project-level)
  (`autonomy.projects`) and the task's own (`task.autonomy`, `null` = follow). A task's level is its own when set, else its
  project's when set, else the global one. Below, «the global level» of a task is the one it follows: its project's or the
  global.
- **Custom** is the global [table](#settings) as the person edited it. A task set to Custom reads that table; there is
  no table per task.
- **A change applies to running tasks.** A change of the global level reaches every task that follows it, running ones
  included; a task with its own level keeps it. The change takes effect at once ([Changing the level](#change)).
- **Which tasks.** A GUI task: solo, [Auto](crew.md#auto) or a named crew's foreman with its workers (a crew runs at its
  root task's level), whose agent writes code: a read-only agent (a checker's role) runs at Off. A CLI task runs at Off: its agent's own terminal asks. A main-tree task runs at Off: it has no
  reviews and no pull request ([Points](reviews.md#points)). A reviewer, an arbiter and a worker have no level of their
  own. The [agent of a PR](pull-requests-and-ci.md#pr-agent) runs at Off for every point
  but [`prComments`](#pr-comments), which it reads at the global level.

<a id="points"></a>

## Decision points

Who answers at each point, per level. `You` is the person, `Brigadir` the host, `Agent` the task's agent (the solo or
Auto agent, or the foreman), `Arbiter` the [arbiter](#arbiter).

| Point                                                    | `point`           | Off | Light   | Medium   | Full     | Choices in Custom  |
| -------------------------------------------------------- | ----------------- | --- | ------- | -------- | -------- | ------------------ |
| [Plan approval](#plan)                                   | `plan`            | You | You     | You      | Brigadir | You · Brigadir     |
| [Open findings of the plan review](#disputes)            | `planDisputes`    | You | Arbiter | You      | Arbiter  | You · Arbiter      |
| [Gaps in the ticket](#gaps)                              | `gaps`            | You | You     | You      | Agent    | You · Agent        |
| [The agent's question](#questions) (`ask_user`)          | `questions`       | You | You     | You      | Agent    | You · Agent        |
| [Hiring workers](#hiring)                                | `hire`            | You | You     | Brigadir | Brigadir | You · Brigadir     |
| [A model outside the roles](#model)                      | `model`           | You | You     | Brigadir | Brigadir | You · Brigadir     |
| [Open findings of a code review](#disputes)              | `codeDisputes`    | You | Arbiter | Arbiter  | Arbiter  | You · Arbiter      |
| [A worker's question nobody answered](#worker-questions) | `workerQuestions` | You | Arbiter | Arbiter  | Arbiter  | You · Arbiter      |
| [Opening the pull request](#pull-request)                | `pullRequest`     | You | You     | Agent    | Agent    | You · Agent        |
| [A failed CI check](#ci)                                 | `ci`              | You | You     | Agent    | Agent    | You · Agent        |
| [The task budget](#budget)                               | `budget`          | You | You     | You      | Brigadir | You · Brigadir     |
| [PR review comments](#pr-comments)                       | `prComments`      | You | You     | You      | Agent    | You · Agent        |

- **Medium** keeps the plan with the person, together with what the plan review leaves open and the ticket's gaps:
  they are read with the plan. From the approved plan on, the work goes to the pull request without asking.
- **The [stop list](#stop-list)** asks the person at every level, Full included.
- **Permissions are not a decision point.** A permission request is answered as the session's mode says, at every
  level; autonomy never answers one ([Non-goals](#non-goals)).
- **When the answerer cannot answer** — no arbiter is available, the arbiter fails, there is no plan review — the
  point goes to the person as at Off, and the row of that point says why ([Rows](#rows)).

<a id="plan"></a>

### Plan approval

At Full, Brigadir approves a plan for approval or the root foreman's split when its [plan review](reviews.md#plan-review)
ends `passed`, or `accepted` by the arbiter. It sends the option `Approve plan` would send
([Plan for approval](chat-turns-plans-and-questions.md#plan-approval)), or `Start workers` for a split.

- A plan with no plan review — `Plan review` is `Off`, or no reviewer is available, or the review was stopped — waits
  for the person: a plan nobody else read is not approved by the host. The first such presentation after an approval
  journals `plan goes to you · no plan review` ([Rows](#rows)).
- A plan the person answered meanwhile (`Plan further…`, edits, chat) is the person's: the host approves only a
  presentation the person has not answered.
- The folded card reads `The plan is approved by Brigadir · <mode>`.
- **Brigadir's plan does not call the person.** While the host may still approve a presentation — its plan review is
  running, or is about to start — the plan for approval (and the split) sends no notice: no banner, no Slack `Needs
  you`, no Dock badge, no row in the notification center. The card stays in the chat, and the person may answer it. The
  notice goes out when the plan becomes the person's: the review ends `stopped` or `failed`, no review starts within
  15 seconds of the presentation, the plan goes to the person (`autonomy.returned`), or a review that `passed` leaves
  it unapproved for 15 seconds. The task's own level is read from its `autonomy.level` facts, the global one from
  Settings.

<a id="disputes"></a>

### Open findings of a review

What a review's closure check leaves open — findings still open and problems the fix brought in — goes to the arbiter
instead of the person ([The loop](reviews.md#loop), step 4; [The loop on a plan](reviews.md#plan-loop), step 4). The
arbiter rules on each open finding: `fix` or `accept` ([The arbiter](#arbiter)).

- **`fix`** sends the findings to the author as one batch, as `Fix {n}` does, headed `The arbiter ruled that N
  findings must be fixed…` with the arbiter's reason under each. The author fixes them; objecting again is not offered.
  Then one more closure check by the reviewer.
- **`accept`** records the finding as `accepted` with `acceptedBy: arbiter` and the arbiter's reason; its thread is
  resolved.
- **Again as often as needed.** Whatever the next closure check leaves open goes to the arbiter again. There is no
  limit on rounds; the task's [token budget](agents-and-providers.md#task-budget) bounds them.
- All closed or accepted → the review ends `passed`, or `accepted` when the arbiter accepted any finding. A review
  before the PR that the agent started then prompts it to open the pull request ([`review_before_pr`](reviews.md#before-pr-tool)).
- The person can still answer while the arbiter reads: `Fix {n}` or `Accept` in the strip cancels the arbiter's round,
  and the person's answer stands.
- **While the arbiter reads, nothing asks the person.** The closure check that hands the findings to the arbiter
  journals `task-review.verified` with `arbiter: true`. The strip, the review chip, the plan card and the step track show
  the review as running — spinner, no amber, `<N findings> open · <arbiter> reading`, `Fix {n}` and `Accept` as plain
  buttons ([Strip states](reviews.md#strip)); the sidebar keeps the task's working line; the task stays `working`; no
  notice, no Slack `Needs you`, no Dock badge. An arbiter that fails or is missing (`autonomy.returned` of
  `codeDisputes` or `planDisputes`) hands the findings to the person: the strip turns `Your call`, the task
  `needs-you`, and the notice `Review findings remain open` goes out.

<a id="gaps"></a>

### Gaps in the ticket

At Full, the plan review's `gaps[]` go to the author with the findings' batch instead of to the person: `Decide each gap
yourself: choose what the ticket most likely means, write it in the plan under "Assumptions", and record it with
record_decision.` A review that has gaps only sends them as a batch of their own, and the plan is presented again before
the host approves it.

- **How the batch of its own goes.** The waiting plan is answered with its reject option (a split: `propose_plan`
  returns the gaps as `review`) and the gaps run as the agent's next turn, before anything queued. A plan the agent
  presents again before that turn began is sent back once more with its reject option, so the turn ends and the gaps
  are read before the host approves.
- The journal gets `autonomy.decided` `{point: gaps, by: agent, ref: {kind: review, id}}` when the gaps go to the
  author, with the findings' batch or alone.

<a id="questions"></a>

### The agent's question

At Full, `ask_user` does not reach the person. The host answers the call at once with the error `No answer: this task
runs at Full autonomy. Choose what you would recommend, record it with record_decision, and go on.`, and journals
`question.requested` and `question.resolved` with `answer: null` and `by: autonomy`, so the chat shows the question
with the line `Decided by the agent`.

- A question about an action on the [stop list](#stop-list) reaches the person at every level: the agent passes the
  entry in `stop` ([`ask_user`](chat-turns-plans-and-questions.md#ask-user)). At a level that gives questions to the
  agent, such a question also journals `questions goes to you · the stop list`.
- A question the agent decides never notifies: the app's notice for `question.requested` waits a moment and is dropped
  when the question is already resolved.

<a id="hiring"></a>

### Hiring workers

At Medium and Full, Brigadir decides an Auto agent's hire by its [gates](crew.md#auto-gates), as it decides a hire of
testers ([Tests](crew.md#auto-tests)): no card, no `needs-you`, the parts as proposed. `crew-hire.json` carries
`byHost: true`; the chat shows the decided row where the card would stand, with `hired by Brigadir`. A task without a
worktree is already in one ([Worktree](#worktree)).

<a id="model"></a>

### A model outside the roles

At Medium and Full, `request_model` is answered as with `Any catalog model` on ([Another model](crew.md#auto-model)):
the names are checked against the provider's catalog and the role is added without a card. A call without a model name
returns `Name the provider and the model: this task runs at <level> autonomy and Brigadir answers without a card.`
A call without a provider is refused the same way. Without the app attached the card shows as at Off.

<a id="worker-questions"></a>

### A worker's question nobody answered

An [`ask_foreman`](crew.md#ask-foreman) question that escalates after five minutes, and a reviewer's question its author
left unanswered for five minutes ([A reviewer's question](reviews.md#reviewer-questions)), go to the arbiter instead of
the person. The arbiter reads the question, the asker's part (its prompt and acceptance criteria) and the files it
names, and answers with the text of the answer; the question ends `answered` with `answeredBy: arbiter`. The first valid
answer wins, as before: the foreman or the person may still answer while the arbiter reads.

<a id="pull-request"></a>

### Opening the pull request

At Medium and Full, the agent opens the pull request itself when its work and its checks are done: it calls
[`review_before_pr`](reviews.md#before-pr-tool), and opens the pull request when the review passes. `propose_review`
is not offered to the person at these levels.

- **The host knows the pull request** from the forge refresh, and after each turn of the agent that ends once the review
  before the PR passed or was accepted it looks for an open pull request of the task's branch in each repo with none
  recorded (`gh pr list --head`), so the pull request is known without the window. A new open pull request the app did
  not open, on a repo the task changed, journals `autonomy.decided` (`pull request #<n> opened by <agent>`).
- **The pull request's description** gets two sections after the agent's own text, written by the host
  (`gh pr edit --body`) when the review ends, when the pull request is recorded and again when a decision is added; a
  burst of changes is one edit. The sections sit between `<!-- brigadir:autonomy -->` and `<!-- /brigadir:autonomy -->`:
  an edit replaces only what is between the markers and keeps the rest of the description as it is; a start marker
  without its end loses only the marker, and the sections go after the text.
  - `Review`: the reviewer, the rounds, the review's end and each finding with its end (`fixed`, `accepted by the
    arbiter`, `accepted`, `open`).
  - `Decided without you`: every [decision](#decisions) of the task, oldest first, one line each with who decided
    (`Brigadir`, `the arbiter` or the agent).
  - The sections are written to every open pull request of the task while the level gives `pullRequest` to the agent;
    past GitHub's 65,536 characters they lose their last lines.
- The pull request opens ready for review, not as a draft: one the agent opened as a draft is marked ready when the host
  records it (a try that fails is repeated with the next description write). Merging it is on the stop list.

<a id="ci"></a>

### A failed CI check

At Medium and Full, the task's host watches the checks of each open pull request of the task (`gh pr checks`, as the
forge refresh reads them, [CI](pull-requests-and-ci.md#ci)). A failed check prompts the agent once per failed run, with
the text of `Agent fixes it` ([Failed step](pull-requests-and-ci.md#ci-failed-step)) and `Fix it, then commit and push
to the pull request's branch.`

- **When it reads.** When a pull request is recorded, after each turn of the agent, after the person answers a failure,
  and when the host starts with a pull request open; then every 30 s while a check runs and for 10 minutes after the
  last of these, so the runs of a push are seen. Nothing is read while the level gives `ci` to the person. The watch
  keeps the host from its [idle stop](architecture-and-platform.md#host-lifecycle) while it reads, and a pull request
  it finds merged or closed is recorded as such.
- **One fix per commit.** The host prompts when every check of the pull request's head has ended. The runs that
  failed together go in one prompt; each journals `autonomy.decided` (`CI fix <n> of 2 · <workflow>`). A run of the
  same commit that fails later belongs to the same fix. The prompt is journaled only once the host took it, so a
  prompt that could not be queued costs no try. A check outside the pull request's GitHub Actions has no run to read and
  is left to the person.
- **A fix that pushes nothing fails.** When the fix's turn ended and 10 minutes later the pull request's head still
  shows only the runs that fix was about, the fix failed: the same runs go into the next fix, or to the person after
  the second.
- **Two tries per pull request.** After two fixes the checks still fail, or a third run fails: each failed run goes to
  the person as `autonomy.returned` (`ci goes to you · two CI fixes failed`, with the run), the task is `needs-you`
  (also after a later turn of the host's own), and the agent is not prompted again until the person answers. The person's next message to the agent is the answer;
  the pull request then has two tries again, and a run already handed to the person is not prompted.
- A check that fails while the agent's turn runs waits for the turn's end; the host prompt queues like any message.

<a id="budget"></a>

### The task budget

At Full, the [budget question](chat-turns-plans-and-questions.md#budget-card) is answered `Finish turns, then stop`.
When the turns have ended, Brigadir commits the task's changes (the [commit message generator](git.md#commit-messages) over the
task's repos), pushes the branch and opens a draft pull request, or pushes to the task's open one, with the section
`Stopped at the budget` and the description's two sections. The task stays [held at its budget](chat-turns-plans-and-questions.md#budget-held)
and `needs-you`; raising the budget resumes it.

- **The turns have ended** when the task's own turn and every member's turn (a member's `task.json` reads `working`)
  are over; the host looks again at each turn's end and every 15 seconds meanwhile. A budget raised before that
  publishes nothing.
- **What is published:** the task's selected Git repos in its worktree — a repo the root points at is pushed first, and
  its failed push fails the whole step. A task without its worktree publishes nothing (its branch is the project's).
- **The section** `Stopped at the budget` names the budget reached and says that raising it in Brigadir resumes the
  task. It is added once to the description of an open pull request; a rewrite of the description keeps it. The
  host's `Review` and `Decided without you` sections follow as for the agent's pull request
  ([Opening the pull request](#pull-request)).
- **The journal** gets `autonomy.decided` `{point: budget, ref: {kind: budget, id}}` with the answer, and after the
  push `{point: budget, ref: {kind: pullRequest, id: <n>}}`, the row `stopped at the budget · draft pull request #<n>`.
  A commit, push or pull request that fails journals `budget goes to you · no pull request` instead. Either way the
  person gets the `needs-you` notice `The task stopped at its budget.`

<a id="pr-comments"></a>

### PR review comments

The [agent of a PR](pull-requests-and-ci.md#pr-agent) leaves each finding of a review with
`pr_comment` and says whether it is sure of it (`confident`). When the point is the agent's, a confident comment goes to
the pull request at once ([Comments in the PR](pull-requests-and-ci.md#review-posting)); every other comment stays a
draft of the person's review, as at Off. A [PR reviewer](bots.md#pr-reviewer-review) can further restrict direct posting.

- **The level** is its project's, else the global one: the agent of a PR has no level of its own. It is read
  at each `pr_comment`, so a change applies to the next comment. The agent reads no other point and gets no autonomy lines in its brief:
  the tool's answer tells the agent where each comment went.
- **The stop list** does not hold these comments back: `Comment on or review pull requests and issues` is for tasks
  that write code. The agent of a PR is there to comment on it.
- **No decision row.** A posted comment is its tool call's row in the chat and a row of the deck's
  [PR row](pull-requests-and-ci.md#review-deck); it journals no `autonomy.decided`.
- **Changing the level** hands nothing over: drafts already saved stay drafts.

<a id="stop-list"></a>

## The stop list

Actions the agent never takes without asking the person, at every level. The list is the person's to edit
([Settings](#settings)); it starts with:

| Entry (English)                                     | Ukrainian                                               |
| --------------------------------------------------- | ------------------------------------------------------- |
| `Merge a pull request`                              | `Злити pull request`                                    |
| `Push to the default branch`                        | `Пушити в основну branch`                               |
| `Delete branches, data, or files outside the task`  | `Видаляти branch, дані або файли поза задачею`          |
| `Run migrations on a shared or production database` | `Запускати міграції на спільній чи робочій базі`        |
| `Read, change, or send secrets`                     | `Читати, змінювати чи надсилати секрети`                |
| `Post or reply in Slack`                            | `Писати чи відповідати в Slack`                         |
| `Comment on or review pull requests and issues`     | `Коментувати чи ревʼюїти pull request та issue`          |
| `Send email or messages to other services`          | `Надсилати пошту чи повідомлення в інші сервіси`        |
| `Publish anything else outside the repository`      | `Публікувати будь-що інше поза репозиторієм`            |
| `Deploy`                                            | `Деплоїти`                                              |
| `Release a version`                                 | `Випускати версію`                                      |

<a id="stop-ask"></a>

- **Each entry has an `Ask` switch**, on by default. An entry switched off stays in the list, and the agent takes that
  action without asking, at every level above Off, whenever the task calls for it: with `Post or reply in Slack` off,
  a task told to answer in a thread answers there. The switch is the person's standing answer; it changes nothing
  else (the permission mode still guards the command).
- **The agent is told.** The session brief of every GUI task at a level above Off lists the entries whose `Ask` is on
  (English as typed; an entry the person wrote in Ukrainian is sent as is) and says: `Before any of these actions, ask
  the person with ask_user and pass the entry in stop, whatever the autonomy level. An action the person asked for in
  their own words — in their message to you or in a reply in this task's Slack thread — is already their answer: take it
  without ask_user. Ask when you would go beyond what they asked: another target, another branch, or an action they
  did not name. Brigadir itself holds the plain commands it recognizes as one of these actions (gh pr merge, a git push to
  the default branch, a deploy) until the person allows them on a card, also when they asked for the action. A denied
  command is their answer: do not reach the same result another way.` The entries switched off follow
  under `No need to ask before:`, so a broad entry (`anything else`) does not take them back. The list is read when the
  session starts; a change — an entry or a switch — reaches running sessions as a sentence at the head of the next
  prompt.
- **What the person asked for is answered.** «Merge it, then publish» in the chat, or the same in the task's Slack
  thread (only [allowed people](notifications-slack-notes-and-schedules.md#slack) reach the agent there), is the
  person's yes to merging and publishing: the agent asks no stop-list question about them. The host cannot check that yes,
  so a command it [holds](#stop-guard) still shows its card. A merge the person asked for
  that now needs another pull request, another branch, or a step the person did not name is asked about again.
- **`ask_user` with `stop`** always reaches the person, even for an entry switched off since the session was told; the
  card's header chip reads `Stop list` and the entry.
- **Entries the host cannot recognize stay an instruction:** migrations, secrets, every entry the person wrote or
  reworded. Settings marks them `Instruction only` ([Settings](#settings)).

<a id="stop-guard"></a>

### Commands the host holds

Before a GUI session's agent runs a shell command or calls an MCP tool, its pre-tool hook asks the task's host. A call
that would do what an entry with `Ask` on names waits on a card until the person answers. This holds at every level, Off
included, in every permission mode, and for the workers, reviewers and arbiter of a crew.

- **The card** is a permission card, `Permission: Stop list · <entries>`, with the whole command, `Allow`, `Allow in
  this task` and `Deny`. It waits without a timeout and notifies as every permission does; a notification offers `Allow`
  and `Deny` only. `Allow` is for this call only. To stop being asked in every task, the person switches the entry's
  `Ask` off, which the next command already follows.
- **`Allow in this task`** allows the call, and this task's agent is not held again for the card's entries, whatever the
  target, until the task ends, across restarts too. A plain `gh pr merge`,
  `glab mr merge`, `git push` without force, or an MCP call then runs with no question from the agent's own permissions
  either, alone or after a `cd`; anything else they still guard.
  Other tasks, crew workers and reviewers included, still ask. The answered card reads `Allowed in this task`. The
  agent's next prompt lists these entries under `No need to ask before:`
  ([The list](#stop-ask)). Words in the chat are no such permission: only the button is.
- **Deleting is allowed one call at a time.** A card about `Delete branches, data, or files outside the task` has no
  `Allow in this task`: one branch would open the way to a whole repository. A merge that also deletes its own branch
  (`gh pr merge --delete-branch`) is a merge.
- **Allowed**, the command runs with no second question from the agent's own permissions about the same call. **Denied**,
  the agent gets a refusal that tells it not to reach the same result another way. Stopping the turn takes the card down.
- **What is recognized**, by entry:

  | Entry | Held |
  | --- | --- |
  | Merge a pull request | `gh pr merge`, `glab mr merge`, GitHub's merge calls through `gh api` or `curl` |
  | Push to the default branch | `git push` whose target is the repo's default branch, or whose target the command does not tell; writes to it through GitHub's API |
  | Delete branches, data, or files outside the task | branches only: `git branch -d`, `git push --delete`, their API calls; also `gh repo delete` |
  | Post or reply in Slack | Slack's web API and webhooks through `curl`, tools of a Slack MCP server |
  | Comment on or review pull requests and issues | `gh pr comment`, `gh pr review`, `gh issue comment`, their API calls and MCP tools; not in a [review task](#pr-comments) |
  | Send email or messages to other services | MCP tools that send mail or messages |
  | Publish anything else outside the repository | `npm publish` and its like, `docker push`, `gh gist create`, `gh repo create` |
  | Deploy | the deploy commands of common platforms, `terraform apply`, `kubectl apply`, scripts and targets named `deploy` |
  | Release a version | `gh release create`, a pushed tag, release tools, scripts and targets named `release` |

  Commands are read as a shell splits them: after `&&` or `|`, in `$(…)`, `bash -c`, a heredoc given to a shell, behind
  `sudo`, `xargs` or `npx`. Text in quotes and comments is not a command.
- **It is no sandbox.** Not recognized: what a script or a program does inside, a command built from variables or piped
  into a shell, an alias, text typed into a shell that already runs, deleted files and data, a merge or a post made in a
  browser. Protected branches and limited tokens on the service's side are the lasting guard.
- **CLI tasks are not held.** Their own terminal asks ([Agents in the CLI](terminal-and-cli-agents.md)).
- **A hook that cannot reach the host refuses the call.** A session whose hook does not run journals
  `autonomy.unguarded`, once: Codex whose adapter cannot trust the hook, at the start; Claude Code with `disableAllHooks`
  in the person's settings, after the first command that ended unseen. The row reads `Commands are not held in this
  session · the stop list is only an instruction`.
- **How the hook gets there.** Claude takes it with the session's settings; Codex in the session's configuration, where it
  must also be trusted: the adapter records its hash in the person's Codex `config.toml` (`hooks.state`). The person's
  own hooks stay. Both run the [CLI relay](architecture-and-platform.md#pty-and-hooks) in its `guard` mode.

<a id="arbiter"></a>

## The arbiter

A fresh agent session that settles one thing: whether an open finding must be fixed, or what the answer to a worker's
question is. It reads only what the dispute needs and adds nothing of its own.

<a id="arbiter-who"></a>

### Who

Resolved when a dispute starts, by the rules of [Who reviews](reviews.md#who), with one more condition: a provider other
than both the author's and the reviewer's.

1. **The setting**, when set: Settings ▸ Agents ▸ Customize per action ▸ `Reviews` ▸ `Arbiter` (action `arbiter`),
   inherited entry `Auto`.
2. Otherwise **a provider other than the author's and the reviewer's**, enabled, installed and signed in, with its
   default model and effort.
3. Otherwise **a provider other than the author's**.
4. Otherwise **a fresh session on the reviewer's provider**.
5. Otherwise nobody: the dispute goes to the person, and the strip says `No arbiter is available: <reason>`.

A provider that cannot read now is passed over as for reviewers. The arbiter is named `Arbiter · <provider>`.

<a id="arbiter-session"></a>

### Its session

- A worker task of the task, like a reviewer ([Reviewer sessions](reviews.md#reviewer-sessions)): `readOnlyAgent`,
  isolated in a worktree on `<task branch>-arbiter`, its tree set to the snapshot of the round in dispute, writes
  refused. Its task is titled `settles a dispute` and stays a service row under the task's card.
- **One session per dispute round**, ended when its ruling is in; its worktree and branch go as a reviewer's do.
- **What it reads:** the task's prompt; per open finding its text, place and kind, the author's objection
  (`review_reply`), the reviewer's reason it is still open, and the diff of the files the finding names
  (`read_diff`, one file at a time); for a plan, the plan's revision and its diff (`read_plan`). It may read the
  files of its tree and run commands that change no files, as a reviewer checks a doubt. It has no project commands, browser or
  simulator tools.
- **Its node** joins the task's crew as a reviewer's does (a foreman's crew, else the review crew), with an id
  `arbiter-…`, and checks nothing. Its first prompt is the [standby prompt](reviews.md#standby); the round's prompt follows
  once its tree holds the snapshot. `crew-arbiters.json` in the task's folder keeps each round (open ones, and the last 20 that ended), so a
  restart finds the round it sent. After a restart the host makes good what the stop cut: a prompt marked sent that the
  arbiter's session never took, or whose turn the stop cut, is sent again, a second prompt the stop kept from going goes, a turn that ended while no host listened is counted, a round the review
  started but the crew host never opened starts again (one the crew host saw fail is the person's), a question escalated just before the stop goes to the arbiter,
  and a ruling the review kept before its effects gets them — its journal lines if the stop cut them, and the fix batch
  that never reached the author.
- **The prompt** (English, rule 12): `Settle the open findings of the <point name> of task <id> (reviewId …, arbiterId
  …). For each finding decide: fix (the finding names a real defect the change must not ship with) or accept (the
  change may ship as it is). Judge only these findings; do not raise new ones.`, the task's prompt, what to read, the
  findings with both sides' words, and the `rule` call to answer with.

<a id="arbiter-ruling"></a>

### The ruling

MCP `rule(taskId, reviewId, rulings)` — the arbiter's tool. `rulings` holds one `{findingId, ruling: "fix" | "accept",
reason}` per open finding, `reason` 1–1000 characters. The host refuses a ruling on a finding that is not open in this
review (`<id> is not an open finding of this review.`) and a call that leaves an open finding without a ruling (`Rule
on every open finding: <ids>.`).

- For a worker's question, the arbiter answers with `prompt_task(taskId, text, questionId)` as the parent would.
- An arbiter whose turn ends without a ruling is prompted once more (`Your turn ended without a ruling … Without a
  ruling the dispute goes to the person.`); a second turn without one sends the dispute to the person, and so does a
  session that does not start or stops. The point's row says `the arbiter failed`.
- **15 minutes.** A round with no ruling 15 minutes after its prompt went out (a question: no answer) goes to the
  person as a failed arbiter does: the host stops the arbiter's turn and the row says `the arbiter failed`
  (`It gave no ruling in 15 minutes.`, for a question `It gave no answer in 15 minutes.`). `crew-arbiters.json` keeps when the prompt went out (`dispatchedAt`), so a
  restart keeps the limit.
- The ruling answers the call with its counts; a call after the round ended (the person answered, or the dispute went
  to the person) is refused: `Nothing waits for your ruling: the dispute was settled or handed to the person.`

<a id="decisions"></a>

## Decisions without the person

Every answer autonomy gives instead of the person is a decision of the task.

- **The journal** gets `autonomy.decided` `{point, by: host | arbiter | agent, level, summary, ref, parts?, handover?}`: `point` is `null`
  for a decision the agent recorded itself (`record_decision`), and only then (with `by: agent`); `level` is the task's level then; `ref` names what was
  decided — `{kind, id}` for a plan, a review (with its `findings`), a hire, a model, a question, a worker's question, a
  pull request, a CI run or the budget, and `{kind: decision, topic, decision, reason}` for the agent's own record.
  `summary` is one English line made by the host (the topic, for a record) for the pull request's description; the row is
  drawn in the interface language from the ref and `parts` (rule 8): a pull request's ref carries its repo (`scopeId`)
  and link, a CI run's its repo, link, pull request, `workflow` and `attempt` (the fix's number of the two); `parts`
  carries `count` (the gaps sent, the workers hired), `name` (the model chosen, the worker answered) and the arbiter's
  `provider` with its ruling's `fix` and `accept` counts. A journal without `parts` is read back from the summary's known
  shapes; a summary of another shape is shown as written. `handover: true` marks a decision that waited for the person and was
  handed over by a change of the level ([Changing the level](#change)).
- **Back to the person.** A point the level gives away that goes to the person after all journals `autonomy.returned`
  `{point, level, reason, ref?}` — `reason` one of `no-arbiter`, `arbiter-failed`, `no-plan-review`, `stop-list`,
  `ci-failed`, `no-pull-request`; `ref` names what waits for the person, never a decision — and its row says why
  ([Rows](#rows)). The task is `needs-you` while its agent is idle.
- **`record_decision(topic, decision, reason)`** — a person tool of the solo, Auto and foreman agents, offered from the
  first session at every level (the tool list never changes in a session). `topic` ≤ 200, `decision` ≤ 2000, `reason`
  ≤ 1000 characters. `whenToUse` (English): when you choose something the person would otherwise be asked — a gap in
  the ticket, a question you were told to decide yourself, an assumption the work depends on. It journals
  `autonomy.decided` with `by: agent` and returns `{recorded: true}`.
- The pull request's `Decided without you` section lists them ([Opening the pull request](#pull-request)).

<a id="rows"></a>

### Rows in the chat

A decision is a service row (`gauge` glyph) at the place of the point it answers, after the point's own row:

| Point                    | Row                                                                         |
| ------------------------ | --------------------------------------------------------------------------- |
| Plan approval            | `plan approved by Brigadir · after the plan review`                         |
| Open findings            | `arbiter · <provider> · fix 2 · accept 1`; expanded: each finding with its ruling and reason. Before the ruling `arbiter · <provider> · arbiter reading`, then `cancelled by you` when the person answered first |
| Gaps, the agent's question, `record_decision` | `decided by <agent> · <topic>`; expanded: the decision and its reason |
| Hiring, a model          | `hired by Brigadir · 2 workers`, `model <model> · chosen by Brigadir`        |
| A worker's question      | `arbiter answered <worker>`                                                 |
| Pull request, CI         | `pull request #<n> opened by <agent>`, `CI fix <n> of 2 · <workflow>`       |
| Budget                   | `stopped at the budget · Finish turns, then stop`, then `stopped at the budget · draft pull request #<n>` |
| Back to you              | `<point> goes to you · <reason>` (`no arbiter is available`, `the arbiter failed`, `no plan review`, `the stop list`, `two CI fixes failed`, `no pull request`) |

- **The arbiter's row** unfolds to the ruling its round journaled (`task-review.arbiter` `ruled`, the last one of the
  review before the row): each finding's text, `fix` or `accept`, and the arbiter's reason. A finding the task's reviews
  no longer keep reads as the ruling's `title`.
- **Find in the chat** matches the rows as they read, in the interface language ([Find in view](chat.md#find-in-view));
  the arbiter's row also by its findings' texts.
- **Where each row points.** The plan's `ref` is the plan request (or the split); the folded card that `ref` names
  reads as the point says (`The plan is approved by Brigadir · <mode>`, `Answered by Brigadir`, `Decided by the agent`),
  or `Handed over: autonomy <level>` with `handover`.

<a id="change"></a>

## Changing the level

- **What waits moves.** When a task's level changes, a decision that waits for the person and that the new level gives
  to someone else is handed over at once: a hire card is decided, a model card answered, open findings go to the
  arbiter, an escalated worker's question goes to the arbiter, a plan at Full is approved when its review allows it, a waiting `ask_user` at Full is answered as
  [above](#questions), a waiting budget question at Full is answered `Finish turns, then stop`. Its card folds with
  `Handed over: autonomy <level>`; the arbiter's answer to what waited journals its decision with `handover`. Findings
  or a question the arbiter could not take (no arbiter, or it failed) go to it again only after a later change of the
  level or of the Custom table; a worker whose question the arbiter takes stops showing `needs-you` unless another of
  its questions still waits for the person. A lower level takes nothing back: what the arbiter or the host has started ends as
  it started, and the next point follows the new level.
  - A hire card handed over is decided by its gates and becomes the host's (`byHost: true`); a model card is answered
    only when the agent named its provider and model, else it keeps waiting for the person.
  - A change made while the task's host was not running is handed over when the host starts.
- **The agent is told.** The first prompt after a change carries a sentence at its head: `Autonomy is now <level>:
  <what changes for you>` (open the pull request yourself or not; decide questions yourself or not). The session brief
  states the level the session starts with. A change of the Custom table counts as a change of the level; a rise from
  Off lists the stop list with it. A steered prompt is a next prompt too. The task's folder keeps `autonomy.json` — what
  the agent was told last — so a change made while the task's host was not running reaches the agent's next prompt too;
  a resumed session with nothing kept and no system prompt that carried the brief gets the brief's autonomy lines with
  its next prompt, above Off.
- **One command changes a level** (`setAutonomy` of the bridge): with a task, that task's own level (`null` follows the
  level above it) — through its host, or into `task.json` and its journal while no host runs; with a project, that
  project's (`null` follows the global one); without either, the global level.
  A crew member's task has no level to change.
- **The journal** gets `autonomy.level` `{level | null, by: person, scope: task | global}` on the task when its own level
  changes, and on each following task when the global level changes while the task runs (its host is up). A task created
  with its own level journals it with `start: true` ([A task's own level](#task-level)).
- **A rise to Medium or Full of a task without a worktree** moves it into one first ([Worktree](#worktree)).

<a id="worktree"></a>

## Worktree

A task at Medium or Full runs in a worktree: its pull request needs a branch of its own, and its work does not sit in
the person's checkout.

- **At the start.** The New task page switches `Isolation` to `Worktree` when the task's level is Medium, Full, or a
  Custom table where `pullRequest` is `Agent`, as it does for `Auto` ([Parameter rail](tasks.md#sheet-rail)): when the
  level is picked, and when an edit or a duplicate opens with such a level and `No isolation`. An edit whose launch
  settings are locked ([Backlog edit](tasks.md#backlog-edit)) keeps its isolation: the move below covers it at run time.
- **A running task without one** — started with `No isolation`, or raised later — is moved before its next turn by
  [Moving into a worktree](crew.md#auto-move) (steps 2–8; in place of the hire, a sentence at the head of the agent's
  next prompt says where the task now runs). A move that fails leaves the task in place at Light, journals
  `autonomy.level` `{level: light, by: host, scope: task, reason: no-worktree}` and tells the person with a `needs-you`
  notice (`The task could not move into a worktree and runs at Light autonomy.`). The move's row is `workspace.move`
  with `by: 'autonomy'` ([Move to a worktree](tasks.md#move-to-worktree)).
- The rule is one function of core (`autonomyNeedsWorktree`): Medium, Full, or a Custom table where `pullRequest` is
  `Agent`. The sheet's `Isolation`, the move and the Git check read it.
- A project without a git repository has no Medium or Full: those levels are disabled on its tasks with `Needs a Git
  repository.` A running task of such a project that the global level raises is treated as a failed move: it stays at
  Light with the same journal entry and notice. So is a task that cannot move by its role. The sheet's `As in Settings`
  names the level the task gets — Light where the global level needs a worktree — and an edit or a duplicate that
  carried such a level opens at Light, with `No isolation` where its launch settings are not locked. Whether the project
  has a git repository is read from the project now, not from the scopes the source task saved.

<a id="tile"></a>

## The rail tile

`Autonomy` stands at the [rail foot](sidebar.md#rail-foot), above `Talk to Brigadir`.

| State        | Look                                                                                    |
| ------------ | --------------------------------------------------------------------------------------- |
| Off          | glyph `gauge`, needle at the left end, `--fg2`                                          |
| Light, Medium, Full | glyph `gauge`, needle at 20 %, 60 %, 100 % of the arc, the needle and the filled arc in `--accent` |
| Custom       | the needle at the share of points the table gives away from the person                  |
| Hover, pressed, popover open, focus | as the other foot tiles                                        |

- **Hint:** `Autonomy · <level>` (`Автономність · <рівень>`).
- **The popover** (`ui/Popover` from the foot, `side="right"`, its bottom on the tile's): header `Autonomy` with `Esc`
  (`ui/PopupClose`); one list of the levels — a 16 px `gauge` glyph at the level's needle, the name (13 / 500) and its
  line (12 / 17 `--fg2`), a tick on the chosen one; `Custom` is listed only when the table was edited. Rows hover whole;
  Up/Down move, Enter picks. A pick applies at once and closes the popover. Footer: `Applies to running tasks too.`
  (11.5 `--fg3`) and `Customize…`, which opens Settings ▸ Autonomy.
- **The glyph `gauge`** is a drawing of its own in `ui/Glyph.tsx`: an arc of 250° with a needle, drawn at any share.
- The tile is in every section and layout; it has no count or dot.

<a id="task-level"></a>

## A task's own level

- **The New task page** has `Autonomy` in the card and in `All settings` ([Settings](tasks.md#new-task-settings)): a popup with the header `Autonomy` and `Esc`
  (`ui/PopupClose`, rule 14) whose first item is `As in Settings · <level>` — the level the task gets
  ([Worktree](#worktree)) — then the levels (Custom when the table exists). Not remembered per project. Schedules have
  the same group; Continue in a new task takes the task's level.
- **An existing task:** `Details` of the panel's [Status](task-window.md#panel-status) has the same popup, and the task context menu's `Board` group has `Autonomy` with the same items as radio items
  ([Task context menu](sidebar.md#task-menu)).
- **Where the level shows:** the chat's first row of a task with its own level reads `autonomy <level>`, from the
  `autonomy.level` with `start: true` journaled when the task was created (a CLI task, a checker and a main-tree task
  have none); it stays when the level changes. A change adds a row `autonomy <level> · from now on`. The sidebar card
  shows nothing.

<a id="project-level"></a>

## A project's level

- **Where it is set.** The [project's context menu](sidebar.md#project-menu) has `Autonomy` with radio items: first `As for all projects · <global level>`,
  then the levels, Custom when the table exists. Settings ▸ Autonomy has the same choice for every open project in the
  card `Projects`.
- **Who follows it.** Every task of the project without a level of its own, running ones included, and the
  [comments of a PR's agent](#pr-comments). `As in Settings · <level>` of a task names the level it gets from its project.
- Custom of a project reads the one global [table](#settings); the stop list is the same for all.
- A project without a git repository has no Medium or Full ([Worktree](#worktree)): its menu shows them disabled.

<a id="settings"></a>

## Settings ▸ Autonomy

A settings section of its own (`autonomy`, glyph `gauge`), after `Agents`.

| Card             | Rows                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------- |
| `Level`          | segments `Off · Light · Medium · Full` across the page without a card, `Custom` while the table is edited, and the level's line under them |
| `Projects`       | one row per open project: its name and a popup with its [level](#project-level); no card without projects |
| `Decision points` | one row per [point](#points): its name, and a popup of its choices (`You`, `Brigadir`, `Agent`, `Arbiter`) showing the chosen level's answer |
| `Stop list`      | one row per entry: its text, editable in place, and its [`Ask`](#stop-ask) switch at the end; `Delete` on the row's hover. An entry the host does not [hold](#stop-guard), with `Ask` on, reads `Instruction only` before the switch. Under the card: `Brigadir holds common commands for these actions until you answer. Scripts and unusual commands can pass.` At the end of the title's line: `Restore defaults` (the defaults, every switch on), `Add entry` (switch on) |

- A popup changed away from the chosen level's column makes the level `Custom`, and the table is saved as it stands.
  Picking a preset again keeps the Custom table for later; the popups then show the preset's column.
- The `Arbiter` row of Customize per action lives in Settings ▸ Agents ([Who](#arbiter-who)).

<a id="data"></a>

## Data

| Field              | Values, default                                                                               |
| ------------------ | --------------------------------------------------------------------------------------------- |
| `autonomy.level`   | `off` \| `light` \| `medium` \| `full` \| `custom`; `off`                                     |
| `autonomy.custom`  | an object with every `point` and its answer (`you`, `host`, `agent`, `arbiter`), or `null` before the first edit; `null`. A point missing from the object reads as `you` |
| `autonomy.stopList` | 0–32 entries `{text, ask}`: `text` 1–200 characters, `ask` a boolean; the eleven defaults, `ask: true` |
| `autonomy.projects` | an object of project id → level; no key — the project follows `autonomy.level` |
| `task.autonomy`    | a level or `null` (follows the global one); `null`                                            |

- `settings.json` holds the four `autonomy.*` fields (sorted keys, schema version, rule 10); a missing field reads as
  its default. The stop list is plain JSON the person may edit by hand; the next read takes it, keeping its
  entries' text on one line each, trimmed, cut at 200 characters, the first 32; an entry written as a plain string,
  or without `ask`, reads as `ask: true`.
- A Custom answer a point does not offer (`arbiter` for `plan`) reads as `you`, row by row in a hand-edited table.
  Custom with no table yet runs as Off.
- Journal events: `autonomy.level` (with `start` at creation), `autonomy.decided` (with its row's `parts`),
  `autonomy.returned`, `autonomy.unguarded` ([Commands the host holds](#stop-guard)) (rule 2: new kinds, nothing new required elsewhere). `Allow in this task` is the card's `permission.resolved` with `optionId: task`; the host reads the task's
  permissions from the journal. A host prompt that hands CI runs to the agent carries the turn marker `ci-fix` with its `attempt` and
  `pr`; the chat shows its decision row instead of the message. A CI run's ref also carries its commit (`sha`).
  `question.resolved` gains `by: autonomy`; `workspace.move` gains `by: autonomy`; `crew.hire.resolved` gains
  `autonomy: true` (with `hire`: a hire the level gave to Brigadir, not one of testers); a review's finding gains
  `acceptedBy` and `acceptedReason`; an `ask_foreman` question gains `answeredBy: arbiter`. The arbiter's round
  journals `task-review.arbiter` `{id, point, state: started | ruled | failed | cancelled, arbiter, provider, rulings?,
  failure?}`; with `ruled`, each ruling also carries `title`, its finding's text on one line (up to 200 characters), so
  the row names the finding after the review leaves the 20 a task keeps; the review keeps its latest round as `arbiter` ([Data](reviews.md#data)). When no arbiter is resolved
  there is no round, only `autonomy.returned`. A question of `ask_user` carries its optional `stop` (one line, 1–200
  characters).

<a id="later"></a>

## Later

- Holding the commands of CLI tasks.
- A level per project.
- The decisions of all tasks as one list, for reading what was decided without the person across a day.

<a id="non-goals"></a>

## Non-goals

- Answering a permission request. The session's mode decides it at every level.
- Merging a pull request at any level.
- A timeout that answers for the person: a point goes to the arbiter or the host because of the level, not because the
  person was slow. (The five minutes of a worker's question are its escalation, as without autonomy.)
- An arbiter that raises findings or writes code.
- A Custom table per task.
