// Which habits are planned for which day. Pure functions, no DOM.
//
// A habit's `days` holds the weekdays it is planned for: 1 = Monday … 7 = Sunday.
// Without `days` it is planned every day, so older data keeps working unchanged.
//
// `data.rules` says which game rules count:
//   3  the current rules: as 2, with the quests of services/quests.js
//   2  planned weekdays, rest days, comeback bonus, one daily and one weekly quest: signed in to an
//      account whose database is waiting for supabase/2026-12-23_better_quests.sql
//   1  signed in to an account whose database does not have them yet (the SQL file
//      supabase/2026-12-22_rest_days_and_quests.sql has not been run): everything
//      works as before, with every habit planned every day
// Signed out it is always 3. Signed in, the account's own answer decides.

import {addDays, mondayOf, weekdayOf} from '../utils/date.js';

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const hasNewRules = data => data.rules !== 1;

/** A tidy list of weekdays (1..7, in order), or null for "every day" (none, all seven, or nonsense). */
export function cleanDays(days) {
  if (!Array.isArray(days)) return null;
  const list = [1, 2, 3, 4, 5, 6, 7].filter(day => days.some(d => Number(d) === day));
  return list.length && list.length < 7 ? list : null;
}

/** Is this habit planned on this date? */
export function isDue(data, task, date) {
  const days = hasNewRules(data) ? cleanDays(task.days) : null;
  return !days || days.includes(weekdayOf(date));
}

/** The habits planned on a date. These make up a full day. */
export function dueTasks(data, date) {
  return Object.values(data.routines || {}).flat().filter(task => isDue(data, task, date));
}

/** How many days of the week that `date` is in have a habit planned. */
export function plannedDays(data, date) {
  const monday = mondayOf(date);
  return [0, 1, 2, 3, 4, 5, 6].filter(i => dueTasks(data, addDays(monday, i)).length).length;
}

/** "Weekdays", "Weekends" or "Mon, Wed, Fri"; '' for every day. */
export function daysLabel(days) {
  const list = cleanDays(days);
  if (!list) return '';
  const key = list.join('');
  if (key === '12345') return 'Weekdays';
  if (key === '67') return 'Weekends';
  return list.map(day => DAY_NAMES[day - 1]).join(', ');
}
