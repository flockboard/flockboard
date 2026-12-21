import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { computeMetrics, boardStats } from "../lib/metrics.mjs";

const text = readFileSync(new URL("./fixtures/stream.jsonl", import.meta.url), "utf8");

test("transcript metrics", async () => {
    const m = await computeMetrics({ text, cwd: "/w", base: { mode: "baseline" } });
    assert.equal(m.mode, "baseline");
    assert.equal(m.cost_usd, 0.25);
    assert.equal(m.turns, 5);
    assert.deepEqual(m.tokens, { input: 11, output: 22, cache_read: 33, cache_write: 44, total: 110 });
    assert.equal(m.subagents, 2);
    // a1 appears twice in the stream but counts once; the truncated last line is ignored
    assert.deepEqual(m.tool_calls, { total: 10, by_tool: { Agent: 2, Read: 4, Grep: 2, Glob: 2 } });
    // /w/a.js: agent1, then agent2 (relative path, dup), agent2 again (dup: agent1 already read it)
    // Grep (export, src): agent1 then agent2 (dup); Glob **/*.md: agent2 then orchestrator (dup)
    assert.deepEqual(m.duplicate_work, { files_read_by_multiple_agents: 1, duplicate_reads: 2, duplicate_searches: 2 });
    assert.equal(m.board.writes, 0);
});

test("board stats from events table", async () => {
    const dir = mkdtempSync(join(tmpdir(), "fb-metrics-"));
    const db = new DatabaseSync(join(dir, "board.db"));
    db.exec("CREATE TABLE events(id INTEGER PRIMARY KEY AUTOINCREMENT, run_id, ts, kind, slot, size, value, done, by_slot)");
    const ins = db.prepare("INSERT INTO events(run_id, ts, kind, slot, size, by_slot) VALUES ('r', 0, ?, ?, ?, ?)");
    for (const row of [
        ["start", null, null, null],
        ["write", 0, 10, null],
        ["write", 1, 10, null],
        ["reject", 2, null, null],
        ["read", 1, null, 1], // own slot: not cross
        ["read", 2, null, 1], // cross
        ["read", 2, null, null], // unknown caller: not cross
        ["wait", 2, null, 1], // cross
        ["wake", 2, 2500, 1],
        ["wait", 1, null, 2], // cross
        ["timeout", 1, 4000, 2],
    ])
        ins.run(...row);
    db.close();
    assert.deepEqual(await boardStats(join(dir, "board.db")), {
        writes: 2, reads: 3, waits: 2, max_wait_s: 4, rejects: 1, cross_reads: 3,
        // read 2<-1 and wake 2<-1; no done write, so no coverage
        statuses: 0, sibling_reads: 2, sibling_read_coverage: null, agents_full_coverage: 0, agents: 2, read_lines_present: 0,
    });
    assert.equal((await boardStats(join(dir, "missing.db"))).writes, 0);
    rmSync(dir, { recursive: true, force: true });
});

test("coordination: sibling reads, coverage, stale reads, read lines", async () => {
    const dir = mkdtempSync(join(tmpdir(), "fb-coord-"));
    const db = new DatabaseSync(join(dir, "board.db"));
    db.exec("CREATE TABLE runs(id PRIMARY KEY, objective, slot_names, tokens, created_at)");
    db.exec("CREATE TABLE events(id INTEGER PRIMARY KEY AUTOINCREMENT, run_id, ts, kind, slot, size, value, done, by_slot)");
    db.prepare("INSERT INTO runs VALUES ('r', 'o', ?, '[]', 0)").run(JSON.stringify(["plan", "a", "b", "c"]));
    const ins = db.prepare("INSERT INTO events(run_id, ts, kind, slot, size, value, done, by_slot) VALUES ('r', 0, ?, ?, NULL, ?, ?, ?)");
    for (const row of [
        ["start", null, null, null, null],
        ["write", 0, "plan", 1, null],
        ["write", 1, "a", 0, null],
        ["write", 2, "b", 0, null],
        ["write", 3, "c", 0, null],
        ["read", 2, null, null, 1], // sibling read 1<-2
        ["wait", 3, null, null, 1], // not counted itself...
        ["wake", 3, null, null, 1], // ...the wake is: 1<-3
        ["read", 1, null, null, 0], // orchestrator: not a sibling read
        ["read", 0, null, null, 2], // plan slot: not a sibling read
        ["write", 1, "final\nRead: 2, 3", 1, null], // slot 1 done, read both: coverage 1
        ["read", 1, null, null, 2], // 2<-1 after 1's final write: covers 1
        ["read", 3, null, null, 2], // 2<-3, but 3 writes again below: stale
        ["write", 3, "c2", 0, null],
        ["status", null, null, null, 2],
        ["write", 2, "Read: 1", 1, null], // slot 2 done: 1 of 2 siblings covered -> 0.5
        ["status", null, null, null, null],
    ])
        ins.run(...row);
    db.close();
    const b = await boardStats(join(dir, "board.db"));
    assert.equal(b.statuses, 2);
    assert.equal(b.sibling_reads, 4);
    assert.equal(b.agents, 3);
    assert.equal(b.sibling_read_coverage, 0.75); // slot 3 never done: excluded
    assert.equal(b.agents_full_coverage, 1);
    assert.equal(b.read_lines_present, 2); // slot 3's final value "c2" has no Read: line
    assert.equal((await boardStats(join(dir, "missing.db"))).sibling_read_coverage, null);
    rmSync(dir, { recursive: true, force: true });
});
