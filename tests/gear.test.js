import test from 'node:test';
import assert from 'node:assert/strict';
import {access, readFile} from 'node:fs/promises';
import {SHOES, footPose, shoeMiddle} from '../ui/runner/shoeDetail.js';
import {GEAR, PICTURES, SLOTS, TIERS, BAREFOOT, canBuy, cleanOwned, cleanWorn, dressGear, gearIn, gearItem, noGear} from '../services/gear.js';
import {FIELD_KIND, defaultAvatar, dressFor, setAvatarField} from '../services/avatar.js';
import {GRIP, paintHeld} from '../ui/runner/holdArt.js';
import {normalizeRunner} from '../services/runner.js';
import {normalizeData} from '../data/defaults.js';
import {addOwnedGear} from '../services/cloudLink.js';
import {buyCloudGear, isGearRow, loadOwnedGear} from '../services/cloudGear.js';

test('every section sells something at each price, and ids are unique', () => {
  assert.equal(new Set(GEAR.map(g => g.id)).size, GEAR.length);
  for (const slot of SLOTS) {
    assert.deepEqual([...new Set(gearIn(slot.id).map(g => g.price))].sort((a, b) => a - b), Object.values(TIERS).map(t => t.price), slot.id);
  }
});

test('every held item is drawn on all 6 run frames, inside the picture where the hand is', () => {
  for (const g of gearIn('holdables')) for (let k = 0; k < 6; k++) {
    const dots = [];
    paintHeld(g.id, k, (x, y) => dots.push([x, y]), 5);
    assert.ok(dots.length > 100, g.id);
    assert.ok(dots.every(([x, y]) => x >= 0 && x < 96 && y >= 0 && y < 96), `${g.id} is cut off on frame ${k}`);
    assert.ok(dots.some(([x, y]) => Math.abs(x - GRIP[k][0]) < 3 && Math.abs(y - GRIP[k][1]) < 3), `${g.id} misses the hand on frame ${k}`);
  }
});

test('drawn pictures belong to an item, exist and are saved for offline use', async () => {
  const sw = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
  for (const [id, path] of Object.entries(PICTURES)) {
    assert.ok(gearItem(id), id);
    await access(new URL('../' + path, import.meta.url));
    assert.ok(sw.includes(`'./${path}'`), path);
  }
});

test('shoes worn in full detail belong to an item and are saved for offline use', async () => {
  const sw = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
  for (const [id, {src}] of Object.entries(SHOES)) {
    assert.equal(gearItem(id)?.slot, 'shoes', id);
    await access(new URL('../' + src, import.meta.url));
    assert.ok(sw.includes(`'./${src}'`), src);
    assert.deepEqual([SHOES[id].near.length, SHOES[id].far.length], [6, 6]);
  }
});

test('a detailed shoe follows the foot', () => {
  const sole = Array.from({length: 10}, (_, i) => [20 + i, 90]);
  const flat = footPose(sole, [[21, 84], [22, 84]]);
  assert.ok(Math.abs(flat.angle) < 1e-9);
  assert.deepEqual([flat.x, flat.y], [25, 91]);              // middle of the foot, under the sole
  const down = footPose(Array.from({length: 10}, (_, i) => [40, 60 + i]), [[34, 61]]);
  assert.ok(Math.abs(down.angle - Math.PI / 2) < 1e-9);      // toes pointing down
  assert.equal(footPose([], []), null);

  const below = SHOES.emberhigh.sole;
  const middle = shoeMiddle('emberhigh', 'near', 4, {x: 0, y: 0});   // heel kick: the sole faces up
  assert.ok(middle.y > below * 0.9 && middle.x > 0);
});

test('gear only changes character fields that exist, to allowed values', () => {
  for (const g of GEAR) for (const [key, value] of Object.entries(g.dress)) {
    assert.ok(FIELD_KIND[key], g.id + ' changes unknown field ' + key);
    assert.equal(setAvatarField(defaultAvatar(), key, value)[key], value, g.id + '.' + key);
  }
});

test('buying needs enough coins and is only offered once', () => {
  const {price} = gearItem('hightop');
  assert.deepEqual(canBuy('hightop', price, []), {ok: true, owned: false, short: 0});
  assert.deepEqual(canBuy('hightop', price - 1, []), {ok: false, owned: false, short: 1});
  assert.deepEqual(canBuy('hightop', 9999, ['hightop']), {ok: false, owned: true, short: 0});
  assert.equal(canBuy('nope', 9999, []).ok, false);
});

test('saved gear is repaired: only owned items in the right section are worn', () => {
  assert.deepEqual(cleanOwned(['crown', 'crown', 5, null, 'from-a-newer-app']), ['crown', 'from-a-newer-app']);
  const worn = cleanWorn({hats: 'crown', shoes: 'crown', trails: 'rainbow'}, ['crown']);
  assert.deepEqual(worn, {...noGear(), hats: 'crown'});
});

test('old saves without gear load, and bought gear survives normalizeData', () => {
  assert.deepEqual(normalizeRunner({look: 'rookie'}).owned, []);
  const runner = normalizeData({runner: {owned: ['beanie'], worn: {hats: 'beanie'}}}).runner;
  assert.deepEqual(runner.owned, ['beanie']);
  assert.equal(runner.worn.hats, 'beanie');
});

test('gear goes over the outfit and leaves the character alone', () => {
  const me = {...defaultAvatar(), headwear: 'cap', glasses: 'round'};
  const before = JSON.stringify(me);
  const a = dressGear(dressFor(me, 'blaze'), {...noGear(), hats: 'beanie', glasses: 'hearts', trails: 'stars', kits: 'galaxy'});
  assert.equal(a.headwear, 'none');
  assert.equal(a.glasses, 'none');
  assert.equal(a.trail, null);
  assert.equal(a.topColor, gearItem('galaxy').dress.topColor);
  assert.equal(JSON.stringify(me), before);
  assert.equal(dressGear(dressFor(me, 'blaze'), null).trail, 'flame');
  assert.equal(dressGear({spikes: true}, {shoes: BAREFOOT}).spikes, false);
});

test('gear from the account is added, never taken away', () => {
  const data = {runner: {owned: ['beanie']}};
  addOwnedGear(data, ['crown', 'beanie']);
  assert.deepEqual(data.runner.owned, ['beanie', 'crown']);
  addOwnedGear(data, []);
  assert.deepEqual(data.runner.owned, ['beanie', 'crown']);
});

// ---------------------------------------------------------------------------
// Buying through the account, against a small stand-in for the database
// ---------------------------------------------------------------------------

function fakeCloud({coins, loseAnswer = false}) {
  const db = {coins, rewards: [], reward_redemptions: []};
  const from = table => {
    const filters = [];
    let change = null, one = false;
    const query = {
      select: () => query,
      eq: (key, value) => (filters.push(r => r[key] === value), query),
      like: (key, value) => (filters.push(r => String(r[key]).startsWith(value.slice(0, -1))), query),
      in: (key, values) => (filters.push(r => values.includes(r[key])), query),
      limit: () => query,
      maybeSingle: () => (one = true, query),
      update: values => (change = values, query),
      upsert: ([row]) => {
        const old = db[table].find(r => r.user_id === row.user_id && r.local_id === row.local_id);
        if (old) Object.assign(old, row);
        else db[table].push({id: 'row' + db[table].length, ...row});
        return Promise.resolve({data: null, error: null});
      },
      then: done => {
        const rows = db[table].filter(r => filters.every(f => f(r)));
        if (change) rows.forEach(r => Object.assign(r, change));
        return Promise.resolve({data: one ? rows[0] || null : rows, error: null}).then(done);
      }
    };
    return query;
  };
  const rpc = async (name, {p_reward_id: id}) => {
    assert.equal(name, 'redeem_reward');
    const reward = db.rewards.find(r => r.id === id && r.active);
    if (!reward) return {error: new Error('Reward not found')};
    if (db.coins < reward.coin_cost) return {error: new Error('Not enough coins')};
    db.coins -= reward.coin_cost;
    db.reward_redemptions.push({id: 'paid' + db.reward_redemptions.length, user_id: reward.user_id, reward_id: id});
    if (loseAnswer) { loseAnswer = false; return {error: new Error('Failed to fetch')}; }
    return {data: {cost: reward.coin_cost}, error: null};
  };
  return {db, connect: async () => ({from, rpc})};
}

test('the account pays once and remembers what it bought', async () => {
  const {db, connect} = fakeCloud({coins: 300});
  assert.deepEqual(await buyCloudGear('me', 'hightop', connect), {cost: 250});
  assert.equal(db.coins, 50);
  assert.equal(db.rewards[0].active, false, 'the row is switched off again');
  assert.ok(isGearRow(db.rewards[0].local_id));
  assert.deepEqual(await loadOwnedGear('me', connect), ['hightop']);
  assert.deepEqual(await loadOwnedGear('someone else', connect), []);
});

test('a lost answer never makes the player pay twice', async () => {
  const {db, connect} = fakeCloud({coins: 600, loseAnswer: true});
  await assert.rejects(buyCloudGear('me', 'hightop', connect), /Failed to fetch/);
  assert.deepEqual(await buyCloudGear('me', 'hightop', connect), {cost: 0});
  assert.equal(db.coins, 350);
});

test('too few coins: nothing is bought and the row is off', async () => {
  const {db, connect} = fakeCloud({coins: 10});
  await assert.rejects(buyCloudGear('me', 'crown', connect), /Not enough coins/);
  assert.equal(db.coins, 10);
  assert.equal(db.rewards[0].active, false);
  assert.deepEqual(await loadOwnedGear('me', connect), []);
});

test('account purchases for every new piece survive a retry and reload by stable gear id', async () => {
  const pieces = GEAR.filter(item => item.collection);
  const {db, connect} = fakeCloud({coins: pieces.reduce((n, item) => n + item.price, 0)});
  for (const {id, price} of pieces) {
    assert.deepEqual(await buyCloudGear('me', id, connect), {cost: price});
    assert.deepEqual(await buyCloudGear('me', id, connect), {cost: 0});
  }
  assert.equal(db.coins, 0);
  assert.deepEqual(await loadOwnedGear('me', connect), pieces.map(g => g.id));
  assert.deepEqual(await loadOwnedGear('other', connect), []);
});
