import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultAvatar} from '../services/avatar.js';
import {normalizeData} from '../data/defaults.js';
import {actions, gearSections, leaveGear} from '../ui/screens/shopGear.js';
import {setCharacter, savedCharacter} from '../ui/runner/sprites.js';
import {GEAR, SLOTS} from '../services/gear.js';

const button = id => ({dataset:{id,gear:id}});
function player() {
  const s = {data:normalizeData({coins:2000, runner:{owned:['crown','beanie'], worn:{hats:'crown'}}})};
  const ui = {tab:'Shop', shopTab:'Shop', gearSlot:'hats'};
  const api = {store:{get:()=>s,set(){}}, ui, save(){}, toast(){}, render(){}, cloud:{ready:()=>false, expected:()=>false}};
  return {s,ui,api};
}

test('skipping the creator still models gear without setting a permanent avatar', () => {
  const {s,ui} = player();
  setCharacter(s.data.runner.avatar,s.data.runner.worn);
  assert.deepEqual(savedCharacter(), defaultAvatar());
  const custom = {...defaultAvatar(),hair:'spiky'};
  setCharacter(custom);
  assert.equal(savedCharacter().hair,'spiky');
  setCharacter(null);
  assert.deepEqual(savedCharacter(), defaultAvatar());
  for (const {id} of SLOTS) {
    ui.gearSlot=id;
    const shop=gearSections({s,ui},'Shop');
    for(const g of GEAR.filter(item=>item.slot===id)) assert.ok(shop.includes('id="gear-'+g.id+'"'));
  }
  assert.equal(s.data.runner.avatar,null);
});

test('leaving a try-on restores the previous outfit and does not spend coins', () => {
  const {s,ui,api}=player();
  const before=structuredClone(s.data);
  actions.pickGear(button('antennacap'),null,api);
  assert.equal(ui.gearTry,'antennacap');
  leaveGear(ui);
  assert.equal(ui.gearTry,null);
  assert.deepEqual(s.data,before);
});

function pendingOrder(t) {
  const {s,ui,api}=player();
  let resolve;
  const promise=new Promise(done=>{resolve=done;});
  const order={promise,resolve};
  const account={user:{id:'account-A'}};
  api.getAuth=()=>account;
  api.cloud={ready:()=>true,run:()=>order.promise};
  const original=globalThis.document;
  globalThis.document={getElementById:()=>null};
  t.after(()=>{if(original===undefined)delete globalThis.document;else globalThis.document=original;});
  actions.pickGear(button('antennacap'),null,api);
  const paid=actions.buyGear(button('antennacap'),null,api);
  return {s,ui,api,order,paid};
}

test('finishing a slow purchase keeps a newer outfit choice and grants ownership once',async t=>{
  const {s,api,order,paid}=pendingOrder(t);
  actions.pickGear(button('beanie'),null,api);
  order.resolve({cost:500});
  await paid;
  assert.equal(s.data.coins,1500);
  assert.equal(s.data.runner.worn.hats,'beanie');
  assert.equal(s.data.runner.owned.filter(x=>x==='antennacap').length,1);
});

test('a delayed account purchase cannot charge or equip a different local player',async t=>{
  const {s,api,order,paid}=pendingOrder(t);
  api.getAuth=()=>({user:{id:'account-B'}});
  s.data=normalizeData({coins:800});
  const nextPlayer=structuredClone(s.data);
  order.resolve({cost:500});
  await paid;
  assert.deepEqual(s.data,nextPlayer);
});
