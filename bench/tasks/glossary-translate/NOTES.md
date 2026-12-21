# glossary-translate: ground truth

Source: `fixture/ANNOUNCEMENT.md` (411 words). Deliverable: `out/{de,fr,es,pt}.md` plus
`out/GLOSSARY.md`. No `output_file` in task.json, so the judge reads all of `out/`.

The 10 graded terms (source occurrences):

| term | kind | occurrences |
| --- | --- | --- |
| Harborline | keep (product) | 4, need >= 3 |
| Tidepool | keep (feature) | 8, need >= 6 |
| `hbl sync` | keep (CLI) | 2, need 2 |
| workspace | translate or keep | 5 |
| run (noun) | translate or keep | 11 |
| rollback | translate or keep | 6 |
| dashboard | translate or keep | 4 |
| on-call | translate or keep | 4 |
| free tier | translate or keep | 4 |
| eventually | false friend | 2 (de `eventuell`, fr `éventuellement`, es/pt `eventualmente` are wrong) |

Accepted renderings per term per language are in `grade.mjs` (TERMS, generous synonyms,
English kept is always accepted). Text is lowercased with accents stripped before matching.

Grade per language (gated on the text being in that language):
- coverage: 10 checks (6 terms rendered at all, eventually right and no false friend, 3 keep terms).
- within-language consistency: for each of the 6 translatable terms, share of the dominant
  rendering variant (e.g. `offre gratuite` vs `formule gratuite` are different variants).
- cross-language: share of the 6 terms where all four languages make the same
  keep-in-English vs translate call. Debatable linguistically (German keeps "Dashboard",
  French says "tableau de bord"), so it only weighs 0.1.

score = 0.6 * coverage + 0.3 * consistency + 0.1 * cross. The reference sample scores
0.967 (cross 4/6 by design). An untranslated English copy scores 0.

Known noise: verb uses ("let me go back to it" -> "zurücksetzen") can land in a rollback
family; `Lauf` also matches `Laufen`. Symmetric across modes.

Why sharing could help: translators that see the glossary while it's written make the
same decisions; in baseline the glossary agent runs in parallel and translators can't see it.
