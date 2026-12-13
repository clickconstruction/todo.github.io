-- The shelf: books, beakers, businesses. Three shelves read as stages in order (planning, building,
-- selling), holding only what was put there.
--   shelf_items  a name on a shelf (shape), with or without a project; its own answers and notes while it
--                has no project (best, cost, notes); archived_at = "taken off the shelf"
--   shelf_log    the item's dated history: shelved, moved (from_shape → to_shape), worked (progress logged
--                by hand), put_away, brought_back; archived_at = a line taken back
--   shelf_files  where the item's files are kept: device · path (the device is a name, never looked up)
--   projects.build_cost  "If I try to build this, what does it cost?" (the other question is the project's
--                purpose, "What do I gain?")
-- Nothing here is deleted: an item, a place for files and a line of history are put away (archived_at).
-- The database writes the history, not the caller: shelving, every move, putting away and bringing back
-- each leave a dated row, so the app and the Worker cannot forget to. Only a "worked" line is written by
-- hand. shelf_unmove takes a slip back by archiving its line. Existing rows: projects gain one text
-- column, empty; nothing else that exists is touched.

alter table public.projects add column build_cost text not null default '';

create table public.shelf_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null default '' check (char_length(name) <= 200),
  shape text not null default 'book' check (shape in ('book', 'beaker', 'business')),
  project_id uuid references public.projects(id) on delete cascade, -- projects are never deleted; this only follows an account that is
  best text not null default '',
  cost text not null default '',
  notes text not null default '',
  sort double precision not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.shelf_items (user_id) where archived_at is null;
create unique index shelf_items_project_once on public.shelf_items (project_id) where archived_at is null and project_id is not null;

create table public.shelf_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  item_id uuid not null references public.shelf_items(id) on delete cascade,
  kind text not null default 'worked' check (kind in ('shelved', 'moved', 'worked', 'put_away', 'brought_back')),
  from_shape text check (from_shape in ('book', 'beaker', 'business')),
  to_shape text check (to_shape in ('book', 'beaker', 'business')),
  note text not null default '',
  at timestamptz not null default now(),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.shelf_log (user_id) where archived_at is null;
create index on public.shelf_log (item_id);

create table public.shelf_files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  item_id uuid not null references public.shelf_items(id) on delete cascade,
  device text not null default '' check (char_length(device) <= 60),
  path text not null check (length(trim(path)) > 0 and char_length(path) <= 500),
  sort double precision not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.shelf_files (user_id) where archived_at is null;
create index on public.shelf_files (item_id);

do $$ declare tbl text; begin
  foreach tbl in array array['shelf_items', 'shelf_log', 'shelf_files'] loop
    execute format('alter table public.%I enable row level security', tbl);
    execute format('create policy "owner select" on public.%I for select to authenticated using ((select auth.uid()) = user_id)', tbl);
    execute format('create policy "owner insert" on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', tbl);
    execute format('create policy "owner update" on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', tbl);
    execute format('create trigger %I before update on public.%I for each row execute function public.touch_updated_at()', tbl || '_touch', tbl);
    execute format('create trigger %I before delete on public.%I for each row execute function public.forbid_delete()', tbl || '_no_delete', tbl);
  end loop;
end $$;

-- ── An item: a name or a project, the owner's project, and a project on the shelf at most once ──────────
create or replace function public.shelf_items_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.user_id <> old.user_id then
    raise exception 'An item stays with its owner.' using errcode = 'check_violation';
  end if;
  if new.project_id is not null then
    if not exists (select 1 from public.projects p where p.id = new.project_id and p.user_id = new.user_id) then
      raise exception 'That project isn’t yours.' using errcode = 'foreign_key_violation';
    end if;
    if new.archived_at is null and exists (select 1 from public.shelf_items x
        where x.id <> new.id and x.archived_at is null and x.user_id = new.user_id and x.project_id = new.project_id) then
      raise exception 'That project is already on the shelf.' using errcode = 'unique_violation';
    end if;
  elsif length(trim(coalesce(new.name, ''))) = 0 then
    raise exception 'Something on the shelf needs a name or a project.' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger shelf_items_guard before insert or update on public.shelf_items for each row execute function public.shelf_items_guard();

-- ── The history: written by the database. By hand, only "worked on it" is added; a line keeps its item
-- and its kind; its day may be corrected, never into the future. ────────────────────────────────────────
create or replace function public.shelf_log_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.shelf_items i where i.id = new.item_id and i.user_id = new.user_id) then
    raise exception 'That shelf item isn’t yours.' using errcode = 'foreign_key_violation';
  end if;
  if tg_op = 'UPDATE' and (new.item_id <> old.item_id or new.kind <> old.kind) then
    raise exception 'A line of the shelf’s history stays where it is.' using errcode = 'check_violation';
  end if;
  -- pg_trigger_depth() is 1 when the row comes straight from a caller, 2 when shelf_items_log wrote it
  if tg_op = 'INSERT' and new.kind <> 'worked' and pg_trigger_depth() < 2 then
    raise exception 'The shelf writes that line itself.' using errcode = 'check_violation';
  end if;
  if new.at > now() + interval '1 minute' then
    raise exception 'A line of the shelf’s history can’t be dated in the future.' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger shelf_log_guard before insert or update on public.shelf_log for each row execute function public.shelf_log_guard();

create or replace function public.shelf_items_log() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('shelf.quiet', true), '') = 'on' then return null; end if; -- shelf_unmove takes a move back without a line
  if tg_op = 'INSERT' then
    insert into public.shelf_log (user_id, item_id, kind, to_shape) values (new.user_id, new.id, 'shelved', new.shape);
    return null;
  end if;
  if new.shape <> old.shape then
    insert into public.shelf_log (user_id, item_id, kind, from_shape, to_shape) values (new.user_id, new.id, 'moved', old.shape, new.shape);
  end if;
  if new.archived_at is not null and old.archived_at is null then
    insert into public.shelf_log (user_id, item_id, kind, from_shape) values (new.user_id, new.id, 'put_away', new.shape);
  end if;
  if new.archived_at is null and old.archived_at is not null then
    insert into public.shelf_log (user_id, item_id, kind, to_shape) values (new.user_id, new.id, 'brought_back', new.shape);
  end if;
  return null;
end $$;
create trigger shelf_items_log after insert or update on public.shelf_items for each row execute function public.shelf_items_log();

-- ── A place for files stays with its item ───────────────────────────────────────────────────────────────
create or replace function public.shelf_files_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.shelf_items i where i.id = new.item_id and i.user_id = new.user_id) then
    raise exception 'That shelf item isn’t yours.' using errcode = 'foreign_key_violation';
  end if;
  if tg_op = 'UPDATE' and new.item_id <> old.item_id then
    raise exception 'A place for files stays with its item.' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger shelf_files_guard before insert or update on public.shelf_files for each row execute function public.shelf_files_guard();

revoke execute on function public.shelf_items_guard() from public, anon, authenticated;
revoke execute on function public.shelf_log_guard() from public, anon, authenticated;
revoke execute on function public.shelf_items_log() from public, anon, authenticated;
revoke execute on function public.shelf_files_guard() from public, anon, authenticated;

-- ── Take a slip back: the item returns to the shelf it came from and the move's line is archived. Only
-- the latest move, and only while the item is still where that move put it. The Worker names the owner. ──
create or replace function public.shelf_unmove(p_log uuid, owner uuid default null) returns jsonb
language plpgsql set search_path = '' as $$
declare uid uuid := coalesce((select auth.uid()), owner); l public.shelf_log; it public.shelf_items;
begin
  select * into l from public.shelf_log x where x.id = p_log and x.user_id = uid and x.kind = 'moved' and x.archived_at is null;
  if found then select * into it from public.shelf_items i where i.id = l.item_id and i.user_id = uid for update; end if;
  if it.id is null then raise exception 'That move isn’t there to take back.' using errcode = 'no_data_found'; end if;
  if it.shape <> l.to_shape or exists (select 1 from public.shelf_log x
      where x.item_id = it.id and x.kind = 'moved' and x.archived_at is null and x.at > l.at) then
    raise exception 'It has moved again since.' using errcode = 'check_violation';
  end if;
  perform set_config('shelf.quiet', 'on', true);
  update public.shelf_items set shape = l.from_shape where id = it.id returning * into it;
  perform set_config('shelf.quiet', 'off', true);
  update public.shelf_log set archived_at = now() where id = l.id;
  return to_jsonb(it);
end $$;
revoke execute on function public.shelf_unmove(uuid, uuid) from public, anon;
grant execute on function public.shelf_unmove(uuid, uuid) to authenticated, service_role;

-- ── What was done lately in each project on the shelf, in one read. The app only keeps the last day of
-- finished cards. Dailies are not counted. → [{ project_id, last_done, done_recent, last_added, open }] ──
create or replace function public.shelf_activity(recent timestamptz, owner uuid default null) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('project_id', x.project_id, 'last_done', x.last_done, 'done_recent', x.done_recent,
                                               'last_added', x.last_added, 'open', x.open)), '[]'::jsonb)
  from (select i.project_id,
               max(t.completed_at) as last_done,
               count(t.id) filter (where t.completed_at >= shelf_activity.recent) as done_recent,
               max(t.created_at) filter (where t.dropped_at is null) as last_added,
               count(t.id) filter (where t.completed_at is null and t.dropped_at is null) as open
          from public.shelf_items i
          left join public.tasks t on t.project_id = i.project_id and t.user_id = i.user_id and t.daily is null
         where i.user_id = coalesce((select auth.uid()), shelf_activity.owner) and i.archived_at is null and i.project_id is not null
         group by i.project_id) x
$$;
revoke execute on function public.shelf_activity(timestamptz, uuid) from public, anon;
grant execute on function public.shelf_activity(timestamptz, uuid) to authenticated, service_role;
