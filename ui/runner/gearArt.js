// Pixel art for the gear in services/gear.js, painted onto one frame of the
// runner while ui/runner/avatar.js puts it together. No sprite sheets: shoes
// reshape the shoe pixels of the runner art, hats and glasses are measured from
// the head, kits paint a pattern on the top. So every item follows all 6 run
// frames, 5 body stages and any character by itself.

import {collectionHat, collectionPrint, stampGear} from './collectionArt.js';
import {tonesFor} from '../../services/avatar.js';

/** Marks which item a pixel belongs to, so the Shop can lift an item off the runner. */
export const TAG = {shoeNear: 1, shoeFar: 2, hat: 3, glasses: 4, held: 5};

/** Small fixed "random" number, 0 to 1, for a pixel. */
export const noise = (...n) => {
  const v = Math.sin(n.reduce((sum, x, i) => sum + x * (12.9898 + i * 65.233), 1.7)) * 43758.5453;
  return v - Math.floor(v);
};

// ---------------------------------------------------------------------------
// Hats: [y, first x, last x, colour] rows measured from the head centre.
// Optional: dots, shade, paint (colour per pixel), moving (dots that change with the run frame)
// ---------------------------------------------------------------------------

const BLUE = '#2F6BF0', CREAM = '#F5F0EB', GOLD = '#F5A623', TAN = '#B0763C', STEEL = '#8A8F9E';
const YELLOW = '#FFD93C', RED = '#E8380D', GREEN = '#3BA55C', DARK = '#2A2C36', PURPLE = '#5B2FA8';
const HATS = {
  pacevisor: {
    rows: [[-9,-10,7,'#132947'],[-8,-10,8,'#1FCEE3'],[-7,-10,8,'#98FBFF'],
      [-6,-10,13,CREAM],[-5,-9,16,CREAM],[-4,7,16,'#007E98']],
    dots: [[-4,-8,RED],[-3,-8,RED],[-4,-7,RED]]
  },
  headlamp: {
    rows: [[-10,-10,8,DARK],[-9,-10,9,RED],[-8,-10,9,'#FFB02C'],[-7,-10,9,CREAM],
      [-6,-10,9,DARK],[-13,4,9,DARK],[-12,3,10,DARK],[-11,3,10,GOLD],
      [-10,3,10,CREAM],[-9,3,10,CREAM],[-8,3,10,YELLOW],[-7,3,10,GOLD],[-6,4,9,DARK]],
    moving: k => [[10,-10,'#FFFFFF'],[12 + k % 2,-10,'#FFE058']]
  },
  suncrest: {
    hidesHair: -6,
    rows: Array.from({length: 13}, (_, i) => {
      const span = 2 + Math.min(9, i * 2);
      return [i - 17, -span, span - 1, i > 9 ? GOLD : '#AA240D'];
    }),
    paint: (x, y) => Math.hypot(x, y + 8) < 3 ? '#FFF2C3'
      : Math.abs(x) % 5 <= (y + 17) / 4 ? '#FFBF2F' : '#FF5C16',
    dots: [[-7,-16,GOLD],[7,-16,GOLD],[-1,-18,YELLOW],[0,-18,GOLD]]
  },
  victorywings: {
    hidesHair: -5,
    rows: [[-16,-5,3,GOLD],[-15,-7,5,GOLD],[-14,-8,7,DARK],[-13,-9,7,DARK],
      ...Array.from({length: 8}, (_, i) => [i-12,-10,8,i > 5 ? RED : DARK]),
      [-16,-15,-14,RED],[-15,-15,-12,RED],[-14,-14,-10,GOLD],[-13,-13,-8,RED],
      [-12,-16,-6,GOLD],[-11,-15,-5,RED],[-10,-13,-4,GOLD],[-9,-12,-5,RED],
      [-8,-10,-5,GOLD],[-7,-9,-6,CREAM]],
    paint: (x, y) => x >= 0 && x <= 3 ? x === 1 ? YELLOW : GOLD : null,
    dots: [[-7,-9,CREAM],[-6,-9,CREAM],[-7,-8,CREAM]]
  },
  clubcap: {
    hidesHair: -5,
    rows: [
      [-15, -3, -1, GOLD], [-14, -5, 1, RED], [-13, -7, 4, RED], [-12, -8, 5, RED],
      [-11, -9, 6, RED], [-10, -9, 7, RED], [-9, -10, 7, RED], [-8, -10, 8, RED],
      [-7, -10, 8, '#7A1018'], [-6, -10, 15, '#7A1018'], [-5, -10, -5, '#7A1018'],
      [-5, 4, 16, CREAM], [-4, 9, 16, RED]
    ],
    paint: (x, y) => x === -3 && y < -7 ? '#FF7941' : null,
    dots: [[1,-11,CREAM],[2,-11,CREAM],[3,-11,CREAM],[2,-10,CREAM],[2,-9,CREAM],[2,-8,CREAM]]
  },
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
  }
};

/** Hair above this line (from the head centre) is tucked into the hat; null = the hat hides none. */
export const hatHides = id => HATS[id]?.hidesHair ?? collectionHat(id);

/** Paint hat `id`. (fx, fy) = head centre; put(x, y, rgb, tag) sets a pixel. */
export function paintHat(id, fx, fy, k, put) {
  if (stampGear(id, fx, fy, put, TAG.hat)) return;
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
  if (stampGear(id, fx, fy, put, TAG.glasses)) return;
  const row = (y, x0, x1, c) => { for (let x = x0; x <= x1; x++) put(fx + x, fy + y, tonesFor(c)[1], TAG.glasses); };
  if (id === 'icerounds') {
    row(-2,-7,7,'#98FBFF');
    for (let y = -4; y <= 4; y++) {
      const w = Math.round(Math.sqrt(18 - y*y));
      row(y,4-w,4+w,'#132947');
      if (w > 1) row(y,5-w,3+w,Math.abs(y) < 2 ? '#1FCEE3' : '#007E98');
    }
    row(-2,4,6,CREAM); row(-1,3,4,CREAM);
  }
  if (id === 'reflectors' || id === 'solarshield' || id === 'goldvector') {
    const sun = id === 'solarshield', gold = id === 'goldvector';
    row(-2,-7,9,gold ? DARK : GOLD);
    row(-1,-6,1,RED);
    for (let y = -1; y <= 3; y++) {
      const left = (sun ? -2 : 0) + Math.max(0,y), right = 9 - Math.max(0,y-1);
      row(y,left,right,gold ? DARK : sun ? '#AA240D' : '#FFB02C');
      if (y < 3) row(y,left+1,right-1,gold ? '#FFBE18' : sun ? '#FF5C16' : '#84111F');
    }
    row(-1,5,7,CREAM); row(0,4,5,CREAM);
    if (!sun && !gold) row(1,3,6,'#F44C11');
  }
  if (id === 'emberpilots') {
    row(-2, -6, 8, GOLD); row(-1, -5, 0, '#7A1018');
    row(-1, 1, 8, '#FFBF45'); row(0, 1, 8, GOLD); row(1, 2, 7, GOLD); row(2, 3, 6, GOLD);
    row(-1, 2, 7, '#7A1018'); row(0, 2, 7, '#DC2D10'); row(1, 3, 6, '#FF6438');
    row(-1, 5, 6, CREAM); row(0, 4, 4, CREAM);
  }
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
  if (id === 'starshades') {
    row(-2, -5, 0, '#C97A12');
    row(-6, 4, 4, YELLOW); row(-5, 4, 4, YELLOW); row(-4, 3, 5, YELLOW); row(-3, -1, 9, YELLOW); row(-2, 0, 8, YELLOW);
    row(-1, 1, 7, YELLOW); row(0, 2, 6, YELLOW); row(1, 1, 7, YELLOW); row(2, 1, 2, YELLOW); row(2, 6, 7, YELLOW);
    row(-3, 3, 5, '#8A4A08'); row(-2, 2, 6, '#8A4A08'); row(-1, 3, 5, '#8A4A08'); row(0, 3, 5, '#8A4A08');
    row(-2, 3, 3, '#FFFFFF');
  }
}

// ---------------------------------------------------------------------------
// Kits: colour of the top at (u, v) from its top left corner; null keeps the plain colour
// ---------------------------------------------------------------------------

const PATTERNS = {
  bib42: (u, v, k, h) => {
    const y = v - Math.round(h / 2), x = u - 5;
    if (Math.abs(y) === 5) return '#1FCEE3';
    if (x < 0 || x > 12 || Math.abs(y) > 4) return null;
    const digits = ['10010011111','10010000001','11110011111','00010010000','00010011111'];
    return digits[y + 2]?.[x - 1] === '1' ? '#132947' : '#FFF9EA';
  },
  nightstripes: (u, v, k, h) => {
    const t = u + Math.round(v * .8) - Math.round(h * .77);
    return t === 0 ? CREAM : t === 1 || t === 4 || t === 7 ? '#F44C11' : t > 0 && t < 8 ? '#84111F' : null;
  },
  goldv: (u, v, k, h) => {
    const line = Math.abs(u - 11) + v - Math.round(h * .69);
    return line === 0 ? CREAM : line === 3 || line < 0 ? '#FFBE18' : null;
  },
  sunburst: (u, v, k, h) => {
    const x = u - 11, y = v - Math.round(h * .48), d = Math.hypot(x, y);
    if (d > 6 && d < 10 && Math.abs(Math.sin(6 * Math.atan2(y, x))) < .33) return GOLD;
    return d < 3 ? '#FFF2C3' : d < 5 ? '#FFBF2F' : d < 7 ? '#FF5C16' : null;
  },
  clubsash: (u, v, k, h) => {
    const offset = Math.abs(u + v * 0.81 - h * 0.88);
    return offset <= 2 ? '#FFF3DC' : offset <= 3 ? '#FFBF45' : null;
  },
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
  }
};
export const kitPattern = id => PATTERNS[id] || collectionPrint(id);

// ---------------------------------------------------------------------------
// Shoes: changes to the finished frame `f`
//   f = {size, solid, tag, leg, sole, tones, put(x, y, rgb, tag)}; leg and sole hold the side (TAG) or 0
// ---------------------------------------------------------------------------

export function reshapeShoes(id, f, k) {
  if (id === 'aquawaffle') {
    paintShoe(f, (u,v) => u < .22 || Math.abs(u - .58 + v * .05) < .13 ? '#1FCEE3' : CREAM, () => '#132947');
  }
  if (id === 'duskfoam') {
    paintShoe(f, (u,v) => u < .25 || v === 2 ? '#F44C11' : '#FFF6D9', () => '#FFB02C');
    growSole(f, [tonesFor('#242538')]);
  }
  if (id === 'goldlaces') {
    paintShoe(f, (u,v) => u < .2 || (u < .7 && v % 2 === 0) ? '#FFBE18' : '#433044', () => GOLD);
    addCollar(f, 2, tonesFor('#433044'), tonesFor(GOLD));
  }
  if (id === 'solarair') {
    paintShoe(f, (u,v) => u > .7 || v === 1 ? '#FFBF2F' : '#FF5C16', () => '#FFF2C3');
    growSole(f, [tonesFor('#AA240D')]);
  }
  if (id === 'relayhighs') {
    paintShoe(f, (u, v) => u < 0.27 || Math.abs(u - 0.51) + Math.abs(v - 2) * 0.09 < 0.17
      ? '#DC2D10' : u < 0.65 && v === 4 ? '#FFBF45' : '#FFF3DC', () => '#FFF3DC');
    addCollar(f, 4, step => tonesFor(step === 3 ? '#FFBF45' : '#DC2D10'), tonesFor('#7A1018'));
    growSole(f, [tonesFor('#360E20')]);
  }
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
  if (id === 'emberhigh') {
    // red and white high-top: black collar, red heel, laces and toe, the app's habit tick on the side, flame fin on the heel
    addCollar(f, 8, step => tonesFor(step < 6 ? '#E03B45' : '#3A3A40'), tonesFor('#3A3A40'));
    paintShoe(f, (u, v) => v === [1, 0, 1, 2][Math.round((u - 0.38) * 13)] ? '#1A1C22' : u > 0.8 || u < 0.22 ? '#E03B45' : null,
      u => u < 0.12 ? '#E03B45' : u < 0.22 ? '#F2742E' : u < 0.32 ? '#FFC046' : '#FFFFFF');
    growSole(f, [tonesFor('#3A3A40')]);
    addFin(f, k);
  }
}

/**
 * Colour the shoes by place. upper(u, v) and sole(u, layer) return a colour or null:
 * u = 0 at the heel to 1 at the toe, v = pixels above the sole, layer = 0 for the
 * lowest sole pixels. Works at every angle of the foot.
 */
function paintShoe(f, upper, sole) {
  for (const side of [TAG.shoeFar, TAG.shoeNear]) {
    const points = [], ankle = [0, 0, 0];
    for (let i = f.size; i < f.tag.length - f.size; i++) {
      if (f.tag[i] !== side) continue;
      const x = i % f.size, y = Math.floor(i / f.size);
      points.push({x, y, sole: f.sole[i] === side, tone: f.tones[i]});
      if (around(i, f.size).some(n => f.leg[n] === side)) { ankle[0] += x; ankle[1] += y; ankle[2]++; }
    }
    const soles = points.filter(p => p.sole);
    if (!soles.length || !ankle[2]) continue;
    const ax = ankle[0] / ankle[2], ay = ankle[1] / ankle[2];
    const far = (from) => soles.reduce((best, p) => Math.hypot(p.x - from.x, p.y - from.y) > Math.hypot(best.x - from.x, best.y - from.y) ? p : best);
    const toe = far({x: ax, y: ay}), heel = far(toe);
    const length = Math.hypot(toe.x - heel.x, toe.y - heel.y) || 1;
    const dx = (toe.x - heel.x) / length, dy = (toe.y - heel.y) / length;
    const up = Math.sign((ax - heel.x) * dy - (ay - heel.y) * dx) || 1;            // which side of the sole the foot is on
    const height = p => ((p.x - heel.x) * dy - (p.y - heel.y) * dx) * up;
    const top = Math.max(...soles.map(height)), low = Math.min(...soles.map(height));
    for (const p of points) {
      const u = ((p.x - heel.x) * dx + (p.y - heel.y) * dy) / length;
      const v = Math.max(0, Math.round(height(p) - top));
      const colour = p.sole ? sole(u, Math.round(height(p) - low)) : v > 5 ? null : upper(u, v);      // a high collar keeps its own colours
      if (!colour) continue;
      const t = tonesFor(colour);
      f.put(p.x, p.y, t[side === TAG.shoeFar ? 2 : p.sole ? 1 : p.tone], side);
      if (p.sole) f.sole[p.y * f.size + p.x] = side;
    }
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

/** A small flame that blows back from each heel and flickers with the stride. */
const FIN = [[-2, -5, -5, '#E8481D'], [-1, -5, -3, '#E8481D'], [0, -4, 0, '#FF7A3D'], [1, -2, 0, '#FFC046'], [2, -3, 0, '#FFC046'], [3, -1, 0, '#FF7A3D']];
function addFin(f, k) {
  for (const side of [TAG.shoeFar, TAG.shoeNear]) {
    let ax = Infinity, ay = 0;
    for (let i = f.size; i < f.tag.length - f.size; i++) {
      if (f.tag[i] !== side || f.sole[i] || !around(i, f.size).some(n => f.leg[n] === side)) continue;
      if (i % f.size < ax) { ax = i % f.size; ay = Math.floor(i / f.size); }
    }
    if (ax === Infinity) continue;
    // a foot kicked up behind has its sole above the ankle: no fin there
    let sum = 0, count = 0;
    for (let i = 0; i < f.sole.length; i++) if (f.sole[i] === side) { sum += Math.floor(i / f.size); count++; }
    if (sum / count < ay) continue;
    for (const [y, x0, x1, colour] of FIN) for (let x = x0 + (y < 0 ? k % 2 : 0); x <= x1; x++) f.put(ax + x, ay + y, tonesFor(colour)[side === TAG.shoeFar ? 2 : 1], side);
  }
}
