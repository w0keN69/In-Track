// The coach only reads check-offs and only ever changes a name. Fixed dates, so results never depend on today.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  goalOf, coachedByDefault, nextAmount, levelUpOf, levelUpOffer, trackGoals, stayAtLevel, setCoached, isCoached, cleanCoach
} from '../services/coach.js';
import {addDays} from '../utils/date.js';
import {defaultData, normalizeData, clone} from '../data/defaults.js';

const TODAY = '2026-12-23'; // a Wednesday
const app = (name, extra = {}) => ({
  ...clone(defaultData), rules: 2, routines: {M: [{id: 'p', name, priority: 'low', difficulty: 'easy', ...extra}]}
});
/** Checked off on the `n` days before `day`. */
const daysBefore = (n, day = TODAY) => Object.fromEntries(Array.from({length: n}, (_, i) => [addDays(day, -1 - i) + '_p', true]));

test('finds the number a habit is about', () => {
  const amounts = {
    '20 push-ups': 20, 'Walk 20 min': 20, 'Push-ups x20': 20, 'Run 5km': 5, 'Run 1,5 km': 1.5,
    '10 000 steps': 10000, '10,000 steps': 10000, 'Squats (30)': 30
  };
  for (const [name, amount] of Object.entries(amounts)) assert.equal(goalOf(name)?.amount, amount, name);
});

test('leaves times, dates, prices and several numbers alone', () => {
  for (const name of ['Make bed', 'Wake up at 6', 'Wake up 6:30', 'Up by 6am', 'Gym 7 pm', '3x10 squats', 'Take B12', 'Save R200',
    '1st priority', '10.000 steps', 'Pay on 25/12', '0 sugar', ''])
    assert.equal(goalOf(name), null, name);
});

test('coaches exercise and study by itself, never limits, rest or doses', () => {
  for (const name of ['20 push-ups', '15 pushups', 'Walk 20 min', '20min walk', 'Read 10 pages', 'Make 30 calls']) assert.equal(coachedByDefault(name), true, name);
  for (const name of ['Max 30 min phone', 'Sleep 8 hours', 'Under 2 hours TV', 'Take 2 vitamins', 'Smoke 5 cigarettes', 'No phone 30 min', 'Tidy 3 things'])
    assert.equal(coachedByDefault(name), false, name);
});

test('steps are round and stay modest', () => {
  const steps = {1: 2, 2: 3, 5: 6, 10: 12, 15: 20, 20: 25, 25: 30, 30: 35, 50: 60, 100: 120, 10000: 12000};
  for (const [from, to] of Object.entries(steps)) assert.equal(nextAmount(Number(from)), to, from);
  for (let n = 3; n <= 5000; n++) assert.ok(nextAmount(n) > n && nextAmount(n) <= n * 4 / 3 + 1e-9, String(n));
});

test('the new name keeps the way it was written', () => {
  assert.deepEqual(levelUpOf('20 push-ups'), {from: '20', to: '25', name: '25 push-ups', change: '20 → 25 push-ups'});
  assert.equal(levelUpOf('Walk 20 min').change, 'Walk 20 → 25 min');
  assert.equal(levelUpOf('Run 1 km').name, 'Run 1.5 km');
  assert.equal(levelUpOf('Run 1,5 km').name, 'Run 2 km');
  assert.equal(levelUpOf('Run 2 km').name, 'Run 2.5 km');
  assert.equal(levelUpOf('10 000 steps').name, '12 000 steps');
  assert.equal(levelUpOf('Read'), null);
});

test('suggests 25 after 7 days in a row at 20, not after 6', () => {
  assert.equal(levelUpOffer(app('20 push-ups'), daysBefore(6), TODAY), null);
  const offer = levelUpOffer(app('20 push-ups'), daysBefore(7), TODAY);
  assert.deepEqual([offer.times, offer.from, offer.to], [7, '20', '25']);
});

test('ticking the habit today neither brings nor removes the suggestion', () => {
  const today = {[TODAY + '_p']: true};
  assert.equal(levelUpOffer(app('20 push-ups'), {...daysBefore(6), ...today}, TODAY), null);
  assert.ok(levelUpOffer(app('20 push-ups'), {...daysBefore(7), ...today}, TODAY));
});

test('a missed day starts the 7 again; days that are not planned do not', () => {
  const missed = daysBefore(9);
  delete missed[addDays(TODAY, -4) + '_p'];
  assert.equal(levelUpOffer(app('20 push-ups'), missed, TODAY), null);

  const weekdays = {days: [1, 2, 3, 4, 5]}, done = daysBefore(9);
  delete done['2026-12-19_p'];
  delete done['2026-12-20_p']; // the weekend
  assert.equal(levelUpOffer(app('20 push-ups', weekdays), done, TODAY).times, 7);
  assert.equal(levelUpOffer(app('20 push-ups', {days: [1]}), done, TODAY), null); // not planned today
});

test('after levelling up the count starts at the new number', () => {
  const data = app('20 push-ups'), completed = daysBefore(7);
  trackGoals(data, completed, TODAY);
  data.routines.M[0].name = levelUpOffer(data, completed, TODAY).name;
  trackGoals(data, completed, TODAY);
  assert.equal(data.coach.p.since, TODAY);
  assert.equal(levelUpOffer(data, completed, TODAY), null);

  const later = addDays(TODAY, 7);
  assert.equal(levelUpOffer(data, {...completed, ...daysBefore(6, later)}, later), null); // the first new day was missed
  assert.equal(levelUpOffer(data, {...completed, ...daysBefore(7, later)}, later).to, '30');
});

test('levelling up after today was done counts from tomorrow', () => {
  const data = app('20 push-ups'), completed = {...daysBefore(7), [TODAY + '_p']: true};
  trackGoals(data, completed, TODAY);
  data.routines.M[0].name = '25 push-ups';
  trackGoals(data, completed, TODAY);
  assert.equal(data.coach.p.since, '2026-12-24');
});

test('staying asks again after another 7 in a row', () => {
  const data = app('20 push-ups'), completed = daysBefore(7);
  stayAtLevel(data, completed, data.routines.M[0], TODAY);
  trackGoals(data, completed, TODAY);
  assert.equal(levelUpOffer(data, completed, TODAY), null);
  const later = addDays(TODAY, 7);
  assert.equal(levelUpOffer(data, {...completed, ...daysBefore(7, later)}, later).to, '25');
});

test('the player can switch it off, or on for any number', () => {
  const data = app('20 push-ups');
  setCoached(data, data.routines.M[0], false);
  trackGoals(data, {}, TODAY);
  assert.equal(levelUpOffer(data, daysBefore(7), TODAY), null);
  const own = app('Tidy 3 things');
  assert.equal(isCoached(own, own.routines.M[0]), false);
  setCoached(own, own.routines.M[0], true);
  assert.equal(levelUpOffer(own, daysBefore(7), TODAY).to, '4');
});

test('saved data survives loading, and nonsense is dropped', () => {
  const data = app('20 push-ups');
  data.coach = {p: {amount: 20, since: TODAY, on: false}};
  assert.deepEqual(normalizeData(clone(data)).coach, data.coach);
  assert.deepEqual(normalizeData({}).coach, {});
  assert.deepEqual(cleanCoach({a: null, b: {amount: 'x', since: 5, on: 'yes'}}), {b: {amount: null, since: null}});
  assert.deepEqual(cleanCoach([1]), {});
});
