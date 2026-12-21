// node --test bench/test/judge-report.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
    assignOrder,
    judgeFileFor,
    loadDeliverable,
    mapVerdict,
    parseVerdict,
    sanitize,
} from "../lib/judge-core.mjs";
import { median, summarize, writeReport } from "../report.mjs";

const BENCH = join(dirname(fileURLToPath(import.meta.url)), "..");
const put = (p, data) => {
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, typeof data === "string" ? data : JSON.stringify(data));
};

test("sanitize strips mode-revealing mentions", () => {
    const s = sanitize(
        "Used Flockboard (flock-board) via board_write and mcp__flockboard__board_read. Slot 3 and slot #2 wrote; run r_ab12cd token t_9f8e7d. The flock agreed on the board. run_id x.",
    );
    for (const bad of [/flock/i, /board_/i, /slot/i, /r_ab12cd/, /t_9f8e7d/, /\bboard\b/i, /run_id/i, /\b3\b/]) {
        assert.doesNotMatch(s, bad);
    }
    assert.match(s, /agreed/);
    assert.equal(sanitize("dashboard keyboard target_list"), "dashboard keyboard target_list");
});

test("A/B order is seeded, stable and both orders occur", () => {
    assert.deepEqual(assignOrder(42, "t1", 1), assignOrder(42, "t1", 1));
    const seen = new Set();
    for (let rep = 1; rep <= 20; rep++) seen.add(assignOrder(42, "t1", rep).A);
    assert.deepEqual([...seen].sort(), ["baseline", "flock"]);
});

test("verdict parse, validation and mapping back to modes", () => {
    const v = parseVerdict('```json\n{"scores":{"A":[5,4],"B":[2,2]},"winner":"A","reason":"A covers more"}\n```', 2);
    assert.throws(() => parseVerdict('{"scores":{"A":[5],"B":[2,2]},"winner":"A","reason":"x"}', 2));
    assert.throws(() => parseVerdict('{"scores":{"A":[6,4],"B":[2,2]},"winner":"A","reason":"x"}', 2));
    assert.throws(() => parseVerdict('{"scores":{"A":[5,4],"B":[2,2]},"winner":"C","reason":"x"}', 2));
    assert.throws(() => parseVerdict("not json", 2));

    const core = mapVerdict(v, { A: "flock", B: "baseline" });
    assert.equal(core.winner, "flock");
    assert.deepEqual(core.scores.flock, [5, 4]);
    assert.deepEqual(core.scores.baseline, [2, 2]);
    assert.equal(judgeFileFor("flock", core).result, "win");
    assert.equal(judgeFileFor("baseline", core).result, "loss");
    assert.equal(judgeFileFor("baseline", core).self_mean, 2);

    const swapped = mapVerdict(v, { A: "baseline", B: "flock" });
    assert.equal(swapped.winner, "baseline");
    assert.equal(judgeFileFor("flock", swapped).result, "loss");
    const tie = mapVerdict({ ...v, winner: "tie" }, { A: "baseline", B: "flock" });
    assert.equal(judgeFileFor("flock", tie).result, "tie");
});

test("deliverable: output_file, then out/, then output.md", () => {
    const d = mkdtempSync(join(tmpdir(), "fb-deliv-"));
    put(join(d, "output.md"), "final answer");
    assert.equal(loadDeliverable(d, { output_file: "REVIEW.md" }).source, "output.md");
    put(join(d, "workdir/out/b.md"), "bee");
    put(join(d, "workdir/out/a.md"), "ay");
    const out = loadDeliverable(d, {});
    assert.equal(out.source, "out/");
    assert.ok(out.text.indexOf("=== a.md ===") < out.text.indexOf("=== b.md ==="));
    put(join(d, "workdir/REVIEW.md"), "review");
    assert.deepEqual(loadDeliverable(d, { output_file: "REVIEW.md" }), { source: "REVIEW.md", text: "review" });
});

// ---- synthetic results dir: 2 tasks x 2 modes x 2 reps ----
function run(task, mode, rep, { wall, cost, tokens, dupReads, dupSearches = 0, cross = 0, cov = null, ok = true, error = null, grade }) {
    return {
        task, mode, rep, model: "test-model", ok, error,
        wall_s: wall, cost_usd: cost, turns: 5,
        tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0, total: tokens },
        subagents: 3,
        tool_calls: { total: 10, by_tool: {} },
        duplicate_work: { files_read_by_multiple_agents: 0, duplicate_reads: dupReads, duplicate_searches: dupSearches },
        board: { writes: 0, reads: 0, waits: 0, max_wait_s: 0, rejects: 0, cross_reads: cross,
            ...(cov === null ? {} : { sibling_reads: cross, sibling_read_coverage: cov, read_lines_present: 1 }) },
        _grade: grade,
    };
}

function buildFixture() {
    const root = mkdtempSync(join(tmpdir(), "fb-bench-"));
    const stamp = join(root, "results", "2026-12-21T00-00");
    const tasksDir = join(root, "tasks");
    const runs = [
        // t1: flock faster and fewer dup reads, but MORE tokens (the loss)
        run("t1", "baseline", 1, { wall: 100, cost: 1.0, tokens: 1000, dupReads: 4, grade: 0.5 }),
        run("t1", "baseline", 2, { wall: 120, cost: 1.2, tokens: 1200, dupReads: 6, grade: 0.7 }),
        run("t1", "flock", 1, { wall: 70, cost: 0.8, tokens: 1500, dupReads: 0, cross: 3, cov: 0.5, grade: 0.8 }),
        run("t1", "flock", 2, { wall: 80, cost: 0.9, tokens: 1700, dupReads: 2, cross: 5, cov: 1, grade: 0.8 }),
        // t2: flock rep 2 fails
        run("t2", "baseline", 1, { wall: 200, cost: 2.0, tokens: 3000, dupReads: 2, grade: 1 }),
        run("t2", "baseline", 2, { wall: 220, cost: 2.2, tokens: 3200, dupReads: 2, grade: 1 }),
        run("t2", "flock", 1, { wall: 190, cost: 1.5, tokens: 2000, dupReads: 0, cross: 1, grade: 1 }),
        run("t2", "flock", 2, { wall: 30, cost: 0.1, tokens: 100, dupReads: 0, ok: false, error: "budget exceeded", grade: 0 }),
    ];
    for (const r of runs) {
        const dir = join(stamp, r.task, `${r.mode}-${r.rep}`);
        const { _grade, ...m } = r;
        put(join(dir, "metrics.json"), m);
        put(join(dir, "grade.json"), { score: _grade, checks: [] });
        put(join(dir, "output.md"), `${r.mode} answer for ${r.task}. Flockboard slot 2 run r_abc123.`);
    }
    for (const t of ["t1", "t2"]) {
        put(join(tasksDir, t, "task.json"), { id: t, prompt: `Do ${t}`, rubric: ["correct", "complete"], agents: 3 });
    }
    return { stamp, tasksDir, root };
}

function runJudge(stamp, tasksDir, cmd, extra = []) {
    return spawnSync(process.execPath, [join(BENCH, "judge.mjs"), stamp, "--tasks-dir", tasksDir, "--judge-cmd", cmd, "--yes", ...extra], {
        encoding: "utf8",
    });
}

test("judge with injected command writes mode-resolved judge.json to both runs", () => {
    const { stamp, tasksDir, root } = buildFixture();
    // fake judge: records the prompt, always prefers A
    const fake = join(root, "fake-judge.mjs");
    put(fake, `import {readFileSync, appendFileSync} from "node:fs";
const p = readFileSync(0, "utf8");
appendFileSync(${JSON.stringify(join(root, "prompts.log"))}, p + "\\n<<END>>\\n");
console.log(JSON.stringify({ type: "result", is_error: false, total_cost_usd: 0.01,
  result: JSON.stringify({ scores: { A: [5, 4], B: [2, 1] }, winner: "A", reason: "A is better" }) }));`);
    const res = runJudge(stamp, tasksDir, `node ${JSON.stringify(fake)}`);
    assert.equal(res.status, 0, res.stderr);
    const prompts = readFileSync(join(root, "prompts.log"), "utf8");
    assert.doesNotMatch(prompts, /flockboard|slot 2|r_abc123/i);
    assert.equal(prompts.split("<<END>>").length - 1, 4);

    for (const t of ["t1", "t2"]) {
        for (const rep of [1, 2]) {
            const b = JSON.parse(readFileSync(join(stamp, t, `baseline-${rep}`, "judge.json"), "utf8"));
            const f = JSON.parse(readFileSync(join(stamp, t, `flock-${rep}`, "judge.json"), "utf8"));
            assert.deepEqual(b.order, f.order);
            assert.equal(f.winner, f.order.A); // fake always picks A
            assert.equal(f.result, f.order.A === "flock" ? "win" : "loss");
            assert.equal(b.result, f.order.A === "baseline" ? "win" : "loss");
            assert.deepEqual(f.scores[f.order.A], [5, 4]);
            assert.equal(typeof f.seed, "number");
        }
    }

    const sum = writeReport(stamp);
    assert.equal(sum.totals.judge.n, 4);
    assert.equal(sum.totals.judge.flock_wins + sum.totals.judge.flock_losses, 4);
});

test("judge retries once on bad JSON and refuses to spend without --yes", () => {
    const { stamp, tasksDir, root } = buildFixture();
    const counter = join(root, "count");
    const fake = join(root, "flaky.mjs");
    put(fake, `import {existsSync, readFileSync, writeFileSync} from "node:fs";
readFileSync(0, "utf8");
const n = existsSync(${JSON.stringify(counter)}) ? Number(readFileSync(${JSON.stringify(counter)}, "utf8")) : 0;
writeFileSync(${JSON.stringify(counter)}, String(n + 1));
console.log(n % 2 === 0 ? "sorry, here you go: {oops" : '{"scores":{"A":[3,3],"B":[3,3]},"winner":"tie","reason":"same"}');`);
    const noYes = spawnSync(process.execPath, [join(BENCH, "judge.mjs"), stamp, "--tasks-dir", tasksDir], { encoding: "utf8" });
    assert.equal(noYes.status, 1);
    assert.match(noYes.stdout, /--yes/);
    assert.ok(!existsSync(join(stamp, "t1", "flock-1", "judge.json")));

    const res = runJudge(stamp, tasksDir, `node ${JSON.stringify(fake)}`);
    assert.equal(res.status, 0, res.stderr);
    const f = JSON.parse(readFileSync(join(stamp, "t1", "flock-1", "judge.json"), "utf8"));
    assert.equal(f.attempts, 2);
    assert.equal(f.result, "tie");
});

test("report: medians, deltas, the loss and the failure", () => {
    const { stamp } = buildFixture();
    const sum = writeReport(stamp);
    const md = readFileSync(join(stamp, "REPORT.md"), "utf8");
    const t1 = sum.tasks.t1.metrics;

    assert.equal(median([3, 1, 2]), 2);
    assert.equal(t1.wall_s.baseline.median, 110);
    assert.equal(t1.wall_s.flock.median, 75);
    assert.ok(Math.abs(t1.wall_s.delta_pct - -31.818) < 0.01);
    assert.equal(t1.wall_s.verdict, "better");
    assert.equal(t1.tokens.verdict, "worse");
    // failed run excluded from medians
    assert.equal(sum.tasks.t2.metrics.wall_s.flock.median, 190);
    assert.equal(sum.tasks.t2.metrics.wall_s.flock.n, 1);
    assert.equal(sum.tasks.t2.metrics.wall_s.verdict, "noise"); // -9.5%

    assert.match(md, /110\.0 -> 75\.0 \(-31\.8%\)/);
    assert.match(md, /1,100 -> 1,600 \(\+45\.5%\)/);
    const lost = md.split("## Where Flockboard lost")[1].split("## Failures")[0];
    assert.match(lost, /t1, Total tokens: baseline 1,100, flock 1,600 \(\+45\.5%\) -> flock worse/);
    assert.match(lost, /t2, Wall time \(s\).*within noise \(abs\(delta\) < 10%\)/);
    assert.doesNotMatch(lost, /t1, Wall time/);
    const failures = md.split("## Failures")[1].split("## Runs")[0];
    assert.match(failures, /t2 flock-2: budget exceeded/);
    // totals: tokens 1100+3100 -> 1600+2000
    assert.equal(sum.totals.tokens.baseline.median, 4200);
    assert.equal(sum.totals.tokens.flock.median, 3600);
    assert.match(md, /\| \*\*Total\*\* \|.*4,200 -> 3,600 \(-14\.3%\)/);
    assert.match(md, /\[t2\/flock-2\]\(t2\/flock-2\/\) \(failed\)/);

    // coordination group: t1 flock only (t2 has no coverage fields)
    assert.equal(t1.sibling_read_coverage.flock.median, 0.75);
    assert.equal(sum.totals.sibling_reads.flock.median, 4);
    const perT1 = md.split("### t1")[1].split("### t2")[0];
    assert.match(perT1, /Coordination \(flock only\)/);
    assert.match(perT1, /Sibling read coverage \(0-1\) \| 0\.75 \[0\.50-1\.00\] n=2/);
    assert.doesNotMatch(md.split("### t2")[1], /Coordination \(flock only\)/);

    const snippet = readFileSync(join(stamp, "summary-snippet.md"), "utf8");
    assert.match(snippet, /Coordination \(flock\): 4 sibling reads, mean sibling read coverage 0\.75/);
    assert.match(snippet, /n=2 tasks x 2 reps/);
    assert.match(snippet, /1 failed run excluded/);
    assert.ok(JSON.parse(readFileSync(join(stamp, "summary.json"), "utf8")).setup.flockboard_version);
    assert.equal(summarize(stamp).failures.length, 1);
});
