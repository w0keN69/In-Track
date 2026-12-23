// The game rules: XP, coins, levels, the streak and its rest days, quests and achievements.
// Signed out they run here. Signed in, the database function complete_task applies the
// same rules (supabase/2026-12-23_better_quests.sql); change both together.

import {localDateKey,yesterdayKey,addDays,mondayOf,daysBetween} from '../utils/date.js';
import {dueTasks,hasNewRules,plannedDays} from './schedule.js';
import {ALL_QUESTS_COINS,hasNewQuests,settleQuests} from './quests.js';

export const XP={easy:5,medium:10,hard:20};
export const COINS={easy:2,medium:5,hard:10};
export const DAILY_BONUS=25;

// Agreed with Tiaan on 2026-12-22.
export const REST_DAYS=2;            // a week, used automatically; they hold the streak, never add to it
export const COMEBACK_BONUS=15;      // for the first habit after a lost streak
export const DAILY_QUEST_BONUS=5;
export const WEEKLY_QUEST_BONUS=40;
const DAILY_QUEST_HABITS=3;
const WEEKLY_QUEST_DAYS=5;           // full days in a week
const COMEBACK_STREAK=2;             // the shortest streak that can be lost
const MAX_GAP_DAYS=14;               // the longest a streak can wait for the next full day

export const ACHIEVEMENTS=[
  {id:'first-quest',name:'First Quest',description:'Complete your first task.',xp:10,coins:10},
  {id:'level-2',name:'Level 2',description:'Reach level 2.',xp:20,coins:20},
  {id:'100-xp',name:'100 XP',description:'Earn 100 XP.',xp:25,coins:25},
  {id:'500-xp',name:'500 XP',description:'Earn 500 XP.',xp:50,coins:50},
  {id:'first-full-day',name:'First Full Day',description:'Complete every daily task once.',xp:50,coins:50},
  {id:'3-day-streak',name:'3 Day Streak',description:'Reach a 3 day streak.',xp:50,coins:50},
  {id:'10-day-streak',name:'10 Day Streak',description:'Reach a 10 day streak.',xp:100,coins:100},
  {id:'1000-xp',name:'1,000 XP',description:'Earn 1,000 XP.',xp:150,coins:150}
];

export function levelFromXp(xp){
  let level=1,total=0;
  while(total+levelRequirement(level)<=Math.max(0,xp)){total+=levelRequirement(level);level++;}
  return level;
}
export function levelRequirement(level){return 100+(Math.max(1,level)-1)*50;}
export function xpAtLevel(level){let total=0;for(let n=1;n<Math.max(1,level);n++)total+=levelRequirement(n);return total;}
export function xpForLevel(xp){const level=levelFromXp(xp);return Math.max(0,Math.max(0,xp)-xpAtLevel(level));}
export function xpToNextLevel(xp){const level=levelFromXp(xp);return Math.max(0,levelRequirement(level)-xpForLevel(xp));}
export function allTasks(data){return Object.values(data.routines).flat();}
export function taskKey(id,date=localDateKey()){return date+'_'+id;}

// ---------------------------------------------------------------------------
// The streak and its rest days
// ---------------------------------------------------------------------------

/**
 * Can the streak still carry on from the last full day to `date`?
 * Every planned day in between without a full day costs one rest day; a week has
 * two, Monday to Sunday. Days with nothing planned cost nothing.
 *   {safe, days: [dates that cost a rest day], rest: {week, used} afterwards}
 * Nothing is changed here: rest days are only used up once the next day is full.
 */
export function streakPath(data,date=localDateKey()){
  const rest=data.rest||{week:null,used:0}, last=data.lastComplete, lost={safe:false,days:[],rest};
  if(!last||!(data.streak>0))return lost;
  if(!hasNewRules(data))return last>=addDays(date,-1)?{...lost,safe:true}:lost;
  // Longest possible wait. Without it a habit planned once a week would never lose its streak.
  if(daysBetween(last,date)>MAX_GAP_DAYS)return lost;
  const days=[];
  let {week,used}=rest;
  for(let day=addDays(last,1);day<date;day=addDays(day,1)){
    if(!dueTasks(data,day).length)continue;
    if(week!==mondayOf(day)){week=mondayOf(day);used=0;}
    if(used>=REST_DAYS)return lost;
    used++;
    days.push(day);
  }
  return {safe:true,days,rest:{week,used}};
}

/** Rest days still free this week, counting the ones the streak is leaning on now. */
export function restDaysLeft(data,date=localDateKey()){
  const path=streakPath(data,date), rest=path.safe?path.rest:data.rest;
  return REST_DAYS-(rest?.week===mondayOf(date)?Math.min(REST_DAYS,rest.used):0);
}

/**
 * Called when the app opens and at midnight: a streak that can't be saved any more ends.
 * It is remembered (lostStreak), because the first habit after it earns the comeback bonus.
 */
export function refreshDailyState(data){
  if(data.streak>0&&data.lastComplete&&!streakPath(data).safe){
    if(hasNewRules(data)&&data.streak>=COMEBACK_STREAK)data.lostStreak=data.streak;
    data.streak=0;
  }
  return data;
}

export function milestoneBonus(streak){
  if(streak===30)return 100;
  if(streak===14)return 50;
  if(streak===7)return 25;
  if(streak===3)return 10;
  return 0;
}

/** True when the next habit pays the comeback bonus. */
export const comebackWaiting=data=>hasNewRules(data)&&data.lostStreak>=COMEBACK_STREAK;

// ---------------------------------------------------------------------------
// The first quests: one a day, one a week. Only for an account whose database does not
// have the new ones yet (rules 1 and 2). The quests of today are in services/quests.js.
// ---------------------------------------------------------------------------

/** Today's quest: three of today's habits, or all of them when fewer are planned. */
export function dailyQuestProgress(data,completed,date=localDateKey()){
  const tasks=dueTasks(data,date),done=tasks.filter(t=>completed[taskKey(t.id,date)]).length;
  const target=Math.min(DAILY_QUEST_HABITS,tasks.length);
  return {done,total:tasks.length,target,reached:target>0&&done>=target,paid:data.questDay===date};
}

/** This week's quest: five full days, or every planned day when fewer days have a habit. */
export function weeklyQuestProgress(data,date=localDateKey()){
  const monday=mondayOf(date);
  const done=data.history.filter(h=>h.date>=monday&&h.date<=date&&isFullDay(h)).length;
  const target=Math.min(WEEKLY_QUEST_DAYS,plannedDays(data,date));
  return {done,target,reached:target>0&&done>=target,paid:data.questWeek===monday};
}

/**
 * Was this history entry a full day (every habit done)? Cloud history also holds
 * days that were only partly done; those must not count as full days.
 * `full` is the server's own answer. Without it, compare the counts; very old
 * saves have no counts, but only ever stored full days.
 */
export function isFullDay(h){
  if(typeof h.full==='boolean')return h.full;
  const total=Number(h.total)||0;
  return total===0||(Number(h.done)||0)>=total;
}

// ---------------------------------------------------------------------------
// Achievements
// ---------------------------------------------------------------------------

export function achievementUnlocked(data,id){
  const level=levelFromXp(data.xp);
  return {
    'first-quest':data.history.some(isFullDay) || data.achievementRewards.includes('first-quest') || data.xp>=5,'level-2':level>=2,'100-xp':data.xp>=100,'500-xp':data.xp>=500,
    'first-full-day':data.history.some(isFullDay),'3-day-streak':data.streak>=3,'10-day-streak':data.streak>=10,'1000-xp':data.xp>=1000
  }[id]||false;
}
export function grantNewAchievementRewards(data){
  const newly=[];
  // Evaluate all achievement conditions against the same pre-reward snapshot.
  // This prevents an achievement reward from immediately unlocking another achievement
  // in the same action and makes progression predictable.
  const snapshot={...data,history:Array.isArray(data.history)?data.history.slice():[]};
  for(const a of ACHIEVEMENTS){
    if(achievementUnlocked(snapshot,a.id)&&!data.achievementRewards.includes(a.id)){
      data.achievementRewards.push(a.id);
      data.xp+=a.xp;
      data.coins+=a.coins;
      newly.push(a);
    }
  }
  return newly;
}

// ---------------------------------------------------------------------------
// Checking off
// ---------------------------------------------------------------------------

const NO_BONUS={dayBonus:0,streakBonus:0,questBonus:0,weeklyBonus:0,habitBonus:0,comebackBonus:0};
/** The rules with one daily and one weekly quest. */
const hasFirstQuests=data=>hasNewRules(data)&&!hasNewQuests(data);

/** Check or uncheck a habit for today. Everything a check-off paid is taken back when it is unchecked. */
export function toggleTask(data,completed,id){
  const task=allTasks(data).find(t=>String(t.id)===String(id));
  if(!task)return {...NO_BONUS,bonus:false,xpGain:0,coinGain:0,levelUp:false,newAchievements:[]};
  const beforeLevel=levelFromXp(data.xp),k=taskKey(id),xp=XP[task.difficulty],coins=COINS[task.difficulty];
  if(completed[k]){
    delete completed[k];
    data.xp=Math.max(0,data.xp-xp); data.coins=Math.max(0,data.coins-coins);
    repairBonus(data,completed);
    settleQuests(data,completed);
    return {...NO_BONUS,bonus:false,xpGain:-xp,coinGain:-coins,levelUp:false,newAchievements:[]};
  }
  completed[k]=true; data.xp+=xp; data.coins+=coins;
  const comebackBonus=payComeback(data);
  const paid=settleToday(data,completed)||{...NO_BONUS,coinGain:0};
  const newAchievements=grantNewAchievementRewards(data);
  return {
    ...paid,comebackBonus,bonus:paid.dayBonus>0,xpGain:xp,coinGain:coins+comebackBonus+paid.coinGain,
    levelUp:levelFromXp(data.xp)>beforeLevel,newLevel:levelFromXp(data.xp),newAchievements
  };
}

/** The first habit after a lost streak. `comebackDay` remembers it, so unchecking can undo it. */
function payComeback(data){
  if(!comebackWaiting(data))return 0;
  data.comebackDay={date:localDateKey(),streak:data.lostStreak};
  data.lostStreak=0;
  data.comebacks=(Number(data.comebacks)||0)+1;
  data.coins+=COMEBACK_BONUS;
  return COMEBACK_BONUS;
}

/**
 * Pay what today has reached: the daily quest, and the finished day. Called after a
 * check-off, and after a habit is deleted or planned for other days (it may have been
 * the last one still open). Each is paid once. Returns the parts and `coinGain`, or
 * null when there was nothing to pay.
 */
export function settleToday(data,completed){
  let questBonus=0;
  if(hasFirstQuests(data)){
    const quest=dailyQuestProgress(data,completed);
    if(quest.reached&&!quest.paid){
      questBonus=DAILY_QUEST_BONUS;
      data.questDay=localDateKey();
      data.coins+=questBonus;
    }
  }
  const day=finishDay(data,completed);
  const quests=settleQuests(data,completed); // after the day, so its history entry gets these coins too
  if(!questBonus&&!day&&!quests.coinGain)return null;
  return {
    ...NO_BONUS,...day,questBonus:questBonus+quests.questBonus,habitBonus:quests.habitBonus,
    weeklyBonus:(day?day.weeklyBonus:0)+quests.weeklyBonus,coinGain:questBonus+(day?day.coinGain:0)+quests.coinGain
  };
}

/**
 * Finish today if every planned habit is done: pay the daily bonus, any streak
 * milestone and the weekly quest, move the streak on and write the day into
 * history. Pays at most once a day. `dayUndo` keeps what it changed.
 * Returns {coinGain, dayBonus, streakBonus, weeklyBonus}, or null when nothing was finished.
 */
export function finishDay(data,completed){
  const today=localDateKey(),tasks=dueTasks(data,today);
  if(!tasks.length||data.lastDailyBonusDate===today||data.lastComplete===today)return null;
  if(!tasks.every(t=>completed[taskKey(t.id)]))return null;

  const path=streakPath(data,today);
  const undo={date:today,streak:data.streak,lastComplete:data.lastComplete,rest:data.rest||{week:null,used:0},questWeek:data.questWeek||null};
  data.lastDailyBonusDate=today;
  data.streak=path.safe?data.streak+1:1;
  data.rest=path.rest;
  data.lastComplete=today;
  const streakBonus=milestoneBonus(data.streak);

  const dayQuests=hasNewQuests(data)&&data.quests.day?.date===today?data.quests.day:null;
  const questCoins=dayQuests?dayQuests.list.reduce((sum,q)=>sum+(q.paid?q.coins:0),0)+(dayQuests.bonus?ALL_QUESTS_COINS:0):0;
  const extras=questCoins+(data.questDay===today?DAILY_QUEST_BONUS:0)+(data.comebackDay?.date===today?COMEBACK_BONUS:0);
  const entry={
    date:today,done:tasks.length,total:tasks.length,xp:data.xp,coins:data.coins,streak:data.streak,
    xpEarned:tasks.reduce((sum,t)=>sum+(XP[t.difficulty]||0),0),
    coinsEarned:tasks.reduce((sum,t)=>sum+(COINS[t.difficulty]||0),0)+DAILY_BONUS+streakBonus+extras
  };
  data.history=data.history.filter(h=>h.date!==today).concat(entry);

  let weeklyBonus=0;
  if(hasFirstQuests(data)){
    const week=weeklyQuestProgress(data,today);
    if(week.reached&&!week.paid){
      weeklyBonus=WEEKLY_QUEST_BONUS;
      data.questWeek=mondayOf(today);
      entry.coinsEarned+=weeklyBonus;
    }
  }
  const coinGain=DAILY_BONUS+streakBonus+weeklyBonus;
  data.coins+=coinGain;
  entry.coins=data.coins;
  data.dayUndo=hasNewRules(data)?{...undo,coins:coinGain}:null;
  return {coinGain,dayBonus:DAILY_BONUS,streakBonus,weeklyBonus};
}

/**
 * After a habit was unchecked: take back what today no longer earns (the finished day
 * with its milestone and weekly quest, the daily quest, the comeback bonus). The streak
 * and rest days return to where they stood, so checking the habit again redoes the day.
 */
export function repairBonus(data,completed){
  const today=localDateKey(),tasks=dueTasks(data,today);
  const takeBack=coins=>{data.coins=Math.max(0,data.coins-coins);};

  if(data.lastDailyBonusDate===today&&!(tasks.length&&tasks.every(t=>completed[taskKey(t.id)]))){
    const undo=data.dayUndo?.date===today?data.dayUndo:null;
    data.lastDailyBonusDate=null;
    if(undo){
      takeBack(undo.coins);
      Object.assign(data,{streak:undo.streak,lastComplete:undo.lastComplete,rest:undo.rest,questWeek:undo.questWeek});
    }else{
      // Finished before undo records existed: a streak that is left can only come from yesterday.
      let taken=DAILY_BONUS;
      if(data.lastComplete===today){
        taken+=milestoneBonus(data.streak);
        data.streak=Math.max(0,data.streak-1);
        data.lastComplete=data.streak>0?yesterdayKey():null;
      }
      takeBack(taken);
    }
    data.dayUndo=null;
    data.history=data.history.filter(h=>h.date!==today);
  }

  const quest=dailyQuestProgress(data,completed);
  if(quest.paid&&!quest.reached){
    data.questDay=null;
    takeBack(DAILY_QUEST_BONUS);
  }
  if(data.comebackDay?.date===today&&!allTasks(data).some(t=>completed[taskKey(t.id)])){
    data.lostStreak=data.comebackDay.streak;
    data.comebackDay=null;
    data.comebacks=Math.max(0,(Number(data.comebacks)||0)-1);
    takeBack(COMEBACK_BONUS);
  }
}
