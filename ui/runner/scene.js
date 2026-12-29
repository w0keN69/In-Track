// Stadium scene drawn on a <canvas>, pixel-art style. Its colours follow the
// theme the player picked (ui/runner/tracks.js).
//
// The scene is drawn at a small fixed size (SCENE_W x SCENE_H) and the canvas
// is stretched with CSS `image-rendering: pixelated`, so pixels stay sharp.
//
// How it plugs into the app: screens render
//   <canvas data-runner-scene="today" data-look="club" data-stage="2" width="256" height="144">
// and app.js calls mountScenes() after every render. One requestAnimationFrame
// loop then draws every scene canvas on the page. Re-renders replace the canvas
// element, but each scene keeps its scroll position (kept by its name), so the
// runner never jumps. The loop stops by itself when no scene is on screen.
// Scenes scrolled out of view are not redrawn (IntersectionObserver), which
// saves battery and keeps scrolling smooth on slower phones.
//
// The Shop's scene ("shop") is the fitting room: ui/runner/fitting.js decides what
// is worn, when the runner stands still and where the camera looks.
//
// The race sheet's scene ("race") takes speed from ui/runner/race.js; other
// scenes show the runner jogging.
//
// Depth comes from flat strips that scroll at different speeds (far = slow,
// near = fast). Each strip is drawn once per track and then copied with one
// drawImage per frame. The track uses one per depth row. The sprint zoom is a
// CSS transform on the canvas, so the pixels stay crisp and it costs no drawing.

import {SPRITE, runnerSource, wornGear} from './sprites.js';
import {fitting, HOLD_FRAME} from './fitting.js';
import {makeStraight, drawStraight, RUNNER_GROUND, RIVAL_LIFT} from './straight.js';
import {trackFor, mix} from './tracks.js';
import {drawGearTrail} from './trails.js';
import {DETAIL, isDetailed} from './shoeDetail.js';
import {currentRaceSample, currentRival, currentSprint, raceElapsed, raceTick} from './race.js';
import {sprintLevel, cameraFor, rivalOffset, ease, addDust, stepDust, speedLines} from './effects.js';

export const SCENE_W = 256;
export const SCENE_H = 144;
const HORIZON = 70;
const RUNNER_X = 30;                                   // left edge of the sprite cell
const RUNNER_Y = RUNNER_GROUND - SPRITE.GROUND_Y;     // so the feet land in the lane
const PX_PER_METRE = 14;                               // scroll speed of the track
const IDLE_SPEED = 4.5;                                // m/s for the jogging preview

// Where the feet touch the track in the run cycle (frame numbers and x inside the sprite cell).
const LANDING = [0, 3], LAND_X = 100;
const PUSH_OFF = [2, 5], PUSH_X = 66;

const START_GAP = 46;        // how far beside you the rival waits before the start

const CHEER_MS = 1300;       // how long the runner speeds up after a habit is checked
const CHEER_SPEED = 9;       // m/s while cheering
let cheerUntil = 0;

/** A habit was checked: the runner on Today sprints for a moment. */
export function cheerRunner() {
  cheerUntil = performance.now() + CHEER_MS;
}

const scenes = new Map();   // scene name -> {scroll, frameClock, frame, tick, level, puffs, rivalClock, rivalX}
let art = null;             // pre-drawn pieces in the colours of the track now shown, see trackArt()
let running = false;
let lastTime = 0;           // when the scenes were last drawn

// Low-end phones draw the jogging preview about 30 times a second instead of 60
// or more, which saves battery and keeps scrolling smooth. Races, and every
// other phone, always run at the screen's full speed.
const LITE_PREVIEW_GAP = 30;   // ms between two drawings

// Low-end phones (html.lite, set in index.html) get fewer dust puffs and speed lines, and no zoom.
const isLite = () => document.documentElement.classList.contains('lite');

const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** One still picture of a runner on the track, as a canvas of its own (for sharing). */
export function sceneStill(look, stage) {
  const canvas = document.createElement('canvas');
  canvas.width = SCENE_W;
  canvas.height = SCENE_H;
  Object.assign(canvas.dataset, {runnerScene: 'still', look, stage: String(stage)});
  drawCanvas(canvas, performance.now(), 0);
  return canvas;
}

/** Call after every render: draws still scenes now and starts the loop if needed. */
export function mountScenes() {
  watchVisibility();
  // Draw every scene once, also those behind an open sheet, so none shows up empty.
  for (const canvas of document.querySelectorAll('canvas[data-runner-scene]')) {
    // Redraw once the sprite sheet arrives (matters for still / reduced-motion scenes).
    const stage = Number(canvas.dataset.stage) || 0;
    runnerSource(canvas.dataset.look, stage, {usePreview: canvas.dataset.preview === '1', onReady: () => drawCanvas(canvas, performance.now(), 0)});
    drawCanvas(canvas, performance.now(), 0);
  }
  // Only scenes that can be seen keep moving.
  startLoop();
}

function startLoop() {
  if (!running && sceneCanvases().length) {
    running = true;
    lastTime = performance.now();
    requestAnimationFrame(loop);
  }
}

// Which scene canvases are inside the screen. A canvas not reported yet counts as visible.
const onScreen = new WeakMap();
let observer = null;
function watchVisibility() {
  if (!('IntersectionObserver' in window)) return;   // older browsers: every scene animates
  if (!observer) {
    observer = new IntersectionObserver(entries => {
      for (const e of entries) onScreen.set(e.target, e.isIntersecting);
      startLoop();   // a scene scrolled back into view
    });
  }
  observer.disconnect();   // re-renders replace the canvases: watch the new ones only
  for (const c of document.querySelectorAll('canvas[data-runner-scene]')) observer.observe(c);
}

function sceneCanvases() {
  // Skip scenes hidden behind an open sheet (their part of the page is inert)
  // and scenes scrolled out of view. The race always runs: its clock lives in this loop.
  return Array.from(document.querySelectorAll('canvas[data-runner-scene]'))
    .filter(c => !c.closest('[inert]') && (c.dataset.runnerScene === 'race' || onScreen.get(c) !== false));
}

function loop(now) {
  raceTick(now);   // every frame, so the sprint marker always moves smoothly
  const canvases = sceneCanvases();
  if (!canvases.length) {
    running = false;
    return;
  }
  const racing = canvases.some(c => c.dataset.runnerScene === 'race');
  if (isLite() && !racing && now - lastTime < LITE_PREVIEW_GAP) {
    requestAnimationFrame(loop);
    return;
  }
  const dt = Math.min(0.1, (now - lastTime) / 1000);   // cap so a background tab does not jump
  lastTime = now;
  const still = reduceMotion();
  for (const canvas of canvases) drawCanvas(canvas, now, still ? 0 : dt);
  requestAnimationFrame(loop);
}

/** Advance one scene by dt seconds and draw it. */
function drawCanvas(canvas, now, dt) {
  const name = canvas.dataset.runnerScene;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  let st = scenes.get(name);
  if (!st) {
    st = {scroll: 0, frameClock: 0, frame: 1, tick: 0, level: 0, puffs: [], rivalClock: 3, rivalX: null};
    scenes.set(name, st);
  }

  const race = name === 'race' ? currentRaceSample(now) : null;
  const fit = name === 'shop' ? fitting : null;
  if (fit) {
    fit.step(now, dt);
    fit.aim(canvas);
  }
  const speed = race ? race.v : fit ? fit.speed(IDLE_SPEED) : now < cheerUntil || name === 'moment' ? CHEER_SPEED : IDLE_SPEED;
  const moving = speed > 0.2;
  const moved = speed * PX_PER_METRE * dt;
  st.scroll += moved;
  st.tick += dt;

  // Sprint camera (race only): eased, so it glides in and out.
  if (race) st.level = ease(st.level, sprintLevel({elapsed: raceElapsed(now), v: race.v, st: race.st, sprint: currentSprint(now)}), dt);
  const camera = cameraFor(st.level);
  const lite = isLite();
  const fine = fineness(canvas, name, fit, lite);
  if (race && !lite) zoomCanvas(canvas, camera.zoom);

  // Run cycle: faster legs at higher speed; standing still shows both feet under the body.
  const before = st.frame;
  if (moving) {
    st.frameClock += dt * (4 + speed * 1.3);
    st.frame = Math.floor(st.frameClock) % SPRITE.FRAMES;
  } else {
    st.frame = fit ? HOLD_FRAME : 1;
  }
  if (fit?.standing(st.frame, now)) st.frame = st.frameClock = HOLD_FRAME;

  // The rival has their own leg clock, half a cycle off so the two are easy to tell apart.
  const rival = race ? currentRival(now) : name === 'duel' ? weekRival(canvas, speed) : null;
  if (rival) {
    st.rivalClock += rival.v > 0.2 ? dt * (4 + rival.v * 1.3) : 0;
    // On the start line they stand beside you, then glide to their real place.
    const target = rival.x ?? (rival.waiting ? START_GAP : rivalOffset(rival.gap, rival.distance));
    st.rivalX = st.rivalX === null || rival.waiting || reduceMotion() ? target : ease(st.rivalX, target, dt, 6);
  }

  // Dust when a foot pushes off or lands (only on the first draw of that frame).
  stepDust(st.puffs, dt, moved);
  if (moving && dt > 0 && st.frame !== before) {
    const power = Math.max(0, st.level);
    const x = RUNNER_X + camera.lead;
    const y = RUNNER_Y + SPRITE.GROUND_Y;
    const more = lite ? 1 : 2;
    if (PUSH_OFF.includes(st.frame)) addDust(st.puffs, x + PUSH_X, y, power, more + Math.round(power * 2 * more));
    else if (LANDING.includes(st.frame)) addDust(st.puffs, x + LAND_X, y, power, 1);
  }

  ctx.setTransform(fine, 0, 0, fine, 0, 0);      // everything below still counts in scene pixels
  drawScene(ctx, {
    fine,
    scroll: st.scroll,
    tick: st.tick,
    frame: st.frame,
    look: canvas.dataset.look || 'rookie',
    usePreview: canvas.dataset.preview === '1',
    stage: Math.max(0, Math.min(SPRITE.STAGES - 1, Number(canvas.dataset.stage) || 0)),
    fit,
    // The Shop's trail grows while it is tried on; elsewhere it comes with speed.
    trail: fit ? fit.trail() : {id: canvas.dataset.preview === '1' ? null : wornGear()?.trails, grow: Math.min(1, speed / 3)},
    lead: camera.lead,
    puffs: st.puffs,
    rival: rival && {
      look: rival.look,
      stage: rival.stage,
      frame: rival.v > 0.2 ? Math.floor(st.rivalClock) % SPRITE.FRAMES : 1,
      x: Math.round(RUNNER_X + camera.lead + st.rivalX)
    },
    lines: race && dt > 0 ? speedLines(st.level, st.scroll, SCENE_W, lite ? 4 : 9) : [],
    cheer: !!race && moving
  });
}

/**
 * How many canvas pixels one scene pixel gets, and the canvas size to match.
 * 1 for nearly everyone. More only while shoes in full detail are in the
 * picture: 6 in the Shop, where the camera comes close, less elsewhere and on low-end phones.
 */
function fineness(canvas, name, fit, lite) {
  const shoes = fit ? fit.shoes() : canvas.dataset.preview === '1' ? [] : [wornGear()?.shoes];
  const fine = !shoes.some(isDetailed) ? 1 : fit ? (lite ? DETAIL / 2 : DETAIL) : lite ? DETAIL / 3 : DETAIL / 2;
  if (canvas.width !== SCENE_W * fine) {
    canvas.width = SCENE_W * fine;
    canvas.height = SCENE_H * fine;
  }
  // Shown smaller than it is, a fine canvas has to be smoothed, or details drop out. Close up it stays crisp.
  const mode = fine > 1 && !(fit && fit.close()) ? 'auto' : '';
  if (canvas.style.imageRendering !== mode) canvas.style.imageRendering = mode;
  return fine;
}

/** The Quests screen's rival of the week: data-ahead = how far in front of (or behind) you, in scene pixels. */
function weekRival(canvas, speed) {
  return {look: 'pro', stage: 2, v: speed, x: Number(canvas.dataset.ahead) || 0};
}

/** Zoom in on the runner. The canvas sits in a box that hides the overflow; the HUD is not scaled. */
function zoomCanvas(canvas, zoom) {
  const z = zoom.toFixed(3);
  if (canvas.dataset.zoom === z) return;
  canvas.dataset.zoom = z;
  canvas.style.transform = z === '1.000' ? '' : `scale(${z})`;
}

// ---------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------

const SUN = {x: 168, y: 39, r: 18};

// Scroll speed of each strip compared with the runner's lane (1). Far = slow, near = fast.
const DEPTH = {clouds: 0.05, skyline: 0.12, stands: 0.35, lights: 0.45, boards: 0.75, fans: 1.7};

const FANS_H = 13;

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function px(g, x, y, col, w = 1, h = 1) {
  g.fillStyle = col;
  g.fillRect(x, y, w, h);
}

/** Small seeded random numbers, so the crowd and track grain look the same every time. */
function seeded(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/**
 * A strip that repeats every `period` pixels. `paint` draws one period; it is
 * then copied until the strip is wide enough to scroll without a gap or jump.
 */
function makeStrip(period, h, paint) {
  const one = makeCanvas(period, h);
  paint(one.getContext('2d'), period);
  const canvas = makeCanvas(SCENE_W + period, h);
  const g = canvas.getContext('2d');
  for (let x = 0; x < canvas.width; x += period) g.drawImage(one, x, 0);
  return {canvas, period};
}

function drawStrip(g, strip, scroll, y) {
  g.drawImage(strip.canvas, -(Math.floor(scroll) % strip.period), y);
}

/**
 * Everything drawn in advance for the theme's track. Kept until another theme is
 * picked, so only one set is ever in memory.
 */
function trackArt() {
  const colors = trackFor(document.documentElement.dataset.theme);
  if (art?.colors !== colors) {
    art = {colors, layers: buildLayers(colors), shadows: new WeakMap(), ghosts: new WeakMap()};
  }
  return art;
}

/** Build every part of the stadium that never changes, in the given track colours. */
function buildLayers(colors) {
  const {sky: SKY, crowd: CROWD, skyline: city, roof, stand, boards: ads, lane: rubber, fans: people} = colors;

  // Sky bands with a dithered edge, then the striped sun.
  const sky = makeCanvas(SCENE_W, HORIZON);
  const g = sky.getContext('2d');
  const bh = HORIZON / SKY.length;
  SKY.forEach((col, i) => {
    const y0 = Math.floor(i * bh), y1 = Math.floor((i + 1) * bh);
    px(g, 0, y0, col, SCENE_W, y1 - y0 + 1);
    const next = SKY[i + 1];
    if (next) {
      for (let x = 0; x < SCENE_W; x += 2) px(g, x + (y1 % 2), y1 - 1, next);
      for (let x = 0; x < SCENE_W; x += 4) px(g, x + 1, y1 - 2, next);
    }
  });
  for (const [rr, col] of [[SUN.r + 10, colors.halo[0]], [SUN.r + 5, colors.halo[1]]]) {
    for (let y = SUN.y - rr; y < SUN.y + rr; y++) {
      for (let x = SUN.x - rr; x < SUN.x + rr; x++) {
        if ((x - SUN.x) ** 2 + (y - SUN.y) ** 2 < rr * rr && (x + y) % 2 === 0) px(g, x, y, col);
      }
    }
  }
  disc(g, SUN.x, SUN.y, SUN.r, colors.sun[0]);
  disc(g, SUN.x, SUN.y, SUN.r - 5, colors.sun[1]);
  for (let k = 0, y = SUN.y + 2; y < SUN.y + SUN.r; y += 5, k++) {
    // retro slats across the lower half of the sun
    for (let x = SUN.x - SUN.r; x <= SUN.x + SUN.r; x++) {
      for (let yy = y; yy <= y + 1 + Math.floor(k / 2); yy++) {
        if ((x - SUN.x) ** 2 + (yy - SUN.y) ** 2 <= SUN.r * SUN.r) px(g, x, yy, colors.slats);
      }
    }
  }

  // Skyline behind the seats. Antennas and lit windows break up the roofline.
  const skyline = makeStrip(360, 39, (k, w) => {
    const rnd = seeded(11);
    for (let x = 0; x < w;) {
      const bw = 5 + Math.floor(rnd() * 12);
      const y = 7 + Math.floor(rnd() * 20);
      const wall = mix(city.wall, city.edge, rnd() * 0.7);
      if (bw > 10) {
        px(k, x + 2, y - 2, wall, 5, 2);
        px(k, x + 3, y - 6, wall, 1, 5);
        px(k, x + 3, y - 6, city.window);
      }
      px(k, x, y, wall, bw, 39 - y);
      px(k, x, y, city.edge, 2, 39 - y);
      px(k, x, y, city.window, bw);
      for (let wy = y + 3; wy < 32; wy += 3) {
        for (let wx = x + 3; wx < x + bw - 1; wx += 3) {
          if (rnd() < 0.36) px(k, wx, wy, city.window, 2);
        }
      }
      x += bw + Math.floor(rnd() * 4);
    }
  });

  // Terraces with aisles, cantilevered awnings and a line of pennants.
  const stands = [0, 1].map(jump => makeStrip(320, 76, (k, w) => {
    const rnd = seeded(618);
    px(k, 0, 57, roof.fill, w, 19);
    px(k, 0, 57, roof.edge, w);
    for (let x = 8; x < w; x += 20) {
      const h = x % 40 === 8 ? 10 : 8;
      px(k, x, 57 - h, roof.strut, 1, h);
      const c = x % 60 === 8 ? ads.text : ads.panels[1];
      for (let j = 0; j < 6; j++) px(k, x + j + 1, 57 - h + (j >= 3 ? 1 : 0), c, 1, 4 - Math.floor(j / 2));
    }
    for (const start of [0, 238]) {
      for (let j = 0; j < 82; j++) {
        const x = start + j;
        const y = 38 + Math.floor((start ? 81 - j : j) / 8);
        px(k, x, y, roof.edge, 1, 2);
        px(k, x, y + 2, roof.fill, 1, 4);
        if (j % 10 === 0) px(k, x, y + 4, roof.strut, 2, 57 - y - 4);
        if (j % 5 === 0) px(k, x, y + 5, colors.lamp, 2);
      }
    }
    for (let row = 0; row < 5; row++) {
      const y = 60 + row * 3;
      px(k, 0, y, stand.fill, w, 3);
      px(k, 0, y + 2, stand.row, w);
      for (let x = 0; x < w; x += 2) {
        if (x % 40 >= 36) {
          px(k, x, y + 1, roof.strut, 2);
          continue;
        }
        const y0 = y - (jump && (x / 2 + row) % 2 ? 1 : 0);
        if (rnd() < 0.16) continue;
        const c = CROWD[Math.floor(rnd() * CROWD.length)];
        px(k, x, y0, c, 2, 2);
        px(k, x, y0 - 1, rnd() < 0.3 ? colors.specks[0] : roof.strut);
      }
    }
  }));

  // Steel lattice floodlights, banked rows of bulbs and a small light spill.
  const lights = makeStrip(184, 58, k => {
    const x = 33;
    const ink = colors.tower;
    for (let i = 0; i < 2; i++) px(k, x + i * 5, 23, ink, 2, 35);
    for (let j = 0; j < 35; j++) px(k, x + 1 + Math.abs((j % 8) - 4), j + 23, ink);
    px(k, x - 3, 24, ink, 13, 2);
    px(k, x - 8, 13, ink, 23, 11);
    px(k, x - 7, 14, roof.strut, 21, 9);
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 7; j++) {
        px(k, x - 6 + j * 3, 14 + i * 3, colors.lamp, 2, 2);
      }
    }
    k.globalAlpha = 0.12;
    disc(k, x + 3, 18, 13, colors.lamp);
    k.globalAlpha = 0.08;
    disc(k, x + 3, 18, 17, colors.lamp);
    k.globalAlpha = 1;
  });

  // Crisp custom board lettering at native size, without browser font smoothing.
  const boards = makeStrip(160, 14, (k, w) => {
    const letters = {
      I: [7,2,2,2,7], N: [9,13,11,9,9], T: [7,2,2,2,2], R: [14,9,14,10,9],
      A: [6,9,15,9,9], C: [7,8,8,8,7], K: [9,10,12,10,9]
    };
    px(k, 0, 0, ads.fill, w, 14);
    px(k, 0, 0, roof.edge, w);
    for (const left of [0, 80]) {
      px(k, left + 1, 1, left ? ads.panels[0] : ads.fill, 78, 7);
      for (const x of [6, 12, 18]) {
        for (let y = 0; y < 5; y++) px(k, left + x - Math.floor(y / 2), y + 2, x === 18 ? ads.text : ads.panels[1], 4);
      }
      let x = left + 28;
      for (const letter of 'IN TRACK') {
        if (letter === ' ') { x += 3; continue; }
        const width = 'IT'.includes(letter) ? 3 : 4;
        letters[letter].forEach((bits, y) => {
          for (let j = 0; j < width; j++) {
            if (bits & (1 << (width - j - 1))) px(k, x + j, 2 + y, ads.text);
          }
        });
        x += width + 1;
      }
    }
    // Turf, clipped grass, kerb and the drain below it.
    const rnd = seeded(48);
    px(k, 0, 9, '#397258', w, 3);
    for (let x = 0; x < w; x++) {
      if (x % 32 < 16) px(k, x, 9, '#4F8958', 1, 3);
      if (rnd() < 0.46) px(k, x, 10 + Math.floor(rnd() * 2), '#96B85D', 2);
    }
    px(k, 0, 12, rubber.line, w);
    for (let x = 0; x < w; x += 8) px(k, x, 13, roof.strut, 6);
  });
  const straight = makeStraight(colors, makeCanvas, px, seeded);

  // Nearest layer: dark heads of fans at the rail, some with an arm or flag up.
  const fans = makeStrip(420, FANS_H, (k, w) => {
    const rnd = seeded(29);
    for (let x = 4; x < w - 16;) {
      const top = 5 + Math.floor(rnd() * 3);
      px(k, x + 1, top, people.fill, 6, 7);                   // head
      px(k, x, top + 1, people.fill, 8, 5);
      px(k, x - 2, top + 7, people.fill, 12, FANS_H);         // shoulders
      px(k, x + 2, top, people.light, 4, 1);                   // light on the hair
      const pose = rnd();
      if (pose < 0.3) {
        px(k, x + 9, 2, people.fill, 2, FANS_H);              // raised arm
        px(k, x + 9, 1, people.light, 2, 1);
      } else if (pose < 0.42) {
        px(k, x + 9, 0, people.fill, 1, FANS_H);              // small flag
        px(k, x + 10, 0, people.flag, 7, 4);
      }
      x += rnd() < 0.3 ? 46 + Math.floor(rnd() * 40) : 14;  // little groups with gaps between
    }
  });

  return {sky, skyline, stands, lights, boards, straight, fans};
}

/**
 * The runner's shadow on the track: their own shape, flattened and leaning
 * towards us because the sun is behind them. Made once per picture and stage.
 */
const SHADOW_H = 17, SHADOW_LEAN = 22;
function castShadow(src, {shadows, colors}) {
  let rows = shadows.get(src.img);
  if (!rows) shadows.set(src.img, rows = new Map());
  let c = rows.get(src.sy);
  if (c) return c;
  const cell = SPRITE.FRAME_W - SPRITE.PAD;                 // the body without the trail room
  const w = cell + SHADOW_LEAN;
  c = makeCanvas(w * SPRITE.FRAMES, SHADOW_H);
  const k = c.getContext('2d');
  k.imageSmoothingEnabled = false;
  for (let f = 0; f < SPRITE.FRAMES; f++) {
    // One sprite row per shadow row, feet first, sliding left as it gets further from the feet.
    for (let y = 0; y < SHADOW_H; y++) {
      const part = y / SHADOW_H;
      const row = Math.round((SPRITE.GROUND_Y - 1) * (1 - part));
      k.drawImage(src.img, src.sx + f * SPRITE.FRAME_W + SPRITE.PAD, src.sy + row, cell, 1,
        f * w + SHADOW_LEAN - Math.round(part * SHADOW_LEAN), y, cell, 1);
    }
  }
  k.globalCompositeOperation = 'source-in';
  k.fillStyle = colors.shadow;
  k.fillRect(0, 0, c.width, c.height);
  rows.set(src.sy, c);
  return c;
}

function disc(g, cx, cy, r, col) {
  for (let y = -r; y <= r; y++) {
    const half = Math.floor(Math.sqrt(r * r - y * y));
    px(g, cx - half, cy + y, col, half * 2 + 1, 1);
  }
}

/** The runner's frames washed in one pale colour, for the rival. Made once per picture and stage. */
function ghostStrip(src, {ghosts, colors}) {
  let rows = ghosts.get(src.img);
  if (!rows) ghosts.set(src.img, rows = new Map());
  let c = rows.get(src.sy);
  if (c) return c;
  const w = SPRITE.FRAME_W * SPRITE.FRAMES;
  c = makeCanvas(w, SPRITE.FRAME_H);
  const k = c.getContext('2d');
  k.drawImage(src.img, src.sx, src.sy, w, SPRITE.FRAME_H, 0, 0, w, SPRITE.FRAME_H);
  k.globalCompositeOperation = 'source-atop';
  k.globalAlpha = 0.5;
  k.fillStyle = colors.rival;
  k.fillRect(0, 0, w, SPRITE.FRAME_H);
  // A one-pixel rim keeps the ghost legible when it passes in front of the sun.
  const outlined = makeCanvas(w, SPRITE.FRAME_H);
  const rim = outlined.getContext('2d');
  for (const [x, y] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) rim.drawImage(c, x, y);
  // Leave the sprite's two-pixel contact shadow off the outline.
  rim.clearRect(0, SPRITE.GROUND_Y + 1, w, SPRITE.FRAME_H - SPRITE.GROUND_Y - 1);
  rim.globalCompositeOperation = 'source-in';
  rim.fillStyle = colors.rival;
  rim.fillRect(0, 0, w, SPRITE.FRAME_H);
  rim.globalCompositeOperation = 'source-over';
  rim.drawImage(c, 0, 0);
  rows.set(src.sy, outlined);
  return outlined;
}

/** Draw one frame of the whole scene, far to near. */
function drawScene(g, {fine, scroll, tick, frame, look, usePreview, stage, fit, trail, lead, puffs, rival, lines, cheer}) {
  const track = trackArt();
  const {layers, colors} = track;
  g.imageSmoothingEnabled = false;

  // Sky, sun and slow clouds.
  g.drawImage(layers.sky, 0, 0);
  [[12, 50], [21, 30], [31, 70], [39, 40]].forEach(([y, len], i) => {
    const span = SCENE_W + 90;
    const x = Math.round(((i * 83 - scroll * DEPTH.clouds) % span + span) % span - 82);
    const edge = colors.clouds[i % 2];
    px(g, x, y, edge, len, 1);
    px(g, x + 6, y - 1, edge, len - 14, 1);
    px(g, x + 12, y - 2, edge, 11, 1);
    px(g, x + 9, y + 1, colors.clouds[2], len - 11, 1);
    px(g, x + len + 3, y, edge, 5, 1);
  });

  // Skyline, stands (bouncing while they cheer), floodlights and ad boards.
  drawStrip(g, layers.skyline, scroll * DEPTH.skyline, 27);
  drawStrip(g, layers.stands[cheer ? Math.floor(tick * 5) % 2 : 0], scroll * DEPTH.stands, 0);
  if (cheer) cameraFlashes(g, tick);
  drawStrip(g, layers.lights, scroll * DEPTH.lights, 0);
  drawStrip(g, layers.boards, scroll * DEPTH.boards, HORIZON + 5);

  drawStraight(g, layers.straight, scroll);

  // Embers, pollen or stars drifting by.
  for (let i = 0; i < 14; i++) {
    const ex = ((i * 41 - scroll / 2) % SCENE_W + SCENE_W) % SCENE_W;
    const ey = 8 + (i * 23 + Math.floor(tick * 10) * (1 + i % 3)) % 70;
    px(g, Math.floor(ex), ey, colors.specks[i % 3 ? 1 : 0]);
  }

  // Speed lines behind the runner.
  g.globalAlpha = 0.55;
  for (const l of lines) px(g, l.x, l.y, colors.speed, l.w, 1);
  g.globalAlpha = 1;

  // The rival (your best race), see-through, one lane further away.
  if (rival && rival.x > -SPRITE.FRAME_W && rival.x < SCENE_W) {
    const them = runnerSource(rival.look, rival.stage, {gear: null});
    if (them.ready) {
      g.globalAlpha = 0.74;
      g.drawImage(ghostStrip(them, track), rival.frame * SPRITE.FRAME_W, 0, SPRITE.FRAME_W, SPRITE.FRAME_H,
        rival.x, RUNNER_Y - RIVAL_LIFT, SPRITE.FRAME_W, SPRITE.FRAME_H);
      g.globalAlpha = 1;
    }
  }

  // The runner with their shadow (a rank kit's trail is part of the sprite, one from the Shop is drawn first).
  const src = runnerSource(look, stage, fit ? {gear: fit.gear(), detail: fine > 1} : {usePreview, detail: fine > 1});
  const x = RUNNER_X + lead;
  if (trail.id) drawGearTrail(g, trail.id, x + SPRITE.PAD + 34, RUNNER_Y + 53, tick, trail.grow);
  if (src.ready) {
    const shadow = castShadow(src, track);
    const w = shadow.width / SPRITE.FRAMES;
    g.globalAlpha = 0.5;
    g.drawImage(shadow, frame * w, 0, w, SHADOW_H, x + SPRITE.PAD - SHADOW_LEAN, RUNNER_Y + SPRITE.GROUND_Y, w, SHADOW_H);
    g.globalAlpha = 1;
    if (src.fine) {                                         // 3 x 2 frames, DETAIL times finer
      const w2 = SPRITE.FRAME_W * DETAIL, h2 = SPRITE.FRAME_H * DETAIL;
      g.imageSmoothingEnabled = fine < DETAIL;
      g.drawImage(src.fine, frame % 3 * w2, Math.floor(frame / 3) * h2, w2, h2, x, RUNNER_Y, SPRITE.FRAME_W, SPRITE.FRAME_H);
      g.imageSmoothingEnabled = false;
    } else {
      g.drawImage(src.img, src.sx + frame * SPRITE.FRAME_W, src.sy, SPRITE.FRAME_W, SPRITE.FRAME_H,
        x, RUNNER_Y, SPRITE.FRAME_W, SPRITE.FRAME_H);
    }
  }

  if (fit) fit.drawItem(g, x + SPRITE.PAD, RUNNER_Y, look, stage);

  // Dust from the feet, shrinking as it settles.
  for (const p of puffs) {
    const size = p.age > p.life * 0.6 ? Math.max(1, p.size - 1) : p.size;
    px(g, Math.round(p.x), Math.round(p.y) - size, colors.dust[p.age < p.life / 2 ? 0 : 1], size, size);
  }

  // Fans at the near rail, sliding past fastest of all.
  drawStrip(g, layers.fans, scroll * DEPTH.fans, SCENE_H - FANS_H + (cheer ? Math.floor(tick * 4) % 2 : 1));
}

/** Tiny camera flashes that pop up in the stands during a race. */
function cameraFlashes(g, tick) {
  const beat = Math.floor(tick * 6);
  for (let i = 0; i < 2; i++) {
    const n = (beat * 7919 + i * 104729) % 1009;
    if (n % 3) continue;                                    // not on every beat
    px(g, n % SCENE_W, 55 + (n % 6) * 3, '#FFFFFF', 2, 2);
  }
}
