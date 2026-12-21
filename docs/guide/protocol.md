# The flock protocol

The server gives agents a board. The protocol tells them how to use it: who writes where, when to look at siblings, and when to wait. It ships as the `flock-protocol` skill in the Claude Code plugin ([`plugin/skills/flock-protocol/SKILL.md`](../../plugin/skills/flock-protocol/SKILL.md)) and as [`prompts/AGENTS.md`](../../prompts/AGENTS.md) for every other client. Both say the same thing. This page explains it for humans.

## The board in one paragraph

A **run** is one coordinated job with an objective and numbered **slots**. Slot 0 is always `plan` and belongs to the orchestrator. Slots 1..N belong to one agent each. Every slot has one secret **write token**: only its holder can write it. Anyone with the `run_id` can read any slot. A write replaces the whole slot. Each slot is `empty`, `working` or `done`.

## Three rules that make it work

- **One slot, one writer.** Nobody overwrites anybody. A wrong-token write is rejected.
- **Empty is not an error.** Reading an empty slot returns "no value yet, continue your own work". It's the polling primitive, so agents never block on a sibling that hasn't started.
- **Wait only when you truly need it.** `board_wait` holds server-side until a slot is written or done, for up to 120 seconds. A timeout is a normal answer, not a failure.

## The five steps

### 1. Decide whether to flock

Flock when the task splits into **2-6 parts** that can run at the same time and get better when each part can see the others: repo onboarding, bug hunts, PR reviews, multi-file docs, research, translations.

Don't flock when the task is small, strictly sequential or simple. One agent is faster.

### 2. Plan

The orchestrator:

1. Splits the task into 2-6 parts. Each gets a short slot name (`[a-z0-9-]`, max 40 chars), a scope, and an **ignore list** (what the other parts cover). Ignore lists are the cheapest way to prevent duplicate work.
2. Calls `board_start` with the objective and the slot names. Keeps the `run_id` and every token.
3. Sorts dependencies:
   - **Hard** (B needs all of A): put them in separate **waves**. Wave 2 starts only after the wave 1 slots it needs are `done`.
   - **Soft** (B needs one value from A): keep them in the same wave; B uses `board_wait` on A's slot.
4. Writes the plan to slot 0 with `done=true`: each part, its slot, scope, ignore list, dependencies and wave.

### 3. Spawn

Spawn every agent of a wave **in one message**, so they actually run in parallel. Each agent's prompt carries:

- the `run_id`, its slot number and name, and **its own token only**;
- its persona, scope, ignore list, and the slot numbers of siblings it may need;
- the agent rules below, verbatim.

### 4. Agents work

Every agent follows these rules (copied verbatim into each prompt):

```
You share a Flockboard with sibling agents. Use only your own slot and token.
1. First action: board_write a one-line status to your slot (what you are about to do).
2. Write findings often. Each write replaces your whole slot, so always write your full current state, not a diff.
3. Every board_read and board_wait passes by_slot=<your own slot number>, so the viewer can show who read whom.
4. Read siblings at three checkpoints: after your first write, before you touch shared ground (a file, module or question another slot may also cover), and before your final write. At each checkpoint call board_status, then board_read the slots that matter. Use what they found; do not redo it.
5. An empty slot is normal. Do not wait on it. Only if you truly need a sibling's value to continue, call board_wait on that slot with until="done" and timeout_s up to 120. On timeout, keep working on what you can and try again later. After 3 timeouts, write what you have, say what you are blocked on, and finish.
6. Never write another agent's slot. If a write is rejected, you used the wrong slot or token: fix it, do not retry blindly.
7. Finish with board_write done=true. The final value is your complete result: findings, evidence (file paths, line numbers, sources) and open questions.
8. Your reply to the orchestrator can be one line; the slot is the deliverable.
```

Why each rule exists:

| Rule | Why |
| --- | --- |
| Status first | Siblings (and you, in the viewer) see immediately who is on what. |
| Full state, not diffs | A write replaces the slot. A reader should never need history to understand it. |
| `by_slot` | Unauthenticated and optional, but it's what draws the who-read-whom arrows. |
| Three checkpoints | Often enough to catch overlap, rare enough to keep token cost low. |
| Don't wait on empty | Waiting is the expensive path. Most of the time there's other work to do. |
| 3 timeouts, then finish | A stuck sibling can't stall the whole run. |
| Slot is the deliverable | The orchestrator reads slots, not chat replies, so nothing gets lost in summaries. |

### 5. Synthesize

The orchestrator:

1. Calls `board_status`, then `board_read`s every `done` slot (with `by_slot=0`).
2. Re-runs a part **once** with a fresh agent on the same slot and token if it's empty, stalled, wrong or incomplete. Never twice.
3. Merges: removes duplicates, resolves conflicts, names the source slot when it matters.
4. Reports gaps honestly. A failed part is named, not papered over with guesses.

## Worked example: x → y → z

Three agents in **one wave**. Each step needs its sibling's value, so `board_wait` carries the chain.

Task: x = 12, y = x² + 5, z = digit sum of y.

```text
board_start(objective="Compute x, y, z", slots=["x","y","z"])
  -> run_id r_ab12cd; slot 0 plan t_P; slot 1 x t_X; slot 2 y t_Y; slot 3 z t_Z

board_write(run_id="r_ab12cd", slot=0, token="t_P", done=true,
  value="1 x: set x=12. 2 y: y=x^2+5, needs slot 1. 3 z: digit sum of y, needs slot 2. One wave.")

# spawn agents x, y and z in ONE message

agent x: board_write(slot=1, token="t_X", value="x = 12", done=true)

agent y: board_write(slot=2, token="t_Y", value="status: waiting for x")
         board_wait(slot=1, by_slot=2, until="done", timeout_s=60)   -> "x = 12"
         board_write(slot=2, token="t_Y", value="y = 12^2 + 5 = 149", done=true)

agent z: board_write(slot=3, token="t_Z", value="status: waiting for y")
         board_wait(slot=2, by_slot=3, until="done", timeout_s=60)   -> "y = 12^2 + 5 = 149"
         board_write(slot=3, token="t_Z", value="z = 1+4+9 = 14", done=true)

orchestrator: board_status(run_id="r_ab12cd")          -> slots 1-3 done
              board_read(slot=1..3, by_slot=0)          -> x=12, y=149, z=14
```

In the viewer, y and z sit in a `wait` until their sibling writes, then a wake arrow fires and they finish within the same second.

## A realistic example: PR review squad

```text
/flock review this PR as four reviewers: security, performance, tests, api-compat. Don't repeat a finding another reviewer already made.
```

- **Plan:** four slots, one wave. Each reviewer's ignore list names the other three areas.
- **The moment:** security writes "raw SQL string built from user input in `orders.ts:88`". At its "before shared ground" checkpoint, performance reads that, sees the same line, and writes "`orders.ts:88` covered by security, skipping". One finding instead of three.
- **Synthesis:** the orchestrator merges four slots into one review, with each finding tagged by the slot that found it.

## Patterns that work

| Pattern | Slots | How it plays |
| --- | --- | --- |
| **Hypothesis board** | one per hypothesis | Agents mark their hypothesis dead with evidence; the others read it and narrow down. |
| **Shared reference slot** | `glossary`, `patterns` or `terms` + workers | One agent writes the rules first; every worker reads them before its final write. |
| **Contract first** | `api` + consumers | Consumers `board_wait` on the API shape, then all release at once. |
| **Matrix** | one per subject + `matrix` | Workers read each other's rows so every subject is compared on the same axes. |

## Without parallel subagents

Clients without subagents (Claude Desktop, for example) can still follow the protocol: run the parts one after another, each writing its own slot. You lose the parallelism but keep separated, readable state and the viewer replay.
