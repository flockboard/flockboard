#!/usr/bin/env node
// Aggregate a results stamp into REPORT.md, summary.json and summary-snippet.md. See bench/SPEC.md "Report".
// Usage: node bench/report.mjs <stamp dir>
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { listRuns, MODES } from "./lib/judge-core.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
export const NOISE_PCT = 10;

// better: which direction is good for flock; null = descriptive only (no win/loss).
export const METRICS = [
    { key: "wall_s", label: "Wall time (s)", better: "lower", get: (r) => r.metrics?.wall_s, fmt: (v) => v.toFixed(1) },
    { key: "cost_usd", label: "Cost (USD)", better: "lower", get: (r) => r.metrics?.cost_usd, fmt: (v) => `$${v.toFixed(3)}` },
    { key: "tokens", label: "Total tokens", better: "lower", get: (r) => r.metrics?.tokens?.total, fmt: (v) => Math.round(v).toLocaleString("en-US") },
    { key: "subagents", label: "Subagents", better: null, get: (r) => r.metrics?.subagents, fmt: (v) => String(v) },
    { key: "duplicate_reads", label: "Duplicate reads", better: "lower", get: (r) => r.metrics?.duplicate_work?.duplicate_reads, fmt: (v) => String(v) },
    { key: "duplicate_searches", label: "Duplicate searches", better: "lower", get: (r) => r.metrics?.duplicate_work?.duplicate_searches, fmt: (v) => String(v) },
    { key: "cross_reads", label: "Board cross-reads", better: null, flockOnly: true, get: (r) => r.metrics?.board?.cross_reads, fmt: (v) => String(v) },
    // coordination: flock only, descriptive; rendered as their own row group
    { key: "sibling_reads", label: "Sibling reads", better: null, flockOnly: true, group: "coordination", get: (r) => r.metrics?.board?.sibling_reads, fmt: (v) => String(v) },
    { key: "sibling_read_coverage", label: "Sibling read coverage (0-1)", better: null, flockOnly: true, group: "coordination", get: (r) => r.metrics?.board?.sibling_read_coverage, fmt: (v) => v.toFixed(2) },
    { key: "read_lines_present", label: "Final values with a Read: line", better: null, flockOnly: true, group: "coordination", get: (r) => r.metrics?.board?.read_lines_present, fmt: (v) => String(v) },
    { key: "grade", label: "Grade score (0-1)", better: "higher", get: (r) => r.grade?.score, fmt: (v) => v.toFixed(2) },
    { key: "judge_mean", label: "Judge mean rubric (1-5)", better: "higher", get: (r) => r.judge?.self_mean, fmt: (v) => v.toFixed(2) },
];
const ADDITIVE = new Set(["wall_s", "cost_usd", "tokens", "subagents", "duplicate_reads", "duplicate_searches", "cross_reads", "sibling_reads", "read_lines_present"]);

const readJson = (p) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null);
const isNum = (v) => typeof v === "number" && Number.isFinite(v);

export function median(xs) {
    if (!xs.length) return null;
    const s = [...xs].sort((a, b) => a - b);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function stats(xs) {
    return xs.length ? { median: median(xs), min: Math.min(...xs), max: Math.max(...xs), n: xs.length } : { median: null, n: 0 };
}

/** Percentage delta flock vs baseline, or null when undefined (baseline 0 and flock != 0). */
export function deltaPct(base, flock) {
    if (!isNum(base) || !isNum(flock)) return null;
    if (base === 0) return flock === 0 ? 0 : null;
    return ((flock - base) / Math.abs(base)) * 100;
}

export function fmtDelta(d, base, flock) {
    if (d === null) return isNum(base) && isNum(flock) ? `n/a (baseline 0, +${flock - base})` : "n/a";
    return `${d > 0 ? "+" : d < 0 ? "" : "±"}${d.toFixed(1)}%`;
}

/** Compare one metric. Noise = |delta| < NOISE_PCT, or min-max ranges across reps overlap. */
export function compare(metric, b, f) {
    const d = deltaPct(b.median, f.median);
    if (!metric.better || b.median === null || f.median === null) return { delta_pct: d, verdict: "n/a", noise: [] };
    const noise = [];
    if (d !== null && Math.abs(d) < NOISE_PCT) noise.push(`abs(delta) < ${NOISE_PCT}%`);
    if (b.min !== undefined && f.min !== undefined && Math.max(b.min, f.min) <= Math.min(b.max, f.max)) {
        noise.push("min-max ranges overlap");
    }
    const diff = f.median - b.median;
    const worse = metric.better === "lower" ? diff > 0 : diff < 0;
    const better = metric.better === "lower" ? diff < 0 : diff > 0;
    const verdict = noise.length ? "noise" : worse ? "worse" : better ? "better" : "same";
    return { delta_pct: d, verdict, noise, direction: worse ? "worse" : better ? "better" : "same" };
}

export function loadRuns(stampDir) {
    return listRuns(stampDir).map((r) => {
        const metrics = readJson(join(r.dir, "metrics.json"));
        return {
            ...r,
            metrics,
            grade: readJson(join(r.dir, "grade.json")),
            judge: readJson(join(r.dir, "judge.json")),
            ok: metrics?.ok === true,
            error: metrics ? metrics.error : "metrics.json missing",
        };
    });
}

export function summarize(stampDir) {
    const runs = loadRuns(stampDir);
    const taskIds = [...new Set(runs.map((r) => r.task))];
    const tasks = {};
    for (const id of taskIds) {
        const mine = runs.filter((r) => r.task === id);
        const metrics = {};
        for (const m of METRICS) {
            // failed runs (ok:false) are excluded from medians; they are listed under Failures
            const s = Object.fromEntries(
                MODES.map((mode) => [mode, stats(mine.filter((r) => r.mode === mode && r.ok).map(m.get).filter(isNum))]),
            );
            metrics[m.key] = { ...s, ...compare(m, s.baseline, s.flock) };
        }
        // judge counts over every judged pair (the judge saw failed runs' deliverables too)
        const judged = mine.filter((r) => r.mode === "flock" && r.judge);
        const judge = {
            n: judged.length,
            flock_wins: judged.filter((r) => r.judge.result === "win").length,
            ties: judged.filter((r) => r.judge.result === "tie").length,
            flock_losses: judged.filter((r) => r.judge.result === "loss").length,
        };
        const reps = Object.fromEntries(MODES.map((mode) => [mode, mine.filter((r) => r.mode === mode).length]));
        tasks[id] = { reps, metrics, judge };
    }

    const totals = {};
    for (const m of METRICS) {
        // only tasks where both modes have a value, so the sums compare like with like
        const both = taskIds.filter((id) => tasks[id].metrics[m.key].baseline.n && tasks[id].metrics[m.key].flock.n);
        const agg = (mode) => {
            if (!both.length) return null;
            const vals = both.map((id) => tasks[id].metrics[m.key][mode].median);
            const sum = vals.reduce((a, b) => a + b, 0);
            return ADDITIVE.has(m.key) ? sum : sum / vals.length;
        };
        const b = { median: agg("baseline"), n: both.length };
        const f = { median: agg("flock"), n: both.length };
        totals[m.key] = { baseline: b, flock: f, tasks: both.length, how: ADDITIVE.has(m.key) ? "sum of task medians" : "mean of task medians", ...compare(m, b, f) };
    }
    // flock-only metrics have no baseline; still total them
    for (const m of METRICS.filter((m) => m.flockOnly)) {
        const xs = taskIds.map((id) => tasks[id].metrics[m.key].flock).filter((s) => s.n).map((s) => s.median);
        const sum = xs.reduce((a, b) => a + b, 0);
        totals[m.key].flock = { median: xs.length ? (ADDITIVE.has(m.key) ? sum : sum / xs.length) : null, n: xs.length };
    }
    totals.judge = ["n", "flock_wins", "ties", "flock_losses"].reduce(
        (o, k) => ({ ...o, [k]: taskIds.reduce((a, id) => a + tasks[id].judge[k], 0) }),
        {},
    );

    const failures = runs
        .filter((r) => !r.ok)
        .map((r) => ({ task: r.task, mode: r.mode, rep: r.rep, error: r.error ?? "ok:false, no error recorded", dir: relative(stampDir, r.dir) }));

    const losses = [];
    for (const id of taskIds) {
        for (const m of METRICS) {
            const c = tasks[id].metrics[m.key];
            if (c.verdict === "worse" || c.verdict === "noise") losses.push({ task: id, metric: m.key, ...c });
        }
        const j = tasks[id].judge;
        if (j.n && j.flock_wins <= j.flock_losses) {
            losses.push({ task: id, metric: "judge", verdict: j.flock_wins < j.flock_losses ? "worse" : "noise", judge: j });
        }
    }
    for (const m of METRICS) {
        const c = totals[m.key];
        if (c.verdict === "worse" || c.verdict === "noise") losses.push({ task: "TOTAL", metric: m.key, ...c });
    }

    const models = [...new Set(runs.map((r) => r.metrics?.model).filter(Boolean))];
    const judgeModels = [...new Set(runs.map((r) => r.judge?.judge_model).filter(Boolean))];
    const repoRoot = resolve(HERE, "..");
    let commit = null;
    try {
        commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: repoRoot, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    } catch {
        // not a git checkout
    }
    const setup = {
        stamp: basename(stampDir),
        generated: new Date().toISOString(),
        models,
        judge_models: judgeModels,
        reps: Math.max(0, ...runs.map((r) => r.rep)),
        runs: runs.length,
        flockboard_version: readJson(join(repoRoot, "packages/server/package.json"))?.version ?? null,
        git_commit: commit,
        noise_rule: `within noise if abs(delta) < ${NOISE_PCT}% or the min-max ranges across reps overlap`,
    };
    return { setup, tasks, totals, failures, losses, runs: runs.map(({ task, mode, rep, dir, ok }) => ({ task, mode, rep, ok, dir: relative(stampDir, dir) })) };
}

const metricByKey = Object.fromEntries(METRICS.map((m) => [m.key, m]));
function cell(m, s) {
    return s?.median === null || s?.median === undefined ? "-" : m.fmt(s.median);
}
function range(m, s) {
    if (!s || s.median === null) return "-";
    return s.n > 1 ? `${m.fmt(s.median)} [${m.fmt(s.min)}-${m.fmt(s.max)}] n=${s.n}` : `${m.fmt(s.median)} n=${s.n}`;
}
const wtl = (j) => (j.n ? `${j.flock_wins}/${j.ties}/${j.flock_losses}` : "-");

export function renderReport(sum) {
    const { setup, tasks, totals, failures, losses, runs } = sum;
    const L = [];
    L.push(`# Flockboard benchmark: ${setup.stamp}`, "");
    L.push("## Setup", "");
    L.push(`- Generated: ${setup.generated}`);
    L.push(`- Model: ${setup.models.join(", ") || "unknown"}`);
    L.push(`- Judge model: ${setup.judge_models.join(", ") || "not judged"}`);
    L.push(`- Reps per task and mode: ${setup.reps} (${setup.runs} runs)`);
    L.push(`- Flockboard version: ${setup.flockboard_version ?? "unknown"}`);
    L.push(`- Git commit: ${setup.git_commit ?? "unknown"}`);
    L.push(`- Values are medians over successful runs (ok:true). Delta = (flock - baseline) / baseline.`);
    L.push(`- Noise rule: ${setup.noise_rule}. With 1 rep the ranges are single points.`);
    L.push(`- Judge W/T/L = flock wins / ties / flock losses in blind pairwise judging.`, "");

    const cols = ["wall_s", "cost_usd", "tokens", "duplicate_reads", "duplicate_searches", "grade", "judge_mean"];
    L.push("## Summary (baseline -> flock, delta)", "");
    L.push(`| Task | ${cols.map((k) => metricByKey[k].label).join(" | ")} | Judge W/T/L |`);
    L.push(`|${"---|".repeat(cols.length + 2)}`);
    const sumRow = (name, src, judge) => {
        const cells = cols.map((k) => {
            const c = src[k];
            if (c.baseline.median === null && c.flock.median === null) return "-";
            return `${cell(metricByKey[k], c.baseline)} -> ${cell(metricByKey[k], c.flock)} (${fmtDelta(c.delta_pct, c.baseline.median, c.flock.median)})`;
        });
        L.push(`| ${name} | ${cells.join(" | ")} | ${wtl(judge)} |`);
    };
    for (const [id, t] of Object.entries(tasks)) sumRow(id, t.metrics, t.judge);
    sumRow("**Total**", totals, totals.judge);
    L.push("", "Total row: sums of task medians for counts, time, cost and tokens; mean of task medians for grade and judge score. Only tasks with values in both modes are included.", "");

    L.push("## Per task", "");
    for (const [id, t] of Object.entries(tasks)) {
        L.push(`### ${id}`, "", `Runs: baseline ${t.reps.baseline}, flock ${t.reps.flock}. Judge W/T/L: ${wtl(t.judge)}.`, "");
        L.push("| Metric | Baseline median [min-max] | Flock median [min-max] | Delta | Verdict |", "|---|---|---|---|---|");
        for (const m of METRICS.filter((m) => !m.group)) {
            const c = t.metrics[m.key];
            const verdict = c.verdict === "noise" ? `noise (${c.noise.join("; ")})` : c.verdict;
            const base = m.flockOnly ? "n/a" : range(m, c.baseline);
            L.push(`| ${m.label} | ${base} | ${range(m, c.flock)} | ${m.flockOnly ? "-" : fmtDelta(c.delta_pct, c.baseline.median, c.flock.median)} | ${verdict} |`);
        }
        const coord = METRICS.filter((m) => m.group === "coordination" && t.metrics[m.key].flock.n);
        if (coord.length) {
            L.push("", "Coordination (flock only): agent-to-agent board reads; coverage = share of siblings each agent read before its final write.", "");
            L.push("| Metric | Flock median [min-max] |", "|---|---|");
            for (const m of coord) L.push(`| ${m.label} | ${range(m, t.metrics[m.key].flock)} |`);
        }
        L.push("");
    }

    L.push("## Where Flockboard lost or didn't help", "");
    L.push(`Every task/metric where flock's median is worse than baseline, or the difference is within noise (${setup.noise_rule}). Subagents and board cross-reads are descriptive and not judged.`, "");
    if (!losses.length) L.push("None: flock was better outside noise on every compared metric.");
    for (const l of losses) {
        if (l.metric === "judge") {
            const j = l.judge;
            L.push(`- ${l.task}, judge: flock ${j.flock_wins} wins, ${j.ties} ties, ${j.flock_losses} losses (n=${j.n}) -> ${l.verdict === "worse" ? "flock lost more often" : "no net win"}.`);
            continue;
        }
        const m = metricByKey[l.metric];
        const what = l.verdict === "worse" ? "flock worse" : `within noise (${l.noise.join("; ")})${l.direction === "worse" ? ", flock worse" : l.direction === "better" ? ", flock nominally better" : ""}`;
        L.push(`- ${l.task}, ${m.label}: baseline ${cell(m, l.baseline)}, flock ${cell(m, l.flock)} (${fmtDelta(l.delta_pct, l.baseline.median, l.flock.median)}) -> ${what}.`);
    }
    L.push("");

    L.push("## Failures", "");
    if (!failures.length) L.push("None: every run reported ok:true.");
    for (const f of failures) L.push(`- ${f.task} ${f.mode}-${f.rep}: ${f.error} ([folder](${f.dir}/))`);
    L.push("");

    L.push("## Runs", "");
    for (const r of runs) L.push(`- [${r.task}/${r.mode}-${r.rep}](${r.dir}/)${r.ok ? "" : " (failed)"}`);
    L.push("");
    return L.join("\n");
}

export function renderSnippet(sum) {
    const { setup, totals, tasks, failures } = sum;
    const nTasks = Object.keys(tasks).length;
    const n = `n=${nTasks} task${nTasks === 1 ? "" : "s"} x ${setup.reps} rep${setup.reps === 1 ? "" : "s"}`;
    const line = (key, what) => {
        const c = totals[key];
        if (c.baseline.median === null) return null;
        const m = metricByKey[key];
        const tag = c.verdict === "noise" ? " (within noise)" : "";
        return `- ${what}: ${cell(m, c.baseline)} -> ${cell(m, c.flock)} (${fmtDelta(c.delta_pct, c.baseline.median, c.flock.median)})${tag}, ${n}`;
    };
    const j = totals.judge;
    const bullets = [
        line("tokens", "Total tokens, baseline -> flock (sum of task medians)"),
        line("duplicate_reads", "Duplicate file reads across subagents"),
        line("wall_s", "Wall time in seconds"),
        line("cost_usd", "Cost"),
        totals.sibling_read_coverage.flock.median !== null
            ? `- Coordination (flock): ${totals.sibling_reads.flock.median} sibling reads, mean sibling read coverage ${totals.sibling_read_coverage.flock.median.toFixed(2)} (sum / mean of task medians), ${n}`
            : null,
        j.n ? `- Blind judge: flock won ${j.flock_wins}, tied ${j.ties}, lost ${j.flock_losses} of ${j.n} pairs` : null,
    ].filter(Boolean);
    return [
        `**Flockboard benchmark (${setup.stamp}, model ${setup.models.join(", ") || "unknown"})**`,
        "",
        ...bullets,
        "",
        `Caveats: small n; medians over successful runs only (${failures.length} failed run${failures.length === 1 ? "" : "s"} excluded); within noise means abs(delta) < ${NOISE_PCT}% or overlapping min-max across reps; the judge is a single LLM. Full table in REPORT.md.`,
        "",
    ].join("\n");
}

export function writeReport(stampDir) {
    const sum = summarize(stampDir);
    writeFileSync(join(stampDir, "REPORT.md"), renderReport(sum));
    writeFileSync(join(stampDir, "summary-snippet.md"), renderSnippet(sum));
    writeFileSync(join(stampDir, "summary.json"), `${JSON.stringify(sum, null, 2)}\n`);
    return sum;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const dir = process.argv[2] && resolve(process.argv[2]);
    if (!dir || !existsSync(dir)) {
        console.error("usage: node bench/report.mjs <results stamp dir>");
        process.exit(2);
    }
    writeReport(dir);
    console.log(`wrote ${join(dir, "REPORT.md")}, summary.json, summary-snippet.md`);
}
