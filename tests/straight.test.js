import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {LANE_EDGES, RUNNER_GROUND, RIVAL_LIFT, periodAt, rowStart, drawStraight} from '../ui/runner/straight.js';

test('shoe positions stay on lanes 3 and 2, clear of the paint', () => {
  assert.equal(RUNNER_GROUND, 120);
  assert.equal(RUNNER_GROUND - RIVAL_LIFT, 107);
  for (const [lane, foot] of [[3, RUNNER_GROUND], [2, RUNNER_GROUND - RIVAL_LIFT]]) {
    assert.ok(foot >= LANE_EDGES[lane - 1] + 3 && foot + 3 < LANE_EDGES[lane]);
  }
});

test('track markings repeat in phase across every depth with no uncovered pixels', () => {
  const repeat = periodAt(RUNNER_GROUND);
  for (let y = LANE_EDGES[0]; y < 144; y++) {
    const period = periodAt(y);
    assert.ok(period > periodAt(y - 1));
    for (const scroll of [-12, 0, 1.5, 42, 128, 279.75, 280, 61009]) {
      const x = rowStart(scroll, period);
      assert.ok(Number.isInteger(x) && x >= 0 && x < period);
      assert.equal(x, rowStart(scroll + repeat, period));
    }
    assert.equal((rowStart(0, period) + 128) % period, 0);
  }
  assert.equal(rowStart(43, repeat) - rowStart(22, repeat), 21);
});

test('surface covers only rows below the kerb and adds light once', () => {
  const calls = [], top = LANE_EDGES[0];
  const periods = Array.from({length: 144 - top}, (_, j) => periodAt(top + j));
  const surface = {rows: {}, periods, sheen: {}};
  drawStraight({drawImage: (...args) => calls.push(args)}, surface, 123.5);
  assert.deepEqual(calls.pop(), [surface.sheen, 0, top]);
  assert.equal(calls.length, periods.length);
  calls.forEach(([source, x, ...rest], i) => {
    assert.equal(source, surface.rows);
    assert.equal(x, rowStart(123.5, periods[i]));
    assert.deepEqual(rest, [i, 256, 1, 0, top + i, 256, 1]);
  });
});

test('the offline shell includes the default track and matches both entry versions', () => {
  const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  const sw = read('sw.js');
  assert.ok(sw.includes("'./ui/runner/straight.js'"));
  const version = sw.match(/in-track-v(\d+)/)[1];
  for (const file of ['app', 'intro']) assert.ok(read('index.html').includes('ui/' + file + '.js?v=' + version));
});

test('Today XP bar stays below the shoes at typical phone widths', () => {
  const css = readFileSync(new URL('../ui/styles.css', import.meta.url), 'utf8');
  const bar = css.match(/\.runner-level \{([^}]+)\}/)[1];
  const [, bottom, bottomMax] = bar.match(/bottom: min\((\d+)%, (\d+)px\)/);
  const [, min, pct, max] = bar.match(/height: clamp\((\d+)px, (\d+)%, (\d+)px\)/);
  for (const width of [320, 360, 390, 412, 430]) {
    const height = (width - 2 * (16 + 10)) * 9 / 16;
    const occupied = Math.min(bottomMax, height * bottom / 100) + Math.min(max, Math.max(min, height * pct / 100));
    assert.ok(height - occupied > (RUNNER_GROUND + 3) * height / 144, String(width));
  }
});
