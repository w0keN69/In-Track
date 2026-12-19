// Pure view-model functions: saved data in, plain render-ready objects out. No DOM.
import {
  levelFromXp, levelRequirement, xpForLevel, XP, COINS, ACHIEVEMENTS,
  achievementUnlocked, dailyQuestProgress, weeklyQuestProgress
} from '../services/game.js';
import {localDateKey} from '../utils/date.js';
import {isoWeek, ALL_FILTER} from './helpers.js';
import {
  STAT_KEYS, STAT_INFO, STAT_MAX, LOOKS, BODY_STAGES, normalizeRunner, trainingPoints,
  fitBuild, buildCost, bodyStage, activeLook, rankModel
} from '../services/runner.js';

const DAILY_TARGET = 3;
const WEEKLY_XP_TARGET = 100;
const DAY_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

const pct = (value, target) => Math.max(0, Math.min(100, Math.round(value / target * 100)));

/** Level, XP progress inside the level, streak and coins for the header. */
export function playerModel(data) {
  const level = levelFromXp(data.xp);
  const xpInLevel = xpForLevel(data.xp);
  const xpNeeded = levelRequirement(level);
  return {level, xp: data.xp, xpInLevel, xpNeeded, pct: pct(xpInLevel, xpNeeded), streak: data.streak, coins: data.coins};
}

/**
 * Today screen: counts, filter chips and routine groups.
 * `filter` is a routine name, or ALL_FILTER ('') for every routine; an unknown
 * name falls back to all. Each chip carries `value`, the filter it sets, so a
 * routine that happens to be called "All" still filters to itself.
 */
export function todayModel(data, completed, filter = ALL_FILTER, dateKey = localDateKey()) {
  const names = Object.keys(data.routines);
  const active = filter !== ALL_FILTER && names.includes(filter) ? filter : ALL_FILTER;

  const groups = names.map(name => {
    const tasks = data.routines[name].map(t => {
      // Older or cloud rows may lack a valid difficulty: treat them as easy.
      // Own keys only, so inherited names like 'toString' do not count as valid.
      const difficulty = Object.prototype.hasOwnProperty.call(XP, t.difficulty) ? t.difficulty : 'easy';
      return {
        id: t.id, cloudId: t.cloudId, name: t.name, priority: t.priority, difficulty,
        done: !!completed[dateKey + '_' + t.id], xp: XP[difficulty], coins: COINS[difficulty]
      };
    });
    return {name, done: tasks.filter(t => t.done).length, total: tasks.length, tasks};
  });

  const total = groups.reduce((n, g) => n + g.total, 0);
  const done = groups.reduce((n, g) => n + g.done, 0);
  const chips = [{name: 'All', value: ALL_FILTER, count: total, active: active === ALL_FILTER}]
    .concat(groups.map(g => ({name: g.name, value: g.name, count: g.total, active: g.name === active})));

  return {
    total, done, allDone: total > 0 && done === total,
    bonusClaimed: data.lastDailyBonusDate === dateKey,
    chips,
    groups: active === ALL_FILTER ? groups : groups.filter(g => g.name === active)
  };
}

/** Quests screen: daily "complete 3 tasks" and weekly "earn 100 XP" progress. */
export function questModel(data, completed) {
  const daily = dailyQuestProgress(data, completed).completeThree;
  const weeklyXp = weeklyQuestProgress(data).xpEarned;
  return {
    week: isoWeek(new Date()),
    daily: {done: daily, target: DAILY_TARGET, pct: pct(daily, DAILY_TARGET)},
    weekly: {xp: weeklyXp, target: WEEKLY_XP_TARGET, pct: pct(weeklyXp, WEEKLY_XP_TARGET)}
  };
}

/** Seven bars, Monday first, with XP summed per local day from history[].xpEarned. */
export function weekBars(history, today = new Date()) {
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  monday.setDate(monday.getDate() - ((monday.getDay() || 7) - 1));
  const todayKey = localDateKey(today);

  return DAY_LABELS.map((label, i) => {
    const day = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const key = localDateKey(day);
    const xp = history.filter(h => h.date === key).reduce((sum, h) => sum + (Number(h.xpEarned) || 0), 0);
    return {key, label, xp, isToday: key === todayKey};
  });
}

/** All achievements with unlocked (condition met) and claimed (reward already granted). */
export function achievementModel(data) {
  return ACHIEVEMENTS.map(a => ({
    id: a.id, name: a.name, description: a.description, xp: a.xp, coins: a.coins,
    unlocked: achievementUnlocked(data, a.id),
    claimed: data.achievementRewards.includes(a.id)
  }));
}

/**
 * Track runner card / sheets: training points, the build raced with, body
 * stage, look and records. `form` is the share of today's habits done (0..1).
 */
export function runnerModel(data, completed, dateKey = localDateKey()) {
  const runner = normalizeRunner(data.runner);
  const points = trainingPoints(data, completed);
  const build = fitBuild(runner.build, points);
  const used = buildCost(build);
  const stage = bodyStage(points);
  const nextStage = BODY_STAGES[stage + 1] || null;
  const look = activeLook({...data, runner});
  const tasks = Object.values(data.routines || {}).flat();
  const doneToday = tasks.filter(t => completed[dateKey + '_' + t.id]).length;
  return {
    points, used, free: Math.max(0, points - used),
    build,
    stats: STAT_KEYS.map(key => ({key, name: STAT_INFO[key].name, note: STAT_INFO[key].note, value: build[key], pct: pct(build[key], STAT_MAX)})),
    stage, stageName: BODY_STAGES[stage].name,
    nextStage: nextStage ? {name: nextStage.name, points: nextStage.points, left: nextStage.points - points} : null,
    look, lookName: (LOOKS.find(l => l.id === look) || LOOKS[0]).name,
    rankName: rankModel(data).current.name,   // progression title (highest rank reached)
    best: runner.best, races: runner.races,
    form: tasks.length ? doneToday / tasks.length : 0,
    formDone: doneToday, formTotal: tasks.length
  };
}
