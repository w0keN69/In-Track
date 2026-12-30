import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeData} from '../data/defaults.js';
import {GEAR, SLOTS, RANK_ITEMS, RANK_SETS, canBuy, gearIn, ownsSet, wearsSet} from '../services/gear.js';
import {buyCloudGear} from '../services/cloudGear.js';
import {defaultAvatar, setAvatarField} from '../services/avatar.js';
import {xpAtLevel} from '../services/game.js';
import {grantRankGear, rankModel} from '../services/runner.js';
import {syncRunner, runnerChanged} from '../services/runnerSync.js';
import {actions as gear, gearSections} from '../ui/screens/shopGear.js';
import {actions as preview, drawRankModel, rankCards, rankDetail} from '../ui/runner/rankCards.js';
import {paintHat, paintGlasses, kitPattern} from '../ui/runner/gearArt.js';
import {paintHeld, GRIP} from '../ui/runner/holdArt.js';
import {drawGearTrail} from '../ui/runner/trails.js';

const paid = {owned: ['crown', 'future-id'], worn: {hats: 'crown'}};
const at = (level, bestStreak = 0) => normalizeData({xp: xpAtLevel(level), bestStreak, coins: 76, runner: paid});
const worn = set => Object.fromEntries(set.items.map(g => [g.slot, g.id]));

test('rank grants catch up, survive undo and never charge or change equipped items', () => {
  for (const [level, streak, count] of [[1,29,0], [5,0,6], [9,0,6], [10,0,18], [19,29,18], [20,0,30], [1,30,30]]) {
    const d = at(level, streak);
    grantRankGear(d);
    assert.equal(d.runner.owned.length, count + 2);
    assert.deepEqual(d.runner.owned.slice(0, 2), paid.owned);
    assert.equal(d.runner.worn.hats, 'crown');
    assert.equal(d.coins, 76);
    assert.equal(d.xp, xpAtLevel(level));
    assert.deepEqual(normalizeData({...d, xp: 0, bestStreak: 0}).runner.owned, d.runner.owned);
  }
  const d = at(5);
  d.xp = xpAtLevel(10) - 1;
  grantRankGear(d);
  assert.equal(d.runner.owned.length, 8);
  d.xp++;
  grantRankGear(d);
  assert.equal(d.runner.owned.length, 20);
});

test('all 30 pieces are unique, fit valid slots, and stay out of both purchase paths', async () => {
  assert.equal(RANK_ITEMS.length, 30);
  const ids = [...GEAR, ...RANK_ITEMS].map(g => g.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(RANK_SETS.map(s => s.row).sort(), [0,1,2,3,4]);
  for (const set of RANK_SETS) {
    assert.deepEqual(set.items.map(g => g.slot), SLOTS.map(s => s.id));
    for (const item of set.items) {
      for (const [key, value] of Object.entries(item.dress)) {
        assert.equal(setAvatarField(defaultAvatar(), key, value)[key], value);
      }
      assert.ok(!gearIn(item.slot).includes(item));
      assert.ok(!canBuy(item.id, 1000, []).ok);
      await assert.rejects(buyCloudGear('test', item.id, () => assert.fail()), /not for sale/);
    }
  }
});

test('switching locked skins, modes and build never edits the player, even when a locked wear is requested', () => {
  const s = {data: at(5)}, ui = {shopTab: 'Locker'}, original = structuredClone(s.data);
  const api = {ui, store: {get: () => s}, save: () => assert.fail(), render() {},
    openSheet(name, data) { ui.sheet = name; ui.sheetData = data; }};
  const grid = rankCards(ui, s.data.runner, rankModel(s.data), {look: 'club', stage: 2});
  assert.equal((grid.match(/data-rank-row=/g) || []).length, 4);
  assert.match(grid, /Level 20 or a 30 day streak/);
  for (const set of RANK_SETS.slice(1)) {
    const el = {dataset: {row: String(set.row), look: set.rank, stage: '2'}};
    preview.inspectRank(el, null, api);
    preview.rankSkin(el, null, api);
    preview.rankMode({dataset: {mode: 'Run'}}, null, api);
    preview.rankStage({value: '4'}, null, api);
    const sheet = rankDetail({ui, s});
    assert.ok(sheet.includes(set.name));
    assert.match(sheet, /data-stage="4"/);
    assert.match(sheet, /data-mode="Run"/);
    assert.doesNotMatch(sheet, /wearRankSet/);
    gear.wearRankSet(el, null, api);
  }
  assert.deepEqual(s.data, original);
});

test('a streak skip earns every outfit. Only the Wear set action changes equipment', () => {
  const s = {data: at(1,30)}, ui = {tab: 'Shop', shopTab: 'Locker'};
  const api = {ui, store: {get: () => s, set() {}}, save() {}, render() {}, toast() {}};
  for (const set of RANK_SETS) {
    assert.ok(ownsSet(s.data.runner, set));
    gear.wearRankSet({dataset: {row: String(set.row)}}, null, api);
    assert.ok(wearsSet(s.data.runner, set));
    assert.deepEqual(s.data.runner.worn, worn(set));
    for (const {slot, id} of set.items) {
      ui.gearSlot = slot;
      assert.ok(gearSections({s,ui}, 'Locker').includes('gear-' + id));
      assert.ok(!gearSections({s,ui}, 'Shop').includes('gear-' + id));
    }
    ui.gearSlot = 'hats';
    gear.pickGear({dataset: {gear: 'crown'}}, null, api);
    assert.deepEqual(s.data.runner.worn, {...worn(set), hats: 'crown'});
    assert.equal(s.data.coins, 76);
  }
});

test('signed-in retry and second device retain rank-only unlocks and a mixed outfit', async () => {
  const device = data => {
    const s = {data};
    return {get: () => s, set: values => Object.assign(s, values)};
  };
  const a = device(at(10)), b = device(at(1));
  const row = {runner: {clubRelay: true, other: 'keep'}};
  let fail = true, writes = 0;
  const connect = async () => ({from: () => ({
    select: () => ({eq: () => ({maybeSingle: async () => ({data: row})})}),
    update: values => ({eq: async () => {
      if (fail) return {error: Error('offline')};
      row.runner = structuredClone(values.runner);
      writes++;
      return {};
    }})
  })});
  const sync = store => syncRunner({user: {id: 'player'}}, store, connect);
  await assert.rejects(sync(a), /offline/);
  assert.ok(runnerChanged(a.get().data, 'player'));
  fail = false;
  await sync(a);
  assert.equal(row.runner.marathonSets, true);
  assert.equal(row.runner.ironManSets, undefined);
  const d = a.get().data;
  d.bestStreak = 30;
  grantRankGear(d);
  assert.ok(runnerChanged(d, 'player'));
  d.runner.worn = {...worn(RANK_SETS[3]), kits: 'bib42'};
  await sync(a);
  assert.equal(row.runner.ironManSets, true);
  assert.equal(row.runner.owned, undefined);
  assert.equal(row.runner.other, 'keep');
  await sync(b);
  assert.deepEqual(b.get().data.runner.worn, d.runner.worn);
  assert.deepEqual(b.get().data.runner.owned, d.runner.owned);
  assert.ok(!runnerChanged(b.get().data, 'player'));
  await sync(b);
  assert.equal(writes, 2);
});

test('live headgear and props stay in frame, trails move, and model rows map to the approved poses', () => {
  for (const set of RANK_SETS) {
    const gear = worn(set);
    assert.equal(typeof kitPattern(gear.kits), 'function');
    for (let k = 0; k < 6; k++) {
      const y = [19,20,26,19,20,26][k];
      const points = [], put = (x,y) => points.push([x,y]);
      paintHeld(gear.holdables,k,put);
      assert.ok(points.some(([x,y]) => x === GRIP[k][0] && y === GRIP[k][1]));
      for (const [fn,id] of [[paintHat,gear.hats],[paintGlasses,gear.glasses]]) {
        const before = points.length;
        fn(id,50,y,k,put);
        assert.ok(points.length > before);
      }
      assert.ok(points.every(([x,y]) => x >= 0 && x < 96 && y >= 0 && y < 96));
    }
    function frame(t, grow) {
      const dots = [];
      drawGearTrail({fillRect: (...p) => dots.push(p)},gear.trails,88,50,t,grow);
      return dots;
    }
    assert.equal(frame(0,0).length, 0);
    assert.notDeepEqual(frame(0,1),frame(.2,1));
    for (const [mode,k] of [['Pose',13],['Stand',12],['Run',5]]) {
      const calls = [];
      drawRankModel({drawImage: (...a) => calls.push(a), fillRect() {}}, {}, set.row, 4, mode, 5);
      assert.deepEqual(calls.at(-1).slice(1,5), [k*104, ((set.row+1)*5+4)*104, 104, 104]);
    }
  }
});
