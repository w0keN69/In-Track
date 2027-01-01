// Gear in the Shop tab, shared by its two segments:
//   Shop     every item with its price. Tapping one tries it on (free), the bar
//            under the picture buys it.
//   Locker   what you own. Tapping one wears it.
//
//   gearStage(ctx, mode)     the runner picture with the zoom button and the buy bar
//   gearSections(ctx, mode)  the section tiles, or the items of the open section
//   leaveGear(ui)            close the section and take off what was only tried on
//
// Actions defined here:
//   openGear    open a section                    data-slot
//   closeGear   back to all sections
//   zoomGear    camera in / out
//   pickGear    try on, or wear if owned          data-gear ('' = take it off)
//   buyGear     buy the item being tried on       data-id
//
// Buying signed in goes through the account (services/cloudGear.js); the coins
// are never written to the cloud from here.

import {esc, cloudErrorMessage} from '../helpers.js';
import {icon} from '../icons.js';
import {SLOTS, TIERS, PICTURES, CLUB_RELAY, hasRelay, RANK_SETS, RANK_ITEMS, ownsSet, gearItem, gearIn, slotInfo, canBuy, cleanOwned, noGear} from '../../services/gear.js';
import {LOOKS, normalizeRunner} from '../../services/runner.js';
import {defaultAvatar} from '../../services/avatar.js';
import {buyCloudGear} from '../../services/cloudGear.js';
import {linkedUser} from '../../services/offline.js';
import {runnerModel} from '../viewModel.js';
import {scene} from '../sheets/runner.js';
import {fitting} from '../runner/fitting.js';
import {characterThumb, itemSprite, partsReady} from '../runner/avatar.js';
import {kitPicture} from '../runner/collectionArt.js';
import {TAG} from '../runner/gearArt.js';
import {drawGearTrail} from '../runner/trails.js';
import {drawHeld} from '../runner/holdArt.js';

export function leaveGear(ui) {
  ui.gearSlot = null;
  ui.gearTry = null;
  ui.gearZoom = true;
  if (ui.tab !== 'Shop') fitting.leave();
}

/** What the runner in the picture wears: the saved gear, plus the item being tried on. */
function shownGear(ctx, runner) {
  const item = gearItem(ctx.ui.gearTry);
  return item ? {...runner.worn, [item.slot]: item.id} : runner.worn;
}

// ---------------------------------------------------------------------------
// The runner picture
// ---------------------------------------------------------------------------

export function gearStage(ctx, mode, footer = '') {
  const {ui} = ctx;
  const runner = normalizeRunner(ctx.s.data.runner);
  const m = runnerModel(ctx.s.data, ctx.s.completed);
  fitting.show({look: m.look, gear: shownGear(ctx, runner), slot: ui.gearSlot, close: ui.gearZoom});
  const zoom = ui.gearSlot ? `
        <button type="button" id="gear-zoom" class="gear-zoom${ui.gearSlot === 'trails' ? ' left' : ''}" data-action="zoomGear">
          ${icon(ui.gearZoom ? 'zoomOut' : 'zoomIn', 18)} ${ui.gearZoom ? 'Zoom out' : 'Zoom in'}</button>` : `
        <span class="runner-tag">${esc(m.rankName)} · ${esc(m.stageName)}</span>`;
  return `
    <section class="card runner-card gear-stage${ui.gearSlot ? ' is-open' : ''}" aria-label="Your runner">
      <div class="runner-view">
        ${scene('shop', m, 'Your runner on the track')}
        ${zoom}
      </div>
      ${mode === 'Shop' && ui.gearTry ? buyBar(ctx, runner) : ui.gearSlot ? '' : footer}
    </section>`;
}

/** Name and price of the item being tried on, with the button to buy it. */
function buyBar(ctx, runner) {
  const g = gearItem(ctx.ui.gearTry);
  const {ok, short} = canBuy(g.id, ctx.s.data.coins, runner.owned);
  return `
      <div class="buy-bar">
        <p><b>${esc(g.name)}</b><span class="muted">${ok ? 'Trying it on' : `${short} coins short`}</span></p>
        <button type="button" id="gear-buy" class="btn primary" data-action="buyGear" data-id="${g.id}"${ok ? '' : ' disabled'}
          aria-label="Buy ${esc(g.name)} for ${g.price} coins">Buy ${icon('coin', 18)} ${g.price}</button>
      </div>`;
}

// ---------------------------------------------------------------------------
// Sections and items
// ---------------------------------------------------------------------------

export function gearSections(ctx, mode) {
  const runner = normalizeRunner(ctx.s.data.runner);
  // Only change the view copy. The first visit to the creator can be dismissed.
  runner.avatar ??= defaultAvatar();
  return ctx.ui.gearSlot ? openSection(ctx, mode, runner) : sectionTiles(mode, runner);
}

function itemsFor(slot, mode, runner) {
  const priced = gearIn(slot);
  if (mode === 'Shop') return priced;
  return [...RANK_ITEMS.filter(g => g.slot === slot), ...priced].filter(g => runner.owned.includes(g.id));
}

/** One-tap outfit, or mix individual pieces in the six Locker sections. */
export function relayCard(runner) {
  const ready = hasRelay(runner);
  const wearing = ready && CLUB_RELAY.every(g => runner.worn[g.slot] === g.id);
  const control = !ready ? '<span class="pill-btn locked">' + icon('lock', 14) + ' Level 5</span>'
    : wearing ? '<span class="pill-btn solid">' + icon('check', 16) + ' Wearing</span>'
    : '<button type="button" class="pill-btn solid" data-action="wearRelay">Wear set</button>';
  return `<section class="card" aria-label="Ember Relay">
    <div class="gear-head"><div><p class="rank-kicker">Club Runner</p><h2 class="section-title">Ember Relay</h2></div>
      <div style="margin-left:auto">${control}</div>
    </div>
    <p class="muted">${ready ? 'You own all six pieces. Mix and match them below.' : 'Reach Club Runner to earn all six pieces.'}</p>
  </section>`;
}

function sectionTiles(mode, runner) {
  const tiles = SLOTS.map(s => {
    const items = itemsFor(s.id, mode, runner);
    const worn = gearItem(runner.worn[s.id]);
    const face = mode === 'Shop' ? (worn && !worn.rank ? worn : items[1]) : worn || items[0];
    const note = mode === 'Shop' ? `From ${Math.min(...items.map(g => g.price))} coins` : worn ? worn.name : items.length ? `${items.length} owned` : 'None yet';
    return `
      <button type="button" id="gear-open-${s.id}" class="card gear-tile" data-action="openGear" data-slot="${s.id}">
        ${art(runner, s.id, face?.id)}
        <b>${s.name}</b><small class="muted">${esc(note)}</small>
      </button>`;
  }).join('');
  return `<div class="gear-grid sections">${tiles}</div>`;
}

function openSection(ctx, mode, runner) {
  const {ui} = ctx, slot = slotInfo(ui.gearSlot);
  const shown = shownGear(ctx, runner)[slot.id];
  const items = itemsFor(slot.id, mode, runner);
  // Taking it off belongs in the Locker; in the Shop only once something is worn or tried on.
  const none = mode === 'Locker' || shown ? tile({
    key: slot.id + '-none', id: '', name: slot.none, picture: art(runner, slot.id, null), active: !shown, note: shown ? 'Take off' : worn('Wearing')
  }) : '';
  const tiles = items.map(g => {
    const owned = runner.owned.includes(g.id), on = shown === g.id;
    return tile({
      key: g.id, id: g.id, name: g.name, collection: g.collection, picture: art(runner, slot.id, g.id), active: on,
      tier: g.rank ? LOOKS.find(r => r.id === g.rank).name : TIERS[g.tier].name,
      note: owned ? on ? worn('Wearing') : 'Owned' : `${icon('coin', 14)} ${g.price}`
    });
  }).join('');
  const empty = mode === 'Locker' && !items.length ? `
    <div class="card gear-empty">
      <p class="muted">You don't own any ${slot.name.toLowerCase()} yet.</p>
      <button type="button" class="btn primary" data-action="setShopTab" data-shop-tab="Shop" data-slot="${slot.id}">See ${slot.name.toLowerCase()} in the Shop</button>
    </div>` : '';
  const hint = mode === 'Shop' ? 'Tap to try it on. Trying is free.' : 'Tap to wear it.';
  return `
    <section>
      <div class="gear-head">
        <button type="button" id="gear-back" class="icon-btn" data-action="closeGear" aria-label="Back to all gear">${icon('chevron', 22)}</button>
        <div><h2 class="section-title">${slot.name}</h2><p class="muted">${hint}</p></div>
      </div>
      <div class="gear-grid">${tiles}${none}</div>
      ${empty}
    </section>`;
}

const worn = text => `${icon('check', 14)} ${text}`;

function tile({key, id, name, picture, active, tier = '', collection, note}) {
  return `
      <button type="button" id="gear-${key}" class="card gear-tile${active ? ' is-worn' : ''}" data-action="pickGear" data-gear="${id}" aria-pressed="${active}">
        ${picture}
        ${collection ? '<small class="muted">' + esc(collection) + '</small>' : ''}
        <b>${esc(name)}</b>${tier ? `<small class="muted">${tier}</small>` : ''}<small class="gear-note">${note}</small>
      </button>`;
}

// ---------------------------------------------------------------------------
// Item pictures
// ---------------------------------------------------------------------------

const pictures = new Map();

/** Close-up of one item (id null: your own). Shoes, hats and things to hold on their own, kits and glasses on the runner. */
function art(runner, slot, id) {
  const box = inner => `<span class="gear-art ${slot}" aria-hidden="true">${inner}</span>`;
  if (!partsReady()) return box('');
  if (!id && (slot === 'hats' || slot === 'trails' || slot === 'holdables')) return box(icon('none', 30));
  if (PICTURES[id]) return box(`<img class="drawn" src="${PICTURES[id]}" alt="" draggable="false">`);
  if (slot === 'kits' && gearItem(id)?.collection) {
    if (!pictures.has(id)) pictures.set(id, kitPicture(id));
    return box('<img style="width:84px" src="' + pictures.get(id) + '" alt="" draggable="false">');
  }
  const gear = {...noGear(), [slot]: id};
  if (slot === 'kits' || slot === 'glasses') {
    return box(`<img src="${characterThumb(runner.avatar, {look: runner.look, stage: 2, frame: 3, crop: slot === 'kits' ? 'kit' : 'head', gear})}" alt="" draggable="false">`);
  }
  // Your own shoes depend on the character; everything else always looks the same.
  const key = slot + (id || JSON.stringify([runner.look, runner.avatar]));
  if (!pictures.has(key)) {
    const [w, h, x, y] = slot === 'shoes' ? [24, 20, 45, 73] : slot === 'hats' ? [38, 28, 31, 0] : slot === 'holdables' ? [32, 34, 0, 0] : [70, 50, 0, 0];
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    if (slot === 'trails') drawGearTrail(g, id, 66, 25, 1.3, 0.66);
    else if (slot === 'holdables') drawHeld(g, id, w, h);
    else g.drawImage(itemSprite(runner.avatar, runner.look, 2, gear, slot === 'shoes' ? TAG.shoeNear : TAG.hat), -x, -y);
    pictures.set(key, c.toDataURL());
  }
  return box(`<img src="${pictures.get(key)}" alt="" draggable="false">`);
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

/** Change the saved runner, then save and redraw. */
function editRunner(api, change) {
  const s = api.store.get();
  s.data.runner = normalizeRunner(s.data.runner);
  change(s.data.runner, s.data);
  api.store.set(s);
  api.save();
  api.render();
}

const focus = id => document.getElementById(id)?.focus({preventScroll: true});

function wearSet(set, api) {
  if (!ownsSet(api.store.get().data.runner, set)) return;
  leaveGear(api.ui);
  editRunner(api, runner => {
    for (const {slot, id} of set.items) runner.worn[slot] = id;
  });
  api.toast('Wearing ' + set.name);
}

export const actions = {
  wearRelay(_el, _event, api) {
    wearSet(RANK_SETS[0], api);
  },

  wearRankSet(el, _event, api) {
    const set = RANK_SETS.find(s => s.row === Number(el.dataset.row));
    if (set) wearSet(set, api);
  },

  openGear(el, _event, api) {
    if (!slotInfo(el.dataset.slot)) return;
    leaveGear(api.ui);
    api.ui.gearSlot = el.dataset.slot;
    api.render();
    window.scrollTo(0, 0);
    focus('gear-back');
  },

  closeGear(_el, _event, api) {
    const was = api.ui.gearSlot;
    leaveGear(api.ui);
    api.render();
    focus('gear-open-' + was);
  },

  zoomGear(_el, _event, api) {
    api.ui.gearZoom = !api.ui.gearZoom;
    api.render();
  },

  /** Owned items (and "take it off") are worn straight away; anything else is only tried on. */
  pickGear(el, _event, api) {
    const {ui} = api, id = el.dataset.gear || null, slot = ui.gearSlot;
    if (!slot || (id && gearItem(id)?.slot !== slot)) return;
    const {owned} = normalizeRunner(api.store.get().data.runner);
    if (id && gearItem(id).rank && (ui.shopTab === 'Shop' || !owned.includes(id))) return;
    ui.gearTry = null;
    if (id && !owned.includes(id)) {
      ui.gearTry = id;
      return api.render();
    }
    editRunner(api, runner => { runner.worn[slot] = id; });
  },

  /** Pay, then own and wear it. Signed in, the account takes the coins; otherwise this device does. */
  async buyGear(el, _event, api) {
    const id = el.dataset.id, item = gearItem(id);
    const state = api.store.get().data;
    const before = normalizeRunner(state.runner);
    if (!item || !canBuy(id, state.coins, before.owned).ok) return;

    let cost = item.price;
    if (api.cloud.ready()) {
      const buyer = api.getAuth()?.user?.id;
      if (!buyer) return;
      const button = document.getElementById('gear-buy');
      if (button) button.disabled = true;
      try {
        // In line with the check-offs, so a reply can't overwrite the new coin total.
        const result = await api.cloud.run(session => {
          if (session.user.id !== buyer) return null;
          return buyCloudGear(buyer, id);
        });
        // A queued job or its reply can outlive the original sign-in.
        if (!result || api.getAuth()?.user?.id !== buyer) return api.render();
        cost = result.cost;
      } catch (error) {
        api.render();
        return api.toast(/not enough coins/i.test(String(error?.message))
          ? 'Your account does not have enough coins yet'
          : cloudErrorMessage(error, 'Could not buy this', navigator.onLine));
      }
    } else if (linkedUser() || api.cloud.expected()) {
      // The coins belong to the account: spending them here would be undone at the next sync.
      return api.toast('Sign in and connect to the internet to buy gear.');
    }

    if (api.ui.gearTry === id) api.ui.gearTry = null;
    editRunner(api, (runner, data) => {
      data.coins = Math.max(0, data.coins - cost);
      runner.owned = cleanOwned([...runner.owned, id]);
      // Keep any later choice made while this purchase was in flight.
      if (runner.worn[item.slot] === before.worn[item.slot]) runner.worn[item.slot] = id;
    });
    api.toast(item.name + (cost ? ' bought. It is in your Locker.' : ' was already yours. No coins taken.'));
  }
};
