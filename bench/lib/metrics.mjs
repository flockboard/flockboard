// stream-json transcript (+ optional board.db) -> metrics.json fields (see bench/SPEC.md).
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const SPAWN_TOOLS = new Set(["Task", "Agent"]);

export function parseStream(text) {
    const msgs = [];
    for (const line of text.split("\n")) {
        if (!line.trim()) continue;
        try {
            msgs.push(JSON.parse(line));
        } catch {
            // truncated last line after a kill: ignore
        }
    }
    return msgs;
}

export function finalResult(msgs) {
    return msgs.findLast((m) => m.type === "result") ?? null;
}

function sumTokens(result) {
    const t = { input: 0, output: 0, cache_read: 0, cache_write: 0 };
    // modelUsage covers every model used in the session (subagents included); usage is the fallback.
    const per = result?.modelUsage ? Object.values(result.modelUsage) : null;
    if (per?.length) {
        for (const u of per) {
            t.input += u.inputTokens ?? 0;
            t.output += u.outputTokens ?? 0;
            t.cache_read += u.cacheReadInputTokens ?? 0;
            t.cache_write += u.cacheCreationInputTokens ?? 0;
        }
    } else if (result?.usage) {
        const u = result.usage;
        t.input = u.input_tokens ?? 0;
        t.output = u.output_tokens ?? 0;
        t.cache_read = u.cache_read_input_tokens ?? 0;
        t.cache_write = u.cache_creation_input_tokens ?? 0;
    }
    return { ...t, total: t.input + t.output + t.cache_read + t.cache_write };
}

// Every tool_use block, attributed to an agent: 0 = orchestrator, n = n-th spawned subagent.
export function toolUses(msgs) {
    const agentOf = new Map(); // spawn tool_use id -> agent number
    const seen = new Set();
    const uses = [];
    for (const m of msgs) {
        if (m.type !== "assistant" || !Array.isArray(m.message?.content)) continue;
        const parent = m.parent_tool_use_id ?? null;
        for (const b of m.message.content) {
            if (b.type !== "tool_use" || seen.has(b.id)) continue;
            seen.add(b.id);
            // a parent we have not seen spawned (e.g. a nested subagent) still gets its own agent number
            if (parent && !agentOf.has(parent)) agentOf.set(parent, agentOf.size + 1);
            const agent = parent ? agentOf.get(parent) : 0;
            if (SPAWN_TOOLS.has(b.name) && !agentOf.has(b.id)) agentOf.set(b.id, agentOf.size + 1);
            uses.push({ id: b.id, name: b.name, input: b.input ?? {}, agent });
        }
    }
    return { uses, subagents: [...agentOf.keys()].length };
}

function duplicates(uses, cwd) {
    const readers = new Map(); // path -> Set(agent)
    let duplicateReads = 0;
    const searchers = new Map();
    let duplicateSearches = 0;
    for (const u of uses) {
        if (u.name === "Read" && u.input.file_path) {
            const p = cwd ? resolve(cwd, u.input.file_path) : u.input.file_path;
            const set = readers.get(p) ?? new Set();
            if ([...set].some((a) => a !== u.agent)) duplicateReads++;
            set.add(u.agent);
            readers.set(p, set);
        } else if (u.name === "Grep" || u.name === "Glob") {
            const key = JSON.stringify([u.name, u.input.pattern ?? "", u.input.path ?? ""]);
            const set = searchers.get(key) ?? new Set();
            if ([...set].some((a) => a !== u.agent)) duplicateSearches++;
            set.add(u.agent);
            searchers.set(key, set);
        }
    }
    return {
        files_read_by_multiple_agents: [...readers.values()].filter((s) => s.size > 1).length,
        duplicate_reads: duplicateReads,
        duplicate_searches: duplicateSearches,
    };
}

const READ_LINE = /^Read:\s*[\d,\s]+$/m;
const isSiblingRead = (e) => (e.kind === "read" || e.kind === "wake") && e.slot !== 0 && e.by_slot != null && e.by_slot !== 0 && e.by_slot !== e.slot;

// Coordination quality for one run's events (id order). agents = number of agent slots (1..N).
// coverage(s) = fraction of other agent slots with a value before s's final write that s read
// (read/wake by_slot=s) after that sibling's latest write preceding s's final write, and before it.
// An agent with no eligible sibling (nobody else had written yet) counts as 1.
export function coordination(events, agents) {
    const lastWrite = new Map(); // slot -> last write event
    for (const e of events) if (e.kind === "write" && e.slot >= 1 && e.slot <= agents) lastWrite.set(e.slot, e);
    const covs = [];
    for (let s = 1; s <= agents; s++) {
        const fin = lastWrite.get(s);
        if (!fin || !events.some((e) => e.kind === "write" && e.slot === s && e.done)) continue;
        let eligible = 0;
        let covered = 0;
        for (let t = 1; t <= agents; t++) {
            if (t === s) continue;
            const w = events.findLast((e) => e.kind === "write" && e.slot === t && e.id < fin.id);
            if (!w) continue;
            eligible++;
            if (events.some((e) => isSiblingRead(e) && e.slot === t && e.by_slot === s && e.id > w.id && e.id < fin.id)) covered++;
        }
        covs.push(eligible ? covered / eligible : 1);
    }
    return {
        sibling_reads: events.filter(isSiblingRead).length,
        covs,
        read_lines_present: [...lastWrite.values()].filter((e) => READ_LINE.test(e.value ?? "")).length,
    };
}

export async function boardStats(dbPath) {
    const empty = {
        writes: 0, reads: 0, waits: 0, max_wait_s: 0, rejects: 0, cross_reads: 0,
        statuses: 0, sibling_reads: 0, sibling_read_coverage: null, agents_full_coverage: 0, agents: 0, read_lines_present: 0,
    };
    if (!dbPath || !existsSync(dbPath)) return empty;
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(dbPath, { readOnly: true });
    try {
        const rows = db.prepare("SELECT id, run_id, kind, slot, size, value, done, by_slot FROM events ORDER BY id").all();
        const s = { ...empty };
        for (const r of rows) {
            if (r.kind === "write") s.writes++;
            else if (r.kind === "read") s.reads++;
            else if (r.kind === "wait") s.waits++;
            else if (r.kind === "reject") s.rejects++;
            else if (r.kind === "status") s.statuses++;
            if ((r.kind === "wake" || r.kind === "timeout") && r.size != null)
                s.max_wait_s = Math.max(s.max_wait_s, r.size / 1000);
            if ((r.kind === "read" || r.kind === "wait") && r.by_slot != null && r.by_slot !== r.slot) s.cross_reads++;
        }
        // agents per run: from runs.slot_names when the table exists, else the highest slot seen in events
        let names = new Map();
        try {
            names = new Map(db.prepare("SELECT id, slot_names FROM runs").all().map((r) => [r.id, JSON.parse(r.slot_names).length - 1]));
        } catch {
            // events-only database (tests)
        }
        const covs = [];
        for (const runId of new Set(rows.map((r) => r.run_id))) {
            const ev = rows.filter((r) => r.run_id === runId);
            const agents = names.get(runId) ?? Math.max(0, ...ev.map((r) => r.slot ?? 0));
            const c = coordination(ev, agents);
            s.agents += agents;
            s.sibling_reads += c.sibling_reads;
            s.read_lines_present += c.read_lines_present;
            covs.push(...c.covs);
        }
        if (covs.length) {
            s.sibling_read_coverage = covs.reduce((a, b) => a + b, 0) / covs.length;
            s.agents_full_coverage = covs.filter((v) => v === 1).length;
        }
        return s;
    } finally {
        db.close();
    }
}

export async function computeMetrics({ text, cwd, dbPath, base = {} }) {
    const msgs = parseStream(text);
    const result = finalResult(msgs);
    const { uses, subagents } = toolUses(msgs);
    const byTool = {};
    for (const u of uses) byTool[u.name] = (byTool[u.name] ?? 0) + 1;
    return {
        ...base,
        cost_usd: result?.total_cost_usd ?? 0,
        turns: result?.num_turns ?? 0,
        tokens: sumTokens(result),
        subagents,
        tool_calls: { total: uses.length, by_tool: byTool },
        duplicate_work: duplicates(uses, cwd),
        board: await boardStats(dbPath),
    };
}
