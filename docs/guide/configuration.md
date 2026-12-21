# Configuration

Flockboard has three environment variables and four viewer flags. The defaults are right for almost everyone.

## Environment variables

| Var | Default | Meaning |
| --- | --- | --- |
| `FLOCKBOARD_STORE` | `sqlite` | `sqlite`: a file shared by every process, survives restarts. `memory`: one process only, gone when it exits. |
| `FLOCKBOARD_DB` | `~/.flockboard/board.db` | Path of the SQLite file. |
| `FLOCKBOARD_TTL_HOURS` | `24` | Runs older than this expire. Zero, negative or non-numeric values fall back to 24. |

Set them in your client's MCP config with `env`:

```json
{
  "mcpServers": {
    "flockboard": {
      "command": "npx",
      "args": ["-y", "flockboard"],
      "env": { "FLOCKBOARD_DB": "/Users/me/work/flock.db", "FLOCKBOARD_TTL_HOURS": "72" }
    }
  }
}
```

The viewer reads the same variables, so set them in your shell too:

```sh
FLOCKBOARD_DB=/Users/me/work/flock.db npx flockboard view
```

### When to use `memory`

Tests, and clients that are guaranteed to run a single server process. Many clients start one server per session or per subagent; with `memory`, each of those would have its own private board and agents couldn't see each other. The viewer refuses to run with `memory`.

## CLI

| Command | What it does |
| --- | --- |
| `npx flockboard` | Start the MCP server on stdio. Your client runs this; you rarely do. |
| `npx flockboard view` | Start the live viewer on `127.0.0.1`. |
| `npx flockboard view --export <run_id>` | Write a self-contained replay HTML file and exit. |

### `view` flags

| Flag | Default | Meaning |
| --- | --- | --- |
| `--port <n>` | `4545` | Port to bind on `127.0.0.1`. If it's taken, tries the next 10. |
| `--no-open` | off | Print the URL without opening a browser. |
| `--export <run_id>` | | Export that run and exit. |
| `-o, --output <file>` | `flockboard-<run_id>.html` | Output path for `--export`, relative to the current directory. |

## Where data lives

One SQLite file, by default `~/.flockboard/board.db`, opened in WAL mode (so you'll also see `board.db-wal` and `board.db-shm` next to it). It holds:

| Table | Contents |
| --- | --- |
| `runs` | id, objective, slot names, write tokens, created time |
| `slots` | current value and status of each slot |
| `events` | append-only log of every start, write (with the full value), read, wait, wake, timeout and rejected write |

The event log is what makes replay possible. Nothing is sent anywhere.

## Expiry and pruning

- A run expires `FLOCKBOARD_TTL_HOURS` after it was created. Tools treat an expired run like an unknown one.
- Expired runs are **deleted** (runs, slots and events) every time any agent calls `board_start`.
- The viewer shows whatever is still in the file. A run past its TTL stays visible until the next `board_start` prunes it.

Want a run to outlive the TTL? Export it with `npx flockboard view --export <run_id>`; the HTML file keeps the whole replay.

## Resetting

Stop your MCP clients and the viewer, then delete the file:

```sh
rm ~/.flockboard/board.db ~/.flockboard/board.db-wal ~/.flockboard/board.db-shm
```

The server recreates it on next start. Databases from older versions are upgraded in place (missing columns are added on open).

## Limits

| Limit | Value |
| --- | --- |
| Slots per run | 1-16 named slots, plus slot 0 `plan` |
| Slot name | 1-40 chars, `[a-z0-9-]`, unique, `plan` is reserved |
| Objective | 1-2000 chars |
| Slot value | 100,000 chars per write |
| `board_wait` timeout | 1-120 s, default 30 |

Full spec: [docs/CONTRACT.md](../CONTRACT.md).
