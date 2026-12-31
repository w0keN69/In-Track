// Character creator: pure rules in services/avatar.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  defaultAvatar, normalizeAvatar, setAvatarField, randomAvatar, dressFor, tonesFor, layerPlan,
  faceDots, glassesDots, cleanHex, HAIR_STYLES, FACE_SHAPES, HEADWEAR, LOOK_KITS
} from '../services/avatar.js';
import {normalizeRunner, defaultRunner} from '../services/runner.js';

const parts = JSON.parse(readFileSync(new URL('../public/runner/parts/parts.json', import.meta.url)));

test('normalizeAvatar repairs anything into a valid character', () => {
  assert.deepEqual(normalizeAvatar(null), defaultAvatar());
  const a = normalizeAvatar({hair: 'afro', skin: 'c98559', hairColor: 'red', socks: 'yes', face: 'triangle', extra: 1});
  assert.equal(a.hair, 'afro');
  assert.equal(a.skin, '#C98559');
  assert.equal(a.hairColor, defaultAvatar().hairColor);
  assert.equal(a.socks, false);
  assert.equal(a.face, 'oval');
  assert.equal('extra' in a, false);
});

test('setAvatarField only accepts allowed values and never changes the input', () => {
  const a = defaultAvatar();
  assert.equal(setAvatarField(a, 'hair', 'mohawk').hair, 'mohawk');
  assert.equal(setAvatarField(a, 'hair', '<script>').hair, a.hair);
  assert.equal(setAvatarField(a, 'topColor', '#2f6bf0').topColor, '#2F6BF0');
  assert.equal(setAvatarField(a, 'spikes', 'true').spikes, true);
  assert.equal(setAvatarField(a, 'nope', 'x').nope, undefined);
  assert.equal(a.hair, 'lowtail');
  assert.equal(cleanHex('#12345'), null);
});

test('randomAvatar always gives a valid character', () => {
  let seed = 1;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 50; i++) {
    const a = randomAvatar(rand);
    assert.deepEqual(normalizeAvatar(a), a);
  }
});

test('looks put their kit on your character but keep your face and hair', () => {
  const me = {...defaultAvatar(), hair: 'afro', skin: '#5C3420'};
  const pro = dressFor(me, 'pro');
  assert.equal(pro.hair, 'afro');
  assert.equal(pro.skin, '#5C3420');
  assert.equal(pro.topColor, LOOK_KITS.pro.topColor);
  assert.equal(pro.trail, 'streaks');
  assert.equal(dressFor(me, 'rookie').trail, null);
});

test('tonesFor matches the art script colour maths', () => {
  // runner3.ramp('#C98559'): hi = mix(base, RIM, .42), sh = mix(base, SHADE, .45), line = mix(base, INK, .7)
  const t = tonesFor('#C98559');
  assert.deepEqual(t[1], [201, 133, 89]);
  assert.deepEqual(t[0], [223, 163, 102]);
  assert.deepEqual(t[2], [142, 77, 55]);
  assert.deepEqual(t[3], [79, 45, 30]);
  assert.equal(t.length, parts.tones.length);
});

test('every layer row the creator can ask for exists in parts.json', () => {
  const options = [];
  for (const hair of HAIR_STYLES) for (const face of FACE_SHAPES) for (const headwear of HEADWEAR) {
    options.push({...defaultAvatar(), hair: hair.id, face: face.id, headwear: headwear.id});
  }
  for (const top of ['singlet', 'tee']) for (const bottoms of ['race', 'shorts', 'tights']) for (const socks of [true, false]) {
    options.push({...defaultAvatar(), top, bottoms, socks, wristband: socks, spikes: true, topDesign: socks ? 'bib' : 'stripe'});
  }
  for (const a of options) for (let stage = 0; stage < 5; stage++) {
    for (const [name, label] of layerPlan(a, stage)) {
      if (name === 'FACE' || name === 'GLASSES') continue;
      assert.ok(parts.layers[name], 'missing layer ' + name);
      assert.ok(label in parts.layers[name].rows, `missing row ${label} in ${name}`);
    }
  }
});

test('profile features stay inside the cell and align with the eye, nose and mouth', () => {
  const a = defaultAvatar();
  const dots = faceDots(a, 50, 19, false);
  assert.deepEqual(dots.filter(p => p.c === a.eyeColor), [
    {x: 54, y: 18, c: a.eyeColor}, {x: 54, y: 19, c: a.eyeColor}
  ]);
  assert.ok(dots.some(p => p.x === 57 && p.y === 20 && p.c === 'skinBase'));
  assert.deepEqual(dots.filter(p => p.y === 23 && p.c === 'skinLine').map(p => p.x), [54,55,56]);
  for (const extra of [{facialHair: 'beard'}, {glasses: 'round'}, {mouth: 'tongue'}]) {
    const b = {...a, ...extra};
    for (const d of [...faceDots(b, 50, 19, true), ...glassesDots(b, 50, 19)]) {
      assert.ok(d.x >= 0 && d.x < 96 && d.y >= 0 && d.y < 96);
    }
  }
});

test('runner data keeps a saved character and old saves have none yet', () => {
  assert.equal(defaultRunner().avatar, null);
  assert.equal(normalizeRunner({}).avatar, null);
  assert.equal(normalizeRunner({avatar: {hair: 'bun'}}).avatar.hair, 'bun');
});
