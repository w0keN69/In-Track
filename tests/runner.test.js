// Track runner mini game: pure rules in services/runner.js and runnerModel.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultRunner, normalizeRunner, trainingPoints, bodyStage, lookModel, rankModel, activeLook, LOOKS,
  buildCost, fitBuild, checkBuild, simulateRace, sampleAt, recordRace, formatRaceTime, formatDistance, LAP_M, raceTip
} from '../services/runner.js';
import {runnerModel} from '../ui/viewModel.js';
import {defaultData, clone, normalizeData} from '../data/defaults.js';
import {xpAtLevel} from '../services/game.js';

const all = n => ({speed: n, stamina: n, strength: n, endurance: n});

test('normalizeRunner repairs missing and broken data', () => {
  assert.deepEqual(normalizeRunner(null), defaultRunner());
  assert.deepEqual(normalizeRunner('x'), defaultRunner());
  const r = normalizeRunner({look: 'nope', build: {speed: 99, stamina: -4, strength: 'abc'}, races: [null, {distance: '120', laps: 1.7}], best: {distance: 50}});
  assert.equal(r.look, 'rookie');
  assert.deepEqual(r.build, {speed: 20, stamina: 1, strength: 1, endurance: 1});
  assert.equal(r.races.length, 1);
  assert.equal(r.races[0].distance, 120);
  assert.equal(r.races[0].laps, 1);
  assert.equal(r.best.distance, 50);
});

test('normalizeData keeps old saves working and adds a runner', () => {
  const old = clone(defaultData);
  delete old.runner;
  old.xp = 40; old.coins = 12;
  const d = normalizeData(old);
  assert.deepEqual(d.runner, defaultRunner());
  assert.equal(d.xp, 40);
  assert.equal(d.coins, 12);
  // an existing runner survives a round trip
  const saved = normalizeData({...old, runner: {look: 'club', build: all(5)}});
  assert.equal(saved.runner.look, 'club');
  assert.equal(saved.runner.build.speed, 5);
});

test('trainingPoints: checks, focus blocks, full days and streak milestones', () => {
  const data = {focusSessions: [{}, {}], history: [{streak: 1}, {streak: 3}, {streak: 7}]};
  const completed = {'2026-12-01_a': true, '2026-12-01_b': true, '2026-12-02_a': true, '2026-12-03_x': false};
  // 3 checks + 2 focus + 3 full days * 2 + streak 3 (+1) + streak 7 (+2)
  assert.equal(trainingPoints(data, completed), 3 + 2 + 6 + 3);
  assert.equal(trainingPoints({}, {}), 0);
});

test('bodyStage thresholds', () => {
  assert.equal(bodyStage(0), 0);
  assert.equal(bodyStage(29), 0);
  assert.equal(bodyStage(30), 1);
  assert.equal(bodyStage(100), 2);
  assert.equal(bodyStage(250), 3);
  assert.equal(bodyStage(499), 3);
  assert.equal(bodyStage(500), 4);
  assert.equal(bodyStage(5000), 4);
});

test('looks unlock by level, Blaze also by a 30 day streak', () => {
  const at = level => ({xp: xpAtLevel(level), streak: 0, history: []});
  const unlocked = d => lookModel(d).filter(l => l.unlocked).map(l => l.id);
  assert.deepEqual(unlocked(at(1)), ['rookie']);
  assert.deepEqual(unlocked(at(5)), ['rookie', 'club']);
  assert.deepEqual(unlocked(at(10)), ['rookie', 'club', 'pro']);
  assert.deepEqual(unlocked(at(20)), ['rookie', 'club', 'pro', 'blaze']);
  assert.deepEqual(unlocked({...at(1), history: [{streak: 30}]}), ['rookie', 'blaze']);
  // a chosen look that is not unlocked falls back to Rookie
  assert.equal(activeLook({...at(1), runner: {look: 'pro'}}), 'rookie');
  assert.equal(activeLook({...at(10), runner: {look: 'pro'}}), 'pro');
});

test('ranks: Rookie, Club, Marathon, Iron Man Runner, ids kept for saved data', () => {
  assert.deepEqual(LOOKS.map(l => l.name), ['Rookie Runner', 'Club Runner', 'Marathon Runner', 'Iron Man Runner']);
  assert.deepEqual(LOOKS.map(l => l.id), ['rookie', 'club', 'pro', 'blaze']);
});

test('rankModel gives the current rank and progress to the next', () => {
  const at = (level, extraXp = 0, streak = 0) => ({xp: xpAtLevel(level) + extraXp, streak, history: []});
  let r = rankModel(at(1));
  assert.equal(r.current.name, 'Rookie Runner');
  assert.equal(r.current.number, 1);
  assert.equal(r.total, 4);
  assert.equal(r.next.name, 'Club Runner');
  assert.equal(r.next.levelsLeft, 4);
  assert.equal(r.next.pct, 0);
  // halfway (by XP) from level 5 to level 10
  const half = (xpAtLevel(10) - xpAtLevel(5)) / 2;
  r = rankModel({xp: xpAtLevel(5) + half, streak: 0, history: []});
  assert.equal(r.current.name, 'Club Runner');
  assert.equal(r.next.name, 'Marathon Runner');
  assert.equal(r.next.pct, 50);
  // Iron Man: level 20, or a 30 day streak counts as progress too
  r = rankModel(at(10, 0, 15));
  assert.equal(r.next.name, 'Iron Man Runner');
  assert.equal(r.next.pct, 50);
  r = rankModel(at(20));
  assert.equal(r.current.name, 'Iron Man Runner');
  assert.equal(r.next, null);
  // a 30 day streak alone jumps to Iron Man
  assert.equal(rankModel({...at(1), history: [{streak: 30}]}).current.name, 'Iron Man Runner');
});

test('fitBuild trims the highest stats when points drop', () => {
  assert.equal(buildCost(all(1)), 0);
  assert.equal(buildCost(all(5)), 16);
  const fitted = fitBuild({speed: 10, stamina: 4, strength: 1, endurance: 1}, 6);
  assert.equal(buildCost(fitted), 6);
  assert.equal(fitted.stamina, 4);
  assert.equal(fitted.speed, 4);
  assert.deepEqual(fitBuild(all(3), 100), all(3));
});

test('checkBuild: budget and once-a-day re-spread', () => {
  assert.equal(checkBuild(all(5), all(1), 10).ok, false);
  const up = checkBuild({...all(1), speed: 5}, all(1), 10, '2026-12-18', '2026-12-18');
  assert.equal(up.ok, true);
  assert.equal(up.respec, false);
  const down = {...all(1), stamina: 5};
  const current = {...all(1), speed: 5};
  assert.equal(checkBuild(down, current, 10, '2026-12-18', '2026-12-17').ok, true);
  assert.equal(checkBuild(down, current, 10, '2026-12-18', '2026-12-17').respec, true);
  assert.equal(checkBuild(down, current, 10, '2026-12-18', '2026-12-18').ok, false);
});

test('simulateRace: better stats and better form run further', () => {
  const rookie = simulateRace(all(1));
  const mid = simulateRace(all(10));
  const top = simulateRace(all(20));
  assert.ok(rookie.distance > 0);
  assert.ok(mid.distance > rookie.distance);
  assert.ok(top.distance > mid.distance);
  assert.equal(top.laps, Math.floor(top.distance / LAP_M));
  assert.equal(top.lapTimes.length, top.laps);
  assert.ok(simulateRace(all(5), 1).distance > simulateRace(all(5), 0).distance);
  // the runner ends standing still and stamina only goes down
  const last = mid.samples[mid.samples.length - 1];
  assert.equal(last.v, 0);
  assert.ok(mid.samples.every((s, i) => i === 0 || s.st <= mid.samples[i - 1].st));
  // same build, same race
  assert.deepEqual(simulateRace(all(7)), simulateRace(all(7)));
});

test('sampleAt interpolates and clamps', () => {
  const s = [{t: 0, d: 0, v: 0, st: 1}, {t: 0.25, d: 1, v: 4, st: 0.5}];
  assert.deepEqual(sampleAt(s, -1), s[0]);
  assert.equal(sampleAt(s, 0.125).d, 0.5);
  assert.deepEqual(sampleAt(s, 9), s[1]);
});

test('recordRace keeps the longest race and a short log', () => {
  const r = defaultRunner();
  assert.equal(recordRace(r, {distance: 300, time: 50, laps: 0, bestLap: null}, '2026-12-18'), true);
  assert.equal(recordRace(r, {distance: 200, time: 40, laps: 0, bestLap: null}, '2026-12-18'), false);
  assert.equal(r.best.distance, 300);
  assert.equal(r.races.length, 2);
  for (let i = 0; i < 30; i++) recordRace(r, {distance: 1, time: 1, laps: 0});
  assert.equal(r.races.length, 20);
});

test('formatting', () => {
  assert.equal(formatRaceTime(65.34), '1:05.3');
  assert.equal(formatRaceTime(null), '–');
  assert.equal(formatDistance(840.4), '840 m');
  assert.equal(formatDistance(1250), '1.25 km');
});

test('runnerModel: points, free points, form and stage', () => {
  const data = {...clone(defaultData), xp: 0, routines: {M: [{id: 'a'}, {id: 'b'}]}, focusSessions: [], history: [],
    runner: {look: 'rookie', build: {...all(1), speed: 2}}};
  const m = runnerModel(data, {'2026-12-18_a': true}, '2026-12-18');
  assert.equal(m.points, 1);
  assert.equal(m.used, 1);
  assert.equal(m.free, 0);
  assert.equal(m.form, 0.5);
  assert.equal(m.stage, 0);
  assert.equal(m.stats.length, 4);
  // never changes XP or coins
  assert.equal(data.xp, 0);
  assert.equal(data.coins, 0);
});

test('raceTip points at the change that adds the most distance', () => {
  // Points to spend beat a small form bonus, and stamina helps a new runner most.
  const tip = raceTip(all(5), 1, 4);
  assert.equal(tip.kind, 'points');
  const best = simulateRace({...all(5), [tip.stat]: 9}, 1).distance - simulateRace(all(5), 1).distance;
  assert.equal(tip.metres, best);
  assert.equal(raceTip(all(20), 0.5).kind, 'form');
  assert.equal(raceTip(all(20), 1), null);
  assert.equal(raceTip(all(3), 1).kind, 'next');
});

test('a fully trained runner has no free points to show', () => {
  const data = {...clone(defaultData), runner: {...defaultRunner(), build: all(20)}};
  const completed = Object.fromEntries(Array.from({length: 200}, (_, i) => ['2026-01-01_h' + i, true]));
  const m = runnerModel(data, completed);
  assert.equal(m.maxed, true);
  assert.equal(m.free, 0);
});
