// Trails from the Shop, drawn straight into the scene behind the runner, so they
// move smoothly and can grow out while being tried on. Flat rectangles only:
// cheap enough for low-end phones. (The Marathon and Iron Man trails are part of
// their rank kit and are drawn by avatar.js.)

import {noise} from './gearArt.js';

const REACH = 92;     // how far a full trail stretches behind the runner, in art pixels

const rect = (g, x, y, c, w = 1, h = 1) => {
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), w, h);
};

/** Draw trail `id`; (x, y) is the runner's lower back, t seconds, grow 0..1 how much of it is out. */
export function drawGearTrail(g, id, x, y, t, grow = 1) {
  if (grow > 0) TRAILS[id]?.(g, x, y, t, grow);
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
  }
};
