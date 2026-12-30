// Track runner mini game: pure rules, no DOM. Safe to import under Node (tests).
//
// What lives here:
//   - the runner's saved shape (defaultRunner / normalizeRunner)
//   - runner ranks (Rookie, Club, Marathon, Iron Man Runner), when they
//     unlock and how close the next one is
//   - training points and body stage
//   - the stat build and its limits
//   - the race simulation: stats (and sprint taps) in, distance / laps / lap times out
//   - the rival: a replay of the player's own best race
//
// IMPORTANT: nothing in this file changes XP or coins. Races give no coins
// and gear from the Shop (services/gear.js) is for looks only. Training points are read from progress
// you already have (habit check-offs, focus blocks, full days, streaks); they
// are not stored, so changing the numbers below never loses anything.
// Training point numbers approved by Tiaan on 2026-12-18.

import {levelFromXp, xpAtLevel, isFullDay} from './game.js';
import {localDateKey} from '../utils/date.js';
import {normalizeAvatar} from './avatar.js';
import {cleanOwned, cleanWorn, noGear, RANK_REWARDS} from './gear.js';
import {sprintBoost, cleanSprints} from './sprint.js';

// ---------------------------------------------------------------------------
// Stats and looks
// ---------------------------------------------------------------------------

export const STAT_KEYS = ['speed', 'stamina', 'strength', 'endurance'];
export const STAT_MIN = 1;
export const STAT_MAX = 20;

export const STAT_INFO = {
  speed: {name: 'Speed', note: 'Top running speed'},
  stamina: {name: 'Stamina', note: 'Size of the stamina bar'},
  strength: {name: 'Strength', note: 'How fast you get up to speed'},
  endurance: {name: 'Endurance', note: 'How slowly stamina drains'}
};

/**
 * Runner ranks, lowest first. Each rank is the player's progression title and
 * unlocks that rank's kit. `streak` is an alternative way in (best streak in days).
 * The ids are the old look ids (rookie/club/pro/blaze): they are what saved
 * data and the sprite sheets use, so they must not change. Only names changed.
 */
export const LOOKS = [
  {id: 'rookie', name: 'Rookie Runner', short: 'Rookie', level: 1, note: 'Your own look and kit. Everyone starts here.'},
  {id: 'club', name: 'Club Runner', short: 'Club', level: 5, note: 'Club kit in Ember red with a headband.'},
  {id: 'pro', name: 'Marathon Runner', short: 'Marathon', level: 10, note: 'Racing vest, spikes and speed streaks.'},
  {id: 'blaze', name: 'Iron Man Runner', short: 'Iron Man', level: 20, streak: 30, note: 'Gold kit, headband and a flame trail.'}
];

/**
 * Body stages, softest first, by training points earned. The sprite sheets
 * hold one row per stage. A full day is about 9 points (7 habits + 2), so:
 * Moving ~3 days, Fit ~11 days, Athletic ~4 weeks, Defined ~8 weeks.
 */
export const BODY_STAGES = [
  {name: 'Starter', points: 0},
  {name: 'Moving', points: 30},
  {name: 'Fit', points: 100},
  {name: 'Athletic', points: 250},
  {name: 'Defined', points: 500}
];

// ---------------------------------------------------------------------------
// Saved data
// ---------------------------------------------------------------------------

/** A fresh runner: Rookie look, every stat at 1, no races yet. */
export function defaultRunner() {
  return {
    look: 'rookie',
    build: {speed: 1, stamina: 1, strength: 1, endurance: 1},
    lastRespec: null,        // local date key of the last day a stat was lowered
    best: null,              // {distance, bestLap, time, date, run} of the longest race (run: see cleanRun)
    races: [],               // last RACE_LOG races, newest first
    avatar: null,            // the player's own character (services/avatar.js); null until made in the creator
    owned: [],               // purchases and earned cosmetics (services/gear.js)
    worn: noGear()           // gear that is on, per section
  };
}

const RACE_LOG = 20;
const clampStat = n => Math.max(STAT_MIN, Math.min(STAT_MAX, Math.round(Number(n) || STAT_MIN)));
const num = n => (Number.isFinite(Number(n)) ? Number(n) : 0);

/** Repair any saved runner (missing, old or hand-edited) into the current shape. Never throws. */
export function normalizeRunner(raw) {
  const r = defaultRunner();
  if (!raw || typeof raw !== 'object') return r;
  r.look = LOOKS.some(l => l.id === raw.look) ? raw.look : 'rookie';
  const build = raw.build && typeof raw.build === 'object' ? raw.build : {};
  for (const key of STAT_KEYS) r.build[key] = clampStat(build[key]);
  r.lastRespec = typeof raw.lastRespec === 'string' ? raw.lastRespec : null;
  r.best = raw.best && typeof raw.best === 'object' ? {...cleanRace(raw.best), run: cleanRun(raw.best.run)} : null;
  r.races = Array.isArray(raw.races) ? raw.races.filter(x => x && typeof x === 'object').slice(0, RACE_LOG).map(cleanRace) : [];
  r.avatar = raw.avatar && typeof raw.avatar === 'object' ? normalizeAvatar(raw.avatar) : null;
  r.owned = cleanOwned(raw.owned);
  r.worn = cleanWorn(raw.worn, r.owned);
  return r;
}

function cleanRace(x) {
  return {
    distance: Math.max(0, num(x.distance)),
    time: Math.max(0, num(x.time)),
    laps: Math.max(0, Math.floor(num(x.laps))),
    bestLap: x.bestLap == null ? null : Math.max(0, num(x.bestLap)),
    date: typeof x.date === 'string' ? x.date : null
  };
}

/**
 * What is needed to replay a best race as the rival: the stats, form and
 * sprints it was run with, and how the runner looked. Null for best races
 * saved before rivals existed.
 */
function cleanRun(x) {
  if (!x || typeof x !== 'object' || !x.build || typeof x.build !== 'object') return null;
  const build = {};
  for (const key of STAT_KEYS) build[key] = clampStat(x.build[key]);
  return {
    build,
    form: Math.max(0, Math.min(1, num(x.form))),
    sprints: cleanSprints(x.sprints),
    look: LOOKS.some(l => l.id === x.look) ? x.look : 'rookie',
    stage: Math.max(0, Math.min(BODY_STAGES.length - 1, Math.round(num(x.stage))))
  };
}

// ---------------------------------------------------------------------------
// Progress -> training points, body stage, looks
// ---------------------------------------------------------------------------

/** Highest streak ever seen: today's streak, any day in history, or the best the cloud remembers. */
export function bestStreak(data) {
  const fromHistory = (data.history || []).reduce((m, h) => Math.max(m, Number(h.streak) || 0), 0);
  return Math.max(Number(data.streak) || 0, Number(data.bestStreak) || 0, fromHistory);
}

/**
 * Training points (approved by Tiaan, 2026-12-18):
 *   1 per habit check-off ever, 1 per focus block,
 *   2 per full day (every habit done), +1/+2/+3/+5 for streak days 3/7/14/30.
 * Worked out from saved progress every time, never stored.
 */
export function trainingPoints(data, completed) {
  const checks = Object.keys(completed || {}).filter(k => completed[k]).length;
  const focus = (data.focusSessions || []).length;
  const history = (data.history || []).filter(isFullDay);
  const fullDays = history.length * 2;
  const streakBonus = history.reduce((sum, h) => sum + ({3: 1, 7: 2, 14: 3, 30: 5}[Number(h.streak)] || 0), 0);
  return checks + focus + fullDays + streakBonus;
}

/** Index into BODY_STAGES for a number of training points. */
export function bodyStage(points) {
  let stage = 0;
  BODY_STAGES.forEach((s, i) => { if (points >= s.points) stage = i; });
  return stage;
}

/** Looks with unlocked true/false and a short "how to unlock" line. */
export function lookModel(data) {
  const level = levelFromXp(data.xp || 0);
  const streak = bestStreak(data);
  return LOOKS.map(l => {
    const unlocked = level >= l.level || (l.streak && streak >= l.streak);
    const how = l.level === 1 ? 'Unlocked'
      : 'Level ' + l.level + (l.streak ? ' or a ' + l.streak + ' day streak' : '');
    return {...l, unlocked: !!unlocked, how};
  });
}

/**
 * The player's rank: the highest rank reached, and how close the next one is.
 * Progress to the next rank is the XP earned since the current rank's level,
 * out of the XP that rank needs. For a rank with a streak route too, whichever
 * route is further along counts (so a long streak shows up).
 */
export function rankModel(data) {
  const ranks = lookModel(data).map((r, i) => ({...r, number: i + 1}));
  let index = 0;
  ranks.forEach((r, i) => { if (r.unlocked) index = i; });
  const current = ranks[index];
  const nextRank = ranks[index + 1] || null;
  let next = null;
  if (nextRank) {
    const xp = data.xp || 0;
    const level = levelFromXp(xp);
    const start = xpAtLevel(current.level);
    const byLevel = (xp - start) / Math.max(1, xpAtLevel(nextRank.level) - start);
    const streak = bestStreak(data);
    const byStreak = nextRank.streak ? streak / nextRank.streak : 0;
    next = {
      ...nextRank,
      level, levelsLeft: Math.max(0, nextRank.level - level),
      streak: nextRank.streak || null, bestStreak: streak,
      pct: Math.round(Math.max(0, Math.min(1, Math.max(byLevel, byStreak))) * 100)
    };
  }
  return {ranks, current, index, total: ranks.length, next};
}

/** The highest rank counts even when the streak route skips lower levels.
 * Award once, independently of the look being worn. Never revoke on an undo. */
export function grantRankGear(data) {
  if (!data.runner || RANK_REWARDS.every(r => r.has(data.runner))) return;
  const {ranks, index} = rankModel(data);
  for (const reward of RANK_REWARDS) {
    if (ranks.some((r, i) => i <= index && r.id === reward.rank)) reward.grant(data.runner);
  }
}

/** The look to draw: the chosen one if it is still unlocked, else Rookie. */
export function activeLook(data) {
  const runner = data.runner || defaultRunner();
  const look = lookModel(data).find(l => l.id === runner.look);
  return look && look.unlocked ? look.id : 'rookie';
}

// ---------------------------------------------------------------------------
// Build (where the training points go)
// ---------------------------------------------------------------------------

/** Points a build uses: everything above 1 in each stat. */
export function buildCost(build) {
  return STAT_KEYS.reduce((sum, k) => sum + (clampStat(build[k]) - STAT_MIN), 0);
}

/**
 * The build actually raced with. If points went down since it was saved
 * (a habit was unchecked), trim the highest stats until it fits.
 */
export function fitBuild(build, points) {
  const out = {};
  for (const k of STAT_KEYS) out[k] = clampStat(build[k]);
  let over = buildCost(out) - Math.max(0, points);
  while (over > 0) {
    const top = STAT_KEYS.reduce((a, b) => (out[b] > out[a] ? b : a));
    if (out[top] <= STAT_MIN) break;
    out[top]--;
    over--;
  }
  return out;
}

/**
 * Check a new build before saving it.
 * Returns {ok:true, build} or {ok:false, reason}.
 * Raising stats is always fine. Lowering any stat (a re-spread) is allowed once per day.
 */
export function checkBuild(next, current, points, today = localDateKey(), lastRespec = null) {
  const build = {};
  for (const k of STAT_KEYS) build[k] = clampStat(next[k]);
  if (buildCost(build) > points) return {ok: false, reason: 'That uses more training points than you have.'};
  const lowered = STAT_KEYS.some(k => build[k] < clampStat(current[k]));
  if (lowered && lastRespec === today) {
    return {ok: false, reason: 'You can move points out of a stat once a day. Try again tomorrow.'};
  }
  return {ok: true, build, respec: lowered};
}

// ---------------------------------------------------------------------------
// Race simulation
// ---------------------------------------------------------------------------

export const LAP_M = 400;

/** Physical numbers for a build. `form` (0..1, share of today's habits done) adds up to +10% stamina. */
export function raceParams(build, form = 0) {
  const b = {};
  for (const k of STAT_KEYS) b[k] = clampStat(build[k]);
  const f = Math.max(0, Math.min(1, Number(form) || 0));
  return {
    topSpeed: 5.5 + 0.3 * b.speed,                    // m/s: 5.8 .. 11.5
    accel: 1.0 + 0.3 * b.strength,                    // m/s²: 1.3 .. 7
    stamina: (30 + 10 * b.stamina) * (1 + 0.1 * f),   // 40 .. 253
    drain: 1.6 - 0.06 * b.endurance                   // per second at top speed: 1.54 .. 0.4
  };
}

/**
 * Run a whole race in fixed steps.
 * Phases: sprint (accelerate to top speed, stamina drains with effort),
 * jog (stamina empty: ease down to 35% speed for a few seconds), stop.
 * `sprints` are the player's taps ([{t, q}], see services/sprint.js). They make
 * the runner faster for a moment but never change stamina or how long the race
 * lasts, so a tap can be added mid-race without changing what was already run.
 * Returns totals plus `samples` every 0.25 s for the animation:
 *   {t, d, v, st} = time (s), distance (m), speed (m/s), stamina left (0..1).
 */
export function simulateRace(build, form = 0, sprints = []) {
  const p = raceParams(build, form);
  const dt = 0.05;
  const jogSpeed = p.topSpeed * 0.35;

  // 1. Pace and stamina from the stats alone: [speed, stamina] per step.
  const pace = [];
  let v = 0, st = p.stamina, jogLeft = 6, phase = 'sprint';
  for (let step = 0; step < 200000; step++) {
    if (phase === 'sprint') {
      v = Math.min(p.topSpeed, v + p.accel * dt);
      const effort = v / p.topSpeed;
      st -= p.drain * effort * effort * dt;
      if (st <= 0) { st = 0; phase = 'jog'; }
    } else if (phase === 'jog') {
      v = Math.max(jogSpeed, v - 1.5 * dt);
      if (v <= jogSpeed + 1e-9) jogLeft -= dt;
      if (jogLeft <= 0) phase = 'stop';
    } else {
      v = Math.max(0, v - 2 * dt);
    }
    pace.push([v, st]);
    if (phase === 'stop' && v === 0) break;
  }

  // 2. Run it, adding the sprint taps.
  const raceTime = pace.length * dt;
  let t = 0, d = 0;
  const samples = [{t: 0, d: 0, v: 0, st: 1}];
  const lapTimes = [];
  let lapStart = 0;
  pace.forEach(([base, left], step) => {
    v = sprints.length ? base * sprintBoost(sprints, t, raceTime) : base;
    st = left;
    const before = d;
    d += v * dt;
    t += dt;
    // Lap crossing: interpolate the exact moment the runner passed 400 m.
    if (Math.floor(d / LAP_M) > Math.floor(before / LAP_M)) {
      const cross = t - (d - Math.floor(d / LAP_M) * LAP_M) / Math.max(v, 1e-6);
      lapTimes.push(round(cross - lapStart, 2));
      lapStart = cross;
    }
    if (step % 5 === 4) samples.push({t: round(t, 2), d: round(d, 2), v: round(v, 3), st: round(st / p.stamina, 4)});
  });
  // Always end on the exact finish: standing still, at the final distance.
  const end = {t: round(t, 2), d: round(d, 2), v: 0, st: round(st / p.stamina, 4)};
  if (samples[samples.length - 1].t !== end.t) samples.push(end);
  else samples[samples.length - 1] = end;

  return {
    distance: Math.round(d),
    time: round(t, 1),
    laps: lapTimes.length,
    lapTimes,
    bestLap: lapTimes.length ? Math.min(...lapTimes) : null,
    topSpeed: round(p.topSpeed, 2),
    samples
  };
}

/**
 * What would add the most distance to a race run with this build and form:
 *   {kind: 'form', metres}          finishing today's open habits
 *   {kind: 'points', metres, stat}  spending the `free` training points on one stat
 *   {kind: 'next', metres, stat}    the best stat for the next point earned
 * or null when nothing would (everything done and every stat full).
 */
export function raceTip(build, form, free = 0) {
  const now = simulateRace(build, form).distance;
  const options = [];
  if (form < 1) options.push({kind: 'form', metres: simulateRace(build, 1).distance - now});
  const spend = free > 0 ? free : 1;
  for (const stat of STAT_KEYS) {
    const value = Math.min(STAT_MAX, clampStat(build[stat]) + spend);
    if (value === clampStat(build[stat])) continue;
    options.push({kind: free > 0 ? 'points' : 'next', stat, metres: simulateRace({...build, [stat]: value}, form).distance - now});
  }
  const best = options.reduce((a, b) => (!a || b.metres > a.metres ? b : a), null);
  return best && best.metres > 0 ? best : null;
}

/** Position, speed and stamina at time t (s), read from the samples (linear between them). */
export function sampleAt(samples, t) {
  if (!samples.length) return {t: 0, d: 0, v: 0, st: 1};
  if (t <= 0) return samples[0];
  const last = samples[samples.length - 1];
  if (t >= last.t) return last;
  // samples are evenly spaced, so jump straight to the right pair
  const step = samples[1].t - samples[0].t || 0.25;
  const i = Math.min(samples.length - 2, Math.floor(t / step));
  const a = samples[i], b = samples[i + 1];
  const k = (t - a.t) / ((b.t - a.t) || 1);
  return {t, d: a.d + (b.d - a.d) * k, v: a.v + (b.v - a.v) * k, st: a.st + (b.st - a.st) * k};
}

/**
 * The rival: a replay of the best race so far, or null before the first race.
 * Best races saved before rivals existed have no `run`, so today's stats are
 * replayed instead, stretched to that race's real distance and time. The same
 * stretching keeps the rival honest if the race numbers above ever change.
 */
export function rivalFor(best, today) {
  if (!best || !(best.distance > 0) || !(best.time > 0)) return null;
  const run = best.run || {...today, sprints: []};
  const sim = simulateRace(run.build, run.form, run.sprints);
  const kd = best.distance / sim.distance, kt = best.time / sim.time;
  const same = kd === 1 && kt === 1;
  return {
    distance: best.distance,
    look: run.look,
    stage: run.stage,
    samples: same ? sim.samples : sim.samples.map(s => ({t: s.t * kt, d: s.d * kd, v: s.v * kd / kt, st: s.st}))
  };
}

/**
 * Save a race into data.runner (best + recent log). `run` is what a later
 * rival needs to replay it: {build, form, sprints, look, stage}.
 * Returns true when it beat the previous longest distance. No XP, no coins.
 */
export function recordRace(runner, result, date = localDateKey(), run = null) {
  const entry = cleanRace({...result, date});
  const isBest = !runner.best || entry.distance > runner.best.distance;
  if (isBest) runner.best = {...entry, run: cleanRun(run)};
  runner.races = [entry].concat(runner.races || []).slice(0, RACE_LOG);
  return isBest;
}

/**
 * Replace the race just recorded with its new result after a sprint tap.
 * A race is saved the moment it starts (so closing the app never loses it) and
 * corrected on every tap. `previous` = {result, date, best}: what was recorded
 * and the best race before it. If the newest race in the log is not that one
 * (data was restored meanwhile), nothing is touched and it returns null.
 */
export function amendRace(runner, previous, result, run = null) {
  const old = cleanRace({...previous.result, date: previous.date});
  const same = x => !!x && x.date === old.date && x.distance === old.distance && x.time === old.time;
  if (!same(runner.races?.[0])) return null;
  runner.races = runner.races.slice(1);
  if (same(runner.best) && !same(previous.best)) runner.best = previous.best;
  return recordRace(runner, result, previous.date, run);
}

/** "1:05.3" for seconds, or "–" when missing. */
export function formatRaceTime(seconds) {
  if (seconds == null || !Number.isFinite(Number(seconds))) return '–';
  const s = Math.max(0, Number(seconds));
  const m = Math.floor(s / 60);
  const rest = (s - m * 60).toFixed(1).padStart(4, '0');
  return m + ':' + rest;
}

/** "840 m" or "1.25 km". */
export function formatDistance(m) {
  const n = Math.max(0, Math.round(Number(m) || 0));
  return n >= 1000 ? (n / 1000).toFixed(2) + ' km' : n + ' m';
}

function round(n, places) {
  const f = 10 ** places;
  return Math.round(n * f) / f;
}
