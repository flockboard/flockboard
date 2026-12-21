# Flockboard benchmark: spec

Question: on the same task, with the same model and the same number of parallel subagents, does Flockboard reduce duplicated work and tokens, and does it change quality? Report losses as honestly as wins.

## Modes

- **baseline**: Claude Code headless, plain parallel subagents (Task tool), NO flockboard MCP server and NO flock skill/command visible.
- **flock**: identical, plus the flockboard MCP server (`node packages/server/dist/cli.js`, local build) and the plugin (`--plugin-dir plugin`), and the prompt asks to use the flock protocol.

Both modes: `claude -p --output-format stream-json --verbose --strict-mcp-config --mcp-config <file> --no-session-persistence --permission-mode bypassPermissions` (or `--dangerously-skip-permissions`), same `--model`, `--max-budget-usd` cap per run, cwd = a fresh temp copy of the task fixture. Isolation is critical: the user has a flock skill and command in `~/.claude/` and a flockboard MCP server in user config; baseline runs must not see them (verify with the runner's `--check-isolation`, which runs a trivial prompt and inspects the init message's tools/skills/slash commands in stream-json). Each flock run gets its own `FLOCKBOARD_DB` file inside the run folder.

## Layout

```
bench/
  SPEC.md            this file
  run.mjs            runner (agent A)
  lib/metrics.mjs    transcript -> metrics (agent A)
  tasks/<id>/        one folder per task (agent B)
    task.json
    fixture/         files copied into the run's cwd (may be empty)
    grade.mjs        automatic grader (optional)
  judge.mjs          blind LLM judge (agent C)
  report.mjs         aggregate -> REPORT.md (agent C)
  results/<stamp>/<task>/<mode>-<rep>/   (gitignored except committed published runs)
    transcript.jsonl   raw stream-json
    output.md          the final answer text (last result message)
    workdir/           the run's cwd after the run (files the agents wrote)
    board.db           flock runs only
    metrics.json
    grade.json         from grade.mjs, if the task has one
    judge.json         from judge.mjs
```

## task.json

```json
{
  "id": "pr-review",
  "title": "PR review squad",
  "audience": "devs",
  "agents": 4,
  "prompt": "Task text shared by both modes. No mode-specific wording here.",
  "baseline_suffix": "Use {agents} parallel subagents via the Task tool, spawned in one message.",
  "flock_suffix": "Use the flock protocol (flockboard MCP tools) with {agents} agents, spawned in one message.",
  "output_file": "REVIEW.md",
  "rubric": ["criterion 1", "criterion 2", "..."],
  "budget_usd": 3
}
```

`output_file` (optional): the deliverable the agents must write in cwd; the runner tells them where. The final prompt is `prompt + "\n\n" + <mode>_suffix` with `{agents}` substituted.

## grade.mjs

`export default async function grade({ workdir, output }) -> { score: 0..1, checks: [{ name, pass, detail }] }`. Pure, deterministic, no network, no LLM. `output` is output.md text.

## metrics.json

```json
{
  "task": "pr-review", "mode": "flock", "rep": 1, "model": "...",
  "ok": true, "error": null,
  "wall_s": 0, "cost_usd": 0, "turns": 0,
  "tokens": { "input": 0, "output": 0, "cache_read": 0, "cache_write": 0, "total": 0 },
  "subagents": 0,
  "tool_calls": { "total": 0, "by_tool": { "Read": 0 } },
  "duplicate_work": {
    "files_read_by_multiple_agents": 0,
    "duplicate_reads": 0,
    "duplicate_searches": 0
  },
  "board": {
    "writes": 0, "reads": 0, "waits": 0, "max_wait_s": 0, "rejects": 0, "cross_reads": 0,
    "statuses": 0, "sibling_reads": 0,
    "sibling_read_coverage": null, "agents_full_coverage": 0, "agents": 0, "read_lines_present": 0
  }
}
```

Definitions:
- An agent = one subagent (tool calls attributed via `parent_tool_use_id` in stream-json). The orchestrator is agent 0.
- `duplicate_reads`: Read calls on a file path already Read by a *different* agent in the same run.
- `duplicate_searches`: Grep/Glob calls whose (pattern, path) equals one already run by a different agent.
- `board.cross_reads`: board_read/board_wait events where by_slot != slot (from board.db events).
- `board.statuses`: `status` events (board_status calls).
- `board.sibling_reads`: agent-to-agent reads: `read` and `wake` events (a wait->wake pair counts once, via its wake) where slot != 0 and by_slot is not null, not 0 and not the slot itself.
- `board.sibling_read_coverage`: for each agent slot s (1..N) with at least one `done` write, take s's final write F; the eligible siblings are the other agent slots with a write before F; a sibling t is covered if a read/wake with slot=t, by_slot=s happened after t's latest write before F and before F (a read followed by a newer sibling write is stale). Coverage(s) = covered / eligible, 1 when no sibling was eligible. The field is the mean over those agents (0..1); null when there is no board.db or no agent has a done write. `agents_full_coverage` = agents at 1.0, `agents` = N (agent slots, from the runs table, summed over runs in the db).
- `board.read_lines_present`: agent slots whose final written value contains a line matching `/^Read:\s*[\d,\s]+$/m` (the skill asks agents to list the sibling slots they read).

## Judge

Blind, absolute + pairwise. For each task and rep, the judge sees the task prompt, the rubric and two deliverables labelled A and B in random order (mode hidden; strip any mention of flockboard/board/slot/run_id from the texts before judging). Output: per-criterion 1-5 scores for each, an overall winner (A/B/tie) and a one-line reason. Judge = `claude -p` with a fixed judge model (default the strongest available), temperature-free prompt, JSON output validated.

## Report

REPORT.md per results stamp: setup (model, date, reps, versions), per-task table (baseline vs flock: wall, cost, tokens, duplicate reads/searches, grade score, judge wins), totals with medians, a short "where Flockboard lost" section generated from the data (any metric where flock is worse), a "Coordination" row group per task for flock runs (sibling reads, sibling read coverage, final values with a Read: line; descriptive, no verdict), and raw links. summary-snippet.md adds a coordination line when coverage is present. No adjectives the numbers don't support.

## Cost control

`--max-budget-usd` per run from task.json; runner prints an estimate (tasks × modes × reps × budget) and requires `--yes` to start. `--dry-run` prints the exact commands without running.
