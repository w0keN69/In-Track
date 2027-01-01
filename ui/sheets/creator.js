// Character creator: design your own pixel runner.
//
// Opens by itself the first time the app starts (no character saved yet), and
// later from Profile, the Today runner card or the Locker ("Edit runner").
// Changes are a DRAFT in ui.sheetData until you press Save; the preview track
// and both portraits at the top show the same draft.
//
// Module contract: see the top of ui/app.js.
//   creator(ctx) -> sheet content (registered as 'creator', full height)
//   actions:
//     openCreator    open the creator on your saved character
//     creatorTab     switch section                 data-tab
//     creatorStage   preview a body stage           select value
//     creatorView    switch portraits / track
//     creatorPart    switch feature group           data-part
//     creatorHide    temporarily show the face without accessories
//     avatarUndo     restore the previous draft
//     avatarSet      set one option                 data-key, data-value (or the input's value)
//     avatarRandom   roll a random character
//     avatarReset    back to the starting character
//     avatarSave     save the draft as your runner
//
// Nothing here changes XP or coins.

import {esc} from '../helpers.js';
import {icon} from '../icons.js';
import {
  SWATCHES, FACE_SHAPES, EYES, BROWS, NOSES, MOUTHS, FACIAL_HAIR, GLASSES, HAIR_STYLES, HEADWEAR,
  TOPS, TOP_DESIGNS, BOTTOMS, defaultAvatar, normalizeAvatar, setAvatarField, randomAvatar, FIELD_KIND
} from '../../services/avatar.js';
import {normalizeRunner, BODY_STAGES} from '../../services/runner.js';
import {runnerModel} from '../viewModel.js';
import {portraitUrl} from '../runner/portrait.js';
import {characterThumb} from '../runner/avatar.js';
import {setPreview} from '../runner/sprites.js';
import {SCENE_W, SCENE_H} from '../runner/scene.js';

const TABS = [
  {id: 'face', name: 'Face'},
  {id: 'hair', name: 'Hair'},
  {id: 'kit', name: 'Kit'},
  {id: 'extras', name: 'Extras'}
];

/** Sheet data for a fresh creator session. */
export function creatorData(data, first = false) {
  const saved = normalizeRunner(data.runner).avatar;
  return {first, draft: saved || defaultAvatar(), tab: 'face', stage: null, history: []};
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

// Keep the real draft intact. The optional override lasts for one tab visit.
function hideExtras({tab = 'face', hide}) {
  return hide ?? (tab === 'face');
}

export function creatorPreview(draft, sd) {
  const {tab = 'face'} = sd;
  const hide = hideExtras(sd) && (tab === 'face' || (tab === 'hair' && !sd.run));
  if (!hide || (draft.headwear === 'none' && draft.glasses === 'none')) return draft;
  return {...draft, headwear: 'none', glasses: 'none'};
}

export function creator(ctx) {
  const sd = ctx.ui.sheetData || {};
  const draft = normalizeAvatar(sd.draft);
  const m = runnerModel(ctx.s.data, ctx.s.completed);
  const stage = sd.stage ?? m.stage;
  const tab = TABS.some(t => t.id === sd.tab) ? sd.tab : 'face';
  const run = sd.run ?? (tab === 'kit');
  const parts = GROUPS[tab];
  const part = parts?.find(o => o[0] === sd[tab]) || parts?.[0];
  const extras = draft.headwear !== 'none' || draft.glasses !== 'none';
  const view = creatorPreview(draft, sd);
  const hide = view !== draft;
  setPreview(view);
  const stages = BODY_STAGES.map((s, i) => `
      <option value="${i}"${i === stage ? ' selected' : ''}>${esc(s.name)}${i === m.stage ? ' · now' : ''}</option>`).join('');
  const side = !run && characterThumb(view, {crop: 'head', stage});
  const featureTabs = parts ? `
    <div class="creator-parts" role="group" aria-label="${tab === 'face' ? 'Face' : 'Hair'} options">
      ${parts.map(([id, label]) => `<button type="button" data-action="creatorPart" data-part="${id}"
        aria-pressed="${part[0] === id}">${label}</button>`).join('')}
    </div>` : '';
  const tabs = TABS.map(t => `
      <button type="button" class="chip${t.id === tab ? ' active' : ''}" data-action="creatorTab" data-tab="${t.id}"
        aria-pressed="${t.id === tab}">${t.name}</button>`).join('');

  return `
    <h2 class="sheet-title">${sd.first ? 'Create your runner' : 'Edit your runner'}</h2>
    ${sd.first ? '<p class="muted creator-intro">Try a look, then tap See run to check it on the track.</p>' : ''}
    <div class="creator-top">
      ${run ? `<div class="runner-view creator-view">
        <canvas class="runner-canvas" data-runner-scene="creator" data-preview="1" data-look="rookie" data-stage="${stage}"
          width="${SCENE_W}" height="${SCENE_H}" role="img" aria-label="Your runner in motion"></canvas>
      </div>` : `<div class="creator-faces">
        <img src="${portraitUrl(view, stage)}" alt="Front view of your runner" draggable="false">
        ${side ? `<img src="${side}" alt="Your runner on the track, side view" draggable="false">` : '<span class="muted">Loading…</span>'}
        ${extras && parts ? `<button type="button" data-action="creatorHide">${hide ? 'Show extras' : 'Hide extras'}</button>` : ''}
      </div>`}
      <div class="creator-stages">
        <button type="button" class="chip" data-action="creatorView">${run ? 'Close-up' : 'See run'}</button>
        <select class="chip" data-action="creatorStage" aria-label="Preview body stage">${stages}</select>
        <button type="button" class="chip" data-action="avatarUndo" ${sd.history?.length ? '' : 'disabled'}>Undo</button>
      </div>
      <div class="chips creator-tabs" role="group" aria-label="Creator sections">${tabs}</div>
    </div>
    <div class="creator-panel">${featureTabs}${PANELS[part?.[0] || tab](view, stage)}</div>
    <div class="creator-bar">
      <button type="button" class="btn" data-action="avatarRandom" aria-label="Random character">${icon('dice', 20)} Random</button>
      <button type="button" class="btn ghost" data-action="avatarReset">Reset</button>
      <button type="button" class="btn primary" data-action="avatarSave">${sd.first ? 'Start running' : 'Save'}</button>
    </div>`;
}

const GROUPS = {
  face: [['shape','Shape'], ['eyes','Eyes'], ['brows','Brows'], ['nose','Nose'], ['mouth','Mouth']],
  hair: [['style','Style'], ['colour','Colour'], ['facial','Facial hair']]
};

const PANELS = {
  shape: (a, stage) => tiles('Face shape', 'face', FACE_SHAPES, a, 'head', stage)
    + colourRow('Skin tone', 'skin', a.skin, SWATCHES.skin),
  eyes: (a, stage) => tiles('Eyes', 'eyes', EYES, a, 'head', stage)
    + colourRow('Eye colour', 'eyeColor', a.eyeColor, SWATCHES.eyes),
  brows: (a, stage) => tiles('Brows', 'brows', BROWS, a, 'head', stage),
  nose: (a, stage) => tiles('Nose', 'nose', NOSES, a, 'head', stage),
  mouth: (a, stage) => tiles('Mouth', 'mouth', MOUTHS, a, 'head', stage),
  style: (a, stage) => tiles('Hair style', 'hair', HAIR_STYLES, a, 'head', stage),
  colour: a => colourRow('Hair colour', 'hairColor', a.hairColor, SWATCHES.hair),
  facial: (a, stage) => tiles('Facial hair', 'facialHair', FACIAL_HAIR, a, 'head', stage),
  kit: (a, stage) => [
    tiles('Top', 'top', TOPS, a, 'body', stage),
    colourRow('Top colour', 'topColor', a.topColor, SWATCHES.kit),
    tiles('Top design', 'topDesign', TOP_DESIGNS, a, 'body', stage),
    a.topDesign === 'stripe' ? colourRow('Stripe colour', 'topStripeColor', a.topStripeColor, SWATCHES.kit) : '',
    tiles('Bottoms', 'bottoms', BOTTOMS, a, 'body', stage),
    colourRow('Shorts colour', 'shortsColor', a.shortsColor, SWATCHES.kit),
    colourRow('Waistband', 'waistColor', a.waistColor, SWATCHES.kit),
    toggleRow('Side stripe', 'shortStripe', a.shortStripe, 'shortStripeColor', a.shortStripeColor),
    toggleRow('Socks', 'socks', a.socks, 'sockColor', a.sockColor),
    colourRow('Shoes', 'shoeColor', a.shoeColor, SWATCHES.kit),
    colourRow('Soles', 'soleColor', a.soleColor, SWATCHES.kit),
    toggleRow('Shoe stripe', 'shoeStripe', a.shoeStripe, 'shoeStripeColor', a.shoeStripeColor),
    toggleRow('Spikes', 'spikes', a.spikes)
  ].join(''),
  extras: (a, stage) => [
    tiles('Headwear', 'headwear', HEADWEAR, a, 'head', stage),
    a.headwear !== 'none' ? colourRow('Headwear colour', 'headwearColor', a.headwearColor, SWATCHES.kit) : '',
    tiles('Glasses', 'glasses', GLASSES, a, 'head', stage),
    toggleRow('Freckles', 'freckles', a.freckles),
    toggleRow('Blush', 'blush', a.blush),
    toggleRow('Wristband', 'wristband', a.wristband, 'wristColor', a.wristColor)
  ].join('')
};

/** A row of picture tiles, one per option, each showing your runner with that option. */
function tiles(label, key, options, a, crop, stage) {
  // Expose the feature being compared without unequipping anything.
  const base = {...a};
  if (key === 'hair' || key === 'brows') base.headwear = 'none';
  if (key === 'eyes' || key === 'brows') base.glasses = 'none';
  const items = options.map(o => {
    const on = a[key] === o.id;
    const option = {...base, [key]: o.id};
    const src = crop === 'head' ? portraitUrl(option, stage) : characterThumb(option, {crop, stage});
    return `
        <button type="button" class="creator-tile${on ? ' active' : ''}" data-action="avatarSet" data-key="${key}"
          data-value="${esc(o.id)}" aria-pressed="${on}">
          <span class="creator-art ${crop}" aria-hidden="true">${src ? `<img src="${src}" alt="" draggable="false">` : ''}</span>
          <span class="creator-tile-name">${esc(o.name)}</span>
        </button>`;
  }).join('');
  return `
      <section class="creator-group">
        <h3 class="creator-label">${esc(label)}</h3>
        <div class="creator-tiles ${crop}" role="group" aria-label="${esc(label)}">${items}</div>
      </section>`;
}

/** Colour swatches plus a custom colour picker. */
function colourRow(label, key, value, swatches) {
  const id = 'creator-' + key;
  const isCustom = !swatches.includes(value);
  const items = swatches.map(c => `
          <button type="button" class="swatch${c === value ? ' active' : ''}" style="--c:${c}" data-action="avatarSet"
            data-key="${key}" data-value="${c}" aria-pressed="${c === value}" aria-label="${label} ${c}"></button>`).join('');
  return `
      <section class="creator-group">
        <h3 class="creator-label" id="${id}-label">${esc(label)}</h3>
        <div class="swatches" role="group" aria-labelledby="${id}-label">${items}
          <label class="swatch custom${isCustom ? ' active' : ''}" style="--c:${value}" title="Pick any colour">
            <input type="color" id="${id}" value="${value.toLowerCase()}" data-action="avatarSet" data-key="${key}"
              aria-label="Custom ${esc(label.toLowerCase())}">
            ${icon('plus', 14)}
          </label>
        </div>
      </section>`;
}

/** On/off switch, with an optional colour picker shown while it is on. */
function toggleRow(label, key, on, colourKey, colour) {
  return `
      <section class="creator-group creator-toggle">
        <div class="creator-toggle-row">
          <h3 class="creator-label">${esc(label)}</h3>
          <button type="button" class="switch${on ? ' on' : ''}" role="switch" aria-checked="${on}" aria-label="${esc(label)}"
            data-action="avatarSet" data-key="${key}" data-value="${on ? 'false' : 'true'}"><i></i></button>
        </div>
        ${on && colourKey ? colourRow(label + ' colour', colourKey, colour, SWATCHES.kit) : ''}
      </section>`;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

function editDraft(api, fn) {
  const sd = api.ui.sheetData || (api.ui.sheetData = creatorData(api.store.get().data));
  const old = normalizeAvatar(sd.draft);
  const next = fn(old);
  if (JSON.stringify(old) === JSON.stringify(next)) return;
  sd.history = [...(sd.history || []), old].slice(-24);
  sd.draft = next;
  api.render();
}

export const actions = {
  openCreator(el, event, api) {
    api.openSheet('creator', creatorData(api.store.get().data));
  },

  creatorTab(el, event, api) {
    if (!api.ui.sheetData) return;
    if (!TABS.some(t => t.id === el.dataset.tab)) return;
    if (api.ui.sheetData.tab !== el.dataset.tab) delete api.ui.sheetData.hide;
    api.ui.sheetData.tab = el.dataset.tab;
    api.ui.sheetData.run = el.dataset.tab === 'kit';
    api.render();
    api.ui.sheetData && document.querySelector('.sheet-body')?.scrollTo?.({top: 0});
  },

  creatorPart(el, event, api) {
    const sd = api.ui.sheetData;
    if (!sd || !GROUPS[sd.tab]?.some(([id]) => id === el.dataset.part)) return;
    sd[sd.tab] = el.dataset.part;
    api.render();
    document.querySelector('.sheet-body')?.scrollTo?.({top: 0});
  },

  creatorView(el, event, api) {
    const sd = api.ui.sheetData;
    if (!sd) return;
    sd.run = !(sd.run ?? (sd.tab === 'kit'));
    api.render();
  },

  creatorHide(el, event, api) {
    const sd = api.ui.sheetData;
    if (!sd) return;
    sd.hide = !hideExtras(sd);
    api.render();
  },

  avatarUndo(el, event, api) {
    const sd = api.ui.sheetData;
    if (!sd?.history?.length) return;
    sd.draft = sd.history.pop();
    api.render();
  },

  creatorStage(el, event, api) {
    const stage = Number(el.value);
    if (!api.ui.sheetData || !Number.isInteger(stage) || !BODY_STAGES[stage]) return;
    api.ui.sheetData.stage = stage;
    api.render();
  },

  avatarSet(el, event, api) {
    const key = el.dataset.key;
    if (!FIELD_KIND[key]) return;
    const value = el.dataset.value ?? el.value;
    editDraft(api, a => setAvatarField(a, key, value));
  },

  avatarRandom(el, event, api) {
    editDraft(api, () => randomAvatar());
  },

  avatarReset(el, event, api) {
    editDraft(api, () => defaultAvatar());
  },

  avatarSave(el, event, api) {
    const sd = api.ui.sheetData;
    if (!sd) return;
    const data = api.store.get().data;
    data.runner = normalizeRunner(data.runner);
    data.runner.avatar = normalizeAvatar(sd.draft);
    const first = sd.first;
    setPreview(null);
    api.save();
    api.closeSheet();
    api.toast(first ? 'Your runner is ready. Check off habits to train them.' : 'Runner saved');
  }
};
