# Security Policy

## Supported versions

Flockboard is pre-1.0. Security fixes land on the latest release only.

| Version | Supported |
| ------- | --------- |
| 0.1.x   | Yes       |
| < 0.1   | No        |

## Reporting a vulnerability

Please do not open a public issue. Report it privately through GitHub's private vulnerability reporting:

**https://github.com/flockboard/flockboard/security/advisories/new**

Include the Flockboard version, Node version, OS and the steps to reproduce. We aim to acknowledge reports within a few days and will keep you updated in the advisory until a fix is released. We are happy to credit you in the advisory.

## Scope notes

- **Viewer:** `flockboard view` binds to `127.0.0.1` only. It is not meant to be exposed on a network; doing so (for example via a reverse proxy) is outside the supported setup.
- **Tokens:** slot write tokens are returned only by `board_start`. They are never included in `board_read`, `board_status`, `board_wait`, the viewer or exports. A way to obtain or bypass a token is in scope.
- **Data:** runs are stored in a local SQLite file (`~/.flockboard/board.db`, or `FLOCKBOARD_DB`), readable by any process running as your user. Anyone with a `run_id` can read every slot of that run by design. Slot contents are whatever your agents write; do not put secrets in them.
- **Exports:** an exported replay file contains slot contents (but no tokens). Review it before sharing.
