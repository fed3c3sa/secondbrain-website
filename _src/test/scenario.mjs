import { chromium, webkit } from "playwright";
import { readFileSync, existsSync } from "node:fs";
import { resolve, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
// Chromium draws on the GPU (Metal on a Mac); elsewhere on its software renderer, far slower.
const gpu = process.platform === "darwin" ? ["--use-angle=metal", "--enable-gpu"] : ["--enable-unsafe-swiftshader"];
// node test/scenario.mjs <outdir>: scroll away and back, switch language, switch page
const here = dirname(fileURLToPath(import.meta.url));
const site = resolve(here, "..", "..");
const out = process.argv[2];
const types = { ".html": "text/html", ".js": "text/javascript", ".webp": "image/webp", ".png": "image/png", ".mp4": "video/mp4", ".webm": "video/webm", ".svg": "image/svg+xml", ".css": "text/css" };
const engine = process.env.BROWSER === "webkit" ? webkit : chromium;
const launchArgs = process.env.BROWSER === "webkit" ? {} : { args: [...gpu, "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"] };
const browser = await engine.launch(launchArgs);
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
const requested = [];
await ctx.route("**/*", async (route) => {
  const url = new URL(route.request().url());
  if (url.hostname !== "site.test") return route.abort();
  let p = decodeURIComponent(url.pathname);
  if (p.endsWith("/")) p += "index.html";
  const f = resolve(site, "." + p);
  if (p.startsWith("/assets/3d/screens/")) requested.push(p.slice(19));
  if (!existsSync(f)) return route.fulfill({ status: 404, body: "" });
  return route.fulfill({ status: 200, body: readFileSync(f), headers: { "content-type": types[extname(f)] || "application/octet-stream" } });
});
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
const state = () => page.evaluate(() => {
  const s = window.__stage3d;
  const ds = s ? s.devices : [];
  const tag = (d) => (d.el.dataset.src || d.el.dataset.still || "").split("/").pop();
  return {
    built: ds.filter((d) => d.built && !d.released).map(tag),
    released: ds.filter((d) => d.released).map(tag),
    live: ds.filter((d) => d.live).map(tag),
    domLive: document.querySelectorAll("[data-3d-live]").length,
    lang: document.documentElement.lang,
  };
});
const centre = (sel) => page.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); window.scrollBy(0, r.top + r.height / 2 - innerHeight / 2); }, sel);
const log = {};
await page.goto("http://site.test/", { waitUntil: "load" });
await page.waitForTimeout(1500);
await centre("#gallery-track");
await page.waitForTimeout(2500);
log.atGallery = await state();
// far away: the footer
await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
await page.waitForTimeout(9500);
log.atFooter = await state();
await centre("#gallery-track");
await page.waitForTimeout(2000);
log.backAtGallery = await state();
await page.screenshot({ path: out + "/back.png" });
// language switch at runtime
await page.evaluate(() => setLang("it"));
await page.waitForTimeout(2500);
log.afterIt = await state();
await page.screenshot({ path: out + "/it.png" });
// page switch: Privacy, then home again
await page.click('.nav-center a[data-route="privacy"]');
await page.waitForTimeout(1200);
log.privacy = await state();
await page.click('.nav-center a[data-route="home"]');
await page.waitForTimeout(800);
await centre("#gallery-track");
await page.waitForTimeout(2500);
log.homeAgain = await state();
await page.screenshot({ path: out + "/home.png" });
log.requested = [...new Set(requested)];
log.errors = errors;
console.log(JSON.stringify(log, null, 1));
await browser.close();
