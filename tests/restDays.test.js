// Rest days, planned weekdays, the comeback bonus and paid quests. The clock is set
// to fixed dates; the same rules in the database are supabase/2026-12-22_rest_days_and_quests.sql.
import test, {mock} from 'node:test';
import assert from 'node:assert/strict';
import {toggleTask, settleToday, refreshDailyState, restDaysLeft, streakPath, weeklyQuestProgress} from '../services/game.js';
import {cleanDays, daysLabel, dueTasks} from '../services/schedule.js';
import {comeback, habitStats, nextGoal, restDates} from '../services/insights.js';
import {defaultData, normalizeData, clone} from '../data/defaults.js';
import {addDays, daysBetween, mondayOf, weekdayOf} from '../utils/date.js';

const MONDAY = '2026-12-07';
const day = n => addDays(MONDAY, n);
const task = (id, days) => ({id, name: id, priority: 'low', difficulty: 'easy', ...(days ? {days} : {})});

/** A game played day by day: at(n) moves the clock to `n` days after MONDAY and opens the app. */
function game(tasks = [task('a')], extra = {}) {
  const data = {...clone(defaultData), rules: 2, routines: {R: tasks}, xp: 5000, coins: 1000, achievementRewards:
    ['first-quest', 'level-2', '100-xp', '500-xp', 'first-full-day', '3-day-streak', '10-day-streak', '1000-xp'], ...extra};
  const completed = {};
  return {
    data, completed,
    at(n) {
      mock.timers.reset();
      mock.timers.enable({apis: ['Date'], now: new Date(day(n) + 'T12:00:00')});
      refreshDailyState(data);
      return this;
    },
    tap: id => toggleTask(data, completed, id),
    /** Finish every planned habit. */
    full() { return dueTasks(data, new Date().toISOString().slice(0, 10)).map(t => toggleTask(data, completed, t.id)).pop(); }
  };
}
test.afterEach(() => mock.timers.reset());

test('dates: weekdays and distances', () => {
  assert.equal(weekdayOf(MONDAY), 1);
  assert.equal(weekdayOf(day(6)), 7);
  assert.equal(mondayOf(day(6)), MONDAY);
  assert.equal(daysBetween('2026-10-24', '2026-10-26'), 2);
});

test('a planned-days list is tidy, and every day means no list', () => {
  assert.deepEqual(cleanDays([5, '1', 3, 3, 9]), [1, 3, 5]);
  assert.equal(cleanDays([1, 2, 3, 4, 5, 6, 7]), null);
  assert.equal(cleanDays([]), null);
  assert.equal(cleanDays('135'), null);
  assert.equal(daysLabel([1, 2, 3, 4, 5]), 'Weekdays');
  assert.equal(daysLabel([1, 3]), 'Mon, Wed');
});

test('two missed days a week hold the streak without adding to it', () => {
  const g = game();
  g.at(0).full(); g.at(1).full();
  g.at(4); // Wednesday and Thursday missed
  assert.equal(g.data.streak, 2);
  assert.deepEqual(streakPath(g.data).days, [day(2), day(3)]);
  assert.equal(restDaysLeft(g.data), 0);
  g.full();
  assert.equal(g.data.streak, 3);
  assert.deepEqual([...restDates(g.data)], [day(2), day(3)]);
  assert.deepEqual(g.data.rest, {week: MONDAY, used: 2});
});

test('a third missed day in the same week ends the streak', () => {
  const g = game();
  g.at(0).full(); g.at(1).full(); g.at(5);
  assert.equal(g.data.streak, 0);
  assert.equal(g.data.lostStreak, 2);
});

test('rest days come back on Monday', () => {
  const g = game();
  for (let n = 0; n < 5; n++) g.at(n).full();
  g.at(9); // Saturday, Sunday, Monday, Tuesday missed: two in each week
  assert.equal(g.data.streak, 5);
  assert.equal(g.full().dayBonus, 25);
  assert.equal(g.data.streak, 6);
  g.at(11); // Thursday missed as well: the third in this week
  assert.equal(g.data.streak, 0);
});

test('days with nothing planned cost no rest day', () => {
  const g = game([task('a', [1, 3, 5])]);
  g.at(0).full(); g.at(2).full(); g.at(4).full();
  assert.equal(g.data.streak, 3);
  assert.equal(g.data.rest.used, 0);
  g.at(7);
  assert.equal(restDaysLeft(g.data), 2);
  assert.equal(g.data.streak, 3);
});

test('a streak waits two weeks at most', () => {
  const g = game([task('a', [1])]);
  g.at(0).full(); g.at(7).full(); g.at(21);
  assert.equal(g.data.streak, 2, 'one Monday missed');
  g.at(22);
  assert.equal(g.data.streak, 0);
});

test('an extra habit on a free day pays, but is no full day', () => {
  const g = game([task('a', [1])]).at(1);
  const paid = g.tap('a');
  assert.equal(paid.coinGain, 2);
  assert.equal(g.data.history.length, 0);
});

test('the first habit after a lost streak pays 15 coins, once', () => {
  const g = game([task('a'), task('b'), task('c'), task('d')]);
  g.at(0).full(); g.at(1).full(); g.at(6);
  assert.equal(comeback(g.data, g.completed, day(6)).bonus, 15);
  const before = g.data.coins;
  assert.equal(g.tap('a').comebackBonus, 15);
  assert.equal(g.tap('b').comebackBonus, 0);
  assert.equal(g.data.comebacks, 1);
  // Unchecking everything takes it back; it can be earned again, but never twice.
  g.tap('b'); g.tap('a');
  assert.equal(g.data.coins, before);
  assert.equal(g.data.comebacks, 0);
  assert.equal(g.tap('a').comebackBonus, 15);
  assert.equal(g.data.coins, before + 17);
});

test('a single full day is no streak to come back from', () => {
  const g = game();
  g.at(0).full(); g.at(5);
  assert.equal(g.tap('a').comebackBonus, 0);
});

test('the daily quest pays 5 coins for three habits and is taken back below three', () => {
  const g = game(['a', 'b', 'c', 'd'].map(id => task(id))).at(0);
  g.tap('a'); g.tap('b');
  assert.equal(g.tap('c').questBonus, 5);
  const coins = g.data.coins;
  g.tap('c'); g.tap('c');
  assert.equal(g.data.coins, coins);
  g.tap('c');
  assert.equal(g.data.coins, coins - 7);
});

test('five full days in a week pay 40 coins, once', () => {
  const g = game();
  const weekly = [0, 1, 2, 3, 4, 5, 6].map(n => g.at(n).full().weeklyBonus);
  assert.deepEqual(weekly, [0, 0, 0, 0, 40, 0, 0]);
  assert.equal(weeklyQuestProgress(g.data).paid, true);
  assert.equal(g.at(7) && weeklyQuestProgress(g.data).done, 0);
});

test('unchecking puts the whole day back: coins, streak, rest days and weekly quest', () => {
  const g = game();
  for (const n of [0, 1, 2, 3]) g.at(n).full();
  g.at(5); // Friday missed
  const before = JSON.parse(JSON.stringify(g.data));
  assert.equal(g.full().weeklyBonus, 40);
  assert.equal(g.data.rest.used, 1);
  g.tap('a');
  for (const key of ['coins', 'xp', 'streak', 'lastComplete', 'rest', 'questWeek', 'history', 'lastDailyBonusDate']) {
    assert.deepEqual(g.data[key], before[key], key);
  }
});

test('planning the last open habit for another day finishes today', () => {
  const g = game([task('a'), task('b')]).at(0);
  g.tap('a');
  g.data.routines.R[1].days = [2];
  const paid = settleToday(g.data, g.completed);
  assert.equal(paid.dayBonus, 25);
  assert.equal(paid.questBonus, 5, 'one habit planned, one done');
  assert.equal(settleToday(g.data, g.completed), null);
});

test('with the old rules everything is as it was', () => {
  const g = game([task('a', [2]), task('b')], {rules: 1}).at(0);
  g.tap('a');
  const paid = g.tap('b');
  assert.deepEqual([paid.dayBonus, paid.questBonus, paid.weeklyBonus], [25, 0, 0]);
  g.at(1); g.tap('a'); g.tap('b');
  assert.equal(g.data.streak, 2);
  g.at(3);
  assert.equal(g.data.streak, 0, 'no rest days');
  assert.equal(g.tap('a').comebackBonus, 0);
});

test('a habit planned for some weekdays keeps its own chain over the other days', () => {
  const dates = new Set([day(0), day(2), day(4), day(7)]);
  const planned = date => [1, 3, 5].includes(weekdayOf(date));
  const st = habitStats(dates, day(8), planned);
  assert.equal(st.chain, 4);
  assert.equal(st.best, 4);
  assert.equal(habitStats(dates, day(10), planned).chain, 0, 'Wednesday was missed');
  assert.equal(habitStats(dates, day(8)).chain, 1);
});

test('the next goal adds up what the last habit will really pay', () => {
  const g = game();
  for (const n of [0, 1, 2, 3]) g.at(n).full();
  g.at(4);
  const goal = nextGoal(g.data, g.completed, day(4)), before = g.data.coins;
  assert.match(goal.text, /1 left for day 5: \+70 coins/);
  g.full();
  assert.equal(g.data.coins - before - 2, 70);
});

test('saved data: new fields survive, broken ones are repaired, old saves load', () => {
  const g = game();
  g.at(0).full(); g.at(1).full();
  const again = normalizeData(JSON.parse(JSON.stringify(g.data)));
  for (const key of ['rules', 'rest', 'dayUndo', 'questDay', 'questWeek', 'comebacks', 'lostStreak']) assert.deepEqual(again[key], g.data[key], key);
  const broken = normalizeData({rest: 'x', dayUndo: {date: 5}, comebackDay: [], rules: 7, routines: {R: [task('a', [9]), task('b', [7, 1]), null]}});
  assert.deepEqual([broken.rest, broken.dayUndo, broken.comebackDay, broken.rules], [{week: null, used: 0}, null, null, null]);
  assert.equal('days' in broken.routines.R[0], false);
  assert.deepEqual(broken.routines.R[1].days, [1, 7]);
});
