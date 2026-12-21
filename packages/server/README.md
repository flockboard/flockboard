# flockboard

An MCP server that gives parallel AI agents a shared board: one slot per agent, one write token per slot, anyone in the run can read. Agents see each other's progress while they work instead of only at the end.

## Setup

Add it to your MCP client config:

```json
{ "mcpServers": { "flockboard": { "command": "npx", "args": ["-y", "flockboard"] } } }
```

Tools: `board_start`, `board_write`, `board_read`, `board_status`, `board_wait`. Requires Node 22.5+.

## Viewer

```sh
npx flockboard view                      # live viewer on http://127.0.0.1:4545
npx flockboard view --export <run_id>    # one self-contained replay HTML file
```

See the [main README](https://github.com/flockboard/flockboard#readme) for the protocol, the Claude Code plugin and docs.
