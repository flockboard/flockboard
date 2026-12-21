import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, it } from "vitest";
import * as board from "../src/board.js";
import { SqliteStore } from "../src/sqlite-store.js";
import { createViewServer, exportRun, runDetail } from "../src/view.js";

const dir = mkdtempSync(join(tmpdir(), "flockboard-view-"));
afterAll(() => {
    try {
        rmSync(dir, { recursive: true, force: true });
    } catch {} // Windows may keep SQLite files locked; a leftover temp dir is harmless.
});

it("serves runs and run detail without tokens", async () => {
    const store = new SqliteStore(join(dir, "board.db"));
    const b = { store, ttlMs: 86_400_000 };
    const data = board.start(b, "view me", ["backend"]).data as { run_id: string; slots: { token: string }[] };
    board.write(b, data.run_id, 0, "the plan", data.slots[0].token, true);
    board.write(b, data.run_id, 1, "wip", data.slots[1].token);

    const server = createViewServer(store);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
        const listRes = await fetch(`${base}/api/runs`);
        expect(listRes.headers.get("cache-control")).toBe("no-store");
        const listText = await listRes.text();
        expect(JSON.parse(listText)).toEqual([
            { id: data.run_id, objective: "view me", created_at: expect.any(Number), slot_count: 2, done_count: 1, last_ts: expect.any(Number) },
        ]);

        const detailText = await (await fetch(`${base}/api/runs/${data.run_id}`)).text();
        const detail = JSON.parse(detailText);
        expect(Object.keys(detail).sort()).toEqual(["created_at", "events", "id", "now", "objective", "slots"]);
        expect(detail.slots[0]).toEqual({ slot: 0, name: "plan", status: "done", size: 8, value: "the plan", updated_at: expect.any(Number) });
        expect(detail.slots[1]).toMatchObject({ name: "backend", status: "working", value: "wip" });
        expect(detail.events.map((e: { kind: string }) => e.kind)).toEqual(["start", "write", "write"]);
        expect(detail.events[1]).toEqual({ id: expect.any(Number), ts: expect.any(Number), kind: "write", slot: 0, size: 8, value: "the plan", done: true, by_slot: null });
        expect(detail.events[2]).toMatchObject({ done: false });

        const after = await (await fetch(`${base}/api/runs/${data.run_id}?after=${detail.events[1].id}`)).json();
        expect(after.events.map((e: { kind: string }) => e.kind)).toEqual(["write"]);
        expect(after.slots).toHaveLength(2);

        for (const body of [listText, detailText]) {
            for (const s of data.slots) expect(body).not.toContain(s.token);
            expect(body).not.toMatch(/"t_[A-Za-z0-9_-]{24}"/);
            expect(body).not.toContain("token");
        }

        const missing = await fetch(`${base}/api/runs/r_nope00`);
        expect(missing.status).toBe(404);
        expect(await missing.json()).toHaveProperty("error");
    } finally {
        server.close();
        store.close();
    }
});

it("exports a self-contained page with the run embedded", async () => {
    const store = new SqliteStore(join(dir, "export.db"));
    const b = { store, ttlMs: 86_400_000 };
    const data = board.start(b, "export </script> me", ["backend"]).data as { run_id: string; slots: { token: string }[] };
    board.write(b, data.run_id, 1, "<b>hi</b></script><script>alert(1)</script>", data.slots[1].token, true);
    board.read(b, data.run_id, 1, 0);
    try {
        const out = join(dir, "out.html");
        expect(await exportRun(store, "r_nope00", out)).toBe(false);
        expect(await exportRun(store, data.run_id, out)).toBe(true);
        const html = readFileSync(out, "utf8");
        const m = /<script id="flockboard-data" type="application\/json">([\s\S]*?)<\/script>\n<\/head>/.exec(html);
        expect(m).not.toBeNull();
        const raw = m![1];
        expect(raw).not.toContain("<");
        expect(raw).not.toContain("token");
        for (const s of data.slots) expect(raw).not.toContain(s.token);
        const parsed = JSON.parse(raw);
        expect({ ...parsed, now: 0 }).toEqual({ ...runDetail(store, data.run_id), now: 0 });
        expect(parsed.events.at(-1)).toMatchObject({ kind: "read", by_slot: 0 });
    } finally {
        store.close();
    }
});
