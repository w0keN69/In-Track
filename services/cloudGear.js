// Gear bought by a signed-in player.
//
// The account already has a safe way to spend coins: redeem_reward(), which checks
// and takes the coins in one step and writes down what was bought. Gear uses the
// same function, so the database needs no change. Each item becomes a row in
// `rewards` with local_id 'gear:<id>', switched on only while it is being paid.
// What the player owns is read back from the purchases, so it follows the account
// to every device.

import {getClient} from './auth.js';
import {gearItem} from './gear.js';

const PREFIX = 'gear:';

/** True for a row that belongs to the gear shop, so it never shows up among the player's own treats. */
export const isGearRow = localId => String(localId || '').startsWith(PREFIX);

async function client() {
  const c = await getClient();
  if (!c) throw new Error('Cloud is not configured.');
  return c;
}

async function run(query) {
  const {data, error} = await query;
  if (error) throw error;
  return data;
}

/** Ids of every item this account has paid for. (`connect` is only passed by the tests.) */
export async function loadOwnedGear(userId, connect = client) {
  const c = await connect();
  const rows = (await run(c.from('rewards').select('id,local_id').eq('user_id', userId).like('local_id', PREFIX + '%'))) || [];
  if (!rows.length) return [];
  const paid = await run(c.from('reward_redemptions').select('reward_id').eq('user_id', userId).in('reward_id', rows.map(r => r.id)));
  const ids = new Set((paid || []).map(p => p.reward_id));
  return rows.filter(r => ids.has(r.id)).map(r => r.local_id.slice(PREFIX.length));
}

/**
 * Pay for one item with the account's coins. Returns {cost}: 0 when it was paid
 * before, for example when the answer to an earlier try got lost on the way.
 */
export async function buyCloudGear(userId, id, connect = client) {
  const item = gearItem(id);
  if (!item || item.rank) throw new Error('Item is not for sale.');
  const c = await connect();
  const mine = () => c.from('rewards').select('id').eq('user_id', userId).eq('local_id', PREFIX + id).maybeSingle();

  const known = await run(mine());
  if (known) {
    const paid = await run(c.from('reward_redemptions').select('id').eq('user_id', userId).eq('reward_id', known.id).limit(1));
    if (paid?.length) return {cost: 0};
  }

  await run(c.from('rewards').upsert(
    [{user_id: userId, local_id: PREFIX + id, name: item.name, coin_cost: item.price, time_limit_minutes: null, active: true}],
    {onConflict: 'user_id,local_id'}
  ));
  const row = await run(mine());
  try {
    const result = await run(c.rpc('redeem_reward', {p_reward_id: row.id}));
    return {cost: Number(result?.cost) || item.price};
  } finally {
    // Off again. If this fails it does no harm: gear rows are left out of the treats (isGearRow).
    await run(c.from('rewards').update({active: false}).eq('user_id', userId).eq('id', row.id))
      .catch(error => console.warn('Gear row left switched on', error));
  }
}
