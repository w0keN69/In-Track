// Cloud gameplay adapter.
// Resolve stable local task IDs to Supabase UUIDs before trusted RPC calls.
import {getClient} from './auth.js';

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function completeCloudTask(taskId,date){
  const client=await getClient();
  if(!client)throw new Error('Cloud is not configured.');
  let cloudTaskId=String(taskId||'');
  if(!UUID.test(cloudTaskId)){
    const {data,error}=await client.from('tasks').select('id').eq('local_id',cloudTaskId).eq('archived',false).maybeSingle();
    if(error)throw error;
    if(!data?.id)throw new Error('This task is not linked to a cloud task yet. Your local task was not changed. Finish cloud migration before completing tasks in cloud mode.');
    cloudTaskId=data.id;
  }
  const {data,error}=await client.rpc('complete_task',{p_task_id:cloudTaskId,p_completion_date:date});
  if(error)throw error;
  // The cloud id is returned too, so the caller can skip the lookup next time.
  return {...data,task_id:cloudTaskId};
}

async function call(name,args){
  const client=await getClient();
  if(!client)throw new Error('Cloud is not configured.');
  const {data,error}=await client.rpc(name,args);
  if(error)throw error;
  return data;
}

/** Tell the account which quests were picked for a day. It keeps the first list per day, and pays what is already reached. */
export function sendQuests({date,list,bonusPaid=false,weekPaid=false}){
  return call('sync_quests',{p_date:date,p_list:list,p_bonus_paid:bonusPaid,p_week_paid:weekPaid});
}
/** Start a 30-times quest for a habit, or stop the one that runs (without a habit). */
export function sendHabitQuest(cloudTaskId,date){return call('set_habit_quest',{p_task_id:cloudTaskId,p_date:date});}

export async function getCloudPlayerState(){
  const client=await getClient();
  if(!client)throw new Error('Cloud is not configured.');
  const {data,error}=await client.rpc('get_player_state');
  if(error)throw error;
  return data;
}
