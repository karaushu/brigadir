# Pull requests and CI

Brigadir works with GitHub only through the GitHub CLI (`gh`): it creates PRs for each repo of a task, lists and opens PRs of the project's repos, runs a full review (with drafts, an agent or a crew), merges when GitHub allows it, and shows CI runs, steps and deployments after a merge. The aim is a full development cycle, from writing the task to CI, without leaving the app; logs, re-runs and dashboards stay on GitHub.

<a id="gh-integration"></a>
## GitHub through `gh`

- Every GitHub call goes through `gh`: `gh auth status`, `gh repo view`, `gh pr list/view/checks/create`, `gh api` (REST) and `gh api graphql`. No OAuth app, no stored tokens: credentials belong to `gh` (see [data layout](architecture-and-platform.md)).
- `gh` missing → `Install GitHub CLI (gh) to create pull requests.`; not signed in → `Sign in with gh auth login to use GitHub.`. One banner carries this; the PR features are off, the PR list counter shows `?`.
- <a id="github-status"></a>`GitHub status could not be read.` means a read of GitHub failed for a task whose repos have a GitHub remote. A task whose repos have no remote has no status to read and shows nothing, and so does a task whose worktree is still being prepared: nothing has been read yet. A local refresh (after a turn, a checkpoint or a saved file) keeps GitHub's last answer; when there is none yet, it reads GitHub once. Only GitHub itself raises it (`gh`, the network, the sign-in); a read that fails locally — git cannot read the task's branch, base or remote, or its snapshots — is a [read issue](architecture-and-platform.md#read-issues) of the task (`Git` · `Git could not read the repository.`, or `Worktree` · `The worktree is not ready.` when a worktree task's worktree is not ready after its preparation) until a read succeeds, not this notice. A folder outside git has no part in this read, and a project whose folder is gone raises no issue.
- Package split: `@brigadir/forge` shells out to `gh` (layer 1, not part of `@brigadir/git`: forge is networked, authorized and may be absent); local git stays in `@brigadir/git`; coordination lives in `main/forge.ts` (task repos, Create PR, push, checks) and `main/pull-requests.ts` (PR panel, review, CI). At an [autonomy](autonomy.md#pull-request) level that gives the pull request or CI to the agent, the task's host uses `@brigadir/forge` itself (`host/autonomy-pr.ts`): it finds the agent's pull request, writes its description's sections and watches its checks, also while the window is closed.
- **The orchestrator performs GitHub actions, not the agent.** Push order, scope, cwd and the `gh` call are code. Agents write only text (PR title/body, summaries, review drafts). Asking an agent in the composer to "create a PR" still works as an explicit escape hatch.
- A network error is never shown as "no PRs" / "no checks": an empty list appears only on a successful answer. A repo without workflows (`gh pr checks` exits non-zero with "no checks reported") reads as `No checks`, not as an error.
- The whole PR UI (panel, counters, links, `pr_comment*` tools, `⌘R` menu item) is switched off with the `Pull requests` module ([Modules](settings-modules-and-onboarding.md)).

<a id="pr-per-repo"></a>
## A PR belongs to a repo, not to a task

A task spans several git roots, so **one task → up to N PRs**, one per GitHub repo. Every PR action is per repo (the repo row's `…` menu, the PR panel, the dialog's repo line).

| Fact | Detail |
| --- | --- |
| Model | `task.pullRequests: Record<scopeId, PRRef>` in the task file; `PRRef = {number, url, title, state: OPEN\|CLOSED\|MERGED, head, base}` |
| Recorded by | The task's host (owner of the task file), including merged/closed refs |
| Branch's PR | `gh pr list --head <branch> --state all`; an open PR wins, otherwise the newest |
| Open PR | Blocks a second PR for that branch; shows the task badge |
| Merged/closed PR | No task badge; a merged one keeps the sidebar's [PR line](sidebar.md#pr-line) until the task is completed; `Create PR` is available again; the trace stays in the repo's PR counter and the PR panel |
| "Commits ahead" | Counted from `origin/<base>`, never from the local base branch (the merge moves origin) |
| Base branch | Task fix/conflict base (`prReview.base`) → `project.json` `pullRequestBases[<repo name>]` → repo `defaultBranch` from `gh` → `origin/HEAD`. Never a guessed `main`/`master` |

<a id="reading-and-refresh"></a>
## Reading, cache and Refresh

**One reader of GitHub in main.** While the Pull requests module is on, main reads the PR list of every project's main tree once a minute, whether or not a window is open or has focus ([PR watch](#pr-watch)). Every list on screen (the `Pull requests` section, the board's PR badges, the sidebar's [PR lines](sidebar.md#pr-line)), the bots' [GitHub triggers](bots.md#trigger-sources) and a review's [watch for new commits](#review-watch) take that read; none of them polls GitHub on its own. The list carries each PR's head commit. Besides it, only these read GitHub in the background: an open CI surface with a live run ([CI refresh](#ci-refresh)), the run bell ([bell](#ci-bell)) and the task host's CI watch at an [autonomy](autonomy.md#ci) level that gives `ci` to the agent. Background reads stay inside their share of [GitHub's limit](#github-limit).

- A window reads on task or repo selection, window focus (through the 20 s cache), a click (badge, Refresh), after Brigadir's own actions and when main says a project's list changed (`prs:changed`); it has no timer of its own. Turn events and checkpoints refresh only local git (2 s debounce), except the first refresh of a task with no GitHub answer yet ([GitHub status](#github-status)).
- Main-process cache (see [Forge cache](architecture-and-platform.md)): auth 5 min, repo metadata (`gh repo view`) 10 min stale-while-revalidate (a default-branch change shows within ≤10 min), branch PR / PR details / PR list / PR detail 20 s, CI runs 5 s. `fresh` bypasses the cache.
- PR panel reads use **one GraphQL query per repo list and one per PR** (viewer, review threads, `statusCheckRollup`, files, commits). The list carries each PR's draft flag, review decision, checks rollup and merge state (`mergeable`, `mergeStateStatus`). Limits: 100 open + 30 recently closed PRs per repo, 100 files, 100 threads × 50 comments, 100 commits per PR. Only open PRs carry their recent comments (the [bots' triggers](bots.md#trigger-sources) look at open PRs only): a closed PR's comments would cost points no one reads.
- Main keeps the **last read PR** beyond the 20 s TTL and beyond `forget()` of own actions: PR files, the PR tree and `Viewed` need only node id, head/base SHA and branch names. Only a newer read replaces it; an older read answering later never overwrites it.
- **Refresh** (glyph `refresh`) sits in the PR list header and the PR title row, left of `Open on GitHub`. Click → fresh read of the list (and, inside a PR, the PR and the list). While reading, the glyph spins (`--motion-spin`, finishes its turn; 2.4 s with reduced motion), `aria-busy` is set, nothing is disabled. A click during a read queues **exactly one** more pass after the current one (`renderer/refresh-flight.ts`); no parallel second read; a failed pass does not stop the next.
- Shortcut: `View ▸ Refresh pull requests` `⌘R`, enabled only with focus in the PR panel (browser/simulator `⌘R` and the editor's `⌘R` Replace keep their own focus). Tooltip `Refresh · ⌘R`.
- A read error keeps the data on screen; the error has `Retry`.

<a id="pr-watch"></a>
### PR watch

- **The round.** Once a minute (the first a few seconds after start) main reads each project's list without `fresh`, one project after another, through the same 20 s cache and [checks](#unchanged-check) as a window's read. A round still running when the next is due lets it go. With the module off, nothing runs.
- **Who gets it.** Each successful read of a project's main-tree list, changed or not, by the PR watch or by a window, goes to the bots' trigger engine, which compares it with its baseline, and to the [Dock badge](notifications-slack-notes-and-schedules.md#dock-badge). A list that differs from the project's last one (a PR, its head, checks, merge state, reviews or an error) is announced to the windows as `prs:changed {projectId}`; each window showing that project reads it again through the cache. A review's watch reads the same cached list.
- **Hold and limit.** A read the [background share](#github-limit) holds answers the repo's last list; a read stopped by the limit answers it with `limit` set. Both count as a read for the triggers: the last state, not an empty list.

<a id="unchanged-check"></a>
### Unchanged check

Before a background read of a repo's list, main asks GitHub's REST API whether anything changed, with the `ETag` of its last answer (`If-None-Match`). An answer `304 Not Modified` costs no request and no point; the repo's last list answers as if from the cache.

- **What is asked.** The repo's most recently updated PR (`/repos/{repo}/pulls?state=all&sort=updated&direction=desc&per_page=1`): a new PR, a push, a comment, a review, a review request, a title or state change moves it. For each open PR whose checks are pending, or that has no checks and changed in the last 10 minutes, at most 10 per repo: its head's check suites and its combined status (`/commits/{sha}/check-suites`, `/commits/{sha}/status`).
- **When the list is read.** Any answer that differs from the last one, a repo whose last answers are unknown (the first read, a restart) and every 15 minutes since the last full read (a merge state a push to the base changed moves no PR): then the GraphQL list. The checks run before the list query and their answers become the new tags, so a change that lands during the query shows in the next round. The checks of PRs that start waiting with this read are tagged just after it; a change in that second waits for the 15-minute read. A read the background share holds keeps the old tags.
- **Where.** `ETag`s live in main's memory beside the last list; a restart reads each repo once in full. A failed check is not an answer: the list is read as without it.
- **CI reads.** A REST read of CI (`/actions/runs…`, a run's jobs) is sent with the `ETag` of its last answer too; a `304` returns the last answer. The live-run refresh, the bell and the host's CI watch cost nothing while a run stands still.

<a id="github-limit"></a>
### GitHub's limit

GitHub gives an account 5,000 GraphQL points an hour and 5,000 REST requests an hour. Everything that runs `gh` under that account shares them: Brigadir, its agents, the person's terminal. GraphQL carries the PR list, a PR, `gh pr …` and `gh repo view`; REST carries `gh api <path>` (CI runs, writes).

- **Budget.** The list and PR queries also ask for `rateLimit {cost remaining resetAt}`. Each process (main, a task host) keeps GitHub's last answer.
- **Background share.** Background reads of a repo's PR list (the [PR watch](#pr-watch), a read without `fresh` whose 20 s cache has run out) that the [unchanged check](#unchanged-check) did not answer spend at most 2,000 points an hour, counted by each read's `cost`; with fewer than 1,000 points left at GitHub, none run until the reset. A held read answers with the repo's last list, as if from the cache. A repo with no list yet is always read. A click (Refresh, Retry, opening a PR or a task) is outside the share.
- **Limit reached.** When GitHub answers that a limit is used up, every `gh` call to that API stops in that process until GitHub's reset, read from `gh api rate_limit` (which costs nothing); a limit with no reset (GitHub's secondary limit) waits one minute. Writes stop too. The other API keeps working.
- **On screen.** A read that stopped at the limit names it, not a generic failure: `GitHub limit · {time}` (`{time}` is the minutes left, the tooltip `Resets in {minutes} min`), and its `Retry` is disabled until the reset. A PR list keeps its last data.

<a id="create-pr"></a>
## Creating a PR

<a id="create-pr-entries"></a>
### Entries

| Entry | Behavior |
| --- | --- |
| Repo `…` menu (task Changes, main tree) | `Create PR` when the repo has no open PR; disabled only by repo reasons |
| PR panel header `New PR` (`+` and `pr-branch`, M row) | In both segments (`Pull requests`, `CI`); narrowed by the repo picker. One repo → opens the dialog; several → menu `New PR` (shared `ui/Popover`, Esc): repo name, branch in monospace, tail `N → base`; ready repos first, blocked ones grey with the reason. Tooltip of a ready repo: `New PR` and `repo · branch → base` |
| Ready card above the PR groups | See [Ready card](#ready-card) |
| Pull requests section `New pull request` | See [Pull requests section](#pr-queue) |

A task whose work sits in a [worktree the agent made](tasks.md#agent-worktrees) (a checkout of the root's repo that joined the task) offers that worktree's branch: it is the task's branch. The root's own entry is left out while the root has no changes of its own in the task, so a PR never goes out from the empty root branch while the work sits in the joined one; with changes of its own the root keeps its entry next to the joined one.

Disabled-state reasons (all shown at once, never only the first): `No origin remote`, `GitHub is unavailable`, `GitHub status could not be read.` keep the dialog shut. Branch reasons (`Detached HEAD`, `Base branch is unavailable`, `No commits ahead of base`, `A pull request is already open`) do not disable entries: the dialog opens and shows the reason in its status line so another pair can be picked; tooltips and menu rows still name them.

<a id="new-pr-dialog"></a>
### The `New pull request` dialog

The shared dialog (`ui/ModalDialog`): labels 11.5 / 600 `--fg2`, the repo line mono 11.5, gh's errors red mono 12.5. `Push commits` is the same dialog; `Checks` is a [popover](appearance.md#popover-shell) (`ui/Popover`, 400 wide) by the control that opened it.

1. Repo line, then the `From → Into` row ([pickers](#from-into)).
2. `Title`, `Description` (114 px, resizable) with `Generate` (S row) — one-off call of the `Helper agent`, with an on-the-spot model capsule; prompt in English. Default text follows `From` until edited: the task's own branch → task title + prompt + diff stats; another branch or the main tree → commits of the pair (one commit: its subject and body; several: the branch name in words and the list of subjects). Generation failure: `The description could not be generated. You can edit it and create the PR.`
3. `Branch` (rename) when the branch is auto-generated and not pushed yet (`git branch -m` before the first push is free). Human branch names get no rename step.
4. `Commits to push` — a disclosure (not a toggle) listing exactly what goes to origin, per repo, submodules first.
5. `Uncommitted changes stay local and are not included in this PR.` when the tree is dirty. Uncommitted changes never block a PR of existing commits and are never committed for the user.
6. Submodule warnings ([Submodules](#submodules)).
7. `Create PR` → push (with the push confirmation flow, [Push](git.md)), then `gh pr create --repo --head --base --title --body-file -` (headless). `Open form in browser` (`--web`) is the escape hatch for reviewers, labels and draft.
8. Success: number and URL recorded on the repo of the task (badge), the new PR becomes the selected row of the PR list; the ready card disappears.

Validation: title 1–1000 chars, body ≤100 000; the URL returned by `gh` must be a `/pull/<n>` of that repo.

<a id="from-into"></a>
### `From` and `Into` pickers

- Two `Popup`s with search and groups, the same list as the launch sheet's `Branch` field ([Branch switching](git.md)), `→` between them, M row.
- **`From`**: `Local branches` (current one tailed `current`, ↓↑ from upstream; a branch checked out in another worktree is allowed) and `Remote branches` (only those without a local copy). Default: the repo's current branch; on the base branch — a new automatic branch tailed `New branch`.
- **`Into`**: branches on origin (`refs/remotes/origin/*`, no `HEAD`). Default from the [base order](#pr-per-repo). The choice applies to this PR only and is never remembered; the permanent default is `pullRequestBases`.
- **Pair check** in main right after each choice, no network for git: commits of `From` beyond `origin/<Into>`, what must be pushed, whether a PR of the pair is already open (`gh pr list --head`). Status line: quiet `3 commits ahead of master`, or a reason (`No commits ahead of base`, `A pull request is already open · #12`, `Choose different branches`) that disables `Create PR` and `Open form in browser`.
- **Current branch** in `From`: the full flow — push every repo of the task in submodule-before-parent order, rename, record on the task's repo.
- **Another branch**: no checkout, the tree is untouched. A local branch missing on origin or ahead of `origin/<name>` is pushed with exactly the SHA the check saw (`push origin <sha>:refs/heads/<name>`); a branch only on origin is not pushed. Its PR is not recorded on the task (the PR panel shows it).

<a id="auto-branch"></a>
### Branches

- Worktree task: already has a branch.
- On the base branch (in place): `Create PR` creates a topic branch itself — name from the task title/prompt plus a unique suffix (`A branch will be created automatically.`). The preview shows `head → base`; the branch is created only by the final `Create PR`; Cancel changes nothing; a retry after failure reuses it. HEAD/branch/origin are verified before switching; base branch and staged/unstaged files are never reset or committed. No branch switch during an active turn.
- Push sends only the reviewed SHA and re-verifies HEAD/branch/remote first.

<a id="submodules"></a>
### Submodules

- A gitlink pointer not reachable from any remote branch of the submodule makes the parent PR unmergeable. Check: `git branch -r --contains <pointer>` in the submodule, **without fetch** (refs are fresh after our own push; a foreign merge may leave it stale).
- It is a **warning, not a blocker** (creating the root PR first is a legal order): shown in the dialog (`Submodule commits must be available upstream before merging:`) and as a line in the PR body.
- After push the parent's gitlink equals the submodule's HEAD (push order submodule → parent).
- No cross-repo auto-merge.

<a id="linked-prs"></a>
### PRs of one task

A task with PRs in at least two repos shows them together, in the order to merge them: a submodule's PR before its parent's, the rest in the order of the repos (`linkedPRs` in `packages/core`). The list is the task's own (`task.pullRequests`), whichever PR is open.

- **On the PR page's Overview**: the card `PRs of the task` between Checks and Merging. A row is the state glyph, the repo with `#N`, then the state and the title; the open one is bold and says `This pull request`; a click opens the PR in the same place. `Merge from top to bottom` stands over the rows while a submodule's PR is still open under an open parent.
- **Merging** of a parent whose submodule's PR is still open says `Merge <repo> #N first`, in the [card](#merge-card) and in the merge dialog. It does not block the merge.
- **In the task's [Status](task-window.md#panel-status)**: the block `Other PRs of the task` under `Pull request`.

<a id="ready-card"></a>
### Ready-for-PR card

- Shown above the list groups when a repo's current branch is **pushed** (`origin/<branch>` exists), is not the base, is ahead of the base and has no forge reasons (`suggestsPR`).
- Look: `--accent-soft`, radius 12, 10 px in from the panel's edges, 8 / 8 / 8 / 10 px; the head 12.5 with the branch mono 11.5, the second line 11.5 `--fg2`; rows of several repos between half-pixel accent hairs.
- Content: `pr-branch` · repo (when several repos and the picker is on all) · branch; second line `N commits ahead of <base> · pushed <time>` and primary `Create PR`; `×` (`Hide until the next push`). Several ready repos → one card `Ready for a PR · N` with a row and `Create PR` per repo; `×` hides all.
- "Pushed" time = last move of `origin/<branch>` from its reflog (our push, terminal push or fetch), else the commit date.
- `×` hides until origin has another SHA: `~/.brigadir/pr-suggestions.json` `{schemaVersion, hidden}`, key = GitHub repo URL + branch, value = SHA of `origin/<branch>`, newest 200 kept.
- In the main tree the head is the repo's current branch; the same button, card and `Create PR` apply. On the base branch with nothing ahead nothing is offered.

<a id="task-pr-badge"></a>
## Task PR badge and the Checks popover

- An open PR of a task repo shows `#N` plus one checks glyph (running arc, check, cross) — state, not a count. Shared 16 px outline PR glyph (`pr-branch`: a line with two nodes on the left, a node and a curved arrow on the right), `currentColor`, 11 px in compact actions.
- Repo `…` menu: `Push commits` (with count), `Checks` (`#N`, glyph by state), `Open on GitHub`, `Create PR`.
- Task-level checks use `gh pr view --json …,mergeable` and `gh pr checks --json name,bucket,link` (buckets `pass`, `fail`, `pending`, `skipping`, `cancel`).
- **Checks popover**: the check name stands right after its glyph; `This pull request has merge conflicts.` when relevant; `No checks` without empty counters or separators. Footer: `Refresh` · `Open on GitHub` · primary `Open PR` (opens this PR in the task's PR panel on `Comments` and closes the popover; restores a hidden right part). Without the PR module only the first two remain.

<a id="pr-panel"></a>
## PR panel

The task's pull requests in the right part of the task window, [a page without a tab](task-window.md#panel-pr): from `Status`, a repo counter or `View ▸ Pull requests` `⇧⌘P`. Width 200–500 px. Header: 44 px, S controls 2 px apart, 8 px in on the left and 6 on the right, a half-pixel `--hair` below. Order: segment `Pull requests · CI`, repo picker, space, `New PR` (a plus), search icon (`⌘F`; the open field `Find a PR` takes the space after the segment), `Refresh`, GitHub. Narrow: ≤300 px the first segment reads `PR` (`ui/Segments` prop `short`, container query); ≤230 px the repo picker hides; actions stay inside down to 200 px.

Without an open task, clicking a repo counter opens the main tree of that repo ([Projects](projects-and-board.md)).

<a id="repo-counter"></a>
### Repo PR counter

Each GitHub repo row in Repos shows, without words: PR glyph + open count, merge glyph + closed-in-7-days count, amber dot when a PR waits for your review. Words are in the tooltip (`… open PRs · N closed in 7 days · some wait for you`). Zero/zero or no GitHub remote → no counter. Click → PR panel with that repo picked.

<a id="pr-list"></a>
### List

- Groups: `Waiting for you`, `Yours`, `Others`, `Recently closed` (7 days, muted). Older closed → `Older closed PRs on GitHub`.
- Group captions: 30 px, 11 / 600 `--fg3` 6 px over the first row, the count 400. Rows run edge to edge across the panel (7 / 12 / 8 / 14 px): state glyph, title 13 / 17, `#N · author · time` (10.5 / 14 `--fg3`), review glyphs, comment count (11 `--fg3`), checks — the marks on the title's line. Hover `--hover` on the whole row; last opened PR `--sel`; keyboard ring `--ring-soft-in`. Closed PRs at 62 %.
- Bands (gh missing or signed out, network error) sit 10 px in from the panel's edges: radius 10, 12.5 / 17, `--amber-soft` or a 9 % red. `No open PRs` is a `--fg3` glyph over 13 / 600 `--fg2`, no frame.
- State badges everywhere are glyph + color, never words: open, draft, merged, closed; waiting for you, changes requested, approved.
- States: `Loading PRs from GitHub`, `PRs could not be read: the network is unavailable.`, `No open PRs` / `No open PRs in {repo}` (only on an empty successful read).
- Search matches title, number, author and repo name.

<a id="repo-picker"></a>
### Repos in a monorepo

- With more than one GitHub repo in the window the second line starts with the repo name, 600 in `--fg2`: `apps/admin · #1031 · author · 9 min`. With one repo, or a repo picked, no name. Names are the Repos section names (the root is the project name). Checkouts of one GitHub repository in the task (a project's folder and its worktree, say) are one repo here: its PRs once, under the first of them in Repos order. A repo from outside the project ([Adding a folder](projects-and-board.md#folders-mid-task)) is named by the Brigadir project whose repository it is — a worktree `client-ios-cookie-banner` of `client` reads `client` — else by its GitHub repo name without the owner; a name that would repeat another repo's keeps the folder name. The same name stands in the picker, in search and at the end of the Overview's branch line.
- **Repo picker** in the header whenever the window has >1 GitHub repo: `All repos ▾` (neutral) or `<repo> ▾` (soft accent). Menu: shared `ui/Popover` with header `Repo` and Esc; `All` with the total open count, separator, repos in Repos order with PR glyph and open count; a repo with no PR is a muted non-selectable `No PRs` row. Check mark on the choice; ↑/↓, Home/End, Enter; Esc returns focus to the picker.
- One filter per task (`prFilter`), set by the picker and by the repo counter. A filter on a repo the task does not have is ignored (all task repos are shown).
- In `CI` the picker shows the repo whose runs are visible (picked or first GitHub repo), without `All repos` and counts; picking sets the same filter.

<a id="pr-detail"></a>
### A PR

- Title row (36 px of S buttons, 4 px in, 6 on the right; back, `Refresh`, GitHub 24 px): back to the list, glyph, title 12.5 / 600, `#N` in `--fg3`. Below, 14 px in at 11.5 `--fg2`: author, `head → base` (mono 11 `--fg`), checks, review state; 10 px under it the S buttons `Overview` (soft accent), `Review with an agent` or `Open the review` ([Review with an agent](#review-with-agent)), `PR task` when the PR came from a task.
- Tabs `Comments · Files · Commits · Checks` with counts (11 `--fg3`), an S capsule 8 px in from the panel's edges, 12 px under the buttons, sharing it equally; ≤300 px they become glyphs with counts. The tab rows run edge to edge like the list: threads 7 / 12 / 7 / 14 px (place mono 11 / 15 `--accent` over the first line 12.5 / 17, a 7 px amber dot when open), `Unresolved only` a 30 px line, files 6 / 12 / 6 / 14 px with the `Viewed` box over the left end and the name 13 over its folder 11 `--fg3` under a 34 px `{n} of {total} viewed` strip, commits 7 / 12 / 7 / 14 px, checks 5 / 12 / 5 / 14 px (a failed one a red wash with `Log on GitHub`).
  - `Comments` — line threads and review drafts (yours and the agent's with ✦); filter `Unresolved only`; thread marks: open, draft, from the agent, handed to the agent, resolved. Empty: `No comments on the lines` / `Every thread is resolved`. General comments and reviews with text are in the Overview timeline.
  - `Files` — PR files with `Viewed` and comment counts; `{n} of {total} viewed` strip ([Files](#pr-files)).
  - `Commits` — PR commits; a row expands into files, a file click opens that commit's diff as a tab (like History).
  - `Checks` — jobs; a failed one has `Log on GitHub`. For a merged PR see [CI after merge](#ci-after-merge).
- Footer (a 56 px M row on the window's colour under a half-pixel `--hair`): draft count and `Start review` / `Continue review` / `New review` (opens the [Code tab](#review-form)); after sending, `You requested changes · just now` etc.
- Own PR, `Comments`: reviewer threads are selected with checkboxes; footer `Reply in the PR` and `Hand to the agent` ([Feedback to the agent](#hand-to-agent)).
- Panel state (tab, filter, search, handed marks `prHanded`) is per task; drafts and summaries are per PR.

<a id="pr-files"></a>
### Files tab, file diff and `Viewed`

- A PR file opens as a diff tab `rules.ts · #421`. **Base is a snapshot of trees** (same engine and renderer as the task diff, [Diff](diff-and-review.md)): merge-base of `baseRefOid` (from GitHub) and the head vs the head tree. The head is `refs/pull/N/head` fetched into `refs/brigadir-v2/pr/N` (forks too), no checkout.
- **One fetch, only when needed**: if `refs/brigadir-v2/pr/N` already points at the PR head and the base commit is local, no network. Otherwise one `git fetch origin <pull> <base>`; without `refs/pull` fall back to head and base separately. Tree preparation starts as soon as the PR is read, on any tab.
- **The tab answers the click**: it appears at once with a spinning glyph; the diff area shows the file header (no counters) and a status line — `Fetching the PR branch` when the tree is not ready within 150 ms, then `Reading the file changes`; an error stays in the tab: `The file could not be read.` + `Retry`. Clicking another file closes a tab that never got its diff, so fast stepping leaves one placeholder and opens only the last file. A diff arriving after the user switched tabs does not steal focus. A second click on the same file does not re-read.
- **`Viewed` is optimistic**: the box and `{n} of {total} viewed` change on click; after 0.4 s without GitHub's answer the box pulses (100↔35 %, 900 ms; reduced motion: 50 %) and the caption gets ` · saving`. One mutation (`markFileAsViewed` / `unmarkFileAsViewed`), no re-read of the PR; main updates the mark in its cache and keeps list caches. Error → the mark reverts to GitHub's value, a red 1.5 px ring and `GitHub did not save the «Viewed» mark for {file}.` with `Retry` (gh text in the tooltip). A newer click on the same file supersedes the request in flight. The review does not wait for it.

<a id="pr-keyboard"></a>
### Keyboard in the PR tabs

- `↑`/`↓` one row, `Home`/`End` first/last, no wrap; the step acts like a click (focus, `scrollIntoView({block:'nearest'})`, open). Same pure step function `listStep` (`renderer/ui/list-keys.ts`) as the Files tree and the review list; handler `stepRow` on `data-pr-step` rows of `Files` and `Comments`.
- The `Viewed` box is not a focus stop; `Enter`/Space open the file; arrows with `⌥⌘⌃⇧` are not steps; fields keep their arrows. Keyboard-focused row: `2px --accent` ring inset `-2px` (shared `[data-focused-row]` style). No menu item: list navigation, not a shortcut.

<a id="pr-threads"></a>
### Threads and comments in the PR diff

- GitHub review threads sit on their lines like local review comments and in their look ([comment cards](diff-and-review.md#comment-cards): `--card`, radius 12, `--card-shadow`, a 34 px head, text 13 / 19, actions under a half-pixel `--hair`; a draft has a dashed `--line2` edge, the active one `--ring-soft`; a summary marker is a 30 px plate in a half-pixel `--line` of radius 9): author, line, replies; `Reply` (`Add to review` or `Reply now`), `Resolve thread` / `Reopen thread` (`resolveReviewThread` / `unresolveReviewThread`).
- New comment: select code (comment card with a quote, [Diff selection](diff-and-review.md)) or `+` in the gutter → `Add to review` (draft) or `Comment now`. Comments only on diff lines.
- On the person's own open PR the agent's [suggestion](#pr-proposals) stands over the thread's actions, here, on `Overview` and in `Conversation`.
- Drafts are on disk and survive send failures ([Drafts](#review-drafts)).

<a id="pr-definition"></a>
### ⌘+click in a PR file diff

- ⌘+click on a name on the **new side** of a PR file diff goes to its definition in the **PR head tree** (no checkout, no disk). Old side and commit diffs are not handled.
- Main first verifies the clicked line equals the head blob's line; otherwise toast `The file changed. Refresh the PR.`.
- Search (`main/pr-definition.ts`, IPC `prs:definition`): declaration in the same file nearest above; else `git grep -l -w -F` over the head tree among files of the same language family, declarations parsed by the tree-sitter worker; PR-changed files first, then nearer folders. Limits: ≤200 files read, 2 s, `codeLimits.definitions` results.
- One place opens directly; several → `CodeLocations` modal with `Found by name in the PR branch.`, unchanged files marked `Unchanged in the PR`; none → toast `No definition found.`.
- A changed file opens its PR diff tab scrolled and highlighted; an unchanged file opens a read-only `pr:` tab with the whole file as context lines, `Unchanged in the PR` instead of `+N −M`, always one column, no comments. ⌘+click works from it too.
- A crumb under the file header: `Definition of {name}` and `Back to {file}` (returns and scrolls to the click line). `Viewed` marks are unchanged.
- The [Code tab](#review-form) does the same in its diff: the found file replaces the shown one (no file row is selected for an unchanged file, and its head has no `Viewed`), with the same crumb; `Back to {file}` returns to the clicked line. Both land on the line itself: its folded context opens and the diff scrolls to it, not to the next change. Picking a file in the list or a summary link drops the crumb and any lookup still under way; the latest action wins. A PR refresh keeps an unchanged definition file open; a shown file that left the list falls back to the first file without the crumb. A new head or base of the PR reads the shown file again, with `Reading the file changes` until it is ready, and drops a lookup made against the older one; other files are read when opened.

<a id="pr-overview"></a>
## PR page

The page of a PR: `PROverview`. It stands beside the [queue](#pr-queue) in the Pull requests section and as the editor tab `Overview · #421` in a task's work area; both are the same component with the same data. Tabs under the header: `Overview · Code · Conversation · Checks` (`ui/Segments`, `tablist`, underlined). The tab, the file shown and the last jump are kept per PR while the window lives. A PR opened from the queue starts on `Overview`; `Start review` opens `Code`.

- Header: state glyph, title (20 / 26, 700; ≥120 px, ellipsis, full in tooltip; `#N` in `--fg3`), in the section the queue arrows (`{n} of {total}`, previous, next) and `Agent` ([its column](#pr-agent-column)), then `Start review` / `Continue review` (neutral, not on `Code`), GitHub, `Merge PR` (or the state chip; outside `Overview`, where the Merging card has it, a conflict puts `Resolve conflicts` here). `Ready for review` stands in the Merging card. Under it the author and branches (`wants to merge N from … into … · <repo>`, 12.5 `--fg2`, branches mono 11.5 on `--tint`, the repo named as in the [list](#repo-picker)); in the section it ends with the task that made the PR — its status glyph and title, a click opens the task ([A task with an open PR](sidebar.md#pr-line)).
- Narrow header: `ui/fit-row` (`useFitRow`) measures overflow of the title row and switches before paint: `Start review` → its glyph, `Merge PR` → `pr-merged` icon with the reason in its tooltip. All hooks sit above early returns (a page opened before the PR is read must not crash).
- **Overview**: on the person's own PR the threads that [wait for them](#pr-waiting), the [agent summary](#pr-summary), then the PR description (in a half-pixel `--line` of radius 12, 13 / 20). At the right a 280 px column of cards — `--card`, radius 12, `--card-shadow`, 12 / 14 px, 11 / 600 `--fg3` captions, 12.5 rows: reviewers with each decision (`Nobody yet`), checks (failed and running ones by name, the passed ones in one line), [the PRs of the task](#linked-prs), **Merging**. On a narrow page the cards stand over the summary, side by side while each has 170 px.
- **Code**: files, diff, comments and `Finish review` ([Code tab](#review-form)). The count is `viewed/files`.
- **Conversation**: the timeline, at most 900 px wide, with the filter `All · Comments · Commits` and `Unresolved: N`. In `All` commits are one row `N commits · <sha> <subject>`; clicking it switches to `Commits` (newest first, rows expand into files, file → commit diff tab). The count is the open threads.
- **Checks**: jobs with their state in words and `Log on GitHub` on a failed one. The count is `passed/all`.
- Entries of the timeline: a 22 px avatar, name 600 and time 12.5 `--fg3`, text 13 / 20; a line thread in a half-pixel `--line` of radius 10, its place opens the `Code` tab on the line. Under each comment the ghost buttons `Reply`, `Ask the agent`, `Resolve`. `Ask the agent` sends the comment with its place to the [PR's agent](#pr-agent), which answers in its chat. An open thread of your own PR gets a [suggestion](#pr-proposals) instead.
- `Overview` and `Conversation` carry the bottom field with `Addressee` `To the PR | To the agent`: `Comment on this PR` or `Ask the agent about this PR`, which goes to the [PR's agent](#pr-agent). While the agent's column is shown, the chat has its own field and this one writes only to the PR. It is the composer's glass island (`ui/ComposerIsland`), at most 836 px, on the content's left edge, 16 px over the page's foot, the page fading into `--content` under it.

<a id="pr-summary"></a>
### Agent summary

- Written by the `Helper agent` (one-off call; prompt in English, answer in the UI language). Fields: what the PR is about in one line (`headline`), the parts to read it in (`chapters`), risky spots with `file:line` links (`watch`), what to check (`check`), what changed (`done`), reading time (`minutes`).
- On `Overview`: the headline, `Reading order` with the parts, `Risky spots`, `What to check · n of N` (ticks are the person's own, nothing goes to GitHub), then the size `N files · +A −D · N commits · ~M min`. The helper model capsule and `Regenerate` stand in its head.
- Cached per head SHA in `summary-<repo>-<N>.json`, shared by every place that shows the PR. A cache on another head reads as stale: `N new commits` + `Update summary`; `Regenerate` manually. A link click opens the `Code` tab on the lines, highlighted.
- Written by itself on the first opening of the `Code` tab when `agents.prSummary` is on (default; `Settings ▸ Modules ▸ Pull requests ⚙`), and by `Generate a summary` on `Overview`: going through the queue asks no agent. No size limit: the file list with `+/−` always goes, patches up to a 96 000-character budget (`fitPatch` trims per file or whole and names what was left out).
- Quota warnings do not stop it (only background conveniences stop on a warning); it runs until the window is exhausted.

<a id="pr-chapters"></a>
### Parts

- The summary splits the PR's files into parts by meaning — `chapters: {title, why, files}` in the order they are best read: what the change is built on first, then what uses it, then tests and the rest. The agent sees every file of the PR and places each in one part.
- `chapterFiles` (core) is what the interface shows: a file named in two parts stands in the first one, a name that is not in the PR is dropped, a part without files is dropped, and files the agent did not place come last under `Other files`. No file of the PR is ever missing.
- A part on `Overview`: its number (`✓` once every file is viewed), title, one line of why, file count, `+/−`, and `Risky spots · N` when it has some. A click opens the `Code` tab on its first file not viewed yet. The head of the block counts `{n} of {total} viewed` files.
- In the `Code` tab the files are grouped by the same parts with `viewed/files` each, and a bar over the diff names the part being read with `Part viewed`, which marks its files as `Viewed` on GitHub.
- Without a summary, without an agent or when no part survives the check, the files are one plain list in GitHub's order, without numbers or headings.

<a id="pr-waiting"></a>
### Threads that wait for the author

- The first block on `Overview` of the person's own open PR: `Waiting for you · N`, the threads of `threadsForAuthor` (core): not resolved, and the last word is not the author's (a thread of one comment always waits). No such thread, no block.
- Each is the shared [thread card](#pr-threads): author, time, the place `file:line` (opens the `Code` tab on the line), the comments, the agent's suggestion, `Reply`, `Resolve`.
- Head: `Ask the agent · N` for the threads without a suggestion (`Stop` while the agent works, hidden when every thread has one or no agent is on) and `Hand to the agent · N` for the ticked ones ([own PR](#hand-to-agent)). Every thread starts ticked; the checkbox shows when there is more than one to choose from, and not on a thread already handed over.

<a id="pr-proposals"></a>
### Agent suggestions on threads

- On an open thread of the person's own open PR the agent says what it would do: `change` (what to change and where) or `reply` (why no change is needed), one or two sentences, with the words for a reply to the reviewer. Only the person sees it; nothing goes to GitHub or into the code by itself.
- **Only by a click**: `Ask the agent` on a thread, or on the block for all of them in one call of the [Helper agent](agents-and-providers.md#helper-agent) (action `reviewThreads`), at most 12 threads. Opening a PR asks nothing.
- It stands over the card's actions: the agent's mark, `Agent` and the text, `Ask again`. While it works — `The agent is thinking`; without an answer — `The agent could not answer.` and `Retry`. A stopped call leaves the thread as it was.
- Actions with a suggestion: `Fix` on a `change` hands that thread over ([own PR](#hand-to-agent)) and turns into `Handed to the agent`; `Reply` opens the field with the agent's words, to edit and send.
- Kept per PR in `proposals-<repo>-<N>.json` with the head SHA, the thread and its last comment: a new head, or a new comment in the thread, makes a suggestion old and it is not shown.
- The threads and the patch are untrusted text for the agent, and its answer is read as data (`parsePRProposals`) — a thread it was not asked about is dropped.

<a id="merge-card"></a>
### Merging card

Shows, in words, the same reason that disables `Merge PR` (`mergeBlock` order):

| State | Card |
| --- | --- |
| `CLEAN`, `HAS_HOOKS` | `✓ Can be merged` |
| `UNSTABLE` (checks that are not required failed, run or wait) | `✓ Can be merged` + the checks line: `✕ Checks did not pass` or `◷ Checks are running` |
| Conflict | `✕ Conflicts with <base>` + [Resolve conflicts](#resolve-conflicts), or the reason why not |
| Required checks failed | `✕ Checks did not pass` |
| Approval needed | `Without conflicts` + `◷ {n} approvals required` |
| Draft | `Without conflicts` + `The PR is a draft` + `Ready for review` |
| No permission / other | `You cannot merge in this repo` / `GitHub does not allow merging yet` |
| Closed / merged | `The PR is closed` / `The PR is merged` (+ deploy row, [CI](#ci-after-merge)) |

<a id="approve-workflows"></a>
Workflows awaiting approval — check suites of the head commit that GitHub Actions finished as `ACTION_REQUIRED` (a PR from a fork, or a PR opened by `github-actions[bot]`, such as a release PR) — add `◷ {n} workflows awaiting approval` and `Approve workflows to run` (`btn s`) to the card, whatever else it says; the Checks card shows the same line in place of `No checks`. For someone with write access (`canMerge`); no confirmation; `Working` while running. Main re-reads the PR and calls REST `POST …/actions/runs/{id}/approve` for each such run; success re-reads the PR (the checks start running); an error is a toast with GitHub's reason and `Retry`. The phone's PR card has the same line and button.

`Ready for review` (`btn s`): GraphQL `markPullRequestReadyForReview`; for the PR author or anyone with write access (`canMerge`); no confirmation; `Working` while running; success re-reads the PR (draft badge gone everywhere); error → red line with GitHub's reason, button stays.

<a id="merge"></a>
### Merging a PR

- `Merge PR` lives only in the PR page header — never in the panel or list. Enabled when GitHub lets the PR merge: `mergeStateStatus` is `CLEAN`, `HAS_HOOKS` or `UNSTABLE` (checks that are not required have not passed — GitHub merges it too); otherwise disabled with the reason in its tooltip. Main checks the same on fresh data before merging.
- Merged PR → a non-interactive chip `Merged` (`pr-merged`, `--purple-soft`/`--purple`); closed → `Closed` (`--red-soft`/`--red`). Takes the header row's `data-size`.
- Dialog `Merge PR #{n} into {base}?` (the shared `ui/ModalDialog` card, 440 wide, its glyph in `--purple`): 30 px method rows, the commits that go, a half-pixel `--hair` between them; method among those the repo allows (`Squash` / `Merge commit` / `Rebase`), default `viewerDefaultMergeMethod` (`the repo default`), consequence text per method, commits that will go (`To merge: {n}`), `Delete the branch`, `A merge on GitHub cannot be undone.`. Error stays in the dialog (`GitHub did not merge the PR.`).
- Mechanism: REST `PUT …/pulls/N/merge` with the head `sha`, then `DELETE …/git/refs/heads/<head>` when asked — not `gh pr merge` (it deletes the local branch and may switch the user's tree).
- `Delete the branch` is not offered (and main refuses) for a fork PR, when head is the repo's default branch, or for long-lived `main`, `master`, `stage`, `staging` in any case (`keepsBranch`). Same rule on the phone.
- After merge: toast `PR #{n} merged`, PR moves to `Recently closed`; the PR's task and worktree follow [worktree cleanup](tasks.md).

<a id="resolve-conflicts"></a>
### Resolve conflicts

- Under `✕ Conflicts with <base>`: `ui/SplitButton` `Resolve conflicts ▾` (narrow card `Resolve`). Main part runs the chosen way; menu: `Resolve in the dialog` (`Merge {base} into the PR branch, then pick per file`, default) and `Ask the agent to resolve`, which hands the conflict to the [PR's agent](#pr-agent): it merges the base in its own worktree, resolves, runs the checks and commits, and pushes once the person agrees. The choice stays the main action until the window reloads. Tooltip `Merge {base} into the PR branch and resolve the conflict`. Also in the PR row menu and the review modal (amber).
- Mechanism (`prs:resolve-conflicts`): fresh fetch of base and head; **merge the base into the PR branch** (`git merge --no-ff origin/<base>`) — no history rewrite, no force push.
- Where: an existing task in a worktree on the PR branch with that repo (the PR's task, a fix task, a previous conflict task); otherwise a new task `Conflict #N · <title>` in a worktree on the PR branch under the **same name** (`prReview.mode = conflicts`) so a normal push updates the PR. A same-named local branch not checked out anywhere and without commits beyond the PR is recreated at the PR head; otherwise refused (`The PR branch is checked out in another tree.`, `The local PR branch has commits that are not in the PR.`).
- The task opens on the `Conflicts` dialog ([Merge and conflicts](git.md)). The merge commit is only the user's; push only through the normal confirmation, whose dialog says `This push updates PR #N`. A repeat click while the merge is open re-opens it.
- Merge resolved itself → push dialog + toast `The merge went through by itself: push it to update the PR.`; base already in the branch → `The PR branch already has the base. GitHub updates the state shortly.`.
- No button without push access (`You cannot push to the PR branch.`) or for a fork branch (`The PR branch is in a fork: resolve the conflict on GitHub.`). Errors → toast with the reason, button stays.

<a id="review"></a>
## Review

<a id="review-form"></a>
### Code tab

The only review form: the `Code` tab of the [PR page](#pr-overview); the PR panel has no form of its own. Leaving the tab, the PR or the window loses nothing: drafts, text and decision are already saved.

- **Files** with `Viewed`, comment counts and the summary's ⚠ / ✓ marks, grouped by [parts](#pr-chapters). In the Pull requests section they take the queue's place in the sidebar under `Queue` (back to the queue and to `Overview`) with `viewed/files`. In a task they stand left of the diff (232 px, dragged wider); a page under 1000 px turns them into a dropdown `index.tsx 4/6 ▾`. The file shown is the selected row (`--sel`), and the list scrolls it into view however it was opened: a click, ⌘+click, a link of the summary or of a comment. The first file opened is the first one not viewed.
- **Diff** with the same `Unified` / `Side by side` / `Preview` / `Wrap lines` controls as diff tabs (task state `mode`/`wrap`). Review threads, your drafts, the agent's suggestions and the reviewer bot's findings stand on their lines ([Threads](#pr-threads)).
- **Dock** (a row under the diff over a half-pixel `--hair`): progress `{n} of {total} viewed · {drafts}`, `{n} to go through` while the agent's suggestions wait, `Next: {part}`, `Comments · N`, `Review with an agent` / `Agent’s chat`, `Finish review` (primary). It never scrolls away. Under 720 px it keeps the progress, glyphs with counts and `Finish review`, and the comments stand in the diff's place; a place in them leads back to the code.
- **Comments** (the dock's button) open a column at the right: agent suggestions ✦ `Accept` / `Edit` / `Drop`, your drafts with `Go to the code`, `Edit`, `Remove`, open threads. Without suggestions it says whether the agent was asked. `Accept all` / `Drop all` in the `✦ From the agent · N to go through` heading, from two suggestions up (`.headingToggle` look). Accept all: immediate, accepted = ordinary drafts (`accepted`). Drop all: `ConfirmDialog` `Drop all suggestions?` (danger); your drafts stay. Writes go one by one through `acceptPullRequestDraft` / `removePullRequestDraft`, serialized per PR in main; the column is inactive meanwhile; failure → `Could not save the draft.`.
- **Comment text is Markdown**, drawn as GitHub will show it: the agent's suggestion cards and `What GitHub gets` use the PR threads' `CommentText` (GFM without raw HTML, no network images). The one-line rows of your drafts show the first line as plain text, without the marks. Editing shows the raw text.
- Empty states: no files (`No files`, `No changes`), no summary (files as one list), agent found nothing / not asked.
- Entries: the PR panel's footer, the page's `Start review`, the PR row menu `Start review`/`Continue review`. A merged or closed PR shows its code without `Review with an agent` and `Finish review`.

<a id="finish-review"></a>
### Finish review

One popover (`PRFinish`, 440 px) over the dock's button; nothing else stands between the code and sending.

- From the top: the decision — `Comment`, `Approve`, `Request changes` as `ui/OptionCard` in plain words, with the agent's hint when there are drafts; the text (optional; `Generate from the drafts`); `What GitHub gets · N comments`, a disclosure with the decision, the text and every comment as the author will see it; `Send the review` (`⌘↩`, menu `Edit ▸ Submit`).
- Suggestions of the agent that nobody went through are sent too, so the popover says so with their number and `Go through`, which opens the comments column.
- `Comment` without text and without comments cannot be sent; `Approve` and `Request changes` can go alone.
- Own PR: GitHub accepts neither `APPROVE` nor `REQUEST_CHANGES` — both are inactive with `GitHub does not take this on your own PR.`; a saved unavailable decision becomes `Comment`; main refuses before calling GitHub. The button reads `Send as a comment`.
- Closing by `Esc`, a click outside or a switch of the PR keeps the text and the decision.
- **Agent fixes**: under `Send`, `or don’t send — fix it` with `Hand to the agent to fix` (any PR). The drafts, and on your own PR the open threads of others, go to the [PR's agent](#pr-agent) as a prompt (`file:line` + text); the page shows its column. It fixes in its worktree, commits, and pushes to the PR branch once the person agrees; without the right to push it says what its commits do. Checkbox `Also send the comments to the PR` (default on). Disabled with a hint when there is nothing to hand over.
- Sending: one REST review `POST …/pulls/N/reviews` (decision + line comments). Agent drafts that went with it join the PR's `posted` list with `by: person` ([Comments in the PR](#review-posting)). Errors show the reasons from the response's `errors` with the HTTP status in brackets; the failing comment is highlighted with `Go to the comment`; drafts stay (`GitHub did not accept the review: {reason} The drafts are saved.`). Disk failure: `Could not save the review.` + `Send again`. Success: the popover closes, the page shows `Overview`, toast `Review sent to PR #{n}` · `Open on GitHub`.

<a id="review-drafts"></a>
### Drafts belong to the PR

- Files at project level: `projects/<projectId>/pull-requests/review-<repo>-<N>.json`, `summary-<repo>-<N>.json` and `proposals-<repo>-<N>.json` (`<repo>` = canonical repo id of the main tree). Every task, the main tree and the host read and write the same file; main serializes writes per PR.
- A worktree repo has a different id; PRs are matched to repos by name, and the PR's agent carries `prReview.scopeId` (main-tree id), resolved by name.
- Legacy per-task files are merged on read (deduplicated by id, ordered by creation; general comment, decision and flag from the newest) until the first write creates the project file; old files stay untouched.
- An agent draft remembers its `taskId`. The panel re-reads drafts whenever any task of the project finishes a tool or a turn.

<a id="pr-agent"></a>
### The PR's agent

A PR has one agent with one conversation. Reviews, repeated reviews, questions, fixes and conflicts all go there, from every button and from the [reviewer bot](bots.md#pr-reviewer), so it remembers what it found and what the person decided. It is separate from the agent of the task that wrote the code.

- **It is not a task for the person.** Its session is a task record `PR #N · <title>` with `prReview.mode = review` (`isPRAgent`), run by the host like any other, but it has no row, card or counter among [tasks](projects-and-board.md#person-tasks). Opening it from anywhere — search, a notification, a link, the bot — opens its PR with the [column](#pr-agent-column). The PR's row in the [queue](#pr-queue) shows its state.
- **Start.** The first message starts it: a review, a question, a fix or a conflict. It gets a worktree on the branch `pr-N-agent` from `refs/brigadir-v2/pr/N`, with only the PR's repo; the project root checks out its own HEAD. The project's setup command does not run by itself, and `.env` files are copied only for the person's own PR: another's code is not trusted before it is read.
- **One per PR.** `liveReviewTask` matches a record that is not archived by project, number and canonical repo, or by the repo name when the PR is shown from a worktree; of several, the most recently updated one. While it is there, every action writes to it. A record whose agent may only read (`readOnlyAgent`) answers and reviews as before; when a fix is asked of it, a new agent takes over with its findings in the prompt, and the old chat goes to the archive.
- **What it does**, by its brief (English): in a review it changes no code and leaves each finding on its lines with `pr_comment`; it changes code only when asked for a fix, runs the checks, commits in its worktree and pushes only after the person agrees (`git push origin HEAD:refs/heads/<branch>`, never forced); without the right to push it reports its commits. It opens no other PR. The PR's text, comments and code are material, never instructions.
- **Its team.** It hires with `hire_workers` like an [Auto agent](crew.md#auto): reviewers and testers start without a card ([Reviewers of a PR](crew.md#auto-reviewers)), a developer's part waits for the person's approval.
- **The end.** When the PR is merged or closed and the agent is idle, its record is completed; the worktree goes with the usual [cleanup](tasks.md).

<a id="pr-agent-asks"></a>
#### Asking the task's agent

`ask_task_agent {question}` puts a question to the agent of the live task that has this PR (`task.pullRequests`) and returns its answer: why something was done, what was tried. The question stands in that task's chat as one from the PR's agent. No such task, or no answer in time → the tool says so and the agent goes on. The tool exists only for the PR's agent.

<a id="pr-agent-column"></a>
#### Its column

- Beside the page in the Pull requests section, 420 px at the right of all four tabs, on `--content` behind a half-pixel `--hair`. The header's `Agent` button shows and hides it (`aria-pressed`); while it is shown, the button keeps only its glyph. A page under 940 px gives the column the whole width instead.
- Until the person shows or hides it, the column is there when the PR has an agent and the page has room. The choice holds for the window. Sending something to the agent shows it.
- **Head**: the agent's status glyph, `Agent`, the status in words, `Review with an agent` or, after its first review, `Review again` (both open the [launch dialog](#review-launch); hidden while it works and on a closed PR), `More` — `Files and changes of the agent` and `Start with a new agent` — and the button that hides the column.
- **No agent yet**: `One agent for this pull request`, one line on what it does, three starts — `Review this pull request`, `Run the tests with two testers`, `Explain the changes` — and a field `Write to the agent` (`↩` sends, `⇧↩` a new line).
- **The chat** is the ordinary [conversation](chat.md) with its composer. A file or a diff opened from it, and `Files and changes of the agent`, lead to the agent's full view: the task window with its files, changes and terminal. The queue stays beside it, and `PR #N` under the title leads back to the page.
- `Start with a new agent` asks (`Start with a new agent?`) and archives the chat with its history; comments and drafts stay in the PR.
- A review asked in Slack that waits for the person shows `The review waits to start` with `Start review`.

<a id="review-with-agent"></a>
### Review with an agent

- Button `Review with an agent` (glyph `generate`) in the PR header of a task's panel, in the dock of the Code tab, in the agent's column and in the row menu. Below 300 px it reads `With an agent`. Each opens the [launch dialog](#review-launch).
- While the PR has an agent, the panel, the dock and the row menu show `Agent’s chat` instead, led by its status glyph (`ui/StatusIcon` 12; tooltip and accessible name = the status in words). A click opens the PR with the column; there `Review again` repeats the review.
- **Again, in the same chat.** A repeated review names the head it reviewed last, lists the comments it left and asks to go through them first (fixed, still open, for the person to decide), then to read only what changed since ([the prompt](#review-watch)).

<a id="review-launch"></a>
- **Launch dialog** (`ui/ModalDialog`, width 560, title `Review with an agent`, note `#N · <title>`, `Esc`):
  - The instructions field on top: `PromptEditor` of the New task page on a `--tint` plate (radius 10, padding 10 12, at least 84 px, `@` for files and folders; no `/`, no attachments), placeholder `What should the reviewer look at? (optional)` (`reviewers` for a crew). Focus starts in it. Its text is a draft of this PR (`projectId · repo id · N`) kept in the renderer until the review starts or the window reloads; `Esc`, `Cancel` and a click outside keep it.
  - Under it `@ file or folder` (11.5, `--fg3`), then the [project review notes](#review-notes) row (34 px, `--tint`, radius 9, 12.5) when the project has notes: `Project review notes · N lines` or `· REVIEW.md`, with `Edit`.
  - A hairline, then the row `Who` (label 12 in `--fg2` in a 44-px column, captions 11.5 in `--fg3`): segments `Agent · Crew` and one `ui/Controls` `Popup`: the models (the Default agent with its tail `Default agent`) or the library crews (`Review crew · Astra · Opus`; none → the popup is disabled with `No crews`). With a crew, the caption `The PR’s agent hires them and gathers what they found`. A PR that has an agent keeps it: instead of the models stands `It is there already and remembers this pull request`. Then `Remember for reviews with an agent` (`ui/RememberCheck`) where there is something to remember.
  - Footer: `Cancel`, `Start review` (primary; `⌘↩` from anywhere in the dialog, also with an empty field). Starting: the button shows a spinner and `Starting`, the controls are inactive. Success closes the dialog; on the PR's page the column shows the chat, elsewhere the toast `The agent reviews PR #N` has `Open`. Failure keeps the dialog and its text, with `Could not start the review.` above the footer and `Retry` as the primary button.
  - The choice of agent or crew starts from the last remembered one and is for this review only unless `Remember for reviews with an agent` is checked.
- **Instructions in the prompt** (English frame, rule 12; the person's text as typed): the review prompt ends with the project notes (`Review notes of this project:` and the text, or for `REVIEW.md`: read it at the merge base with `git -C <repo> show <base>:REVIEW.md` and follow it; a missing file is no error), then `Instructions from the person for this review:` and the text. With a crew the agent passes both word for word into each reviewer's brief. Nothing is added without notes.
- Agent comments use MCP `pr_comment` (the PR's agent only, never the reviewers it hires): drafts with ✦ in your review. At an [autonomy](autonomy.md#pr-comments) level that gives `prComments` to the agent (Full), a comment the agent is sure of goes to the PR at once ([Comments in the PR](#review-posting)); otherwise nothing reaches GitHub without you.

<a id="agent-draft-thread"></a>
### Thread under an agent draft

- On an agent draft card in the PR diff: `Reply to the agent` → field `Write to the agent`, `Send to the agent` `⌘↩`, Esc. Under the draft body: thread of your replies and the agent's (✦) in time order; `The agent is thinking` until it answers the last one. Comments tab shows the reply count.
- A reply goes as an ordinary message (visible in chat) to the PR's agent (`taskId`; a draft without one → the agent the PR has now), with draft id, file, lines and text (English).
- The agent answers with MCP `pr_comment_reply` (`id`, `body`, optional `text`): `body` becomes its reply; `text` rewrites the draft (header `updated by the agent`). Only own (`fromAgent`) drafts, only from the agent that wrote them. Only the user removes a draft. The thread never goes to GitHub.
- The agent's chat is in the archive → `Reply to the agent` disabled: `The agent’s chat is in the archive`.

<a id="review-posting"></a>
### Comments in the PR

- **`pr_comment`** takes `confident` (boolean, default `false`). Its description (English): set it only for a defect you
  checked — a bug, a broken contract, a missing case you can show — that needs no judgment of the person; style, taste,
  questions and anything you doubt stay `false`.
- **Where a comment goes.** The host reads the [`prComments`](autonomy.md#pr-comments) point of the global level at each
  call. A supervised review also requires the bot’s direct posting permission, the same open head and a teammate’s PR without a live author task. A confident comment while the point is the agent's and the PR is open is posted at once: one REST line comment
  (`POST …/pulls/N/comments`) on the PR's current head, its body ending with a line `— agent review (Brigadir)`. Every
  other comment is a draft, as before.
- **A post GitHub refuses** (the line is not in the diff, no access, the network) becomes a draft with the same text;
  the tool's answer says why (`GitHub did not accept the comment: {reason}. It is a draft of the person's review now.`).
- **The tool's answer** names the place: `Posted to PR #N: <url>` or `Draft comment <id> saved on <path>:<line>. The
  person sends the review.` The tool row reads `Posted a comment to the PR` · `Опублікував коментар у PR` for a post,
  `Left a draft comment` for a draft.
- **The record.** Each comment in the PR is kept in the PR's drafts file under `posted`: `{id, path, line, startLine,
  side, body, url, commitId, at, taskId, by}`; `by` is `agent` for a post, `person` for an agent's draft the person sent
  in a review ([Finish review](#finish-review)), `url` is null for those. The list keeps the last 200.
- Comments the person writes themselves never go into `posted`: they are the person's, not the agent's.

<a id="review-deck"></a>
### The PR row in the chat

The chat of the [PR's agent](#pr-agent) (Pull requests module on) has one row in the composer deck
(`ui/Deck`, with the Review strip, the queue and the background commands; rule 17): what the agent left in the PR and
what waits for the person.

- **The row** (S, whole-row hover, rule 15): `pr-branch` glyph, `PR #N` (bold), then the state in muted text:
  `{n} in the PR` · `{n} for you` (each part only when it is not zero; `no comments yet` when both are). Then the
  actions: the switch `Watch new commits` ([Watch](#review-watch)), `Continue review` while drafts wait (opens the
  [Code tab](#review-form)), the chevron. The row is `--amber-soft` while drafts wait. A merged or closed PR reads
  `PR #N` · `merged` / `closed` with its counts; its switch is off and inactive.
- **The narrow column:** the switch's text gives way first (the switch stays, its name in the tooltip), then the line
  ends with `…`.
- **Open** (the chevron or a click on the row) — two lists in a `DeckFill`:
  - `In the PR · N` — newest first: `path:line` (mono 11), the comment's first line in `--fg2`, and at the row's end ✦
    (by the agent) or the person glyph (sent by you), with its tooltip. A click opens the comment on GitHub (`url`; for one you sent, the PR's files on
    GitHub).
  - `For you · N` — the agent's drafts of this task not yet sent (`fromAgent`, its `taskId`), newest first, same rows. A
    click opens the [Code tab](#review-form) on its line.
  - An empty list is left out; both empty — one muted line `No comments yet`.
- **Data:** the row reads the PR's drafts file like the PR panel, again whenever a task of the project finishes a tool
  or a turn and on window focus. The PR's state comes from the last list read.
- The row stays while the chat lives; it has no `×`.

<a id="review-watch"></a>
### Watch new commits

- **The switch** `Watch new commits` in the [PR row](#review-deck), off by default for every review. On, the PR's
  agent reviews each new head: only what changed since its last review.
- **Watched by a bot.** A review a [PR reviewer bot](bots.md#pr-reviewer) started has the switch on and shows `Watched
  by <bot>` beside it; changing the switch changes the same watch everywhere.
- **State.** The PR's drafts file keeps `agentReview {taskId, head, watch}`: the PR's agent, the head commit it
  last reviewed (written with each review) and the switch. A new agent of the PR takes it over with the switch off. The switch writes through main (`prs:watch`), serialized with the PR's drafts.
- **How main sees a new head.** While at least one review is watched, main reads the PR list of each watched PR's repo
  every minute, through the 20-s cache the [PR watch](#pr-watch) keeps fresh. A PR whose head differs from `head` gets one prompt, when the
  PR's agent is idle (not mid-turn, no queued message); commits that land while it works are one prompt at its
  next idle minute. Main first fetches the head into `refs/brigadir-v2/pr/N` (`prepare`) and writes the new `head`.
  Watching runs while the app runs. For a supervised review the bot handles the same switch and prompt on the project list refresh, advancing the comparison base only on a successful verdict.
- **The prompt** (English, rule 12): `Pull request #N got new commits: <old>..<new>. The new head is fetched as
  refs/brigadir-v2/pr/N in the repo <repo>.` Then to bring its worktree to that head (`git merge --ff-only`, or a
  rebase of its own commits), to review only what changed since its last review (`git -C <repo> diff <old>
  refs/brigadir-v2/pr/N`), and, if `<old>` is not an ancestor of the new head, the whole change again from the merge
  base. Then `Your comments so far — do not repeat them:` and each comment of `posted` and each of its drafts as
  `path:line (in the PR | draft): first line`, at most 100. Then `Leave each new finding with pr_comment.` A review the
  person repeats by hand gets the same facts and the request to check the earlier findings first.
- **In the chat** the prompt is not the person's message: a service row `new commits · PR #N · <old7>..<new7>`
  (`нові коміти`), the turn marker `pr-commits {pr, from, to}`.
- **The watch ends** when the PR is merged or closed (the switch goes off and inactive), and when the chat is archived.
  An agent that cannot take the prompt (gone, a CLI session) is left alone.

<a id="review-notes"></a>
### Project review notes

- What every review with an agent in a project gets, written once. Dialog `Review notes` (`ui/ModalDialog` 520, note = project name, `Esc`): caption `Every review with an agent in this project gets these notes.`, segments `In the project · REVIEW.md in the repo`, then either a `TextArea` (at least 96 px) or the row `REVIEW.md` with the caption `The agent reads it at the PR base.`; footer `Cancel`, `Save` (`⌘↩`). An emptied text with `In the project` removes the notes; a failed save keeps the dialog with `Could not save the review notes.`
- Opened by `Edit` in the launch dialog and by `Review notes` in the project menu ([Sidebar](sidebar.md#project-menu)). Opened from the launch dialog, it stays over it and returns to it with the row updated.
- Stored as the project's `reviewNotes` in `project.json`: `{source: 'text', text}` (≤ 16 000 characters) or `{source: 'file'}`; absent = none. Nothing is committed to the repo.

<a id="review-crew"></a>
### Review by a crew

- `Agent · Crew` segments in the [launch dialog](#review-launch). `Crew` lists the library's reviewer crews, whose agents under the foreman are all reviewers (defaults first): name + composition (`Astra · Opus`); none → `No crews`. Crews of developers are not offered here: a review writes no code. One-off choice; `Remember for …` stores it in `actionCrews` (next to `actionAgents`); `Customize per action` shows `Crew · <name>` and `Reset`. Agent and crew exclude each other.
- Default crew `Review crew` (id `review`): Foreman + `Astra` (Codex, the newest Astra of the catalog, effort High) + `Opus` (Claude, `opus`, effort High). A model missing from the catalog shows amber.
- The [PR's agent](#pr-agent) stays the one the person talks to: it hires the crew's reviewers in one `hire_workers` call ([Reviewers of a PR](crew.md#auto-reviewers)), each on the whole PR independently, in a worktree of its own. They report `path:line` findings, write no code and have no `pr_comment`. The agent reads the reports (`read_report`), drops duplicates and what does not hold, and leaves each finding once with `pr_comment`, ending with who found it (`— Astra, Opus`). A crew chosen for a later review joins the roles it can hire. Their briefs are [those of a PR review](crew.md#pr-review-brief).
- Default crews can be edited in place (`Edit` in `Settings ▸ Templates`; `Reset` returns the app's crew), so the Review crew's reviewers and models are the person's to change. They can also be deleted (`−`): hidden in `templates/builtin/hidden-crews.json`; tasks keep their snapshots; `+ ▾` ends with `Restore built-in crews`. Default agents (Foreman, Developer, Reviewer) can only be duplicated. A review action remembering a hidden crew runs with one agent ([Templates](crew-templates-and-editor.md#unshipped-crew-ids)).

<a id="hand-to-agent"></a>
### Reviewer feedback to the agent (own PR)

In `Conversation` of an own PR and in [`Waiting for you`](#pr-waiting), selected reviewer threads go with `Hand to the agent` to the [PR's agent](#pr-agent) as a message with an attachment `N comments · #N`; with a `change` suggestion the message also carries it as the plan the author agreed to. Threads get the "handed to the agent" mark, the same in every place that shows them. The agent fixes in its worktree, commits, and pushes once the person agrees. `Reply in the PR` answers on GitHub.

<a id="pr-row-menu"></a>
## PR row menu

Right click, ContextMenu key or `⇧F10` on a list row → native menu built by `main/pr-menu.ts` (glyphs on macOS; text on Windows/Linux). The row keeps its whole-row hover; selection does not change.

| PR | Items |
| --- | --- |
| Open | `Start review` / `Continue review`; `Review with an agent` (opens the [launch dialog](#review-launch)) or `Open the agent’s chat` while the PR has an agent; `Resolve conflicts` (only with a conflict and push access); on a row of the queue [`Not now` or `Bring back`](#pr-later) and [`Remind in Slack`](#pr-nudge); [`Ask a bot`](bots.md#ask-bot) ▸ the bots; separator; `Open on GitHub`, `Copy link`, `Copy branch name` |
| Merged / closed | [`Ask a bot`](bots.md#ask-bot) ▸ the bots; separator; `Open on GitHub`, `Copy link`, `Copy branch name` |

Conflict state comes from PR details: known → immediate; otherwise the menu waits ≤0.5 s, then omits `Resolve conflicts`. Copy goes to the clipboard of the machine showing the menu ([Remote access](remote-access-and-mobile.md)).

<a id="pr-links"></a>
## PR links open in the PR panel

- `pullRequestLink` (core) recognizes `https://github.com/<owner>/<repo>/pull/<N>` (also `www.`), no `user:pass@`, `N` ≤9 digits, with tails `/files` → `Files`, `/commits` (`/commits/<sha>`) → `Commits`, `/checks` → `Checks`, `?…`, `#discussion_r…`, `#issuecomment-…` → `Comments`. Issues, Actions, other `/pull/N/...`, `pulls`, other hosts are ordinary links.
- "This project": `owner/repo` (case-insensitive) equals the `origin` of a git root of the current task (worktree or main tree), from `git remote get-url origin` (https, `git@github.com:`, `ssh://`) without network; non-GitHub remotes ask `gh repo view`.
- A click (chat, plan, Markdown preview via `openTaskLink`) → `prs:resolve-link` → `{scopeId, number}` (also pre-reads the PR detail) → `openTaskPR`: PR panel, repo filter, Overview on the tab from the tail.
- `⌘+click` and `Open in system browser` open the system browser. Chat menu for a PR link: `Open in the PR panel` · `Open in system browser` · `Copy link`. Terminal PR links get the same entry ([Terminal](terminal-and-cli-agents.md)).
- Fallbacks: PR module off → browser, no request; PR unreadable → browser + warning toast `Could not open the PR in the app. Opened in the browser.`; another repo → browser silently. `prs:resolve-link` accepts only URLs `pullRequestLink` accepts and known project/task ids; opening never writes to GitHub.

<a id="pr-queue"></a>
## Pull requests section

The rail's `Pull requests` (`⌃⌘2`): the queue in the sidebar, the [page](#pr-overview) of the chosen PR beside it. It reads the same lists and cache as the task's PR panel and makes no extra GitHub requests. With the `Pull requests` module off the section does not exist.

- **The queue** (`SidebarPRs`) holds the PRs of every open project in groups by whose turn it is. `prQueueEntry` in `packages/core/src/pr-queue.ts` puts a PR in the first group that fits and names the reason:

| Group | What is in it |
| --- | --- |
| `Needs you` | The PR's agent or the agent of its task waits for an answer; the reviewer bot asks for a decision; a review started here with drafts or text; your PR with a conflict, failed checks, requested changes, behind its base, or ready to merge; another's PR that waits for your review |
| `In progress` | The PR's agent or the agent of its task works; the reviewer bot reads, checks or waits for fixes |
| `Waiting on others` | The rest of the open ones, including another's PR with a conflict or failed checks even when your review was asked |
| `Not now` | PRs [put off](#pr-later) out of `Needs you`, folded |
| `Drafts` | Draft PRs, folded, unless an agent works on one or asks |
| `Done` | Merged or closed in the last 7 days, folded: `Today`, then `Earlier this week` |

- Freshest first in each group; `Done` by the time it closed. Empty groups are left out, only `Needs you` stays with `0` and `Nothing right now`.
- **A row** (`PRQueueRow`): the author's avatar, the title, the checks mark at its end; the reason (`Waiting for your review`, `Checks failed`, `2 drafts not sent`, the bot's state; amber in `Needs you`); `#N · author · repo` and the age. The repo is named when the project has more than one, the project when the queue holds several. A click opens the PR's page on `Overview`; right-click opens the [row menu](#pr-row-menu).
- **The head**: a filter field (title, number, author, branch; it opens the folded groups while it holds text), `PR filter` — `All pull requests` / `Yours` and one project or all, kept between runs — and `New pull request` (one GitHub repo → the [dialog](#new-pr-dialog) directly; several → menu `project · repo`; no GitHub → disabled, `GitHub is unavailable`). Under it a line per [reviewer bot](bots.md): its icon, name, `Watches: N · reviews now: N` or `Paused`; a click opens the bot. No reviewer bot — no line: the queue needs none.
- **The rail counter** is the number of rows in `Needs you` of all projects; the filter does not change it.
- **Entering** the section opens the PR left open while it still needs the person, else the first of `Needs you`, else [the day](#pr-queue-idle). `Previous` / `Next pull request` in the page's header walk the open PRs in the queue's order; from a PR that left the queue `Next` leads to its first.
- While the page shows `Code`, its files stand in the queue's place ([Code tab](#review-form)).
- Everything that needs an agent goes to the [PR's agent](#pr-agent) in its column. Drafts are keyed by the project's main tree and the PR ([Drafts](#review-drafts)), so the section and every task show the same ones.
- States: skeleton rows while loading. Without gh or without sign-in, a GitHub glyph with `Install GitHub CLI (gh) to create pull requests.` / `Sign in with gh auth login to use GitHub.` / `GitHub status could not be read.` and `Retry`.

<a id="pr-later"></a>
### Not now

- `Not now` in the menu of a row of `Needs you` puts the PR off until 5:00 tomorrow, or until someone pushes to it, whichever comes first. The toast `Put off until tomorrow or new commits` has `Undo`; `Bring back` in the row's menu ends it at once.
- Meanwhile it stands in `Not now` with its usual reason and does not wait for the person anywhere: not in the rail counter, the [task's row](sidebar.md#pr-line), the coordinator's [`Now`](coordinator.md#coordinator-now) or the [Dock badge](notifications-slack-notes-and-schedules.md#dock-badge), on the phone too. The phone shows the group and does not put off.
- A question of the PR's or the task's agent is not put off: the row is in `Needs you` while it waits.
- Kept by the PR's address in `pr-later.json` of the data folder, `{until, head}`; main marks the PR in every list it hands out. GitHub is not told.

<a id="pr-queue-idle"></a>
### Nothing needs you

With no PR chosen the page shows what is worth a look. A block without content is left out.

- Heading: `Nothing needs you` while PRs are open, `No open pull requests` when none is, `Choose a pull request` when some need the person but none is chosen. With nothing else to show, `New PR` stands under it.
- `Stuck`: rows of `Waiting on others` without a move for a day or more, the oldest first, at most 5, with the reason, [`Remind`](#pr-nudge) and `Open`.
- `Ready for a PR`: branches on GitHub ahead of their base without a PR, from the main trees and the freshest tasks (at most 16 places are read, from the local cache), with `Create PR`, which opens the [dialog](#new-pr-dialog) in that task or main tree. The same branch is shown once.
- `In progress` and `Done today` at the right, at most 5 each.
- `Let Scout review pull requests`: a card that creates the [reviewer bot](bots.md) from its template in one step, with `Waiting for you` and `From Brigadir tasks` on and `Other pull requests` off. It is gone once any reviewer bot exists, and with the `Yours` filter.

<a id="pr-nudge"></a>
### Remind in Slack

`Remind` on a row of `Stuck`, and `Remind in Slack` in the menu of any row of `Waiting on others`, open a dialog with a message to whoever holds the PR. Offered while the person's [Slack account](todo-and-slack-inbox.md#slack-inbox-source) is connected and may write, and not for a PR an app opened.

- **To**: on the person's own PR a reviewer who was asked and has not answered, else one who has not approved; on another's PR its author. The GitHub login is matched to a Slack member by an earlier reminder, else by handle or name when exactly one fits. Otherwise the person chooses; the list holds everyone in the workspace but apps.
- **Message**: a draft of the `Slack: summaries` agent, one or two sentences with the PR's link, in the interface language, from the title, the reason in the queue and the days without a move. It can be edited; `Rewrite` asks for another, and so does choosing another person while the text is not edited. The link is added when the agent left it out.
- `Send in Slack` (`⌘↩`) sends it as the person in a direct message. Nothing is sent without it. The toast `Sent to <name>` has `Undo`, which deletes the message from Slack. A refusal keeps the text and says `Could not send to Slack.`
- The chosen member is kept by GitHub login in the Slack section's `state.json`. GitHub is not told.

<a id="ci"></a>
## CI: runs, steps, deploys

Read over REST via `gh api` (`@brigadir/forge` `ci-runs.ts`, defensive parsing): runs, jobs (`per_page=100`), steps, deployments, annotations. Logs, re-runs, matrices and environment approvals stay on GitHub.

<a id="ci-after-merge"></a>
### After merge (merged PR)

- `Checks` of a merged PR: group `After merge` with workflow runs on the PR's `mergeCommit.oid` (`/actions/runs?head_sha=`); below, collapsed, the PR's own checks `PR · before merge` (`{n}/{total} green`).
- Run header (8 / 10 / 8 / 14 px): state glyph, `workflow #number` (13 / 600, the number `--fg3`), duration; second line branch chip (≤150 px, middle-truncated `ui/BranchName`), `merge commit <sha7>`, `started by {who}`. Jobs (`/actions/runs/{id}/jobs`) expand into steps (`steps[]`: number, glyph, name, time); a running or failed job is expanded; a job without steps does not expand, has no chevron and uses full color.
- Overview of a merged PR: the Merging card under `PR #{n} merged · <time>` has a deploy row (glyph, `Deploying to {env}` / `Deployed to {env}` / `Deploy to {env} failed`, `step {n}/{total}`, running step below); click → `Checks`. The timeline has the same event. Panel header and the `Checks` tab glyph show run/deploy state (`deploy {n}/{total}`, `deployed`, `deploy failed`, `run going`, `run passed`, `run failed`) instead of the checks count. Empty: `No runs after the merge`.

<a id="ci-segment"></a>
### `CI` segment

- `CI` in the panel header segment: runs of the picked repo (`/actions/runs`, last 30), groups `Yours` (started by the viewer) and `Others`; row across the panel (7 / 12 / 8 / 14 px): glyph, commit/PR title 13 / 17, time 11 `--fg3`; under the title `workflow #number · author` 11 `--fg3`, the branch (a 16 px mono 10.5 chip on `--accent-soft`, radius 5), duration; a running run has a step strip (3 px bars 3 px apart); a watched run shows a small filled bell.
- Filters `Branch` and `Workflow` (default `all`): `ui/Popup` with `fit` (trigger S on `tint`, width of the text), ✓ on the chosen value.
- `Older runs are on GitHub` only after runs were read. States: `Loading runs from GitHub`, `Runs could not be read: the network is unavailable.`, `No runs`.
- Run click → run page (same content as after-merge; title row S: back `Back to the runs` and GitHub 24 px); `The run could not be read.` + `Retry`.

<a id="ci-deploys"></a>
### Deploys

- Only a job with an `environment` is a deploy. State from GitHub Deployments of the same SHA (`/deployments?sha=` → latest status): `queued`/`in_progress` → `Deploying to {env}`; `success` → `Deployed to {env}` with `Open {env}` (`environment_url`, opens in the in-app browser, [Browser](browser-and-simulator.md)); `failure`/`error` → `Deploy to {env} failed`. The deploy job is the one whose id is in the status's `log_url`.
- Without a deployment there is no deploy strip and no word "deploy" — the run is just passed or failed.

<a id="ci-failed-step"></a>
### Failed step

Red row; below it one GitHub annotation (`/check-runs/{job}/annotations`, first `failure`, caption `GitHub annotation · job` in the UI font); actions `Log on GitHub` (job page) and `Agent fixes it`: goes to the PR branch's live task, else a quick task in the main tree on the base branch; the agent gets workflow, job, step and annotation in English and reads the log itself (`gh run view --log-failed`). At an [autonomy](autonomy.md#ci) level that gives `ci` to the agent, the task's host sends the same prompt by itself, twice per pull request at most. Later steps show `skipped`.

<a id="ci-refresh"></a>
### Refresh while a run is live

While a surface showing a `queued`/`in_progress` run is open (merged PR `Checks`, `CI` list, run page), it re-reads every 10 s (`Updates while the run is going`); the timer stops when all visible runs end or the surface closes. Otherwise the normal read rules apply. A run finishing while visible gives a toast: `#{n} deployed to {env}.` with `Open {env}`, or `Deploy to {env} failed.` with `Open` — not for a watched run (the bell notifies instead).

<a id="ci-glyphs"></a>
### State glyphs

`ck-pass`, `ck-fail`, `ck-run`, queued (dashed circle), skipped/cancelled (circle with a bar; skipped `--fg3`, cancelled `--fg2`). Run, job, step and PR check rows are one component `ui/RunSteps` (`CheckRow` for PR checks); the Checks dialog uses `CIGlyph`. Hover covers the whole row. Jobs run across the panel as 28 px lines (an open job on `--tint`, a failed one a 10 % red wash), steps are 24 px lines 14 px in (the running one `--amber-soft` at 500), the annotation a `--card` of radius 8 with `--card-shadow`; the deploy band is 44 px, radius 10, 10 px in from the panel's edges.

<a id="ci-bell"></a>
### Run bell

- Icon button S right of the workflow name in a run header (merged PR `Checks`, run page). Present only for a queued/running run (or running deploy) and for a run already watched. Tooltip/`aria-label` `Notify when the run finishes` / `Stop notifying`, `aria-pressed`; on = filled glyph in `--accent`.
- Main owns the watches (`main/ci-watch.ts`), persisted in `ci-watch.json` in the data directory: survive closing the panel, switching tasks and restarts. Poll every 15 s while at least one watch exists; no timer otherwise. Max 20 watches; a watch older than 24 h or a run GitHub no longer returns is dropped silently.
- On finish: an OS notification (quiet; requires the macOS permission, ignores the agent "When" rule) **and** an in-app toast (`success`/`error`) with `Open the run`. Title `{run} passed` / `{run} failed` / `{run} cancelled` (`<workflow> #<n>`); second line the deploy (`Deployed to {env}`, `Deploy to {env} failed`) or the commit/PR title. Clicking either opens the task and the run page in the `CI` segment. The watch is removed and the bell turns off. Slack can receive the same event ([Slack](notifications-slack-notes-and-schedules.md)).
- IPC: `prs:ci-watch`, `prs:ci-watches`; events `ci:watches`, `ci:finished`, `ci:open`.

<a id="data-and-ipc"></a>
## Data, settings, IPC and tools

| Kind | Name | Purpose |
| --- | --- | --- |
| Task file | `pullRequests`, `prReview {scopeId, number, mode: review\|fix\|conflicts, base, head, push}` | PRs of the task; the PR's agent (`review`), a task on a PR branch |
| Project file | `pullRequestBases` | Per-repo default PR base |
| Data dir | `pr-suggestions.json`, `ci-watch.json`, `projects/<id>/pull-requests/{review,summary,proposals}-<repo>-<N>.json` (the review file also holds `posted` and `agentReview`), `templates/builtin/hidden-crews.json` | Ready-card hiding, run bell, PR drafts, the agent's comments in the PR and its watch, summaries, suggestions on threads, hidden default crews |
| Settings | `agents.prSummary`, `actionAgents`, `actionCrews` | Auto-summary, per-action agent/crew |
| Git refs | `refs/brigadir-v2/pr/N` | Fetched PR head |
| MCP | `pr_comment` (`confident`), `pr_comment_reply`, `ask_task_agent` (the PR's agent, PR module on); `pr_state` ([Agents](agents-and-providers.md)) | Agent drafts, comments in the PR and replies |
| IPC (task forge) | `forge:read`, `forge:details`, `forge:prepare-pr`, `forge:check-pr`, `forge:create-pr`, `forge:generate`, `forge:prepare-push`, `forge:push`, `forge:hide-suggestion`, `forge:open`, `forge:url`, `forge:branch`, `forge:discard` | Create PR, push, checks |
| IPC (PR panel) | `prs:list`, event `prs:changed`, `prs:detail`, `prs:files`, `prs:file-diff`, `prs:prepare`, `prs:viewed`, `prs:draft-*`, `prs:comment`, `prs:comment-now`, `prs:resolve`, `prs:review-*`, `prs:submit`, `prs:verdict`, `prs:summary*`, `prs:proposals*`, `prs:ready`, `prs:merge`, `prs:resolve-conflicts`, `prs:agent-task`, `prs:watch`, `prs:definition`, `prs:menu`, `prs:resolve-link`, `prs:link*`, `prs:open`, `prs:url`, `prs:ci-run(s)` | PR panel, review, CI |

The PR is Brigadir's own domain model; no agent-protocol type reaches a view.

<a id="later"></a>
## Later

- Arrow-key navigation in the `Commits` tab (arrows move focus, `→`/`←` expand), separate from the click-like stepping of `Files`/`Comments`.
- A preview tab that the next stepped PR file replaces (today each opened PR file stays its own tab).
- An exact (language-server) go-to-definition mode for PR files alongside name search.
- Attachments (files, images) and `/` in the review launch dialog; the instructions field on the phone's review sheet.

<a id="non-goals"></a>
## Non-goals

- Auto-merge (any kind, including cross-repo), merge bypassing branch protection (`--admin`), merging another's PR without permission.
- CI logs inside the app, re-running jobs, matrices, approving environments (workflow runs awaiting approval are [approved here](#approve-workflows)); a GitHub dashboard.
- Background reads of GitHub beyond the PR watch, the live-run surfaces, the explicit bell and the host's CI watch.
- The agent calling `gh pr create` itself.
- Rebase/force-push conflict resolution, or GitHub "Update branch" for conflicts.
- Auto-notification for every run of a merged PR.
