#!/usr/bin/env node
// Record a Flockboard viewer page as an animated GIF (or a single PNG). Zero dependencies:
// headless Chrome driven over the DevTools Protocol with Node's built-in WebSocket (Node >= 22),
// frames assembled with ffmpeg (palettegen/paletteuse).
//
// Usage:
//   node scripts/record-gif.mjs <export.html | http-url> <out.gif | out.png> [options]
//
//   # hero GIF from a static export (`flockboard view --export <run_id> -o <file>`)
//   node packages/server/dist/cli.js view --export r_xgnwzs -o site/replays/r_xgnwzs.html
//   node scripts/record-gif.mjs site/replays/r_xgnwzs.html docs/assets/hero.gif --height 1000
//
//   # end-state screenshot of an export, or a live/stream page
//   node scripts/record-gif.mjs site/replays/r_xgnwzs.html docs/assets/viewer.png --width 1400 --height 900
//   node scripts/record-gif.mjs "http://127.0.0.1:4599/?stream=1" docs/assets/stream.png --width 1920 --height 1080
//
// Options:
//   --width N     viewport width in CSS px, also the GIF width (default 1200)
//   --height N    viewport height (default 750)
//   --fps N       GIF frame rate (default 12)
//   --speed N     replay speed, matches the viewer's 4x autoplay (default 4)
//   --seconds N   cap the recording length (default: whole replay at --speed, plus --hold)
//   --hold N      seconds to hold the final frame before the loop restarts (default 3)
//   --wait N      PNG only: seconds to wait before the shot, for live pages (default 1.5)
//   --theme T     dark | light (default dark)
//   --scale N     device pixel ratio for PNGs (default 1)
//
// Exports are stepped deterministically: the script pauses the page's own playback and sets the
// replay position (the page's global `S.t`) for each frame, so slow screenshots never skip events.
// Env: CHROME=/path/to/chrome, FFMPEG=/path/to/ffmpeg.

import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";

const args = process.argv.slice(2);
const pos = args.filter((a, i) => !a.startsWith("--") && !(args[i - 1] || "").startsWith("--"));
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const [input, out] = pos;
if (!input || !out) {
  console.error("usage: node scripts/record-gif.mjs <export.html | url> <out.gif | out.png> [--width 1200] [--seconds N]");
  process.exit(1);
}
const W = +opt("width", 1200), H = +opt("height", 750), FPS = +opt("fps", 12), SPEED = +opt("speed", 4);
const HOLD = +opt("hold", 3), THEME = opt("theme", "dark"), SCALE = +opt("scale", 1);
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const FFMPEG = process.env.FFMPEG || (existsSync("/opt/homebrew/bin/ffmpeg") ? "/opt/homebrew/bin/ffmpeg" : "ffmpeg");
const url = /^https?:|^file:/.test(input) ? input : pathToFileURL(resolve(input)).href;
const png = out.toLowerCase().endsWith(".png");

const tmp = mkdtempSync(join(tmpdir(), "flock-rec-"));
const chrome = spawn(CHROME, [
  "--headless=new", "--remote-debugging-port=0", `--user-data-dir=${join(tmp, "profile")}`,
  "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "--mute-audio", `--window-size=${W},${H}`, "about:blank",
], { stdio: "ignore" });
const exited = new Promise((ok) => chrome.on("exit", ok));

try {
  // Chrome writes the port it picked to DevToolsActivePort in the profile dir
  const portFile = join(tmp, "profile", "DevToolsActivePort");
  for (let i = 0; !existsSync(portFile) || !readFileSync(portFile, "utf8").includes("\n"); i++) {
    if (i > 100) throw new Error(`Chrome did not start: ${CHROME}`);
    await sleep(100);
  }
  const port = readFileSync(portFile, "utf8").split("\n")[0];
  const target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === "page");

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });
  let seq = 0;
  const pending = new Map(), waiters = [];
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) {
      const { ok, fail } = pending.get(msg.id); pending.delete(msg.id);
      msg.error ? fail(new Error(msg.error.message)) : ok(msg.result);
    } else if (msg.method) waiters.filter((w) => w.method === msg.method).forEach((w) => w.ok(msg.params));
  };
  const cdp = (method, params = {}) => new Promise((ok, fail) => {
    const id = ++seq; pending.set(id, { ok, fail }); ws.send(JSON.stringify({ id, method, params }));
  });
  const once = (method) => new Promise((ok) => waiters.push({ method, ok }));
  const js = async (expression) => (await cdp("Runtime.evaluate", { expression, returnByValue: true })).result.value;
  const shot = async () => Buffer.from((await cdp("Page.captureScreenshot", { format: "png" })).data, "base64");

  await cdp("Page.enable");
  await cdp("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: png ? SCALE : 1, mobile: false });
  await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: THEME }] });
  const loaded = once("Page.loadEventFired");
  await cdp("Page.navigate", { url });
  await loaded;
  await sleep(1000); // past the export's own 600ms autoplay kick-off, which would reset our position

  // A static export exposes its run as the global `S` (see packages/server/viewer/index.html)
  const replay = await js(`typeof S === "object" && !!S.run && typeof render === "function" && !!document.getElementById("flockboard-data")`);
  const spanMs = replay ? await js("span(S.run)") : 0;
  const seek = (t) => js(`(() => {
    S.mode = "replay";
    const from = S.t, t0 = S.run.created_at; S.t = ${t};
    S.playing = S.t < span(S.run); // only the label: no frame loop runs, we drive S.t ourselves
    render();
    if (S.t > from && typeof fly === "function") fly(S.run.events.filter((e) => e.ts > t0 + from && e.ts <= t0 + S.t));
  })()`);

  if (png) {
    if (replay) { await seek(spanMs); await sleep(1200); } // let the end-state animations settle
    else await sleep(+opt("wait", 1.5) * 1000);
    writeFileSync(out, await shot());
  } else {
    const total = +opt("seconds", replay ? spanMs / SPEED / 1000 + HOLD : 10);
    const n = Math.ceil(total * FPS), step = 1000 / FPS;
    if (replay) await seek(0);
    for (let i = 0; i < n; i++) {
      const started = Date.now();
      if (replay) await seek(Math.min(i * step * SPEED, spanMs));
      // ponytail: real-time wait per frame keeps CSS animations roughly in sync; virtual time if it ever looks jerky
      await sleep(Math.max(0, step - (Date.now() - started)));
      writeFileSync(join(tmp, `f${String(i).padStart(5, "0")}.png`), await shot());
    }
    execFileSync(FFMPEG, [
      "-y", "-loglevel", "error", "-framerate", String(FPS), "-i", join(tmp, "f%05d.png"),
      "-vf", `scale=${W}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`,
      "-loop", "0", out,
    ]);
    console.log(`${n} frames, ${(n / FPS).toFixed(1)}s, ${(statSync(out).size / 1048576).toFixed(2)} MB`);
  }
  console.log(out);
  ws.close();
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
chrome.kill();
await exited;
rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
process.exit();
