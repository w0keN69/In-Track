// Cloud synchronization for In Track.
// Cloud is authoritative for signed-in content and protected player state.
// Local storage remains the offline cache.

import {getClient} from './auth.js';
import {localDateKey} from '../utils/date.js';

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
  // Days moved over from a device have no quest flag, so the counts decide there.
  full:!!h.daily_quest_completed||(Number(h.tasks_total)>0&&Number(h.tasks_completed)>=Number(h.tasks_total))
});

/** The numbers the server decides: XP, coins, streak, and whether today's bonus was paid. */
function playerFields(player,streak,history){
  const today=localDateKey();
  return {
    xp:Number(player?.xp)||0,coins:Number(player?.coins)||0,
    streak:Number(streak?.current_streak)||0,lastComplete:streak?.last_completed_date||null,
    bestStreak:Number(streak?.longest_streak)||0,
    lastDailyBonusDate:history.some(h=>h.date===today&&h.full)?today:null
  };
}

/**
 * Everything saved in the account: content, player numbers, the whole history
 * and every check-off ever. Used when the app starts or signs in.
 */
export async function loadCloudState(session){
  if(!session?.user?.id)throw new Error('Authentication required.');
  const client=await requireClient(), userId=session.user.id;

  const [{data:routineRecords,error:rErr},{data:allTaskRows,error:tErr},{data:rewards,error:rwErr},{data:presets,error:pErr},{data:notes,error:nErr},{data:player,error:psErr},{data:streak,error:sErr},{data:achievements,error:aErr},dailyHistory,completions]=await Promise.all([
    client.from('routines').select('*').eq('user_id',userId).eq('archived',false).order('sort_order'),
    // Archived habits too: their old check-offs still count towards training points.
    client.from('tasks').select('*').eq('user_id',userId).order('sort_order'),
    client.from('rewards').select('*').eq('user_id',userId).eq('active',true).order('created_at'),
    client.from('focus_presets').select('*').eq('user_id',userId).order('created_at'),
    client.from('notes').select('*').eq('user_id',userId).eq('archived',false).order('pinned',{ascending:false}).order('updated_at',{ascending:false}),
    client.rpc('get_player_state'),
    client.from('streaks').select('*').eq('user_id',userId).maybeSingle(),
    client.from('user_achievements').select('achievement_id').eq('user_id',userId),
    allRows(()=>client.from('daily_progress').select('*').eq('user_id',userId).order('progress_date')),
    allRows(()=>client.from('task_completions').select('task_id,completion_date').eq('user_id',userId).order('completion_date').order('id'))
  ]);
  for(const e of [rErr,tErr,rwErr,pErr,nErr,psErr,sErr,aErr])if(e)throw e;

  const tasks=(allTaskRows||[]).filter(t=>!t.archived);
  const routines={};
  for(const r of routinesRows(routineRecords))routines[r.name]=[];
  for(const t of tasks){
    const routine=(routinesRows(routineRecords).find(r=>r.id===t.routine_id));
    if(routine){
      if(!routines[routine.name])routines[routine.name]=[];
      routines[routine.name].push({
        id:t.local_id||t.id,cloudId:t.id,name:t.name,priority:t.priority,difficulty:t.difficulty
      });
    }
  }

  const history=dailyHistory.map(historyRow);
  const d={
    routines,
    rewards:(rewards||[]).map(r=>({id:r.local_id||r.id,cloudId:r.id,name:r.name,cost:r.coin_cost,timeLimit:r.time_limit_minutes})),
    focusPresets:(presets||[]).map(p=>({id:p.local_id||p.id,cloudId:p.id,name:p.name,work:p.focus_minutes,break:p.break_minutes,rounds:p.rounds})),
    notes:(notes||[]).map(n=>({id:n.local_id||n.id,title:n.title,body:n.body,pinned:n.pinned,date:(n.created_at||'').slice(0,10)||localDateKey()})),
    history,
    ...playerFields(player,streak,history),
    achievementRewards:(achievements||[]).map(a=>a.achievement_id)
  };

  // The screens use local habit ids, so translate the cloud's ids through the task rows.
  const localId=new Map((allTaskRows||[]).map(t=>[t.id,t.local_id||t.id]));
  const completed={};
  for(const c of completions){
    const id=localId.get(c.task_id);
    if(id)completed[c.completion_date+'_'+id]=true;
  }
  rememberIds({
    routines:routinesRows(routineRecords),tasks,rewards:rewards||[],focus_presets:presets||[],notes:notes||[]
  });
  return {data:d,completed};
}

/**
 * Only what a check-off can change: the player's numbers, recent history and
 * today's check-offs (by cloud habit id). Quick, and it never touches habits,
 * notes or rewards, so an edit made meanwhile can't be overwritten.
 */
export async function loadPlayerState(session){
  if(!session?.user?.id)throw new Error('Authentication required.');
  const client=await requireClient(), userId=session.user.id, today=localDateKey();
  const [{data:player,error:pErr},{data:streak,error:sErr},{data:days,error:dErr},{data:checks,error:cErr}]=await Promise.all([
    client.rpc('get_player_state'),
    client.from('streaks').select('*').eq('user_id',userId).maybeSingle(),
    client.from('daily_progress').select('*').eq('user_id',userId).order('progress_date',{ascending:false}).limit(7),
    client.from('task_completions').select('task_id').eq('user_id',userId).eq('completion_date',today)
  ]);
  for(const e of [pErr,sErr,dErr,cErr])if(e)throw e;
  const history=(days||[]).map(historyRow).reverse();
  return {data:{...playerFields(player,streak,history),history},checkedToday:(checks||[]).map(c=>c.task_id)};
}

function routinesRows(rows){return Array.isArray(rows)?rows:[];}

export async function saveCloudProfile(session,name){
  if(!session?.user?.id)throw new Error('Authentication required.');
  const client=await requireClient();
  const {error}=await client.from('profiles').update({display_name:String(name||'').trim()}).eq('user_id',session.user.id);
  if(error)throw error;
}

export async function saveCloudNote(session,note){
  if(!session?.user?.id)throw new Error('Authentication required.');
  const client=await requireClient();
  const payload={user_id:session.user.id,local_id:String(note.id),title:String(note.title||''),body:String(note.body||''),pinned:!!note.pinned,archived:false};
  const {error}=await client.from('notes').upsert(payload,{onConflict:'user_id,local_id'});
  if(error)throw error;
}

export async function deleteCloudNote(session,localId){
  if(!session?.user?.id)throw new Error('Authentication required.');
  const client=await requireClient();
  const {error}=await client.from('notes').delete().eq('user_id',session.user.id).eq('local_id',localId);
  if(error)throw error;
}


/**
 * Ids this device has seen in the cloud since the app started, per table.
 * "Not on this device" only means "deleted here" for ids in this list. Anything
 * else was added on another device, or this device never loaded it, so it stays.
 */
const known={routines:new Set(),tasks:new Set(),rewards:new Set(),focus_presets:new Set(),notes:new Set()};
function rememberIds(rowsByTable){
  for(const [table,rows] of Object.entries(rowsByTable))for(const r of rows)if(r.local_id)known[table].add(r.local_id);
}
const deletedHere=(table,rows,wanted)=>(rows||[]).filter(r=>r.local_id&&!wanted.has(r.local_id)&&known[table].has(r.local_id)).map(r=>r.id);

export async function syncLocalContent(session,localData){
  if(!session?.user?.id)throw new Error('Authentication required.');
  const client=await requireClient(), userId=session.user.id;
  const routines=Object.entries(localData.routines||{});
  const routineRows=routines.map(([name],index)=>({
    user_id:userId,local_id:'routine_'+index+'_'+String(name).trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,48),
    name:String(name).trim(),sort_order:index,archived:false
  }));

  const {data:oldRoutines,error:oldRoutineError}=await client.from('routines').select('id,local_id').eq('user_id',userId);
  if(oldRoutineError)throw oldRoutineError;
  const wantedRoutineIds=new Set(routineRows.map(r=>r.local_id));
  const staleRoutines=deletedHere('routines',oldRoutines,wantedRoutineIds);
  if(staleRoutines.length){
    const {error}=await client.from('routines').update({archived:true}).eq('user_id',userId).in('id',staleRoutines);
    if(error)throw error;
  }
  if(routineRows.length){
    const {error}=await client.from('routines').upsert(routineRows,{onConflict:'user_id,local_id'});
    if(error)throw error;
  }

  const {data:cloudRoutines,error:crError}=await client.from('routines').select('id,local_id').eq('user_id',userId);
  if(crError)throw crError;
  const routineMap=new Map((cloudRoutines||[]).map(r=>[r.local_id,r.id]));
  const taskRows=[];
  routines.forEach(([name,tasks],ri)=>{
    const rid=routineMap.get(routineRows[ri].local_id);
    (tasks||[]).forEach((t,i)=>taskRows.push({
      user_id:userId,local_id:String(t.id),routine_id:rid,name:String(t.name||'').trim(),
      priority:t.priority||'medium',difficulty:t.difficulty||'easy',
      xp_reward:t.difficulty==='hard'?20:t.difficulty==='medium'?10:5,
      coin_reward:t.difficulty==='hard'?10:t.difficulty==='medium'?5:2,
      sort_order:i,archived:false
    }));
  });

  const {data:oldTasks,error:oldTaskError}=await client.from('tasks').select('id,local_id').eq('user_id',userId);
  if(oldTaskError)throw oldTaskError;
  const wantedTaskIds=new Set(taskRows.map(t=>t.local_id));
  const staleTasks=deletedHere('tasks',oldTasks,wantedTaskIds);
  if(staleTasks.length){
    const {error}=await client.from('tasks').update({archived:true}).eq('user_id',userId).in('id',staleTasks);
    if(error)throw error;
  }
  if(taskRows.length){
    const {error}=await client.from('tasks').upsert(taskRows,{onConflict:'user_id,local_id'});
    if(error)throw error;
  }

  const collections=[
    ['rewards',(localData.rewards||[]).map((r,i)=>({user_id:userId,local_id:String(r.id||'r_'+i),name:String(r.name||'').trim(),coin_cost:Number(r.cost)||1,time_limit_minutes:Number(r.timeLimit)||null,active:true}))],
    ['focus_presets',(localData.focusPresets||[]).map((p,i)=>({user_id:userId,local_id:String(p.id||'fp_'+i),name:String(p.name||'').trim(),focus_minutes:Number(p.work)||1,break_minutes:Number(p.break)||0,rounds:Number(p.rounds)||1}))],
    ['notes',(localData.notes||[]).map((n,i)=>({user_id:userId,local_id:String(n.id||'n_'+i),title:String(n.title||'').slice(0,120),body:String(n.body||''),pinned:!!n.pinned,archived:false}))]
  ];
  for(const [table,rows] of collections){
    const {data:old,error:oldError}=await client.from(table).select('id,local_id').eq('user_id',userId);
    if(oldError)throw oldError;
    const wanted=new Set(rows.map(x=>x.local_id));
    const stale=deletedHere(table,old,wanted);
    if(stale.length){const {error}=await client.from(table).delete().eq('user_id',userId).in('id',stale);if(error)throw error;}
    if(rows.length){const {error}=await client.from(table).upsert(rows,{onConflict:'user_id,local_id'});if(error)throw error;}
    rememberIds({[table]:rows});
  }
  rememberIds({routines:routineRows,tasks:taskRows});
  return {synced:true,routines:routineRows.length,tasks:taskRows.length};
}


export async function isCloudReachable(session){
  if(!session?.user?.id)return false;
  try{
    const client=await requireClient();
    const {error}=await client.from('profiles').select('user_id').eq('user_id',session.user.id).maybeSingle();
    return !error;
  }catch{return false;}
}

export async function reconcileCloudContent(session,localData){
  // Content uses local_id as the stable identity. Local changes are pushed
  // only when the caller has a confirmed authenticated connection.
  return syncLocalContent(session,localData);
}
