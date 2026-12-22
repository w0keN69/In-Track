// Quests screen: daily and weekly quest cards, lifetime milestones and the
// achievements grid.
//
// Module contract (full version at the top of ui/app.js):
//   render(ctx) -> HTML string for the whole screen, starting with its header.
//   actions     -> {name(el, event, api)} handlers merged into the app registry.
//
// This screen is read-only: no actions. Quests and achievements are paid by
// themselves when a habit is checked (services/game.js), so it only shows state. Milestones have no
// reward: they are lifetime goals that carry on after the achievements are done.

import {raceState} from '../runner/race.js';
import {questModel, achievementModel} from '../viewModel.js';
import {esc, isoWeekYear, plural} from '../helpers.js';
import {icon} from '../icons.js';
import {milestones} from '../../services/insights.js';

export function render(ctx) {
  const {data, completed} = ctx.s;
  const quests = questModel(data, completed);
  const achievements = achievementModel(data);
  // A race still being run (its sheet closed) must not give away its result here.
  const race = raceState();
  const told = race.status === 'running' ? {...data, runner: {...data.runner, best: race.prevBest}} : data;

  return [
    header(quests.week),
    questScroller(quests),
    `<div class="section-head"><h2 class="section-title">Milestones</h2></div>`,
    `<div class="card flush">${milestones(told, completed).map(milestoneRow).join('')}</div>`,
    `<div class="section-head"><h2 class="section-title">Achievements</h2><span class="muted section-note">${achievements.filter(a => a.claimed).length} of ${achievements.length}</span></div>`,
    `<div class="achievements">${achievements.map(achievementCard).join('')}</div>`
  ].join('');
}

/** One lifetime goal: how far, and what comes next. The number on the left counts steps reached. */
function milestoneRow(m) {
  return `
    <div class="row milestone${m.level ? ' started' : ''}">
      <span class="milestone-level" aria-hidden="true">${m.level}</span>
      <div class="row-main">
        <div class="milestone-head">
          <span class="row-title">${esc(m.name)}</span>
          <b class="milestone-value">${esc(m.valueText)}</b>
        </div>
        <div class="bar thin" role="progressbar" aria-label="${esc(m.name)}" aria-valuemin="0" aria-valuemax="100"
          aria-valuenow="${m.pct}"><i style="width:${m.pct}%"></i></div>
        <div class="row-sub">${m.nextText ? 'Next: ' + esc(m.nextText) : 'Every step reached'}${m.note ? ' · ' + esc(m.note) : ''}</div>
      </div>
    </div>`;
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
      ${questCard('daily', '🎯', 'Daily quest', q.daily.target ? `Complete ${plural(q.daily.target, 'habit')}` : 'Day off',
        q.daily.target ? `${q.daily.done} of ${plural(q.daily.target, 'habit')} today` : 'No habits planned today', q.daily)}
      ${questCard('weekly', '⚡', 'Weekly quest', `Finish ${plural(q.weekly.target, 'full day')}`,
        `${q.weekly.done} of ${plural(q.weekly.target, 'full day')} this week`, q.weekly)}
    </div>`;
}

/** Colourful emoji top with a LIVE badge (DONE once finished), then title, reward, progress and bar. */
function questCard(kind, emoji, label, title, meta, {pct, coins, paid, finished}) {
  return `
    <div class="quest-card ${kind}" role="listitem">
      <div class="quest-art">
        ${finished ? `<span class="live quest-done">${icon('check', 14)} Done</span>` : '<span class="live">Live</span>'}
        <span class="quest-emoji" aria-hidden="true">${emoji}</span>
      </div>
      <div class="quest-body">
        <p class="quest-label muted">${esc(label)}</p>
        <h3 class="quest-title">${esc(title)}</h3>
        ${coins ? `<p class="quest-reward${paid ? ' paid' : ''}">${icon(paid ? 'check' : 'coin', 16)} +${coins} coins${paid ? ' earned' : ''}</p>` : ''}
        <p class="quest-meta muted">${esc(meta)}</p>
        <div class="bar" role="progressbar" aria-label="${esc(title)}"
          aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></div>
      </div>
    </div>`;
}

/** Claimed (reward granted), Ready (reached, reward still to come) or locked (grey, with progress). */
function achievementCard(a) {
  const state = a.claimed ? 'claimed' : a.unlocked ? 'ready' : 'locked';
  const status = {claimed: 'Claimed', ready: 'Ready', locked: a.progress ? a.progress.text : 'Locked'}[state];
  return `
    <article class="achievement ${state}">
      <span class="achievement-medal" aria-hidden="true">${state === 'locked' ? '🔒' : '🏅'}</span>
      <h3 class="achievement-name">${esc(a.name)}</h3>
      <p class="achievement-note muted">${esc(a.description)}</p>
      ${a.progress ? `<div class="bar thin" aria-hidden="true"><i style="width:${a.progress.pct}%"></i></div>` : ''}
      <p class="achievement-reward muted">+${a.xp} XP · +${a.coins} coins</p>
      <span class="achievement-state">${esc(status)}</span>
    </article>`;
}

export const actions = {};
