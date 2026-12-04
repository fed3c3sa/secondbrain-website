// Rest check: at each place on a page the 3D layer must come to rest (draw nothing at all)
// once its recordings have played, its canvas must cover the viewport, and the page must be
// no taller and no wider because of it.
//   node test/rest.mjs [webkit|chromium] [path] [WxH@dpr, t for touch: 390x844@3t]
//   REDUCED=1 runs it with reduced motion.
import { chromium, webkit } from "playwright";
import { readFileSync, existsSync } from "node:fs";
import { resolve, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
// Chromium draws on the GPU (Metal on a Mac); elsewhere on its software renderer, far slower.
const gpu = process.platform === "darwin" ? ["--use-angle=metal", "--enable-gpu"] : ["--enable-unsafe-swiftshader"];

const here = dirname(fileURLToPath(import.meta.url));
const site = resolve(here, "..", "..");
const [engineName = "webkit", path = "/", size = "390x844@3t"] = process.argv.slice(2);
const dev = /^(\d+)x(\d+)(?:@([\d.]+))?(t)?$/.exec(size);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".png": "image/png", ".svg": "image/svg+xml", ".mp4": "video/mp4", ".webm": "video/webm", ".json": "application/json", ".woff2": "font/woff2" };
const engine = engineName === "chromium" ? chromium : webkit;
const browser = await engine.launch(engineName === "chromium" ? { args: [...gpu, "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"] } : {});
const ctx = await browser.newContext({ viewport: { width: +dev[1], height: +dev[2] }, deviceScaleFactor: +(dev[3] || 1), isMobile: !!dev[4] && engineName === "chromium", hasTouch: !!dev[4], reducedMotion: process.env.REDUCED ? "reduce" : "no-preference" });
await ctx.route("**/*", async (route) => {
  const url = new URL(route.request().url());
  if (url.hostname !== "site.test") return route.abort();
  let p = decodeURIComponent(url.pathname);
  if (p.endsWith("/")) p += "index.html";
  const f = resolve(site, "." + p);
  if (!existsSync(f)) return route.fulfill({ status: 404, body: "" });
  return route.fulfill({ status: 200, body: readFileSync(f), headers: { "content-type": types[extname(f)] || "application/octet-stream" } });
});
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
await page.goto("http://site.test" + path, { waitUntil: "load" });
await page.waitForFunction(() => !!window.__stage3d, null, { timeout: 15000 });
await page.evaluate(() => {
  const s = window.__stage3d;
  window.__frames = 0;
  const frame = s.frame.bind(s);
  s.frame = (ts) => { window.__frames++; return frame(ts); };
});
// Places: the top, each section with devices (the home page) or each device (other pages), the bottom.
const spots = path === "/" ? ["top", "features", "features>", "howto:0", "howto:1", "howto:2", "howto:3", "install", "export", "bottom"] : ["top", ...(await page.evaluate(() => Array.from(document.querySelectorAll("[data-3d]")).filter((e) => e.getClientRects().length).map((_, i) => "slot:" + i))), "bottom"];
const out = [];
for (const spot of spots) {
  await page.evaluate((spot) => {
    const [name, n] = spot.split(":");
    if (name === "top") return window.scrollTo({ top: 0, behavior: "instant" });
    if (name === "bottom") return window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
    if (name === "features>") {
      // The gallery swiped two cards on (a carousel scrolls on its own).
      const shots = document.querySelector("#features .shots");
      const card = shots.querySelector(".shot");
      return shots.scrollBy({ left: card.getBoundingClientRect().width * 2 + 16, behavior: "instant" });
    }
    let el;
    if (name === "slot") el = Array.from(document.querySelectorAll("[data-3d]")).filter((e) => e.getClientRects().length)[+n];
    else if (n !== undefined) el = document.querySelectorAll("#" + name + " .uc")[+n];
    else el = document.getElementById(name);
    el = (n === undefined && el.querySelector(".shots-wrap, .install-grid, .splits")) || el;
    const r = el.getBoundingClientRect();
    window.scrollTo({ top: scrollY + r.top + r.height / 2 - innerHeight / 2, behavior: "instant" });
  }, spot);
  // Rested: not drawing for 800 ms in a row (recordings in view play first, up to about 15 s).
  const t0 = Date.now();
  let calm = 0;
  while (Date.now() - t0 < 25000) {
    await page.waitForTimeout(200);
    const running = await page.evaluate(() => window.__stage3d.running);
    calm = running ? 0 : calm + 200;
    if (calm >= 800 && Date.now() - t0 > 1500) break;
  }
  const settleMs = Date.now() - t0;
  const f0 = await page.evaluate(() => window.__frames);
  await page.waitForTimeout(3500);
  const st = await page.evaluate(() => {
    const s = window.__stage3d;
    const c = s.canvas.getBoundingClientRect();
    return { frames: window.__frames, live: document.querySelectorAll("[data-3d-live]").length, covers: c.top <= 0.5 && c.bottom >= innerHeight - 0.5, canvas: [Math.round(c.top), Math.round(c.bottom)], vh: innerHeight, y: Math.round(scrollY) };
  });
  out.push({ spot, settleMs, idleFrames: st.frames - f0, live: st.live, covers: st.covers, canvas: st.canvas, vh: st.vh, y: st.y });
}
const dims = await page.evaluate(() => {
  const w = document.querySelector(".stage3d");
  if (!w) return null; // the stage gave up (see Stage.watch): the flat pictures are back
  const de = document.documentElement;
  const withH = de.scrollHeight;
  const withW = de.scrollWidth;
  w.style.display = "none";
  const noH = de.scrollHeight;
  const noW = de.scrollWidth;
  w.style.display = "";
  return { taller: withH - noH, wider: withW - noW, overflowX: withW - de.clientWidth };
});
const stage = await page.evaluate(() => ({ gaveUp: !!window.__stage3d.dead, pixelRatio: window.__stage3d.dead ? null : window.__stage3d.renderer.getPixelRatio() }));
console.log(JSON.stringify({ engine: engineName, path, size, spots: out, dims, stage, errors }));
await browser.close();
