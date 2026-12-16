// Pure view-model functions: saved data in, plain render-ready objects out. No DOM.
import {
  levelFromXp, levelRequirement, xpForLevel, XP, COINS, ACHIEVEMENTS,
  achievementUnlocked, dailyQuestProgress, weeklyQuestProgress
} from '../services/game.js';
import {localDateKey} from '../utils/date.js';
import {isoWeek} from './helpers.js';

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

/** Today screen: counts, filter chips and routine groups. Unknown filter falls back to 'All'. */
export function todayModel(data, completed, filter = 'All', dateKey = localDateKey()) {
  const names = Object.keys(data.routines);
  const active = names.includes(filter) ? filter : 'All';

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
  const chips = [{name: 'All', count: total, active: active === 'All'}]
    .concat(groups.map(g => ({name: g.name, count: g.total, active: g.name === active})));

  return {
    total, done, allDone: total > 0 && done === total,
    bonusClaimed: data.lastDailyBonusDate === dateKey,
    chips,
    groups: active === 'All' ? groups : groups.filter(g => g.name === active)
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
