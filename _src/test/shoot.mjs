// Local check of the 3D stage: serves the repo through request routing (no server) and
// takes screenshots of the sections with devices.
//   node test/shoot.mjs <out dir> [desktop|mobile|WxH@dpr[t]] [light|dark] [en|it] [sections…]
//   sections: features, howto, howto:N (one example), install, export
import { chromium, webkit } from "playwright";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { resolve, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
// Chromium draws on the GPU (Metal on a Mac); elsewhere on its software renderer, far slower.
const gpu = process.platform === "darwin" ? ["--use-angle=metal", "--enable-gpu"] : ["--enable-unsafe-swiftshader"];

const here = dirname(fileURLToPath(import.meta.url));
const site = resolve(here, "..", "..");
const [outDir, device = "desktop", themeName = "light", lang = "en", ...sections] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".png": "image/png", ".svg": "image/svg+xml", ".mp4": "video/mp4", ".webm": "video/webm", ".json": "application/json", ".woff2": "font/woff2", ".xml": "application/xml", ".txt": "text/plain" };

const engine = process.env.BROWSER === "webkit" ? webkit : chromium;
const launchArgs = process.env.BROWSER === "webkit" ? {} : { args: [...gpu, "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"] };
const browser = await engine.launch(launchArgs);
// device: desktop, mobile, or WxH[@dpr][t] (t: a touch screen), e.g. 320x568@2t or 1920x1080@1
const custom = /^(\d+)x(\d+)(?:@([\d.]+))?(t)?$/.exec(device);
const ctx = await browser.newContext(
  custom
    ? { viewport: { width: +custom[1], height: +custom[2] }, deviceScaleFactor: +(custom[3] || 1), isMobile: !!custom[4] && process.env.BROWSER !== "webkit", hasTouch: !!custom[4] }
    : device === "mobile"
      ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }
      : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
);
await ctx.addInitScript(([t, l]) => {
  try { localStorage.setItem("sb-theme", t); localStorage.setItem("sb-lang", l); } catch (e) {}
}, [themeName, lang]);
const misses = new Set();
await ctx.route("**/*", async (route) => {
  const url = new URL(route.request().url());
  if (url.hostname !== "site.test") return route.abort();
  let p = decodeURIComponent(url.pathname);
  if (p.endsWith("/")) p += "index.html";
  const f = resolve(site, "." + p);
  if (!existsSync(f)) {
    misses.add(p);
    return route.fulfill({ status: 404, body: "not found" });
  }
  return route.fulfill({ status: 200, body: readFileSync(f), headers: { "content-type": types[extname(f)] || "application/octet-stream" } });
});
const page = await ctx.newPage();
const logs = [];
page.on("console", (m) => { if (["error", "warning"].includes(m.type())) logs.push(m.type() + ": " + m.text()); });
page.on("pageerror", (e) => logs.push("pageerror: " + e));
await page.goto("http://site.test/", { waitUntil: "load" });
await page.waitForTimeout(2500);
const info = await page.evaluate(() => ({ stage: !!window.__stage3d, webgl2: !!document.createElement("canvas").getContext("webgl2"), slots: document.querySelectorAll("[data-3d]").length }));
const shots = [];
const want = sections.length ? sections : ["features", "howto", "install", "export"];
for (const id of want) {
  const [sec, step] = id.split(":");
  await page.evaluate(([sec, step]) => {
    const el = step ? document.querySelectorAll("#" + sec + " .uc, #" + sec + " .install-grid")[Number(step)] : document.getElementById(sec);
    const target = el.querySelector(".shots-wrap, .howto, .install-grid, .splits") || el;
    const r = (step ? el : target).getBoundingClientRect();
    window.scrollBy(0, r.top + r.height / 2 - window.innerHeight / 2);
  }, [sec, step]);
  await page.waitForTimeout(1600);
  for (let k = 0; k < 2; k++) {
    await page.waitForTimeout(k ? 2600 : 0);
    const name = device + "-" + themeName + "-" + lang + "-" + id.replace(":", "-") + "-" + k + ".png";
    await page.screenshot({ path: resolve(outDir, name) });
    shots.push(name);
  }
}
const live = await page.evaluate(() => Array.from(document.querySelectorAll("[data-3d-live]")).length);
console.log(JSON.stringify({ info, live, shots, misses: [...misses].filter((m) => !m.includes("favicon")), logs: logs.slice(0, 20) }, null, 1));
await browser.close();
