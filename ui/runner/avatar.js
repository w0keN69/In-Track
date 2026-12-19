// Draws the player's own runner from the recolourable layers in
// public/runner/parts/ (made by the art script parts.py, see services/avatar.js).
//
//   loadParts()                    start loading (safe to call often); resolves when ready
//   partsReady()                   true once the layers are loaded
//   characterStrip(a, look, stage) canvas with the 6 run frames side by side, each
//                                  FRAME_W x FRAME_H like the old sprite sheets
//                                  (shadow + trail + runner), or null before loading
//   characterThumb(a, opts)        data: URL of one still frame (whole body or head),
//                                  for the creator's option tiles; '' before loading
//
// Results are cached by the character's settings, so calling these on every
// render is cheap. Nothing here touches saved data.

import {dressFor, layerPlan, tonesFor, materialColours, faceDots, glassesDots, INK} from '../../services/avatar.js';

const BASE = new URL('../../public/runner/parts/', import.meta.url).href;   // works from any page URL
export const FRAME_W = 140;   // same cell as the old sheets (trail room + runner)
export const FRAME_H = 96;
export const PAD = 44;        // trail room on the left
const CELL = 96;              // the runner's own cell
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

/** Colour lookup for a dressed character: palette[materialNumber][tone] = [r, g, b]. */
function palette(a) {
  const colours = materialColours(a);
  return [null, ...manifest.materials.map(name => tonesFor(colours[name] || '#FF00FF'))];
}

/**
 * Draw frame k of a dressed character into a 96x96 RGBA buffer.
 * Same order as the art script, then the dark outline round the whole runner.
 */
function composeFrame(a, stage, k, pal) {
  const rgba = new Uint8ClampedArray(CELL * CELL * 4);
  const solid = new Uint8Array(CELL * CELL);
  const head = new Uint8Array(CELL * CELL);
  const [fx, fy] = manifest.anchors[k];
  const skin = tonesFor(a.skin);
  const hair = tonesFor(a.hairColor);
  const named = {skinBase: skin[1], skinSh: skin[2], skinLine: skin[3], hairBase: hair[1], hairSh: hair[2], hairLine: hair[3],
    stubble: skin[1].map((v, i) => Math.round(v * 0.45 + hair[2][i] * 0.55))};   // hair shadow over skin

  const put = (x, y, rgb) => {
    if (x < 0 || y < 0 || x >= CELL || y >= CELL) return;
    const i = y * CELL + x;
    rgba[i * 4] = rgb[0]; rgba[i * 4 + 1] = rgb[1]; rgba[i * 4 + 2] = rgb[2]; rgba[i * 4 + 3] = 255;
    solid[i] = 1;
  };
  const colourOf = c => named[c] || [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));

  for (const [name, label] of layerPlan(a, stage)) {
    if (name === 'FACE') {
      const open = manifest.mouthOpen[k];
      for (const d of faceDots(a, fx, fy, open, (x, y) => x >= 0 && y >= 0 && x < CELL && y < CELL && head[y * CELL + x] === 1)) put(d.x, d.y, colourOf(d.c));
      continue;
    }
    if (name === 'GLASSES') {
      for (const d of glassesDots(a, fx, fy)) put(d.x, d.y, colourOf(d.c));
      continue;
    }
    const layer = layers.get(name);
    const row = layer?.box.rows[label];
    if (row === undefined) continue;
    const {x: bx, y: by, w, h} = layer.box;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const src = ((row * h + y) * layer.width + k * w + x) * 4;
        if (!layer.px[src + 3]) continue;
        const tone = pal[layer.px[src]]?.[layer.px[src + 1]];
        if (!tone) continue;
        put(bx + x, by + y, tone);
        if (name === 'head') head[(by + y) * CELL + bx + x] = 1;
      }
    }
  }

  // outline: every empty pixel next to the runner (4 neighbours) becomes ink
  for (let y = 0; y < CELL; y++) {
    for (let x = 0; x < CELL; x++) {
      const i = y * CELL + x;
      if (solid[i]) continue;
      if ((x > 0 && solid[i - 1]) || (x < CELL - 1 && solid[i + 1]) || (y > 0 && solid[i - CELL]) || (y < CELL - 1 && solid[i + CELL])) {
        rgba[i * 4] = INK[0]; rgba[i * 4 + 1] = INK[1]; rgba[i * 4 + 2] = INK[2]; rgba[i * 4 + 3] = 255;
      }
    }
  }
  return rgba;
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
const CACHE_MAX = 24;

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

/** The 6-frame strip (FRAME_W x FRAME_H cells) for a character, look and body stage, or null before loading. */
export function characterStrip(avatar, look = 'rookie', stage = 0) {
  if (!manifest) { loadParts(); return null; }
  const a = dressFor(avatar, look);
  const key = JSON.stringify([a, stage]);
  if (stripCache.has(key)) return stripCache.get(key);
  const pal = palette(a);
  const strip = document.createElement('canvas');
  strip.width = FRAME_W * FRAMES;
  strip.height = FRAME_H;
  const g = strip.getContext('2d');
  for (let k = 0; k < FRAMES; k++) {
    const rgba = composeFrame(a, stage, k, pal);
    drawTrail(g, k * FRAME_W, a.trail, k, rgba);
    g.drawImage(frameCanvas(rgba), k * FRAME_W + PAD, 0);
  }
  return remember(stripCache, key, strip);
}

/** data: URL of a strip (for CSS backgrounds, e.g. Locker tiles), or '' before loading. */
export function characterStripUrl(avatar, look, stage) {
  const strip = characterStrip(avatar, look, stage);
  if (!strip) return '';
  if (!strip._url) strip._url = strip.toDataURL('image/png');
  return strip._url;
}

/**
 * Still picture for an option tile: `crop` 'head' (face and hair close-up) or
 * 'body' (the whole runner). Returns a data: URL, or '' before loading.
 */
export function characterThumb(avatar, {look = 'rookie', stage = 2, frame = 0, crop = 'body'} = {}) {
  if (!manifest) { loadParts(); return ''; }
  const a = dressFor(avatar, look);
  const key = JSON.stringify([a, stage, frame, crop]);
  if (thumbCache.has(key)) return thumbCache.get(key);
  const rgba = composeFrame(a, stage, frame, palette(a));
  const src = frameCanvas(rgba);
  const [fx, fy] = manifest.anchors[frame];
  // head close-up: a square round the head centre; body: the whole cell
  const box = crop === 'head' ? [fx - 19, fy - 22, 36, 36] : [0, 0, CELL, CELL];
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
