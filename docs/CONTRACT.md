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
Errors (`isError: true`): unknown or expired run; slot out of range; wrong token (`Write rejected: this token does not own slot 2 (tests).`); value too long.

### `board_read`
Input: `run_id`, `slot: int`.
Text when written:
```
slot 2 (tests) [working, updated 14s ago]
<value>
```
Text when empty (NOT an error): `Slot 2 (tests) has no value yet. Continue your own work and check again later.`
Errors: unknown run, slot out of range.
structuredContent: `{ slot, name, status, value | null, updated_at | null }`

### `board_status`
Input: `run_id`.
Text, one line per slot:
```
run r_7f3k2a: <objective>
0 plan     done     812 chars   updated 40s ago
1 backend  working  2301 chars  updated 3s ago
2 tests    empty
```
structuredContent: `{ run_id, objective, slots: [{ slot, name, status, size, updated_at | null }] }`

### `board_wait`
Input: `run_id`, `slot: int`, `until?: "written" | "done"` (default `"written"`), `timeout_s?: int` (1..120, default 30).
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
export type EventKind = "start" | "write" | "read" | "wait" | "reject";
export interface BoardEvent { id: number; runId: string; ts: number; kind: EventKind; slot: number | null; size: number | null; }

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

SQLite tables: `runs(id PK, objective, slot_names JSON, tokens JSON, created_at)`, `slots(run_id, slot, value, done, updated_at, PK(run_id, slot))`, `events(id INTEGER PK AUTOINCREMENT, run_id, ts, kind, slot, size)`. The viewer reads `events` and `slots` directly.

## Config (env)

| Var | Default | Meaning |
| --- | --- | --- |
| `FLOCKBOARD_STORE` | `sqlite` | `sqlite` or `memory` |
| `FLOCKBOARD_DB` | `~/.flockboard/board.db` | SQLite file path |
| `FLOCKBOARD_TTL_HOURS` | `24` | Runs older than this are pruned on each `board_start` |

## CLI

`npx flockboard` starts the MCP server on stdio. `npx flockboard view` is reserved for the viewer (prints "coming soon" for now).
