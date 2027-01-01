// Trails from the Shop, drawn straight into the scene behind the runner, so they
// move smoothly and can grow out while being tried on. Flat rectangles only:
// cheap enough for low-end phones. (The Marathon and Iron Man trails are part of
// their rank kit and are drawn by avatar.js.)

import {drawCollectionTrail} from './collectionTrails.js';
import {noise} from './gearArt.js';

const REACH = 92;     // how far a full trail stretches behind the runner, in art pixels

const rect = (g, x, y, c, w = 1, h = 1) => {
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), w, h);
};

/** Draw trail `id`; (x, y) is the runner's lower back, t seconds, grow 0..1 how much of it is out. */
export function drawGearTrail(g, id, x, y, t, grow = 1) {
  if (!(grow > 0)) return;
  if (TRAILS[id]) TRAILS[id](g, x, y, t, grow);
  else drawCollectionTrail(g, id, x, y, t, grow);
}

/** Bits that leave the runner and fade out behind: calls draw(i, p, x, y), p = 0 at the runner, 1 at the end. */
function drift(count, speed, spread, x, y, t, grow, draw) {
  for (let i = 0; i < count; i++) {
    const p = (t * speed * (0.8 + noise(i) * 0.5) + noise(i, 50)) % 1;
    draw(i, p, Math.round(x + 4 - p * REACH * grow), y + (noise(i, 9) - 0.5) * (spread + p * 14));
  }
}

const STAR = ['#FFFFFF', '#FFE27A', '#F9B8FF', '#FFE27A'];
const RAINBOW = ['#E8380D', '#F58A1F', '#FFD93C', '#3BA55C', '#2F6BF0', '#8A4FD0'];

const TRAILS = {
  slipstream(g, x, y, t, grow) {
    for (let i = 83; i >= 0; i--) {
      const u = i / 83, dx = x - i * grow;
      const v = Math.sin(i * .13 - t * 9) * u * 8;
      const wave = y + (v + Math.sin(i * .23 - t * 9) * 3) * grow;
      rect(g, dx, wave, '#132947', 2, Math.round(8 - 7*u));
      rect(g, dx, wave - 2, '#1FCEE3', 2, Math.round(6 - 4*u));
      rect(g, dx, wave - 2, '#FFF9EA', 2);
      if (i % 4 === 0) rect(g, dx, y + v + 8, '#98FBFF', 1, 2);
    }
  },
  splittimes(g, x, y, t, grow) {
    for (let j = 0; j < 8; j++) {
      const dx = x - (j * 17 + t * 110) % 78 * grow, dy = y + (j * 4 - 14) * grow;
      rect(g, dx - 15 * grow, dy, j % 2 ? '#FFB02C' : '#F44C11', Math.ceil(14 * grow), 2);
      rect(g, dx - 3 * grow, dy, '#FFF6D9', 4, 2);
    }
  },
  solarorbit(g, x, y, t, grow) {
    for (let j = 0; j < 3; j++) for (let i = 0; i < 84; i++) {
      const dy = Math.sin(t * 9 + i * .09 + j * 2.095) * (3 + i * .105);
      const px = x - i * grow, py = y + dy * grow;
      rect(g, px, py, ['#FF9C16', '#FF5C16', '#FFBF2F'][j], 2, 2);
      if ((i + Math.floor(t * 28) + j * 7) % 24 === 0) {
        rect(g, px, py - 2, '#FFF2C3', 1, 5);
        rect(g, px - 2, py, '#FFF2C3', 5);
      }
    }
  },
  goldenfire(g, x, y, t, grow) {
    for (let i = 83; i >= 0; i--) for (let r = -1; r <= 1; r++) {
      const u = i / 83, px = x - i * grow;
      const h = Math.round((.65 + .35 * Math.sin(i * .3 - t * 9 + r)) * (1-u) * 7);
      const py = y + (Math.sin(i * .13 - t * 9) * u * 8 + r * (4 + u * 9) + Math.sin(i * .23 - t * 9 + 2*r) * 3) * grow;
      rect(g, px, py - h/2, '#FF4710', 2, 1 + h);
      if (h > 1) rect(g, px, py, '#FFBE18', 2, 1 + Math.round(h/2));
      if (h > 3) rect(g, px, py, h > 4 ? '#FFF9DE' : '#FFE876', 2, 2);
    }
  },
  relayribbons(g, x, y, t, grow) {
    const length = Math.ceil(62 * grow);
    for (let d = length; d >= 0; d--) {
      const wave = Math.sin(d * 0.11 - t * 8) * (3 + d * 0.09) * grow;
      const h = d > length - 7 ? 1 : 2;
      // Alternate the front strand at each crossing.
      const first = Math.cos(d * 0.11 - t * 8) > 0 ? 0 : 1;
      for (let layer = 0; layer < 2; layer++) {
        if (layer === first) {
          rect(g, x - d, y + wave, '#7A1018', 2, h + 2);
          rect(g, x - d, y + wave, '#FF5026', 2, h);
        } else {
          rect(g, x - d, y - wave, '#FFB436', 2, h + 1);
          rect(g, x - d, y - wave, '#FFF3DC', 2, h);
        }
      }
    }
  },
  bubbles(g, x, y, t, grow) {
    drift(20, 0.5, 40, x, y, t, grow, (i, p, bx, by) => {
      const r = Math.min(3, 1 + Math.round(p * (1 + i % 3))), side = r === 3 ? 3 : r * 2 - 1, from = (side - 1) / 2;
      const top = Math.round(by - p * 12);
      rect(g, bx - from, top - r, '#BFE9FF', side); rect(g, bx - from, top + r, '#6FB8F0', side);
      rect(g, bx - r, top - from, '#BFE9FF', 1, side); rect(g, bx + r, top - from, '#6FB8F0', 1, side);
      if (r === 3) for (const [cx, cy] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) rect(g, bx + cx, top + cy, cy < 0 ? '#BFE9FF' : '#6FB8F0');
      if (r > 1) rect(g, bx - 1, top - 1, '#FFFFFF');
    });
  },

  stars(g, x, y, t, grow) {
    drift(48, 0.7, 34, x, y, t, grow, (i, p, sx, top) => {
      const sy = Math.round(top + Math.sin(t * 4 + i) * 2);
      const size = i % 4 === 0 ? 4 : i % 2 ? 2 : 3;
      const arm = Math.max(0, Math.round(size * (1 - p * 0.75) - 0.4));
      const c = STAR[i % STAR.length];
      if (arm) {
        rect(g, sx - arm, sy, c, arm * 2 + 1);
        rect(g, sx, sy - arm, c, 1, arm * 2 + 1);
        if (arm > 1) rect(g, sx - 1, sy - 1, c, 3, 3);
      }
      rect(g, sx, sy, arm || (Math.floor(t * 9) + i) % 7 === 0 ? '#FFFFFF' : c);
    });
  },

  lightning(g, x, y, t, grow) {
    const beat = Math.floor(t * 11);                     // the bolts jump about 11 times a second
    [[-17, 0.8], [-3, 1], [13, 0.72]].forEach(([dy, len], n) => {
      const total = REACH * len * grow;
      let px = 0, py = 0;
      for (let s = 0; px < total; s++) {
        const step = 5 + Math.floor(noise(beat, s, n) * 6);
        const to = (s % 2 ? -1 : 1) * (2 + Math.floor(noise(beat, s, n + 5) * 5)) * (1 - px / REACH * 0.4);
        for (let i = 0; i < step && px + i < total; i++) {
          const yy = y + dy + py + (to - py) * (i / step);
          const far = (px + i) / total;
          if (far < 0.75) rect(g, x - px - i, yy - 1, '#2F6BF0', 1, far < 0.4 ? 4 : 3);
          rect(g, x - px - i, yy, far < 0.55 ? '#F2FCFF' : '#8FD0FF', 1, far < 0.3 ? 2 : 1);
        }
        px += step;
        py = to;
      }
      for (let i = 0; i < 2; i++) rect(g, x - total - 3 - noise(beat, i, n) * 9, y + dy + noise(beat, i) * 8 - 4, '#8FD0FF', 2, 1);
    });
  },

  rainbow(g, x, y, t, grow) {
    const total = Math.round(REACH * 1.05 * grow);
    for (let i = 0; i < total; i += 2) {
      const p = i / total;
      const wave = Math.round(Math.sin(t * 7 - i * 0.13) * 5 * p);
      if (p > 0.78 && noise(i, Math.floor(t * 10)) < (p - 0.78) * 4) continue;      // frays at the end
      RAINBOW.forEach((c, n) => rect(g, x + 2 - i, y - 12 + n * 4 + wave, c, 2, 4));
    }
    drift(10, 0.6, 30, x, y, t, grow, (i, p, sx, sy) => rect(g, sx, sy, '#FFFFFF', i % 2 + 1, i % 2 + 1));
  },

  lovehearts(g, x, y, t, grow) {
    drift(22, 0.5, 38, x, y, t, grow, (i, p, hx, top) => {
      const hy = Math.round(top - p * 8 + Math.sin(t * 3 + i) * 2), c = ['#FF3D6E', '#FF8FB4', '#E8182A'][i % 3];
      if (p < 0.55 && i % 3 !== 1) {                            // big heart, small once it is far away
        rect(g, hx - 3, hy - 2, c, 3, 3); rect(g, hx + 1, hy - 2, c, 3, 3); rect(g, hx - 3, hy - 1, c, 7, 2);
        rect(g, hx - 2, hy + 1, c, 5); rect(g, hx - 1, hy + 2, c, 3); rect(g, hx, hy + 3, c); rect(g, hx - 2, hy - 1, '#FFFFFF');
      } else {
        rect(g, hx - 2, hy - 1, c, 2, 2); rect(g, hx + 1, hy - 1, c, 2, 2); rect(g, hx - 1, hy, c, 3, 2); rect(g, hx, hy + 2, c);
      }
    });
  },

  music(g, x, y, t, grow) {
    // five wavy stave lines with notes riding on them
    const total = Math.round(REACH * grow), wave = i => Math.round(Math.sin(t * 5 - i * 0.09) * 5 * (i / REACH));
    for (let i = 0; i < total; i++) {
      if (i / total > 0.8 && i % 3) continue;
      for (let n = 0; n < 5; n++) rect(g, x - i, y - 12 + n * 5 + wave(i), '#F5F0EB');
    }
    drift(9, 0.45, 0, x, y, t, grow, (i, p, nx) => {
      const c = ['#FFC93C', '#FF5FA8', '#3DE8FF'][i % 3], back = Math.max(0, x - nx);
      const ny = Math.round(y - 6 + (i * 7) % 20 + wave(back));
      rect(g, nx - 2, ny - 1, c, 4, 3); rect(g, nx + 1, ny - 9, c, 1, 9);
      if (i % 2) { rect(g, nx + 1, ny - 9, c, 7, 2); rect(g, nx + 7, ny - 9, c, 1, 9); rect(g, nx + 4, ny - 1, c, 4, 3); }
      else { rect(g, nx + 2, ny - 8, c, 2, 2); rect(g, nx + 4, ny - 6, c, 1, 2); }
    });
  },

  blossom(g, x, y, t, grow) {
    drift(38, 0.42, 40, x, y, t, grow, (i, p, bx, top) => {
      const by = Math.round(top + p * 10 + Math.sin(t * 3 + i * 1.7) * 3);
      if (i % 5 === 0) {                                          // a whole flower now and then
        for (const [dx, dy] of [[0, -2], [-2, 0], [2, 0], [-1, 2], [1, 2]]) rect(g, bx + dx, by + dy, '#FFC4DE', 2, 2);
        rect(g, bx, by, '#FFC93C', 2, 2);
      } else {                                                    // petals tumble: wide, then thin
        const flat = Math.floor(t * 6 + i) % 2, c = i % 2 ? '#FFB3CF' : '#FFE3EE';
        rect(g, bx, by, c, flat ? 4 : 2, flat ? 2 : 3);
        rect(g, bx, by, '#FF7FAE');
      }
    });
  },

  blueflame(g, x, y, t, grow) {
    const total = Math.round(REACH * grow), beat = Math.floor(t * 12);
    for (const [c, width, reach] of [['#1B3FC4', 19, 1], ['#2F8CF0', 14, 0.82], ['#7FE3FF', 8, 0.6], ['#FFFFFF', 4, 0.36]]) {
      const end = total * reach;
      for (let i = 0; i < end; i += 2) {
        const p = i / end;
        const lick = 0.65 + 0.35 * Math.sin(i * 0.45 + t * 16) + (noise(i, beat) - 0.5) * 0.4;
        const half = Math.round(width * (1 - p) ** 0.7 * (p < 0.12 ? 0.75 : lick));
        if (half > 0) rect(g, x + 4 - i, y + Math.sin(t * 6 - i * 0.08) * 5 * p - half, c, 2, half * 2);
      }
    }
    drift(14, 1, 34, x, y, t, grow, (i, p, sx, sy) => rect(g, sx, sy - p * 8, i % 2 ? '#7FE3FF' : '#2F8CF0', 2, 2));
  },

  aurora(g, x, y, t, grow) {
    // three hanging curtains of light that fold over each other
    const total = Math.round(REACH * 1.1 * grow);
    [['#7A3FB8', '#B565F0', -22, 1.1], ['#1FA88A', '#3DF0B0', -10, 0], ['#2F8CF0', '#7FE3FF', 3, 2.2]].forEach(([deep, bright, dy, phase]) => {
      for (let i = 0; i < total; i += 2) {
        const p = i / total;
        const top = y + dy + Math.sin(i * 0.085 - t * 3 + phase) * 7 * (0.3 + p);
        const height = (13 + Math.sin(i * 0.3 + t * 2 + phase) * 4) * (1 - p * 0.55);
        if (p > 0.7 && noise(i, phase, Math.floor(t * 8)) < (p - 0.7) * 3) continue;
        rect(g, x + 4 - i, top, deep, 2, height);
        rect(g, x + 4 - i, top + height * 0.45, bright, 2, height * 0.55);
        rect(g, x + 4 - i, top + height - 1, '#FFFFFF', 2, 1);
      }
    });
    drift(16, 0.4, 44, x, y, t, grow, (i, p, sx, sy) => { if ((Math.floor(t * 6) + i) % 4) rect(g, sx, sy, '#FFFFFF', i % 3 ? 1 : 2, i % 3 ? 1 : 2); });
  }
};
