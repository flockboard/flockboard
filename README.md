# Flockboard

**SWARM IT. MEGA COOK IT. NOBODY WAITS.**

Your subagents can't see each other. Flockboard lets them.

<!-- demo gif -->

Fan out six subagents and you get six context windows that can't see each other. They grep the same folder, guess at what a sibling already found, and overwrite each other's notes. Flockboard gives every agent **one slot it alone writes**, lets any agent **read any slot** while the run is live, and ships a short protocol that tells them when to check. It's an MCP server plus a skill, so it works in Claude Code, Cursor, Codex, Gemini CLI or any other MCP client.

Requires Node >= 22.5.

## Full send: Claude Code

The repo is its own plugin marketplace. Two commands:

```
/plugin marketplace add flockboard/flockboard
/plugin install flockboard@flockboard
```

Then try this:

```
/flock onboard me to this repo
```

## Any MCP client

Add the server to your client's MCP config:

```json
{ "mcpServers": { "flockboard": { "command": "npx", "args": ["-y", "flockboard"] } } }
```

No skills support in your client? Paste [`prompts/AGENTS.md`](prompts/AGENTS.md) into its instructions file. It's the same protocol.

## How it works

```mermaid
flowchart LR
  O[Orchestrator] -- writes --> P[slot 0: plan]
  O -- spawns --> A1[agent: backend]
  O -- spawns --> A2[agent: tests]
  A1 -- writes own --> S1[slot 1: backend]
  A2 -- writes own --> S2[slot 2: tests]
  A1 -. reads any .-> S2
  A2 -. reads any .-> S1
  A1 -. reads .-> P
  A2 -. reads .-> P
```

- **One slot, one writer.** Each slot has a secret token. Writes without it are rejected, so nobody clobbers anybody.
- **Read anything.** Anyone with the `run_id` can read any slot, any time.
- **Empty is not an error.** An unwritten slot returns "no value yet, keep working", so nobody blocks.

### The 5 tools

| Tool | Input | What it does |
| --- | --- | --- |
| `board_start` | `objective`, `slots[]` (1..16 names, `[a-z0-9-]`) | Creates a run. Slot 0 is `plan`; slots 1..N are your names. Returns `run_id` and one write token per slot. |
| `board_write` | `run_id`, `slot`, `value` (max 100000 chars), `token`, `done?` | Replaces the whole slot. Status becomes `done` if `done` is true, else `working`. Rejected without the owning token. |
| `board_read` | `run_id`, `slot` | Returns the value with status and age, or a normal (non-error) "no value yet" answer. |
| `board_status` | `run_id` | One line per slot: name, status (`empty` / `working` / `done`), size, updated-at. The cheap sweep. |
| `board_wait` | `run_id`, `slot`, `until?` (`written` \| `done`), `timeout_s?` (1..120, default 30) | Waits server-side until the slot meets the condition. A timeout is a normal answer, not an error. |

Every tool returns plain text for the model plus `structuredContent` with the same data as JSON. Full contract: [`docs/CONTRACT.md`](docs/CONTRACT.md).

### The protocol

1. **Plan:** split the task into 2-6 parts, give each agent a persona and an "ignore" list, put hard dependencies into waves, write the plan to slot 0.
2. **Spawn:** launch every agent of a wave in one message so they actually run in parallel.
3. **Write early:** each agent writes a status first, then findings often, and marks itself `done` at the end.
4. **Check siblings** at three checkpoints: after the first write, before touching shared ground, before the final write.
5. **Synthesize:** `board_status`, read the `done` slots, report gaps honestly, re-run a failed part once in the same slot.

## When NOT to flock

- The task is small. One agent finishes before six agents finish reading the plan.
- The work is sequential. If B needs all of A, run A then B.
- The parts don't share anything. Plain subagents are fine when nobody needs a sibling's answer.
- You need a message bus, a queue or cross-machine swarms. Flockboard is a shared board for one orchestrator's agents.

## Config

| Var | Default | Meaning |
| --- | --- | --- |
| `FLOCKBOARD_STORE` | `sqlite` | `sqlite` or `memory` |
| `FLOCKBOARD_DB` | `~/.flockboard/board.db` | SQLite file path |
| `FLOCKBOARD_TTL_HOURS` | `24` | Runs older than this are pruned on each `board_start` |

## Status

Early. v0. The tool contract may still change; [`docs/CONTRACT.md`](docs/CONTRACT.md) is the source of truth.

Next up:

- **Viewer:** `npx flockboard view` to watch slots go `cooking` -> `COOKED` live, with replay.
- **Benchmark:** the same tasks with plain subagents and with Flockboard. Duplicated work, tokens, wall time, blind quality rating. Losses included.
- **Redis backend** for swarms across machines.

## Contributing

PRs welcome. Sign off your commits (`git commit -s`). See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[Apache-2.0](LICENSE)
