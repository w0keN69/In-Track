// The coach: when a habit with a number in its name ("20 push-ups") has become easy, suggest a higher one.
//
// The number is read from the habit's own name, and levelling up only changes that name.
// So it works for habits that already exist, and it reaches the account and other devices
// like any other rename: the database needs nothing new.
//
// How it goes:
//   - 7 planned times in a row at the same number, and the coach suggests the next one.
//     Days the habit isn't planned for don't matter; a missed planned day starts the 7 again.
//   - The player decides. "Stay" asks again after another 7 times in a row.
//   - XP, coins, streaks and check-offs are never touched.
//
// Kept on this device, per habit id, in data.coach:
//   {amount  the number last seen in the name,
//    since   the first day that counts towards the 7 (null: everything so far counts),
//    on      true or false when the player chose this themselves, else left out}
//
// Pure functions, no DOM; unit-tested in tests/coach.test.js.

import {allTasks, taskKey} from './game.js';
import {habitStats, indexChecks} from './insights.js';
import {dueTasks, isDue} from './schedule.js';
import {addDays, localDateKey} from '../utils/date.js';

/** Times in a row at one number before a higher one is suggested. */
export const LEVEL_UP_AFTER = 7;

const MAX_NAME = 160; // the longest habit name the app and the database accept

// ---------------------------------------------------------------------------
// The number in a name
// ---------------------------------------------------------------------------

// "10 000", "10,000", "1.5", "1,5" or "20"
const NUMBERS = /\d{1,3}(?:[ ,]\d{3})+(?!\d)|\d+(?:[.,]\d+)?/g;

/**
 * The number a habit is about: {amount, text, index, comma (1,5), group (the character in 10 000)}.
 * Null when there is none, when there are several ("3 x 10 squats"), or when it is something
 * else than an amount: a clock time, a date, a price, a "1st".
 */
export function goalOf(name) {
  const title = String(name ?? ''), found = [...title.matchAll(NUMBERS)];
  if (found.length !== 1) return null;
  const text = found[0][0], index = found[0].index;
  const before = title.slice(0, index), after = title.slice(index + text.length);
  if (/[:/.,\-#$€£]$/.test(before) || /\bat\s*$/i.test(before)) return null;
  if (/[a-z]$/i.test(before) && !/(^|[^a-z])x$/i.test(before)) return null; // "B12", "R20", but "x20" is fine
  if (/^\s*([ap]\.?m\b|%|o'clock)/i.test(after) || /^(st|nd|rd|th)\b/i.test(after) || /^[:/]/.test(after)) return null;

  const group = /^\d{1,3}([ ,])\d{3}/.exec(text)?.[1] || '';
  if (!group && /[.,]\d{3,}$/.test(text)) return null; // "10.000": a thousand or a decimal? Don't guess.
  const amount = Number(group ? text.split(group).join('') : text.replace(',', '.'));
  if (!(amount > 0) || amount > 1e6) return null;
  return {amount, text, index, group, comma: !group && text.includes(',')};
}

// Things where more is a fair next step. Anything else only gets coached when the player asks for it.
const GROWS = new RegExp('\\b(' + [
  '(push|pull|sit|chin|press|step)[ -]?ups?', 'squats?', 'lunges?', 'burpees?', 'crunches', 'dips?', 'planks?',
  'jumping jacks?', 'reps?', 'steps?', 'laps?', 'km', 'kms', 'kilomet(er|re)s?', 'miles?', 'met(er|re)s?',
  'min', 'mins', 'minutes?', 'sec', 'secs', 'seconds?', 'hours?', 'hrs?', 'pages?', 'chapters?', 'words?', 'lessons?',
  'questions?', 'problems?', 'flash ?cards?', 'calls?', 'applications?'
].join('|') + ')\\b', 'i');

// Limits, rest and anything with a dose: a higher number is not better there.
const NOT_MORE = new RegExp('\\b(' + [
  'max', 'maximum', 'under', 'less', 'limit', 'only', 'within', 'before', 'no', 'not', 'without', 'stop', 'quit',
  'sleep', 'nap', 'break', 'rest', 'fast', 'fasting', 'screen', 'phone', 'tv', 'social', 'scroll(ing)?', 'gam(e|es|ing)',
  'smok(e|ing)', 'cigarettes?', 'vap(e|ing)', 'drinks?', 'beers?', 'coffees?', 'pills?', 'tablets?', 'medication', 'medicine', 'vitamins?', 'mg', 'ml'
].join('|') + ')\\b', 'i');

/** Coach this habit when the player has not said yes or no? */
export function coachedByDefault(name) {
  // "20min" and "5km": give the unit its own word first.
  const words = String(name ?? '').replace(/(\d)([a-z])/gi, '$1 $2');
  return !!goalOf(name) && GROWS.test(words) && !NOT_MORE.test(words);
}

// ---------------------------------------------------------------------------
// The next number
// ---------------------------------------------------------------------------

// Halves make sense here: 1 km goes to 1.5, not straight to 2.
const HALVES = /\b(km|kms|kilomet(er|re)s?|miles?|hours?|hrs?)\b/i;

/**
 * A round step up: at most about a third for small numbers and a quarter from 20 on.
 * 5 -> 6, 10 -> 12, 15 -> 20, 20 -> 25, 30 -> 35, 50 -> 60, 10000 -> 12000.
 */
export function nextAmount(amount, halves = false) {
  const most = amount < 20 ? amount / 3 : amount / 4;
  let step = halves && amount < 3 ? 0.5 : 1;
  for (let size = 1; size <= most; size *= 10) {
    for (const nice of [size, size * 2, size * 5]) if (nice <= most) step = Math.max(step, nice);
  }
  return (Math.floor(amount / step) + 1) * step;
}

/** The same name with another number, written the way the player wrote it. */
function withAmount(name, goal, amount) {
  let text = String(amount);
  if (goal.group) text = text.replace(/\B(?=(\d{3})+$)/g, goal.group);
  else if (goal.comma) text = text.replace('.', ',');
  return {text, name: name.slice(0, goal.index) + text + name.slice(goal.index + goal.text.length)};
}

/** What levelling up would do: {from, to, name, change ("20 → 25 push-ups")} as texts, or null when the name has no usable number. */
export function levelUpOf(title) {
  const name = String(title ?? ''), goal = goalOf(name);
  if (!goal) return null;
  const halves = HALVES.test(name.replace(/(\d)([a-z])/gi, '$1 $2'));
  const next = withAmount(name, goal, nextAmount(goal.amount, halves));
  return next.name.length > MAX_NAME ? null : {
    from: goal.text, to: next.text, name: next.name,
    change: name.slice(0, goal.index) + goal.text + ' → ' + next.text + name.slice(goal.index + goal.text.length)
  };
}

// ---------------------------------------------------------------------------
// One habit's progress
// ---------------------------------------------------------------------------

export function isCoached(data, task) {
  const chosen = data.coach?.[task.id]?.on;
  return !!goalOf(task.name) && (typeof chosen === 'boolean' ? chosen : coachedByDefault(task.name));
}

/** Times in a row at the current number; only days up to and including `until` count. */
export function timesInARow(data, task, byHabit, until = localDateKey(), today = localDateKey()) {
  const since = data.coach?.[task.id]?.since || '';
  const dates = [...(byHabit.get(String(task.id)) || [])].filter(day => day >= since && day <= until);
  return habitStats(new Set(dates), today, day => isDue(data, task, day)).chain;
}

/**
 * The suggestion for today, or null: {task, times, from, to, name, change}. One at a time.
 * Only days before today count, so it is there when the day starts and ticking
 * habits never makes it appear or vanish under the player's finger.
 */
export function levelUpOffer(data, completed, today = localDateKey()) {
  const {byHabit} = indexChecks(completed);
  for (const task of dueTasks(data, today)) {
    const next = isCoached(data, task) && levelUpOf(task.name);
    if (!next) continue;
    const times = timesInARow(data, task, byHabit, addDays(today, -1), today);
    if (times >= LEVEL_UP_AFTER) return {task, times, ...next};
  }
  return null;
}

// ---------------------------------------------------------------------------
// Changes (these write to `data`)
// ---------------------------------------------------------------------------

/** The first day at a new number: today, or tomorrow when today was already done. */
const firstDay = (completed, id, today) => (completed[taskKey(id, today)] ? addDays(today, 1) : today);

/**
 * Notice numbers that changed, whoever changed them: the coach, the edit form or another
 * device. The 7 times start again then. Called on every save and after loading the account.
 */
export function trackGoals(data, completed, today = localDateKey()) {
  const coach = {};
  for (const task of allTasks(data)) {
    const goal = goalOf(task.name), seen = data.coach?.[task.id];
    if (!goal) continue;
    const changed = !!seen?.amount && seen.amount !== goal.amount;
    coach[task.id] = {...seen, amount: goal.amount, since: changed ? firstDay(completed, task.id, today) : seen?.since || null};
  }
  data.coach = coach;
}

/** The player's own choice for one habit. The same as the default is not stored. */
export function setCoached(data, task, on) {
  const {on: _before, ...entry} = data.coach?.[task.id] || {};
  data.coach = {...data.coach, [task.id]: on === coachedByDefault(task.name) ? entry : {...entry, on}};
}

/** Not yet: count another 7 times at the same number. */
export function stayAtLevel(data, completed, task, today = localDateKey()) {
  data.coach = {...data.coach, [task.id]: {...data.coach?.[task.id], amount: goalOf(task.name)?.amount || null, since: firstDay(completed, task.id, today)}};
}

/** Saved data can be old or edited by hand: keep only what makes sense. */
export function cleanCoach(raw) {
  const clean = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return clean;
  for (const [id, entry] of Object.entries(raw)) {
    if (!entry || typeof entry !== 'object') continue;
    clean[id] = {
      amount: Number(entry.amount) > 0 ? Number(entry.amount) : null,
      since: /^\d{4}-\d{2}-\d{2}$/.test(entry.since) ? entry.since : null,
      ...(typeof entry.on === 'boolean' ? {on: entry.on} : {})
    };
  }
  return clean;
}
