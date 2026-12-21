#!/usr/bin/env node
import { homedir } from "node:os";
import { join } from "node:path";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createServer } from "./server.js";
import { MemoryStore, type Store } from "./store.js";

process.removeAllListeners("warning");
process.on("warning", (w) => {
    if (w.name !== "ExperimentalWarning") console.error(w);
});

async function openStore(): Promise<Store> {
    if (process.env.FLOCKBOARD_STORE === "memory") return new MemoryStore();
    const { SqliteStore } = await import("./sqlite-store.js");
    return new SqliteStore(process.env.FLOCKBOARD_DB || join(homedir(), ".flockboard", "board.db"));
}

async function main(): Promise<void> {
    if (process.argv[2] === "view") {
        console.log("flockboard view: coming soon");
        return;
    }
    const ttl = Number(process.env.FLOCKBOARD_TTL_HOURS || 24);
    const server = createServer(await openStore(), ttl > 0 ? ttl : 24);
    await server.connect(new StdioServerTransport());
}

main().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
});
