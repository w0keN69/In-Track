// Focus sheet (full height): ring timer, quick lengths, presets, recent sessions.
//
// Module contract (full version at the top of ui/app.js):
//   one function per sheet, named like the sheet: (ctx) -> HTML for the sheet's
//   content only (app.js adds backdrop, panel, grab handle and close button).
//   actions -> {name(el, event, api)} handlers merged into the app registry.
//
// The timer itself lives in ui/focus.js and keeps running when this sheet is
// closed. This module only draws it. Every second startFocusTicker's onTick
// updates the time text and the ring in the DOM; it never re-renders. When a
// phase changes (focus -> break, break -> focus, done) the sheet is
// re-rendered, but only when nobody is typing: otherwise the render waits for
// the first tick after editing stops, so a half-filled preset form survives.
//
// Actions defined here:
//   focusQuick     start a quick block        data-min
//   focusMode      Focus / Short Break chips  data-mode
//   focusToggle    Start / Pause / Resume
//   focusReset     reset the timer
//   focusSkip      skip the current break
//   startPreset    start a saved preset       data-id
//   deletePreset   delete a saved preset      data-id
//   addPreset      create a preset            <form> fields name, work, break, rounds
//
// Also exports startFocusTicker(api): app.js calls it once at startup.

import {esc, plural, newId, formatRemaining} from '../helpers.js';
import {icon} from '../icons.js';
import {formatDate} from '../../utils/date.js';
import {
  focusState, initFocus, startFocus, startPreset, toggleFocus, resetFocus, skipBreak, setMode
} from '../focus.js';

const QUICK_MINUTES = [5, 15, 25, 50];
const RING_RADIUS = 92;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

// ---------------------------------------------------------------------------
// Display helpers (shared by the markup and the 1s DOM update)
// ---------------------------------------------------------------------------

/** Text in the middle of the ring: time left, or the length of what Start would begin. */
function displayText(state) {
  if (state.remaining) {
    const m = Math.floor(state.remaining / 60);
    const s = String(state.remaining % 60).padStart(2, '0');
    return m + ':' + s;
  }
  // plan.work can come from an imported backup: force a number, never raw text.
  if (state.plan) return (Number(state.plan.work) || 0) + ':00';
  return state.mode === 'Focus' ? '25:00' : '05:00';
}

function phaseLabel(state) {
  if (state.plan) {
    return state.mode === 'Focus'
      ? 'Focus · Round ' + state.round + ' of ' + state.plan.rounds
      : 'Break · Next focus in ' + Math.max(0, state.plan.rounds - state.round + 1);
  }
  return state.mode;
}

/** stroke-dashoffset for the ring: full circle hidden at 0% progress. */
function ringOffset(state) {
  const progress = state.total > 0 ? 1 - state.remaining / state.total : 0;
  return RING_LENGTH * (1 - Math.min(1, Math.max(0, progress)));
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

export function focus(ctx) {
  const d = ctx.s.data;
  const state = {...focusState}; // getters copied into a plain snapshot
  const canSkip = !!state.plan && state.mode === 'Short Break';

  return `
    <div>
      <h2 class="sheet-title">Focus</h2>
      <p class="sheet-sub">Focused work sessions and planned breaks.</p>
    </div>

    <div class="chips focus-modes" role="group" aria-label="Timer type">
      ${['Focus', 'Short Break'].map(m => `
        <button type="button" class="chip${state.mode === m ? ' active' : ''}" data-action="focusMode" data-mode="${m}">${m}</button>`).join('')}
    </div>

    <div class="focus-ring${state.mode === 'Short Break' ? ' break' : ''}">
      <svg viewBox="0 0 200 200" width="100%" aria-hidden="true">
        <circle class="focus-ring-track" cx="100" cy="100" r="${RING_RADIUS}"/>
        <circle class="focus-ring-bar" id="focusRing" cx="100" cy="100" r="${RING_RADIUS}"
          stroke-dasharray="${RING_LENGTH.toFixed(2)}" stroke-dashoffset="${ringOffset(state).toFixed(2)}"/>
      </svg>
      <div class="focus-ring-center">
        <div class="focus-time" id="focusDisplay" role="timer">${esc(displayText(state))}</div>
        <div class="focus-phase">${esc(phaseLabel(state))}</div>
      </div>
    </div>

    <div class="btn-row">
      <button type="button" class="btn primary" data-action="focusToggle">${state.running ? 'Pause' : 'Start'}</button>
      <button type="button" class="btn" data-action="focusReset">Reset</button>
      ${canSkip ? '<button type="button" class="btn" data-action="focusSkip">Skip break</button>' : ''}
    </div>

    <div>
      <p class="field-label">Quick start</p>
      <div class="focus-quick">
        ${QUICK_MINUTES.map(m => `<button type="button" class="chip ghost" data-action="focusQuick" data-min="${m}">${m} min</button>`).join('')}
      </div>
      <p class="muted focus-reward-note">Each completed focus block rewards 15 XP and 5 coins.</p>
    </div>

    <section>
      <h3 class="section-title">Saved presets</h3>
      ${presetList(d.focusPresets || [])}
    </section>

    <section>
      <h3 class="section-title">Create preset</h3>
      ${presetForm()}
    </section>

    <section>
      <h3 class="section-title">Recent sessions</h3>
      ${recentSessions(d.focusSessions || [])}
    </section>`;
}

function presetList(presets) {
  if (!presets.length) return '<div class="card empty"><p>No saved presets.</p></div>';
  const rows = presets.map(p => `
    <div class="row">
      <div class="row-main">
        <div class="row-title">${esc(p.name)}</div>
        <div class="row-sub">${esc(p.work)} min focus · ${esc(p.break)} min break · ${esc(plural(p.rounds, 'round'))}</div>
      </div>
      <div class="row-end">
        <button type="button" class="pill-btn solid" data-action="startPreset" data-id="${esc(p.id)}">Start</button>
        <button type="button" class="icon-btn plain small danger" data-action="deletePreset" data-id="${esc(p.id)}" aria-label="Delete preset ${esc(p.name)}">${icon('trash', 18)}</button>
      </div>
    </div>`).join('');
  return `<div class="card flush">${rows}</div>`;
}

function presetForm() {
  return `
    <form class="form card" data-action="addPreset" autocomplete="off">
      <div>
        <label class="field-label" for="presetName">Name</label>
        <input class="field" id="presetName" name="name" placeholder="Preset name" maxlength="40">
      </div>
      <div class="form-row focus-form-row">
        <div>
          <label class="field-label" for="presetWork">Focus (min)</label>
          <input class="field" id="presetWork" name="work" type="number" inputmode="numeric" min="1" max="180" placeholder="25">
        </div>
        <div>
          <label class="field-label" for="presetBreak">Break (min)</label>
          <input class="field" id="presetBreak" name="break" type="number" inputmode="numeric" min="0" max="60" placeholder="5">
        </div>
      </div>
      <div>
        <label class="field-label" for="presetRounds">Rounds</label>
        <input class="field" id="presetRounds" name="rounds" type="number" inputmode="numeric" min="1" max="20" placeholder="4">
      </div>
      <button type="submit" class="btn primary block">Save preset</button>
    </form>`;
}

function recentSessions(sessions) {
  if (!sessions.length) return '<div class="card empty"><p>No completed sessions yet.</p></div>';
  const rows = sessions.slice(-5).reverse().map(x => `
    <div class="row">
      <div class="row-main">
        <div class="row-title">${esc(x.minutes)} minute focus</div>
        <div class="row-sub">${esc(x.date ? formatDate(x.date) : '')}</div>
      </div>
      <div class="row-end focus-session-reward">+${esc(x.xp)} XP · +${esc(x.coins)} coins</div>
    </div>`).join('');
  return `<div class="card flush">${rows}</div>`;
}

// ---------------------------------------------------------------------------
// Ticker (one interval, started once, text-only DOM updates)
// ---------------------------------------------------------------------------

/**
 * Start the timer's single 1s interval and hook it to the DOM. app.js calls
 * this once at startup; repeat calls are ignored by initFocus().
 */
export function startFocusTicker(api) {
  let renderPending = false;

  /** Re-render now if nobody is typing, else remember to do it later. */
  const refresh = () => {
    if (api.isEditing()) {
      renderPending = true;
      return;
    }
    renderPending = false;
    api.render();
  };

  initFocus({
    api,
    onTick() {
      // A phase change that had to wait for the user to stop typing.
      if (renderPending && !api.isEditing()) {
        refresh();
        return;
      }
      // Text and ring only, never a re-render.
      const left = document.querySelector('[data-focus-left]');   // the button on Today
      if (left && focusState.remaining > 0) left.textContent = formatRemaining(focusState.remaining * 1000);
      const display = document.getElementById('focusDisplay');
      if (!display) return;
      const state = focusState;
      const text = displayText(state);
      if (display.textContent !== text) display.textContent = text;
      const ring = document.getElementById('focusRing');
      if (ring) ring.setAttribute('stroke-dashoffset', ringOffset(state).toFixed(2));
    },
    onPhaseDone: refresh
  });
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

export const actions = {
  focusQuick(el, event, api) {
    startFocus(Number(el.dataset.min));
    api.render();
  },
  focusMode(el, event, api) {
    setMode(el.dataset.mode);
    api.render();
  },
  focusToggle(el, event, api) {
    toggleFocus();
    api.render();
  },
  focusReset(el, event, api) {
    resetFocus();
    api.render();
  },
  focusSkip(el, event, api) {
    skipBreak();
    api.render();
  },
  startPreset(el, event, api) {
    const preset = api.store.get().data.focusPresets.find(x => String(x.id) === el.dataset.id);
    if (!preset) return;
    startPreset(preset);
    api.render();
  },
  deletePreset(el, event, api) {
    const d = api.store.get().data;
    if (d.focusPresets.length <= 1) {
      api.toast('Keep at least one preset');
      return;
    }
    d.focusPresets = d.focusPresets.filter(x => String(x.id) !== el.dataset.id);
    api.save();
    api.render();
  },
  addPreset(el, event, api) {
    const form = new FormData(el);
    const name = String(form.get('name') || '').trim();
    const work = Number(form.get('work'));
    const brk = Number(form.get('break'));
    const rounds = Number(form.get('rounds'));
    if (!name || !(work >= 1) || !(brk >= 0) || !(rounds >= 1)) {
      api.toast('Enter a name and valid preset values');
      return;
    }
    api.store.get().data.focusPresets.push({
      id: newId('fp'),
      name,
      work: Math.round(work),
      break: Math.round(brk),
      rounds: Math.round(rounds)
    });
    api.save();
    api.render();
    api.toast('Focus preset saved');
  }
};
