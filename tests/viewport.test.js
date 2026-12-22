import test from 'node:test';
import assert from 'node:assert/strict';
import {keyboardInset} from '../ui/viewport.js';

test('no keyboard: nothing is covered', () => {
  assert.equal(keyboardInset({pageHeight: 844, height: 844}), 0);
});

test('open keyboard covers the difference', () => {
  assert.equal(keyboardInset({pageHeight: 844, height: 508}), 336);
});

test('iPhone panning the page up is taken off the covered part', () => {
  assert.equal(keyboardInset({pageHeight: 844, height: 508, offsetTop: 100}), 236);
  assert.equal(keyboardInset({pageHeight: 844, height: 508, offsetTop: 400}), 0);
});

test('address bar changes and pinch zoom are not a keyboard', () => {
  assert.equal(keyboardInset({pageHeight: 844, height: 788}), 0);
  assert.equal(keyboardInset({pageHeight: 844, height: 422, scale: 2}), 0);
});
