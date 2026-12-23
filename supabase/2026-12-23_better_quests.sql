-- ============================================================
-- In Track: better quests
-- 2026-12-23
-- ============================================================
-- HOW TO RUN (once, takes a minute). First run 2026-12-22_rest_days_and_quests.sql, if you haven't.
--   1. In the app: Profile > Cloud & backup > Export backup. Keep that file.
--   2. Open https://supabase.com/dashboard, choose the In Track project, then "SQL Editor".
--   3. Paste this whole file, press Run, and wait for "Success".
--   4. Close In Track completely and open it again.
--
-- It adds one table and one column, and replaces three functions. No habits, check-offs, XP
-- or coins are changed or removed. Running it twice does no harm. Until it has been run, the
-- app keeps showing a signed-in account the earlier two quests.
--
-- The same rules live in services/quests.js for playing signed out. Change both together:
--   daily quests    three a day, +5 coins each, +10 when all are done (was: one, +5)
--   weekly rival    get further than the rival from Monday to Sunday, +40 (was: 5 full days, +40).
--                   1 XP of habits = 10 metres. The rival runs 70% of what is planned; 5% more
--                   after a win (90% at most), 5% less after a loss
--   30 times        do one chosen habit 30 times, +150. A missed day never resets it
-- Everything else about a check-off stays exactly as it was.

begin;

-- ------------------------------------------------------------
-- Tables
-- ------------------------------------------------------------

create table if not exists public.player_quests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  scope text not null check (scope in ('day', 'week', 'habit')),
  starts date not null,                        -- the day, the week's Monday, or when the 30 times began
  slot smallint not null default 0,            -- day: 1 to 3 are the quests, 0 is the bonus for all of them
  kind text not null check (kind in ('routine', 'missed', 'keep', 'hard', 'count', 'focus', 'all', 'rival', 'habit')),
  task_id uuid references public.tasks(id) on delete cascade,
  routine text,
  name text,                                   -- habit: its name when the quest started
  target integer not null default 1 check (target > 0),
  note integer not null default 0,             -- day: times missed or in a row; week: the rival's strength in %
  coins integer not null check (coins >= 0),
  paid_on date,                                -- null until it is reached
  created_at timestamptz not null default timezone('utc', now()),
  unique (user_id, scope, starts, slot)
);

-- Players can look at their own quests. Only the functions below write them.
alter table public.player_quests enable row level security;
drop policy if exists "Users can view own player quests" on public.player_quests;
create policy "Users can view own player quests"
on public.player_quests for select
to authenticated
using (user_id = auth.uid());
revoke all on public.player_quests from anon, authenticated;
-- New tables get no read access by themselves; without this line the account cannot load.
grant select on public.player_quests to authenticated;

-- The player's own date of a focus block (completed_at is in UTC).
alter table public.focus_sessions add column if not exists focus_date date;

-- ------------------------------------------------------------
-- The week's rival
-- ------------------------------------------------------------

create or replace function public.ensure_rival(p_user uuid, p_date date)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_monday date := date_trunc('week', p_date)::date;
  v_last public.player_quests%rowtype;
  v_level integer := 70;
  v_run integer;
  v_planned integer;
  v_coins integer := 40;
begin
  if exists(select 1 from public.player_quests where user_id = p_user and scope = 'week' and starts = v_monday) then return; end if;
  -- It starts on the first day with a habit.
  if not exists(select 1 from public.tasks t where t.user_id = p_user and t.archived = false and public.task_is_due(t.days, p_date)) then return; end if;

  select * into v_last from public.player_quests
  where user_id = p_user and scope = 'week' and starts < v_monday
  order by starts desc limit 1;
  if found then
    v_level := case when v_last.paid_on is not null then least(90, v_last.note + 5) else greatest(70, v_last.note - 5) end;
  end if;

  -- What was run already, and what is planned from here to Sunday.
  select coalesce(sum(t.xp_reward), 0) into v_run
  from public.task_completions tc join public.tasks t on t.id = tc.task_id
  where tc.user_id = p_user and tc.completion_date >= v_monday and tc.completion_date < p_date;
  select coalesce(sum(t.xp_reward), 0) into v_planned
  from generate_series(0, v_monday + 6 - p_date) i
  join public.tasks t on t.user_id = p_user and t.archived = false and public.task_is_due(t.days, p_date + i);

  -- The earlier weekly quest was paid this week already: not twice.
  if exists(select 1 from public.streaks where user_id = p_user and week_paid = v_monday) then v_coins := 0; end if;

  insert into public.player_quests(user_id, scope, starts, kind, target, note, coins)
  values(p_user, 'week', v_monday, 'rival',
         greatest(50, round((v_run * 10 + v_planned * 10 * v_level / 100.0) / 50) * 50)::integer, v_level, v_coins)
  on conflict (user_id, scope, starts, slot) do nothing;
end;
$$;

-- ------------------------------------------------------------
-- Paying: compare what is reached with what was paid, and settle the difference
-- ------------------------------------------------------------

create or replace function public.settle_quests(p_user uuid, p_date date)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_monday date := date_trunc('week', p_date)::date;
  v_quest public.player_quests%rowtype;
  v_reached boolean;
  v_done integer;
  v_total integer;
  v_day integer := 0;
  v_week integer := 0;
  v_habit integer := 0;
  v_coins integer;
begin
  -- One at a time per player (a no-op inside complete_task, which holds this lock already).
  insert into public.streaks(user_id) values(p_user) on conflict(user_id) do nothing;
  perform 1 from public.streaks where user_id = p_user for update;
  perform public.ensure_rival(p_user, p_date);

  select count(*), count(tc.id) into v_total, v_done
  from public.tasks t
  left join public.task_completions tc on tc.task_id = t.id and tc.user_id = p_user and tc.completion_date = p_date
  where t.user_id = p_user and t.archived = false and public.task_is_due(t.days, p_date);

  -- The day's quests first (slots 1 to 3), then the bonus for all of them (slot 0).
  for v_quest in
    select * from public.player_quests
    where user_id = p_user and scope = 'day' and starts = p_date
    order by slot = 0, slot
  loop
    v_reached := null;
    if v_quest.kind = 'all' then
      select count(*) > 1 and bool_and(paid_on is not null) into v_reached
      from public.player_quests where user_id = p_user and scope = 'day' and starts = p_date and slot > 0;
    elsif v_quest.kind = 'focus' then
      v_reached := v_quest.paid_on is not null
        or exists(select 1 from public.focus_sessions where user_id = p_user and focus_date = p_date);
    elsif v_quest.kind = 'hard' then
      if exists(select 1 from public.tasks t where t.user_id = p_user and t.archived = false and t.difficulty = 'hard'
                and public.task_is_due(t.days, p_date)) then
        v_reached := exists(select 1 from public.task_completions tc join public.tasks t on t.id = tc.task_id
                            where tc.user_id = p_user and tc.completion_date = p_date and t.archived = false and t.difficulty = 'hard');
      end if;
    elsif v_quest.kind = 'routine' then
      select bool_and(exists(select 1 from public.task_completions tc
                             where tc.user_id = p_user and tc.task_id = t.id and tc.completion_date = p_date)) into v_reached
      from public.tasks t join public.routines r on r.id = t.routine_id
      where t.user_id = p_user and t.archived = false and r.name = v_quest.routine and public.task_is_due(t.days, p_date);
    elsif v_quest.kind in ('missed', 'keep') then
      select case when tc.id is not null then true when public.task_is_due(t.days, p_date) then false end into v_reached
      from public.tasks t
      left join public.task_completions tc on tc.task_id = t.id and tc.user_id = p_user and tc.completion_date = p_date
      where t.id = v_quest.task_id and t.archived = false;
    end if;
    -- "Complete n habits", and any quest whose habit or routine is gone.
    if v_reached is null then
      v_reached := v_total > 0 and v_done >= least(case when v_quest.kind = 'count' then v_quest.target else 3 end, v_total);
    end if;

    if v_reached <> (v_quest.paid_on is not null) then
      v_day := v_day + case when v_reached then v_quest.coins else -v_quest.coins end;
      update public.player_quests set paid_on = case when v_reached then p_date end where id = v_quest.id;
    end if;
  end loop;

  -- The rival: every check-off of the week counts, also of habits deleted since.
  select * into v_quest from public.player_quests where user_id = p_user and scope = 'week' and starts = v_monday;
  if found then
    select coalesce(sum(t.xp_reward), 0) * 10 >= v_quest.target into v_reached
    from public.task_completions tc join public.tasks t on t.id = tc.task_id
    where tc.user_id = p_user and tc.completion_date between v_monday and v_monday + 6;
    if v_reached <> (v_quest.paid_on is not null) then
      v_week := case when v_reached then v_quest.coins else -v_quest.coins end;
      update public.player_quests set paid_on = case when v_reached then p_date end where id = v_quest.id;
    end if;
  end if;

  -- 30 times: the one still going, or the one finished on this day (an uncheck reopens it,
  -- unless another one was started since).
  select * into v_quest from public.player_quests
  where user_id = p_user and scope = 'habit' and (paid_on is null or paid_on = p_date)
  order by paid_on is not null, starts desc limit 1;
  if found then
    select count(*) >= v_quest.target into v_reached
    from public.task_completions
    where user_id = p_user and task_id = v_quest.task_id and completion_date >= v_quest.starts;
    if v_reached <> (v_quest.paid_on is not null) then
      v_habit := case when v_reached then v_quest.coins else -v_quest.coins end;
      update public.player_quests set paid_on = case when v_reached then p_date end where id = v_quest.id;
    end if;
  end if;

  v_coins := v_day + v_week + v_habit;
  if v_coins <> 0 then
    update public.player_stats set coins = greatest(0, coins + v_coins) where user_id = p_user;
    update public.daily_progress set coins_earned = greatest(0, coins_earned + v_coins)
      where user_id = p_user and progress_date = p_date;
  end if;
  return jsonb_build_object('coins', v_coins, 'day', v_day, 'week', v_week, 'habit', v_habit);
end;
$$;

-- These two are for the functions below only: they trust the player they are given.
revoke all on function public.ensure_rival(uuid,date) from public, anon, authenticated;
revoke all on function public.settle_quests(uuid,date) from public, anon, authenticated;

-- ------------------------------------------------------------
-- What the app calls
-- ------------------------------------------------------------

-- The app picks a day's quests from the habits; the first list for a day is kept. Rewards and
-- limits are decided here. p_bonus_paid, p_week_paid and "paid" only ever say that something was
-- paid before (progress moved from a device), so nothing is paid twice.
create or replace function public.sync_quests(
  p_date date, p_list jsonb default '[]'::jsonb, p_bonus_paid boolean default false, p_week_paid boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_item jsonb;
  v_kind text;
  v_task uuid;
  v_routine text;
  v_slot integer := 0;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  if p_date is null or p_date < current_date - 9 or p_date > current_date + 1 then raise exception 'Invalid quest date'; end if;

  insert into public.streaks(user_id) values(v_user) on conflict(user_id) do nothing;
  perform 1 from public.streaks where user_id = v_user for update;

  if jsonb_typeof(p_list) = 'array'
     and not exists(select 1 from public.player_quests where user_id = v_user and scope = 'day' and starts = p_date) then
    for v_item in select value from jsonb_array_elements(p_list) loop
      v_kind := v_item->>'kind';
      v_task := null;
      v_routine := null;
      continue when v_kind is null or v_kind not in ('routine', 'missed', 'keep', 'hard', 'count', 'focus');
      continue when exists(select 1 from public.player_quests
                           where user_id = v_user and scope = 'day' and starts = p_date and kind = v_kind);
      if v_kind in ('missed', 'keep') then
        select id into v_task from public.tasks where id::text = v_item->>'task' and user_id = v_user;
        continue when v_task is null;
      elsif v_kind = 'routine' then
        v_routine := left(v_item->>'routine', 160);
        continue when v_routine is null;
      end if;
      v_slot := v_slot + 1;
      insert into public.player_quests(user_id, scope, starts, slot, kind, task_id, routine, target, note, coins, paid_on)
      values(v_user, 'day', p_date, v_slot, v_kind, v_task, v_routine,
             case when v_kind = 'count' then least(3, greatest(1, coalesce((v_item->>'target')::integer, 3))) else 1 end,
             least(1000, greatest(0, coalesce((v_item->>'note')::integer, 0))), 5,
             case when (v_item->>'paid')::boolean then p_date end);
      exit when v_slot = 3;
    end loop;
    if v_slot > 0 then
      insert into public.player_quests(user_id, scope, starts, slot, kind, coins, paid_on)
      values(v_user, 'day', p_date, 0, 'all', 10, case when p_bonus_paid then p_date end);
    end if;
  end if;

  perform public.ensure_rival(v_user, p_date);
  if p_week_paid then
    update public.player_quests set paid_on = p_date
    where user_id = v_user and scope = 'week' and starts = date_trunc('week', p_date)::date and paid_on is null;
  end if;
  return public.settle_quests(v_user, p_date);
end;
$$;

-- Choose the habit to do 30 times. Replaces the one still going, if any; without a habit it only stops that one.
create or replace function public.set_habit_quest(p_task_id uuid, p_date date)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_name text;
  v_starts date;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  insert into public.streaks(user_id) values(v_user) on conflict(user_id) do nothing;
  perform 1 from public.streaks where user_id = v_user for update;

  delete from public.player_quests where user_id = v_user and scope = 'habit' and paid_on is null;
  if p_task_id is null then return jsonb_build_object('coins', 0); end if;

  select name into v_name from public.tasks where id = p_task_id and user_id = v_user and archived = false;
  if not found then raise exception 'Task not found'; end if;
  if p_date is null or p_date > current_date + 1 then raise exception 'Invalid quest date'; end if;
  -- After the last finished one, so no check-off ever counts twice.
  select greatest(p_date, max(paid_on) + 1) into v_starts
  from public.player_quests where user_id = v_user and scope = 'habit';
  insert into public.player_quests(user_id, scope, starts, kind, task_id, name, target, coins)
  values(v_user, 'habit', v_starts, 'habit', p_task_id, v_name, 30, 150);
  return public.settle_quests(v_user, least(p_date, current_date + 1));
end;
$$;

revoke all on function public.sync_quests(date,jsonb,boolean,boolean) from public, anon;
revoke all on function public.set_habit_quest(uuid,date) from public, anon;
grant execute on function public.sync_quests(date,jsonb,boolean,boolean) to authenticated;
grant execute on function public.set_habit_quest(uuid,date) to authenticated;

-- ------------------------------------------------------------
-- One check-off (or an uncheck): as before, with the new quests instead of the first two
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
  v_completed integer;
  v_total integer;
  v_any integer;
  v_quests jsonb;
  v_streak integer;
  v_undone integer;
  v_back integer := 0;
  v_comeback integer := 0;
  v_daily_bonus integer := 0;
  v_streak_bonus integer := 0;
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

  -- ---------------- Unchecked: take back what it paid ----------------
  if v_existing.id is not null then
    -- The finished day: daily bonus and milestone, streak and rest days.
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
          xp_earned = greatest(0, xp_earned - v_existing.xp_earned),
          coins_earned = greatest(0, coins_earned - v_existing.coins_earned - v_back)
      where user_id = v_user and progress_date = p_completion_date;

    v_quests := public.settle_quests(v_user, p_completion_date);

    return jsonb_build_object(
      'completed', false,
      'xp_gain', -v_existing.xp_earned,
      'coin_gain', (v_quests->>'coins')::integer - (v_existing.coins_earned + v_back)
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

  insert into public.daily_progress(
    user_id, progress_date, tasks_completed, tasks_total, xp_earned, coins_earned
  )
  values(v_user, p_completion_date, v_completed, greatest(1, v_total),
         v_task.xp_reward, v_task.coin_reward + v_comeback)
  on conflict(user_id, progress_date) do update set
    tasks_completed = v_completed,
    tasks_total = greatest(1, v_total),
    xp_earned = public.daily_progress.xp_earned + v_task.xp_reward,
    coins_earned = public.daily_progress.coins_earned + v_task.coin_reward + v_comeback,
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

    v_streaks.undo := jsonb_build_object(
      'date', p_completion_date,
      'streak', v_streaks.current_streak,
      'longest', v_streaks.longest_streak,
      'last', v_streaks.last_completed_date,
      'rest_week', v_streaks.rest_week,
      'rest_used', v_streaks.rest_used,
      'week_paid', v_streaks.week_paid,
      'coins', v_daily_bonus + v_streak_bonus
    );
    if v_streak > 1 then
      v_streaks.rest_week := v_path.week;
      v_streaks.rest_used := v_path.used;
    end if;
    v_streaks.current_streak := v_streak;
    v_streaks.longest_streak := greatest(v_streaks.longest_streak, v_streak);
    v_streaks.last_completed_date := p_completion_date;

    update public.daily_progress
      set coins_earned = coins_earned + v_daily_bonus + v_streak_bonus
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
        coins = coins + v_task.coin_reward + v_comeback + v_daily_bonus + v_streak_bonus
    where user_id = v_user;

  -- Last, so the day's row in daily_progress exists.
  v_quests := public.settle_quests(v_user, p_completion_date);

  return jsonb_build_object(
    'completed', true,
    'xp_gain', v_task.xp_reward,
    'coin_gain', v_task.coin_reward + v_comeback + v_daily_bonus + v_streak_bonus + (v_quests->>'coins')::integer,
    'daily_bonus', v_daily_bonus,
    'streak_bonus', v_streak_bonus,
    'quest_bonus', (v_quests->>'day')::integer,
    'weekly_bonus', (v_quests->>'week')::integer,
    'habit_bonus', (v_quests->>'habit')::integer,
    'comeback_bonus', v_comeback
  );
end;
$$;

revoke all on function public.complete_task(uuid,date) from public;
grant execute on function public.complete_task(uuid,date) to authenticated;

-- ------------------------------------------------------------
-- Focus blocks: as before, plus the player's own date and the focus quest
-- ------------------------------------------------------------

drop function if exists public.complete_focus_session(uuid,integer,integer);
create or replace function public.complete_focus_session(
  p_preset_id uuid default null,
  p_minutes integer default 25,
  p_round integer default 1,
  p_date date default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_id uuid;
  v_date date := coalesce(p_date, current_date);
  v_xp integer := 15;
  v_coins integer := 5;
  v_quests jsonb;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  if p_minutes < 1 or p_minutes > 180 then raise exception 'Invalid focus duration'; end if;
  if p_round < 1 then raise exception 'Invalid round'; end if;
  if v_date > current_date + 1 then v_date := current_date; end if;

  if p_preset_id is not null and not exists(
    select 1 from public.focus_presets where id=p_preset_id and user_id=v_user
  ) then raise exception 'Focus preset not found'; end if;

  insert into public.focus_sessions(
    user_id,preset_id,focus_minutes,round_number,completed_at,xp_earned,coins_earned,focus_date
  ) values(
    v_user,p_preset_id,p_minutes,p_round,timezone('utc',now()),v_xp,v_coins,v_date
  ) returning id into v_id;

  update public.player_stats
    set xp=xp+v_xp,coins=coins+v_coins
    where user_id=v_user;

  v_quests := public.settle_quests(v_user, v_date);

  return jsonb_build_object(
    'id',v_id,'minutes',p_minutes,'round',p_round,
    'xp_gain',v_xp,'coin_gain',v_coins,'quest_bonus',(v_quests->>'coins')::integer
  );
end;
$$;

revoke all on function public.complete_focus_session(uuid,integer,integer,date) from public;
grant execute on function public.complete_focus_session(uuid,integer,integer,date) to authenticated;

-- ------------------------------------------------------------
-- `rules: 3` tells the app that this file has been run. The quests come along with it.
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
    'rules', 3,
    'quests', coalesce((
      select jsonb_agg(jsonb_build_object(
        'scope', scope, 'starts', starts, 'slot', slot, 'kind', kind, 'task_id', task_id, 'routine', routine,
        'name', name, 'target', target, 'note', note, 'coins', coins, 'paid_on', paid_on))
      from public.player_quests
      where user_id = auth.uid()
        and (scope = 'habit' or (scope = 'day' and starts >= current_date - 1)
          or id = (select id from public.player_quests where user_id = auth.uid() and scope = 'week' order by starts desc limit 1))
    ), '[]'::jsonb)
  );
$$;

grant execute on function public.get_player_state() to authenticated;

commit;

-- The app reads tables through an API that remembers their columns: refresh it.
notify pgrst, 'reload schema';
