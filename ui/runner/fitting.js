// The fitting room: what happens in the Shop's stadium picture (scene "shop").
//
//   fitting.show({look, gear, slot, close})   called on every render of the Shop
//
// It compares `gear` with what the runner has on. A change in the open section
// plays a little scene; any other change (leaving the section, another rank kit)
// is simply shown:
//   shoes, glasses, hats, things in hand   finish the stride, stand still, old one off, new one on, sparkle
//   kits                   the new kit appears from the shoulders down
//   trails                 keep running; the old trail shrinks, the new one grows
// Close up, the runner then jogs on slowly so the item can be seen moving.
//
// The camera is a CSS transform on the canvas: zooming draws nothing extra, which
// keeps it smooth on low-end phones. It lives here rather than in a CSS transition
// because every render replaces the canvas element.

import {noGear, BAREFOOT} from '../../services/gear.js';
import {characterStrip, itemSprite, partsReady, CELL, FRAME_W, PAD} from './avatar.js';
import {savedCharacter} from './sprites.js';
import {TAG} from './gearArt.js';

export const HOLD_FRAME = 0;                 // both feet and the face are easy to see here
const OFF_MS = 200, ON_MS = 520, AFTER_MS = 420, STAGGER = 150, SPARK_MS = 460;
const SLOW = 1.1;                            // m/s while looking closely
const SCENE_W = 256, SCENE_H = 144;          // same as scene.js (importing it would be circular)

/** Where the camera looks for each section: a point in the scene and how close. */
const CAMERAS = {
  shoes: {x: 109, y: 104, zoom: 3},          // calves and feet
  kits: {x: 121, y: 76, zoom: 2.3},          // shoulders to knees
  glasses: {x: 126, y: 49, zoom: 4.4},       // face
  hats: {x: 124, y: 45, zoom: 3.6},          // head and shoulders
  trails: {x: 84, y: 84, zoom: 1.65},        // the space behind the runner
  holdables: {x: 128, y: 74, zoom: 2.2}      // the hand swings from chin to hip
};
const WIDE = {x: SCENE_W / 2, y: SCENE_H / 2, zoom: 1};

const clamp = v => Math.max(0, Math.min(1, v));
const outCubic = p => 1 - (1 - p) ** 3;
const outBack = p => 1 + 2.2 * (p - 1) ** 3 + 1.2 * (p - 1) ** 2;      // overshoots a touch, then settles
const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

let look = 'rookie';
let worn = noGear();
let slow = false;
let play = null;                             // {slot, from, to, phase: 'stop' | 'off' | 'on' | 'after', at}
let trail = {id: null, grow: 1, next: undefined};
let sparks = null;                           // {at, points}
let camera = {...WIDE}, target = WIDE;

const withSlot = (slot, id) => ({...worn, [slot]: id});
const phase = (name, now) => { play.phase = name; play.at = now; };

/** How each piece of an item slides in: start offset, delay and which pixels. */
function pieces(slot, id) {
  const gear = withSlot(slot, id);
  if (slot === 'shoes') {
    return [
      {gear, tag: TAG.shoeNear, dx: 20, dy: 0, wait: 0},          // front foot: over the toes
      {gear, tag: TAG.shoeFar, dx: 1, dy: 16, wait: STAGGER}      // back foot points down: from below
    ];
  }
  if (!id) return [];
  if (slot === 'hats') return [{gear, tag: TAG.hat, dx: 0, dy: -26, wait: 0}];
  if (slot === 'glasses') return [{gear, tag: TAG.glasses, dx: 20, dy: -2, wait: 0}];
  if (slot === 'holdables') return [{gear, tag: TAG.held, dx: 24, dy: 0, wait: 0}];
  return [];
}

const SPARKS = {shoes: [[57, 86], [13, 77]], hats: [[48, 9]], glasses: [[54, 19]], kits: [[47, 40]], holdables: [[45, 52]]};

export const fitting = {
  /** The Shop as it should look now. `slot` = open section or null, `close` = zoomed in. */
  show(want) {
    const now = performance.now();
    target = want.slot && want.close ? CAMERAS[want.slot] : WIDE;
    slow = !!want.slot && want.close && want.slot !== 'trails';
    if (still()) camera = {...target};

    for (const slot of Object.keys(worn)) {
      const from = worn[slot], to = want.gear[slot] || null;
      if (from === to) continue;
      const animate = slot === want.slot && look === want.look && !still();
      worn = withSlot(slot, to);
      if (slot === 'trails') {
        if (animate) trail.next = to;
        else trail = {id: to, grow: 1, next: undefined};
      } else if (!animate) {
        play = null;
      } else if (play?.slot === slot && play.phase === 'stop') {
        play.to = to;                                            // tapped another one before it began
      } else {
        const standing = play?.slot === slot && play.phase !== 'after';
        play = {slot, from, to, phase: standing ? 'off' : 'stop', at: now};
      }
    }
    look = want.look;
  },

  /** Back to an empty room, so the next visit starts without an animation. */
  leave() {
    worn = noGear();
    trail = {id: null, grow: 1, next: undefined};
    play = sparks = null;
    camera = {...WIDE};
    target = WIDE;
  },

  /** Gear on the running picture. While an item is being changed it is drawn separately. */
  gear() {
    if (!play || play.phase === 'after') return worn;
    if (play.phase === 'stop' || play.slot === 'kits') return withSlot(play.slot, play.from);
    return withSlot(play.slot, play.slot === 'shoes' ? BAREFOOT : null);
  },

  /** Every pair of shoes in the picture now, also while they are being changed. */
  shoes: () => play?.slot === 'shoes' ? [play.from, play.to] : [worn.shoes],

  /** True while the camera is close, so the picture is shown larger than it is. */
  close: () => camera.zoom > 2,

  trail: () => ({id: trail.id, grow: outCubic(clamp(trail.grow))}),

  speed(normal) {
    if (play && play.phase !== 'stop') return 0;
    return slow && !still() ? SLOW : normal;
  },

  /** True while the runner has to stand still. Starts the change once the stride is finished. */
  standing(frame, now) {
    if (play?.phase === 'stop' && frame === HOLD_FRAME) phase('off', now);
    return !!play && play.phase !== 'stop';
  },

  step(now, dt) {
    // camera: glide towards the target, zoom in even steps
    const k = 1 - Math.exp(-dt * 6);
    camera.x += (target.x - camera.x) * k;
    camera.y += (target.y - camera.y) * k;
    camera.zoom *= (target.zoom / camera.zoom) ** k;

    if (trail.next !== undefined) {
      trail.grow -= dt * 5;
      if (trail.grow <= 0 || !trail.id) trail = {id: trail.next, grow: 0, next: undefined};
    } else {
      trail.grow = Math.min(1, trail.grow + dt * 1.5);
    }

    if (sparks && now - sparks.at > SPARK_MS) sparks = null;
    if (!play || play.phase === 'stop') return;
    const t = now - play.at;
    if (play.phase === 'off' && t > (play.slot === 'kits' ? 0 : OFF_MS)) phase('on', now);
    else if (play.phase === 'on' && t > ON_MS + (play.slot === 'shoes' ? STAGGER : 0)) {
      if (play.to) sparks = {at: now, points: SPARKS[play.slot]};
      phase('after', now);
    } else if (play.phase === 'after' && t > AFTER_MS) play = null;
  },

  /** Point the canvas at the camera. The centre is limited so no empty edge ever shows. */
  aim(canvas) {
    const z = Math.abs(camera.zoom - target.zoom) < 0.002 ? target.zoom : camera.zoom;
    const half = 0.5 / z;
    const cx = Math.max(half, Math.min(1 - half, camera.x / SCENE_W));
    const cy = Math.max(half, Math.min(1 - half, camera.y / SCENE_H));
    const move = `translate(${((0.5 - cx * z) * 100).toFixed(2)}%, ${((0.5 - cy * z) * 100).toFixed(2)}%) scale(${z.toFixed(4)})`;
    if (canvas.style.transform === move) return;
    canvas.style.transformOrigin = '0 0';
    canvas.style.transform = move;
  },

  /** The item on its way on or off, and the sparkle when it lands. (x, y) = the runner's cell. */
  drawItem(g, x, y, lookNow, stage) {
    const now = performance.now(), who = savedCharacter();
    if (who && partsReady() && play && (play.phase === 'off' || play.phase === 'on')) {
      const off = play.phase === 'off', t = now - play.at;
      if (play.slot === 'kits') {
        if (!off) wipeKit(g, x, y, characterStrip(who, lookNow, stage, withSlot('kits', play.to)), clamp(t / ON_MS));
      } else {
        for (const p of pieces(play.slot, off ? play.from : play.to)) {
          const q = off ? 1 - clamp(t / OFF_MS) : clamp((t - p.wait) / ON_MS);
          const art = q > 0 && itemSprite(who, lookNow, stage, p.gear, p.tag, HOLD_FRAME);
          if (!art) continue;
          const away = 1 - (off ? q : outBack(q));
          g.globalAlpha = clamp(q * 3);
          g.drawImage(art, Math.round(x + p.dx * away), Math.round(y + p.dy * away), CELL, CELL);
          g.globalAlpha = 1;
        }
      }
    }
    if (sparks) drawSparks(g, x, y, clamp((now - sparks.at) / SPARK_MS));
  }
};

/** The new kit shows from the shoulders down to a bright line that moves over the body. */
const KIT_TOP = 24, KIT_BOTTOM = 72;
function wipeKit(g, x, y, strip, p) {
  if (!strip) return;
  const line = Math.round(KIT_TOP + (KIT_BOTTOM - KIT_TOP) * outCubic(p));
  g.drawImage(strip, HOLD_FRAME * FRAME_W + PAD, 0, CELL, line, x, y, CELL, line);
  g.globalAlpha = 0.9 * (1 - p);
  g.fillStyle = '#FFF2C4';
  g.fillRect(x + 28, y + line, 36, 1);
  g.globalAlpha = 1;
}

function drawSparks(g, x, y, p) {
  const r = 9 + outCubic(p) * 9, size = p < 0.5 ? 2 : 1;
  for (const [sx, sy] of sparks.points) {
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2 + 0.3;
      g.fillStyle = i % 2 ? '#FFFFFF' : '#FFD27A';
      g.fillRect(Math.round(x + sx + Math.cos(a) * r), Math.round(y + sy + Math.sin(a) * r * 0.8), size, size);
    }
  }
}
