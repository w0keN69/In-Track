// Pixel art for the things the runner can hold (the "In hand" section of the Shop).
//
// Every item is a small picture that is moved to the hand nearest to us on each
// of the 6 run frames. avatar.js paints it just before that arm, so the
// fingers close around it by themselves.

import {propPixels} from './collectionArt.js';
import {tonesFor, INK} from '../../services/avatar.js';

/** Centre of the near fist on each run frame (the same for all 5 body stages). */
export const GRIP = [[45, 52], [55, 49], [62, 39], [62, 31], [62, 41], [45, 59]];

// Letters used in the pictures below. '.' is see-through.
const INKS = {
  a: '#1FCEE3', I: '#98FBFF', k: '#1A1C22', d: '#2A2C36', g: '#8A8F9E', w: '#FFFFFF', c: '#F5F0EB',
  s: '#173A8C', b: '#2F6BF0', n: '#3BA55C', m: '#24703C', y: '#FFC93C', o: '#F26B1D',
  r: '#E8380D', R: '#C2163A', P: '#FF5F7E', D: '#8B0F2A',
  t: '#B0763C', T: '#E3B98A', h: '#D09A5C'
};

// `grip` = the spot in the picture (column, row) that sits in the fist.
const PHONE = {
  grip: [4, 13],
  rows: [
    '.gggggggg.',
    'gddddddddg',
    'gdssssssdg',
    'gdnswwwsdg',
    'gdssssssdg',
    'gdnswwssdg',
    'gdssssssdg',
    'gdyswwwsdg',
    'gdssssssdg',
    'gdbbbbbbdg',
    'gdssssssdg',
    'gddddddddg',
    'gddddddddg',
    'gddddddddg',
    'gddddddddg',
    '.gggggggg.'
  ]
};

const ROSE = {
  grip: [5, 17],
  rows: [
    '...PPPP....',
    '..PRRRPPP..',
    '.PRRDDRRPP.',
    'PRRDPPDRRP.',
    'PRDPRRPDRR.',
    'RRDPRDDDRR.',
    'RRRDDDRRRD.',
    '.RRRRRRRD..',
    '..DRRRDD...',
    '...mnnm....',
    '..n.mn.....',
    '....mn..nn.',
    '....mn.nnm.',
    '.nn.mnnnm..',
    '.mnnmnm....',
    '..mmmn.....',
    '....mn.....',
    '....mn.....',
    '....mn.....',
    '....mn.....',
    '....mn.....',
    '....mn.....'
  ]
};

const TEDDY = {
  grip: [2, 1],                       // held by one paw, so it dangles along
  rows: [
    '.hhh...............',
    '.hht...............',
    '.hht..hhh.....hhh..',
    '.hht.hhTTh...hTTht.',
    '.hht.hTThhhhhhhTht.',
    '.hht..hhhhhhhhhht..',
    '.hht.hhhhhhhhhhhht.',
    '.hht.hhkkhhhhkkhht.',
    '.hht.hhkkhTTTkkhht.',
    '.hhthhPhhTTkTThPht.',
    '..hhhhhhhTTTTThhht.',
    '..hhhhhhhhTTThhht..',
    '...hhhrrhhhhhrrt...',
    '....hhrrrryrrrrhh..',
    '....hhrrhhhhrrthhh.',
    '....hhhhTTTThhthhht',
    '....hhhTTTTTThht.ht',
    '....hhhTTTTTThht...',
    '....hhhhTTTThhht...',
    '....hhhhhhhhhhtt...',
    '...hhhhht.hhhhht...',
    '...hTTht...hTTht...',
    '...hhhtt...hhhtt...'
  ]
};

/** Boombox: the speakers beat with the stride. */
function boombox(k) {
  const beat = k % 3 === 0;           // both feet land on frames 0 and 3
  const cone = beat
    ? ['.yyyyy.', 'ykkkkky', 'ykoookY', 'ykowokY', 'ykoookY', 'ykkkkky', '.yyyyy.']
    : ['.ggggg.', 'gkkkkkg', 'gkdddkg', 'gkdodkg', 'gkdddkg', 'gkkkkkg', '.ggggg.'];
  const c = cone.map(row => row.replace('Y', 'y'));
  const bars = [[2, 4, 1, 3], [4, 2, 3, 1], [1, 3, 4, 2]][k % 3];         // little level meter
  const meter = level => bars.map(b => b >= level ? (level > 3 ? 'r' : level > 2 ? 'y' : 'n') : 'k').join('');
  return {
    grip: [13, 1],
    rows: [
      '.....ggggggggggggggggg.....',
      '....ggggggggggggggggggg....',
      '....gg...............gg....',
      '....gg...............gg....',
      'rrrrrrrrrrrrrrrrrrrrrrrrrrr',
      'rcccccccccccccccccccccccccr',
      'rrrrrrrrrrrrrrrrrrrrrrrrrrr',
      'r' + c[0].replaceAll('.', 'r') + 'rrkkkkkkkrr' + c[0].replaceAll('.', 'r') + 'r',
      'r' + c[1] + 'rrk' + meter(4) + 'kkrr' + c[1] + 'r',
      'r' + c[2] + 'rrk' + meter(3) + 'kkrr' + c[2] + 'r',
      'r' + c[3] + 'rrk' + meter(2) + 'kkrr' + c[3] + 'r',
      'r' + c[4] + 'rrk' + meter(1) + 'kkrr' + c[4] + 'r',
      'r' + c[5] + 'rrkkkkkkkrr' + c[5] + 'r',
      'r' + c[6].replaceAll('.', 'r') + 'rrcrycrcrrr' + c[6].replaceAll('.', 'r') + 'r',
      'rrrrrrrrrrrrrrrrrrrrrrrrrrr'
    ],
    extra: [[15 - k, -3 - ((k + 3) % 6) * 2]]      // a music note that floats up in front
  };
}
const NOTE = [[0, 0], [1, 0], [0, 1], [1, 1], [2, -4], [2, -3], [2, -2], [2, -1], [2, 0], [3, -4], [4, -3]];

// Centre the taped grip on the near fist. Tip the baton forward as the arm rises.
function relayBaton(k) {
  const lean = [3, 2, 2, 3, 2, 3][k];
  const bands = ['yyyy', 'owwr', 'owwr', 'orrr', 'orrr', 'yyyy', 'orrr', 'orrr',
    'orrr', 'orrr', 'orrr', 'orrr', 'DDDD', 'DDDD', 'DDDD', 'owwr', 'orrr', 'yyyy'];
  return {grip: [2, 12], rows: bands.map((row, y) =>
    '.'.repeat(Math.max(0, Math.round((12 - y) * lean / 8))) + row)};
}

// Keep each handle centred on the fist as it swings.
const RANK_PROPS = {
  coolflask: {grip: [4,10], rows: [
    '...sss...','...III...','..rrrrr..','..sssss..','.aIIIIaa.','aIIaaaaaa',
    'aIIaaaaaa','aIaaaaaaa','sssswssss','sswwwwwss','sssswssss','aaaaaaaab',
    'aIIIIaaab','aaaaaaaaa','.sssssss.'
  ]},
  pacelight: {grip: [5,12], rows: [
    '.....y.....','..wwwwwww..','.yyyyyyyyy.','ooooooooooo','ooooooooooo',
    'ddddddddddd','.ddddddddd.','..ddddddd..','...rrrrr...','...rorrr...',
    '...rorrr...','...wwwww...','...rorrr...','...rorrr...','...ddddd...'
  ]},
  suntorch: {grip: [5,14], rows: [
    '......r....','.....or....','....oor..r.','.r.roooror.','.oroyoooor.',
    '.oooyyyyoor','..oyywwyo..','..oyyyyyo..','.yyyyyyyyy.','..kkkkkkk..',
    '...kkkkk...','....yyy....','....DDD....','....www....','....DDD....',
    '....DDD....','....www....','....yyy....','.....y.....'
  ]},
  championcup: {grip: [8,12], rows: [
    '...yyyyyyyyyyy...','yyyoowwwyyyyyoyyy','y..oywyyyyyyyo..y','y..oywywwyyyyo..y',
    'y..oywywwyyyyo..y','yy..oyyyyyyyo..yy','.yyyyoyyyyyoyyyy.',
    '.....ooyyyoo.....','......ooyoo......','.......yyy.......','.......ywy.......',
    '.......ywy.......','.......yyy.......','......ooooo......','....oyyyyyyyo....','....kkkkkkkkk....'
  ]}
};
const PICTURES = {relaybaton: relayBaton, phone: () => PHONE, rose: () => ROSE, teddy: () => TEDDY, boombox};

/** Vaulting pole: a long striped pole that tilts up in front, steadier than the hand. */
function polePixels([gx, gy], out) {
  const slope = (18 + (gy - 31) * 0.55 - gy) / (94 - gx);
  for (let x = Math.max(2, gx - 40); x <= 93; x++) {
    const y = Math.round(gy + (x - gx) * slope);
    const from = x - gx + 60;
    const c = x > 90 || x < gx - 37 ? '#2A2C36' : Math.abs(x - gx) < 8 ? '#F5F0EB' : Math.floor(from / 8) % 2 ? '#E8380D' : '#FFC93C';
    const t = tonesFor(c);
    out.set(x + ',' + y, t[0]);
    out.set(x + ',' + (y + 1), t[1]);
    out.set(x + ',' + (y + 2), t[2]);
  }
}

/** Paint what is held on frame k; put(x, y, rgb, tag) sets a pixel. */
export function paintHeld(id, k, put, tag, clearGlasses = false) {
  if (propPixels(id, k, GRIP[k], put, tag)) return;
  const [gx, gy] = GRIP[k];
  const pixels = new Map();           // 'x,y' -> colour
  if (id === 'pole') polePixels(GRIP[k], pixels);
  const picture = RANK_PROPS[id] || PICTURES[id]?.(k);
  if (picture) {
    // Angle the top forward on the upswing to clear the face and glasses.
    const lean = clearGlasses && (id === 'phone' || id === 'rose')
      ? [.05, .26, .91, .97, .42, .08][k]
      : RANK_PROPS[id] ? [0, .15, .68, .55, .3, .05][k] : 0;
    picture.rows.forEach((row, y) => [...row].forEach((letter, x) => {
      const dx = Math.round((picture.grip[1] - y) * lean);
      if (INKS[letter]) pixels.set((gx + x - picture.grip[0] + dx) + ',' + (gy + y - picture.grip[1]), tonesFor(INKS[letter])[1]);
    }));
    for (const [nx, ny] of picture.extra || []) for (const [x, y] of NOTE) pixels.set((gx + nx + x) + ',' + (gy + ny + y), [255, 201, 60]);
  }
  // Its own dark edge first, so it stands out in front of the body too.
  for (const key of pixels.keys()) {
    const [x, y] = key.split(',').map(Number);
    for (const [ex, ey] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) if (!pixels.has(ex + ',' + ey)) put(ex, ey, INK, tag);
  }
  for (const [key, rgb] of pixels) put(...key.split(',').map(Number), rgb, tag);
}

/** The item without the hand, in the middle of a w x h tile. The pole is far too long, so its middle fills the tile. */
export function drawHeld(g, id, w, h) {
  const dots = [];
  paintHeld(id, 0, (x, y, rgb) => dots.push([x, y, rgb]));
  const xs = dots.map(d => d[0]), ys = dots.map(d => d[1]);
  const left = Math.round((w - Math.min(...xs) - Math.max(...xs) - 1) / 2), top = Math.round((h - Math.min(...ys) - Math.max(...ys) - 1) / 2);
  for (const [x, y, [r, green, b]] of dots) {
    g.fillStyle = `rgb(${r},${green},${b})`;
    g.fillRect(x + left, y + top, 1, 1);
  }
}
