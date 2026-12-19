// Progress screen: stat tiles, weekly XP chart and the 14 most recent days.
//
// Module contract (full version at the top of ui/app.js):
//   render(ctx) -> HTML string for the whole screen, starting with its header.
//   actions     -> {name(el, event, api)} handlers merged into the app registry.
//
// Read-only screen: no actions. Stat formulas are ported unchanged from the
// old history() in the old UI.

import {weekBars} from '../viewModel.js';
import {esc, plural} from '../helpers.js';
import {formatDate} from '../../utils/date.js';

const num = value => Number(value) || 0;

/** Totals shown in the tiles; same formulas as the old history() view. */
function stats(data) {
  const entries = data.history;
  return {
    days: entries.length,
    habits: entries.reduce((n, h) => n + num(h.done), 0),
    xp: entries.reduce((n, h) => n + num(h.xpEarned), 0),
    longest: entries.reduce((n, h) => Math.max(n, num(h.streak)), 0),
    focusCount: data.focusSessions.length,
    focusMinutes: data.focusSessions.reduce((n, f) => n + num(f.minutes), 0)
  };
}

export function render(ctx) {
  const data = ctx.s.data;
  return [
    `<header class="header"><h1 class="title">Progress</h1></header>`,
    tiles(stats(data)),
    chart(weekBars(data.history)),
    recentDays(data.history)
  ].join('');
}

function tiles(st) {
  const items = [
    ['Days completed', st.days],
    ['Habits done', st.habits],
    ['XP earned', st.xp],
    ['Longest streak', plural(st.longest, 'day')],
    ['Focus sessions', st.focusCount],
    ['Focus minutes', st.focusMinutes]
  ];
  return `
    <section class="stat-grid" aria-label="Totals">
      ${items.map(([label, value]) => `
        <div class="card stat-tile">
          <b class="stat-value">${esc(value)}</b>
          <span class="stat-label muted">${esc(label)}</span>
        </div>`).join('')}
    </section>`;
}

/** Seven CSS bars, Monday first. All-zero weeks render flat bars (no divide by zero). */
function chart(bars) {
  const max = Math.max(...bars.map(b => b.xp), 0);
  const columns = bars.map(b => {
    const height = max > 0 ? Math.round(b.xp / max * 100) : 0;
    return `
      <div class="week-col${b.isToday ? ' today' : ''}">
        <span class="week-xp">${b.xp}</span>
        <div class="week-track"><i style="height:${height}%"></i></div>
        <span class="week-label">${b.label}${b.isToday ? '<span class="visually-hidden"> (today)</span>' : ''}</span>
      </div>`;
  }).join('');
  return `
    <section class="card week-chart" aria-label="XP earned this week">
      <h2 class="card-title">This week</h2>
      <div class="week-bars">${columns}</div>
    </section>`;
}

/** Newest first, at most 14 entries. */
function recentDays(history) {
  const entries = history.slice().sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 14);
  const body = entries.length
    ? `<div class="card flush">${entries.map(dayRow).join('')}</div>`
    : `<section class="card empty"><p>Finish every habit in a day to start your history.</p></section>`;
  return `
    <div class="section-head"><h2 class="section-title">Recent days</h2></div>
    ${body}`;
}

function dayRow(h) {
  return `
    <div class="row day-row">
      <div class="row-main">
        <div class="row-title">${esc(formatDate(h.date))}</div>
        <div class="row-sub">${num(h.done)}/${num(h.total)} habits · ${num(h.streak)} day streak</div>
      </div>
      <div class="row-end day-reward">${num(h.xpEarned)} XP · ${plural(num(h.coinsEarned), 'coin')}</div>
    </div>`;
}

export const actions = {};
