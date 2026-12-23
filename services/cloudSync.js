// Cloud synchronization for In Track.
// Cloud is authoritative for signed-in content and protected player state.
// Local storage remains the offline cache.

import {getClient} from './auth.js';
import {localDateKey} from '../utils/date.js';
import {textHash} from '../utils/hash.js';
import {cleanDays} from './schedule.js';
import {questsFromRows} from './quests.js';
import {isGearRow, loadOwnedGear} from './cloudGear.js';

function requireClient(){
  return getClient().then(client=>{if(!client)throw new Error('Cloud is not configured.');return client;});
}

// PostgREST returns at most 1000 rows per request, so long histories are read page by page.
const PAGE=1000;
async function allRows(makeQuery){
  const rows=[];
  for(let from=0;;from+=PAGE){
    const {data,error}=await makeQuery().range(from,from+PAGE-1);
    if(error)throw error;
    rows.push(...(data||[]));
    if((data||[]).length<PAGE)return rows;
  }
}

const historyRow=h=>({
  date:h.progress_date,done:Number(h.tasks_completed)||0,total:Number(h.tasks_total)||0,streak:Number(h.streak)||0,
  xpEarned:Number(h.xp_earned)||0,coinsEarned:Number(h.coins_earned)||0,
  // Days moved over from a device have no quest flag, so the counts decide there. Very
  // old saves had no counts either, but only ever stored full days.
  full:!!h.daily_quest_completed||Number(h.tasks_completed)>=Number(h.tasks_total)
});

// Which game rules the account's database has (services/schedule.js). Known after the first
// load: 1 before supabase/2026-12-22_rest_days_and_quests.sql has been run, 2 before
// 2026-12-23_better_quests.sql, then 3. Nothing a missing file adds is sent.
let accountRules=1;
const noteRules=player=>{accountRules=Math.min(3,Math.max(1,Number(player?.rules)||1));return accountRules;};
export async function loadAccountRules(){
  const {data,error}=await (await requireClient()).rpc('get_player_state');
  if(error)throw error;
  return noteRules(data);
}

/** Rest days, comeback, quests and the undo record, as the server keeps them (columns: see the SQL file). */
function ruleFields(row,paidDays){
  if(accountRules<2)return {rules:1,lostStreak:0,dayUndo:null};
  const undo=row?.undo, restOf=(week,used)=>({week:week||null,used:Number(used)||0});
  return {
    rules:accountRules,rest:restOf(row?.rest_week,row?.rest_used),
    lostStreak:0, // refreshDailyState() works it out again from the streak
    comebackDay:row?.comeback_date?{date:row.comeback_date,streak:Number(row.comeback_streak)||0}:null,
    comebacks:Number(row?.comebacks)||0,
    questDay:paidDays.includes(localDateKey())?localDateKey():null,questWeek:row?.week_paid||null,
    dayUndo:undo?{
      date:undo.date,streak:Number(undo.streak)||0,lastComplete:undo.last||null,
      rest:restOf(undo.rest_week,undo.rest_used),questWeek:undo.week_paid||null,coins:Number(undo.coins)||0
    }:null
  };
}

/** The numbers the server decides: XP, coins, streak, and whether today's bonus was paid. `days` = daily_progress rows. */
function playerFields(player,streak,history,days){
  const today=localDateKey();
  noteRules(player);
  return {
    ...ruleFields(streak,(days||[]).filter(d=>d.quest_paid).map(d=>d.progress_date)),
    xp:Number(player?.xp)||0,coins:Number(player?.coins)||0,
    ...(accountRules>=3?{quests:questsFromRows(player?.quests||[])}:{}),
    streak:Number(streak?.current_streak)||0,lastComplete:streak?.last_completed_date||null,
    bestStreak:Number(streak?.longest_streak)||0,
    lastDailyBonusDate:history.some(h=>h.date===today&&h.full)?today:null
  };
}

/**
 * Habits, routines, rewards, focus presets and notes in the account, in the flat
 * shape of services/contentSync.js: {routines: [names], tasks, rewards, focusPresets,
 * notes}, every item with its cloudId. Also returns `routineIds` (name -> ids) and
 * `toRestore` (removed routines still in use) and `habitIds`, which translates the cloud's habit ids into this app's, old habits included.
 */
export async function loadCloudContent(session){
  if(!session?.user?.id)throw new Error('Authentication required.');
  const client=await requireClient(), userId=session.user.id;
  const mine=table=>client.from(table).select('*').eq('user_id',userId);
  const [routines,allTasks,rewards,presets,notes]=await Promise.all([
    allRows(()=>mine('routines').order('archived').order('sort_order').order('created_at').order('id')),
    // Archived habits too: their old check-offs still count towards training points.
    allRows(()=>mine('tasks').order('sort_order').order('created_at').order('id')),
    allRows(()=>mine('rewards').eq('active',true).order('created_at').order('id')),
    allRows(()=>mine('focus_presets').order('created_at').order('id')),
    allRows(()=>mine('notes').eq('archived',false).order('pinned',{ascending:false}).order('updated_at',{ascending:false}).order('id'))
  ]);
  const id=row=>String(row.local_id||row.id);
  // A removed routine that still has a habit in it (added on another device at the same moment)
  // counts as present, else that habit would be hidden but still needed for a full day.
  const inUse=new Set(allTasks.filter(t=>!t.archived).map(t=>t.routine_id));
  const shown=routines.filter(r=>!r.archived||inUse.has(r.id));
  const nameOf=new Map(shown.map(r=>[r.id,r.name])), routineIds=new Map();
  for(const r of shown)routineIds.set(r.name,[...(routineIds.get(r.name)||[]),r.id]);
  return {
    routines:[...routineIds.keys()],
    tasks:allTasks.filter(t=>!t.archived&&nameOf.has(t.routine_id)).map(t=>({
      id:id(t),cloudId:t.id,routine:nameOf.get(t.routine_id),name:t.name,priority:t.priority,difficulty:t.difficulty,
      ...(cleanDays(t.days)?{days:cleanDays(t.days)}:{})
    })),
    rewards:rewards.filter(r=>!isGearRow(r.local_id)).map(r=>({id:id(r),cloudId:r.id,name:r.name,cost:r.coin_cost,timeLimit:r.time_limit_minutes??null})),
    focusPresets:presets.map(p=>({id:id(p),cloudId:p.id,name:p.name,work:p.focus_minutes,break:p.break_minutes,rounds:p.rounds})),
    notes:notes.map(n=>({id:id(n),cloudId:n.id,title:n.title,body:n.body,pinned:!!n.pinned,date:(n.created_at||'').slice(0,10)||localDateKey()})),
    routineIds,toRestore:shown.filter(r=>r.archived).map(r=>r.id),habitIds:new Map(allTasks.map(t=>[t.id,id(t)]))
  };
}

/**
 * Everything saved in the account: {data (the numbers the server decides, history,
 * achievements), completed (every check-off ever), content (see above), gear (ids bought in the Shop)}.
 * Used when the app starts, signs in or comes back.
 */
export async function loadCloudState(session){
  if(!session?.user?.id)throw new Error('Authentication required.');
  const client=await requireClient(), userId=session.user.id;
  const [content,{data:player,error:psErr},{data:streak,error:sErr},{data:achievements,error:aErr},dailyHistory,completions,gear]=await Promise.all([
    loadCloudContent(session),
    client.rpc('get_player_state'),
    client.from('streaks').select('*').eq('user_id',userId).maybeSingle(),
    client.from('user_achievements').select('achievement_id').eq('user_id',userId),
    allRows(()=>client.from('daily_progress').select('*').eq('user_id',userId).order('progress_date')),
    allRows(()=>client.from('task_completions').select('task_id,completion_date').eq('user_id',userId).order('completion_date').order('id')),
    // Looks only: a problem here must not hold up the player's progress.
    loadOwnedGear(userId).catch(error=>{console.warn('Bought gear not loaded',error);return [];})
  ]);
  for(const e of [psErr,sErr,aErr])if(e)throw e;

  const history=dailyHistory.map(historyRow), completed={};
  for(const c of completions){
    const id=content.habitIds.get(c.task_id);
    if(id)completed[c.completion_date+'_'+id]=true;
  }
  return {
    data:{history,...playerFields(player,streak,history,dailyHistory),achievementRewards:(achievements||[]).map(a=>a.achievement_id)},
    completed,content,gear
  };
}

/**
 * Only what a check-off can change: the player's numbers, recent history and
 * one day's check-offs (by cloud habit id). Quick, and it never touches habits,
 * notes or rewards, so an edit made meanwhile can't be overwritten.
 */
export async function loadPlayerState(session,day=localDateKey()){
  if(!session?.user?.id)throw new Error('Authentication required.');
  const client=await requireClient(), userId=session.user.id;
  const [{data:player,error:pErr},{data:streak,error:sErr},{data:days,error:dErr},{data:checks,error:cErr}]=await Promise.all([
    client.rpc('get_player_state'),
    client.from('streaks').select('*').eq('user_id',userId).maybeSingle(),
    client.from('daily_progress').select('*').eq('user_id',userId).order('progress_date',{ascending:false}).limit(7),
    client.from('task_completions').select('task_id').eq('user_id',userId).eq('completion_date',day)
  ]);
  for(const e of [pErr,sErr,dErr,cErr])if(e)throw e;
  const history=(days||[]).map(historyRow).reverse();
  return {data:{...playerFields(player,streak,history,days),history},checked:(checks||[]).map(c=>c.task_id)};
}

export async function saveCloudProfile(session,name){
  if(!session?.user?.id)throw new Error('Authentication required.');
  const client=await requireClient();
  const {error}=await client.from('profiles').update({display_name:String(name||'').trim()}).eq('user_id',session.user.id);
  if(error)throw error;
}

// ---------------------------------------------------------------------------
// Sending content
// ---------------------------------------------------------------------------

const XP_REWARD={easy:5,medium:10,hard:20}, COIN_REWARD={easy:2,medium:5,hard:10};

/** For each kind: its table, how an item is written there, and what happens to a removed one. */
const TABLES={
  tasks:{table:'tasks',archive:true,row:(t,routineId,order)=>({
    routine_id:routineId(t.routine),name:t.name,priority:t.priority,difficulty:t.difficulty,
    xp_reward:XP_REWARD[t.difficulty],coin_reward:COIN_REWARD[t.difficulty],sort_order:order,archived:false,
    ...(accountRules>=2?{days:cleanDays(t.days)}:{}) // the column only exists there
  })},
  rewards:{table:'rewards',row:r=>({name:r.name,coin_cost:r.cost,time_limit_minutes:r.timeLimit,active:true})},
  focusPresets:{table:'focus_presets',row:p=>({name:p.name,focus_minutes:p.work,break_minutes:p.break,rounds:p.rounds})},
  notes:{table:'notes',row:n=>({title:n.title,body:n.body,pinned:n.pinned,archived:false})}
};

const run=async query=>{const {data,error}=await query;if(error)throw error;return data;};

/**
 * Make the account match `merged`, given what it holds now (`cloud`). Only items that
 * differ are written. New items get their cloudId filled in. Running it twice does no harm.
 */
export async function pushCloudContent(session,cloud,merged,fingerprint){
  const client=await requireClient(), userId=session.user.id;

  // Routines first: habits point at them. They are matched by name.
  const missing=merged.routines.filter(name=>!cloud.routineIds.has(name));
  const routineIds=new Map([...cloud.routineIds].map(([name,ids])=>[name,ids[0]]));
  if(missing.length){
    const rows=missing.map(name=>({
      user_id:userId,local_id:'routine_'+textHash(name),name,sort_order:merged.routines.indexOf(name),archived:false
    }));
    await run(client.from('routines').upsert(rows,{onConflict:'user_id,local_id'}));
    const names=new Map(rows.map(r=>[r.local_id,r.name]));
    for(const r of await run(client.from('routines').select('id,local_id').eq('user_id',userId).in('local_id',[...names.keys()])))
      routineIds.set(names.get(r.local_id),r.id);
  }

  if(cloud.toRestore.length)await run(client.from('routines').update({archived:false}).eq('user_id',userId).in('id',cloud.toRestore));

  for(const [kind,{table,row,archive}] of Object.entries(TABLES)){
    const there=new Map(cloud[kind].map(x=>[x.id,x]));
    const order=new Map(), position=item=>{ // place within its routine
      const n=order.get(item.routine)||0;order.set(item.routine,n+1);return n;
    };
    const added=[], updates=[];
    for(const item of merged[kind]){
      const values=row(item,name=>routineIds.get(name),position(item)), old=there.get(item.id);
      if(!old)added.push({item,values:{user_id:userId,local_id:item.id,...values}});
      else if(fingerprint(kind,old)!==fingerprint(kind,item)){
        const {sort_order,...changes}=values; // the order in the account stays as it is
        updates.push(run(client.from(table).update(changes).eq('user_id',userId).eq('id',old.cloudId)));
      }
    }
    await Promise.all(updates);
    if(added.length){
      await run(client.from(table).upsert(added.map(x=>x.values),{onConflict:'user_id,local_id'}));
      const ids=new Map((await run(client.from(table).select('id,local_id').eq('user_id',userId).in('local_id',added.map(x=>x.item.id)))).map(r=>[r.local_id,r.id]));
      for(const {item} of added)item.cloudId=ids.get(item.id);
    }
    const kept=new Set(merged[kind].map(x=>x.id)), gone=cloud[kind].filter(x=>!kept.has(x.id)).map(x=>x.cloudId);
    if(gone.length){
      const target=client.from(table);
      await run((archive?target.update({archived:true}):target.delete()).eq('user_id',userId).in('id',gone));
    }
  }

  // Last, once no habit is in them any more.
  const goneRoutines=[...cloud.routineIds].filter(([name])=>!merged.routines.includes(name)).flatMap(([,ids])=>ids);
  if(goneRoutines.length)await run(client.from('routines').update({archived:true}).eq('user_id',userId).in('id',goneRoutines));
}
