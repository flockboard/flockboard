# Flockboard architecture

This document traces the repository from executable entry points through the MCP tools, coordination logic, persistence, viewer, plugin, tests, and delivery paths.

## System context

```mermaid
flowchart LR
    O[Orchestrator / MCP client]
    A[Parallel subagents]
    P["Claude plugin<br/>/flock command + protocol skill"]
    MCP["Flockboard MCP server<br/>Node.js, stdio"]
    DB[(SQLite board.db<br/>runs, slots, events)]
    MEM[(MemoryStore)]
    V["Viewer<br/>127.0.0.1 HTTP + browser"]
    X[Static replay HTML]

    O <--> P
    P -->|"spawns"| A
    O <-->|MCP stdio| MCP
    A <-->|MCP stdio| MCP
    MCP --> DB
    MCP -. "FLOCKBOARD_STORE=memory" .-> MEM
    DB --> V
    V -->|browser API| O
    V -->|export embeds run JSON| X
```

Flockboard has no central application server or remote database. MCP clients launch the Node package as a subprocess; the SQLite implementation is the shared state between that MCP process and the optional viewer process.

## Entry-point map

```mermaid
flowchart TD
    BIN[npx flockboard]
    CLI["packages/server/src/cli.ts"]
    SQLITE_CHECK["ensureSqlite()"]
    STORE_OPEN["openStore()"]
    MEM["MemoryStore"]
    SQL["SqliteStore"]
    MCP_CREATE["createServer(store, ttl)"]
    MCP_TRANS["StdioServerTransport"]
    VIEW_MODE["process.argv[2] === view"]
    VIEW_CREATE["createViewServer()"]
    VIEW_LISTEN["listen() on 127.0.0.1"]
    EXPORT["exportRun()"]
    BROWSER[Browser opens viewer URL]

    BIN --> CLI
    CLI --> VIEW_MODE
    VIEW_MODE -->|no| SQLITE_CHECK
    SQLITE_CHECK -->|available| STORE_OPEN
    STORE_OPEN -->|FLOCKBOARD_STORE=memory| MEM
    STORE_OPEN -->|default SQLite| SQL
    MEM --> MCP_CREATE
    SQL --> MCP_CREATE
    MCP_CREATE --> MCP_TRANS

    VIEW_MODE -->|yes| SQLITE_CHECK
    SQLITE_CHECK -->|available| SQL
    SQL --> VIEW_CREATE
    SQL --> EXPORT
    VIEW_CREATE --> VIEW_LISTEN
    VIEW_LISTEN --> BROWSER
```

The package executable is `dist/cli.js`, compiled from `packages/server/src/cli.ts`. It detects whether SQLite is available, relaunches Node 22.5-22.12 with `--experimental-sqlite` when needed, then selects MCP or viewer mode.

## Runtime component architecture

```mermaid
flowchart TB
    subgraph External["External actors"]
        MC[MCP client / orchestrator]
        AG[Subagents]
        BR[Browser]
    end

    subgraph ServerPkg["packages/server"]
        subgraph Transport["CLI and transport"]
            CLI[cli.ts]
            STDIO[StdioServerTransport]
            HTTP[Node HTTP server]
        end

        subgraph MCP["MCP layer"]
            SERVER[server.ts<br/>createServer]
            TOOLS["Zod schemas<br/>tool registration"]
        end

        subgraph Domain["Coordination domain"]
            BOARD[board.ts<br/>start, write, read, status, wait]
            TYPES[store.ts types]
        end

        subgraph Storage["Store implementations"]
            STORE_INTERFACE[Store interface]
            MEMORY[MemoryStore]
            SQLITE[SqliteStore]
        end

        subgraph Viewer["Viewer"]
            VIEW[view.ts<br/>API + export]
            HTML[viewer/index.html]
        end
    end

    MC -->|"MCP JSON-RPC"| STDIO
    AG -->|"MCP JSON-RPC"| STDIO
    STDIO --> SERVER
    CLI --> STDIO
    SERVER --> TOOLS
    TOOLS -->|"validated arguments"| BOARD
    BOARD --> STORE_INTERFACE
    STORE_INTERFACE <--> MEMORY
    STORE_INTERFACE <--> SQLITE
    CLI --> HTTP
    HTTP --> VIEW
    VIEW --> SQLITE
    VIEW --> HTML
    BR -->|"GET / and /api/runs"| HTTP
    HTML -->|"poll API"| VIEW
```

## MCP tool dispatch

All five tools are registered in `server.ts`. Zod validates MCP inputs; board functions implement domain behavior; `reply()` converts a board `Result` into MCP text plus `structuredContent`.

```mermaid
sequenceDiagram
    actor Client as MCP client / agent
    participant SDK as McpServer
    participant Board as board.ts
    participant Store as Store

    Client->>SDK: board_start(objective, slots)
    SDK->>Board: start(board, objective, slots)
    Board->>Board: validate and generate run_id + tokens
    Board->>Store: prune old runs
    Board->>Store: createRun + log start
    Board-->>SDK: text + structuredContent
    SDK-->>Client: CallToolResult

    Client->>SDK: board_write(run_id, slot, value, token, done)
    SDK->>Board: write(...)
    Board->>Store: getRun / getSlot
    Board->>Board: verify slot token and value limit
    alt wrong token or invalid write
        Board->>Store: log reject
        Board-->>SDK: isError=true
    else valid write
        Board->>Store: writeSlot
        Board->>Store: log write
        Board->>Store: events(run_id)
        Board->>Board: calculate unread siblings
        Board-->>SDK: text + unread_siblings
    end

    Client->>SDK: board_read/status/wait
    SDK->>Board: corresponding operation
    Board->>Store: lookup + event read/status/wait
    Board-->>SDK: text + structuredContent
```

## Domain model

```mermaid
erDiagram
    RUN ||--o{ SLOT : contains
    RUN ||--o{ EVENT : produces
    RUN {
        string id PK
        string objective
        string[] slotNames
        string[] tokens
        integer createdAt
    }
    SLOT {
        integer slot PK
        string name
        enum status
        string value
        integer updatedAt
    }
    EVENT {
        integer id PK
        integer ts
        enum kind
        integer slot
        integer size
        string value
        boolean done
        integer bySlot
    }
```

- Slot `0` is always `plan`; slot `1..N` belong to one subagent each.
- Each slot has a separate write token, but reads and status are not token-protected.
- Status is derived from the latest slot write: `empty`, `working`, or `done`.
- Event kinds are `start`, `write`, `read`, `wait`, `wake`, `timeout`, `reject`, and `status`.
- `bySlot` records which caller performed a read/wait/status for the viewer's "who read whom" visualization.

## Persistence architecture

```mermaid
flowchart LR
    subgraph StoreContract["Store interface"]
        OPS["createRun<br/>getRun<br/>getSlot<br/>listSlots<br/>writeSlot<br/>logEvent<br/>events<br/>prune"]
    end

    OPS --> MEMORY[MemoryStore]
    OPS --> SQLITE[SqliteStore]

    MEMORY --> MAPS["in-memory Maps + array"]

    SQLITE --> DB[(~/.flockboard/board.db)]
    DB --> RUNS[runs]
    DB --> SLOTS[slots]
    DB --> EVENTS[events]

    SQLITE --> WAL[SQLite WAL mode]
    SQLITE --> MIGRATE["add missing event columns"]
    SQLITE --> PRUNE["transactional prune"]
```

SQLite is the default and is also the handoff point between MCP and viewer processes. `board_wait` polls `getSlot()` every 250 ms, so it works across processes sharing the SQLite file. Memory mode is process-local and intentionally cannot be viewed with `flockboard view`.

### SQLite schema

```text
runs
  id PK, objective, slot_names JSON, tokens JSON, created_at

slots
  run_id, slot, value, done, updated_at
  PK(run_id, slot)

events
  id AUTOINCREMENT PK, run_id, ts, kind, slot, size,
  value, done, by_slot
```

The viewer reads slot and event state directly. `runDetail()` deliberately strips tokens.

## Viewer and replay architecture

```mermaid
flowchart TD
    CLI_VIEW["flockboard view"]
    HTTP["Node HTTP server"]
    API_RUNS["GET /api/runs"]
    API_DETAIL["GET /api/runs/:id"]
    PAGE["GET /"]
    HTML["viewer/index.html"]
    EXPORT["flockboard view --export"]
    STATIC["Self-contained HTML"]

    CLI_VIEW --> HTTP
    HTTP --> API_RUNS
    HTTP --> API_DETAIL
    HTTP --> PAGE
    PAGE --> HTML
    HTML -->|"poll every 5 seconds"| API_RUNS
    HTML -->|"poll detail every second"| API_DETAIL
    CLI_VIEW --> EXPORT
    EXPORT -->|"runDetail + embedded JSON"| STATIC
```

The viewer has three modes:

- **Live:** server-backed board, run list, incremental polling, replay controls.
- **Static export:** embedded token-free run JSON, no network calls, replay begins at event 0 and exports with no server dependency.
- **Stream:** `?stream=1`; always follows the newest run and hides the normal controls/sidebar for OBS use.

The browser reconstructs cards and the timeline from slot state plus ordered events. It renders writes, reads, waits, wake/timeout results, rejected writes, status checks, and read arrows.

## Agent protocol architecture

```mermaid
sequenceDiagram
    actor User
    participant Orchestrator as Orchestrator
    participant Plugin as /flock command / skill
    participant Board as Flockboard MCP
    actor Agent1 as Subagent 1
    actor Agent2 as Subagent 2

    User->>Plugin: /flock task
    Plugin->>Orchestrator: load protocol
    Orchestrator->>Board: board_start(objective, slots)
    Board-->>Orchestrator: run_id + slot 0..N tokens
    Orchestrator->>Board: board_write(slot 0, plan, done=true)
    Orchestrator->>Agent1: run_id, slot, own token, scope
    Orchestrator->>Agent2: run_id, slot, own token, scope
    par Agents coordinate
        Agent1->>Board: write own slot
        Agent1->>Board: read plan/siblings
        Agent2->>Board: write own slot
        Agent2->>Board: wait or read siblings
    end
    Agent1->>Board: final write done=true
    Agent2->>Board: final write done=true
    Orchestrator->>Board: board_status(by_slot=0)
    Orchestrator->>Board: board_read(done slots, by_slot=0)
    Orchestrator->>Orchestrator: merge findings and report
```

The Claude plugin (`plugin/.claude-plugin/plugin.json`) declares the MCP server and `/flock` command. `plugin/.mcp.json` launches `npx flockboard`. `plugin/skills/flock-protocol/SKILL.md` defines the orchestration rules. `prompts/AGENTS.md` is the equivalent protocol for MCP clients without skill support.

## Repository map

```mermaid
flowchart TD
    ROOT[Repository root]
    ROOT --> SERVER["packages/server/<br/>publishable npm package"]
    ROOT --> PLUGIN["plugin/<br/>Claude plugin"]
    ROOT --> CLAUDE[".claude-plugin/<br/>marketplace manifest"]
    ROOT --> PROMPTS["prompts/AGENTS.md<br/>portable protocol"]
    ROOT --> DOCS["docs/<br/>contract and guides"]
    ROOT --> BENCH["bench/<br/>task benchmarks"]
    ROOT --> SITE["site/<br/>marketing and replay pages"]
    ROOT --> CI[".github/workflows/<br/>CI and release"]

    SERVER --> SRC["src/cli.ts<br/>src/server.ts<br/>src/board.ts<br/>src/store.ts<br/>src/sqlite-store.ts<br/>src/view.ts"]
    SERVER --> TEST["test/<br/>board, MCP, viewer tests"]
    SERVER --> VIEWER["viewer/index.html"]
    PLUGIN --> CMD["commands/flock.md"]
    PLUGIN --> SKILL["skills/flock-protocol/SKILL.md"]
    PLUGIN --> MCP_CONFIG[".mcp.json"]
```

## Build, test, and release

```mermaid
flowchart LR
    SRC[TypeScript source]
    TSC[tsc NodeNext]
    DIST[dist/*.js]
    BIN[npm bin flockboard]
    VITEST[Vitest]
    CI[GitHub Actions]
    NPM[npm package]
    GH[GitHub release]

    SRC --> TSC
    TSC --> DIST
    DIST --> BIN
    SRC --> VITEST
    CI -->|matrix: Linux/macOS/Windows; Node 22/24| TSC
    CI --> VITEST
    VITEST --> CI
    TAG[v* tag] --> CI
    CI --> NPM
    CI --> GH
```

The monorepo has one npm workspace: `packages/server`. CI builds and tests it across Linux, macOS, Windows, Node 22, and Node 24. Plugin manifests are separately JSON-validated. A matching `v*` tag publishes the server package with npm trusted publishing and creates a GitHub release.

## Configuration and process boundaries

| Setting | Default | Boundary |
|---|---|---|
| `FLOCKBOARD_STORE` | `sqlite` | Selects `SqliteStore` or `MemoryStore` |
| `FLOCKBOARD_DB` | `~/.flockboard/board.db` | SQLite file shared by MCP and viewer |
| `FLOCKBOARD_TTL_HOURS` | `24` | Run expiry/pruning boundary |
| `npx flockboard view --port` | `4545` | Viewer bind/port boundary |
| `npx flockboard view --export` | `<cwd>/flockboard-<run>.html` | Static artifact boundary |

Security and isolation boundaries are local and minimal:

- The HTTP viewer listens only on `127.0.0.1`.
- The viewer API and static export never expose write tokens.
- Slot ownership is enforced only in `board_write` by a secret token.
- SQLite runs and event logs are local data; no authentication or remote transport is built into the MCP process.
