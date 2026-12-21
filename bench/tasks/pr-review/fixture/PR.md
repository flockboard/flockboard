# PR #212: Add user search and admin CSV export

- New `GET /users/search?q=` for the support team's lookup screen.
- New `GET /admin/users/export.csv` for the quarterly audit.
- Cleanup: consistent `username` casing in responses; switch list pagination to `offset`.
- Tests updated.

Diff: `PR.diff` (apply on top of `base/`). Line numbers in review comments should refer
to the files after the PR is applied.
