// Small pure helpers shared by the UI. No DOM access: safe to import under Node.

const ESC_MAP = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'};

/** Escape a user/cloud string for safe insertion into HTML text or attributes. */
export function esc(s) {
  return String(s).replace(/[&<>"']/g, ch => ESC_MAP[ch]);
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
