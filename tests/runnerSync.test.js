// The runner on several devices: a change follows the player, nothing made is lost.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeRunner, runnerChanged, syncRunner} from '../services/runnerSync.js';
import {normalizeRunner} from '../services/runner.js';
import {defaultAvatar} from '../services/avatar.js';
import {normalizeData} from '../data/defaults.js';

const USER = {user: {id: 'u1'}};
const runner = (extra = {}) => normalizeRunner({avatar: defaultAvatar(), owned: ['crown', 'beanie'], ...extra});
const device = r => {
  let state = {data: normalizeData({runner: r}), completed: {}};
  return {get: () => state, set: patch => { state = {...state, ...patch}; }};
};

/** user_settings with one row. Like jsonb, it does not keep the order of keys. */
function fakeCloud({column = true, failUpdate = false} = {}) {
  const shuffle = v => v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, shuffle(x)])) : v;
  const db = {runner: null, writes: 0, failUpdate};
  const client = {from: () => ({
    select: () => ({eq: () => ({maybeSingle: async () => column ? {data: {runner: shuffle(db.runner)}} : {error: {code: '42703'}}})}),
    update: values => ({eq: async () => {
      if (db.failUpdate) return {error: new Error('Failed to fetch')};
      db.runner = JSON.parse(JSON.stringify(values.runner));
      db.writes++;
      return {error: null};
    }})
  })};
  return {db, connect: async () => client};
}

test('a new device gets the runner, its outfit, training and best race', async () => {
  const {db, connect} = fakeCloud();
  const phone = device(runner({worn: {hats: 'crown'}, build: {speed: 4}, best: {distance: 900, time: 60}}));
  await syncRunner(USER, phone, connect);
  assert.equal(runnerChanged(phone.get().data, 'u1'), false);
  const fresh = device({owned: ['crown']});
  assert.equal(await syncRunner(USER, fresh, connect), true);
  const got = fresh.get().data.runner;
  assert.deepEqual(got.avatar, phone.get().data.runner.avatar);
  assert.equal(got.worn.hats, 'crown');
  assert.equal(got.build.speed, 4);
  assert.equal(got.best.distance, 900);
  assert.equal(db.writes, 1, 'nothing to send back');
});

test('changes on two devices to different parts are both kept', async () => {
  const {connect} = fakeCloud();
  const a = device(runner()), b = device(runner());
  await syncRunner(USER, a, connect);
  await syncRunner(USER, b, connect);
  a.get().data.runner.worn.hats = 'crown';
  b.get().data.runner.build.speed = 3;
  assert.equal(runnerChanged(a.get().data, 'u1'), true);
  await syncRunner(USER, a, connect);
  await syncRunner(USER, b, connect);
  await syncRunner(USER, a, connect);
  for (const d of [a, b]) {
    assert.equal(d.get().data.runner.worn.hats, 'crown');
    assert.equal(d.get().data.runner.build.speed, 3);
  }
});

test('taking gear off is a change too', async () => {
  const {connect} = fakeCloud();
  const a = device(runner({worn: {hats: 'crown'}})), b = device(runner());
  await syncRunner(USER, a, connect);
  await syncRunner(USER, b, connect);
  a.get().data.runner.worn.hats = null;
  await syncRunner(USER, a, connect);
  await syncRunner(USER, b, connect);
  assert.equal(b.get().data.runner.worn.hats, null);
});

test('gear this device does not know as bought yet is not taken off in the account', async () => {
  const {db, connect} = fakeCloud();
  await syncRunner(USER, device(runner({worn: {hats: 'crown'}})), connect);
  const b = device(runner({owned: []}));
  await syncRunner(USER, b, connect);
  assert.equal(runnerChanged(b.get().data, 'u1'), false);
  b.get().data.runner.build.speed = 2;
  await syncRunner(USER, b, connect);
  assert.equal(db.runner.outfit.worn.hats, 'crown');
  b.get().data.runner.owned = ['crown'];
  await syncRunner(USER, b, connect);
  assert.equal(b.get().data.runner.worn.hats, 'crown');
});

test('first meeting: the training furthest along and the longest race win, and no character never erases one', () => {
  const cloud = mergeRunner(null, runner({build: {speed: 2}, best: {distance: 500}}), null).saved;
  const met = mergeRunner(null, runner({avatar: null, build: {speed: 6}, best: {distance: 700}}), cloud);
  assert.ok(met.runner.avatar);
  assert.equal(met.runner.build.speed, 6);
  assert.deepEqual(met.pushed.sort(), ['best', 'training']);
  // After importing a backup this device's version wins ({user} without fingerprints), but not an empty one.
  assert.ok(mergeRunner({user: 'u1'}, runner({avatar: null}), cloud).runner.avatar);
});

test('a failed save is sent again later', async () => {
  const {db, connect} = fakeCloud({failUpdate: true});
  const a = device(runner());
  await assert.rejects(syncRunner(USER, a, connect));
  assert.equal(runnerChanged(a.get().data, 'u1'), true);
  db.failUpdate = false;
  await syncRunner(USER, a, connect);
  assert.equal(runnerChanged(a.get().data, 'u1'), false);
});

test('without the database column the runner simply stays on this device', async () => {
  const a = device(runner());
  assert.equal(await syncRunner(USER, a, fakeCloud({column: false}).connect), false);
  assert.equal(runnerChanged(a.get().data, 'u1'), false, 'and it is not tried at every save');
  assert.ok(a.get().data.runner.avatar);
});
