import test from 'node:test';
import assert from 'node:assert/strict';
import {loadState, saveState, onDeviceSave} from '../services/storage.js';
import {createStore} from '../core/store.js';
import {STORAGE_KEY} from '../data/defaults.js';

// Two independent device stores. A failed transaction can abort after the put.
function device(t, initial={}) {
  const device={...initial,opens:0,closes:0};
  const originals={localStorage:globalThis.localStorage,indexedDB:globalThis.indexedDB};
  globalThis.localStorage={
    getItem(key){return key===STORAGE_KEY ? device.local : null;},
    setItem(key,value){
      if(device.full) throw new Error('QuotaExceededError');
      assert.equal(key,STORAGE_KEY);
      device.local=value;
    }
  };
  globalThis.indexedDB={open(){
    const req={};
    queueMicrotask(()=>{
      if(device.blocked) return req.onblocked?.();
      if(device.disabled) return req.onerror();
      device.opens++;
      req.result={close(){device.closes++;}, transaction(){
        const tx={objectStore:()=>({
          get(){
            const read={result:structuredClone(device.db)};
            queueMicrotask(()=>{read.onsuccess?.();tx.oncomplete?.();});
            return read;
          },
          put(next){
            queueMicrotask(()=>{
              if(device.abort) return tx.onabort?.();
              device.db=structuredClone(next);
              tx.oncomplete();
            });
          }
        })};
        return tx;
      }};
      req.onsuccess();
    });
    return req;
  }};
  t.after(()=>{for(const [k,v] of Object.entries(originals)) {
    if(v===undefined) delete globalThis[k];
    else globalThis[k]=v;
  }});
  return device;
}

test('a full localStorage cannot roll back newer habits, notes or owned gear after reopening',async t=>{
  const d=device(t,{local:JSON.stringify({data:{coins:1000},completed:{},savedAt:'2026-01-01T00:00:00Z'}),full:true});
  const {data,completed}=createStore().get();
  data.coins=750;
  data.notes=[{id:'n1',text:'Review the run'}];
  data.runner.owned=['reeffins'];
  data.runner.worn.shoes='reeffins';
  completed['2027-01-01_m1']=true;
  await saveState(data,completed);
  const restored=await loadState();
  assert.equal(restored.data.coins,750);
  assert.deepEqual(restored.data.notes,data.notes);
  assert.deepEqual(restored.completed,completed);
  assert.equal(restored.data.runner.worn.shoes,'reeffins');
  assert.equal(d.closes,d.opens);
});

test('an immediate local write survives an IndexedDB outage and beats an older backup',async t=>{
  const d=device(t,{db:{data:{coins:5},savedAt:'2024-02-01T01:00:00Z'},disabled:true});
  const saving=saveState({coins:10},{});
  assert.equal(JSON.parse(d.local).data.coins,10);
  assert.ok(await saving);
  d.disabled=false;
  assert.equal((await loadState()).data.coins,10);
  d.blocked=true;
  assert.equal((await loadState()).data.coins,10);
});

test('bad JSON and structurally invalid local entries fall back to the saved database copy',async t=>{
  const d=device(t,{db:{data:{coins:2},completed:{}}});
  for(const bad of ['{','null','{}','[]','{"data":[]}','{"data":"broken"}']){
    d.local=bad;
    assert.deepEqual(await loadState(),d.db);
  }
});

test('neither store can accept a write, so saving reports failure and can recover',async t=>{
  const status=[];
  onDeviceSave(ok => status.push(ok));
  t.after(()=>onDeviceSave(()=>{}));
  const d=device(t,{disabled:true,full:true});
  assert.equal(await saveState({coins:40},{}),null);
  d.disabled=false;
  d.abort=true;
  assert.equal(await saveState({coins:40},{}),null);
  d.abort=false;
  assert.ok(await saveState({coins:40},{}));
  assert.equal((await loadState()).data.coins,40);
  assert.deepEqual(status,[false,false,true]);
  assert.equal(d.closes,d.opens);
});
