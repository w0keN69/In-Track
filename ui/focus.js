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
// the countdown drift. The running block is also remembered on this device
// (localStorage), so closing the app does not lose it: a block that ran out
// meanwhile is awarded, once, at the next start.

import {sendFocusBlocks} from '../services/cloudLink.js';
import {noteFocus} from '../services/offline.js';
import {settleQuests} from '../services/quests.js';
import {newMoments, progressState} from '../services/insights.js';
import {localDateKey} from '../utils/date.js';
import {cloudErrorMessage, isNetworkError, newId} from './helpers.js';

const DEFAULT_QUICK_SECONDS = 25 * 60;
const SHORT_BREAK_SECONDS = 5 * 60;
const SAVE_KEY = 'inTrackFocus';
const LONG_GONE_MS = 10 * 60000;   // reopened later than this after a block ended: don't start the next phase by itself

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

/** Remember the timer on this device (or forget it once nothing is left on the clock). */
function remember() {
  try {
    if (remaining > 0) localStorage.setItem(SAVE_KEY, JSON.stringify({mode, running, remaining, total, plan, round, endAt}));
    else localStorage.removeItem(SAVE_KEY);
  } catch { /* storage not available: the timer still works while the app is open */ }
}

/** Pick up the timer from the last visit. A finished block is completed by the next tick. */
function restore() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch { /* damaged: ignore */ }
  if (!saved || !(saved.remaining > 0) || !(saved.total > 0)) return;
  mode = saved.mode === 'Short Break' ? 'Short Break' : 'Focus';
  total = Number(saved.total);
  round = Math.max(1, Number(saved.round) || 1);
  plan = saved.plan && saved.plan.work > 0 ? saved.plan : null;
  endAt = Number(saved.endAt) || 0;
  running = !!saved.running && endAt > 0;
  remaining = running ? Math.max(0, Math.ceil((endAt - Date.now()) / 1000)) : Number(saved.remaining);
  // Long gone: finish this block only, instead of starting a break nobody is there for.
  if (running && Date.now() - endAt > LONG_GONE_MS) {
    plan = null;
    if (mode !== 'Focus') resetFocus();
  }
}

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
  remember();
}

/** Idle again: nothing left and no phase length, so the ring reads empty (total stays in step with remaining). */
function clearClock() {
  remaining = 0;
  total = 0;
  remember();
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

/** Start the default block when idle (25 minutes, or a 5 minute break), otherwise pause or resume. */
export function toggleFocus() {
  if (running) {
    pause();
    remember();
    return;
  }
  if (!remaining) {
    plan = null;
    round = 1;
    // Keep the chosen mode: Start on "Short Break" is a break, not a focus block.
    total = mode === 'Short Break' ? SHORT_BREAK_SECONDS : DEFAULT_QUICK_SECONDS;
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
  restore();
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
  try { localStorage.removeItem(SAVE_KEY); } catch { /* nothing saved then */ }   // awarded once, even if the app closes now
  const {api} = hooks;
  if (mode === 'Focus') {
    try {
      let reward = {xp_gain: 15, coin_gain: 5};
      const block = {id: newId('fb'), minutes: Math.max(1, Math.round(total / 60)), round, presetId: plan?.cloudId || null, date: localDateKey()};
      if (api.cloud.expected()) noteFocus(block);   // until the account has confirmed it
      if (api.cloud.ready()) {
        try {
          reward = (await api.cloud.run(() => sendFocusBlocks(api.store.get().data.rules))).get(block.id) || reward;
        } catch (error) {
          if (!isNetworkError(error)) console.error('Focus block not sent yet', error);
          // Count it here now; the note above makes sure the account hears about it later.
        }
      }
      // Read the data only now: the store may have been replaced (e.g. a cloud
      // reload) while the request above was running.
      const s = api.store.get();
      const d = s.data;
      const before = progressState(d, s.completed);
      d.xp += Number(reward.xp_gain) || 0;
      d.coins += Number(reward.coin_gain) || 0;
      d.focusSessions.push({
        id: String(reward.id || newId('fs')),
        minutes: block.minutes,
        date: localDateKey(),
        xp: Number(reward.xp_gain) || 15,
        coins: Number(reward.coin_gain) || 5
      });
      // The focus quest. The account pays it with the block by the same rules, so this only shows it sooner.
      const {coinGain: questCoins} = settleQuests(d, s.completed);
      api.save();
      api.toast('Focus block complete: +' + (Number(reward.xp_gain) || 15) + ' XP, +' + (Number(reward.coin_gain) || 5) + ' coins'
        + (questCoins > 0 ? ' · Quest done: +' + questCoins + ' coins' : '')
        + newMoments(before, progressState(d, s.completed)).map(m => ' · ' + m.title).join(''));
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
