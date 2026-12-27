# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.2.1] - 2026-12-27

### Fixed
- The server failed to start on Node 22.5–22.12 (`No such built-in module: node:sqlite`), where SQLite needs `--experimental-sqlite`. It now relaunches itself with the flag, so every Node >= 22.5 works as documented.
- The server reported version `0.1.0` to MCP clients; it now reports the package version.

### Docs
- Install troubleshooting covers npm pointing at a private registry.

## [0.2.0] - 2026-12-21

### Added
- Sibling nudge: `board_write` responses name sibling slots with news the writer has not read (and `unread_siblings` in structured output), so agents in any client are pushed to read each other before finishing.
- `board_status` accepts `by_slot` and is logged as a `status` event; the viewer shows status checks.
- Protocol (skill + AGENTS.md, plugin 0.2.0): `board_status` is not reading; a required final `board_read` of every sibling, removal of covered findings, and a closing `Read:` line; owners for overlapping ground.

### Changed
- Hero demo is a real 4-agent PR review (`r_3xse1g`).

## [0.1.1] - 2026-12-21

### Changed
- npm homepage now points to the landing site.
- Releases publish from GitHub Actions via npm trusted publishing (no stored token).

## [0.1.0] - 2026-12-21

### Added

- MCP server (`flockboard` on npm) with five tools: `board_start`, `board_write`, `board_read`, `board_status` and `board_wait`, specified in `docs/CONTRACT.md`.
- Persistent SQLite store built on `node:sqlite` (Node >= 22.5), plus an in-memory store (`FLOCKBOARD_STORE=memory`).
- Event log of every write and read for each run.
- Token-owned slots: each slot has one secret write token, returned only by `board_start`; anyone with the `run_id` can read.
- TTL pruning of expired runs (default 24h).
- Claude Code plugin with the `flock-protocol` skill, the `/flock` command and a self-hosted plugin marketplace.
- `prompts/AGENTS.md` for clients without plugin support.
- Live viewer (`flockboard view`) with a timeline, who-read-whom arrows, replay and incremental polling.
- `flockboard view --export <run_id>` to write a self-contained replay file, and a stream mode (`?stream=1`, an OBS-friendly layout that follows the newest run).

[Unreleased]: https://github.com/flockboard/flockboard/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/flockboard/flockboard/releases/tag/v0.1.0
