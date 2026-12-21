# Flockboard: Plan

> Shared slots and a coordination protocol for parallel AI agents. They coordinate while they run, not after.

Owners: Aniruddha Chowdhury, Manoj Kumar Shivva · Started 2026-12-02 · Status: planning

## 1. Pitch

When an agent fans out work to parallel subagents, each subagent runs in its own context window and can't see the others until everyone is done. So they duplicate work, guess at things a sibling already found, and overwrite each other's shared files.

Flockboard gives each agent **one slot it alone writes**. Any agent can read any slot, and **"not written yet" is a normal answer**. A short **protocol** tells agents to write early and check their siblings at three checkpoints. It ships as an MCP server plus a skill, so it works in Claude Code, Cursor, Codex, Gemini CLI, IBM Bob, or any other client that speaks MCP.

One line: *"Your subagents can't see each other. Flockboard lets them."*

## 2. Name

| Name | npm | GitHub org | Similar repos | Notes |
| --- | --- | --- | --- | --- |
| **flockboard** (pick) | free | free | none relevant | flockboard.dev and .io have no DNS (check registrar) |
| swarmpad | free | free | 2 small, unrelated | |
| agentslots | free | free | `agentslot-ai` exists, close | avoid |
| murmuration-mcp | free | free | several "murmur" agent-comms repos | crowded |
| waggle-mcp | free | free | `modiqo/waggle` (582 stars, agent handoffs) | crowded |

Checked 2026-12-02. To reserve today: GitHub org `flockboard`, npm `flockboard` (publish a 0.0.0 placeholder), domain.

## 3. Landscape: who's nearby and how we differ

| Project | What it does | How Flockboard differs |
| --- | --- | --- |
| `modiqo/waggle` | Short attributed references for passing artifacts between agents | Handoff between agents in sequence; we coordinate agents running at the same time |
| `alexfrmn/murmur`, `a-Fig/murmur` | Agent-to-agent messaging | Messages are streams; we have owned slots, no clobbering, and a protocol for parallel work |
| `sourabh-khot65/tandem` | Real-time collaboration across Claude Code sessions | Session-to-session; we target the subagents of one orchestrator, and any MCP client |
| `stigmergy` (npm) | Multi-agent collaboration across AI CLIs | Verify in detail; likely a CLI orchestrator rather than a coordination primitive |
| Shared markdown file | The default today | Can be clobbered, a missing file reads as an error, and nothing tells agents when to check |

Our edge is the **combination**: single-writer slots, a non-error "not yet" read, a bounded server-side wait, a protocol agents follow, and a viewer that shows it happening. To-do: read each project's README before launch, and update this table honestly.

## 4. Product

### 4.1 MCP server (`packages/server`)

| Tool | Purpose |
| --- | --- |
| `board_start(objective, slots[])` | Create a run; returns `run_id` and one write token per slot |
| `board_write(run_id, slot, value, token)` | Replace your slot; rejected without the owning token |
| `board_read(run_id, slot)` | Value, or a normal "not written yet" answer |
| `board_status(run_id)` | One line per slot: owner, status, size, updated-at (cheap sweep) |
| `board_wait(run_id, slot, timeout_s)` | Server-side wait until the slot has a value or the timeout hits |

Design rules:

- The **slot is the unit of ownership**. Writes replace the whole slot, and only the token holder can write.
- **Empty is not an error.** It's the polling primitive.
- **Store interface** with three backends: SQLite file (default, shared across processes, persistent), in-memory (tests and single-process use), Redis (later).
- **Append-only event log** of every read and write, which powers the viewer and replay.
- Runs expire (TTL) so old runs never leak into new ones.
- Transport: stdio first; Streamable HTTP so many clients can share one server.

### 4.2 Protocol skill (`plugin/skills/flock-protocol/SKILL.md`)

1. **Plan:** split the task into 2–6 parts, give each a persona with an explicit "ignore" list, assign slots, put hard dependencies into waves, write the plan to slot 0.
2. **Spawn:** all agents of a wave in one message, so they run in parallel.
3. **Each agent:** write a status first, write findings often, check siblings at three checkpoints (after the first write, before shared ground, before the final write), and mark itself done.
4. **Synthesize:** use `board_status`, read the done slots, report gaps honestly, and re-run a failed part once in the same slot.
5. **When not to flock:** small, sequential, or simple tasks.

Also ship the same protocol as `prompts/AGENTS.md` for clients without skills support.

### 4.3 Claude Code plugin (`plugin/`)

Bundles the skill, a `.mcp.json` that starts the server via `npx flockboard`, and a `/flock` command. The repo doubles as its own marketplace (`.claude-plugin/marketplace.json`), so install takes two commands.

### 4.4 Viewer (`packages/viewer`)

`npx flockboard view` opens a local page that shows slots filling in live, with a timeline and replay from the event log. It's our demo GIF and our answer to "how do I see what happened?"

## 5. Repo layout

```
flockboard/
  packages/
    server/          MCP server, stores, event log, tests
    viewer/          live view + replay
  plugin/
    .claude-plugin/plugin.json
    .mcp.json
    skills/flock-protocol/SKILL.md
    commands/flock.md
  prompts/AGENTS.md  protocol for non-skill clients
  examples/          math chain, repo onboarding, bug hunt
  bench/             with/without benchmark harness + results
  site/              GitHub Pages landing
  .claude-plugin/marketplace.json
  LICENSE            Apache-2.0
```

Stack: TypeScript, the official MCP TypeScript SDK, `better-sqlite3` (verify it installs cleanly via npx on macOS, Linux and Windows; else Node's built-in `node:sqlite`), Vitest. Decide in week 1.

## 6. Proof and launch

- **Hero demo:** a math chain where three agents are spawned together and each step needs a sibling's value (x=12 → y=149 → z=14). The viewer GIF shows the slots going from empty to filled.
- **Benchmark:** about 5 tasks (repo onboarding, bug hunt, multi-file docs, research), each run with plain subagents and with Flockboard. Measure duplicated work, tokens, wall time and a blind quality rating. Publish the losses too.
- **README:** GIF, one-line pitch, two-command install, a "try this prompt" section, a diagram, "when not to use it", the benchmark.
- **Site:** one GitHub Pages page with a replay of a real run.
- **Blogs:**
  1. "Your subagents can't see each other"
  2. "What we learned watching agents coordinate"
  3. "Shared slots vs. a shared folder: the numbers"
  4. "Coordination patterns: hypothesis board, claim board, debate waves"
- **Launch day:** Show HN, r/ClaudeAI, r/LocalLLaMA, X and LinkedIn together. Then the MCP registry and directories, plus PRs to the awesome-mcp-servers and Claude Code plugin lists.

## 7. Roadmap

### Week 0: setup
- [ ] Both: reserve the GitHub org, npm name and domain
- [ ] Aniruddha: README draft (doubles as the spec)
- [ ] Manoj: tool contracts and the store interface (design note in `docs/`)

### Week 1: MVP
- [ ] Manoj: server with the SQLite and in-memory stores, the 5 tools, the event log and tests
- [ ] Manoj: spike on whether Claude Code subagents share one MCP server process (decides the default transport)
- [ ] Aniruddha: `SKILL.md`, `/flock` command and plugin packaging; check the two-command install on a clean machine

### Week 2: visible
- [ ] Manoj: viewer and replay
- [ ] Aniruddha: examples, README GIF, site
- [ ] Both: `AGENTS.md` version; test in one non-Claude client (Cursor or Codex)

### Weeks 3–4: proof and launch
- [ ] Both: benchmark and write-up
- [ ] Aniruddha: blogs 1 and 3
- [ ] Manoj: MCP registry and directory submissions
- [ ] Both: launch day

### Later
- [ ] Redis backend; swarms across machines
- [ ] Named coordination patterns in the skill
- [ ] Talk proposals

## 8. Fresh-start rules

- Write everything new from this plan. Don't open or paste from the old POC repo, its deck or its docs.
- Use personal machines and accounts for this project.
- Apache-2.0 from the first commit, with DCO sign-off in CONTRIBUTING.

## 9. Open decisions

- [ ] Final name (default: flockboard)
- [ ] Default transport and store after the week-1 spike
- [ ] `better-sqlite3` vs `node:sqlite`
- [ ] Launch accounts and date
