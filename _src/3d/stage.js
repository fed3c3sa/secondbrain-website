/*
 * SecondBrain site, the 3D layer. One transparent canvas over the page (under the top
 * bar) draws a 3D device on every element marked data-3d: phones for the app screens, a
 * laptop for Claude, tiles for the other pictures. Each device follows its element, turns
 * as it travels through the viewport (and towards the pointer on a computer), and a
 * phone's screen plays a short recording of the app (assets/3d/screens/) once it has been
 * in view for a moment, then holds the last frame.
 *
 * Phones: the canvas sits in a layer as tall as the page, so the browser scrolls it with
 * the content (nothing trails the finger); each frame re-centres it on the viewport. It
 * draws only while something moves (no idle floating on touch screens), at the screen's
 * own pixel ratio up to 3x, and never steps down to a grainy one; screens are decoded off
 * the main thread and sent to the GPU one per frame.
 *
 * The flat pictures stay in the page. One fades out only once its device is drawn
 * (data-3d-live on the element and on its [data-3d-host]); they all come back if WebGL
 * is lost. Reduced motion: still screens, a fixed pose, nothing floats.
 *
 * Slot attributes
 *   data-3d="phone|laptop|tile"
 *   data-src="…/name"        phone: name-first.webp (the first frame) until it plays, then name.webm or
 *                            name.mp4 once, then name.webp (its last frame)
 *   data-after               plays only once the slot before it (same language) has finished
 *   data-still="…"           a still picture instead of a recording (laptop, tile, phone)
 *   data-pose="left|right|flow"   pairs face each other; flow turns towards the middle of data-clip
 *   data-clip="selector"     the scrolling ancestor that clips the device
 *   data-card="….webp" data-card-rect="x y w h" data-card-at="s"   a pop-out card (screen px, 393 x 852)
 *   data-edge="#rrggbb"      tile sides
 * Units in the models: cm.
 */
import {
  AdditiveBlending,
  AmbientLight,
  BoxGeometry,
  BufferAttribute,
  CanvasTexture,
  Color,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  PMREMGenerator,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
  Texture,
  VideoTexture,
  WebGLRenderer,
} from "three";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";

const root = document.documentElement;
const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
// A phone or tablet: no idle floating, no pointer tilt, sharper and lighter drawing.
const touch = window.matchMedia("(pointer: coarse)").matches;
const idleMotion = !reduced && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
const FOV = 30; // over the viewport's height (the canvas is taller, see Stage.resize)
const CAM_Z = 10;
const MARGIN = 0.15; // canvas drawn above and below the viewport, a share of its height
const SCREEN_PX = { w: 393, h: 852 };

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const damp = (cur, target, lambda, dt) => target + (cur - target) * Math.exp(-lambda * dt);
const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const isDark = () => root.getAttribute("data-theme") === "dark";

/* ---------- geometry kit ---------- */

function roundedRect(w, h, r, path) {
  const x = -w / 2;
  const y = -h / 2;
  const rr = Math.min(r, w / 2, h / 2);
  path.moveTo(x + rr, y);
  path.lineTo(x + w - rr, y);
  path.absarc(x + w - rr, y + rr, rr, -Math.PI / 2, 0, false);
  path.lineTo(x + w, y + h - rr);
  path.absarc(x + w - rr, y + h - rr, rr, 0, Math.PI / 2, false);
  path.lineTo(x + rr, y + h);
  path.absarc(x + rr, y + h - rr, rr, Math.PI / 2, Math.PI, false);
  path.lineTo(x, y + rr);
  path.absarc(x + rr, y + rr, rr, Math.PI, Math.PI * 1.5, false);
  return path;
}

/** A flat rounded panel whose UVs span its own width and height (screens, prints). */
function panel(w, h, r) {
  const g = new ShapeGeometry(roundedRect(w, h, r, new Shape()), 20);
  const pos = g.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (pos.getX(i) + w / 2) / w;
    uv[i * 2 + 1] = (pos.getY(i) + h / 2) / h;
  }
  g.setAttribute("uv", new BufferAttribute(uv, 2));
  return g;
}

/** A solid slab with rounded corners and softly bevelled edges, centred, smooth-shaded. */
function slab(w, h, depth, r, bevel) {
  const shape = roundedRect(w - bevel * 2, h - bevel * 2, Math.max(0.001, r - bevel), new Shape());
  const g = new ExtrudeGeometry(shape, {
    depth: Math.max(0.001, depth - bevel * 2),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 5,
    curveSegments: 20,
  });
  g.center();
  return toCreasedNormals(g, Math.PI / 3);
}

let shadowTex = null;
/** A soft round shadow: ink at the centre fading to nothing. */
function shadowTexture() {
  if (shadowTex) return shadowTex;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(0,0,0,0.6)");
  grad.addColorStop(0.45, "rgba(0,0,0,0.24)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  shadowTex = new CanvasTexture(c);
  return shadowTex;
}

let cardShadowTex = null;
/** A blurred rounded rectangle, for the shadow a card casts on the screen. */
function cardShadowTexture() {
  if (cardShadowTex) return cardShadowTex;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const g = c.getContext("2d");
  // Draw the box off the canvas and let only its blurred shadow land on it.
  g.shadowColor = "rgba(0,0,0,1)";
  g.shadowBlur = 22;
  g.shadowOffsetX = 1000;
  g.fillStyle = "#000";
  g.beginPath();
  g.roundRect ? g.roundRect(28 - 1000, 28, 200, 72, 18) : g.rect(28 - 1000, 28, 200, 72);
  g.fill();
  cardShadowTex = new CanvasTexture(c);
  return cardShadowTex;
}

/* ---------- textures ---------- */

let maxAniso = 4;

/** A picture as a texture, decoded off the main thread first (no stall when it is uploaded). */
function loadTexture(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      const done = () => {
        const t = new Texture(img);
        t.colorSpace = SRGBColorSpace;
        t.anisotropy = maxAniso;
        t.needsUpdate = true;
        resolve(t);
      };
      if (img.decode) img.decode().then(done, done);
      else done();
    };
    img.onerror = reject;
    img.src = url;
  });
}

const videoExt = (() => {
  try {
    const v = document.createElement("video");
    if (v.canPlayType('video/mp4; codecs="avc1.640028"')) return ".mp4";
    if (v.canPlayType('video/webm; codecs="vp9"')) return ".webm";
  } catch {}
  return ".mp4";
})();

/* ---------- shared materials ---------- */

const MAT = {};
let redraw = () => {}; // the stage's wake(), once there is a stage
function materials() {
  if (MAT.ready) return MAT;
  MAT.ready = true;
  MAT.metal = new MeshPhysicalMaterial({ metalness: 0.55, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.2 });
  MAT.metalBack = new MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.6, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  MAT.button = new MeshStandardMaterial({ metalness: 0.55, roughness: 0.3 });
  MAT.glass = new MeshPhysicalMaterial({ color: "#050505", roughness: 0.12, clearcoat: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  MAT.black = new MeshBasicMaterial({ color: "#000000", polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  // A clear coat over the screens: black, added on top, so only the reflections show.
  MAT.sheen = new MeshStandardMaterial({ color: "#000000", roughness: 0.07, metalness: 0, transparent: true, depthWrite: false, blending: AdditiveBlending, envMapIntensity: 0.55, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  MAT.lap = new MeshPhysicalMaterial({ metalness: 0.45, roughness: 0.34, clearcoat: 0.3, clearcoatRoughness: 0.3 });
  MAT.pad = new MeshPhysicalMaterial({ metalness: 0.3, roughness: 0.25, clearcoat: 0.5, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  MAT.bezel = new MeshPhysicalMaterial({ color: "#060606", roughness: 0.14, clearcoat: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  MAT.keys = new MeshStandardMaterial({ roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  MAT.card = new MeshStandardMaterial({ color: "#f3f3f3", roughness: 0.5 });
  MAT.shadow = new MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, color: "#000000" });
  loadTexture("/assets/3d/keyboard.webp").then((t) => {
    MAT.keys.map = t;
    MAT.keys.needsUpdate = true;
    redraw();
  }, () => {});
  theme();
  return MAT;
}

function theme() {
  if (!MAT.ready) return;
  const dark = isDark();
  MAT.metal.color.set(dark ? "#4a4a4e" : "#d9d7d2");
  MAT.metalBack.color.set(dark ? "#38383b" : "#e4e2dd");
  MAT.button.color.set(dark ? "#4a4a4e" : "#d9d7d2");
  MAT.lap.color.set(dark ? "#3d3e41" : "#d7d8db");
  MAT.pad.color.set(dark ? "#2f3033" : "#cfd0d3");
  MAT.keys.color.set(dark ? "#9a9a9a" : "#ffffff");
  MAT.shadow.opacity = dark ? 0.85 : 0.3;
}

/* ---------- models ---------- */

const PH = { w: 7.15, h: 14.7, d: 0.82, r: 1.08, bevel: 0.13, gw: 6.89, gh: 14.44, gr: 0.95, sw: 6.47, sh: (6.47 * SCREEN_PX.h) / SCREEN_PX.w, sr: 0.88 };
const PH_FRONT = PH.d / 2;
let phoneGeo = null;

function buildPhone(screenMat) {
  const m = materials();
  phoneGeo ||= {
    body: slab(PH.w, PH.h, PH.d, PH.r, PH.bevel),
    glass: panel(PH.gw, PH.gh, PH.gr),
    screen: panel(PH.sw, PH.sh, PH.sr),
    island: panel(1.9, 0.56, 0.28),
    sheen: panel(PH.gw, PH.gh, PH.gr),
    back: panel(PH.gw, PH.gh, PH.gr),
    lens: new BoxGeometry(0.1, 1, 0.3),
  };
  const g = new Group();
  g.add(new Mesh(phoneGeo.body, m.metal));
  const glass = new Mesh(phoneGeo.glass, m.glass);
  glass.position.z = PH_FRONT + 0.01;
  const screen = new Mesh(phoneGeo.screen, screenMat);
  screen.position.z = PH_FRONT + 0.025;
  const island = new Mesh(phoneGeo.island, m.black);
  island.position.set(0, PH.sh / 2 - 0.52, PH_FRONT + 0.04);
  const sheen = new Mesh(phoneGeo.sheen, m.sheen);
  sheen.position.z = PH_FRONT + 0.06;
  const back = new Mesh(phoneGeo.back, m.metalBack);
  back.position.z = -PH_FRONT - 0.01;
  back.rotation.y = Math.PI;
  g.add(glass, screen, island, sheen, back);
  for (const [x, y, h] of [
    [-3.6, 3.6, 1.15],
    [-3.6, 2.2, 1.15],
    [3.6, 2.9, 1.9],
  ]) {
    const b = new Mesh(phoneGeo.lens, m.button);
    b.position.set(x, y, 0);
    b.scale.y = h;
    g.add(b);
  }
  return g;
}

const LP = { w: 30.4, baseD: 21.4, lidH: 20.1, sw: 28.9, sh: 28.9 / (1200 / 738) };
let laptopGeo = null;

function buildLaptop(screenMat) {
  const m = materials();
  laptopGeo ||= {
    base: slab(LP.w, LP.baseD, 1.05, 1.1, 0.2),
    lid: slab(LP.w, LP.lidH, 0.48, 1.1, 0.12),
    bezel: panel(LP.w - 0.28, LP.lidH - 0.28, 0.96),
    screen: panel(LP.sw, LP.sh, 0.3),
    pad: panel(12.6, 7.6, 0.7),
    well: panel(27.4, 11.4, 0.5),
  };
  const top = 0.525;
  const g = new Group();
  const base = new Mesh(laptopGeo.base, m.lap);
  base.rotation.x = -Math.PI / 2;
  const well = new Mesh(laptopGeo.well, m.keys);
  well.rotation.x = -Math.PI / 2;
  well.position.set(0, top + 0.03, -3.9);
  const pad = new Mesh(laptopGeo.pad, m.pad);
  pad.rotation.x = -Math.PI / 2;
  pad.position.set(0, top + 0.02, 6.1);
  // The lid hinges on the back edge; its rotation opens it (0 = upright).
  const hinge = new Group();
  hinge.position.set(0, top - 0.1, -10.5);
  const lid = new Mesh(laptopGeo.lid, m.lap);
  lid.position.set(0, LP.lidH / 2, 0);
  const bezel = new Mesh(laptopGeo.bezel, m.bezel);
  bezel.position.set(0, LP.lidH / 2, 0.25);
  const screen = new Mesh(laptopGeo.screen, screenMat);
  screen.position.set(0, LP.lidH / 2 + 0.25, 0.27);
  const sheen = new Mesh(laptopGeo.bezel, m.sheen);
  sheen.position.set(0, LP.lidH / 2, 0.3);
  hinge.add(lid, bezel, screen, sheen);
  g.add(base, well, pad, hinge);
  g.userData.hinge = hinge;
  return g;
}

function buildTile(faceMat, w, h, edge) {
  const m = materials();
  const r = Math.min(w, h) * 0.06;
  const d = Math.max(0.45, w * 0.05);
  const edgeMat = new MeshPhysicalMaterial({ color: new Color(edge).multiplyScalar(0.94), roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.2 });
  const g = new Group();
  g.add(new Mesh(slab(w, h, d, r, Math.min(0.12, d / 3)), edgeMat));
  const rim = Math.min(0.12, d / 3) + 0.06;
  const face = new Mesh(panel(w - rim * 2, h - rim * 2, Math.max(0.05, r - rim)), faceMat);
  face.position.z = d / 2 + 0.005;
  const sheen = new Mesh(panel(w - rim * 2, h - rim * 2, Math.max(0.05, r - rim)), m.sheen);
  sheen.position.z = d / 2 + 0.02;
  g.add(face, sheen);
  g.userData.edgeMat = edgeMat;
  return g;
}

/* ---------- devices ---------- */

const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

class Device {
  constructor(stage, el) {
    this.stage = stage;
    this.el = el;
    this.kind = el.dataset["3d"];
    this.pose = el.dataset.pose || "";
    this.host = el.closest("[data-3d-host]");
    this.clipSel = el.dataset.clip || "";
    this.near = false;
    this.ready = false; // the screen has something to show
    this.live = false; // drawn, the flat picture hidden
    this.played = false;
    this.done = false; // the recording ended (or there is none)
    this.failed = false;
    this.built = false;
    this.released = false; // its screen handed back while far away
    this.gen = 0; // bumped on release: a load that lands after it is dropped
    this.awaySince = 0;
    this.dwell = 0; // seconds in full view, so a fast scroll past does not use the recording up
    this.phase = Math.random() * Math.PI * 2;
    this.rot = { x: 0, y: 0, z: 0 };
    this.appear = 0;
    this.lid = this.kind === "laptop" && !reduced ? 1.45 : -0.2;
  }

  build() {
    if (this.built) return;
    this.built = true;
    this.screenMat = new MeshBasicMaterial({ color: "#000000", toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.place = new Group();
    this.place.visible = false;
    this.body = new Group();
    this.shadow = new Mesh(new PlaneGeometry(1, 1), materials().shadow);
    this.shadow.renderOrder = -1;
    this.place.add(this.shadow, this.body);
    if (this.kind === "phone") {
      this.model = buildPhone(this.screenMat);
      this.size = { w: PH.w, h: PH.h };
      this.shadow.position.set(0, -PH.h / 2 - 0.15, -2.2);
      this.shadow.scale.set(PH.w * 1.25, 1.5, 1);
      this.buildCard();
    } else if (this.kind === "laptop") {
      this.model = buildLaptop(this.screenMat);
      this.model.position.y = -9.6;
      this.size = { w: 31, h: 27 };
      this.shadow.position.set(0, -10.4, -7);
      this.shadow.scale.set(34, 3.6, 1);
    } else {
      const img = this.el.tagName === "IMG" ? this.el : this.el.querySelector("img");
      const iw = img ? Number(img.getAttribute("width")) || img.naturalWidth : 0;
      const ih = img ? Number(img.getAttribute("height")) || img.naturalHeight : 0;
      const aspect = iw && ih ? iw / ih : 1.4;
      const w = 12;
      const h = w / aspect;
      this.model = buildTile(this.screenMat, w, h, this.el.dataset.edge || "#e9e9ec");
      this.size = { w, h };
      this.shadow.position.set(0, -h / 2 - 0.4, -2.5);
      this.shadow.scale.set(w * 1.15, 1.8, 1);
    }
    this.body.add(this.model);
    this.stage.scene.add(this.place);
    this.loadScreen();
  }

  buildCard() {
    const src = this.el.dataset.card;
    const rect = (this.el.dataset.cardRect || "").split(/[\s,]+/).map(Number);
    if (!src || rect.length !== 4 || rect.some((v) => !isFinite(v))) return;
    const k = PH.sw / SCREEN_PX.w; // cm per screen px
    const [x, y, w, h] = rect;
    const cw = w * k;
    const ch = h * k;
    const r = Math.min(cw, ch) * 0.16;
    const card = new Group();
    card.position.set((x + w / 2 - SCREEN_PX.w / 2) * k, -(y + h / 2 - SCREEN_PX.h / 2) * k, PH_FRONT + 0.03);
    const edge = new Mesh(slab(cw, ch, 0.08, r, 0.02), materials().card);
    edge.position.z = -0.045;
    const faceMat = new MeshBasicMaterial({ transparent: true, toneMapped: false, color: "#ffffff" });
    const face = new Mesh(panel(cw, ch, r), faceMat);
    face.position.z = 0;
    const shadowMat = new MeshBasicMaterial({ map: cardShadowTexture(), transparent: true, depthWrite: false, color: "#000000", opacity: 0, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    const shadow = new Mesh(new PlaneGeometry(cw * 1.28, ch * 1.75), shadowMat);
    shadow.position.set(card.position.x, card.position.y - 0.12, PH_FRONT + 0.032);
    card.add(edge, face);
    card.visible = false;
    this.model.add(card, shadow);
    this.card = { group: card, shadow, shadowMat, faceMat, at: Number(this.el.dataset.cardAt || 0), lift: 0, ready: false, z: PH_FRONT + 0.03 };
    loadTexture(src).then((t) => {
      faceMat.map = t;
      faceMat.needsUpdate = true;
      this.card.ready = true;
      this.stage.wake();
    }, () => {});
  }

  /**
   * A recording starts from a still of its first frame and loads its video only when it is
   * about to play: browsers draw nothing from a video that has not played yet, and iOS does
   * not even load it. Reduced motion, or no recording: the still of the last frame.
   */
  async loadScreen() {
    const src = this.el.dataset.src;
    this.lastUrl = this.el.dataset.still || (src ? src + ".webp" : "");
    this.animated = !!src && !reduced;
    if (!this.animated) this.done = true;
    const gen = this.gen;
    const fresh = (t) => {
      if (gen === this.gen && !this.disposed) return true;
      t.dispose();
      return false;
    };
    if (!this.done) {
      try {
        const t = await loadTexture(src + "-first.webp");
        if (fresh(t)) this.setMap(t);
        return;
      } catch {
        // No first frame: start from the last one, the recording still plays.
      }
    }
    try {
      const t = await loadTexture(this.lastUrl);
      if (!fresh(t)) return;
      this.setMap(t);
      if (!this.done) this.fromLast = true;
    } catch {
      if (gen === this.gen) this.failed = true;
    }
  }

  setMap(t) {
    const prev = this.screenMat.map;
    this.screenMat.map = t;
    this.screenMat.color.set(isDark() && this.kind === "phone" ? "#ececec" : "#ffffff");
    this.screenMat.needsUpdate = true;
    if (prev && prev !== t) prev.dispose();
    // The first picture waits for its turn to go to the GPU (one per frame); later ones swap in.
    if (this.ready) this.stage.wake();
    else this.stage.queue(this);
  }

  /** The recording ended, failed or cannot play: hold its last frame as a picture. */
  async toStill() {
    if (this.done) return;
    this.done = true;
    this.doneAt = performance.now();
    this.played = true;
    const v = this.video;
    this.video = null;
    const gen = this.gen;
    try {
      const t = await loadTexture(this.lastUrl);
      if (gen !== this.gen || this.disposed) t.dispose();
      else {
        this.stage.renderer.initTexture(t);
        this.setMap(t);
      }
    } catch {
      if (gen === this.gen && !this.ready) this.failed = true;
    }
    if (v) {
      v.pause();
      v.removeAttribute("src");
      v.load();
    }
  }

  play() {
    if (this.played || this.done || !this.animated) return;
    this.played = true;
    const v = document.createElement("video");
    v.muted = true;
    v.defaultMuted = true;
    v.playsInline = true;
    v.setAttribute("playsinline", "");
    v.setAttribute("muted", "");
    v.preload = "auto";
    v.crossOrigin = "anonymous";
    v.disablePictureInPicture = true;
    this.video = v;
    const t = new VideoTexture(v);
    t.colorSpace = SRGBColorSpace;
    // Mipmapped: a phone drawn small on a phone screen stays clean instead of shimmering.
    t.minFilter = LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = maxAniso;
    let swapped = false;
    // Swap the still for the video on its first decoded frame, not before.
    const swap = () => {
      if (swapped || this.done || this.disposed) return;
      swapped = true;
      t.needsUpdate = true;
      this.setMap(t);
    };
    if ("requestVideoFrameCallback" in v) v.requestVideoFrameCallback(swap);
    v.addEventListener("playing", () => setTimeout(swap, 60), { once: true });
    v.addEventListener("ended", () => this.toStill(), { once: true });
    v.addEventListener("error", () => this.toStill(), { once: true });
    v.src = this.el.dataset.src + videoExt;
    this.run(v);
  }

  /**
   * Plays (or resumes) the recording. A play() cut short because the device was hidden is not
   * a failure; one that never advances (some power-saving modes accept it and stall) is.
   */
  run(v) {
    const p = v.play();
    if (p && p.catch) {
      p.catch(() => {
        if (!this.held && this.video === v) this.toStill();
      });
    }
    const t0 = v.currentTime;
    setTimeout(() => {
      if (!this.done && !this.held && this.video === v && v.currentTime - t0 < 0.05) this.toStill();
    }, 5000);
  }

  /**
   * Far away for a while: hand the screen back (a phone texture is about 6 MB of GPU memory,
   * and a long page holds twenty of them). A recording cut short counts as played.
   */
  release() {
    if (!this.built || this.released) return;
    this.released = true;
    this.gen++;
    const v = this.video;
    if (v) {
      this.video = null;
      v.pause();
      v.removeAttribute("src");
      v.load();
    }
    // A recording cut short by scrolling away counts as played; one held while its language
    // or its page was away starts again from its first frame.
    if (this.held) this.played = false;
    else if (this.played) this.done = true;
    this.held = false;
    const map = this.screenMat.map;
    this.screenMat.map = null;
    this.screenMat.needsUpdate = true;
    if (map) map.dispose();
    this.ready = false;
    this.place.visible = false;
    this.setLive(false);
  }

  restore() {
    if (!this.released) return;
    this.released = false;
    this.awaySince = 0;
    this.dwell = 0;
    this.loadScreen();
  }

  /** Gone from the page (the other language, another page of the site): its recording waits. */
  hide() {
    this.setLive(false);
    if (this.video && !this.video.paused && !this.video.ended) {
      this.video.pause();
      this.held = true;
    }
  }

  setLive(on) {
    if (this.live === on) return;
    this.live = on;
    for (const el of [this.el, this.host]) {
      if (!el) continue;
      if (on) el.setAttribute("data-3d-live", "");
      else if (el === this.el || !this.stage.devices.some((d) => d !== this && d.live && d.host === el)) el.removeAttribute("data-3d-live");
    }
  }

  /**
   * Reads the slot: "on" to draw it this frame, "off" when it is outside the canvas, "wait"
   * while its section has not been revealed, "gone" when it is not laid out at all (the
   * other language, another page of the site).
   */
  measure(vw, top0, ch, left0, pageTop) {
    const el = this.el;
    if (!this.near || !this.built || !el.isConnected) return "off";
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return "gone";
    // Where it sits on the page, drawn or not: check() compares against it while at rest.
    this.seenAt = [r.left - left0, r.top - pageTop, r.width, r.height];
    if (r.bottom < top0 || r.top > top0 + ch || r.right < -vw * 0.2 || r.left > vw * 1.2) return "off";
    // A section still waiting for its reveal keeps its device back too.
    if (el.closest(".anim:not(.in)")) return "wait";
    this.rect = r;
    this.clipEl = this.clipSel ? el.closest(this.clipSel) : null;
    this.clipRect = this.clipEl ? this.clipEl.getBoundingClientRect() : null;
    if (this.clipRect && (r.right < this.clipRect.left - 40 || r.left > this.clipRect.right + 40)) return "off";
    return "on";
  }

  /** Places and poses the device (canvas: top0 and left0 in viewport px, cw x ch); sets this.moving. */
  update(dt, t, vh, u, top0, left0, cw, ch) {
    const r = this.rect;
    // If the slot moved on the page without a scroll (a reveal transition, a layout shift),
    // keep drawing until it rests.
    const at = this.seenAt;
    const shifted = !this.drawnAt || at.some((v, i) => Math.abs(v - this.drawnAt[i]) > 0.25);
    this.drawnAt = at;
    // Back from another language or page: its recording goes on.
    if (this.held) {
      this.held = false;
      if (this.video) this.run(this.video);
    }
    const p = clamp01((vh - r.top) / (vh + r.height));
    const g = this.place;
    const lift = this.kind === "laptop" ? r.height * 0.09 : 0;
    g.position.set((r.left - left0 + r.width / 2 - cw / 2) * u, -(r.top - top0 + r.height / 2 - lift - ch / 2) * u, 0);
    const fit =
      this.kind === "phone"
        ? Math.min((r.height * 0.97) / this.size.h, (r.width * 1.02) / this.size.w)
        : this.kind === "laptop"
          ? Math.min((r.width * 0.9) / this.size.w, (r.height * 1.04) / this.size.h)
          : Math.min((r.width * 0.92) / this.size.w, (r.height * 0.92) / this.size.h);
    this.appear = reduced ? 1 : damp(this.appear, 1, 5, dt);
    g.scale.setScalar(fit * u * (0.9 + 0.1 * this.appear));

    // Poses: frontal (readable) when the slot sits mid-screen, turned on the way in and out.
    const k = 0.5 - p; // +0.5 entering at the bottom, -0.5 leaving at the top
    const side = this.pose === "left" ? 1 : this.pose === "right" ? -1 : 0;
    let ty = 0;
    let tx = 0;
    let tz = 0;
    let lidTarget = this.lid;
    if (this.kind === "phone") {
      if (this.pose === "flow" && this.clipRect) {
        const c = this.clipRect.left + this.clipRect.width / 2;
        const off = (r.left + r.width / 2 - c) / Math.max(1, this.clipRect.width / 2);
        ty = reduced ? clamp(-off * 0.28, -0.34, 0.34) : clamp(-off * 0.4, -0.48, 0.48) + k * 0.22;
        tx = reduced ? 0.04 : 0.06 + k * 0.28;
        tz = reduced ? 0 : -off * 0.03;
      } else {
        ty = reduced ? side * 0.2 : side * 0.18 + k * 0.85;
        tx = reduced ? 0.05 : 0.05 + k * 0.3;
        tz = reduced ? side * -0.02 : side * -0.03 + k * 0.06;
      }
    } else if (this.kind === "laptop") {
      ty = reduced ? -0.18 : -0.12 + k * 0.55;
      tx = reduced ? 0.34 : 0.3 + k * 0.22;
      const open = reduced ? 1 : smooth(0.06, 0.36, p);
      const hinge = this.model.userData.hinge;
      lidTarget = 1.45 + (-0.2 - 1.45) * open;
      this.lid = damp(this.lid, lidTarget, 6, dt);
      hinge.rotation.x = this.lid;
      // The screen lights up as the lid comes up.
      const on = clamp01((1.45 - this.lid) / 1.2);
      this.screenMat.color.setScalar(this.ready ? 0.04 + 0.96 * on * on : 0);
    } else {
      ty = reduced ? -0.2 : -0.2 + k * 0.55;
      tx = reduced ? 0.08 : 0.08 + k * 0.26;
    }
    // With a mouse: a tilt towards the pointer and a slow float, which fade out a while after
    // the last move or scroll. On touch screens the device rests once the page stops, so
    // nothing is drawn while nothing moves.
    const idle = this.stage.motion;
    ty += pointer.x * 0.1 * idle;
    tx += pointer.y * 0.06 * idle;
    // Reduced motion: the pose is taken at once, never eased into.
    const lam = this.appear < 0.98 ? 3 : 5;
    const ease = (cur, target) => (reduced ? target : damp(cur, target, lam, dt));
    this.rot.y = ease(this.rot.y, ty);
    this.rot.x = ease(this.rot.x, tx);
    this.rot.z = ease(this.rot.z, tz);
    const wob = idle * Math.sin(t * 0.6 + this.phase) * 0.018;
    this.body.rotation.set(this.rot.x, this.rot.y + wob, this.rot.z);
    this.body.position.y = idle * Math.sin(t * 0.9 + this.phase) * (this.kind === "laptop" ? 0.25 : 0.16);
    const settling = Math.abs(this.rot.y - ty) + Math.abs(this.rot.x - tx) + Math.abs(this.rot.z - tz) > 3e-4 || this.appear < 0.999 || Math.abs(this.lid - lidTarget) > 3e-4;

    // The recording plays once the phone has been well in view (and centred enough in a
    // carousel) for a moment.
    if (this.animated && !this.played && !this.done && this.ready) {
      const top = Math.max(r.top, 60);
      const shown = (Math.min(r.bottom, vh) - top) / r.height;
      let inClip = true;
      if (this.clipRect) {
        const cx = r.left + r.width / 2;
        inClip = cx > this.clipRect.left + r.width * 0.25 && cx < this.clipRect.right - r.width * 0.25;
      }
      this.dwell = shown > 0.6 && inClip ? this.dwell + dt : 0;
      // A second phone of a pair waits for the first to finish (a beat after it), but not for ever.
      const lead = this.lead;
      const leadDone = !lead || lead.failed || lead.released || !lead.animated || (lead.done && performance.now() - (lead.doneAt || 0) > 300);
      if (this.dwell > 0.35 && (leadDone || this.dwell > 9)) this.play();
    }
    const playing = !!this.video && !this.video.paused && !this.video.ended;
    const waiting = this.animated && !this.played && !this.done && this.dwell > 0;
    let lifting = false;

    // The pop-out card lifts off the screen once the element under it is in place.
    if (this.card) {
      const c = this.card;
      const time = this.video && !this.done ? this.video.currentTime : -1;
      const up = reduced || this.done || this.fromLast || (this.played && this.video && time >= c.at);
      const want = c.ready && this.ready && up ? 1 : 0;
      c.lift = reduced ? want : damp(c.lift, want, 4.2, dt);
      lifting = Math.abs(c.lift - want) > 1e-3;
      const e = c.lift;
      c.group.visible = e > 0.01;
      const pop = e < 1 ? 1 - Math.pow(1 - e, 3) : 1;
      c.group.position.z = c.z + 0.85 * pop;
      c.group.scale.setScalar(0.82 + 0.18 * pop + 0.04 * Math.sin(Math.PI * clamp01(e)));
      c.shadowMat.opacity = 0.32 * pop;
    }
    this.moving = idle > 1e-3 || shifted || settling || playing || waiting || lifting;
  }
}

/* ---------- the stage ---------- */

class Stage {
  constructor(slots) {
    // A layer as tall as the page holds the canvas: the browser scrolls it with the content,
    // and each frame moves the canvas to cover the viewport (plus a margin) again.
    const wrap = document.createElement("div");
    wrap.className = "stage3d";
    wrap.setAttribute("aria-hidden", "true");
    Object.assign(wrap.style, { position: "absolute", left: "0", top: "0", width: "100%", height: "0", overflow: "hidden", pointerEvents: "none", zIndex: "3" });
    // The large viewport's height: steady while a phone's toolbars slide in and out.
    const probe = document.createElement("div");
    Object.assign(probe.style, { position: "absolute", left: "0", top: "0", width: "1px", height: CSS.supports("height", "100lvh") ? "100lvh" : "100vh", visibility: "hidden" });
    const canvas = document.createElement("canvas");
    canvas.setAttribute("role", "presentation");
    Object.assign(canvas.style, { position: "absolute", left: "0", top: "0", width: "100%", display: "block", willChange: "transform" });
    wrap.append(probe, canvas);
    document.body.appendChild(wrap);
    this.wrap = wrap;
    this.probe = probe;
    this.canvas = canvas;
    const sharp = touch && (window.devicePixelRatio || 1) >= 2;
    // Sharp phone screens draw at their own pixel ratio without multisampling (lighter, and the
    // edges are finer than a pixel anyway); computers multisample at up to 2x.
    // No software WebGL (a blocklisted GPU, a virtual machine): it would only stutter, so
    // the context is refused and the flat pictures stay.
    const renderer = new WebGLRenderer({ canvas, antialias: !sharp, alpha: true, powerPreference: "high-performance", failIfMajorPerformanceCaveat: true });
    renderer.toneMapping = NeutralToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setClearColor(0x000000, 0);
    renderer.autoClear = false;
    maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    this.renderer = renderer;

    this.scene = new Scene();
    this.camera = new PerspectiveCamera(FOV, 1, 2, 40);
    this.camera.position.set(0, 0, CAM_Z);
    this.scene.add(new AmbientLight(0xffffff, 0.55));
    const key = new DirectionalLight(0xffffff, 1.5);
    key.position.set(4, 6, 8);
    const fill = new DirectionalLight(0xffffff, 0.35);
    fill.position.set(-6, -2, 4);
    this.scene.add(key, fill);
    this.scene.environment = this.studio();

    redraw = () => this.wake();
    this.devices = slots.map((el) => new Device(this, el));
    const langOf = (el) => (el.closest(".lang-en") ? "en" : el.closest(".lang-it") ? "it" : "");
    this.devices.forEach((d, i) => {
      if (!d.el.hasAttribute("data-after")) return;
      for (let j = i - 1; j >= 0; j--) {
        if (langOf(this.devices[j].el) === langOf(d.el)) {
          d.lead = this.devices[j];
          break;
        }
      }
    });
    const native = window.devicePixelRatio || 1;
    this.dpr = Math.min(native, touch ? 3 : 2);
    // A slow device may step down, but a phone never below 2x, and a 3x one only to 2.4x:
    // lower, without antialiasing, the edges turn grainy.
    this.floor = Math.min(this.dpr, touch ? Math.max(2, this.dpr * 0.8) : 1);
    this.frames = [];
    this.slow = 0; // slow stretches in a row at the lowest pixel ratio (see watch)
    this.uploads = [];
    this.running = false;
    this.last = 0;
    this.lastTop = null;
    this.scrollAt = 0;
    this.inputAt = performance.now(); // last pointer move or scroll
    this.motion = idleMotion ? 1 : 0; // the idle float and tilt, 0 to 1
    this.cy = null;
    this.wrapH = 0;
    this.clock0 = performance.now();
    this.ro = new ResizeObserver(() => this.fitWrap());
    this.ro.observe(document.body);
    this.fitWrap();
    this.resize();

    this.io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          for (const d of this.watched.get(e.target) || []) d.near = e.isIntersecting;
        }
        this.wake();
      },
      { rootMargin: "60% 25% 60% 25%" },
    );
    this.watched = new Map();
    for (const d of this.devices) {
      const target = (d.clipSel && d.el.closest(d.clipSel)) || d.el;
      if (!this.watched.has(target)) this.watched.set(target, []);
      this.watched.get(target).push(d);
    }
    for (const target of this.watched.keys()) this.io.observe(target);

    const wake = () => this.wake();
    this.onScroll = () => {
      this.scrollAt = this.inputAt = performance.now();
      this.wake();
    };
    this.onResize = () => {
      this.resize();
      this.wake();
    };
    // The page and the carousels (which scroll on their own): capture sees both.
    document.addEventListener("scroll", this.onScroll, { passive: true, capture: true });
    addEventListener("resize", this.onResize);
    this.onPointer = (e) => {
      pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.ty = (e.clientY / window.innerHeight) * 2 - 1;
      this.inputAt = performance.now();
      this.wake();
    };
    if (idleMotion) addEventListener("pointermove", this.onPointer, { passive: true });
    this.themeMo = new MutationObserver(() => {
      theme();
      for (const d of this.devices) if (d.ready && d.kind === "phone") d.screenMat.color.set(isDark() ? "#ececec" : "#ffffff");
      this.wake();
    });
    this.themeMo.observe(root, { attributes: true, attributeFilter: ["data-theme", "lang"] });
    this.onVisible = wake;
    document.addEventListener("visibilitychange", this.onVisible);
    // A section revealed (.anim gets .in) or a page of the site switched (.page.active).
    this.mo = new MutationObserver(wake);
    const watched = new Set();
    for (const d of this.devices) for (const sel of [".anim", ".page"]) watched.add(d.el.closest(sel));
    for (const el of watched) if (el) this.mo.observe(el, { attributes: true, attributeFilter: ["class"] });
    this.sweeper = setInterval(() => this.sweep(), 2500);
    this.checker = setInterval(() => this.check(), 1000);
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      this.teardown();
    });
    const later = window.requestIdleCallback || ((fn) => setTimeout(fn, 400));
    later(() => this.warm(), { timeout: 2000 });
    this.wake();
  }

  /**
   * Compiles the shaders of every kind of device on the page while the page rests, so the
   * first one to scroll into view does not hold up a frame (a phone can spend a tenth of a
   * second on them). Kept, never disposed: that would throw the compiled programs away.
   */
  warm() {
    if (this.dead || this.warmed) return;
    const kinds = new Set(this.devices.map((d) => d.kind));
    const pic = new Texture();
    const rec = new VideoTexture(document.createElement("video")); // decoded in the shader: a program of its own
    rec.colorSpace = SRGBColorSpace;
    const flat = (map, o) => new MeshBasicMaterial({ map, toneMapped: false, ...o });
    const m = materials();
    const plane = new PlaneGeometry(1, 1);
    const g = new Group();
    // Every device has a shadow; a phone has its screen, its recording and the card it lifts.
    g.add(new Mesh(plane, m.shadow));
    if (kinds.has("phone")) g.add(buildPhone(flat(pic)), new Mesh(plane, flat(rec)), new Mesh(plane, flat(pic, { transparent: true })), new Mesh(plane, m.card));
    if (kinds.has("laptop")) g.add(buildLaptop(flat(pic)), new Mesh(plane, new MeshStandardMaterial({ map: pic })));
    if ([...kinds].some((k) => k !== "phone" && k !== "laptop")) g.add(buildTile(flat(pic), 12, 8, "#e9e9ec"));
    g.scale.setScalar(0.05);
    try {
      this.renderer.compile(g, this.camera, this.scene);
      this.warmed = g; // drawn once by the next frame, see frame()
      this.wake();
    } catch {}
  }

  /** The layer is exactly as tall as the page: taller would make the page scroll further. */
  fitWrap() {
    const b = document.body;
    const cs = getComputedStyle(b);
    const own = cs.position !== "static";
    const h = Math.round(b.offsetHeight + (own ? 0 : (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0)));
    if (h === this.wrapH) return;
    this.wrapH = h;
    this.wrap.style.height = h + "px";
    this.wake();
  }

  /** A small studio of light panels for clean reflections (no HDR file to download). */
  studio() {
    const s = new Scene();
    const geo = new PlaneGeometry(1, 1);
    const add = (intensity, pos, rot, scale) => {
      const m = new Mesh(geo, new MeshBasicMaterial({ color: new Color(1, 1, 1).multiplyScalar(intensity), side: DoubleSide, toneMapped: false }));
      m.position.set(...pos);
      m.rotation.set(...rot);
      m.scale.set(scale[0], scale[1], 1);
      s.add(m);
    };
    add(3.2, [0, 6, 2], [Math.PI / 2, 0, 0], [10, 4]);
    add(2.4, [-6, 1, 1], [0, Math.PI / 2, 0], [9, 1.2]);
    add(2.4, [6, 1, 1], [0, -Math.PI / 2, 0], [9, 1.2]);
    add(0.9, [0, -4, 6], [-Math.PI / 4, 0, 0], [10, 3]);
    add(1.1, [0, 0, -8], [0, 0, 0], [14, 6]);
    const pm = new PMREMGenerator(this.renderer);
    const env = pm.fromScene(s, 0.02).texture;
    pm.dispose();
    return env;
  }

  resize() {
    const cw = this.wrap.clientWidth || document.documentElement.clientWidth;
    const vh = Math.round(this.probe.getBoundingClientRect().height) || window.innerHeight;
    const margin = Math.round(vh * MARGIN);
    const ch = vh + margin * 2;
    // Within a pixel budget: 7.5 million on phones and tablets (a 12.9-inch iPad keeps 2x with
    // the margins), 9 on computers.
    const budget = touch ? 7.5e6 : 9e6;
    const pr = Math.max(1, Math.min(this.dpr, Math.sqrt(budget / Math.max(1, cw * ch))));
    if (cw === this.cw && ch === this.ch && pr === this.pr) return;
    this.cw = cw;
    this.ch = ch;
    this.vhBase = vh;
    this.margin = margin;
    this.pr = pr;
    this.canvas.style.height = ch + "px";
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(cw, ch, false);
    // FOV covers the viewport's height; the canvas is taller, so its own angle is wider.
    this.camera.fov = (2 * Math.atan((Math.tan(((FOV / 2) * Math.PI) / 180) * ch) / vh) * 180) / Math.PI;
    this.camera.aspect = cw / ch;
    this.camera.updateProjectionMatrix();
    this.cy = null;
  }

  /** A device's first picture: sent to the GPU in a frame of its own (see frame). */
  queue(d) {
    if (!this.uploads.includes(d)) this.uploads.push(d);
    this.wake();
  }

  wake() {
    if (this.running || this.dead) return;
    this.running = true;
    this.resumed = true;
    this.last = performance.now();
    requestAnimationFrame((ts) => this.frame(ts));
  }

  frame(ts) {
    if (this.dead) return;
    try {
      const dt = Math.min(0.1, Math.max(0.001, (ts - this.last) / 1000));
      this.last = ts;
      if (!this.resumed) this.watch(dt);
      if (this.dead) return;
      this.resumed = false;
      const t = (ts - this.clock0) / 1000;
      let moving = ts - this.scrollAt < 150;
      if (idleMotion) {
        pointer.x = damp(pointer.x, pointer.tx, 4, dt);
        pointer.y = damp(pointer.y, pointer.ty, 4, dt);
        // Twelve seconds without a move or a scroll: the float eases out and the loop can rest.
        this.motion = damp(this.motion, ts - this.inputAt < 12000 ? 1 : 0, 1.5, dt);
        if (this.motion < 1e-3) this.motion = 0;
      }
      const vw = this.cw;
      const vh = window.innerHeight;
      // Re-anchor the canvas: margin px above the viewport, inside the layer, on whole device pixels.
      const wr = this.wrap.getBoundingClientRect();
      const px = window.devicePixelRatio || 1;
      const y = clamp(Math.round((-wr.top - this.margin) * px) / px, 0, Math.max(0, this.wrapH - this.ch));
      if (y !== this.cy) {
        this.cy = y;
        this.canvas.style.transform = "translate3d(0," + y + "px,0)";
      }
      const top0 = wr.top + y;
      const left0 = wr.left;
      if (wr.top !== this.lastTop) {
        this.lastTop = wr.top;
        moving = true;
      }
      const u = (2 * CAM_Z * Math.tan(((FOV / 2) * Math.PI) / 180)) / this.vhBase;
      // One new screen to the GPU per frame, so several arriving together don't stall a frame.
      const up = this.uploads.shift();
      if (up && !up.disposed && !up.released && up.screenMat.map) {
        this.renderer.initTexture(up.screenMat.map);
        up.ready = true;
      }
      if (this.uploads.length) moving = true;
      const passes = new Map();
      let any = false;
      for (const d of this.devices) {
        if (d.near) {
          // Built (or given its screen back) once it is laid out: the other language never loads.
          if ((!d.built || d.released) && d.el.getClientRects().length) {
            if (d.built) d.restore();
            else d.build();
          }
        }
        const state = d.measure(vw, top0, this.ch, left0, wr.top);
        if (!d.built) continue;
        d.place.visible = false;
        if (state === "gone") d.hide();
        if (state !== "on" || !d.ready || d.failed) continue;
        d.update(dt, t, vh, u, top0, left0, this.cw, this.ch);
        if (d.moving) moving = true;
        any = true;
        d.setLive(true);
        const key = d.clipEl || null;
        if (!passes.has(key)) passes.set(key, []);
        passes.get(key).push(d);
      }
      const r = this.renderer;
      // Once, after warm(): every shader drawn into a single pixel, which the clear below wipes.
      // Setting a shader up on its first draw takes many calls into the GPU process, so this
      // is paid now, at rest, and not by the first device to scroll into view.
      if (this.warmed && !this.warmedUp) {
        this.warmedUp = true;
        for (const d of this.devices) if (d.built) d.place.visible = false;
        this.scene.add(this.warmed);
        try {
          r.setScissorTest(true);
          r.setScissor(0, 0, 1, 1);
          r.render(this.scene, this.camera);
        } catch {}
        this.scene.remove(this.warmed);
      }
      r.setScissorTest(false);
      r.clear();
      for (const [clip, list] of passes) {
        for (const d of this.devices) if (d.built) d.place.visible = false;
        for (const d of list) d.place.visible = true;
        if (clip) {
          const c = list[0].clipRect;
          r.setScissorTest(true);
          r.setScissor(c.left - left0, this.ch - (c.bottom - top0), c.width, c.height);
        } else r.setScissorTest(false);
        r.render(this.scene, this.camera);
      }
      // Draw only while something moves. A scroll, a resize, a new picture, a section revealed
      // or a page switched wakes it again (see the constructor), and check() catches the rest.
      if (document.hidden || (!any && !this.uploads.length) || !moving) {
        this.running = false;
        return;
      }
      requestAnimationFrame((n) => this.frame(n));
    } catch (err) {
      console.error(err);
      this.teardown();
    }
  }

  /** While it rests: wakes up if a drawn slot has moved on the page without any event saying so. */
  check() {
    if (this.running || this.dead || document.hidden) return;
    const wr = this.wrap.getBoundingClientRect();
    for (const d of this.devices) {
      if (!d.live || !d.seenAt) continue;
      const r = d.el.getBoundingClientRect();
      const now = [r.left - wr.left, r.top - wr.top, r.width, r.height];
      if (now.some((v, i) => Math.abs(v - d.seenAt[i]) > 0.25)) {
        this.wake();
        return;
      }
    }
  }

  /** Hands back the screens of devices that have been far away or hidden for six seconds. */
  sweep() {
    if (this.dead) return;
    const now = performance.now();
    for (const d of this.devices) {
      if (!d.built || d.released) continue;
      const away = !d.near || !d.el.isConnected || !d.el.getClientRects().length;
      if (!away) d.awaySince = 0;
      else if (!d.awaySince) d.awaySince = now;
      else if (now - d.awaySince > 6000) d.release();
    }
  }

  /**
   * Steps the pixel ratio down when the GPU truly struggles (a median frame over 45 ms in 60
   * frames drawn without pause). Still that slow at the lowest step, twice in a row, it hands
   * the page its flat pictures back. A phone capped at 30 fps (Low Power Mode) is fine as it is.
   */
  watch(dt) {
    if (document.hidden) return;
    this.frames.push(dt);
    if (this.frames.length < 60) return;
    const sorted = this.frames.slice().sort((a, b) => a - b);
    this.frames.length = 0;
    const slow = sorted[30] > 1 / 22;
    if (!slow) this.slow = 0;
    else if (this.dpr > this.floor) {
      this.dpr = Math.max(this.floor, this.dpr * 0.8);
      this.resize();
    } else if (++this.slow >= 2) {
      // Still under 22 fps at its lowest sharp size: the flat pictures beat a stuttering page.
      this.teardown();
    }
  }

  teardown() {
    if (this.dead) return;
    this.dead = true;
    this.io.disconnect();
    this.ro.disconnect();
    this.mo.disconnect();
    this.themeMo.disconnect();
    clearInterval(this.sweeper);
    clearInterval(this.checker);
    for (const d of this.devices) {
      d.disposed = true;
      d.setLive(false);
      if (d.video) {
        d.video.pause();
        d.video.removeAttribute("src");
        d.video.load();
        d.video = null;
      }
    }
    document.querySelectorAll("[data-3d-live]").forEach((el) => el.removeAttribute("data-3d-live"));
    document.removeEventListener("scroll", this.onScroll, { capture: true });
    removeEventListener("resize", this.onResize);
    removeEventListener("pointermove", this.onPointer);
    document.removeEventListener("visibilitychange", this.onVisible);
    this.wrap.remove();
    try {
      this.renderer.dispose();
    } catch {}
  }
}

function start() {
  const slots = Array.from(document.querySelectorAll("[data-3d]"));
  if (!slots.length || window.__stage3d) return;
  try {
    const probe = document.createElement("canvas");
    if (!probe.getContext("webgl2", { failIfMajorPerformanceCaveat: true })) return;
  } catch {
    return;
  }
  try {
    window.__stage3d = new Stage(slots);
  } catch (err) {
    console.error(err);
    document.querySelectorAll("[data-3d-live]").forEach((el) => el.removeAttribute("data-3d-live"));
  }
}

start();
