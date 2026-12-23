// Gear for the runner: what the Shop sells, what it costs, and what is worn.
// Pure rules without DOM (unit-tested). The pictures are drawn by
// ui/runner/gearArt.js, buying through the account is in services/cloudGear.js.
//
// Saved in data.runner:
//   owned  [id, ...]                     everything bought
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
export const GEAR = [
  item('cushion', 'shoes', 'standard', 'Sky cushions', {shoeColor: '#F5F0EB', soleColor: '#2F6BF0', shoeStripeColor: '#2F6BF0', shoeStripe: true, spikes: false}),
  item('hightop', 'shoes', 'rare', 'Gold high-tops', {shoeColor: '#FFC93C', soleColor: '#F5F0EB', shoeStripeColor: '#8B0F0A', shoeStripe: true, spikes: false}),
  item('winged', 'shoes', 'epic', 'Winged sprinters', {shoeColor: '#F5F0EB', soleColor: '#F5A623', shoeStripeColor: '#F5A623', shoeStripe: true, spikes: false}),
  item('rocket', 'shoes', 'legendary', 'Rocket boots', {shoeColor: '#2A2C36', soleColor: '#E8380D', shoeStripeColor: '#FFC93C', shoeStripe: true, spikes: false}),
  item('neon', 'shoes', 'standard', 'Neon racers', {shoeColor: '#C6F432', soleColor: '#FF3D9A', shoeStripeColor: '#1A1C22', shoeStripe: true, spikes: false}),
  item('bunny', 'shoes', 'rare', 'Bunny slippers', {shoeColor: '#FFB3CF', soleColor: '#F5F0EB', shoeStripeColor: '#FFB3CF', shoeStripe: false, spikes: false}),
  item('lightup', 'shoes', 'rare', 'Light-up kicks', {shoeColor: '#F5F0EB', soleColor: '#8FD0FF', shoeStripeColor: '#7A3FB8', shoeStripe: true, spikes: false}),
  item('moonboots', 'shoes', 'epic', 'Moon boots', {shoeColor: '#C9D1DE', soleColor: '#3A3D4A', shoeStripeColor: '#F26B1D', shoeStripe: true, spikes: false}),
  item('lava', 'shoes', 'legendary', 'Lava walkers', {shoeColor: '#33262A', soleColor: '#FFC93C', shoeStripeColor: '#F26B1D', shoeStripe: false, spikes: false}),

  item('hoops', 'kits', 'standard', 'Harbour hoops', {top: 'tee', topColor: '#F5F0EB', topDesign: 'plain', bottoms: 'shorts', shortsColor: '#173A8C', waistColor: '#F5F0EB', shortStripe: false}),
  item('checkers', 'kits', 'rare', 'Checkered flag', {top: 'singlet', topColor: '#F5F0EB', topDesign: 'plain', bottoms: 'race', shortsColor: '#1A1C22', waistColor: '#E8380D', shortStripe: true, shortStripeColor: '#F5F0EB'}),
  item('wildfire', 'kits', 'epic', 'Wildfire', {top: 'singlet', topColor: '#1A1C22', topDesign: 'plain', bottoms: 'tights', shortsColor: '#1A1C22', waistColor: '#FFC93C', shortStripe: true, shortStripeColor: '#F26B1D'}),
  item('galaxy', 'kits', 'legendary', 'Galaxy', {top: 'tee', topColor: '#3A1E7A', topDesign: 'plain', bottoms: 'tights', shortsColor: '#24124F', waistColor: '#FFC93C', shortStripe: true, shortStripeColor: '#D9468F'}),
  item('camo', 'kits', 'standard', 'Jungle camo', {top: 'tee', topColor: '#6E8B4A', topDesign: 'plain', bottoms: 'shorts', shortsColor: '#4A5A32', waistColor: '#2E3A22', shortStripe: false}),
  item('tiedye', 'kits', 'rare', 'Tie-dye', {top: 'tee', topColor: '#FFC93C', topDesign: 'plain', bottoms: 'shorts', shortsColor: '#2F6BF0', waistColor: '#F5F0EB', shortStripe: false}),
  item('tuxedo', 'kits', 'rare', 'Tuxedo', {top: 'tee', topColor: '#23252E', topDesign: 'plain', bottoms: 'tights', shortsColor: '#23252E', waistColor: '#C2163A', shortStripe: true, shortStripeColor: '#5B6070'}),
  item('skeleton', 'kits', 'epic', 'Skeleton', {top: 'tee', topColor: '#1A1C22', topDesign: 'plain', bottoms: 'tights', shortsColor: '#1A1C22', waistColor: '#F5F0EB', shortStripe: true, shortStripeColor: '#F5F0EB'}),
  item('neongrid', 'kits', 'legendary', 'Neon grid', {top: 'singlet', topColor: '#1B1040', topDesign: 'plain', bottoms: 'tights', shortsColor: '#1B1040', waistColor: '#FF3D9A', shortStripe: true, shortStripeColor: '#3DE8FF'}),

  item('pixel', 'glasses', 'standard', 'Pixel shades'),
  item('hearts', 'glasses', 'rare', 'Heart shades'),
  item('goggles', 'glasses', 'epic', 'Ski goggles'),
  item('laser', 'glasses', 'legendary', 'Laser visor'),
  item('aviator', 'glasses', 'standard', 'Gold aviators'),
  item('threed', 'glasses', 'rare', '3D glasses'),
  item('starshades', 'glasses', 'rare', 'Star shades'),
  item('swirl', 'glasses', 'epic', 'Hypno swirls'),
  item('diamond', 'glasses', 'legendary', 'Diamond shades'),

  item('beanie', 'hats', 'standard', 'Beanie'),
  item('ranger', 'hats', 'rare', 'Ranger hat'),
  item('viking', 'hats', 'epic', 'Viking helmet'),
  item('crown', 'hats', 'legendary', 'Gold crown'),
  item('party', 'hats', 'standard', 'Party hat'),
  item('propeller', 'hats', 'rare', 'Propeller cap'),
  item('headphones', 'hats', 'rare', 'Headphones'),
  item('wizard', 'hats', 'epic', 'Wizard hat'),
  item('halo', 'hats', 'legendary', 'Halo'),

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

export const gearItem = id => GEAR.find(g => g.id === id) || null;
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
  if (!g) return {ok: false, owned: false, short: 0};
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
