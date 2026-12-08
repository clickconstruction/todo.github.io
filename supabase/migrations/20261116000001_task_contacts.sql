-- The contact log: one row each time the user tells someone about a card. An `ask` is the handing over
-- (Delegate), a `nudge` a later check-in. Each says how (`via`) and when (`at`, which can be set to an
-- earlier time: "I told him on Friday"). Rows are a log: kept, never deleted; one made by mistake is
-- archived. A contact's card and person are the owner's own, and it stays on them.
-- tasks.delegated_at stays the time of the first ask, and follows that ask when its time is corrected.

create table public.task_contacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  person_id uuid not null references public.people(id) on delete cascade,
  kind text not null default 'ask' check (kind in ('ask', 'nudge')),
  via text not null check (via in ('email', 'text', 'in_person', 'phone', 'chat', 'task_list')),
  at timestamptz not null default now(),
  note text not null default '' check (length(note) <= 500),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.task_contacts (user_id);
create index on public.task_contacts (task_id);
create index on public.task_contacts (person_id);
alter table public.task_contacts enable row level security;
create policy "owner select" on public.task_contacts for select to authenticated using ((select auth.uid()) = user_id);
create policy "owner insert" on public.task_contacts for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "owner update" on public.task_contacts for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create trigger task_contacts_touch before update on public.task_contacts for each row execute function public.touch_updated_at();
create trigger task_contacts_no_delete before delete on public.task_contacts for each row execute function public.forbid_delete();

-- Both ends are the owner's, and a contact never moves to another card, person or kind.
create or replace function public.task_contacts_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (new.task_id is distinct from old.task_id or new.person_id is distinct from old.person_id
      or new.kind is distinct from old.kind or new.user_id is distinct from old.user_id) then
    raise exception 'A contact stays on its card and its person.' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.tasks t where t.id = new.task_id and t.user_id = new.user_id)
     or not exists (select 1 from public.people p where p.id = new.person_id and p.user_id = new.user_id) then
    raise exception 'The card and the person must both be yours.' using errcode = 'foreign_key_violation';
  end if;
  return new;
end $$;
create trigger task_contacts_guard before insert or update on public.task_contacts
  for each row execute function public.task_contacts_guard();

-- The first ask is the card's delegated_at. A new ask earlier than it (or the first one recorded) sets it;
-- when the first ask's time is corrected, or that ask is archived, it moves to the earliest ask left from
-- then on. Only for the person the card is waiting on now: an old ask to someone else changes nothing.
create or replace function public.task_contacts_first_ask() returns trigger
language plpgsql set search_path = '' as $$
declare t public.tasks; firstleft timestamptz;
begin
  if new.kind <> 'ask' then return new; end if;
  select * into t from public.tasks where id = new.task_id;
  if t.waiting_on is distinct from new.person_id then return new; end if;
  if tg_op = 'INSERT' then
    if new.archived_at is null and (t.delegated_at is null or new.at < t.delegated_at) then
      update public.tasks set delegated_at = new.at where id = t.id;
    end if;
    return new;
  end if;
  if new.archived_at is null and new.at < t.delegated_at then
    update public.tasks set delegated_at = new.at where id = t.id; -- set to an earlier time
  elsif old.archived_at is null and old.at = t.delegated_at and (new.at <> old.at or new.archived_at is not null) then
    select min(c.at) into firstleft from public.task_contacts c
      where c.task_id = t.id and c.person_id = new.person_id and c.kind = 'ask' and c.archived_at is null and c.at >= old.at;
    if firstleft is not null then update public.tasks set delegated_at = firstleft where id = t.id; end if;
  end if;
  return new;
end $$;
create trigger task_contacts_first_ask after insert or update of at, archived_at on public.task_contacts
  for each row execute function public.task_contacts_first_ask();

-- Cards already handed over by email (BCC or CC to the Inbox address) get the ask the app knows about.
insert into public.task_contacts (user_id, task_id, person_id, kind, via, at)
  select t.user_id, t.id, t.waiting_on, 'ask', 'email', t.delegated_at
  from public.tasks t
  where t.source = 'email' and t.waiting_on is not null and t.delegated_at is not null;
