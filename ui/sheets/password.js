// "Choose a new password" sheet. It opens when the app is started from the link in
// the "Forgot password" email (see init() in ui/app.js); that link signs the player in.
//
// Actions defined here:
//   saveNewPassword   store the new password (form)   fields: newPassword, repeatPassword

import {setPassword} from '../../services/auth.js';
import {cloudErrorMessage} from '../helpers.js';

export const MIN_PASSWORD = 6; // the same as when creating an account

export function newPassword() {
  const field = (id, name, label) => `
      <div>
        <label class="field-label" for="${id}">${label}</label>
        <input class="field" id="${id}" name="${name}" type="password" autocomplete="new-password"
          minlength="${MIN_PASSWORD}" placeholder="At least ${MIN_PASSWORD} characters">
      </div>`;
  return `
    <h2 class="sheet-title">Choose a new password</h2>
    <p class="sheet-sub">Use it from now on to sign in on all your devices.</p>
    <form class="form" data-action="saveNewPassword" novalidate>
      ${field('newPassword', 'password', 'New password')}
      ${field('repeatPassword', 'repeat', 'Type it again')}
      <button type="submit" class="btn primary block">Save password</button>
    </form>`;
}

export const actions = {
  async saveNewPassword(form, _event, api) {
    const fields = new FormData(form);
    const password = String(fields.get('password') || '');
    if (password.length < MIN_PASSWORD) return api.toast('Use at least ' + MIN_PASSWORD + ' characters');
    if (password !== fields.get('repeat')) return api.toast('The two passwords are not the same');
    try {
      const {error} = await setPassword(password);
      if (error) throw error;
      api.closeSheet();
      api.toast('New password saved. You are signed in.');
    } catch (error) {
      api.toast(cloudErrorMessage(error, 'Could not save the password', navigator.onLine));
    }
  }
};
