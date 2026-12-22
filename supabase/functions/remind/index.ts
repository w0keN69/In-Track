// In Track: sends the daily reminder. A Supabase Edge Function (runs on the server, not in the app).
//
//   GET   returns {key}: the public key a phone needs to accept notifications from here.
//         The key pair is made the first time and kept in the table reminder_keys.
//   POST  called every few minutes by the database (supabase/2026-12-22_daily_reminder.sql)
//         with the header x-reminder-secret: sends the reminders that are due.
//
// Deploy with "Verify JWT" off: the GET answer is public, and POST checks its own secret.
// SUPABASE_URL and SUPABASE_SECRET_KEYS are filled in by Supabase itself.
//
// Notifications follow the web push standards, written out below with the built-in crypto
// so nothing has to be installed: RFC 8291 (encryption) and RFC 8292 (sender's signature).

const encoder = new TextEncoder();

// ---------------------------------------------------------------------------
// Web push
// ---------------------------------------------------------------------------

export function toBase64Url(bytes: Uint8Array): string {
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(text: string): Uint8Array {
  const raw = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, char => char.charCodeAt(0));
}

function join(...parts: Uint8Array[]): Uint8Array {
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) { all.set(part, at); at += part.length; }
  return all;
}

async function hkdf(salt: Uint8Array, secret: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({name: 'HKDF', hash: 'SHA-256', salt, info}, key, length * 8));
}

/** Encrypt a message so that only this phone can read it (`p256dh` and `auth` come from its subscription). */
export async function encrypt(
  message: string, p256dh: string, auth: string,
  salt = crypto.getRandomValues(new Uint8Array(16)), sender?: CryptoKeyPair
): Promise<Uint8Array> {
  const curve = {name: 'ECDH', namedCurve: 'P-256'};
  const phoneKey = fromBase64Url(p256dh);
  const pair = sender || await crypto.subtle.generateKey(curve, true, ['deriveBits']) as CryptoKeyPair;
  const ownKey = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const phone = await crypto.subtle.importKey('raw', phoneKey, curve, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({name: 'ECDH', public: phone}, pair.privateKey, 256));

  const seed = await hkdf(fromBase64Url(auth), shared, join(encoder.encode('WebPush: info\0'), phoneKey, ownKey), 32);
  const key = await hkdf(salt, seed, encoder.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, seed, encoder.encode('Content-Encoding: nonce\0'), 12);
  const aes = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']);
  // One record; the 2 marks it as the last.
  const body = new Uint8Array(await crypto.subtle.encrypt({name: 'AES-GCM', iv: nonce}, aes, join(encoder.encode(message), new Uint8Array([2]))));
  return join(salt, new Uint8Array([0, 0, 16, 0, ownKey.length]), ownKey, body); // record size 4096
}

/** The signature that tells the push service who is sending. */
export async function signature(endpoint: string, publicKey: string, privateKey: JsonWebKey, now = Date.now()): Promise<string> {
  const part = (value: unknown) => toBase64Url(encoder.encode(JSON.stringify(value)));
  const unsigned = part({typ: 'JWT', alg: 'ES256'}) + '.' + part({
    aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: 'https://w0ken69.github.io/productivity-rpg/'
  });
  const key = await crypto.subtle.importKey('jwk', privateKey, {name: 'ECDSA', namedCurve: 'P-256'}, false, ['sign']);
  const signed = new Uint8Array(await crypto.subtle.sign({name: 'ECDSA', hash: 'SHA-256'}, key, encoder.encode(unsigned)));
  return `vapid t=${unsigned}.${toBase64Url(signed)}, k=${publicKey}`;
}

// ---------------------------------------------------------------------------
// The function itself
// ---------------------------------------------------------------------------

const CORS = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info'};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {status, headers: {...CORS, 'Content-Type': 'application/json'}});

/** The server's own key. New ones go in the apikey header only; the older kind (until the end of 2026) needs both. */
function keyHeaders(): Record<string, string> {
  const secret = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}').default;
  if (secret) return {apikey: secret};
  const old = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  return {apikey: old, Authorization: 'Bearer ' + old};
}

/** Call the database as the server. */
async function database(path: string, options: RequestInit = {}) {
  const response = await fetch(Deno.env.get('SUPABASE_URL') + '/rest/v1/' + path, {
    ...options, headers: {...keyHeaders(), 'Content-Type': 'application/json'}
  });
  if (!response.ok) throw new Error('Database: ' + response.status);
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

/** {secret, vapid_public, vapid_private}; the key pair is made on the first call. */
async function loadKeys() {
  const read = async () => (await database('reminder_keys?select=*'))[0];
  const keys = await read();
  if (keys.vapid_public) return keys;
  const pair = await crypto.subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify']) as CryptoKeyPair;
  await database('reminder_keys?vapid_public=is.null', { // only the first of two calls at once counts
    method: 'PATCH',
    body: JSON.stringify({
      vapid_public: toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))),
      vapid_private: await crypto.subtle.exportKey('jwk', pair.privateKey)
    })
  });
  return read();
}

type Reminder = {endpoint: string, p256dh: string, auth: string, habit_id: string, habit_name: string, open: number};

/** What the notification says. Friendly, never about what was missed. */
export function reminderMessage(r: Reminder) {
  const others = r.open - 1;
  return {
    title: r.open === 1 ? 'One habit left today' : `${r.open} habits left today`,
    body: r.habit_name + (others ? ` and ${others} more. Start with one.` : ' finishes your day.'),
    habit: r.habit_id
  };
}

async function sendAll() {
  const keys = await loadKeys();
  const due: Reminder[] = await database('rpc/take_due_reminders', {method: 'POST', body: '{}'});
  let sent = 0;
  await Promise.all(due.map(async r => {
    try {
      const response = await fetch(r.endpoint, {
        method: 'POST',
        headers: {
          Authorization: await signature(r.endpoint, keys.vapid_public, keys.vapid_private),
          'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '10800', Urgency: 'normal'
        },
        body: await encrypt(JSON.stringify(reminderMessage(r)), r.p256dh, r.auth)
      });
      if (response.ok) sent++;
      // This phone took back its permission or removed the app.
      else if (response.status === 404 || response.status === 410) {
        await database('push_subscriptions?endpoint=eq.' + encodeURIComponent(r.endpoint), {method: 'DELETE'});
      } else console.error('Push service answered', response.status);
    } catch (error) {
      console.error('Reminder not sent:', error instanceof Error ? error.message : error);
    }
  }));
  return {due: due.length, sent};
}

/** Compare without giving away how much was right. */
function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

export async function handle(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, {headers: CORS});
  try {
    const keys = await loadKeys();
    if (request.method === 'GET') return reply({key: keys.vapid_public});
    if (request.method !== 'POST' || !sameSecret(request.headers.get('x-reminder-secret') || '', keys.secret)) return reply({error: 'Not allowed'}, 403);
    return reply(await sendAll());
  } catch (error) {
    console.error(error);
    return reply({error: 'The reminder service is not set up yet'}, 503);
  }
}

if (typeof Deno !== 'undefined') Deno.serve(handle);
