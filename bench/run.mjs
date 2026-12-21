#!/usr/bin/env node
// Flockboard benchmark runner. See bench/SPEC.md.
// node bench/run.mjs [--task id|all] [--mode baseline|flock|both] [--reps N] [--model M] [--out dir]
//                    [--tasks-dir dir] [--timeout-min 20] [--concurrency 1] [--dry-run] [--yes] [--check-isolation]
import { spawn } from "node:child_process";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createWriteStream, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { computeMetrics, finalResult, parseStream } from "./lib/metrics.mjs";

const BENCH = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(BENCH, "..");
const SERVER = join(REPO, "packages/server/dist/cli.js");
const PLUGIN = join(REPO, "plugin");

const { values: opt } = parseArgs({
    options: {
        task: { type: "string", default: "all" },
        mode: { type: "string", default: "both" },
        reps: { type: "string", default: "1" },
        model: { type: "string", default: "sonnet" },
        out: { type: "string" },
        "tasks-dir": { type: "string", default: join(BENCH, "tasks") },
        "timeout-min": { type: "string", default: "20" },
        concurrency: { type: "string", default: "1" },
        "dry-run": { type: "boolean", default: false },
        yes: { type: "boolean", default: false },
        "check-isolation": { type: "boolean", default: false },
    },
});

const MODES = opt.mode === "both" ? ["baseline", "flock"] : [opt.mode];
if (!MODES.every((m) => m === "baseline" || m === "flock")) die(`bad --mode ${opt.mode}`);

function die(msg) {
    console.error(`error: ${msg}`);
    process.exit(1);
}

const shq = (s) => (/^[\w./:=,@+-]+$/.test(s) ? s : `'${String(s).replace(/'/g, `'\\''`)}'`);

function mcpConfig(mode, dbPath) {
    if (mode === "baseline") return { mcpServers: {} };
    return { mcpServers: { flockboard: { command: "node", args: [SERVER], env: { FLOCKBOARD_DB: dbPath } } } };
}

// --setting-sources project,local keeps ~/.claude (user skills, commands, enabled plugins, hooks) out;
// --strict-mcp-config keeps user/plugin MCP servers out (the plugin's own npx server included).
function claudeArgs({ mode, prompt, model, budget, mcpFile }) {
    const args = ["-p", prompt, "--output-format", "stream-json", "--verbose", "--strict-mcp-config"];
    args.push("--mcp-config", mcpFile, "--no-session-persistence", "--dangerously-skip-permissions");
    args.push("--setting-sources", "project,local", "--model", model, "--max-budget-usd", String(budget));
    if (mode === "flock") args.push("--plugin-dir", PLUGIN);
    return args;
}

// Runs claude, streaming stdout to transcriptPath. Resolves { code, signal, timedOut, stderr }.
function runClaude(args, cwd, transcriptPath, timeoutMs) {
    return new Promise((done) => {
        const out = createWriteStream(transcriptPath);
        const child = spawn("claude", args, { cwd, stdio: ["ignore", "pipe", "pipe"], detached: true });
        let stderr = "";
        let timedOut = false;
        child.stdout.pipe(out);
        child.stderr.on("data", (d) => (stderr += d));
        const timer = setTimeout(() => {
            timedOut = true;
            try {
                process.kill(-child.pid, "SIGTERM"); // whole group: subprocesses and MCP servers too
            } catch {}
        }, timeoutMs);
        child.on("error", (e) => {
            stderr += String(e);
        });
        child.on("close", (code, signal) => {
            clearTimeout(timer);
            out.end(() => done({ code, signal, timedOut, stderr }));
        });
    });
}

function buildPrompt(task, mode, workdir) {
    const suffix = (task[`${mode}_suffix`] ?? "").replaceAll("{agents}", String(task.agents));
    let p = `${task.prompt}\n\n${suffix}`.trim();
    if (task.output_file) p += `\n\nWrite the final deliverable to ${join(workdir, task.output_file)}.`;
    return p;
}

async function loadTasks(dir, which) {
    if (!existsSync(dir)) die(`no tasks dir ${dir}`);
    const tasks = [];
    for (const e of await readdir(dir, { withFileTypes: true })) {
        if (!e.isDirectory() || !existsSync(join(dir, e.name, "task.json"))) continue;
        const task = JSON.parse(await readFile(join(dir, e.name, "task.json"), "utf8"));
        tasks.push({ ...task, id: task.id ?? e.name, dir: join(dir, e.name) });
    }
    const picked = which === "all" ? tasks : tasks.filter((t) => which.split(",").includes(t.id));
    if (!picked.length) die(`no task matches ${which} in ${dir}`);
    return picked.sort((a, b) => a.id.localeCompare(b.id));
}

async function runOne({ task, mode, rep, runDir, model, timeoutMs }) {
    await mkdir(runDir, { recursive: true });
    const tmp = await mkdtemp(join(tmpdir(), `flockbench-${task.id}-${mode}-`));
    const workdir = join(tmp, "workdir");
    const fixture = join(task.dir, "fixture");
    if (existsSync(fixture)) await cp(fixture, workdir, { recursive: true });
    else await mkdir(workdir);
    const dbPath = join(runDir, "board.db");
    const mcpFile = join(tmp, "mcp.json");
    await writeFile(mcpFile, JSON.stringify(mcpConfig(mode, dbPath)));
    const prompt = buildPrompt(task, mode, workdir);
    const args = claudeArgs({ mode, prompt, model, budget: task.budget_usd, mcpFile });
    const transcriptPath = join(runDir, "transcript.jsonl");

    const t0 = Date.now();
    const r = await runClaude(args, workdir, transcriptPath, timeoutMs);
    const wall_s = (Date.now() - t0) / 1000;

    const text = await readFile(transcriptPath, "utf8");
    const result = finalResult(parseStream(text));
    await writeFile(join(runDir, "output.md"), result?.result ?? "");
    let error = null;
    if (r.timedOut) error = `timeout after ${timeoutMs / 1000}s`;
    else if (r.code !== 0) error = `exit ${r.code ?? r.signal}: ${(result?.subtype ?? r.stderr.trim()).slice(0, 500)}`;
    else if (!result) error = "no result message";
    else if (result.is_error) error = `${result.subtype}: ${String(result.result ?? "").slice(0, 300)}`;

    const metrics = await computeMetrics({
        text,
        cwd: workdir,
        dbPath: mode === "flock" ? dbPath : null,
        base: { task: task.id, mode, rep, model, ok: !error, error, wall_s },
    });
    await writeFile(join(runDir, "metrics.json"), JSON.stringify(metrics, null, 2));

    await cp(workdir, join(runDir, "workdir"), { recursive: true });
    await rm(tmp, { recursive: true, force: true });

    const graderPath = join(task.dir, "grade.mjs");
    if (existsSync(graderPath)) {
        let grade;
        try {
            const { default: grader } = await import(pathToFileURL(graderPath).href);
            grade = await grader({ workdir: join(runDir, "workdir"), output: result?.result ?? "" });
        } catch (e) {
            grade = { score: 0, checks: [], error: String(e?.stack ?? e) };
        }
        await writeFile(join(runDir, "grade.json"), JSON.stringify(grade, null, 2));
    }
    return metrics;
}

async function pool(jobs, n) {
    const results = [];
    let next = 0;
    const worker = async () => {
        while (next < jobs.length) {
            const i = next++;
            results[i] = await jobs[i]();
        }
    };
    await Promise.all(Array.from({ length: Math.max(1, n) }, worker));
    return results;
}

async function checkIsolation(model) {
    const prompt = "List the exact names of every skill you could invoke with the Skill tool, one per line, nothing else.";
    const tmp = await mkdtemp(join(tmpdir(), "flockbench-iso-"));
    const failures = [];
    for (const mode of MODES) {
        const mcpFile = join(tmp, `${mode}.json`);
        await writeFile(mcpFile, JSON.stringify(mcpConfig(mode, join(tmp, "board.db"))));
        const args = claudeArgs({ mode, prompt, model, budget: 0.2, mcpFile });
        const tp = join(tmp, `${mode}.jsonl`);
        const r = await runClaude(args, tmp, tp, 180_000);
        const msgs = parseStream(await readFile(tp, "utf8"));
        const init = msgs.find((m) => m.type === "system" && m.subtype === "init");
        const answer = finalResult(msgs)?.result ?? "";
        if (!init) {
            failures.push(`${mode}: no init message (exit ${r.code}) ${r.stderr.slice(0, 300)}`);
            continue;
        }
        const seen = {
            mcp_servers: init.mcp_servers.map((s) => `${s.name}(${s.status})`),
            mcp_tools: init.tools.filter((t) => t.startsWith("mcp__")),
            tools: init.tools.filter((t) => !t.startsWith("mcp__")),
            slash_commands: init.slash_commands,
            skills: init.skills,
            plugins: init.plugins.map((p) => p.source),
            model_listed_skills: answer.split("\n").map((s) => s.trim()).filter(Boolean),
        };
        console.log(`\n== ${mode} ==`);
        for (const [k, v] of Object.entries(seen)) console.log(`${k} (${v.length}): ${v.join(", ")}`);
        const flocky = (s) => /flock|board_/i.test(s);
        const leaks = [...seen.mcp_servers, ...init.tools, ...seen.slash_commands, ...seen.skills, ...seen.plugins];
        if (mode === "baseline") {
            const bad = [...leaks, ...seen.model_listed_skills].filter(flocky);
            if (bad.length) failures.push(`baseline sees flock things: ${bad.join(", ")}`);
            if (seen.mcp_servers.length) failures.push(`baseline has MCP servers: ${seen.mcp_servers.join(", ")}`);
        } else {
            for (const t of ["board_start", "board_write", "board_read", "board_status", "board_wait"])
                if (!init.tools.includes(`mcp__flockboard__${t}`)) failures.push(`flock lacks mcp__flockboard__${t}`);
            if (seen.mcp_servers.length !== 1) failures.push(`flock MCP servers != [flockboard]: ${seen.mcp_servers}`);
            if (!seen.model_listed_skills.some((s) => s.includes("flock-protocol")))
                failures.push("flock: model does not list the flock-protocol skill");
            // the user-level ~/.claude/commands/flock.md would show as bare `flock`
            if (seen.slash_commands.includes("flock") || seen.skills.includes("flock-protocol"))
                failures.push("flock sees the USER-level flock command/skill (should come only from --plugin-dir)");
        }
    }
    await rm(tmp, { recursive: true, force: true });
    if (failures.length) {
        console.error(`\nISOLATION FAILED:\n- ${failures.join("\n- ")}`);
        process.exit(1);
    }
    console.log("\nisolation OK");
}

if (opt["check-isolation"]) {
    await checkIsolation(opt.model);
    process.exit(0);
}

if (MODES.includes("flock") && !existsSync(SERVER)) die(`missing ${SERVER}; run: npm run build -w flockboard`);
const tasks = await loadTasks(resolve(opt["tasks-dir"]), opt.task);
const reps = Number(opt.reps);
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const outDir = resolve(opt.out ?? join(BENCH, "results", stamp));
const timeoutMs = Number(opt["timeout-min"]) * 60_000;

const plan = [];
for (const task of tasks)
    for (const mode of MODES)
        for (let rep = 1; rep <= reps; rep++)
            plan.push({ task, mode, rep, runDir: join(outDir, task.id, `${mode}-${rep}`), model: opt.model, timeoutMs });

const estimate = plan.reduce((s, p) => s + Number(p.task.budget_usd ?? 0), 0);
console.log(`${plan.length} runs (${tasks.length} tasks x ${MODES.length} modes x ${reps} reps), model ${opt.model}`);
console.log(`worst-case cost: $${estimate.toFixed(2)} (sum of per-run --max-budget-usd)`);
console.log(`out: ${outDir}`);

if (opt["dry-run"]) {
    for (const p of plan) {
        const wd = "<tmp>/workdir";
        const args = claudeArgs({
            mode: p.mode,
            prompt: buildPrompt(p.task, p.mode, wd),
            model: p.model,
            budget: p.task.budget_usd,
            mcpFile: "<tmp>/mcp.json",
        });
        console.log(`\n# ${p.task.id} ${p.mode} rep ${p.rep} -> ${p.runDir}`);
        console.log(`# mcp.json: ${JSON.stringify(mcpConfig(p.mode, join(p.runDir, "board.db")))}`);
        console.log(`(cd ${wd} && claude ${args.map(shq).join(" ")})`);
    }
    process.exit(0);
}
if (!opt.yes) die("this spends money; re-run with --yes (or --dry-run to see the commands)");

await mkdir(outDir, { recursive: true });
await pool(
    plan.map((p) => async () => {
        console.log(`start ${p.task.id} ${p.mode}-${p.rep}`);
        const m = await runOne(p);
        console.log(
            `done  ${p.task.id} ${p.mode}-${p.rep}: ok=${m.ok} ${m.wall_s.toFixed(0)}s $${m.cost_usd.toFixed(3)} ` +
                `tokens=${m.tokens.total} subagents=${m.subagents} dup_reads=${m.duplicate_work.duplicate_reads}` +
                (m.error ? ` error=${m.error}` : ""),
        );
        return m;
    }),
    Number(opt.concurrency),
);
console.log(`\nwrote ${plan.length} runs to ${outDir}`);
