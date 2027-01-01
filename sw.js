// In Track service worker.
// Bump CACHE (and the ?v= in index.html) whenever any asset below changes.
const CACHE = 'in-track-v66';

// Every file the app loads at runtime (app shell + ES modules).
const ASSETS = [
  './',
  './index.html',
  './update.html',
  './config.js',
  './manifest.webmanifest',
  './public/icons/favicon-32.png',
  './public/icons/apple-touch-icon.png',
  './public/icons/icon-192.png',
  './public/icons/icon-512.png',
  './public/icons/maskable-192.png',
  './public/icons/maskable-512.png',
  './public/gear/ember-high.png',
  './public/gear/ember-high-run.png',
  './public/runner/showcase.webp',
  './public/runner/rookie.png',
  './public/runner/club.png',
  './public/runner/pro.png',
  './public/runner/blaze.png',
  './public/runner/parts/parts.json',
  './public/runner/parts/armFar.png',
  './public/runner/parts/armNear.png',
  './public/runner/parts/legFar.png',
  './public/runner/parts/legFarStripe.png',
  './public/runner/parts/legFarShoeStripe.png',
  './public/runner/parts/legFarSpikes.png',
  './public/runner/parts/legNear.png',
  './public/runner/parts/legNearStripe.png',
  './public/runner/parts/legNearShoeStripe.png',
  './public/runner/parts/legNearSpikes.png',
  './public/runner/parts/torso.png',
  './public/runner/parts/torsoStripe.png',
  './public/runner/parts/torsoBib.png',
  './public/runner/parts/waist.png',
  './public/runner/parts/head.png',
  './public/runner/parts/hair.png',
  './public/runner/parts/headwear.png',
  './public/intro/tile.webp',
  './public/intro/ring.png',
  './public/intro/dot.png',
  './public/intro/line.png',
  './public/intro/logo-ember-512.png',
  './public/fonts/kanit-latin-900-italic.woff2',
  './core/store.js',
  './data/defaults.js',
  './utils/date.js',
  './utils/hash.js',
  './services/auth.js',
  './services/avatar.js',
  './services/cloudGame.js',
  './services/coach.js',
  './services/cloudGear.js',
  './services/cloudHistory.js',
  './services/contentSync.js',
  './services/cloudRewards.js',
  './services/cloudSync.js',
  './services/cloudLink.js',
  './services/game.js',
  './services/gear.js',
  './services/insights.js',
  './services/migration.js',
  './services/offline.js',
  './services/quests.js',
  './services/reminder.js',
  './services/runner.js',
  './services/runnerSync.js',
  './services/schedule.js',
  './services/sprint.js',
  './services/storage.js',
  './ui/app.js',
  './ui/backButton.js',
  './ui/feedback.js',
  './ui/focus.js',
  './ui/helpers.js',
  './ui/icons.js',
  './ui/intro.js',
  './ui/introTimeline.js',
  './ui/share.js',
  './ui/styles.css',
  './ui/templates.js',
  './ui/theme.js',
  './ui/viewModel.js',
  './ui/viewport.js',
  './ui/runner/avatar.js',
  './ui/runner/effects.js',
  './ui/runner/fitting.js',
  './ui/runner/rankCards.js',
  './ui/runner/gearArt.js',
  './ui/runner/collectionArt.js',
  './ui/runner/collectionTrails.js',
  './ui/runner/shoeDetail.js',
  './ui/runner/holdArt.js',
  './ui/runner/race.js',
  './ui/runner/scene.js',
  './ui/runner/straight.js',
  './ui/runner/sprites.js',
  './ui/runner/tracks.js',
  './ui/runner/trails.js',
  './ui/screens/profile.js',
  './ui/screens/progress.js',
  './ui/screens/quests.js',
  './ui/screens/shop.js',
  './ui/screens/shopGear.js',
  './ui/screens/today.js',
  './ui/sheets/creator.js',
  './ui/sheets/focus.js',
  './ui/sheets/habit.js',
  './ui/sheets/moment.js',
  './ui/sheets/habitQuest.js',
  './ui/sheets/notes.js',
  './ui/sheets/password.js',
  './ui/sheets/runner.js'
];

// Install: pre-cache the shell. cache:'reload' bypasses the HTTP cache so a
// new cache never stores stale modules (old + new modules mixed would crash).
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(ASSETS.map(url => new Request(url, { cache: 'reload' }))))
      .then(async () => {
        // If Pages still serves an older entry point, keep the working version
        // in control. A subsequent update check can retry the whole install.
        const cache = await caches.open(CACHE);
        const version = CACHE.split('-v')[1];
        for (const path of ['./', './index.html']) {
          const html = await (await cache.match(path)).text();
          for (const entry of ['app', 'intro']) {
            if (!html.includes('src="ui/' + entry + '.js?v=' + version + '"')) {
              throw new Error('Inconsistent app version');
            }
          }
        }
        return self.skipWaiting();
      })
  );
});

// Daily reminder: the message comes from supabase/functions/remind as {title, body, habit}.
self.addEventListener('push', event => {
  let message = {};
  try { message = event.data.json(); } catch { /* empty or unreadable: the general text below */ }
  event.waitUntil(self.registration.showNotification(message.title || 'Your habits are waiting', {
    body: message.body || 'Start with one.',
    icon: 'public/icons/icon-192.png',
    tag: 'daily-reminder', // a new reminder replaces the old one
    data: {habit: message.habit || ''},
    // Shown on Android. An iPhone only opens the app.
    actions: message.habit ? [{action: 'done', title: 'Done'}, {action: 'open', title: 'Open app'}] : []
  }));
});

// "Done" ticks the habit in the app itself, because only the app is signed in. An app that
// is already open gets a message; otherwise it is opened with ?done=<habit>.
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const habit = event.action === 'done' ? event.notification.data?.habit : '';
  event.waitUntil((async () => {
    // The update page and other projects on this host cannot tick habits.
    const windows = await self.clients.matchAll({type: 'window', includeUncontrolled: true});
    const root = new URL('./', self.location.href);
    const open = windows.find(client => {
      const url = new URL(client.url);
      return url.origin === root.origin &&
        (url.pathname === root.pathname || url.pathname === root.pathname + 'index.html');
    });
    if (!open) return self.clients.openWindow('./' + (habit ? '?done=' + encodeURIComponent(habit) : ''));
    if (habit) open.postMessage({done: habit});
    return open.focus();
  })());
});

// Activate: drop caches from older versions and take control of open pages.
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => /^in-track-v\d+$/.test(key) && key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

// Fetch (same-origin GETs only): from this version's cache, else the network;
// only offline navigations fall back to the current shell.
// Files are never written into the cache here. The install step above fetched one
// complete, matching set; mixing in single newer files (while a new version is
// only half installed) could leave modules that don't fit together, and then the
// app would not start.
// ignoreSearch lets versioned URLs (app.js?v=26) hit the
// un-versioned entries pre-cached above, so they also work offline.
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  // Same-origin only: Supabase REST/auth and the CDN are left to the browser,
  // so API reads are never cached or served stale.
  if (new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(CACHE)
      .then(cache => cache.match(event.request, { ignoreSearch: true }))
      // 'no-cache' asks the server whether the file changed instead of trusting the
      // browser's own copy (GitHub Pages lets it keep files for 10 minutes).
      .then(cached => cached || fetch(event.request, { cache: 'no-cache' }))
      .catch(async error => {
        if (event.request.mode !== 'navigate') throw error;
        const fallback = await (await caches.open(CACHE)).match('./index.html');
        if (!fallback) throw error;
        return fallback;
      })
  );
});
