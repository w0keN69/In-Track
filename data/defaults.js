import {defaultRunner,normalizeRunner,grantRankGear} from '../services/runner.js';
import {cleanDays} from '../services/schedule.js';
import {cleanCoach} from '../services/coach.js';
import {cleanQuests,emptyQuests} from '../services/quests.js';

export const STORAGE_KEY='productivityRPG_v2';
export const STORAGE_VERSION=5;

export const defaultData={
  version:STORAGE_VERSION,profile:{name:'',createdAt:null,updatedAt:null},xp:0,coins:0,streak:0,lastComplete:null,lastDailyBonusDate:null,
  selectedRoutine:'Morning',
  routines:{
    Morning:[{id:'m1',name:'Wake up',priority:'high',difficulty:'easy'},{id:'m2',name:'Make bed',priority:'medium',difficulty:'easy'},{id:'m3',name:'Drink water',priority:'medium',difficulty:'easy'}],
    'Work / Study':[{id:'w1',name:'Complete main priority',priority:'high',difficulty:'hard'},{id:'w2',name:'Study / certification',priority:'medium',difficulty:'medium'}],
    Evening:[{id:'e1',name:'Prepare for tomorrow',priority:'medium',difficulty:'medium'},{id:'e2',name:'Quick room reset',priority:'low',difficulty:'easy'}]
  },
  rewards:[{id:'r1',name:'1 hour gaming',cost:100,timeLimit:60},{id:'r2',name:'Movie night',cost:300,timeLimit:120}],
  bestStreak:0,history:[],rewardHistory:[],activeRewards:[],notes:[],focusSessions:[],achievementRewards:[],focusPresets:[{id:'study',name:'Study',work:30,break:10,rounds:3}],
  // Which game rules count here: 2 the current ones, 1 an account whose database does not have them yet
  // (services/schedule.js), null not known yet.
  rules:null,
  // Rest days used in the week that starts on `week` (a Monday).
  rest:{week:null,used:0},
  // A streak that just ended (0: none): the next habit earns the comeback bonus. comebackDay {date,streak} is
  // the day it was earned, comebacks how often.
  lostStreak:0,comebackDay:null,comebacks:0,
  // The day the daily quest was paid, the Monday of the week the weekly quest was paid.
  questDay:null,questWeek:null,
  // Today's three quests, the week's rival and the 30-times habit (services/quests.js).
  quests:emptyQuests(),
  // What finishing today changed, so unchecking a habit can put it back (services/game.js finishDay).
  dayUndo:null,
  // One-time cards already dealt with on this device: {comeback: key, recap: Monday's date,
  // achievementsLinked: true once cloud achievements are tracked (services/cloudLink.js)}.
  journey:{comeback:null,recap:null,achievementsLinked:false},
  // Fingerprints of the habits, rewards and notes at the last cloud sync (services/contentSync.js), null before the first.
  cloudBase:null,
  // Fingerprints of the runner at the last cloud sync (services/runnerSync.js), null before the first.
  runnerBase:null,
  // Level-up suggestions per habit id (services/coach.js). Local to this device.
  coach:{},
  // Track runner mini game (look, stat build, races). Follows the account when signed in, except the list of recent races.
  runner:defaultRunner()
};

export const clone=x=>JSON.parse(JSON.stringify(x));

export function normalizeData(raw){
  const d=clone(defaultData);
  if(!raw||typeof raw!=='object')return d;
  Object.assign(d,raw); d.version=STORAGE_VERSION;
  d.profile=raw.profile&&typeof raw.profile==='object'?{name:String(raw.profile.name||''),createdAt:raw.profile.createdAt||null,updatedAt:raw.profile.updatedAt||null}:clone(defaultData.profile);
  d.xp=Math.max(0,Number(d.xp)||0); d.coins=Math.max(0,Number(d.coins)||0); d.streak=Math.max(0,Number(d.streak)||0);
  d.routines=raw.routines&&typeof raw.routines==='object'&&Object.keys(raw.routines).length?raw.routines:d.routines;
  d.rewards=Array.isArray(raw.rewards)?raw.rewards:d.rewards;
  d.history=Array.isArray(raw.history)?raw.history:[];
  d.history=d.history.map(h=>({...h,xpEarned:Number(h.xpEarned)||0,coinsEarned:Number(h.coinsEarned)||0}));
  d.rewardHistory=Array.isArray(raw.rewardHistory)?raw.rewardHistory:[];
  d.activeRewards=Array.isArray(raw.activeRewards)?raw.activeRewards:[];
  d.notes=Array.isArray(raw.notes)?raw.notes:[];
  d.focusSessions=Array.isArray(raw.focusSessions)?raw.focusSessions:[];
  d.focusPresets=Array.isArray(raw.focusPresets)&&raw.focusPresets.length?raw.focusPresets:d.focusPresets;
  d.achievementRewards=Array.isArray(raw.achievementRewards)?raw.achievementRewards:[];
  d.bestStreak=Math.max(0,Number(raw.bestStreak)||0);
  const text=value=>typeof value==='string'?value:null;
  d.journey={comeback:text(raw.journey?.comeback),recap:text(raw.journey?.recap),achievementsLinked:!!raw.journey?.achievementsLinked};
  const count=value=>Math.max(0,Math.floor(Number(value))||0), withDate=value=>value&&typeof value==='object'&&typeof value.date==='string'?value:null;
  const restOf=value=>({week:text(value?.week),used:Math.min(2,count(value?.used))});
  d.rules=[1,2,3].includes(raw.rules)?raw.rules:null;
  d.rest=restOf(raw.rest);
  d.lostStreak=count(raw.lostStreak); d.comebacks=count(raw.comebacks);
  d.comebackDay=withDate(raw.comebackDay)?{date:raw.comebackDay.date,streak:count(raw.comebackDay.streak)}:null;
  d.questDay=text(raw.questDay); d.questWeek=text(raw.questWeek);
  d.quests=cleanQuests(raw.quests);
  const undo=withDate(raw.dayUndo);
  d.dayUndo=undo?{date:undo.date,streak:count(undo.streak),lastComplete:text(undo.lastComplete),rest:restOf(undo.rest),questWeek:text(undo.questWeek),coins:count(undo.coins)}:null;
  for(const list of Object.values(d.routines))for(const task of Array.isArray(list)?list:[]){
    if(!task||typeof task!=='object'||!('days' in task))continue;
    const days=cleanDays(task.days);
    if(days)task.days=days;else delete task.days; // planned every day
  }
  const base=raw.cloudBase, isMap=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
  d.cloudBase=isMap(base)&&typeof base.user==='string'&&Array.isArray(base.routines)&&['tasks','rewards','focusPresets','notes'].every(kind=>isMap(base[kind]))?base:null;
  d.runnerBase=isMap(raw.runnerBase)&&typeof raw.runnerBase.user==='string'?raw.runnerBase:null;
  d.coach=cleanCoach(raw.coach);
  d.runner=normalizeRunner(raw.runner);
  grantRankGear(d);
  d.selectedRoutine=d.routines[d.selectedRoutine]?d.selectedRoutine:Object.keys(d.routines)[0]||'Morning';
  return d;
}
export function normalizeCompleted(raw){return raw&&typeof raw==='object'?raw:{};}