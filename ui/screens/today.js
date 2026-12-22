// Today screen: the track runner card, a welcome-back or last-week card when
// there is one, player strip with the next goal, routine filter chips, today's
// habits grouped by routine and the daily bonus card.
//
// Module contract (full version at the top of ui/app.js):
//   render(ctx) -> HTML string for the whole screen, starting with its header.
//   actions     -> {name(el, event, api)} handlers merged into the app registry.
//
// Actions defined here:
//   toggleTask   check / uncheck a habit       data-id, data-cloud-id
//   setFilter    routine chip filter           data-filter (routine name, or '' for All)
//   toggleGroup  collapse / expand a routine   data-routine
//   showHabit    jump to one habit             data-habit
//   dismissRecap hide last week's card
// The add / edit / routine sheets and their actions live in ui/sheets/habit.js.

import {todayModel, playerModel} from '../viewModel.js';
import {esc, plural, cloudErrorMessage, formatRemaining, ALL_FILTER} from '../helpers.js';
import {icon} from '../icons.js';
import {toggleTask as gameToggle, allTasks, XP, DAILY_BONUS} from '../../services/game.js';
import {
  addDays, comeback, habitStats, indexChecks, lastWeekRecap, mondayOf, newMoments, nextGoal, progressState
} from '../../services/insights.js';
import {toggleCloudTask, applyPlayer, payAchievements} from '../../services/cloudLink.js';
import {noteCheck, offlineNotes, settleCheck} from '../../services/offline.js';
import {saveState} from '../../services/storage.js';
import {localDateKey} from '../../utils/date.js';
import {runnerCard} from '../sheets/runner.js';
import {isBigMoment} from '../sheets/moment.js';
import {buzz, floatFrom} from '../feedback.js';
import {focusState} from '../focus.js';
import {cheerRunner} from '../runner/scene.js';

const DIFFICULTY_LABELS = {easy: 'Easy', medium: 'Medium', hard: 'Hard'};
const PRIORITY_LABELS = {high: 'High', medium: 'Medium', low: 'Low'};

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

export function render(ctx) {
  const {data, completed} = ctx.s;
  const model = todayModel(data, completed, ctx.ui.filter);
  const player = playerModel(data);
  const {byHabit} = indexChecks(completed);

  return [
    header(ctx),
    runnerCard(ctx),
    welcomeCard(data, completed, ctx.ui.welcomeBack),
    playerStrip(player, nextGoal(data, completed)),
    chips(model),
    model.total ? model.groups.map((g, i) => groupSection(g, i, ctx.ui, byHabit)).join('') : emptyState(),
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
        ${focusButton()}
        <button type="button" class="icon-btn" data-action="openSheet" data-sheet="notes" aria-label="Notes">${icon('note')}</button>
      </div>
    </header>`;
}

/** Focus timer button. While a block is on the clock it shows the time left (kept live by ui/sheets/focus.js). */
function focusButton() {
  const left = focusState.remaining > 0
    ? `<span data-focus-left>${formatRemaining(focusState.remaining * 1000)}</span>` : '';
  return `<button type="button" class="icon-btn${left ? ' with-time' : ''}" data-action="openSheet" data-sheet="focus" aria-label="Focus timer">${icon('timer')}${left}</button>`;
}

/**
 * One card at most: a fresh start after a broken streak, else last week's
 * short look back (Monday to Wednesday, until closed). After the first check-off
 * the fresh-start card (`held`) stays until the player leaves Today: taking it
 * away at once would move the list under their finger.
 */
function welcomeCard(data, completed, held) {
  if (held) return comebackCard(held, true);
  const back = comeback(data, completed);
  if (back) return comebackCard(back);
  const today = localDateKey(), monday = mondayOf(today);
  if (data.journey?.recap === monday || today > addDays(monday, 2)) return '';
  const recap = lastWeekRecap(data, completed, today);
  return recap ? recapCard(recap) : '';
}

/** Leads with what is still there, never with the zero. */
function comebackCard(c, started = false) {
  return `
    <section class="card welcome-card" aria-label="Fresh start">
      <h2 class="card-title">Welcome back</h2>
      <p class="muted">${c.best >= 2 ? `Your best is still ${c.best} days in a row. ` : ''}A missed day doesn't undo your progress:
        you were active on ${plural(c.activeDays, 'day')} of the last 30, and your runner kept all ${plural(c.points, 'training point')}.</p>
      ${started
        ? '<button type="button" class="btn block" disabled>You\'re going again</button>'
        : `<button type="button" class="btn primary block" data-action="showHabit" data-habit="${esc(c.task.id)}">Start with: ${esc(c.task.name)}</button>`}
    </section>`;
}

/** Kept to two lines: the habits below matter more. */
function recapCard(r) {
  const bestDay = new Date(r.bestDay.date + 'T12:00:00').toLocaleDateString(undefined, {weekday: 'long'});
  return `
    <section class="card recap-card" aria-label="Last week">
      <p>Last week: <b>${plural(r.habits, 'habit')}</b>, best on ${esc(bestDay)}. Beat it with ${r.habits + 1}.</p>
      <button type="button" class="icon-btn small plain" data-action="dismissRecap" aria-label="Close last week">${icon('close', 18)}</button>
    </section>`;
}

/** Level badge, XP bar inside the current level, the closest goal, streak and coins. */
function playerStrip(p, goal) {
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
        ${goal ? `<p class="next-goal">${icon('flag', 14)}<span>${esc(goal.text)}</span></p>` : ''}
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
function groupSection(group, index, ui, byHabit) {
  // Picked with its chip: always show the habits, also when the routine was folded.
  const open = !ui.collapsed.has(group.name) || ui.filter === group.name;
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
      ${open ? groupBody(group, byHabit) : ''}
    </section>`;
}

function groupBody(group, byHabit) {
  if (!group.tasks.length) {
    return `
      <div class="card group-empty">
        <span>No habits in this routine yet.</span>
        <button type="button" class="pill-btn" data-action="openAdd" data-routine="${esc(group.name)}">${icon('plus', 16)} Add</button>
      </div>`;
  }
  return `<div class="card flush">${group.tasks.map(t => habitRow(t, habitStats(byHabit.get(String(t.id))).chain)).join('')}</div>`;
}

/** Check circle on the left; the rest of the row opens the edit sheet. `chain` = days in a row for this habit. */
function habitRow(task, chain) {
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
          <span class="row-sub">${DIFFICULTY_LABELS[task.difficulty]} · +${task.xp} XP${chain >= 2
            ? `<span class="habit-chain">${icon('flame', 14)}${chain}<span class="visually-hidden"> days in a row</span></span>` : ''}</span>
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

/** Check-off key (date_habit) -> the state just tapped, for check-offs still on their way to the cloud. */
const pendingCloud = new Map();

const findTask = (data, id) => allTasks(data).find(t => String(t.id) === String(id));
const checkButton = id => document.getElementById('check-' + id);

/** Write one check-off into the live state (no rewards) and show it. */
function showCheck(api, key, done) {
  const s = api.store.get();
  const completed = {...s.completed};
  if (done) completed[key] = true;
  else delete completed[key];
  api.store.set({completed});
  api.render();
}

/** The instant answer to a tap: the circle pops, the reward floats up, the runner speeds up. */
function tapFeedback(id, task) {
  const button = checkButton(id);
  button?.classList.add('pop');
  floatFrom(button, '+' + (XP[task.difficulty] || XP.easy) + ' XP');
  cheerRunner();
  buzz(12);
}

// ---------------------------------------------------------------------------
// Celebrations
// ---------------------------------------------------------------------------

const AFTER_DAY_MS = 550;     // a beat after the last check, so the tick and the floating reward are seen first
const AFTER_TAPS_MS = 1600;   // mid-list: wait for a pause, so the sheet never opens under a tapping finger

/** The day whose finish was already celebrated, so undoing and redoing a check doesn't repeat the show. */
let celebratedDay = '';
/** The celebration about to open: {data (for the sheet), timer}, or null. */
let upcoming = null;

function openLater(api) {
  clearTimeout(upcoming.timer);
  upcoming.timer = setTimeout(() => {
    const {data} = upcoming;
    upcoming = null;
    if (data.day) celebratedDay = localDateKey();
    if (api.ui.sheet || api.ui.tab !== 'Today') return;
    buzz([30, 60, 30, 60, 80]);
    api.openSheet('moment', data);
  }, upcoming.data.day ? AFTER_DAY_MS : AFTER_TAPS_MS);
}

/** Another tap came in: wait for the next pause. An uncheck takes back what would have been celebrated. */
function holdCelebration(api, checking) {
  if (!upcoming) return;
  if (checking) return openLater(api);
  clearTimeout(upcoming.timer);
  upcoming = null;
}

/**
 * After a check-off was paid: open the celebration sheet for a finished day, a
 * new level, rank or body; a toast for achievements and milestones; otherwise
 * nothing more, so checking off a list stays quick.
 * `pay` = {xp, habit, dayBonus, streakBonus, achievements} as actually paid (coins, except xp).
 */
function celebrate(api, before, pay) {
  const s = api.store.get();
  const after = progressState(s.data, s.completed);
  const moments = newMoments(before, after);
  const dayDone = pay.dayBonus > 0;
  const firstTime = dayDone && celebratedDay !== localDateKey();

  if (firstTime || moments.some(isBigMoment)) {
    const total = allTasks(s.data).length;
    upcoming = {
      timer: upcoming?.timer,
      data: {
        day: dayDone ? {streak: after.streak, done: total, total} : null,
        rewards: pay,
        moments: [...(upcoming?.data.moments || []), ...moments]
      }
    };
    openLater(api);
    return;
  }
  if (dayDone) api.toast('Day complete: +' + (pay.habit + pay.dayBonus + pay.streakBonus + pay.achievements) + ' coins');
  else if (moments.length) {
    const names = {achievement: 'Achievement', milestone: 'Milestone'};
    api.toast(moments.map(m => (names[m.kind] || 'New') + ': ' + m.title).join(' · '));
  }
}

const coinsOf = achievements => achievements.reduce((sum, a) => sum + a.coins, 0);

// ---------------------------------------------------------------------------
// Checking off
// ---------------------------------------------------------------------------

/**
 * Check-off decided on this device: signed out, or the cloud can't be reached.
 * `quiet` skips the tap feedback when it was already shown.
 */
function toggleLocally(api, id, {quiet = false} = {}) {
  const s = api.store.get();
  // Older or hand-edited saves may hold a difficulty game.js does not know;
  // XP[undefined] would add NaN to xp, so repair it to 'easy' first (saved below).
  const task = findTask(s.data, id);
  if (!task) return;
  if (!Object.prototype.hasOwnProperty.call(XP, task.difficulty)) task.difficulty = 'easy';

  const before = progressState(s.data, s.completed);
  const result = gameToggle(s.data, s.completed, id);
  const key = localDateKey() + '_' + id;
  // This device belongs to an account: the cloud hears about it later.
  if (api.cloud.expected()) noteCheck(key, !!s.completed[key], result.newAchievements.map(a => a.id));
  api.store.set(s);
  api.save();
  api.render();
  if (result.xpGain > 0) {
    if (!quiet) tapFeedback(id, task);
    celebrate(api, before, {
      xp: result.xpGain, habit: result.coinGain - result.dayBonus - result.streakBonus,
      dayBonus: result.dayBonus, streakBonus: result.streakBonus, achievements: coinsOf(result.newAchievements)
    });
  } else {
    api.toast('Unchecked: its rewards were taken back');
  }
}

/**
 * Signed-in check-off. The tick shows straight away and is noted on this device,
 * so closing the app now can't lose it; the cloud's complete_task function then
 * decides XP, coins and streak.
 */
async function toggleInCloud(api, id) {
  const today = localDateKey(), key = today + '_' + id;
  const task = findTask(api.store.get().data, id);
  if (!task || pendingCloud.has(key)) return;
  const wanted = !api.store.get().completed[key];
  holdCelebration(api, wanted);
  pendingCloud.set(key, wanted);
  noteCheck(key, wanted);
  showCheck(api, key, wanted);
  if (wanted) tapFeedback(id, task);
  const shown = api.store.get();
  saveState(shown.data, shown.completed);

  try {
    // Something from an offline spell may still be waiting: that goes first.
    if (Object.keys(offlineNotes().checks).some(k => !pendingCloud.has(k))) await api.cloud.connect();
    if (!api.cloud.ready()) throw new Error('Failed to fetch');

    let before = null, pay = null;
    await api.cloud.run(async session => {
      // A habit added a moment ago has to exist in the cloud before it can be checked.
      await api.cloud.pushContent(session);
      const live = findTask(api.store.get().data, id);
      if (!live || !(key in offlineNotes().checks)) return; // deleted, or already sent by connect()
      const {result, player} = await toggleCloudTask(session, live, today, wanted);

      // Achievements are claimed on a copy, because that waits for the server again.
      const claimed = applyPlayer(api.store.get(), player, today).data;
      claimed.achievementRewards = [...claimed.achievementRewards];
      const paid = wanted ? await payAchievements(claimed) : [];

      // Nothing waits from here on. Compare with the state just before this check-off counted.
      const s = api.store.get();
      const without = {...s.completed};
      if (wanted) delete without[key];
      before = progressState(s.data, without);

      const next = applyPlayer(s, player, today);
      // Other habits tapped meanwhile are still on their way: keep showing them as tapped.
      for (const [otherKey, done] of pendingCloud) {
        if (otherKey === key) continue;
        if (done) next.completed[otherKey] = true;
        else delete next.completed[otherKey];
      }
      Object.assign(s.data, next.data, {
        xp: claimed.xp, coins: claimed.coins, achievementRewards: claimed.achievementRewards
      });
      api.store.set({data: s.data, completed: next.completed});
      const dayBonus = Number(result.daily_bonus) || 0, streakBonus = Number(result.streak_bonus) || 0;
      pay = {
        xp: Number(result.xp_gain) || 0, habit: (Number(result.coin_gain) || 0) - dayBonus - streakBonus,
        dayBonus, streakBonus, achievements: coinsOf(paid)
      };
    });
    pendingCloud.delete(key);
    const s = api.store.get();
    await saveState(s.data, s.completed);
    api.render();
    if (!pay) return;
    if (wanted) celebrate(api, before, pay);
    else api.toast('Unchecked: its rewards were taken back');
  } catch (error) {
    pendingCloud.delete(key);
    // Only a habit the account no longer has is refused for good. Anything else (no connection,
    // a busy server, signed out) can work later.
    if (!/not found|not linked/i.test(String(error?.message))) return keepOnDevice(api, id, key, wanted, today);
    settleCheck(key, wanted);
    showCheck(api, key, !wanted);
    api.save();
    api.toast(cloudErrorMessage(error, 'Could not update cloud task', navigator.onLine));
  }
}

/** The cloud could not be reached: count the check-off here. The note made at the tap gets it sent later. */
function keepOnDevice(api, id, key, wanted, day) {
  if (day === localDateKey()) {
    showCheck(api, key, !wanted); // back to how it was, then count it like any check-off on this device
    toggleLocally(api, id, {quiet: true});
  } else {
    // Midnight has passed: the tick stays with yesterday, and the cloud works out its rewards.
    showCheck(api, key, wanted);
    api.save();
  }
  api.toast('Saved on this device. It syncs when the cloud is back.');
}

export const actions = {
  /** Check or uncheck a habit for today. */
  toggleTask(el, _event, api) {
    const id = el.dataset.id;
    const s = api.store.get();
    // The first check-off after a break: the welcome-back card has done its job.
    const back = comeback(s.data, s.completed);
    if (back) {
      s.data.journey = {...s.data.journey, comeback: back.key};
      api.ui.welcomeBack = back;
    }
    // No return value on purpose for the cloud: a slow reply must not block the next tap (pendingCloud guards doubles).
    if (api.cloud.ready() && navigator.onLine !== false) toggleInCloud(api, id);
    else {
      holdCelebration(api, !s.completed[localDateKey() + '_' + id]);
      toggleLocally(api, id);
    }
  },

  /** Welcome-back button: open the habit's routine, scroll to it and put focus on its circle. */
  showHabit(el, _event, api) {
    const id = el.dataset.habit;
    const data = api.store.get().data;
    const routine = Object.keys(data.routines).find(name => data.routines[name].some(t => String(t.id) === id));
    if (!routine) return;
    api.ui.filter = ALL_FILTER;
    api.ui.collapsed.delete(routine);
    api.render();
    const button = checkButton(id);
    if (!button) return;
    button.scrollIntoView({block: 'center', behavior: 'smooth'});
    button.focus({preventScroll: true});
    button.closest('.row')?.classList.add('spotlight');
  },

  dismissRecap(_el, _event, api) {
    const data = api.store.get().data;
    data.journey = {...data.journey, recap: mondayOf(localDateKey())};
    api.save();
    api.render();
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
