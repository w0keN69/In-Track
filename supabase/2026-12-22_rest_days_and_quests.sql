-- ============================================================
-- In Track: rest days, planned weekdays, comeback bonus, paid quests
-- 2026-12-22
-- ============================================================
-- HOW TO RUN (once, takes a minute):
--   1. In the app: Profile > Backup & data > Export backup. Keep that file.
--   2. Open https://supabase.com/dashboard, choose the In Track project, then "SQL Editor".
--   3. Paste this whole file, press Run, and wait for "Success".
--   4. Close In Track completely and open it again.
--
-- It only adds columns and replaces two functions. No habits, check-offs, XP or
-- coins are changed or removed. Running it twice does no harm. Until it has been
-- run, the app keeps working for a signed-in account with the old rules.
--
-- The same rules live in services/game.js for playing signed out. Change both together:
--   rest days       2 a week (Monday to Sunday), used by themselves; they hold the streak
--   planned days    a full day = every habit planned for that weekday
--   comeback bonus  +15 coins for the first habit after a streak of 2 or more was lost
--   daily quest     +5 coins for 3 of the day's habits (or all, when fewer are planned)
--   weekly quest    +40 coins for 5 full days in a week (or every planned day, when fewer)
-- XP, coins per habit, the daily bonus (25) and the streak milestones stay as they were.

begin;

-- ------------------------------------------------------------
-- New columns
-- ------------------------------------------------------------

-- The weekdays a habit is planned for: 1 = Monday ... 7 = Sunday. Empty = every day.
alter table public.tasks add column if not exists days smallint[];
alter table public.tasks drop constraint if exists tasks_days_check;
alter table public.tasks add constraint tasks_days_check
  check (days is null or days <@ array[1,2,3,4,5,6,7]::smallint[]);

alter table public.streaks add column if not exists rest_week date;                       -- Monday of the week rest_used is about
alter table public.streaks add column if not exists rest_used integer not null default 0; -- rest days used in that week
alter table public.streaks add column if not exists comeback_date date;                   -- the last comeback bonus, and the streak lost before it
alter table public.streaks add column if not exists comeback_streak integer not null default 0;
alter table public.streaks add column if not exists comebacks integer not null default 0;
alter table public.streaks add column if not exists week_paid date;                       -- Monday of the last week whose quest was paid
alter table public.streaks add column if not exists undo jsonb;                           -- what the last full day changed, to undo it exactly

alter table public.daily_progress add column if not exists quest_paid boolean not null default false;

-- ------------------------------------------------------------
-- Helpers (used by complete_task only)
-- ------------------------------------------------------------

create or replace function public.task_is_due(p_days smallint[], p_date date)
returns boolean
language sql
immutable
set search_path = public
as $$
  select p_days is null or cardinality(p_days) = 0
    or extract(isodow from p_date)::smallint = any(p_days);
$$;

-- Can a streak carry on from its last full day to p_date? Every planned day in between
-- costs one rest day. Returns whether it can, and the rest days used afterwards.
create or replace function public.streak_path(
  p_user uuid, p_last date, p_date date, p_week date, p_used integer,
  out safe boolean, out week date, out used integer
)
language plpgsql
stable
set search_path = public
as $$
declare
  v_day date;
begin
  safe := false; week := p_week; used := p_used;
  if p_last is null or p_date - p_last > 14 then return; end if;

  v_day := p_last + 1;
  while v_day < p_date loop
    if exists(select 1 from public.tasks t
              where t.user_id = p_user and t.archived = false and public.task_is_due(t.days, v_day)) then
      if week is distinct from date_trunc('week', v_day)::date then
        week := date_trunc('week', v_day)::date;
        used := 0;
      end if;
      if used >= 2 then
        week := p_week; used := p_used;
        return;
      end if;
      used := used + 1;
    end if;
    v_day := v_day + 1;
  end loop;
  safe := true;
end;
$$;

revoke all on function public.task_is_due(smallint[],date) from public, anon, authenticated;
revoke all on function public.streak_path(uuid,date,date,date,integer) from public, anon, authenticated;

-- ------------------------------------------------------------
-- One check-off (or an uncheck)
-- ------------------------------------------------------------

create or replace function public.complete_task(
  p_task_id uuid,
  p_completion_date date default current_date
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_task public.tasks%rowtype;
  v_existing public.task_completions%rowtype;
  v_streaks public.streaks%rowtype;
  v_path record;
  v_monday date := date_trunc('week', p_completion_date)::date;
  v_completed integer;
  v_total integer;
  v_any integer;
  v_quest_target integer;
  v_quest_paid boolean;
  v_week_target integer;
  v_week_done integer;
  v_streak integer;
  v_undone integer;
  v_back integer := 0;
  v_quest integer := 0;
  v_comeback integer := 0;
  v_daily_bonus integer := 0;
  v_streak_bonus integer := 0;
  v_weekly integer := 0;
begin
  if v_user is null then
    raise exception 'Authentication required';
  end if;

  select * into v_task
  from public.tasks
  where id = p_task_id and user_id = v_user and archived = false;

  if not found then
    raise exception 'Task not found';
  end if;

  -- One check-off at a time per player: two phones at once can't both be paid a bonus.
  insert into public.streaks(user_id) values(v_user) on conflict(user_id) do nothing;
  select * into v_streaks from public.streaks where user_id = v_user for update;

  select * into v_existing
  from public.task_completions
  where user_id = v_user
    and task_id = p_task_id
    and completion_date = p_completion_date
  limit 1;

  if found then
    delete from public.task_completions where id = v_existing.id;
  else
    insert into public.task_completions(
      user_id, task_id, completed_at, completion_date, xp_earned, coins_earned
    )
    values(v_user, p_task_id, timezone('utc', now()), p_completion_date, v_task.xp_reward, v_task.coin_reward);
  end if;

  -- Where the day stands now. Only habits planned for this weekday count for the day.
  select count(*) filter (where public.task_is_due(t.days, p_completion_date)), count(*)
    into v_completed, v_any
  from public.task_completions tc
  join public.tasks t on t.id = tc.task_id
  where tc.user_id = v_user
    and tc.completion_date = p_completion_date
    and t.archived = false;

  select count(*) into v_total
  from public.tasks t
  where t.user_id = v_user and t.archived = false
    and public.task_is_due(t.days, p_completion_date);

  -- (Saved as at least 1 below: a day with nothing planned must not look like "0 of 0, all done".)
  v_quest_target := least(3, v_total);

  select quest_paid into v_quest_paid
  from public.daily_progress
  where user_id = v_user and progress_date = p_completion_date;
  v_quest_paid := coalesce(v_quest_paid, false);

  -- ---------------- Unchecked: take back what it paid ----------------
  if v_existing.id is not null then
    -- The finished day: daily bonus, milestone and weekly quest, streak and rest days.
    if v_completed < v_total or v_total = 0 then
      if v_streaks.undo is not null and (v_streaks.undo->>'date')::date = p_completion_date then
        v_undone := (v_streaks.undo->>'coins')::integer;
        v_back := v_back + v_undone;
        v_streaks.current_streak := (v_streaks.undo->>'streak')::integer;
        v_streaks.longest_streak := (v_streaks.undo->>'longest')::integer;
        v_streaks.last_completed_date := (v_streaks.undo->>'last')::date;
        v_streaks.rest_week := (v_streaks.undo->>'rest_week')::date;
        v_streaks.rest_used := (v_streaks.undo->>'rest_used')::integer;
        v_streaks.week_paid := (v_streaks.undo->>'week_paid')::date;
        v_streaks.undo := null;
        update public.daily_progress
          set daily_quest_completed = false, streak = 0
          where user_id = v_user and progress_date = p_completion_date;
      end if;
    end if;

    if v_quest_paid and v_completed < v_quest_target then
      v_back := v_back + 5;
      v_quest_paid := false;
    end if;

    if v_any = 0 and v_streaks.comeback_date = p_completion_date then
      v_back := v_back + 15;
      v_streaks.current_streak := v_streaks.comeback_streak;
      v_streaks.comebacks := greatest(0, v_streaks.comebacks - 1);
      v_streaks.comeback_date := null;
      v_streaks.comeback_streak := 0;
    end if;

    update public.streaks set
        current_streak = v_streaks.current_streak,
        longest_streak = v_streaks.longest_streak,
        last_completed_date = v_streaks.last_completed_date,
        rest_week = v_streaks.rest_week,
        rest_used = v_streaks.rest_used,
        week_paid = v_streaks.week_paid,
        undo = v_streaks.undo,
        comeback_date = v_streaks.comeback_date,
        comeback_streak = v_streaks.comeback_streak,
        comebacks = v_streaks.comebacks
      where user_id = v_user;

    -- What the check-off itself paid at the time, also when the habit's reward changed since.
    update public.player_stats
      set xp = greatest(0, xp - v_existing.xp_earned),
          coins = greatest(0, coins - v_existing.coins_earned - v_back)
      where user_id = v_user;

    update public.daily_progress
      set tasks_completed = v_completed,
          tasks_total = greatest(1, v_total),
          quest_paid = v_quest_paid,
          xp_earned = greatest(0, xp_earned - v_existing.xp_earned),
          coins_earned = greatest(0, coins_earned - v_existing.coins_earned - v_back)
      where user_id = v_user and progress_date = p_completion_date;

    return jsonb_build_object(
      'completed', false,
      'xp_gain', -v_existing.xp_earned,
      'coin_gain', -(v_existing.coins_earned + v_back)
    );
  end if;

  -- ---------------- Checked: pay ----------------
  select * into v_path from public.streak_path(
    v_user, v_streaks.last_completed_date, p_completion_date, v_streaks.rest_week, v_streaks.rest_used);

  -- The first habit after a lost streak.
  if v_streaks.current_streak >= 2 and p_completion_date > v_streaks.last_completed_date and not v_path.safe then
    v_comeback := 15;
    v_streaks.comeback_date := p_completion_date;
    v_streaks.comeback_streak := v_streaks.current_streak;
    v_streaks.comebacks := v_streaks.comebacks + 1;
    v_streaks.current_streak := 0;
  end if;

  if not v_quest_paid and v_quest_target > 0 and v_completed >= v_quest_target then
    v_quest := 5;
    v_quest_paid := true;
  end if;

  insert into public.daily_progress(
    user_id, progress_date, tasks_completed, tasks_total, xp_earned, coins_earned, quest_paid
  )
  values(v_user, p_completion_date, v_completed, greatest(1, v_total),
         v_task.xp_reward, v_task.coin_reward + v_comeback + v_quest, v_quest_paid)
  on conflict(user_id, progress_date) do update set
    tasks_completed = v_completed,
    tasks_total = greatest(1, v_total),
    quest_paid = v_quest_paid,
    xp_earned = public.daily_progress.xp_earned + v_task.xp_reward,
    coins_earned = public.daily_progress.coins_earned + v_task.coin_reward + v_comeback + v_quest,
    updated_at = timezone('utc', now());

  -- The day is full: paid once, and only when it is newer than the last full day.
  if v_total > 0 and v_completed >= v_total
     and (v_streaks.last_completed_date is null or p_completion_date > v_streaks.last_completed_date) then
    v_daily_bonus := 25;
    v_streak := case when v_streaks.current_streak > 0 and v_path.safe
                     then v_streaks.current_streak + 1 else 1 end;
    v_streak_bonus := case v_streak
      when 3 then 10
      when 7 then 25
      when 14 then 50
      when 30 then 100
      else 0
    end;

    update public.daily_progress
      set daily_quest_completed = true, streak = v_streak
      where user_id = v_user and progress_date = p_completion_date;

    -- The weekly quest: full days this week, against how many days have a habit planned.
    select count(*) into v_week_target
    from generate_series(0, 6) i
    where exists(select 1 from public.tasks t
                 where t.user_id = v_user and t.archived = false and public.task_is_due(t.days, v_monday + i));
    v_week_target := least(5, v_week_target);
    -- Days moved over from a device have no flag, so the counts decide there.
    select count(*) into v_week_done
    from public.daily_progress
    where user_id = v_user
      and progress_date between v_monday and p_completion_date
      and (daily_quest_completed or tasks_completed >= tasks_total);
    if v_streaks.week_paid is distinct from v_monday and v_week_done >= v_week_target then
      v_weekly := 40;
    end if;

    v_streaks.undo := jsonb_build_object(
      'date', p_completion_date,
      'streak', v_streaks.current_streak,
      'longest', v_streaks.longest_streak,
      'last', v_streaks.last_completed_date,
      'rest_week', v_streaks.rest_week,
      'rest_used', v_streaks.rest_used,
      'week_paid', v_streaks.week_paid,
      'coins', v_daily_bonus + v_streak_bonus + v_weekly
    );
    if v_streak > 1 then
      v_streaks.rest_week := v_path.week;
      v_streaks.rest_used := v_path.used;
    end if;
    if v_weekly > 0 then v_streaks.week_paid := v_monday; end if;
    v_streaks.current_streak := v_streak;
    v_streaks.longest_streak := greatest(v_streaks.longest_streak, v_streak);
    v_streaks.last_completed_date := p_completion_date;

    update public.daily_progress
      set coins_earned = coins_earned + v_daily_bonus + v_streak_bonus + v_weekly
      where user_id = v_user and progress_date = p_completion_date;
  end if;

  update public.streaks set
      current_streak = v_streaks.current_streak,
      longest_streak = v_streaks.longest_streak,
      last_completed_date = v_streaks.last_completed_date,
      rest_week = v_streaks.rest_week,
      rest_used = v_streaks.rest_used,
      week_paid = v_streaks.week_paid,
      undo = v_streaks.undo,
      comeback_date = v_streaks.comeback_date,
      comeback_streak = v_streaks.comeback_streak,
      comebacks = v_streaks.comebacks
    where user_id = v_user;

  update public.player_stats
    set xp = xp + v_task.xp_reward,
        coins = coins + v_task.coin_reward + v_comeback + v_quest + v_daily_bonus + v_streak_bonus + v_weekly
    where user_id = v_user;

  return jsonb_build_object(
    'completed', true,
    'xp_gain', v_task.xp_reward,
    'coin_gain', v_task.coin_reward + v_comeback + v_quest + v_daily_bonus + v_streak_bonus + v_weekly,
    'daily_bonus', v_daily_bonus,
    'streak_bonus', v_streak_bonus,
    'quest_bonus', v_quest,
    'weekly_bonus', v_weekly,
    'comeback_bonus', v_comeback
  );
end;
$$;

revoke all on function public.complete_task(uuid,date) from public;
grant execute on function public.complete_task(uuid,date) to authenticated;

-- ------------------------------------------------------------
-- `rules: 2` tells the app that this file has been run.
-- ------------------------------------------------------------

create or replace function public.get_player_state()
returns jsonb
language sql
security invoker
set search_path = public
as $$
  select jsonb_build_object(
    'xp', coalesce((select xp from public.player_stats where user_id = auth.uid()),0),
    'coins', coalesce((select coins from public.player_stats where user_id = auth.uid()),0),
    'streak', coalesce((select current_streak from public.streaks where user_id = auth.uid()),0),
    'longest_streak', coalesce((select longest_streak from public.streaks where user_id = auth.uid()),0),
    'rules', 2
  );
$$;

grant execute on function public.get_player_state() to authenticated;

commit;

-- The app reads tables through an API that remembers their columns: refresh it.
notify pgrst, 'reload schema';
