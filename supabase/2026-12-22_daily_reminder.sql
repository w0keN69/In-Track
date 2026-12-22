-- ============================================================
-- In Track: daily reminder (a notification on your phone)
-- 2026-12-22
-- ============================================================
-- HOW TO RUN (once):
--   1. First run supabase/2026-12-22_rest_days_and_quests.sql.
--   2. Supabase dashboard > In Track > Edge Functions > "Deploy a new function" > "Via editor".
--      Name it exactly:  remind
--      Paste the whole of supabase/functions/remind/index.ts, switch "Verify JWT" OFF
--      (the function checks its own secret), and deploy.
--   3. SQL Editor: paste this whole file and press Run.
--   4. In the app: Profile > Daily reminder.
--
-- What it does: every 5 minutes the database looks whether a reminder is due. Only then
-- it calls the function `remind`, which sends the notification, and only when that
-- player still has a planned habit open today. Nothing else in the app changes.
-- Running it twice does no harm. To stop all reminders: select cron.unschedule('in-track-reminders');
--
-- Good to know: Supabase pauses a free project after about a week without use. Reminders
-- stop then too, until the project is started again.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- ------------------------------------------------------------
-- Tables
-- ------------------------------------------------------------

-- When each player wants to be reminded, in their own time zone.
create table if not exists public.reminders (
  user_id uuid primary key references auth.users(id) on delete cascade,
  remind_at time not null,
  time_zone text not null,
  last_sent date,
  updated_at timestamptz not null default timezone('utc', now())
);

-- The phones and browsers to send it to. The address is made by the browser itself.
create table if not exists public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default timezone('utc', now())
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions(user_id);

-- Keys only the server may read: no policies, so nobody signed in to the app can see them.
create table if not exists public.reminder_keys (
  id boolean primary key default true check (id),
  secret text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  vapid_public text,
  vapid_private jsonb
);
insert into public.reminder_keys(id) values(true) on conflict(id) do nothing;

alter table public.reminders enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.reminder_keys enable row level security;
revoke all on public.reminder_keys from public, anon, authenticated;
-- Players change their reminder only through the two functions below.
revoke all on public.reminders from public, anon, authenticated;
revoke all on public.push_subscriptions from public, anon, authenticated;
grant select on public.reminders to authenticated;
grant select, insert, update, delete on public.reminders, public.push_subscriptions, public.reminder_keys to service_role;

drop policy if exists "Users can view own reminder" on public.reminders;
create policy "Users can view own reminder"
on public.reminders for select
to authenticated
using ((select auth.uid()) = user_id);

-- ------------------------------------------------------------
-- For the app
-- ------------------------------------------------------------

-- Switch the reminder on for this phone, or change its time.
create or replace function public.save_reminder(
  p_time text, p_zone text, p_endpoint text, p_p256dh text, p_auth text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  if not exists(select 1 from pg_timezone_names where name = p_zone) then
    raise exception 'Unknown time zone';
  end if;
  -- Only the real push services, so the server can't be made to call any other address.
  if length(p_endpoint) > 1000 or p_endpoint !~
    '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)/' then
    raise exception 'Unknown push service';
  end if;

  insert into public.reminders(user_id, remind_at, time_zone)
  values(v_user, p_time::time, p_zone)
  on conflict(user_id) do update set
    remind_at = excluded.remind_at, time_zone = excluded.time_zone,
    -- A later time today may still go off today.
    last_sent = case when public.reminders.remind_at = excluded.remind_at then public.reminders.last_sent end,
    updated_at = timezone('utc', now());

  insert into public.push_subscriptions(endpoint, user_id, p256dh, auth)
  values(p_endpoint, v_user, p_p256dh, p_auth)
  on conflict(endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
end;
$$;

-- Switch it off for this phone. The reminder itself goes with the last phone.
create or replace function public.remove_reminder(p_endpoint text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  delete from public.push_subscriptions where user_id = v_user and endpoint = p_endpoint;
  if not exists(select 1 from public.push_subscriptions where user_id = v_user) then
    delete from public.reminders where user_id = v_user;
  end if;
end;
$$;

revoke all on function public.save_reminder(text,text,text,text,text) from public, anon;
revoke all on function public.remove_reminder(text) from public, anon;
grant execute on function public.save_reminder(text,text,text,text,text) to authenticated;
grant execute on function public.remove_reminder(text) to authenticated;

-- ------------------------------------------------------------
-- For the server
-- ------------------------------------------------------------

-- Reminders whose time came in the last hour and that did not go off today. Each is
-- handed out once. Returns one row per phone: {user_id, endpoint, p256dh, auth,
-- habit_id, habit_name, open}. Players with nothing open today are skipped.
create or replace function public.take_due_reminders()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  with due as (
    update public.reminders r
      set last_sent = (now() at time zone r.time_zone)::date
      where r.last_sent is distinct from (now() at time zone r.time_zone)::date
        and (now() at time zone r.time_zone)::time >= r.remind_at
        and (now() at time zone r.time_zone)::time - r.remind_at < interval '1 hour'
      returning r.user_id, r.last_sent as today
  ), open_habits as (
    select d.user_id, coalesce(t.local_id, t.id::text) as habit_id, t.name,
           count(*) over (partition by d.user_id) as open,
           row_number() over (partition by d.user_id order by ro.sort_order, t.sort_order, t.created_at) as place
    from due d
    join public.tasks t on t.user_id = d.user_id and t.archived = false and public.task_is_due(t.days, d.today)
    join public.routines ro on ro.id = t.routine_id
    where not exists(select 1 from public.task_completions c
                     where c.user_id = d.user_id and c.task_id = t.id and c.completion_date = d.today)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'user_id', o.user_id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth,
      'habit_id', o.habit_id, 'habit_name', o.name, 'open', o.open)), '[]'::jsonb)
    into v_result
  from open_habits o
  join public.push_subscriptions s on s.user_id = o.user_id
  where o.place = 1;
  return v_result;
end;
$$;

-- Called by the clock below. Calls the function only when there is something to send.
create or replace function public.call_reminders()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists(
    select 1 from public.reminders r
    where r.last_sent is distinct from (now() at time zone r.time_zone)::date
      and (now() at time zone r.time_zone)::time >= r.remind_at
      and (now() at time zone r.time_zone)::time - r.remind_at < interval '1 hour'
  ) then
    perform net.http_post(
      url := 'https://cqqwaowfojvivordedwm.supabase.co/functions/v1/remind',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-reminder-secret',
                                    (select secret from public.reminder_keys)),
      body := '{}'::jsonb
    );
  end if;
end;
$$;

revoke all on function public.take_due_reminders() from public, anon, authenticated;
revoke all on function public.call_reminders() from public, anon, authenticated;
grant execute on function public.take_due_reminders() to service_role;

select cron.schedule('in-track-reminders', '*/5 * * * *', 'select public.call_reminders()');

notify pgrst, 'reload schema';
