// Quests screen: today's three quests, the rival of the week, the 30-times habit,
// lifetime milestones and the achievements grid.
//
// Module contract (full version at the top of ui/app.js):
//   render(ctx) -> HTML string for the whole screen, starting with its header.
//   actions     -> {name(el, event, api)} handlers merged into the app registry.
//
// Quests and achievements are paid by themselves when a habit is checked or a focus
// block ends, so there is nothing to claim here. Milestones have no reward: they are
// lifetime goals that carry on after the achievements are done.
//
// An account whose database is waiting for supabase/2026-12-23_better_quests.sql still
// shows the earlier two quest cards (questScroller).

import {raceState} from '../runner/race.js';
import {questBoard, questModel, achievementModel, runnerModel} from '../viewModel.js';
import {esc, isoWeekYear, plural} from '../helpers.js';
import {icon} from '../icons.js';
import {scene} from '../sheets/runner.js';
import {habitQuestActions} from '../sheets/habitQuest.js';
import {milestones} from '../../services/insights.js';
import {HABIT_COINS, HABIT_TIMES, hasNewQuests} from '../../services/quests.js';
import {formatDate} from '../../utils/date.js';

export function render(ctx) {
  const {data, completed} = ctx.s;
  const achievements = achievementModel(data);
  // A race still being run (its sheet closed) must not give away its result here.
  const race = raceState();
  const told = race.status === 'running' ? {...data, runner: {...data.runner, best: race.prevBest}} : data;

  return [
    ...(hasNewQuests(data) ? board(ctx) : earlierQuests(data, completed)),
    `<div class="section-head"><h2 class="section-title">Milestones</h2></div>`,
    `<div class="card flush">${milestones(told, completed).map(milestoneRow).join('')}</div>`,
    `<div class="section-head"><h2 class="section-title">Achievements</h2><span class="muted section-note">${achievements.filter(a => a.claimed).length} of ${achievements.length}</span></div>`,
    `<div class="achievements">${achievements.map(achievementCard).join('')}</div>`
  ].join('');
}

function earlierQuests(data, completed) {
  const quests = questModel(data, completed);
  return [header(quests.week), questScroller(quests)];
}

// ---------------------------------------------------------------------------
// Today, this week, 30 times
// ---------------------------------------------------------------------------

function board(ctx) {
  const {data, completed} = ctx.s, q = questBoard(data, completed);
  return [
    header(q.week),
    sectionHead('Today', q.daily ? 'New quests tomorrow' : ''),
    q.daily ? dailyCard(q.daily) : '<div class="card"><p class="muted">No habits planned today. Enjoy the day off.</p></div>',
    q.rival ? sectionHead('Rival of the week', q.rival.daysLeft === 1 ? 'Last day' : plural(q.rival.daysLeft, 'day') + ' left') : '',
    q.rival ? rivalCard(q.rival, runnerModel(data, completed)) : '',
    sectionHead('30-day transformation', q.habit ? `${q.habit.done} of ${q.habit.target}` : ''),
    q.habit ? habitCard(q.habit) : habitInvite(Object.values(data.routines).some(tasks => tasks.length)),
    q.medals.length ? `<div class="card flush">${q.medals.map(medalRow).join('')}</div>` : ''
  ];
}

const sectionHead = (title, note) => `
  <div class="section-head"><h2 class="section-title">${title}</h2>${note ? `<span class="muted section-note">${note}</span>` : ''}</div>`;

/** "+5" with a coin, or a tick once it is paid. */
const reward = (coins, paid) => `
  <span class="quest-pay${paid ? ' paid' : ''}">${icon(paid ? 'check' : 'coin', 16)}<b>+${coins}</b><span class="visually-hidden"> coins${paid ? ', earned' : ''}</span></span>`;

function dailyCard({list, bonus}) {
  return `
    <div class="card flush">
      ${list.map(q => `
        <div class="row daily-quest${q.paid ? ' done' : ''}">
          <span class="daily-emoji" aria-hidden="true">${q.emoji}</span>
          <div class="row-main">
            <h3 class="row-title">${esc(q.title)}</h3>
            <div class="row-sub">${esc(q.note)}</div>
          </div>
          ${reward(q.coins, q.paid)}
        </div>`).join('')}
      ${bonus ? `
        <div class="row daily-quest daily-bonus">
          <span class="daily-emoji" aria-hidden="true">🎁</span>
          <div class="row-main">
            <h3 class="row-title">Finish ${bonus.count === 3 ? 'all three' : 'both'}</h3>
            <div class="bar thin" role="progressbar" aria-label="Quests done today" aria-valuemin="0" aria-valuemax="100"
              aria-valuenow="${bonus.pct}"><i style="width:${bonus.pct}%"></i></div>
          </div>
          ${reward(bonus.coins, bonus.paid)}
        </div>` : ''}
    </div>`;
}

/** You against the rival. Both bars share one scale: the finish line, or your own distance once you are past it. */
function rivalCard(r, runner) {
  const gap = r.you - r.them;
  const state = r.won ? `You beat ${r.name}${r.coins ? `: +${r.coins} coins` : ''}` : gap >= 0 ? `You are ${gap} m ahead` : `${r.name} is ${-gap} m ahead`;
  // Where the rival runs in the picture, in its own pixels: a little ahead or behind, always in view.
  const ahead = Math.max(-26, Math.min(80, Math.round(-gap / r.target * 220) + (gap > 0 ? -14 : 14)));
  const lane = (name, metres, width, mine) => `
    <div class="duel-lane${mine ? ' mine' : ''}">
      <span>${esc(name)}</span>
      <div class="bar" aria-hidden="true"><i style="width:${width}%"></i></div>
      <b>${metres} m</b>
    </div>`;
  return `
    <div class="card duel">
      <div class="runner-view duel-view">
        ${scene('duel', runner, `You and ${r.name} on the track`).replace('<canvas', `<canvas data-ahead="${ahead}"`)}
        ${r.won ? `<span class="live quest-done">${icon('check', 14)} Won</span>` : '<span class="live">Live</span>'}
      </div>
      <div class="duel-body">
        <div class="duel-head">
          <h3 class="quest-title">${r.won ? esc(state) : `Outrun ${esc(r.name)} by Sunday`}</h3>
          ${r.coins ? reward(r.coins, r.won) : ''}
        </div>
        <p class="quest-meta muted">${r.won ? 'A tougher rival is waiting on Monday.' : `Reach ${r.target} m. Every habit moves you forward, hard ones furthest.`}</p>
        ${lane('You', r.you, r.youPct, true)}
        ${lane(r.name, r.them, r.themPct, false)}
        ${r.won ? '' : `<p class="duel-state">${esc(state)}</p>`}
      </div>
    </div>`;
}

/** One square per time done, never reset by a missed day. */
function habitCard(h) {
  return `
    <div class="card habit-quest">
      <div class="duel-head">
        <h3 class="quest-title">${esc(h.name)}</h3>
        ${reward(h.coins, false)}
      </div>
      <p class="quest-meta muted">${h.from ? `Started as “${esc(h.from)}”. ` : ''}Do it ${h.target} times. A missed day never resets it.</p>
      <div class="times-grid" role="img" aria-label="${h.done} of ${h.target} times done">
        ${Array.from({length: h.target}, (_, i) => `<i${i < h.done ? ' class="on"' : ''}></i>`).join('')}
      </div>
      <button type="button" class="btn" data-action="openSheet" data-sheet="habitQuest">Change habit</button>
    </div>`;
}

function habitInvite(hasHabits) {
  return `
    <div class="card habit-quest">
      <h3 class="quest-title">Pick one habit to make your own</h3>
      <p class="quest-meta muted">Do it ${HABIT_TIMES} times to earn ${HABIT_COINS} coins and a medal. A missed day never resets it.</p>
      ${hasHabits ? '<button type="button" class="btn primary" data-action="openSheet" data-sheet="habitQuest">Choose a habit</button>' : '<p class="muted">Add a habit on Today first.</p>'}
    </div>`;
}

function medalRow(m) {
  return `
    <div class="row">
      <span class="daily-emoji" aria-hidden="true">🏅</span>
      <div class="row-main">
        <div class="row-title">${esc(m.name)}</div>
        <div class="row-sub">${HABIT_TIMES} times done · ${esc(formatDate(m.date))}</div>
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// Milestones, achievements and the earlier cards
// ---------------------------------------------------------------------------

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

export const actions = habitQuestActions;
