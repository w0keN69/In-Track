// A new table is not readable by signed-in players until its SQL file says so. Forgetting that
// stops the whole account from loading ("permission denied for table ...").
import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';

const folder = new URL('../supabase/', import.meta.url);

test('every table with a policy for players also gives them access', () => {
  // schema.sql is the first set-up: it gives access to all its tables in one line.
  for (const file of readdirSync(folder).filter(name => name.endsWith('.sql') && name !== 'schema.sql')) {
    const sql = readFileSync(new URL(file, folder), 'utf8');
    for (const [, table] of sql.matchAll(/create table if not exists (public\.\w+)/g)) {
      if (!new RegExp(`create policy[^;]*on ${table}\\b`).test(sql)) continue;
      const grant = new RegExp(`grant select[^;]*on [^;]*${table}\\b[^;]*to authenticated`);
      assert.match(sql, grant, `${file}: add "grant select on ${table} to authenticated;"`);
    }
  }
});
