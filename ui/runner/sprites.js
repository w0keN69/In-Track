// Runner sprites.
//
// The runner is now the player's own character (ui/runner/avatar.js builds it
// from recolourable layers). The PNG sheets below are the fallback, shown
// until those layers have loaded or if they fail to load.
//
// Fallback sheets. To swap in new art, replace the PNG files in
// public/runner/ (same layout) or point SHEETS at new files, then add them to
// ASSETS in sw.js and bump the cache.
//
// Sheet layout (one PNG per look):
//   columns = run-cycle frames, left to right (FRAMES of them)
//   rows    = body stages, softest at the top (BODY_STAGES in services/runner.js)
//   each cell is FRAME_W x FRAME_H with a transparent background. The runner
//   faces right; the left PAD pixels of the cell are room for a trail (Pro, Blaze).
//   The feet touch the ground on row GROUND_Y of the cell.

import {characterDetail, characterStrip, characterStripUrl, whenPartsReady} from './avatar.js';
import {defaultAvatar} from '../../services/avatar.js';

export const SPRITE = {
  FRAME_W: 140,
  FRAME_H: 96,
  FRAMES: 6,
  STAGES: 5,
  GROUND_Y: 91,
  PAD: 44,          // trail room on the left of each cell
  BODY_X: 90        // x of the runner's centre inside a cell (PAD + 46)
};

export const SHEETS = {
  rookie: 'public/runner/rookie.png',
  club: 'public/runner/club.png',
  pro: 'public/runner/pro.png',
  blaze: 'public/runner/blaze.png'
};

const cache = new Map();

// The saved character (set by app.js on every render) and the creator's
// unsaved draft (scenes marked data-preview="1" show the draft).
let character = null;
let preview = null;
let worn = null;      // the gear that is worn (services/gear.js)

// Closing the creator leaves the saved avatar unset. Use its starting model
// for drawing so that players can still try on and wear their gear.
export function setCharacter(avatar, gear = null) { character = avatar ?? defaultAvatar(); worn = gear; }
export const wornGear = () => worn;
export const savedCharacter = () => character;
export function setPreview(avatar) { preview = avatar || null; }

/**
 * What to draw for one runner: {img, sx, sy} where (sx, sy) is the top-left
 * of frame 0 in img; frame k is at sx + k * FRAME_W. `ready` is false until
 * img can be drawn. With `detail`, `fine` is the finer picture for shoes that have one
 * (characterDetail in avatar.js), else null. `gear` is what they wear on top of the look; the creator's preview
 * wears none, so your own choices stay visible. `onReady` runs once when a still-loading picture arrives.
 */
export function runnerSource(look, stage = 0, {usePreview = false, gear = worn, detail = false, onReady} = {}) {
  const who = usePreview ? (preview || character) : character;
  if (who) {
    const strip = characterStrip(who, look, stage, usePreview ? null : gear);
    if (strip) return {img: strip, sx: 0, sy: 0, ready: true, fine: detail && !usePreview ? characterDetail(who, look, stage, gear) : null};
    if (onReady) whenPartsReady(onReady);
  }
  const img = sheetImage(look, onReady);
  const s = Math.max(0, Math.min(SPRITE.STAGES - 1, stage));
  return {img, sx: 0, sy: s * SPRITE.FRAME_H, ready: !!(img.complete && img.naturalWidth)};
}

/**
 * The Image for a look (Rookie if the look is unknown). Starts loading on first
 * use; `onReady` runs once it has loaded (used to redraw still scenes).
 */
export function sheetImage(look, onReady) {
  const src = SHEETS[look] || SHEETS.rookie;
  let img = cache.get(src);
  if (!img) {
    img = new Image();
    img.decoding = 'async';
    img.src = src;
    cache.set(src, img);
  }
  if (onReady && !(img.complete && img.naturalWidth)) img.addEventListener('load', onReady, {once: true});
  return img;
}

/** CSS for a <span> that shows frame `frame` of a look and stage as a background (Locker tiles). */
export function spriteStyle(look, stage = 0, frame = 0) {
  const s = Math.max(0, Math.min(SPRITE.STAGES - 1, stage));
  const own = character ? characterStripUrl(character, look, s) : '';
  if (own) return `background-image:url('${own}');background-position:-${frame * SPRITE.FRAME_W}px 0`;
  const src = SHEETS[look] || SHEETS.rookie;
  return `background-image:url('${src}');background-position:-${frame * SPRITE.FRAME_W}px -${s * SPRITE.FRAME_H}px`;
}
