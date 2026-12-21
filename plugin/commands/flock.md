---
description: SWARM IT. Split a task across parallel subagents that share a Flockboard and can read each other's work.
argument-hint: "[task]"
---

Task: $ARGUMENTS

Run this task with the flock protocol. Load the `flockboard:flock-protocol` skill (file: `${CLAUDE_PLUGIN_ROOT}/skills/flock-protocol/SKILL.md`) and follow it step by step: plan (one owner per kind of finding, one line per overlap), `board_start`, write slot 0, spawn each wave in one message with the agent rules copied verbatim, synthesize (check every slot's `Read:` line; merge findings by location and problem instead of concatenating slots, and state how many duplicates you merged).

If the task is empty, ask the user what to flock on. If the task is small, sequential or simple, say so in one line and do it directly without a board.
