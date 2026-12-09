-- Day buckets: a day is a row of buckets, each pouring into the next (js/bucket-rules.js has the gate).
--   day_buckets       what comes back every morning: the buckets, in order. kind 'lines' holds lines; the one
--                     'rest' bucket is the rest of the lists. `six` marks the bucket Six's cards land in (one),
--                     `minutes` is a time goal: the bucket is also full when that much time was spent today.
--   day_bucket_lines  a bucket's own lines: a daily (points at a daily action; the same checkbox as in Today)
--                     or a label (a plain line, every day when `day` is null, else for that day only).
--   daily_reviews.buckets  what belongs to one day, beside Six's list (focus): which bucket each card sits in
--                     (of), the labels ticked (ticked), buckets set aside (skipped), minutes spent (minutes, and
--                     timing while a timer runs), how the day stood (record), and what came over (carried_lines).
-- Buckets and lines are put away (archived_at), never deleted. Each piece of a day is changed by its own
-- function, under a lock on the day's row, so two devices (or the app and the MCP) never overwrite each other.

create table public.day_buckets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 60),
  kind text not null default 'lines' check (kind in ('lines', 'rest')),
  six boolean not null default false,
  minutes int check (minutes between 1 and 600),
  sort double precision not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint day_buckets_rest_is_plain check (kind = 'lines' or (not six and minutes is null))
);
create index on public.day_buckets (user_id);
create unique index day_buckets_one_rest on public.day_buckets (user_id) where kind = 'rest' and archived_at is null;
alter table public.day_buckets enable row level security;
create policy "owner select" on public.day_buckets for select to authenticated using ((select auth.uid()) = user_id);
create policy "owner insert" on public.day_buckets for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "owner update" on public.day_buckets for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create trigger day_buckets_touch before update on public.day_buckets for each row execute function public.touch_updated_at();
create trigger day_buckets_no_delete before delete on public.day_buckets for each row execute function public.forbid_delete();

-- A bucket keeps its kind, and one bucket is the rest of the lists.
create or replace function public.day_buckets_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.kind is distinct from old.kind then
    raise exception 'A bucket keeps its kind.' using errcode = 'check_violation';
  end if;
  if new.kind = 'rest' and new.archived_at is null and exists (select 1 from public.day_buckets b where b.user_id = new.user_id and b.kind = 'rest' and b.archived_at is null and b.id <> new.id) then
    raise exception 'One bucket is the rest of your lists.' using errcode = 'unique_violation';
  end if;
  return new;
end $$;
create trigger day_buckets_guard before insert or update on public.day_buckets
  for each row execute function public.day_buckets_guard();

-- Six's cards land in one bucket: marking one takes the mark off the others.
create or replace function public.day_buckets_one_six() returns trigger
language plpgsql set search_path = '' as $$
begin
  update public.day_buckets b set six = false where b.user_id = new.user_id and b.id <> new.id and b.six;
  return new;
end $$;
create trigger day_buckets_one_six after insert or update of six on public.day_buckets
  for each row when (new.six) execute function public.day_buckets_one_six();

create table public.day_bucket_lines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  bucket_id uuid not null references public.day_buckets(id) on delete cascade,
  kind text not null check (kind in ('daily', 'label')),
  task_id uuid references public.tasks(id) on delete cascade,
  title text not null default '' check (length(title) <= 200),
  day date,
  carried_from uuid references public.day_bucket_lines(id) on delete set null,
  sort double precision not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint day_bucket_lines_shape check (
    (kind = 'daily' and task_id is not null and day is null)
    or (kind = 'label' and task_id is null and length(trim(title)) > 0))
);
create index on public.day_bucket_lines (user_id);
create index on public.day_bucket_lines (bucket_id);
create index on public.day_bucket_lines (carried_from) where carried_from is not null;
create unique index day_bucket_lines_one_daily on public.day_bucket_lines (task_id) where kind = 'daily' and archived_at is null;
alter table public.day_bucket_lines enable row level security;
create policy "owner select" on public.day_bucket_lines for select to authenticated using ((select auth.uid()) = user_id);
create policy "owner insert" on public.day_bucket_lines for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "owner update" on public.day_bucket_lines for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create trigger day_bucket_lines_touch before update on public.day_bucket_lines for each row execute function public.touch_updated_at();
create trigger day_bucket_lines_no_delete before delete on public.day_bucket_lines for each row execute function public.forbid_delete();

-- A line sits in one of its owner's buckets that holds lines; a daily line points at a daily action of
-- theirs (not a weekly or longer check), once; a line keeps its kind, its action and its day. Putting a
-- line away is always allowed.
create or replace function public.day_bucket_lines_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  b public.day_buckets;
begin
  select * into b from public.day_buckets x where x.id = new.bucket_id and x.user_id = new.user_id;
  if b.id is null then raise exception 'That bucket isn''t yours.' using errcode = 'foreign_key_violation'; end if;
  if b.kind = 'rest' then raise exception 'The rest of your lists has no lines of its own.' using errcode = 'check_violation'; end if;
  if tg_op = 'UPDATE' and (new.kind is distinct from old.kind or new.task_id is distinct from old.task_id or new.day is distinct from old.day) then
    raise exception 'A line keeps its kind, its action and its day.' using errcode = 'check_violation';
  end if;
  if new.archived_at is not null then return new; end if;
  if b.archived_at is not null then raise exception 'That bucket was put away.' using errcode = 'check_violation'; end if;
  if new.kind = 'daily' then
    if not exists (select 1 from public.tasks t where t.id = new.task_id and t.user_id = new.user_id and t.daily is not null and not (t.daily ? 'every')) then
      raise exception 'That action isn''t a daily one.' using errcode = 'foreign_key_violation';
    end if;
    if exists (select 1 from public.day_bucket_lines l where l.user_id = new.user_id and l.kind = 'daily' and l.task_id = new.task_id and l.archived_at is null and l.id <> new.id) then
      raise exception 'That daily is already in a bucket.' using errcode = 'unique_violation';
    end if;
  end if;
  return new;
end $$;
create trigger day_bucket_lines_guard before insert or update on public.day_bucket_lines
  for each row execute function public.day_bucket_lines_guard();

alter table public.daily_reviews add column buckets jsonb not null default '{}' check (jsonb_typeof(buckets) = 'object');

-- The day's row, locked for the change that follows, made when there is none; and its bucket pieces with
-- every key present. Not a day further off than tomorrow (anywhere in the world).
create or replace function public.bucket_day(p_day date, uid uuid) returns public.daily_reviews
language plpgsql set search_path = '' as $$
declare
  cur public.daily_reviews;
begin
  if uid is null then raise exception 'Not signed in.'; end if;
  if p_day is null then raise exception 'Which day?'; end if;
  if p_day > (now() at time zone 'utc')::date + 2 then raise exception 'That day hasn''t come yet.'; end if;
  select * into cur from public.daily_reviews d where d.user_id = uid and d.day = p_day for update;
  if cur.id is null then
    insert into public.daily_reviews (user_id, day) values (uid, p_day) on conflict (user_id, day) do nothing;
    select * into cur from public.daily_reviews d where d.user_id = uid and d.day = p_day for update;
  end if;
  if cur.id is null then raise exception 'No list for that day.'; end if;
  cur.buckets := '{"of":{},"ticked":[],"skipped":{},"minutes":{},"timing":{},"record":{},"carried_lines":[],"lines_carried_at":null}'::jsonb || cur.buckets;
  return cur;
end $$;
revoke execute on function public.bucket_day(date, uuid) from public, anon;
grant execute on function public.bucket_day(date, uuid) to authenticated, service_role;

-- Times are written to the millisecond (to_jsonb of a timestamp has six places, more than every browser's
-- Date.parse promises to read).

-- A bucket of this owner that is in use and holds lines.
create or replace function public.bucket_live(p_bucket uuid, uid uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.day_buckets b where b.id = p_bucket and b.user_id = uid and b.archived_at is null and b.kind = 'lines');
$$;
revoke execute on function public.bucket_live(uuid, uuid) from public, anon;
grant execute on function public.bucket_live(uuid, uuid) to authenticated, service_role;

-- A day's pieces with one bucket's timer stopped: its whole minutes up to p_until are added to what is
-- written down.
create or replace function public.bucket_stop(bag jsonb, p_bucket text, p_until timestamptz) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  since timestamptz := (bag->'timing'->>p_bucket)::timestamptz;
  had int := coalesce((bag->'minutes'->>p_bucket)::int, 0);
begin
  if since is null then return bag; end if;
  bag := jsonb_set(bag, array['minutes', p_bucket], to_jsonb(least(1440, had + greatest(0, floor(extract(epoch from (p_until - since)) / 60)::int))));
  return bag #- array['timing', p_bucket];
end $$;
revoke execute on function public.bucket_stop(jsonb, text, timestamptz) from public, anon;
grant execute on function public.bucket_stop(jsonb, text, timestamptz) to authenticated, service_role;

-- Tick a label for a day, or take the tick back.
create or replace function public.bucket_tick(p_day date, p_line uuid, p_on boolean, owner uuid default null) returns public.daily_reviews
language plpgsql set search_path = '' as $$
declare
  uid uuid := coalesce((select auth.uid()), bucket_tick.owner);
  cur public.daily_reviews := public.bucket_day(p_day, uid);
  l public.day_bucket_lines;
  bag jsonb := cur.buckets;
begin
  select * into l from public.day_bucket_lines x where x.id = p_line and x.user_id = uid;
  if l.id is null or l.kind <> 'label' then raise exception 'That line isn''t a label of yours.'; end if;
  if l.day is not null and l.day <> p_day then raise exception 'That label belongs to another day.'; end if;
  if p_on and l.archived_at is not null then raise exception 'That label was put away.'; end if;
  bag := jsonb_set(bag, '{ticked}', (bag->'ticked') - l.id::text);
  if p_on then bag := jsonb_set(bag, '{ticked}', (bag->'ticked') || to_jsonb(l.id::text)); end if;
  update public.daily_reviews d set buckets = bag where d.id = cur.id returning * into cur;
  return cur;
end $$;
revoke execute on function public.bucket_tick(date, uuid, boolean, uuid) from public, anon;
grant execute on function public.bucket_tick(date, uuid, boolean, uuid) to authenticated, service_role;

-- "Not today": set a bucket aside for a day (recorded as skipped, never as full), or take that back.
create or replace function public.bucket_skip(p_day date, p_bucket uuid, p_on boolean, owner uuid default null) returns public.daily_reviews
language plpgsql set search_path = '' as $$
declare
  uid uuid := coalesce((select auth.uid()), bucket_skip.owner);
  cur public.daily_reviews := public.bucket_day(p_day, uid);
  bag jsonb := cur.buckets;
begin
  if not public.bucket_live(p_bucket, uid) then raise exception 'That bucket isn''t yours.'; end if;
  if not p_on then bag := bag #- array['skipped', p_bucket::text];
  elsif not (bag->'skipped') ? p_bucket::text then bag := jsonb_set(bag, array['skipped', p_bucket::text], to_jsonb(date_trunc('milliseconds', now())));
  end if;
  update public.daily_reviews d set buckets = bag where d.id = cur.id returning * into cur;
  return cur;
end $$;
revoke execute on function public.bucket_skip(date, uuid, boolean, uuid) from public, anon;
grant execute on function public.bucket_skip(date, uuid, boolean, uuid) to authenticated, service_role;

-- Minutes spent in a bucket that has a time goal: the day's total, written down. A running timer is
-- stopped first, since what is written down is the whole of it.
create or replace function public.bucket_minutes(p_day date, p_bucket uuid, p_minutes int, owner uuid default null) returns public.daily_reviews
language plpgsql set search_path = '' as $$
declare
  uid uuid := coalesce((select auth.uid()), bucket_minutes.owner);
  cur public.daily_reviews := public.bucket_day(p_day, uid);
  bag jsonb := cur.buckets;
begin
  if not public.bucket_live(p_bucket, uid) then raise exception 'That bucket isn''t yours.'; end if;
  if not exists (select 1 from public.day_buckets b where b.id = p_bucket and b.minutes is not null) then raise exception 'That bucket has no time goal.'; end if;
  if p_minutes is null or p_minutes < 0 or p_minutes > 1440 then raise exception 'Minutes are a whole number, 0 to 1440.'; end if;
  bag := bag #- array['timing', p_bucket::text];
  bag := jsonb_set(bag, array['minutes', p_bucket::text], to_jsonb(p_minutes));
  update public.daily_reviews d set buckets = bag where d.id = cur.id returning * into cur;
  return cur;
end $$;
revoke execute on function public.bucket_minutes(date, uuid, int, uuid) from public, anon;
grant execute on function public.bucket_minutes(date, uuid, int, uuid) to authenticated, service_role;

-- A bucket's timer, by the database's clock. One runs at a time: starting one stops the others and keeps
-- their whole minutes; stopping one keeps its own.
create or replace function public.bucket_timer(p_day date, p_bucket uuid, p_on boolean, owner uuid default null) returns public.daily_reviews
language plpgsql set search_path = '' as $$
declare
  uid uuid := coalesce((select auth.uid()), bucket_timer.owner);
  cur public.daily_reviews := public.bucket_day(p_day, uid);
  bag jsonb := cur.buckets;
  k text;
begin
  if not public.bucket_live(p_bucket, uid) then raise exception 'That bucket isn''t yours.'; end if;
  if not exists (select 1 from public.day_buckets b where b.id = p_bucket and b.minutes is not null) then raise exception 'That bucket has no time goal.'; end if;
  if p_on then
    for k in select jsonb_object_keys(bag->'timing') loop
      if k <> p_bucket::text then bag := public.bucket_stop(bag, k, now()); end if;
    end loop;
    if not (bag->'timing') ? p_bucket::text then bag := jsonb_set(bag, array['timing', p_bucket::text], to_jsonb(date_trunc('milliseconds', now()))); end if;
  else
    bag := public.bucket_stop(bag, p_bucket::text, now());
  end if;
  update public.daily_reviews d set buckets = bag where d.id = cur.id returning * into cur;
  return cur;
end $$;
revoke execute on function public.bucket_timer(date, uuid, boolean, uuid) from public, anon;
grant execute on function public.bucket_timer(date, uuid, boolean, uuid) to authenticated, service_role;

-- Put cards of the day into a bucket (p_bucket null: back to where Six's cards land).
create or replace function public.bucket_place(p_day date, p_tasks uuid[], p_bucket uuid, owner uuid default null) returns public.daily_reviews
language plpgsql set search_path = '' as $$
declare
  uid uuid := coalesce((select auth.uid()), bucket_place.owner);
  cur public.daily_reviews := public.bucket_day(p_day, uid);
  bag jsonb := cur.buckets;
  t uuid;
begin
  if p_bucket is not null and not public.bucket_live(p_bucket, uid) then raise exception 'That bucket isn''t yours.'; end if;
  if exists (select 1 from unnest(coalesce(p_tasks, '{}')) x where not exists (select 1 from public.tasks k where k.id = x and k.user_id = uid)) then raise exception 'That card isn''t yours.'; end if;
  foreach t in array coalesce(p_tasks, '{}') loop
    if p_bucket is null then bag := bag #- array['of', t::text];
    else bag := jsonb_set(bag, array['of', t::text], to_jsonb(p_bucket::text));
    end if;
  end loop;
  update public.daily_reviews d set buckets = bag where d.id = cur.id returning * into cur;
  return cur;
end $$;
revoke execute on function public.bucket_place(date, uuid[], uuid, uuid) from public, anon;
grant execute on function public.bucket_place(date, uuid[], uuid, uuid) to authenticated, service_role;

-- How the day stood: {bucket id: {state: full | skipped | open, ...}}. The last word written is the record.
create or replace function public.bucket_record(p_day date, p_record jsonb, owner uuid default null) returns public.daily_reviews
language plpgsql set search_path = '' as $$
declare
  uid uuid := coalesce((select auth.uid()), bucket_record.owner);
  cur public.daily_reviews := public.bucket_day(p_day, uid);
  rec jsonb := coalesce(p_record, '{}');
begin
  if jsonb_typeof(rec) <> 'object' then raise exception 'A record is one entry per bucket.'; end if;
  if exists (select 1 from jsonb_each(rec) e where not exists (select 1 from public.day_buckets b where b.id::text = e.key and b.user_id = uid)) then raise exception 'That bucket isn''t yours.'; end if;
  if exists (select 1 from jsonb_each(rec) e where jsonb_typeof(e.value) <> 'object' or coalesce(e.value->>'state', '') not in ('full', 'skipped', 'open')) then raise exception 'A bucket was full, skipped or left open.'; end if;
  update public.daily_reviews d set buckets = jsonb_set(cur.buckets, '{record}', rec) where d.id = cur.id returning * into cur;
  return cur;
end $$;
revoke execute on function public.bucket_record(date, jsonb, uuid) from public, anon;
grant execute on function public.bucket_record(date, jsonb, uuid) to authenticated, service_role;

-- A new day, once: one-off labels left unticked on the latest earlier day that had any come over (a label
-- that already came over and was left again stays behind), and the cards Six's carry brought keep the
-- bucket they were in. A timer left running on an earlier day is stopped at the end of that day (the
-- owner's time zone), every time this is called.
create or replace function public.bucket_carry(p_day date, owner uuid default null) returns public.daily_reviews
language plpgsql set search_path = '' as $$
declare
  uid uuid := coalesce((select auth.uid()), bucket_carry.owner);
  cur public.daily_reviews := public.bucket_day(p_day, uid);
  bag jsonb := cur.buckets;
  tz text;
  o record;
  k text;
  obag jsonb;
  pd date;
  prev_ticked jsonb := '[]';
  pof jsonb := '{}';
  made jsonb := '[]';
  l record;
  nid uuid;
  tid text;
begin
  select s.timezone into tz from public.user_settings s where s.user_id = uid;
  if tz is null or not exists (select 1 from pg_catalog.pg_timezone_names n where n.name = tz) then tz := 'UTC'; end if;
  for o in select d.id, d.day, d.buckets from public.daily_reviews d where d.user_id = uid and d.day < p_day and d.buckets->'timing' is not null and d.buckets->'timing' <> '{}'::jsonb for update loop
    obag := o.buckets;
    for k in select jsonb_object_keys(obag->'timing') loop
      obag := public.bucket_stop(jsonb_build_object('minutes', '{}'::jsonb) || obag, k, least(now(), ((o.day + 1)::timestamp at time zone tz)));
    end loop;
    update public.daily_reviews d set buckets = obag where d.id = o.id;
  end loop;
  if bag->>'lines_carried_at' is not null then return cur; end if;
  select max(x.day) into pd from public.day_bucket_lines x
    where x.user_id = uid and x.kind = 'label' and x.archived_at is null and x.day < p_day and public.bucket_live(x.bucket_id, uid);
  if pd is not null then
    select coalesce(d.buckets->'ticked', '[]') into prev_ticked from public.daily_reviews d where d.user_id = uid and d.day = pd;
    for l in select x.* from public.day_bucket_lines x
      where x.user_id = uid and x.kind = 'label' and x.archived_at is null and x.day = pd and x.carried_from is null
        and public.bucket_live(x.bucket_id, uid) and not coalesce(prev_ticked, '[]') ? x.id::text
      order by x.sort, x.created_at loop
      insert into public.day_bucket_lines (user_id, bucket_id, kind, title, day, carried_from, sort)
        values (uid, l.bucket_id, 'label', l.title, p_day, l.id, l.sort) returning id into nid;
      made := made || to_jsonb(nid::text);
    end loop;
  end if;
  select coalesce(d.buckets->'of', '{}') into pof from public.daily_reviews d where d.user_id = uid and d.day < p_day order by d.day desc limit 1;
  for tid in select jsonb_array_elements_text(cur.carried) loop
    if not (bag->'of') ? tid and coalesce(pof, '{}') ? tid and public.bucket_live((pof->>tid)::uuid, uid) then
      bag := jsonb_set(bag, array['of', tid], pof->tid);
    end if;
  end loop;
  bag := jsonb_set(jsonb_set(bag, '{carried_lines}', made), '{lines_carried_at}', to_jsonb(date_trunc('milliseconds', now())));
  update public.daily_reviews d set buckets = bag where d.id = cur.id returning * into cur;
  return cur;
end $$;
revoke execute on function public.bucket_carry(date, uuid) from public, anon;
grant execute on function public.bucket_carry(date, uuid) to authenticated, service_role;

-- Take back the labels that came over (they are put away; the day stays marked, so it isn't redone).
create or replace function public.bucket_uncarry(p_day date, owner uuid default null) returns public.daily_reviews
language plpgsql set search_path = '' as $$
declare
  uid uuid := coalesce((select auth.uid()), bucket_uncarry.owner);
  cur public.daily_reviews := public.bucket_day(p_day, uid);
begin
  update public.day_bucket_lines l set archived_at = now()
    where l.user_id = uid and l.archived_at is null and (cur.buckets->'carried_lines') ? l.id::text;
  update public.daily_reviews d set buckets = jsonb_set(cur.buckets, '{carried_lines}', '[]') where d.id = cur.id returning * into cur;
  return cur;
end $$;
revoke execute on function public.bucket_uncarry(date, uuid) from public, anon;
grant execute on function public.bucket_uncarry(date, uuid) to authenticated, service_role;
