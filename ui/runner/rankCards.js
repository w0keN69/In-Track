// Rank models are a read-only fitting room. Only wearRankSet in shopGear.js
// touches equipment. Model, body stage and pose choices stay in UI state.
import {RANK_SETS, SLOTS, ownsSet, wearsSet} from '../../services/gear.js';
import {LOOKS, BODY_STAGES, lookModel} from '../../services/runner.js';
import {icon} from '../icons.js';
import {drawGearTrail} from './trails.js';

const variants = rank => RANK_SETS.filter(s => s.rank === rank);
const byRow = row => RANK_SETS.find(s => s.row === row);
const modes = ['Pose', 'Run', 'Stand'];

function chosen(ui, runner, rank) {
  const sets = variants(rank);
  return sets.find(s => s.row === ui.rankChoice?.[rank])
    || sets.find(s => wearsSet(runner, s)) || sets[0];
}

function controls(ui, detail = false) {
  const mode = (detail ? ui.sheetData.mode : ui.rankMode) || 'Pose';
  return '<div class="rank-modes">' + modes.slice(0, detail ? 3 : 2).map(label =>
    `<button type="button" data-action="rankMode" data-mode="${label}" aria-pressed="${mode === label}">${label}</button>`
  ).join('') + '</div>';
}

function model(set, stage, mode) {
  return `<canvas width="144" height="116" data-rank-row="${set?.row ?? -1}" data-stage="${stage}"
    data-mode="${mode || 'Pose'}" aria-hidden="true"></canvas>`;
}

function reward(runner, set, rank) {
  if (!set) return '';
  if (!ownsSet(runner, set)) return `<span class="pill-btn locked">${icon('lock', 14)} ${rank.how}</span>`;
  if (wearsSet(runner, set)) return `<span class="pill-btn solid">${icon('check', 16)} Wearing</span>`;
  return `<button type="button" class="pill-btn solid" data-action="wearRankSet" data-row="${set.row}"
    aria-label="Wear set · ${set.name}">Wear set</button>`;
}

function switchSkin(rank, set) {
  const other = variants(rank.id).find(s => s !== set);
  return other ? `<button type="button" class="rank-flip" data-action="rankSkin" data-row="${other.row}"
    aria-label="Preview ${other.name}">${other.name} <span aria-hidden="true">⇄</span></button>` : '';
}

export function rankCards(ui, runner, rank, m) {
  const tiles = rank.ranks.map((r, i) => {
    const set = chosen(ui, runner, r.id);
    const current = i === rank.index;
    const base = m.look === r.id && !runner.worn.kits;
    const tag = current ? '<span class="rank-tag current">Your rank</span>'
      : r.unlocked ? '<span class="rank-tag">Reached</span>' : '';
    // Keep original rank outfits independent of the new six-piece sets.
    const kit = !r.unlocked ? '' : base ? '<span class="rank-base muted">Base kit on</span>'
      : `<button type="button" class="rank-base" data-action="equipLook" data-look="${r.id}">Wear base kit</button>`;
    return `<div class="card look-tile${current ? ' is-worn' : ''}">
      <button type="button" class="look-art" data-action="inspectRank" data-look="${r.id}" data-stage="${m.stage}"
        aria-label="Preview ${r.name}${set ? ' · ' + set.name : ''}">
        ${model(set, m.stage, ui.rankMode)}
        <span class="rank-num">Rank ${r.number}</span><span class="rank-expand">${icon('zoomIn', 15)}</span>
      </button>
      <p class="look-name">${r.name}</p>
      <p class="look-note muted">${set?.name || 'Your own look'}</p>
      ${switchSkin(r, set)}${tag}
      ${reward(runner, set, r)}${kit}
    </div>`;
  }).join('');
  return `<div class="rank-toolbar"><h3 class="section-title">Rank skins</h3>${controls(ui)}</div>
    <div class="look-grid">${tiles}</div>`;
}

export function rankDetail({ui, s}) {
  const {look, stage, mode} = ui.sheetData;
  const r = lookModel(s.data).find(item => item.id === look);
  const set = chosen(ui, s.data.runner, look);
  const pieces = set ? set.items.map((item, index) =>
    `<div class="rank-piece"><canvas width="48" height="48" aria-hidden="true"
      data-piece="${index}" data-set="${set.row}"></canvas>
      <span><small class="muted">${SLOTS[index].name}</small>${item.name}</span></div>`).join('') : '';
  return `<p class="rank-kicker">${r.name}</p>
    <h2 class="sheet-title">${set?.name || 'Rookie kit'}</h2>
    <div class="rank-detail">
      ${switchSkin(r, set)}
      ${model(set, stage, mode)}
      ${controls(ui, true)}
      <label class="rank-toolbar">Preview build
        <select class="field" id="rank-stage" data-action="rankStage">
          ${BODY_STAGES.map((b, i) => `<option value="${i}"${i === stage ? ' selected' : ''}>${b.name}</option>`).join('')}
        </select>
      </label>
      ${set ? `<div class="rank-pieces">${pieces}</div>${reward(s.data.runner, set, r)}`
        : '<p class="muted">Sample look. Edit your runner to customise your own kit.</p>'}
    </div>`;
}

export const actions = {
  inspectRank(el, event, api) {
    const {look, stage} = el.dataset;
    if (!LOOKS.some(r => r.id === look)) return;
    api.openSheet('rankDetail', {look, stage: Number(stage), mode: api.ui.rankMode || 'Pose'});
  },
  rankMode(el, event, api) {
    const mode = el.dataset.mode;
    if (!modes.includes(mode)) return;
    if (api.ui.sheet === 'rankDetail') api.ui.sheetData.mode = mode;
    else api.ui.rankMode = mode;
    api.render();
  },
  rankStage(el, event, api) {
    const stage = Number(el.value);
    if (api.ui.sheet !== 'rankDetail' || !BODY_STAGES[stage]) return;
    api.ui.sheetData.stage = stage;
    api.render();
  },
  rankSkin(el, event, api) {
    const set = byRow(Number(el.dataset.row));
    if (!set) return;
    api.ui.rankChoice = {...api.ui.rankChoice, [set.rank]: set.row};
    api.render();
  }
};

// The lossless atlas contains six looks, five stages per look and 14 cells
// per stage (12 strides, neutral stance, signature pose). Below are the
// stadium backdrops and 48px gear thumbnails. Load only when the Locker opens.
const CELL = 104, BACKDROPS = 6 * 5 * CELL;
let atlas, frame;

export function drawRankModel(g, sheet, row, stage, mode, tick) {
  const run = mode === 'Run', k = run ? tick % 12 : mode === 'Stand' ? 12 : 13;
  const x = run ? 89 : row < 0 ? 72 : row === 4 || row === 2 ? 82 : 78;
  g.imageSmoothingEnabled = false;
  g.drawImage(sheet, (row + 1) * 144, BACKDROPS + (run ? 116 : 0), 144, 116, 0, 0, 144, 116);
  if (run) {
    g.fillStyle = '#ffffff55';
    for (let j = 0; j < 4; j++) for (let n = 0; n < 6; n++) {
      g.fillRect((j * 55 - tick * 10 % 165 + 165) % 165 - n, 98 + n * 2, 3, 2);
    }
    g.fillStyle = '#120c29aa';
    g.fillRect(x - 21, 103, 39, 2);
    const trail = byRow(row)?.items.find(g => g.slot === 'trails');
    if (trail) drawGearTrail(g, trail.id, x - 7, 64 + [0, 2, 2, 0, -2, -2][k % 6], tick * .06, .84);
  }
  g.drawImage(sheet, k * CELL, ((row + 1) * 5 + stage) * CELL, CELL, CELL, x - 52, 6, CELL, CELL);
}

export function mountRankCards(root) {
  if (frame) cancelAnimationFrame(frame);
  const cards = [...root.querySelectorAll('canvas[data-rank-row]')];
  if (!cards.length) return;
  if (!atlas) {
    atlas = new Image();
    atlas.onload = () => mountRankCards(root);
    atlas.onerror = () => { atlas = null; };
    atlas.src = new URL('../../public/runner/showcase.webp', import.meta.url).href;
    return;
  }
  if (!atlas.complete || !atlas.naturalWidth) return;
  for (const canvas of root.querySelectorAll('canvas[data-piece]')) {
    const {piece, set} = canvas.dataset;
    canvas.getContext('2d').drawImage(atlas, 864 + piece * 48 + Math.floor(set / 4) * 288,
      BACKDROPS + set % 4 * 48, 48, 48, 0, 0, 48, 48);
  }
  const draw = (c, t) => drawRankModel(c.getContext('2d'), atlas,
    Number(c.dataset.rankRow), Number(c.dataset.stage), c.dataset.mode, t);
  const running = cards.filter(c => c.dataset.mode === 'Run' && !c.closest('[inert]'));
  const interval = document.documentElement.classList.contains('lite') ? 90 : 60;
  let last = Math.floor(performance.now() / interval);
  for (const c of cards) draw(c, last);
  if (!running.length) return;
  function animate(now) {
    const tick = Math.floor(now / interval);
    if (last !== tick) {
      last = tick;
      for (const c of running) {
        const rect = c.getBoundingClientRect();
        if (rect.bottom > 0 && rect.top < window.innerHeight) draw(c, tick);
      }
    }
    frame = requestAnimationFrame(animate);
  }
  frame = requestAnimationFrame(animate);
}
