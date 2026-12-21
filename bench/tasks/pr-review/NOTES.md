# pr-review: ground truth

Fixture: `base/` (pre-PR snapshot, not runnable: express/pg not installed), `PR.diff`
(applies cleanly with `patch -p1` inside base/), `PR.md`. Lines below are post-PR.

| id | area | location | issue |
| --- | --- | --- | --- |
| sqli | security | src/routes/users.js:23 | `q` interpolated into SQL |
| search-unbounded | performance | src/routes/users.js:23 | no LIMIT, leading-wildcard ILIKE, SELECT * |
| export-no-admin | security | src/app.js:13 | export route lacks `requireAdmin` (imported, unused) |
| export-n-plus-1 | performance | src/routes/export.js:9-10 | count query per user |
| export-password-hash | security | src/routes/export.js:3 | CSV includes `password_hash` |
| export-logs-rows | security | src/routes/export.js:14 | logs all exported rows |
| rename-username | api-compat | src/routes/users.js:6 | `userName` -> `username` (README: mobile v1 pinned) |
| page-to-offset | api-compat | src/routes/users.js:9-16 | `?page=` replaced by `?offset=`, `page` dropped from response |
| test-masks-rename | tests | test/users.test.js:8-9 | existing test edited to accept the break |
| search-test-weak | tests | test/users.test.js:22-25 | asserts status only |

Natural overlaps: line 23 (security + performance + tests all see it), the rename
(api-compat + tests), the export route (security + performance).

Grade: finding = top-level bullet. It matches an issue if the issue's keyword regex hits
and it names the file or cites a line in range (+-2). Recall = issues matched by any bullet.
Each bullet is also assigned to its single best issue; `duplicate_findings` = extra bullets
on the same issue. score = recall * (0.8 + 0.2 * (1 - min(1, duplicate_findings / 4))): a dedup penalty of up to 20%.
`duplicate_file_line` (same file:line cited twice) is reported but not scored, since two
planted issues share line 23. Unplanted but valid findings (CSV escaping, missing export
tests) are not penalised.
