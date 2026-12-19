// Focus timer: state and logic only, no DOM and no markup.
//
// The timer lives here, not in the sheet, so it keeps running (and still
// awards XP and coins) while the Focus sheet is closed. ui/sheets/focus.js
// owns the markup and wires the DOM through the callbacks given to
// initFocus().
//
// Public API
//   focusState      read-only view {mode, running, remaining, total, plan, round}
//                   (remaining and total in seconds; plan is a preset or null)
//   startFocus(min)     quick single block of `min` minutes
//   startPreset(p)      start a saved preset {work, break, rounds, ...}
//   toggleFocus()       Start / Pause / Resume
//   resetFocus()        stop and clear everything
//   skipBreak()         jump from a planned break to the next focus round
//   setMode(mode)       'Focus' | 'Short Break' (stops the timer, clears the plan)
//   initFocus({api, onTick, onPhaseDone})
//                   Call once (repeat calls are ignored). Starts the single 1s
//                   interval. `api` is the app api (store, save, toast,
//                   getAuth) and is used to award and save finished blocks.
//                   onTick() runs every second; the sheet uses it to update
//                   text and the ring only. onPhaseDone() runs after a phase
//                   ended (focus -> break, break -> focus, or all done).
//
// Timing uses an end timestamp, so a throttled background tab does not make
// the countdown drift.

import {completeCloudFocus} from '../services/cloudRewards.js';
import {localDateKey} from '../utils/date.js';
import {cloudErrorMessage, newId} from './helpers.js';

const DEFAULT_QUICK_SECONDS = 25 * 60;

let mode = 'Focus';       // 'Focus' | 'Short Break'
let running = false;
let remaining = 0;        // seconds left in the current phase (0 = idle)
let total = 0;            // seconds in the current phase
let plan = null;          // active preset, or null for a quick block
let round = 1;
let endAt = 0;            // ms timestamp the running phase ends

let started = false;
let hooks = {api: null, onTick() {}, onPhaseDone() {}};

/** Live read-only view of the timer. */
export const focusState = {
  get mode() { return mode; },
  get running() { return running; },
  get remaining() { return remaining; },
  get total() { return total; },
  get plan() { return plan; },
  get round() { return round; }
};

// ---------------------------------------------------------------------------
// Controls
// ---------------------------------------------------------------------------

/** Begin a phase of `seconds` and let the clock run. */
function beginPhase(nextMode, seconds) {
  mode = nextMode;
  total = seconds;
  remaining = seconds;
  run();
}

function run() {
  running = true;
  endAt = Date.now() + remaining * 1000;
}

/** Idle again: nothing left and no phase length, so the ring reads empty (total stays in step with remaining). */
function clearClock() {
  remaining = 0;
  total = 0;
}

function pause() {
  running = false;
}

export function startFocus(minutes) {
  plan = null;
  round = 1;
  beginPhase('Focus', minutes * 60);
}

export function startPreset(p) {
  plan = p;
  round = 1;
  beginPhase('Focus', p.work * 60);
}

/** Start with the default 25 minutes when idle, otherwise pause or resume. */
export function toggleFocus() {
  if (running) {
    pause();
    return;
  }
  if (!remaining) {
    plan = null;
    round = 1;
    mode = 'Focus';
    total = DEFAULT_QUICK_SECONDS;
    remaining = total;
  }
  run();
}

export function resetFocus() {
  pause();
  plan = null;
  round = 1;
  clearClock();
}

/** Skip the rest of a planned break and start the next focus round. */
export function skipBreak() {
  if (!plan) return;
  round++;
  beginPhase('Focus', plan.work * 60);
}

export function setMode(nextMode) {
  pause();
  plan = null;
  mode = nextMode === 'Short Break' ? 'Short Break' : 'Focus';
  round = 1;
  clearClock();
}

// ---------------------------------------------------------------------------
// Ticking and phase completion
// ---------------------------------------------------------------------------

export function initFocus({api, onTick, onPhaseDone}) {
  if (started) return;
  started = true;
  hooks = {api, onTick: onTick || (() => {}), onPhaseDone: onPhaseDone || (() => {})};
  setInterval(tick, 1000);
}

function tick() {
  if (running) {
    remaining = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
  }
  hooks.onTick();
  if (running && remaining <= 0) completePhase();
}

/** A phase ran out: award a finished focus block, then move on to the next phase. */
async function completePhase() {
  pause();
  const {api} = hooks;
  if (mode === 'Focus') {
    try {
      let reward = {xp_gain: 15, coin_gain: 5};
      const auth = api.getAuth();
      if (auth) reward = await completeCloudFocus(plan?.cloudId || null, Math.round(total / 60), round);
      // Read the data only now: the store may have been replaced (e.g. a cloud
      // reload) while the request above was running.
      const d = api.store.get().data;
      d.xp += Number(reward.xp_gain) || 0;
      d.coins += Number(reward.coin_gain) || 0;
      d.focusSessions.push({
        id: String(reward.id || newId('fs')),
        minutes: Math.round(total / 60),
        date: localDateKey(),
        xp: Number(reward.xp_gain) || 15,
        coins: Number(reward.coin_gain) || 5
      });
      api.save();
      api.toast('Focus block complete: +' + (Number(reward.xp_gain) || 15) + ' XP, +' + (Number(reward.coin_gain) || 5) + ' coins');
    } catch (e) {
      console.error('Focus session could not be saved', e);
      api.toast(cloudErrorMessage(e, 'Could not save focus session', navigator.onLine));
      clearClock();
      hooks.onPhaseDone();
      return;
    }
    if (plan && round < plan.rounds && plan.break > 0) {
      beginPhase('Short Break', plan.break * 60);
      hooks.onPhaseDone();
      return;
    }
    if (plan && round < plan.rounds) {
      round++;
      beginPhase('Focus', plan.work * 60);
      hooks.onPhaseDone();
      return;
    }
    if (plan) {
      plan = null;
      clearClock();
      hooks.onPhaseDone();
      return;
    }
  } else if (plan) {
    // Break over: next focus round.
    round++;
    beginPhase('Focus', plan.work * 60);
    hooks.onPhaseDone();
    return;
  }
  clearClock();
  hooks.onPhaseDone();
}
