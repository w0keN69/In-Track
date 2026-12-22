// Race state for the race sheet. Lives in memory only (like ui/focus.js), so
// app re-renders never restart or lose a race.
//
// A race is worked out in one go when it starts (services/runner.js
// simulateRace) and saved straight away; the sheet then plays it back. Each
// tap on the sprint button works it out again with that sprint added and
// corrects the saved result. Everything already run stays the same, so the
// picture never jumps. Long races are played faster so playback stays under
// about 25 seconds. The stadium's scroll speed follows the runner's real speed.
//
// The rival is a replay of your best race, on the same clock.
//
// raceTick(now) is called by the scene loop every frame: it writes the numbers,
// the gap to your best and the sprint meter without re-rendering, and
// re-renders once when the race ends.

import {
  simulateRace, sampleAt, recordRace, amendRace, rivalFor, normalizeRunner,
  formatDistance, formatRaceTime, LAP_M
} from '../../services/runner.js';
import {SPRINTS, RATINGS, meterPosition, judgeTap, sprintLength, sprintPower} from '../../services/sprint.js';
import {localDateKey} from '../../utils/date.js';
import {runnerModel} from '../viewModel.js';
import {buzz} from '../feedback.js';

const MAX_PLAYBACK_S = 25;
const SETTLE_S = 1;          // real seconds after the start before the first sprint is ready

const race = {
  status: 'ready',   // 'ready' | 'running' | 'done'
  result: null,      // simulateRace() output, sprints included
  plain: 0,          // distance without any sprints
  startedAt: 0,      // performance.now() at the start
  speedUp: 1,        // race seconds per real second
  setup: null,       // {build, form, look, stage} this race is run with
  sprints: [],       // taps so far: {t, q, rating}
  meterFrom: 0,      // performance.now() when the meter for the next sprint started
  isBest: false,
  prevBest: null,    // best race before this one
  date: null,        // day this race was saved under
  rival: null,       // rivalFor() output, or null before the first race
  passedBest: false,
  lap: 1,            // lap last called out
  unseen: false,     // finished while the race sheet was closed: show the result when it opens again
  api: null
};

let lastNumbers = 0;   // when the numbers on the page were last written

export function raceState() {
  return race;
}

/** Back to the start screen with your best race on the line next to you, unless a race is still playing. */
export function resetRace(api) {
  if (race.status === 'running') return;
  race.status = 'ready';
  race.result = null;
  race.sprints = [];
  const s = api.store.get();
  const m = runnerModel(s.data, s.completed);
  race.setup = {build: m.build, form: m.form, look: m.look, stage: m.stage};
  race.prevBest = m.best;
  race.rival = rivalFor(m.best, race.setup);
}

/** Work out the race from today's stats, save it, and start playback. */
export function startRace(api) {
  resetRace(api);
  if (race.status === 'running') return;
  const s = api.store.get();
  const result = simulateRace(race.setup.build, race.setup.form);

  s.data.runner = normalizeRunner(s.data.runner);
  race.date = localDateKey();
  race.isBest = recordRace(s.data.runner, result, race.date, runToSave());
  api.store.set(s);
  api.save();

  race.result = result;
  race.plain = result.distance;
  race.status = 'running';
  race.startedAt = performance.now();
  race.meterFrom = race.startedAt + SETTLE_S * 1000;
  race.speedUp = Math.max(1.5, result.time / MAX_PLAYBACK_S);
  race.passedBest = false;
  race.lap = 1;
  race.unseen = false;
  race.api = api;
  api.render();
  callOut('Go!', 'go');
}

/** What the next rival needs to replay this race. */
function runToSave() {
  return {...race.setup, sprints: race.sprints.map(({t, q}) => ({t, q}))};
}

/** Jump to the results. Sprints not used yet are lost. */
export function skipRace(api) {
  if (race.status !== 'running') return;
  race.status = 'done';
  api.render();
  celebrateFinish();
}

/** The sprint button was pressed at `now` (performance.now() clock). */
export function tapSprint(api, now) {
  if (sprintState(now) !== 'ready') return;
  const rating = judgeTap((now - race.meterFrom) / 1000, race.sprints.length);
  race.sprints.push({t: raceTime(now), q: RATINGS[rating].quality, rating});

  const previous = {result: race.result, date: race.date, best: race.prevBest};
  race.result = simulateRace(race.setup.build, race.setup.form, race.sprints);
  // The next meter starts when this sprint is over.
  race.meterFrom = now + sprintLength(race.result.time) / race.speedUp * 1000;

  const s = api.store.get();
  s.data.runner = normalizeRunner(s.data.runner);
  const best = amendRace(s.data.runner, previous, race.result, runToSave());
  if (best !== null) {
    race.isBest = best;
    api.store.set(s);
    api.save();
  }
  callOut(RATINGS[rating].name + '!', rating);
  buzz(rating === 'perfect' ? [15, 30, 35] : 15);
  writeSprint(now);
}

/** 'wait' (just started) | 'ready' | 'active' (sprinting) | 'used' (none left) | 'empty' (no stamina). */
function sprintState(now) {
  if (race.status !== 'running') return 'used';
  if (now < race.meterFrom) return race.sprints.length ? 'active' : 'wait';
  if (race.sprints.length >= SPRINTS) return 'used';
  return currentRaceSample(now).st <= 0 ? 'empty' : 'ready';
}

/** Race time (s) shown at `now`. */
function raceTime(now) {
  if (!race.result) return 0;
  if (race.status === 'done') return race.result.time;
  return Math.max(0, Math.min(race.result.time, (now - race.startedAt) / 1000 * race.speedUp));
}

/** Real seconds since the race started (0 when no race is playing). Used by the sprint camera. */
export function raceElapsed(now) {
  return race.status === 'running' ? (now - race.startedAt) / 1000 : 0;
}

/** How strong the player's sprint is right now (0..1). Used by the sprint camera. */
export function currentSprint(now) {
  return race.status === 'running' ? sprintPower(race.sprints, raceTime(now), race.result.time) : 0;
}

/** Position / speed / stamina for the scene. Standing still before a race starts. */
export function currentRaceSample(now) {
  if (!race.result || race.status === 'ready') return {t: 0, d: 0, v: 0, st: 1};
  if (race.status === 'done') return {...race.result.samples[race.result.samples.length - 1], v: 0};
  return sampleAt(race.result.samples, raceTime(now));
}

/**
 * The rival for the scene, or null when there is none:
 * {look, stage, v, gap, distance, waiting}. gap = metres they are ahead of
 * you (minus = behind); waiting = still on the start line.
 */
export function currentRival(now) {
  if (!race.rival) return null;
  const {look, stage, samples, distance} = race.rival;
  const base = {look, stage, distance};
  if (race.status === 'ready') return {...base, v: 0, gap: 0, waiting: true};
  const me = currentRaceSample(now);
  // On the results screen the rival has finished too, so the picture matches the result.
  const them = race.status === 'done' ? samples[samples.length - 1] : sampleAt(samples, raceTime(now));
  return {...base, v: race.status === 'done' ? 0 : them.v, gap: them.d - me.d};
}

/** Called every animation frame: update the numbers, finish the race when time is up. */
export function raceTick(now) {
  if (race.status !== 'running') return;
  const sample = currentRaceSample(now);
  // Numbers change 12 times a second: easy to read, and much less work for slow phones.
  if (now - lastNumbers > 80 || now < lastNumbers) {
    lastNumbers = now;
    writeHud(sample, raceTime(now));
    writeGap(sample, now);
    const lap = Math.floor(sample.d / LAP_M) + 1;
    if (lap > race.lap) {
      race.lap = lap;
      callOut('Lap ' + lap, 'go');
    }
  }
  writeSprint(now);
  if (raceTime(now) >= race.result.time) {
    race.status = 'done';
    race.unseen = !document.querySelector('.sheet[data-sheet="race"]');
    // The race sheet has no text fields, but never re-render under someone typing.
    if (race.api && !race.api.isEditing()) race.api.render();
    if (!race.unseen) celebrateFinish();
  }
}

/** The finish: a buzz, and the distance counts up from zero. */
export function celebrateFinish() {
  race.unseen = false;
  buzz(race.isBest ? [40, 50, 40, 50, 120] : 40);
  const el = document.querySelector('[data-race-total]');
  if (!el || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const total = race.result.distance, from = performance.now(), DURATION = 900;
  const step = now => {
    if (!el.isConnected) return;   // re-rendered or closed meanwhile
    const part = Math.max(0, Math.min(1, (now - from) / DURATION));
    el.textContent = formatDistance(total * (1 - (1 - part) ** 3));
    if (part < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// ---------------------------------------------------------------------------
// Writing to the page (text and widths only, never a re-render)
// ---------------------------------------------------------------------------

function setText(sel, text) {
  const el = document.querySelector(sel);
  if (el && el.textContent !== text) el.textContent = text;
}

function writeHud(sample, t) {
  setText('[data-race-dist]', formatDistance(sample.d));
  setText('[data-race-lap]', 'Lap ' + (Math.floor(sample.d / LAP_M) + 1));
  setText('[data-race-time]', formatRaceTime(t));
  const bar = document.querySelector('[data-race-stamina]');
  if (bar) {
    const pct = Math.round(Math.max(0, Math.min(1, sample.st)) * 100);
    bar.style.width = pct + '%';
    bar.parentElement?.setAttribute('aria-valuenow', String(pct));
  }
}

/** "12 m ahead of your best" on the picture, and a shout when you run further than ever. */
function writeGap(sample, now) {
  const rival = currentRival(now);
  if (!rival) return;
  if (sample.d > rival.distance) {
    setText('[data-race-gap]', 'New best +' + formatDistance(sample.d - rival.distance));
    if (!race.passedBest) {
      race.passedBest = true;
      callOut('New best!', 'perfect');
    }
    return;
  }
  const gap = Math.round(Math.abs(rival.gap));
  setText('[data-race-gap]', gap === 0 ? 'Level with your best'
    : formatDistance(gap) + (rival.gap < 0 ? ' ahead of' : ' behind') + ' your best');
}

const SPRINT_TEXT = {wait: 'Get ready', ready: 'Sprint', active: 'Sprinting', used: 'No sprints left', empty: 'Out of stamina'};

/** Sprint button text, the marker on the meter and the dots for used sprints. */
function writeSprint(now) {
  const box = document.querySelector('[data-sprint-box]');
  if (!box) return;
  const state = sprintState(now);
  if (box.dataset.state !== state) {
    box.dataset.state = state;
    box.querySelector('[data-action="sprint"]')?.setAttribute('aria-disabled', String(state !== 'ready'));
    setText('[data-sprint-label]', SPRINT_TEXT[state]);
  }
  box.querySelectorAll('[data-sprint-dot]').forEach((dot, i) => {
    dot.dataset.rating = race.sprints[i]?.rating || '';
  });
  if (state === 'ready') {
    const at = meterPosition((now - race.meterFrom) / 1000, race.sprints.length);
    // The marker's box is as wide as the meter, so a percentage shift moves it along the meter.
    const marker = box.querySelector('[data-sprint-marker]');
    if (marker) marker.style.transform = `translateX(${(at * 100).toFixed(2)}%)`;
  }
}

/** Big word over the picture ("Perfect!"). Restarts its short animation each time. */
function callOut(text, kind) {
  const el = document.querySelector('[data-race-callout]');
  if (!el) return;
  el.textContent = text;
  el.dataset.kind = kind;
  el.classList.remove('show');
  void el.offsetWidth;       // makes the browser start the animation again
  el.classList.add('show');
}
