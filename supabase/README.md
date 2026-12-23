# In Track Cloud Setup

The database schema is in `supabase/schema.sql`.

Authentication adapter: `services/auth.js`.

Configure `config.js` in the repository:
```js
window.INTRACK_SUPABASE_CONFIG={
  url:'https://YOUR_PROJECT.supabase.co',
  anonKey:'YOUR_PUBLIC_ANON_KEY'
};
```

The browser may contain the Supabase **anon/public** key. RLS is what protects user data. Never put a `service_role` key in `config.js`.

Only use the Supabase anon/public key in browser configuration. Never expose a service_role key.

Flow:
1. Supabase Auth creates `auth.users`.
2. The database trigger creates profile, settings, player stats and streak rows.
3. RLS limits user-owned rows to the authenticated user.
4. XP, coins and streaks are only changed by functions in the database (`complete_task`, `redeem_reward`, `complete_focus_session`).

## Updates to run (22 December 2026)

Export a backup first: In Track > Profile > Cloud & backup > Export. Until step 1 is done, a signed-in app keeps working with the old rules and says so under Profile > Cloud & backup.

### Step 1: rest days, chosen weekdays, comeback bonus and quest coins

1. Open the [Supabase dashboard](https://supabase.com/dashboard) and choose the In Track project.
2. Open **SQL Editor** and start a new query.
3. Paste the whole of `2026-12-22_rest_days_and_quests.sql` and press **Run**. "Success. No rows returned" is the right answer.
4. Close In Track and open it again.

Running the file twice does no harm. It adds to the database and deletes nothing.

### Step 2 (optional): the daily reminder

1. Do step 1 first.
2. Dashboard > **Edge Functions** > **Deploy a new function** > **Via editor**. Name it exactly `remind`.
3. Replace the example code with the whole of `functions/remind/index.ts`.
4. Deploy it, then open the function's settings and switch **Verify JWT** off. The function checks its own secret.
5. **SQL Editor**: paste the whole of `2026-12-22_daily_reminder.sql` and press **Run**.
6. In the app: Profile > Daily reminder, switch it on, and allow notifications. The time zone is detected automatically. On an iPhone, In Track must first be added to the Home Screen.

## Update to run (23 December 2026): better quests

Run the 22 December step 1 first. Until this is done, a signed-in app keeps showing the earlier two quests and says so under Profile > Cloud & backup.

1. Export a backup: In Track > Profile > Cloud & backup > Export.
2. [Supabase dashboard](https://supabase.com/dashboard) > the In Track project > **SQL Editor** > new query.
3. Paste the whole of `2026-12-23_better_quests.sql` and press **Run**. "Success. No rows returned" is the right answer.
4. Close In Track and open it again.

It adds one table (`player_quests`) and one column, and deletes nothing. Running it twice does no harm.

Supabase pauses a free project after about a week without use. Reminders stop until the project is started again.

## Update to run (23 December 2026): the runner on every device

**SQL Editor**: paste the whole of `2026-12-23_runner_sync.sql` and press **Run**. Then open In Track first on the device that has the runner you want to keep: the account starts with that one. Until this is done, the runner stays on each device separately and everything else keeps working.

For a new, empty project: run `schema.sql` first, then the steps above.
