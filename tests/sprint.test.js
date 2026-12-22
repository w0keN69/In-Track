// Sprint button and rival: rules in services/sprint.js and services/runner.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import {SPRINTS, meterPosition, judgeTap, meterZones, sprintLength, sprintPower, cleanSprints} from '../services/sprint.js';
import {
  simulateRace, defaultRunner, normalizeRunner, recordRace, amendRace, rivalFor
} from '../services/runner.js';

const all = n => ({speed: n, stamina: n, strength: n, endurance: n});
const threeTaps = (time, q) => [0.2, 0.4, 0.6].map(k => ({t: k * time, q}));

test('the marker sweeps back and forth, faster for later sprints', () => {
  assert.equal(meterPosition(0), 0);
  assert.equal(meterPosition(0.5), 0.5);
  assert.equal(meterPosition(1), 1);
  assert.equal(meterPosition(1.5), 0.5);
  assert.equal(meterPosition(2), 0);
  assert.equal(meterPosition(-3), 0);
  assert.ok(meterPosition(0.3, 2) > meterPosition(0.3, 0));
});

test('judgeTap: gold in the middle, okay at the ends', () => {
  assert.equal(judgeTap(0.5), 'perfect');
  assert.equal(judgeTap(1.5), 'perfect');
  assert.equal(judgeTap(0.7), 'good');
  assert.equal(judgeTap(1), 'okay');
  assert.equal(judgeTap(0.62), 'perfect');   // a hair late still counts: screens lag
  const {perfect, good} = meterZones();
  assert.ok(Math.abs(perfect.left + perfect.width / 2 - 50) < 1e-9);
  assert.ok(good.width > perfect.width);
});

test('three perfect sprints add about 8 to 10%, for weak and strong runners', () => {
  for (const n of [1, 4, 7, 10, 15, 20]) {
    const plain = simulateRace(all(n), 0.5);
    const gain = q => simulateRace(all(n), 0.5, threeTaps(plain.time, q)).distance / plain.distance - 1;
    assert.ok(gain(1) > 0.08 && gain(1) <= 0.1, n + ': ' + gain(1));
    assert.ok(gain(0.65) < gain(1));
    assert.ok(gain(0.3) > 0 && gain(0.3) < gain(0.65));
  }
});

test('a sprint never changes the race time, the stamina or what was already run', () => {
  const plain = simulateRace(all(5), 0);
  const tap = {t: plain.time / 2, q: 1};
  const boosted = simulateRace(all(5), 0, [tap]);
  assert.equal(boosted.time, plain.time);
  assert.deepEqual(boosted.samples.map(s => s.st), plain.samples.map(s => s.st));
  const before = r => r.samples.filter(s => s.t <= tap.t);
  assert.deepEqual(before(boosted), before(plain));
  assert.ok(boosted.distance > plain.distance);
});

test('sprintPower ramps up, holds and ends', () => {
  const s = [{t: 10, q: 0.65}];
  const len = sprintLength(100);
  assert.equal(sprintPower(s, 10, 100), 0);
  assert.equal(sprintPower(s, 10 + len / 2, 100), 0.65);
  assert.equal(sprintPower(s, 10 + len, 100), 0);
});

test('cleanSprints repairs saved taps', () => {
  assert.deepEqual(cleanSprints('x'), []);
  assert.deepEqual(cleanSprints([null, {t: -1, q: 1}, {t: 2, q: 9}, {t: 'a', q: 1}]), [{t: 2, q: 1}]);
  assert.equal(cleanSprints(Array(9).fill({t: 1, q: 1})).length, SPRINTS);
});

test('rival: replays the best race exactly, also after a save and reload', () => {
  const r = defaultRunner();
  assert.equal(rivalFor(r.best, {build: all(1), form: 0, look: 'rookie', stage: 0}), null);
  const sprints = threeTaps(60, 1);
  const result = simulateRace(all(6), 0.4, sprints);
  recordRace(r, result, '2026-12-22', {build: all(6), form: 0.4, sprints, look: 'club', stage: 2});
  const saved = normalizeRunner(JSON.parse(JSON.stringify(r)));
  assert.deepEqual(saved, r);
  const rival = rivalFor(saved.best, {build: all(9), form: 1, look: 'pro', stage: 4});
  assert.deepEqual(rival.samples, result.samples);
  assert.equal(rival.look, 'club');
  assert.equal(rival.stage, 2);
});

test('rival: a best race saved before rivals existed still ends at its real distance and time', () => {
  const old = normalizeRunner({best: {distance: 700, time: 90, laps: 1, bestLap: 50, date: '2026-12-19'}});
  assert.equal(old.best.run, null);
  const rival = rivalFor(old.best, {build: all(3), form: 0, look: 'rookie', stage: 1});
  const last = rival.samples[rival.samples.length - 1];
  assert.ok(Math.abs(last.d - 700) < 1);
  assert.ok(Math.abs(last.t - 90) < 0.5);
});

test('amendRace replaces the race just saved and keeps the older best if it is still better', () => {
  const r = defaultRunner();
  const run = {build: all(1), form: 0, sprints: [], look: 'rookie', stage: 0};
  const race = distance => ({distance, time: 50, laps: 0, bestLap: null});
  recordRace(r, race(300), '2026-12-20', run);
  const best = r.best;

  // not a best at first, then a sprint makes it one
  assert.equal(recordRace(r, race(290), '2026-12-22', run), false);
  assert.equal(amendRace(r, {result: race(290), date: '2026-12-22', best}, race(310), run), true);
  assert.equal(r.best.distance, 310);
  assert.deepEqual(r.races.map(x => x.distance), [310, 300]);
  // a second tap: still one race in the log
  assert.equal(amendRace(r, {result: race(310), date: '2026-12-22', best}, race(320), run), true);
  assert.deepEqual(r.races.map(x => x.distance), [320, 300]);
  assert.equal(r.best.distance, 320);

  // the log no longer starts with that race (data was restored): leave it alone
  const copy = JSON.parse(JSON.stringify(r));
  assert.equal(amendRace(r, {result: race(999), date: '2026-12-22', best}, race(1000), run), null);
  assert.deepEqual(r, copy);
});
