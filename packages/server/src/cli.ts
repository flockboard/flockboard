#!/usr/bin/env node
import { homedir } from "node:os";
import { spawn } from "node:child_process";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createServer } from "./server.js";
import { MemoryStore, type Store } from "./store.js";

process.removeAllListeners("warning");
process.on("warning", (w) => {
    if (w.name !== "ExperimentalWarning") console.error(w);
});

const dbPath = (): string => process.env.FLOCKBOARD_DB || join(homedir(), ".flockboard", "board.db");

async function openStore(): Promise<Store> {
    if (process.env.FLOCKBOARD_STORE === "memory") return new MemoryStore();
    const { SqliteStore } = await import("./sqlite-store.js");
    return new SqliteStore(dbPath());
}

async function view(args: string[]): Promise<void> {
    const { values } = parseArgs({
        args,
        options: {
            port: { type: "string", default: "4545" },
            "no-open": { type: "boolean", default: false },
            export: { type: "string" },
            output: { type: "string", short: "o" },
        },
    });
    const port = Number(values.port);
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error(`Invalid --port: ${values.port}`);
    if (process.env.FLOCKBOARD_STORE === "memory") {
        console.error("flockboard view: FLOCKBOARD_STORE=memory has nothing to view. Use the sqlite store.");
        process.exit(1);
    }
    const { SqliteStore } = await import("./sqlite-store.js");
    const { createViewServer, exportRun, listen } = await import("./view.js");
    if (values.export !== undefined) {
        const out = resolve(values.output ?? `flockboard-${values.export}.html`);
        if (!(await exportRun(new SqliteStore(dbPath()), values.export, out))) {
            console.error(`flockboard view: unknown run: ${values.export}`);
            process.exit(1);
        }
        console.log(out);
        return;
    }
    const bound = await listen(createViewServer(new SqliteStore(dbPath())), port);
    const url = `http://127.0.0.1:${bound}/`;
    console.log(`Flockboard viewer: ${url}`);
    if (values["no-open"]) return;
    const [cmd, cmdArgs] =
        process.platform === "darwin"
            ? ["open", [url]]
            : process.platform === "win32"
              ? ["cmd", ["/c", "start", "", url]]
              : ["xdg-open", [url]];
    const child = spawn(cmd, cmdArgs, { detached: true, stdio: "ignore" });
    child.on("error", () => console.log(`Open ${url} in your browser.`));
    child.unref();
}

// Node 22.5–22.12 have node:sqlite only behind --experimental-sqlite. Re-run this same command with the flag,
// passing stdio straight through so MCP clients talk to the child as if it were us. Returns false if relaunched.
async function ensureSqlite(): Promise<boolean> {
    try {
        await import("node:sqlite");
        return true;
    } catch {
        // fall through
    }
    if (process.execArgv.includes("--experimental-sqlite")) {
        console.error(`flockboard needs Node 22.5 or newer, this is ${process.version}. Install a current Node 22 or 24.`);
        process.exit(1);
    }
    const child = spawn(process.execPath, ["--experimental-sqlite", ...process.execArgv, ...process.argv.slice(1)], {
        stdio: "inherit",
    });
    for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => child.kill(sig));
    child.on("exit", (code) => process.exit(code ?? 1));
    child.on("error", (err) => {
        console.error(err);
        process.exit(1);
    });
    return false;
}

async function main(): Promise<void> {
    const viewing = process.argv[2] === "view";
    if ((viewing || process.env.FLOCKBOARD_STORE !== "memory") && !(await ensureSqlite())) return;
    if (viewing) return view(process.argv.slice(3));
    const ttl = Number(process.env.FLOCKBOARD_TTL_HOURS || 24);
    const server = createServer(await openStore(), ttl > 0 ? ttl : 24);
    await server.connect(new StdioServerTransport());
}

main().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
});
