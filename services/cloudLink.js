// Joins this device and the signed-in cloud account without losing either side.
//
//   connectCloud()        app start / sign-in / back online: send what is waiting, then load
//   sendFocusBlocks()     finished focus blocks, each paid once
//   sendRedeems()         rewards bought while signed out, paid by the account
//   toggleCloudTask()     one check-off through the cloud's own complete_task function
//   payAchievements()     claim newly reached achievements through unlock_achievement
//   mergeCloud() and friends  pure functions that combine the two sides (unit-tested)
//
// Habits, routines, rewards and notes are combined by services/contentSync.js.
//
// Rules:
//   - The cloud decides XP, coins, streak and today's check-offs.
//   - Past check-offs and full days are only ever added together, never dropped,
//     so training points and body stage can't go backwards.
//   - An empty account never overwrites a device that has progress.

import {ACHIEVEMENTS, achievementUnlocked, isFullDay, refreshDailyState} from './game.js';
import {dueTasks} from './schedule.js';
import {cleanOwned} from './gear.js';
import {normalizeRunner} from './runner.js';
import {completeCloudTask, sendHabitQuest, sendQuests} from './cloudGame.js';
import {ensureQuests, hasNewQuests, mergeQuests, questNews, questTask} from './quests.js';
import {
  completeCloudFocus, latestFocusSession, latestRedemptionId, payCloudReward, unlockCloudAchievement
} from './cloudRewards.js';
import {loadCloudState, loadPlayerState} from './cloudSync.js';
import {contentChanged, syncContent} from './contentSync.js';
import {syncRunner} from './runnerSync.js';
import {
  offlineNotes, linkedUser, linkUser, noteCheck, noteFocusTry, noteRedeemTry, settleCheck, settleFocus,
  settleRedeem, settleAchievements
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

/** Only a medal hangs on this number, so the higher one is kept (as with the best streak). */
const mostComebacks = (a, b) => Math.max(Number(a.comebacks) || 0, Number(b.comebacks) || 0);

/**
 * The device's progress with the cloud's laid over it. Everything else (habits,
 * notes, name, runner, focus log, reward timers) stays as it is here.
 * `unpaid` = achievements reached offline: the cloud still has to pay those.
 */
export function mergeCloud(local, cloud, {today = localDateKey(), unpaid = []} = {}) {
  const held = (local.data.achievementRewards || []).filter(id => !unpaid.includes(id));
  const data = {
    ...local.data, ...cloud.data,
    profile: local.data.profile,
    history: mergeHistory(local.data.history, cloud.data.history, today),
    bestStreak: Math.max(Number(local.data.bestStreak) || 0, Number(cloud.data.bestStreak) || 0),
    comebacks: mostComebacks(local.data, cloud.data),
    quests: mergeQuests(local.data.quests, cloud.data.quests),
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

/** Gear bought on another device is owned here too. Nothing owned here is ever taken away. */
export function addOwnedGear(data, ids = []) {
  data.runner = normalizeRunner(data.runner);
  data.runner.owned = cleanOwned([...data.runner.owned, ...ids]);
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

/** Send check-offs made offline (`only`: a filter on date and habit id). Returns true when anything was sent. */
async function replayChecks(cloud, only = () => true) {
  const {checks} = offlineNotes();
  let sent = false;
  for (const key of Object.keys(checks).sort()) {
    const date = key.slice(0, 10), id = key.slice(11), wanted = checks[key];
    if (!only(date, id)) continue;
    // The server counts streaks forwards only: a day before its last full day can't be added any more.
    const tooOld = cloud.data.lastComplete && date < cloud.data.lastComplete;
    if (!!cloud.completed[key] !== wanted && !tooOld) {
      try {
        await completeCloudTask(id, date);
        if (wanted) cloud.completed[key] = true;
        else delete cloud.completed[key];
        sent = true;
      } catch (error) {
        if (!GONE.test(String(error?.message))) throw error; // the habit was deleted: nothing left to send
      }
    }
    settleCheck(key, wanted);
  }
  return sent;
}

/**
 * Send every finished focus block, oldest first. Returns a Map: block id -> the
 * server's reply (null when the block turned out to be saved already, or was refused).
 *
 * The answer can get lost after the server saved a block. So before sending, the
 * account's newest focus session is remembered; if there is a newer one at the
 * next try, the block had arrived and is not sent (and paid) again.
 * `rules` = the account's rules: with the new quests it is also told the player's own date.
 */
export async function sendFocusBlocks(rules = 0) {
  const replies = new Map();
  for (const block of offlineNotes().focus) {
    const newest = await latestFocusSession();
    let reply = null;
    if (block.before === undefined || block.before === newest) {
      noteFocusTry(block.id, newest);
      try {
        reply = await payFocus(block, rules >= 3 ? block.date || localDateKey() : null);
      } catch (error) {
        // The server will never accept this block (its length, for example). Anything else is tried again later.
        if (!/^invalid /i.test(String(error?.message))) throw error;
      }
    }
    settleFocus(block.id);
    replies.set(block.id, reply);
  }
  return replies;
}

async function payFocus({presetId, minutes, round}, date) {
  try {
    return await completeCloudFocus(presetId || null, minutes, round || 1, date);
  } catch (error) {
    if (!presetId || !/preset not found/i.test(String(error?.message))) throw error;
    return completeCloudFocus(null, minutes, round || 1, date); // the preset was deleted, the work still counts
  }
}

/**
 * Rewards bought while signed out were paid with this device's copy of the coins, so the
 * account pays for them now. Sent once each, with the same guard as focus blocks. When the
 * account says no (too few coins, or the reward is gone), it is left at that: the reward was
 * already enjoyed. Returns true when something was sent.
 */
async function sendRedeems() {
  const {redeems} = offlineNotes();
  for (const redeem of redeems) {
    const newest = await latestRedemptionId();
    if (redeem.before === undefined || redeem.before === newest) {
      noteRedeemTry(redeem.id, newest);
      try {
        await payCloudReward(redeem.rewardId);
      } catch (error) {
        if (!/not enough coins|not found|still syncing/i.test(String(error?.message))) throw error;
      }
    }
    settleRedeem(redeem.id);
  }
  return redeems.length > 0;
}

/**
 * Bring this device and the account together. `store` is the app's store: it is
 * read and changed while this runs, because the player can carry on meanwhile.
 * Returns {ready: true}, or {ready: false} when the account is empty but this
 * device has progress (then nothing is changed on either side).
 */
export async function connectCloud(session, store) {
  const userId = session.user.id;
  let cloud = await loadCloudState(session);

  if (linkedUser() !== userId) {
    const {data, completed} = store.get();
    if (accountIsBehind({data, completed}, cloud)) return {ready: false};
    linkUser(userId);
    // This account has not heard of the quests picked here.
    const {quests} = store.get().data;
    for (const part of [quests.day, quests.week, quests.habit]) if (part) part.sent = false;
    // First meeting: what was ticked here today counts for the account too.
    const today = localDateKey(), noted = offlineNotes().checks;
    for (const key of Object.keys(completed)) {
      if (key.startsWith(today) && completed[key] && !(key in noted)) noteCheck(key, true);
    }
  }

  // From here on the account's own rules count, also for which days a habit is planned.
  store.get().data.rules = cloud.data.rules;

  // Content first: a check-off needs its habit to exist. Only days finished offline go
  // before new habits, or the account would see "7 of 8 done" and end the streak.
  let sentEarly = false;
  const wasFull = new Set(store.get().data.history.filter(isFullDay).map(h => h.date));
  const inCloud = new Set(cloud.content.tasks.map(t => t.id));
  await syncContent(session, store, {
    cloud: cloud.content,
    beforeNewHabits: async () => {
      sentEarly = await replayChecks(cloud, (date, id) => wasFull.has(date) && inCloud.has(id));
    }
  });
  if (sentEarly) cloud = await loadCloudState(session);

  // Send what was done offline, and anything that happens while loading.
  for (let round = 0; round < 4; round++) {
    const checksSent = await replayChecks(cloud);
    const focusSent = (await sendFocusBlocks(cloud.data.rules)).size > 0;
    const redeemsSent = await sendRedeems(); // after the coins those earned
    if (!checksSent && !focusSent && !redeemsSent) break;
    if (contentChanged(store.get().data, userId)) await syncContent(session, store);
    cloud = await loadCloudState(session);
  }

  // From here on nothing waits, so nothing can change in between.
  const notes = offlineNotes(), live = store.get();
  const merged = mergeCloud(live, cloud, {unpaid: notes.achievements});
  for (const [key, done] of Object.entries(notes.checks)) { // tapped a moment ago, still to be sent
    if (done) merged.completed[key] = true;
    else delete merged.completed[key];
  }
  Object.assign(live.data, merged.data);
  addOwnedGear(live.data, cloud.gear);
  store.set({data: live.data, completed: merged.completed});
  settleAchievements();
  await pushQuests(session, store);
  await closeDay(session, store);
  await claimReached(store);
  // After the gear, because only bought gear can be worn. Looks only: a problem here must not hold up progress.
  await syncRunner(session, store).catch(error => console.warn('Runner not synced', error));
  return {ready: true};
}

/**
 * Tell the account about quests picked on this device: today's, the week's rival, and days it
 * missed. It pays whatever they have reached already. Does nothing when it knows them all. A
 * refusal is only logged: quests must never hold up habits. No connection is passed on.
 */
export async function pushQuests(session, store) {
  const today = localDateKey(), {data, completed} = store.get();
  if (!hasNewQuests(data)) return;
  ensureQuests(data, completed, today);
  const news = questNews(data, today), {habit} = data.quests;
  const newHabit = habit && !habit.sent ? questTask(data, habit.task)?.cloudId : null;
  if (!news.length && !newHabit) return;
  try {
    for (const day of news) await sendQuests(day);
    if (newHabit) await sendHabitQuest(newHabit, habit.starts);
  } catch (error) {
    if (!error?.code) throw error; // the database always sends a code along; a lost connection has none
    console.error('Quests not accepted', error);
    return;
  }
  const player = await loadPlayerState(session, today), live = store.get();
  Object.assign(live.data.quests, {waiting: [], moved: false});
  Object.assign(live.data, applyPlayer(live, player, today).data);
  store.set({data: live.data});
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
  settleCheck(date + '_' + task.id, wanted);
  return {result, player: await loadPlayerState(session, date)};
}

/**
 * Lay a loadPlayerState() answer over the live state: numbers, recent days and the
 * check-offs of `day` only (yesterday's, when the reply came in after midnight).
 */
export function applyPlayer(state, player, day = localDateKey()) {
  const data = {
    ...state.data, ...player.data,
    history: mergeHistory(state.data.history, player.data.history),
    bestStreak: Math.max(Number(state.data.bestStreak) || 0, player.data.bestStreak),
    quests: mergeQuests(state.data.quests, player.data.quests),
    comebacks: mostComebacks(state.data, player.data)
  };
  refreshDailyState(data);
  const completed = {...state.completed};
  const checked = new Set(player.checked);
  for (const task of Object.values(data.routines).flat()) {
    if (!task.cloudId) continue; // not in the cloud yet: keep what this device says
    const key = day + '_' + task.id;
    if (checked.has(task.cloudId)) completed[key] = true;
    else delete completed[key];
  }
  return {data, completed};
}

/**
 * Deleting the last open habit (or planning it for other days) finishes the day too, but the account only looks at
 * that when a habit is checked. So when every habit left is done there and the day is
 * still open, one of them is taken off and put back: its reward stays the same, and
 * the account pays the daily bonus and moves the streak on by its own rules.
 */
export async function closeDay(session, store) {
  const today = localDateKey();
  const isDone = done => {
    const tasks = dueTasks(store.get().data, today);
    return tasks.length > 0 && tasks.every(done);
  };
  if (!isDone(t => store.get().completed[today + '_' + t.id])) return;
  let player = await loadPlayerState(session, today);
  const checked = new Set(player.checked);
  if (player.data.lastDailyBonusDate !== today && isDone(t => checked.has(t.cloudId))) {
    const task = dueTasks(store.get().data, today)[0], key = today + '_' + task.id;
    noteCheck(key, true); // if the connection drops halfway, the check-off is put back later
    await completeCloudTask(task.cloudId, today);
    await completeCloudTask(task.cloudId, today);
    settleCheck(key, true);
    player = await loadPlayerState(session, today);
  }
  const live = store.get();
  Object.assign(live.data, applyPlayer(live, player, today).data);
  store.set({data: live.data});
}

/** After connecting: claim what the replayed check-offs reached. The live data can change meanwhile, so only add to it. */
async function claimReached(store) {
  const copy = {...store.get().data};
  const held = copy.achievementRewards;
  copy.achievementRewards = [...held];
  const paid = await payAchievements(copy);
  const {data} = store.get();
  data.achievementRewards = [...new Set([...data.achievementRewards, ...copy.achievementRewards.filter(id => !held.includes(id))])];
  for (const {xp, coins} of paid) {
    data.xp += xp;
    data.coins += coins;
  }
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
