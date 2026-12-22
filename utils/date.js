// Dates as local 'YYYY-MM-DD' keys, so a day is always the player's own day.

export function localDateKey(date = new Date()) {
  const y = date.getFullYear(), m = String(date.getMonth() + 1).padStart(2, '0'), d = String(date.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + d;
}

export function yesterdayKey() {
  return addDays(localDateKey(), -1);
}

/** The date key `days` after (or before, when negative) another one. Noon, so clock changes can't skip a day. */
export function addDays(key, days) {
  const [y, m, d] = key.split('-').map(Number);
  return localDateKey(new Date(y, m - 1, d + days, 12));
}

/** Day of the week of a date key: 1 = Monday … 7 = Sunday. */
export function weekdayOf(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12).getDay() || 7;
}

/** Monday of the week a date key is in. */
export function mondayOf(key) {
  return addDays(key, 1 - weekdayOf(key));
}

/** Whole days from one date key to another (negative when `to` is earlier). */
export function daysBetween(from, to) {
  const at = key => { const [y, m, d] = key.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((at(to) - at(from)) / 86400000);
}

export function formatDate(key) {
  return new Date(key + 'T00:00:00').toLocaleDateString(undefined, {year: 'numeric', month: 'short', day: 'numeric'});
}
