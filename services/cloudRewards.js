import {getClient} from './auth.js';

async function rpc(name,args){
  const client=await getClient(); if(!client)throw new Error('Cloud is not configured.');
  const {data,error}=await client.rpc(name,args); if(error)throw error; return data;
}
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** A reward added on this device only knows its local id until the next cloud load: look its cloud id up. */
async function cloudRewardId(id){
  if(UUID.test(String(id)))return id;
  const client=await getClient(); if(!client)throw new Error('Cloud is not configured.');
  const {data,error}=await client.from('rewards').select('id').eq('local_id',String(id)).eq('active',true).maybeSingle();
  if(error)throw error;
  if(!data?.id)throw new Error('This reward is still syncing. Try again in a moment.');
  return data.id;
}

export async function redeemCloudReward(rewardId){return rpc('redeem_reward',{p_reward_id:await cloudRewardId(rewardId)});}
export function completeCloudFocus(presetId,minutes,round=1){return rpc('complete_focus_session',{p_preset_id:presetId||null,p_minutes:minutes,p_round:round});}
/** Id of the account's newest focus session ('none' without any). */
export async function latestFocusSession(){
  const client=await getClient(); if(!client)throw new Error('Cloud is not configured.');
  const {data,error}=await client.from('focus_sessions').select('id').order('completed_at',{ascending:false}).limit(1).maybeSingle();
  if(error)throw error;
  return data?.id||'none';
}
export function unlockCloudAchievement(id){return rpc('unlock_achievement',{p_achievement_id:id});}
