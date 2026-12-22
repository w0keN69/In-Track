// Pure view-model functions: saved data in, plain render-ready objects out. No DOM.
import {
  levelFromXp, levelRequirement, xpForLevel, XP, COINS, ACHIEVEMENTS,
  achievementUnlocked, dailyQuestProgress, weeklyQuestProgress, xpAtLevel, isFullDay, streakPath, restDaysLeft,
  DAILY_QUEST_BONUS, WEEKLY_QUEST_BONUS
} from '../services/game.js';
import {daysLabel, dueTasks, hasNewRules, isDue} from '../services/schedule.js';
import {localDateKey} from '../utils/date.js';
import {isoWeek, ALL_FILTER} from './helpers.js';
import {
  STAT_KEYS, STAT_INFO, STAT_MIN, STAT_MAX, LOOKS, BODY_STAGES, normalizeRunner, trainingPoints,
  fitBuild, buildCost, bodyStage, activeLook, rankModel, bestStreak
} from '../services/runner.js';

const DAY_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

const pct = (value, target) => Math.max(0, Math.min(100, Math.round(value / target * 100)));

/**
 * Level, XP progress inside the level, streak and coins for the header.
 * `best` and `fullDays` are what stays when the streak is gone; `rest` = {left this
 * week, used: rest days holding the streak right now}, null without the new rules.
 */
export function playerModel(data) {
  const level = levelFromXp(data.xp);
  const xpInLevel = xpForLevel(data.xp);
  const xpNeeded = levelRequirement(level);
  return {
    level, xp: data.xp, xpInLevel, xpNeeded, pct: pct(xpInLevel, xpNeeded), streak: data.streak, coins: data.coins,
    best: bestStreak(data), fullDays: (data.history || []).filter(isFullDay).length,
    rest: hasNewRules(data) ? {left: restDaysLeft(data), used: streakPath(data).days.length} : null
  };
}

/**
 * Today screen: counts, filter chips and routine groups.
 * `filter` is a routine name, or ALL_FILTER ('') for every routine; an unknown
 * name falls back to all. Each chip carries `value`, the filter it sets, so a
 * routine that happens to be called "All" still filters to itself.
 * Habits not planned for this day don't count; `later` holds them (within the
 * filter), except the ones done anyway, which stay in their group.
 */
export function todayModel(data, completed, filter = ALL_FILTER, dateKey = localDateKey()) {
  const names = Object.keys(data.routines);
  const active = filter !== ALL_FILTER && names.includes(filter) ? filter : ALL_FILTER;

  const later = [];
  const groups = names.map(name => {
    const all = data.routines[name].map(t => {
      // Older or cloud rows may lack a valid difficulty: treat them as easy.
      // Own keys only, so inherited names like 'toString' do not count as valid.
      const difficulty = Object.prototype.hasOwnProperty.call(XP, t.difficulty) ? t.difficulty : 'easy';
      return {
        id: t.id, cloudId: t.cloudId, name: t.name, priority: t.priority, difficulty,
        done: !!completed[dateKey + '_' + t.id], xp: XP[difficulty], coins: COINS[difficulty],
        due: isDue(data, t, dateKey), days: hasNewRules(data) ? daysLabel(t.days) : ''
      };
    });
    const due = all.filter(t => t.due), tasks = all.filter(t => t.due || t.done);
    if (active === ALL_FILTER || active === name) later.push(...all.filter(t => !t.due && !t.done));
    return {name, done: due.filter(t => t.done).length, total: due.length, habits: all.length, tasks};
  });

  const total = groups.reduce((n, g) => n + g.total, 0);
  const done = groups.reduce((n, g) => n + g.done, 0);
  const chips = [{name: 'All', value: ALL_FILTER, count: total, active: active === ALL_FILTER}]
    .concat(groups.map(g => ({name: g.name, value: g.name, count: g.total, active: g.name === active})));

  return {
    total, done, allDone: total > 0 && done === total,
    bonusClaimed: data.lastDailyBonusDate === dateKey,
    habits: groups.reduce((n, g) => n + g.habits, 0),
    chips, later,
    // A routine whose habits are all planned for other days would only show an empty box.
    groups: active === ALL_FILTER ? groups.filter(g => g.tasks.length || !g.habits) : groups.filter(g => g.name === active)
  };
}

/** Quests screen: today's habits and this week's full days. `coins` is 0 while the account can't pay them yet. */
export function questModel(data, completed) {
  const pays = hasNewRules(data);
  const card = (quest, coins) => ({
    done: Math.min(quest.done, quest.target), target: quest.target, finished: quest.reached,
    pct: quest.target ? pct(quest.done, quest.target) : 0, coins: pays ? coins : 0, paid: pays && quest.paid
  });
  return {
    week: isoWeek(new Date()),
    daily: card(dailyQuestProgress(data, completed), DAILY_QUEST_BONUS),
    weekly: card(weeklyQuestProgress(data), WEEKLY_QUEST_BONUS)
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

/** How far along each achievement is: id -> [value now, value needed, unit]. */
const ACHIEVEMENT_GOALS = {
  'level-2': data => [data.xp, xpAtLevel(2), 'XP'],
  '100-xp': data => [data.xp, 100, 'XP'],
  '500-xp': data => [data.xp, 500, 'XP'],
  '1000-xp': data => [data.xp, 1000, 'XP'],
  '3-day-streak': data => [data.streak, 3, 'days'],
  '10-day-streak': data => [data.streak, 10, 'days']
};

/**
 * All achievements with unlocked (condition met), claimed (reward already
 * granted) and, for locked ones that can be counted, progress {text, pct}.
 */
export function achievementModel(data) {
  return ACHIEVEMENTS.map(a => {
    const unlocked = achievementUnlocked(data, a.id);
    const claimed = data.achievementRewards.includes(a.id);
    const goal = !unlocked && !claimed && ACHIEVEMENT_GOALS[a.id]?.(data);
    return {
      id: a.id, name: a.name, description: a.description, xp: a.xp, coins: a.coins, unlocked, claimed,
      progress: goal ? {text: `${goal[0]} of ${goal[1]} ${goal[2]}`, pct: pct(goal[0], goal[1])} : null
    };
  });
}

/**
 * Track runner card / sheets: training points, the build raced with, body
 * stage, look and records. `form` is the share of today's habits done (0..1);
 * a day with nothing planned races on fresh legs (1).
 */
export function runnerModel(data, completed, dateKey = localDateKey()) {
  const runner = normalizeRunner(data.runner);
  const points = trainingPoints(data, completed);
  const build = fitBuild(runner.build, points);
  const used = buildCost(build);
  const stage = bodyStage(points);
  const nextStage = BODY_STAGES[stage + 1] || null;
  const look = activeLook({...data, runner});
  const tasks = dueTasks(data, dateKey), habits = Object.values(data.routines || {}).flat().length;
  const doneToday = tasks.filter(t => completed[dateKey + '_' + t.id]).length;
  return {
    points, used,
    // With every stat at the top there is nothing left to buy, so no points are "free".
    free: used >= STAT_KEYS.length * (STAT_MAX - STAT_MIN) ? 0 : Math.max(0, points - used),
    maxed: used >= STAT_KEYS.length * (STAT_MAX - STAT_MIN),
    build,
    stats: STAT_KEYS.map(key => ({key, name: STAT_INFO[key].name, note: STAT_INFO[key].note, value: build[key], pct: pct(build[key], STAT_MAX)})),
    stage, stageName: BODY_STAGES[stage].name,
    nextStage: nextStage ? {name: nextStage.name, points: nextStage.points, left: nextStage.points - points} : null,
    look, lookName: (LOOKS.find(l => l.id === look) || LOOKS[0]).name,
    rankName: rankModel(data).current.name,   // progression title (highest rank reached)
    best: runner.best, races: runner.races,
    form: tasks.length ? doneToday / tasks.length : habits ? 1 : 0,
    formDone: doneToday, formTotal: tasks.length
  };
}
