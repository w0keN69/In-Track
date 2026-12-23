// The link in the "Forgot password" email.
import test from 'node:test';
import assert from 'node:assert/strict';
import {appUrl, emailLinkKind} from '../services/auth.js';

test('a reset link, a used-up link and a normal start are told apart', () => {
  assert.equal(emailLinkKind('#access_token=abc&refresh_token=x&type=recovery'), 'recovery');
  assert.equal(emailLinkKind('#error=access_denied&error_code=otp_expired&error_description=x'), 'expired');
  assert.equal(emailLinkKind('#access_token=abc&type=signup'), '');
  assert.equal(emailLinkKind(''), '');
});

test('email links open the folder the app runs from, without the rest of the address', () => {
  assert.equal(appUrl('https://w0ken69.github.io/in-track/'), 'https://w0ken69.github.io/in-track/');
  assert.equal(appUrl('https://w0ken69.github.io/in-track/index.html?go=add#error=x'), 'https://w0ken69.github.io/in-track/');
});
