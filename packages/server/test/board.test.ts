import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, describe, expect, it } from "vitest";
import * as board from "../src/board.js";
import { SqliteStore } from "../src/sqlite-store.js";
import { MemoryStore, type Store } from "../src/store.js";

const dir = mkdtempSync(join(tmpdir(), "flockboard-"));
const opened: SqliteStore[] = [];
function open(file: string): SqliteStore {
    const s = new SqliteStore(file);
    opened.push(s);
    return s;
}
afterAll(() => {
    // Windows can't delete open database files.
    for (const s of opened) {
        try {
            s.close();
        } catch {
            // already closed by the test
        }
    }
    // ponytail: Windows sometimes keeps SQLite files locked after close; a leftover temp dir is harmless.
    try {
        rmSync(dir, { recursive: true, force: true });
    } catch {}
});

const DAY = 24 * 3_600_000;
const stores: [string, () => Store][] = [
    ["MemoryStore", () => new MemoryStore()],
    ["SqliteStore", () => open(join(dir, `${Math.random()}`, "board.db"))],
];

function setup(make: () => Store): { b: board.Board; runId: string; tokens: string[] } {
    const b = { store: make(), ttlMs: DAY };
    const r = board.start(b, "ship it", ["backend", "tests"]);
    const data = r.data as { run_id: string; slots: { token: string }[] };
    return { b, runId: data.run_id, tokens: data.slots.map((s) => s.token) };
}

describe.each(stores)("%s", (_name, make) => {
    it("start returns run id and one token per slot", () => {
        const { b, runId, tokens } = setup(make);
        expect(runId).toMatch(/^r_[a-z0-9]{6}$/);
        expect(tokens).toHaveLength(3);
        for (const t of tokens) expect(t).toMatch(/^t_[A-Za-z0-9_-]{24}$/);
        expect(new Set(tokens).size).toBe(3);
        expect(board.start(b, "x", ["Bad Name"]).isError).toBe(true);
        expect(board.start(b, "x", ["a", "a"]).isError).toBe(true);
        expect(board.start(b, "x", ["plan"]).isError).toBe(true);
    });

    it("write with wrong token is rejected and logged", () => {
        const { b, runId, tokens } = setup(make);
        const r = board.write(b, runId, 2, "hi", tokens[1]);
        expect(r.isError).toBe(true);
        expect(r.text).toContain("does not own slot 2 (tests)");
        expect(b.store.events(runId).map((e) => e.kind)).toContain("reject");
        expect(board.write(b, runId, 5, "hi", tokens[1]).isError).toBe(true);
        expect(board.write(b, "r_nope00", 1, "hi", tokens[1]).isError).toBe(true);
        expect(board.write(b, runId, 1, "x".repeat(board.MAX_VALUE + 1), tokens[1]).isError).toBe(true);
    });

    it("empty read is not an error", () => {
        const { b, runId } = setup(make);
        const r = board.read(b, runId, 1);
        expect(r.isError).toBeUndefined();
        expect(r.text).toContain("no value yet");
        expect(r.data).toMatchObject({ status: "empty", value: null, updated_at: null });
    });

    it("write then read returns value and status", () => {
        const { b, runId, tokens } = setup(make);
        expect(board.write(b, runId, 1, "api done", tokens[1], true).text).toContain("status done");
        const r = board.read(b, runId, 1);
        expect(r.text).toContain("[done, updated 0s ago]");
        expect(r.text).toContain("api done");
        board.write(b, runId, 1, "again", tokens[1]);
        expect(board.read(b, runId, 1).data).toMatchObject({ status: "working", value: "again" });
    });

    it("status has one line per slot", () => {
        const { b, runId, tokens } = setup(make);
        board.write(b, runId, 0, "the plan", tokens[0], true);
        const lines = board.status(b, runId).text.split("\n");
        expect(lines[0]).toBe(`run ${runId}: ship it`);
        expect(lines[1]).toMatch(/^0 plan\s+done\s+8 chars\s+updated 0s ago$/);
        expect(lines[2]).toMatch(/^1 backend\s+empty$/);
        expect(lines).toHaveLength(4);
    });

    it("wait returns when another writer writes", async () => {
        const { b, runId, tokens } = setup(make);
        setTimeout(() => board.write(b, runId, 2, "green", tokens[2]), 300);
        const r = await board.wait(b, runId, 2, "written", 5);
        expect(r.isError).toBeUndefined();
        expect(r.text).toContain("green");
        const evs = b.store.events(runId);
        expect(evs.map((e) => e.kind)).toEqual(["start", "wait", "write", "wake"]);
        expect(evs[2]).toMatchObject({ slot: 2, size: 5, value: "green" });
        expect(evs[3].slot).toBe(2);
        expect(evs[3].size).toBeGreaterThanOrEqual(250);
        expect(evs[3].value).toBeNull();
    });

    it("wait timeout is not an error", async () => {
        const { b, runId, tokens } = setup(make);
        board.write(b, runId, 2, "wip", tokens[2]);
        const r = await board.wait(b, runId, 2, "done", 1);
        expect(r.isError).toBeUndefined();
        expect(r.text).toBe("Slot 2 (tests) is still working after 1s. Continue your own work and check again later.");
        const evs = b.store.events(runId);
        expect(evs.slice(-2).map((e) => e.kind)).toEqual(["wait", "timeout"]);
        expect(evs.at(-1)?.size).toBeGreaterThanOrEqual(1000);
    });

    it("records by_slot on read and wait/wake, null when out of range", async () => {
        const { b, runId, tokens } = setup(make);
        board.read(b, runId, 2, 1);
        board.read(b, runId, 2, 9);
        board.read(b, runId, 2);
        board.write(b, runId, 2, "x", tokens[2]);
        await board.wait(b, runId, 2, "written", 1, 0);
        await board.wait(b, runId, 2, "done", 1, -1);
        const evs = b.store.events(runId).filter((e) => e.kind !== "start" && e.kind !== "write");
        expect(evs.map((e) => [e.kind, e.bySlot])).toEqual([
            ["read", 1],
            ["read", null],
            ["read", null],
            ["wait", 0],
            ["wake", 0],
            ["wait", null],
            ["timeout", null],
        ]);
    });

    it("write events carry the done flag, other kinds null", () => {
        const { b, runId, tokens } = setup(make);
        board.write(b, runId, 1, "wip", tokens[1]);
        board.write(b, runId, 1, "fin", tokens[1], true);
        board.write(b, runId, 1, "bad", tokens[2]);
        expect(b.store.events(runId).map((e) => [e.kind, e.done])).toEqual([
            ["start", null],
            ["write", false],
            ["write", true],
            ["reject", null],
        ]);
    });

    it("status logs a status event with by_slot", () => {
        const { b, runId } = setup(make);
        board.status(b, runId, 2);
        board.status(b, runId);
        board.status(b, runId, 9);
        const evs = b.store.events(runId).filter((e) => e.kind === "status");
        expect(evs.map((e) => [e.slot, e.bySlot])).toEqual([
            [null, 2],
            [null, null],
            [null, null],
        ]);
    });

    describe("sibling nudge", () => {
        function setup3(): { b: board.Board; runId: string; tokens: string[] } {
            const b = { store: make(), ttlMs: DAY };
            const data = board.start(b, "x", ["api", "perf", "docs"]).data as { run_id: string; slots: { token: string }[] };
            return { b, runId: data.run_id, tokens: data.slots.map((s) => s.token) };
        }

        it("lists unread siblings until read, and again after they write", () => {
            const { b, runId, tokens } = setup3();
            const first = board.write(b, runId, 1, "a", tokens[1]);
            expect(first.text).not.toContain("Siblings");
            expect(first.data.unread_siblings).toEqual([]);
            board.write(b, runId, 3, "c", tokens[3]);
            board.write(b, runId, 2, "b", tokens[2]);
            const r = board.write(b, runId, 1, "a2", tokens[1]);
            expect(r.text).toContain("Siblings with news you have not read: 2 (perf), 3 (docs).");
            expect(r.text).toContain("by_slot=1");
            expect(r.data.unread_siblings).toEqual([2, 3]);

            board.read(b, runId, 2, 1);
            board.read(b, runId, 3); // no by_slot: does not count
            expect(board.write(b, runId, 1, "a3", tokens[1]).data.unread_siblings).toEqual([3]);
            board.read(b, runId, 3, 1);
            const clean = board.write(b, runId, 1, "a4", tokens[1]);
            expect(clean.text).toBe("Saved slot 1 (api): 2 chars, status working.");
            expect(clean.data.unread_siblings).toEqual([]);

            board.write(b, runId, 2, "b2", tokens[2]);
            expect(board.write(b, runId, 1, "a5", tokens[1]).data.unread_siblings).toEqual([2]);
        });

        it("done=true uses the marked-done text", () => {
            const { b, runId, tokens } = setup3();
            board.write(b, runId, 2, "b", tokens[2]);
            const r = board.write(b, runId, 1, "a", tokens[1], true);
            expect(r.text).toContain("You marked done without reading: 2 (perf).");
            expect(r.text).not.toContain("Siblings with news");
        });

        it("wait that ends in wake counts as a read", async () => {
            const { b, runId, tokens } = setup3();
            board.write(b, runId, 2, "b", tokens[2]);
            await board.wait(b, runId, 2, "written", 1, 1);
            expect(board.write(b, runId, 1, "a", tokens[1]).data.unread_siblings).toEqual([]);
        });

        it("slot 0 gets no nudge and is never listed", () => {
            const { b, runId, tokens } = setup3();
            board.write(b, runId, 0, "plan", tokens[0]);
            board.write(b, runId, 2, "b", tokens[2]);
            const r = board.write(b, runId, 0, "plan2", tokens[0]);
            expect(r.text).toBe("Saved slot 0 (plan): 5 chars, status working.");
            expect(r.data.unread_siblings).toEqual([]);
            expect(board.write(b, runId, 1, "a", tokens[1]).data.unread_siblings).toEqual([2]);
        });
    });

    it("prune removes old runs", () => {
        const { b, runId } = setup(make);
        b.store.prune(Date.now() + 1);
        expect(b.store.getRun(runId)).toBeUndefined();
        expect(b.store.events(runId)).toHaveLength(0);
        expect(board.read(b, runId, 0).isError).toBe(true);
    });
});

describe("SqliteStore migration", () => {
    it("adds the events value, done and by_slot columns to an old database without losing rows", () => {
        const file = join(dir, "old.db");
        const old = new DatabaseSync(file);
        old.exec(`CREATE TABLE events (id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT NOT NULL, ts INTEGER NOT NULL,
            kind TEXT NOT NULL, slot INTEGER, size INTEGER);
            INSERT INTO events (run_id, ts, kind, slot, size) VALUES ('r_old', 1, 'write', 1, 3);`);
        old.close();
        const store = open(file);
        store.logEvent({ runId: "r_old", ts: 2, kind: "write", slot: 1, size: 3, value: "new", done: true, bySlot: null });
        store.logEvent({ runId: "r_old", ts: 3, kind: "read", slot: 1, size: 3, value: null, done: null, bySlot: 2 });
        expect(store.events("r_old").map((e) => [e.value, e.done, e.bySlot])).toEqual([
            [null, null, null],
            ["new", true, null],
            [null, null, 2],
        ]);
        store.close();
        open(file).close(); // reopening does not migrate twice
        const cols = new DatabaseSync(file).prepare("PRAGMA table_info(events)").all() as { name: string }[];
        expect(cols.map((c) => c.name)).toEqual(expect.arrayContaining(["value", "done", "by_slot"]));
    });
});

describe("SqliteStore across instances", () => {
    it("two stores on one file see each other's writes", async () => {
        const file = join(dir, "shared", "board.db");
        const a = { store: open(file), ttlMs: DAY };
        const b = { store: open(file), ttlMs: DAY };
        const data = board.start(a, "shared", ["x"]).data as { run_id: string; slots: { token: string }[] };
        setTimeout(() => board.write(a, data.run_id, 1, "12", data.slots[1].token), 300);
        const r = await board.wait(b, data.run_id, 1, "written", 5);
        expect(r.text).toContain("12");
        expect(b.store.events(data.run_id).map((e) => e.kind)).toEqual(["start", "wait", "write", "wake"]);
    });
});
