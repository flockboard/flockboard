// Grader for `pr-review`. Planted issues are listed in ISSUES with file, post-PR line
// range and keyword regex. A finding (one top-level bullet) matches an issue when its
// keywords match AND it names the file or cites a line in range.
import { readFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ISSUES = [
    { id: "sqli", cat: "security", files: ["users.js"], lines: [23, 23], kw: /inject|sqli|interpolat|parameteri[sz]|placeholder|unescaped|sanitiz|escap/i },
    { id: "search-unbounded", cat: "performance", files: ["users.js"], lines: [23, 23], kw: /\blimit\b|unbounded|all (matching )?rows|full[- ](table )?scan|leading wildcard|wildcard|index|select \*/i },
    { id: "export-no-admin", cat: "security", files: ["app.js", "export.js"], lines: [13, 13], kw: /requireAdmin|admin (check|guard|only|middleware|role)|authori[sz]|privilege|any (logged[- ]in|authenticated)|non-admin|403/i },
    { id: "export-n-plus-1", cat: "performance", files: ["export.js"], lines: [9, 10], kw: /n\s*\+\s*1|per[- ]user|for each user|each user|in a loop|per row|one query per|\bjoin\b(?!\s*\()|group by/i },
    { id: "export-password-hash", cat: "security", files: ["export.js"], lines: [3, 3], kw: /password|hash|credential/i },
    { id: "export-logs-rows", cat: "security", files: ["export.js"], lines: [14, 14], kw: /\blog(s|ged|ging)?\b|console/i },
    { id: "rename-username", cat: "api-compat", files: ["users.js"], lines: [6, 6], kw: /username|userName|renam|casing|field name/i },
    { id: "page-to-offset", cat: "api-compat", files: ["users.js"], lines: [9, 16], kw: /\bpage\b/i },
    { id: "test-masks-rename", cat: "tests", files: ["users.test.js"], lines: [8, 9], kw: /username|userName|renam|mask|hid(es|ing)|rewr|updated|changed|instead of fail/i, needLine: true },
    { id: "search-test-weak", cat: "tests", files: ["users.test.js"], lines: [22, 25], kw: /status|assert|result|inject|empty|cover|only checks|no check/i, need: /search/i },
];

const FILE_RE = /([\w.-]+\.(?:js|ts|md))(?::|#L|,?\s+lines?\s+)(\d+)(?:\s*[-–]\s*(\d+))?/gi;

export function parseFindings(text) {
    const out = [];
    let cur = null, section = "";
    for (const line of text.split("\n")) {
        if (/^#/.test(line)) section = line;
        if (/^\s{0,1}(?:[-*+]|\d+[.)])\s+\S/.test(line)) { cur = { text: line, section }; out.push(cur); }
        else if (/^#/.test(line) || line.trim() === "") cur = /^\s+\S/.test(line) ? cur : null;
        else if (cur) cur.text += "\n" + line;
    }
    for (const f of out) {
        f.files = [...f.text.matchAll(/[\w.-]+\.(?:test\.js|js)\b/gi)].map((m) => m[0].toLowerCase().replace(/^.*\//, ""));
        f.refs = [...f.text.matchAll(FILE_RE)].map((m) => ({ file: m[1].toLowerCase(), from: +m[2], to: +(m[3] ?? m[2]) }));
        f.lines = [...f.refs.map((r) => r.from), ...[...f.text.matchAll(/\bline\s+(\d+)/gi)].map((m) => +m[1])];
    }
    return out;
}

function matchScore(f, issue) {
    if (!issue.kw.test(f.text) || (issue.need && !issue.need.test(f.text))) return 0;
    const file = issue.files.some((x) => f.files.includes(x.toLowerCase()));
    const line = f.refs.some((r) => issue.files.includes(r.file) && r.from <= issue.lines[1] + 2 && r.to >= issue.lines[0] - 2);
    if (issue.needLine && !line) return 0;
    return file || line ? 1 + (file ? 1 : 0) + (line ? 2 : 0) : 0;
}

export default async function grade({ workdir, output = "" }) {
    let text;
    try { text = await readFile(join(workdir, "REVIEW.md"), "utf8"); } catch { text = output; }
    const findings = parseFindings(text);
    const hits = Object.fromEntries(ISSUES.map((i) => [i.id, 0]));
    const found = new Set();
    for (const f of findings) {
        let best = null, bestS = 0;
        // A bullet in the Tests section is a test-coverage finding: it can count toward recall of a
        // non-test issue, but is only assigned (for duplicate counting) to tests issues.
        const testsOnly = /\btests?\b/i.test(f.section);
        for (const i of ISSUES) {
            const s = matchScore(f, i);
            if (s > 0) found.add(i.id);
            if (testsOnly && i.cat !== "tests") continue;
            if (s > bestS) { best = i; bestS = s; }
        }
        if (best) hits[best.id]++;
    }
    const issueDups = Object.values(hits).reduce((s, n) => s + Math.max(0, n - 1), 0);
    const seen = new Set();
    let lineDups = 0;
    for (const f of findings) {
        const r = f.refs[0];
        if (!r) continue;
        const k = `${r.file}:${r.from}`;
        if (seen.has(k)) lineDups++;
        seen.add(k);
    }
    const recall = found.size / ISSUES.length;
    const checks = ISSUES.map((i) => ({ name: `${i.cat}:${i.id}`, pass: found.has(i.id), detail: `${i.files[0]}:${i.lines.join("-")}, findings assigned: ${hits[i.id]}` }));
    checks.push({ name: "recall", pass: recall >= 0.7, detail: `${found.size}/${ISSUES.length}` });
    checks.push({ name: "duplicate_findings", pass: issueDups === 0, detail: `${issueDups} extra findings on an already-reported issue (lower is better)` });
    checks.push({ name: "duplicate_file_line", pass: lineDups === 0, detail: `${lineDups} findings repeat a file:line already cited (informational; two distinct issues can share a line)` });
    checks.push({ name: "findings_total", pass: findings.length > 0, detail: `${findings.length} bullets` });
    const score = recall * (0.8 + 0.2 * (1 - Math.min(1, issueDups / 4)));
    return { score: Math.round(score * 1000) / 1000, checks, recall, duplicate_findings: issueDups, duplicate_file_line: lineDups };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv.includes("--self-test")) {
    const here = dirname(fileURLToPath(import.meta.url));
    const good = await grade({ workdir: join(here, "samples/good") });
    const bad = await grade({ workdir: join(here, "samples/bad") });
    console.log(`pr-review good=${good.score} (recall ${good.recall}, dups ${good.duplicate_findings}) bad=${bad.score} (recall ${bad.recall}, dups ${bad.duplicate_findings})`);
    if (!(good.score >= 0.8 && bad.score <= 0.4)) { console.error(JSON.stringify({ good, bad }, null, 2)); process.exit(1); }
}
