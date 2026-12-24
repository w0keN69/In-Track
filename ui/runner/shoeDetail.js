// Shoes modelled in 3D (Blender), worn in full detail.
//
// The runner is made of large pixels, far too few to show panels and laces. The
// shoes listed here were modelled in 3D and rendered once for every foot on
// every run frame, at the angle of that foot, so light and shape are right in
// each step. They are drawn in a copy of the runner that is DETAIL times finer
// (characterDetail in avatar.js); the runner's own pixels stay as large as they are.

/** How many times finer the detailed runner is. The scenes use 6, 3 or 2, which all divide it evenly. */
export const DETAIL = 6;

/**
 * Per item: `src` = the renders, 6 run frames wide, near foot above far foot, in
 * square cells of CELL picture dots (DETAIL dots per runner pixel) with the middle of
 * the shoe in the middle of the cell. `sole` = how far the sole is below that
 * middle, in runner pixels. `near` / `far` = the angle rendered per frame, in degrees.
 */
export const SHOES = {
  emberhigh: {
    src: 'public/gear/ember-high-run.png',
    sole: 5.7,
    near: [5.2, 20, 20, 76, 160, 76],
    far: [80.5, 160, 76, 5.2, 31, 20]
  }
};
const CELL = 150;
const pictures = new Map();

export const isDetailed = id => !!SHOES[id];

/** Load the pictures once. A picture that fails to load only means the simple shoe is shown. */
export function loadShoePictures(loadImage, base) {
  return Promise.all(Object.entries(SHOES).map(async ([id, shoe]) => {
    try { pictures.set(id, await loadImage(new URL(shoe.src, base).href)); } catch (error) { console.warn(error); }
  }));
}
export const shoePicture = id => pictures.get(id) || null;

/**
 * How a foot stands on one frame, from the pixels of its sole and its ankle:
 * {x, y, angle} = middle of the sole's underside and its direction, heel to toe.
 */
export function footPose(sole, ankle) {
  if (!sole.length || !ankle.length) return null;
  const mean = (list, n) => list.reduce((sum, p) => sum + p[n], 0) / list.length;
  const from = [mean(ankle, 0), mean(ankle, 1)];
  const furthest = a => sole.reduce((best, p) => Math.hypot(p[0] - a[0], p[1] - a[1]) > Math.hypot(best[0] - a[0], best[1] - a[1]) ? p : best);
  const toe = furthest(from), heel = furthest(toe);
  const angle = Math.atan2(toe[1] - heel[1], toe[0] - heel[0]);
  // the underside is the row of sole pixels furthest from the ankle
  const down = p => (p[1] - heel[1]) * Math.cos(angle) - (p[0] - heel[0]) * Math.sin(angle);
  const low = Math.max(...sole.map(down)) + 0.5;
  return {
    x: (heel[0] + toe[0]) / 2 + 0.5 - Math.sin(angle) * low,
    y: (heel[1] + toe[1]) / 2 + 0.5 + Math.cos(angle) * low,
    angle
  };
}

/** Where the middle of shoe `id` goes for a foot: straight above its sole. */
export function shoeMiddle(id, foot, k, pose) {
  const angle = SHOES[id][foot][k] * Math.PI / 180;
  return {x: pose.x + Math.sin(angle) * SHOES[id].sole, y: pose.y - Math.cos(angle) * SHOES[id].sole};
}

/** Draw shoe `id` on a foot ('near' or 'far') of run frame k. The context counts in runner pixels. */
export function drawShoe(g, id, foot, k, pose, ground) {
  const size = CELL / DETAIL, row = foot === 'far' ? 1 : 0;
  const at = shoeMiddle(id, foot, k, pose);
  const top = Math.min(at.y - size / 2, ground - lowest(id, foot, k));
  // whole fine pixels, so the render stays sharp
  const snap = v => Math.round(v * DETAIL) / DETAIL;
  g.drawImage(pictures.get(id), k * CELL, row * CELL, CELL, CELL, snap(at.x - size / 2), snap(top), size, size);
}

/** How far the lowest dot of a render is below the top of its cell, in runner pixels. Measured once. */
const lows = new Map();
function lowest(id, foot, k) {
  const key = id + foot + k;
  if (!lows.has(key)) {
    const c = document.createElement('canvas');
    c.width = c.height = CELL;
    const g = c.getContext('2d', {willReadFrequently: true});
    g.drawImage(pictures.get(id), k * CELL, foot === 'far' ? CELL : 0, CELL, CELL, 0, 0, CELL, CELL);
    const {data} = g.getImageData(0, 0, CELL, CELL);
    let last = data.length - 1;
    while (last > 0 && data[last] < 128) last -= 4;
    lows.set(key, Math.ceil(last / 4 / CELL) / DETAIL);
  }
  return lows.get(key);
}
