// Keeps the runner the same on every device of a signed-in player: its look, the
// gear it wears, its training and its best race. Stored in user_settings.runner
// (supabase/2026-12-23_runner_sync.sql). Purchases come from cloudGear.js.
// Permanent rank rewards use separate, additive flags in the same JSON.
//
// Each part (PARTS) is compared with the last sync (data.runnerBase), like habits in
// services/contentSync.js: changed here goes to the account, otherwise the account's
// version is taken over. The best race is simply the longest one.
//
// The list of recent races stays on each device. No XP or coins pass through here.
//
//   runnerChanged(data, userId)   is there anything to send?
//   syncRunner(session, store)    bring both sides together
//   mergeRunner(...)              the comparison itself, pure and unit-tested

import {getClient} from './auth.js';
import {textHash} from '../utils/hash.js';
import {buildCost, normalizeRunner, grantRankGear} from './runner.js';
import {RANK_REWARDS} from './gear.js';

/** The parts that are compared one by one, and where each lives in data.runner. */
const PARTS = {
  avatar: {read: r => r.avatar, write: (r, v) => { r.avatar = v; }},
  outfit: {read: r => ({look: r.look, worn: r.worn}), write: (r, v) => { r.look = v.look; r.worn = v.worn; }},
  training: {
    read: r => ({build: r.build, lastRespec: r.lastRespec}),
    write: (r, v) => { r.build = v.build; r.lastRespec = v.lastRespec; }
  }
};
const KEYS = Object.keys(PARTS);

/** JSON with sorted keys: the database does not keep the order in which they were written. */
function stable(value) {
  if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
  if (!value || typeof value !== 'object') return JSON.stringify(value ?? null);
  return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + stable(value[key])).join(',') + '}';
}
const print = value => textHash(stable(value));
const distance = race => Number(race?.distance) || 0;

/** What was in step with this account last time, or null when that is not known. */
const baseFor = (data, userId) => data.runnerBase && data.runnerBase.user === userId ? data.runnerBase : null;

/**
 * Combine this device's runner with the account's (`cloud`, null when nothing was saved yet).
 * Returns {runner, saved, base, pushed}: the runner to show, what the account should
 * hold, the fingerprints to remember, and which parts still have to be sent.
 */
export function mergeRunner(base, mine, cloud) {
  const own = normalizeRunner(mine), runner = normalizeRunner(mine);
  const saved = {...cloud}, prints = {}, pushed = [];

  // Union the free unlock before validating an outfit from another device.
  // Never import a purchase list from the editable settings column.
  for (const {flag, has, grant} of RANK_REWARDS) {
    if (cloud?.[flag] !== true && !has(own)) continue;
    grant(runner);
    saved[flag] = prints[flag] = true;
    if (cloud?.[flag] !== true) pushed.push(flag);
  }

  for (const key of KEYS) {
    const {read, write} = PARTS[key];
    const here = read(own), there = cloud?.[key];
    if (there && !keepsOwn(key, here, there, base)) write(runner, there);
    else if (here) {
      saved[key] = here;
      if (print(here) !== print(there)) pushed.push(key);
    }
  }
  if (distance(cloud?.best) > distance(own.best)) runner.best = cloud.best;
  else if (distance(own.best) > distance(cloud?.best)) {
    saved.best = own.best;
    pushed.push('best');
  }

  // Repaired first: gear this device does not know as bought (yet) is left off, and that must
  // not look like a change made by the player.
  const clean = normalizeRunner(runner);
  for (const key of KEYS) prints[key] = print(PARTS[key].read(clean));
  return {runner: clean, saved, base: {...prints, best: distance(clean.best)}, pushed};
}

/** Does this device's version of a part win over the account's? */
function keepsOwn(key, here, there, base) {
  if (!here) return false;                         // no character made here: never erases one
  if (base) return base[key] !== print(here);      // changed here since the last sync
  // The two never met: the account's look, and the training that is furthest along.
  return key === 'training' && buildCost(here.build) > buildCost(normalizeRunner(there).build);
}

// False once the account's database turned out not to have the column yet: then the
// runner stays on this device, as it always did.
let supported = true;
const NO_COLUMN = new Set(['42703', 'PGRST204']);

export function runnerChanged(data, userId) {
  if (!supported) return false;
  const base = baseFor(data, userId);
  if (!base) return true;
  const runner = normalizeRunner(data.runner);
  return RANK_REWARDS.some(({flag, has}) => has(runner) && !base[flag])
    || distance(runner.best) > (Number(base.best) || 0)
    || KEYS.some(key => base[key] !== print(PARTS[key].read(runner)));
}

/**
 * Read the account's runner, combine, and send what is new here. The caller saves the data.
 * Returns true when something from another device came in (the screen is out of date).
 * (`connect` is only passed by the tests.)
 */
export async function syncRunner(session, store, connect = getClient) {
  const userId = session.user.id, client = await connect();
  if (!client) throw new Error('Cloud is not configured.');
  const {data: row, error} = await client.from('user_settings').select('runner').eq('user_id', userId).maybeSingle();
  if (error && NO_COLUMN.has(error.code)) {
    supported = false;
    return false;
  }
  if (error) throw error;
  if (!row) return false;
  supported = true;

  // Nothing waits between reading the live data and changing it.
  const {data} = store.get(), before = stable(normalizeRunner(data.runner));
  grantRankGear(data);
  const {runner, saved, base, pushed} = mergeRunner(baseFor(data, userId), data.runner, row.runner);
  data.runner = runner;
  // Parts still to be sent have no fingerprint until the account has them, so a failure is retried.
  data.runnerBase = {user: userId, ...base, ...Object.fromEntries(pushed.map(key => [key, null]))};
  store.set({data});

  if (pushed.length) {
    const {error: failed} = await client.from('user_settings').update({runner: saved}).eq('user_id', userId);
    if (failed) throw failed;
    const live = store.get().data;
    if (live.runnerBase?.user === userId) for (const key of pushed) live.runnerBase[key] = base[key];
  }
  return stable(runner) !== before;
}
