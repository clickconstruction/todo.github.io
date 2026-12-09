-- Trees with stages. A tree is a named selection of items (goals, projects, cards) laid out in stages
-- (named columns), each item on one stage and one row. A tree owns only its name, its stages and where
-- things sit: what an item requires stays tree_links and, between two cards, task_waits, so a lock reads
-- the same on every tree.
--   trees        name, sort, gate ('none' | 'stages': a later "must clear this stage first"), where it was
--                drawn from (a goal, a project or a folder), archived_at ("put away")
--   tree_stages  a tree's columns: name, sort, archived_at (only when no live item sits in it)
--   tree_items   one live place per tree and item: stage, row
-- Nothing here is deleted: trees and stages are put away, an item is taken off (archived_at).
--
-- A card can now be the locked side of a tree link (node_kind = 'task'), but only behind a goal or a
-- project: a card that waits for a card is "Waits for" (task_waits), and a card never waits for the project
-- it is in. Such a card is not available until what it requires is achieved, completed or dropped.
-- Loops are refused across both kinds of "comes first" at once (tree links, waits, and a card resting on
-- its project), so one can't be made half in one table and half in the other.

-- ── One walk for both guards ────────────────────────────────────────────────────────────────────────────
-- Does (from) rest, somewhere down the chain, on (target)? Runs with the caller's rights: as the owner it
-- sees only the owner's rows, and the link guard (security definer) passes the owner in.
create or replace function public.tree_rests_on(owner uuid, from_kind text, from_id uuid, target_kind text, target_id uuid, skip_link uuid default null)
returns boolean language sql stable set search_path = '' as $$
  with recursive down(kind, id, depth) as (
    select from_kind, from_id, 0
    union
    select x.kind, x.id, d.depth + 1 from down d
      cross join lateral (
        select l.requires_kind as kind, l.requires_id as id from public.tree_links l
         where l.node_kind = d.kind and l.node_id = d.id and l.user_id = owner
           and l.archived_at is null and l.requires_id is not null and (skip_link is null or l.id <> skip_link)
        union all
        select 'project', t.project_id from public.tasks t where d.kind = 'task' and t.id = d.id and t.user_id = owner and t.project_id is not null
        union all
        select 'task', w.waits_for from public.task_waits w where d.kind = 'task' and w.task_id = d.id and w.user_id = owner
      ) x
     where d.depth < 50)
  select exists (select 1 from down where kind = target_kind and id = target_id)
$$;
revoke execute on function public.tree_rests_on(uuid, text, uuid, text, uuid, uuid) from public, anon;
grant execute on function public.tree_rests_on(uuid, text, uuid, text, uuid, uuid) to authenticated, service_role;

-- ── A card as the locked side ───────────────────────────────────────────────────────────────────────────
alter table public.tree_links drop constraint tree_links_node_kind_check;
alter table public.tree_links add constraint tree_links_node_kind_check check (node_kind in ('goal', 'project', 'task'));

create or replace function public.tree_links_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.archived_at is not null then return new; end if;
  if new.node_kind = 'task' and new.requires_id is not null and new.requires_kind = 'task' then
    raise exception 'A card waits for a card through “Waits for”, not a tree link.' using errcode = 'check_violation';
  end if;
  if new.node_kind = 'task' and new.requires_kind = 'project'
     and exists (select 1 from public.tasks t where t.id = new.node_id and t.project_id = new.requires_id) then
    raise exception 'A card can’t wait for the project it is in: the project is done when its cards are.' using errcode = 'check_violation';
  end if;
  if not public.tree_node_owned(new.node_kind, new.node_id, new.user_id) then
    raise exception 'That goal, project or card isn''t yours.' using errcode = 'foreign_key_violation';
  end if;
  if new.requires_id is null then return new; end if;
  if not public.tree_node_owned(new.requires_kind, new.requires_id, new.user_id) then
    raise exception 'That goal, project or card isn''t yours.' using errcode = 'foreign_key_violation';
  end if;
  if new.node_kind = new.requires_kind and new.node_id = new.requires_id then
    raise exception 'A goal or project can''t require itself.' using errcode = 'check_violation';
  end if;
  if new.requires_kind = 'task' and new.node_kind = 'project'
     and exists (select 1 from public.tasks t where t.id = new.requires_id and t.project_id = new.node_id) then
    raise exception 'A project can''t require a card inside itself: on hold, it would hide the card that opens it.' using errcode = 'check_violation';
  end if;
  if public.tree_rests_on(new.user_id, new.requires_kind, new.requires_id, new.node_kind, new.node_id, new.id) then
    raise exception 'That would make a loop: it already rests on this one.' using errcode = 'check_violation';
  end if;
  return new;
end $$;

-- "Waits for" also refuses a loop that runs through the tree's links.
create or replace function public.task_waits_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.tasks t where t.id = new.task_id and t.user_id = new.user_id)
     or not exists (select 1 from public.tasks t where t.id = new.waits_for and t.user_id = new.user_id) then
    raise exception 'Task not found.';
  end if;
  if exists (
    with recursive chain(id) as (
      select w.waits_for from public.task_waits w where w.task_id = new.waits_for
      union select w.waits_for from public.task_waits w join chain c on w.task_id = c.id)
    select 1 from chain where id = new.task_id) then
    raise exception 'That would make a loop: those cards would wait for each other.';
  end if;
  if exists (select 1 from public.tree_links l where l.user_id = new.user_id and l.archived_at is null and l.requires_id is not null)
     and public.tree_rests_on(new.user_id, 'task', new.waits_for, 'task', new.task_id) then
    raise exception 'That would make a loop: it already rests on this one.';
  end if;
  if exists (
    with recursive up(id) as (select parent_id from public.tasks where id = new.task_id
      union select t.parent_id from public.tasks t join up on t.id = up.id where t.parent_id is not null)
    select 1 from up where id = new.waits_for)
  or exists (
    with recursive up(id) as (select parent_id from public.tasks where id = new.waits_for
      union select t.parent_id from public.tasks t join up on t.id = up.id where t.parent_id is not null)
    select 1 from up where id = new.task_id) then
    raise exception 'A card can’t wait for one of its own steps, or for the card it’s a step of.';
  end if;
  return new;
end $$;
revoke execute on function public.task_waits_guard() from public, anon, authenticated;

-- The cards a tree link locks right now: an accepted link behind a goal or project that isn't achieved,
-- completed or dropped. The same rule as treeLocked in js/availability.js.
create or replace function public.tree_locked_ids(owner uuid) returns uuid[]
language sql stable set search_path = '' as $$
  select coalesce(array_agg(distinct l.node_id), '{}') from public.tree_links l
    left join public.goals g on l.requires_kind = 'goal' and g.id = l.requires_id and g.user_id = owner
    left join public.projects p on l.requires_kind = 'project' and p.id = l.requires_id and p.user_id = owner
   where l.user_id = owner and l.archived_at is null and l.state = 'accepted' and l.node_kind = 'task' and l.requires_id is not null
     and coalesce(g.status, p.status) is not null and coalesce(g.status, p.status) not in ('achieved', 'completed', 'dropped')
$$;
revoke execute on function public.tree_locked_ids(uuid) from public, anon, authenticated;
grant execute on function public.tree_locked_ids(uuid) to service_role;

-- "What can be done now" (20261101000001), plus: not locked on the tech tree.
create or replace function public.available_task_ids(owner uuid, only_ids uuid[] default null, as_of timestamptz default now())
returns uuid[] language sql stable set search_path = '' as $$
with recursive
t as (select id, parent_id, project_id, sort, created_at, defer_at, steps_in_order, steps_single, waiting_on, agenda_for, daily
        from public.tasks where user_id = owner and completed_at is null and dropped_at is null),
-- each asked-about task with itself (depth 0) and every open task above it
chain(id, node, depth) as (
  select id, id, 0 from t where only_ids is null or id = any(only_ids)
  union all
  select c.id, p.id, c.depth + 1 from chain c join t n on n.id = c.node join t p on p.id = n.parent_id where c.depth < 9),
tagchain(id, cur, depth) as (
  select id, id, 0 from public.tags where user_id = owner
  union all
  select tc.id, g.parent_id, tc.depth + 1 from tagchain tc join public.tags g on g.id = tc.cur where g.parent_id is not null and tc.depth < 7),
held as (select tc.id from tagchain tc join public.tags g on g.id = tc.cur group by tc.id
          having bool_or(g.status = 'on_hold') and not bool_or(g.status = 'dropped')),
-- per open task, once: each reason it (as a link in a chain) can block
node_held as (select l.task_id as id from public.task_tags l join held h on h.id = l.tag_id
              union select n.id from t n join public.project_tags l on l.project_id = n.project_id join held h on h.id = l.tag_id),
node_waits as (select distinct w.task_id as id from public.task_waits w join t b on b.id = w.waits_for),
first_child as (select distinct on (parent_id) parent_id, id from t where parent_id is not null and daily is null
                 order by parent_id, coalesce(sort, 0), created_at, id),
first_top as (select distinct on (project_id) project_id, id from t where parent_id is null and project_id is not null and daily is null
               order by project_id, coalesce(sort, 0), created_at, id),
node_turn as (select n.id from t n
               left join t p on p.id = n.parent_id
               left join first_child fc on fc.parent_id = p.id
               left join public.projects np on np.id = n.project_id
               left join first_top ft on ft.project_id = n.project_id
              where (p.id is not null and p.steps_in_order and fc.id <> n.id)
                 or (p.id is null and np.kind = 'sequential' and ft.id <> n.id)),
blocked as (select c.id,
                   bool_or(coalesce(n.defer_at > as_of, false)) as deferred,
                   bool_or(c.depth < 8 and nh.id is not null) as held,
                   bool_or(c.depth < 8 and nw.id is not null) as waits,
                   bool_or(nt.id is not null) as turn
              from chain c join t n on n.id = c.node
              left join node_held nh on nh.id = c.node
              left join node_waits nw on nw.id = c.node
              left join node_turn nt on nt.id = c.node
             group by c.id),
has_steps as (select distinct parent_id as id from t where parent_id is not null),
person_tagged as (select distinct l.task_id as id from public.task_tags l join public.people pp on pp.tag_id = l.tag_id
                   where pp.user_id = owner and pp.archived_at is null),
tree_locked as (select unnest(public.tree_locked_ids(owner)) as id)
select coalesce(array_agg(x.id order by x.id), '{}') from t x
join blocked b on b.id = x.id
left join public.projects pr on pr.id = x.project_id
left join has_steps hs on hs.id = x.id
left join person_tagged pt on pt.id = x.id
left join tree_locked tl on tl.id = x.id
where not x.steps_single and x.daily is null
  and x.waiting_on is null and x.agenda_for is null
  and (pr.id is null or (pr.status = 'active' and (pr.defer_at is null or pr.defer_at <= as_of)))
  and hs.id is null and pt.id is null and tl.id is null
  and not b.deferred and not b.held and not b.waits and not b.turn
$$;
revoke execute on function public.available_task_ids(uuid, uuid[], timestamptz) from public, anon, authenticated;
grant execute on function public.available_task_ids(uuid, uuid[], timestamptz) to service_role;

-- ── Trees, their stages, and where items sit ────────────────────────────────────────────────────────────
create table public.trees (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) > 0 and char_length(name) <= 120),
  sort double precision not null default 0,
  gate text not null default 'none' check (gate in ('none', 'stages')),
  from_kind text check (from_kind in ('goal', 'project', 'folder')),
  from_id uuid,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.trees (user_id) where archived_at is null;

create table public.tree_stages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  tree_id uuid not null references public.trees(id) on delete cascade,
  name text not null check (length(trim(name)) > 0 and char_length(name) <= 80),
  sort double precision not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.tree_stages (user_id) where archived_at is null;
create index on public.tree_stages (tree_id);

create table public.tree_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  tree_id uuid not null references public.trees(id) on delete cascade,
  stage_id uuid not null references public.tree_stages(id) on delete cascade,
  item_kind text not null check (item_kind in ('goal', 'project', 'task')),
  item_id uuid not null,
  "row" integer not null default 0 check ("row" >= 0),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.tree_items (user_id) where archived_at is null;
create index on public.tree_items (stage_id) where archived_at is null;
create unique index tree_items_once on public.tree_items (tree_id, item_kind, item_id) where archived_at is null;

do $$ declare tbl text; begin
  foreach tbl in array array['trees', 'tree_stages', 'tree_items'] loop
    execute format('alter table public.%I enable row level security', tbl);
    execute format('create policy "owner select" on public.%I for select to authenticated using ((select auth.uid()) = user_id)', tbl);
    execute format('create policy "owner insert" on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', tbl);
    execute format('create policy "owner update" on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', tbl);
    execute format('create trigger %I before update on public.%I for each row execute function public.touch_updated_at()', tbl || '_touch', tbl);
    execute format('create trigger %I before delete on public.%I for each row execute function public.forbid_delete()', tbl || '_no_delete', tbl);
  end loop;
end $$;

-- A stage belongs to one of the owner's trees and stays in it; it is put away only when empty.
create or replace function public.tree_stages_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.tree_id <> old.tree_id then
    raise exception 'A stage stays in its tree.' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.trees t where t.id = new.tree_id and t.user_id = new.user_id) then
    raise exception 'That tree isn’t yours.' using errcode = 'foreign_key_violation';
  end if;
  if tg_op = 'UPDATE' and new.archived_at is not null and old.archived_at is null
     and exists (select 1 from public.tree_items i where i.stage_id = new.id and i.archived_at is null) then
    raise exception 'Move its items to another stage first.' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger tree_stages_guard before insert or update on public.tree_stages for each row execute function public.tree_stages_guard();

-- A place on a tree stays with its item and its tree; it sits in a live stage of that tree, and the item is
-- the owner's. Taking an item off (archived_at) is always allowed.
create or replace function public.tree_items_guard() returns trigger language plpgsql security definer set search_path = '' as $$
declare s public.tree_stages;
begin
  if tg_op = 'UPDATE' and (new.tree_id <> old.tree_id or new.item_kind <> old.item_kind or new.item_id <> old.item_id) then
    raise exception 'A place on a tree stays with its item and its tree.' using errcode = 'check_violation';
  end if;
  if new.archived_at is not null then return new; end if;
  select * into s from public.tree_stages x where x.id = new.stage_id and x.user_id = new.user_id;
  if s.id is null or s.tree_id <> new.tree_id then
    raise exception 'That stage isn’t in this tree.' using errcode = 'foreign_key_violation';
  end if;
  if s.archived_at is not null then
    raise exception 'That stage was put away.' using errcode = 'check_violation';
  end if;
  if not public.tree_node_owned(new.item_kind, new.item_id, new.user_id) then
    raise exception 'That item isn’t yours.' using errcode = 'foreign_key_violation';
  end if;
  return new;
end $$;
create trigger tree_items_guard before insert or update on public.tree_items for each row execute function public.tree_items_guard();

revoke execute on function public.tree_stages_guard() from public, anon, authenticated;
revoke execute on function public.tree_items_guard() from public, anon, authenticated;
