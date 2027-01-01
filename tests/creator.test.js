import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inflateSync} from 'node:zlib';
import {
  defaultAvatar, normalizeAvatar, HAIR_STYLES, FACE_SHAPES, EYES, BROWS, NOSES, MOUTHS,
  FACIAL_HAIR, HEADWEAR, GLASSES, faceDots
} from '../services/avatar.js';
import {normalizeRunner, BODY_STAGES} from '../services/runner.js';
import {mergeRunner} from '../services/runnerSync.js';
import {actions, creatorData, creatorPreview} from '../ui/sheets/creator.js';
import {SIZE, portraitPixels} from '../ui/runner/portrait.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url));
const hero = defaultAvatar();

test('each front-view choice paints a distinct portrait, including on soft faces', () => {
  for (const [key, values] of Object.entries({
    face: FACE_SHAPES, hair: HAIR_STYLES, eyes: EYES, brows: BROWS, nose: NOSES, mouth: MOUTHS,
    headwear: HEADWEAR, glasses: GLASSES, facialHair: FACIAL_HAIR
  })) {
    for (const stage of [0,4]) {
      const images = new Set(values.map(({id}) => {
        const rgba = portraitPixels({...hero, [key]: id}, stage);
        assert.equal(rgba.length, SIZE*SIZE*4);
        return Buffer.from(rgba).toString('base64');
      }));
      assert.equal(images.size, values.length, key);
    }
  }
  assert.deepEqual(portraitPixels(null), portraitPixels(hero));
});

test('face shape changes the silhouette with every cut, across all body stages', () => {
  for (const {id:hair} of HAIR_STYLES) for (const stage of BODY_STAGES.keys()) {
    const shapes = new Set(FACE_SHAPES.map(({id:face}) =>
      Buffer.from(portraitPixels({...hero,hair,face},stage)).toString('base64')));
    assert.equal(shapes.size, FACE_SHAPES.length, hair);
  }
});

test('the new eyes, brows, noses and mouths also change the running profile', () => {
  for (const {id:face} of FACE_SHAPES) {
    for (const [key, values] of Object.entries({eyes:EYES,brows:BROWS,nose:NOSES,mouth:MOUTHS})) {
      for (const open of [false,true]) {
        const pixels = new Set(values.map(({id}) =>
          JSON.stringify(faceDots({...hero,face,[key]:id}, 50,19,open))));
        assert.equal(pixels.size,values.length,face+' '+key);
      }
    }
  }
});

// tools/heads.mjs writes one IDAT chunk with unfiltered 8-bit RGBA scanlines.
// Check the actual profile data so a stale PNG cannot silently ship with new IDs.
function layer(name) {
  const meta = JSON.parse(read('public/runner/parts/parts.json'));
  const {w,h,rows,x,y} = meta.layers[name];
  const png = read('public/runner/parts/'+name+'.png');
  const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
  assert.equal(width,w*6);
  assert.equal(height,h*Object.keys(rows).length);
  const raw = inflateSync(png.subarray(41,41+png.readUInt32BE(33)));
  const stride = 1+4*width;
  assert.equal(raw.length,stride*height);
  return (id,k) => {
    const [fx,fy] = meta.anchors[k];
    const points = [];
    assert.ok(Object.hasOwn(rows,id),id);
    for (let j=0;j<h;j++) {
      const offset = stride*(rows[id]*h+j);
      assert.equal(raw[offset],0);
      for (let i=0;i<w;i++) {
        const p = offset+1+(k*w+i)*4;
        if (raw[p+3]) points.push([i+x-fx,j+y-fy,raw[p+1]]);
      }
    }
    assert.ok(points.length,id);
    return points;
  };
}

test('all six frames contain the chosen head and hair, with moving ends and stable roots', () => {
  const hair = layer('hair'), head = layer('head');
  for (let k=0;k<6;k++) {
    assert.equal(new Set(HAIR_STYLES.map(({id}) => JSON.stringify(hair(id,k)))).size,HAIR_STYLES.length);
    for (const soft of [0,1]) {
      const masks = FACE_SHAPES.map(({id}) => head(id+'-soft'+soft,k).map(([x,y]) => [x,y]));
      assert.equal(new Set(masks.map(mask => JSON.stringify(mask))).size,5);
    }
    for (const style of ['buzz','middle','waves','fringe']) assert.deepEqual(hair(style,k),hair(style,0));
  }
  for (const style of ['locs','braids','long','lowtail','puffs','mullet']) {
    assert.notDeepEqual(hair(style,1),hair(style,4));
    assert.deepEqual(hair(style,1).filter(([x]) => x>=0),hair(style,4).filter(([x]) => x>=0));
  }
});

test('old hair IDs, colour choices and new features round-trip in runner sync', () => {
  for (const hair of ['short','lowtail','buzz','swept','spiky','mohawk','afro','bun','puffs','bob','long','locs','bald',
    'middle','fringe','waves','braids','coils','mullet']) {
    const avatar = {...hero,hair,face:'square',brows:'arch',eyes:'almond',mouth:'smirk',nose:'broad',hairColor:'#B033D1'};
    assert.deepEqual(normalizeAvatar(avatar),avatar);
    const upload = mergeRunner(null,{avatar},null);
    const download = mergeRunner(null,{},upload.saved);
    assert.deepEqual(download.runner.avatar,avatar);
  }
});

test('preview and Undo stay local, Save changes only the character', () => {
  const avatar = {...hero,headwear:'cap',glasses:'shades'};
  const data = {coins:80,xp:300,runner:normalizeRunner({avatar,owned:['crown'],worn:{hats:'crown'}})};
  const before = structuredClone(data);
  let saves = 0;
  const sd = creatorData(data);
  const api = {ui:{sheetData:sd},store:{get:()=>({data})},render(){},save(){saves++;},toast(){},closeSheet(){}};
  const act = (id,dataset={},value) => actions[id]({dataset,value},null,api);
  act('avatarSet',{key:'hair',value:'waves'});
  act('avatarSet',{key:'face',value:'sharp'});
  const edited = {...avatar,hair:'waves',face:'sharp'};
  act('creatorView'); act('creatorHide'); act('creatorStage',{},'4');
  assert.equal(sd.stage,4);
  act('creatorStage',{},'6');
  assert.equal(sd.stage,4);
  act('avatarReset'); assert.deepEqual(sd.draft,hero);
  act('avatarUndo'); assert.deepEqual(sd.draft,edited);
  act('avatarRandom'); act('avatarUndo'); assert.deepEqual(sd.draft,edited);
  assert.deepEqual(data,before);
  assert.equal(saves,0);
  assert.deepEqual(creatorData(data).draft,avatar);
  act('avatarSave');
  assert.equal(saves,1);
  before.runner.avatar=edited;
  assert.deepEqual(data,before);
});

test('Face hides extras on every visit and keeps them equipped through edits and Save', t => {
  const previous = globalThis.document;
  globalThis.document = {querySelector: () => null};
  t.after(() => {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  });
  const avatar = {...hero,headwear:'cap',glasses:'shades'};
  const data = {runner:normalizeRunner({avatar,owned:['crown'],worn:{hats:'crown'}})};
  const sd = creatorData(data);
  const api = {ui:{sheetData:sd},store:{get:()=>({data})},render(){},save(){},toast(){},closeSheet(){}};
  const act = (id,dataset={}) => actions[id]({dataset},null,api);
  const view = () => creatorPreview(sd.draft,sd);
  const bare = {...avatar,headwear:'none',glasses:'none'};
  assert.deepEqual(view(),bare);
  act('creatorView');
  assert.deepEqual(view(),bare);
  act('creatorView');
  act('creatorHide');
  assert.deepEqual(view(),avatar);
  for (const tab of ['hair','kit','extras']) {
    act('creatorTab',{tab});
    assert.deepEqual(view(),avatar);
    act('creatorTab',{tab:'face'});
    assert.deepEqual(view(),bare);
  }
  act('creatorPart',{part:'eyes'});
  act('avatarSet',{key:'eyes',value:'almond'});
  assert.deepEqual(view(),{...bare,eyes:'almond'});
  assert.deepEqual(data.runner.avatar,avatar);
  act('avatarSave');
  assert.deepEqual(data.runner.avatar,{...avatar,eyes:'almond'});
  assert.equal(data.runner.worn.hats,'crown');
});

test('the offline installer includes both views and the versioned entry points agree', () => {
  const sw = read('sw.js').toString(), html = read('index.html').toString();
  const version = sw.match(/const CACHE = 'in-track-v(\d+)'/)[1];
  for (const entry of ['intro','app']) assert.ok(html.includes('ui/'+entry+'.js?v='+version+'"'));
  for (const path of ['ui/runner/portrait.js','ui/runner/pixels.js','ui/sheets/creator.js',
    'public/runner/parts/hair.png','public/runner/parts/head.png','public/runner/parts/parts.json']) {
    assert.ok(sw.includes("'./"+path+"'"),path);
  }
});

test('Spiky and Mohawk have continuous roots on the forehead and around the running head', () => {
  const hair = layer('hair'), head = layer('head');
  for (const style of ['spiky','mohawk']) {
    for (const {id:face} of FACE_SHAPES) for (const stage of BODY_STAGES.keys()) {
      // Isolate the visible hair by recolouring it with brows and beard off.
      const draw = hairColor => portraitPixels({...hero,face,hair:style,hairColor,brows:'none'},stage);
      const dark = draw('#000000'), light = draw('#FFFFFF');
      const root = (x,y) => {
        const mid = (SIZE-1)/2, i = 4*((mid+y)*SIZE+mid+x);
        return dark[i] !== light[i];
      };
      const halfWidth = style === 'spiky' ? 11 : 3;
      for (let y=-16;y<=-11;y++) for (let x=-halfWidth;x<=halfWidth;x++) {
        assert.ok(root(x,y), style+' gap at '+[x,y]);
      }
      for (const side of [-1,1]) {
        assert.equal(root(side*12,-5),style==='spiky','Spiky covers the temples, Mohawk leaves them shaved');
      }
    }
    for (let k=0;k<6;k++) {
      const locks = hair(style,k);
      const covers = (x,y) => locks.some(([u,v]) => u===x && v===y);
      for (const {id:face} of FACE_SHAPES) for (const soft of [0,1]) {
        const scalp = head(face+'-soft'+soft,k);
        for (let x=-5;x<=4;x++) {
          const top = Math.min(...scalp.filter(([u]) => u===x).map(([,y]) => y));
          assert.ok(covers(x,top) && covers(x,top+1),style+' misses '+face+' on frame '+k+' at '+x);
        }
      }
      if (style==='mohawk') for (let y=-5;y<=3;y++) assert.ok(covers(-8,y),'nape gap at '+y);
    }
  }
});

test('Mullet has a short fringe, visible locks below each ear and a moving back', () => {
  const draw = hairColor => portraitPixels({...hero,hair:'mullet',hairColor,headwear:'none'},2);
  const dark = draw('#000000'), light = draw('#FFFFFF');
  const tinted = (x,y) => {
    const mid = (SIZE-1)/2, i = 4*((mid+y)*SIZE+mid+x);
    return dark[i]!==light[i];
  };
  assert.ok(tinted(0,-11));
  for (const side of [-1,1]) {
    assert.ok(!tinted(15*side,2), 'ear should be visible');
    assert.ok(tinted(13*side,14), 'missing layered ends');
  }
  const hair = layer('hair');
  const ends = new Set();
  for (let k=0;k<6;k++) {
    const points = hair('mullet',k);
    assert.deepEqual(points.filter(([,y]) => y<0),hair('mullet',0).filter(([,y]) => y<0));
    assert.ok(points.some(([x,y]) => x===-8 && y===1), 'disconnected nape');
    ends.add(Math.max(...points.filter(([x]) => x<=-14).map(([,y]) => y)));
  }
  assert.ok(ends.size>=3);
});
