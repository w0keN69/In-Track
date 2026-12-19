// Today screen: the track runner card, today's habits grouped by routine,
// routine filter chips, player strip and daily bonus card.
//
// Module contract (full version at the top of ui/app.js):
//   render(ctx) -> HTML string for the whole screen, starting with its header.
//   actions     -> {name(el, event, api)} handlers merged into the app registry.
//
// Actions defined here:
//   toggleTask   check / uncheck a habit       data-id, data-cloud-id
//   setFilter    routine chip filter           data-filter (routine name, or '' for All)
//   toggleGroup  collapse / expand a routine   data-routine
// The add / edit / routine sheets and their actions live in ui/sheets/habit.js.

import {todayModel, playerModel} from '../viewModel.js';
import {esc, cloudErrorMessage, ALL_FILTER} from '../helpers.js';
import {icon} from '../icons.js';
import {toggleTask as gameToggle, allTasks, XP, DAILY_BONUS} from '../../services/game.js';
import {completeCloudTask} from '../../services/cloudGame.js';
import {loadCloudState} from '../../services/cloudSync.js';
import {saveState} from '../../services/storage.js';
import {localDateKey} from '../../utils/date.js';
import {runnerCard} from '../sheets/runner.js';

const DIFFICULTY_LABELS = {easy: 'Easy', medium: 'Medium', hard: 'Hard'};
const PRIORITY_LABELS = {high: 'High', medium: 'Medium', low: 'Low'};

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

export function render(ctx) {
  const {data, completed} = ctx.s;
  const model = todayModel(data, completed, ctx.ui.filter);
  const player = playerModel(data);

  return [
    header(ctx),
    runnerCard(ctx),
    playerStrip(player),
    chips(model),
    model.total ? model.groups.map((g, i) => groupSection(g, i, ctx.ui.collapsed)).join('') : emptyState(),
    model.total ? bonusCard(model) : ''
  ].join('');
}

/**
 * Screen header. Signed-in users get a small "Offline" pill that is only
 * visible while cloud sync is failing; app.js setSaveStatus() toggles it live.
 */
function header(ctx) {
  const date = new Date().toLocaleDateString(undefined, {weekday: 'long', day: 'numeric', month: 'long'});
  return `
    <header class="header">
      <div>
        <h1 class="title">Today${ctx.auth ? `<span class="sync-pill" data-offline-pill${ctx.saveStatus === 'Offline' ? '' : ' hidden'}>Offline</span>` : ''}</h1>
        <p class="subtitle">${esc(date)}</p>
      </div>
      <div class="header-actions">
        <button type="button" class="icon-btn" data-action="openSheet" data-sheet="focus" aria-label="Focus timer">${icon('timer')}</button>
        <button type="button" class="icon-btn" data-action="openSheet" data-sheet="notes" aria-label="Notes">${icon('note')}</button>
      </div>
    </header>`;
}

/** Level badge, XP bar inside the current level, streak and coins. */
function playerStrip(p) {
  return `
    <section class="card player-strip" aria-label="Your progress">
      <div class="level-badge" aria-hidden="true">${p.level}</div>
      <div class="player-xp">
        <div class="player-xp-head">
          <span class="player-level">Level ${p.level}</span>
          <span class="player-xp-count">${p.xpInLevel} / ${p.xpNeeded} XP</span>
        </div>
        <div class="bar" role="progressbar" aria-label="XP towards level ${p.level + 1}"
          aria-valuemin="0" aria-valuemax="${p.xpNeeded}" aria-valuenow="${p.xpInLevel}"><i style="width:${p.pct}%"></i></div>
      </div>
      <div class="player-stats">
        <span class="player-stat streak">${icon('flame', 16)}<b>${p.streak}</b><span class="visually-hidden"> day streak</span></span>
        <span class="player-stat coins">${icon('coin', 16)}<b>${p.coins}</b><span class="visually-hidden"> coins</span></span>
      </div>
    </section>`;
}

/** "All N", one chip per routine, then "+ New Routine". Names travel in data-filter, never in selectors. */
function chips(model) {
  // Index-based ids let app.js keep keyboard focus on the chip across the re-render.
  const items = model.chips.map((chip, index) => `
    <button type="button" id="chip-${index}" class="chip${chip.active ? ' active' : ''}" data-action="setFilter"
      data-filter="${esc(chip.value)}" aria-pressed="${chip.active}">
      ${esc(chip.name)} <span class="count">${chip.count}</span>
    </button>`).join('');
  return `
    <div class="chips" role="group" aria-label="Filter by routine">
      ${items}
      <button type="button" class="chip ghost" data-action="openSheet" data-sheet="routine">+ New Routine</button>
    </div>`;
}

/** One routine: collapsible header (icon, name, done/total, chevron) and its habit rows. */
function groupSection(group, index, collapsed) {
  const open = !collapsed.has(group.name);
  return `
    <section class="habit-group">
      <h2 class="group-heading">
        <button type="button" id="group-${index}" class="group-head" data-action="toggleGroup" data-routine="${esc(group.name)}" aria-expanded="${open}">
          <span class="group-icon">${icon('today', 18)}</span>
          <span class="group-name">${esc(group.name)}</span>
          <span class="group-count">${group.done}/${group.total}</span>
          <span class="group-chevron">${icon('chevron', 18)}</span>
        </button>
      </h2>
      ${open ? groupBody(group) : ''}
    </section>`;
}

function groupBody(group) {
  if (!group.tasks.length) {
    return `
      <div class="card group-empty">
        <span>No habits in this routine yet.</span>
        <button type="button" class="pill-btn" data-action="openAdd" data-routine="${esc(group.name)}">${icon('plus', 16)} Add</button>
      </div>`;
  }
  return `<div class="card flush">${group.tasks.map(habitRow).join('')}</div>`;
}

/** Check circle on the left; the rest of the row opens the edit sheet. */
function habitRow(task) {
  const priority = Object.prototype.hasOwnProperty.call(PRIORITY_LABELS, task.priority) ? task.priority : '';
  const priorityMark = priority
    ? `<span class="dot ${priority}"></span><span class="visually-hidden">${PRIORITY_LABELS[priority]} priority</span>`
    : '';
  return `
    <div class="row habit${task.done ? ' done' : ''}">
      <button type="button" id="check-${esc(task.id)}" class="check${task.done ? ' done' : ''}" role="checkbox" aria-checked="${task.done}"
        aria-label="${esc(task.name)}" data-action="toggleTask" data-id="${esc(task.id)}"
        data-cloud-id="${esc(task.cloudId || task.id)}">${icon('check')}</button>
      <button type="button" class="habit-open" data-action="openEdit" data-id="${esc(task.id)}">
        <span class="row-main">
          <span class="row-title">${esc(task.name)}</span>
          <span class="row-sub">${DIFFICULTY_LABELS[task.difficulty]} · +${task.xp} XP</span>
        </span>
        <span class="row-end">${priorityMark}${icon('chevron', 16)}</span>
      </button>
    </div>`;
}

/** Blue card for the daily bonus: counts every routine, whatever the chip filter. */
function bonusCard(model) {
  const pct = Math.round(model.done / model.total * 100);
  const title = model.bonusClaimed ? 'Daily bonus claimed' : `Finish all ${model.total} → +${DAILY_BONUS} coins`;
  return `
    <section class="card gradient bonus-card${model.bonusClaimed ? ' claimed' : ''}">
      <div class="bonus-head">
        <div>
          <p class="bonus-eyebrow muted">Daily bonus</p>
          <h2 class="bonus-title">${title}</h2>
        </div>
        <span class="bonus-icon">${icon(model.bonusClaimed ? 'check' : 'coin', 24)}</span>
      </div>
      <div class="bar" role="progressbar" aria-label="Habits done today"
        aria-valuemin="0" aria-valuemax="${model.total}" aria-valuenow="${model.done}"><i style="width:${pct}%"></i></div>
      <p class="bonus-meta muted">${model.done} of ${model.total} done today</p>
    </section>`;
}

function emptyState() {
  return `
    <section class="card empty">
      <p class="empty-title">No habits yet</p>
      <p>Add your first habit to start earning XP and coins.</p>
      <button type="button" class="btn primary" data-action="openAdd">${icon('plus', 20)} Add a habit</button>
    </section>`;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

/** Task ids with a cloud toggle in flight, so a double tap cannot send two RPCs. */
const pendingCloud = new Set();

/** Play the check animation on the circle that was just checked (after render). */
function popCheck(id) {
  for (const button of document.querySelectorAll('.check[data-action="toggleTask"]')) {
    if (button.dataset.id === id) button.classList.add('pop');
  }
}

/** Same toast priority as the old app: achievements, level up, daily bonus, quest complete, unchecked. */
function localToggleMessage(result) {
  if (result.newAchievements?.length) {
    return 'Achievement unlocked: ' + result.newAchievements.map(a => a.name).join(', ');
  }
  if (result.levelUp) return 'Level up: ' + result.newLevel;
  if (result.bonus) return 'Daily complete: +' + result.coinGain + ' coins';
  if (result.xpGain > 0) return 'Quest complete: +' + result.xpGain + ' XP, +' + result.coinGain + ' coins';
  return 'Quest unchecked: rewards removed';
}

export const actions = {
  /**
   * Check or uncheck a habit for today.
   * Signed in: the cloud RPC decides the rewards, then cloud state is reloaded.
   * Signed out: services/game.js toggles locally.
   */
  async toggleTask(el, _event, api) {
    const id = el.dataset.id;
    const auth = api.getAuth();

    if (auth) {
      if (pendingCloud.has(id)) return;
      pendingCloud.add(id);
      try {
        const result = await completeCloudTask(el.dataset.cloudId || id, localDateKey());
        const cloud = await loadCloudState(auth);
        // Merge into the data as it is NOW: other changes may have been saved while we waited.
        api.store.set({data: {...api.store.get().data, ...cloud.data}, completed: cloud.completed});
        await saveState(api.store.get().data, api.store.get().completed);
        api.render();
        if (result.completed) popCheck(id);
        api.toast(result.completed
          ? 'Quest complete: +' + result.xp_gain + ' XP, +' + result.coin_gain + ' coins'
          : 'Quest unchecked: rewards removed');
      } catch (error) {
        api.toast(cloudErrorMessage(error, 'Could not update cloud task', navigator.onLine));
      } finally {
        pendingCloud.delete(id);
      }
      return;
    }

    const s = api.store.get();
    // Older or hand-edited saves may hold a difficulty game.js does not know;
    // XP[undefined] would add NaN to xp, so repair it to 'easy' first (saved below).
    const task = allTasks(s.data).find(t => String(t.id) === String(id));
    if (task && !Object.prototype.hasOwnProperty.call(XP, task.difficulty)) task.difficulty = 'easy';

    const result = gameToggle(s.data, s.completed, id);
    api.store.set(s);
    api.save();
    api.render();
    if (result.xpGain > 0) popCheck(id);
    api.toast(localToggleMessage(result));
  },

  setFilter(el, _event, api) {
    api.ui.filter = el.dataset.filter || ALL_FILTER;
    api.render();
  },

  toggleGroup(el, _event, api) {
    const name = el.dataset.routine;
    if (api.ui.collapsed.has(name)) api.ui.collapsed.delete(name);
    else api.ui.collapsed.add(name);
    api.render();
  }
};
