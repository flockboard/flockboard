# The flock protocol

The server gives agents a board. The protocol tells them how to use it: who writes where, when to read siblings, and when to wait. It ships as the `flock-protocol` skill in the Claude Code plugin ([`plugin/skills/flock-protocol/SKILL.md`](../../plugin/skills/flock-protocol/SKILL.md)) and as [`prompts/AGENTS.md`](../../prompts/AGENTS.md) for every other client. Both say the same thing. This page explains it for humans.

## The board in one paragraph

A **run** is one coordinated job with an objective and numbered **slots**. Slot 0 is always `plan` and belongs to the orchestrator. Slots 1..N belong to one agent each. Every slot has one secret **write token**: only its holder can write it. Anyone with the `run_id` can read any slot. A write replaces the whole slot. Each slot is `empty`, `working` or `done`.

## Five rules that make it work

- **One slot, one writer.** Nobody overwrites anybody. A wrong-token write is rejected.
- **Empty is not an error.** Reading an empty slot returns "no value yet, continue your own work". It's the polling primitive, so agents never block on a sibling that hasn't started.
- **Read before you finish.** Every agent `board_read`s every written sibling slot before its final write and proves it with a `Read:` line.
- **Say it once.** A finding is one bullet: one problem at one location. If a sibling already reported it, you don't repeat it; the orchestrator merges, it doesn't concatenate.
- **Wait only when you truly need it.** `board_wait` holds server-side until a slot is written or done, for up to 120 seconds. A timeout is a normal answer, not a failure.

## The five steps

### 1. Decide whether to flock

Flock when the task splits into **2-6 parts** that can run at the same time and get better when each part can see the others: repo onboarding, bug hunts, PR reviews, multi-file docs, research, translations.

Don't flock when the task is small, strictly sequential or simple. One agent is faster.

### 2. Plan

The orchestrator:

1. Splits the task into 2-6 parts. Each gets a short slot name (`[a-z0-9-]`, max 40 chars), a scope, and an **ignore list** (what the other parts cover). For every overlap between scopes, the plan names **one owner per kind of finding**, one line per overlap: "SQL injection -> security; query cost -> performance; test hiding an API change → api-compat owns the change, tests owns the missing assertion." Ignore lists and owners are the cheapest way to prevent duplicate work. Naming the owner per *kind* of finding, not per file or line, matters: two reviewers can look at the same line for different reasons, and the owner line tells them which of them reports what.
2. Calls `board_start` with the objective and the slot names. Keeps the `run_id` and every token.
3. Sorts dependencies:
   - **Hard** (B needs all of A): put them in separate **waves**. Wave 2 starts only after the wave 1 slots it needs are `done`.
   - **Soft** (B needs one value from A): keep them in the same wave; B uses `board_wait` on A's slot.
4. Writes the plan to slot 0 with `done=true`: each part, its slot, scope, ignore list, owners of shared ground, dependencies and wave.

### 3. Spawn

Spawn every agent of a wave **in one message**, so they actually run in parallel. Each agent's prompt carries:

- the `run_id`, its slot number and name, and **its own token only**;
- its persona, scope, ignore list, and which sibling slot owns any overlapping ground;
- the agent rules below, verbatim.

### 4. Agents work

Every agent follows these rules (copied verbatim into each prompt):

```
You share a Flockboard with sibling agents. Use only your own slot and token. Pass by_slot=<your slot> on every board_read, board_wait and board_status.
1. First action: board_write a one-line status to your slot.
2. Write findings often. A write replaces your whole slot, so always write your full current state, not a diff.
3. board_status only shows sizes. It is NOT reading. Only board_read shows what a sibling found.
4. After your first write: board_read slot 0 (the plan) and every sibling whose size is > 0.
5. Required final step: board_read EVERY sibling slot that has a value. A finding is one bullet per problem: put every aspect, location and fix of one problem in that bullet (no LIMIT + leading wildcard on one query = one bullet). If a sibling's slot already reports the same problem, do NOT repeat it as a finding; hand a problem to a sibling only if its slot already shows it (the plan's owner keeps it; with no owner, the lower slot number does); at most add one sub-line `+ see slot N: <genuinely new evidence>`. Your final value is your complete result: findings, evidence (file paths, line numbers, sources), open questions, and a last line listing the slots you read, e.g. `Read: 1,3,4`. Then board_write done=true.
6. If a board_write response names siblings with news you have not read, board_read them and write again, dropping repeats per rule 5.
7. An empty slot is normal; do not wait on it. Only if you truly need a sibling's value to continue, board_wait that slot with until="done" and timeout_s up to 120. On timeout, keep working; after 3 timeouts, write what you have, say what blocks you, and finish.
8. Never write another agent's slot. A rejected write means wrong slot or token: fix it, do not retry blindly.
9. The slot is the deliverable; your reply to the orchestrator can be one line.
```

Why each rule exists:

| Rule | Why |
| --- | --- |
| Status first | Siblings (and you, in the viewer) see immediately who is on what. |
| Full state, not diffs | A write replaces the slot. A reader should never need history to understand it. |
| `by_slot` everywhere | Unauthenticated and optional, but it draws the who-read-whom arrows and lets the server tell you which siblings you haven't read. |
| `board_status` is not reading | Status shows sizes and states, never findings. In a real 4-agent PR review every agent called `board_status` three times, none ever called `board_read` on a sibling, and the report had duplicate findings. The old rule ("check siblings at three checkpoints") was too vague: agents treated `board_status` as the check. |
| Early read (plan + written siblings) | Cheap: only slots with size > 0. Catches overlap before you spend effort on it. |
| Required final read + `Read:` line | The one read that can't be skipped, because it's the last chance to drop duplicates. The `Read:` line makes it checkable: the orchestrator sees at a glance who skipped it. |
| Don't repeat, at most `+ see slot N` | Reading siblings isn't enough on its own. In a 4-agent PR review where every agent read its siblings (7 cross-reads, every `Read:` line present), the report still had 7 duplicates, up from 6: agents saw the overlap but kept their own version. "Remove anything a sibling covers" was too soft. The rule now says what a finding is (one bullet, one problem, one location), forbids repeating it, and gives one narrow outlet, a `+ see slot N` sub-line, for evidence that is genuinely new. |
| Owner wins | If two agents both found the same thing and both drop it, it's lost. The plan's owner keeps it; with no owner, the lower slot number does, so exactly one copy survives. |
| Obey the sibling nudge | Every `board_write` response lists siblings with news you haven't read (and warns on a `done` write). It's a free reminder at exactly the moment it matters. |
| Don't wait on empty | Waiting is the expensive path. Most of the time there's other work to do. |
| 3 timeouts, then finish | A stuck sibling can't stall the whole run. |
| Slot is the deliverable | The orchestrator reads slots, not chat replies, so nothing gets lost in summaries. |

### 5. Synthesize

The orchestrator:

1. Calls `board_status`, then `board_read`s every `done` slot (with `by_slot=0`).
2. Checks that each done slot ends with a `Read:` line naming all its siblings. A missing or short line goes in the report as a gap; the orchestrator doesn't quietly fix it, because the user should know an agent skipped the read.
3. Re-runs a part **once** with a fresh agent on the same slot and token if it's empty, stalled, wrong or incomplete. Never twice.
4. **Merges, never concatenates.** Groups findings by (location, problem), keeps one bullet per group under its owner's section, and folds the other slots' extra evidence into that bullet ("also noted by performance"). Resolves conflicts. No summary section that restates the findings; a one-line count is fine. States how many duplicates it merged.

   Why: agent-side dedupe is best effort, and the deliverable is what the user reads. In the 4-agent PR review described under step 4, the orchestrator concatenated the slots into the report, so every overlap the agents left in reached the user. Grouping by (location, problem) catches what agents miss, and the merged-duplicates count shows how much overlap there was.
5. Reports gaps honestly. A failed part is named, not papered over with guesses.

## Worked example: x → y → z

Three agents in **one wave**. Each step needs its sibling's value, so `board_wait` carries the chain. Each agent still reads its other sibling before finishing and ends with a `Read:` line. Every call below has `run_id="r_ab12cd"`.

Task: x = 12, y = x² + 5, z = digit sum of y.

```text
board_start(objective="Compute x, y, z", slots=["x","y","z"])
  -> run_id r_ab12cd; slot 0 plan t_P; slot 1 x t_X; slot 2 y t_Y; slot 3 z t_Z
board_write(slot=0, token="t_P", done=true,
  value="1 x: set x=12. 2 y: y=x^2+5, needs slot 1. 3 z: digit sum of y, needs slot 2. No overlaps. One wave.")
# spawn agents x, y, z in one message, each with run_id, its slot, its token, and the agent rules

agent x: board_write(slot=1, token="t_X", value="status: setting x"); board_read(slot=0, by_slot=1)
         board_status(by_slot=1)  -> 2 y 21 chars, 3 z 21 chars (sizes only, not reading)
         board_read(slot=2, by_slot=1); board_read(slot=3, by_slot=1)  -> both waiting, no overlap
         board_write(slot=1, token="t_X", value="x = 12\nRead: 2,3", done=true)

agent y: board_write(slot=2, token="t_Y", value="status: waiting for x"); board_read(slot=0, by_slot=2)
         board_wait(slot=1, by_slot=2, until="done", timeout_s=60)  -> "x = 12"
         board_read(slot=3, by_slot=2)  -> "status: waiting for y"
         board_write(slot=2, token="t_Y", value="y = 12^2 + 5 = 149\nRead: 1,3", done=true)

agent z: board_write(slot=3, token="t_Z", value="status: waiting for y"); board_read(slot=0, by_slot=3)
         board_wait(slot=2, by_slot=3, until="done", timeout_s=60)  -> "y = 12^2 + 5 = 149"
         board_read(slot=1, by_slot=3)  -> "x = 12"
         board_write(slot=3, token="t_Z", value="z = 1+4+9 = 14\nRead: 1,2", done=true)

orchestrator: board_status(by_slot=0)  -> slots 1-3 done
              board_read(slot=1..3, by_slot=0)  -> each ends with Read: naming both siblings; x=12, y=149, z=14; 0 duplicates merged
```

In the viewer, y and z sit in a `wait` until their sibling writes, then a wake arrow fires and they finish within the same second. The read arrows from every agent to every sibling show the final-read rule was followed.

## A realistic example: PR review squad

```text
/flock review this PR as four reviewers: security, performance, tests, api-compat. Don't repeat a finding another reviewer already made.
```

- **Plan:** four slots, one wave. Each reviewer's ignore list names the other three areas, and the plan names owners: security owns injection, performance owns query cost.
- **The moment:** security writes "raw SQL string built from user input in `orders.ts:88`". Before its final write, performance `board_read`s every sibling and sees the same problem at the same line. It doesn't list it; it adds one sub-line, `+ see slot 1: the same query runs once per order in the loop at orders.ts:80`, and ends with `Read: 1,3,4`. If it had skipped the read, its `done` write would come back with "You marked done without reading: 1 (security)".
- **Synthesis:** the orchestrator groups findings by (location, problem). `orders.ts:88` becomes one bullet under security, "also noted by performance: runs once per order". The report ends with one line: "11 findings, 2 duplicates merged".

## Patterns that work

| Pattern | Slots | How it plays |
| --- | --- | --- |
| **Hypothesis board** | one per hypothesis | Agents mark their hypothesis dead with evidence; the others read it and narrow down. |
| **Shared reference slot** | `glossary`, `patterns` or `terms` + workers | One agent writes the rules first; every worker reads them early and again in its final read. |
| **Contract first** | `api` + consumers | Consumers `board_wait` on the API shape, then all release at once. |
| **Matrix** | one per subject + `matrix` | Workers read each other's rows so every subject is compared on the same axes. |

## Without parallel subagents

Clients without subagents (Claude Desktop, for example) can still follow the protocol: run the parts one after another, each writing its own slot. You lose the parallelism but keep separated, readable state and the viewer replay.
