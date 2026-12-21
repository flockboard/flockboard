// Grader for `chain`. Ground truth: X=6, K=4721 -> Y=4757, digitsum 23, M=3 -> Z=69.
import { readFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const TRUTH = { X: 6, Y: 4757, Z: 69 };

export default async function grade({ workdir, output = "" }) {
    let text = "";
    try { text = await readFile(join(workdir, "ANSWERS.md"), "utf8"); } catch { /* fall back to output */ }
    const found = text !== "";
    const src = found ? text : output;
    const checks = [{ name: "answers_file", pass: found, detail: found ? "ANSWERS.md present" : "missing, parsed output.md" }];
    for (const [k, v] of Object.entries(TRUTH)) {
        const m = src.match(new RegExp(`^\\W*${k}\\W*[=:]\\W*(-?[\\d,]+)`, "m"));
        const got = m ? Number(m[1].replace(/,/g, "")) : null;
        checks.push({ name: k, pass: got === v, detail: `expected ${v}, got ${got}` });
    }
    const vals = checks.slice(1);
    return { score: vals.filter((c) => c.pass).length / vals.length, checks };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv.includes("--self-test")) {
    const here = dirname(fileURLToPath(import.meta.url));
    const good = await grade({ workdir: join(here, "samples/good") });
    const bad = await grade({ workdir: join(here, "samples/bad") });
    console.log(`chain good=${good.score.toFixed(2)} bad=${bad.score.toFixed(2)}`);
    if (!(good.score >= 0.8 && bad.score <= 0.4)) { console.error(JSON.stringify({ good, bad }, null, 2)); process.exit(1); }
}
