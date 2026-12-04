// Renders the pop-out cards of the gallery screens, writes screens/cards.json and copies
// its numbers into the pages that show the cards (data-card-rect, data-card-at).
//
//   cd _src && node screens/kit/cards.mjs [--out ../assets/3d/screens] [id ...]
//
// For each id (default: every gallery page that calls KIT.popCard) and each language
// it opens screens/gallery/<id>.html?lang=<lang>&card=1, where the kit shows only the
// card (the element enlarged, final state, rounded, no shadow) on a transparent page,
// and saves <out>/card-<id>-<lang>.webp at 2x (RGBA, lossless). cards.json gets the
// card's rect in the 393 x 852 screen (x, y, w, h in CSS px) and "at", the second at
// which the element underneath reaches its final state and the card lifts out.
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const gallery = resolve(here, "..", "gallery");
const args = process.argv.slice(2);
const oi = args.indexOf("--out");
const out = resolve(oi >= 0 ? args[oi + 1] : resolve(here, "..", "..", "..", "assets", "3d", "screens"));
const named = args.filter((a, i) => !a.startsWith("--") && (i === 0 || args[i - 1] !== "--out"));
const ids = named.length ? named : readdirSync(gallery)
  .filter((f) => f.endsWith(".html") && readFileSync(resolve(gallery, f), "utf8").includes("K.popCard("))
  .map((f) => f.slice(0, -5)).sort();
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const json = {};
for (const id of ids) {
  for (const lang of ["en", "it"]) {
    const ctx = await browser.newContext({ viewport: { width: 600, height: 400 }, deviceScaleFactor: 2, locale: lang === "it" ? "it-IT" : "en-US" });
    const tab = await ctx.newPage();
    const errors = [];
    tab.on("pageerror", (e) => errors.push(String(e)));
    await tab.goto(pathToFileURL(resolve(gallery, id + ".html")).href + "?lang=" + lang + "&card=1");
    await tab.evaluate(async () => { await document.fonts.ready; });
    await tab.waitForTimeout(150);
    const card = await tab.evaluate(() => window.CARD);
    if (!card) throw new Error(id + ": the page set no window.CARD");
    if (errors.length) throw new Error(id + " (" + lang + "): " + errors.join("; "));
    const png = resolve(out, ".card-" + id + "-" + lang + ".png");
    await tab.screenshot({ path: png, clip: { x: 0, y: 0, width: card.w, height: card.h }, omitBackground: true });
    const webp = resolve(out, "card-" + id + "-" + lang + ".webp");
    execFileSync("cwebp", ["-quiet", "-lossless", "-exact", "-z", "9", png, "-o", webp]);
    rmSync(png);
    const rect = { x: card.x, y: card.y, w: card.w, h: card.h, at: card.at };
    if (json[id] && JSON.stringify(json[id]) !== JSON.stringify(rect)) throw new Error(id + ": the card differs between languages");
    json[id] = rect;
    console.log("card-" + id + "-" + lang + ".webp " + JSON.stringify(rect));
    await ctx.close();
  }
}
await browser.close();
const file = resolve(here, "..", "cards.json");
let all = {};
try {
  all = JSON.parse(readFileSync(file, "utf8"));
} catch (e) {
  // A missing file starts empty; an unreadable one stops here instead of losing the other cards.
  if (e.code !== "ENOENT") throw new Error("screens/cards.json: " + e.message);
}
Object.assign(all, json);

// The pages carry the same numbers: one source of truth, so they are rewritten from it.
// Every slot must read data-card="…card-<id>-<lang>.webp" data-card-rect="…" data-card-at="…"
// in that order, and every card must have a slot somewhere: anything else stops here.
const site = resolve(here, "..", "..", "..");
const used = new Set();
const pages = new Map(); // checked first, written only once every check has passed
for (const page of ["index.html", "blog/voice-memos-to-notes/index.html"]) {
  const path = resolve(site, page);
  const html = readFileSync(path, "utf8");
  let next = html;
  for (const [id, c] of Object.entries(all)) {
    const slots = (html.match(new RegExp('data-card="[^"]*card-' + id + '-(?:en|it)\\.webp"', "g")) || []).length;
    const re = new RegExp('(data-card="[^"]*card-' + id + '-(?:en|it)\\.webp") data-card-rect="[^"]*" data-card-at="[^"]*"', "g");
    let done = 0;
    next = next.replace(re, (_, card) => {
      done++;
      return card + ' data-card-rect="' + [c.x, c.y, c.w, c.h].join(" ") + '" data-card-at="' + c.at + '"';
    });
    if (done !== slots) throw new Error(page + ": " + (slots - done) + " slot(s) of card " + id + " lack data-card-rect and data-card-at right after data-card");
    if (done) used.add(id);
  }
  if (next !== html) pages.set(path, next);
}
const orphans = Object.keys(all).filter((id) => !used.has(id));
if (orphans.length) throw new Error("cards with no slot on any page: " + orphans.join(", "));
writeFileSync(file, JSON.stringify(all, null, 2) + "\n");
console.log("cards.json: " + Object.keys(all).join(", "));
for (const [path, next] of pages) {
  writeFileSync(path, next);
  console.log(path.slice(site.length + 1) + ": card numbers updated");
}
