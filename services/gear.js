// Gear for the runner: what the Shop sells, what it costs, and what is worn.
// Pure rules without DOM (unit-tested). The pictures are drawn by
// ui/runner/gearArt.js, buying through the account is in services/cloudGear.js.
//
// Saved in data.runner:
//   owned  [id, ...]                     purchased gear and permanent rank rewards
//   worn   {shoes: id|null, kits, ...}   null = what the outfit itself has (your own look or a rank kit)
//
// Gear is for looks only: it never changes stats, XP or coins earned.

/** The four prices. Every section has items at each price, so there is always a next goal. */
export const TIERS = {
  standard: {name: 'Standard', price: 100},
  rare: {name: 'Rare', price: 250},
  epic: {name: 'Epic', price: 500},
  legendary: {name: 'Legendary', price: 1000}
};

/** Shop sections in order. `none` names the "nothing bought" choice. */
export const SLOTS = [
  {id: 'shoes', name: 'Shoes', none: 'Your own shoes'},
  {id: 'kits', name: 'Kits', none: 'Your own kit'},
  {id: 'glasses', name: 'Glasses', none: 'Your own look'},
  {id: 'hats', name: 'Hats', none: 'Your own look'},
  {id: 'trails', name: 'Trails', none: 'Your own trail'},
  {id: 'holdables', name: 'In hand', none: 'Empty hands'}
];

/**
 * Everything for sale. `dress` changes fields of the character (services/avatar.js);
 * shapes and patterns that a colour can't do are painted by id in ui/runner/gearArt.js.
 * Never rename an id: it is what players own.
 */
const item = (id, slot, tier, name, dress = {}) => ({id, slot, tier, name, dress, price: TIERS[tier].price});
// Collection names group individual purchases. Each piece uses the same tier,
// ownership and equipment rules as the rest of the Shop.
const piece = (collection, ...args) => ({...item(...args), collection});

export const GEAR = [
  // Koi Club
  piece('Koi Club', 'reeffins', 'shoes', 'rare', 'Reef Fins', {
    shoeColor: '#037675', soleColor: '#102335', shoeStripe: false, spikes: false
  }),
  piece('Koi Club', 'koicrest', 'kits', 'rare', 'Koi Crest', {
    top: 'singlet', topColor: '#FFFAE4', topDesign: 'plain', bottoms: 'race',
    shortsColor: '#143750', waistColor: '#FF553B', shortStripe: true, shortStripeColor: '#00B5AE'
  }),
  piece('Koi Club', 'lagoonlenses', 'glasses', 'standard', 'Lagoon Lenses'),
  piece('Koi Club', 'reedhat', 'hats', 'rare', 'Reed Hat'),
  piece('Koi Club', 'koistream', 'trails', 'epic', 'Koi Stream'),
  piece('Koi Club', 'foldingfan', 'holdables', 'standard', 'Folding Fan'),
  // Neon Arcade
  piece('Neon Arcade', 'coilkicks', 'shoes', 'epic', 'Coil Kicks', {
    shoeColor: '#7444CE', soleColor: '#171128', shoeStripe: false, spikes: false
  }),
  piece('Neon Arcade', 'byterunner', 'kits', 'epic', 'Byte Runner', {
    top: 'singlet', topColor: '#34235E', topDesign: 'plain', bottoms: 'race',
    shortsColor: '#7444CE', waistColor: '#34235E', shortStripe: true, shortStripeColor: '#E0FF48'
  }),
  piece('Neon Arcade', 'ledshutters', 'glasses', 'rare', 'LED Shutters'),
  piece('Neon Arcade', 'antennacap', 'hats', 'epic', 'Antenna Cap'),
  piece('Neon Arcade', 'pixelburst', 'trails', 'rare', 'Pixel Burst'),
  piece('Neon Arcade', 'gamepad', 'holdables', 'rare', 'Gamepad'),
  // Savanna Sprint
  piece('Savanna Sprint', 'rockhoppers', 'shoes', 'standard', 'Rock Hoppers', {
    shoeColor: '#AD5027', soleColor: '#231522', shoeStripe: false, spikes: false
  }),
  piece('Savanna Sprint', 'leopardprint', 'kits', 'standard', 'Leopard Print', {
    top: 'singlet', topColor: '#EF9025', topDesign: 'plain', bottoms: 'race',
    shortsColor: '#375345', waistColor: '#231522', shortStripe: true, shortStripeColor: '#FFCD53'
  }),
  piece('Savanna Sprint', 'cateyes', 'glasses', 'rare', 'Cat Eyes'),
  piece('Savanna Sprint', 'leopardears', 'hats', 'standard', 'Leopard Ears'),
  piece('Savanna Sprint', 'pawprints', 'trails', 'standard', 'Paw Prints'),
  piece('Savanna Sprint', 'safaricamera', 'holdables', 'epic', 'Safari Camera'),
  // Glacier Dash
  piece('Glacier Dash', 'snowgrips', 'shoes', 'rare', 'Snow Grips', {
    shoeColor: '#2363D4', soleColor: '#101F4A', shoeStripe: false, spikes: false
  }),
  piece('Glacier Dash', 'polarpeaks', 'kits', 'epic', 'Polar Peaks', {
    top: 'singlet', topColor: '#2363D4', topDesign: 'plain', bottoms: 'race',
    shortsColor: '#2363D4', waistColor: '#FF6158', shortStripe: true, shortStripeColor: '#F8FAFF'
  }),
  piece('Glacier Dash', 'icewraps', 'glasses', 'epic', 'Ice Wraps'),
  piece('Glacier Dash', 'furtrapper', 'hats', 'rare', 'Fur Trapper'),
  piece('Glacier Dash', 'snowdrift', 'trails', 'epic', 'Snow Drift'),
  piece('Glacier Dash', 'pocketpenguin', 'holdables', 'rare', 'Pocket Penguin'),
  // Card Trick
  piece('Card Trick', 'twotonespats', 'shoes', 'epic', 'Two-Tone Spats', {
    shoeColor: '#74259A', soleColor: '#1B1226', shoeStripe: false, spikes: false
  }),
  piece('Card Trick', 'acewaistcoat', 'kits', 'rare', 'Ace Waistcoat', {
    top: 'singlet', topColor: '#74259A', topDesign: 'plain', bottoms: 'race',
    shortsColor: '#351B43', waistColor: '#FFCA56', shortStripe: true, shortStripeColor: '#F72B57'
  }),
  piece('Card Trick', 'goldmonocle', 'glasses', 'epic', 'Gold Monocle'),
  piece('Card Trick', 'tophat', 'hats', 'epic', 'Top Hat'),
  piece('Card Trick', 'cardshuffle', 'trails', 'legendary', 'Card Shuffle'),
  piece('Card Trick', 'magicwand', 'holdables', 'epic', 'Magic Wand'),

  item('cushion', 'shoes', 'standard', 'Sky cushions', {shoeColor: '#F5F0EB', soleColor: '#2F6BF0', shoeStripeColor: '#2F6BF0', shoeStripe: true, spikes: false}),
  item('hightop', 'shoes', 'rare', 'Gold high-tops', {shoeColor: '#FFC93C', soleColor: '#F5F0EB', shoeStripeColor: '#8B0F0A', shoeStripe: true, spikes: false}),
  item('winged', 'shoes', 'epic', 'Winged sprinters', {shoeColor: '#F5F0EB', soleColor: '#F5A623', shoeStripeColor: '#F5A623', shoeStripe: true, spikes: false}),
  item('rocket', 'shoes', 'legendary', 'Rocket boots', {shoeColor: '#2A2C36', soleColor: '#E8380D', shoeStripeColor: '#FFC93C', shoeStripe: true, spikes: false}),
  item('emberhigh', 'shoes', 'legendary', 'Ember highs', {shoeColor: '#FFFFFF', soleColor: '#FFFFFF', shoeStripe: false, spikes: false}),

  item('hoops', 'kits', 'standard', 'Harbour hoops', {top: 'tee', topColor: '#F5F0EB', topDesign: 'plain', bottoms: 'shorts', shortsColor: '#173A8C', waistColor: '#F5F0EB', shortStripe: false}),
  item('checkers', 'kits', 'rare', 'Checkered flag', {top: 'singlet', topColor: '#F5F0EB', topDesign: 'plain', bottoms: 'race', shortsColor: '#1A1C22', waistColor: '#E8380D', shortStripe: true, shortStripeColor: '#F5F0EB'}),
  item('wildfire', 'kits', 'epic', 'Wildfire', {top: 'singlet', topColor: '#1A1C22', topDesign: 'plain', bottoms: 'tights', shortsColor: '#1A1C22', waistColor: '#FFC93C', shortStripe: true, shortStripeColor: '#F26B1D'}),
  item('galaxy', 'kits', 'legendary', 'Galaxy', {top: 'tee', topColor: '#3A1E7A', topDesign: 'plain', bottoms: 'tights', shortsColor: '#24124F', waistColor: '#FFC93C', shortStripe: true, shortStripeColor: '#D9468F'}),

  item('pixel', 'glasses', 'standard', 'Pixel shades'),
  item('hearts', 'glasses', 'rare', 'Heart shades'),
  item('goggles', 'glasses', 'epic', 'Ski goggles'),
  item('laser', 'glasses', 'legendary', 'Laser visor'),
  item('starshades', 'glasses', 'rare', 'Star shades'),

  item('beanie', 'hats', 'standard', 'Beanie'),
  item('ranger', 'hats', 'rare', 'Ranger hat'),
  item('viking', 'hats', 'epic', 'Viking helmet'),
  item('crown', 'hats', 'legendary', 'Gold crown'),
  item('propeller', 'hats', 'rare', 'Propeller cap'),
  item('headphones', 'hats', 'rare', 'Headphones'),
  item('wizard', 'hats', 'epic', 'Wizard hat'),

  item('bubbles', 'trails', 'standard', 'Bubbles'),
  item('stars', 'trails', 'rare', 'Star dust'),
  item('lightning', 'trails', 'epic', 'Lightning'),
  item('rainbow', 'trails', 'legendary', 'Rainbow'),
  item('lovehearts', 'trails', 'standard', 'Hearts'),
  item('music', 'trails', 'rare', 'Music notes'),
  item('blossom', 'trails', 'rare', 'Cherry blossom'),
  item('blueflame', 'trails', 'epic', 'Blue flame'),
  item('aurora', 'trails', 'legendary', 'Northern lights'),

  item('phone', 'holdables', 'standard', 'Phone'),
  item('pole', 'holdables', 'rare', 'Vaulting pole'),
  item('rose', 'holdables', 'rare', 'Red rose'),
  item('teddy', 'holdables', 'epic', 'Teddy bear'),
  item('boombox', 'holdables', 'legendary', 'Boombox')
];

/** Items with a drawn picture of their own for the Shop tile. The rest are cut out of the runner. */
export const PICTURES = {emberhigh: 'public/gear/ember-high.png'};

// Rank rewards never enter the priced inventory or the redemption flow.
export const CLUB_RELAY = [
  {id: 'relayhighs', slot: 'shoes', name: 'Relay Highs', dress: {
    shoeColor: '#FFF3DC', soleColor: '#360E20', shoeStripe: true, shoeStripeColor: '#DC2D10', spikes: false
  }},
  {id: 'clubsash', slot: 'kits', name: 'Club Sash', dress: {
    top: 'singlet', topColor: '#DC2D10', topDesign: 'plain', bottoms: 'race',
    shortsColor: '#7A1018', waistColor: '#FFBF45', shortStripe: true, shortStripeColor: '#FF6438'
  }},
  {id: 'emberpilots', slot: 'glasses', name: 'Ember Pilots'},
  {id: 'clubcap', slot: 'hats', name: 'Club Cap'},
  {id: 'relayribbons', slot: 'trails', name: 'Relay Ribbons'},
  {id: 'relaybaton', slot: 'holdables', name: 'Relay Baton'}
].map(g => ({dress: {}, ...g, rank: 'club'}));

// The sprite row selects artwork only. Saved outfits always use stable gear IDs.
function outfit(rank, name, row, pieces, [shoeColor, soleColor, shoeStripeColor, topColor, shortsColor, waistColor]) {
  const dress = {
    shoes: {shoeColor, soleColor, shoeStripeColor, shoeStripe: true, spikes: row === 0},
    kits: {top: 'singlet', topColor, topDesign: 'plain', bottoms: 'race', shortsColor,
      waistColor, shortStripe: true, shortStripeColor: shoeStripeColor}
  };
  const items = pieces.map(([id, title], index) => {
    const slot = SLOTS[index].id;
    return {id, name: title, slot, rank, dress: dress[slot] || {}};
  });
  return {rank, name, row, items};
}

export const RANK_SETS = [
  {rank: 'club', name: 'Ember Relay', row: 1, items: CLUB_RELAY},
  outfit('pro', 'Water Station', 0, [
    ['aquawaffle', 'Aqua Waffle'], ['bib42', 'Bib 42'], ['icerounds', 'Ice Rounds'],
    ['pacevisor', 'Pace Visor'], ['slipstream', 'Slipstream'], ['coolflask', 'Cool Flask']
  ], ['#FFF9EA', '#132947', '#1FCEE3', '#007E98', '#132947', '#1FCEE3']),
  outfit('pro', 'Night Pace', 3, [
    ['duskfoam', 'Dusk Foam'], ['nightstripes', 'Night Stripes'], ['reflectors', 'Reflectors'],
    ['headlamp', 'Headlamp'], ['splittimes', 'Split Times'], ['pacelight', 'Pace Light']
  ], ['#FFF6D9', '#242538', '#F44C11', '#242538', '#242538', '#FFE058']),
  outfit('blaze', 'Victory Gold', 4, [
    ['goldlaces', 'Gold Laces'], ['goldv', 'Gold V'], ['goldvector', 'Gold Vector'],
    ['victorywings', 'Victory Wings'], ['goldenfire', 'Golden Fire'], ['championcup', 'Champion Cup']
  ], ['#433044', '#1A111B', '#FFBE18', '#1A111B', '#433044', '#FF4710']),
  outfit('blaze', 'Solar Flare', 2, [
    ['solarair', 'Solar Air'], ['sunburst', 'Sunburst'], ['solarshield', 'Solar Shield'],
    ['suncrest', 'Sun Crest'], ['solarorbit', 'Solar Orbit'], ['suntorch', 'Sun Torch']
  ], ['#FF5C16', '#6E0A17', '#FFBF2F', '#6E0A17', '#6E0A17', '#FF5C16'])
];

export const RANK_ITEMS = RANK_SETS.flatMap(s => s.items);
export const ownsSet = (runner, set) => set.items.every(g => runner?.owned?.includes(g.id));
export const wearsSet = (runner, set) => set.items.every(g => runner?.worn?.[g.slot] === g.id);
export const hasRelay = runner => ownsSet(runner, RANK_SETS[0]);

// Permanent, additive flags in the existing runner JSON. Never sync paid inventory here.
export const RANK_REWARDS = Object.entries({club: 'clubRelay', pro: 'marathonSets', blaze: 'ironManSets'})
  .map(([rank, flag]) => {
    const sets = RANK_SETS.filter(s => s.rank === rank);
    const has = runner => sets.every(s => ownsSet(runner, s));
    const grant = runner => {
      if (!has(runner)) runner.owned = cleanOwned([...(runner.owned || []), ...sets.flatMap(s => s.items.map(g => g.id))]);
    };
    return {rank, flag, has, grant};
  });
export const grantRelay = RANK_REWARDS[0].grant;

export const gearItem = id => GEAR.find(g => g.id === id) || RANK_ITEMS.find(g => g.id === id) || null;
export const gearIn = slot => GEAR.filter(g => g.slot === slot);
export const slotInfo = slot => SLOTS.find(s => s.id === slot) || null;

/** Nothing bought is worn. */
export const noGear = () => Object.fromEntries(SLOTS.map(s => [s.id, null]));

/** Repair the saved list of bought items. Unknown ids are kept: a newer version of the app may know them. */
export function cleanOwned(raw) {
  return Array.isArray(raw) ? [...new Set(raw.filter(id => typeof id === 'string' && id))] : [];
}

/** Repair what is worn: only items that exist, are in the right slot and are owned. */
export function cleanWorn(raw, owned) {
  const worn = noGear();
  for (const {id: slot} of SLOTS) {
    const g = gearItem(raw?.[slot]);
    if (g && g.slot === slot && owned.includes(g.id)) worn[slot] = g.id;
  }
  return worn;
}

/** Whether `id` can be bought with these coins: {ok, owned, short (coins missing)}. */
export function canBuy(id, coins, owned) {
  const g = gearItem(id);
  if (!g || g.rank) return {ok: false, owned: !!g && owned.includes(id), short: 0};
  if (owned.includes(id)) return {ok: false, owned: true, short: 0};
  const short = Math.max(0, g.price - (Number(coins) || 0));
  return {ok: short === 0, owned: false, short};
}

/** A dressed character (dressFor in services/avatar.js) with gear on top. The original is left alone. */
export function dressGear(avatar, gear) {
  const a = {...avatar};
  for (const {id: slot} of SLOTS) Object.assign(a, gearItem(gear?.[slot])?.dress);
  if (gear?.shoes === BAREFOOT) a.spikes = false;
  if (gear?.hats) a.headwear = 'none';
  if (gear?.glasses) a.glasses = 'none';
  if (gear?.trails) a.trail = null;   // the scene draws the new one
  return a;
}

/** Not for sale: the moment between two pairs of shoes while trying them on. */
export const BAREFOOT = 'bare';
