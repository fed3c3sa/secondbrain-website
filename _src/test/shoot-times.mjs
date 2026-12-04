// Screenshots of one slot at several times after it is scrolled into view, to check that
// the recording starts, plays and ends on its last frame (and that its card lifts).
//   node test/shoot-times.mjs <out prefix> <path> <css selector> <ms> [<ms> ...]
//   CLIP=x,y,w,h picks the part of the 1440x900 viewport to keep (default: around the slot);
//   BROWSER=webkit runs Safari's engine.
import { chromium, webkit } from "playwright";
import { readFileSync, existsSync } from "node:fs";
import { resolve, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
// Chromium draws on the GPU (Metal on a Mac); elsewhere on its software renderer, far slower.
const gpu = process.platform === "darwin" ? ["--use-angle=metal", "--enable-gpu"] : ["--enable-unsafe-swiftshader"];
const here = dirname(fileURLToPath(import.meta.url));
const site = resolve(here, "..", "..");
const [outPrefix, path, sel, ...times] = process.argv.slice(2);
const types = { ".html": "text/html", ".js": "text/javascript", ".webp": "image/webp", ".png": "image/png", ".mp4": "video/mp4", ".webm": "video/webm", ".svg": "image/svg+xml" };
const engine = process.env.BROWSER === "webkit" ? webkit : chromium;
const launchArgs = process.env.BROWSER === "webkit" ? {} : { args: [...gpu, "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"] };
const browser = await engine.launch(launchArgs);
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const served = [];
await ctx.route("**/*", async (route) => {
  const url = new URL(route.request().url());
  if (url.hostname !== "site.test") return route.abort();
  let p = decodeURIComponent(url.pathname);
  if (p.endsWith("/")) p += "index.html";
  const f = resolve(site, "." + p);
  if (!existsSync(f)) return route.fulfill({ status: 404, body: "" });
  if (p.includes("/3d/screens/")) served.push(p);
  return route.fulfill({ status: 200, body: readFileSync(f), headers: { "content-type": types[extname(f)] || "application/octet-stream" } });
});
const page = await ctx.newPage();
const logs = [];
page.on("pageerror", (e) => logs.push(String(e)));
await page.goto("http://site.test" + path, { waitUntil: "load" });
await page.waitForTimeout(1500);
await page.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); window.scrollBy({ top: r.top + r.height / 2 - innerHeight / 2, behavior: "instant" }); }, sel);
// Without CLIP: the slot and a margin around it.
const auto = await page.evaluate((sel) => {
  const el = document.querySelector(sel);
  const r = el.getBoundingClientRect();
  const x = Math.max(0, r.left - r.width * 0.25);
  const y = Math.max(0, r.top - r.height * 0.12);
  return { clip: [x, y, Math.min(innerWidth - x, r.width * 1.5), Math.min(innerHeight - y, r.height * 1.24)].map(Math.round), name: (el.dataset.src || "").split("/").pop() };
}, sel);
let last = 0;
for (const t of times.map(Number)) {
  await page.waitForTimeout(t - last);
  last = t;
  const [cx, cy, cw, ch] = process.env.CLIP ? process.env.CLIP.split(",").map(Number) : auto.clip;
  await page.screenshot({ path: outPrefix + "-" + t + ".png", clip: { x: cx, y: cy, width: cw, height: ch } });
}
console.log(JSON.stringify({ served: [...new Set(served)].filter((p) => auto.name && p.includes(auto.name)), logs }));
await browser.close();
