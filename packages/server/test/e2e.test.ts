import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { expect, it } from "vitest";
import { createServer } from "../src/server.js";
import { MemoryStore } from "../src/store.js";

it("start, write and read through MCP", async () => {
    const [clientT, serverT] = InMemoryTransport.createLinkedPair();
    await createServer(new MemoryStore()).connect(serverT);
    const client = new Client({ name: "test", version: "0" });
    await client.connect(clientT);

    expect((await client.listTools()).tools.map((t) => t.name).sort()).toEqual([
        "board_read",
        "board_start",
        "board_status",
        "board_wait",
        "board_write",
    ]);

    const start = await client.callTool({ name: "board_start", arguments: { objective: "demo", slots: ["a"] } });
    const { run_id, slots } = start.structuredContent as { run_id: string; slots: { token: string }[] };

    const empty = await client.callTool({ name: "board_read", arguments: { run_id, slot: 1 } });
    expect(empty.isError).toBeFalsy();

    const w = await client.callTool({
        name: "board_write",
        arguments: { run_id, slot: 1, value: "x=12", token: slots[1].token },
    });
    expect(w.isError).toBeFalsy();

    const r = await client.callTool({ name: "board_read", arguments: { run_id, slot: 1 } });
    expect((r.content as { text: string }[])[0].text).toContain("x=12");
    expect(r.structuredContent).toMatchObject({ slot: 1, name: "a", status: "working", value: "x=12" });

    const bad = await client.callTool({
        name: "board_write",
        arguments: { run_id, slot: 1, value: "y", token: slots[0].token },
    });
    expect(bad.isError).toBe(true);
    await client.close();
});
