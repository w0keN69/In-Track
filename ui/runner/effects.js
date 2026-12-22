// Motion effects for the stadium scene: camera, dust and speed lines.
//
// Pure numbers only (no canvas, no DOM), so the rules can be unit-tested and
// scene.js just draws the result. Nothing here changes how far a race goes.

const clamp01 = n => Math.max(0, Math.min(1, n));

// ---------------------------------------------------------------------------
// Sprint camera
// ---------------------------------------------------------------------------

const START_BURST_S = 2.5;     // real seconds of sprint camera after the start
const FINAL_PUSH_ST = 0.15;    // the last 15% of stamina is the final push
const CRUISE = 0.25;           // how "sprinty" the middle of the race looks
const BURST = 0.65;            // the start and the final push; the player's own sprints go up to 1

export const MAX_ZOOM = 1.14;
const LEAD_PX = 12;            // how far the runner surges ahead in the picture

/**
 * How hard the runner looks to be sprinting:
 *   up to 1 in a sprint the player tapped, BURST at the start and the final
 *   push, CRUISE in between, 0 standing still, -1 when stamina is gone and
 *   they fall back.
 * `elapsed` is real seconds since the start, `v` speed, `st` stamina left
 * (0..1) and `sprint` how strong the player's sprint is right now (0..1).
 */
export function sprintLevel({elapsed = 0, v = 0, st = 1, sprint = 0}) {
  if (v < 0.2) return 0;
  if (sprint > 0) return Math.max(BURST, 0.6 + 0.4 * sprint);
  if (st <= 0) return -1;
  const start = clamp01((START_BURST_S - elapsed) / 0.5);          // fades out over half a second
  const push = clamp01((FINAL_PUSH_ST - st) / (FINAL_PUSH_ST / 3));
  return CRUISE + (BURST - CRUISE) * Math.max(start, push);
}

/** Zoom and forward shift of the runner for an (eased) sprint level. */
export function cameraFor(level) {
  return {
    zoom: 1 + (MAX_ZOOM - 1) * clamp01(level),
    lead: Math.round(LEAD_PX * Math.max(-1, Math.min(1, level)))
  };
}

/** Move `from` towards `to` smoothly; the same speed on slow and fast phones. */
export function ease(from, to, dt, rate = 3) {
  return to + (from - to) * Math.exp(-rate * dt);
}

/**
 * Where to draw the rival, in pixels ahead of (or behind) the runner, for a gap
 * in metres. Close gaps show clearly; big ones slide them out of the picture.
 */
export function rivalOffset(gap, distance) {
  return Math.round(150 * Math.tanh(gap / Math.max(6, distance * 0.04)));
}

// ---------------------------------------------------------------------------
// Dust puffs
// ---------------------------------------------------------------------------

const MAX_PUFFS = 28;          // hard limit, so a race can never slow down over time

/** Kick up `count` puffs at (x, y). `power` (0..1) makes them bigger and higher. */
export function addDust(puffs, x, y, power, count, random = Math.random) {
  for (let i = 0; i < count && puffs.length < MAX_PUFFS; i++) {
    puffs.push({
      x: x - random() * 6,
      y: y - random() * 2,
      vx: -6 - random() * 14,                       // drifts back a little by itself
      vy: -(6 + random() * 16) * (0.5 + power),     // rises
      age: 0,
      life: 0.3 + random() * 0.3,
      size: 1 + Math.round(random() * (1 + power))
    });
  }
}

/** Age and move the puffs, dropping finished ones. `scroll` = pixels the track moved this frame. */
export function stepDust(puffs, dt, scroll) {
  let kept = 0;
  for (const p of puffs) {
    p.age += dt;
    if (p.age >= p.life) continue;
    p.x += p.vx * dt - scroll * 0.6;
    p.y += p.vy * dt;
    p.vy *= Math.exp(-4 * dt);
    puffs[kept++] = p;
  }
  puffs.length = kept;
}

// ---------------------------------------------------------------------------
// Speed lines
// ---------------------------------------------------------------------------

/**
 * Horizontal streaks behind the runner: [{x, y, w}] in scene pixels.
 * None below a cruise; more and longer ones the harder the sprint.
 */
export function speedLines(level, scroll, width, max = 9) {
  const power = clamp01((level - CRUISE) / (1 - CRUISE));
  const count = Math.round(max * power);
  const lines = [];
  for (let i = 0; i < count; i++) {
    const w = Math.round((14 + (i * 13) % 26) * (0.5 + power / 2));
    const span = width + 60;
    const x = (((i * 97 - scroll * (2.2 + (i % 3) * 0.4)) % span) + span) % span - 50;
    lines.push({x: Math.round(x), y: 36 + (i * 29) % 78, w});
  }
  return lines;
}
