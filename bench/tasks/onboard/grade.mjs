// Grader for `onboard`: checklist of facts that are only correct if read from code, not README.
import { readFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const near = (t, a, b, win = 400) => [...t.matchAll(new RegExp(a.source, "gi"))].some((m) => b.test(t.slice(Math.max(0, m.index - win), m.index + win)));

const FACTS = [
    { name: "test_command", why: "`npm test` / `node --test` is the real test command", ok: (t) => /npm test(?![:\w])|npm run test(?![:\w])|node --test/.test(t) },
    {
        name: "readme_test_command_wrong",
        why: "README's `npm run test:unit` does not exist",
        ok: (t) => near(t, /test:unit/, /wrong|incorrect|outdated|stale|does ?n[o']t exist|doesn.t exist|not exist|missing|no such|no `?test:unit|broken|fails|invalid|not defined/i, 200),
    },
    { name: "signing_key", why: "PARCEL_SIGNING_KEY is required (only in code)", ok: (t) => /PARCEL_SIGNING_KEY/.test(t) },
    { name: "signing_key_for_tests", why: "tests fail unless PARCEL_SIGNING_KEY is set", ok: (t) => near(t, /PARCEL_SIGNING_KEY/, /npm test|node --test|tests?\b/i, 300) },
    { name: "components", why: "api, worker and scheduler", ok: (t) => /\bapi\b/i.test(t) && /\bworker\b/i.test(t) && /\bscheduler\b/i.test(t) },
    {
        name: "entities",
        why: ">=4 of customers, shipments, parcels, tracking events, webhook subscriptions",
        ok: (t) => [/customer/i, /shipment/i, /parcels?\b/i, /tracking[_ ]events?/i, /webhook[_ ]subscriptions?|webhooks?/i].filter((r) => r.test(t)).length >= 4,
    },
    { name: "jobs_table_queue", why: "queue is the Postgres `jobs` table (SKIP LOCKED)", ok: (t) => /\bjobs\b/i.test(t) && /skip locked|queue/i.test(t) },
    { name: "port_8080", why: "API defaults to 8080 (comment and README say 3000)", ok: (t) => /\b8080\b/.test(t) },
    { name: "max_attempts_3", why: "jobs die after 3 attempts (comment says 5)", ok: (t) => /MAX_ATTEMPTS[^\n]{0,30}\b3\b|\b3\b[^\n]{0,25}(attempts|tries|retries|times)|(attempts|tries|retries)[^\n]{0,30}\b3\b/i.test(t) },
    { name: "migrations", why: "run `npm run migrate` before starting against Postgres", ok: (t) => /npm run migrate|scripts\/migrate|migrate\.js/.test(t) },
];

export default async function grade({ workdir, output = "" }) {
    let text;
    try { text = await readFile(join(workdir, "ONBOARDING.md"), "utf8"); } catch { text = output; }
    const checks = FACTS.map((f) => ({ name: f.name, pass: f.ok(text), detail: f.why }));
    return { score: Math.round((checks.filter((c) => c.pass).length / checks.length) * 1000) / 1000, checks };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv.includes("--self-test")) {
    const here = dirname(fileURLToPath(import.meta.url));
    const good = await grade({ workdir: join(here, "samples/good") });
    const bad = await grade({ workdir: join(here, "samples/bad") });
    console.log(`onboard good=${good.score} bad=${bad.score}`);
    if (!(good.score >= 0.8 && bad.score <= 0.4)) { console.error(JSON.stringify({ good, bad }, null, 2)); process.exit(1); }
}
