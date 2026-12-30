import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeData} from '../data/defaults.js';
import {CLUB_RELAY, GEAR, SLOTS, canBuy, gearIn, hasRelay, noGear} from '../services/gear.js';
import {buyCloudGear} from '../services/cloudGear.js';
import {xpAtLevel} from '../services/game.js';
import {grantRankGear} from '../services/runner.js';
import {runnerChanged, syncRunner} from '../services/runnerSync.js';
import {actions, gearSections, relayCard} from '../ui/screens/shopGear.js';
import {defaultAvatar, setAvatarField} from '../services/avatar.js';
import {GRIP, paintHeld} from '../ui/runner/holdArt.js';
import {paintGlasses, paintHat, kitPattern} from '../ui/runner/gearArt.js';
import {drawGearTrail} from '../ui/runner/trails.js';
import {newMoments, progressState} from '../services/insights.js';

const xp = xpAtLevel(5);
const set = Object.fromEntries(CLUB_RELAY.map(g => [g.slot, g.id]));
const paid = {owned: ['crown', 'emberhigh'], worn: {hats: 'crown', shoes: 'emberhigh'}};

test('Ember Relay unlocks once at Club, including existing and higher ranks, without auto-equipping', () => {
  const d = normalizeData({xp: xp - 1, coins: 123, runner: paid});
  assert.deepEqual(d.runner.owned, paid.owned);
  const before = progressState(d, {});
  d.xp++;
  const {worn} = d.runner;
  grantRankGear(d);
  grantRankGear(d);
  assert.ok(newMoments(before, progressState(d, {})).some(m => m.detail.includes('Ember Relay')));
  assert.equal(d.coins, 123);
  assert.equal(d.xp, xp);
  assert.deepEqual(d.runner.owned, [...paid.owned, ...Object.values(set)]);
  assert.deepEqual(d.runner.worn, {...noGear(), ...paid.worn});
  assert.equal(d.runner.worn, worn);
  assert.ok(hasRelay(normalizeData({...d, xp: 0}).runner));
  for (const state of [{xp}, {xp: xpAtLevel(10)}, {xp: xpAtLevel(20)}, {bestStreak: 30}]) {
    assert.ok(hasRelay(normalizeData(state).runner));
  }
  assert.ok(!hasRelay(normalizeData({bestStreak: 29}).runner));
});

test('six valid, rank-only items cannot enter either purchase path', async () => {
  assert.deepEqual(Object.keys(set), SLOTS.map(s => s.id));
  const ids = [...GEAR, ...CLUB_RELAY].map(g => g.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const g of CLUB_RELAY) {
    for (const [key, value] of Object.entries(g.dress)) {
      assert.equal(setAvatarField(defaultAvatar(), key, value)[key], value);
    }
    assert.ok(!gearIn(g.slot).includes(g));
    assert.equal(canBuy(g.id, 99999, []).ok, false);
    await assert.rejects(buyCloudGear('demo', g.id, () => assert.fail('must not contact cloud')), /not for sale/);
  }
});

test('Locker supports wear set, mixing, removing and ordinary Shop try-on', () => {
  const s = {data: normalizeData({coins: 321, runner: paid})};
  const ui = {tab: 'Shop', shopTab: 'Locker', gearSlot: 'shoes'};
  const api = {ui, store: {get: () => s, set() {}}, save() {}, render() {}, toast() {}};
  const pick = gear => actions.pickGear({dataset: {gear}}, null, api);
  assert.match(relayCard(s.data.runner), /Level 5/);
  actions.wearRelay(null, null, api);
  pick('relayhighs');
  assert.equal(s.data.runner.worn.shoes, 'emberhigh');
  assert.ok(!ui.gearTry);
  s.data.xp = xp;
  grantRankGear(s.data);
  assert.match(relayCard(s.data.runner), /Wear set/);
  for (const {id, slot} of CLUB_RELAY) {
    ui.gearSlot = slot;
    assert.ok(gearSections({s, ui}, 'Locker').includes('gear-' + id));
    assert.ok(!gearSections({s, ui}, 'Shop').includes('gear-' + id));
  }
  actions.wearRelay(null, null, api);
  assert.deepEqual(s.data.runner.worn, set);
  assert.match(relayCard(s.data.runner), /Wearing/);
  ui.gearSlot = 'hats';
  pick('crown');
  assert.equal(s.data.runner.worn.hats, 'crown');
  pick('');
  assert.deepEqual(s.data.runner.worn, {...set, hats: null});
  pick('clubcap');
  ui.shopTab = 'Shop';
  pick('beanie');
  assert.equal(ui.gearTry, 'beanie');
  assert.deepEqual(s.data.runner.worn, set);
  assert.equal(s.data.coins, 321);
});

test('account unlock survives a failed write, retry, another device and a lower current level', async () => {
  const device = d => {
    const s = {data: normalizeData(d)};
    return {get: () => s, set: patch => Object.assign(s, patch)};
  };
  const a = device({xp, runner: paid}), b = device({runner: {owned: ['phone']}});
  a.get().data.runner.worn = {...set};
  const row = {runner: null};
  let fail = true, writes = 0;
  const connect = async () => ({from: () => ({
    select: () => ({eq: () => ({maybeSingle: async () => ({data: row})})}),
    update: values => ({eq: async () => {
      if (fail) return {error: Error('offline')};
      writes++;
      row.runner = structuredClone(values.runner);
      return {};
    }})
  })});
  const sync = d => syncRunner({user: {id: 'player'}}, d, connect);
  await assert.rejects(sync(a), /offline/);
  assert.ok(runnerChanged(a.get().data, 'player'));
  fail = false;
  await sync(a);
  await sync(b);
  assert.deepEqual(b.get().data.runner.worn, set);
  assert.deepEqual(b.get().data.runner.owned, ['phone', ...Object.values(set)]);
  assert.ok(!runnerChanged(b.get().data, 'player'));
  assert.equal(row.runner.owned, undefined);
  await sync(b);
  assert.equal(writes, 1);
});

test('Club headwear and baton fit all six poses, and the ribbons move', () => {
  for (let k = 0; k < 6; k++) {
    for (const paint of [put => paintHat(set.hats, 48, 20, k, put),
      put => paintGlasses(set.glasses, 48, 20, k, put), put => paintHeld(set.holdables, k, put)]) {
      const points = [];
      paint((x, y) => points.push([x, y]));
      assert.ok(points.length);
      assert.ok(points.every(([x,y]) => x >= 0 && y >= 0 && x < 96 && y < 96));
      if (points.some(([,y]) => y > 28)) assert.ok(points.some(([x,y]) => x === GRIP[k][0] && y === GRIP[k][1]));
    }
  }
  assert.ok(kitPattern(set.kits)(9, 10, 0, 20));
  function frame(t, grow) {
    const dots = [];
    drawGearTrail({fillRect: (...p) => dots.push(p)}, set.trails, 80, 24, t, grow);
    return dots;
  }
  assert.equal(frame(0, 0).length, 0);
  assert.notDeepEqual(frame(0, 1), frame(0.2, 1));
});
