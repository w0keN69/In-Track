// Joins this device and the signed-in cloud account without losing either side.
//
//   connectCloud()        app start / sign-in / back online: send what is waiting, then load
//   toggleCloudTask()     one check-off through the cloud's own complete_task function
//   payAchievements()     claim newly reached achievements through unlock_achievement
//   mergeCloud() and friends  pure functions that combine the two sides (unit-tested)
//
// Rules:
//   - The cloud decides XP, coins, streak and today's check-offs.
//   - Past check-offs and full days are only ever added together, never dropped,
//     so training points and body stage can't go backwards.
//   - An empty account never overwrites a device that has progress.

import {ACHIEVEMENTS, achievementUnlocked, refreshDailyState} from './game.js';
import {completeCloudTask} from './cloudGame.js';
import {completeCloudFocus, unlockCloudAchievement} from './cloudRewards.js';
import {loadCloudState, loadPlayerState, syncLocalContent} from './cloudSync.js';
import {
  offlineNotes, linkedUser, linkUser, markUnsynced, settleCheck, settleFocus, settleAchievements, hasOfflineWork
} from './offline.js';
import {localDateKey} from '../utils/date.js';

// ---------------------------------------------------------------------------
// Merging (pure)
// ---------------------------------------------------------------------------

/** Past check-offs from both sides; today's come from the cloud alone, so an uncheck elsewhere counts. */
export function mergeCompleted(local, cloud, today = localDateKey()) {
  const past = Object.fromEntries(Object.entries(local || {}).filter(([key, done]) => done && !key.startsWith(today)));
  return {...past, ...cloud};
}

/** One entry per day. The cloud's version wins; days only this device knows are kept (never today's). */
export function mergeHistory(local, cloud, today = localDateKey()) {
  const days = new Map((local || []).filter(h => h.date !== today).map(h => [h.date, h]));
  for (const h of cloud || []) days.set(h.date, h);
  return [...days.values()].sort((a, b) => String(a.date).localeCompare(String(b.date)));
}

/**
 * The device's data with the cloud's laid over it. Fields the cloud does not
 * have (name, runner, focus log, reward timers) stay as they are here.
 * `unpaid` = achievements reached offline: the cloud still has to pay those.
 */
export function mergeCloud(local, cloud, {today = localDateKey(), unpaid = []} = {}) {
  const held = (local.data.achievementRewards || []).filter(id => !unpaid.includes(id));
  const data = {
    ...local.data, ...cloud.data,
    profile: local.data.profile,
    history: mergeHistory(local.data.history, cloud.data.history, today),
    bestStreak: Math.max(Number(local.data.bestStreak) || 0, Number(cloud.data.bestStreak) || 0),
    achievementRewards: [...new Set([...held, ...(cloud.data.achievementRewards || [])])],
    journey: {...local.data.journey}
  };
  refreshDailyState(data); // the cloud only notices a missed day at the next full day
  if (!data.journey.achievementsLinked) {
    // Earlier versions never recorded what the cloud had paid. Treat everything
    // already reached as claimed, so nothing is paid twice; new ones are paid.
    for (const a of ACHIEVEMENTS) {
      if (achievementUnlocked(data, a.id) && !data.achievementRewards.includes(a.id)) data.achievementRewards.push(a.id);
    }
    data.journey.achievementsLinked = true;
  }
  return {data, completed: mergeCompleted(local.completed, cloud.completed, today)};
}

/**
 * True when loading this account would wipe real progress: the device has XP or
 * check-offs and the account has none. The player should migrate first.
 */
export function accountIsBehind(local, cloud) {
  const here = Number(local.data.xp) > 0 || Object.values(local.completed || {}).some(Boolean);
  const there = Number(cloud.data.xp) > 0 || Object.keys(cloud.completed || {}).length > 0;
  return here && !there;
}

// ---------------------------------------------------------------------------
// Connecting
// ---------------------------------------------------------------------------

const GONE = /not found|not linked/i;

/** Send check-offs and focus blocks made offline. Returns true when anything was sent. */
async function replayOffline(cloud) {
  const notes = offlineNotes();
  let sent = false;
  for (const key of Object.keys(notes.checks).sort()) {
    const date = key.slice(0, 10), id = key.slice(11), wanted = notes.checks[key];
    // The server counts streaks forwards only: a day before its last full day can't be added any more.
    const tooOld = cloud.data.lastComplete && date < cloud.data.lastComplete;
    if (!!cloud.completed[key] !== wanted && !tooOld) {
      try {
        await completeCloudTask(id, date);
        sent = true;
      } catch (error) {
        if (!GONE.test(String(error?.message))) throw error; // the habit was deleted: nothing left to send
      }
    }
    settleCheck(key);
  }
  for (const block of notes.focus) {
    await completeCloudFocus(block.presetId || null, block.minutes, block.round || 1);
    settleFocus();
    sent = true;
  }
  return sent;
}

/** Push habit, routine, reward and note changes. A failure leaves them marked as waiting. */
export async function pushContent(session, getState) {
  markUnsynced(false); // first, so an edit made during the push marks it again
  try {
    await syncLocalContent(session, getState().data);
  } catch (error) {
    markUnsynced(true);
    throw error;
  }
}

/**
 * Bring this device and the account together.
 * `getState` returns the live {data, completed}: things may change while we wait.
 * Returns {ready: true, data, completed}, or {ready: false} when the account is
 * empty but this device has progress (nothing is changed on either side).
 */
export async function connectCloud(session, getState) {
  const userId = session.user.id;
  const known = linkedUser() === userId;
  if (known && offlineNotes().unsynced) await pushContent(session, getState);

  let cloud = await loadCloudState(session);
  if (!known) {
    if (accountIsBehind(getState(), cloud)) return {ready: false};
    linkUser(userId);
    if (!Object.keys(cloud.data.routines).length) {
      // Brand-new account and a device with no progress yet: start it off with this device's habits.
      await pushContent(session, getState);
      cloud = await loadCloudState(session);
    }
  }

  // Send what was done offline, and anything that happened while loading.
  const unpaid = offlineNotes().achievements;
  for (let round = 0; round < 4; round++) {
    const sent = await replayOffline(cloud);
    if (offlineNotes().unsynced) await pushContent(session, getState);
    else if (!sent) break;
    cloud = await loadCloudState(session);
    if (!hasOfflineWork()) break;
  }

  // No waiting between reading the live state and returning the merged one.
  const merged = mergeCloud(getState(), cloud, {unpaid});
  settleAchievements();
  return {ready: true, ...merged};
}

// ---------------------------------------------------------------------------
// Signed-in check-offs
// ---------------------------------------------------------------------------

/**
 * Set one habit to `wanted` for `date` in the cloud, then read back the player.
 * complete_task flips the state, so if another device had already done it the
 * flip went the wrong way and is flipped back.
 * Returns {result, player} (player: see loadPlayerState).
 */
export async function toggleCloudTask(session, task, date, wanted) {
  const id = task.cloudId || task.id;
  let result = await completeCloudTask(id, date);
  if (!!result.completed !== wanted) result = await completeCloudTask(id, date);
  if (result.task_id) task.cloudId = result.task_id;
  return {result, player: await loadPlayerState(session)};
}

/** Lay a loadPlayerState() answer over the live state: numbers, recent days and today's checks only. */
export function applyPlayer(state, player, today = localDateKey()) {
  const data = {
    ...state.data, ...player.data,
    history: mergeHistory(state.data.history, player.data.history, today),
    bestStreak: Math.max(Number(state.data.bestStreak) || 0, player.data.bestStreak)
  };
  refreshDailyState(data);
  const completed = {...state.completed};
  const checked = new Set(player.checkedToday);
  for (const task of Object.values(data.routines).flat()) {
    if (!task.cloudId) continue; // not in the cloud yet: keep what this device says
    const key = today + '_' + task.id;
    if (checked.has(task.cloudId)) completed[key] = true;
    else delete completed[key];
  }
  return {data, completed};
}

/**
 * Claim achievements that were just reached. The server checks each one and
 * decides the amount. Changes `data`; returns [{id, xp, coins}] for those paid.
 */
export async function payAchievements(data) {
  const paid = [];
  for (const a of ACHIEVEMENTS) {
    if (data.achievementRewards.includes(a.id) || !achievementUnlocked(data, a.id)) continue;
    try {
      const result = await unlockCloudAchievement(a.id);
      data.achievementRewards.push(a.id);
      const xp = Number(result?.xp_gain) || 0, coins = Number(result?.coin_gain) || 0;
      data.xp += xp;
      data.coins += coins;
      if (result?.unlocked) paid.push({id: a.id, xp, coins});
    } catch (error) {
      // The server has no such achievement: keep the badge, there is no reward for it.
      if (/achievement not found/i.test(String(error?.message))) data.achievementRewards.push(a.id);
      // Anything else (not reached yet by the server's rules, no connection): try again next time.
    }
  }
  return paid;
}
