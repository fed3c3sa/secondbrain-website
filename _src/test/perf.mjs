// Phone performance probe: iPhone-sized viewport at 3x, a scripted scroll through the page,
// then a pause. Reports the canvas pixel ratio, frames drawn and their JS cost, frames drawn
// while nothing moves, long tasks (Chromium) and errors.
//   node test/perf.mjs [webkit|chromium] [cpu throttle, Chromium only, e.g. 4]
import { chromium, webkit } from "playwright";
import { readFileSync, existsSync } from "node:fs";
import { resolve, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
// Chromium draws on the GPU (Metal on a Mac); elsewhere on its software renderer, far slower.
const gpu = process.platform === "darwin" ? ["--use-angle=metal", "--enable-gpu"] : ["--enable-unsafe-swiftshader"];
const here = dirname(fileURLToPath(import.meta.url));
const site = resolve(here, "..", "..");
const [engineName = "webkit", throttle = "1"] = process.argv.slice(2);
const engine = engineName === "chromium" ? chromium : webkit;
const types = { ".html": "text/html", ".js": "text/javascript", ".webp": "image/webp", ".png": "image/png", ".mp4": "video/mp4", ".webm": "video/webm", ".svg": "image/svg+xml", ".css": "text/css" };
const browser = await engine.launch(engineName === "chromium" ? { args: [...gpu, "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"] } : {});
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: engineName === "chromium", hasTouch: true });
await ctx.route("**/*", async (route) => {
  const url = new URL(route.request().url());
  if (url.hostname !== "site.test") return route.abort();
  let p = decodeURIComponent(url.pathname);
  if (p.endsWith("/")) p += "index.html";
  const f = p === "/assets/3d/stage.js" && process.env.STAGE ? process.env.STAGE : resolve(site, "." + p);
  if (!existsSync(f)) return route.fulfill({ status: 404, body: "" });
  return route.fulfill({ status: 200, body: readFileSync(f), headers: { "content-type": types[extname(f)] || "application/octet-stream" } });
});
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
if (engineName === "chromium" && Number(throttle) > 1) {
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(throttle) });
}
await page.goto("http://site.test/", { waitUntil: "load" });
await page.waitForFunction(() => !!window.__stage3d, null, { timeout: 15000 });
// A visitor reads the top of the page for a moment: the stage compiles its shaders then (warm).
await page.waitForFunction(() => window.__stage3d.warmedUp, null, { timeout: 8000 }).catch(() => {});
await page.evaluate(() => {
  const s = window.__stage3d;
  const st = (window.__perf = { renders: 0, frames: 0, cost: [], long: [] });
  const render = s.renderer.render.bind(s.renderer);
  s.renderer.render = (a, b) => { st.renders++; return render(a, b); };
  const frame = s.frame.bind(s);
  s.frame = (ts) => { const t0 = performance.now(); frame(ts); st.frames++; st.cost.push(performance.now() - t0); };
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) st.long.push(Math.round(e.duration)); }).observe({ type: "longtask", buffered: false }); } catch {}
});
const info = await page.evaluate(() => {
  const s = window.__stage3d;
  const gl = s.renderer.getContext();
  return { pixelRatio: s.renderer.getPixelRatio(), canvas: [s.canvas.width, s.canvas.height], css: [s.cw, s.ch], antialias: gl.getContextAttributes().antialias, msaaSamples: gl.getParameter(gl.SAMPLES) };
});
// A scroll through the gallery and the four examples: 3 px per ms, in animation frames.
const snap = () => page.evaluate(() => { const p = window.__perf; const c = p.cost.slice().sort((a, b) => a - b); const r = { frames: p.frames, renders: p.renders, medianMs: c.length ? +c[Math.floor(c.length / 2)].toFixed(2) : 0, p95Ms: c.length ? +c[Math.floor(c.length * 0.95)].toFixed(2) : 0, maxMs: c.length ? +c[c.length - 1].toFixed(2) : 0, long: p.long.slice() }; p.frames = 0; p.renders = 0; p.cost = []; p.long = []; return r; });
await snap();
const target = await page.evaluate(() => document.getElementById("howto").getBoundingClientRect().bottom + scrollY - innerHeight);
await page.evaluate((target) => new Promise((done) => {
  const y0 = scrollY; const t0 = performance.now(); const dur = Math.abs(target - y0) / 3;
  const step = (now) => { const k = Math.min(1, (now - t0) / dur); window.scrollTo({ top: y0 + (target - y0) * k, behavior: "instant" }); if (k < 1) requestAnimationFrame(step); else done(); };
  requestAnimationFrame(step);
}), target);
const scroll = await snap();
// Rest: the recordings in view play (a pair one after the other, up to 13 s); then nothing
// should be drawn at all.
await page.waitForTimeout(16000);
const settle = await snap();
await page.waitForTimeout(4000);
const idle = await snap();
const pos = await page.evaluate(() => ({ gaveUp: !!window.__stage3d.dead, pixelRatioEnd: window.__stage3d.dead ? null : window.__stage3d.renderer.getPixelRatio(), y: scrollY, live: document.querySelectorAll("[data-3d-live]").length, playing: window.__stage3d.devices.filter((d) => d.video && !d.video.paused).length, uploadsLeft: window.__stage3d.uploads.length }));
console.log(JSON.stringify({ engine: engineName, throttle: Number(throttle), info, scroll, settle, idle, pos, errors }, null, 1));
await browser.close();
