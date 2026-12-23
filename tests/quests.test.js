// The three daily quests, the weekly rival and the 30-times quest, signed out. The same
// rules in the database are supabase/2026-12-23_better_quests.sql.
import test, {mock} from 'node:test';
import assert from 'node:assert/strict';
import {toggleTask, settleToday} from '../services/game.js';
import {
  cleanQuests, emptyQuests, ensureQuests, habitTimes, mergeQuests, pickQuests, questNews, questProgress, questsFromRows,
  recentForm, rivalNow, settleQuests, startHabitQuest, weekMetres
} from '../services/quests.js';
import {nextGoal} from '../services/insights.js';
import {questBoard} from '../ui/viewModel.js';
import {clone, defaultData, normalizeData} from '../data/defaults.js';
import {addDays, localDateKey} from '../utils/date.js';

const MONDAY = '2026-12-07', day = n => addDays(MONDAY, n);
const task = (id, extra = {}) => ({id, name: 'Habit ' + id, priority: 'low', difficulty: 'easy', ...extra});
const ALL = ['first-quest', 'level-2', '100-xp', '500-xp', 'first-full-day', '3-day-streak', '10-day-streak', '1000-xp'];

function game(routines = {Morning: ['a', 'b', 'c', 'd'].map(id => task(id))}, extra = {}) {
  const data = {...clone(defaultData), rules: 3, routines, xp: 5000, coins: 1000, achievementRewards: ALL, ...extra}, completed = {};
  return {
    data, completed,
    at(n, hour = 12) {
      mock.timers.reset();
      mock.timers.enable({apis: ['Date'], now: new Date(`${day(n)}T${String(hour).padStart(2, '0')}:00:00`)});
      ensureQuests(data, completed);
      return this;
    },
    tap: id => toggleTask(data, completed, id),
    focus() { data.focusSessions.push({date: localDateKey(), minutes: 25}); return settleQuests(data, completed); }
  };
}
test.afterEach(() => mock.timers.reset());

test('three quests of different kinds, the same all day, others the next day', () => {
  const g = game().at(0), first = clone(g.data.quests.day.list);
  assert.equal(first.length, 3);
  assert.equal(new Set(first.map(q => q.kind)).size, 3);
  g.tap('a'); g.at(0, 20);
  assert.deepEqual(g.data.quests.day.list.map(q => q.kind), first.map(q => q.kind));
  assert.notDeepEqual(g.at(1).data.quests.day.list, first);
});

test('small lists: one habit gives two quests, no habits today gives none', () => {
  assert.deepEqual(pickQuests(game({R: [task('a')]}).data, {}, day(0)).map(q => q.kind).sort(), ['count', 'focus']);
  assert.deepEqual(pickQuests(game({R: [task('a', {days: [2]})]}).data, {}, day(0)), []);
  assert.deepEqual(pickQuests(game({R: []}).data, {}, day(0)), []);
});

test('a missed habit is brought back, a new one is not called missed', () => {
  const g = game({R: [task('a'), task('b', {days: [1, 3, 5]})]});
  g.completed[day(0) + '_b'] = true;
  assert.deepEqual(recentForm(g.data, g.data.routines.R[1], g.completed, day(7)), {missed: 2, run: 0});
  assert.deepEqual(recentForm(g.data, g.data.routines.R[0], g.completed, day(7)), {missed: 0, run: 0});
  const quest = pickQuests(g.data, g.completed, day(7)).find(q => q.kind === 'missed');
  assert.deepEqual([quest.task, quest.note], ['b', 2]);
  g.completed[day(2) + '_b'] = g.completed[day(4) + '_b'] = true;
  assert.deepEqual(recentForm(g.data, g.data.routines.R[1], g.completed, day(7)), {missed: 0, run: 3});
});

test('daily quests pay 5 each and 10 for all, once, and unchecking takes them back', () => {
  const g = game().at(0);
  g.data.quests.day.list = [{kind: 'count', target: 3, coins: 5}, {kind: 'routine', routine: 'Morning', coins: 5}, {kind: 'focus', coins: 5}].map(q => ({paid: false, ...q}));
  g.data.quests.week.target = 1e6;
  assert.equal(g.focus().coinGain, 5);
  assert.equal(g.focus().coinGain, 0);
  assert.deepEqual([g.tap('a').questBonus, g.tap('b').questBonus, g.tap('c').questBonus], [0, 0, 5]);
  const before = clone(g.data);
  const last = g.tap('d');
  assert.equal(last.questBonus, 15, 'the routine, and all three');
  assert.equal(last.coinGain, 2 + 25 + 15);
  assert.equal(g.data.history[0].coinsEarned, 4 * 2 + 25 + 25);
  g.tap('d');
  assert.equal(g.data.coins, before.coins);
  assert.deepEqual(g.data.quests, before.quests);
  assert.equal(g.tap('d').questBonus, 15);
});

test('a quest about a deleted habit can still be finished', () => {
  const g = game().at(0), quest = {kind: 'missed', task: 'gone', target: 1, coins: 5, paid: false};
  assert.deepEqual(questProgress(g.data, g.completed, quest), {done: 0, target: 3, reached: false});
  for (const id of 'abc') g.completed[day(0) + '_' + id] = true;
  assert.equal(questProgress(g.data, g.completed, quest).reached, true);
});

test('deleting the last open habit pays the quests it finishes', () => {
  const g = game({R: [task('a'), task('b')]}).at(0);
  g.data.quests.day.list = [{kind: 'routine', routine: 'R', target: 2, coins: 5, paid: false}];
  g.tap('a');
  g.data.routines.R.pop();
  const paid = settleToday(g.data, g.completed);
  assert.deepEqual([paid.dayBonus, paid.questBonus], [25, 5]);
});

test('the rival: 70% of the week, 40 coins once, tougher after a win and easier after a loss', () => {
  const g = game({R: [task('a'), task('b', {difficulty: 'hard'})]}).at(0); // 25 XP a day: 1750 m a week
  const {week} = g.data.quests;
  assert.deepEqual([week.level, week.target], [70, 1250]);
  let won = 0;
  for (let n = 0; n < 5; n++) { g.at(n); g.tap('a'); won += g.tap('b').weeklyBonus; }
  assert.equal(weekMetres(g.data, g.completed), 1250);
  assert.equal(won, 40);
  assert.equal(g.tap('b').coinGain, -10);
  assert.equal(g.data.quests.week.paid, false);
  g.tap('b');
  g.at(7);
  assert.deepEqual([g.data.quests.week.level, g.data.quests.week.target], [75, 1300]);
  g.at(14);
  assert.equal(g.data.quests.week.level, 70);
});

test('a rival met halfway the week can still be beaten', () => {
  const g = game({R: [task('a', {difficulty: 'hard'})]}).at(4); // three days left: 600 m
  assert.equal(g.data.quests.week.target, 400);
  const start = rivalNow(g.data.quests.week, new Date(MONDAY + 'T00:00:00')), end = rivalNow(g.data.quests.week, new Date(day(6) + 'T23:59:59'));
  assert.deepEqual([start.metres, end.metres, start.name], [0, 400, end.name]);
});

test('a week the earlier weekly quest already paid is not paid again', () => {
  const g = game(undefined, {questWeek: MONDAY}).at(0);
  assert.equal(g.data.quests.week.coins, 0);
});

test('30 times: a missed day resets nothing, 150 coins and a medal at the end, an uncheck reopens it', () => {
  const g = game({R: [task('a', {name: '20 push-ups'}), task('b')]}).at(0);
  g.completed[day(-1) + '_a'] = true;
  assert.equal(startHabitQuest(g.data, 'a'), true);
  assert.equal(habitTimes(g.data, g.completed, g.data.quests.habit), 0, 'earlier check-offs do not count');
  let paid = 0;
  for (let i = 0; i < 29; i++) { g.at(i * 2); paid += g.tap('a').habitBonus; }
  assert.equal(paid, 0);
  g.at(60);
  assert.equal(g.tap('a').habitBonus, 150);
  assert.equal(g.data.quests.habit, null);
  assert.equal(g.data.quests.medals[0].date, day(60));
  g.tap('a');
  assert.equal(g.data.quests.medals.length, 0);
  assert.equal(g.data.quests.habit.starts, MONDAY);
  assert.equal(g.tap('a').habitBonus, 150);
  startHabitQuest(g.data, 'a');
  assert.equal(g.data.quests.habit.starts, day(61), 'today counted for the medal already');
});

test('with the earlier rules nothing here pays', () => {
  const g = game(undefined, {rules: 2}).at(0);
  assert.equal(g.data.quests.day, null);
  g.tap('a'); g.tap('b');
  assert.equal(g.tap('c').questBonus, 5);
  assert.equal(g.data.quests.week, null);
});

test('the next goal adds up what finishing the day really pays', () => {
  const g = game().at(0);
  g.tap('a'); g.tap('b'); g.tap('c');
  const goal = nextGoal(g.data, g.completed), before = g.data.coins;
  const promised = Number(/^1 left for a full day: \+(\d+) coins/.exec(goal.text)?.[1]);
  g.tap('d');
  assert.equal(g.data.coins - before - 2, promised);
});

test('the account: rows become quests, unsent ones are kept, moved ones are marked paid', () => {
  const g = game().at(0);
  const rows = [
    {scope: 'day', starts: MONDAY, slot: 2, kind: 'focus', target: 1, coins: 5, paid_on: MONDAY},
    {scope: 'day', starts: MONDAY, slot: 1, kind: 'missed', task_id: 'cloud-a', target: 1, note: 2, coins: 5, paid_on: null},
    {scope: 'day', starts: MONDAY, slot: 0, kind: 'all', coins: 10, paid_on: null},
    {scope: 'week', starts: MONDAY, slot: 0, kind: 'rival', target: 700, note: 75, coins: 40, paid_on: null},
    {scope: 'habit', starts: day(-40), kind: 'habit', task_id: 'cloud-a', name: 'A', paid_on: day(-2)}
  ];
  const cloud = questsFromRows(rows);
  assert.deepEqual(cloud.day.list.map(q => [q.kind, q.paid]), [['missed', false], ['focus', true]]);
  assert.deepEqual([cloud.week.level, cloud.habit, cloud.medals.length], [75, null, 1]);
  assert.equal(questNews({...g.data, quests: cloud}).length, 0);

  startHabitQuest(g.data, 'a');
  const merged = mergeQuests(g.data.quests, cloud);
  assert.equal(merged.day.sent, true);
  assert.equal(merged.habit.task, 'a', 'chosen here, not sent yet');
  assert.equal(mergeQuests(g.data.quests, questsFromRows([])).day.sent, false);

  g.data.quests.day.list[0].paid = true;
  assert.equal(questNews(g.data)[0].list[0].paid, false, 'the account pays what was done offline');
  g.data.quests.moved = true;
  assert.equal(questNews(g.data)[0].list[0].paid, true);
});

test('a day spent offline is remembered for the account', () => {
  const g = game().at(0);
  g.at(1);
  assert.deepEqual(questNews(g.data).map(n => n.date), [day(0), day(1)]);
  g.at(20);
  assert.equal(g.data.quests.waiting.length, 0, 'too long ago');
});

test('saved quests survive, broken ones are repaired, old saves load', () => {
  const g = game().at(0);
  startHabitQuest(g.data, 'a');
  assert.deepEqual(normalizeData(JSON.parse(JSON.stringify(g.data))).quests, g.data.quests);
  assert.deepEqual(normalizeData({}).quests, emptyQuests());
  assert.deepEqual(cleanQuests({day: {date: 'x'}, week: 5, habit: {task: 'a'}, medals: 'no', waiting: [null]}), emptyQuests());
  assert.deepEqual(cleanQuests({day: {date: MONDAY, list: [{kind: 'evil'}, {kind: 'count', target: 2, coins: 999}]}}).day.list.map(q => q.coins), [5]);
});

test('the board names habits and never shows a rival from last week', () => {
  const g = game({Morning: [task('a', {name: 'Run <b>'}), task('b')]}).at(0);
  g.data.quests.day.list = [{kind: 'missed', task: 'a', target: 1, note: 3, coins: 5, paid: false}];
  const board = questBoard(g.data, g.completed);
  assert.equal(board.daily.list[0].title, 'Bring back “Run <b>”');
  assert.equal(board.daily.list[0].note, 'Missed the last 3 times');
  assert.equal(board.daily.bonus, null);
  assert.equal(board.rival.daysLeft, 7);
  assert.equal(questBoard(g.data, g.completed, new Date(day(8) + 'T12:00:00')).rival, null);
});
