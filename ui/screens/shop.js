// Shop screen, two segments:
//   Locker   your runner, the gear you own and your rank kits (ui/sheets/runner.js)
//   Shop     coins, gear to try on and buy (ui/screens/shopGear.js) and "My treats":
//            the player's own real-life rewards, with their timers
//
// Module contract (full version at the top of ui/app.js):
//   render(ctx) -> HTML string for the whole screen, starting with its header.
//   actions     -> {name(el, event, api)} handlers merged into the app registry.
//
// Actions defined here (gear actions: shopGear.js):
//   setShopTab    switch Locker / Shop            data-shop-tab, optional data-slot
//   redeem        spend coins on a treat          data-id, data-cloud-id
//   toggleTreatForm  fold the "Add a treat" form in or out
//   addReward     add a treat (form)              fields: rewardName, rewardCost, rewardTime
//   deleteReward  delete a treat (asks first)     data-id
//
// Also exports startRewardTicker(api): app.js calls it once at startup. It owns
// the single 1s interval that counts running treats down. In the code and the
// saved data treats are called rewards, as they always were.

import {esc, formatDateTime, formatRemaining, cloudErrorMessage, plural, newId} from '../helpers.js';
import {icon} from '../icons.js';
import {redeemCloudReward} from '../../services/cloudRewards.js';
import {linkedUser, noteRedeem, signedOutHere} from '../../services/offline.js';
import {localDateKey} from '../../utils/date.js';
import {locker} from '../sheets/runner.js';
import {gearStage, gearSections, leaveGear, actions as gearActions} from './shopGear.js';

export {leaveGear};

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

export function render(ctx) {
  const d = ctx.s.data;
  const active = (d.activeRewards || []).filter(x => Number(x.expiresAt) > Date.now());

  const tab = ctx.ui.shopTab === 'Shop' ? 'Shop' : 'Locker';
  if (tab === 'Locker') return [header(), shopTabs(tab), locker(ctx)].join('');

  const open = !!ctx.ui.gearSlot;
  return [
    header(d.coins),
    shopTabs(tab),
    active.length ? activeSection(active) : '',
    gearStage(ctx, 'Shop'),
    gearSections(ctx, 'Shop'),
    open ? '' : treats(d, ctx.ui.treatForm)
  ].join('');
}

/** `coins` is given where they can be spent: a small, quiet count next to the title. */
function header(coins) {
  return `
    <header class="header">
      <div>
        <h1 class="title">Shop</h1>
        <p class="subtitle">${coins === undefined ? 'What you own and wear.' : 'Dress your runner with habit coins.'}</p>
      </div>
      ${coins === undefined ? '' : `<p class="coin-count">${icon('coin', 18)}<b>${esc(coins)}</b><span class="visually-hidden"> coins to spend</span></p>`}
    </header>`;
}

/** Locker (what you own) / Shop (what you can buy) switch. */
function shopTabs(active) {
  const tab = name => `
    <button type="button" id="shop-tab-${name}" class="seg-tab${active === name ? ' active' : ''}" data-action="setShopTab"
      data-shop-tab="${name}" aria-pressed="${active === name}">${name}</button>`;
  return `<div class="seg-tabs" role="group" aria-label="Shop section">${tab('Locker')}${tab('Shop')}</div>`;
}

/** Running timers; the ticker rewrites each [data-reward-timer] text every second. */
function activeSection(active) {
  const rows = active.map(x => `
    <div class="row">
      <div class="row-main">
        <div class="row-title">${esc(x.name)}</div>
        <div class="row-sub">Started ${esc(formatDateTime(x.startedAt))}</div>
      </div>
      <strong class="reward-timer" data-reward-timer="${esc(x.id)}">${formatRemaining(Number(x.expiresAt) - Date.now())}</strong>
    </div>`).join('');
  return `
    <section>
      <h2 class="section-title shop-heading">Running now</h2>
      <div class="card flush">${rows}</div>
    </section>`;
}

/** The player's own rewards for real life, small and last: gear is what this page is about. */
function treats(d, formOpen) {
  const rows = (d.rewards || []).map(r => {
    const affordable = d.coins >= r.cost;
    return `
      <div class="row reward-row">
        <div class="row-main">
          <div class="row-title">${esc(r.name)}</div>
          <div class="row-sub">${esc(plural(r.cost, 'coin'))}${r.timeLimit ? ' · ' + esc(r.timeLimit) + ' min' : ''}</div>
        </div>
        <div class="reward-actions">
          <button type="button" class="pill-btn${affordable ? ' solid' : ''}" data-action="redeem"
            data-id="${esc(r.id)}" data-cloud-id="${esc(r.cloudId || r.id)}"${affordable ? '' : ' disabled'}>${affordable ? 'Redeem' : 'Need ' + (r.cost - d.coins) + ' more'}</button>
          <button type="button" class="icon-btn small danger" data-action="deleteReward" data-id="${esc(r.id)}"
            aria-label="Delete ${esc(r.name)}">${icon('trash', 18)}</button>
        </div>
      </div>`;
  }).join('');
  return `
    <section class="treats">
      <div class="treats-head">
        <div>
          <h2 class="section-title">My treats</h2>
          <p class="muted">Real-life rewards you set for yourself.</p>
        </div>
        <button type="button" id="treat-toggle" class="pill-btn" data-action="toggleTreatForm" aria-expanded="${!!formOpen}">${formOpen ? 'Close' : icon('plus', 16) + ' Add'}</button>
      </div>
      ${formOpen ? addForm() : ''}
      ${rows ? `<div class="card flush">${rows}</div>` : '<p class="muted treats-empty">No treats yet. Add something you would enjoy, like a movie night.</p>'}
      ${lastTreats(d.rewardHistory || [])}
    </section>`;
}

/** Field ids are fixed so app.js can keep focus and the caret across a re-render. */
function addForm() {
  return `
    <form class="card form" data-action="addReward" novalidate>
      <div>
        <label class="field-label" for="rewardName">Treat</label>
        <input class="field" id="rewardName" name="name" placeholder="e.g. Movie night" autocomplete="off">
      </div>
      <div class="form-row">
        <div>
          <label class="field-label" for="rewardCost">Coin cost</label>
          <input class="field" id="rewardCost" name="cost" type="number" min="1" inputmode="numeric" placeholder="50">
        </div>
        <div>
          <label class="field-label" for="rewardTime">Time limit (min)</label>
          <input class="field" id="rewardTime" name="time" type="number" min="1" inputmode="numeric" placeholder="Optional">
        </div>
      </div>
      <button type="submit" class="btn primary block">Add treat</button>
    </form>`;
}

/** Last 8 treats taken, newest first, folded away. */
function lastTreats(history) {
  if (!history.length) return '';
  const rows = history.slice(-8).reverse().map(x => `
    <div class="row">
      <div class="row-main">
        <div class="row-title">${esc(x.name)}</div>
        <div class="row-sub">${esc(formatDateTime(x.redeemedAt || x.date))}${x.timeLimit ? ' · ' + esc(x.timeLimit) + ' min' : ''}</div>
      </div>
      <b class="reward-cost">-${esc(x.cost)}</b>
    </div>`).join('');
  return `
    <details class="treats-past">
      <summary>Past treats (${history.length})</summary>
      <div class="card flush">${rows}</div>
    </details>`;
}

// ---------------------------------------------------------------------------
// Reward ticker
// ---------------------------------------------------------------------------

let tickerStarted = false;
// Reward ids with a cloud redeem in flight, so a double tap cannot redeem twice.
const pendingCloud = new Set();

/**
 * Start the 1s reward countdown. Safe to call more than once: only the first
 * call starts an interval. Each tick drops expired rewards (saving if any
 * went), then updates only the [data-reward-timer] text. It re-renders only
 * when something expired, the Shop tab is showing and nobody is typing, so a
 * form being filled in is never wiped.
 */
export function startRewardTicker(api) {
  if (tickerStarted) return;
  tickerStarted = true;
  setInterval(() => {
    const d = api.store.get().data;
    const now = Date.now();
    const before = (d.activeRewards || []).length;
    d.activeRewards = (d.activeRewards || []).filter(x => Number(x.expiresAt) > now);
    const expired = d.activeRewards.length !== before;
    if (expired) api.save();

    // A timer row left on screen after its reward expired while the user was
    // typing counts too: it is cleaned up as soon as editing stops.
    const timerEls = [...document.querySelectorAll('[data-reward-timer]')];
    const stale = timerEls.some(el => !d.activeRewards.some(x => String(x.id) === el.dataset.rewardTimer));
    const onShop = !!document.querySelector('[data-screen="Shop"]');
    if ((expired || stale) && onShop && !api.isEditing()) {
      api.render();
      return;
    }
    timerEls.forEach(el => {
      const reward = d.activeRewards.find(x => String(x.id) === el.dataset.rewardTimer);
      if (reward) el.textContent = formatRemaining(Number(reward.expiresAt) - now);
    });
  }, 1000);
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

export const actions = {
  ...gearActions,

  setShopTab(el, _event, api) {
    leaveGear(api.ui);
    api.ui.shopTab = el.dataset.shopTab === 'Shop' ? 'Shop' : 'Locker';
    api.ui.gearSlot = el.dataset.slot || null;   // "See shoes in the Shop" opens that section
    api.render();
    window.scrollTo(0, 0);
  },

  toggleTreatForm(_el, _event, api) {
    api.ui.treatForm = !api.ui.treatForm;
    api.render();
    if (api.ui.treatForm) document.getElementById('rewardName')?.focus({preventScroll: true});
  },

  /**
   * Spend coins on a reward and start its timer if it has a time limit.
   * Signed in: the cloud RPC decides cost and timer. Signed out: done locally.
   */
  async redeem(el, _event, api) {
    const d = api.store.get().data;
    const id = el.dataset.id;
    const r = d.rewards.find(x => String(x.id) === id);
    if (!r) return;

    // Coins belong to the account: spending them offline would be undone at the next sync.
    if (linkedUser() && !signedOutHere() && !api.cloud.ready()) return api.toast('Connect to the internet to redeem a treat.');
    if (api.cloud.ready()) {
      if (pendingCloud.has(id)) return;
      pendingCloud.add(id);
      try {
        // In line with the check-offs, so a reply can't overwrite the new coin total.
        const result = await api.cloud.run(() => redeemCloudReward(r.cloudId || id));
        // Write into the data as it is now, not the copy read before the request.
        const d = api.store.get().data;
        d.coins = Math.max(0, d.coins - (Number(result.cost) || r.cost));
        d.rewardHistory.push({
          id: String(result.id),
          name: result.name,
          cost: Number(result.cost),
          timeLimit: result.time_limit || null,
          date: localDateKey(),
          redeemedAt: result.redeemed_at
        });
        if (result.expires_at) {
          d.activeRewards.push({
            id: String(result.id),
            name: result.name,
            cost: Number(result.cost),
            timeLimit: Number(result.time_limit) || 0,
            startedAt: result.redeemed_at,
            expiresAt: new Date(result.expires_at).getTime()
          });
        }
        api.save();
        api.render();
        api.toast(result.time_limit ? 'Enjoy it. The timer has started' : 'Enjoy your treat');
      } catch (error) {
        api.toast(cloudErrorMessage(error, 'Could not redeem this treat', navigator.onLine));
      } finally {
        pendingCloud.delete(id);
      }
      return;
    }

    if (d.coins < r.cost) return api.toast('Not enough coins yet');
    const now = Date.now();
    const timeLimit = Number(r.timeLimit) || 0;
    d.coins -= r.cost;
    const historyId = newId('rh', now);
    if (linkedUser()) noteRedeem({id: historyId, rewardId: r.cloudId || id}); // the account pays at the next sign-in
    d.rewardHistory.push({
      id: historyId,
      name: r.name,
      cost: r.cost,
      timeLimit: r.timeLimit || null,
      date: localDateKey(),
      redeemedAt: new Date(now).toISOString()
    });
    if (timeLimit > 0) {
      d.activeRewards.push({
        id: newId('ar', now),
        name: r.name,
        cost: r.cost,
        timeLimit,
        startedAt: new Date(now).toISOString(),
        expiresAt: now + timeLimit * 60000
      });
    }
    api.save();
    api.render();
    api.toast(timeLimit ? 'Enjoy it. The timer has started' : 'Enjoy your treat');
  },

  /** Add a custom reward from the form. */
  addReward(el, _event, api) {
    const d = api.store.get().data;
    const form = new FormData(el);
    const name = String(form.get('name') || '').trim();
    const cost = Number(form.get('cost'));
    const timeLimit = Math.round(Number(form.get('time'))) || null;
    if (!name || !(cost >= 1)) return api.toast('Enter a name and a cost in coins');
    // The cloud refuses names over 120 characters and negative times, which would block all syncing.
    if (name.length > 120) return api.toast('Use a shorter name (up to 120 characters)');
    if (timeLimit !== null && timeLimit < 1) return api.toast('The time limit must be 1 minute or more');
    d.rewards.push({id: newId('r'), name, cost: Math.round(cost), timeLimit});
    api.ui.treatForm = false;
    api.save();
    api.render();
    api.toast('Treat added');
  },

  deleteReward(el, _event, api) {
    if (!confirm('Delete this treat?')) return;
    const d = api.store.get().data;
    d.rewards = d.rewards.filter(x => String(x.id) !== el.dataset.id);
    api.save();
    api.render();
    api.toast('Treat deleted');
  }
};
