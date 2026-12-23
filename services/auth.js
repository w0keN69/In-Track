// In Track authentication adapter.
// No Supabase secrets are stored in the repository.
// Configure window.INTRACK_SUPABASE_CONFIG before enabling cloud auth.

const REQUEST_TIMEOUT_MS=12000;
/**
 * fetch() for the Supabase client, with two guards:
 * - A request that never answers would hold up everything behind it, so it is stopped.
 *   The timer runs until the whole answer is in, not only its first part.
 * - While a sign-in can't be renewed (a short connection drop), the library asks for data
 *   as a visitor, and the server then answers "nothing there" instead of an error. The app
 *   never reads data as a visitor, so that counts as "can't be reached".
 */
async function guardedFetch(input,options={}){
  const url=String(input?.url||input), key=window.INTRACK_SUPABASE_CONFIG?.anonKey;
  if(url.includes('/rest/v1/')&&new Headers(options.headers).get('Authorization')==='Bearer '+key)
    throw new TypeError('Failed to fetch: the sign-in is not ready.');
  const stop=new AbortController();
  const timer=setTimeout(()=>stop.abort(new Error('The request timed out.')),REQUEST_TIMEOUT_MS);
  options.signal?.addEventListener('abort',()=>stop.abort(options.signal.reason));
  try{
    const reply=await fetch(input,{...options,signal:stop.signal});
    const body=await reply.arrayBuffer();
    return new Response(body.byteLength?body:null,{status:reply.status,statusText:reply.statusText,headers:reply.headers});
  }finally{clearTimeout(timer);}
}

let clientPromise=null;
let loadTries=0;
export async function getClient(){
  const cfg=window.INTRACK_SUPABASE_CONFIG;
  if(!cfg?.url||!cfg?.anonKey)return null;
  if(!clientPromise){
    // Browsers may remember a failed import, so a retry (after starting offline) uses a slightly different address.
    const url='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm'+(loadTries?'?retry='+loadTries:'');
    loadTries++;
    clientPromise=import(url).then(({createClient})=>createClient(cfg.url,cfg.anonKey,{global:{fetch:guardedFetch}}));
    clientPromise.catch(()=>{clientPromise=null;});
  }
  return clientPromise;
}
export async function getSession(){
  const client=await getClient(); if(!client)return null;
  const {data,error}=await client.auth.getSession(); if(error)throw error; return data.session||null;
}
/** True when this browser holds a saved sign-in, known at once, before the sign-in library has loaded. */
export function hasSavedSession(){
  try{return Object.keys(localStorage).some(key=>/^sb-.+-auth-token$/.test(key));}catch{return false;}
}
/**
 * The address an email link should open: the folder this app is running from. Taken from the
 * page itself, so it stays right when the app moves. Every address used here must also be in
 * Supabase: Authentication > URL Configuration > Redirect URLs.
 */
export function appUrl(page=location.href){return new URL('./',page).href;}
export async function signUp(email,password,displayName=''){
  const client=await getClient(); if(!client)throw new Error('Cloud authentication is not configured yet.');
  return client.auth.signUp({email,password,options:{data:{display_name:displayName},emailRedirectTo:appUrl()}});
}
export async function signIn(email,password){
  const client=await getClient(); if(!client)throw new Error('Cloud authentication is not configured yet.');
  return client.auth.signInWithPassword({email,password});
}
/** Email a link that opens the app to choose a new password. */
export async function sendPasswordReset(email){
  const client=await getClient(); if(!client)throw new Error('Cloud authentication is not configured yet.');
  return client.auth.resetPasswordForEmail(email,{redirectTo:appUrl()});
}
/** Change the password of the signed-in player. */
export async function setPassword(password){
  const client=await getClient(); if(!client)throw new Error('Cloud authentication is not configured yet.');
  return client.auth.updateUser({password});
}
/**
 * What an email link brought along in the address: 'recovery' (choose a new password),
 * 'expired' (the link was used or is too old), or ''. Read it before getClient(): the
 * sign-in library takes these details out of the address.
 */
export function emailLinkKind(hash=location.hash){
  const link=new URLSearchParams(String(hash).replace(/^#/,''));
  if(link.get('error'))return 'expired';
  return link.get('type')==='recovery'&&link.get('access_token')?'recovery':'';
}
export async function signOut(){
  const client=await getClient(); if(!client)throw new Error('Cloud authentication is not configured yet.');
  return client.auth.signOut();
}
export async function onAuthStateChange(callback){
  const client=await getClient(); if(!client)return ()=>{};
  const {data}=client.auth.onAuthStateChange((_event,session)=>callback(session));
  return ()=>data.subscription.unsubscribe();
}
export function isCloudConfigured(){
  const cfg=window.INTRACK_SUPABASE_CONFIG; return !!(cfg?.url&&cfg?.anonKey);
}
