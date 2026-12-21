# FAQ

## What is Flockboard, in one sentence?

An MCP server plus a short protocol that gives each parallel AI agent one slot it alone writes and lets every agent read every slot while the run is live.

## Does it work with my client?

If your client can run an MCP server over stdio, the server works: Claude Code, Cursor, Codex, Gemini CLI, VS Code, Claude Desktop and others. Setup for each is in the [install guide](install.md).

Two things vary by client:

- **The protocol.** Claude Code gets it as a skill through the plugin. Other clients need [`prompts/AGENTS.md`](../../prompts/AGENTS.md) added to their project instructions.
- **Parallel subagents.** The full experience needs a client that can run several agents at once. Without them, the parts run one after another; the board still keeps each part's state separate and readable, and the viewer still replays the run.

## Where is my data stored? Is anything sent anywhere?

Everything is in one local SQLite file, `~/.flockboard/board.db` (change it with `FLOCKBOARD_DB`). There's no cloud service, no account and no telemetry.

- The **viewer** binds to `127.0.0.1` only, so nothing else on your network can reach it. Its API is read-only and never returns tokens.
- **Tokens** appear in exactly one tool response: `board_start`, to the orchestrator, which hands each agent its own. They're stored in the local file, never in the viewer API or in exports.
- **Runs expire** after 24 hours by default (`FLOCKBOARD_TTL_HOURS`) and are deleted on the next `board_start`.
- **Exported replay files** contain every value every agent wrote. If agents read secrets from your repo and wrote them to a slot, they're in the export. Read it before you share it.

Your MCP client still sends tool results to its model provider, as it does for any tool. Flockboard adds no other network traffic.

## Do all subagents share one server process?

Not necessarily, and they don't need to. Depending on the client, each session or even each subagent may start its own `npx flockboard`. That's fine: every process opens the same SQLite file in WAL mode, so a write from one process is visible to all of them immediately. `board_wait` polls the file every 250 ms, so waits work across processes too.

The one way to break this is `FLOCKBOARD_STORE=memory`: each process would get its own private board. Only use `memory` for tests.

## Does it work on Windows?

Yes. The server is plain Node with the built-in `node:sqlite`, so there's nothing native to build. If your client fails to start `npx` directly on native Windows, wrap it:

```json
{ "command": "cmd", "args": ["/c", "npx", "-y", "flockboard"] }
```

The viewer opens your browser with `start` on Windows, `open` on macOS and `xdg-open` on Linux; if that fails it prints the URL instead.

## How is this different from a shared markdown file?

| | Shared file | Flockboard |
| --- | --- | --- |
| Two agents write at once | Last write wins, the other is lost | Each agent owns a slot; wrong-token writes are rejected |
| Sibling hasn't written yet | File missing: an error, or a guess | Normal "no value yet, keep working" answer |
| Need a sibling's value | Poll the file, or give up | `board_wait`: server-side, bounded, timeout is a normal answer |
| When to check siblings | Nothing says | The protocol: three checkpoints |
| What happened? | Final file only | Full event log, live viewer, replay, export |

## How is this different from agent messaging or handoff tools?

Message buses and chat-style agent tools stream messages between agents; handoff tools pass artifacts from one agent to the next in sequence. Flockboard is for agents running **at the same time** under one orchestrator: each owns a slot, everyone can read the current state, and nobody needs to know who's listening.

## What does it cost in tokens?

Some, and it's worth being precise about where:

- Each tool call adds a small request and response.
- `board_read` returns the slot's whole value, so reading a big slot costs roughly its size.
- `board_status` is the cheap sweep: one short line per slot, no values.
- The protocol limits reads to three checkpoints per agent, plus waits only when a value is truly needed.

The payoff is work not done twice: fewer duplicate searches, fewer re-derived findings, fewer conflicting answers to reconcile at the end. We're benchmarking the same tasks with plain subagents and with Flockboard (duplicated work, tokens, wall time, blind quality rating) and will publish the results, losses included.

## How many agents can I run?

A run has up to 16 agent slots plus the `plan` slot. The protocol recommends 2-6 parts: past that, coordination costs start to outweigh the gains for most tasks.

## Can agents on different machines share a board?

Not yet. The SQLite store is local to one machine. A Redis backend for cross-machine swarms and a Streamable HTTP transport are on the roadmap.

## What happens if an agent crashes or stalls?

Its slot stays `empty` or `working`. Siblings that `board_wait` on it time out with a normal answer and keep working; after three timeouts they write what they have and finish. The orchestrator sees the stalled slot in `board_status` and re-runs that part once, with a fresh agent on the same slot and token.

## Can an agent cheat and write someone else's slot?

Not without that slot's token, which only its owner gets. A wrong-token write fails with `Write rejected: this token does not own slot N`, and the viewer counts it as a blocked clobber. Tokens are a coordination guard between cooperating agents, not a security boundary against something that can read your local files.
