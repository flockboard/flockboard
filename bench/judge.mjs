#!/usr/bin/env node
// Blind pairwise judge. See bench/SPEC.md "Judge".
// Usage: node bench/judge.mjs <stamp dir> [--model M] [--seed N] [--tasks-dir D]
//        [--judge-cmd "cmd"] [--force] [--dry-run] [--yes]
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
    assignOrder,
    buildPrompt,
    judgeFileFor,
    listRuns,
    loadDeliverable,
    mapVerdict,
    pairRuns,
    parseVerdict,
    sanitize,
    seedFrom,
} from "./lib/judge-core.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const EST_USD_PER_CALL = 0.25; // ponytail: rough guess for an opus judge on ~20k tokens; refine from judge.json cost_usd

const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
        model: { type: "string", default: "opus" },
        seed: { type: "string" },
        "tasks-dir": { type: "string", default: join(HERE, "tasks") },
        "judge-cmd": { type: "string" },
        force: { type: "boolean", default: false },
        "dry-run": { type: "boolean", default: false },
        yes: { type: "boolean", default: false },
    },
});

const stampDir = positionals[0] && resolve(positionals[0]);
if (!stampDir || !existsSync(stampDir)) {
    console.error("usage: node bench/judge.mjs <results stamp dir> [--model M] [--dry-run] [--yes]");
    process.exit(2);
}
const seed = values.seed !== undefined ? Number(values.seed) : seedFrom(basename(stampDir));

// Keep the judge clean: no MCP servers, no user/project settings (hooks, plugins), no skills or
// slash commands, no tools, no session saved, neutral cwd. --bare would also skip keychain auth.
const claudeArgs = (model) => [
    "-p",
    "--output-format", "json",
    "--model", model,
    "--strict-mcp-config",
    "--mcp-config", '{"mcpServers":{}}',
    "--no-session-persistence",
    "--setting-sources", "",
    "--disable-slash-commands",
    "--tools", "",
];

function callJudge(prompt) {
    const cwd = mkdtempSync(join(tmpdir(), "flock-judge-"));
    const res = values["judge-cmd"]
        ? spawnSync(values["judge-cmd"], { shell: true, input: prompt, encoding: "utf8", cwd, maxBuffer: 64 << 20 })
        : spawnSync("claude", claudeArgs(values.model), { input: prompt, encoding: "utf8", cwd, maxBuffer: 64 << 20 });
    if (res.error) throw res.error;
    if (res.status !== 0) throw new Error(`judge exited ${res.status}: ${(res.stderr || res.stdout).slice(0, 500)}`);
    // claude --output-format json wraps the answer in { result, total_cost_usd, is_error }; a raw verdict is accepted too.
    let text = res.stdout;
    let cost = null;
    try {
        const env = JSON.parse(res.stdout);
        if (env && typeof env.result === "string") {
            if (env.is_error) throw new Error(`judge error: ${env.result.slice(0, 300)}`);
            text = env.result;
            cost = env.total_cost_usd ?? null;
        }
    } catch (e) {
        if (e.message.startsWith("judge error")) throw e;
    }
    return { text, cost };
}

const pairs = pairRuns(listRuns(stampDir)).filter(
    (p) => values.force || !existsSync(join(p.baseline.dir, "judge.json")) || !existsSync(join(p.flock.dir, "judge.json")),
);
const jobs = [];
for (const p of pairs) {
    const taskFile = join(values["tasks-dir"], p.task, "task.json");
    if (!existsSync(taskFile)) {
        console.warn(`skip ${p.task} rep ${p.rep}: no ${taskFile}`);
        continue;
    }
    const task = JSON.parse(readFileSync(taskFile, "utf8"));
    if (!Array.isArray(task.rubric) || task.rubric.length === 0) {
        console.warn(`skip ${p.task}: task.json has no rubric`);
        continue;
    }
    jobs.push({ ...p, taskDef: task });
}

console.log(`judge: ${jobs.length} pair(s), model ${values["judge-cmd"] ? "(custom --judge-cmd)" : values.model}, seed ${seed}`);
if (values["dry-run"]) {
    for (const j of jobs) {
        const order = assignOrder(seed, j.task, j.rep);
        console.log(`  ${j.task} rep ${j.rep}: A=${order.A} B=${order.B}`);
    }
    console.log(`command: ${values["judge-cmd"] ?? `claude ${claudeArgs(values.model).map((a) => JSON.stringify(a)).join(" ")}`} < prompt`);
    process.exit(0);
}
if (!values.yes) {
    const est = values["judge-cmd"] ? 0 : jobs.length * EST_USD_PER_CALL;
    console.log(`estimate: ${jobs.length} call(s) x ~$${EST_USD_PER_CALL} = ~$${est.toFixed(2)} (up to 2x with retries). Re-run with --yes.`);
    process.exit(1);
}

let failed = 0;
for (const j of jobs) {
    const order = assignOrder(seed, j.task, j.rep);
    const a = loadDeliverable(j[order.A].dir, j.taskDef);
    const b = loadDeliverable(j[order.B].dir, j.taskDef);
    const prompt = buildPrompt(j.taskDef, sanitize(a.text), sanitize(b.text));
    let verdict;
    let raw;
    let cost = 0;
    const errors = [];
    for (let attempt = 0; attempt < 2 && !verdict; attempt++) {
        try {
            const out = callJudge(attempt ? `${prompt}\n\nYour previous reply was not valid JSON (${errors.at(-1)}). Reply with the JSON object only.` : prompt);
            raw = out.text;
            cost += out.cost ?? 0;
            verdict = parseVerdict(out.text, j.taskDef.rubric.length);
        } catch (e) {
            errors.push(e.message);
        }
    }
    if (!verdict) {
        failed++;
        console.error(`  ${j.task} rep ${j.rep}: judge failed: ${errors.join(" | ")}`);
        continue;
    }
    const core = {
        task: j.task,
        rep: j.rep,
        judge_model: values["judge-cmd"] ? `custom:${values["judge-cmd"]}` : values.model,
        seed,
        order,
        deliverable_source: { [order.A]: a.source, [order.B]: b.source },
        ...mapVerdict(verdict, order),
        raw,
        attempts: errors.length + 1,
        cost_usd: cost,
        judged_at: new Date().toISOString(),
    };
    for (const mode of ["baseline", "flock"]) {
        writeFileSync(join(j[mode].dir, "judge.json"), `${JSON.stringify(judgeFileFor(mode, core), null, 2)}\n`);
    }
    console.log(`  ${j.task} rep ${j.rep}: winner ${core.winner} (A=${order.A}) ${core.reason}`);
}
process.exit(failed ? 1 : 0);
