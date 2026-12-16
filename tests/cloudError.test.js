import test from 'node:test';
import assert from 'node:assert/strict';
import {cloudErrorMessage, CLOUD_ASLEEP_MESSAGE, OFFLINE_MESSAGE} from '../ui/helpers.js';

test('cloudErrorMessage: unreachable server while online means the cloud is asleep', () => {
  for (const message of ['Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource.']) {
    assert.equal(cloudErrorMessage(new TypeError(message), 'x', true), CLOUD_ASLEEP_MESSAGE);
  }
});

test('cloudErrorMessage: unreachable server while offline says offline', () => {
  assert.equal(cloudErrorMessage(new TypeError('Failed to fetch'), 'x', false), OFFLINE_MESSAGE);
});

test('cloudErrorMessage: other errors keep their own message, or the fallback', () => {
  assert.equal(cloudErrorMessage({message: 'Invalid login credentials'}, 'x'), 'Invalid login credentials');
  assert.equal(cloudErrorMessage(null, 'Could not sign in'), 'Could not sign in');
  assert.equal(cloudErrorMessage({}, 'Could not sign in'), 'Could not sign in');
});
