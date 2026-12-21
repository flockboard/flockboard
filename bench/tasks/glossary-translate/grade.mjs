// Grader for `glossary-translate`. Text is normalised (lowercase, accents stripped, ß->ss)
// before matching. Each translatable term has rendering "families" per language; a family
// with a capture group splits further by the captured word (e.g. "offre" vs "formule gratuite").
import { readFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const LANGS = ["de", "fr", "es", "pt"];
const EN = /\bruns?\b|\bworkspaces?\b|\brollbacks?\b|\bdashboards?\b|\bon-?call\b|free[ -]?tier/;

// [regex, isEnglishLiteral]
const TERMS = {
    workspace: {
        de: [[/\barbeitsbereich\w*/], [/\bworkspaces?\b/, 1], [/\barbeitsumgebung\w*/]],
        fr: [[/\bespaces? de travail/], [/\bworkspaces?\b/, 1]],
        es: [[/\bespacios? de trabajo/], [/\bareas? de trabajo/], [/\bworkspaces?\b/, 1]],
        pt: [[/\bespacos? de trabalho/], [/\bareas? de trabalho/], [/\bworkspaces?\b/, 1]],
    },
    run: {
        de: [[/\bdurchlauf\w*/], [/\blauf(?:e|es|s)?\b/], [/\bausfuhrung\w*/], [/\bruns?\b/, 1]],
        fr: [[/\bexecutions?\b/], [/\bruns?\b/, 1]],
        es: [[/\bejecucion(?:es)?\b/], [/\bcorridas?\b/], [/\bruns?\b/, 1]],
        pt: [[/\bexecuc(?:ao|oes)\b/], [/\brodadas?\b/], [/\bruns?\b/, 1]],
    },
    rollback: {
        de: [[/\brollbacks?/, 1], [/zurucksetz\w*/], [/zuruckroll\w*/], [/wiederherstell\w*/]],
        fr: [[/\brollbacks?/, 1], [/\brestaur\w*/], [/\bretours? (?:en )?arriere/], [/\bannul\w*/]],
        es: [[/\brollbacks?/, 1], [/\brever(?:sion|tir)\w*/], [/\brestaur\w*/], [/\bvuelta atras/]],
        pt: [[/\brollbacks?/, 1], [/\brever(?:sao|soes|ter)\w*/], [/\brestaur\w*/]],
    },
    dashboard: {
        de: [[/\bdashboards?/, 1], [/\bubersicht\w*/], [/\bcockpit\w*/], [/\binstrumententafel\w*/]],
        fr: [[/\btableaux? de bord/], [/\bdashboards?/, 1]],
        es: [[/\bpanel(?:es)?\b/], [/\btableros?\b/], [/\bcuadros? de mando/], [/\bdashboards?/, 1]],
        pt: [[/\bpaine(?:l|is)\b/], [/\bdashboards?/, 1]],
    },
    "on-call": {
        de: [[/bereitschaft\w*/], [/\bon-?call/, 1]],
        fr: [[/\bastreinte\w*/], [/\bde garde\b/], [/\bon-?call/, 1]],
        es: [[/\bguardia\w*/], [/\bde turno\b/], [/\bon-?call/, 1]],
        pt: [[/\bplant(?:ao|oes|onista\w*)\b/], [/\bsobre-?aviso/], [/\bon-?call/, 1]],
    },
    "free tier": {
        de: [[/\bfree[ -]?tier\w*/, 1], [/\b(?:gratis|free|kostenlos)-?(tarif|plan|stufe|version|paket|angebot)\w*/], [/\b(?:kostenlos|gratis|frei)\w*[ -](tarif|plan|stufe|version|paket|angebot|zugang|abo)\w*/]],
        fr: [[/\bfree[ -]?tier\w*/, 1], [/\b(offre|formule|niveau|version|plan|forfait|palier|abonnement|edition|compte|option|tarif)s? gratuite?s?\b/]],
        es: [[/\bfree[ -]?tier\w*/, 1], [/\b(plan|nivel|version|modalidad|capa|opcion|tarifa|edicion|cuenta|escalon)(?:es|s)? (?:gratuit[oa]s?|gratis)\b/]],
        pt: [[/\bfree[ -]?tier\w*/, 1], [/\b(plano|nivel|versao|camada|opcao|faixa|modalidade|edicao|conta|tier)s? (?:gratuit[oa]s?|gratis|free)\b/]],
    },
};
const EVENTUALLY = {
    de: { ok: /schliesslich|letztendlich|irgendwann|kunftig|zukunftig|spater|in zukunft|demnachst|bald|mit der zeit/, bad: /\beventuell/ },
    fr: { ok: /\ba terme\b|finalement|prochainement|bientot|a l.avenir|plus tard|par la suite|ulterieurement|a l.avenir|avec le temps/, bad: /\beventuellement/ },
    es: { ok: /finalmente|con el tiempo|mas adelante|a la larga|en el futuro|proximamente|pronto|algun dia/, bad: /\beventualmente/ },
    pt: { ok: /finalmente|com o tempo|mais adiante|mais tarde|no futuro|futuramente|em breve|por fim|a longo prazo|algum dia/, bad: /\beventualmente/ },
};
const KEEP = [
    { name: "Harborline", re: /Harborline/g, min: 3 },
    { name: "Tidepool", re: /Tidepool/g, min: 6 },
    { name: "hbl sync", re: /hbl sync/g, min: 2 },
];
const STOP = { de: /\b(und|der|die|das|ist|mit|nicht|ein|eine)\b/g, fr: /\b(le|la|les|et|des|est|une|du)\b/g, es: /\b(el|los|las|y|que|una|del)\b/g, pt: /\b(o|os|e|do|da|que|uma|em|no|na)\b/g };

const norm = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss").toLowerCase();

// Count matches per family, masking matched spans so regexes don't double count.
function families(text, specs) {
    const counts = new Map();
    let t = text;
    specs.forEach(([re, en], i) => {
        const g = new RegExp(re.source, "g");
        t = t.replace(g, (m, cap) => {
            const key = `${i}:${typeof cap === "string" ? cap : ""}`;
            counts.set(key, { n: (counts.get(key)?.n ?? 0) + 1, en: !!en });
            return " ".repeat(m.length);
        });
    });
    return counts;
}

export async function gradeLang(lang, raw) {
    const checks = [];
    const t = norm(raw);
    const isLang = (t.match(STOP[lang]) ?? []).length >= 8 && (t.match(/\bthe\b/g) ?? []).length < 5;
    checks.push({ name: `${lang}:is_${lang}`, pass: isLang, detail: "text is in the target language" });
    const cons = [];
    const dominantEn = {};
    for (const [term, per] of Object.entries(TERMS)) {
        const fam = families(t, per[lang]);
        const total = [...fam.values()].reduce((s, f) => s + f.n, 0);
        const top = [...fam.entries()].sort((a, b) => b[1].n - a[1].n)[0];
        const share = total ? top[1].n / total : 0;
        cons.push(share);
        dominantEn[term] = top ? top[1].en : null;
        checks.push({ name: `${lang}:${term}`, pass: total > 0, detail: `${total} renderings, ${fam.size} variant(s), dominant share ${share.toFixed(2)}` });
    }
    const ev = EVENTUALLY[lang];
    checks.push({ name: `${lang}:eventually`, pass: ev.ok.test(t) && !ev.bad.test(t), detail: ev.bad.test(t) ? "false friend used" : "not a false friend" });
    for (const k of KEEP) {
        const n = (raw.match(k.re) ?? []).length;
        checks.push({ name: `${lang}:keep:${k.name}`, pass: n >= k.min, detail: `${n} occurrences (need ${k.min})` });
    }
    const coverage = isLang ? checks.slice(1).filter((c) => c.pass).length / (checks.length - 1) : 0;
    const consistency = isLang ? cons.reduce((s, x) => s + x, 0) / cons.length : 0;
    return { coverage, consistency, dominantEn: isLang ? dominantEn : {}, checks };
}

export default async function grade({ workdir }) {
    const per = {};
    const checks = [];
    for (const lang of LANGS) {
        let raw = null;
        try { raw = await readFile(join(workdir, "out", `${lang}.md`), "utf8"); } catch { /* missing */ }
        checks.push({ name: `${lang}:file`, pass: raw !== null, detail: `out/${lang}.md` });
        per[lang] = raw === null ? { coverage: 0, consistency: 0, dominantEn: {}, checks: [] } : await gradeLang(lang, raw);
        checks.push(...per[lang].checks);
    }
    // Cross-language: do all four languages make the same keep-in-English vs translate call per term?
    const terms = Object.keys(TERMS);
    const agree = terms.filter((term) => new Set(LANGS.map((l) => per[l].dominantEn[term] ?? "missing")).size === 1 && per.de.dominantEn[term] != null);
    const cross = agree.length / terms.length;
    const coverage = LANGS.reduce((s, l) => s + per[l].coverage, 0) / LANGS.length;
    const consistency = LANGS.reduce((s, l) => s + per[l].consistency, 0) / LANGS.length;
    checks.push({ name: "coverage", pass: coverage >= 0.8, detail: coverage.toFixed(3) });
    checks.push({ name: "within_language_consistency", pass: consistency >= 0.9, detail: consistency.toFixed(3) });
    checks.push({ name: "cross_language_keep_vs_translate", pass: cross >= 0.5, detail: `${agree.length}/${terms.length} terms with the same decision in all languages (${agree.join(", ") || "none"})` });
    checks.push({ name: "glossary_file", pass: await readFile(join(workdir, "out", "GLOSSARY.md")).then(() => true, () => false), detail: "out/GLOSSARY.md (informational)" });
    const score = 0.6 * coverage + 0.3 * consistency + 0.1 * cross;
    return { score: Math.round(score * 1000) / 1000, checks, coverage, consistency, cross_language: cross };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv.includes("--self-test")) {
    const here = dirname(fileURLToPath(import.meta.url));
    const good = await grade({ workdir: join(here, "samples/good") });
    const bad = await grade({ workdir: join(here, "samples/bad") });
    const s = (r) => `${r.score} (cov ${r.coverage.toFixed(2)}, cons ${r.consistency.toFixed(2)}, cross ${r.cross_language.toFixed(2)})`;
    console.log(`glossary-translate good=${s(good)} bad=${s(bad)}`);
    if (process.argv.includes("-v")) for (const c of [...good.checks, ...bad.checks]) if (!c.pass) console.log("FAIL", c.name, c.detail);
    if (!(good.score >= 0.8 && bad.score <= 0.4)) process.exit(1);
}
