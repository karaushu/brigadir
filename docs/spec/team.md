# Several agents on one task

A task can have more than one agent. All of them propose how to do it, argue and agree on one shared plan. Then one writes the code and the
rest review it. A task without added agents works as [Tasks](tasks.md) says. A [crew](crew.md) is another thing: a foreman splits the work
between workers with tasks of their own; here everyone works on the same task and in its one chat.

<a id="adding"></a>

## Adding agents

- **New task.** `Add agent` stands under the task's text. It opens a popover: one agent with its model and effort and `Add`, and under
  `Whole crew` the saved crews with how many agents each adds. Every added agent or crew is a chip with a cross; beside them stands how many
  agents the task will have, because each spends tokens. The first agent offered is the provider the task does not use yet, when it is on.
- **A task that exists.** The toolbar has the button of the task's agents: their signs, up to three, and their number when there is more than
  one. Its popover lists the agents, who writes, and the same `Add agent`.
- With several agents `Start` needs a task's text or a file: there is nothing to agree on without one.
- Any number up to 24 and any mix: two of Claude, two of Codex, or a whole crew, its foreman included, each with the model and the
  instructions it has in the crew. Agents with the same name are numbered: `Claude 1`, `Claude 2`.
- Not offered for a task in the terminal, a task with a crew and its workers, a checker, a pull request's agent, an archived task, the main
  tree, a schedule, the edit page and `Continue in a new task`.
- The team is `task.team` in `task.json`: the members, who writes and the stage of the work.

<a id="roles"></a>

## Who writes

The first agent of the list writes the code: the task's own. Until the agent has worked in the task, `Let it write` in the toolbar's popover
gives the code to another one; its provider, model and effort become the task's. Anyone but the writer can be removed. When one agent is left,
the task has no team, and once its agent has worked the popover offers [`Hand over to another agent`](tasks.md#hand-over). A change while the agents talk starts new sessions, and they hear everything that was said.

<a id="talk"></a>

## The conversation

1. **Proposals.** Every agent reads the project and proposes on its own, up to four at a time. The cards stand side by side: who, the proposal
   in short, and `Whole proposal`, which opens in place.
2. **Argument.** Up to three rounds. The others say what they agree with and what they would change; the writer answers and keeps the shared
   plan. Rounds end early when nobody objects and the person added nothing.
   What the person wrote at any moment, the proposals included, counts.
3. **Agreement** or [the person's decision](#decision).

- The agents only read: what they ask to change or run with an effect is refused. Each has a session of its own, which is deleted after the
  conversation.
- The conversation stands in the task's chat: under the task's text for a new task, over the message that started the work for a task that had
  worked. While it goes, it is open; a finished one is one line, `Claude and Codex agreed on a plan`, that opens it. Search in the chat finds
  its text.
- The task is `Working` while the agents talk and its line in the sidebar is `Claude and Codex agree on a plan`.
- It is kept in `team.json` beside the task's journal, every word before the next step. A conversation the app was closed in goes on after the
  start.

<a id="steps"></a>

## Steps

Over the chat stand four steps: `Proposals` (how many are in), `Shared plan` (the round), `Code` (who writes), `Check` (who checks). The current
one is marked; in amber when it waits for the person. In a narrow chat only the current step keeps its words. The strip is gone when the review
has ended.

<a id="decision"></a>

## The person's decision

When questions stay open after the last round, the task needs the person and a notice says so. An amber card shows on how many questions the
agents agreed and asks each open one with a button per side, signed with its agent. `Let them decide` leaves the question to the writer. After
the last answer the writer puts the decisions in the plan and the work starts.

<a id="plan"></a>

## The shared plan

The writer gets the plan as an attached text, `Shared plan`, with the task's text or, in a task that had worked, with `Go on by the shared
plan.` [Plan review](reviews.md#points) does not start for the work by it: the agents have read it. While they argue, `The plan so far` shows it
as it is.

Over the plan the file repeats what the person added while the agents talked and what the person decided, and says that it is part of the
task: where it differs from the task's first text, it decides.

<a id="words"></a>

## The person's words

While the agents talk, a message in the composer goes to all of them, and they take it up in the next round. A message that starts with an
agent's name, `@Codex` or `@Claude 2`, goes to that one, which answers beside the argument. A message sent while a decision is open starts one
more round. Files are not taken then. `Stop` ends the conversation.

<a id="review"></a>

## The check

When the writer's turn ends with changes, the others review them as the reviewers of a [review before the PR](reviews.md#points). The findings, the
fixes and the closure check are the review's own. Whoever reviews the task reads what the person added in the conversation beside the task's
text, so work that follows it is not a finding. A review the person starts by hand uses them too, unless the person picks who reviews.

<a id="failures"></a>

## Failures

- An agent that cannot start, answer or be understood leaves the conversation: a line says who and why, and the others go on.
- When the writer cannot take part or nobody gives a plan, the card `The agents could not agree on a plan` says why. A stopped conversation has
  the same card. `Try again` starts a new conversation; `Start without a shared plan` gives the task to the writer.

<a id="joining"></a>

## Joining a task that works

An agent added to a task that has worked first reads its text, the end of its chat and what is changed in the folder. If the task's agent is in a
turn, the conversation begins when the turn ends. Then everything goes as above, about what to do next. Agents added while the others talk join
from the proposals on.

<a id="phone"></a>

## On the phone

The phone shows the conversation, the steps and the decision, takes messages to the agents, `Stop`, `Try again` and `Start without a shared
plan`. Agents are added, removed and given the code on the computer. The phone does not read the review, so its last step stands while the task
works or waits.

## Later

- Adding agents from the phone.
- Files in a message to the talking agents.
