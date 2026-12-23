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

/** The account's newest redemption in the shape redeem_reward returns, or null. */
async function latestRedemption(){
  const client=await getClient(); if(!client)throw new Error('Cloud is not configured.');
  const {data:r,error}=await client.from('reward_redemptions').select('*').order('redeemed_at',{ascending:false}).limit(1).maybeSingle();
  if(error)throw error;
  return r&&{id:r.id,rewardId:r.reward_id,name:r.reward_name,cost:r.coin_cost,time_limit:r.time_limit_minutes,redeemed_at:r.redeemed_at,expires_at:r.expires_at};
}

/**
 * Redeem a reward. The server may have charged it although its answer never arrived. So when a
 * try failed, the next tap on the same reward first looks whether a redemption was added since,
 * and hands that one over instead of paying again.
 */
let unanswered=null; // {rewardId, before} of a try without an answer
export async function redeemCloudReward(rewardId){
  const id=await cloudRewardId(rewardId), newest=await latestRedemption();
  if(unanswered?.rewardId===id&&newest&&newest.id!==unanswered.before&&newest.rewardId===id){unanswered=null;return newest;}
  unanswered={rewardId:id,before:newest?.id};
  try{
    const result=await rpc('redeem_reward',{p_reward_id:id});
    unanswered=null;
    return result;
  }catch(error){
    if(/not enough coins|not found/i.test(String(error?.message)))unanswered=null; // a clear no
    throw error;
  }
}
/** Id of the account's newest redemption ('none' without any), and paying for one reward without the guard above. */
export async function latestRedemptionId(){return (await latestRedemption())?.id||'none';}
export async function payCloudReward(rewardId){return rpc('redeem_reward',{p_reward_id:await cloudRewardId(rewardId)});}
/** `date` is the player's own day, for the focus quest; only a database with the new quests knows it (rules 3). */
export function completeCloudFocus(presetId,minutes,round=1,date=null){
  return rpc('complete_focus_session',{p_preset_id:presetId||null,p_minutes:minutes,p_round:round,...(date?{p_date:date}:{})});
}
/** Id of the account's newest focus session ('none' without any). */
export async function latestFocusSession(){
  const client=await getClient(); if(!client)throw new Error('Cloud is not configured.');
  const {data,error}=await client.from('focus_sessions').select('id').order('completed_at',{ascending:false}).limit(1).maybeSingle();
  if(error)throw error;
  return data?.id||'none';
}
export function unlockCloudAchievement(id){return rpc('unlock_achievement',{p_achievement_id:id});}
