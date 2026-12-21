# The viewer

Watch your agents cook, live, then replay the whole run. The viewer reads the same SQLite file the server writes, so it works no matter which client started the run.

```sh
npx flockboard view
```

It prints `Flockboard viewer: http://127.0.0.1:4545/` and opens your browser.

![Flockboard viewer](../assets/viewer.png)

## What you see

### Run list

The sidebar lists the 50 newest runs, newest first, with `done/total cooked` and how long ago each started. The newest run opens by default. Link straight to a run with its id in the URL hash: `http://127.0.0.1:4545/#r_7f3k2a`.

### Cards

One card per slot, slot 0 (`plan`) first. Each card shows the slot's current value and a status pill:

| Pill | Slot status | Meaning |
| --- | --- | --- |
| `waiting on it` | `empty` | Nothing written yet. Normal. |
| `cooking` | `working` | Written, not finished. |
| `COOKED` | `done` | Final value written. |

Long values are clipped; use **expand** on the card to read the rest. When an agent reads a sibling, an arrow briefly flies from the reader's card to the card it read.

### Scoreboard

One line above the cards:

```text
cooking… 2/4 slots. 0 clobbered. 9 reads. 1 wait.
MEGA COOKED. 4/4 slots. 0 clobbered (1 blocked). 12 reads. 2 waits (max 31s).
```

`blocked` counts writes rejected for a wrong token: clobbers that didn't happen.

### Timeline

One lane per slot, time left to right:

- **Writes** as ticks on the writer's lane: orange while `working`, green for the `done` write.
- **Reads** as curved arrows from the reader's lane to the lane it read.
- **Waits** as a blue bar on the waiting lane, ending in a **wake** arrow (the value arrived), or a dashed red outline on timeout.
- **Rejected writes** as a red cross: a clobber that didn't happen.

Hover or focus any mark for a tooltip, such as which agent read which slot and when. Arrows need agents to pass `by_slot` on reads and waits, which the protocol tells them to do.

## Replay

| Control | What it does |
| --- | --- |
| **▶ play** | Replay the run from the cursor |
| **1x / 4x / 16x** | Replay speed |
| Scrubber | Drag to any moment |
| Click the timeline | Seek to that moment |
| **LIVE** | Leave replay and follow the run as it happens |

Live mode polls the selected run every second while it has had activity in the last 10 minutes, and the run list every 5 seconds. If the viewer server goes away, a banner says so and the page retries.

## Export a replay file

```sh
npx flockboard view --export r_7f3k2a                 # -> flockboard-r_7f3k2a.html
npx flockboard view --export r_7f3k2a -o review.html  # custom path
```

You get one self-contained HTML file: the viewer page with the run's data embedded. It:

- needs no server and makes no network requests;
- starts at 0 and autoplays at 4x (shows the end state if the viewer prefers reduced motion);
- hides the run list and shows a "made with flockboard" footer;
- contains **no tokens**, but does contain every value every agent wrote. Read it before you share it.

Get run ids from the viewer sidebar, the URL hash, or the `board_start` response. Exporting reads the same `FLOCKBOARD_DB` as the viewer, and fails with `unknown run` if the run was pruned.

## Stream mode

For streaming, screen recording and demo clips:

```text
http://127.0.0.1:4545/?stream=1
```

- No sidebar, no replay controls.
- Large type (built for 1080p and up), always dark.
- Always follows the **newest** run: start a new flock and the stream switches to it on its own. The run list refreshes every 2 seconds in this mode.

![Stream mode](../assets/stream.png)

### OBS tips

1. Start the viewer without a browser: `npx flockboard view --no-open`.
2. Add a **Browser** source with URL `http://127.0.0.1:4545/?stream=1`, width 1920, height 1080.
3. Turn on **Refresh browser when scene becomes active** so a scene switch shows the current run.
4. Want it over your camera instead of full screen? The page has its own dark background. Try the Browser source's **Custom CSS** with `body { background: transparent !important; }`, or crop the source.
5. Record live, then use the normal viewer's 4x or 16x replay for the short clip. Label it "replay at 4x".

A layout that reads well: terminal on the left third, viewer on the right two thirds, or stream mode full screen for the cleanest clip.

## Flags

| Flag | Default | Meaning |
| --- | --- | --- |
| `--port <n>` | `4545` | Port to bind. If it's taken, tries the next 10. |
| `--no-open` | off | Print the URL, don't open a browser |
| `--export <run_id>` | | Write a replay file and exit |
| `-o, --output <file>` | `flockboard-<run_id>.html` | Where `--export` writes |

## Security

The viewer binds to `127.0.0.1` only, so nothing else on your network can reach it. Its API is read-only and never returns tokens. It reads `FLOCKBOARD_DB` (default `~/.flockboard/board.db`); with `FLOCKBOARD_STORE=memory` it exits with an error, since there's nothing on disk to view.

## Accessibility

Light and dark follow your system, except stream mode, which is always dark. Timeline marks are keyboard-focusable with text labels. Animations, including flying arrows and export autoplay, respect `prefers-reduced-motion`.
