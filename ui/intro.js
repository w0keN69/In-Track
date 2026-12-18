// Start-up intro: a 3.2 second animation shown over the app when it opens.
//
// What it shows (Ember colours):
//   1. Pieces of the In Track icon fly in and lock together with a light sweep.
//   2. A track line ignites, Blaze sprints across it, and the letters of
//      IN TRACK stream out of the flame trail, hot and stretched, then settle.
//   3. A light pulse runs round the ring, then the overlay fades into the app.
//
// Rules:
//   - The logo is never redrawn: the pieces in public/intro/ are pixels cut
//     from the original icon, and the last frames show public/icons/icon-512.png.
//   - The app loads and renders underneath; the intro never delays it.
//   - Tap, click or any key skips. Skipped when the phone asks for reduced
//     motion, after it played once in this session, or with
//     localStorage 'inTrack.intro' = 'off'.
//   - Any error removes the overlay quietly; it can never stop the app.
//
// Drawing happens on one <canvas> in a 1080x1920 design space, scaled to fit
// the screen. render(t) draws the frame for app time t (seconds).

import {
  INTRO_SECONDS, clamp, lerp, prog, showcaseTime, bezier, shouldPlayIntro
} from './introTimeline.js';

const PLAYED_KEY = 'inTrack.introPlayed';

// ---------- Palette and easing ----------
const P = { bg0: '#0D0505', bg1: '#2A0B06', light: '242,107,29', hot: '245,166,35', text: '#F5F0EB' };
const premium = bezier(0.4, 0, 0.2, 1);       // calm, no overshoot
const emphasized = bezier(0.05, 0.7, 0.1, 1); // fast start, long settle
const decel = bezier(0, 0, 0, 1);
const runEase = bezier(0.3, 0.15, 0.7, 0.85);

// ---------- Layout (design space) ----------
const W = 1080, H = 1920;
const S = 480;                         // icon size
const CX = W / 2, CY = 760;            // icon centre
const K = S / 512;                     // the piece images are 512 px
const RC = { x: 255.75, y: 252.5 };    // ring centre inside the 512 px icon
const TEXT_Y = CY + S / 2 + 330;
const TRACK_Y = TEXT_Y + 22;
const T_LOCK = 3.3;                    // showcase time the logo locks

// Runner: Blaze, top body stage, from the app's own sprite sheet (ui/runner/sprites.js layout).
const RUN = { src: 'public/runner/blaze.png', w: 140, h: 96, frames: 6, row: 4, ground: 91, scale: 4 };
const R0 = 3.85, R1 = 5.35;            // showcase time Blaze crosses the screen
const TRAIL_BACK = 86 * RUN.scale;     // trail root inside the sprite (letters come out here)
const runX = (t) => lerp(-RUN.w * RUN.scale, W + 40, runEase(prog(t, R0, R1)));

// Wordmark font: Kanit Black Italic (SIL Open Font License, public/fonts/).
const FONT = { family: 'Kanit', file: 'public/fonts/kanit-latin-900-italic.woff2', size: 126, spacing: 4 };
const FONT_CSS = `italic 900 ${FONT.size}px "${FONT.family}", "Arial Black", sans-serif`;

// ---------- State ----------
let overlay = null, canvas = null, ctx = null, off = null, og = null;
let img = {}, pieces = [], letters = null, particles = [];
let startTime = 0, rafId = 0, finished = false;

function startIntro() {
  // Overlay goes up straight away so the app never flashes before the intro.
  overlay = document.createElement('div');
  overlay.className = 'intro';
  overlay.setAttribute('aria-hidden', 'true');
  canvas = document.createElement('canvas');
  const hint = document.createElement('span');
  hint.className = 'intro-skip';
  hint.textContent = 'Tap to skip';
  overlay.append(canvas, hint);
  document.body.appendChild(overlay);
  ctx = canvas.getContext('2d');
  off = document.createElement('canvas');
  off.width = W; off.height = H;
  og = off.getContext('2d');

  overlay.addEventListener('pointerdown', finish);
  window.addEventListener('keydown', finish, {once: true});
  window.addEventListener('resize', sizeCanvas);
  sizeCanvas();

  // Wait for the pictures and the font, but never more than 900 ms.
  const pictures = ['tile', 'ring', 'dot', 'line'].map(n => loadImage(n, `public/intro/${n}.${n === 'tile' ? 'webp' : 'png'}`));
  pictures.push(loadImage('icon', 'public/icons/icon-512.png'), loadImage('runner', RUN.src));
  const font = ('FontFace' in window)
    ? new FontFace(FONT.family, `url(${FONT.file})`, {weight: '900', style: 'italic'}).load()
        .then(f => { document.fonts.add(f); }).catch(() => {})
    : Promise.resolve();
  const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('intro assets slow')), 900));
  Promise.race([Promise.all([...pictures, font]), timeout])
    .then(() => {
      if (finished) return;
      buildPieces(); buildParticles();
      startTime = performance.now();
      rafId = requestAnimationFrame(tick);
    })
    .catch(() => finish());
}

function loadImage(name, src) {
  return new Promise((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error('intro image failed: ' + src));
    i.src = src;
    img[name] = i;
  });
}

// Canvas fills the screen at device resolution; the design space is scaled to fit inside it.
let view = {scale: 1, x: 0, y: 0, dpr: 1};
function sizeCanvas() {
  if (!canvas) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const vw = window.innerWidth, vh = window.innerHeight;
  canvas.width = Math.round(vw * dpr); canvas.height = Math.round(vh * dpr);
  const scale = Math.min(vw / W, vh / H);
  view = {scale, dpr, x: (vw - W * scale) / 2, y: (vh - H * scale) / 2};
}

function tick(now) {
  if (finished) return;
  const t = (now - startTime) / 1000;
  try {
    render(Math.min(t, INTRO_SECONDS));
  } catch (e) {
    finish(); return;
  }
  if (t >= INTRO_SECONDS) finish();
  else rafId = requestAnimationFrame(tick);
}

// Fade the overlay out and remove it (also used for skip and for errors).
function finish() {
  if (finished) return;
  finished = true;
  cancelAnimationFrame(rafId);
  window.removeEventListener('resize', sizeCanvas);
  window.removeEventListener('keydown', finish);
  if (!overlay) return;
  overlay.classList.add('intro-out');
  setTimeout(removeOverlay, 400);
}
function removeOverlay() {
  if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
  overlay = canvas = ctx = null;
}

// ---------- Pieces of the icon ----------
// The ring is cut into three arcs. Each piece has a start offset, a rotation
// around the ring centre and a depth scale, and a time window (showcase time).
function wedge(a0, a1) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.beginPath(); g.moveTo(RC.x, RC.y);
  g.arc(RC.x, RC.y, 350, a0 * Math.PI / 180, a1 * Math.PI / 180); g.closePath();
  g.clip(); g.drawImage(img.ring, 0, 0);
  return c;
}
function buildPieces() {
  pieces = [
    { im: wedge(255, 375), from: { x: 620, y: -760, r: -140, s: 1.7 }, t0: 0.55, t1: 2.75 },
    { im: wedge(15, 135),  from: { x: 680, y: 640, r: 120, s: 1.5 },  t0: 0.75, t1: 2.9 },
    { im: wedge(135, 256), from: { x: -700, y: 420, r: -110, s: 1.6 }, t0: 0.95, t1: 3.05 },
    { im: img.line, from: { x: -900, y: 0, r: 0, s: 1 }, t0: 1.6, t1: 3.1, slide: true },
    { im: img.dot,  from: { x: 0, y: 0, r: -300, s: 1 }, t0: 1.9, t1: 3.25, orbit: true }
  ];
}
function buildParticles() {
  particles = Array.from({length: 22}, (_, i) => {
    const r = (n) => { const x = Math.sin(i * 127.1 + n * 311.7) * 43758.5; return x - Math.floor(x); };
    return { x: r(1) * W, y: r(2) * H, vx: (r(3) - 0.5) * 18, vy: -6 - r(4) * 14, z: 0.4 + r(5) * 0.8, ph: r(6) * 6 };
  });
}

function pieceState(p, t) {
  const raw = prog(t, p.t0, p.t1);
  if (p.orbit) return { x: 0, y: 0, r: lerp(p.from.r, 0, premium(raw)), s: 1, a: clamp(raw * 4) };
  if (p.slide) return { x: lerp(p.from.x, 0, emphasized(raw)), y: 0, r: 0, s: 1, a: clamp(raw * 3) };
  const e = emphasized(raw);
  const eR = premium(prog(t, p.t0 + 0.3, p.t1));
  return {
    x: p.from.x * (1 - e) ** 1.4, y: p.from.y * (1 - e) ** 1.1,
    r: lerp(p.from.r, 0, eR), s: lerp(p.from.s, 1, e), a: clamp(raw * 3)
  };
}

function drawPiece(p, st, alpha, blurPx) {
  ctx.save();
  ctx.globalAlpha = alpha * st.a;
  if (blurPx > 0.3) ctx.filter = `blur(${blurPx.toFixed(1)}px)`;
  ctx.translate(CX + st.x, CY + st.y);
  ctx.scale(st.s, st.s);
  const ox = (RC.x - 256) * K, oy = (RC.y - 256) * K;   // rotate around the ring centre
  ctx.translate(ox, oy); ctx.rotate(st.r * Math.PI / 180); ctx.translate(-ox, -oy);
  ctx.drawImage(p.im, -S / 2, -S / 2, S, S);
  ctx.restore();
}

// ---------- One frame ----------
function render(tApp) {
  const t = showcaseTime(tApp);
  const speed = 2.4;                    // the app cut runs about 2.4x the showcase speed

  // whole screen background, then switch to the fitted design space
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.filter = 'none';
  ctx.fillStyle = P.bg0; ctx.fillRect(0, 0, canvas.width, canvas.height);
  const s = view.scale * view.dpr;
  ctx.setTransform(s, 0, 0, s, view.x * view.dpr, view.y * view.dpr);

  // centre glow, with a final subtle lift
  const glowA = 0.55 * premium(prog(t, 0.1, 1.6)) + 0.25 * premium(prog(t, 6.0, 7.4));
  const gr = ctx.createRadialGradient(CX, CY, 0, CX, CY, 900);
  gr.addColorStop(0, P.bg1); gr.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = clamp(glowA); ctx.fillStyle = gr; ctx.fillRect(-W, -H, W * 3, H * 3);
  ctx.globalAlpha = 1;

  // a few slow sparks, gone by the end so the final frame is still
  const partA = 0.5 * prog(t, 0.2, 1.2) * (1 - prog(t, 5.5, 7.5));
  if (partA > 0) {
    ctx.globalCompositeOperation = 'lighter';
    for (const p of particles) {
      const x = (p.x + p.vx * t + W) % W, y = ((p.y + p.vy * t * p.z) % H + H) % H;
      const a = partA * (0.5 + 0.5 * Math.sin(t * 1.3 + p.ph)) * p.z;
      ctx.fillStyle = `rgba(${P.hot},${(a * 0.7).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(x, y, 1.4 + p.z * 1.6, 0, 7); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  drawTrack(t);
  drawLogo(t, speed);
  drawWord(t);
  drawRunner(t, tApp);

  const pk = prog(t, 6.0, 7.2);
  if (pk > 0 && pk < 1) drawRingPulse(premium(pk));
}

function drawLogo(t, speed) {
  const tileK = premium(prog(t, 2.4, 3.2));
  const lockK = premium(prog(t, T_LOCK - 0.15, T_LOCK + 0.35));   // crossfade to the original icon
  const optBlur = 7 * (1 - premium(prog(t, T_LOCK - 0.25, T_LOCK + 0.35))) * prog(t, 2.8, T_LOCK - 0.25);
  const punch = 1 + 0.025 * Math.sin(Math.PI * prog(t, T_LOCK, T_LOCK + 0.45));

  ctx.save();
  ctx.translate(CX, CY); ctx.scale(punch, punch); ctx.translate(-CX, -CY);
  if (tileK > 0 && lockK < 1) {
    ctx.save(); ctx.globalAlpha = tileK * (1 - lockK) * 0.95;
    if (optBlur > 0.3) ctx.filter = `blur(${optBlur.toFixed(1)}px)`;
    ctx.drawImage(img.tile, CX - S / 2, CY - S / 2, S, S); ctx.restore();
  }
  // glowing outline traced round the tile
  const traceK = premium(prog(t, 2.3, 3.3)), traceFade = 1 - prog(t, 3.3, 4.0);
  if (traceK > 0 && traceFade > 0 && ctx.roundRect) {
    ctx.save();
    const r = 95 * S / 440, x0 = CX - S / 2 + 1, y0 = CY - S / 2 + 1, side = S - 2;
    ctx.beginPath(); ctx.roundRect(x0, y0, side, side, r);
    const per = 4 * side - (8 - 2 * Math.PI) * r;
    ctx.setLineDash([per * traceK, per]);
    ctx.strokeStyle = `rgba(${P.light},${0.55 * traceFade})`; ctx.lineWidth = 2;
    ctx.shadowColor = `rgba(${P.light},0.9)`; ctx.shadowBlur = 18;
    ctx.stroke(); ctx.restore();
  }
  // pieces with light trails and motion blur
  if (lockK < 1) {
    for (const p of pieces) {
      if (t < p.t0) continue;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 14; i++) {
        const ta = t - i * 0.03 * speed, tb = t - (i + 1) * 0.03 * speed;
        if (tb < p.t0) break;
        const a = pieceState(p, ta), b = pieceState(p, tb);
        if (Math.hypot(a.x - b.x, a.y - b.y) < 0.5) continue;
        ctx.strokeStyle = `rgba(${P.light},${(0.35 * (1 - i / 14) * (1 - lockK)).toFixed(3)})`;
        ctx.lineWidth = 3 * (1 - i / 14) + 0.5;
        ctx.beginPath(); ctx.moveTo(CX + a.x, CY + a.y); ctx.lineTo(CX + b.x, CY + b.y); ctx.stroke();
      }
      ctx.restore();
      const st = pieceState(p, t);
      const prev = pieceState(p, t - 0.03 * speed);
      const vel = Math.hypot(st.x - prev.x, st.y - prev.y) + Math.abs(st.r - prev.r) * 3;
      const ghosts = Math.min(5, Math.floor(vel / 8));
      for (let g = ghosts; g >= 1; g--) {
        drawPiece(p, pieceState(p, t - g * 0.012 * speed), 0.18 * (1 - g / (ghosts + 1)) * (1 - lockK), 0);
      }
      drawPiece(p, st, 1 - lockK, Math.max((st.s - 1) * 10, optBlur));
    }
  }
  // the untouched original icon
  if (lockK > 0) {
    ctx.save(); ctx.globalAlpha = lockK;
    if (optBlur > 0.3) ctx.filter = `blur(${optBlur.toFixed(1)}px)`;
    ctx.drawImage(img.icon, CX - S / 2, CY - S / 2, S, S); ctx.restore();
  }
  ctx.restore();

  // soft flash at the lock
  const fl = prog(t, T_LOCK, T_LOCK + 0.5);
  if (fl > 0 && fl < 1) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const fg = ctx.createRadialGradient(CX, CY, 0, CX, CY, S * (0.6 + fl));
    fg.addColorStop(0, `rgba(${P.hot},${(0.22 * (1 - fl)).toFixed(3)})`); fg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fg; ctx.fillRect(CX - 1100, CY - 1100, 2200, 2200); ctx.restore();
  }
  // light sweep across the icon (diagonal band, only inside the icon's shape)
  const sw = prog(t, 3.5, 4.2);
  if (sw > 0 && sw < 1) {
    resetOff();
    og.drawImage(img.icon, CX - S / 2, CY - S / 2, S, S);
    og.globalCompositeOperation = 'source-in';
    const x = lerp(CX - S, CX + S, premium(sw));
    const g = og.createLinearGradient(x - 80, CY - 80, x + 80, CY + 80);
    g.addColorStop(0, `rgba(${P.hot},0)`); g.addColorStop(0.5, `rgba(${P.hot},0.16)`); g.addColorStop(1, `rgba(${P.hot},0)`);
    og.fillStyle = g; og.fillRect(0, 0, W, H);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(off, 0, 0); ctx.restore();
  }
}

function resetOff() {
  og.setTransform(1, 0, 0, 1, 0, 0);
  og.globalCompositeOperation = 'source-over';
  og.globalAlpha = 1;
  og.clearRect(0, 0, W, H);
}

// ---------- Track line, runner, wordmark ----------
function drawTrack(t) {
  const draw = premium(prog(t, 3.55, 4.15));
  if (draw <= 0) return;
  const settle = 1 - 0.5 * premium(prog(t, 5.2, 6.0));
  ctx.save();
  const g = ctx.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, 'rgba(139,15,10,0)'); g.addColorStop(0.2, `rgba(${P.light},0.7)`);
  g.addColorStop(0.5, `rgba(${P.hot},0.9)`); g.addColorStop(0.8, `rgba(${P.light},0.7)`); g.addColorStop(1, 'rgba(139,15,10,0)');
  ctx.globalAlpha = settle;
  ctx.fillStyle = g; ctx.fillRect(0, TRACK_Y, W * draw, 3);
  ctx.restore();
  // light streak along the track near the end
  const sk = prog(t, 6.0, 7.0);
  if (sk > 0 && sk < 1) {
    const sx = lerp(-200, W + 200, premium(sk));
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const sg = ctx.createLinearGradient(sx - 220, 0, sx, 0);
    sg.addColorStop(0, `rgba(${P.hot},0)`); sg.addColorStop(1, `rgba(255,240,220,${0.8 * Math.sin(Math.PI * sk)})`);
    ctx.fillStyle = sg; ctx.fillRect(sx - 220, TRACK_Y - 1, 220, 5); ctx.restore();
  }
}

function drawRunner(t, tApp) {
  const rk = prog(t, R0, R1);
  if (rk <= 0 || rk >= 1) return;
  const x = runX(t);
  const frame = Math.floor(tApp / 0.07) % RUN.frames;      // legs follow real time
  ctx.save(); ctx.globalCompositeOperation = 'lighter';     // warm light on the track
  const cx = x + 100 * RUN.scale;
  const sp = ctx.createRadialGradient(cx, TRACK_Y, 0, cx, TRACK_Y, 260);
  sp.addColorStop(0, `rgba(${P.light},0.22)`); sp.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sp; ctx.fillRect(cx - 260, TRACK_Y - 260, 520, 520); ctx.restore();
  ctx.save(); ctx.imageSmoothingEnabled = false;            // crisp pixel art
  ctx.drawImage(img.runner, frame * RUN.w, RUN.row * RUN.h, RUN.w, RUN.h,
    Math.round(x), TRACK_Y - RUN.ground * RUN.scale, RUN.w * RUN.scale, RUN.h * RUN.scale);
  ctx.restore();
}

// Letter positions, and the moment the runner's trail passes each one.
function layoutWord() {
  og.setTransform(1, 0, 0, 1, 0, 0);
  og.font = FONT_CSS;
  const text = [...'IN TRACK'];
  const widths = text.map(ch => og.measureText(ch).width + (ch === ' ' ? 0 : FONT.spacing));
  const total = widths.reduce((a, b) => a + b, 0);
  let x = CX - total / 2;
  letters = text.map((ch, i) => { const o = {ch, x, w: widths[i]}; x += widths[i]; return o; })
    .filter(o => o.ch !== ' ');
  for (const L of letters) {
    let lo = R0, hi = R1;
    for (let i = 0; i < 30; i++) {
      const m = (lo + hi) / 2;
      if (runX(m) + TRAIL_BACK < L.x + L.w / 2) lo = m; else hi = m;
    }
    L.t = hi;
  }
}

function drawWord(t) {
  if (!letters) layoutWord();
  if (t < letters[0].t - 0.01) return;
  resetOff();
  og.font = FONT_CSS; og.textAlign = 'left'; og.textBaseline = 'alphabetic';
  const y = TRACK_Y - 98;                     // letters sit at the height of the flame trail
  const fill = og.createLinearGradient(0, -FONT.size * 0.72, 0, FONT.size * 0.02);
  fill.addColorStop(0, '#F5A623'); fill.addColorStop(0.55, '#F26B1D');
  fill.addColorStop(0.56, '#E8380D'); fill.addColorStop(1, '#A3150B');   // 80s split gradient
  const glows = [];
  for (const L of letters) {
    const age = t - L.t;
    if (age < 0) continue;
    const k = premium(clamp(age / 0.5));      // 0 = just left the trail, 1 = settled
    const stretch = lerp(1.7, 1, k);
    const drift = lerp(46, 0, k);
    og.save();
    og.globalAlpha = clamp(age / 0.06);
    og.translate(L.x + drift + L.w, y);       // anchored on the runner's side
    og.scale(stretch, 1); og.translate(-L.w, 0);
    og.fillStyle = '#3A0D07'; og.fillText(L.ch, 5, 5);   // drop shadow
    og.fillStyle = fill; og.fillText(L.ch, 0, 0);
    og.restore();
    if (k < 1) glows.push({x: L.x + drift + L.w / 2, heat: 1 - k});
  }
  ctx.drawImage(off, 0, 0);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';   // letters glow hot, then cool
  const gy = y - FONT.size * 0.35;
  for (const gl of glows) {
    const g = ctx.createRadialGradient(gl.x, gy, 0, gl.x, gy, 130);
    g.addColorStop(0, `rgba(${P.hot},${(0.45 * gl.heat).toFixed(3)})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(gl.x - 130, gy - 130, 260, 260);
  }
  ctx.restore();
}

// A glint that starts at the dot and travels clockwise round the ring.
function drawRingPulse(e) {
  const ang = (-90 + e * 330) * Math.PI / 180;
  const rx = CX + (RC.x - 256) * K + Math.cos(ang) * 132.5 * K;
  const ry = CY + (RC.y - 256) * K + Math.sin(ang) * 132.5 * K;
  const fade = Math.sin(Math.PI * e);
  resetOff();
  og.drawImage(img.ring, CX - S / 2, CY - S / 2, S, S);
  og.globalCompositeOperation = 'source-in';
  const g = og.createRadialGradient(rx, ry, 0, rx, ry, 90);
  g.addColorStop(0, `rgba(255,244,225,${0.85 * fade})`); g.addColorStop(1, 'rgba(255,255,255,0)');
  og.fillStyle = g; og.fillRect(0, 0, W, H);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(off, 0, 0);
  const h = ctx.createRadialGradient(rx, ry, 0, rx, ry, 120);
  h.addColorStop(0, `rgba(${P.light},${0.28 * fade})`); h.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = h; ctx.fillRect(rx - 130, ry - 130, 260, 260);
  ctx.restore();
}

// ---------- Should it play? ----------
// (At the end of the file so every constant above is defined before it starts.)
function readFlag(getStorage, key) {
  try { return getStorage().getItem(key); } catch (e) { return null; }   // storage can be blocked
}
try {
  const reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  if (shouldPlayIntro({
    reducedMotion,
    playedThisSession: readFlag(() => sessionStorage, PLAYED_KEY) === '1',
    setting: readFlag(() => localStorage, 'inTrack.intro')
  })) {
    try { sessionStorage.setItem(PLAYED_KEY, '1'); } catch (e) { /* private mode: play anyway */ }
    startIntro();
  }
} catch (e) {
  removeOverlay();   // never let the intro stop the app
}
