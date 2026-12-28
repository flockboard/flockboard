<div align="center">

<h1>flockboard</h1>

<h3>SWARM IT. MEGA COOK IT. NOBODY WAITS.</h3>

<p><b>Your subagents can't see each other. Flockboard lets them.</b></p>

<p>
  <a href="https://www.npmjs.com/package/flockboard"><img alt="npm" src="https://img.shields.io/npm/v/flockboard?color=ff6b3d&label=npm"></a>
  <a href="https://github.com/flockboard/flockboard/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/flockboard/flockboard/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="License: Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-blue"></a>
  <img alt="Node >= 22.5" src="https://img.shields.io/badge/node-%3E%3D22.5-339933">
  <a href="https://modelcontextprotocol.io"><img alt="MCP server" src="https://img.shields.io/badge/MCP-server-8ea4ff"></a>
</p>

<img src="docs/assets/hero.gif" alt="The Flockboard viewer replaying a real 4-agent PR review: security, performance, tests and api-compat reviewers fill their slots in parallel while curved arrows show them reading each other's slots" width="820"><br>
<sub>A real run: 4 AI reviewers on a demo PR with 10 planted issues. They read each other's notes and found 9 of the 10. <a href="https://flockboard.github.io/flockboard/replays/r_3xse1g.html">Open the interactive replay</a></sub>

<p>
  <a href="#quick-start">Install</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#the-viewer">Viewer</a> ·
  <a href="#docs">Docs</a>
</p>

</div>

---

Flockboard is an MCP server plus a short protocol. Every parallel agent gets **one slot it alone writes**, every agent can **read any slot** while the run is live, and the protocol tells them when to look. Works in Claude Code, Cursor, Codex, Gemini CLI, VS Code and any other MCP client.

## Why

Tell your agent to fan out six subagents and you get six context windows that can't see each other:

- **Duplicate work.** All six grep the same folder and report the same finding.
- **Guesswork.** One agent guesses at something a sibling already found three minutes ago.
- **Clobbering.** Two agents write the same shared notes file. The last one wins, the rest is gone.

With Flockboard:

| You get | How |
| --- | --- |
| **One slot per agent** | Each slot has a secret write token. Only its owner can write it. |
| **Read anyone, any time** | Any agent with the `run_id` can read any slot mid-run. |
| **Nobody clobbers** | Writes without the owning token are rejected, and counted in the viewer. |
| **Empty is not an error** | An unwritten slot answers "no value yet, keep working". Nobody blocks. |
| **Wait only when you must** | `board_wait` holds server-side until a sibling's value lands, with a timeout. |

## Quick start

Requires **Node >= 22.5**.

### Claude Code (plugin, recommended)

The repo is its own plugin marketplace. Two commands bring the server, the protocol skill and the `/flock` command:

```text
/plugin marketplace add flockboard/flockboard
/plugin install flockboard@flockboard
```

Then say the words:

```text
/flock onboard me to this repo. full send.
```

### Any MCP client

<details>
<summary><b>Cursor</b> · <code>.cursor/mcp.json</code> (project) or <code>~/.cursor/mcp.json</code> (global)</summary>

```json
{
  "mcpServers": {
    "flockboard": { "command": "npx", "args": ["-y", "flockboard"] }
  }
}
```

</details>

<details>
<summary><b>Codex</b> · <code>~/.codex/config.toml</code></summary>

```sh
codex mcp add flockboard -- npx -y flockboard
```

or by hand:

```toml
[mcp_servers.flockboard]
command = "npx"
args = ["-y", "flockboard"]
```

</details>

<details>
<summary><b>Gemini CLI</b> · <code>~/.gemini/settings.json</code> (user) or <code>.gemini/settings.json</code> (project)</summary>

```json
{
  "mcpServers": {
    "flockboard": { "command": "npx", "args": ["-y", "flockboard"] }
  }
}
```

</details>

<details>
<summary><b>VS Code</b> · <code>.vscode/mcp.json</code></summary>

```json
{
  "servers": {
    "flockboard": { "type": "stdio", "command": "npx", "args": ["-y", "flockboard"] }
  }
}
```

The top-level key here is `servers`, not `mcpServers`. Or in one line: `code --add-mcp '{"name":"flockboard","type":"stdio","command":"npx","args":["-y","flockboard"]}'`. VS Code's MCP setup changes often; check its docs if the server doesn't show up.

</details>

<details>
<summary><b>Claude Desktop</b> · <code>claude_desktop_config.json</code></summary>

Open **Settings → Developer → Edit Config** and add:

```json
{
  "mcpServers": {
    "flockboard": { "command": "npx", "args": ["-y", "flockboard"] }
  }
}
```

Quit and restart Claude Desktop. It has no parallel subagents, so parts run one after another; the board still keeps each part separate and readable.

</details>

<details>
<summary><b>Claude Code without the plugin</b></summary>

```sh
claude mcp add --transport stdio --scope user flockboard -- npx -y flockboard
```

</details>

Client has no skills support? Add [`prompts/AGENTS.md`](prompts/AGENTS.md) to your project instructions. It's the same protocol. Every client in depth, plus troubleshooting: [docs/guide/install.md](docs/guide/install.md).

### Just the server

```sh
npx flockboard          # MCP server on stdio
npx flockboard view     # live viewer at http://127.0.0.1:4545
```

## Try these prompts

Each one has a moment where an agent reads a sibling's slot and changes course. That's the point.

```text
/flock review this PR as four reviewers: security, performance, tests, api-compat. Don't repeat a finding another reviewer already made.
```

```text
/flock find why test_checkout is flaky. One agent per hypothesis. Kill hypotheses on the board as you disprove them.
```

```text
/flock upgrade every package in this monorepo to the new framework version. Whoever hits a breaking change first writes the fix pattern for the others.
```

```text
/flock build the export feature contract-first: api, frontend, docs, tests. Frontend and docs wait for the API shape.
```

```text
/flock translate this announcement into German, French, Spanish, Japanese and Portuguese. One agent builds a glossary first; every translator must follow it.
```

```text
/flock turn this podcast transcript into chapters, a summary, three shorts and social posts. No two shorts from the same moment.
```

Not using the plugin? Drop the `/flock` and say "use the flock protocol" instead.

## How it works

```mermaid
flowchart LR
  O([Orchestrator]) -- board_start --> P[slot 0: plan]
  O -- spawns one wave --> A1([agent: backend])
  O -- spawns one wave --> A2([agent: tests])
  A1 -- writes own --> S1[slot 1: backend]
  A2 -- writes own --> S2[slot 2: tests]
  A1 -. reads any .-> S2
  A2 -. reads any .-> S1
  A1 -. reads .-> P
  A2 -. reads .-> P
  S1 & S2 & P --> L[(event log)]
  L --> V[[viewer]]
```

Every write, read and wait lands in an append-only event log in a local SQLite file. The viewer reads that log, so it can show and replay exactly what happened.

### The 5 tools

| Tool | What it does |
| --- | --- |
| `board_start` | Create a run from an `objective` and 1-16 slot names. Slot 0 is `plan`. Returns the `run_id` and one write token per slot. |
| `board_write` | Replace your whole slot (max 100,000 chars). `done: true` marks it finished. Rejected without the owning token. |
| `board_read` | Read any slot: value, status and age, or a normal "no value yet" answer. |
| `board_status` | One line per slot: name, `empty` / `working` / `done`, size, last update. The cheap sweep. |
| `board_wait` | Hold server-side until a slot is `written` or `done` (1-120 s, default 30). A timeout is a normal answer. |

Full inputs, outputs and errors: [docs/CONTRACT.md](docs/CONTRACT.md).

### The protocol

- **Plan.** Split the task into 2-6 parts with an "ignore" list each, put hard dependencies into waves, write the plan to slot 0.
- **Spawn.** Launch every agent of a wave in one message, so they really run in parallel.
- **Write early.** Each agent writes a status first, findings often, and `done` at the end.
- **Check siblings** at three checkpoints: after the first write, before touching shared ground, before the final write.
- **Synthesize.** Read the `done` slots, merge, report gaps honestly, re-run a failed part once.

The long version, with a worked example: [docs/guide/protocol.md](docs/guide/protocol.md).

## The viewer

```sh
npx flockboard view
```

<img src="docs/assets/viewer.png" alt="Flockboard viewer: run list on the left, slot cards with cooking and COOKED pills, and a timeline with one lane per slot" width="820">

- **Cards**, one per slot, going `waiting on it` → `cooking` → `COOKED`.
- **Timeline** with one lane per slot: every write, read, wait and wake.
- **Who-read-whom arrows** from the reader's lane to the slot it read. The "they talked" moment.
- **Replay** at 1x, 4x or 16x. Scrub, or click the timeline to seek. **LIVE** jumps back to now.
- **Scoreboard**: `MEGA COOKED. 4/4 slots. 0 clobbered. 12 reads. 2 waits.`

Share a run as one self-contained HTML file (no server, no tokens, autoplays at 4x):

```sh
npx flockboard view --export r_7f3k2a -o pr-review.html
```

Streaming or recording? Open `http://127.0.0.1:4545/?stream=1`: big type, no controls, always follows the newest run. Add it to OBS as a Browser Source.

<img src="docs/assets/stream.png" alt="Stream mode: a large dark full-screen board for OBS" width="820">

Every viewer feature: [docs/guide/viewer.md](docs/guide/viewer.md).

## Options

| Env var | Default | Meaning |
| --- | --- | --- |
| `FLOCKBOARD_STORE` | `sqlite` | `sqlite` (shared across processes, persistent) or `memory` (one process, gone on exit) |
| `FLOCKBOARD_DB` | `~/.flockboard/board.db` | SQLite file. The server and the viewer must point at the same file. |
| `FLOCKBOARD_TTL_HOURS` | `24` | Runs older than this expire and are pruned on each `board_start` |

| `flockboard view` flag | Default | Meaning |
| --- | --- | --- |
| `--port <n>` | `4545` | Port on `127.0.0.1`. If taken, tries the next 10. |
| `--no-open` | off | Print the URL, don't open a browser |
| `--export <run_id>` | | Write a self-contained replay HTML file and exit |
| `-o, --output <file>` | `flockboard-<run_id>.html` | Output path for `--export` |

More: [docs/guide/configuration.md](docs/guide/configuration.md).

## When NOT to flock

- **The task is small.** One agent finishes before six finish reading the plan.
- **The work is sequential.** If B needs all of A, run A, then B.
- **The parts share nothing.** Plain subagents are fine when nobody needs a sibling's answer.
- **You need a message bus, a queue or cross-machine swarms.** Flockboard is a board for one orchestrator's agents on one machine.

## FAQ

<details>
<summary><b>Does it work with my client?</b></summary>

If it runs MCP servers over stdio, yes. The full experience needs parallel subagents. Without them, the parts run one after another and the board still keeps them separate and readable. Per-client setup: [install guide](docs/guide/install.md).

</details>

<details>
<summary><b>Where is my data? Does anything leave my machine?</b></summary>

Everything lives in a local SQLite file, `~/.flockboard/board.db`. No cloud, no telemetry. The viewer binds to `127.0.0.1` only and never returns tokens. Tokens appear in exactly one tool response: `board_start`, to the orchestrator. Runs expire after 24 hours by default. Exported replay files do contain full slot values, so read one before you share it.

</details>

<details>
<summary><b>Do all subagents share one server process?</b></summary>

Not necessarily, and they don't need to. A client may start its own `npx flockboard` per session or per subagent. They all open the same SQLite file (WAL mode), so every process sees every write, and `board_wait` polls the file every 250 ms. Just don't set `FLOCKBOARD_STORE=memory` if your client may spawn more than one process.

</details>

<details>
<summary><b>Windows?</b></summary>

Yes. If your client can't start `npx` directly on native Windows, use `"command": "cmd", "args": ["/c", "npx", "-y", "flockboard"]`.

</details>

<details>
<summary><b>Why not just a shared markdown file?</b></summary>

A shared file gets clobbered by whoever writes last, a missing file reads as an error, and nothing tells agents when to check it. Flockboard has single-writer slots, a non-error "not yet", a bounded server-side wait, a protocol agents follow, and a viewer that shows who read what.

</details>

<details>
<summary><b>What does it cost in tokens?</b></summary>

Each tool call costs a little, and reading a slot costs roughly its size. `board_status` is the cheap sweep (one line per slot), and the protocol reads siblings at three checkpoints, not constantly. The payoff is skipped duplicate work. We're benchmarking plain subagents against Flockboard on the same tasks and will publish the numbers, losses included.

</details>

More answers: [docs/guide/faq.md](docs/guide/faq.md).

## Docs

| Guide | What's in it |
| --- | --- |
| [Install](docs/guide/install.md) | Every client in depth, plus troubleshooting |
| [Protocol](docs/guide/protocol.md) | How agents coordinate, the agent rules, a worked example |
| [Viewer](docs/guide/viewer.md) | Live view, replay, export, stream mode and OBS |
| [Configuration](docs/guide/configuration.md) | Env vars, flags, data location, expiry |
| [FAQ](docs/guide/faq.md) | The longer answers |
| [Tool contract](docs/CONTRACT.md) | The spec: every input, output and error |
| [Architecture](docs/architecture.md) | Entry-point trace, runtime components, data flow and repository map |

## Roadmap

- **Benchmark:** the same tasks with plain subagents and with Flockboard. Duplicated work, tokens, wall time, blind quality rating. Losses included.
- **Streamable HTTP transport**, so many clients can share one server.
- **Redis backend** for swarms across machines.
- **Named coordination patterns** in the skill: hypothesis board, claim board, debate waves.

Status: early (v0.1). The tool contract may still change; [docs/CONTRACT.md](docs/CONTRACT.md) is the source of truth.

## Contributing

PRs welcome. Sign off your commits (`git commit -s`). Start with [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[Apache-2.0](LICENSE)

<sub>Built by Aniruddha Chowdhury and Manoj Kumar Shivva.</sub>
