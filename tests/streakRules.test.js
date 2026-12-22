// Streak and full-day rules that must survive mis-taps, deletes and cloud data.
import test from 'node:test';
import assert from 'node:assert/strict';
import {toggleTask, finishDay, isFullDay, refreshDailyState, achievementUnlocked, taskKey} from '../services/game.js';
import {trainingPoints, bestStreak} from '../services/runner.js';
import {defaultData, clone} from '../data/defaults.js';
import {localDateKey, yesterdayKey} from '../utils/date.js';

const task = id => ({id, name: id, priority: 'low', difficulty: 'easy'});
/** A player with two habits, `streak` full days behind them and all achievements already paid. */
const player = streak => ({
  ...clone(defaultData), routines: {Morning: [task('a'), task('b')]}, coins: 500, xp: 5000,
  streak, lastComplete: streak ? yesterdayKey() : null,
  achievementRewards: ['first-quest', 'level-2', '100-xp', '500-xp', 'first-full-day', '3-day-streak', '10-day-streak', '1000-xp']
});

test('unchecking and rechecking a habit keeps the streak', () => {
  const data = player(6), completed = {};
  toggleTask(data, completed, 'a');
  toggleTask(data, completed, 'b');
  assert.equal(data.streak, 7);
  const coins = data.coins;
  for (let i = 0; i < 5; i++) {
    toggleTask(data, completed, 'b');
    assert.equal(data.streak, 6);
    toggleTask(data, completed, 'b');
    assert.equal(data.streak, 7);
  }
  assert.equal(data.coins, coins, 'off and on again must not make or lose coins');
});

test('unchecking on a milestone day takes the milestone coins back too', () => {
  const data = player(2), completed = {}, before = data.coins;
  toggleTask(data, completed, 'a');
  toggleTask(data, completed, 'b');
  assert.equal(data.coins, before + 2 + 2 + 25 + 10 + 5, '2 habits, day, milestone, daily quest');
  toggleTask(data, completed, 'b');
  assert.equal(data.coins, before + 2);
});

test('first day ever: unchecking leaves no streak behind', () => {
  const data = player(0), completed = {};
  toggleTask(data, completed, 'a');
  toggleTask(data, completed, 'b');
  toggleTask(data, completed, 'b');
  assert.equal(data.streak, 0);
  assert.equal(data.lastComplete, null);
});

test('deleting the last open habit finishes the day, once', () => {
  const data = player(5), completed = {};
  toggleTask(data, completed, 'a');
  assert.equal(finishDay(data, completed), null);
  data.routines.Morning.pop();
  const day = finishDay(data, completed);
  assert.equal(day.coinGain, 25);
  assert.equal(data.streak, 6);
  assert.equal(data.history.length, 1);
  assert.equal(finishDay(data, completed), null);
});

test('a day with no habits, or none checked, is never finished', () => {
  const data = player(5);
  data.routines.Morning = [];
  assert.equal(finishDay(data, {}), null);
});

test('partial days from the cloud do not count as full days', () => {
  const partial = {date: '2026-12-01', done: 3, total: 7, streak: 0};
  const full = {date: '2026-12-02', done: 7, total: 7, streak: 1};
  assert.equal(isFullDay(partial), false);
  assert.equal(isFullDay(full), true);
  assert.equal(isFullDay({date: '2026-12-03', done: 6, total: 7, full: true}), true, 'the server flag wins');
  assert.equal(isFullDay({date: '2020-01-01'}), true, 'old saves without counts were full days');
  const data = {...player(0), history: [partial], xp: 0, achievementRewards: []};
  assert.equal(achievementUnlocked(data, 'first-full-day'), false);
  assert.equal(trainingPoints({...data, history: [partial, full]}, {}), 2);
});

test('best streak remembers the highest value the cloud knows', () => {
  assert.equal(bestStreak({streak: 2, bestStreak: 12, history: [{streak: 5}]}), 12);
});

test('a missed day ends the streak', () => {
  const data = {...player(4), lastComplete: '2020-01-01'};
  assert.equal(refreshDailyState(data).streak, 0);
  assert.equal(taskKey('a'), localDateKey() + '_a');
});
