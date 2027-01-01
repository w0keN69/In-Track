import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const worker = read('sw.js'), index = read('index.html'), update = read('update.html');
const version = worker.match(/in-track-v(\d+)/)[1];

function simulateWorker(stale = false) {
  const paths = new Map(), removed = [], handlers = {};
  let skipped = false, claimed = false;
  const root = 'https://example.org/In-Track/';
  const cache = {
    addAll(requests) {
      for (const {url} of requests) {
        const path = url.slice(root.length);
        const content = read(path || 'index.html');
        paths.set(url, stale && !path ? 'old index' : content);
      }
    },
    async match(path) {
      const url = new URL(path.url || path, root);
      url.search = '';
      return paths.has(url.href) ? new Response(paths.get(url.href)) : undefined;
    }
  };
  runInNewContext(worker, {
    URL, Request: class extends Request {constructor(url, options) {super(new URL(url, root), options);}},
    caches: {
      open: async () => cache,
      keys: async () => ['in-track-v1', 'in-track-v' + version, 'other-app'],
      delete: key => removed.push(key)
    },
    self: {
      location: new URL(root), addEventListener: (name, fn) => handlers[name] = fn,
      skipWaiting() { skipped = true; }, clients: {claim() { claimed = true; }}
    },
    fetch: async () => {throw Error('offline');}
  });
  return {
    run: name => new Promise(resolve => handlers[name]({waitUntil: resolve})),
    fetch: path => new Promise(resolve => handlers.fetch({request: new Request(new URL(path, root)), respondWith: resolve})),
    navigate: path => new Promise(resolve => handlers.fetch({
      request: {url: new URL(path, root).href, method: 'GET', mode: 'navigate'}, respondWith: resolve
    })),
    state: () => ({skipped, claimed, removed}), paths
  };
}

test('install checks both entry points, serves the update page offline and preserves other caches', async () => {
  const sw = simulateWorker();
  await sw.run('install');
  await sw.run('activate');
  assert.deepEqual(sw.state(), {skipped: true, claimed: true, removed: ['in-track-v1']});
  assert.equal(await (await sw.fetch('./update.html')).text(), update);
  assert.equal(await (await sw.fetch('./?go=race')).text(), index);
  assert.equal(await (await sw.fetch('./ui/app.js?v=' + version)).text(), read('ui/app.js'));
  assert.equal(await (await sw.fetch('./ui/runner/straight.js')).text(), read('ui/runner/straight.js'));
  assert.equal(await (await sw.fetch('./ui/runner/rankCards.js')).text(), read('ui/runner/rankCards.js'));
  assert.ok(sw.paths.has('https://example.org/In-Track/public/runner/showcase.webp'));
  assert.ok(![...sw.paths.keys()].some(url => url.endsWith('/sw.js')));
});

test('a stale page during deployment cannot replace a working installation', async () => {
  const sw = simulateWorker(true);
  await assert.rejects(sw.run('install'), /Inconsistent app version/);
  assert.equal(sw.state().skipped, false);
});

async function check({online = true, published = worker, served = index, slow = false, failed = false} = {}) {
  const elements = {title: {}, detail: {}, open: {}, retry: {hidden: true}};
  const calls = [];
  const active = {state: 'activated'};
  const reg = {active, async update() {
    calls.push('update');
    if (failed) throw Error('network');
    if (slow) reg.installing = {state: 'installing'};
  }};
  const serviceWorker = {
    controller: active,
    async register(path, options) {
      assert.equal(options.updateViaCache, 'none');
      assert.equal(path, './sw.js');
      return reg;
    }
  };
  const script = update.match(/<script>([\s\S]+?)<\/script>/)[1];
  await runInNewContext(script, {
    navigator: {onLine: online, serviceWorker},
    document: {getElementById: id => elements[id]},
    fetch: async (path, opts) => {
      calls.push(path);
      assert.equal(opts.cache, 'no-store');
      return new Response(path === './sw.js' ? published : served);
    },
    setTimeout(fn, ms) {
      if (ms === 60000) return 1;
      calls.push('wait');
      reg.installing = null;
      if (reg.active === active) reg.active = {state: 'activated'};
      else serviceWorker.controller = reg.active;
      queueMicrotask(fn);
    },
    clearTimeout() {}
  });
  return {elements, calls};
}

test('updater waits for activation and control before offering to open the new version', async () => {
  const {elements, calls} = await check({slow: true});
  assert.deepEqual(calls, ['./sw.js', 'update', 'wait', 'wait', './']);
  assert.equal(elements.title.textContent, 'In-Track v' + version + ' is ready');
  assert.equal(elements.open.textContent, 'Open In-Track');
});

test('offline, failed or mismatched updates offer retry without claiming success', async () => {
  for (const options of [{online: false}, {failed: true}, {published: index}, {served: index.replace('app.js?v=' + version, 'app.js?v=1')}]) {
    const {elements} = await check(options);
    assert.equal(elements.retry.hidden, false);
    assert.equal(elements.title.textContent, 'Update not confirmed');
  }
});

test('a returning client checks once per minute without automatically refreshing', () => {
  const script = [...index.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)[1];
  const events = {};
  let calls = 0;
  const reg = {update: async () => {calls++;}};
  const target = {addEventListener: (key, callback) => events[key] = callback};
  runInNewContext(script, {
    document: target, window: target,
    navigator: {onLine: true, serviceWorker: {register: () => ({then(fn) {fn(reg); return Promise.resolve();}})}}
  });
  target.hidden = true;
  events.visibilitychange();
  assert.equal(calls, 0);
  target.hidden = false;
  events.visibilitychange();
  events.online();
  assert.equal(calls, 1);
});

function notificationTarget(paths) {
  const urls = paths.map(p => new URL(p, 'https://example.org/In-Track/').href);
  const events = {}, actions = [];
  const clients = {
    matchAll: async () => urls.map(url => ({
      url, postMessage: msg => actions.push(['done',url,msg.done]),
      focus: () => actions.push(['focus',url])
    })),
    openWindow: path => actions.push(['open',path])
  };
  runInNewContext(worker, {
    URL,
    self: {location:new URL('https://example.org/In-Track/sw.js'),clients,
      addEventListener:(name,fn)=>{events[name]=fn;}}
  });
  return async action=>{
    await new Promise(resolve=>events.notificationclick({
      action, notification:{close(){},data:{habit:'water & rest'}},waitUntil:resolve
    }));
    return actions;
  };
}

test('Done reaches the app instead of an update page or another project on this host',async()=>{
  const target='https://example.org/In-Track/index.html?go=focus';
  const fire=notificationTarget(['/DifferentApp/','./update.html',target]);
  assert.deepEqual(await fire('done'),[['done',target,'water & rest'],['focus',target]]);
});

test('a reminder opens a fresh app window when only the update page is open',async()=>{
  assert.deepEqual(await notificationTarget(['./update.html'])('done'),[['open','./?done=water%20%26%20rest']]);
  assert.deepEqual(await notificationTarget([])('open'),[['open','./']]);
});

test('offline navigation falls back to the active app, missing modules never receive HTML',async()=>{
  const sw=simulateWorker();
  await sw.run('install');
  await sw.run('activate');
  assert.equal((await sw.navigate('./missing')).status,200);
  assert.equal(await (await sw.navigate('./missing')).text(),index);
  await assert.rejects(sw.fetch('./missing.js'),/offline/);
});
