// Tests for the small post-redesign fixes: plurals, the "All" filter, routine
// names and double-tap-safe ids.
import test from 'node:test';
import assert from 'node:assert/strict';
import {plural, routineNameProblem, newId, ALL_FILTER} from '../ui/helpers.js';
import {todayModel} from '../ui/viewModel.js';

test('plural says "1 day" and "2 days"', () => {
  assert.equal(plural(1, 'day'), '1 day');
  assert.equal(plural(0, 'day'), '0 days');
  assert.equal(plural(14, 'day'), '14 days');
  assert.equal(plural('1', 'coin'), '1 coin');
  assert.equal(plural(undefined, 'round'), '0 rounds');
});

test('a new routine cannot be called All (any case), empty or a duplicate', () => {
  assert.match(routineNameProblem('All', []), /All/);
  assert.match(routineNameProblem('  all ', []), /All/);
  assert.match(routineNameProblem('ALL', []), /All/);
  assert.equal(routineNameProblem('  ', []), 'Enter a routine name');
  assert.equal(routineNameProblem('__proto__', []), 'Enter a routine name');
  assert.equal(routineNameProblem('morning', ['Morning']), 'Routine already exists');
  assert.equal(routineNameProblem('All day', ['Morning']), '');
  assert.equal(routineNameProblem('Evening', ['Morning']), '');
});

test('an existing routine called "All" still filters to itself, and the All chip shows everything', () => {
  const data = {routines: {All: [{id: 'a', name: 'A', difficulty: 'easy'}], Gym: [{id: 'b', name: 'B', difficulty: 'hard'}]}};
  const all = todayModel(data, {}, ALL_FILTER, '2026-12-19');
  assert.equal(all.groups.length, 2);
  assert.equal(all.chips[0].active, true);
  assert.equal(all.chips.filter(c => c.active).length, 1);
  const only = todayModel(data, {}, 'All', '2026-12-19');
  assert.deepEqual(only.groups.map(g => g.name), ['All']);
  assert.equal(only.chips[0].active, false);
  assert.equal(only.chips[1].active, true);
  assert.equal(only.chips[1].value, 'All');
});

test('newId never repeats, even within the same millisecond', () => {
  const a = newId('t', 1000), b = newId('t', 1000), c = newId('t', 999);
  assert.notEqual(a, b);
  assert.notEqual(b, c);
  assert.match(a, /^t_\d+$/);
});
