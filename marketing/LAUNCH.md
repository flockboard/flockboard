# Flockboard: Launch plan

The viewer is the product's face. Nobody gets excited about "an MCP server with five tools". Everybody gets it when they watch four cards go from `cooking` to `COOKED` while the timeline fills up. **Every piece of marketing starts from a viewer recording.**

One line: **"Watch your agents cook."**

## 1. Product work that is really marketing

Do these before launch, in this order. Each one makes the viewer more shareable.

| # | What | Why it sells |
| --- | --- | --- |
| 1 | **Who-read-whom arrows**: record the reading agent's slot on reads and waits, and draw arrows between lanes | The "they're actually talking" moment. This is the GIF. |
| 2 | **`done` on write events** so replay shows cooking → COOKED, not just written/empty | Replay looks as alive as live mode |
| 3 | **`flockboard view --export r_xxx > run.html`**: one self-contained replay file | People post their runs. Every shared run is an ad with our logo on it. |
| 4 | **Stream mode** (`#run?stream=1`): big type, no sidebar, auto-follows the newest run, OBS-friendly | Streamers can put the board on screen while they yell at Claude |
| 5 | **Polling sends only new events** | So the viewer still holds up when a 12-agent demo runs for 10 minutes |
| 6 | **Publish to npm**, so `npx flockboard view` works for everyone | Nothing else matters until install is one line |

## 2. Demo runs to record

Record each one with the terminal on the left and the viewer on the right. Keep every clip under 20 seconds, sped up with the replay's 4x/16x.

1. **The chain** (x → y → z): the 15-second explainer. Waits release one by one. Used in the README and on the site.
2. **Onboard a famous repo**: 5 agents onboard a well-known open-source repo. Relatable to every developer.
3. **Bug-hunt race**: agents share hypotheses on the board, and one agent kills a sibling's lead by reading it. Shows coordination, not just parallelism.
4. **ZERG IT**: 2 → 6 → 12 agents, the board fills like a slot machine. The "how far can we push it" clip.
5. **Side by side**: the same task without Flockboard (three agents grep the same folder and contradict each other) and with it. Real numbers from the benchmark in the caption.

Tools: macOS screen recording, then `gifski` for the GIF and the MP4 as-is for X and LinkedIn. Put a "replay at 4x" badge in the corner so nobody thinks it's faked.

## 3. Channels and copy

| Channel | Format | Angle |
| --- | --- | --- |
| README + site | Chain GIF at the top, the live board animation | "Your subagents can't see each other. Flockboard lets them." |
| X | Thread: yell quote → side-by-side clip → ZERG clip → install | Loud, from VOICE.md |
| LinkedIn | Onboarding clip + the benchmark numbers | Same story, calmer: less wasted work, fewer tokens |
| Show HN | Plain title, first comment explains the design (single writer, empty is not an error, server-side wait) | HN wants the mechanism, not the hype |
| r/ClaudeAI, r/LocalLLaMA | "I watched 6 subagents coordinate in real time" + clip + install | Show, don't pitch |
| YouTube / short video | 60s: problem, `/flock`, viewer replay, numbers | Doubles as the site hero video |
| Streamers | Send a ready-to-run demo plus stream mode, ask nothing in return | If one plays it live, that's the launch |
| MCP directories, awesome-mcp-servers, Claude Code plugin lists | Listing with the GIF | Steady long-tail installs |

Rule: loud on X, Reddit and streams. Plain on HN, LinkedIn and docs. Never name or tag a streamer in our own posts before they've used it.

## 4. Timeline

**T-2 weeks: build the assets**
- [ ] Ship section 1, items 1–6
- [ ] Run the benchmark (5 tasks, with and without), record the five demos
- [ ] Site: real replay embedded (exported run), README GIF

**T-1 week: tease**
- [ ] 2–3 X posts with viewer screenshots, no link yet ("what we've been building")
- [ ] Line up 5–10 friends to try the install on clean machines (Mac, Linux, Windows) and report back
- [ ] Draft the HN post, Reddit posts, X thread and blog 1

**Launch day (Tue or Wed, ~8am US Pacific)**
- [ ] Repo public, npm 0.2.0, site live
- [ ] Show HN, then X thread, then LinkedIn, then Reddit, an hour apart
- [ ] Both of us answer every comment for the first 6 hours

**T+1 to T+4 weeks: keep it going**
- [ ] Blog 2: "What we learned watching agents coordinate" (built from real viewer replays)
- [ ] Blog 3: "Shared slots vs. a shared folder: the numbers"
- [ ] Weekly "run of the week": repost the best exported run someone shares
- [ ] Directory and awesome-list submissions
- [ ] Streamer outreach with stream mode

## 5. What we measure

- GitHub stars and the traffic sources behind them
- npm weekly downloads and plugin installs
- Exported runs shared publicly (search for the export's footer link)
- Issues from people we don't know: the real signal that it's being used

## 6. Owners

- **Aniruddha:** demos, GIFs, site, X/LinkedIn, blogs 1 and 3, streamer outreach
- **Manoj:** items 1, 2, 5 (data and events), export, benchmark, HN post and first comment, directories
- **Both:** launch day, replies
