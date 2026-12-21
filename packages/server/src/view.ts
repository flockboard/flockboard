import { readFile, writeFile } from "node:fs/promises";
import { createServer, type Server, type ServerResponse } from "node:http";
import type { SqliteStore } from "./sqlite-store.js";

const PAGE = new URL("../viewer/index.html", import.meta.url);

function json(res: ServerResponse, status: number, body: unknown): void {
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(JSON.stringify(body));
}

/** The `GET /api/runs/:id` body, or undefined for an unknown run. Never includes tokens. */
export function runDetail(store: SqliteStore, id: string, after = 0): Record<string, unknown> | undefined {
    const run = store.getRun(id);
    if (!run) return undefined;
    return {
        id: run.id,
        objective: run.objective,
        created_at: run.createdAt,
        now: Date.now(),
        slots: store.listSlots(id).map((s) => ({
            slot: s.slot,
            name: s.name,
            status: s.status,
            size: s.value?.length ?? 0,
            value: s.value,
            updated_at: s.updatedAt,
        })),
        events: store.events(id, after).map((e) => ({
            id: e.id,
            ts: e.ts,
            kind: e.kind,
            slot: e.slot,
            size: e.size,
            value: e.value,
            done: e.done,
            by_slot: e.bySlot,
        })),
    };
}

/** Write the viewer page with the run's JSON embedded. Returns false for an unknown run. */
export async function exportRun(store: SqliteStore, id: string, out: string): Promise<boolean> {
    const detail = runDetail(store, id);
    if (!detail) return false;
    const data = JSON.stringify(detail).replace(/</g, "\\u003c");
    const tag = `<script id="flockboard-data" type="application/json">${data}</script>`;
    const html = (await readFile(PAGE, "utf8")).replace("</head>", () => `${tag}\n</head>`);
    await writeFile(out, html);
    return true;
}

/** Read-only viewer HTTP server. Never returns tokens. */
export function createViewServer(store: SqliteStore): Server {
    return createServer((req, res) => {
        const url = new URL(req.url ?? "/", "http://localhost");
        const path = url.pathname;
        if (req.method !== "GET") return json(res, 405, { error: "method not allowed" });
        if (path === "/") {
            readFile(PAGE).then(
                (html) => {
                    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
                    res.end(html);
                },
                () => {
                    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
                    res.end("viewer page missing");
                },
            );
            return;
        }
        if (path === "/api/runs") return json(res, 200, store.listRuns());
        const m = /^\/api\/runs\/([^/]+)$/.exec(path);
        if (!m) return json(res, 404, { error: "not found" });
        const id = decodeURIComponent(m[1]);
        const after = Number(url.searchParams.get("after") ?? 0);
        const detail = runDetail(store, id, Number.isInteger(after) && after > 0 ? after : 0);
        if (!detail) return json(res, 404, { error: `unknown run: ${id}` });
        json(res, 200, detail);
    });
}

/** Listen on 127.0.0.1, trying `port` and the next `extra` ports. Resolves to the bound port. */
export async function listen(server: Server, port: number, extra = 10): Promise<number> {
    for (let p = port; ; p++) {
        try {
            await new Promise<void>((resolve, reject) => {
                server.once("error", reject);
                server.listen(p, "127.0.0.1", () => {
                    server.off("error", reject);
                    resolve();
                });
            });
            const addr = server.address();
            return typeof addr === "object" && addr ? addr.port : p;
        } catch (err) {
            if ((err as NodeJS.ErrnoException).code !== "EADDRINUSE" || p >= port + extra) throw err;
        }
    }
}
