import test from 'node:test';
import assert from 'node:assert/strict';
import {chooseZone} from '../services/reminder.js';

test('a phone always uses its own time zone', () => {
  assert.equal(chooseZone('Africa/Johannesburg', '', true), 'Africa/Johannesburg');
  assert.equal(chooseZone('Europe/London', 'Africa/Johannesburg', true), 'Europe/London');
});

test('a computer never moves a reminder that has a time zone', () => {
  assert.equal(chooseZone('Australia/Hobart', 'Africa/Johannesburg', false), 'Africa/Johannesburg');
  assert.equal(chooseZone('Australia/Hobart', '', false), 'Australia/Hobart');
});
