// Progress screen: this week against last week, a five-week calendar, how
// steady each habit is, lifetime totals and the 14 most recent days.
//
// Module contract (full version at the top of ui/app.js):
//   render(ctx) -> HTML string for the whole screen, starting with its header.
//   actions     -> {name(el, event, api)} handlers merged into the app registry.
//
// Actions: shareWeek, a picture of this week to share. Every number comes from services/insights.js,
// which counts check-offs, so days that were only partly done show up too.

import {runnerModel, weekBars} from '../viewModel.js';
import {sharePicture} from '../share.js';
import {esc, plural} from '../helpers.js';
import {icon} from '../icons.js';
import {formatDate} from '../../utils/date.js';
import {allTasks} from '../../services/game.js';
import {dayLog, indexChecks, monthGrid, restDates, taskStats, weekCompare} from '../../services/insights.js';
import {bestStreak} from '../../services/runner.js';

const num = value => Number(value) || 0;

export function render(ctx) {
  const {data, completed} = ctx.s;
  const log = dayLog(data, completed);
  return [
    `<header class="header"><h1 class="title">Progress</h1></header>`,
    chart(log),
    calendar(log, restDates(data)),
    habitList(data, completed),
    `<div class="section-head"><h2 class="section-title">All time</h2></div>`,
    tiles(data, log),
    recentDays(log)
  ].join('');
}

/** Lifetime totals. */
function tiles(data, log) {
  const items = [
    ['Full days', log.filter(d => d.full).length],
    ['Habits done', log.reduce((n, d) => n + d.done, 0)],
    ['XP earned', log.reduce((n, d) => n + d.xp, 0)],
    ['Longest streak', plural(bestStreak(data), 'day')],
    ['Focus sessions', data.focusSessions.length],
    ['Focus minutes', data.focusSessions.reduce((n, f) => n + num(f.minutes), 0)]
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

/** Seven CSS bars, Monday first, with one line comparing this week to last week so far. */
function chart(log) {
  const bars = weekBars(log.map(d => ({date: d.date, xpEarned: d.xp})));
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
      ${versusLastWeek(weekCompare(log))}
      <button type="button" class="btn block share-week" data-action="shareWeek">${icon('share', 20)} Share my week</button>
    </section>`;
}

/** You against last week at the same point. In a slower week it says what is left, not what is lost. */
function versusLastWeek({now, before, lastWeek}) {
  if (!lastWeek.habits) return `<p class="week-versus muted">${plural(now.habits, 'habit')} done this week.</p>`;
  const diff = now.habits - before.habits;
  const text = now.habits > lastWeek.habits
    ? `<b>${now.habits} habits.</b> You beat all of last week (${lastWeek.habits}).`
    : diff > 0 ? `<b>${now.habits} habits,</b> ${diff} ahead of last week at this point.`
      : diff === 0 ? `<b>${plural(now.habits, 'habit')},</b> level with last week at this point.`
        : `<b>${plural(now.habits, 'habit')} so far.</b> ${lastWeek.habits - now.habits + 1} more to beat last week (${lastWeek.habits}).`;
  return `<p class="week-versus">${text}</p>`;
}

/** Five weeks, one square per day: the fuller the day, the stronger the colour. */
function calendar(log, rested) {
  const cells = monthGrid(log);
  const level = c => (c.full ? 'full' : c.share >= .5 ? 'most' : c.done ? 'some' : '');
  const active = cells.filter(c => c.done).length;
  return `
    <section class="card month-card" aria-label="Last five weeks">
      <div class="month-head">
        <h2 class="card-title">Last 5 weeks</h2>
        <span class="muted">${plural(active, 'active day')}</span>
      </div>
      <div class="day-grid" role="img" aria-label="${plural(cells.filter(c => c.full).length, 'full day')} and ${plural(active, 'active day')} in the last five weeks">
        ${'MTWTFSS'.split('').map(d => `<span>${d}</span>`).join('')}
        ${cells.map(c => `<i class="day-cell ${level(c)}${rested.has(c.date) ? ' rest' : ''}${c.isToday ? ' today' : ''}${c.future ? ' future' : ''}"></i>`).join('')}
      </div>
      <p class="day-legend muted" aria-hidden="true">
        <i class="day-cell some"></i>Some <i class="day-cell most"></i>Most <i class="day-cell full"></i>Full day${cells.some(c => rested.has(c.date)) ? ' <i class="day-cell rest"></i>Rest day' : ''}
      </p>
    </section>`;
}

/** Each habit's last 30 days, steadiest first. */
function habitList(data, completed) {
  const {byHabit} = indexChecks(completed);
  const habits = allTasks(data)
    .map(t => ({name: t.name, ...taskStats(data, t, byHabit)}))
    .filter(h => h.total)
    .sort((a, b) => b.last30 / b.planned30 - a.last30 / a.planned30 || b.chain - a.chain);
  if (!habits.length) return '';
  return `
    <div class="section-head"><h2 class="section-title">Your habits</h2><span class="muted section-note">last 30 days</span></div>
    <div class="card flush">
      ${habits.map(h => `
        <div class="row habit-rate">
          <div class="row-main">
            <div class="row-title">${esc(h.name)}</div>
            <div class="bar thin" role="progressbar" aria-label="Days done of the ${h.planned30} planned in the last 30" aria-valuemin="0" aria-valuemax="${h.planned30}"
              aria-valuenow="${h.last30}"><i style="width:${Math.round(h.last30 / h.planned30 * 100)}%"></i></div>
          </div>
          <div class="row-end">
            <span class="rate-days">${h.last30}<small> of ${h.planned30}</small></span>
            ${h.chain >= 2 ? `<span class="habit-chain">${icon('flame', 14)}${h.chain}<span class="visually-hidden"> in a row</span></span>` : ''}
          </div>
        </div>`).join('')}
    </div>`;
}

/** Newest first, at most 14 days with something done. */
function recentDays(log) {
  const entries = log.filter(d => d.done > 0).reverse().slice(0, 14);
  const body = entries.length
    ? `<div class="card flush">${entries.map(dayRow).join('')}</div>`
    : `<section class="card empty"><p>Check off your first habit to start your history.</p></section>`;
  return `
    <div class="section-head"><h2 class="section-title">Recent days</h2></div>
    ${body}`;
}

function dayRow(d) {
  return `
    <div class="row day-row">
      <div class="row-main">
        <div class="row-title">${esc(formatDate(d.date))}</div>
        <div class="row-sub">${d.done}/${d.total} habits${d.full && d.streak ? ` · ${d.streak} day streak` : ''}</div>
      </div>
      <div class="row-end day-reward">${d.xp} XP${d.full && d.coins ? ` · ${plural(d.coins, 'coin')}` : ''}</div>
    </div>`;
}

export const actions = {
  /** This week as a picture: habits done, full days, streak and the seven days. */
  shareWeek(_el, _event, api) {
    const {data, completed} = api.store.get();
    const log = dayLog(data, completed), {now} = weekCompare(log), m = runnerModel(data, completed);
    return sharePicture({
      name: 'in-track-week', look: m.look, stage: m.stage, label: 'My week', big: plural(now.habits, 'habit') + ' done',
      facts: [
        ['Full days', String(now.fullDays)],
        data.streak ? ['Streak', plural(data.streak, 'day')] : ['Best streak', plural(bestStreak(data), 'day')],
        ['XP earned', String(now.xp)]
      ],
      days: monthGrid(log, undefined, 1)
    }, api);
  }
};
