// The daily reminder: a notification at a time the player picks, sent by the
// server (supabase/functions/remind) while a planned habit is still open.
//
// It needs a signed-in account, the database step supabase/2026-12-22_daily_reminder.sql
// with the function `remind`, and a phone or browser that can receive notifications.
//
//   reminderSupport()   can this device receive them? '' = yes, else the reason in words
//   loadReminder()      {time, on} as the account and this device have it
//   saveReminder(time)  switch it on here, or change the time (asks for permission)
//   stopReminder()      switch it off on this device

import {getClient} from './auth.js';

const keyUrl = () => window.INTRACK_SUPABASE_CONFIG.url.replace(/\/$/, '') + '/functions/v1/remind';
const NOT_SET_UP = 'Reminders are not switched on in the database yet.';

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
  const {data, error} = await client.from('reminders').select('remind_at').maybeSingle();
  if (error) throw explain(error);
  return {time: data ? String(data.remind_at).slice(0, 5) : '', on: !!data && !!await subscription()};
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
  const {error} = await (await getClient()).rpc('save_reminder', {
    p_time: time, p_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    p_endpoint: endpoint, p_p256dh: keys.p256dh, p_auth: keys.auth
  });
  if (error) throw explain(error);
}

export async function stopReminder() {
  const sub = await subscription();
  if (!sub) return;
  const {error} = await (await getClient()).rpc('remove_reminder', {p_endpoint: sub.endpoint});
  if (error) throw explain(error);
  await sub.unsubscribe();
}
