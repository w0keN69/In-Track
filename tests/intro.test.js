// Start-up intro: pure timing rules in ui/introTimeline.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import {INTRO_SECONDS, INTRO_MAP, showcaseTime, bezier, prog, shouldPlayIntro} from '../ui/introTimeline.js';

test('the in-app intro is short and its timeline only moves forward', () => {
  assert.ok(INTRO_SECONDS >= 2.5 && INTRO_SECONDS <= 3.5);
  for (let i = 1; i < INTRO_MAP.length; i++) {
    assert.ok(INTRO_MAP[i][0] > INTRO_MAP[i - 1][0], 'app times increase');
    assert.ok(INTRO_MAP[i][1] > INTRO_MAP[i - 1][1], 'showcase times increase');
  }
  assert.ok(INTRO_MAP[INTRO_MAP.length - 1][0] <= INTRO_SECONDS, 'animation ends before the fade');
});

test('showcaseTime maps app time onto the 8 second design', () => {
  assert.equal(showcaseTime(-1), 0.45);
  assert.equal(showcaseTime(0), 0.45);
  assert.equal(showcaseTime(1.0), 3.3);                         // logo locks at 1 s
  assert.ok(Math.abs(showcaseTime(0.5) - (0.45 + 3.3) / 2) < 1e-9); // linear in between
  assert.equal(showcaseTime(99), 7.6);                          // holds the final frame
  let last = -Infinity;
  for (let t = 0; t <= INTRO_SECONDS; t += 0.01) {
    const v = showcaseTime(t);
    assert.ok(v >= last); last = v;
  }
});

test('bezier easing starts at 0, ends at 1 and matches linear for a straight curve', () => {
  const ease = bezier(0.4, 0, 0.2, 1);
  assert.equal(ease(0), 0);
  assert.equal(ease(1), 1);
  assert.ok(ease(0.5) > 0.5);                                   // decelerating curve
  const linear = bezier(1 / 3, 1 / 3, 2 / 3, 2 / 3);
  for (const x of [0.1, 0.37, 0.8]) assert.ok(Math.abs(linear(x) - x) < 1e-4);
  assert.equal(prog(5, 4, 6), 0.5);
  assert.equal(prog(9, 4, 6), 1);
});

test('shouldPlayIntro respects reduce motion, once per session and the off switch', () => {
  assert.equal(shouldPlayIntro(), true);
  assert.equal(shouldPlayIntro({reducedMotion: true}), false);
  assert.equal(shouldPlayIntro({playedThisSession: true}), false);
  assert.equal(shouldPlayIntro({setting: 'off'}), false);
  assert.equal(shouldPlayIntro({setting: 'on'}), true);
});
