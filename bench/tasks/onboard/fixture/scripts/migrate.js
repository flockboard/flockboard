// Applies db/migrations/*.sql in order. Must run before starting the API or worker
// against Postgres (the API refuses to start if the `jobs` table is missing).
import { readdir, readFile } from "node:fs/promises";
import { getDb } from "../src/db/index.js";

const db = await getDb();
if (db.kind !== "pg") {
    console.log("PARCEL_DB_URL not set: memory store needs no migrations");
    process.exit(0);
}
await db.query("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY)");
const applied = new Set((await db.query("SELECT name FROM schema_migrations")).map((r) => r.name));
for (const f of (await readdir("db/migrations")).sort()) {
    if (applied.has(f)) continue;
    await db.query(await readFile(`db/migrations/${f}`, "utf8"));
    await db.query("INSERT INTO schema_migrations (name) VALUES ($1)", [f]);
    console.log("applied", f);
}
await db.pool.end();
