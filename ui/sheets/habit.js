// Habit sheets: add a habit (templates + custom form), edit a habit, manage routines.
//
// Module contract (full version at the top of ui/app.js):
//   one function per sheet, named like the sheet: (ctx) -> HTML for the sheet's
//   content only (app.js adds backdrop, panel, grab handle and close button).
//   ctx.ui.sheetData holds the data passed to openSheet(name, data).
//   actions -> {name(el, event, api)} handlers merged into the app registry.
//
// Sheet data:
//   addHabit   {view: 'templates' | 'custom', tab: TEMPLATE_TABS item, routine: name | null}
//   editHabit  {id: task id}
//   routine    none
//
// Actions defined here:
//   openAdd         open the add sheet               optional data-routine (preselect)
//   setTemplateTab  switch template category         data-template-tab
//   setAddView      templates <-> custom form        data-view ('templates' | 'custom')
//   pickRoutine     routine select in the add sheet  (select value)
//   addTemplate     add a template tile's habit      data-template (template name)
//   addCustom       add from the custom form         <form> fields name, routine, priority, difficulty, days
//   pickDays        a weekday was switched on or off (updates the hint under the days)
//   nameTyped       the name changed (updates the level-up line)
//   pickCoach       level-up suggestions switched on or off
//   openEdit        open the edit sheet for a habit  data-id
//   saveEdit        save the edit form               <form data-id> fields as addCustom
//   deleteTask      delete a habit (confirms)        data-id
//   addRoutine      add a routine                    <form> field name
//   deleteRoutine   delete a routine (confirms)      data-routine
//
// Routine names may contain spaces, slashes and quotes: they travel in
// esc()-ed data-* attributes and option values, and are read back from
// el.dataset / el.value. They are never used to build selectors.

import {XP, settleToday} from '../../services/game.js';
import {cleanDays, daysLabel, hasNewRules, isDue} from '../../services/schedule.js';
import {indexChecks, taskStats, habitCalendar} from '../../services/insights.js';
import {LEVEL_UP_AFTER, coachedByDefault, goalOf, isCoached, levelUpOf, setCoached, timesInARow} from '../../services/coach.js';
import {localDateKey} from '../../utils/date.js';
import {esc, ALL_FILTER, newId, routineNameProblem} from '../helpers.js';
import {icon} from '../icons.js';
import {TEMPLATES, TEMPLATE_TABS} from '../templates.js';

const PRIORITIES = [
  {value: 'high', label: 'High'},
  {value: 'medium', label: 'Medium'},
  {value: 'low', label: 'Low'}
];

const DIFFICULTIES = [
  {value: 'easy', label: 'Easy'},
  {value: 'medium', label: 'Medium'},
  {value: 'hard', label: 'Hard'}
];

const isPriority = value => PRIORITIES.some(p => p.value === value);
const isDifficulty = value => typeof value === 'string' && Object.prototype.hasOwnProperty.call(XP, value);
const difficultyLabel = value => DIFFICULTIES.find(d => d.value === value)?.label || 'Easy';

// ---------------------------------------------------------------------------
// Data helpers
// ---------------------------------------------------------------------------

function hasRoutine(data, name) {
  return typeof name === 'string' && Object.prototype.hasOwnProperty.call(data.routines, name);
}

/** The routine to add to: the one picked in the sheet, else the saved selection, else the first. */
function targetRoutine(data, picked) {
  if (hasRoutine(data, picked)) return picked;
  if (hasRoutine(data, data.selectedRoutine)) return data.selectedRoutine;
  return Object.keys(data.routines)[0];
}

/** Locate a task by id: {routine, index, task}, or null when it no longer exists. */
function findTask(data, id) {
  for (const [routine, tasks] of Object.entries(data.routines)) {
    const index = tasks.findIndex(t => String(t.id) === String(id));
    if (index >= 0) return {routine, index, task: tasks[index]};
  }
  return null;
}

/** Normalised add-sheet state; core openSheet (data-sheet) passes null. */
function addState(sheetData) {
  const sd = sheetData && typeof sheetData === 'object' ? sheetData : {};
  return {
    view: sd.view === 'custom' ? 'custom' : 'templates',
    tab: TEMPLATE_TABS.includes(sd.tab) ? sd.tab : TEMPLATE_TABS[0],
    routine: typeof sd.routine === 'string' ? sd.routine : null
  };
}

/** Make a new or moved habit visible on Today: open its group and follow it with the chip filter. */
function revealRoutine(ui, routine) {
  ui.collapsed.delete(routine);
  if (ui.filter !== ALL_FILTER && ui.filter !== routine) ui.filter = routine;
}

// ---------------------------------------------------------------------------
// Shared form pieces
// ---------------------------------------------------------------------------

function routineOptions(data, selected) {
  return Object.keys(data.routines).map(name =>
    `<option value="${esc(name)}"${name === selected ? ' selected' : ''}>${esc(name)}</option>`
  ).join('');
}

/** Three-way segmented radio group (priority or difficulty) inside a fieldset. */
function segmented(prefix, name, legend, options, selected, face, {disabled = false, hint = ''} = {}) {
  const items = options.map(option => `
    <label class="segment">
      <input type="radio" id="${prefix}-${option.value}" name="${name}" value="${option.value}"${option.value === selected ? ' checked' : ''}${disabled ? ' disabled' : ''}>
      <span class="segment-face">${face(option)}</span>
    </label>`).join('');
  return `
    <fieldset class="fieldset">
      <legend class="field-label">${legend}</legend>
      <div class="segmented${disabled ? ' disabled' : ''}">${items}</div>
      ${hint ? `<p class="field-hint">${esc(hint)}</p>` : ''}
    </fieldset>`;
}

/** True when the habit is checked off today (changing its difficulty then would skew the XP/coins taken back on uncheck). */
function isCompletedToday(completed, id) {
  return !!(completed && completed[localDateKey() + '_' + id]);
}

const LOCKED_DIFFICULTY_HINT = 'Uncheck it first to change difficulty';

const priorityFace = option => `<span class="dot ${option.value}"></span>${option.label}`;
const difficultyFace = option => `${option.label}<small>+${XP[option.value]} XP</small>`;

/**
 * Seven on/off buttons, Monday first. All on = every day. Not shown while the
 * account's database can't store them yet (Profile > Cloud & backup says why).
 */
function dayPicker(prefix, data, days) {
  if (!hasNewRules(data)) return '';
  const picked = cleanDays(days) || [1, 2, 3, 4, 5, 6, 7];
  const names = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  return `
    <fieldset class="fieldset">
      <legend class="field-label">Days</legend>
      <div class="day-picker">
        ${names.map((name, i) => `
          <label class="day-toggle">
            <input type="checkbox" id="${prefix}Day${i + 1}" name="days" value="${i + 1}" data-action="pickDays"
              aria-label="${name}"${picked.includes(i + 1) ? ' checked' : ''}>
            <span aria-hidden="true">${name[0]}</span>
          </label>`).join('')}
      </div>
      <p class="field-hint" data-days-hint>${daysHint(days)}</p>
    </fieldset>`;
}

const daysHint = days => (cleanDays(days)
  ? daysLabel(days) + '. The other days don\'t count for your full day or streak.' : 'Every day');

/**
 * Level-up suggestions (services/coach.js): a tick box once the name holds a number, a tip before that.
 * `values.coach` = {on, amount, times} for a habit that exists already.
 */
function coachField(prefix, values) {
  const {on = coachedByDefault(values.name), amount = 0, times = 0} = values.coach || {};
  const next = levelUpOf(values.name);
  return `
    <div class="coach-field" data-coach data-amount="${amount}" data-times="${times}">
      <label class="coach-toggle"${next ? '' : ' hidden'}>
        <input type="checkbox" id="${prefix}Coach" name="coach" data-action="pickCoach"${on ? ' checked' : ''}${values.coach?.chosen ? ' data-chosen' : ''}>
        <span>Help me level this up</span>
      </label>
      <p class="field-hint" data-coach-hint>${esc(coachHint(values.name, on, amount, times))}</p>
    </div>`;
}

function coachHint(name, on, amount, times) {
  const next = levelUpOf(name);
  if (!next) return 'Tip: put a number in the name, like "20 push-ups", and In Track helps you raise it.';
  if (!on) return 'In Track won\'t suggest a higher number.';
  const already = goalOf(name).amount === amount ? Math.min(times, LEVEL_UP_AFTER) : 0;
  return already
    ? `${already} of ${LEVEL_UP_AFTER} in a row at ${next.from}. Next: ${next.to}.`
    : `After ${LEVEL_UP_AFTER} times in a row, In Track suggests ${next.to}.`;
}

/** Bring the level-up line in step with the form, without a re-render: the form keeps what was typed. */
function refreshCoach(form) {
  const box = form.querySelector('[data-coach]'), toggle = form.elements.coach, name = form.elements.name.value;
  if (!('chosen' in toggle.dataset)) toggle.checked = coachedByDefault(name);
  toggle.closest('label').hidden = !levelUpOf(name);
  box.querySelector('[data-coach-hint]').textContent =
    coachHint(name, toggle.checked, Number(box.dataset.amount), Number(box.dataset.times));
}

/**
 * Name, routine, days, priority and difficulty fields shared by the custom and edit forms.
 * `prefix` keeps ids unique per form so app.js can restore focus after a re-render.
 */
function habitFields(prefix, data, values, lockDifficulty = false) {
  return `
    <div>
      <label class="field-label" for="${prefix}Name">Habit name</label>
      <input class="field" id="${prefix}Name" name="name" maxlength="160" autocomplete="off"
        placeholder="e.g. 20 push-ups" value="${esc(values.name)}" data-action="nameTyped" data-on="input">
    </div>
    ${coachField(prefix, values)}
    <div>
      <label class="field-label" for="${prefix}Routine">Routine</label>
      <select class="field" id="${prefix}Routine" name="routine">${routineOptions(data, values.routine)}</select>
    </div>
    ${dayPicker(prefix, data, values.days)}
    ${segmented(prefix + 'Priority', 'priority', 'Priority', PRIORITIES, values.priority, priorityFace)}
    ${segmented(prefix + 'Difficulty', 'difficulty', 'Difficulty', DIFFICULTIES, values.difficulty, difficultyFace,
      lockDifficulty ? {disabled: true, hint: LOCKED_DIFFICULTY_HINT} : {})}`;
}

/**
 * Read and validate the habit form; returns null (after a toast) when the name is empty.
 * A routine that no longer exists falls back to `fallbackRoutine` (edit: the task's
 * current routine), else to the add target.
 */
function readHabitForm(form, data, api, fallbackRoutine = null) {
  const fields = new FormData(form);
  const name = String(fields.get('name') || '').trim();
  if (!name) {
    api.toast('Enter a habit name');
    return null;
  }
  const days = fields.getAll('days').map(Number);
  if (hasNewRules(data) && !days.length) {
    api.toast('Pick at least one day');
    return null;
  }
  const picked = String(fields.get('routine'));
  const priority = String(fields.get('priority'));
  const difficulty = String(fields.get('difficulty'));
  return {
    name,
    routine: hasRoutine(data, picked) ? picked : (fallbackRoutine || targetRoutine(data, null)),
    priority: isPriority(priority) ? priority : 'medium',
    difficulty: isDifficulty(difficulty) ? difficulty : 'medium',
    days: cleanDays(days),
    coach: fields.get('coach') !== null
  };
}

/** The habit's planned days, left as they are while they can't be picked. No `days` = every day. */
function applyDays(data, task, days) {
  if (!hasNewRules(data)) return;
  if (days) task.days = days;
  else delete task.days;
}

// ---------------------------------------------------------------------------
// Sheets
// ---------------------------------------------------------------------------

export function addHabit(ctx) {
  const data = ctx.s.data;
  const state = addState(ctx.ui.sheetData);
  const routine = targetRoutine(data, state.routine);
  return state.view === 'custom' ? customForm(data, routine) : templatePicker(data, state.tab, routine);
}

/** Routine select, category tabs, pastel template tiles and the "Create Custom Habit" button. */
function templatePicker(data, tab, routine) {
  const tabs = TEMPLATE_TABS.map(name => `
    <button type="button" class="subtab${name === tab ? ' active' : ''}" data-action="setTemplateTab"
      data-template-tab="${esc(name)}" aria-pressed="${name === tab}">${esc(name)}</button>`).join('');

  const tiles = TEMPLATES.filter(t => t.tabs.includes(tab)).map(t => `
    <button type="button" class="tile" style="--tile:${esc(t.color)}" data-action="addTemplate" data-template="${esc(t.name)}">
      <span class="tile-text">
        <span class="tile-name">${esc(t.name)}</span>
        <span class="tile-meta">${difficultyLabel(t.difficulty)} · +${XP[t.difficulty]} XP</span>
      </span>
      <span class="tile-art" aria-hidden="true">${t.emoji}</span>
    </button>`).join('');

  return `
    <div>
      <h2 class="sheet-title">Add a habit</h2>
      <p class="sheet-sub">Tap a template to add it, or create your own.</p>
    </div>
    <div>
      <label class="field-label" for="addRoutine">Add to routine</label>
      <select class="field" id="addRoutine" data-action="pickRoutine">${routineOptions(data, routine)}</select>
    </div>
    <div class="subtabs" role="group" aria-label="Template categories">${tabs}</div>
    <div class="tiles">${tiles}</div>
    <div class="sheet-cta">
      <button type="button" class="btn primary block" data-action="setAddView" data-view="custom">${icon('edit', 18)} Create Custom Habit</button>
    </div>`;
}

function customForm(data, routine) {
  return `
    <div>
      <h2 class="sheet-title">Create custom habit</h2>
      <p class="sheet-sub">A check-off in the routine you choose.</p>
    </div>
    <form class="form" data-action="addCustom" novalidate>
      ${habitFields('habit', data, {name: '', routine, priority: 'medium', difficulty: 'medium'})}
      <button type="submit" class="btn primary block">Add habit</button>
      <button type="button" class="btn ghost block" data-action="setAddView" data-view="templates">Back to templates</button>
    </form>`;
}

/** This habit's own record: days in a row, best run, total, and the last five weeks. */
function habitRecord(data, completed, task) {
  const {byHabit} = indexChecks(completed), dates = byHabit.get(String(task.id));
  const st = taskStats(data, task, byHabit);
  if (!st.total) return '';
  const cells = habitCalendar(dates).map(c =>
    `<i class="day-cell${c.done ? ' full' : ''}${c.isToday ? ' today' : ''}${c.future ? ' future' : ''}"></i>`).join('');
  return `
    <section class="card habit-record" aria-label="This habit's record">
      <div class="record-totals">
        <div><b>${st.chain}</b><span class="muted">in a row</span></div>
        <div><b>${st.best}</b><span class="muted">best run</span></div>
        <div><b>${st.total}</b><span class="muted">times done</span></div>
      </div>
      <div class="day-grid" role="img" aria-label="Done ${st.last30} of ${st.planned30} times in the last 30 days">
        ${'MTWTFSS'.split('').map(d => `<span>${d}</span>`).join('')}${cells}
      </div>
    </section>`;
}

export function editHabit(ctx) {
  const data = ctx.s.data;
  const found = findTask(data, ctx.ui.sheetData?.id);
  if (!found) {
    return `
      <div>
        <h2 class="sheet-title">Habit not found</h2>
        <p class="sheet-sub">It may have been deleted on this or another device.</p>
      </div>
      <button type="button" class="btn block" data-action="closeSheet">Close</button>`;
  }

  const {task, routine} = found;
  const values = {
    name: task.name,
    routine,
    days: task.days,
    coach: {
      on: goalOf(task.name) ? isCoached(data, task) : false,
      chosen: typeof data.coach?.[task.id]?.on === 'boolean',
      amount: goalOf(task.name)?.amount || 0,
      times: timesInARow(data, task, indexChecks(ctx.s.completed).byHabit)
    },
    priority: isPriority(task.priority) ? task.priority : 'medium',
    difficulty: isDifficulty(task.difficulty) ? task.difficulty : 'easy' // same fallback as the Today row
  };
  return `
    <div>
      <h2 class="sheet-title">Edit habit</h2>
      <p class="sheet-sub">Rename it, choose its days or move it to another routine.</p>
    </div>
    ${habitRecord(data, ctx.s.completed, task)}
    <form class="form" data-action="saveEdit" data-id="${esc(task.id)}" novalidate>
      ${habitFields('edit', data, values, isCompletedToday(ctx.s.completed, task.id))}
      <button type="submit" class="btn primary block">Save changes</button>
    </form>
    <button type="button" class="btn danger block" data-action="deleteTask" data-id="${esc(task.id)}">${icon('trash', 18)} Delete habit</button>`;
}

export function routine(ctx) {
  const data = ctx.s.data;
  const rows = Object.entries(data.routines).map(([name, tasks]) => `
    <div class="row">
      <div class="row-main">
        <div class="row-title">${esc(name)}</div>
        <div class="row-sub">${tasks.length} ${tasks.length === 1 ? 'habit' : 'habits'}</div>
      </div>
      <button type="button" class="icon-btn small danger" data-action="deleteRoutine" data-routine="${esc(name)}"
        aria-label="Delete routine ${esc(name)}">${icon('trash', 18)}</button>
    </div>`).join('');

  return `
    <div>
      <h2 class="sheet-title">Routines</h2>
      <p class="sheet-sub">Routines group your habits on Today.</p>
    </div>
    <form class="routine-add" data-action="addRoutine" novalidate>
      <label class="visually-hidden" for="routineName">New routine name</label>
      <input class="field" id="routineName" name="name" maxlength="80" autocomplete="off" placeholder="New routine name">
      <button type="submit" class="btn primary">Add</button>
    </form>
    <div class="card flush">${rows}</div>`;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

/**
 * A habit that was deleted, or planned for other days, may have been the last one still
 * open today: then the day is finished. Returns text for the toast. Signed in, the
 * cloud decides this.
 */
function finishAfterChange(api) {
  if (api.cloud.ready()) return '';
  const s = api.store.get();
  const paid = settleToday(s.data, s.completed);
  if (!paid) return '';
  if (paid.coinGain <= 0) return '';
  return (paid.dayBonus ? '. Day complete: +' : '. Quest done: +') + paid.coinGain + ' coins';
}

export const actions = {
  /** FAB, empty states: open the add sheet on the templates view. */
  openAdd(el, _event, api) {
    api.openSheet('addHabit', {view: 'templates', tab: TEMPLATE_TABS[0], routine: el.dataset.routine || null});
  },

  setTemplateTab(el, _event, api) {
    api.ui.sheetData = {...addState(api.ui.sheetData), tab: el.dataset.templateTab};
    api.render();
  },

  setAddView(el, _event, api) {
    const view = el.dataset.view === 'custom' ? 'custom' : 'templates';
    api.ui.sheetData = {...addState(api.ui.sheetData), view};
    api.render();
    if (view === 'custom') document.getElementById('habitName')?.focus();
  },

  /** Remember the routine picked in the add sheet; no re-render needed, the select shows it. */
  pickRoutine(el, _event, api) {
    api.ui.sheetData = {...addState(api.ui.sheetData), routine: el.value};
  },

  addTemplate(el, _event, api) {
    const template = TEMPLATES.find(t => t.name === el.dataset.template);
    if (!template) return;
    const data = api.store.get().data;
    const routineName = targetRoutine(data, addState(api.ui.sheetData).routine);
    if (!routineName) return api.toast('Add a routine first');
    data.selectedRoutine = routineName;
    data.routines[routineName].push({
      id: newId('t'), name: template.name, priority: template.priority, difficulty: template.difficulty
    });
    api.save();
    revealRoutine(api.ui, routineName);
    api.closeSheet();
    api.toast('Habit added');
  },

  addCustom(form, _event, api) {
    const data = api.store.get().data;
    const habit = readHabitForm(form, data, api);
    if (!habit) return;
    if (!habit.routine) return api.toast('Add a routine first');
    data.selectedRoutine = habit.routine;
    const task = {id: newId('t'), name: habit.name, priority: habit.priority, difficulty: habit.difficulty};
    applyDays(data, task, habit.days);
    if (goalOf(task.name)) setCoached(data, task, habit.coach);
    data.routines[habit.routine].push(task);
    api.save();
    revealRoutine(api.ui, habit.routine);
    api.closeSheet();
    api.toast(isDue(data, task, localDateKey()) ? 'Habit added' : 'Habit added for ' + daysLabel(task.days));
  },

  /** No re-render: the form keeps what was typed. */
  pickDays(el) {
    const form = el.closest('form');
    const days = new FormData(form).getAll('days').map(Number);
    form.querySelector('[data-days-hint]').textContent = days.length ? daysHint(days) : 'Pick at least one day';
  },

  nameTyped(el) {
    refreshCoach(el.form);
  },

  /** From here on the player's own choice counts, whatever the name becomes. */
  pickCoach(el) {
    el.dataset.chosen = '';
    refreshCoach(el.form);
  },

  openEdit(el, _event, api) {
    api.openSheet('editHabit', {id: el.dataset.id});
  },

  /** Rename, re-prioritise, change difficulty and/or move to another routine. */
  saveEdit(form, _event, api) {
    const data = api.store.get().data;
    const found = findTask(data, form.dataset.id);
    if (!found) {
      api.closeSheet();
      return;
    }
    const {task, routine: from, index} = found;
    const habit = readHabitForm(form, data, api, from);
    if (!habit) return;

    // A habit checked today keeps its difficulty: unchecking takes back the
    // CURRENT difficulty's reward, so changing it would skew XP and coins.
    // The control is disabled (so absent from the form); this also guards a forged submit.
    if (isCompletedToday(api.store.get().completed, task.id)) {
      const submitted = new FormData(form).get('difficulty');
      const current = isDifficulty(task.difficulty) ? task.difficulty : 'easy';
      if (submitted !== null && submitted !== current) {
        api.toast(LOCKED_DIFFICULTY_HINT);
        return;
      }
      habit.difficulty = current;
    }

    task.name = habit.name;
    task.priority = habit.priority;
    task.difficulty = habit.difficulty;
    applyDays(data, task, habit.days);
    if (goalOf(task.name)) setCoached(data, task, habit.coach);
    if (habit.routine !== from) {
      data.routines[from].splice(index, 1);
      data.routines[habit.routine].push(task);
      revealRoutine(api.ui, habit.routine);
    }
    const day = finishAfterChange(api);
    api.save();
    api.closeSheet();
    api.toast('Habit updated' + day);
  },

  deleteTask(el, _event, api) {
    const data = api.store.get().data;
    const found = findTask(data, el.dataset.id);
    if (!found) return;
    if (!confirm('Delete "' + found.task.name + '"?')) return;
    data.routines[found.routine].splice(found.index, 1);
    const day = finishAfterChange(api);
    api.save();
    if (api.ui.sheet === 'editHabit') api.closeSheet();
    else api.render();
    api.toast('Habit deleted' + day);
  },

  /**
   * Non-empty, not "All" (the filter chip's name), no duplicates (any letter
   * case); the new routine becomes the selected one. See routineNameProblem().
   */
  addRoutine(form, _event, api) {
    const data = api.store.get().data;
    const name = String(new FormData(form).get('name') || '').trim();
    const problem = routineNameProblem(name, Object.keys(data.routines));
    if (problem) return api.toast(problem);
    data.routines[name] = [];
    data.selectedRoutine = name;
    api.save();
    api.render();
    api.toast('Routine added');
  },

  /** Keep at least one routine; confirm, because the routine's habits go with it. */
  deleteRoutine(el, _event, api) {
    const data = api.store.get().data;
    const name = el.dataset.routine;
    if (!hasRoutine(data, name)) return;
    if (Object.keys(data.routines).length <= 1) return api.toast('Keep at least one routine');

    const count = data.routines[name].length;
    const habits = count === 1 ? '1 habit' : count + ' habits';
    if (!confirm('Delete ' + name + '?' + (count ? ' Its ' + habits + ' will be deleted too.' : ''))) return;

    delete data.routines[name];
    if (!hasRoutine(data, data.selectedRoutine)) data.selectedRoutine = Object.keys(data.routines)[0];
    if (api.ui.filter === name) api.ui.filter = ALL_FILTER;
    api.ui.collapsed.delete(name);
    const day = finishAfterChange(api);
    api.save();
    api.render();
    api.toast('Routine deleted' + day);
  }
};
