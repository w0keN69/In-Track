// Insights: what your saved check-offs say about you. Pure functions, no DOM.
//
// Everything here is READ from progress that is already saved (check-offs,
// full days, focus blocks, races). Nothing in this file changes XP, coins,
// streaks or training points, so it can never break the game rules.
//
// What lives here:
//   dayLog()        one entry per day with anything done, partly done days included
//   habitStats()    a single habit's chain, best chain, total and calendar
//   weekCompare()   this week against last week, up to the same weekday
//   lastWeekRecap() the short look back shown on Monday
//   nextGoal()      the closest thing worth finishing
//   comeback()      a fresh start after a broken streak
//   milestones()    lifetime goals that never run out (no rewards, just proof)
//   progressState() / newMoments()  what changed after a check-off, to celebrate it

import {
  XP, allTasks, isFullDay, levelFromXp, xpToNextLevel, milestoneBonus, streakPath, comebackWaiting,
  dailyQuestProgress, weeklyQuestProgress, DAILY_BONUS, DAILY_QUEST_BONUS, WEEKLY_QUEST_BONUS, COMEBACK_BONUS, ACHIEVEMENTS
} from './game.js';
import {dueTasks, hasNewRules, isDue} from './schedule.js';
import {QUEST_COINS, hasNewQuests, questGain, questProgress} from './quests.js';
import {BODY_STAGES, bestStreak, bodyStage, rankModel, trainingPoints, formatDistance} from './runner.js';
import {addDays, localDateKey, mondayOf} from '../utils/date.js';

// ---------------------------------------------------------------------------
// Check-offs per habit and per day
// ---------------------------------------------------------------------------

const DATE_KEY = /^\d{4}-\d{2}-\d{2}_/;

/** Check-offs grouped both ways: {byHabit: Map id -> Set of dates, byDay: Map date -> [ids]}. */
export function indexChecks(completed) {
  const byHabit = new Map(), byDay = new Map();
  for (const key of Object.keys(completed || {})) {
    if (!completed[key] || !DATE_KEY.test(key)) continue;
    const date = key.slice(0, 10), id = key.slice(11);
    if (!byHabit.has(id)) byHabit.set(id, new Set());
    byHabit.get(id).add(date);
    if (!byDay.has(date)) byDay.set(date, []);
    byDay.get(date).push(id);
  }
  return {byHabit, byDay};
}

/**
 * One entry per day with something done, oldest first:
 *   {date, done, total, share (0..1), xp, full, streak, coins}
 * History only stores full days when signed out, so partly done days are
 * worked out from the check-offs. For those, `total` is an estimate (the habits
 * planned for that weekday now), and a habit deleted since then counts as an easy one.
 */
export function dayLog(data, completed, today = localDateKey()) {
  const tasks = allTasks(data);
  const xpOf = new Map(tasks.map(t => [String(t.id), XP[t.difficulty] || XP.easy]));
  const {byDay} = indexChecks(completed);
  const history = new Map((data.history || []).map(h => [h.date, h]));

  const focusXp = new Map();
  for (const f of data.focusSessions || []) focusXp.set(f.date, (focusXp.get(f.date) || 0) + (Number(f.xp) || 0));

  const dates = new Set([...byDay.keys(), ...history.keys(), ...focusXp.keys()].filter(Boolean));
  return [...dates].sort().map(date => {
    const saved = history.get(date);
    const checked = byDay.get(date) || [];
    const isToday = date === today;
    // Today is always counted live, from the habits that exist now.
    const counted = isToday ? checked.filter(id => xpOf.has(id)) : checked;
    const full = !!saved && isFullDay(saved);
    const useSaved = saved && !isToday;
    const done = useSaved ? Math.max(Number(saved.done) || 0, counted.length) : counted.length;
    const total = Math.max(done, useSaved && Number(saved.total) ? Number(saved.total) : dueTasks(data, date).length);
    const checkXp = counted.reduce((sum, id) => sum + (xpOf.get(id) || XP.easy), 0);
    return {
      date, done, total, full,
      share: full ? 1 : total ? done / total : 0,
      xp: (useSaved ? Math.max(Number(saved.xpEarned) || 0, full ? 0 : checkXp) : checkXp) + (focusXp.get(date) || 0),
      streak: Number(saved?.streak) || 0,
      coins: Number(saved?.coinsEarned) || 0
    };
  });
}

// ---------------------------------------------------------------------------
// One habit
// ---------------------------------------------------------------------------

/**
 * A habit's record from its set of dates:
 *   chain   times in a row up to today (while today is still open: up to the day before)
 *   best    longest chain ever, total  times done
 *   last30  days done of the last 30, planned30  days it was planned for (or done) in those 30
 * `planned(date)` tells whether the habit was planned that day: other days never break a chain.
 */
export function habitStats(dates, today = localDateKey(), planned = () => true) {
  const days = dates || new Set(), sorted = [...days].sort();
  /** Was no planned day missed between two dates (both left out)? */
  const unbroken = (from, to) => {
    for (let day = addDays(from, 1); day < to; day = addDays(day, 1)) if (planned(day)) return false;
    return true;
  };

  let best = 0, run = 0, previous = null;
  for (const day of sorted) {
    run = previous && unbroken(previous, day) ? run + 1 : 1;
    best = Math.max(best, run);
    previous = day;
  }
  // The latest run still counts when nothing planned was missed since.
  const last = sorted.filter(day => day <= today).pop();
  const chain = last && previous === last && unbroken(last, today) ? run : 0;

  let last30 = 0, planned30 = 0;
  for (let i = 0; i < 30; i++) {
    const day = addDays(today, -i), done = days.has(day);
    if (done) last30++;
    if (done || planned(day)) planned30++;
  }
  return {chain, best, total: days.size, last30, planned30};
}

/** habitStats() of one of the player's habits, with its own planned weekdays. */
export function taskStats(data, task, byHabit, today = localDateKey()) {
  return habitStats(byHabit.get(String(task.id)), today, day => isDue(data, task, day));
}

/**
 * Dates a rest day held the streak: planned days between two full days of the same
 * streak, and the ones today's streak is leaning on. A Set of date keys.
 */
export function restDates(data, today = localDateKey()) {
  const rested = new Set(hasNewRules(data) ? streakPath(data, today).days : []);
  const full = (data.history || []).filter(isFullDay).sort((a, b) => (a.date < b.date ? -1 : 1));
  full.forEach((day, i) => {
    const before = full[i - 1];
    if (!before || !(day.streak > 1) || Number(day.streak) !== Number(before.streak) + 1) return;
    for (let date = addDays(before.date, 1); date < day.date; date = addDays(date, 1)) {
      if (dueTasks(data, date).length) rested.add(date);
    }
  });
  return rested;
}

/** `weeks` rows of seven days, Monday first, ending with this week: {date, done, isToday, future}. */
export function habitCalendar(dates, today = localDateKey(), weeks = 5) {
  const start = addDays(mondayOf(today), -7 * (weeks - 1));
  return Array.from({length: weeks * 7}, (_, i) => {
    const date = addDays(start, i);
    return {date, done: !!dates && dates.has(date), isToday: date === today, future: date > today};
  });
}

/** The same grid for whole days, shaded by the share of habits done. */
export function monthGrid(log, today = localDateKey(), weeks = 5) {
  const byDate = new Map(log.map(d => [d.date, d]));
  return habitCalendar(null, today, weeks).map(cell => {
    const day = byDate.get(cell.date);
    return {...cell, done: day?.done || 0, total: day?.total || 0, share: day?.share || 0, full: !!day?.full};
  });
}

// ---------------------------------------------------------------------------
// Weeks
// ---------------------------------------------------------------------------

function sumDays(log, from, to) {
  const days = log.filter(d => d.date >= from && d.date <= to);
  return {
    habits: days.reduce((n, d) => n + d.done, 0),
    xp: days.reduce((n, d) => n + d.xp, 0),
    fullDays: days.filter(d => d.full).length
  };
}

/** This week so far against last week up to the same weekday, so a Tuesday is compared with a Tuesday. */
export function weekCompare(log, today = localDateKey()) {
  const monday = mondayOf(today);
  return {
    now: sumDays(log, monday, today),
    before: sumDays(log, addDays(monday, -7), addDays(today, -7)),
    lastWeek: sumDays(log, addDays(monday, -7), addDays(monday, -1))
  };
}

/** Last week in short, or null when nothing was done: {week, habits, fullDays, bestDay}. */
export function lastWeekRecap(data, completed, today = localDateKey()) {
  const monday = mondayOf(today), from = addDays(monday, -7), to = addDays(monday, -1);
  const log = dayLog(data, completed, today).filter(d => d.date >= from && d.date <= to && d.done > 0);
  if (!log.length) return null;
  return {
    week: from,
    habits: log.reduce((n, d) => n + d.done, 0),
    fullDays: log.filter(d => d.full).length,
    bestDay: log.reduce((a, b) => (b.done > a.done ? b : a))
  };
}

// ---------------------------------------------------------------------------
// Milestones: lifetime goals
// ---------------------------------------------------------------------------

const times = n => n + (n === 1 ? ' time' : ' times');
const TRACKS = [
  {id: 'checks', name: 'Habits done', steps: [10, 25, 50, 100, 250, 500, 1000, 2500, 5000], unit: n => String(n)},
  {id: 'full', name: 'Full days', steps: [1, 7, 14, 30, 60, 100, 200, 365], unit: n => String(n)},
  {id: 'streak', name: 'Best streak', steps: [3, 7, 14, 30, 66, 100, 200, 365], unit: n => n + ' days'},
  {id: 'comeback', name: 'Comebacks', steps: [1, 3, 5, 10, 25], unit: times},
  {id: 'habit', name: 'Most done habit', steps: [10, 25, 50, 100, 250, 500, 1000], unit: times},
  {id: 'focus', name: 'Focus time', steps: [60, 300, 600, 1500, 3000, 6000], unit: n => (n < 60 ? n + ' min' : Math.floor(n / 60) + ' h')},
  {id: 'race', name: 'Longest race', steps: [400, 1000, 2000, 5000, 10000], unit: formatDistance}
];

/** Progress on every track: {id, name, note, value, reached, next, pct, valueText, nextText, reachedText}. */
export function milestones(data, completed) {
  const {byHabit} = indexChecks(completed);
  const top = allTasks(data)
    .map(t => ({name: t.name, count: byHabit.get(String(t.id))?.size || 0}))
    .sort((a, b) => b.count - a.count)[0];
  const values = {
    checks: dayLog(data, completed).reduce((n, d) => n + d.done, 0), // counted like the Progress screen
    full: (data.history || []).filter(isFullDay).length,
    streak: bestStreak(data),
    comeback: Number(data.comebacks) || 0,
    habit: top?.count || 0,
    focus: (data.focusSessions || []).reduce((n, f) => n + (Number(f.minutes) || 0), 0),
    race: Number(data.runner?.best?.distance) || 0
  };
  return TRACKS.map(track => {
    const value = values[track.id];
    const reached = track.steps.filter(step => value >= step).pop() || 0;
    const next = track.steps.find(step => value < step) || null;
    return {
      id: track.id, name: track.name, note: track.id === 'habit' && top?.count ? top.name : '',
      value, reached, next,
      level: track.steps.filter(step => value >= step).length, levels: track.steps.length,
      pct: next ? Math.floor(value / next * 100) : 100,
      valueText: track.unit(value),
      nextText: next ? track.unit(next) : '',
      reachedText: reached ? track.unit(reached) : ''
    };
  });
}

// ---------------------------------------------------------------------------
// The next goal
// ---------------------------------------------------------------------------

const count = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');

/**
 * The closest goal as one short sentence: {text, kind}, or null when there are no habits.
 * Closest = fewest habits still to check. Finishing the day wins a tie.
 */
export function nextGoal(data, completed, today = localDateKey()) {
  if (!allTasks(data).length) return null;
  const tasks = dueTasks(data, today);
  const open = tasks.filter(t => !completed[today + '_' + t.id]);
  const goals = [];
  const dayDone = data.lastDailyBonusDate === today || !open.length;
  const quest = dailyQuestProgress(data, completed, today), questPays = hasNewRules(data) && !hasNewQuests(data) && !quest.paid;

  if (!dayDone) {
    // The streak after finishing today, if it can still carry on.
    const streak = (streakPath(data, today).safe ? Number(data.streak) || 0 : 0) + 1;
    const week = weeklyQuestProgress(data, today);
    const weekly = hasNewRules(data) && !hasNewQuests(data) && !week.paid && week.done + 1 >= week.target ? WEEKLY_QUEST_BONUS : 0;
    const bonus = DAILY_BONUS + milestoneBonus(streak) + weekly + (questPays ? DAILY_QUEST_BONUS : 0)
      + (hasNewQuests(data) ? questGain(data, {...completed, ...Object.fromEntries(open.map(t => [today + '_' + t.id, true]))}, today) : 0);
    goals.push({
      kind: 'day', steps: open.length,
      text: `${open.length} left for ${streak > 1 ? 'day ' + streak : 'a full day'}: +${bonus} coins`
    });
  }

  if (questPays && quest.target > quest.done) {
    const left = quest.target - quest.done;
    goals.push({kind: 'quest', steps: left, text: `${left} more for today's quest: +${DAILY_QUEST_BONUS} coins`});
  }

  if (hasNewQuests(data) && data.quests.day?.date === today) {
    // The daily quest with the fewest habits to go. A focus block is not a habit, so it isn't counted here.
    const near = data.quests.day.list.filter(q => !q.paid && q.kind !== 'focus')
      .map(q => questProgress(data, completed, q, today)).filter(p => !p.reached)
      .map(p => p.target - p.done).sort((a, b) => a - b)[0];
    if (near) goals.push({kind: 'quest', steps: near, text: `${near} more for a daily quest: +${QUEST_COINS} coins`});
  }

  // Averages of what is still open (or of a whole day, once today is done).
  const ahead = open.length ? open : allTasks(data);
  const averageXp = ahead.reduce((n, t) => n + (XP[t.difficulty] || XP.easy), 0) / ahead.length;
  const xpLeft = xpToNextLevel(data.xp);
  goals.push({
    kind: 'level', steps: Math.ceil(xpLeft / averageXp),
    text: `${xpLeft} XP to Level ${levelFromXp(data.xp) + 1}`
  });

  const points = trainingPoints(data, completed);
  const body = BODY_STAGES[bodyStage(points) + 1];
  if (body) {
    goals.push({
      kind: 'body', steps: body.points - points,
      text: `${count(body.points - points, 'training point')} to the ${body.name} body`
    });
  }

  const tomorrow = dueTasks(data, addDays(today, 1));
  if (dayDone && tasks.length && tomorrow.length) {
    // Today is finished: what waits tomorrow, unless something bigger is very close.
    const streak = (Number(data.streak) || 0) + 1;
    const bonus = milestoneBonus(streak);
    goals.push({
      kind: 'tomorrow', steps: bonus ? 1 : tomorrow.length,
      text: `Tomorrow: day ${streak} of your streak${bonus ? ', +' + bonus + ' extra coins' : ''}`
    });
  }
  return goals.reduce((a, b) => (b.steps < a.steps ? b : a));
}

// ---------------------------------------------------------------------------
// Fresh start after a broken streak
// ---------------------------------------------------------------------------

/**
 * Shown the first morning after a streak ended, until the first habit is
 * checked. Null when there is nothing to come back from.
 *   {key, best, activeDays, fullDays, points, bonus (coins for the first habit), task}
 * `key` marks which break this is, so it is offered once (data.journey.comeback).
 * `task` is the easiest habit: the smallest possible first step.
 */
export function comeback(data, completed, today = localDateKey()) {
  if (Number(data.streak) > 0) return null;
  const tasks = dueTasks(data, today);
  if (!tasks.length || allTasks(data).some(t => completed[today + '_' + t.id])) return null;

  const log = dayLog(data, completed, today).filter(d => d.done > 0 && d.date < today);
  const lastFull = log.filter(d => d.full).pop();
  const last = log[log.length - 1];
  const best = bestStreak(data);
  // A real streak ended, or there was a gap of at least two days.
  const streakEnded = !!lastFull && best >= 2 && lastFull.date < addDays(today, -1);
  const away = !!last && last.date < addDays(today, -2);
  if (!streakEnded && !away) return null;

  const key = streakEnded ? 'streak-' + lastFull.date : 'away-' + last.date;
  if (data.journey?.comeback === key) return null;
  const from = addDays(today, -30);
  return {
    key, best,
    activeDays: log.filter(d => d.date >= from).length,
    fullDays: log.filter(d => d.full).length,
    points: trainingPoints(data, completed),
    bonus: comebackWaiting(data) ? COMEBACK_BONUS : 0,
    task: tasks.reduce((a, b) => ((XP[b.difficulty] || XP.easy) < (XP[a.difficulty] || XP.easy) ? b : a))
  };
}

// ---------------------------------------------------------------------------
// Moments: what just changed
// ---------------------------------------------------------------------------

/** The numbers worth comparing before and after a check-off or focus block. */
export function progressState(data, completed) {
  const points = trainingPoints(data, completed);
  const rank = rankModel(data).current;
  return {
    level: levelFromXp(data.xp),
    stage: bodyStage(points), points,
    rank: rank.number, rankId: rank.id, rankName: rank.name,
    streak: Number(data.streak) || 0,
    resting: streakPath(data).days.length, // rest days the streak is leaning on right now
    achievements: (data.achievementRewards || []).slice(),
    milestones: milestones(data, completed)
  };
}

/**
 * Everything worth celebrating between two progressState() results, biggest first:
 *   {kind: 'level' | 'rank' | 'body' | 'achievement' | 'milestone', title, detail, look?}
 */
export function newMoments(before, after) {
  const list = [];
  if (after.rank > before.rank) {
    list.push({kind: 'rank', title: 'New rank: ' + after.rankName, detail: after.rankId === 'club' ? 'Six Ember Relay pieces are in your Locker.' : after.rankId === 'pro' ? 'Water Station and Night Pace are in your Locker.' : 'Victory Gold and Solar Flare are in your Locker.', look: after.rankId});
  }
  if (after.stage > before.stage) {
    list.push({kind: 'body', title: 'New body: ' + BODY_STAGES[after.stage].name, detail: 'Your habits changed your runner.'});
  }
  if (after.level > before.level) {
    list.push({kind: 'level', title: 'Level ' + after.level, detail: 'Up from Level ' + before.level + '.'});
  }
  for (const id of after.achievements) {
    if (before.achievements.includes(id)) continue;
    const a = ACHIEVEMENTS.find(x => x.id === id);
    if (a) list.push({kind: 'achievement', id, title: a.name, detail: a.description});
  }
  after.milestones.forEach((m, i) => {
    if (m.reached > before.milestones[i].reached) {
      list.push({
        kind: 'milestone', title: m.name + ': ' + m.reachedText,
        detail: [m.note, m.nextText && 'Next: ' + m.nextText].filter(Boolean).join(' · ')
      });
    }
  });
  return list;
}
