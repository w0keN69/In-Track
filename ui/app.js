// In Track app shell: owns the store, the UI state, rendering, saving and
// event dispatch. Screens and sheets live in their own modules and plug in
// through the registries below.
//
// ===========================================================================
// CONTRACT FOR SCREEN AND SHEET MODULES (read this before adding a feature)
// ===========================================================================
//
// RENDERING
//   Every change re-renders the whole app into #app from:
//     store.get()  -> {data, completed}   saved user data (core/store.js)
//     ui           -> {tab, sheet, sheetData, filter, collapsed, shopTab, profilePage}   in-memory, never saved
//     authSession  -> Supabase session, or null when signed out
//   Render functions are pure: ctx in, HTML string out. No DOM access, no
//   state changes. Pass every user or cloud string through esc() from
//   ./helpers.js. Icons come from icon(name, size) in ./icons.js.
//
//   ctx = {s, ui, auth, saveStatus}
//     s           store.get()  (s.data = profile, routines, xp, coins, …; s.completed)
//     ui          the ui object below (read it, don't change it while rendering)
//     auth        authSession (null when signed out)
//     saveStatus  'Saved' | 'Saving…' | 'Synced' | 'Offline'. To show it, render
//                 <span id="saveStatus">${esc(ctx.saveStatus)}</span>; save()
//                 then updates that element's text without a re-render.
//
// SCREENS  ui/screens/<name>.js, one per bottom tab
//   export function render(ctx) { return '<header class="header">…</header>…'; }
//   Registered in `screens` under the tab name (Today, Progress, Quests, Shop, Profile).
//
// SHEETS  ui/sheets/<file>.js, bottom sheets opened with openSheet(name, data)
//   export function <sheetName>(ctx) { return '<h2 class="sheet-title">…</h2>…'; }
//   Return the sheet's content only: app.js adds the backdrop, panel, grab
//   handle and close button, and labels the dialog with the first heading.
//   ctx.ui.sheetData is the `data` given to openSheet. Registered in `sheets`;
//   names in FULL_HEIGHT_SHEETS open at full height.
//
// ACTIONS
//   Any screen or sheet module may export
//     export const actions = { name(el, event, api) { … } };
//   app.js merges all of them into one registry (a duplicate name logs a
//   warning; the later module wins). Markup triggers an action by name:
//     <button type="button" data-action="name" data-id="…">   on click
//     <select data-action="name"> / <input data-action="name">  on change
//     <input data-action="name" data-on="input">                on every keystroke
//     <button data-action="name" data-on="press">               as soon as it is pressed (timing games)
//     <form data-action="name">                                 on submit (default prevented)
//   `el` is the element carrying data-action: read el.dataset.*, el.value,
//   or new FormData(el) for forms. Clicks inside a nested data-action element
//   run only the innermost one.
//
//   api = {store, ui, render, save, toast, openSheet, closeSheet,
//          getAuth, setAuth, isEditing, cloud}
//     store       core store: mutate store.get().data in place, or store.set / store.replace
//     ui          UI state object; change it, then call render()
//     render()    re-render everything (keeps the open sheet's scroll and the focused field)
//     save()      debounced local save + cloud content sync when signed in
//     toast(msg)  short status message at the top of the screen
//     openSheet(name, data?) / closeSheet()
//     getAuth()   current Supabase session or null; setAuth(session) replaces it (no render)
//     isEditing() true while a text field / select has focus. Timers must not
//                 call render() then: update text nodes only.
//     cloud       {ready(), expected(), run(fn), connect(), …}: see "Cloud connection" below.
//                 Use the cloud only while ready() is true; otherwise work on
//                 this device and note it in services/offline.js.
//   Typical action: change data -> api.save() -> api.render() -> api.toast('…').
//   Async actions are fine. An uncaught error or rejection is logged and toasted.
//   Never import app.js from a screen or sheet module: use ctx and api.
//
//   Built-in actions: setTab (data-tab="Today"), openSheet (data-sheet="name"),
//   closeSheet.
// ===========================================================================

import {createStore} from '../core/store.js';
import {grantRankGear} from '../services/runner.js';
import {loadState, saveState, persistStorage, onDeviceSave} from '../services/storage.js';
import {allTasks, refreshDailyState} from '../services/game.js';
import {dueTasks} from '../services/schedule.js';
import {emailLinkKind, getSession, hasSavedSession, isCloudConfigured, onAuthStateChange} from '../services/auth.js';
import {closeDay, connectCloud, pushQuests} from '../services/cloudLink.js';
import {settleQuests} from '../services/quests.js';
import {runnerChanged, syncRunner} from '../services/runnerSync.js';
import {followTimeZone} from '../services/reminder.js';
import {contentChanged, syncContent, EMPTY_BASE} from '../services/contentSync.js';
import {linkedUser, unlinkUser, noteSignOut, signedOutHere, hasOfflineWork} from '../services/offline.js';
import {localDateKey} from '../utils/date.js';
import {esc, ALL_FILTER, cloudErrorMessage} from './helpers.js';
import {icon} from './icons.js';
import {trackGoals} from '../services/coach.js';
import {applyTheme, getTheme} from './theme.js';
import {watchKeyboard} from './viewport.js';
import {followSheet, watchBackButton} from './backButton.js';

import * as todayScreen from './screens/today.js';
import * as progressScreen from './screens/progress.js';
import * as questsScreen from './screens/quests.js';
import * as shopScreen from './screens/shop.js';
import * as profileScreen from './screens/profile.js';
import * as habitSheets from './sheets/habit.js';
import * as focusSheets from './sheets/focus.js';
import * as notesSheets from './sheets/notes.js';
import * as runnerSheets from './sheets/runner.js';
import * as creatorSheets from './sheets/creator.js';
import * as passwordSheets from './sheets/password.js';
import {moment} from './sheets/moment.js';
import {habitQuest} from './sheets/habitQuest.js';
import {rankDetail, mountRankCards, actions as rankActions} from './runner/rankCards.js';
import {mountScenes} from './runner/scene.js';
import {setCharacter, setPreview} from './runner/sprites.js';
import {loadParts, playerPortrait} from './runner/avatar.js';

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

export const store = createStore();
store.subscribe(({data}) => grantRankGear(data));

/** In-memory UI state. Never saved; a reload starts on Today with no sheet open. */
export const ui = {
  tab: 'Today',          // key of `screens`
  sheet: null,           // key of `sheets`, or null when no sheet is open
  sheetData: null,       // data passed to openSheet(name, data)
  filter: ALL_FILTER,    // Today routine chip filter: a routine name, or ALL_FILTER ('') for all
  collapsed: new Set(),  // routine names whose group is collapsed on Today
  showLater: false,      // Today: the habits planned for other days are unfolded
  welcomeBack: null,     // comeback() card kept on Today after the first check-off, until the player leaves the tab
  shopTab: 'Locker',     // Shop segment: 'Locker' (what you own) or 'Shop' (gear and your own treats)
  gearSlot: null,        // open gear section in either segment ('shoes', 'kits', ...), null = none
  gearZoom: true,        // the camera is close to the open section's part of the runner
  gearTry: null,         // id of the item being tried on in the Shop, not bought yet
  treatForm: false,      // the "Add a treat" form is unfolded
  profilePage: ''        // Profile settings sub-page ('theme', 'reminder', 'cloud'), '' = main page
};

let authSession = null;
let cloudReady = false;   // true once this device and the signed-in account were brought together
let shownDay = localDateKey(); // the day on screen, to notice midnight
let saveStatus = 'Saved';
let saveTimer = null;
let toastTimer = null;
let renderedSheet = null; // sheet name currently in the DOM, to animate only on first open
let formTouched = false;  // a form in the open sheet was changed and not saved yet
let sheetOpenedAt = 0;    // performance.now() when a sheet was last opened
let sheetOpener = null;   // how to find the button that opened the sheet, to give focus back on close

const appRoot = document.getElementById('app');

// ---------------------------------------------------------------------------
// Registries
// ---------------------------------------------------------------------------

/**
 * Bottom tabs, in order. Today sits in the middle as a raised home button
 * (Tiaan's choice, 2026-12-18). Profile shows the player's initial instead of an icon.
 */
const TABS = [
  {name: 'Progress', icon: 'progress'},
  {name: 'Quests', icon: 'quests'},
  {name: 'Today', icon: 'home', home: true},
  {name: 'Shop', icon: 'shop'},
  {name: 'Profile', icon: 'user'}
];

const screens = {
  Today: todayScreen.render,
  Progress: progressScreen.render,
  Quests: questsScreen.render,
  Shop: shopScreen.render,
  Profile: profileScreen.render
};

const sheets = {
  addHabit: habitSheets.addHabit,
  editHabit: habitSheets.editHabit,
  routine: habitSheets.routine,
  focus: focusSheets.focus,
  notes: notesSheets.notes,
  race: runnerSheets.race,
  train: runnerSheets.train,
  rankDetail,
  creator: creatorSheets.creator,
  newPassword: passwordSheets.newPassword,
  moment,
  habitQuest
};

/** Sheets that open at (almost) full screen height instead of fitting their content. */
const FULL_HEIGHT_SHEETS = new Set(['focus', 'notes', 'creator']);

const coreActions = {
  setTab(el) {
    const tab = el.dataset.tab;
    if (!screens[tab]) return;
    if (tab === ui.tab) {
      // Tapping Profile again on a settings sub-page goes back to the main Profile page.
      if (tab === 'Profile' && ui.profilePage) {
        ui.profilePage = '';
        render();
        window.scrollTo(0, 0);
        return;
      }
      // Tapping the current tab again scrolls back to the top.
      window.scrollTo({top: 0, behavior: 'smooth'});
      return;
    }
    document.getElementById('toast')?.classList.remove('show'); // it belongs to the screen being left
    ui.tab = tab;
    ui.welcomeBack = null;
    shopScreen.leaveGear(ui); // what was only tried on comes off
    if (tab === 'Today') refreshCollapsed();
    ui.profilePage = ''; // coming back to Profile later starts on its main page
    render();
    window.scrollTo(0, 0);
  },
  openSheet(el) {
    openSheet(el.dataset.sheet);
  },
  closeSheet() {
    closeSheet();
  }
};

/** Merge action objects; a repeated name is reported because the later one silently replaces the first. */
function mergeActions(...sources) {
  const merged = {};
  for (const source of sources) {
    for (const [name, handler] of Object.entries(source || {})) {
      if (merged[name]) console.warn('Duplicate action "' + name + '": the later definition wins.');
      merged[name] = handler;
    }
  }
  return merged;
}

const actions = mergeActions(
  coreActions,
  todayScreen.actions, progressScreen.actions, questsScreen.actions, shopScreen.actions, profileScreen.actions,
  habitSheets.actions, focusSheets.actions, notesSheets.actions, runnerSheets.actions, rankActions,
  creatorSheets.actions, passwordSheets.actions
);

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

export function render() {
  if (ui.sheet && !sheets[ui.sheet]) {
    console.warn('Unknown sheet:', ui.sheet);
    ui.sheet = null;
    ui.sheetData = null;
  }
  if (!screens[ui.tab]) ui.tab = 'Today';

  const ctx = {s: store.get(), ui, auth: authSession, saveStatus};
  // The runner drawn everywhere is the saved character; the creator shows its draft instead.
  setCharacter(ctx.s.data.runner?.avatar || null, ctx.s.data.runner?.worn);
  if (ui.sheet !== 'creator') setPreview(null);
  const kept = captureView();
  // Animate only when a sheet appears where none was open; re-renders and
  // switching from one sheet to another keep the panel still.
  const opening = !!ui.sheet && !renderedSheet;
  const sameSheet = !!ui.sheet && ui.sheet === renderedSheet;

  appRoot.innerHTML = `
    <div class="shell"${ui.sheet ? ' inert' : ''}>
      <main class="screen" data-screen="${ui.tab}">${screens[ui.tab](ctx)}</main>
      ${ui.tab === 'Today' ? fab() : ''}
      ${tabBar(ctx.s.data, ctx.s.completed)}
    </div>
    ${ui.sheet ? sheetLayer(ui.sheet, sheets[ui.sheet](ctx), opening) : ''}`;

  renderedSheet = ui.sheet;
  document.body.classList.toggle('sheet-open', !!ui.sheet);
  labelSheet();
  restoreView(kept, {opening, sameSheet});
  mountRankCards(appRoot);
  mountScenes(); // start / keep the runner animation on any stadium canvas now on the page
}

function fab() {
  return `
    <button type="button" class="fab" data-action="openAdd" aria-label="Add a habit">
      ${icon('plus', 28)}
    </button>`;
}

function tabBar(data, completed) {
  const items = TABS.map(tab => {
    const active = tab.name === ui.tab;
    const glyph = tab.name === 'Profile' ? profileGlyph(data, completed) : icon(tab.icon, tab.home ? 26 : 24);
    return `
      <button type="button" class="tab${tab.home ? ' home' : ''}${active ? ' active' : ''}" data-action="setTab" data-tab="${tab.name}"${active ? ' aria-current="page"' : ''}>
        <span class="tab-glyph">${glyph}</span>
        <span class="tab-label">${tab.name}</span>
      </button>`;
  }).join('');
  return `<nav class="tabbar" aria-label="Sections"><div class="tabbar-inner">${items}</div></nav>`;
}

/**
 * The Profile tab: the same picture as on the Profile card (your runner's face with
 * the gear it wears). Until there is one: the first letter of the name, or a person icon.
 */
function profileGlyph(data, completed) {
  const face = playerPortrait(data, completed);
  if (face) return `<span class="tab-avatar has-runner"><img src="${face}" alt="" draggable="false"></span>`;
  const initial = Array.from(String(data.profile?.name || '').trim())[0];
  return initial ? `<span class="tab-avatar">${esc(initial.toUpperCase())}</span>` : icon('user', 24);
}

function sheetLayer(name, content, opening) {
  const full = FULL_HEIGHT_SHEETS.has(name);
  return `
    <div class="sheet-layer${opening ? ' entering' : ''}">
      <div class="sheet-backdrop" data-action="closeSheet"></div>
      <section class="sheet${full ? ' full' : ''}" role="dialog" aria-modal="true" tabindex="-1" data-sheet="${name}">
        <div class="sheet-grab" aria-hidden="true"></div>
        <button type="button" class="sheet-close" data-action="closeSheet" aria-label="Close">${icon('close', 20)}</button>
        <div class="sheet-body">${content}</div>
      </section>
    </div>`;
}

/** Name the open dialog after its first heading, so screen readers announce it. */
function labelSheet() {
  const sheet = appRoot.querySelector('.sheet');
  const heading = sheet && sheet.querySelector('h1, h2, h3');
  if (!heading) return;
  heading.id = heading.id || 'sheet-heading';
  sheet.setAttribute('aria-labelledby', heading.id);
}

/** Remember what a full re-render would otherwise lose: the focused field (by id) and the sheet's scroll. */
function captureView() {
  const active = document.activeElement;
  const focused = active && active !== document.body && appRoot.contains(active) ? active : null;
  const sheetBody = appRoot.querySelector('.sheet-body');
  return {
    focusId: focused ? focused.id : '',
    focusInSheet: !!(focused && focused.closest('.sheet')),
    selection: focused && typeof focused.selectionStart === 'number'
      ? [focused.selectionStart, focused.selectionEnd]
      : null,
    sheetScroll: sheetBody ? sheetBody.scrollTop : 0
  };
}

function restoreView(kept, {opening, sameSheet}) {
  if (sameSheet) {
    const sheetBody = appRoot.querySelector('.sheet-body');
    if (sheetBody) sheetBody.scrollTop = kept.sheetScroll;
  }
  const field = kept.focusId ? document.getElementById(kept.focusId) : null;
  if (field && appRoot.contains(field) && !field.closest('[inert]')) {
    field.focus({preventScroll: true});
    if (kept.selection && field.setSelectionRange) {
      try { field.setSelectionRange(kept.selection[0], kept.selection[1]); } catch { /* type without a caret */ }
    }
  } else if (ui.sheet && (opening || kept.focusInSheet)) {
    // Keep keyboard focus inside the open sheet instead of dropping it on <body>.
    appRoot.querySelector('.sheet')?.focus({preventScroll: true});
  }
}

// ---------------------------------------------------------------------------
// Sheets
// ---------------------------------------------------------------------------

export function openSheet(name, data = null) {
  if (!sheets[name]) {
    console.warn('Unknown sheet:', name);
    return;
  }
  if (!ui.sheet) sheetOpener = describeOpener(document.activeElement);
  ui.sheet = name;
  ui.sheetData = data;
  sheetOpenedAt = performance.now();
  formTouched = false;
  render();
  followSheet();
}

/**
 * Remember the button that opened a sheet by its data-* attributes (the
 * element itself is replaced on every render), so closeSheet() can put
 * keyboard focus back on it instead of losing it at the top of the page.
 */
function describeOpener(el) {
  if (!el || !el.dataset || !el.dataset.action || !appRoot.contains(el)) return null;
  if (el.id) return '#' + CSS.escape(el.id);
  // The first class tells apart buttons with the same action (the + button vs. a routine's "Add").
  const kind = el.classList[0] ? '.' + CSS.escape(el.classList[0]) : '';
  const keys = ['action', 'id', 'sheet', 'routine'].filter(key => el.dataset[key] !== undefined);
  return kind + keys.map(key => `[data-${key}="${CSS.escape(el.dataset[key])}"]`).join('');
}

function restoreOpenerFocus() {
  const selector = sheetOpener;
  sheetOpener = null;
  if (!selector) return;
  const el = appRoot.querySelector(selector);
  if (el && !el.closest('[inert]')) el.focus({preventScroll: true});
}

export function closeSheet() {
  if (!ui.sheet) return;
  const layer = appRoot.querySelector('.sheet-layer');
  ui.sheet = null;
  ui.sheetData = null;
  render();
  if (layer) playLeaving(layer);
  restoreOpenerFocus();
  followSheet();
}

/**
 * Slide the removed sheet out. render() has already taken it out of #app, so
 * the old node is put back just before #app as an inert copy that removes
 * itself; later re-renders cannot interrupt it.
 */
function playLeaving(layer) {
  layer.classList.remove('entering');
  layer.classList.add('leaving');
  layer.setAttribute('inert', '');
  layer.setAttribute('aria-hidden', 'true');
  appRoot.before(layer);
  const remove = () => layer.remove();
  layer.addEventListener('animationend', event => {
    if (event.target.classList.contains('sheet')) remove();
  });
  setTimeout(remove, 400); // in case animations are disabled or never fire
}

// ---------------------------------------------------------------------------
// Feedback and saving
// ---------------------------------------------------------------------------

export function toast(message) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  // Longer messages (like "Cloud is asleep…") stay up longer so they can be read: 2.8s to 8s.
  const duration = Math.min(8000, Math.max(2800, String(message).length * 55));
  toastTimer = setTimeout(() => el.classList.remove('show'), duration);
}

let deviceSaved = true;
onDeviceSave(ok => {
  deviceSaved = ok;
  const warning = document.getElementById('storage-warning');
  if (warning) warning.hidden = ok;
  if (!ok) setSaveStatus('Not saved on device');
});

function setSaveStatus(text) {
  if (!deviceSaved && text !== 'Saving…') {
    text = text === 'Synced' ? 'Synced, no local copy' : 'Not saved on device';
  }
  saveStatus = text;
  const el = document.getElementById('saveStatus');
  if (el) el.textContent = text;
  // Today's small "Offline" pill (signed-in only) follows the status without a re-render.
  document.querySelectorAll('[data-offline-pill]').forEach(pill => { pill.hidden = text !== 'Offline'; });
}

/**
 * Debounced save: local storage first, then (when signed in) the cloud
 * content sync (only when habits, routines, rewards or notes changed). A failed
 * sync is shown as Offline and is sent the next time the cloud can be reached.
 */
export function save() {
  grantRankGear(store.get().data);
  noteGoals();
  clearTimeout(saveTimer);
  setSaveStatus('Saving…');
  saveTimer = setTimeout(writeSave, 150);
}

/** The coach notices habits whose number changed, here or on another device (services/coach.js). */
function noteGoals() {
  const {data, completed} = store.get();
  trackGoals(data, completed);
}

/** The save itself, run by the debounce timer or straight away by flushSave(). */
async function writeSave() {
  saveTimer = null;
  const now = store.get();
  await saveState(now.data, now.completed);
  if (!cloudReady) {
    // Not connected (yet): safe on this device; connect() sends it later.
    setSaveStatus(linkedUser() && !signedOutHere() ? 'Offline' : 'Saved');
    return;
  }
  try {
    if (contentChanged(now.data, linkedUser())) await runCloud(pushContent);
    if (runnerChanged(now.data, linkedUser())) await runCloud(pushRunner);
    setSaveStatus('Synced');
  } catch (error) {
    console.error('Cloud content sync failed', error);
    setSaveStatus('Offline');
  }
}

// ---------------------------------------------------------------------------
// Cloud connection
// ---------------------------------------------------------------------------

let cloudLine = Promise.resolve(); // cloud jobs run one at a time, in order
let connecting = null;             // the connect() in progress, so it never runs twice at once
let connectedAt = 0;               // when it last succeeded
const STALE_MS = 60000;            // back in the app after longer than this: look for changes from other devices

/**
 * Run `fn(session)` after every cloud job before it. One at a time matters:
 * a check-off must not overtake the save that creates its habit.
 */
function runCloud(fn) {
  const job = cloudLine.then(() => {
    if (!authSession) throw new Error('You are signed out.');
    return fn(authSession);
  });
  cloudLine = job.catch(() => {});
  return job;
}

/** Send changed content, and show what came in from another device. Runs inside runCloud(). */
async function pushContent(session) {
  if (!contentChanged(store.get().data, session.user.id)) return;
  const cameIn = await syncContent(session, store);
  await closeDay(session, store);
  noteGoals();
  const {data, completed} = store.get();
  await saveState(data, completed);
  if (cameIn) renderUnlessTyping();
}

/** The same for the runner's look, gear, training and best race. Runs inside runCloud(). */
async function pushRunner(session) {
  const cameIn = await syncRunner(session, store);
  const {data, completed} = store.get();
  await saveState(data, completed);
  if (cameIn) renderUnlessTyping();
}

/**
 * Bring this device and the account together (services/cloudLink.js): sends
 * what was done offline, then loads the account. Resolves to
 *   'ready'   connected
 *   'empty'   the account has nothing, this device does: migrate first
 *   'failed'  could not be reached; everything stays on this device for now
 */
function connect() {
  if (connecting) return connecting;
  connecting = (async () => {
    try {
      const firstTime = !cloudReady;
      const result = await runCloud(session => connectCloud(session, store));
      cloudReady = result.ready;
      if (!result.ready) return 'empty';
      connectedAt = Date.now();
      noteGoals();
      followTimeZone().catch(error => console.warn('Reminder time zone not updated', error));
      if (firstTime) refreshCollapsed(); // later on, routines stay as the player left them
      renderUnlessTyping();
      const {data, completed} = store.get();
      await saveState(data, completed);
      setSaveStatus('Synced');
      // Something was done during the last moments of loading: send that as well.
      if (hasOfflineWork() || contentChanged(data, linkedUser())) setTimeout(reconnect, 1000);
      return 'ready';
    } catch (error) {
      console.error('Cloud load failed', error);
      cloudReady = false;
      setSaveStatus('Offline');
      connect.lastError = error;
      return 'failed';
    } finally {
      connecting = null;
    }
  })();
  return connecting;
}

/** Back online, or back in the app: send what the cloud has not seen, and fetch what this device has not. */
async function reconnect() {
  if (!isCloudConfigured() || navigator.onLine === false) return;
  const {data} = store.get();
  const waiting = hasOfflineWork() || contentChanged(data, linkedUser()) || runnerChanged(data, linkedUser());
  if (cloudReady && !waiting && Date.now() - connectedAt < STALE_MS) return;
  if (!authSession && linkedUser() && !signedOutHere()) await startAuth(); // started offline: the sign-in library never loaded
  if (authSession) await connect();
}

/** Read the saved sign-in and follow changes to it. */
let followingAuth = false;
async function startAuth() {
  try {
    authSession = await getSession();
    if (followingAuth) return;
    followingAuth = true;
    await onAuthStateChange(session => {
      // Token refreshes keep the same user: skip the re-render so open forms keep their text.
      const userChanged = (authSession?.user?.id || null) !== (session?.user?.id || null);
      authSession = session;
      if (!userChanged) return;
      cloudReady = false;
      render();
    });
  } catch (error) {
    console.error('Cloud authentication unavailable; continuing locally.', error);
  }
}

// ---------------------------------------------------------------------------
// A new day
// ---------------------------------------------------------------------------

/** Re-render now, or once the player is done with a field or a half-filled form (checked by the day timer). */
let renderWaiting = false;
function renderUnlessTyping() {
  renderWaiting = isEditing() || (!!ui.sheet && formTouched);
  if (!renderWaiting) render();
}

/**
 * The app often stays open overnight. When the date has changed, end a missed
 * streak and show the new day, instead of yesterday's ticks under a new date.
 */
function checkNewDay() {
  const today = localDateKey();
  if (today !== shownDay && !isEditing()) {
    shownDay = today;
    refreshDailyState(store.get().data);
    settleQuests(store.get().data, store.get().completed);
    if (cloudReady) runCloud(session => pushQuests(session, store)).then(renderUnlessTyping).catch(error => console.warn('Quests not sent yet', error));
    ui.collapsed.clear();
    ui.welcomeBack = null;
    save();
    render();
  } else if (renderWaiting) {
    renderUnlessTyping();
  }
}

/** Routines finished earlier today start folded, so the open habits come first. */
function refreshCollapsed() {
  const {data, completed} = store.get();
  const today = localDateKey();
  const planned = new Set(dueTasks(data, today));
  for (const [name, all] of Object.entries(data.routines)) {
    const tasks = all.filter(t => planned.has(t));
    if (tasks.length && tasks.every(t => completed[today + '_' + t.id])) ui.collapsed.add(name);
  }
}

/**
 * Save now if a save is still waiting on the debounce timer. Called when the
 * app is hidden or closed, so a change made in the last moment before leaving
 * (a check-off, then straight to the home screen) is not lost. The local copy
 * (localStorage) is written synchronously inside saveState, before any await.
 */
function flushSave() {
  if (!saveTimer) return;
  clearTimeout(saveTimer);
  writeSave();
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    flushSave();
  } else {
    checkNewDay();
    reconnect();
  }
});
window.addEventListener('pagehide', flushSave);
window.addEventListener('pageshow', checkNewDay);
window.addEventListener('online', reconnect);
setInterval(checkNewDay, 30000);

// ---------------------------------------------------------------------------
// Event dispatch
// ---------------------------------------------------------------------------

const FORM_FIELDS = new Set(['INPUT', 'SELECT', 'TEXTAREA']);
const NON_TEXT_INPUTS = new Set(['button', 'checkbox', 'radio', 'submit', 'reset', 'file', 'range', 'color']);

/** True while the user is typing or choosing in a form field. */
function isEditing() {
  const el = document.activeElement;
  if (!el) return false;
  if (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true;
  return el.tagName === 'INPUT' && !NON_TEXT_INPUTS.has(el.type);
}

const api = {
  store, ui, render, save, toast, openSheet, closeSheet,
  getAuth: () => authSession,
  setAuth: session => { authSession = session; },
  isEditing,
  cloud: {
    /** True when check-offs, rewards and focus blocks should go through the account. */
    ready: () => !!authSession && cloudReady,
    /**
     * True when this device belongs to an account, also while that account is still
     * loading or out of reach. Whatever is done meanwhile has to be noted for it
     * (services/offline.js).
     */
    expected: () => !!linkedUser() || !!authSession || hasSavedSession(),
    run: runCloud,
    connect,
    pushContent,
    /** Signing out: let taps that are still on their way arrive first, but don't wait forever. */
    settle: () => Promise.race([cloudLine, new Promise(done => setTimeout(done, 5000))]),
    /** Signed out on purpose. What this device does from here on is sent at the next sign-in. */
    leave() {
      cloudReady = false;
      noteSignOut();
    },
    /** After a reset: this device has nothing to do with the account any more. */
    forget: unlinkUser,
    /** After importing a backup: its version of everything wins, but it deletes nothing in the account. */
    keepMine() {
      const user = authSession?.user?.id || linkedUser();
      store.get().data.cloudBase = user ? {user, ...EMPTY_BASE} : null;
      store.get().data.runnerBase = user ? {user} : null;
    }
  }
};

const GENERIC_ERROR = 'In Track encountered an error. Your saved data is unchanged.';

/**
 * Async actions still running, keyed by action name + target id (e.g.
 * "redeem:r_123"). A second tap on the same button while its request is
 * still out is ignored, so a slow cloud call can't be sent twice. Taps on
 * other buttons, and quick actions that finish at once, are never held up.
 */
const running = new Set();

function runAction(el, event) {
  const name = el.dataset.action;
  const action = actions[name];
  if (!action) {
    console.warn('No action named "' + name + '"');
    return;
  }
  const key = name + ':' + (el.dataset.id || '');
  if (running.has(key)) return;
  const fail = error => {
    console.error('Action "' + name + '" failed', error);
    toast(GENERIC_ERROR);
  };
  try {
    const result = action(el, event, api);
    if (result && typeof result.then === 'function') {
      running.add(key);
      result.catch(fail).finally(() => running.delete(key));
    }
  } catch (error) {
    fail(error);
  }
}

// data-on="press": run on the first touch instead of on release. The click that
// follows a press is skipped; clicks without one (keyboard, screen reader) still count.
let pressed = '';
document.addEventListener('pointerdown', event => {
  const el = event.target.closest?.('[data-action]');
  pressed = el && el.dataset.on === 'press' ? el.dataset.action : '';
  if (!pressed || event.button > 0 || el.getAttribute('aria-disabled') === 'true') return;
  runAction(el, event);
});

// Clicks: buttons, rows, chips, backdrop. Form fields and forms use change/submit instead.
// The celebration opens by itself: a tap meant for the list just before must not press its buttons.
const SETTLE_SHEET_MS = 400;
document.addEventListener('click', event => {
  if (ui.sheet === 'moment' && performance.now() - sheetOpenedAt < SETTLE_SHEET_MS) return;
  const el = event.target.closest('[data-action]');
  if (!el || FORM_FIELDS.has(el.tagName) || el.tagName === 'FORM') return;
  if (el.dataset.on === 'press' && pressed === el.dataset.action) {
    pressed = '';
    return;
  }
  if (el.disabled || el.getAttribute('aria-disabled') === 'true') return;
  if (el.tagName === 'A') event.preventDefault();
  runAction(el, event);
});

document.addEventListener('change', event => {
  const el = event.target;
  if (!FORM_FIELDS.has(el.tagName) || !el.dataset.action || el.dataset.on === 'input') return;
  runAction(el, event);
});

document.addEventListener('input', event => {
  const el = event.target;
  if (!el.dataset || !el.dataset.action || el.dataset.on !== 'input') return;
  runAction(el, event);
});

// Before the handlers above run: note that a form in a sheet holds unsaved input.
for (const type of ['input', 'change']) {
  document.addEventListener(type, event => {
    if (event.target.closest?.('.sheet form')) formTouched = true;
  }, true);
}

document.addEventListener('submit', event => {
  const form = event.target;
  if (!form.dataset.action) return;
  event.preventDefault();
  formTouched = false;
  runAction(form, event);
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && ui.sheet) closeSheet();
});

// Last-resort handlers: log, and tell the user their data is safe.
window.addEventListener('error', event => {
  console.error(event);
  toast(GENERIC_ERROR);
});
window.addEventListener('unhandledrejection', event => {
  console.error(event.reason);
});

// ---------------------------------------------------------------------------
// Startup
// ---------------------------------------------------------------------------

// Tells the start-up intro (ui/intro.js) that local data is on screen, so it
// can stop holding its last frame and fade into the app. Cloud loading carries
// on afterwards and never delays this.
function signalReady() {
  if (window.__inTrackReady) return;
  window.__inTrackReady = true;
  try { window.dispatchEvent(new Event('intrack:ready')); } catch (e) { /* the intro also gives up waiting on its own */ }
}

/**
 * "Done" on the daily reminder: tick that habit, once. Signed in, this waits for the
 * account first, because the habit may have been ticked on another device already.
 */
function tickFromReminder(id) {
  const {data, completed} = store.get();
  if (!allTasks(data).some(t => String(t.id) === id)) return toast('That habit is not there any more');
  if (completed[localDateKey() + '_' + id]) return toast('Already done today');
  if (ui.sheet) closeSheet();
  ui.tab = 'Today';
  render();
  actions.toggleTask({dataset: {id}}, null, api);
}
// Let the user finish a race, note or edit before switching releases.
if (navigator.serviceWorker?.controller) {
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    toast('Update available. Reopen In-Track when you’re ready.');
  });
}

const reminderDone = new URLSearchParams(location.search).get('done'); // handled at the end of init()
navigator.serviceWorker?.addEventListener('message', event => {
  if (event.data?.done) reconnect().then(() => tickFromReminder(String(event.data.done)));
});

/** Long-press shortcuts on the app icon (manifest.webmanifest) open the app with ?go=add, focus or race. */
function openShortcut() {
  const go = new URLSearchParams(location.search).get('go');
  if (!go && !reminderDone) return;
  history.replaceState(null, '', location.pathname); // so a reload doesn't open it again
  if (ui.sheet) return; // a new player makes their runner first
  if (go === 'race') actions.openRace(null, null, api);
  else if (go === 'focus') openSheet('focus');
  else if (go === 'add') openSheet('addHabit');
}

// From an email link. Read now: the sign-in library clears it from the address.
const emailLink = emailLinkKind();

async function init() {
  // Colour theme first (index.html already set it; this also syncs the browser bar colour).
  applyTheme(getTheme());
  watchBackButton(() => !!ui.sheet, closeSheet); // Back closes an open sheet first
  watchKeyboard(); // keeps sheets above the on-screen keyboard
  // Load and show local data first. Cloud/CDN availability must never block the app UI.
  const saved = await loadState();
  if (saved?.data) {
    const completed = saved.completed && typeof saved.completed === 'object' ? saved.completed : {};
    store.replace(saved.data, completed);
  }
  // Not known yet which rules count: with an account, the old ones until the account has answered.
  const {data} = store.get();
  if (data.rules === null) data.rules = api.cloud.expected() ? 1 : 3;
  // Without an account nothing has to wait for a database update.
  if (data.rules < 3 && !api.cloud.expected()) data.rules = 3;
  refreshDailyState(data);
  settleQuests(data, store.get().completed); // today's quests, and what is already reached (on the day of this update)
  noteGoals();
  refreshCollapsed();
  render();

  // Runner character: load its art, then redraw so the Locker and Profile show it.
  // New players (no character yet) get the character creator first.
  loadParts().then(ok => { if (ok && !isEditing()) render(); });
  if (!store.get().data.runner?.avatar && !ui.sheet) {
    openSheet('creator', creatorSheets.creatorData(store.get().data, true));
  }
  openShortcut();
  followSheet(); // after a reload with a sheet open: clear its history entry
  signalReady();
  // After the ready signal: some browsers keep this pending while they ask the user.
  await persistStorage();

  if (isCloudConfigured()) await startAuth();
  if (emailLink === 'recovery' && authSession) openSheet('newPassword');
  else if (emailLink) toast('This email link has expired or was already used. Ask for a new one under Profile, Cloud & backup.');
  if (authSession && await connect() === 'failed') {
    toast(cloudErrorMessage(connect.lastError, 'Cloud data could not be loaded', navigator.onLine)
      + ' You can keep using the app while it reconnects.');
  }
  renderUnlessTyping();
  if (reminderDone) tickFromReminder(reminderDone);
}

shopScreen.startRewardTicker(api); // one 1s interval for reward countdowns
focusSheets.startFocusTicker(api); // one 1s interval for the focus timer (state lives in ui/focus.js)
init();
