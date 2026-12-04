import { chromium, webkit } from "playwright";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { resolve, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
// Chromium draws on the GPU (Metal on a Mac); elsewhere on its software renderer, far slower.
const gpu = process.platform === "darwin" ? ["--use-angle=metal", "--enable-gpu"] : ["--enable-unsafe-swiftshader"];
// node test/shoot-path.mjs <out.png> <path> <css selector to centre> [desktop|mobile] [light|dark] [wait ms] [reduce]
const here = dirname(fileURLToPath(import.meta.url));
const site = resolve(here, "..", "..");
const [out, path, sel, device = "desktop", themeName = "light", wait = "4000", motion = ""] = process.argv.slice(2);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".png": "image/png", ".svg": "image/svg+xml", ".mp4": "video/mp4", ".webm": "video/webm", ".json": "application/json" };
const engine = process.env.BROWSER === "webkit" ? webkit : chromium;
const launchArgs = process.env.BROWSER === "webkit" ? {} : { args: [...gpu, "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"] };
const browser = await engine.launch(launchArgs);
const ctx = await browser.newContext({
  ...(device === "mobile" ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }),
  reducedMotion: motion === "reduce" ? "reduce" : "no-preference",
});
await ctx.addInitScript((t) => { try { localStorage.setItem("sb-theme", t); } catch (e) {} }, themeName);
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
const logs = [];
page.on("pageerror", (e) => logs.push("pageerror: " + e));
page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) logs.push(m.text()); });
await page.goto("http://site.test" + path, { waitUntil: "load" });
await page.waitForTimeout(1500);
await page.evaluate((sel) => { const el = document.querySelector(sel); const r = el.getBoundingClientRect(); window.scrollBy(0, r.top + r.height / 2 - innerHeight / 2); }, sel);
await page.waitForTimeout(Number(wait));
mkdirSync(dirname(out), { recursive: true });
await page.screenshot({ path: out });
console.log(JSON.stringify({ live: await page.evaluate(() => document.querySelectorAll("[data-3d-live]").length), stage: await page.evaluate(() => !!window.__stage3d), logs }));
await browser.close();
