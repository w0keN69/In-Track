// The celebration sheet: a finished day, a new level, rank or body.
//
// Module contract (full version at the top of ui/app.js):
//   moment(ctx) -> sheet content. ctx.ui.sheetData = {
//     day:     {streak, done, total, rested (rest days that held the streak)} when today was just finished, else null
//     rewards: {habit, dayBonus, streakBonus, questBonus, weeklyBonus, habitBonus, comebackBonus, achievements, xp}   what this check-off paid
//     moments: newMoments() from services/insights.js
//   }
//
// Actions: none of its own. Buttons use openRace, equipLook and closeSheet.
//
// It only reports what the game rules already paid; nothing is awarded here.

import {esc, plural} from '../helpers.js';
import {icon} from '../icons.js';
import {runnerModel} from '../viewModel.js';
import {dayLog, monthGrid, nextGoal} from '../../services/insights.js';
import {activeLook, lookModel} from '../../services/runner.js';
import {scene} from './runner.js';

const ICONS = {rank: 'flag', body: 'user', level: 'bolt', achievement: 'check', milestone: 'progress'};
const SPARKS = 14;

/** What opens the big sheet. Achievements and milestones alone get a toast, so checking off stays quick. */
export const isBigMoment = m => m.kind === 'level' || m.kind === 'rank' || m.kind === 'body';

export function moment(ctx) {
  const {data, completed} = ctx.s;
  const {day = null, rewards = null, moments = []} = ctx.ui.sheetData || {};
  const runner = runnerModel(data, completed);
  const goal = nextGoal(data, completed);

  // Without a finished day the biggest moment is the headline; the rest go in the list.
  const headline = day ? null : moments[0];
  const list = day ? moments : moments.slice(1);
  const title = day ? (day.streak > 1 ? `Day ${day.streak} done` : 'Full day done') : headline?.title || 'Nice work';
  const sub = day
    ? `All ${plural(day.total, 'habit')} finished. ${day.rested ? `Your streak was kept by ${plural(day.rested, 'rest day')}.` : day.streak > 1 ? `${day.streak} full days on one streak.` : ''}`
    : headline?.detail || '';

  // Offer a kit that was just unlocked, as long as it isn't on yet.
  const unlocked = moments.find(m => m.look);
  const look = unlocked && unlocked.look !== activeLook(data)
    ? lookModel(data).find(l => l.id === unlocked.look && l.unlocked) : null;

  return `
    <div class="moment-head">
      <h2 class="sheet-title">${esc(title)}</h2>
      <p class="sheet-sub">${esc(sub)}</p>
    </div>
    <div class="runner-view big moment-view">
      ${scene('moment', runner, 'Your runner on the track')}
      <span class="sparks" aria-hidden="true">${Array.from({length: SPARKS}, (_, i) => `<i style="--i:${i}"></i>`).join('')}</span>
    </div>
    ${day || ['questBonus', 'weeklyBonus', 'habitBonus', 'comebackBonus'].some(name => rewards?.[name] > 0) ? rewardRow(rewards) : ''}
    ${day ? weekStrip(data, completed) : ''}
    ${list.length ? `<div class="card flush">${list.map(momentRow).join('')}</div>` : ''}
    ${goal ? `<p class="next-goal moment-next">${icon('flag', 16)}<span>${esc(goal.text)}</span></p>` : ''}
    <div class="btn-row sheet-cta">
      ${look ? `<button type="button" class="btn" data-action="equipLook" data-look="${look.id}">Wear ${esc(look.short)} kit</button>` : ''}
      ${day
        ? `${look ? '' : '<button type="button" class="btn" data-action="closeSheet">Done</button>'}
           <button type="button" class="btn primary" data-action="openRace">${icon('bolt', 20)} Race now</button>`
        : '<button type="button" class="btn primary" data-action="closeSheet">Keep going</button>'}
    </div>`;
}

/** Where the coins came from, so the streak bonus is seen. */
function rewardRow(r) {
  if (!r) return '';
  const parts = [
    ['Habit', r.habit],
    ['Full day', r.dayBonus],
    ['Streak bonus', r.streakBonus],
    ['Daily quest', r.questBonus],
    ['Weekly rival', r.weeklyBonus],
    ['30 times', r.habitBonus],
    ['Comeback', r.comebackBonus],
    ['Achievements', r.achievements]
  ].filter(([, coins]) => coins > 0);
  const total = parts.reduce((n, [, coins]) => n + coins, 0);
  return `
    <section class="card gradient moment-reward" aria-label="Coins earned">
      <p class="moment-coins">${icon('coin', 28)}<b>+${total}</b><span>coins</span></p>
      <div class="race-totals moment-parts">
        ${parts.map(([name, coins]) => `<div><span class="muted">${name}</span><b>+${coins}</b></div>`).join('')}
      </div>
    </section>`;
}

/** This week, Monday first: filled = full day, outlined = part of the day. */
function weekStrip(data, completed) {
  const cells = monthGrid(dayLog(data, completed), undefined, 1);
  return `
    <div class="week-strip" role="img" aria-label="${plural(cells.filter(c => c.full).length, 'full day')} this week">
      ${cells.map((c, i) => `
        <span class="week-dot${c.full ? ' full' : c.done ? ' some' : ''}${c.isToday ? ' today' : ''}">
          <i>${c.full ? icon('check', 16) : ''}</i>${'MTWTFSS'[i]}
        </span>`).join('')}
    </div>`;
}

function momentRow(m) {
  return `
    <div class="row">
      <span class="moment-icon">${icon(ICONS[m.kind] || 'check', 20)}</span>
      <div class="row-main">
        <div class="row-title">${esc(m.title)}</div>
        ${m.detail ? `<div class="row-sub">${esc(m.detail)}</div>` : ''}
      </div>
    </div>`;
}
