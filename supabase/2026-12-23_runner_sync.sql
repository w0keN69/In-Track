-- In Track: keep the runner the same on every device (23 December 2026)
--
-- Adds one column to user_settings: the runner's look, the gear it wears, its
-- training and its best race, as saved by services/runnerSync.js.
-- No XP or coins are in here. The existing rules on user_settings already limit
-- each player to their own row, so no new permissions are needed.
--
-- Running this file twice does no harm. It deletes nothing.

alter table public.user_settings add column if not exists runner jsonb;

-- A runner is about 2 KB. The limit stops anything else from being stored here.
alter table public.user_settings drop constraint if exists user_settings_runner_size;
alter table public.user_settings add constraint user_settings_runner_size
  check (runner is null or (jsonb_typeof(runner) = 'object' and octet_length(runner::text) <= 20000));
