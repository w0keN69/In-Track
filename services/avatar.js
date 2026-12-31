// Character creator: pure rules for the player's own pixel runner. No DOM,
// safe to import under Node (tests).
//
// How the character is drawn (see ui/runner/avatar.js for the canvas side):
//   The approved runner art was exported as LAYERS (public/runner/parts/*.png).
//   Layer pixels hold keys, not colours: red = material (skin, hair, top, ...),
//   green = tone (highlight, base, shadow, line, ...). tonesFor() turns any
//   colour the player picks into those tones with the same maths the art
//   script used, so a custom colour gets the same shading as the original.
//   layerPlan() says which layer rows to stack, in draw order, for one
//   character, look and body stage. faceDots() adds the eyes, brows, mouth,
//   facial hair and extras as exact pixels on top.
//
// Saved shape: data.runner.avatar (null until the player has made one).
// Signed in it follows the account (services/runnerSync.js).

// ---------------------------------------------------------------------------
// Options shown in the creator
// ---------------------------------------------------------------------------

/** Ready-made colour swatches. Every colour field also takes a custom colour. */
export const SWATCHES = {
  skin: ['#F6D3B3', '#EDB98A', '#E3AE82', '#C98559', '#B87146', '#9A5B34', '#7E4A2A', '#5C3420', '#3E2216'],
  hair: ['#1E120C', '#3B2015', '#4A2218', '#7A4A24', '#B0662C', '#D9A441', '#F2D27A', '#F4EEE6', '#8A8F9E', '#C23A2B', '#2F6BF0', '#D9468F', '#3BA55C'],
  eyes: ['#1A0806', '#4A2A14', '#2F6BF0', '#3BA55C', '#6B7A8F', '#8A5A2B'],
  kit: ['#E8501E', '#E8380D', '#8B0F0A', '#F5A623', '#F26B1D', '#2A0B0A', '#1A1C22', '#F5F0EB', '#2F6BF0', '#173A8C', '#3BA55C', '#7A3FB8', '#D9468F', '#8A8F9E']
};

export const FACE_SHAPES = [
  {id: 'oval', name: 'Oval'}, {id: 'round', name: 'Round'}, {id: 'square', name: 'Square'},
  {id: 'long', name: 'Long'}, {id: 'sharp', name: 'Sharp'}
];
export const EYES = [
  {id: 'focused', name: 'Focused'}, {id: 'wide', name: 'Wide'}, {id: 'happy', name: 'Happy'},
  {id: 'calm', name: 'Calm'}, {id: 'lashes', name: 'Lashes'}, {id: 'almond', name: 'Almond'}
];
export const BROWS = [
  {id: 'focused', name: 'Focused'}, {id: 'flat', name: 'Flat'}, {id: 'raised', name: 'Raised'},
  {id: 'thick', name: 'Thick'}, {id: 'arch', name: 'Arched'}, {id: 'none', name: 'None'}
];
export const NOSES = [{id: 'small', name: 'Small'}, {id: 'button', name: 'Button'}, {id: 'pointed', name: 'Pointed'}, {id: 'broad', name: 'Broad'}];
export const MOUTHS = [
  {id: 'determined', name: 'Determined'}, {id: 'smile', name: 'Smile'}, {id: 'grin', name: 'Grin'},
  {id: 'calm', name: 'Calm'}, {id: 'smirk', name: 'Smirk'}, {id: 'tongue', name: 'Tongue out'}
];
export const FACIAL_HAIR = [
  {id: 'none', name: 'None'}, {id: 'stubble', name: 'Stubble'}, {id: 'moustache', name: 'Moustache'},
  {id: 'goatee', name: 'Goatee'}, {id: 'beard', name: 'Full beard'}
];
export const GLASSES = [{id: 'none', name: 'None'}, {id: 'round', name: 'Round'}, {id: 'shades', name: 'Sport shades'}];
export const HAIR_STYLES = [
  {id: 'buzz', name: 'Buzz cut'}, {id: 'waves', name: 'Waves'}, {id: 'middle', name: 'Middle part'},
  {id: 'fringe', name: 'Fringe'}, {id: 'locs', name: 'Locs'}, {id: 'braids', name: 'Braids'},
  {id: 'coils', name: 'Coils'}, {id: 'afro', name: 'Afro'}, {id: 'short', name: 'Short'},
  {id: 'swept', name: 'Swept'}, {id: 'spiky', name: 'Spiky'}, {id: 'mohawk', name: 'Mohawk'},
  {id: 'mullet', name: 'Mullet'},
  {id: 'lowtail', name: 'Low tail'}, {id: 'puffs', name: 'Ponytail'}, {id: 'bun', name: 'Top bun'},
  {id: 'bob', name: 'Bob'}, {id: 'long', name: 'Long'}, {id: 'bald', name: 'Bald'}
];
export const HEADWEAR = [
  {id: 'none', name: 'None'}, {id: 'band', name: 'Headband'}, {id: 'bandTails', name: 'Band + tails'},
  {id: 'cap', name: 'Cap'}, {id: 'visor', name: 'Visor'}
];
export const TOPS = [{id: 'singlet', name: 'Singlet'}, {id: 'tee', name: 'T-shirt'}];
export const TOP_DESIGNS = [{id: 'plain', name: 'Plain'}, {id: 'stripe', name: 'Stripe'}, {id: 'bib', name: 'Race bib'}];
export const BOTTOMS = [{id: 'race', name: 'Racing shorts'}, {id: 'shorts', name: 'Shorts'}, {id: 'tights', name: 'Half tights'}];

/** The default character: the approved v12 look (Tiaan's own design). */
export function defaultAvatar() {
  return {
    skin: '#C98559',
    face: 'oval', eyes: 'focused', eyeColor: '#1A0806', brows: 'focused', nose: 'small',
    mouth: 'determined', facialHair: 'none', glasses: 'none', freckles: false, blush: false,
    hair: 'lowtail', hairColor: '#4A2218',
    headwear: 'none', headwearColor: '#F5A623',
    top: 'singlet', topColor: '#E8501E', topDesign: 'plain', topStripeColor: '#F5A623',
    bottoms: 'shorts', shortsColor: '#2A0B0A', waistColor: '#3C110D', shortStripe: true, shortStripeColor: '#E0A030',
    socks: false, sockColor: '#F5F0EB',
    shoeColor: '#F2EEE8', soleColor: '#8B1A12', shoeStripe: true, shoeStripeColor: '#BC512B', spikes: false,
    wristband: false, wristColor: '#F5F0EB'
  };
}

const ids = list => list.map(o => o.id);
const CHOICES = {
  face: ids(FACE_SHAPES), eyes: ids(EYES), brows: ids(BROWS), nose: ids(NOSES), mouth: ids(MOUTHS),
  facialHair: ids(FACIAL_HAIR), glasses: ids(GLASSES), hair: ids(HAIR_STYLES), headwear: ids(HEADWEAR),
  top: ids(TOPS), topDesign: ids(TOP_DESIGNS), bottoms: ids(BOTTOMS)
};
const COLOURS = ['skin', 'eyeColor', 'hairColor', 'headwearColor', 'topColor', 'topStripeColor', 'shortsColor',
  'waistColor', 'shortStripeColor', 'sockColor', 'shoeColor', 'soleColor', 'shoeStripeColor', 'wristColor'];
const SWITCHES = ['freckles', 'blush', 'shortStripe', 'socks', 'shoeStripe', 'spikes', 'wristband'];

/** Fields the creator may set, and what kind each is. Used by the creator's form handler. */
export const FIELD_KIND = Object.fromEntries([
  ...Object.keys(CHOICES).map(k => [k, 'choice']),
  ...COLOURS.map(k => [k, 'colour']),
  ...SWITCHES.map(k => [k, 'switch'])
]);

/** A colour as #RRGGBB (upper case), or null if it is not a colour. */
export function cleanHex(value) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(value ?? '').trim());
  return m ? '#' + m[1].toUpperCase() : null;
}

/** Repair any saved character into the current shape. Unknown values fall back to the default. Never throws. */
export function normalizeAvatar(raw) {
  const a = defaultAvatar();
  if (!raw || typeof raw !== 'object') return a;
  for (const [key, list] of Object.entries(CHOICES)) if (list.includes(raw[key])) a[key] = raw[key];
  for (const key of COLOURS) a[key] = cleanHex(raw[key]) || a[key];
  for (const key of SWITCHES) if (typeof raw[key] === 'boolean') a[key] = raw[key];
  return a;
}

/** Change one field, if the value is allowed. Returns a new avatar (the old one is left alone). */
export function setAvatarField(avatar, key, value) {
  const a = normalizeAvatar(avatar);
  const kind = FIELD_KIND[key];
  if (kind === 'choice' && CHOICES[key].includes(value)) a[key] = value;
  if (kind === 'colour' && cleanHex(value)) a[key] = cleanHex(value);
  if (kind === 'switch') a[key] = value === true || value === 'true' || value === 'on';
  return a;
}

/** A random character. `rand` is a () => [0, 1) function (Math.random by default; tests pass their own). */
export function randomAvatar(rand = Math.random) {
  const pick = list => list[Math.floor(rand() * list.length) % list.length];
  const kit = SWATCHES.kit;
  const a = defaultAvatar();
  for (const [key, list] of Object.entries(CHOICES)) a[key] = pick(list);
  // keep the face readable: extras are less common than plain
  if (rand() < 0.6) a.facialHair = 'none';
  if (rand() < 0.7) a.glasses = 'none';
  if (rand() < 0.6) a.headwear = 'none';
  a.skin = pick(SWATCHES.skin);
  a.hairColor = pick(SWATCHES.hair);
  a.eyeColor = pick(SWATCHES.eyes);
  for (const key of ['headwearColor', 'topColor', 'topStripeColor', 'shortsColor', 'waistColor', 'shortStripeColor',
    'sockColor', 'soleColor', 'shoeStripeColor', 'wristColor']) a[key] = pick(kit);
  a.shoeColor = rand() < 0.5 ? '#F5F0EB' : pick(kit);
  for (const key of SWITCHES) a[key] = rand() < 0.4;
  return a;
}

// ---------------------------------------------------------------------------
// Looks: Club, Pro and Blaze swap your kit for theirs; your face, skin and hair stay.
// (Kits copied from the approved runner art, runner3.py RUNNERS.)
// ---------------------------------------------------------------------------

export const LOOK_KITS = {
  club: {
    top: 'singlet', topColor: '#E8380D', topDesign: 'bib', bottoms: 'race', shortsColor: '#5A0C08', waistColor: '#F5A623',
    shortStripe: true, shortStripeColor: '#F5A623', socks: true, sockColor: '#F5F0EB', shoeColor: '#F5F0EB',
    soleColor: '#E8380D', shoeStripe: true, shoeStripeColor: '#E8380D', spikes: false, wristband: false,
    headwear: 'band', headwearColor: '#F5A623'
  },
  pro: {
    top: 'singlet', topColor: '#8B0F0A', topDesign: 'stripe', topStripeColor: '#F5A623', bottoms: 'tights',
    shortsColor: '#1A1C22', waistColor: '#F26B1D', shortStripe: true, shortStripeColor: '#F26B1D', socks: false,
    shoeColor: '#F26B1D', soleColor: '#2A0A08', shoeStripe: true, shoeStripeColor: '#F5F0EB', spikes: true,
    wristband: true, wristColor: '#F5F0EB', trail: 'streaks'
  },
  blaze: {
    top: 'singlet', topColor: '#F5A623', topDesign: 'stripe', topStripeColor: '#8B0F0A', bottoms: 'tights',
    shortsColor: '#E8380D', waistColor: '#8B0F0A', shortStripe: true, shortStripeColor: '#F5A623', socks: false,
    shoeColor: '#F5F0EB', soleColor: '#E8380D', shoeStripe: true, shoeStripeColor: '#F5A623', spikes: true,
    wristband: true, wristColor: '#8B0F0A', headwear: 'bandTails', headwearColor: '#E8380D', trail: 'flame'
  }
};

/** The character as worn for a look: Rookie = your own kit; other looks put their kit on you. */
export function dressFor(avatar, look) {
  const a = normalizeAvatar(avatar);
  const kit = LOOK_KITS[look];
  return kit ? {...a, ...kit} : {...a, trail: null};
}

// ---------------------------------------------------------------------------
// Colour maths (same as runner3.py ramp(), so shading matches the art exactly)
// ---------------------------------------------------------------------------

const RIM = [255, 205, 120];
const SHADE = [70, 10, 14];
export const INK = [28, 8, 6];

const mix = (a, b, t) => a.map((v, i) => Math.trunc(v * (1 - t) + b[i] * t));
export const hexToRgb = hex => {
  const h = cleanHex(hex) || '#000000';
  return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
};

/** The 8 tones for one colour, in the order the layer keys use (see TONES in parts.json). */
export function tonesFor(hex) {
  const b = hexToRgb(hex);
  const hi = mix(b, RIM, 0.42), sh = mix(b, SHADE, 0.45), line = mix(b, INK, 0.7);
  return [hi, b, sh, line, mix(b, RIM, 0.2), sh, mix(sh, SHADE, 0.5), mix(sh, line, 0.4)];
}

/** Material name -> colour for a dressed character (material names come from parts.json). */
export function materialColours(a) {
  return {
    skin: a.skin, hair: a.hairColor, top: a.topColor, topStripe: a.topStripeColor, shorts: a.shortsColor,
    waist: a.waistColor, shortStripe: a.shortStripeColor, sock: a.sockColor, shoe: a.shoeColor, sole: a.soleColor,
    shoeStripe: a.shoeStripeColor, band: a.headwearColor, wrist: a.wristColor,
    bib: '#F5F0EB', bibInk: '#2A0A08', spike: '#5A5A60'
  };
}

// ---------------------------------------------------------------------------
// Layer plan: which rows of which layer sheets to stack, in draw order
// ---------------------------------------------------------------------------

/** Body stages (0 Starter .. 4 Defined) that get fuller cheeks, as in the approved art. */
export const SOFT_STAGES = [0, 1];

/**
 * [[layerName, rowLabel], ...] bottom to top for a dressed character `a`
 * (from dressFor) at body `stage`. Row labels match parts.json.
 */
export function layerPlan(a, stage) {
  const s = Math.max(0, Math.min(4, Math.round(Number(stage) || 0)));
  const arm = `sleeve${a.top === 'tee' ? 1 : 0}-wrist${a.wristband ? 1 : 0}-stage${s}`;
  const leg = `${a.bottoms}-sock${a.socks ? 1 : 0}-stage${s}`;
  const plan = [['armFar', arm]];
  const legLayers = side => {
    plan.push([side, leg]);
    if (a.shortStripe) plan.push([side + 'Stripe', leg]);
    if (a.shoeStripe) plan.push([side + 'ShoeStripe', leg]);
    if (a.spikes) plan.push([side + 'Spikes', leg]);
  };
  legLayers('legFar');
  plan.push(['torso', `stage${s}`]);
  if (a.topDesign === 'stripe') plan.push(['torsoStripe', `stage${s}`]);
  if (a.topDesign === 'bib') plan.push(['torsoBib', `stage${s}`]);
  plan.push(['waist', `stage${s}`]);
  legLayers('legNear');
  plan.push(['head', `${a.face}-soft${SOFT_STAGES.includes(s) ? 1 : 0}`]);
  plan.push(['FACE', '']);                     // marker: eyes, mouth, facial hair go here
  plan.push(['hair', a.hair]);                 // 'bald' has its own row (a shine on the skull)
  if (a.headwear !== 'none') plan.push(['headwear', a.headwear]);
  plan.push(['GLASSES', '']);                  // marker: glasses sit over hair at the temple
  plan.push(['armNear', arm]);
  return plan;
}

// ---------------------------------------------------------------------------
// Face details: exact pixels relative to the head anchor (fx, fy) of each frame.
// The anchor is the head centre in cell pixels (parts.json "anchors"). The
// runner faces right. Colours are names resolved by the canvas code:
//   'skinLine', 'skinSh', 'skinBase', 'hairBase', 'hairSh', 'hairLine', 'stubble', or '#RRGGBB'.
// ---------------------------------------------------------------------------

const EYE_WHITE = '#F5F0EB';
const MOUTH_DARK = '#3A0805';

/**
 * Pixels for the face of character `a` on a frame. `open` = mouth open on this
 * frame (breathing on the push-off). Returns [{x, y, c}] in cell pixels.
 * `jaw` is an optional function (x, y) -> true if the head layer has skin there;
 * facial hair uses it to follow the chosen face shape.
 */
export function faceDots(a, fx, fy, open, jaw = () => true) {
  const out = [];
  const dot = (x, y, c) => out.push({x: fx + x, y: fy + y, c});
  const ex = a.face === 'long' ? 3 : 4;
  const mx = ex + 1;
  const tip = a.face === 'long' ? 6 : ['square', 'round'].includes(a.face) ? 8 : 7;
  const lip = a.face === 'long' ? 5 : 4;

  // facial hair first, so the mouth sits on top of a beard
  const fh = a.facialHair;
  if (fh === 'beard' || fh === 'stubble') {
    // jaw pixels within 2 px of the chin or the front of the face (the neck below stays bare),
    // Stubble is the same shape, every other pixel, lighter.
    const nearEdge = (x, y) => !jaw(fx + x, fy + y + 2) || !jaw(fx + x + 2, fy + y) || !jaw(fx + x + 1, fy + y + 1);
    for (let y = 2; y <= 10; y++) for (let x = -2; x <= 7; x++) {
      if (!jaw(fx + x, fy + y)) continue;
      const jawline = (y < 6 || x >= 0) && (x < 1 || y >= lip) && nearEdge(x, y);
      if (!jawline) continue;
      if (fh === 'stubble') { if ((x + y) % 2 === 0) dot(x, y, 'stubble'); }
      else dot(x, y, (x + y) % 4 === 0 ? 'hairSh' : 'hairBase');
    }
  }
  if (fh === 'moustache') for (let x = mx-2; x <= tip-1; x++) dot(x, lip-1, x === mx-2 ? 'hairSh' : 'hairBase');
  if (fh === 'goatee') {
    for (let x = mx-1; x <= mx+1; x++) for (let y = lip+1; y <= lip+3; y++) if (jaw(fx + x, fy + y)) dot(x, y, 'hairBase');
    dot(mx, lip-1, 'hairSh'); dot(mx+1, lip-1, 'hairSh');
  }

  // eyes
  const pupil = a.eyeColor;
  switch (a.eyes) {
    case 'almond':
      dot(ex-2,-1,'skinLine'); dot(ex-1,-1,EYE_WHITE); dot(ex-1,0,EYE_WHITE);
      dot(ex,-1,pupil); dot(ex,0,pupil); dot(ex+1,-1,'skinLine');
      break;
    case 'wide':
      dot(ex-2,-1,EYE_WHITE); dot(ex+1,-1,EYE_WHITE); dot(ex,-3,'skinLine');
      dot(ex - 1, -2, EYE_WHITE); dot(ex - 1, -1, EYE_WHITE); dot(ex - 1, 0, EYE_WHITE);
      dot(ex, -2, EYE_WHITE); dot(ex, -1, pupil); dot(ex, 0, pupil);
      break;
    case 'happy':
      dot(ex - 1, 0, pupil); dot(ex, -1, pupil); dot(ex + 1, 0, pupil);
      break;
    case 'calm':
      dot(ex - 1, -1, 'skinLine'); dot(ex, -1, 'skinLine');
      dot(ex - 1, 0, EYE_WHITE); dot(ex, 0, pupil);
      break;
    case 'lashes':
      dot(ex - 1, -1, EYE_WHITE); dot(ex - 1, 0, EYE_WHITE); dot(ex, -1, pupil); dot(ex, 0, pupil);
      dot(ex + 1, -2, pupil); dot(ex + 1, -1, pupil);
      break;
    default:        // focused (v12)
      dot(ex - 1, -1, EYE_WHITE); dot(ex - 1, 0, EYE_WHITE); dot(ex, -1, pupil); dot(ex, 0, pupil);
  }

  // brows
  switch (a.brows) {
    case 'arch':
      dot(ex-3,-3,'hairLine'); dot(ex-2,-4,'hairLine'); dot(ex-1,-4,'hairLine'); dot(ex,-3,'hairLine');
      break;
    case 'flat': dot(ex - 2, -3, 'skinLine'); dot(ex - 1, -3, 'skinLine'); dot(ex, -3, 'skinLine'); break;
    case 'raised': dot(ex - 2, -3, 'skinLine'); dot(ex - 1, -4, 'skinLine'); dot(ex, -4, 'skinLine'); break;
    case 'thick':
      dot(ex - 2, -3, 'hairLine'); dot(ex - 1, -3, 'hairLine'); dot(ex, -3, 'hairLine');
      dot(ex - 1, -4, 'hairLine'); dot(ex, -4, 'hairLine');
      break;
    case 'none': break;
    default: dot(ex - 2, -3, 'skinLine'); dot(ex - 1, -3, 'skinLine'); dot(ex, -2, 'skinLine');   // focused (v12)
  }

  // The nose changes the silhouette too.
  dot(tip, 1, 'skinBase');
  if (a.nose === 'button') {
    dot(tip,0,'skinBase'); dot(tip+1,1,'skinBase'); dot(tip,2,'skinSh');
  } else if (a.nose === 'pointed') {
    dot(tip,-1,'skinBase'); dot(tip,0,'skinBase'); dot(tip+1,0,'skinBase');
    dot(tip+1,1,'skinBase'); dot(tip+2,1,'skinBase'); dot(tip,2,'skinLine');
  } else if (a.nose === 'broad') {
    dot(tip-1,0,'skinBase'); dot(tip,0,'skinBase'); dot(tip+1,1,'skinBase');
    dot(tip+1,2,'skinSh'); dot(tip,2,'skinSh'); dot(tip-1,2,'skinLine');
  }

  if (a.blush) { dot(ex-2, 2, '#E8806A'); dot(ex-1, 2, '#E8806A'); }
  if (a.freckles) {
    dot(ex-3, 1, 'skinSh'); dot(ex-1, 1, 'skinSh'); dot(ex-2, 2, 'skinSh'); dot(ex, 2, 'skinSh');
  }
  const mouth = (x, y, c) => dot(mx+x, lip+y, c);
  switch (a.mouth) {
    case 'smile':
      mouth(-2,-1,'skinLine'); mouth(-1,0,'skinLine'); mouth(0,0,'skinLine'); mouth(1,-1,'skinLine');
      break;
    case 'grin':
      for (let j=-2; j<=1; j++) { mouth(j,0,EYE_WHITE); mouth(j,1,MOUTH_DARK); }
      mouth(-2,-1,MOUTH_DARK);
      break;
    case 'calm': mouth(0,0,'skinSh'); mouth(1,0,'skinLine'); break;
    case 'smirk':
      mouth(-2,-1,'skinLine'); mouth(-1,-1,'skinLine'); mouth(0,0,'skinLine'); mouth(1,0,'skinLine');
      break;
    case 'tongue':
      mouth(-1,0,MOUTH_DARK); mouth(0,0,MOUTH_DARK); mouth(1,0,MOUTH_DARK);
      mouth(0,1,'#D9465A'); mouth(1,1,'#D9465A'); mouth(2,1,'#D9465A');
      break;
    default:
      mouth(-1,0,'skinLine'); mouth(0,0,'skinLine'); mouth(1,0,'skinLine');
      if (open) { mouth(0,1,MOUTH_DARK); mouth(1,1,MOUTH_DARK); }
  }
  return out;
}

/** Glasses pixels (drawn over the hair so the arm shows at the temple). */
export function glassesDots(a, fx, fy) {
  const out = [];
  const dot = (x, y, c) => out.push({x: fx + x, y: fy + y, c});
  if (a.glasses === 'round') {
    const frame = '#1A0806';
    for (const [x, y] of [[2, -2], [3, -2], [4, -2], [5, -2], [2, 1], [3, 1], [4, 1], [5, 1], [1, -1], [1, 0], [6, -1], [6, 0]]) dot(x, y, frame);
    for (let x = -3; x <= 0; x++) dot(x, -1, frame);       // arm back to the ear
  }
  if (a.glasses === 'shades') {
    for (let x = 1; x <= 6; x++) { dot(x, -2, '#1A1C22'); dot(x, -1, '#1A1C22'); dot(x, 0, x === 5 ? '#F26B1D' : '#2A2C36'); }
    dot(4, -1, '#6B7A8F'); dot(5, -1, '#F5A623');            // lens shine
    for (let x = -3; x <= 0; x++) dot(x, -1, '#1A1C22');
  }
  return out;
}
