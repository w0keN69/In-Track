// Regenerate the keyed profile layers with "node tools/heads.mjs" (Node 22.2+).
// No build step is needed to run the app. The browser recolours these pixels
// using the same material and shading keys as the rest of the runner.
import {readFileSync, writeFileSync} from 'node:fs';
import {crc32, deflateSync} from 'node:zlib';
import {pixels} from '../ui/runner/pixels.js';
import {HAIR_STYLES, FACE_SHAPES} from '../services/avatar.js';

const path = new URL('../public/runner/parts/', import.meta.url);
const file = name => new URL(name, path);
const parts = JSON.parse(readFileSync(file('parts.json')));
const high = 0, base = 1, shade = 2, edge = 3, light = 4, deep = 7;

// Head anchor = eye line, just behind the visible eye. Upper skull fits the
// same set of hats. Independent jaw rows leave different amounts of neck visible.
const jaws = {
  oval:   [[-7,6],[-6,6],[-5,6],[-4,6],[-3,6],[-1,5],[1,5],[3,4]],
  round:  [[-8,7],[-8,7],[-7,7],[-6,7],[-5,6],[-4,6],[-2,5],[0,4]],
  square: [[-7,7],[-7,7],[-6,7],[-5,7],[-4,7],[-3,7],[-3,7],[-2,7],[-1,6]],
  long:   [[-6,5],[-6,5],[-5,5],[-5,5],[-4,5],[-4,5],[-3,5],[-2,5],[0,5],[2,4]],
  sharp:  [[-7,6],[-6,6],[-5,6],[-3,6],[-1,6],[1,6],[3,6],[5,6]]
};

function head(p, face, soft) {
  const {row, line, poly, dot} = p;
  poly(shade, -5,2, 1,3, -2,13, -6,15, -8,13);
  poly(base, -5,4, -3,7, -5,12, -7,13);
  line(high, -5,5, -6,8, -7,11);
  line(edge, -5,4, -6,8, -8,12, -7,14, -5,15, -3,13);
  const jaw = jaws[face];
  const broad = face === 'square' || face === 'round';
  const narrow = face === 'long';
  const crown = [[-3,1],[-5,3],[-6,4],[-7,5],[-7,5],[-8,6],[-8,6],[-8,6],[-8,6]];
  for (let y = -8; y <= jaw.length; y++) {
    let [l,r] = y > 0 ? jaw[y-1] : crown[y+8];
    if (y <= 0 && y >= -4) {
      if (broad) r++;
      if (narrow) { l++; r--; }
    }
    if (soft && y > 1 && y < jaw.length) {
      l = Math.max(-8,l-1);
      if (y > 2 && r < 7) r++;
    }
    row(base, y, l, r);
    row(high, y, l, y < -6 ? r-1 : l);
    if (y >= -5) dot(shade,r,y);
    if (y > 2) {
      const rim = y > 4 ? 2 : 1;
      row(shade,y,l,l+rim);
      row(shade,y,r-1,r);
      if (y >= 5) dot(edge,l,y);
    }
    if (y === jaw.length) row(edge,y,l,r);
  }
  // Temple, cheekbone and ear. The nose comes from the live face options.
  line(light,0,0, 1,2, 2,2);
  line(shade,-5,-2,-3,-2,-2,0,-3,2);
  line(edge,-5,0,-4,-1,-3,0,-4,1);
  line(high,-6,-1,-5,-2,-4,-2);
  dot(high,-5,1);
}

// Hair silhouettes and fine lines. Only the loose ends move with the stride.
function hair(p, style, frame) {
  const {row, line, poly, dot, oval} = p;
  const sway = [0,1,2,0,-1,-2][frame];
  const lift = [0,-1,-2,0,1,2][frame];
  const cap = () => {
    poly(deep,-8,2,-9,-4,-7,-8,-3,-10,2,-10,6,-7,7,-5,2,-5,-1,-3,-3,-1,-6,-2,-7,2);
    poly(base,-8,-2,-8,-5,-6,-8,-2,-9,2,-9,6,-6,1,-6,-3,-4,-5,-3);
    line(light,-8,-5,-5,-8,-1,-9);
    line(high,-7,-7,-5,-8);
  };
  function strand(x,y,u,v,w,tip) {
    const end = v + tip;
    const mid = Math.round((x+u)/2);
    const bend = Math.round((y+end)/2)-1;
    poly(edge,x,y-w,mid,bend-w,u,end-1,u,end+1,mid,bend+w,x,y+w);
    poly(shade,x,y-w+1,mid,bend-w+1,u,end,mid,bend+w-1,x,y+w-1);
    line(base,x,y,mid,bend,u+1,end);
    line(light,x-1,y-1,mid,bend-1);
    dot(high,mid+1,bend-1);
  }
  if (style === 'bald') {
    line(high,-5,-6,-3,-7,-1,-7);
    return;
  }
  if (style === 'buzz' || style === 'waves' || style === 'braids') {
    poly(shade,-8,1,-8,-5,-6,-8,-3,-9,2,-9,6,-7,6,-5,1,-5,-2,-2,-5,-2,-7,1);
    poly(base,-8,-4,-6,-8,-3,-9,2,-9,6,-7,0,-6,-3,-4);
    if (style === 'buzz') {
      for (let y=-8; y<=-4; y++) for (let x=-6; x<=2; x++) {
        if (x + y < -13 || (x > -1 && y > -6)) continue;
        if ((x*3-y*2)%5 === 0) dot(y < -6 ? light : deep,x,y);
      }
      line(light,-7,-6,-5,-8,-3,-8);
      for (const [x,y] of [[-7,-3],[-5,-4],[-4,-3],[-2,-4],[0,-6],[3,-6],[5,-6]]) dot(light,x,y);
      line(edge,2,-5,6,-5);
    }
    if (style === 'waves') {
      line(deep,-7,-6,-5,-7,-3,-7,-1,-8,2,-8,5,-7);
      line(light,-7,-5,-5,-6,-3,-6,-1,-7,2,-7,5,-6);
      line(deep,-8,-3,-5,-5,-3,-5,-1,-6,3,-6);
      line(light,-7,-2,-5,-4,-3,-4,-1,-5,1,-5);
      line(high,-5,-8,-3,-8);
      line(edge,-7,-1,-5,-2,-3,-2,0,-5,6,-5);
    }
    if (style === 'braids') {
      for (let j=0; j<3; j++) {
        const x=-8-j, y=-j*3;
        strand(x,y,-19+j,y+5,1,lift);
        for (let t=0;t<4;t++) dot(light,x-2*t-1,y+Math.round(t*(4+lift)/5));
        line(edge,-8,y,0,y-4,5,y-5);
        line(light,-8,y-1,-2,y-4,3,y-5);
      }
    }
    return;
  }
  if (style === 'locs' || style === 'long' || style === 'lowtail' || style === 'puffs') {
    const highTail = style === 'puffs', locs = style === 'locs', long = style === 'long';
    if (highTail || style === 'lowtail') {
      const y = highTail ? -9 : -3;
      const n = highTail ? -27 : -20;
      strand(-8,y,n+4,y+6,2,lift);
      strand(-8,y,n,y+3,2,lift);
      strand(-8,y-1,n+2,y,1,sway);
      line(edge,-10,y-2,-9,y+2);
      line(high,-9,y-2,-8,y+1);
    } else if (locs) {
      // Leave daylight between the locks. Shorter strands trail behind
      // the ear, longer ones sweep past the back of the neck.
      const tips = [[-18,-5],[-23,-1],[-20,4],[-22,8],[-16,11]];
      for (const [j,[x,y]] of tips.entries()) {
        const end = y + lift;
        const mid = Math.floor((x-6)/2);
        const bend = -6 + j*3 + Math.trunc(sway/2);
        poly(edge,-5,-8+j*2,mid,bend-1,x,end-1,x,end+1,mid,bend+1,-5,-4+j*2);
        line(base,-6,-6+j*2,mid,bend,x+1,end);
        line(light,-9,-7+j*2,mid+1,bend-1);
        dot(light,x+2,end);
        dot(j%2 ? high : deep,mid,bend);
      }
    } else {
      for (let j=0;j<5;j++) {
        strand(-5,-6+j*2,[-24,-29,-31,-28,-22][j],j*3-2,2,j%2 ? lift : sway);
      }
    }
    cap();
    if (locs) {
      for (let j=0;j<4;j++) {
        const x=-6+j*4;
        strand(x,-8,x-4,-4+j%2,1,0);
      }
      strand(-2,-6,-5,4,1,0);
      line(edge,4,-7,6,-6,7,-3);
      line(light,3,-8,6,-7);
    } else {
      line(edge,-7,-3,-4,-5,0,-6,3,-7);
      line(light,-7,-5,-4,-7,1,-8);
      line(high,-6,-6,-4,-7);
    }
    return;
  }
  if (style === 'mullet') {
    // The top and the taper stay fixed. Only the back flicks with the stride.
    const end = 9 + lift;
    poly(edge,-8,-6,-10,-2,-10,1,-14,3+lift,-12,4+lift,
      -17,end-2,-14,end-2,-18,end+1,-13,end,-13,end+2,
      -9,8,-7,5,-6,2,-5,-4);
    poly(deep,-8,-4,-9,1,-12,3+lift,-10,3+lift,-15,end-3,
      -12,end-3,-16,end,-12,end-1,-12,end,-9,7,-7,3,-6,-2);
    line(base,-8,-3,-8,2,-10,4,-14,end-2);
    line(light,-9,1,-11,3+lift);
    line(base,-7,3,-9,6,-13,end);
    line(light,-10,6,-12,end-1);
    poly(edge,-8,0,-9,-3,-11,-5,-9,-6,-11,-9,-7,-9,-7,-11,
      -3,-10,1,-12,1,-11,6,-10,8,-7,7,-4,5,-6,3,-4,2,-5,
      -1,-4,-3,-2,-5,-3,-7,-2);
    poly(base,-8,-3,-8,-6,-9,-8,-5,-7,-6,-10,-3,-9,
      0,-11,0,-9,5,-9,7,-7,4,-7,5,-6,1,-7,-2,-5,-5,-5);
    line(light,-8,-7,-5,-8,-3,-7,1,-9,4,-9);
    line(high,-6,-8,-4,-8);
    line(light,-1,-6,2,-8,5,-7);
    line(deep,-8,-4,-6,-5,-3,-5);
    return;
  }
  if (style === 'mohawk') {
    // Carry the crest around the back of the head into the nape.
    poly(edge,-8,5,-11,2,-10,1,-13,-1,-11,-2,-15,-6,-11,-6,
      -15,-11,-9,-10,-12,-15,-5,-12,-6,-16,0,-13,1,-16,
      5,-12,6,-8,5,-5,2,-6,-1,-6,-4,-5,-6,-3,-7,0,-7,3);
    poly(shade,-8,3,-10,1,-9,0,-11,-1,-9,-2,-13,-5,-9,-5,
      -13,-10,-7,-8,-10,-13,-3,-10,-4,-14,1,-11,2,-14,
      4,-11,5,-7,1,-7,-3,-7,-6,-5,-8,-2);
    poly(base,-10,-4,-13,-9,-6,-7,-9,-13,-2,-9,-4,-14,
      1,-10,2,-14,4,-11,5,-7,0,-8,-4,-8,-8,-4);
    line(light,-12,-9,-9,-8,-8,-7);
    line(high,-9,-13,-6,-10);
    line(light,-3,-13,-1,-10);
    line(light,2,-13,3,-10);
    line(base,-12,-5,-10,-4,-9,-3);
    line(light,-11,-1,-9,0);
    return;
  }
  cap();
  if (style === 'short') {
    poly(shade,-8,-3,-11,-5,-8,-5,-9,-8,-5,-7,-5,-11,-1,-9,3,-11,6,-8,8,-8,7,-5,3,-5,0,-4);
    line(base,-8,-6,-3,-9,0,-8,4,-9,7,-7);
    line(light,-7,-7,-4,-9,-2,-8,1,-9);
    line(edge,-7,-3,-3,-5,0,-5,2,-7);
    line(high,-6,-9,-4,-10);
  } else if (style === 'middle') {
    poly(deep,-8,2,-10,-4,-9,-9,-5,-12,0,-12,3,-10,5,-11,8,-9,8,-4,7,-2,5,-6,3,-8,1,-4,-2,-2,-3,2,-5,-1);
    poly(base,-9,-5,-7,-9,-4,-11,0,-11,2,-9,0,-6,-4,-4,-6,-1,-6,-5);
    line(light,-8,-6,-6,-9,-2,-10,0,-10);
    line(edge,1,-9,-1,-7,-5,-5,-7,-2);
    line(high,-7,-8,-5,-10,-3,-10);
    line(light,4,-9,6,-9,7,-7,7,-5);
    line(base,4,-8,6,-7,7,-4);
    line(shade,-2,-6,-3,-3,-2,0);
  } else if (style === 'fringe' || style === 'swept') {
    poly(deep,-9,-3,-13,-6,-9,-6,-12,-10,-5,-9,-8,-12,0,-11,4,-10,8,-6,3,-6,-1,-3);
    line(base,-11,-8,-4,-8,1,-9,5,-8);
    line(light,-9,-9,-4,-10,0,-10,4,-9);
    line(light,-10,-6,-6,-6,-1,-8);
    line(high,-7,-10,-4,-10);
    if (style === 'fringe') {
      poly(base,-2,-8,5,-8,8,-6,8,-3,6,-5,5,-4,3,-6,1,-3,-1,-1,0,-5);
      line(edge,0,-7,3,-5,2,-3,0,-1);
      line(light,1,-8,4,-7,7,-5);
      line(high,-1,-6,-2,-3);
    }
  } else if (style === 'coils' || style === 'afro') {
    const big = style === 'afro';
    const curls = big ? [[-9,-2],[-11,-6],[-10,-9],[-8,-12],[-4,-13],[0,-13],[4,-12],[7,-9],[-6,-7],[-2,-9],[2,-8],[-4,-4],[0,-6],[5,-7]]
      : [[-8,-5],[-7,-8],[-4,-10],[0,-10],[3,-10],[6,-8],[-4,-7],[0,-7],[4,-6]];
    for (const [x,y] of curls) {
      const r = big ? 3 : 2;
      oval(deep,x,y,r);
      oval(base,x,y-1,r-1);
      line(light,x-1,y,x-1,y-1,x,y-2,x+1,y-1);
      dot(shade,x,y);
    }
  } else if (style === 'spiky') {
    // Taper into the temple and sideburn, with a connected fringe.
    poly(edge,-8,2,-9,-2,-12,-5,-9,-5,-13,-10,-8,-8,-10,-13,-5,-10,
      -5,-15,-1,-11,2,-15,3,-11,7,-13,6,-9,9,-9,7,-6,
      7,-4,4,-5,2,-4,1,-5,-2,-2,-3,-4,-6,-3,-7,1);
    poly(deep,-8,0,-8,-4,-11,-8,-6,-6,-8,-11,-3,-8,
      -4,-13,-1,-9,2,-13,2,-9,6,-11,5,-7,7,-8,6,-5,
      2,-6,-2,-4,-3,-5,-7,-4);
    poly(base,-11,-8,-6,-6,-8,-11,-3,-8,-4,-13,-1,-9,
      2,-13,1,-8,6,-11,4,-7,7,-8,5,-6,2,-7,-1,-6,-2,-7,-5,-5);
    line(light,-8,-11,-6,-9,-5,-8);
    line(high,-4,-12,-3,-10);
    line(light,1,-12,0,-9);
    line(light,-10,-8,-8,-7);
    line(light,5,-10,3,-8);
  } else if (style === 'bun') {
    oval(deep,-8,-10,6,5);
    oval(base,-8,-11,5,3);
    line(high,-12,-11,-10,-13,-7,-14);
    line(shade,-11,-9,-7,-10,-5,-12);
    line(light,-10,-8,-6,-9,-4,-11);
    line(edge,-9,-6,-5,-8,-3,-10);
    line(light,-6,-5,-4,-6,2,-8);
  } else if (style === 'bob') {
    poly(deep,-10,7,-11,-5,-8,-9,-4,-11,1,-11,5,-9,8,-5,1,-5,-2,0,-1,7,-5,6,-6,8);
    poly(base,-9,5,-10,-4,-7,-9,-3,-10,2,-9,6,-6,1,-6,-4,-3,-4,5,-7,4);
    line(high,-9,-5,-7,-8,-5,-9);
    line(light,-8,4,-8,-3,-6,-6);
    line(edge,-5,5,-6,-2,-4,-5);
    line(light,-4,4,-3,-2,-1,-5);
  }
}

// Encode the two indexed layers as ordinary RGBA PNGs, matching parts.json.
function number(n) {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32BE(n);
  return bytes;
}
function chunk(name, data) {
  const tagged = Buffer.concat([Buffer.from(name), data]);
  return Buffer.concat([number(data.length), tagged, number(crc32(tagged))]);
}
function build(name, rows, material, paint) {
  const box = parts.layers[name], width = box.w * 6, height = box.h * rows.length;
  box.rows = Object.fromEntries(rows.map((r,i) => [r,i]));
  const data = Buffer.alloc((width*4+1)*height);
  for (const [index,id] of rows.entries()) for (const [k,[fx,fy]] of parts.anchors.entries()) {
    const pen = pixels((tone,x,y) => {
      const u = fx+x-box.x, v = fy+y-box.y;
      if (u<0 || u>=box.w || v<0 || v>=box.h) throw Error([name,id,k,x,y].join(' '));
      const pos = (width*4+1)*(index*box.h+v) + 1 + (k*box.w+u)*4;
      data[pos] = parts.materials.indexOf(material)+1;
      data[pos+1] = tone;
      data[pos+3] = 255;
    });
    paint(pen,id,k);
  }
  writeFileSync(file(name+'.png'), Buffer.concat([
    Buffer.from('89504e470d0a1a0a','hex'),
    chunk('IHDR',Buffer.concat([number(width),number(height),Buffer.from([8,6,0,0,0])])),
    chunk('IDAT',deflateSync(data,{level:9})),chunk('IEND',Buffer.alloc(0))
  ]));
}
parts.hairStyles = HAIR_STYLES.map(h => h.id);
parts.layers.hair.x = 15;
parts.layers.hair.w = 46;
parts.layers.head.w = 16;
parts.layers.head.h = 32;
build('head',FACE_SHAPES.flatMap(f => [f.id+'-soft0', f.id+'-soft1']),'skin',
  (pen,id) => head(pen,id.split('-')[0],id.endsWith('1')));
build('hair',parts.hairStyles,'hair',hair);
writeFileSync(file('parts.json'), JSON.stringify(parts, null, 1)+'\n');
