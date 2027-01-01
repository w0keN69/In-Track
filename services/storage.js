import {STORAGE_KEY, clone} from '../data/defaults.js';

const DB = 'ProductivityRPGDB', STORE = 'state';

// Both copies use the same existing envelope and keys. A successful put
// request is not a durable save until the transaction actually commits.
function deviceState(payload) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB, 1);
    let blocked = false;
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onerror = () => reject(open.error);
    open.onblocked = () => {
      blocked = true;
      reject(new Error('Device storage is busy'));
    };
    open.onsuccess = () => {
      const db = open.result;
      try {
        if (blocked) return; // Never apply a blocked write after a newer save.
        const tx = db.transaction(STORE, payload ? 'readwrite' : 'readonly');
        const store = tx.objectStore(STORE);
        const request = payload ? store.put(payload, 'current') : store.get('current');
        tx.oncomplete = () => resolve(payload ? true : request.result);
        tx.onerror = tx.onabort = () => reject(tx.error);
      } catch (error) {
        reject(error);
      } finally {
        // Closing permits an active transaction to finish.
        db.close();
      }
    };
  });
}

const record = value => !!value && typeof value === 'object' && !Array.isArray(value);
function usable(snapshot) {
  return record(snapshot?.data) && Object.keys(snapshot.data).length > 0 &&
    (snapshot.completed == null || record(snapshot.completed));
}
const timestamp = snapshot => Date.parse(snapshot?.savedAt) || 0;

export async function loadState() {
  let local = null;
  try { local = JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch { /* Try IndexedDB. */ }
  if (!usable(local)) local = null;
  // A quota error may leave a perfectly readable but stale first copy.
  // Don't let a stalled database prevent a valid local copy opening.
  let timer;
  try {
    const read = deviceState();
    const db = local ? await Promise.race([read, new Promise(resolve => {
      timer = setTimeout(() => resolve(null), 1500);
    })]) : await read;
    if (usable(db) && (!local || timestamp(db) > timestamp(local))) return db;
  } catch { /* Use the other copy. */ }
  finally { clearTimeout(timer); }
  return local;
}

let notifySave = () => {};
let revision = 0, lastWrite = 0;
export function onDeviceSave(callback) { notifySave = callback; }

export async function saveState(data, completed) {
  const writing = ++revision;
  // Even two edits in one clock tick must have an unambiguous order if a store fails.
  lastWrite = Math.max(Date.now(), lastWrite + 1);
  const payload = {data: clone(data), completed: clone(completed), savedAt: new Date(lastWrite).toISOString()};
  let saved = false;
  // Keep this synchronous for pagehide, even when the database is slow.
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    saved = true;
  } catch { /* The database may still have space. */ }
  try { await deviceState(payload); saved = true; } catch { /* Report the combined result. */ }
  if (writing === revision) notifySave(saved);
  return saved ? payload.savedAt : null;
}

export async function persistStorage(){try{if(navigator.storage?.persist)await navigator.storage.persist();}catch{}}
export function exportBackup(data,completed){const payload={app:'In Track',version:data.version,exportedAt:new Date().toISOString(),data,completed};const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='in-track-backup-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),500);}
// What still has to reach the cloud is kept in services/offline.js.
