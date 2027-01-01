import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from '../core/store.js';
import {allTasks, toggleTask} from '../services/game.js';
import {settleQuests} from '../services/quests.js';
import {actions as edit, creatorData} from '../ui/sheets/creator.js';
import {actions as gear, gearSections} from '../ui/screens/shopGear.js';
import {gearItem} from '../services/gear.js';
import {recordRace, simulateRace} from '../services/runner.js';
import {localDateKey} from '../utils/date.js';
import {render as today} from '../ui/screens/today.js';
import {loadState, saveState} from '../services/storage.js';

test('local player creates a runner, completes the day, races, buys, reloads and swaps gear', async t => {
  const local = new Map();
  const original = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>local.get(key), setItem:(key,value)=>local.set(key,value)
  }});
  t.after(() => {
    if (original) Object.defineProperty(globalThis,'localStorage',original);
    else delete globalThis.localStorage;
  });

  const store = createStore();
  const {data,completed} = store.get();
  data.rules = 3;
  const ui = {sheetData:creatorData(data,true),collapsed:new Set(),filter:''};
  const api = {store,ui,cloud:{ready:()=>false,expected:()=>false},save(){},render(){},toast(){},closeSheet(){}};
  edit.avatarSet({dataset:{key:'face',value:'square'}},null,api);
  edit.avatarSet({dataset:{key:'hair',value:'spiky'}},null,api);
  edit.avatarSave(null,null,api);
  settleQuests(data,completed);
  for (const task of allTasks(data)) toggleTask(data,completed,task.id);
  const key = localDateKey();
  const result = simulateRace(data.runner.build,0);
  recordRace(data.runner,result,key,{build:data.runner.build,form:0,stage:0,look:'rookie',sprints:[]});
  const day = today({s:store.get(),ui});
  assert.match(day,/7 of 7 done today/);
  const item = gearItem('rockhoppers');
  const initial = data.coins;
  assert.ok(initial>=item.price);
  ui.gearSlot=item.slot;
  ui.shopTab='Shop';
  const piece = {dataset:{id:item.id,gear:item.id}};
  gear.pickGear(piece,null,api);
  assert.equal(data.coins,initial);
  assert.equal(data.runner.worn.shoes,null);
  await gear.buyGear(piece,null,api);
  await gear.buyGear(piece,null,api);
  assert.ok(await saveState(data,completed));

  const stored = await loadState();
  const fresh = createStore();
  fresh.replace(stored.data,stored.completed);
  const restored = fresh.get().data;
  assert.equal(restored.coins,initial-item.price);
  assert.equal(restored.runner.worn.shoes,item.id);
  assert.equal(restored.runner.avatar.face,'square');
  assert.equal(restored.runner.avatar.hair,'spiky');
  assert.equal(restored.runner.best.distance,result.distance);
  assert.equal(Object.keys(fresh.get().completed).length,7);
  assert.match(today({s:fresh.get(),ui}),/7 of 7 done today/);
  ui.shopTab='Locker';
  api.store=fresh;
  assert.ok(gearSections({s:fresh.get(),ui},'Locker').includes(item.name));
  gear.pickGear({dataset:{gear:''}},null,api);
  assert.equal(restored.runner.worn.shoes,null);
  gear.pickGear(piece,null,api);
  assert.equal(restored.runner.worn.shoes,item.id);
  assert.equal(restored.coins,initial-item.price);
});
