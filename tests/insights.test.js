// Insights are read-only views of saved check-offs. Fixed dates, so results never depend on today.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dayLog, habitStats, habitCalendar, monthGrid, weekCompare, lastWeekRecap,
  milestones, nextGoal, comeback, progressState, newMoments
} from '../services/insights.js';
import {addDays, mondayOf} from '../utils/date.js';
import {defaultData, clone} from '../data/defaults.js';

const TODAY = '2026-12-23'; // a Wednesday
const task = (id, difficulty = 'easy') => ({id, name: 'Habit ' + id, priority: 'low', difficulty});
const base = (extra = {}) => ({...clone(defaultData), routines: {Morning: [task('a'), task('b', 'medium')], Evening: [task('c_1', 'hard')]}, ...extra});
const checks = (...keys) => Object.fromEntries(keys.map(k => [k, true]));
const fullDay = (date, streak) => ({date, done: 3, total: 3, xpEarned: 35, coinsEarned: 42, streak});

test('addDays and mondayOf cross months and years', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(mondayOf('2026-12-23'), '2026-12-21');
  assert.equal(mondayOf('2026-12-27'), '2026-12-21');
});

test('dayLog counts partly done days', () => {
  const log = dayLog(base(), checks('2026-12-22_a', '2026-12-22_c_1'), TODAY);
  assert.equal(log.length, 1);
  assert.deepEqual([log[0].done, log[0].total, log[0].xp, log[0].full], [2, 3, 25, false]);
});

test('dayLog does not count a full day twice, and adds focus XP', () => {
  const data = base({history: [fullDay('2026-12-22', 1)], focusSessions: [{date: '2026-12-22', xp: 15, minutes: 25}]});
  const [day] = dayLog(data, checks('2026-12-22_a', '2026-12-22_b', '2026-12-22_c_1'), TODAY);
  assert.deepEqual([day.done, day.xp, day.full, day.share], [3, 50, true, 1]);
});

test('dayLog ignores keys that are not check-offs and unchecked ones', () => {
  assert.deepEqual(dayLog(base(), {junk: true, '2026-12-22_a': false}, TODAY), []);
});

test('habit chain runs up to yesterday while today is still open', () => {
  const days = new Set(['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']);
  const s = habitStats(days, TODAY);
  assert.deepEqual(s, {chain: 3, best: 4, total: 7, last30: 7, planned30: 30});
  assert.equal(habitStats(new Set([...days, TODAY]), TODAY).chain, 4);
  assert.equal(habitStats(new Set(['2026-12-21']), TODAY).chain, 0);
  assert.deepEqual(habitStats(undefined, TODAY), {chain: 0, best: 0, total: 0, last30: 0, planned30: 30});
});

test('calendars end with this week', () => {
  const cells = habitCalendar(new Set(['2026-12-22']), TODAY, 5);
  assert.equal(cells.length, 35);
  assert.equal(cells[0].date, '2026-11-23');
  assert.equal(cells.find(c => c.isToday).date, TODAY);
  assert.equal(cells.filter(c => c.done).length, 1);
  assert.equal(cells.filter(c => c.future).length, 4);
  const grid = monthGrid(dayLog(base(), checks('2026-12-22_a'), TODAY), TODAY);
  assert.equal(grid.find(c => c.date === '2026-12-22').share, 1 / 3);
});

test('weekCompare stops last week at the same weekday', () => {
  const done = checks('2026-12-21_a', '2026-12-23_a', '2026-12-14_a', '2026-12-16_a', '2026-12-19_a');
  const w = weekCompare(dayLog(base(), done, TODAY), TODAY);
  assert.deepEqual([w.now.habits, w.before.habits, w.lastWeek.habits], [2, 2, 3]);
});

test('lastWeekRecap finds the best day', () => {
  const done = checks('2026-12-14_a', '2026-12-15_a', '2026-12-15_b');
  const r = lastWeekRecap(base(), done, TODAY);
  assert.deepEqual([r.week, r.habits, r.bestDay.date], ['2026-12-14', 3, '2026-12-15']);
  assert.equal(lastWeekRecap(base(), {}, TODAY), null);
});

test('milestones show the last one reached and the next one', () => {
  const done = {};
  for (let i = 0; i < 12; i++) done[addDays(TODAY, -i) + '_a'] = true;
  const m = Object.fromEntries(milestones(base(), done).map(x => [x.id, x]));
  assert.deepEqual([m.checks.value, m.checks.reached, m.checks.next], [12, 10, 25]);
  assert.equal(m.habit.note, 'Habit a');
  assert.equal(m.race.nextText, '400 m');
});

test('nextGoal picks the closest goal', () => {
  const yesterday = addDays(TODAY, -1);
  const data = base({streak: 6, lastComplete: yesterday, xp: 0});
  assert.match(nextGoal(data, checks(TODAY + '_a', TODAY + '_b'), TODAY).text, /^1 left for day 7: \+55 coins$/);
  assert.equal(nextGoal({...data, xp: 95}, {}, TODAY).text, '5 XP to Level 2');
  const doneToday = {...data, streak: 6, lastComplete: TODAY, lastDailyBonusDate: TODAY};
  assert.equal(nextGoal(doneToday, checks(TODAY + '_a', TODAY + '_b', TODAY + '_c_1'), TODAY).text, 'Tomorrow: day 7 of your streak, +25 extra coins');
  assert.equal(nextGoal(base({routines: {Morning: []}}), {}, TODAY), null);
});

test('a broken streak never promises to continue', () => {
  const data = base({streak: 0, lastComplete: '2026-12-10', xp: 0});
  assert.match(nextGoal(data, checks(TODAY + '_a', TODAY + '_b'), TODAY).text, /a full day/);
});

test('comeback shows once after a broken streak, until the first check', () => {
  const history = [fullDay('2026-12-19', 1), fullDay('2026-12-20', 2), fullDay('2026-12-21', 3)];
  const data = base({streak: 0, history});
  const c = comeback(data, {}, TODAY);
  assert.deepEqual([c.best, c.activeDays, c.task.id], [3, 3, 'a']);
  assert.equal(comeback(data, checks(TODAY + '_a'), TODAY), null);
  assert.equal(comeback({...data, journey: {comeback: c.key}}, {}, TODAY), null);
  assert.equal(comeback({...data, streak: 3}, {}, TODAY), null);
  assert.equal(comeback(base(), {}, TODAY), null, 'a new player has nothing to come back from');
});

test('someone who does most habits every day is not told they came back', () => {
  assert.equal(comeback(base(), checks('2026-12-22_a', '2026-12-21_a'), TODAY), null);
});

test('newMoments lists level, body, achievements and milestones', () => {
  const data = base({xp: 95});
  const done = {};
  for (let i = 1; i <= 29; i++) done[addDays(TODAY, -i) + '_a'] = true;
  const before = progressState(data, done);
  assert.deepEqual(newMoments(before, before), []);
  done[TODAY + '_a'] = true;
  const after = progressState({...data, xp: 105, achievementRewards: ['100-xp']}, done);
  assert.deepEqual(newMoments(before, after).map(m => m.kind), ['body', 'level', 'achievement']);
  const level5 = progressState({...data, xp: 700}, done);
  assert.equal(newMoments(after, level5)[0].look, 'club');
});
