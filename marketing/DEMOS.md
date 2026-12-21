# Flockboard: Demo runs

Every demo needs one **"they talked" moment**: an agent reads a sibling's slot and changes course. That moment is what the viewer arrows show, and it's what people share. Parallelism alone isn't a story; parallel agents that *notice each other* is.

## The catalogue

| # | Demo | Audience | Slots | The "they talked" moment |
| --- | --- | --- | --- | --- |
| 1 | **PR review squad** | Devs | security, performance, tests, api-compat | Security flags a SQL string; perf reads it and writes "same line, covered by security, skipping". One finding, not three. |
| 2 | **Bug hunt, hypothesis board** | Devs | one hypothesis per slot (cache, race, config, dependency) | The config agent proves the env var is fine and marks it dead; the race agent reads that and narrows to the one remaining path. |
| 3 | **Framework upgrade across packages** | Devs | one package per slot + a `patterns` slot | The first agent hits a breaking change and writes the fix pattern; the other packages read it and apply it without rediscovering it. |
| 4 | **Contract-first feature** | Devs | api, frontend, docs, tests | Frontend and docs `board_wait` on the API shape; the moment api writes it, three agents release at once. Best wait→wake visual. |
| 5 | **Onboard a famous repo** | Devs, newcomers | architecture, data-model, build-and-test, gotchas | Gotchas reads build-and-test and adds "the README's test command is wrong, here's the real one". |
| 6 | **Incident triage** | SRE, devs | logs, recent-deploys, metrics, code | Deploys finds a config change at 14:02; logs reads it and filters to errors after 14:02. Root cause in one run. |
| 7 | **Translate into 5 languages, one glossary** | Editors, localization, global teams | glossary + one language per slot | Glossary writes "keep 'Flockboard' and 'slot' untranslated, 'run' = 'Lauf' in German"; all five translators read it. No inconsistent terms. |
| 8 | **Article with a live fact-checker** | Writers, editors, newsletters | research, draft, fact-check, headlines | Fact-check reads the draft mid-write and flags "the 2019 figure is wrong, source says 2021"; draft reads it before its final write. |
| 9 | **Video or podcast repurposing** | Creators, editors | chapters, summary, shorts, titles-and-thumbnails, social-posts | Shorts reads chapters and picks clips from different chapters, so no two shorts cover the same moment. |
| 10 | **Docs overhaul without contradictions** | Tech writers | one section per slot + `terms` slot | Two sections defined "workspace" differently; the terms slot settles it and both rewrite. |
| 11 | **Competitive research report** | PMs, founders | one competitor per slot + `matrix` | Each agent reads the others' pricing rows so every competitor is compared on the same axes. |
| 12 | **Trip planner** | Everyone | flights, stays, activities, budget | Budget reads the others' totals and writes "over by €300"; stays reads it and swaps a hotel. Non-dev, instantly relatable. |

## The three heroes

Record these first. Together they cover devs, editors and everyone else.

### Hero 1: PR review squad (devs)
- **Setup:** a real open PR on a mid-size public repo with at least one genuine issue. Check the findings by hand before posting.
- **Prompt:** `/flock review this PR as four reviewers: security, performance, tests, api-compat. Don't repeat a finding another reviewer already made.`
- **Caption:** "4 reviewers. 0 duplicate comments. They read each other's notes."
- **Compare:** the same prompt with plain subagents, counting duplicate findings.

### Hero 2: Five languages, one glossary (editors)
- **Setup:** a 600-word product announcement.
- **Prompt:** `/flock translate this into German, French, Spanish, Japanese and Portuguese. One agent builds a glossary first; every translator must follow it.`
- **Caption:** "Five translators, one glossary, zero inconsistent terms."
- **Visual:** five arrows from every translator lane to the glossary lane.

### Hero 3: Bug hunt, hypothesis board (drama)
- **Setup:** a small repo with a planted, realistic bug (flaky test from a race).
- **Prompt:** `/flock find why test_checkout is flaky. One agent per hypothesis. Kill hypotheses on the board as you disprove them.`
- **Caption:** "Watch them kill each other's theories."
- **Visual:** lanes going dark one by one as hypotheses are marked dead.

## How to record

- **Layout:** terminal left (1/3), viewer right (2/3), 1920x1080. For the cleanest clip, use stream mode (`?stream=1`) full screen.
- **Speed:** record live, then use the viewer's 4x or 16x replay for the clip. Put "replay at 4x" in a corner.
- **Length:** under 20 seconds for X and Reddit; 60 seconds with voice-over for YouTube and the site.
- **Captions:** the moment, in one line, as the arrow appears. No other text on screen.
- **Ship the replay:** export each hero run with `flockboard view --export` and host it on the site, so anyone can scrub through the real run.
- **Honesty:** real runs only, no staged values, and publish the plain-subagents comparison even when the difference is small.
