// Sprint button rules for the runner race: pure numbers, no DOM (unit-tested).
//
// During a race you get SPRINTS taps. A marker sweeps back and forth across a
// meter; the closer it is to the gold middle when you tap, the stronger that
// sprint. Three perfect sprints add about 10% distance (chosen by Tiaan on
// 2026-12-22), so habits and training still decide most of the result.
// Sprints never use extra stamina and never change XP or coins.

export const SPRINTS = 3;

const SPRINT_SHARE = 0.1;      // one sprint lasts this share of the race (about 2.5 real seconds)
const TOP_BOOST = 0.32;        // a perfect sprint runs this much faster
const RAMP = 0.15;             // share of the sprint spent speeding up, and again easing off

const PERFECT_ZONE = 0.09;     // distance from the middle of the meter (which runs 0..1)
const GOOD_ZONE = 0.24;
const SWEEP_S = [1, 0.85, 0.7];  // seconds for one sweep: a little faster for each sprint
const TOUCH_LAG_S = 0.04;      // screens react slightly late; judge the best moment in this window

export const RATINGS = {
  perfect: {name: 'Perfect', quality: 1},
  good: {name: 'Good', quality: 0.65},
  okay: {name: 'Okay', quality: 0.3}
};

/** Where the marker is (0..1) `seconds` after the meter started, for sprint number `index`. */
export function meterPosition(seconds, index = 0) {
  const sweep = SWEEP_S[Math.min(index, SWEEP_S.length - 1)];
  const phase = (Math.max(0, seconds) / sweep) % 2;
  return phase <= 1 ? phase : 2 - phase;
}

/** Rating id ('perfect' | 'good' | 'okay') for a tap `seconds` after the meter started. */
export function judgeTap(seconds, index = 0) {
  let miss = 1;
  for (let lag = 0; lag <= TOUCH_LAG_S + 1e-9; lag += TOUCH_LAG_S / 4) {
    miss = Math.min(miss, Math.abs(meterPosition(seconds - lag, index) - 0.5));
  }
  return miss <= PERFECT_ZONE ? 'perfect' : miss <= GOOD_ZONE ? 'good' : 'okay';
}

/** The meter's coloured zones as percentages, so the picture always matches the rules. */
export function meterZones() {
  const zone = half => ({left: (0.5 - half) * 100, width: half * 200});
  return {perfect: zone(PERFECT_ZONE), good: zone(GOOD_ZONE)};
}

/** How long one sprint lasts, in race seconds. */
export const sprintLength = raceTime => raceTime * SPRINT_SHARE;

/**
 * Sprint strength (0..1) at race time `t`: ramps up, holds, eases off.
 * `sprints` = [{t, q}] with t = race time of the tap and q = its quality.
 */
export function sprintPower(sprints, t, raceTime) {
  const length = sprintLength(raceTime);
  let power = 0;
  for (const s of sprints) {
    const part = (t - s.t) / length;
    if (part <= 0 || part >= 1) continue;
    power = Math.max(power, s.q * Math.min(1, part / RAMP, (1 - part) / RAMP));
  }
  return power;
}

/** What the runner's speed is multiplied by at race time `t`. */
export const sprintBoost = (sprints, t, raceTime) => 1 + TOP_BOOST * sprintPower(sprints, t, raceTime);

/** Repair saved sprints: at most SPRINTS of them, with sensible numbers. */
export function cleanSprints(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(s => s && Number.isFinite(s.t) && Number.isFinite(s.q) && s.t >= 0)
    .slice(0, SPRINTS)
    .map(s => ({t: s.t, q: Math.max(0, Math.min(1, s.q))}));
}
