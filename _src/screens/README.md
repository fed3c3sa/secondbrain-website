# App screens for the 3D phones

The site shows the app on 3D phones (assets/3d/stage.js). Each phone shows the first
frame of a short recording of one app screen, plays the recording once the phone has
been in view for a moment, then holds the last frame.
The screens are rebuilt here as HTML, one file per screen, and recorded frame by
frame with `screens/record.mjs` into `assets/3d/screens/`.

## The page contract

- One self-contained HTML file per screen, 393 x 852 CSS px: the whole iPhone
  display, edge to edge, light theme. No device frame, no Dynamic Island and no
  rounded corners: the 3D phone adds its own island (keep x 138-255, y 11-48 clear
  except for the status bar background) and rounds the corners with a 55 px radius
  (keep content at least 16 px from the corners).
- `?lang=en` or `?lang=it` picks the language. App strings come from the app's own
  locale files (`~/Desktop/work/secondbrain/lib/i18n/locales/{en,it}/`).
- `window.SCREEN = { duration: 6 }` (seconds, 5 to 7). t = 0 is the first frame: the
  phone shows it as a still until the recording plays, so it must be a complete,
  believable app screen (the real starting state of the flow), never blank and never
  fading in. The last 0.8 s holds still on the final state. The final state is also the still image
  (reduced motion, Low Power Mode) and what stays on the phone after it played, so it
  must read as a complete, finished screen.
- Motion: CSS @keyframes declared in the stylesheet from load (sequence them with
  animation-delay, use `animation-fill-mode: both`) or Web Animations created at load.
  The recorder pauses every `document.getAnimations()` and sets
  `currentTime = t * 1000` for each frame. No CSS transitions, no classes toggled
  later to start new animations.
- State driven from JS (text streaming in, counters, waveforms, canvas drawing) goes in
  `window.seek(t)`, a pure function of t: a seeded PRNG, never Math.random or Date.
- Opened normally (without `record=1`) the page loops its timeline with
  requestAnimationFrame so it can be previewed in a browser. With `record=1` nothing
  runs on its own.
- System font only (`-apple-system, system-ui`: SF Pro on the Mac that records), inline
  SVG icons, no network requests, no third-party logos.

## Recording

```sh
cd _src
npm install                    # once: esbuild, playwright, three
node screens/record.mjs screens/gallery/recording.html --lang en --out ../assets/3d/screens/recording-en
node screens/record.mjs screens/gallery/recording.html --lang it --out ../assets/3d/screens/recording-it
```

Output: `<out>.webm` (VP9), `<out>.mp4` (H.264, for Safari), `<out>-first.webp` (the
first frame) and `<out>.webp` (the last frame), all 720 x 1560. Aim for 350 KB or less per video. `--frames-only` keeps the PNG
frames in `_src/.frames/` instead of encoding them.

## Pop-out cards

Some gallery screens lift a card off the phone (`K.popCard` in the page).

```sh
cd _src
node screens/kit/cards.mjs     # every gallery page with a card, or name the ids
```

It saves `assets/3d/screens/card-<id>-<lang>.webp`, writes the card's rect and lift time
to `screens/cards.json`, and copies those numbers into `data-card-rect` and
`data-card-at` in `index.html` and the blog page. Run it again after re-recording a
screen with a card.

## Building the stage and checking it

```sh
cd _src
npm run build                  # 3d/stage.js -> ../assets/3d/stage.js (esbuild, minified)
node test/shoot.mjs /tmp/shots desktop light en features howto:0 install export
node test/shoot.mjs /tmp/shots 375x667@2t dark it features      # any size: WxH@dpr, t = touch
node test/shoot-path.mjs /tmp/blog.png /blog/voice-memos-to-notes/ '.shots' desktop light
node test/shoot-times.mjs /tmp/play / '.shot-3d.lang-en[data-src$="recording-en"]' 1000 4500 6800
node test/scenario.mjs /tmp/scen   # scroll away and back, language switch, page switch
node test/perf.mjs webkit          # phone at 3x: frame cost while scrolling, frames drawn at rest
node test/perf.mjs chromium 4      # the same with the CPU slowed 4x
node test/rest.mjs webkit / 390x844@3t   # every section comes to rest; no extra height or width
```

`BROWSER=webkit` runs the screenshot scripts in Safari's engine. They serve the repo at
`http://site.test/`; Chromium draws on the GPU through Metal on a Mac (its software
renderer elsewhere is too slow to judge frame times).

What phones must keep: nothing drawn at rest (`rest.mjs`: 0 idle frames at every
place), the screen's own pixel ratio up to 3x, and a scroll frame well under 16 ms
(`perf.mjs`). The stage steps its pixel ratio down on a slow device and, if that is
still too slow, gives the page its flat pictures back.
