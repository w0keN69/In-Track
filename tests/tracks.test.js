// The stadium's colours: every theme has a complete track that belongs to it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {TRACKS, trackFor, mix} from '../ui/runner/tracks.js';
import {THEMES} from '../ui/theme.js';

/** {a: {b: ['#…']}} as [['a.b.0', '#…']], to compare palettes key by key. */
const flat = (value, path = '') => typeof value === 'string'
  ? [[path, value]]
  : Object.entries(value).flatMap(([key, v]) => flat(v, path ? path + '.' + key : key));

test('mix blends two colours', () => {
  assert.equal(mix('#000000', '#FFFFFF', 0), '#000000');
  assert.equal(mix('#000000', '#FFFFFF', 1), '#FFFFFF');
  assert.equal(mix('#102030', '#304050', 0.5), '#203040');
});

test('every theme has its own track, with every colour filled in', () => {
  assert.deepEqual(Object.keys(TRACKS).sort(), THEMES.map(t => t.id).sort());
  const keys = flat(TRACKS.ember).map(([key]) => key);
  for (const [id, track] of Object.entries(TRACKS)) {
    const colors = flat(track);
    assert.deepEqual(colors.map(([key]) => key), keys, id);
    for (const [key, color] of colors) assert.match(color, /^#[0-9A-F]{6}$/, `${id} ${key}`);
  }
  assert.equal(new Set(Object.values(TRACKS).map(t => t.lane.fill)).size, THEMES.length, 'no two tracks look the same');
});

test('white themes run on their main colour under a light sky', () => {
  const css = readFileSync(new URL('../ui/styles.css', import.meta.url), 'utf8');
  for (const {id} of THEMES.filter(t => t.family === 'white')) {
    const block = css.slice(css.indexOf(`\nhtml[data-theme="${id}"] {`));
    assert.equal(TRACKS[id].lane.fill, block.match(/--main: (#\w+);/)[1], id);
    assert.equal(TRACKS[id].sky.at(-1), '#FFFFFF', id);
  }
});

test('an unknown theme gets the original sunset', () => {
  assert.equal(trackFor('nope'), TRACKS.ember);
  assert.equal(trackFor(undefined), TRACKS.ember);
  assert.equal(trackFor('toString'), TRACKS.ember);
});
