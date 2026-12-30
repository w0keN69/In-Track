// Profile screen: a top card (runner, name, level) on the main page, plus a Settings list
// whose rows open their own sub-pages inside the Profile tab:
//   Theme · Daily reminder · Cloud & backup (account, migration, backup and reset).
// Which sub-page is showing lives in ui.profilePage ('' = the main page).
// It is in-memory only; app.js resets it when you leave the Profile tab.
//
// Module contract (full version at the top of ui/app.js):
//   render(ctx) -> HTML string for the whole screen, starting with its header.
//   actions     -> {name(el, event, api)} handlers merged into the app registry.
//
// Actions defined here:
//   saveProfile   save the display name (form)        field: profileName
//   signIn        sign in with email + password (form) fields: authEmail, authPassword
//   signUp        create an account (button in the sign-in form)
//   forgotPassword  email a link to choose a new password (button in the sign-in form)
//   signOut       sign out
//   toggleReminder  switch the daily reminder on or off on this phone
//   saveReminder    change its time (form)   field: reminderTime
//   migrate       move local data to the cloud account
//   exportBackup  download a JSON backup
//   importBackup  restore a JSON backup (file input, on change)
//   resetAll      wipe all local data (asks first)
//   setTheme      switch the colour theme (button)   data-theme: theme id
//   openSettings  show one settings sub-page (button)  data-page: a SETTINGS_PAGES id
//   closeSettings back from a sub-page to the main Profile page

import {esc, cloudErrorMessage} from '../helpers.js';
import {icon} from '../icons.js';
import {playerModel} from '../viewModel.js';
import {defaultData, clone} from '../../data/defaults.js';
import {exportBackup} from '../../services/storage.js';
import {signUp, signIn, signOut, sendPasswordReset, isCloudConfigured} from '../../services/auth.js';
import {offlineNotes, settleMigrated} from '../../services/offline.js';
import {inspectCloud, migrateLocalState} from '../../services/migration.js';
import {saveCloudProfile} from '../../services/cloudSync.js';
import {DEFAULT_TIME, loadReminder, reminderSupport, saveReminder, stopReminder} from '../../services/reminder.js';
import {THEMES, THEME_FAMILIES, getTheme, applyTheme} from '../theme.js';
import {playerPortrait} from '../runner/avatar.js';

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

/**
 * The settings sub-pages, in the order they are listed on Profile.
 * Each one: id (data-page value), title, icon name and a short description
 * shown under the sub-page title.
 */
export const SETTINGS_PAGES = [
  {id: 'theme', title: 'Theme', icon: 'palette', about: 'Pick how In Track looks on this device.'},
  {id: 'reminder', title: 'Daily reminder', icon: 'bell', about: 'A notification when a habit is still open.'},
  {id: 'cloud', title: 'Cloud & backup', icon: 'cloud', about: 'Your account, moving data to the cloud, and backups.'}
];

/** Look up a settings page by id; unknown ids give undefined (the main page shows). */
export function findSettingsPage(id) {
  return SETTINGS_PAGES.find(p => p.id === id);
}

export function render(ctx) {
  const d = ctx.s.data;
  const page = findSettingsPage(ctx.ui.profilePage);
  if (page) return settingsPage(page, ctx);
  return [
    header(),
    heroCard(d, ctx.s.completed, ctx.auth),
    settingsList(ctx.auth)
  ].join('');
}

function header() {
  return `
    <header class="header">
      <div>
        <h1 class="title">Profile</h1>
        <p class="subtitle">Your name, runner and settings.</p>
      </div>
    </header>`;
}

/** Short status line under each settings row, so you can see the state without opening it. */
function settingsSummary(id, auth) {
  if (id === 'theme') {
    const current = getTheme();
    return THEMES.find(t => t.id === current)?.name || 'Default';
  }
  if (id === 'cloud') {
    if (auth) return 'Signed in · ' + (auth.user?.email || '');
    return isCloudConfigured() ? 'Not signed in' : 'Not set up · data stays on this device';
  }
  if (id === 'reminder') return !auth ? 'Sign in first' : reminder.status !== 'ready' ? 'A nudge when a habit is still open' : reminder.on ? 'Every day at ' + reminder.time : 'Off';
  return '';
}

/** The Settings group on the main Profile page: one tappable row per sub-page. */
function settingsList(auth) {
  // Read the running page, which can be older than the worker in control.
  const entry = globalThis.document?.querySelector?.('script[src^="ui/app.js?v="]');
  const version = entry?.getAttribute('src').match(/[?]v=(\d+)/)?.[1];
  const rows = SETTINGS_PAGES.map(p => `
        <button type="button" class="row settings-row" data-action="openSettings" data-page="${esc(p.id)}">
          <span class="settings-icon" aria-hidden="true">${icon(p.icon, 20)}</span>
          <span class="row-main">
            <span class="row-title">${esc(p.title)}</span>
            <span class="row-sub">${esc(settingsSummary(p.id, auth))}</span>
          </span>
          <span class="row-end" aria-hidden="true">${icon('chevron', 16)}</span>
        </button>`).join('');
  return `
    <section>
      <h2 class="group-title">Settings</h2>
      <div class="card flush settings-list">${rows}
        <a class="row settings-row" href="./update.html" style="text-decoration:none;color:inherit">
          <span class="settings-icon" aria-hidden="true">${icon('sync', 20)}</span>
          <span class="row-main">
            <span class="row-title">Check for updates</span>
            <span class="row-sub">In-Track${version ? ' v' + version : ''}</span>
          </span>
          <span class="row-end" aria-hidden="true">${icon('chevron', 16)}</span>
        </a>
      </div>
    </section>`;
}

/** One settings sub-page: a back button and title, then that page's content. */
function settingsPage(page, ctx) {
  const bodies = {
    theme: () => themeSection(),
    reminder: () => reminderSection(ctx.auth),
    // everything about where your data lives, together on one page
    cloud: () => cloudSection(ctx.auth, ctx.saveStatus) + (ctx.auth && ctx.s.data.rules !== 3 ? waitingStep(ctx.s.data.rules) : '')
      + migrationSection(ctx.auth) + backupSection()
  };
  return `
    <header class="header settings-header">
      <button type="button" id="settingsBack" class="icon-btn plain" data-action="closeSettings" aria-label="Back to Profile">
        ${icon('back', 22)}
      </button>
      <div class="settings-heading">
        <p class="settings-crumb">Settings</p>
        <h1 class="title">${esc(page.title)}</h1>
        <p class="subtitle">${esc(page.about)}</p>
      </div>
    </header>
    ${bodies[page.id]()}`;
}

/**
 * Top card: your runner's face, your name (tap it to change it), level and
 * local/cloud status, with a small Save button in the corner.
 * The name field's id stays fixed so focus and what you typed survive a re-render.
 */
function heroCard(d, completed, auth) {
  const name = (d.profile?.name || '').trim();
  const p = playerModel(d);
  // Your runner's face with the gear it wears (the letter shows until the runner art has loaded)
  const face = playerPortrait(d, completed);
  const email = auth?.user?.email || '';
  return `
    <form class="card profile-hero" data-action="saveProfile" aria-label="Your profile" novalidate>
      <button type="button" class="profile-avatar${face ? ' has-runner' : ''}" data-action="openCreator" aria-label="Edit your runner">
        ${face ? `<img src="${face}" alt="" draggable="false">` : name ? esc(Array.from(name)[0].toUpperCase()) : icon('user', 34)}
        <span class="profile-avatar-edit" aria-hidden="true">${icon('edit', 14)}</span>
      </button>
      <div class="profile-hero-text">
        <input class="profile-name" id="profileName" name="name" maxlength="40" autocomplete="nickname"
          enterkeyhint="done" value="${esc(name)}" placeholder="Your name" aria-label="Your name">
        <p class="profile-level">Level ${esc(p.level)} · ${esc(p.xp)} XP</p>
        <p class="muted profile-where">${auth ? esc(email) : 'Local profile'}</p>
      </div>
      <button type="submit" class="icon-btn profile-save" aria-label="Save profile">${icon('save', 22)}</button>
    </form>`;
}

/** Theme picker: one card per look, grouped by family, with a small colour preview. Device-only setting. */
function themeSection() {
  const current = getTheme();
  const option = t => `
        <button type="button" class="theme-option${t.id === current ? ' active' : ''}" data-action="setTheme"
          data-theme="${esc(t.id)}" aria-pressed="${t.id === current}">
          <span class="theme-swatch swatch-${esc(t.id)}" aria-hidden="true"><i></i><i></i></span>
          <span class="theme-name">${esc(t.name)}</span>
          <span class="theme-note">${esc(t.note)}</span>
        </button>`;
  return `
    <section aria-label="Theme">${THEME_FAMILIES.map(f => `
      <h2 class="group-title theme-family">${esc(f.name)}</h2>
      <div class="theme-grid">${THEMES.filter(t => t.family === f.id).map(option).join('')}
      </div>`).join('')}
    </section>`;
}

/** Cloud account: sign-in form, signed-in row, or "not configured" row. */
function cloudSection(auth, saveStatus) {
  let body;
  if (auth) {
    body = `
      <div class="card flush">
        <div class="row">
          <span class="status-dot" aria-hidden="true"></span>
          <div class="row-main">
            <div class="row-title">Signed in</div>
            <div class="row-sub">${esc(auth.user?.email || '')}</div>
            <div class="row-sub">Sync: <span id="saveStatus">${esc(saveStatus)}</span></div>
          </div>
          <button type="button" class="pill-btn" data-action="signOut">Sign out</button>
        </div>
      </div>`;
  } else if (isCloudConfigured()) {
    body = `
      <form class="card form" data-action="signIn" novalidate>
        <div class="profile-status">
          <span class="status-dot off" aria-hidden="true"></span>
          <span class="muted">Not signed in. Your data stays on this device.</span>
        </div>
        <div>
          <label class="field-label" for="authEmail">Email</label>
          <input class="field" id="authEmail" name="email" type="email" autocomplete="email"
            inputmode="email" placeholder="Email address">
        </div>
        <div>
          <label class="field-label" for="authPassword">Password</label>
          <input class="field" id="authPassword" name="password" type="password"
            autocomplete="current-password" placeholder="At least 6 characters">
        </div>
        <div class="btn-row">
          <button type="submit" class="btn primary">Sign in</button>
          <button type="button" class="btn" data-action="signUp">Create account</button>
        </div>
        <button type="button" class="btn ghost block" data-action="forgotPassword">Forgot password?</button>
      </form>`;
  } else {
    body = `
      <div class="card flush">
        <div class="row">
          <span class="status-dot off" aria-hidden="true"></span>
          <div class="row-main">
            <div class="row-title">Cloud not configured</div>
            <div class="row-sub">Local mode is active. Your data stays on this device.</div>
          </div>
        </div>
      </div>`;
  }
  return `
    <section>
      <h2 class="group-title">Cloud account</h2>
      ${body}
    </section>`;
}

/** Signed in to a database without the newest rules (services/schedule.js). */
function waitingStep(rules) {
  const [what, file] = rules === 1
    ? ['Rest days, days per habit and the comeback bonus start', '2026-12-22_rest_days_and_quests.sql']
    : ['The new daily quests, the weekly rival and the 30-times quest start', '2026-12-23_better_quests.sql'];
  return `
    <section class="card form" aria-label="Database step">
      <p class="muted profile-text"><b>One database step is waiting.</b> ${what} once the file <b>${file}</b>
        has been run in Supabase. Until then your account keeps the earlier rules.</p>
    </section>`;
}

// What is known about the reminder. Asked from the account each time the page opens.
let reminder = {status: 'idle', time: DEFAULT_TIME, zone: '', on: false, note: ''};

async function refreshReminder(api) {
  reminder = {...reminder, status: 'loading', note: ''};
  try {
    reminder = {status: 'ready', note: '', ...await loadReminder()};
  } catch (error) {
    reminder = {...reminder, status: 'failed', note: cloudErrorMessage(error, 'Could not load the reminder', navigator.onLine)};
  }
  if (api.ui.tab === 'Profile' && !api.isEditing()) api.render();
}

/** Switch the reminder on here, or move it to another time. */
async function switchOn(time, api) {
  try {
    const zone = await saveReminder(time);
    reminder = {status: 'ready', time, zone, on: true, note: ''};
    api.render();
    api.toast('Reminder on: every day at ' + time);
  } catch (error) {
    api.toast(cloudErrorMessage(error, 'Could not switch the reminder on', navigator.onLine));
  }
}

function reminderSection(auth) {
  const wrap = body => `
    <section aria-label="Daily reminder">
      <div class="card form">${body}</div>
    </section>`;
  if (!auth) return wrap('<p class="muted profile-text">The reminder is sent by your cloud account. Sign in first.</p>');
  if (reminder.status === 'idle' || reminder.status === 'loading') return wrap('<p class="muted profile-text">Loading…</p>');
  const problem = reminder.note || reminderSupport();
  if (problem) return wrap(`<p class="muted profile-text">${esc(problem)}</p>`);
  const {on, time, zone} = reminder;
  const city = zone.split('/').pop().replace(/_/g, ' ');
  return `
    <form class="card form" data-action="saveReminder" novalidate>
      <div class="switch-row">
        <span><b>Remind me every day</b><small class="muted">${on ? `At ${esc(time)}, ${esc(city)} time` : `Off. Starts at ${esc(time)}`}</small></span>
        <button type="button" class="switch${on ? ' on' : ''}" role="switch" aria-checked="${on}" aria-label="Remind me every day" data-action="toggleReminder"><i></i></button>
      </div>
      ${on ? `
      <div>
        <label class="field-label" for="reminderTime">Time (optional)</label>
        <input class="field" id="reminderTime" name="time" type="time" value="${esc(time)}">
      </div>
      <button type="submit" class="btn block">Change time</button>` : ''}
      <p class="muted profile-text">One notification a day, only when a habit planned for today is still open.
        Your time zone is detected automatically. On Android you can tap Done in the notification itself.</p>
    </form>`;
}

function migrationSection(auth) {
  const body = auth
    ? `<p class="muted profile-text">Move this device's local routines, tasks, rewards, notes and focus presets into your signed-in account. Your XP, coins, streak and completion history are preserved for the protected migration step.</p>
       <button type="button" class="btn primary block" data-action="migrate">Migrate local data to cloud</button>`
    : '<p class="muted profile-text">Sign in to move your local In Track data into the cloud.</p>';
  return `
    <section>
      <h2 class="group-title">Cloud migration</h2>
      <div class="card form">${body}</div>
    </section>`;
}

/** Export, Import (a label wrapping a hidden file input) and Reset. */
function backupSection() {
  return `
    <section>
      <h2 class="group-title">Backup &amp; data</h2>
      <div class="card form">
        <p class="muted profile-text">Export your In Track progress before changing devices, or restore a previous backup.</p>
        <button type="button" class="btn primary block" data-action="exportBackup">Export backup</button>
        <label class="btn block profile-import">Import backup
          <input hidden id="importFile" type="file" accept="application/json,.json" data-action="importBackup">
        </label>
        <button type="button" class="btn danger block" data-action="resetAll">Reset all data</button>
      </div>
    </section>`;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

// Guards sign-in, sign-up and migration against double submits while one is running.
let authLoading = false;

/** After signing in: load the account, and say what happened. `done` is the message when all is well. */
async function joinAccount(api, done) {
  const before = api.store.get().data.xp;
  const state = await api.cloud.connect();
  if (state === 'empty') return done + '. This account is empty: use Cloud migration, under Settings, Cloud & backup, to move your progress into it.';
  if (state === 'failed') return done + ', but your account could not be loaded. Nothing on this device was changed.';
  const now = api.store.get().data.xp;
  if (now < before) return done + '. Your level now follows your account: ' + now + ' XP (this device had ' + before + ').';
  return done;
}

export const actions = {
  /** Save the name locally, and to the cloud profile when signed in. */
  async saveProfile(el, _event, api) {
    const d = api.store.get().data;
    const name = String(new FormData(el).get('name') || '').trim();
    if (!name) return api.toast('Enter your name first');
    const now = new Date().toISOString();
    if (!d.profile) d.profile = {};
    if (!d.profile.createdAt) d.profile.createdAt = now;
    d.profile.name = name;
    d.profile.updatedAt = now;
    const auth = api.getAuth();
    try {
      if (auth) await saveCloudProfile(auth, name);
      api.save();
      document.activeElement?.blur();   // saved: put the phone keyboard away
      api.render();
      api.toast(auth ? 'Profile saved to cloud' : 'Profile saved');
    } catch (e) {
      api.toast(cloudErrorMessage(e, 'Could not save profile', navigator.onLine));
    }
  },

  async signIn(el, _event, api) {
    if (authLoading) return;
    const form = new FormData(el);
    const email = String(form.get('email') || '').trim();
    const password = String(form.get('password') || '');
    if (!email || password.length < 6) return api.toast('Enter a valid email and password');
    authLoading = true;
    try {
      const result = await signIn(email, password);
      if (result.error) throw result.error;
      api.setAuth(result.data.session);
      api.render();
      api.toast(await joinAccount(api, 'Signed in'));
    } catch (e) {
      api.toast(cloudErrorMessage(e, 'Could not sign in', navigator.onLine));
    } finally {
      authLoading = false;
    }
  },

  /** The button sits inside the sign-in form, so read the fields from el.form. */
  async signUp(el, _event, api) {
    if (authLoading) return;
    const form = new FormData(el.form);
    const email = String(form.get('email') || '').trim();
    const password = String(form.get('password') || '');
    // The name field is on the main Profile page, not on this sub-page, so use the saved name.
    const name = document.getElementById('profileName')?.value.trim() || api.store.get().data.profile?.name || '';
    if (!email || password.length < 6) return api.toast('Use an email and a password of at least 6 characters');
    authLoading = true;
    try {
      const result = await signUp(email, password, name);
      if (result.error) throw result.error;
      if (result.data.session) api.setAuth(result.data.session);
      api.render();
      api.toast(result.data.session
        ? await joinAccount(api, 'Account created and signed in')
        : 'Account created. Check your email to confirm it.');
    } catch (e) {
      api.toast(cloudErrorMessage(e, 'Could not create account', navigator.onLine));
    } finally {
      authLoading = false;
    }
  },

  /** The reply is the same for every address, so it never tells who has an account. */
  async forgotPassword(el, _event, api) {
    const email = String(new FormData(el.form).get('email') || '').trim();
    if (!/^\S+@\S+$/.test(email)) {
      document.getElementById('authEmail')?.focus();
      return api.toast('Type your email address first');
    }
    try {
      const {error} = await sendPasswordReset(email);
      if (error) throw error;
      api.toast('If that address has an account, an email with a link is on its way. Check your spam folder too.');
    } catch (error) {
      api.toast(cloudErrorMessage(error, 'Could not send the email', navigator.onLine));
    }
  },

  async toggleReminder(_el, _event, api) {
    if (!reminder.on) return switchOn(reminder.time, api);
    try {
      await stopReminder();
      reminder = {...reminder, on: false};
      api.render();
      api.toast('Reminder off on this phone');
    } catch (error) {
      api.toast(cloudErrorMessage(error, 'Could not switch the reminder off', navigator.onLine));
    }
  },

  async saveReminder(form, _event, api) {
    const time = String(new FormData(form).get('time') || '');
    if (!/^\d{2}:\d{2}$/.test(time)) return api.toast('Pick a time first');
    return switchOn(time, api);
  },

  async signOut(_el, _event, api) {
    try {
      await api.cloud.settle();
      // The reminder belongs to the account. When this fails, signing out still goes on.
      await stopReminder().catch(error => console.warn('Reminder not switched off', error));
      reminder = {status: 'idle', time: DEFAULT_TIME, zone: '', on: false, note: ''};
      const result = await signOut();
      if (result.error) throw result.error;
      api.setAuth(null);
      api.cloud.leave();
      api.render();
      api.toast('Signed out');
    } catch (e) {
      api.toast(cloudErrorMessage(e, 'Could not sign out', navigator.onLine));
    }
  },

  /** Move local data into the signed-in cloud account (resumable). */
  async migrate(_el, _event, api) {
    const auth = api.getAuth();
    if (!auth) return api.toast('Sign in first');
    if (authLoading) return;
    authLoading = true;
    try {
      const check = await inspectCloud(auth);
      if (check.migration?.status === 'completed') return api.toast('Your cloud migration is already completed.');
      if (!check.empty && !['pending', 'content_migrated'].includes(check.migration?.status)) {
        return api.toast('Cloud data already exists without a resumable migration. Your local data is safe; contact support before replacing anything.');
      }
      const resuming = check.migration?.status === 'content_migrated';
      if (!confirm(resuming
        ? 'A previous migration was interrupted. Resume it using your current local data?'
        : 'Move this device data to your cloud account? Your local data will remain on this device.')) return;
      const s = api.store.get();
      const moved = offlineNotes().focus.map(block => block.id); // their XP is part of what moves now
      const result = await migrateLocalState(auth, s.data, s.completed);
      settleMigrated(moved);
      s.data.quests.moved = true; // quests paid so far are in the coins that moved
      console.info('In Track migration', result);
      await api.cloud.connect(); // from now on this device and the account belong together
      api.toast('Migration completed. History records restored: ' + Number(result.finalized?.restored_days || 0) + '.');
    } catch (e) {
      console.error('In Track migration failed:', e);
      api.toast('Migration failed: ' + String(
        cloudErrorMessage(e, '', navigator.onLine) || e?.details || e?.hint || e?.code ||
        (() => { try { return JSON.stringify(e); } catch { return String(e); } })() ||
        'Unknown error. Open browser console for details.'
      ));
    } finally {
      authLoading = false;
    }
  },

  exportBackup(_el, _event, api) {
    const s = api.store.get();
    exportBackup(s.data, s.completed);
    api.toast('Backup exported');
  },

  /** Read the chosen file, check it looks like an In Track backup, then replace local data. */
  importBackup(el, _event, api) {
    const file = el.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const p = JSON.parse(reader.result);
        if (p?.app !== 'In Track' || !p.data?.routines || typeof p.data.routines !== 'object') throw Error('Invalid backup');
        if (confirm('Import this In Track backup? Your current local progress will be replaced.')) {
          const {rules} = api.store.get().data; // which rules count depends on this device's account, not on the file
          api.store.replace(p.data, p.completed);
          api.store.get().data.rules = rules;
          api.cloud.keepMine();
          api.save();
          if (api.cloud.ready()) api.cloud.connect(); // XP and coins keep following the account
          api.render();
          api.toast('Backup imported');
        }
      } catch {
        api.toast('Could not import this backup.');
      }
    };
    reader.readAsText(file);
    el.value = '';  // lets the same file be picked again
  },

  /** Open one settings sub-page and put keyboard focus on its Back button. */
  openSettings(el, _event, api) {
    const page = findSettingsPage(el.dataset.page);
    if (!page) return;
    api.ui.profilePage = page.id;
    api.render();
    window.scrollTo(0, 0);
    document.getElementById('settingsBack')?.focus({preventScroll: true});
    if (page.id === 'reminder' && api.getAuth()) refreshReminder(api);
  },

  /** Back to the main Profile page, with focus on the row you came from. */
  closeSettings(_el, _event, api) {
    const from = api.ui.profilePage;
    api.ui.profilePage = '';
    api.render();
    const row = document.querySelector(`.settings-row[data-page="${CSS.escape(from || '')}"]`);
    if (row) {
      row.focus({preventScroll: true});
      row.scrollIntoView({block: 'center'});
    } else {
      window.scrollTo(0, 0);
    }
  },

  /** Apply the chosen theme straight away and remember it on this device. */
  setTheme(el, _event, api) {
    const id = applyTheme(el.dataset.theme);
    api.render();
    api.toast((THEMES.find(t => t.id === id)?.name || 'Theme') + ' theme on');
  },

  resetAll(_el, _event, api) {
    // Signed in, the reset would delete the account's notes and rewards, while its XP came back at the next start.
    if (api.getAuth()) return api.toast('Sign out first. Reset only clears this device, not your cloud account.');
    if (!confirm('Reset all In Track data?')) return;
    api.store.replace(clone(defaultData), {});
    api.store.get().data.rules = 3; // no account any more: the current rules (services/schedule.js)
    api.cloud.forget();
    api.save();
    api.render();
    api.toast('All data reset');
  }
};
