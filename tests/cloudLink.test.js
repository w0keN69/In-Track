// Combining this device with the cloud account: nothing earned on either side may be lost.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeCompleted, mergeHistory, mergeCloud, accountIsBehind, applyPlayer} from '../services/cloudLink.js';
import {trainingPoints} from '../services/runner.js';
import {defaultData, clone} from '../data/defaults.js';
import {localDateKey, yesterdayKey} from '../utils/date.js';

const TODAY = localDateKey(), YESTERDAY = yesterdayKey();
const day = (date, extra = {}) => ({date, done: 7, total: 7, streak: 1, xpEarned: 60, coinsEarned: 50, full: true, ...extra});
const cloudData = (extra = {}) => ({routines: {M: [{id: 'a', cloudId: 'A'}]}, xp: 500, coins: 40, streak: 3, lastComplete: YESTERDAY, bestStreak: 3, lastDailyBonusDate: null, history: [], achievementRewards: [], ...extra});

test('past check-offs from both sides are kept; today follows the cloud', () => {
  const local = {'2026-01-01_a': true, [TODAY + '_a']: true, '2026-01-02_a': false};
  const cloud = {'2026-01-03_a': true, [TODAY + '_b']: true};
  assert.deepEqual(mergeCompleted(local, cloud, TODAY), {'2026-01-01_a': true, '2026-01-03_a': true, [TODAY + '_b']: true});
});

test('history keeps days only one side knows, sorted, with the cloud winning', () => {
  const merged = mergeHistory([day('2026-01-01'), day('2026-01-02', {xpEarned: 1}), day(TODAY)], [day('2026-01-02'), day('2026-01-04')], TODAY);
  assert.deepEqual(merged.map(h => h.date), ['2026-01-01', '2026-01-02', '2026-01-04']);
  assert.equal(merged[1].xpEarned, 60);
});

test('signing in never lowers training points', () => {
  const completed = {};
  for (let i = 1; i <= 28; i++) completed['2026-11-' + String(i).padStart(2, '0') + '_a'] = true;
  const local = {data: {...clone(defaultData), xp: 500, history: [day('2026-11-01')]}, completed};
  const merged = mergeCloud(local, {data: cloudData(), completed: {}});
  assert.equal(trainingPoints(merged.data, merged.completed), trainingPoints(local.data, completed));
});

test('the first join marks reached achievements as claimed, later ones stay payable', () => {
  const local = {data: clone(defaultData), completed: {}};
  const first = mergeCloud(local, {data: cloudData({xp: 120}), completed: {}});
  assert.ok(first.data.achievementRewards.includes('100-xp'));
  assert.ok(!first.data.achievementRewards.includes('500-xp'));
  const later = mergeCloud(first, {data: cloudData({xp: 520}), completed: {}});
  assert.ok(!later.data.achievementRewards.includes('500-xp'), 'the cloud still has to pay this one');
});

test('achievements reached offline are handed back to the cloud to pay', () => {
  const data = {...clone(defaultData), achievementRewards: ['first-quest', '500-xp']};
  data.journey.achievementsLinked = true;
  const merged = mergeCloud({data, completed: {}}, {data: cloudData({xp: 520}), completed: {}}, {unpaid: ['500-xp']});
  assert.deepEqual(merged.data.achievementRewards, ['first-quest']);
});

test('a streak the cloud has not reset yet shows as ended', () => {
  const merged = mergeCloud({data: clone(defaultData), completed: {}}, {data: cloudData({streak: 12, bestStreak: 12, lastComplete: '2026-01-01'}), completed: {}});
  assert.equal(merged.data.streak, 0);
  assert.equal(merged.data.bestStreak, 12);
});

test('an empty account never replaces a device with progress', () => {
  const used = {data: {...clone(defaultData), xp: 90}, completed: {}};
  const fresh = {data: clone(defaultData), completed: {}};
  const empty = {data: cloudData({xp: 0}), completed: {}};
  assert.equal(accountIsBehind(used, empty), true);
  assert.equal(accountIsBehind(fresh, empty), false);
  assert.equal(accountIsBehind(used, {data: cloudData(), completed: {}}), false);
});

test('a check-off reply changes numbers and today only', () => {
  const data = {...clone(defaultData), routines: {M: [{id: 'a', cloudId: 'A'}, {id: 'b', cloudId: 'B'}, {id: 'new'}]}, notes: [{id: 'n'}], history: [day('2026-01-01')]};
  const completed = {'2026-01-01_a': true, [TODAY + '_b']: true, [TODAY + '_new']: true};
  const player = {data: {xp: 10, coins: 4, streak: 0, lastComplete: null, bestStreak: 0, lastDailyBonusDate: null, history: [day(TODAY, {done: 1, full: false})]}, checkedToday: ['A']};
  const next = applyPlayer({data, completed}, player);
  assert.equal(next.data.xp, 10);
  assert.equal(next.data.routines, data.routines);
  assert.equal(next.data.history.length, 2);
  assert.deepEqual(next.completed, {'2026-01-01_a': true, [TODAY + '_a']: true, [TODAY + '_new']: true});
});
