// Quests screen: daily and weekly quest cards and the achievements grid.
//
// Module contract (full version at the top of ui/app.js):
//   render(ctx) -> HTML string for the whole screen, starting with its header.
//   actions     -> {name(el, event, api)} handlers merged into the app registry.
//
// This screen is read-only: no actions. Rewards are granted by services/game.js
// when a habit is checked, so the grid only shows state.

import {questModel, achievementModel} from '../viewModel.js';
import {esc, isoWeekYear} from '../helpers.js';
import {icon} from '../icons.js';

export function render(ctx) {
  const {data, completed} = ctx.s;
  const quests = questModel(data, completed);
  const achievements = achievementModel(data);

  return [
    header(quests.week),
    questScroller(quests),
    `<div class="section-head"><h2 class="section-title">Achievements</h2></div>`,
    `<div class="achievements">${achievements.map(achievementCard).join('')}</div>`
  ].join('');
}

/** "W51, 2026" caption with a small calendar icon. */
function header(week) {
  // ISO week-year, so the caption matches the week number around 1 January.
  const year = isoWeekYear(new Date());
  return `
    <header class="header">
      <div>
        <h1 class="title">Quests</h1>
        <p class="subtitle quest-week">${icon('today', 16)}<span>W${week}, ${year}</span></p>
      </div>
    </header>`;
}

/**
 * Two large cards in a horizontal scroller: daily and weekly. The scroller can
 * take keyboard focus so arrow keys scroll it; the hidden heading keeps the
 * heading levels in order (h1 title, h2 section, h3 card) for screen readers.
 */
function questScroller(q) {
  return `
    <h2 class="visually-hidden">This week's quests</h2>
    <div class="quest-scroller" role="list" tabindex="0" aria-label="Quests">
      ${questCard('daily', '🎯', 'Daily quest', 'Complete 3 habits', `${q.daily.done} of ${q.daily.target} habits`, q.daily.pct)}
      ${questCard('weekly', '⚡', 'Weekly quest', 'Earn 100 XP', `${q.weekly.xp} of ${q.weekly.target} XP this week`, q.weekly.pct)}
    </div>`;
}

/** Colourful emoji top with a LIVE badge, then title, progress meta and bar. */
function questCard(kind, emoji, label, title, meta, pct) {
  return `
    <div class="quest-card ${kind}" role="listitem">
      <div class="quest-art">
        <span class="live">Live</span>
        <span class="quest-emoji" aria-hidden="true">${emoji}</span>
      </div>
      <div class="quest-body">
        <p class="quest-label muted">${esc(label)}</p>
        <h3 class="quest-title">${esc(title)}</h3>
        <p class="quest-meta muted">${esc(meta)}</p>
        <div class="bar" role="progressbar" aria-label="${esc(title)}"
          aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></div>
      </div>
    </div>`;
}

/** Claimed (reward granted), Ready (unlocked, reward pending) or locked (grey). */
function achievementCard(a) {
  const state = a.claimed ? 'claimed' : a.unlocked ? 'ready' : 'locked';
  const status = {claimed: 'Claimed', ready: 'Ready', locked: 'Locked'}[state];
  return `
    <article class="achievement ${state}">
      <span class="achievement-medal" aria-hidden="true">${state === 'locked' ? '🔒' : '🏅'}</span>
      <h3 class="achievement-name">${esc(a.name)}</h3>
      <p class="achievement-reward muted">+${a.xp} XP · +${a.coins} coins</p>
      <span class="achievement-state">${status}</span>
    </article>`;
}

export const actions = {};
