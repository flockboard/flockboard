# Flockboard tool contract (v0)

The single source of truth for the server, the skill and the docs. Change this file first, then the code.

## Concepts

- **Run:** one coordinated job. Has an `objective`, N named slots, and expires after a TTL (default 24h).
- **Slot:** numbered from 0. Slot 0 is always `plan` and is owned by the orchestrator. Slots 1..N are the agents' slots, named by the orchestrator (e.g. `backend`, `tests`).
- **Token:** each slot has one secret write token. Only the holder can write that slot. Anyone with the `run_id` can read any slot.
- **Status:** each slot is `empty`, `working` (written, not done) or `done`.
- **Empty is not an error.** Reads and waits on an empty slot return a normal, non-error answer that tells the agent to keep working.
- **Tool responses are plain text for the model.** No jokes, no emoji. Each tool also returns `structuredContent` with the same data as JSON.

## Tools

### `board_start`
Input: `objective: string` (1..2000 chars), `slots: string[]` (1..16 unique names, each 1..40 chars, `[a-z0-9-]`; `plan` is reserved).
Creates the run. Slot 0 = `plan`, slots 1..N = the given names in order.
Text:
```
run_id: r_7f3k2a
slot 0 plan      token: t_...
slot 1 backend   token: t_...
slot 2 tests     token: t_...
Write the plan to slot 0 now. Give each agent the run_id, its slot number and its token. Never share one slot's token with another agent.
```
structuredContent: `{ run_id, objective, slots: [{ slot, name, token }] }`

### `board_write`
Input: `run_id`, `slot: int`, `value: string` (max 100000 chars), `token`, `done?: boolean` (default false).
Replaces the whole slot. Sets status `done` if `done` is true, else `working`. A `done` slot can be written again (status follows the latest write).
Text: `Saved slot 2 (tests): 1234 chars, status working.`
Then a **sibling nudge** line, computed from events (reads/waits whose `by_slot` = the writer's slot): if any *other agent slot* (1..N, not 0, not self) has a value that this slot has not read since that sibling's latest write, append:
`Siblings with news you have not read: 3 (perf), 4 (api). board_read them with by_slot=2 before your final write; drop anything they already cover.`
If `done=true` and such unread siblings exist, the line instead says:
`You marked done without reading: 3 (perf). Read them now; if they overlap with yours, write again without the overlap.`
No nudge for slot 0 (the orchestrator) and none when nothing is unread. structuredContent gains `unread_siblings: number[]`.
Errors (`isError: true`): unknown or expired run; slot out of range; wrong token (`Write rejected: this token does not own slot 2 (tests).`); value too long.

### `board_read`
Input: `run_id`, `slot: int`, `by_slot?: int` (the caller's own slot number; optional, unauthenticated, only used to show who read whom in the viewer).
Text when written:
```
slot 2 (tests) [working, updated 14s ago]
<value>
```
Text when empty (NOT an error): `Slot 2 (tests) has no value yet. Continue your own work and check again later.`
Errors: unknown run, slot out of range.
structuredContent: `{ slot, name, status, value | null, updated_at | null }`

### `board_status`
Input: `run_id`, `by_slot?: int` (the caller's own slot, same meaning as in board_read). Logs a `status` event.
Text, one line per slot:
```
run r_7f3k2a: <objective>
0 plan     done     812 chars   updated 40s ago
1 backend  working  2301 chars  updated 3s ago
2 tests    empty
```
structuredContent: `{ run_id, objective, slots: [{ slot, name, status, size, updated_at | null }] }`

### `board_wait`
Input: `run_id`, `slot: int`, `by_slot?: int` (same as board_read), `until?: "written" | "done"` (default `"written"`), `timeout_s?: int` (1..120, default 30).
Returns as soon as the slot meets the condition, with the same text as `board_read`. On timeout (NOT an error): `Slot 2 (tests) is still <status> after 30s. Continue your own work and check again later.`
Implementation: poll the store every 250 ms, so it works across processes sharing a SQLite file.

## IDs and time

- `run_id`: `r_` + 6 random lowercase base36 chars. Token: `t_` + 24 random base64url chars (crypto).
- Times are epoch milliseconds in storage; text shows relative ages ("14s ago", "3m ago").

## Store interface (packages/server/src/store.ts)

```ts
export type SlotStatus = "empty" | "working" | "done";
export interface Run { id: string; objective: string; slotNames: string[]; tokens: string[]; createdAt: number; }
export interface Slot { slot: number; name: string; status: SlotStatus; value: string | null; updatedAt: number | null; }
export type EventKind = "start" | "write" | "read" | "wait" | "wake" | "timeout" | "reject" | "status";
export interface BoardEvent { id: number; runId: string; ts: number; kind: EventKind; slot: number | null; size: number | null; value: string | null; done: boolean | null; bySlot: number | null; }

export interface Store {
  createRun(run: Run): void;
  getRun(id: string): Run | undefined;
  getSlot(runId: string, slot: number): Slot | undefined;
  listSlots(runId: string): Slot[];
  writeSlot(runId: string, slot: number, value: string, done: boolean, now: number): void;
  logEvent(e: Omit<BoardEvent, "id">): void;
  events(runId: string, afterId?: number): BoardEvent[];
  prune(olderThan: number): void; // delete runs (and their slots/events) created before this time
}
```

Two implementations: `MemoryStore` and `SqliteStore` (`node:sqlite`, WAL mode, no native deps).

SQLite tables: `runs(id PK, objective, slot_names JSON, tokens JSON, created_at)`, `slots(run_id, slot, value, done, updated_at, PK(run_id, slot))`, `events(id INTEGER PK AUTOINCREMENT, run_id, ts, kind, slot, size, value, done, by_slot)`. The viewer reads `events` and `slots` directly.

## Config (env)

| Var | Default | Meaning |
| --- | --- | --- |
| `FLOCKBOARD_STORE` | `sqlite` | `sqlite` or `memory` |
| `FLOCKBOARD_DB` | `~/.flockboard/board.db` | SQLite file path |
| `FLOCKBOARD_TTL_HOURS` | `24` | Runs older than this are pruned on each `board_start` |

## Events

- `start`: run created. `write`: slot written; `size` = chars, `value` = the full value written (this is what makes replay possible). `read`: slot read. `reject`: write with a wrong token.
- `wait`: a `board_wait` call started on `slot`. It ends with exactly one `wake` (condition met) or `timeout`, on the same slot, with `size` = milliseconds waited.
- `value` and `done` are null for every kind except `write` (`done` = the write's done flag, so replay can show cooking vs COOKED).
- `status`: a board_status call; `slot` null, `by_slot` = caller if given.
- `by_slot` is set on `read`, `wait`, `wake`, `timeout` and `status` when the caller passed `by_slot`, else null. An out-of-range `by_slot` is ignored (stored as null), never an error.
- Existing databases get missing columns added on open (`ALTER TABLE events ADD COLUMN ...`).

## CLI

`npx flockboard` starts the MCP server on stdio.

`npx flockboard view --export <run_id> [-o file.html]` writes one self-contained replay file (default `flockboard-<run_id>.html`) and exits: the viewer page with the run's JSON (the same shape as `GET /api/runs/:id`) embedded as `<script id="flockboard-data" type="application/json">` right before `</head>` (it must come before the viewer script), with every `<` in the JSON escaped as `\u003c`. No tokens, no network needed to open it.

`npx flockboard view [--port 4545] [--no-open]` starts the viewer: a local HTTP server bound to `127.0.0.1` only, reading the SQLite file from `FLOCKBOARD_DB`. It prints the URL and opens the browser unless `--no-open`. If the port is taken it tries the next 10 ports. `FLOCKBOARD_STORE=memory` makes `view` exit with an error (nothing to view).

## Viewer HTTP API (read-only, never returns tokens)

- `GET /` → the viewer page (`packages/server/viewer/index.html`, shipped in the npm package).
- `GET /api/runs` → newest first, max 50: `[{ id, objective, created_at, slot_count, done_count, last_ts }]`. `slot_count` includes slot 0.
- `GET /api/runs/:id[?after=<event id>]` → `{ id, objective, created_at, now, slots: [{ slot, name, status, size, value, updated_at }], events: [{ id, ts, kind, slot, size, value, done, by_slot }] }`. With `after`, `events` holds only events with a larger id (slots are always complete); the page merges them, events in id order. `now` is the server clock (epoch ms) for computing ages. 404 `{ error }` for an unknown run.
- The page polls `GET /api/runs/:id?after=<last seen id>` every second while the run has activity in the last 10 minutes, and `GET /api/runs` every 5 seconds.

## Viewer page modes

- **Live** (default): served by `flockboard view`, polls the API.
- **Static**: if `#flockboard-data` exists in the page, use it, make no requests, hide the run list, start replay at 0 and autoplay at 4x, and show a footer link "made with flockboard · github.com/flockboard/flockboard".
- **Stream**: `?stream=1` in the URL. No sidebar or controls, large type, always follows the newest run, transparent-friendly dark background for OBS.
