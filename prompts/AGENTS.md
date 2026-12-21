# Flockboard protocol (for clients without skills)

Paste or reference this file in clients that read `AGENTS.md` but have no skills support (Cursor, Codex, Gemini CLI and others). It is the same protocol as `plugin/skills/flock-protocol/SKILL.md`. Use it when a task splits into 2-6 independent parts that benefit from seeing each other's progress. Skip it for small, sequential or simple tasks.

## MCP setup

Add the Flockboard server under the name `flockboard`. JSON clients (Cursor `.cursor/mcp.json`, Gemini CLI `settings.json`):

```json
{
  "mcpServers": {
    "flockboard": { "command": "npx", "args": ["-y", "flockboard"] }
  }
}
```

Codex (`~/.codex/config.toml`):

```toml
[mcp_servers.flockboard]
command = "npx"
args = ["-y", "flockboard"]
```

If your client has no parallel subagents, run the parts one after another; the board still keeps each part's state separate and readable.

## Protocol

A board is one run with numbered slots. Slot 0 is `plan` and belongs to you, the orchestrator. Slots 1..N belong to one subagent each. Every slot has one write token. Anyone with the `run_id` can read any slot. A write replaces the whole slot.

## 1. Decide whether to flock

Flock when the task splits into 2-6 parts that can run at the same time and get better when each part can see the others (repo onboarding, bug hunts, multi-file docs, research). Do not flock when the task is small, strictly sequential, or simple. Do it yourself.

## 2. Plan

1. Split the task into 2-6 parts. Give each part a short slot name (`[a-z0-9-]`, max 40 chars), a scope, and an ignore list. For every overlap between scopes, name ONE owner per kind of finding, one line per overlap: "SQL injection -> security; query cost -> performance; test hiding an API change -> api-compat owns the change, tests owns the missing assertion."
2. Call `board_start` with `objective` and `slots` (the names, in order). Keep the returned `run_id` and every token.
3. Put hard dependencies into waves. Wave 2 starts only after the wave 1 slots it needs are `done`. Soft dependencies stay in one wave; agents use `board_wait` for those.
4. Write the plan to slot 0 with `board_write` (slot 0's token, `done=true`): each part, its slot number, scope, ignore list, owners of shared ground, dependencies and wave.

## 3. Spawn

Spawn every subagent of a wave in ONE message so they run in parallel. Each prompt contains: `run_id`, its slot number, name and token (never another slot's token); its persona, scope, ignore list and which sibling slot owns any overlapping ground; the agent rules below, verbatim.

## 4. Agent rules (copy verbatim into every subagent prompt)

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

## 5. Synthesize

1. Call `board_status`, then `board_read` every `done` slot. You are slot 0: pass `by_slot=0` on every call.
2. Check each done slot ends with a `Read:` line naming all its siblings. If one is missing or short, say so in the report; do not silently fix it.
3. For a slot that is `empty`, stalled, wrong or incomplete: re-run that part once with a new subagent on the same slot and token. Never twice.
4. Merge, never concatenate. Group findings by (location, problem); keep one bullet per group under its owner's section and fold other slots' extra evidence into it ("also noted by performance"). A merged bullet keeps every file:line any slot cited; never drop a location. Resolve conflicts. No summary section that restates findings (a one-line count is fine). State how many duplicates you merged.
5. Report gaps honestly; do not fill them with guesses. Write the result where the user asked (default: chat).

## Worked example: 3-agent chain

Task: x = 12, y = x^2 + 5, z = digit sum of y. One wave, so `board_wait` carries the chain. Every call below has `run_id="r_ab12cd"`; agents' calls carry `by_slot=<own slot>`.

```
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
