// Stadium scene effects: sprint camera, dust and speed lines (ui/runner/effects.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import {sprintLevel, cameraFor, ease, addDust, stepDust, speedLines, rivalOffset, MAX_ZOOM} from '../ui/runner/effects.js';

test('sprintLevel: burst at the start, cruise, final push, then falling back', () => {
  assert.equal(sprintLevel({elapsed: 0, v: 0, st: 1}), 0);          // standing on the line
  const burst = sprintLevel({elapsed: 1, v: 5, st: 0.98});           // start burst
  const cruise = sprintLevel({elapsed: 10, v: 6, st: 0.6});
  assert.ok(cruise > 0 && cruise < 0.5);
  assert.ok(burst > cruise);
  assert.equal(sprintLevel({elapsed: 20, v: 6, st: 0.05}), burst);  // final push
  assert.equal(sprintLevel({elapsed: 10, v: 6, st: 0.6, sprint: 1}), 1);   // a perfect sprint is the biggest
  assert.ok(sprintLevel({elapsed: 10, v: 6, st: 0.6, sprint: 0.3}) >= burst);
  assert.equal(sprintLevel({elapsed: 23, v: 3, st: 0}), -1);        // stamina gone
});

test('cameraFor: zoom stays between 1 and the maximum, tired runners drop back', () => {
  assert.deepEqual(cameraFor(0), {zoom: 1, lead: 0});
  assert.equal(cameraFor(1).zoom, MAX_ZOOM);
  assert.ok(cameraFor(1).lead > 0);
  assert.equal(cameraFor(-1).zoom, 1);
  assert.ok(cameraFor(-1).lead < 0);
  assert.equal(cameraFor(5).zoom, MAX_ZOOM);
});

test('ease moves towards the target at the same speed for any frame rate', () => {
  assert.equal(ease(0, 1, 0), 0);
  let slow = 0, fast = 0;
  for (let i = 0; i < 30; i++) slow = ease(slow, 1, 1 / 30);
  for (let i = 0; i < 120; i++) fast = ease(fast, 1, 1 / 120);
  assert.ok(Math.abs(slow - fast) < 1e-9);
});

test('dust: limited in number, moves back with the track and disappears', () => {
  const puffs = [];
  addDust(puffs, 100, 120, 1, 500, () => 0.5);
  assert.ok(puffs.length > 0 && puffs.length < 50);
  const x = puffs[0].x, y = puffs[0].y;
  stepDust(puffs, 0.05, 5);
  assert.ok(puffs[0].x < x);
  assert.ok(puffs[0].y < y);
  for (let i = 0; i < 40; i++) stepDust(puffs, 0.05, 5);
  assert.equal(puffs.length, 0);
});

test('speedLines: none while cruising, more when sprinting', () => {
  assert.equal(speedLines(0, 100, 256).length, 0);
  assert.equal(speedLines(sprintLevel({elapsed: 10, v: 6, st: 0.6}), 100, 256).length, 0);
  assert.ok(speedLines(1, 100, 256).length > speedLines(0.6, 100, 256).length);
  assert.equal(speedLines(1, 100, 256, 4).length, 4);
});

test('rivalOffset: side by side when level, out of the picture when far apart', () => {
  assert.equal(rivalOffset(0, 500), 0);
  assert.ok(rivalOffset(5, 500) > 0 && rivalOffset(5, 500) < 60);
  assert.equal(rivalOffset(-5, 500), -rivalOffset(5, 500));
  assert.ok(rivalOffset(400, 500) >= 149);
});
