// Pure helpers for the blind judge: run discovery, deliverable loading,
// sanitizing, seeded A/B order, prompt building, verdict parsing and mapping.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

export const MODES = ["baseline", "flock"];
const RUN_DIR = /^(baseline|flock)-(\d+)$/;
const MAX_CHARS = 60_000; // ponytail: per-deliverable cap keeps the judge prompt bounded; raise if deliverables grow

/** List runs in a stamp dir: [{ task, mode, rep, dir }]. */
export function listRuns(stampDir) {
    const runs = [];
    for (const task of readdirSync(stampDir).sort()) {
        const taskDir = join(stampDir, task);
        if (!statSync(taskDir).isDirectory()) continue;
        for (const name of readdirSync(taskDir).sort()) {
            const m = RUN_DIR.exec(name);
            if (m && statSync(join(taskDir, name)).isDirectory()) {
                runs.push({ task, mode: m[1], rep: Number(m[2]), dir: join(taskDir, name) });
            }
        }
    }
    return runs;
}

/** Group runs into { task, rep, baseline, flock } pairs where both modes exist. */
export function pairRuns(runs) {
    const byKey = new Map();
    for (const r of runs) {
        const key = `${r.task}\u0000${r.rep}`;
        if (!byKey.has(key)) byKey.set(key, { task: r.task, rep: r.rep });
        byKey.get(key)[r.mode] = r;
    }
    return [...byKey.values()].filter((p) => p.baseline && p.flock);
}

function listFiles(dir) {
    const out = [];
    for (const name of readdirSync(dir).sort()) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) out.push(...listFiles(p));
        else out.push(p);
    }
    return out;
}

/** Deliverable text: task.output_file in workdir, else workdir/out/*, else output.md. */
export function loadDeliverable(runDir, task) {
    const workdir = join(runDir, "workdir");
    if (task.output_file) {
        const p = join(workdir, task.output_file);
        if (existsSync(p)) return { source: task.output_file, text: readFileSync(p, "utf8") };
    }
    const outDir = join(workdir, "out");
    if (existsSync(outDir) && statSync(outDir).isDirectory()) {
        const files = listFiles(outDir);
        if (files.length) {
            const text = files
                .map((f) => `=== ${relative(outDir, f)} ===\n${readFileSync(f, "utf8")}`)
                .join("\n\n");
            return { source: "out/", text };
        }
    }
    const om = join(runDir, "output.md");
    if (existsSync(om)) return { source: "output.md", text: readFileSync(om, "utf8") };
    return { source: null, text: "" };
}

const SANITIZE_RULES = [
    [/\bmcp__[a-z0-9_-]+/gi, "tool"],
    [/flock[\s_-]*board/gi, "the tool"],
    [/(?<![a-z])board_[a-z_]+/gi, "tool"],
    [/\bslots?\s*#?\s*\d+\b/gi, "part"],
    [/\bslots?\b/gi, "part"],
    [/\bby_slot\b/gi, "part"],
    [/\brun[_-]?ids?\b/gi, "id"],
    [/\br_[a-z0-9]{4,}\b/gi, ""],
    [/\bt_[a-z0-9]{3,}\b/gi, ""],
    [/\bflock\w*/gi, "team"],
    [/\bboards?\b/gi, "notes"],
];

/** Remove mode-revealing mentions so the judge stays blind. */
export function sanitize(text) {
    let s = String(text ?? "");
    for (const [re, rep] of SANITIZE_RULES) s = s.replace(re, rep);
    if (s.length > MAX_CHARS) s = `${s.slice(0, MAX_CHARS)}\n\n[truncated at ${MAX_CHARS} characters]`;
    return s;
}

function hash32(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 0x01000193);
    return h >>> 0;
}

/** mulberry32 seeded RNG. */
export function rng(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export function seedFrom(str) {
    return hash32(String(str));
}

/** Seeded A/B assignment for one pair; stable per (seed, task, rep). */
export function assignOrder(seed, task, rep) {
    const flockIsA = rng(hash32(`${seed}:${task}:${rep}`))() < 0.5;
    return flockIsA ? { A: "flock", B: "baseline" } : { A: "baseline", B: "flock" };
}

export function buildPrompt(task, textA, textB) {
    const rubric = task.rubric.map((c, i) => `${i + 1}. ${c}`).join("\n");
    const n = task.rubric.length;
    return `You are a strict, impartial reviewer. Two submissions, A and B, answer the same task.
Score each against every rubric criterion from 1 (poor) to 5 (excellent), pick an overall winner, and give one reason.
Judge only the content. Ignore length unless the rubric asks for it. Do not favour A or B by position.

## Task
${task.prompt}

## Rubric (${n} criteria)
${rubric}

## Submission A
<<<A
${textA || "(empty: no deliverable produced)"}
A>>>

## Submission B
<<<B
${textB || "(empty: no deliverable produced)"}
B>>>

Reply with ONLY this JSON object, no prose, no code fences:
{"scores":{"A":[${Array(n).fill("1-5").join(",")}],"B":[${Array(n).fill("1-5").join(",")}]},"winner":"A|B|tie","reason":"at most 25 words"}`;
}

/** Extract and validate the verdict. Throws on anything malformed. */
export function parseVerdict(text, nCriteria) {
    const s = String(text ?? "");
    const start = s.indexOf("{");
    const end = s.lastIndexOf("}");
    if (start < 0 || end <= start) throw new Error("no JSON object in judge output");
    const v = JSON.parse(s.slice(start, end + 1));
    for (const k of ["A", "B"]) {
        const arr = v?.scores?.[k];
        if (!Array.isArray(arr) || arr.length !== nCriteria) {
            throw new Error(`scores.${k} must have ${nCriteria} entries`);
        }
        if (!arr.every((x) => Number.isInteger(x) && x >= 1 && x <= 5)) {
            throw new Error(`scores.${k} must be integers 1-5`);
        }
    }
    if (!["A", "B", "tie"].includes(v.winner)) throw new Error("winner must be A, B or tie");
    if (typeof v.reason !== "string") throw new Error("reason must be a string");
    const words = v.reason.trim().split(/\s+/);
    const reason = words.length > 25 ? `${words.slice(0, 25).join(" ")}…` : v.reason.trim();
    return { scores: { A: v.scores.A, B: v.scores.B }, winner: v.winner, reason };
}

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

/** Map an A/B verdict back to modes. Returns the shared core of judge.json. */
export function mapVerdict(verdict, order) {
    const scores = { [order.A]: verdict.scores.A, [order.B]: verdict.scores.B };
    return {
        winner: verdict.winner === "tie" ? "tie" : order[verdict.winner],
        scores,
        mean_score: { baseline: mean(scores.baseline), flock: mean(scores.flock) },
        // the reason may say "A"/"B"; order lets readers resolve it
        reason: verdict.reason,
    };
}

/** judge.json for one run folder, from that mode's point of view. */
export function judgeFileFor(mode, core) {
    const other = mode === "flock" ? "baseline" : "flock";
    const result = core.winner === "tie" ? "tie" : core.winner === mode ? "win" : "loss";
    return { ...core, mode, result, self_mean: core.mean_score[mode], other_mean: core.mean_score[other] };
}
