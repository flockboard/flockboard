import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { toSlot, type BoardEvent, type Run, type Slot, type Store } from "./store.js";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS runs (
    id TEXT PRIMARY KEY,
    objective TEXT NOT NULL,
    slot_names TEXT NOT NULL,
    tokens TEXT NOT NULL,
    created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS slots (
    run_id TEXT NOT NULL,
    slot INTEGER NOT NULL,
    value TEXT NOT NULL,
    done INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (run_id, slot)
);
CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id TEXT NOT NULL,
    ts INTEGER NOT NULL,
    kind TEXT NOT NULL,
    slot INTEGER,
    size INTEGER,
    value TEXT,
    done INTEGER,
    by_slot INTEGER
);
CREATE INDEX IF NOT EXISTS events_run ON events (run_id, id);
`;

export interface RunSummary {
    id: string;
    objective: string;
    created_at: number;
    slot_count: number;
    done_count: number;
    last_ts: number;
}
interface RunRow {
    id: string;
    objective: string;
    slot_names: string;
    tokens: string;
    created_at: number;
}
interface SlotRow {
    slot: number;
    value: string;
    done: number;
    updated_at: number;
}
interface EventRow {
    id: number;
    run_id: string;
    ts: number;
    kind: BoardEvent["kind"];
    slot: number | null;
    size: number | null;
    value: string | null;
    done: number | null;
    by_slot: number | null;
}

export class SqliteStore implements Store {
    private db: DatabaseSync;

    public constructor(file: string) {
        if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
        this.db = new DatabaseSync(file);
        this.db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
        this.db.exec(SCHEMA);
        const cols = this.db.prepare("PRAGMA table_info(events)").all() as { name: string }[];
        for (const [name, type] of [["value", "TEXT"], ["done", "INTEGER"], ["by_slot", "INTEGER"]]) {
            if (!cols.some((c) => c.name === name)) this.db.exec(`ALTER TABLE events ADD COLUMN ${name} ${type}`);
        }
    }

    public close(): void {
        this.db.close();
    }

    public createRun(run: Run): void {
        this.db
            .prepare("INSERT INTO runs (id, objective, slot_names, tokens, created_at) VALUES (?, ?, ?, ?, ?)")
            .run(run.id, run.objective, JSON.stringify(run.slotNames), JSON.stringify(run.tokens), run.createdAt);
    }

    public getRun(id: string): Run | undefined {
        const row = this.db.prepare("SELECT * FROM runs WHERE id = ?").get(id) as RunRow | undefined;
        if (!row) return undefined;
        return {
            id: row.id,
            objective: row.objective,
            slotNames: JSON.parse(row.slot_names) as string[],
            tokens: JSON.parse(row.tokens) as string[],
            createdAt: row.created_at,
        };
    }

    public getSlot(runId: string, slot: number): Slot | undefined {
        const run = this.getRun(runId);
        if (!run || slot < 0 || slot >= run.slotNames.length) return undefined;
        const row = this.db
            .prepare("SELECT slot, value, done, updated_at FROM slots WHERE run_id = ? AND slot = ?")
            .get(runId, slot) as SlotRow | undefined;
        return toSlot(run.slotNames[slot], slot, row && fromRow(row));
    }

    public listSlots(runId: string): Slot[] {
        const run = this.getRun(runId);
        if (!run) return [];
        const rows = this.db
            .prepare("SELECT slot, value, done, updated_at FROM slots WHERE run_id = ?")
            .all(runId) as unknown as SlotRow[];
        const bySlot = new Map(rows.map((r) => [r.slot, fromRow(r)]));
        return run.slotNames.map((name, i) => toSlot(name, i, bySlot.get(i)));
    }

    public writeSlot(runId: string, slot: number, value: string, done: boolean, now: number): void {
        this.db
            .prepare(
                `INSERT INTO slots (run_id, slot, value, done, updated_at) VALUES (?, ?, ?, ?, ?)
                 ON CONFLICT (run_id, slot) DO UPDATE SET value = excluded.value, done = excluded.done, updated_at = excluded.updated_at`,
            )
            .run(runId, slot, value, done ? 1 : 0, now);
    }

    public logEvent(e: Omit<BoardEvent, "id">): void {
        this.db
            .prepare("INSERT INTO events (run_id, ts, kind, slot, size, value, done, by_slot) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
            .run(e.runId, e.ts, e.kind, e.slot, e.size, e.value, e.done === null ? null : e.done ? 1 : 0, e.bySlot);
    }

    public events(runId: string, afterId = 0): BoardEvent[] {
        const rows = this.db
            .prepare("SELECT * FROM events WHERE run_id = ? AND id > ? ORDER BY id")
            .all(runId, afterId) as unknown as EventRow[];
        return rows.map((r) => ({
            id: r.id,
            runId: r.run_id,
            ts: r.ts,
            kind: r.kind,
            slot: r.slot,
            size: r.size,
            value: r.value,
            done: r.done === null ? null : r.done === 1,
            bySlot: r.by_slot,
        }));
    }

    public listRuns(limit = 50): RunSummary[] {
        return this.db
            .prepare(
                `SELECT r.id, r.objective, r.created_at, json_array_length(r.slot_names) AS slot_count,
                    (SELECT count(*) FROM slots s WHERE s.run_id = r.id AND s.done = 1) AS done_count,
                    COALESCE((SELECT max(ts) FROM events e WHERE e.run_id = r.id), r.created_at) AS last_ts
                 FROM runs r ORDER BY r.created_at DESC LIMIT ?`,
            )
            .all(limit) as unknown as RunSummary[];
    }

    public prune(olderThan: number): void {
        const old = "SELECT id FROM runs WHERE created_at < ?";
        this.db.exec("BEGIN");
        try {
            this.db.prepare(`DELETE FROM slots WHERE run_id IN (${old})`).run(olderThan);
            this.db.prepare(`DELETE FROM events WHERE run_id IN (${old})`).run(olderThan);
            this.db.prepare("DELETE FROM runs WHERE created_at < ?").run(olderThan);
            this.db.exec("COMMIT");
        } catch (err) {
            this.db.exec("ROLLBACK");
            throw err;
        }
    }
}

function fromRow(r: SlotRow): { value: string; done: boolean; updatedAt: number } {
    return { value: r.value, done: r.done === 1, updatedAt: r.updated_at };
}
