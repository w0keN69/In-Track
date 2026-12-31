// Front view for the creator. Same avatar fields and colours as the small
// profile sprite, with enough pixels to see individual features. Origin at
// the bridge of the nose. Each shape has a different cheek and jaw contour.
import {normalizeAvatar, tonesFor, hexToRgb, SOFT_STAGES} from '../../services/avatar.js';
import {pixels} from './pixels.js';

export const SIZE = 57;
const jaws = {
  oval:   [13,13,13,13,13,12,12,12,11,11,10,9,8,7,6,4,2],
  round:  [14,14,14,14,14,14,14,13,13,12,11,10,8,6,3],
  square: [14,14,14,14,14,14,14,14,14,14,14,13,13,12,11,9,7],
  long:   [12,12,12,12,12,12,12,12,12,12,11,11,11,10,10,9,8,7,5,3],
  sharp:  [13,13,14,14,13,13,12,11,10,9,8,7,6,5,4,3,2,1]
};
const sides = [-1,1];
const mix = (a,b,t) => a.map((v,i) => Math.round(v*(1-t)+b[i]*t));
const ink = [32,16,26], white = [255,248,232];

export function portraitPixels(raw, stage = 2) {
  const a = normalizeAvatar(raw);
  const data = new Uint8ClampedArray(SIZE*SIZE*4);
  const p = pixels((c,x,y) => {
    if (Math.abs(x)>28 || Math.abs(y)>28) return;
    const i = ((y+28)*SIZE+x+28)*4;
    data[i] = c[0]; data[i+1] = c[1]; data[i+2] = c[2]; data[i+3] = 255;
  });
  const {dot,row,line,oval,poly} = p;
  const [hi,skin,shade,edge,lit] = tonesFor(a.skin);
  const low = mix(skin,ink,.46);
  const [shine,top,fold,seam] = tonesFor(a.topColor);
  const hair = hexToRgb(a.hairColor);
  const fair = hair[0]+hair[1]+hair[2] > 545;
  const h = {
    base: hair, dark: mix(hair,ink,.44), edge: mix(hair,[12,6,17],.76),
    lit: mix(hair,fair ? ink : [250,196,150],fair ? .2 : .26),
    glint: mix(hair,fair ? white : [255,223,174],.5)
  };
  const jaw = jaws[a.face], chin = jaw.length-1;
  const soft = SOFT_STAGES.includes(stage);
  const width = y => jaw[y] + (soft && y>3 && y<chin-1 && jaw[y]<15 ? 1 : 0);
  const cheeks = width(0);
  const lip = a.face === 'long' ? 10 : a.face === 'round' ? 8 : 9;
  const style = a.hair;
  const cap = a.headwear === 'cap';
  backHair(p,style,h,cap);

  // Neck and shoulders, cut away for the singlet.
  const span = 23 + Math.min(4,stage);
  poly(edge,-span,28,-span+3,23,-8,18,-7,10,7,10,8,18,span-3,23,span,28);
  poly(skin,1-span,28,4-span,24,-7,19,-6,12,6,12,7,19,span-4,24,span-1,28);
  poly(shade,-6,10,6,10,7,19,13,22,5,21,0,24,-3,20,-6,18);
  poly(low,-6,10,6,10,6,17,1,21,-4,18);
  line(lit,-7,19,-11,21,-4,22);
  for (const s of sides) {
    const tee = a.top === 'tee';
    poly(seam,0,28,s*6,25,s*10,19,s*14,20,s*(tee?span-2:17),23,s*(tee?span:19),28);
    poly(s===1?fold:top,s*3,28,s*8,25,s*11,20,s*14,21,s*(tee?span-3:16),24,s*(tee?span-1:17),28);
    line(s===1?top:shine,s*4,28,s*8,25,s*11,21,s*13,21);
    if (a.topDesign==='stripe') line(hexToRgb(a.topStripeColor),s*13,22,s*12,26,s*10,28);
    oval(edge,s*cheeks,2,3,4);
    oval(s===1?shade:lit,s*cheeks,2,2,3);
    line(low,s*(cheeks+1),2,s*cheeks,1,s*(cheeks-1),3,s*cheeks,4);
  }

  const skull = [4,7,9,10,11,12,13,13,13,13,13,13];
  for (let y=-17; y<=chin; y++) {
    const w = y>=0 ? width(y) : skull[y+17] ?? cheeks;
    const next = y<0 ? w : y===chin ? -1 : width(y+1);
    row(edge,y,-w,w);
    const inner = Math.min(next,w-1);
    if (inner<0) continue;
    row(shade,y,-inner,inner);
    if (y>=chin-1) continue;
    const right = inner - (y<0 ? 2 : y<5 ? 1 : 3);
    row(skin,y,-inner+(y>6 ? 1 : 0),right);
    if (y<6 && inner>0) dot(y<-2 ? hi : lit,-inner,y);
    if (y<-8 && y>-17) {
      const prev = skull[y+16];
      row(edge,y,-w,-prev-1); row(edge,y,prev+1,w);
    }
    if (y>7 && inner>3) dot(low,inner,y);
  }
  row(edge,-17,-4,4);
  line(lit,-10,-7,-8,-11,-4,-13,0,-13);
  line(hi,-9,-11,-7,-13,-4,-14);
  line(lit,-10,4,-8,3,-6,3);
  row(lit,chin-3,-2,1);
  const fh = a.facialHair;
  if (fh==='beard' || fh==='stubble' || fh==='goatee') {
    for (let y=4; y<chin; y++) {
      const w = width(y);
      for (let x=1-w;x<w;x++) {
        const u = Math.abs(x);
        if (fh==='goatee' ? (u>3 || y<lip+3) :
          u < Math.max(0, w - (y<8?2:4)) && y<chin-3) continue;
        if (fh==='stubble') {
          if ((x+2*y)%3===0) dot(mix(skin,h.dark,.65),x,y);
        } else dot((x+y)%4===0 ? h.base : h.dark,x,y);
      }
    }
  }
  for (const s of sides) {
    if (a.blush) oval(mix(skin,[247,100,110],.39),s*8,5,3,1);
    if (a.freckles) {
      dot(low,s*6,5); dot(low,s*8,4); dot(low,s*10,5); dot(low,s*4,4);
    }
    eye(p,a,s,h,low);
  }
  switch (a.nose) {
    case 'button':
      oval(shade,0,4,2,1); row(hi,3,-1,0); row(low,5,0,1); break;
    case 'broad':
      line(shade,-2,3,-3,5,0,6,3,5,2,3); row(lit,4,-1,1);
      dot(low,-2,5); dot(low,2,5); break;
    case 'pointed':
      line(shade,1,0,1,3,2,5,0,6,-1,5);
      line(lit,0,1,0,3,-1,4); row(low,5,0,1); break;
    default: line(shade,1,2,1,4,0,5,-1,5); dot(hi,-1,4);
  }
  if (['goatee','moustache','beard'].includes(fh)) {
    for (const s of sides) {
      poly(h.dark,0,lip-2,s*3,lip-2,s*6,lip+1,s*3,lip-1,0,lip-1);
      row(h.base,lip-2,Math.min(s,3*s),Math.max(s,3*s));
    }
  }
  const lipInk = mix(edge,[18,7,14],.58);
  row(shade,lip+2,-1,1);
  switch (a.mouth) {
    case 'smile': line(lipInk,-5,lip-1,-3,lip+1,3,lip+1,5,lip-1); break;
    case 'smirk': line(lipInk,-3,lip,2,lip,5,lip-2); dot(low,5,lip-1); break;
    case 'grin': case 'tongue':
      poly(lipInk,-5,lip-1,5,lip-1,3,lip+2,-2,lip+2);
      row(white,lip,-3,3);
      if (a.mouth==='tongue') oval([229,93,106],1,lip+2,2,1);
      else row(white,lip+1,-2,2);
      break;
    case 'calm': row(lipInk,lip,-2,2); break;
    default: line(lipInk,-4,lip+1,-3,lip,3,lip,4,lip+1);
  }
  // A cap covers the top of the hair, even the loose ends of wide styles.
  const hairPen = !cap ? p : pixels((c,x,y) => { if (y>=-6) dot(c,x,y); });
  frontHair(hairPen,style,h,cap);
  accessories(p,a);
  return data;
}

function eye({row,line,dot},a,s,h,low) {
  const cx = s*(a.face==='long'?5:a.face==='round'?7:6);
  const x = n => cx+s*n;
  const bar = (c,y,l,r) => row(c,y,Math.min(x(l),x(r)),Math.max(x(l),x(r)));
  const iris = hexToRgb(a.eyeColor);
  const brow = h.edge;
  switch (a.brows) {
    case 'focused': line(brow,x(-3),-3,x(2),-5,x(3),-5); bar(brow,-4,-2,0); break;
    case 'raised': line(brow,x(-3),-5,x(-1),-6,x(3),-6); break;
    case 'arch': line(brow,x(-3),-4,x(1),-6,x(3),-4); bar(h.base,-5,0,2); break;
    case 'flat': bar(brow,-4,-3,3); break;
    case 'thick': bar(brow,-4,-3,3); bar(brow,-5,-2,2); break;
  }
  if (a.eyes==='happy') {
    line(ink,x(-2),1,x(-1),-1,x(1),-1,x(3),1); bar(ink,0,-1,1); return;
  }
  const wide = a.eyes==='wide', calm = a.eyes==='calm', almond = a.eyes==='almond';
  const t = calm ? 0 : -1, b = wide ? 2 : 1;
  for (let y=t;y<=b;y++) {
    const w = (almond && y!==0) || (wide && y===2) ? 1 : 2;
    bar(white,y,-w,w);
    bar(iris,y,-1,1);
    dot(y===b ? mix(iris,white,.25) : ink,cx,y);
  }
  if (!calm) dot(white,cx-1,t);
  if (a.eyes==='focused') line(ink,x(-3),0,x(-1),-2,x(3),-2);
  else if (almond) line(ink,x(-3),0,x(-1),-2,x(1),-2,x(2),-1,x(3),-1);
  else bar(ink,t-1,-2,2);
  if (a.eyes==='lashes') {
    line(ink,x(2),0,x(4),-2); dot(ink,x(2),-1); dot(ink,x(2),-3);
  }
  if (wide) { dot(ink,x(3),0); dot(ink,x(-3),0); bar(low,3,-1,1); }
  if (calm) bar(low,2,0,1);
}

// Draw the long sections behind the ears. Tied hair falls to one side.
function backHair({oval,poly,line},style,h,cap) {
  const {edge,dark,base,lit,glint} = h;
  if (style==='bun' && !cap) {
    oval(edge,0,-21,9,6);
    oval(base,0,-22,8,4);
    line(lit,-7,-23,-3,-25,2,-25,5,-23);
    line(dark,-5,-21,0,-22,4,-25);
    line(glint,-6,-24,-3,-25);
  }
  if (style==='lowtail' || style==='puffs') {
    const high = style==='puffs' && !cap;
    const y = high ? -13 : 5;
    poly(edge,4,y,15,y,20,y+3,23,y+9,22,y+16,25,y+20,20,y+19,18,y+16,17,y+20,13,y+13,8,y+7);
    poly(base,6,y+1,15,y+1,19,y+4,22,y+9,21,y+15,23,y+19,17,y+14,16,y+17,10,y+6);
    line(lit,13,y+2,17,y+3,20,y+8,21,y+12);
    line(dark,14,y+3,17,y+8,18,y+14,21,y+17);
    line(glint,17,y+3,19,y+6);
  }
  if (style==='mullet') {
    // Feathered ends flare out below the ears, behind the neck and shoulders.
    for (const s of sides) {
      poly(edge,s*6,-4,s*13,-4,s*15,4,s*14,7,s*18,10,s*15,10,
        s*16,14,s*20,17,s*15,17,s*16,20,s*11,18,s*10,21,s*6,17);
      poly(dark,s*8,0,s*13,2,s*13,7,s*16,9,s*13,9,s*15,15,
        s*18,16,s*14,16,s*14,18,s*10,16,s*9,19,s*7,14);
      poly(base,s*12,5,s*13,10,s*16,16,s*12,14,s*12,16,s*10,13);
      line(lit,s*12,9,s*13,12,s*15,15);
      line(base,s*9,13,s*9,15,s*11,17);
    }
  }
  if (['bob','long','middle','locs','braids'].includes(style)) {
    const end = style==='bob' ? 13 : style==='middle' ? 6 : style==='long' ? 28 : 21;
    for (const s of sides) {
      poly(edge,s*5,-8,s*15,-8,s*18,0,s*19,end-3,s*16,end,s*8,end-3,s*5,0);
      poly(dark,s*7,-7,s*14,-7,s*17,0,s*18,end-4,s*15,end-1,s*10,end-3);
      if (style==='long') line(lit,s*16,0,s*17,12,s*16,20,s*17,26);
    }
  }
}

function frontHair({dot,line,oval,row,poly},style,h,cap) {
  if (style==='bald') return;
  const {edge,dark,base,lit,glint} = h;
  const close = ['buzz','waves','braids'].includes(style);
  // The hairline stays above the eyes even on the longest fringe.
  const hairline = [4,7,9,10,11,12,13,14,14,14,14,14,14,14,14,14,14,14,14];
  if (style!=='mohawk' && style!=='mullet') {
    for (let y=-18;y<=0;y++) {
      const w = hairline[y+18];
      const gap = y<=-10 ? -1 : y<-7 ? 9 : y<-3 ? 11 : 12;
      for (let x=-w;x<=w;x++) {
        const u = Math.abs(x);
        if (u<=gap) continue;
        const border = u===w || (y<0 && u>(hairline[y+17]||0));
        const c = border ? edge : (x>7 || y>-5 ? dark : base);
        dot(c,x,y);
      }
    }
    row(edge,-10,-9,9);
  }
  if (cap && !['long','locs','braids','bob'].includes(style)) return;
  if (close) {
    if (style==='buzz') {
      for (let y=-16;y<=-4;y++) for (let x=-12;x<=12;x++) {
        if (Math.abs(x)>=hairline[y+18] || (y>-10 && Math.abs(x)<12)) continue;
        if ((x+3*y)%5===0) dot(y<-12 && x<5 ? lit : dark,x,y);
      }
      line(lit,-11,-13,-7,-16,-3,-17);
    } else if (style==='waves') {
      for (let i=0;i<3;i++) {
        const y=-16+2*i;
        const w=6+3*i;
        for (let x=-w;x<=w;x++) {
          const v=y+Math.round(Math.abs(x)*.23+.65*Math.cos(x*.69));
          dot(edge,x,v); dot(x<4 ? lit : base,x,v+1);
        }
      }
      row(glint,-13,-8,-6);
    } else {
      for (let i=-3;i<=3;i++) for (let j=0;j<=4;j++) {
        const x = i*(3+j*.45), y = -18+j*2+Math.abs(i);
        oval(edge,x,y,2,1); line(base,x-1,y-1,x+1,y);
        dot(lit,x+((j%2)?0:-1),y);
      }
    }
    if (style!=='braids') return;
  }
  if (style==='locs' || style==='braids') {
    const locs = style==='locs';
    for (const s of sides) {
      for (let i=0;i<3;i++) {
        const x=s*(19-3*i), end=locs ? 16+i*3 : 21+i*2;
        const start=cap ? -6 : -12;
        for (let y=start; y<end; y+=locs?4:3) {
          const u=x + Math.round(Math.cos(y*.31+i)) - s*Math.max(0,Math.round((-y-3)/2));
          oval(edge,u,y,locs?3:2,3);
          oval(i===2 ? base : dark,u,y,locs?2:1,2);
          if (locs) line(lit,u-1,y-1,u-1,y+1);
          else line(lit,u-1,y-1,u,y+1);
        }
      }
    }
    if (!locs || cap) return;
    for (const i of [-3,3,-2,2,-1,1,0]) {
      const x=i*5, y=-20+Math.abs(i)*2, end=[-5,-8,-4,-2][Math.abs(i)];
      const side=i<0?-1:1;
      poly(edge,x-3,y+2,x,y,x+3,y+1,x+3,y+7,x+2+side,end-1,x+side,end,x-2+side,end-1);
      poly(base,x-2,y+2,x,y+1,x+2,y+2,x+1+side,end-2,x+side,end-1,x-1+side,end-2);
      line(lit,x-1,y+3,x-1,y+5,x,y+6); dot(glint,x-1,y+4);
      line(dark,x,y+8,x+1,y+9);
    }
    return;
  }
  if (style==='afro' || style==='coils') {
    const big=style==='afro';
    const curl = (x,y,r) => {
      oval(edge,x,y,r);
      oval(dark,x,y,r-1);
      oval(base,x-1,y-1,r-2);
      line(lit,x-2,y-1,x-1,y-2,x+1,y-2,x+1,y-1);
      dot(dark,x,y);
    };
    for (let i=0;i<13;i++) {
      const angle = i*Math.PI/12;
      curl(Math.round(Math.cos(angle)*(big?17:13)),Math.round(-5-Math.sin(angle)*(big?16:13)),big?5:3);
    }
    for (const [x,y] of [[-12,-11],[13,-11],[-8,-15],[8,-16],[2,-16],[-3,-16],[-9,-10],[9,-10],[-4,-11],[4,-11],[0,-10]]) {
      curl(x,y,big ? 4 : 3);
    }
    return;
  }
  // Each cut has one continuous root shadow. The coloured locks overlap
  // inside that silhouette, leaving no skin between the bases of the tips.
  if (style==='mullet') {
    // Short, broken fringe and a taper above the ear.
    poly(edge,-13,-3,-14,-8,-16,-12,-13,-12,-15,-16,-10,-16,
      -11,-19,-6,-18,0,-22,1,-20,8,-21,7,-19,13,-17,15,-12,
      13,-6,12,-3,10,-9,7,-8,6,-10,3,-7,2,-10,-3,-8,-2,-10,
      -8,-7,-7,-10,-11,-8);
    poly(dark,-13,-6,-13,-10,-14,-11,-11,-11,-13,-15,-8,-15,-9,-18,
      -6,-17,-1,-20,0,-18,6,-20,5,-18,12,-16,14,-12,12,-6,
      11,-11,7,-10,6,-12,3,-9,3,-12,-1,-10,0,-12,-6,-9,-5,-12,-11,-10);
    poly(base,-12,-14,-7,-14,-8,-17,-4,-16,-1,-19,1,-17,
      6,-19,4,-16,10,-16,12,-13,7,-14,10,-11,5,-13,4,-11,
      3,-14,-3,-11,-2,-14,-8,-11,-7,-13,-10,-12);
    line(lit,-10,-14,-7,-15,-4,-14,1,-17,4,-17);
    line(lit,-1,-13,3,-15,6,-14);
    line(lit,9,-15,12,-13);
    line(glint,-7,-15,-5,-14);
    line(glint,-2,-15,0,-16);
    return;
  }
  if (style==='spiky') {
    poly(edge, -13,-1, -15,-7, -18,-11, -14,-10, -17,-17, -11,-14,
      -12,-21, -6,-17, -6,-24, -1,-20, 4,-26, 5,-19, 12,-23, 10,-16,
      17,-18, 14,-12, 18,-12, 14,-7, 13,-2, 11,-5, 10,-9, 6,-10,
      4,-8, 2,-10, -1,-7, -2,-10, -7,-8, -6,-10, -11,-8, -11,-5);
    poly(dark, -13,-5, -15,-10, -12,-8, -15,-15, -9,-12, -10,-19,
      -4,-15, -5,-22, 0,-18, 3,-23, 4,-17, 10,-21, 8,-14, 15,-16,
      12,-10, 16,-11, 13,-7, 12,-5, 11,-10, 7,-12, 4,-10, 2,-12,
      0,-10, -2,-12, -8,-10, -10,-10);
    poly(base,-15,-15,-10,-13,-8,-10,-12,-11);
    poly(base,-10,-19,-5,-16,-3,-12,-7,-14,-6,-11,-9,-14);
    poly(base,-5,-22,0,-18,2,-15,-1,-11,-1,-15,-4,-17);
    poly(base,3,-23,4,-17,1,-14,0,-18);
    poly(base,10,-21,8,-15,4,-11,5,-15,1,-11,4,-17);
    poly(base,14,-16,12,-12,9,-10,10,-13,7,-12,9,-15);
    line(lit,-14,-14,-11,-13,-10,-12);
    line(lit,-10,-18,-7,-15,-6,-14);
    line(lit,-4,-20,-2,-18,-1,-15);
    line(lit,3,-22,1,-18,1,-17);
    line(lit,9,-20,6,-17,5,-15);
    line(lit,13,-15,11,-14);
    line(glint,-8,-16,-7,-15);
    dot(glint,-3,-19); dot(glint,2,-20); dot(glint,7,-18);
    return;
  }
  if (style==='mohawk') {
    // A narrow centre strip follows the crown down to a tapered hairline.
    // Both sides of the head stay shaved.
    poly(edge, -4,-12, -5,-20, -3,-18, -3,-24, -1,-22, 2,-27,
      3,-20, 5,-22, 5,-16, 4,-12, 3,-10, 1,-9, 0,-8, -3,-10);
    poly(dark, -3,-12, -4,-18, -2,-15, -2,-22, 0,-19, 1,-24,
      2,-17, 4,-20, 3,-12, 0,-9);
    poly(base,-3,-16,-1,-13,-2,-21,0,-18,1,-24,2,-16,4,-19,2,-13,0,-11);
    line(lit,-2,-20,-1,-17,-1,-15);
    line(lit,1,-23,0,-19,0,-16);
    line(lit,3,-17,1,-14);
    line(glint,1,-22,1,-20);
    line(dark,-3,-15,-1,-12);
    line(dark,2,-16,0,-13,0,-11);
    return;
  }
  if (['middle','long','bob'].includes(style)) {
    const middle=style==='middle';
    const part=middle?0:style==='long'?-4:4;
    const end=middle?3:style==='bob'?13:27;
    for (const s of sides) {
      poly(edge,part,-16,s*4,-20,s*9,-20,s*14,-16,s*17,-10,s*18,end-4,s*17,end,s*11,end-1,s*13,1,s*11,-4,s*6,-7,part,-12);
      poly(s<0?base:dark,part+s,-15,s*5,-19,s*9,-19,s*14,-14,s*16,-10,s*17,end-4,s*16,end-1,s*12,end-2,s*14,1,s*12,-5,s*7,-8,part+s,-13);
      line(lit,part+s,-15,s*6,-17,s*10,-16,s*14,-11,s*15,-6);
      line(edge,part+s,-14,s*6,-12,s*11,-7,s*15,-5);
      line(lit,part+s,-13,s*6,-10,s*11,-6);
      line(glint,s*10,-15,s*12,-13);
      if (middle) {
        line(dark,s*6,-8,s*9,-6,s*11,-2,s*10,0);
        line(lit,s*13,-8,s*16,-4,s*18,-3);
      } else {
        line(lit,s*14,0,s*15,5,s*14,end-3);
        line(edge,s*16,1,s*16,end-4,s*15,end-1);
      }
    }
    return;
  }
  if (style==='fringe' || style==='swept' || style==='short') {
    const fringe=style==='fringe', swept=style==='swept';
    poly(edge,-15,-4,-17,-11,-14,-10,-16,-15,-9,-15,-10,-20,-4,-18,2,-21,11,-19,16,-12,14,-4,9,-10,2,-12,-7,-9);
    poly(base,-14,-9,-14,-14,-6,-15,-8,-18,-3,-17,2,-20,10,-18,14,-13,12,-10,5,-14,-5,-11);
    for (let i=0;i<5;i++) {
      const x=-10+i*5, end=fringe ? [-4,-6,-2,-5,-3][i] : swept ? [-7,-8,-10,-11,-8][i] : [-7,-9,-8,-7,-6][i];
      const u=x+(swept?-5:i<3?-2:2);
      poly(edge,x-3,-13,x+1,-17,x+4,-13,u+2,end-2,u,end,u-2,end-4);
      poly(base,x-2,-14,x+1,-16,x+3,-13,u,end-1,u-1,end-4);
      line(lit,x+1,-15,x-1,-13,u,end-4);
      dot(glint,x-1,-13);
    }
    if (fringe) line(dark,2,-11,4,-7,3,-3,2,-2);
    if (swept) {
      poly(dark,10,-14,5,-9,-6,-6,-15,-8,-19,-13,-9,-11,3,-18);
      line(lit,-16,-11,-9,-9,-2,-12,4,-16,9,-16);
      line(glint,-7,-10,-4,-11);
    }
    return;
  }
  // Pulled back. Sweeps converge at the tie, leaving the forehead open.
  for (const s of sides) {
    line(lit,s*13,-8,s*10,-13,s*6,-15,s*3,-17);
    line(dark,s*12,-7,s*10,-11,s*4,-14,s,-17);
    line(lit,s*9,-11,s*4,-12,s*2,-14);
    line(glint,s*11,-12,s*9,-14);
  }
}

function accessories({dot,line,poly,oval,row},a) {
  if (a.headwear!=='none') {
    const [hi,base,shade,edge] = tonesFor(a.headwearColor);
    if (a.headwear==='cap') {
      oval(edge,0,-13,17,10);
      oval(base,0,-13,16,9);
      poly(shade,4,-22,12,-20,16,-15,16,-9,10,-10,8,-18);
      line(hi,-14,-14,-12,-17,-8,-20,-5,-21);
      line(edge,0,-22,1,-20,2,-11);
      row(edge,-23,-2,2);
    }
    const brim = ['cap','visor'].includes(a.headwear);
    const w = brim ? 19 : 16;
    poly(edge,-w,-10,-11,-12,10,-12,w,-10,w,-5,11,-6,-11,-6,-w,-5);
    poly(base,1-w,-9,-10,-11,10,-11,w-1,-9,w-1,-6,10,-7,-10,-7,1-w,-6);
    line(hi,2-w,-9,-10,-11,7,-11);
    if (brim) line(shade,-18,-7,-10,-8,10,-8,18,-7);
    if (a.headwear==='bandTails') {
      poly(edge,-15,-9,-20,-5,-25,-4,-21,-2,-24,5,-18,2,-16,-3);
      line(base,-16,-7,-19,-4,-22,-4); line(hi,-17,-5,-20,0,-22,2);
    }
  }
  if (a.glasses==='none') return;
  row(ink,-1,-2,2);
  for (const s of sides) {
    row(ink,-2,Math.min(12*s,16*s),Math.max(12*s,16*s));
    if (a.glasses==='round') {
      for (let y=-5;y<=5;y++) {
        const dx=[2,3,4,5,5,5,5,5,4,3,2][y+5];
        dot(ink,7*s-dx,y); dot(ink,7*s+dx,y);
        if (Math.abs(y)===5) row(ink,y,7*s-2,7*s+2);
      }
      line(white,7*s-4,-2,7*s-3,-3);
    } else {
      poly(ink,s,-3,s*14,-3,s*12,3,s*5,4,s*2,2);
      poly([52,62,85],s*2,-2,s*12,-2,s*11,0,s*4,2);
      line([134,202,222],s*7,-2,s*4,1);
      dot(white,s*8,-2);
    }
  }
}

const cache = new Map();
export function portraitUrl(a, stage) {
  const key = JSON.stringify([a,stage]);
  if (cache.has(key)) return cache.get(key);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  canvas.getContext('2d').putImageData(new ImageData(portraitPixels(a,stage),SIZE,SIZE),0,0);
  const url = canvas.toDataURL('image/png');
  if (cache.size >= 128) cache.delete(cache.keys().next().value);
  cache.set(key,url);
  return url;
}
