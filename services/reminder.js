// The daily reminder: one notification a day, switched on or off per phone, sent by the
// server (supabase/functions/remind) while a planned habit is still open.
//
// It needs a signed-in account, the database step supabase/2026-12-22_daily_reminder.sql
// with the function `remind`, and a phone or browser that can receive notifications.
//
//   reminderSupport()   can this device receive them? '' = yes, else the reason in words
//   loadReminder()      {time, zone, on} as the account and this device have it
//   saveReminder(time)  switch it on here, or change the time (asks for permission)
//   stopReminder()      switch it off on this device
//   followTimeZone()    after travelling: move the reminder to the phone's new time zone
//
// The time zone always comes from the device. A phone travels with the player, so it
// decides; a computer (its clock may be set to another country) only fills it in when
// the account has none yet.

import {getClient} from './auth.js';

const keyUrl = () => window.INTRACK_SUPABASE_CONFIG.url.replace(/\/$/, '') + '/functions/v1/remind';
const NOT_SET_UP = 'Reminders are not switched on in the database yet.';

export const DEFAULT_TIME = '18:00';

// What this device last saved, {time, zone}: the time returns after off and on again,
// and a new time zone is noticed without asking the server.
const MEMORY_KEY = 'inTrackReminder';
function remembered() {
  try { return JSON.parse(localStorage.getItem(MEMORY_KEY)) || {}; } catch { return {}; }
}
function remember(value) {
  try { localStorage.setItem(MEMORY_KEY, JSON.stringify(value)); } catch { /* storage blocked: only a convenience */ }
}

const zoneHere = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const isPhone = () => /Android|iPhone|iPad|Mobile/.test(navigator.userAgent);

/** Pure: the time zone to save, from the device's own zone and the one the account has. */
export function chooseZone(here, saved, phone) {
  return phone || !saved ? here : saved;
}

export function reminderSupport() {
  const isApple = /iPhone|iPad/.test(navigator.userAgent);
  const installed = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (isApple && !installed) return 'On an iPhone, first add In Track to your Home Screen (Share, then Add to Home Screen) and open it from there.';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'This browser can\'t receive notifications.';
  if (Notification.permission === 'denied') return 'Notifications for In Track are blocked. Allow them in your phone\'s settings, then come back here.';
  return '';
}

async function subscription() {
  const registration = await navigator.serviceWorker.getRegistration();
  return registration ? registration.pushManager.getSubscription() : null;
}

/** An error in words the player can use. A missing table or function means the SQL file has not been run. */
function explain(error) {
  return /could not find|does not exist|schema cache/i.test(String(error?.message)) ? new Error(NOT_SET_UP) : error;
}

export async function loadReminder() {
  const client = await getClient();
  const {data, error} = await client.from('reminders').select('remind_at,time_zone').maybeSingle();
  if (error) throw explain(error);
  return {
    time: data ? String(data.remind_at).slice(0, 5) : remembered().time || DEFAULT_TIME,
    zone: data?.time_zone || '',
    on: !!data && !!await subscription()
  };
}

/** The server's public key, which the browser needs before it can subscribe. */
async function serverKey() {
  let response;
  try { response = await fetch(keyUrl()); } catch { throw new Error(navigator.onLine === false ? 'You are offline.' : NOT_SET_UP); }
  const key = response.ok ? (await response.json()).key : '';
  if (!key) throw new Error(NOT_SET_UP);
  return Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
}

const sameKey = (a, b) => !!a && a.byteLength === b.length && new Uint8Array(a).every((byte, i) => byte === b[i]);

/** Resolves to the time zone the reminder now uses. */
export async function saveReminder(time) {
  if (await Notification.requestPermission() !== 'granted') throw new Error('Allow notifications to get a reminder.');
  const key = await serverKey();
  const registration = await navigator.serviceWorker.ready;
  let sub = await registration.pushManager.getSubscription();
  if (sub && !sameKey(sub.options.applicationServerKey, key)) { // made for an earlier key: the server can't use it
    await sub.unsubscribe();
    sub = null;
  }
  sub ||= await registration.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: key});
  const {endpoint, keys} = sub.toJSON();
  const zone = chooseZone(zoneHere(), (await loadReminder()).zone, isPhone());
  const {error} = await (await getClient()).rpc('save_reminder', {
    p_time: time, p_zone: zone,
    p_endpoint: endpoint, p_p256dh: keys.p256dh, p_auth: keys.auth
  });
  if (error) throw explain(error);
  remember({time, zone: zoneHere()});
  return zone;
}

/** Called each time the app has reached the account. Does nothing unless this phone's zone changed. */
export async function followTimeZone() {
  const last = remembered().zone;
  if (!last || last === zoneHere() || !isPhone() || reminderSupport() || !await subscription()) return;
  const {time, on} = await loadReminder();
  if (on) await saveReminder(time);
}

export async function stopReminder() {
  const sub = await subscription();
  if (!sub) return;
  const {error} = await (await getClient()).rpc('remove_reminder', {p_endpoint: sub.endpoint});
  if (error) throw explain(error);
  await sub.unsubscribe();
}
