// What still has to reach the cloud. Small notes kept on this device
// (localStorage), so nothing done offline, or just before closing the app, is lost.
//
//   linked        id of the account this device's data belongs to (set after the
//                 first successful cloud load, kept when signing out)
//   signedOut     true after signing out on purpose
//   checks        {'2026-12-22_m1': true|false}  check-offs the cloud has not confirmed
//   focus         [{id, minutes, round, presetId, before}]  finished focus blocks the
//                 cloud has not confirmed; `before` is set once sending was tried
//   redeems       [{id, rewardId, before}]  rewards bought while signed out: the account
//                 still has to pay for them (`before` as with focus)
//   achievements  [id]  achievements reached without the cloud
//
// Changed habits, routines, rewards and notes are not listed here: they are found
// by comparing with the last sync (services/contentSync.js).
// The cloud decides XP and coins, so these notes are replayed through its own
// functions by services/cloudLink.js, never written as numbers.

const KEY = 'inTrackOffline';
const empty = () => ({linked: null, signedOut: false, checks: {}, focus: [], redeems: [], achievements: []});

let memory = null; // used as well when localStorage is not available

function read() {
  if (memory) return memory;
  memory = empty();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved && typeof saved === 'object') {
      memory = {
        linked: typeof saved.linked === 'string' ? saved.linked : null,
        signedOut: !!saved.signedOut,
        checks: saved.checks && typeof saved.checks === 'object' ? saved.checks : {},
        focus: Array.isArray(saved.focus) ? saved.focus.filter(b => b && typeof b === 'object') : [],
        redeems: Array.isArray(saved.redeems) ? saved.redeems.filter(r => r && typeof r === 'object') : [],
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
export const signedOutHere = () => read().signedOut;

/** This device's data now belongs to `userId`. What waited for another account is dropped. */
export function linkUser(userId) {
  const notes = read();
  memory = {...(notes.linked && notes.linked !== userId ? empty() : notes), linked: userId, signedOut: false};
  write();
}

/** Signed out on purpose. The notes stay, so signing in again carries on where this device was. */
export function noteSignOut() {
  read().signedOut = true;
  write();
}

/** Forget the account completely (after a reset: this device has nothing to do with it any more). */
export function unlinkUser() {
  memory = empty();
  write();
}

/** Remember a check-off (or an uncheck) the cloud has not confirmed. The last state wins. */
export function noteCheck(key, done, achievements = []) {
  const notes = read();
  notes.checks[key] = !!done;
  notes.achievements = [...new Set([...notes.achievements, ...achievements])];
  write();
}

/** One check-off reached the cloud. If the player tapped it again meanwhile, the newer state still has to go. */
export function settleCheck(key, done) {
  const {checks} = read();
  if (checks[key] !== done) return;
  delete checks[key];
  write();
}

export function noteFocus(block) {
  read().focus.push(block);
  write();
}

/** About to send a block: remember which focus session was the account's newest until now. */
export function noteFocusTry(id, before) {
  const block = read().focus.find(b => b.id === id);
  if (block) block.before = before;
  write();
}

export function noteRedeem(redeem) {
  read().redeems.push(redeem);
  write();
}

/** About to pay for a reward: remember which redemption was the account's newest until now. */
export function noteRedeemTry(id, before) {
  const redeem = read().redeems.find(r => r.id === id);
  if (redeem) redeem.before = before;
  write();
}

export function settleRedeem(id) {
  const notes = read();
  notes.redeems = notes.redeems.filter(r => r.id !== id);
  write();
}

/** Focus blocks and achievements up to now were moved to the account together with the XP they gave. */
export function settleMigrated(focusIds) {
  const notes = read();
  notes.focus = notes.focus.filter(b => !focusIds.includes(b.id));
  notes.achievements = [];
  write();
}

/** One focus block reached the cloud. */
export function settleFocus(id) {
  const notes = read();
  notes.focus = notes.focus.filter(b => b.id !== id);
  write();
}

export function settleAchievements() {
  read().achievements = [];
  write();
}

/** True when a check-off, focus block or bought reward is waiting for the cloud. */
export function hasOfflineWork() {
  const notes = read();
  return Object.keys(notes.checks).length > 0 || notes.focus.length > 0 || notes.redeems.length > 0;
}
