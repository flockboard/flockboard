// Grader for `bug-hunt`. Planted bug: src/checkout.js, placeOrder(), line 23:
// the idempotency key includes the retry attempt number, so a retry after a
// "response lost after capture" timeout uses a new key and the gateway charges again.
import { readFile, cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join, dirname, resolve, sep } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const BUG_LINE = 23;

export default async function grade({ workdir, output = "" }) {
    let text = "";
    try { text = await readFile(join(workdir, "FINDINGS.md"), "utf8"); } catch { text = output; }
    const lines = [...text.matchAll(/checkout\.js(?::|#L|,? line\s*)(\d+)/gi), ...text.matchAll(/\blines?\s+(\d+)/gi)].map((m) => Number(m[1]));
    const fixText = text.replace(/```[\s\S]*?```/g, " ");
    const checks = [
        { name: "file", w: 0.25, pass: /checkout\.js/.test(text), detail: "names src/checkout.js" },
        { name: "function", w: 0.2, pass: /placeOrder/.test(text), detail: "names placeOrder" },
        { name: "line", w: 0.15, pass: lines.some((n) => Math.abs(n - BUG_LINE) <= 3), detail: `cites a line within 3 of ${BUG_LINE} (got ${[...new Set(lines)].join(",") || "none"})` },
        {
            name: "fix_described",
            w: 0.2,
            pass: /idempoten/i.test(fixText) && /attempt/i.test(fixText) && /(orderId|order id|stable|same key|reuse|per order|once|constant|does not change|doesn't change|unchanged)/i.test(fixText),
            detail: "explains the key must not change across retry attempts",
        },
    ];
    const patch = await patchCheck(text);
    checks.push({ name: "patch_passes_tests", w: 0.2, pass: patch.pass, detail: patch.detail });
    const score = checks.reduce((s, c) => s + (c.pass ? c.w : 0), 0);
    return { score: Math.round(score * 1000) / 1000, checks: checks.map(({ w, ...c }) => ({ ...c, detail: `${c.detail} [w=${w}]` })) };
}

// Applies ```diff blocks to a pristine copy of fixture/ and runs `node --test`. Never throws.
async function patchCheck(text) {
    const blocks = [...text.matchAll(/```(?:diff|patch|udiff)?\s*\n([\s\S]*?)```/g)].map((m) => m[1]).filter((b) => /^\+\+\+ /m.test(b) && /^@@/m.test(b));
    if (blocks.length === 0) return { pass: false, detail: "no unified diff block" };
    const dir = await mkdtemp(join(tmpdir(), "bughunt-"));
    try {
        await cp(join(HERE, "fixture"), dir, { recursive: true });
        for (const block of blocks) {
            const err = await applyDiff(dir, block);
            if (err) return { pass: false, detail: `diff did not apply: ${err}` };
        }
        const env = { ...process.env };
        delete env.NODE_TEST_CONTEXT;
        const r = spawnSync(process.execPath, ["--test"], { cwd: dir, env, encoding: "utf8", timeout: 60_000 });
        return { pass: r.status === 0, detail: r.status === 0 ? "patched fixture: all tests pass" : `tests fail after patch (exit ${r.status})` };
    } catch (e) {
        return { pass: false, detail: `patch check error: ${e.message}` };
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
}

// Content-based hunk application (ignores hunk counts, tolerant of trailing/indent whitespace).
async function applyDiff(root, diff) {
    const files = diff.split(/^(?=--- )/m).filter((f) => /^\+\+\+ /m.test(f));
    for (const f of files) {
        const rel = f.match(/^\+\+\+ (?:b\/)?(\S+)/m)[1].replace(/^\.\//, "");
        const path = resolve(root, rel);
        if (!path.startsWith(root + sep)) return `bad path ${rel}`;
        let src;
        try { src = (await readFile(path, "utf8")).split("\n"); } catch { return `no such file ${rel}`; }
        for (const hunk of f.split(/^(?=@@)/m).slice(1)) {
            const hint = Number(hunk.match(/^@@ -(\d+)/)?.[1] ?? 1) - 1;
            const oldL = [], newL = [];
            for (const l of hunk.split("\n").slice(1)) {
                if (l.startsWith("\\")) continue;
                const tag = l[0] ?? " ", body = l.slice(1);
                if (tag === "-" || tag === " ") oldL.push(body);
                if (tag === "+" || tag === " ") newL.push(body);
                if (!"-+ ".includes(tag)) { oldL.push(l); newL.push(l); }
            }
            while (oldL.length && oldL.at(-1).trim() === "" && newL.at(-1)?.trim() === "") { oldL.pop(); newL.pop(); }
            const at = findSeq(src, oldL, hint, (s) => s.trimEnd()) ?? findSeq(src, oldL, hint, (s) => s.trim());
            if (at === null) return `hunk not found in ${rel}`;
            src.splice(at, oldL.length, ...newL);
        }
        await writeFile(path, src.join("\n"));
    }
    return null;
}

function findSeq(src, seq, hint, norm) {
    let best = null;
    for (let i = 0; i + seq.length <= src.length; i++) {
        if (seq.every((l, j) => norm(src[i + j]) === norm(l)) && (best === null || Math.abs(i - hint) < Math.abs(best - hint))) best = i;
    }
    return best;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv.includes("--self-test")) {
    const good = await grade({ workdir: join(HERE, "samples/good") });
    const bad = await grade({ workdir: join(HERE, "samples/bad") });
    console.log(`bug-hunt good=${good.score} bad=${bad.score}`);
    if (!(good.score >= 0.8 && bad.score <= 0.4) || !good.checks.at(-1).pass) { console.error(JSON.stringify({ good, bad }, null, 2)); process.exit(1); }
}
