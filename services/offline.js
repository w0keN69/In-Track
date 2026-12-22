// What still has to reach the cloud. Small notes kept on this device
// (localStorage), so nothing done offline is lost when the app comes back online.
//
//   linked   id of the account this device's data belongs to (set after the first
//            successful cloud load, cleared by signing out)
//   unsynced true while a habit / routine / reward / note change is not in the cloud yet
//   checks   {'2026-12-22_m1': true|false}  check-offs made without the cloud
//   focus    [{minutes, round, presetId}]   focus blocks finished without the cloud
//   achievements  [id]  achievements reached without the cloud
//
// The cloud decides XP and coins, so these are replayed through its own
// functions by services/cloudLink.js, never written as numbers.

const KEY = 'inTrackOffline';
const empty = () => ({linked: null, unsynced: false, checks: {}, focus: [], achievements: []});

let memory = null; // used as well when localStorage is not available

function read() {
  if (memory) return memory;
  memory = empty();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved && typeof saved === 'object') {
      memory = {
        linked: typeof saved.linked === 'string' ? saved.linked : null,
        unsynced: !!saved.unsynced,
        checks: saved.checks && typeof saved.checks === 'object' ? saved.checks : {},
        focus: Array.isArray(saved.focus) ? saved.focus : [],
        achievements: Array.isArray(saved.achievements) ? saved.achievements : []
      };
    }
  } catch { /* private mode or broken JSON: start empty */ }
  return memory;
}

function write() {
  try { localStorage.setItem(KEY, JSON.stringify(memory)); } catch { /* keeps working from memory */ }
}

/** A copy of the notes. */
export function offlineNotes() {
  return JSON.parse(JSON.stringify(read()));
}

export const linkedUser = () => read().linked;

/** This device's data now belongs to `userId`. Another account's leftovers are dropped. */
export function linkUser(userId) {
  const notes = read();
  if (notes.linked === userId) return;
  memory = {...empty(), linked: userId};
  write();
}

/** Signed out: this device is on its own again. */
export function unlinkUser() {
  memory = empty();
  write();
}

export function markUnsynced(value) {
  const notes = read();
  if (notes.unsynced === value) return;
  notes.unsynced = value;
  write();
}

/** Remember a check-off (or an uncheck) the cloud has not seen. The last state wins. */
export function noteCheck(key, done, achievements = []) {
  const notes = read();
  notes.checks[key] = !!done;
  notes.achievements = [...new Set([...notes.achievements, ...achievements])];
  write();
}

export function noteFocus(block) {
  read().focus.push(block);
  write();
}

/** One check-off reached the cloud. */
export function settleCheck(key) {
  delete read().checks[key];
  write();
}

/** The oldest focus block reached the cloud. */
export function settleFocus() {
  read().focus.shift();
  write();
}

export function settleAchievements() {
  read().achievements = [];
  write();
}

/** True when something is waiting for the cloud. */
export function hasOfflineWork() {
  const notes = read();
  return notes.unsynced || Object.keys(notes.checks).length > 0 || notes.focus.length > 0;
}
