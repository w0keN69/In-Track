// Two devices and one account: an edit is never overwritten by older data, and a
// delete only counts when it really was a delete.
import test from 'node:test';
import assert from 'node:assert/strict';
import {flatContent, contentData, contentChanged, mergeContent, snapshot, EMPTY_BASE} from '../services/contentSync.js';
import {defaultData, normalizeData, clone} from '../data/defaults.js';

const habit = (id, name = id, extra = {}) => ({id, name, priority: 'low', difficulty: 'easy', ...extra});
const app = (over = {}) => ({routines: {M: [habit('a'), habit('b')]}, rewards: [{id: 'r', name: 'Film', cost: 10, timeLimit: null}], focusPresets: [], notes: [{id: 'n', title: 'one', body: 'old', pinned: false}], ...over});
const flat = over => flatContent(app(over));
const base = snapshot(flat());
const ids = list => list.map(x => x.id);

test('nothing changed: the merge changes nothing', () => {
  assert.deepEqual(snapshot(mergeContent(base, flat(), flat())), base);
});

test('an edit on either side wins over the old version on the other', () => {
  const here = flat({routines: {M: [habit('a', 'Renamed here'), habit('b')]}});
  const there = flat({notes: [{id: 'n', title: 'one', body: 'edited there', pinned: true}]});
  const merged = mergeContent(base, here, there);
  assert.equal(merged.tasks[0].name, 'Renamed here');
  assert.equal(merged.notes[0].body, 'edited there');
});

test('items added on both sides are all kept', () => {
  const here = flat({routines: {M: [habit('a'), habit('b'), habit('here')], Mine: []}});
  const there = flat({routines: {M: [habit('a'), habit('b')], Theirs: [habit('there')]}});
  const merged = mergeContent(base, here, there);
  assert.deepEqual(ids(merged.tasks).sort(), ['a', 'b', 'here', 'there']);
  assert.deepEqual(merged.routines, ['M', 'Theirs', 'Mine']);
});

test('deletes on either side go through', () => {
  const here = flat({routines: {M: [habit('b')]}});
  const there = flat({rewards: []});
  const merged = mergeContent(base, here, there);
  assert.deepEqual(ids(merged.tasks), ['b']);
  assert.deepEqual(merged.rewards, []);
});

test('an edit beats a delete', () => {
  const edited = [habit('a', 'Edited'), habit('b')];
  assert.deepEqual(ids(mergeContent(base, flat({routines: {M: [habit('b')]}}), flat({routines: {M: edited}})).tasks), ['a', 'b']);
  assert.deepEqual(ids(mergeContent(base, flat({routines: {M: edited}}), flat({routines: {M: [habit('b')]}})).tasks).sort(), ['a', 'b']);
});

test('a routine deleted here stays while another device put a habit in it', () => {
  const start = snapshot(flat({routines: {M: [habit('a')], Gym: []}}));
  const merged = mergeContent(start, flat({routines: {M: [habit('a')]}}), flat({routines: {M: [habit('a')], Gym: [habit('new')]}}));
  assert.deepEqual(merged.routines, ['M', 'Gym']);
  assert.deepEqual(ids(contentData(merged).routines.Gym), ['new']);
  const empty = mergeContent(start, flat({routines: {M: [habit('a')]}}), flat({routines: {M: [habit('a')], Gym: []}}));
  assert.deepEqual(empty.routines, ['M']);
});

test('first meeting: own items join the account, untouched examples do not, nothing is deleted', () => {
  const device = clone(defaultData);
  device.routines.Morning.push(habit('mine'));
  const merged = mergeContent(null, flatContent(device), flat());
  assert.deepEqual(ids(merged.tasks), ['a', 'b', 'mine']);
  assert.deepEqual(merged.routines, ['M', 'Morning']);
  assert.deepEqual(ids(merged.rewards), ['r']);
});

test('a note rewritten on two devices keeps both texts', () => {
  const note = body => ({notes: [{id: 'n', title: 'one', body, pinned: false}]});
  const merged = mergeContent(base, flat(note('from here')), flat(note('from there')));
  assert.deepEqual(merged.notes.map(n => n.body).sort(), ['from here', 'from there']);
  assert.equal(new Set(ids(merged.notes)).size, 2);
  assert.equal(mergeContent(base, flat(note('same')), flat(note('same'))).notes.length, 1);
});

test('a second account does not get what already belongs to the first', () => {
  const mine = flat({notes: [{id: 'n', title: 'one', body: 'old', pinned: false}, {id: 'unsent', title: 'new', body: '', pinned: false}]});
  const merged = mergeContent(null, mine, {routines: ['Theirs'], tasks: [], rewards: [], focusPresets: [], notes: []}, base);
  assert.deepEqual(ids(merged.notes), ['unsent']);
  assert.deepEqual(merged.tasks, []);
  assert.deepEqual(merged.routines, ['Theirs']);
});

test('a brand-new account takes everything on the device', () => {
  const merged = mergeContent(EMPTY_BASE, flatContent(defaultData), {routines: [], tasks: [], rewards: [], focusPresets: [], notes: []});
  assert.equal(merged.tasks.length, 7);
  assert.deepEqual(merged.routines, Object.keys(defaultData.routines));
});

test('only changes to stored fields count, and the base belongs to one account', () => {
  const data = {...app(), cloudBase: {user: 'u', ...base}};
  assert.equal(contentChanged(data, 'u'), false);
  assert.equal(contentChanged(data, 'someone else'), true);
  data.routines.M[0].cloudId = 'x';
  assert.equal(contentChanged(data, 'u'), false);
  data.routines.M.pop();
  assert.equal(contentChanged(data, 'u'), true);
});

test('values the database would refuse are brought within its limits', () => {
  const {tasks, rewards, focusPresets} = flatContent({
    routines: {M: [{id: 1, name: ' ' + 'x'.repeat(300), priority: '?', difficulty: undefined}]},
    rewards: [{id: 'r', name: '', cost: 0, timeLimit: -5}], focusPresets: [{id: 'p', name: 'P', work: 999, break: 99, rounds: 0}]
  });
  assert.equal(tasks[0].id, '1');
  assert.equal(tasks[0].name.length, 160);
  assert.deepEqual([tasks[0].priority, tasks[0].difficulty], ['medium', 'easy']);
  assert.deepEqual([rewards[0].name, rewards[0].cost, rewards[0].timeLimit], ['Untitled', 1, null]);
  assert.deepEqual([focusPresets[0].work, focusPresets[0].break, focusPresets[0].rounds], [180, 60, 1]);
});

test('a damaged base is dropped, a good one survives saving', () => {
  const good = {user: 'u', ...base};
  assert.deepEqual(normalizeData({cloudBase: good}).cloudBase, good);
  assert.equal(normalizeData({cloudBase: {user: 'u'}}).cloudBase, null);
  assert.equal(normalizeData({}).cloudBase, null);
});

test('planned weekdays travel both ways, also back to "every day"', () => {
  const days = (list, over = {}) => flat({routines: {M: [habit('a', 'a', list ? {days: list} : {}), habit('b')]}, ...over});
  const mwf = snapshot(days([1, 3, 5]));
  assert.notEqual(mwf.tasks.a, base.tasks.a);
  // Changed there, taken over here; and set back to every day there.
  assert.deepEqual(mergeContent(base, flat(), days([1, 3, 5])).tasks[0].days, [1, 3, 5]);
  assert.equal(mergeContent(mwf, days([1, 3, 5]), flat()).tasks[0].days, undefined);
  // Set back to every day here.
  assert.equal(mergeContent(mwf, flat(), days([1, 3, 5])).tasks[0].days, undefined);
});

test('an account that cannot store weekdays yet: they stay on this device, and are sent once it can', () => {
  const data = app({rules: 1, routines: {M: [habit('a', 'a', {days: [1, 3]}), habit('b')]}});
  data.cloudBase = {user: 'u1', ...base};
  assert.equal(contentChanged(data, 'u1'), false, 'nothing it could send');
  const kept = contentData(mergeContent(base, flatContent(data), flat()));
  assert.deepEqual(kept.routines.M[0].days, [1, 3]);
  assert.equal('ownDays' in kept.routines.M[0], false);
  data.rules = 2;
  assert.equal(contentChanged(data, 'u1'), true);
  assert.deepEqual(mergeContent(base, flatContent(data), flat()).tasks[0].days, [1, 3]);
});
