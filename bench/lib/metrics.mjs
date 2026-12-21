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

export async function boardStats(dbPath) {
    const empty = { writes: 0, reads: 0, waits: 0, max_wait_s: 0, rejects: 0, cross_reads: 0 };
    if (!dbPath || !existsSync(dbPath)) return empty;
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(dbPath, { readOnly: true });
    try {
        const rows = db.prepare("SELECT kind, slot, size, by_slot FROM events").all();
        const s = { ...empty };
        for (const r of rows) {
            if (r.kind === "write") s.writes++;
            else if (r.kind === "read") s.reads++;
            else if (r.kind === "wait") s.waits++;
            else if (r.kind === "reject") s.rejects++;
            if ((r.kind === "wake" || r.kind === "timeout") && r.size != null)
                s.max_wait_s = Math.max(s.max_wait_s, r.size / 1000);
            if ((r.kind === "read" || r.kind === "wait") && r.by_slot != null && r.by_slot !== r.slot) s.cross_reads++;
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
