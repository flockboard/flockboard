# Install

Flockboard is one npm package, `flockboard`. Your MCP client starts it with `npx -y flockboard`, and it talks MCP over stdio. You need **Node >= 22.5** (it uses the built-in `node:sqlite`, so there's nothing native to compile).

```sh
node --version   # v22.5.0 or newer
```

Two parts make a flock work:

1. **The server**, which gives agents the five `board_*` tools.
2. **The protocol**, which tells the orchestrator and its agents how to use them. In Claude Code it ships as a skill in the plugin. Everywhere else, add [`prompts/AGENTS.md`](../../prompts/AGENTS.md) to your project instructions.

Config paths below were checked against each client's docs in December 2026. Clients change fast: if a path doesn't work, check your client's MCP docs and use the same `command` and `args`.

## Claude Code

### Plugin (recommended)

```text
/plugin marketplace add flockboard/flockboard
/plugin install flockboard@flockboard
```

This installs three things: the MCP server (`npx -y flockboard`), the `flock-protocol` skill, and the `/flock` command. Try it:

```text
/flock onboard me to this repo. full send.
```

If another plugin also has a `/flock` command, use the namespaced form `/flockboard:flock`.

### Server only

```sh
claude mcp add --transport stdio --scope user flockboard -- npx -y flockboard
```

`--scope user` makes it available in every project; leave it out to add it to the current project only, or use `--scope project` to write a shared `.mcp.json`. The `--` matters: everything after it is the server command. Check with `claude mcp get flockboard` or `/mcp`.

Without the plugin you have no skill, so add [`prompts/AGENTS.md`](../../prompts/AGENTS.md) to your `CLAUDE.md` (or reference it from there).

## Cursor

Project: `.cursor/mcp.json` in the project root. Global: `~/.cursor/mcp.json`.

```json
{
  "mcpServers": {
    "flockboard": { "command": "npx", "args": ["-y", "flockboard"] }
  }
}
```

Then add the protocol: paste [`prompts/AGENTS.md`](../../prompts/AGENTS.md) into your project's rules or instructions file.

## Codex

One command:

```sh
codex mcp add flockboard -- npx -y flockboard
```

Or edit `~/.codex/config.toml` (or `.codex/config.toml` in a trusted project):

```toml
[mcp_servers.flockboard]
command = "npx"
args = ["-y", "flockboard"]
```

Check with `codex mcp list`. Codex reads `AGENTS.md`, so copy [`prompts/AGENTS.md`](../../prompts/AGENTS.md) into yours (or append it to an existing one).

## Gemini CLI

User: `~/.gemini/settings.json`. Project: `.gemini/settings.json`.

```json
{
  "mcpServers": {
    "flockboard": { "command": "npx", "args": ["-y", "flockboard"] }
  }
}
```

Gemini CLI also has `gemini mcp add` (`-s user` or `-s project`); see its docs for the exact argument handling. Add the protocol to your project's instructions file (by default `GEMINI.md`).

## VS Code (GitHub Copilot agent mode)

Workspace: `.vscode/mcp.json`. Note the top-level key is `servers`, and each entry has a `type`:

```json
{
  "servers": {
    "flockboard": { "type": "stdio", "command": "npx", "args": ["-y", "flockboard"] }
  }
}
```

Or add it to your user profile from a terminal:

```sh
code --add-mcp '{"name":"flockboard","type":"stdio","command":"npx","args":["-y","flockboard"]}'
```

Newer Copilot setups also read a workspace-root `.mcp.json` with `mcpServers`. VS Code's MCP config has changed several times, so check its docs if the server doesn't appear.

## Claude Desktop

Open **Settings → Developer → Edit Config**. The file lives at:

| OS | Path |
| --- | --- |
| macOS | `~/Library/Application Support/Claude/claude_desktop_config.json` |
| Windows | `%APPDATA%\Claude\claude_desktop_config.json` |
| Linux | `~/.config/Claude/claude_desktop_config.json` |

```json
{
  "mcpServers": {
    "flockboard": { "command": "npx", "args": ["-y", "flockboard"] }
  }
}
```

Quit Claude Desktop completely and start it again. Claude Desktop has no parallel subagents, so a flock there runs its parts one after another. The board still keeps each part's state separate and readable, and the viewer still shows the run.

## Any other MCP client

Whatever the file is called, the server entry is the same:

- command: `npx`
- args: `-y`, `flockboard`
- transport: stdio

Then add [`prompts/AGENTS.md`](../../prompts/AGENTS.md) wherever your client reads project instructions.

## Pinning a version

`npx -y flockboard` always fetches the latest release. To pin, use `flockboard@0.1.0` in `args`. Or install globally with `npm i -g flockboard` and set `"command": "flockboard", "args": []`.

## Check it works

1. Ask your agent: "Call `board_start` with objective `smoke test` and slots `a`, `b`, then `board_status`." You should see a `run_id` and three slots (`plan`, `a`, `b`), all `empty`.
2. Run `npx flockboard view`. The run shows up in the sidebar.

## Troubleshooting

**The server doesn't start, or the client says "connection closed".**
Run `npx -y flockboard` in a terminal. It should sit silently waiting for input on stdin (that's correct; press Ctrl+C). If it errors instead, the error tells you why. Most often it's the Node version.

**`node:sqlite` or "unsupported engine" errors.**
Your client may launch a different, older Node than your terminal (common with nvm, Volta or GUI apps on macOS). Check `which node` and `node --version`, then either upgrade the default Node or set `command` to the absolute path of `npx` from a Node >= 22.5 install. (On Node 22.5–22.12, where SQLite is behind a flag, Flockboard 0.2.1+ adds the flag itself.)

**`npx` fails with E401, E404 or a company registry URL.**
Your npm points at a private registry that doesn't mirror `flockboard`. Add the public one to `args`: `["-y", "--registry=https://registry.npmjs.org", "flockboard"]`.

**Windows: `npx` not found or the server fails to spawn.**
Some clients can't launch `npx` directly on native Windows. Wrap it:

```json
{ "command": "cmd", "args": ["/c", "npx", "-y", "flockboard"] }
```

**The tools show up but agents don't coordinate.**
The server alone doesn't tell agents how to flock. Install the Claude Code plugin, or add [`prompts/AGENTS.md`](../../prompts/AGENTS.md) to your instructions.

**The viewer is empty but agents are writing.**
The viewer and the server must read the same SQLite file. If you set `FLOCKBOARD_DB` in your client's MCP config, set the same value when you run `npx flockboard view`. With `FLOCKBOARD_STORE=memory` there is nothing to view.

**Agents can't see each other's writes.**
You probably set `FLOCKBOARD_STORE=memory` and your client runs more than one server process. Remove it; the default SQLite store is shared across processes.

**"Unknown or expired run".**
Runs expire after `FLOCKBOARD_TTL_HOURS` (default 24). Start a new run.

**`Write rejected: this token does not own slot N`.**
An agent used the wrong slot number or another slot's token. That's the clobber guard working. The protocol tells agents to fix the slot or token, not to retry blindly.
