// Character creator: design your own pixel runner.
//
// Opens by itself the first time the app starts (no character saved yet), and
// later from Profile, the Today runner card or the Locker ("Edit runner").
// Changes are a DRAFT in ui.sheetData until you press Save; the preview track
// at the top shows the draft running (scene canvas with data-preview="1").
//
// Module contract: see the top of ui/app.js.
//   creator(ctx) -> sheet content (registered as 'creator', full height)
//   actions:
//     openCreator    open the creator on your saved character
//     creatorTab     switch section                 data-tab
//     creatorStage   preview a body stage           data-stage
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
  return {first, draft: saved || defaultAvatar(), tab: 'face', stage: null};
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

export function creator(ctx) {
  const sd = ctx.ui.sheetData || {};
  const draft = normalizeAvatar(sd.draft);
  setPreview(draft);
  const m = runnerModel(ctx.s.data, ctx.s.completed);
  const stage = sd.stage ?? m.stage;
  const tab = TABS.some(t => t.id === sd.tab) ? sd.tab : 'face';
  // Tiles stay blank until the runner layers have loaded; app.js re-renders then.

  const stageChips = BODY_STAGES.map((s, i) => `
      <button type="button" class="chip${i === stage ? ' active' : ''}" data-action="creatorStage" data-stage="${i}"
        aria-pressed="${i === stage}">${esc(s.name)}</button>`).join('');
  const tabs = TABS.map(t => `
      <button type="button" class="chip${t.id === tab ? ' active' : ''}" data-action="creatorTab" data-tab="${t.id}"
        aria-pressed="${t.id === tab}">${t.name}</button>`).join('');

  return `
    <h2 class="sheet-title">${sd.first ? 'Create your runner' : 'Edit your runner'}</h2>
    ${sd.first ? '<p class="muted creator-intro">This is you on the track. Your habits make them faster and fitter. Change anything you like.</p>' : ''}
    <div class="creator-top">
    <div class="runner-view creator-view">
      <canvas class="runner-canvas" data-runner-scene="creator" data-preview="1" data-look="rookie" data-stage="${stage}"
        width="${SCENE_W}" height="${SCENE_H}" role="img" aria-label="Preview of your runner"></canvas>
      <span class="runner-tag">${esc(BODY_STAGES[stage].name)}${stage === m.stage ? ' · now' : ''}</span>
    </div>
    <div class="creator-stages">
      <span class="muted creator-label">Body</span>
      <div class="chips" role="group" aria-label="Preview body stage">${stageChips}</div>
    </div>
    <div class="chips creator-tabs" role="group" aria-label="Creator sections">${tabs}</div>
    </div>
    <div class="creator-panel">${PANELS[tab](draft)}</div>
    <div class="creator-bar">
      <button type="button" class="btn" data-action="avatarRandom" aria-label="Random character">${icon('dice', 20)} Random</button>
      <button type="button" class="btn ghost" data-action="avatarReset">Reset</button>
      <button type="button" class="btn primary" data-action="avatarSave">${sd.first ? 'Start running' : 'Save'}</button>
    </div>`;
}

const PANELS = {
  face: a => [
    colourRow('Skin tone', 'skin', a.skin, SWATCHES.skin),
    tiles('Face shape', 'face', FACE_SHAPES, a, 'head'),
    tiles('Eyes', 'eyes', EYES, a, 'head'),
    colourRow('Eye colour', 'eyeColor', a.eyeColor, SWATCHES.eyes),
    tiles('Brows', 'brows', BROWS, a, 'head'),
    tiles('Nose', 'nose', NOSES, a, 'head'),
    tiles('Mouth', 'mouth', MOUTHS, a, 'head')
  ].join(''),
  hair: a => [
    tiles('Hair style', 'hair', HAIR_STYLES, a, 'head'),
    colourRow('Hair colour', 'hairColor', a.hairColor, SWATCHES.hair),
    tiles('Facial hair', 'facialHair', FACIAL_HAIR, a, 'head')
  ].join(''),
  kit: a => [
    tiles('Top', 'top', TOPS, a, 'body'),
    colourRow('Top colour', 'topColor', a.topColor, SWATCHES.kit),
    tiles('Top design', 'topDesign', TOP_DESIGNS, a, 'body'),
    a.topDesign === 'stripe' ? colourRow('Stripe colour', 'topStripeColor', a.topStripeColor, SWATCHES.kit) : '',
    tiles('Bottoms', 'bottoms', BOTTOMS, a, 'body'),
    colourRow('Shorts colour', 'shortsColor', a.shortsColor, SWATCHES.kit),
    colourRow('Waistband', 'waistColor', a.waistColor, SWATCHES.kit),
    toggleRow('Side stripe', 'shortStripe', a.shortStripe, 'shortStripeColor', a.shortStripeColor),
    toggleRow('Socks', 'socks', a.socks, 'sockColor', a.sockColor),
    colourRow('Shoes', 'shoeColor', a.shoeColor, SWATCHES.kit),
    colourRow('Soles', 'soleColor', a.soleColor, SWATCHES.kit),
    toggleRow('Shoe stripe', 'shoeStripe', a.shoeStripe, 'shoeStripeColor', a.shoeStripeColor),
    toggleRow('Spikes', 'spikes', a.spikes)
  ].join(''),
  extras: a => [
    tiles('Headwear', 'headwear', HEADWEAR, a, 'head'),
    a.headwear !== 'none' ? colourRow('Headwear colour', 'headwearColor', a.headwearColor, SWATCHES.kit) : '',
    tiles('Glasses', 'glasses', GLASSES, a, 'head'),
    toggleRow('Freckles', 'freckles', a.freckles),
    toggleRow('Blush', 'blush', a.blush),
    toggleRow('Wristband', 'wristband', a.wristband, 'wristColor', a.wristColor)
  ].join('')
};

/** A row of picture tiles, one per option, each showing your runner with that option. */
function tiles(label, key, options, a, crop) {
  const items = options.map(o => {
    const on = a[key] === o.id;
    const src = characterThumb({...a, [key]: o.id}, {crop, stage: 2});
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
        <div class="creator-tiles" role="group" aria-label="${esc(label)}">${items}</div>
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
  sd.draft = fn(normalizeAvatar(sd.draft));
  api.render();
}

export const actions = {
  openCreator(el, event, api) {
    api.openSheet('creator', creatorData(api.store.get().data));
  },

  creatorTab(el, event, api) {
    if (!api.ui.sheetData) return;
    api.ui.sheetData.tab = el.dataset.tab;
    api.render();
    api.ui.sheetData && document.querySelector('.sheet-body')?.scrollTo?.({top: 0});
  },

  creatorStage(el, event, api) {
    if (!api.ui.sheetData) return;
    api.ui.sheetData.stage = Number(el.dataset.stage) || 0;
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
