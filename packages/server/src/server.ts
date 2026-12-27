import { createRequire } from "node:module";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import * as board from "./board.js";
import type { Store } from "./store.js";

// package.json sits one level up from both src/ and dist/
const { version } = createRequire(import.meta.url)("../package.json") as { version: string };

function reply(r: board.Result): CallToolResult {
    return { content: [{ type: "text", text: r.text }], structuredContent: r.data, isError: r.isError };
}

const runId = z.string().describe("The run_id from board_start.");
const slot = z.number().int().describe("Slot number. 0 is the plan.");
const bySlot = z
    .number()
    .int()
    .optional()
    .describe("Your own slot number (the orchestrator uses 0). Only shows who read whom in the viewer.");

export function createServer(store: Store, ttlHours = 24): McpServer {
    const b: board.Board = { store, ttlMs: ttlHours * 3_600_000 };
    const server = new McpServer({ name: "flockboard", version });

    server.registerTool(
        "board_start",
        {
            description:
                "Orchestrator only. Create a run with one slot per parallel agent. Returns a run_id and one write token per slot. Write your plan to slot 0, then give each agent the run_id, its slot number and only its own token.",
            inputSchema: {
                objective: z.string().min(1).max(2000).describe("What the whole run is trying to achieve."),
                slots: z
                    .array(z.string().regex(board.SLOT_NAME))
                    .min(1)
                    .max(16)
                    .describe("Agent slot names in order, e.g. [\"backend\", \"tests\"]. Lowercase a-z, 0-9, dashes."),
            },
        },
        ({ objective, slots }) => reply(board.start(b, objective, slots)),
    );

    server.registerTool(
        "board_write",
        {
            description:
                "Replace the whole value of your own slot. Write early and update as you go; set done=true when your part is finished. Needs the slot's token.",
            inputSchema: {
                run_id: runId,
                slot,
                value: z.string().describe("Full new content of the slot (max 100000 chars)."),
                token: z.string().describe("The write token for this slot."),
                done: z.boolean().optional().describe("true when your part is finished. Default false."),
            },
        },
        ({ run_id, slot, value, token, done }) => reply(board.write(b, run_id, slot, value, token, done)),
    );

    server.registerTool(
        "board_read",
        {
            description:
                "Read any slot of a run. An empty slot is a normal answer, not an error: keep working on your own part and check again later.",
            inputSchema: { run_id: runId, slot, by_slot: bySlot },
        },
        ({ run_id, slot, by_slot }) => reply(board.read(b, run_id, slot, by_slot)),
    );

    server.registerTool(
        "board_status",
        {
            description: "Cheap overview of a run: one line per slot with status, size and last update.",
            inputSchema: { run_id: runId, by_slot: bySlot },
        },
        ({ run_id, by_slot }) => reply(board.status(b, run_id, by_slot)),
    );

    server.registerTool(
        "board_wait",
        {
            description:
                "Wait until a slot is written (or done), up to timeout_s seconds. Use only when you are blocked on a sibling. A timeout is a normal answer: continue your own work and check again later.",
            inputSchema: {
                run_id: runId,
                slot,
                by_slot: bySlot,
                until: z.enum(["written", "done"]).optional().describe("Condition to wait for. Default written."),
                timeout_s: z.number().int().min(1).max(120).optional().describe("Seconds to wait, 1..120. Default 30."),
            },
        },
        async ({ run_id, slot, by_slot, until, timeout_s }) =>
            reply(await board.wait(b, run_id, slot, until, timeout_s, by_slot)),
    );

    return server;
}
