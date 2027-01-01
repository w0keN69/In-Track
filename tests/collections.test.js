import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {GEAR, RANK_ITEMS, SLOTS, TIERS, gearIn, noGear} from '../services/gear.js';
import {normalizeData} from '../data/defaults.js';
import {defaultAvatar} from '../services/avatar.js';
import {actions, gearSections} from '../ui/screens/shopGear.js';
import {paintGlasses, paintHat, kitPattern, hatHides} from '../ui/runner/gearArt.js';
import {paintHeld, GRIP} from '../ui/runner/holdArt.js';
import {shoePixels} from '../ui/runner/collectionArt.js';
import {drawGearTrail} from '../ui/runner/trails.js';

const pieces = GEAR.filter(g => g.collection);
const slot = id => pieces.filter(g => g.slot === id);
const sets = ['Koi Club','Neon Arcade','Savanna Sprint','Glacier Dash','Card Trick'];
const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

test('every new collection adds one separately priced item per slot without consuming a rank ID', () => {
  assert.equal(pieces.length, 30);
  assert.equal(new Set([...GEAR,...RANK_ITEMS].map(g => g.id)).size, GEAR.length + RANK_ITEMS.length);
  for (const s of SLOTS) {
    assert.deepEqual(slot(s.id).map(g => g.collection), sets);
    for (const g of slot(s.id)) {
      assert.equal(g.price, TIERS[g.tier].price);
      assert.ok(gearIn(s.id).includes(g) && !g.rank);
    }
  }
});

test('Shop try-on is free, a purchase is charged once and the Locker retains each choice', async () => {
  const avatar = defaultAvatar();
  const s = {data: normalizeData({coins: 50000, runner: {avatar, owned: ['crown'], worn: {hats:'crown'}}})};
  const ui = {shopTab: 'Shop'};
  const api = {ui, store: {get: () => s, set() {}}, render() {}, toast() {}, save() {},
    cloud: {ready: () => false, expected: () => false}};
  for (const g of pieces) {
    ui.gearSlot = g.slot;
    const before = structuredClone(s.data);
    assert.ok(gearSections({s,ui},'Shop').includes('id="gear-' + g.id + '"'));
    assert.ok(!gearSections({s,ui},'Locker').includes('id="gear-' + g.id + '"'));
    actions.pickGear({dataset:{gear:g.id}},null,api);
    assert.equal(ui.gearTry,g.id);
    assert.deepEqual(s.data,before);
    for (let i = 0; i < 2; i++) await actions.buyGear({dataset:{id:g.id}},null,api);
    assert.equal(s.data.coins,before.coins - g.price);
    assert.equal(ui.gearTry,null);
    assert.equal(s.data.runner.worn[g.slot],g.id);
    assert.equal(s.data.runner.owned.filter(id => g.id === id).length,1);
    assert.ok(gearSections({s,ui},'Locker').includes('id="gear-' + g.id + '"'));
  }
  const mixed = noGear();
  for (const [i,{id}] of SLOTS.entries()) {
    ui.gearSlot = id;
    mixed[id] = slot(id)[i%5].id;
    actions.pickGear({dataset:{gear:mixed[id]}},null,api);
  }
  const restored = normalizeData(JSON.parse(JSON.stringify(s.data)));
  assert.deepEqual(restored.runner.worn,mixed);
  assert.deepEqual(restored.runner.avatar,avatar);
  assert.ok(restored.runner.owned.includes('crown'));
});

test('new art fits all six frames, rotating footwear sits above the floor and prints are distinct', () => {
  const {anchors} = JSON.parse(read('public/runner/parts/parts.json'));
  for (const [k,[x,y]] of anchors.entries()) {
    for (const [name,paint] of [['hats',paintHat],['glasses',paintGlasses]]) {
      const stamps = new Set();
      for (const {id} of slot(name)) {
        const dots = [];
        paint(id,x,y,k,(...p) => dots.push(p));
        assert.ok(dots.length > 40 && dots.every(([u,v]) => u > 0 && v > 0 && u < 95 && v < 95),id);
        if (name === 'hats') assert.ok(Number.isFinite(hatHides(id)));
        stamps.add(JSON.stringify(dots));
      }
      assert.equal(stamps.size,5);
    }
    const soles = new Set();
    for (const {id} of slot('shoes')) {
      const pts = [];
      shoePixels(id,{x:50,y:93,angle:[5,20,20,76,160,76][k]*Math.PI/180},(...d) => pts.push(d),1);
      assert.ok(pts.length > 60 && pts.every(([,v]) => v <= 93));
      soles.add(JSON.stringify(pts));
    }
    assert.equal(soles.size,5);
  }
  const prints = slot('kits').map(({id}) => Array.from({length:480},(_,n) =>
    kitPattern(id)(n%16,Math.floor(n/16),0,29)).join(''));
  assert.equal(new Set(prints).size,5);
});

test('existing Phone and Rose clear new lenses during the upswing', () => {
  const {anchors} = JSON.parse(read('public/runner/parts/parts.json'));
  for (const [k,[x,y]] of anchors.entries()) for (const item of ['phone','rose']) {
    const hand = new Set();
    paintHeld(item,k,(u,v) => hand.add(u+96*v),5,true);
    assert.ok(hand.has(GRIP[k][0]+GRIP[k][1]*96));
    for (const {id} of slot('glasses')) {
      paintGlasses(id,x,y,k,(u,v) => assert.ok(!hand.has(u+96*v),[id,item,k].join(' ')));
    }
  }
});

test('all five trails animate, respect try-on growth and restore the canvas alpha', () => {
  const unique = new Set();
  for (const {id} of slot('trails')) {
    const sample = (t,grow) => {
      const p = [], g = {globalAlpha:.7, fillRect(...args) {p.push([this.fillStyle,...args]);}};
      drawGearTrail(g,id,90,30,t,grow);
      assert.equal(g.globalAlpha,.7);
      return p;
    };
    assert.equal(sample(.23,0).length,0);
    const full = sample(.23,1), small = sample(.23,.25);
    const min = dots => Math.min(...dots.map(p => p[1]));
    assert.ok(full.length > 20 && min(small) > min(full));
    assert.notDeepEqual(full,sample(.6,1));
    unique.add(JSON.stringify(full));
  }
  assert.equal(unique.size,5);
});

test('new art ships offline alongside matching entry versions', () => {
  const sw = read('sw.js'), page = read('index.html');
  const v = sw.match(/const CACHE = 'in-track-v(\d+)'/)[1];
  for (const file of ['collectionArt','collectionTrails']) {
    assert.ok(sw.includes("'./ui/runner/" + file + ".js'"));
  }
  for (const entry of ['app','intro']) assert.ok(page.includes('ui/'+entry+'.js?v='+v+'"'));
});
