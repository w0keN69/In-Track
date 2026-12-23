// Pixel art for the gear in services/gear.js, painted onto one frame of the
// runner while ui/runner/avatar.js puts it together. No sprite sheets: shoes
// reshape the shoe pixels of the runner art, hats and glasses are measured from
// the head, kits paint a pattern on the top. So every item follows all 6 run
// frames, 5 body stages and any character by itself.

import {tonesFor} from '../../services/avatar.js';

/** Marks which item a pixel belongs to, so the Shop can lift an item off the runner. */
export const TAG = {shoeNear: 1, shoeFar: 2, hat: 3, glasses: 4, held: 5};

/** Small fixed "random" number, 0 to 1, for a pixel. */
export const noise = (...n) => {
  const v = Math.sin(n.reduce((sum, x, i) => sum + x * (12.9898 + i * 65.233), 1.7)) * 43758.5453;
  return v - Math.floor(v);
};

// ---------------------------------------------------------------------------
// Hats: [y, first x, last x, colour] rows measured from the head centre
// ---------------------------------------------------------------------------

const BLUE = '#2F6BF0', CREAM = '#F5F0EB', GOLD = '#F5A623', TAN = '#B0763C', STEEL = '#8A8F9E';
const PINK = '#FF5FA8', TEAL = '#2EC4B6', YELLOW = '#FFD93C', RED = '#E8380D', GREEN = '#3BA55C', DARK = '#2A2C36', PURPLE = '#5B2FA8';
const HATS = {
  beanie: {
    hidesHair: -4,
    rows: [
      [-18, -4, -2, CREAM], [-17, -5, -1, CREAM], [-16, -5, -1, CREAM], [-15, -4, -2, CREAM],        // pom-pom
      [-14, -5, 1, BLUE], [-13, -7, 3, BLUE], [-12, -8, 5, BLUE], [-11, -9, 6, BLUE],
      [-10, -9, 7, BLUE], [-9, -10, 7, BLUE], [-8, -10, 8, BLUE],
      [-7, -10, 8, CREAM], [-6, -11, 8, CREAM], [-5, -11, 8, CREAM], [-4, -11, -4, CREAM]            // cuff, lower at the back
    ],
    shade: (x, y) => y >= -14 && (x + 30) % 3 === 0      // knitted ribs
  },
  ranger: {
    hidesHair: -5,
    rows: [
      [-15, -5, -2, TAN], [-15, 1, 4, TAN], [-14, -7, 5, TAN], [-13, -7, 6, TAN], [-12, -7, 6, TAN], [-11, -8, 6, TAN], [-10, -8, 7, TAN],
      [-9, -8, 7, '#8B0F0A'], [-8, -8, 7, '#8B0F0A'],                                                  // band
      [-7, -16, -13, TAN], [-7, -9, 8, TAN], [-7, 13, 15, TAN], [-6, -16, 15, TAN], [-5, -14, 13, TAN]  // brim, curled up
    ],
    dots: [[-1, -9, GOLD], [0, -9, GOLD], [-1, -8, GOLD], [0, -8, GOLD]],
    shade: (x, y) => y === -5
  },
  viking: {
    hidesHair: -4,
    rows: [
      [-18, -12, -11, CREAM], [-17, -13, -10, CREAM], [-16, -13, -10, CREAM],
      [-15, -12, -9, CREAM], [-14, -12, -8, CREAM], [-13, -11, -7, CREAM],                              // back horn
      [-18, 10, 11, CREAM], [-17, 9, 12, CREAM], [-16, 9, 12, CREAM],
      [-15, 8, 11, CREAM], [-14, 7, 11, CREAM], [-13, 6, 10, CREAM],                                    // front horn
      [-15, -3, 1, STEEL], [-14, -5, 4, STEEL], [-13, -7, 5, STEEL], [-12, -8, 6, STEEL], [-11, -9, 7, STEEL],
      [-10, -9, 7, STEEL], [-9, -10, 7, STEEL], [-8, -10, 8, STEEL],
      [-7, -10, 8, GOLD], [-6, -10, 8, GOLD], [-5, -10, 8, STEEL], [-4, -10, -5, STEEL]                 // gold band
    ],
    dots: [[-6, -7, CREAM], [-1, -7, CREAM], [4, -7, CREAM], [-1, -14, GOLD], [-1, -13, GOLD], [-1, -12, GOLD], [-1, -11, GOLD], [-1, -10, GOLD], [-1, -9, GOLD], [-1, -8, GOLD]],
    shade: (x, y) => y === -5
  },
  crown: {
    rows: [
      [-16, -6, -6, GOLD], [-16, -1, -1, GOLD], [-16, 4, 4, GOLD], [-15, -6, -5, GOLD], [-15, -2, 0, GOLD], [-15, 3, 4, GOLD],
      [-14, -6, -4, GOLD], [-14, -3, 1, GOLD], [-14, 2, 4, GOLD], [-13, -6, 4, GOLD], [-12, -6, 4, GOLD],
      [-11, -6, 5, GOLD], [-10, -7, 5, GOLD], [-9, -7, 5, GOLD]
    ],
    dots: [[-5, -11, '#E8380D'], [-4, -11, '#E8380D'], [-1, -11, BLUE], [0, -11, BLUE], [3, -11, '#E8380D'], [4, -11, '#E8380D']],
    shade: (x, y) => y === -9
  },
  party: {
    hidesHair: -11,
    rows: [
      [-18, -3, 1, CREAM], [-17, -4, 2, CREAM], [-16, -3, 1, CREAM],                                      // pom-pom
      [-15, -2, 0, PINK], [-14, -2, 0, PINK], [-13, -3, 1, TEAL], [-12, -4, 2, TEAL], [-11, -4, 2, PINK],
      [-10, -5, 3, PINK], [-9, -6, 4, TEAL], [-8, -6, 4, TEAL], [-7, -7, 5, PINK]
    ],
    dots: [[-2, -10, YELLOW], [1, -9, YELLOW], [-4, -8, YELLOW], [3, -7, YELLOW], [-1, -12, YELLOW], [-1, -7, YELLOW], [0, -14, YELLOW]]
  },
  propeller: {
    hidesHair: -4,
    rows: [
      [-15, -2, 0, STEEL], [-14, -2, 0, STEEL],
      [-13, -5, 3, RED], [-12, -7, 5, RED], [-11, -8, 6, RED], [-10, -9, 7, RED], [-9, -9, 7, RED], [-8, -10, 7, RED],
      [-7, -10, 8, RED], [-6, -10, 13, BLUE], [-5, -10, 14, BLUE], [-4, -10, -5, RED]                      // brim to the front
    ],
    // coloured panels
    paint: (x, y) => y >= -13 && y <= -7 ? [RED, YELLOW, BLUE, GREEN][Math.min(3, Math.max(0, Math.floor((x + 10) / 5)))] : null,
    moving: k => {
      const half = [9, 5, 2, 9, 5, 2][k], dots = [];
      for (let x = -half; x <= half; x++) dots.push([x - 1, -17, x < 0 ? YELLOW : RED], [x - 1, -16, x < 0 ? YELLOW : RED]);
      return dots;
    }
  },
  headphones: {
    // seen from the side: one ear cup, and the band going straight up over the crown
    rows: [
      [-14, -5, -2, DARK], [-13, -6, -1, DARK], [-12, -6, -2, DARK], [-11, -6, -3, DARK], [-10, -6, -3, DARK], [-9, -6, -3, DARK], [-8, -6, -3, DARK], [-7, -6, -3, DARK], [-6, -6, -3, DARK],
      [-5, -8, -1, RED], [-4, -9, 0, RED], [-3, -9, 0, RED], [-2, -9, 0, RED], [-1, -9, 0, RED], [0, -9, 0, RED], [1, -9, 0, RED], [2, -8, -1, RED], [3, -7, -2, RED]
    ],
    dots: [[-5, -3, DARK], [-4, -3, DARK], [-6, -2, DARK], [-3, -2, DARK], [-6, -1, DARK], [-3, -1, DARK], [-6, 0, DARK], [-3, 0, DARK], [-5, 1, DARK], [-4, 1, DARK],
      [-5, -2, CREAM], [-4, -2, CREAM], [-5, -1, CREAM], [-4, -1, CREAM], [-5, 0, CREAM], [-4, 0, CREAM]]
  },
  wizard: {
    hidesHair: -5,
    rows: [
      [-18, -13, -8, PURPLE], [-17, -14, -5, PURPLE], [-16, -14, -3, PURPLE], [-15, -13, -11, PURPLE], [-15, -8, -1, PURPLE], [-14, -8, 0, PURPLE], // tip folds back
      [-13, -8, 1, PURPLE], [-12, -8, 2, PURPLE], [-11, -8, 3, PURPLE], [-10, -9, 4, PURPLE], [-9, -9, 5, PURPLE],
      [-8, -9, 6, GOLD], [-7, -9, 6, GOLD],
      [-6, -16, 14, PURPLE], [-5, -17, 15, PURPLE], [-4, -15, -9, PURPLE]                                  // wide brim
    ],
    dots: [[-4, -13, YELLOW], [-5, -12, YELLOW], [-4, -12, YELLOW], [-3, -12, YELLOW], [-4, -11, YELLOW], [1, -10, YELLOW], [-7, -10, YELLOW], [-6, -16, YELLOW], [-12, -17, YELLOW],
      [-1, -8, CREAM], [0, -8, CREAM], [-1, -7, CREAM], [0, -7, CREAM]],
    shade: (x, y) => y === -5,
    moving: k => [[[-7, -10], [1, -10], [-12, -17]][k % 3].concat('#FFFFFF')]                              // stars twinkle in turn
  },
  halo: {
    hole: [[-17, -4, 2], [-16, -6, 4], [-15, -4, 2], [-13, -8, 6]],          // you can see through the ring, and under it
    rows: [
      [-18, -6, 4, YELLOW], [-17, -9, -5, YELLOW], [-17, 3, 7, YELLOW], [-16, -10, -7, YELLOW], [-16, 5, 8, YELLOW],
      [-15, -9, -5, GOLD], [-15, 3, 7, GOLD], [-14, -7, 5, GOLD]
    ],
    moving: k => [[-6 + k * 2, -18, '#FFFFFF'], [-5 + k * 2, -18, '#FFFFFF'], [4 - k * 2, -14, '#FFF2C4'], [5 - k * 2, -14, '#FFF2C4']]
  }
};

/** Hair above this line (from the head centre) is tucked into the hat; null = the hat hides none. */
export const hatHides = id => HATS[id]?.hidesHair ?? null;

/** True where the dark outline must stay away, (x, y) measured from the head centre. */
export const hatHole = (id, x, y) => !!HATS[id]?.hole?.some(([row, x0, x1]) => y === row && x >= x0 && x <= x1);

/** Paint hat `id`. (fx, fy) = head centre; put(x, y, rgb, tag) sets a pixel. */
export function paintHat(id, fx, fy, k, put) {
  const hat = HATS[id];
  if (!hat) return;
  for (const [y, x0, x1, colour] of hat.rows) {
    for (let x = x0; x <= x1; x++) {
      const t = tonesFor(hat.paint?.(x, y) || colour);
      // the sun is behind the runner: light on the back edge, shadow towards the face
      const tone = hat.shade?.(x, y) ? 2 : x <= x0 + 1 && x1 - x0 > 3 ? 0 : x >= x1 - 1 && x1 - x0 > 5 ? 2 : 1;
      put(fx + x, fy + y, t[tone], TAG.hat);
    }
  }
  for (const [x, y, c] of hat.dots || []) put(fx + x, fy + y, tonesFor(c)[1], TAG.hat);
  for (const [x, y, c] of hat.moving?.(k) || []) put(fx + x, fy + y, tonesFor(c)[1], TAG.hat);
  // a glint that walks along the gold
  if (id === 'crown') put(fx - 5 + k * 2, fy - 12, [255, 255, 255], TAG.hat);
}

// ---------------------------------------------------------------------------
// Glasses: one lens, because the runner is seen from the side
// ---------------------------------------------------------------------------

export function paintGlasses(id, fx, fy, k, put) {
  const row = (y, x0, x1, c) => { for (let x = x0; x <= x1; x++) put(fx + x, fy + y, tonesFor(c)[1], TAG.glasses); };
  if (id === 'pixel') {
    row(-2, -4, 7, '#101116'); row(-1, 1, 7, '#101116'); row(0, 2, 6, '#101116'); row(1, 3, 5, '#101116');
    row(-1, 2, 2, CREAM); row(0, 3, 3, CREAM); row(-1, 4, 4, '#6B7A8F');
  }
  if (id === 'hearts') {
    row(-1, -4, 1, '#8B1450');
    row(-3, 2, 3, '#FF5FA8'); row(-3, 6, 7, '#FF5FA8'); row(-2, 1, 8, '#FF5FA8'); row(-1, 1, 8, '#FF5FA8');
    row(0, 2, 7, '#E8387F'); row(1, 3, 6, '#E8387F'); row(2, 4, 5, '#C2266A');
    row(-2, 2, 2, '#FFFFFF'); row(-1, 2, 2, '#FFC4DE');
  }
  if (id === 'goggles') {
    row(-2, -9, 0, '#E8380D'); row(-1, -9, 0, '#8B0F0A');              // strap round the head
    row(-4, 1, 7, CREAM); row(2, 2, 7, CREAM);
    for (let y = -3; y <= 1; y++) { row(y, 0, 0, CREAM); row(y, 8, 8, CREAM); }
    ['#7A3FB8', '#B03AA0', '#E8380D', '#F5A623', '#FFC93C'].forEach((c, i) => row(i - 3, 1, 7, c));
    row(-3, 2, 3, '#FFFFFF'); row(-2, 2, 2, '#FFFFFF');
  }
  if (id === 'laser') {
    row(-3, -2, 7, '#3A3D4A'); row(-2, -5, 8, '#1A1C22'); row(-1, -5, 0, '#1A1C22'); row(0, -3, 8, '#1A1C22'); row(1, 1, 7, '#3A3D4A');
    row(-1, 1, 8, '#FF2A2A');
    const hot = 2 + (k * 2) % 6;                                      // the light runs back and forth
    row(-1, hot, hot + 1, '#FFFFFF');
    row(-1, 9, 10 + k % 3, '#FF2A2A');                                // glow in front
  }
  if (id === 'aviator') {
    row(-3, -5, 8, GOLD);
    row(-2, 0, 0, GOLD); row(-2, 1, 7, '#24332A'); row(-2, 8, 8, GOLD);
    row(-1, 0, 0, GOLD); row(-1, 1, 7, '#33503C'); row(-1, 8, 8, GOLD);
    row(0, 1, 1, GOLD); row(0, 2, 7, '#4F7A55'); row(0, 8, 8, GOLD);
    row(1, 2, 2, GOLD); row(1, 3, 6, '#7FA86A'); row(1, 7, 7, GOLD);
    row(2, 3, 6, GOLD);
    row(-2, 2, 3, CREAM); row(-1, 2, 2, CREAM);
  }
  if (id === 'threed') {
    row(-4, 0, 9, CREAM); row(-3, -5, 9, CREAM); row(-2, -5, 0, CREAM); row(2, 0, 9, CREAM);
    for (let y = -2; y <= 1; y++) { row(y, 0, 0, CREAM); row(y, 1, 4, '#E8182A'); row(y, 5, 5, CREAM); row(y, 6, 8, '#18B8E8'); row(y, 9, 9, CREAM); }
    row(-2, 1, 1, '#FF9AA2'); row(-2, 6, 6, '#C4F4FF');
  }
  if (id === 'starshades') {
    row(-2, -5, 0, '#C97A12');
    row(-6, 4, 4, YELLOW); row(-5, 4, 4, YELLOW); row(-4, 3, 5, YELLOW); row(-3, -1, 9, YELLOW); row(-2, 0, 8, YELLOW);
    row(-1, 1, 7, YELLOW); row(0, 2, 6, YELLOW); row(1, 1, 7, YELLOW); row(2, 1, 2, YELLOW); row(2, 6, 7, YELLOW);
    row(-3, 3, 5, '#8A4A08'); row(-2, 2, 6, '#8A4A08'); row(-1, 3, 5, '#8A4A08'); row(0, 3, 5, '#8A4A08');
    row(-2, 3, 3, '#FFFFFF');
  }
  if (id === 'swirl') {
    row(-2, -5, 0, DARK);
    for (let y = -5; y <= 4; y++) for (let x = -1; x <= 9; x++) {
      const dx = x - 4, dy = y + 0.5, r = Math.hypot(dx, dy);
      if (r > 5.2) continue;
      // one arm of a spiral that turns a sixth of a circle per frame
      const turn = ((Math.atan2(dy, dx) - k * Math.PI / 3) / (2 * Math.PI) + r / 3.4 + 2) % 1;
      row(y, x, x, r > 4.3 ? DARK : turn < 0.5 ? '#7A3FB8' : '#FFFFFF');
    }
  }
  if (id === 'diamond') {
    row(-3, -5, -1, '#E9FBFF'); row(-2, -5, -1, '#6FC4F0');
    // a cut gem: dark edge, flat top, facets to a point; the light walks over the facets
    const ICE = ['#FFFFFF', '#BFEFFF', '#6FC4F0'];
    [[-5, 1, 8], [-4, 0, 9], [-3, -1, 10], [-2, -1, 10], [-1, 0, 9], [0, 1, 8], [1, 2, 7], [2, 3, 6], [3, 4, 5]].forEach(([y, x0, x1]) => {
      for (let x = x0; x <= x1; x++) {
        const edge = x === x0 || x === x1 || y === -5;
        const facet = y < -2 ? Math.floor((x + 1) / 3) : Math.floor((x - 4.5) / Math.max(1.2, 3 - (y + 2) * 0.4)) + 3;
        row(y, x, x, edge ? '#1F5FA8' : y === -2 ? '#3A8FD0' : ICE[(facet + k) % 3]);
      }
    });
    // a sparkle that jumps between the corners
    const [sx, sy] = [[1, -5], [9, -4], [6, 1]][k % 3];
    for (const [x, y] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) row(sy + y, sx + x, sx + x, '#FFFFFF');
  }
}

// ---------------------------------------------------------------------------
// Kits: colour of the top at (u, v) from its top left corner; null keeps the plain colour.
// k = run frame, h = height of the top, front = pixels to the chest edge of that
// row (0 = the edge itself), sleeve = this pixel is on a sleeve
// ---------------------------------------------------------------------------

const PATTERNS = {
  hoops: (u, v) => v % 6 >= 3 ? '#173A8C' : null,
  checkers: (u, v) => (Math.floor(u / 3) + Math.floor(v / 3)) % 2 ? '#1A1C22' : null,
  wildfire: (u, v, k, h) => {
    // flame tongues climbing from the waist, moving with every step
    const up = h - v, tongue = 6 + 5 * Math.abs(Math.sin(u * 0.75 + (k % 3))) + noise(u, k) * 3;
    if (up > tongue) return null;
    return up < tongue * 0.4 ? '#FFC93C' : up < tongue * 0.75 ? '#F26B1D' : '#E8380D';
  },
  galaxy: (u, v, k) => {
    const n = noise(u, v);
    if (n > 0.93) return (k + Math.floor(n * 1000)) % 3 ? '#FFFFFF' : '#8FD0FF';      // twinkling stars
    const cloud = Math.sin(u * 0.5 + v * 0.35) + Math.sin(v * 0.6 - u * 0.2);
    return cloud > 1.1 ? '#D9468F' : cloud > 0.4 ? '#7A3FB8' : null;
  },
  camo: (u, v) => {
    const blob = Math.sin(u * 0.55 + v * 0.3) + Math.sin(v * 0.7 - u * 0.25 + 2) + noise(u >> 1, v >> 1) * 0.6;
    return blob > 1.2 ? '#2E3A22' : blob > 0.35 ? '#4A5A32' : blob < -0.9 ? '#A89A5E' : null;
  },
  tiedye: (u, v) => {
    const dx = u - 9, dy = v - 13;
    const ring = Math.hypot(dx, dy) * 0.32 + Math.atan2(dy, dx) / (Math.PI * 2) * 5;
    return ['#E8380D', '#FFC93C', '#3BA55C', '#2F6BF0', '#D9468F'][((Math.floor(ring) % 5) + 5) % 5];
  },
  tuxedo: (u, v, k, h, front, sleeve) => {
    if (sleeve) return null;
    const open = 7 - Math.floor(Math.max(0, v - 6) / 4);                              // shirt narrows to the waist
    if (front < open && v > 2) return v % 4 === 1 && front === 2 ? '#1A1C22' : '#F5F0EB';
    return front === open || front === open + 1 ? '#5B6070' : null;                   // lapel
  },
  skeleton: (u, v, k, h, front) => {
    if (v < 4) return null;
    if (v < h * 0.62) return (v + Math.floor((front + 20) / 5)) % 4 < 2 ? '#F5F0EB' : null;      // ribs, also over the sleeve
    return front > 5 && front < 9 && v % 3 ? '#F5F0EB' : null;                          // lower spine
  },
  neongrid: (u, v, k, h) => {
    if ((v + k) % 6 === 0) return '#FF3D9A';                                           // lines roll with every step
    if (u % 5 === 2) return '#3DE8FF';
    return v > h * 0.6 ? '#3A1E7A' : null;
  }
};
export const kitPattern = id => PATTERNS[id] || null;

/** Parts of a kit that sit at the neck: the bow tie of the tuxedo. (fx, fy) = head centre. */
const BOW = ['rr...rr', 'rrrDrrr', 'rrrDrrr', 'rr...rr'];
export function paintNeck(id, fx, fy, put) {
  if (id !== 'tuxedo') return;
  BOW.forEach((row, y) => [...row].forEach((c, x) => {
    if (c !== '.') put(fx - 4 + x, fy + 10 + y, tonesFor(c === 'D' ? '#8B0F2A' : '#E8182A')[1]);
  }));
}

// ---------------------------------------------------------------------------
// Shoes: changes to the finished frame `f`
//   f = {size, solid, tag, leg, sole, tones, put(x, y, rgb, tag)}; leg and sole hold the side (TAG) or 0
// ---------------------------------------------------------------------------

export function reshapeShoes(id, f, k) {
  if (id === 'cushion') growSole(f, [tonesFor('#8FD0FF')]);
  if (id === 'hightop') addCollar(f, 4, tonesFor('#FFC93C'), tonesFor(CREAM));
  if (id === 'winged') {
    addCollar(f, 2, tonesFor(CREAM), tonesFor(GOLD));
    addWings(f, k);
  }
  if (id === 'rocket') {
    addCollar(f, 5, tonesFor('#2A2C36'), tonesFor('#FFC93C'));
    // jets under the soles: white-hot, yellow, orange, red, flickering more towards the tip
    growSole(f, ['#FFF2C4', '#FFC93C', '#F58A1F', '#E8380D', '#E8380D'].map(c => Array(8).fill(tonesFor(c)[1])),
      (x, y, step) => noise(x, y, k) > step * 0.17);
  }
  if (id === 'bunny') {
    addCollar(f, 3, tonesFor('#FFB3CF'), tonesFor('#FFFFFF'));
    addEars(f, k);
  }
  if (id === 'lightup') {
    // the lights run along the sole
    const lights = ['#FF2A6D', '#FFD93C', '#2EF08A', '#2FB8F0'].map(tonesFor);
    growSole(f, [lights[0]]);
    for (let i = 0; i < f.sole.length; i++) {
      if (f.sole[i]) f.put(i % f.size, Math.floor(i / f.size), lights[(Math.floor((i % f.size) / 3) + k) % 4][f.sole[i] === TAG.shoeNear ? 1 : 4], f.sole[i]);
    }
  }
  if (id === 'moonboots') {
    const silver = tonesFor('#C9D1DE'), orange = tonesFor('#F26B1D');
    addCollar(f, 11, step => step === 3 || step === 4 || step === 8 ? orange : silver, tonesFor('#FFFFFF'));
    growSole(f, [tonesFor('#3A3D4A'), tonesFor('#3A3D4A')]);
  }
  if (id === 'lava') {
    addCollar(f, 4, tonesFor('#33262A'), tonesFor('#F26B1D'));
    const glow = ['#FFC93C', '#F26B1D', '#E8380D'].map(tonesFor);
    for (let i = 0; i < f.tag.length; i++) {
      const x = i % f.size, y = Math.floor(i / f.size);
      if ((f.tag[i] !== TAG.shoeNear && f.tag[i] !== TAG.shoeFar) || f.sole[i]) continue;
      if ((x * 2 + y * 3) % 7 === 0 || (x - y * 2 + 90) % 9 === 0) f.put(x, y, glow[(x + y + k) % 3][1], f.tag[i]);         // cracks
    }
    // melting drops under the sole
    growSole(f, ['#FFC93C', '#F26B1D', '#E8380D', '#8B0F0A'].map(c => Array(8).fill(tonesFor(c)[1])),
      (x, y, step) => step === 0 || noise(x, k) > step * 0.27);
  }
}

const around = (i, size) => [i - 1, i + 1, i - size, i + size];

/** The lowest `height` pixels of the leg next to the shoe become shoe, with a rim on top. `main` can differ per step. */
function addCollar(f, height, main, rim) {
  let edge = [];
  for (let i = 0; i < f.tag.length; i++) if ((f.tag[i] === TAG.shoeNear || f.tag[i] === TAG.shoeFar) && !f.sole[i]) edge.push(i);
  for (let step = 1; step <= height; step++) {
    const next = new Map();
    for (const i of edge) for (const n of around(i, f.size)) if (f.leg[n] && f.leg[n] === f.tag[i]) next.set(n, f.leg[n]);
    for (const [n, side] of next) f.put(n % f.size, Math.floor(n / f.size), (step === height ? rim : typeof main === 'function' ? main(step) : main)[f.tones[n]], side);
    edge = [...next.keys()];
  }
}

/** Grow the sole away from the foot, one pixel per entry of `layers` (tones each). keep(x, y, step) can leave gaps. */
function growSole(f, layers, keep = () => true) {
  const {size} = f;
  layers.forEach((tones, step) => {
    const add = [];
    for (let y = 1; y < size - 4; y++) for (let x = 1; x < size - 1; x++) {
      const i = y * size + x;
      if (f.solid[i]) continue;
      const from = around(i, size).find(n => f.sole[n]);
      if (from === undefined) continue;
      // Only on the ground side: nothing but sole may touch the new pixel.
      let clear = true;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const n = i + dy * size + dx;
        if (f.solid[n] && !f.sole[n]) clear = false;
      }
      if (clear && keep(x, y, step)) add.push([x, y, f.sole[from]]);
    }
    for (const [x, y, side] of add) {
      f.put(x, y, tones[side === TAG.shoeNear ? 1 : 2], side);
      f.sole[y * size + x] = side;
    }
  });
}

/** A small feathered wing at the back of each ankle; it flaps with the stride. */
const WING = [[0, -3, -1], [-1, -5, -1], [-2, -7, -1], [-3, -8, -2], [-4, -9, -4], [-5, -9, -6]];
function addWings(f, k) {
  for (const side of [TAG.shoeFar, TAG.shoeNear]) {
    // the ankle: the back edge of the shoe where it meets the leg
    let ax = Infinity, ay = 0;
    for (let i = f.size; i < f.tag.length - f.size; i++) {
      if (f.tag[i] !== side || f.sole[i] || !around(i, f.size).some(n => f.leg[n] === side)) continue;
      const x = i % f.size;
      if (x < ax) { ax = x; ay = Math.floor(i / f.size); }
    }
    if (ax === Infinity) continue;
    const lift = (k + (side === TAG.shoeFar ? 3 : 0)) % 6 < 3 ? 1 : 0.6;
    const t = tonesFor(CREAM);
    for (const [y, x0, x1] of WING) for (let x = x0; x <= x1; x++) {
      const feather = (x - y) % 3 === 0;
      f.put(ax + x + 1, ay + Math.round(y * lift), t[side === TAG.shoeFar || feather ? 2 : x === x0 ? 0 : 1], side);
    }
  }
}

/** Two floppy ears and an eye on each slipper, in front of the ankle. */
function addEars(f, k) {
  const white = tonesFor('#FFFFFF'), pink = tonesFor('#FF7FAE');
  for (const side of [TAG.shoeFar, TAG.shoeNear]) {
    const shoe = [];
    for (let i = 0; i < f.tag.length; i++) if (f.tag[i] === side && !f.sole[i]) shoe.push([i % f.size, Math.floor(i / f.size)]);
    if (!shoe.length) continue;
    // the toe is the end furthest from the leg
    const nearLeg = shoe.filter(([x, y]) => around(y * f.size + x, f.size).some(n => f.leg[n] === side));
    const mean = (list, n) => list.reduce((sum, p) => sum + p[n], 0) / (list.length || 1);
    const ax = mean(nearLeg, 0), ay = mean(nearLeg, 1);
    const [tx, ty] = shoe.reduce((far, p) => Math.hypot(p[0] - ax, p[1] - ay) > Math.hypot(far[0] - ax, far[1] - ay) ? p : far);
    const x0 = Math.round(tx * 0.62 + ax * 0.38), y0 = Math.round(ty * 0.62 + ay * 0.38);
    const flat = Math.abs(tx - ax) > Math.abs(ty - ay) * 0.6, flop = (k + (side === TAG.shoeFar ? 3 : 0)) % 3 === 0 ? 1 : 0;
    const main = side === TAG.shoeNear ? 1 : 2;
    // ears stand away from the foot: up on a flat foot, forward on a hanging one
    for (const e of [0, 3]) for (let n = 2; n <= 8; n++) for (let w = 0; w < 2; w++) {
      const bend = n > 6 ? flop + 1 : 0;
      const [x, y] = flat ? [x0 - e + w - bend, y0 - n] : [x0 + n, y0 - e + w + bend];
      f.put(x, y, (w && n > 3 && n < 8 ? pink : white)[main], side);
    }
    f.put(Math.round(tx * 0.85 + ax * 0.15) , Math.round(ty * 0.85 + ay * 0.15) - (flat ? 1 : 0), [26, 28, 34], side);
  }
}
