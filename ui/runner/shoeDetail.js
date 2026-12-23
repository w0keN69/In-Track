// Shoes with a drawn picture of their own, worn in full detail.
//
// The runner is made of large pixels, far too few to show panels and laces. For
// the shoes listed here the picture itself is turned and placed on each foot, in
// a copy of the runner that is DETAIL times finer (characterDetail in avatar.js).
// The runner's own pixels stay as large as they are.

/** How many times finer the detailed runner is. The scenes use 6, 3 or 2, which all divide it evenly. */
export const DETAIL = 6;

/**
 * Per item: the picture (small, one dot per pixel), and where the sole starts
 * and ends in it. `length` = how long the shoe is on the runner, in runner pixels.
 */
export const SHOES = {
  emberhigh: {src: 'public/gear/ember-high-worn.png', heel: [23, 88], toe: [139, 88], length: 18}
};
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

/** The same foot, lifted if needed so that neither end of shoe `id` sinks below row `ground`. */
export function aboveGround(pose, id, ground) {
  const lowest = pose.y + Math.abs(Math.sin(pose.angle)) * SHOES[id].length / 2;
  return lowest > ground ? {...pose, y: pose.y - (lowest - ground)} : pose;
}

/** Draw shoe `id` on a foot. The context counts in runner pixels. */
export function drawShoe(g, id, pose) {
  const {heel, toe, length} = SHOES[id];
  const size = length / (toe[0] - heel[0]);
  g.save();
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.translate(pose.x, pose.y);
  g.rotate(pose.angle);
  g.scale(size, size);
  g.drawImage(pictures.get(id), -(heel[0] + toe[0]) / 2, -heel[1]);
  g.restore();
}
