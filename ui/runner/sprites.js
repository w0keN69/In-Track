// Runner sprite sheets. To swap in new art, replace the PNG files in
// public/runner/ (same layout) or point SHEETS at new files, then add them to
// ASSETS in sw.js and bump the cache.
//
// Sheet layout (one PNG per look):
//   columns = run-cycle frames, left to right (FRAMES of them)
//   rows    = body stages, softest at the top (BODY_STAGES in services/runner.js)
//   each cell is FRAME_W x FRAME_H with a transparent background. The runner
//   faces right; the left PAD pixels of the cell are room for a trail (Pro, Blaze).
//   The feet touch the ground on row GROUND_Y of the cell.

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
  const src = SHEETS[look] || SHEETS.rookie;
  const s = Math.max(0, Math.min(SPRITE.STAGES - 1, stage));
  return `background-image:url('${src}');background-position:-${frame * SPRITE.FRAME_W}px -${s * SPRITE.FRAME_H}px`;
}
