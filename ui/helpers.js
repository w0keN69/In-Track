// Small pure helpers shared by the UI. No DOM access: safe to import under Node.

const ESC_MAP = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'};

/** Escape a user/cloud string for safe insertion into HTML text or attributes. */
export function esc(s) {
  return String(s).replace(/[&<>"']/g, ch => ESC_MAP[ch]);
}

// Browsers word a "could not reach the server at all" error differently:
// Chrome "Failed to fetch", Safari "Load failed", Firefox "NetworkError when
// attempting to fetch resource". Supabase passes these through unchanged.
// A request that took too long is stopped by services/auth.js ("timed out").
const NETWORK_ERROR = /failed to fetch|load failed|networkerror|network request failed|timed out|aborted/i;

export const OFFLINE_MESSAGE = "You're offline. Connect to the internet and try again.";
export const CLOUD_ASLEEP_MESSAGE =
  'Cloud is asleep. Supabase pauses free projects after about a week without use. ' +
  'Switch it back on in your Supabase dashboard, wait a few minutes, then try again.';

/** True when the server could not be reached at all (offline, or a paused Supabase project). */
export const isNetworkError = error => NETWORK_ERROR.test(String(error?.message || '')) || /dynamically imported module|importing a module/i.test(String(error?.message || ''));

/**
 * Turn a cloud error into a message a person can act on.
 * - Not able to reach the server and the device is offline -> OFFLINE_MESSAGE.
 * - Not able to reach the server but the device is online -> CLOUD_ASLEEP_MESSAGE
 *   (the usual cause is a paused Supabase project, whose address stops existing).
 * - Any other error keeps its own message (e.g. "Invalid login credentials").
 * `online` is passed in (navigator.onLine) so this stays testable under Node.
 */
export function cloudErrorMessage(error, fallback, online = true) {
  const message = String(error?.message || '');
  if (NETWORK_ERROR.test(message)) return online ? CLOUD_ASLEEP_MESSAGE : OFFLINE_MESSAGE;
  return message || fallback;
}

/** ISO timestamp -> "15 Dec 2026 · 09:30" (locale based). Empty string if missing/invalid. */
export function formatDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const date = d.toLocaleDateString(undefined, {day: 'numeric', month: 'short', year: 'numeric'});
  const time = d.toLocaleTimeString(undefined, {hour: '2-digit', minute: '2-digit'});
  return date + ' · ' + time;
}

/** Milliseconds -> "mm:ss", or "hh:mm:ss" when an hour or more remains. Never negative. */
export function formatRemaining(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = n => String(n).padStart(2, '0');
  return h ? pad(h) + ':' + pad(m) + ':' + pad(s) : pad(m) + ':' + pad(s);
}

/** ISO-8601 week number (1-53) of a date, using local time. */
export function isoWeek(date) {
  // Work on a UTC date built from the local Y/M/D so DST cannot shift the day.
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day); // Thursday of this ISO week decides the year
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  return Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
}

/** ISO-8601 week-numbering year of a date (differs from the calendar year near 1 Jan), using local time. */
export function isoWeekYear(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day); // the Thursday of this ISO week lies in the ISO year
  return d.getUTCFullYear();
}

/** Count and noun with the right ending: plural(1, 'day') -> "1 day", plural(3, 'day') -> "3 days". */
export function plural(count, singular, pluralForm = singular + 's') {
  const n = Number(count) || 0;
  return n + ' ' + (n === 1 ? singular : pluralForm);
}

/** A number that has to fit a small label: 9999 as it is, then 12.3k, 250k, 1M. Rounds down, never up. */
export function shortNumber(value) {
  const n = Number(value) || 0;
  if (n < 10000) return String(n);
  const [size, unit] = n < 1e6 ? [1e3, 'k'] : [1e6, 'M'];
  const part = n / size;
  return (part < 100 ? Math.floor(part * 10) / 10 : Math.floor(part)) + unit;
}

/**
 * Value of the "All" routine chip on Today. Empty, because a routine name can
 * never be empty, so it cannot clash with a routine (even one called "All").
 */
export const ALL_FILTER = '';

/**
 * Why a new routine name can't be used, or '' when it is fine.
 * "All" (any case) would look like the All filter chip; "__proto__" would
 * break the routines object.
 */
export function routineNameProblem(name, existingNames = []) {
  const clean = String(name || '').trim();
  if (!clean || clean === '__proto__') return 'Enter a routine name';
  if (clean.toLowerCase() === 'all') return '"All" is taken by the filter. Pick another name';
  if (existingNames.some(n => n.toLowerCase() === clean.toLowerCase())) return 'Routine already exists';
  return '';
}

let lastIdTime = 0;

/**
 * New local id like "t_1734591234567". Same shape as before, but two ids made
 * in the same millisecond (a fast double tap) still come out different.
 */
export function newId(prefix, now = Date.now()) {
  lastIdTime = Math.max(now, lastIdTime + 1);
  return prefix + '_' + lastIdTime;
}
