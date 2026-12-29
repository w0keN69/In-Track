// Home Straight, the standard stadium surface. The ground is a single plane.
// Each scanline represents the same stretch of track at a different depth.
// Bake the paint once, then scroll integer source rectangles with no resampling.
import {mix} from './tracks.js';

export const LANE_EDGES = [89, 99, 112, 130, 152];
export const RUNNER_GROUND = 120, RIVAL_LIFT = 13;
const TOP = LANE_EDGES[0];
const WIDTH = 256, HEIGHT = 144;
const REPEAT = 280; // 20 m of paint at the runner's depth
const MIDDLE = WIDTH / 2;

// Project one repeat onto the screen. A stripe at x=128 stays straight at every
// depth. Away from centre the top converges and the bottom fans out.
export function periodAt(y) {
  return REPEAT + (y - RUNNER_GROUND) * 2;
}

export function rowStart(scroll, period) {
  const offset = Math.floor((scroll % REPEAT) * period / REPEAT) - MIDDLE;
  return (offset % period + period) % period;
}

// Bold athletics numerals, horizontally stretched and pitched onto the rubber.
const NUMBERS = [
  [12,28,12,12,12,12,30],
  [30,51,3,6,12,24,63],
  [62,3,6,28,6,3,62],
  [7,15,27,51,63,3,3]
];

export function makeStraight(colors, makeCanvas, px, seeded) {
  const rubber = colors.lane;
  const far = colors.boards.fill;
  const rnd = seeded(194);
  const tile = makeCanvas(REPEAT, HEIGHT - TOP);
  const g = tile.getContext('2d');
  const paint = (x, y, c, w, h) => px(g, x, y - TOP, c, w, h);
  for (let i = 0; i < 4; i++) {
    const y = LANE_EDGES[i], h = LANE_EDGES[i + 1] - y;
    const base = mix(rubber.fill, far, [0.23, 0.10, 0.01, 0.24][i]);
    const shade = mix(base, far, 0.18);
    const light = mix(base, colors.shine, 0.54);
    const line = mix(rubber.line, base, [0.27, 0.12, 0, 0.06][i]);
    // Worn running paths, edge shadow and little grains of rubber.
    paint(0, y, base, REPEAT, h);
    paint(0, y + 1, shade, REPEAT, 2);
    paint(0, y + Math.floor(h / 3), mix(base, light, 0.42), REPEAT, Math.floor(h / 3));
    paint(0, y + h - 2, light, REPEAT, 2);
    for (let n = 0; n < h * 14; n++) {
      const c = n % 4 ? mix(base, rubber.grain[n % 3], 0.65) : shade;
      paint(Math.floor(rnd() * REPEAT), y + 1 + Math.floor(rnd() * (h - 1)), c, n % 11 ? 1 + n % 2 : 5);
    }
    paint(0, y, line, REPEAT, i < 2 ? 1 : 2);
    paint(0, y + (i < 2 ? 1 : 2), mix(base, far, 0.32), REPEAT);
    // Registration marks and exchange-zone triangles, clear of the shoe paths.
    for (let x = 36; x < REPEAT; x += 70) {
      paint(x, y + 1, line, 2, i < 2 ? 2 : 3);
    }
    for (let j = 0; j < 3; j++) {
      paint(176 + j * 3, y + 2 + j, rubber.mark, 10 - j * 3);
      paint(246 - j, y + h - 2 - j, mix(line, base, 0.24), 10 - j * 3);
    }
    // White transverse stripe and stencil on its approach side.
    paint(85, y, line, 3, h);
    const nh = [6, 9, 12, 12][i], nw = [10, 13, 15, 18][i];
    for (let j = 0; j < nh; j++) {
      const bits = NUMBERS[i][Math.round(j * 6 / (nh - 1))];
      const left = 77 - nw + Math.round((nh / 2 - j) * 0.38);
      for (let x = 0; x < nw; x++) {
        if (bits & (32 >> Math.floor(x * 6 / nw))) paint(left + x, y + Math.ceil((h - nh + 1) / 2) + j, line);
      }
    }
  }

  const rows = makeCanvas(WIDTH + periodAt(HEIGHT), HEIGHT - TOP);
  const k = rows.getContext('2d');
  k.imageSmoothingEnabled = false;
  const periods = [];
  for (let j = 0; j < rows.height; j++) {
    const period = periodAt(TOP + j);
    periods.push(period);
    for (let x = 0; x < rows.width; x += period) {
      k.drawImage(tile, 0, j, REPEAT, 1, x, j, period, 1);
    }
  }
  // Scattered highlights stay under the sun as the texture travels past.
  const sheen = makeCanvas(WIDTH, HEIGHT - TOP);
  const s = sheen.getContext('2d');
  s.fillStyle = colors.sun[0];
  for (let j = 0; j < rows.height; j++) {
    const span = 37 + j;
    for (let x = -span; x <= span; x++) {
      const weight = 1 - Math.abs(x) / span;
      s.globalAlpha = weight * (rnd() < 0.08 ? 0.27 : 0.12) * (1 - j / 73);
      s.fillRect(172 + x, j, 1, 1);
    }
  }
  return {rows, periods, sheen};
}

export function drawStraight(g, surface, scroll) {
  const {rows, periods, sheen} = surface;
  for (let j = 0; j < periods.length; j++) {
    g.drawImage(rows, rowStart(scroll, periods[j]), j, WIDTH, 1, 0, TOP + j, WIDTH, 1);
  }
  g.drawImage(sheen, 0, TOP);
}
