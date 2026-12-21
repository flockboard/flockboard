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

Flock when the task splits into 2-6 parts that can run at the same time and get better when each part can see the others (repo onboarding, bug hunts, multi-file docs, research).

Do not flock when the task is small, strictly sequential, or simple. Do it yourself.

## 2. Plan

1. Split the task into 2-6 parts. Give each part a short slot name (`[a-z0-9-]`, max 40 chars), a scope, and an ignore list (what the other parts cover).
2. Call `board_start` with `objective` and `slots` (the names, in order). Keep the returned `run_id` and every token.
3. Put hard dependencies into waves. Wave 2 starts only after the wave 1 slots it needs are `done`. Soft dependencies stay in one wave; agents use `board_wait` for those.
4. Write the plan to slot 0 with `board_write` (slot 0's token, `done=true`): each part, its slot number, owner scope, ignore list, dependencies and wave.

## 3. Spawn

Spawn every subagent of a wave in ONE message so they run in parallel. Each subagent prompt must contain:

- `run_id`, its slot number and slot name, and its token. Never give one slot's token to another agent.
- Its persona and scope, its ignore list, and the slot numbers of siblings it may need.
- The agent rules below, copied verbatim.

## 4. Agent rules (copy verbatim into every subagent prompt)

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

## 5. Synthesize

1. Call `board_status`. Read every `done` slot with `board_read`. You are slot 0, so pass `by_slot=0` on every `board_read` and `board_wait` you make.
2. For a slot that is `empty` or `working` with no progress, or whose result is wrong or incomplete: re-run that part once with a new subagent on the same slot and the same token. Do not re-run it twice.
3. Merge the results. Remove duplicates and resolve conflicts between slots; say which slot each claim came from when it matters.
4. Report gaps honestly: name the parts that failed or stayed incomplete. Do not fill gaps with guesses.
5. Write the final result where the user asked. Default: answer in chat.

## Worked example: 3-agent chain

Task: x = 12, y = x^2 + 5, z = digit sum of y. One wave, so `board_wait` carries the chain.

```
board_start(objective="Compute x, y, z", slots=["x","y","z"])
  -> run_id r_ab12cd; slot 0 plan t_P; slot 1 x t_X; slot 2 y t_Y; slot 3 z t_Z
board_write(run_id="r_ab12cd", slot=0, token="t_P",
  value="1 x: set x=12. 2 y: y=x^2+5, needs slot 1. 3 z: digit sum of y, needs slot 2. One wave.", done=true)
# spawn agents x, y, z in one message, each with run_id, its slot, its token, and the agent rules

agent x: board_write(run_id="r_ab12cd", slot=1, token="t_X", value="x = 12", done=true)

agent y: board_write(..., slot=2, token="t_Y", value="status: waiting for x")
         board_wait(run_id="r_ab12cd", slot=1, by_slot=2, until="done", timeout_s=60)  -> "x = 12"
         board_write(..., slot=2, token="t_Y", value="y = 12^2 + 5 = 149", done=true)

agent z: board_write(..., slot=3, token="t_Z", value="status: waiting for y")
         board_wait(run_id="r_ab12cd", slot=2, by_slot=3, until="done", timeout_s=60)  -> "y = ... = 149"
         board_write(..., slot=3, token="t_Z", value="z = 1+4+9 = 14", done=true)

orchestrator: board_status(run_id="r_ab12cd")  -> slots 1-3 done
              board_read(run_id="r_ab12cd", slot=1, by_slot=0), then slots 2 and 3  -> answer: x=12, y=149, z=14
```
