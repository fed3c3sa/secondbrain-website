// Records one app screen (an HTML page of 393x852 CSS px) frame by frame and
// encodes it for the 3D phones on the site: <out>.webm (VP9), <out>.mp4 (H.264),
// <out>-first.webp (the first frame: what the phone shows until it plays) and
// <out>.webp (the last frame: what it holds after, and with reduced motion).
//
//   node screens/record.mjs <page.html> --lang en|it --out <path without extension>
//        [--fps 30] [--width 720] [--frames-only]
//
// The page contract (see screens/README.md): window.SCREEN.duration in seconds,
// CSS animations declared up front (the recorder pauses every animation and sets
// its currentTime), and an optional window.seek(t) for state driven from JS.
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, existsSync } from "node:fs";
import { dirname, resolve, basename } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf("--" + name);
  return i >= 0 ? args[i + 1] : def;
};
const page = args.find((a, i) => !a.startsWith("--") && (i === 0 || !args[i - 1].startsWith("--")));
if (!page) {
  console.error("usage: node screens/record.mjs <page.html> --lang en|it --out <path> [--fps 30] [--width 720]");
  process.exit(2);
}
const lang = opt("lang", "en");
const fps = Number(opt("fps", "30"));
const width = Number(opt("width", "720"));
const height = Math.round((width * 852) / 393 / 2) * 2;
const out = resolve(opt("out", resolve(dirname(page), basename(page, ".html") + "-" + lang)));
const framesOnly = args.includes("--frames-only");

const here = dirname(fileURLToPath(import.meta.url));
const frames = resolve(here, "..", ".frames", basename(out));
rmSync(frames, { recursive: true, force: true });
mkdirSync(frames, { recursive: true });
mkdirSync(dirname(out), { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, locale: lang === "it" ? "it-IT" : "en-US" });
const tab = await ctx.newPage();
const errors = [];
tab.on("pageerror", (e) => errors.push(String(e)));
tab.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await tab.goto(pathToFileURL(resolve(page)).href + "?lang=" + lang + "&record=1");
await tab.evaluate(async () => { await document.fonts.ready; });
await tab.waitForTimeout(150);
const duration = await tab.evaluate(() => (window.SCREEN && window.SCREEN.duration) || 6);
const n = Math.round(duration * fps);
for (let i = 0; i <= n; i++) {
  const t = i / fps;
  await tab.evaluate((t) => {
    for (const a of document.getAnimations()) {
      a.pause();
      a.currentTime = t * 1000;
    }
    if (typeof window.seek === "function") window.seek(t);
  }, t);
  await tab.screenshot({ path: resolve(frames, "f" + String(i).padStart(4, "0") + ".png") });
}
await browser.close();
if (errors.length) console.warn("page errors:\n  " + errors.join("\n  "));

const last = resolve(frames, "f" + String(n).padStart(4, "0") + ".png");
const vf = "scale=" + width + ":" + height + ":flags=lanczos:out_color_matrix=bt709:out_range=tv,format=yuv420p";
const tags = ["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"];
const input = ["-hide_banner", "-loglevel", "error", "-y", "-framerate", String(fps), "-i", resolve(frames, "f%04d.png")];
if (!framesOnly) {
  execFileSync("ffmpeg", [...input, "-vf", vf, "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "34", "-row-mt", "1", "-deadline", "good", "-cpu-used", "1", ...tags, "-an", out + ".webm"]);
  execFileSync("ffmpeg", [...input, "-vf", vf, "-c:v", "libx264", "-preset", "slow", "-crf", "22", "-profile:v", "high", "-movflags", "+faststart", ...tags, "-an", out + ".mp4"]);
  execFileSync("magick", [last, "-resize", width + "x" + height + "!", "-quality", "86", out + ".webp"]);
  execFileSync("magick", [resolve(frames, "f0000.png"), "-resize", width + "x" + height + "!", "-quality", "86", out + "-first.webp"]);
  rmSync(frames, { recursive: true, force: true });
}
const size = (p) => (existsSync(p) ? Math.round(Number(execFileSync("stat", ["-f", "%z", p]).toString()) / 1024) + " KB" : "-");
console.log(basename(out) + ": " + (n + 1) + " frames, " + duration + " s" + (framesOnly ? " (frames kept in " + frames + ")" : ", webm " + size(out + ".webm") + ", mp4 " + size(out + ".mp4") + ", webp " + size(out + ".webp")));
