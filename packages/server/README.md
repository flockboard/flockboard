# flockboard

**SWARM IT. MEGA COOK IT. NOBODY WAITS.**

Your subagents can't see each other. Flockboard lets them.

![The Flockboard viewer replaying a real 4-agent PR review: security, performance, tests and api-compat reviewers fill their slots in parallel while the timeline shows the orchestrator waiting on each](https://raw.githubusercontent.com/flockboard/flockboard/main/docs/assets/hero.gif)

An MCP server plus a short protocol for parallel AI agents. Every agent gets **one slot it alone writes**, any agent can **read any slot** mid-run, and an empty slot is a normal "not yet", not an error. Works in Claude Code, Cursor, Codex, Gemini CLI, VS Code and any other MCP client. Requires Node >= 22.5.

## Quick start

**Claude Code** (server, protocol skill and `/flock` command):

```text
/plugin marketplace add flockboard/flockboard
/plugin install flockboard@flockboard
/flock onboard me to this repo. full send.
```

**Any MCP client** (Cursor `.cursor/mcp.json`, Gemini CLI `settings.json`, Claude Desktop `claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "flockboard": { "command": "npx", "args": ["-y", "flockboard"] }
  }
}
```

**Codex:** `codex mcp add flockboard -- npx -y flockboard`

Clients without skills: add [`prompts/AGENTS.md`](https://github.com/flockboard/flockboard/blob/main/prompts/AGENTS.md) to your project instructions. Setup for every client: [install guide](https://github.com/flockboard/flockboard/blob/main/docs/guide/install.md).

Tools: `board_start`, `board_write`, `board_read`, `board_status`, `board_wait`. Spec: [CONTRACT.md](https://github.com/flockboard/flockboard/blob/main/docs/CONTRACT.md).

## Viewer

```sh
npx flockboard view                              # live viewer on http://127.0.0.1:4545
npx flockboard view --export <run_id> -o run.html  # one self-contained replay file
```

![Flockboard viewer with slot cards and a timeline of who read whom](https://raw.githubusercontent.com/flockboard/flockboard/main/docs/assets/viewer.png)

Cards per slot, a timeline with who-read-whom arrows, replay at 1x/4x/16x, and `?stream=1` for streaming and recording.

Data stays local: `~/.flockboard/board.db`, viewer bound to `127.0.0.1`.

**Full docs, protocol and FAQ:** [github.com/flockboard/flockboard](https://github.com/flockboard/flockboard#readme)

Apache-2.0 · Built by Aniruddha Chowdhury and Manoj Kumar Shivva.
