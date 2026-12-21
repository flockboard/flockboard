# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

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
