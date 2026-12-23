// Quests: three a day from the player's own habits, a rival to outrun each week, and one
// habit to make your own in 30 times. Pure rules, no DOM; unit-tested in tests/quests.test.js.
//
// Agreed with Tiaan on 2026-12-23:
//   daily      +5 coins each, +10 when all of the day's quests are done
//   rival      +40 coins for getting further than the rival, Monday to Sunday
//   30 times   +150 coins and a medal; a missed day never resets it
//
// Signed out, the quests are paid here. Signed in, the database pays them by the same rules
// (supabase/2026-12-23_better_quests.sql): change both together. This file picks the day's
// quests in both cases; the account keeps the first list it is sent for a day.
//
// Paying compares "what has been reached" with "what was paid" and settles the difference.
// So it can run at any time, never pays twice, and takes back what an uncheck undoes.
//
// Saved in data.quests:
//   day     {date, list: [{kind, task, routine, target, note, coins, paid}], bonus (paid for all), sent}
//   week    {monday, level (70..90), target (metres), coins, paid, sent}
//   habit   {task, name (when it started), starts, sent} or null
//   medals  [{task, name, starts, date}]   finished 30-times quests
//   waiting [{date, list}]   earlier days the account has not been told about
//   moved   true after moving to an account: what was paid so far must not be paid again there
// `task` is a habit's id, or its cloud id when the quest came from the account.

import {XP, allTasks, taskKey} from './game.js';
import {dueTasks, isDue} from './schedule.js';
import {addDays, daysBetween, localDateKey, mondayOf} from '../utils/date.js';

export const QUEST_COINS = 5;
export const ALL_QUESTS_COINS = 10;
export const RIVAL_COINS = 40;
export const HABIT_COINS = 150;
export const HABIT_TIMES = 30;
export const METRES_PER_XP = 10;

const COUNT_TARGET = 3;                              // "Complete 3 habits"
const FIRST_LEVEL = 70, LEVEL_STEP = 5, TOP_LEVEL = 90; // the rival runs this % of the week's planned habits
const KINDS = ['routine', 'missed', 'keep', 'hard', 'count', 'focus'];
const RIVALS = ['Dash', 'Flint', 'Nova', 'Rush', 'Juno', 'Ash'];
const LOOK_BACK = 60;                                // days
const KEEP_WAITING = 7;                              // days the account still accepts

/** Rules 3: signed out, or an account whose database has the 2026-12-23 update. */
export const hasNewQuests = data => data.rules === 3;

export const emptyQuests = () => ({day: null, week: null, habit: null, medals: [], waiting: [], moved: false});

/** The habit a quest is about, or undefined once it is deleted. */
export const questTask = (data, ref) => allTasks(data).find(t => String(t.id) === String(ref) || (t.cloudId && t.cloudId === ref));

const xpOf = task => XP[task?.difficulty] || XP.easy;

// ---------------------------------------------------------------------------
// Picking the day's quests
// ---------------------------------------------------------------------------

/** How a habit went lately: {missed, run} planned times in a row before `date`. Both 0 when it was never done. */
export function recentForm(data, task, completed, date) {
  let missed = 0, run = 0;
  for (let i = 1; i <= LOOK_BACK; i++) {
    const day = addDays(date, -i);
    if (completed[taskKey(task.id, day)]) {
      if (missed) return {missed, run: 0};
      run++;
    } else if (isDue(data, task, day)) {
      if (run) return {missed: 0, run};
      missed++;
    }
  }
  return {missed: 0, run}; // never done in all that time: a new habit is not a missed one
}

/**
 * Up to three quests for a day, each of another kind: one about a habit that needs you, one
 * about a routine or a hard habit, and one for focus or a number of habits. They take turns by
 * date, so every device picks the same ones. Empty on a day with nothing planned.
 */
export function pickQuests(data, completed, date = localDateKey()) {
  const due = dueTasks(data, date);
  if (!due.length) return [];
  const turn = daysBetween('2026-01-01', date);
  const quest = (kind, extra = {}) => ({kind, task: null, routine: null, target: 1, note: 0, coins: QUEST_COINS, paid: false, ...extra});

  const form = due.map(task => ({task, ...recentForm(data, task, completed, date)}));
  const missed = form.filter(f => f.missed > 0).sort((a, b) => b.missed - a.missed);
  const kept = form.filter(f => f.run >= 2).sort((a, b) => b.run - a.run);
  const personal = [
    ...missed.slice(0, 3).map(f => quest('missed', {task: String(f.task.id), note: f.missed})),
    ...kept.slice(0, 2).map(f => quest('keep', {task: String(f.task.id), note: f.run + 1}))
  ];
  const parts = Object.entries(data.routines)
    .map(([routine, tasks]) => ({routine, target: tasks.filter(t => due.includes(t)).length}))
    .filter(r => r.target >= 2)
    .map(r => quest('routine', r));
  if (due.some(t => t.difficulty === 'hard')) parts.push(quest('hard'));
  const whole = [quest('focus'), quest('count', {target: Math.min(COUNT_TARGET, due.length)})];

  // One from each group; whatever is left fills the gaps of a small list of habits.
  const groups = [personal, parts, whole].map(g => g.map((_, i) => g[(turn + i) % g.length]));
  const list = [];
  const add = q => { if (q && list.length < 3 && !list.some(x => x.kind === q.kind)) list.push(q); };
  for (const g of groups) add(g[0]);
  for (const g of groups) g.forEach(add);
  return list;
}

// ---------------------------------------------------------------------------
// Progress
// ---------------------------------------------------------------------------

/** {done, target, reached} of one daily quest. When its habit or routine is gone, any three habits will do. */
export function questProgress(data, completed, q, date = localDateKey()) {
  const due = dueTasks(data, date), isDone = t => !!completed[taskKey(t.id, date)];
  const of = (done, target) => ({done: Math.min(done, target), target, reached: target > 0 && done >= target});
  if (q.kind === 'focus') return of((data.focusSessions || []).filter(f => f.date === date).length || (q.paid ? 1 : 0), 1);
  if (q.kind === 'hard' && due.some(t => t.difficulty === 'hard')) {
    return of(allTasks(data).filter(t => t.difficulty === 'hard' && isDone(t)).length, 1);
  }
  if (q.kind === 'routine') {
    const tasks = (data.routines[q.routine] || []).filter(t => due.includes(t));
    if (tasks.length) return of(tasks.filter(isDone).length, tasks.length);
  }
  if (q.kind === 'missed' || q.kind === 'keep') {
    const task = questTask(data, q.task);
    if (task && (due.includes(task) || isDone(task))) return of(isDone(task) ? 1 : 0, 1);
  }
  return of(due.filter(isDone).length, Math.min(q.kind === 'count' ? q.target : COUNT_TARGET, due.length));
}

/** Metres run this week: every check-off counts, harder habits further. */
export function weekMetres(data, completed, date = localDateKey()) {
  const monday = mondayOf(date), sunday = addDays(monday, 6);
  const tasks = new Map(allTasks(data).map(t => [String(t.id), t]));
  let xp = 0;
  for (const [key, done] of Object.entries(completed)) {
    const day = key.slice(0, 10);
    if (done && day >= monday && day <= sunday) xp += xpOf(tasks.get(key.slice(11)));
  }
  return xp * METRES_PER_XP;
}

/** How far the rival gets: a share of what is planned from `date` to Sunday, on top of what was already run. */
function rivalTarget(data, completed, date, level) {
  const sunday = addDays(mondayOf(date), 6);
  let planned = 0;
  for (let day = date; day <= sunday; day = addDays(day, 1)) planned += dueTasks(data, day).reduce((n, t) => n + xpOf(t), 0);
  const before = Object.fromEntries(Object.entries(completed).filter(([key]) => key.slice(0, 10) < date));
  const metres = weekMetres(data, before, date) + planned * METRES_PER_XP * level / 100;
  return Math.max(50, Math.round(metres / 50) * 50);
}

/** The rival for a week: the name, and how far it is right now (it runs evenly from Monday to Sunday night). */
export function rivalNow(week, now = new Date()) {
  const [y, m, d] = week.monday.split('-').map(Number);
  const part = (now - new Date(y, m - 1, d)) / (7 * 86400000);
  const turn = Math.floor(daysBetween('2026-01-05', week.monday) / 7);
  return {
    name: RIVALS[((turn % RIVALS.length) + RIVALS.length) % RIVALS.length],
    metres: Math.round(week.target * Math.max(0, Math.min(1, part)) / 10) * 10
  };
}

/** Times done since the 30-times quest started. */
export function habitTimes(data, completed, habit) {
  const task = questTask(data, habit.task);
  if (!task) return 0;
  const end = '_' + task.id;
  return Object.keys(completed).filter(key => completed[key] && key.slice(10) === end && key.slice(0, 10) >= habit.starts).length;
}

// ---------------------------------------------------------------------------
// Keeping them up to date
// ---------------------------------------------------------------------------

/** Make sure today and this week have quests. Changes data.quests; returns true when something is new. */
export function ensureQuests(data, completed, date = localDateKey()) {
  if (!hasNewQuests(data)) return false;
  const q = data.quests, monday = mondayOf(date);
  let changed = false;
  // A day without habits is looked at again: habits may have been added since.
  if (q.day?.date !== date || (!q.day.list.length && dueTasks(data, date).length)) {
    if (q.day && q.day.date < date && !q.day.sent && q.day.list.length) q.waiting.push({date: q.day.date, list: q.day.list});
    q.day = {date, list: pickQuests(data, completed, date), bonus: false, sent: false};
    changed = true;
  }
  q.waiting = q.waiting.filter(w => w.date >= addDays(date, -KEEP_WAITING));
  if (q.week?.monday !== monday && dueTasks(data, date).length) {
    const last = q.week;
    const level = !last ? FIRST_LEVEL
      : last.paid ? Math.min(TOP_LEVEL, last.level + LEVEL_STEP) : Math.max(FIRST_LEVEL, last.level - LEVEL_STEP);
    // The earlier weekly quest may have been paid this week already: then this race is for the fun of it.
    const coins = data.questWeek === monday ? 0 : RIVAL_COINS;
    q.week = {monday, level, target: rivalTarget(data, completed, date, level), coins, paid: false, sent: false};
    changed = true;
  }
  return changed;
}

/**
 * Pay what was reached and take back what no longer is. Changes `data`; returns the
 * difference in coins: {questBonus, weeklyBonus, habitBonus, coinGain}.
 */
export function settleQuests(data, completed, date = localDateKey()) {
  const paid = {questBonus: 0, weeklyBonus: 0, habitBonus: 0, coinGain: 0};
  if (!hasNewQuests(data)) return paid;
  ensureQuests(data, completed, date);
  const q = data.quests;

  for (const quest of q.day.list) {
    const {reached} = questProgress(data, completed, quest, date);
    if (reached !== quest.paid) paid.questBonus += reached ? quest.coins : -quest.coins;
    quest.paid = reached;
  }
  const all = q.day.list.length > 1 && q.day.list.every(x => x.paid);
  if (all !== q.day.bonus) paid.questBonus += all ? ALL_QUESTS_COINS : -ALL_QUESTS_COINS;
  q.day.bonus = all;

  if (q.week?.monday === mondayOf(date)) {
    const won = weekMetres(data, completed, date) >= q.week.target;
    if (won !== q.week.paid) paid.weeklyBonus = won ? q.week.coins : -q.week.coins;
    q.week.paid = won;
  }

  // Finished today and then unchecked: the quest goes on where it was.
  const last = q.medals[q.medals.length - 1];
  if (last?.date === date && !q.habit && questTask(data, last.task) && habitTimes(data, completed, last) < HABIT_TIMES) {
    q.medals.pop();
    q.habit = {task: last.task, name: last.name, starts: last.starts, sent: !!last.sent};
    paid.habitBonus = -HABIT_COINS;
  } else if (q.habit && habitTimes(data, completed, q.habit) >= HABIT_TIMES) {
    q.medals.push({...q.habit, date});
    q.habit = null;
    paid.habitBonus = HABIT_COINS;
  }

  paid.coinGain = paid.questBonus + paid.weeklyBonus + paid.habitBonus;
  data.coins = Math.max(0, data.coins + paid.coinGain);
  const entry = (data.history || []).find(h => h.date === date);
  if (entry) entry.coinsEarned = Math.max(0, (Number(entry.coinsEarned) || 0) + paid.coinGain);
  return paid;
}

/** Coins that finishing these check-offs would add in quests; nothing is changed. */
export function questGain(data, completed, date = localDateKey()) {
  return settleQuests({...data, quests: JSON.parse(JSON.stringify(data.quests)), history: []}, completed, date).coinGain;
}

export function startHabitQuest(data, id, date = localDateKey()) {
  const task = questTask(data, id);
  if (!task) return false;
  // Never overlaps the one before, so no check-off counts for two medals.
  const last = data.quests.medals[data.quests.medals.length - 1];
  data.quests.habit = {task: String(task.id), name: task.name, starts: last && last.date >= date ? addDays(last.date, 1) : date, sent: false};
  return true;
}

// ---------------------------------------------------------------------------
// Together with the account
// ---------------------------------------------------------------------------

/**
 * The account's quests in the shape of data.quests. `rows` come from get_player_state:
 * {scope: 'day' | 'week' | 'habit', starts, slot, kind, task_id, routine, name, target, note, coins, paid_on}.
 * Slot 0 of a day is the bonus for finishing all of them.
 */
export function questsFromRows(rows, date = localDateKey()) {
  const today = rows.filter(r => r.scope === 'day' && r.starts === date), list = today.filter(r => r.slot > 0).sort((a, b) => a.slot - b.slot);
  const week = rows.filter(r => r.scope === 'week').sort((a, b) => (a.starts < b.starts ? 1 : -1))[0];
  const habits = rows.filter(r => r.scope === 'habit').sort((a, b) => (a.starts < b.starts ? -1 : 1));
  const habit = habits.find(r => !r.paid_on);
  const start = r => ({task: r.task_id, name: r.name || '', starts: r.starts, sent: true});
  return {
    ...emptyQuests(),
    day: list.length ? {
      date, bonus: today.some(r => r.slot === 0 && r.paid_on), sent: true,
      list: list.map(r => ({
        kind: r.kind, task: r.task_id || null, routine: r.routine || null, target: Number(r.target) || 1,
        note: Number(r.note) || 0, coins: Number(r.coins) || 0, paid: !!r.paid_on
      }))
    } : null,
    week: week ? {monday: week.starts, level: Number(week.note) || FIRST_LEVEL, target: Number(week.target) || 50, coins: Number(week.coins) || 0, paid: !!week.paid_on, sent: true} : null,
    habit: habit ? start(habit) : null,
    medals: habits.filter(r => r.paid_on).map(r => ({...start(r), date: r.paid_on}))
  };
}

/** The account's quests over this device's. What the account has not heard of yet is kept. */
export function mergeQuests(local, cloud) {
  if (!cloud) return local;
  const unsent = x => (x && !x.sent ? x : null);
  const newer = (a, b, key) => (!a ? b : !b || a[key] >= b[key] ? a : b);
  // Keep an earlier, already sent day as well: ensureQuests() replaces it when it is over.
  return {
    day: newer(cloud.day, local.day, 'date'),
    week: newer(cloud.week, local.week, 'monday'),
    habit: cloud.habit || unsent(local.habit),
    medals: [...cloud.medals, ...local.medals.filter(m => !m.sent)].sort((a, b) => (a.date < b.date ? -1 : 1)),
    waiting: local.waiting, moved: local.moved
  };
}

/** What the account still has to be told, as arguments for its sync_quests function; [] when nothing. */
export function questNews(data, date = localDateKey()) {
  if (!hasNewQuests(data)) return [];
  const q = data.quests;
  const pick = (x, paid) => ({
    kind: x.kind, task: x.task ? questTask(data, x.task)?.cloudId || null : null, routine: x.routine, target: x.target, note: x.note,
    paid: !!paid && x.paid
  });
  const news = q.waiting.map(w => ({date: w.date, list: w.list.map(x => pick(x, q.moved))}));
  const dayNews = q.day?.date === date && !q.day.sent && q.day.list.length > 0, weekNews = q.week?.monday === mondayOf(date) && !q.week.sent;
  if (dayNews || weekNews) {
    news.push({date, list: q.day.list.map(x => pick(x, q.moved)), bonusPaid: q.moved && q.day.bonus, weekPaid: q.moved && q.week?.monday === mondayOf(date) && q.week.paid});
  }
  return news;
}

// ---------------------------------------------------------------------------
// Saved data
// ---------------------------------------------------------------------------

/** Repair anything unexpected in saved quests. */
export function cleanQuests(raw) {
  const q = emptyQuests();
  if (!raw || typeof raw !== 'object') return q;
  const date = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v), text = v => (typeof v === 'string' && v ? v : null);
  const whole = (v, least = 0) => Math.max(least, Math.floor(Number(v)) || 0);
  const cleanList = list => (Array.isArray(list) ? list : []).filter(x => x && KINDS.includes(x.kind)).slice(0, 3).map(x => ({
    kind: x.kind, task: text(x.task), routine: text(x.routine), target: whole(x.target, 1), note: whole(x.note), coins: QUEST_COINS, paid: !!x.paid
  }));
  const cleanHabit = h => (h && typeof h === 'object' && text(h.task) && date(h.starts) ? {task: h.task, name: String(h.name || ''), starts: h.starts, sent: !!h.sent} : null);
  if (date(raw.day?.date)) q.day = {date: raw.day.date, list: cleanList(raw.day.list), bonus: !!raw.day.bonus, sent: !!raw.day.sent};
  if (date(raw.week?.monday)) {
    q.week = {
      monday: raw.week.monday, level: Math.min(TOP_LEVEL, whole(raw.week.level, FIRST_LEVEL)), target: whole(raw.week.target, 50),
      coins: raw.week.coins === 0 ? 0 : RIVAL_COINS, paid: !!raw.week.paid, sent: !!raw.week.sent
    };
  }
  q.habit = cleanHabit(raw.habit);
  q.medals = (Array.isArray(raw.medals) ? raw.medals : []).filter(m => cleanHabit(m) && date(m.date)).map(m => ({...cleanHabit(m), date: m.date}));
  q.waiting = (Array.isArray(raw.waiting) ? raw.waiting : []).filter(w => date(w?.date)).map(w => ({date: w.date, list: cleanList(w.list)}));
  q.moved = !!raw.moved;
  return q;
}
