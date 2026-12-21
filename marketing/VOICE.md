# Flockboard: Voice

Inspired by the vibe-coding stream genre: someone yelling at Claude to "swarm it" in full send mode, and the subagents happily trampling each other. We're the joke and the fix in one.

**Rule:** loud on the surface, boring underneath. The README hero, site, viewer, CLI and social posts get the energy. The docs, API reference and **tool responses the model reads** stay plain and precise. Jokes in tool output cost tokens and confuse agents.

**Don't:** use a real streamer's name, face, clips, logo or catchphrases as if they endorse us. Borrow the genre, not the person. If one of them reacts to the demo on their own, that's the launch.

## The phrases, mapped to features

The genre's catchphrases: "CLAUDE, SWARM IT", "START MEGA COOKING", "I AIN'T WAITING", "ZERG IT". Each one maps to something Flockboard actually does:

| Phrase | What it becomes | Feature behind it |
| --- | --- | --- |
| **SWARM IT** | Main hero line, `/flock` command tagline | Fan out a wave of agents in one message |
| **MEGA COOKING** | Viewer status: slots go `cooking` → `COOKED` | Each agent writes early and often to its slot |
| **I AIN'T WAITING** | Tagline for "empty is not an error" | Empty reads return "not yet", so agents keep working instead of blocking |
| **ZERG IT** | Scale demo: "how many agents can we zerg?" | 2 → 6 → 12 agents, zero clobbering |

Use "zerg" as a verb in posts only. It's a StarCraft term, so never use it in the product name, commands or logo.

## Hero options

- **SWARM IT. MEGA COOK IT. NOBODY WAITS.**
- Your agents ain't waiting for each other. Now they don't have to.

- **SWARM. THEM. OUT.** Your subagents can't see each other. Flockboard lets them.
- You told Claude to spawn 6 subagents. They wrote the same file 6 times. **Give them a board.**
- Stop yelling "HURRY" at your agents. Let them read each other's homework.
- Full send, zero clobber.

## Install block

```
# 1. add the flock
/plugin marketplace add flockboard/flockboard
# 2. unleash it
/plugin install flockboard@flockboard
# 3. say the words
/flock "onboard me to this repo. full send."
```

## Human-facing microcopy (viewer, CLI)

| Moment | Copy |
| --- | --- |
| Slot empty | `slot 3: still cooking 🍳 (nobody's waiting, keep going)` |
| Slot filled | `slot 3: COOKED` |
| board_wait in progress | `waiting on slot 2... chat, it's loading` |
| Run done | `MEGA COOKED. 6/6 slots. 0 clobbered. 0 duplicate greps.` |
| Write rejected (wrong token) | `nice try. slot 4 isn't yours.` |
| Agent re-run | `slot 2 respawned. second time's the charm.` |
| Viewer idle | `no flock yet. go yell at your agent.` |

The model sees the plain version: `Slot 3 has no value yet. Continue your work and check again later.`

## Launch posts

**X / LinkedIn:**
> "CLAUDE, SWARM IT. START MEGA COOKING. I AIN'T WAITING."
> The subagents swarmed.
> Then all of them grepped the same folder, guessed the same wrong answer, and overwrote each other's notes.
> So we built Flockboard: one slot per agent, anyone can read, nobody clobbers.
> [GIF of the viewer filling up]

**Show HN title (keep HN plain):** Show HN: Flockboard – shared slots so parallel AI subagents can see each other

**Reddit r/ClaudeAI:** "I told Claude to SWARM IT and MEGA COOK with 6 subagents. Here's what they did with and without a shared board." (benchmark GIFs side by side)

## Content ideas

- **"Swarm Fails" compilation:** screen recordings of plain subagents duplicating work, colliding, contradicting. Then the same task with Flockboard. Short, loud, shareable.
- **"How many agents can we yell at?":** scale test, 2 → 6 → 12 agents, viewer recording, chaos meter.
- **Chaos meter in the viewer:** counts duplicated reads/greps avoided. The screenshot-able number.
- **Send the demo to vibe-coding streamers** and let them react on stream. Organic beats any ad.
