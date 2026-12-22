import test from 'node:test';
import assert from 'node:assert/strict';
import {esc,isoWeek,isoWeekYear,formatRemaining} from '../ui/helpers.js';
import {playerModel,todayModel,questModel,weekBars,achievementModel} from '../ui/viewModel.js';
import {defaultData,clone} from '../data/defaults.js';
import {taskKey} from '../services/game.js';
import {localDateKey} from '../utils/date.js';

const task=(id,extra={})=>({id,name:'T '+id,priority:'low',difficulty:'easy',...extra});
const sample=()=>({...clone(defaultData),routines:{Morning:[task('a'),task('b')],'Work / Study':[task('c')]}});

test('esc escapes HTML-ish and quoted text',()=>{
  assert.equal(esc('<b>"x"</b>'),'&lt;b&gt;&quot;x&quot;&lt;/b&gt;');
  assert.equal(esc(`Mom's & "list"`),'Mom&#039;s &amp; &quot;list&quot;');
});

test('isoWeek',()=>{assert.equal(isoWeek(new Date('2026-12-15T12:00')),51);});
test('isoWeekYear',()=>{
  assert.equal(isoWeekYear(new Date('2027-01-01T12:00')),2026);
  assert.equal(isoWeekYear(new Date('2026-12-15T12:00')),2026);
  assert.equal(isoWeekYear(new Date('2025-12-29T12:00')),2026);
});

test('formatRemaining',()=>{
  assert.equal(formatRemaining(65000),'01:05');
  assert.equal(formatRemaining(3725000),'01:02:05');
  assert.equal(formatRemaining(-5),'00:00');
});

test('playerModel',()=>{
  const p=playerModel({xp:150,streak:4,coins:9});
  assert.equal(p.level,2);assert.equal(p.xpInLevel,50);assert.equal(p.xpNeeded,150);
  assert.equal(p.pct,33);assert.equal(p.streak,4);assert.equal(p.coins,9);
});

test('todayModel counts, chips and filter',()=>{
  const d=sample(),done={'2026-12-15_a':true},k='2026-12-15';
  const m=todayModel(d,done,'All',k);
  assert.equal(m.total,3);assert.equal(m.done,1);assert.equal(m.allDone,false);
  assert.deepEqual(m.chips[0],{name:'All',value:'',count:3,active:true});
  assert.equal(m.chips.find(c=>c.name==='Work / Study').count,1);
  assert.equal(m.groups.length,2);
  assert.equal(m.groups[0].done,1);assert.equal(m.groups[0].tasks[0].done,true);
  const f=todayModel(d,done,'Work / Study',k);
  assert.equal(f.groups.length,1);assert.equal(f.groups[0].name,'Work / Study');
  assert.equal(f.chips.find(c=>c.name==='Work / Study').active,true);
  const bad=todayModel(d,done,'Nope',k);
  assert.equal(bad.groups.length,2);assert.equal(bad.chips[0].active,true);
});

test('todayModel bonusClaimed and allDone',()=>{
  const d=sample();d.lastDailyBonusDate='2026-12-15';
  const all={'2026-12-15_a':true,'2026-12-15_b':true,'2026-12-15_c':true};
  const m=todayModel(d,all,'All','2026-12-15');
  assert.equal(m.allDone,true);assert.equal(m.bonusClaimed,true);
  assert.equal(todayModel(d,all,'All','2026-12-16').bonusClaimed,false);
});

test('unknown difficulty falls back to easy values',()=>{
  const d={...sample(),routines:{Morning:[task('a',{difficulty:'weird'}),task('b',{difficulty:undefined}),task('c',{difficulty:'toString'})]}};
  const [a,b,c]=todayModel(d,{}).groups[0].tasks;
  assert.equal(a.xp,5);assert.equal(a.coins,2);
  assert.equal(b.xp,5);assert.equal(b.coins,2);
  assert.equal(c.xp,5);assert.equal(c.difficulty,'easy');
  assert.equal(a.difficulty,'easy');
});

test('weekBars',()=>{
  const bars=weekBars([{date:'2026-12-15',xpEarned:30},{date:'2026-12-01',xpEarned:99}],new Date('2026-12-15T12:00'));
  assert.equal(bars.length,7);
  assert.equal(bars[0].key,'2026-12-14');
  assert.equal(bars[1].xp,30);assert.equal(bars[1].isToday,true);
  assert.equal(bars.reduce((s,b)=>s+b.xp,0),30);
  assert.equal(bars.map(b=>b.label).join(''),'MTWTFSS');
  assert.equal(bars.filter(b=>b.isToday).length,1);
});

test('weekBars on Sunday still starts Monday',()=>{
  const bars=weekBars([],new Date('2026-12-20T12:00'));
  assert.equal(bars[0].key,'2026-12-14');assert.equal(bars[6].isToday,true);
});

test('questModel',()=>{
  const d={...sample(),routines:{M:[task('a'),task('b'),task('c'),task('d'),task('e')]}};
  const completed={};
  for(const id of 'abcde')completed[taskKey(id)]=true;
  d.history=[{date:localDateKey(),done:5,total:5}];
  const q=questModel(d,completed);
  assert.deepEqual(q.daily,{done:3,target:3,finished:true,pct:100,coins:5,paid:false});
  assert.deepEqual(q.weekly,{done:1,target:5,finished:false,pct:20,coins:40,paid:false});
  assert.equal(typeof q.week,'number');
  // An account whose database can't pay quests yet shows the progress, not the coins.
  assert.equal(questModel({...d,rules:1},completed).daily.coins,0);
});

test('habits planned for other days wait below and do not count',()=>{
  const d={...sample(),routines:{Morning:[task('a',{days:[2]}),task('b',{days:[1,3]})],Gym:[task('c',{days:[6]})]}},k='2026-12-15'; // a Tuesday
  const m=todayModel(d,{},'',k);
  assert.equal(m.total,1);assert.equal(m.habits,3);
  assert.deepEqual(m.groups.map(g=>g.name),['Morning']);
  assert.deepEqual(m.later.map(t=>t.id),['b','c']);
  assert.equal(m.later[0].days,'Mon, Wed');
  // Done anyway: it shows with the others, but the day still counts one habit.
  const extra=todayModel(d,{[k+'_b']:true},'',k);
  assert.deepEqual(extra.groups[0].tasks.map(t=>t.id),['a','b']);
  assert.equal(extra.total,1);assert.equal(extra.done,0);
  assert.equal(todayModel({...d,rules:1},{},'',k).total,3,'with the old rules every habit counts every day');
});

test('achievementModel',()=>{
  const m=achievementModel({...clone(defaultData),xp:120,achievementRewards:['first-quest']});
  const by=Object.fromEntries(m.map(a=>[a.id,a]));
  assert.equal(by['first-quest'].claimed,true);
  assert.equal(by['100-xp'].unlocked,true);assert.equal(by['100-xp'].claimed,false);
  assert.equal(by['500-xp'].unlocked,false);
  assert.equal(by['500-xp'].name,'500 XP');
});

test('normalizeTheme keeps known themes and falls back to ember',async()=>{
  const {normalizeTheme,THEMES,DEFAULT_THEME}=await import('../ui/theme.js');
  assert.equal(DEFAULT_THEME,'ember');
  assert.deepEqual(THEMES.map(t=>t.id),['ember','crimson','glow','blaze','noir']);
  assert.equal(normalizeTheme('noir'),'noir');
  assert.equal(normalizeTheme('light'),'ember');
  assert.equal(normalizeTheme(null),'ember');
});
