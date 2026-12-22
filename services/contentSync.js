// Keeps habits, routines, rewards, focus presets and notes the same on this
// device and in the account, also when both sides changed since the last time.
//
// It works like a careful three-way comparison:
//   base   what both sides looked like after the last sync (data.cloudBase: a short
//          fingerprint per item, saved together with the data itself)
//   mine   this device now
//   cloud  the account now
// An item that differs from the base was changed on that side. So an edit made
// here is sent, an edit made on another device is taken over, and an item missing
// on one side was either deleted there or simply added on the other.
// When in doubt an item is kept: an edit beats a delete, and without a base
// nothing is ever treated as deleted.
//
//   contentChanged(data, userId)   is there anything to send?
//   syncContent(session, store)    bring both sides together
//   the rest are pure functions, unit-tested in tests/contentSync.test.js

import {defaultData} from '../data/defaults.js';
import {textHash} from '../utils/hash.js';
import {loadCloudContent, pushCloudContent} from './cloudSync.js';
import {cleanDays, hasNewRules} from './schedule.js';

/** The kinds of items that have an id. Routines are matched by name instead. */
export const KINDS = ['tasks', 'rewards', 'focusPresets', 'notes'];

// ---------------------------------------------------------------------------
// One shape for both sides
// ---------------------------------------------------------------------------

// Longest texts the database accepts. One longer name would block all syncing.
const clip = (value, max, fallback = 'Untitled') => (String(value ?? '').trim() || fallback).slice(0, max);
const number = (value, min, max, fallback) => Math.min(max, Math.max(min, Math.round(Number(value)) || fallback));
const oneOf = (value, options, fallback) => options.includes(value) ? value : fallback;
const itemId = (item, prefix, index) => String(item.id ?? prefix + index);

/**
 * {routines: [names], tasks, rewards, focusPresets, notes: [items]}: a flat copy of
 * the content in the app's data, with every value in the form the database accepts.
 * The planned weekdays of a habit are kept aside as `ownDays` while the account's
 * database can't store them: they stay on this device and don't count as a change.
 */
export function flatContent(data) {
  const routines = [], tasks = [], daysField = hasNewRules(data) ? 'days' : 'ownDays';
  for (const [name, list] of Object.entries(data.routines || {})) {
    const routine = clip(name, 80);
    if (!routines.includes(routine)) routines.push(routine);
    (list || []).forEach(({days: planned, ...t}, i) => {
      const days = cleanDays(planned);
      tasks.push({
        ...t, id: itemId(t, 't_' + routines.length + '_', i), routine, name: clip(t.name, 160),
        priority: oneOf(t.priority, ['high', 'medium', 'low'], 'medium'),
        difficulty: oneOf(t.difficulty, ['easy', 'medium', 'hard'], 'easy'),
        ...(days ? {[daysField]: days} : {})
      });
    });
  }
  return {
    routines, tasks,
    rewards: (data.rewards || []).map((r, i) => ({
      ...r, id: itemId(r, 'r_', i), name: clip(r.name, 120), cost: number(r.cost, 1, 1e9, 1),
      timeLimit: Number(r.timeLimit) > 0 ? number(r.timeLimit, 1, 1e6, 1) : null
    })),
    focusPresets: (data.focusPresets || []).map((p, i) => ({
      ...p, id: itemId(p, 'fp_', i), name: clip(p.name, 80), work: number(p.work, 1, 180, 25),
      break: number(p.break, 0, 60, 0), rounds: number(p.rounds, 1, 20, 1)
    })),
    notes: (data.notes || []).map((n, i) => ({
      ...n, id: itemId(n, 'n_', i), title: String(n.title ?? '').slice(0, 120), body: String(n.body ?? ''), pinned: !!n.pinned
    }))
  };
}

/** Back into the app's own shape (habits grouped by routine). */
export function contentData(content) {
  const routines = Object.fromEntries(content.routines.map(name => [name, []]));
  for (const {routine, ownDays, ...task} of content.tasks) {
    const days = task.days || ownDays;
    routines[routine].push(days ? {...task, days} : task);
  }
  return {routines, rewards: content.rewards, focusPresets: content.focusPresets, notes: content.notes};
}

// ---------------------------------------------------------------------------
// Fingerprints
// ---------------------------------------------------------------------------

/** Only what is stored in the account counts as a change. */
const FIELDS = {
  // Without planned days the code is the same as before they existed, so older bases stay valid.
  tasks: t => [t.routine, t.name, t.priority, t.difficulty, ...(t.days ? [t.days.join('')] : [])],
  rewards: r => [r.name, r.cost, r.timeLimit],
  focusPresets: p => [p.name, p.work, p.break, p.rounds],
  notes: n => [n.title, n.body, n.pinned]
};

/** A short code per item, so the base stays small even with long notes. */
export const fingerprint = (kind, item) => textHash(JSON.stringify(FIELDS[kind](item)));

/** Fingerprints of everything: {routines: [names], tasks: {id: fingerprint}, …}. */
export function snapshot(content) {
  const shot = {routines: [...content.routines]};
  for (const kind of KINDS) shot[kind] = Object.fromEntries(content[kind].map(x => [x.id, fingerprint(kind, x)]));
  return shot;
}

export const EMPTY_BASE = {routines: [], tasks: {}, rewards: {}, focusPresets: {}, notes: {}};

function sameSnapshot(a, b) {
  if (a.routines.length !== b.routines.length || a.routines.some(name => !b.routines.includes(name))) return false;
  return KINDS.every(kind => {
    const x = a[kind], y = b[kind], ids = Object.keys(x);
    return ids.length === Object.keys(y).length && ids.every(id => x[id] === y[id]);
  });
}

/** What was in step with this account last time, or null when that is not known. */
const baseFor = (data, userId) => data.cloudBase && data.cloudBase.user === userId ? data.cloudBase : null;

export function contentChanged(data, userId) {
  const base = baseFor(data, userId);
  return !base || !sameSnapshot(base, snapshot(flatContent(data)));
}

// ---------------------------------------------------------------------------
// Merging (pure)
// ---------------------------------------------------------------------------

/** The habits and rewards a new install starts with. Untouched, they are examples, not the player's own. */
const examples = snapshot(flatContent(defaultData));

/** A second copy of a note, for when it was rewritten on two devices: neither text may be lost. */
const noteCopy = note => ({
  ...note, id: (note.id + '_' + fingerprint('notes', note)).slice(-60), cloudId: undefined,
  title: (note.title + ' (other version)').slice(-120)
});

/** One version of an item over the other. A habit planned every day has no `days`: that has to win as well. */
function lay(under, over) {
  const item = {...under, ...over};
  if (!over.days) delete item.days;
  return item;
}

/**
 * `base` null: the two sides never met. Shared items follow the account and nothing
 * counts as deleted. `notMine` holds fingerprints of items that don't belong in the account.
 */
function mergeItems(kind, base, mine, cloud, notMine) {
  const known = base ? base[kind] : null;
  const here = new Map(mine.map(x => [x.id, x]));
  const there = new Set(cloud.map(x => x.id));
  const merged = [];
  for (const theirs of cloud) {
    const own = here.get(theirs.id);
    if (own) {
      const print = fingerprint(kind, own), theirPrint = fingerprint(kind, theirs);
      const changedHere = !!known && known[theirs.id] !== print;
      const changedThere = !!known && !!known[theirs.id] && known[theirs.id] !== theirPrint;
      if (kind === 'notes' && changedHere && changedThere && print !== theirPrint) merged.push(noteCopy(theirs));
      merged.push(changedHere ? {...lay(theirs, own), cloudId: theirs.cloudId} : lay(own, theirs));
    } else {
      const deletedHere = !!known && known[theirs.id] === fingerprint(kind, theirs);
      if (!deletedHere) merged.push(theirs);
    }
  }
  const added = mine.filter(own => {
    if (there.has(own.id)) return false;
    const print = fingerprint(kind, own);
    const before = known ? known[own.id] : notMine[kind][own.id];
    return before !== print; // unchanged but gone from the account: deleted on another device
  });
  // Notes are listed newest first, everything else in the order it was added.
  return kind === 'notes' ? [...added, ...merged] : [...merged, ...added];
}

export function mergeContent(base, mine, cloud, notMine = examples) {
  const merged = {};
  for (const kind of KINDS) merged[kind] = mergeItems(kind, base, mine[kind], cloud[kind], notMine);

  const known = base ? base.routines : null;
  const routines = cloud.routines.filter(name => mine.routines.includes(name) || !known?.includes(name));
  for (const name of mine.routines) {
    if (!cloud.routines.includes(name) && !(known || notMine.routines).includes(name)) routines.push(name);
  }
  // A routine stays as long as a habit is in it, and one routine always stays.
  for (const task of merged.tasks) if (!routines.includes(task.routine)) routines.push(task.routine);
  if (!routines.length) routines.push(...mine.routines);
  merged.routines = routines;
  return merged;
}

// ---------------------------------------------------------------------------
// Syncing
// ---------------------------------------------------------------------------

/**
 * Read the account, combine, send what is new here, and put the result into the
 * live data. `store` is the app's store; the caller saves it to disk. The base is
 * part of the same data, so after a crash the next sync just repeats the comparison.
 * Returns true when something from another device came in (the screen is out of date).
 *
 * `beforeNewHabits`, when given, runs after everything else was sent but before new
 * habits are: a day finished offline must reach the account before it counts more habits.
 */
export async function syncContent(session, store, {cloud = null, beforeNewHabits = null} = {}) {
  const userId = session.user.id;
  let account = cloud || await loadCloudContent(session);
  const data = store.get().data;
  const mine = flatContent(data);
  // A brand-new account starts off with everything on this device.
  const isNew = !account.tasks.length && !account.routines.length;
  // Signing in to a different account: what the previous one already has stays with that one.
  const baseThen = data.cloudBase, notMine = baseThen && baseThen.user !== userId ? baseThen : examples;
  const merged = mergeContent(baseFor(data, userId) || (isNew ? EMPTY_BASE : null), mine, account, notMine);
  const isThere = new Set(account.tasks.map(t => t.id));
  if (beforeNewHabits && merged.tasks.some(t => !isThere.has(t.id))) {
    await pushCloudContent(session, account, {...merged, tasks: merged.tasks.filter(t => isThere.has(t.id))}, fingerprint);
    await beforeNewHabits();
    account = await loadCloudContent(session);
  }
  await pushCloudContent(session, account, merged, fingerprint);

  // The player may have changed something while that was on its way: keep it, and
  // leave it out of the base, so it is sent next time.
  const live = store.get().data, now = flatContent(live);
  if (live.cloudBase !== baseThen) return false; // a backup was imported meanwhile: the next sync looks at that
  const sent = snapshot(mine), result = mergeContent(sent, now, merged);
  Object.assign(live, contentData(result), {cloudBase: {user: userId, ...snapshot(merged)}});
  if (!live.routines[live.selectedRoutine]) live.selectedRoutine = Object.keys(live.routines)[0];
  store.set({data: live});
  return !sameSnapshot(snapshot(now), snapshot(result));
}
