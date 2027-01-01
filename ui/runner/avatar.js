// Draws the player's own runner from the recolourable layers in
// public/runner/parts/ (made by the art script parts.py, see services/avatar.js).
//
//   loadParts()                    start loading (safe to call often); resolves when ready
//   partsReady()                   true once the layers are loaded
//   characterStrip(a, look, stage, gear) canvas with the 6 run frames side by side, each
//                                  FRAME_W x FRAME_H like the old sprite sheets
//                                  (shadow + trail + runner), or null before loading
//   characterDetail(...)           the same runner, DETAIL times finer, wearing shoes in full detail;
//                                  null when the shoes have no picture of their own
//   itemSprite(a, look, stage, gear, tags)  one item of the gear on its own
//   characterThumb(a, opts)        data: URL of one still frame (whole body or head),
//                                  for the creator's option tiles; '' before loading
//   playerPortrait(data, completed) the profile picture: data: URL of the player's own head,
//                                  wearing what they wear now; '' without a character
//
// Results are cached by the character's settings, so calling these on every
// render is cheap. Nothing here touches saved data.

import {dressFor, layerPlan, tonesFor, materialColours, faceDots, glassesDots, INK} from '../../services/avatar.js';
import {dressGear, BAREFOOT} from '../../services/gear.js';
import {activeLook, bodyStage, normalizeRunner, trainingPoints} from '../../services/runner.js';
import {TAG, hatHides, paintHat, paintGlasses, kitPattern, reshapeShoes} from './gearArt.js';
import {collectionShoe, collectionHat, collectionGlasses, shoePixels} from './collectionArt.js';
import {paintHeld} from './holdArt.js';
import {DETAIL, isDetailed, loadShoePictures, shoePicture, footPose, drawShoe} from './shoeDetail.js';

const BASE = new URL('../../public/runner/parts/', import.meta.url).href;   // works from any page URL
export const FRAME_W = 140;   // same cell as the old sheets (trail room + runner)
export const FRAME_H = 96;
export const PAD = 44;        // trail room on the left
export const CELL = 96;       // the runner's own cell
const FRAMES = 6;

let manifest = null;
let loading = null;
const layers = new Map();     // layer name -> {px: Uint8ClampedArray, width, box}
const listeners = new Set();

/** Load parts.json and every layer image once. Resolves to true when ready, false on failure. */
export function loadParts() {
  if (loading) return loading;
  loading = (async () => {
    try {
      const res = await fetch(BASE + 'parts.json');
      if (!res.ok) throw new Error('parts.json ' + res.status);
      const m = await res.json();
      await Promise.all(Object.entries(m.layers).map(async ([name, box]) => {
        const img = await loadImage(BASE + name + '.png');
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const g = c.getContext('2d', {willReadFrequently: true});
        g.drawImage(img, 0, 0);
        layers.set(name, {px: g.getImageData(0, 0, c.width, c.height).data, width: c.width, box});
      }));
      await loadShoePictures(loadImage, new URL('../../', import.meta.url));
      manifest = m;
      for (const fn of listeners) fn();
      listeners.clear();
      return true;
    } catch (error) {
      console.error('Runner parts could not be loaded; using the built-in runner art.', error);
      loading = null;     // allow a retry later (e.g. back online)
      return false;
    }
  })();
  return loading;
}

/** Run `fn` once the parts are ready (now, if they already are). */
export function whenPartsReady(fn) {
  if (manifest) fn();
  else { listeners.add(fn); loadParts(); }
}

export const partsReady = () => !!manifest;

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load ' + src));
    img.src = src;
  });
}

// ---------------------------------------------------------------------------
// Compositing one frame
// ---------------------------------------------------------------------------

const SHOE_PARTS = new Set(['shoe', 'sole', 'shoeStripe', 'spike']);

/** Which part of the body is in front of which: far arm, far leg, body, near leg, everything else. */
const depthOf = name => name === 'armFar' ? 1 : name.startsWith('legFar') ? 2 : /^(torso|waist)/.test(name) ? 3 : name.startsWith('legNear') ? 4 : 5;

/** Colour lookup for a dressed character: palette[materialNumber][tone] = [r, g, b]. */
function palette(a) {
  const colours = materialColours(a);
  return [null, ...manifest.materials.map(name => tonesFor(colours[name] || '#FF00FF'))];
}

/**
 * Draw frame k of a dressed character into a 96x96 RGBA buffer.
 * Same order as the art script, then the dark outline round the whole runner.
 * `gear` = {shoes, kits, glasses, hats, holdables} ids from services/gear.js (or null).
 * Returns {rgba, tag, depth, feet}: tag marks the pixels of shoes, hat, glasses and
 * what is held (TAG), depth what is in front (depthOf), feet how each foot stands.
 * With `noShoes` the shoes are left out, for characterDetail to add.
 */
function composeFrame(a, stage, k, pal, gear, noShoes = false) {
  const rgba = new Uint8ClampedArray(CELL * CELL * 4);
  const solid = new Uint8Array(CELL * CELL);
  const head = new Uint8Array(CELL * CELL);
  const tag = new Uint8Array(CELL * CELL);      // which item a pixel belongs to (TAG)
  const leg = new Uint8Array(CELL * CELL);      // bare leg or sock, and which one
  const sole = new Uint8Array(CELL * CELL);
  const top = new Uint8Array(CELL * CELL);      // the runner's top, for kit patterns
  const tones = new Uint8Array(CELL * CELL);
  const depth = new Uint8Array(CELL * CELL);
  const feet = {[TAG.shoeFar]: {sole: [], ankle: []}, [TAG.shoeNear]: {sole: [], ankle: []}};
  let part = 0;                                 // depth of the layer being drawn
  const shaped = !noShoes && collectionShoe(gear?.shoes);
  const fitted = collectionHat(gear?.hats) !== null;
  const bare = gear?.shoes === BAREFOOT;
  const tuckAbove = hatHides(gear?.hats);       // hair under a hat
  const [fx, fy] = manifest.anchors[k];
  const skin = tonesFor(a.skin);
  const hair = tonesFor(a.hairColor);
  const named = {skinBase: skin[1], skinSh: skin[2], skinLine: skin[3], hairBase: hair[1], hairSh: hair[2], hairLine: hair[3],
    stubble: skin[1].map((v, i) => Math.round(v * 0.45 + hair[2][i] * 0.55))};   // hair shadow over skin

  const put = (x, y, rgb, mark = 0) => {
    if (x < 0 || y < 0 || x >= CELL || y >= CELL) return;
    const i = y * CELL + x;
    rgba[i * 4] = rgb[0]; rgba[i * 4 + 1] = rgb[1]; rgba[i * 4 + 2] = rgb[2]; rgba[i * 4 + 3] = 255;
    solid[i] = 1;
    tag[i] = mark;
    depth[i] = part;
    leg[i] = sole[i] = top[i] = 0;
  };
  const colourOf = c => named[c] || [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));

  for (const [name, label] of layerPlan(a, stage)) {
    part = depthOf(name);
    if (name === 'FACE') {
      const open = manifest.mouthOpen[k];
      for (const d of faceDots(a, fx, fy, open, (x, y) => x >= 0 && y >= 0 && x < CELL && y < CELL && head[y * CELL + x] === 1)) put(d.x, d.y, colourOf(d.c));
      continue;
    }
    if (name === 'GLASSES') {
      paintHat(gear?.hats, fx, fy, k, put);
      paintGlasses(gear?.glasses, fx, fy, k, put);
      for (const d of glassesDots(a, fx, fy)) put(d.x, d.y, colourOf(d.c));
      continue;
    }
    if (name === 'armNear' && gear?.holdables) paintHeld(gear.holdables, k, put, TAG.held, collectionGlasses(gear.glasses));   // under the fingers
    const layer = layers.get(name);
    const row = layer?.box.rows[label];
    if (row === undefined) continue;
    const {x: bx, y: by, w, h} = layer.box;
    const side = name.startsWith('legNear') ? TAG.shoeNear : name.startsWith('legFar') ? TAG.shoeFar : 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const src = ((row * h + y) * layer.width + k * w + x) * 4;
        if (!layer.px[src + 3]) continue;
        const material = manifest.materials[layer.px[src] - 1], toneNo = layer.px[src + 1];
        const isShoe = SHOE_PARTS.has(material);
        if ((noShoes || shaped) && side) {
          if (material === 'sole') feet[side].sole.push([bx + x, by + y]);
          if (material === 'shoe') feet[side].ankle.push([bx + x, by + y]);
          if (isShoe) continue;
        }
        if (bare && isShoe && material !== 'shoe') continue;     // a bare foot has no sole
        if (tuckAbove !== null && name === 'hair' && by + y < fy + tuckAbove && (fitted || bx + x > fx - 11)) continue;
        const tone = bare && isShoe ? skin[toneNo] : pal[layer.px[src]]?.[toneNo];
        if (!tone) continue;
        put(bx + x, by + y, tone, isShoe && !bare ? side : 0);
        const i = (by + y) * CELL + bx + x;
        tones[i] = toneNo;
        if (side && (material === 'skin' || material === 'sock')) leg[i] = side;
        if (material === 'sole') sole[i] = side;
        if (material === 'top') top[i] = 1;
        if (name === 'head') head[i] = 1;
      }
    }
    // Both shoes follow the original sole masks at their own layer depth.
    if (shaped && (name === 'legNear' || name === 'legFar')) {
      const {sole, ankle} = feet[side];
      shoePixels(gear.shoes, footPose(sole, ankle), put, side);
    }
  }

  paintKit(kitPattern(gear?.kits), rgba, top, tones, k);
  if (gear?.shoes && !noShoes && !shaped) reshapeShoes(gear.shoes, {size: CELL, solid, tag, leg, sole, tones, put}, k);

  // Without the shoe, a single dot of the foot can be left floating: take it away.
  if (noShoes) {
    for (let i = CELL; i < solid.length - CELL; i++) {
      if (solid[i] && !solid[i - 1] && !solid[i + 1] && !solid[i - CELL] && !solid[i + CELL]) solid[i] = rgba[i * 4 + 3] = 0;
    }
  }

  // outline: every empty pixel next to the runner (4 neighbours) becomes ink
  for (let y = 0; y < CELL; y++) {
    for (let x = 0; x < CELL; x++) {
      const i = y * CELL + x;
      if (solid[i]) continue;
      if ((x > 0 && solid[i - 1]) || (x < CELL - 1 && solid[i + 1]) || (y > 0 && solid[i - CELL]) || (y < CELL - 1 && solid[i + CELL])) {
        rgba[i * 4] = INK[0]; rgba[i * 4 + 1] = INK[1]; rgba[i * 4 + 2] = INK[2]; rgba[i * 4 + 3] = 255;
        depth[i] = Math.max(...[i - 1, i + 1, i - CELL, i + CELL].map(n => solid[n] ? depth[n] : 0));
      }
    }
  }
  return {rgba, tag, depth, feet};
}

/** Colour the runner's top with a kit pattern, keeping the shading of the art. */
function paintKit(pattern, rgba, top, tones, k) {
  if (!pattern) return;
  let x0 = CELL, y0 = CELL, y1 = 0;
  for (let i = 0; i < top.length; i++) {
    if (!top[i]) continue;
    x0 = Math.min(x0, i % CELL);
    y0 = Math.min(y0, Math.floor(i / CELL));
    y1 = Math.max(y1, Math.floor(i / CELL));
  }
  const shades = new Map();      // colour -> its tones, worked out once per frame
  for (let i = 0; i < top.length; i++) {
    const colour = top[i] && pattern(i % CELL - x0, Math.floor(i / CELL) - y0, k, y1 - y0);
    if (!colour) continue;
    if (!shades.has(colour)) shades.set(colour, tonesFor(colour));
    rgba.set(shades.get(colour)[tones[i]], i * 4);
  }
}

/** Leftmost solid pixel of row y (null if the row is empty); trails tuck under it. */
function leftEdge(rgba, y) {
  y = Math.round(y);
  if (y < 0 || y >= CELL) return null;
  for (let x = 0; x < CELL; x++) if (rgba[(y * CELL + x) * 4 + 3]) return x;
  return null;
}

const SHADOW_W = [36, 32, 38, 36, 32, 38];

/** Ground shadow and the Pro / Blaze trail (ported from run96.py trail_layer). */
function drawTrail(g, ox, kind, k, rgba) {
  const t = 2 * Math.PI * k / FRAMES;
  const rgb = c => `rgb(${c[0]},${c[1]},${c[2]})`;
  // shadow: a short dark line under the feet
  g.fillStyle = 'rgba(40,8,6,0.8235)';   // (40, 8, 6, alpha 210) like the art
  const a = 46 - Math.floor(SHADOW_W[k] / 2) - 1;
  g.fillRect(ox + PAD + a, 92, SHADOW_W[k], 2);

  if (kind === 'streaks') {
    const cols = [[242, 107, 29], [245, 166, 35], [232, 56, 13]];
    [40, 50, 60, 72].forEach((y, i) => {
      const L = 22 + 8 * Math.sin(t + i * 1.7);
      const e = leftEdge(rgba, y);
      if (e === null) return;
      const x1 = PAD + e + 3;
      const x0 = Math.round(x1 - L);
      g.fillStyle = rgb(cols[i % 3]);
      g.fillRect(ox + x0, y, x1 - x0 + 1, 2);
      g.fillStyle = rgb(cols[(i + 1) % 3]);
      g.fillRect(ox + Math.round(x1 - L - 6), y, 3, 2);
    });
  }
  if (kind === 'flame') {
    for (const [col, wmax] of [[[232, 56, 13], 10], [[245, 166, 35], 7], [[255, 233, 176], 4]]) {
      const e = leftEdge(rgba, 56) ?? 30;
      const span = PAD + e + 4;
      g.fillStyle = rgb(col);
      for (let x = 0; x < span; x++) {
        const kk = x / span;
        const w = wmax * kk ** 0.8;
        const yc = 56 + 6 * Math.sin(t + x * 0.15) * (1 - kk);
        if (w > 0.6) {
          const y0 = Math.round(yc - w), y1 = Math.round(yc + w);
          g.fillRect(ox + x, y0, 1, y1 - y0 + 1);
        }
      }
    }
    for (let i = 0; i < 6; i++) {
      const ex = (i * 14 + k * 8) % (PAD + 12), ey = Math.round(56 + Math.sin(i * 2.1 + t) * 18);
      g.fillStyle = i % 2 ? 'rgb(255,210,122)' : 'rgb(242,107,29)';
      g.fillRect(ox + ex, ey, 2, 2);
    }
  }
}

// ---------------------------------------------------------------------------
// Public: strips and thumbnails (cached)
// ---------------------------------------------------------------------------

const stripCache = new Map();
const thumbCache = new Map();
const CACHE_MAX = 40;

function remember(map, key, value) {
  map.set(key, value);
  if (map.size > CACHE_MAX) map.delete(map.keys().next().value);
  return value;
}

function frameCanvas(rgba) {
  const c = document.createElement('canvas');
  c.width = CELL;
  c.height = CELL;
  c.getContext('2d').putImageData(new ImageData(rgba, CELL, CELL), 0, 0);
  return c;
}

/** The gear that is part of the picture. Trails are drawn by the scene. */
const paintedGear = gear => gear && [gear.shoes, gear.kits, gear.glasses, gear.hats, gear.holdables];

/** The 6-frame strip (FRAME_W x FRAME_H cells) for a character, look, body stage and gear, or null before loading. */
export function characterStrip(avatar, look = 'rookie', stage = 0, gear = null) {
  if (!manifest) { loadParts(); return null; }
  const a = dressGear(dressFor(avatar, look), gear);
  const key = JSON.stringify([a, stage, paintedGear(gear)]);
  if (stripCache.has(key)) return stripCache.get(key);
  const pal = palette(a);
  const strip = document.createElement('canvas');
  strip.width = FRAME_W * FRAMES;
  strip.height = FRAME_H;
  const g = strip.getContext('2d');
  for (let k = 0; k < FRAMES; k++) {
    const {rgba} = composeFrame(a, stage, k, pal, gear);
    drawTrail(g, k * FRAME_W, a.trail, k, rgba);
    g.drawImage(frameCanvas(rgba), k * FRAME_W + PAD, 0);
  }
  return remember(stripCache, key, strip);
}

// Detailed runners are large pictures, so only the last few are kept.
const detailCache = new Map();
const DETAIL_MAX = 3;
const FLOOR = 93;                                // the lowest row a shoe may touch

/** An empty canvas of w x h runner pixels, DETAIL times finer; its context counts in runner pixels. */
function fineCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w * DETAIL;
  c.height = h * DETAIL;
  const g = c.getContext('2d');
  g.scale(DETAIL, DETAIL);
  g.imageSmoothingEnabled = false;
  return [c, g];
}

/** One detailed shoe on its foot, without the parts hidden behind the body. `side` = TAG.shoeNear or shoeFar. */
function fineShoe(id, side, k, {depth, feet}) {
  const pose = footPose(feet[side].sole, feet[side].ankle);
  if (!pose) return null;
  const [c, g] = fineCanvas(CELL, CELL);
  drawShoe(g, id, side === TAG.shoeFar ? 'far' : 'near', k, pose, FLOOR);
  if (side === TAG.shoeFar) {                   // in the shade, like the rest of that leg
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = 'rgba(48,10,22,0.42)';
    g.fillRect(0, 0, CELL, CELL);
  }
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = '#000';
  const own = depthOf(side === TAG.shoeFar ? 'legFar' : 'legNear');
  for (let i = 0; i < depth.length; i++) if (depth[i] > own) g.fillRect(i % CELL, Math.floor(i / CELL), 1, 1);
  return c;
}

/**
 * The runner with shoes in full detail: a canvas of 3 x 2 frames, each
 * FRAME_W x FRAME_H runner pixels and DETAIL times finer. null when the shoes
 * have no picture (then characterStrip is all there is).
 */
export function characterDetail(avatar, look = 'rookie', stage = 0, gear = null) {
  const id = gear?.shoes;
  if (!manifest || !isDetailed(id) || !shoePicture(id)) return null;
  const a = dressGear(dressFor(avatar, look), gear);
  const key = JSON.stringify([a, stage, paintedGear(gear)]);
  const known = detailCache.get(key);
  if (known) return known;
  const pal = palette(a);
  const [c, g] = fineCanvas(FRAME_W * 3, FRAME_H * 2);
  for (let k = 0; k < FRAMES; k++) {
    const frame = composeFrame(a, stage, k, pal, gear, true);
    const [one, f] = fineCanvas(FRAME_W, FRAME_H);
    drawTrail(f, 0, a.trail, k, frame.rgba);
    f.drawImage(frameCanvas(frame.rgba), PAD, 0);
    for (const side of [TAG.shoeFar, TAG.shoeNear]) {
      const shoe = fineShoe(id, side, k, frame);
      if (shoe) f.drawImage(shoe, PAD, 0, CELL, CELL);
    }
    g.drawImage(one, k % 3 * FRAME_W, Math.floor(k / 3) * FRAME_H, FRAME_W, FRAME_H);
  }
  detailCache.set(key, c);
  if (detailCache.size > DETAIL_MAX) detailCache.delete(detailCache.keys().next().value);
  return c;
}

/** data: URL of a strip (for CSS backgrounds, e.g. Locker tiles), or '' before loading. */
export function characterStripUrl(avatar, look, stage) {
  const strip = characterStrip(avatar, look, stage);
  if (!strip) return '';
  if (!strip._url) strip._url = strip.toDataURL('image/png');
  return strip._url;
}

/**
 * One item on its own, cut out of frame `frame` with its outline, as a
 * CELL x CELL canvas (finer for shoes in full detail). `tag` says which (TAG). Used to put items on and for Shop tiles.
 */
export function itemSprite(avatar, look, stage, gear, tag, frame = 0) {
  if (!manifest) return null;
  const a = dressGear(dressFor(avatar, look), gear);
  const key = JSON.stringify(['item', a, stage, paintedGear(gear), tag, frame]);
  if (stripCache.has(key)) return stripCache.get(key);
  if ((tag === TAG.shoeNear || tag === TAG.shoeFar) && isDetailed(gear?.shoes) && shoePicture(gear.shoes)) {
    const fine = fineShoe(gear.shoes, tag, frame, composeFrame(a, stage, frame, palette(a), gear, true));
    if (fine) return remember(stripCache, key, fine);
  }
  const {rgba, tag: tags} = composeFrame(a, stage, frame, palette(a), gear);
  const out = new Uint8ClampedArray(rgba.length);
  const isInk = i => rgba[i * 4 + 3] && INK.every((v, n) => rgba[i * 4 + n] === v);
  for (let i = CELL; i < tags.length - CELL; i++) {
    const mine = tags[i] === tag || (isInk(i) && [i - 1, i + 1, i - CELL, i + CELL].some(n => tags[n] === tag));
    if (mine) out.set(rgba.subarray(i * 4, i * 4 + 4), i * 4);
  }
  return remember(stripCache, key, frameCanvas(out));
}

/**
 * Still picture for an option tile: `crop` 'head' (face and hair close-up) or
 * 'body' (the whole runner). Returns a data: URL, or '' before loading.
 */
export function characterThumb(avatar, {look = 'rookie', stage = 2, frame = 0, crop = 'body', gear = null} = {}) {
  if (!manifest) { loadParts(); return ''; }
  const a = dressGear(dressFor(avatar, look), gear);
  const key = JSON.stringify([a, stage, frame, crop, paintedGear(gear)]);
  if (thumbCache.has(key)) return thumbCache.get(key);
  const {rgba} = composeFrame(a, stage, frame, palette(a), gear);
  const src = frameCanvas(rgba);
  const [fx, fy] = manifest.anchors[frame];
  // head close-up: a square round the head centre; kit: chest to knees; body: the whole cell
  const box = crop === 'head' ? [fx - 19, fy - 22, 36, 36] : crop === 'kit' ? [28, 26, 40, 40] : [0, 0, CELL, CELL];
  const c = document.createElement('canvas');
  c.width = box[2];
  c.height = box[3];
  c.getContext('2d').drawImage(src, box[0], box[1], box[2], box[3], 0, 0, box[2], box[3]);
  const url = c.toDataURL('image/png');
  // thumbs are many and small: keep more of them
  thumbCache.set(key, url);
  if (thumbCache.size > 400) thumbCache.delete(thumbCache.keys().next().value);
  return url;
}

const PORTRAIT = 34;          // square cut round the head, in art pixels
const PORTRAIT_HAT = 40;      // a little wider with a Shop hat on, so horns and crowns fit
const PORTRAIT_ZOOM = 4;      // enlarged with hard pixels, so it stays sharp at any size on screen

/**
 * The player's profile picture, as a data: URL: their character's head with the
 * rank look and the Shop gear that is on, just like the runner on Today.
 * Used by the Profile card and the Profile tab, so both always match.
 * '' when there is no character yet or the art has not loaded.
 */
export function playerPortrait(data, completed) {
  const runner = normalizeRunner(data?.runner);
  if (!runner.avatar) return '';
  if (!manifest) { loadParts(); return ''; }
  const look = activeLook({...data, runner}), gear = runner.worn, frame = 0;
  const stage = bodyStage(trainingPoints(data, completed));   // the face gets leaner with training
  const a = dressGear(dressFor(runner.avatar, look), gear);
  const key = JSON.stringify(['portrait', a, stage, paintedGear(gear)]);
  if (thumbCache.has(key)) return thumbCache.get(key);
  const {rgba} = composeFrame(a, stage, frame, palette(a), gear);
  const [fx, fy] = manifest.anchors[frame];
  const c = document.createElement('canvas');
  const size = gear.hats ? PORTRAIT_HAT : PORTRAIT;
  c.width = c.height = size * PORTRAIT_ZOOM;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.setTransform(PORTRAIT_ZOOM, 0, 0, PORTRAIT_ZOOM, 0, 0);
  g.drawImage(frameCanvas(rgba), size / 2 - fx, size / 2 + 2 - fy);
  const url = c.toDataURL('image/png');
  thumbCache.set(key, url);
  return url;
}
