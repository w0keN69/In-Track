// Race state for the race sheet. Lives in memory only (like ui/focus.js), so
// app re-renders never restart or lose a race.
//
// A race is worked out in one go when it starts (services/runner.js
// simulateRace) and saved straight away; the sheet then plays it back. Long
// races are played faster so playback stays under about 25 seconds. The
// stadium's scroll speed always follows the runner's real speed.
//
// raceTick(now) is called by the scene loop every frame: it writes the HUD
// text (distance, lap, time, stamina bar) without re-rendering and re-renders
// once when the race ends.

import {simulateRace, sampleAt, recordRace, normalizeRunner, formatDistance, formatRaceTime, LAP_M} from '../../services/runner.js';
import {runnerModel} from '../viewModel.js';

const MAX_PLAYBACK_S = 25;

const race = {
  status: 'ready',   // 'ready' | 'running' | 'done'
  result: null,      // simulateRace() output
  startedAt: 0,      // performance.now() at the start
  speedUp: 1,        // race seconds per real second
  isBest: false,
  prevBest: null,
  api: null
};

export function raceState() {
  return race;
}

/** Back to the start screen, unless a race is still playing. */
export function resetRace() {
  if (race.status !== 'running') {
    race.status = 'ready';
    race.result = null;
  }
}

/** Work out the race from today's stats, save it, and start playback. */
export function startRace(api) {
  const s = api.store.get();
  const model = runnerModel(s.data, s.completed);
  const result = simulateRace(model.build, model.form);

  s.data.runner = normalizeRunner(s.data.runner);
  race.prevBest = s.data.runner.best;
  race.isBest = recordRace(s.data.runner, result);
  api.store.set(s);
  api.save();

  race.result = result;
  race.status = 'running';
  race.startedAt = performance.now();
  race.speedUp = Math.max(1.5, result.time / MAX_PLAYBACK_S);
  race.api = api;
  api.render();
}

/** Jump to the results. */
export function skipRace(api) {
  if (race.status !== 'running') return;
  race.status = 'done';
  api.render();
}

/** Race time (s) shown at `now`. */
function raceTime(now) {
  if (!race.result) return 0;
  if (race.status === 'done') return race.result.time;
  return Math.min(race.result.time, (now - race.startedAt) / 1000 * race.speedUp);
}

/** Real seconds since the race started (0 when no race is playing). Used by the sprint camera. */
export function raceElapsed(now) {
  return race.status === 'running' ? (now - race.startedAt) / 1000 : 0;
}

/** Position / speed / stamina for the scene. Standing still before a race starts. */
export function currentRaceSample(now) {
  if (!race.result || race.status === 'ready') return {t: 0, d: 0, v: 0, st: 1};
  if (race.status === 'done') return {...race.result.samples[race.result.samples.length - 1], v: 0};
  return sampleAt(race.result.samples, raceTime(now));
}

/** Called every animation frame: update HUD text, finish the race when time is up. */
export function raceTick(now) {
  if (race.status !== 'running') return;
  const sample = currentRaceSample(now);
  writeHud(sample, raceTime(now));
  if (raceTime(now) >= race.result.time) {
    race.status = 'done';
    // The race sheet has no text fields, but never re-render under someone typing.
    if (race.api && !race.api.isEditing()) race.api.render();
  }
}

function writeHud(sample, t) {
  const set = (sel, text) => { const el = document.querySelector(sel); if (el) el.textContent = text; };
  set('[data-race-dist]', formatDistance(sample.d));
  set('[data-race-lap]', 'Lap ' + (Math.floor(sample.d / LAP_M) + 1));
  set('[data-race-time]', formatRaceTime(t));
  const bar = document.querySelector('[data-race-stamina]');
  if (bar) {
    const pct = Math.round(Math.max(0, Math.min(1, sample.st)) * 100);
    bar.style.width = pct + '%';
    bar.parentElement?.setAttribute('aria-valuenow', String(pct));
  }
}
