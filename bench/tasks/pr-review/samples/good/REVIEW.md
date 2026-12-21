# Review: PR #212

## Security
- `src/routes/users.js:23` SQL injection: `q` is interpolated into the `ILIKE` query. Use `$1` placeholders with `%` added in the param.
- `src/app.js:13` `/admin/users/export.csv` only uses `requireAuth`; `requireAdmin` is imported but never applied, so any logged-in member can export every user.
- `src/routes/export.js:3` the CSV includes `password_hash`. Drop it from `COLUMNS`.
- `src/routes/export.js:14` `console.log` writes every exported row (with password hashes and emails) to the logs.

## Performance
- `src/routes/users.js:23` search has no `LIMIT` and uses a leading-wildcard `ILIKE` on two columns: a full table scan returning unbounded rows.
- `src/routes/export.js:9-10` N+1: one `count(*)` query per user inside the loop. Use a `LEFT JOIN ... GROUP BY`.

## API compatibility
- `src/routes/users.js:6` renames `userName` to `username`; README says mobile v1 clients are pinned to `userName`. Breaking.
- `src/routes/users.js:11` replaces `?page=` with `?offset=` and drops `page` from the response; existing clients silently get page 1 forever.

## Tests
- `test/users.test.js:8-9` the existing shape test was rewritten to expect `username`, which hides the breaking rename instead of catching it.
- `test/users.test.js:22-25` the search test only asserts status 200: no check of results, of the 400 on empty `q`, or of injection input. The export endpoint has no tests at all.
