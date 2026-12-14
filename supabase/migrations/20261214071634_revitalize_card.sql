-- Revitalize Card. Edits, filing, step creation and links are one transaction.
-- An omitted preference uses the shared app/Worker default. A skip is local to one card.
alter table public.user_settings add column field_preferences jsonb not null default '{}'
  check (jsonb_typeof(field_preferences) = 'object'
    and field_preferences - array['title','gain','notes','steps','project','tags','duration','planned','due','person','follow'] = '{}'
    and not jsonb_path_exists(field_preferences, 'strict $.* ? (@.type() != "string" || (@ != "essential" && @ != "helpful" && @ != "unnecessary"))'));
alter table public.tasks
  add column field_skips text[] not null default '{}'
    check (field_skips <@ array['title','gain','notes','steps','project','tags','duration','planned','due','person','follow']
           and coalesce(array_ndims(field_skips),1) = 1),
  add column card_intent text check (card_intent in ('single','outcome','delegate','timebox','file'));

-- Keep receipts outside the Data API. Both RPCs run with caller permissions and RLS.
create schema revitalize_private;
revoke all on schema revitalize_private from public, anon;
grant usage on schema revitalize_private to authenticated, service_role;
create table revitalize_private.changes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid not null references public.tasks(id),
  original jsonb not null,
  original_tags uuid[] not null,
  step_ids uuid[] not null,
  saved_hash bytea not null,
  created_at timestamptz not null default now(),
  undone_at timestamptz
);
create index on revitalize_private.changes(user_id);
create index on revitalize_private.changes(task_id);
alter table revitalize_private.changes enable row level security;
create policy "owner" on revitalize_private.changes to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on revitalize_private.changes from public, anon, authenticated, service_role;
grant select, insert, update(undone_at) on revitalize_private.changes to authenticated, service_role;
create trigger changes_no_delete before delete on revitalize_private.changes
  for each row execute function public.forbid_delete();

-- Lock the card's family before reading its links. Moving a card also moves existing
-- descendants. A changed child, a newly attached step or a changed wait must block Undo.
create function revitalize_private.fingerprint(uid uuid, card uuid) returns bytea
language plpgsql security invoker set search_path = '' set timezone = 'UTC' as $$
declare family uuid[];
begin
  with recursive branch(id) as (
    select card union select t.id from public.tasks t join branch b on t.parent_id=b.id where t.user_id=uid
  ) select array(select t.id from public.tasks t join branch b on b.id=t.id
                 where t.user_id=uid order by t.id for update of t) into family;
  perform 1 from public.task_tags x where x.user_id=uid and x.task_id=any(family) for update;
  perform 1 from public.task_waits w where w.user_id=uid and (w.task_id=any(family) or w.waits_for=any(family)) for update;
  return sha256(convert_to(jsonb_build_array(
    (select jsonb_agg(t order by t.id) from public.tasks t where t.user_id=uid and t.id=any(family)),
    (select jsonb_agg(x order by x.task_id,x.tag_id) from public.task_tags x where x.user_id=uid and x.task_id=any(family)),
    (select jsonb_agg(w order by w.task_id,w.waits_for) from public.task_waits w where w.user_id=uid and (w.task_id=any(family) or w.waits_for=any(family))),
    (select jsonb_agg(a order by a.id) from public.attachments a where a.user_id=uid and a.task_id=any(family)),
    (select jsonb_agg(n order by n.id) from public.notifications n where n.user_id=uid and n.task_id=any(family)),
    (select jsonb_agg(c order by c.id) from public.task_contacts c where c.user_id=uid and c.task_id=any(family)),
    (select jsonb_agg(l order by l.id) from public.tree_links l where l.user_id=uid and ((l.node_kind='task' and l.node_id=any(family)) or (l.requires_kind='task' and l.requires_id=any(family)))),
    (select jsonb_agg(i order by i.id) from public.tree_items i where i.user_id=uid and i.item_kind='task' and i.item_id=any(family))
  )::text, 'UTF8'));
end $$;
revoke execute on function revitalize_private.fingerprint(uuid,uuid) from public, anon;
grant execute on function revitalize_private.fingerprint(uuid,uuid) to authenticated, service_role;

create function public.revitalize_card(p_id uuid, p_updated_at timestamptz, p_patch jsonb, p_file boolean, owner uuid default null)
returns jsonb language plpgsql security invoker set search_path = '' set timezone = 'UTC' as $$
declare
  uid uuid := coalesce(auth.uid(),owner);
  base public.tasks; t public.tasks; child public.tasks; w public.task_waits;
  prior uuid[]; tags uuid[]; ids uuid[] := '{}'; receipt uuid;
  steps jsonb := '[]'; waits jsonb := '[]'; s jsonb; dep jsonb; pos float8;
  accept boolean := coalesce((p_patch->>'resolve_suggestion')::boolean,false);
begin
  if uid is null or (owner is not null and uid<>owner) then raise exception 'Not allowed.'; end if;
  select * into base from public.tasks x where x.id=p_id and x.user_id=uid for update;
  if not found or not base.in_inbox or base.parent_id is not null or base.completed_at is not null or base.dropped_at is not null then
    raise exception 'Choose an open Inbox card.';
  end if;
  if p_updated_at is distinct from base.updated_at then raise exception 'This card changed. Reload before saving.'; end if;
  if p_file is null or jsonb_typeof(p_patch) is distinct from 'object'
     or p_patch - array['title','notes','gain','project_id','tag_ids','expected_tag_ids','field_skips','card_intent','estimate_minutes',
                        'flagged','energy','planned_at','due_at','waiting_on','follow_up_at','steps','resolve_suggestion'] <> '{}' then
    raise exception 'Invalid card changes.';
  end if;
  if exists (select 1 from jsonb_each(p_patch) e where
      case when key in ('title','notes','gain') then jsonb_typeof(value)<>'string'
           when key in ('tag_ids','expected_tag_ids','steps','field_skips') then jsonb_typeof(value)<>'array'
           when key in ('flagged','resolve_suggestion') then jsonb_typeof(value)<>'boolean'
           when key='estimate_minutes' then jsonb_typeof(value) not in ('number','null')
           else jsonb_typeof(value) not in ('string','null') end) then
    raise exception 'Invalid card field type.';
  end if;
  t := jsonb_populate_record(base,p_patch);
  if t.title !~ '[^[:space:]]' then raise exception 'Give this card a title.'; end if;
  if p_patch ? 'estimate_minutes' and t.estimate_minutes < 1 then raise exception 'Use positive minutes.'; end if;
  if t.daily is not null and (t.due_at is not null or t.planned_at is not null) then raise exception 'Daily cards cannot have dates.'; end if;
  if not isfinite(t.planned_at) or not isfinite(t.due_at) or not isfinite(t.follow_up_at) then raise exception 'Use a valid date.'; end if;
  if jsonb_array_length(p_patch->'steps') > 40 then raise exception 'Select up to 40 steps.'; end if;
  if accept then
    if base.suggestion is null or base.suggestion->>'applied_at' is not null or base.suggestion->>'resolved_at' is not null then
      raise exception 'That suggestion is no longer pending.';
    end if;
    t.suggestion := base.suggestion || jsonb_build_object('applied_at',now());
  end if;
  if t.project_id is not null and (p_file or p_patch ? 'project_id') then
    perform 1 from public.projects p where p.id=t.project_id and p.user_id=uid and p.status in ('active','on_hold') for share;
    if not found then raise exception 'Choose a live project.'; end if;
  end if;
  if t.waiting_on is not null and (p_file or p_patch ?| array['waiting_on','follow_up_at']) then
    perform 1 from public.people p where p.id=t.waiting_on and p.user_id=uid and p.archived_at is null for share;
    if not found then raise exception 'Choose a current person.'; end if;
  end if;
  if t.waiting_on is distinct from base.waiting_on then
    t.delegated_at := null; -- tasks_people_guard stamps a new handoff, without inventing a contact.
    if not p_patch ? 'follow_up_at' then t.follow_up_at := null; end if;
  end if;
  if t.waiting_on is null and (t.follow_up_at is not null or t.card_intent='delegate' or (accept and base.suggestion->>'decision'='delegate')) then
    raise exception 'Choose a person for delegation or follow-up.';
  end if;
  prior := array(select x.tag_id from public.task_tags x where x.task_id=p_id and x.user_id=uid order by x.tag_id for update);
  if p_patch ? 'expected_tag_ids' and prior <> array(select v::uuid from jsonb_array_elements_text(p_patch->'expected_tag_ids') v order by 1) then
    raise exception 'This card’s tags changed. Reload before saving.';
  end if;
  tags := prior;
  if p_patch ? 'tag_ids' then
    tags := array(select v::uuid from jsonb_array_elements_text(p_patch->'tag_ids') v order by 1);
    if cardinality(tags) <> cardinality(array(select g.id from public.tags g where g.user_id=uid and g.id=any(tags)
      and (g.status<>'dropped' or g.id=any(prior)) for share)) then raise exception 'Choose distinct live tags.'; end if;
  end if;
  if p_file and t.project_id is null and not exists
    (select 1 from public.tags g where g.user_id=uid and g.id=any(tags) and g.status<>'dropped' for share)
    then raise exception 'Choose a project or tag before filing.'; end if;
  if t.project_id is not null and t.project_id is distinct from base.project_id and exists (
    with recursive family(id) as (
      select p_id union select c.id from public.tasks c join family f on c.parent_id=f.id where c.user_id=uid
    ) select 1 from family f where public.tree_rests_on(uid,'project',t.project_id,'task',f.id)
       or exists (select 1 from public.tree_links l where l.user_id=uid and l.archived_at is null and l.node_kind='task'
                 and l.node_id=f.id and l.requires_kind='project' and l.requires_id=t.project_id)
  ) then raise exception 'Choose a project that does not conflict with these dependencies.'; end if;

  update public.tasks x set title=t.title, notes=t.notes, gain=t.gain, gain_by=case when p_patch ? 'gain' then null else t.gain_by end,
    estimate_minutes=t.estimate_minutes, planned_at=t.planned_at, due_at=t.due_at, flagged=t.flagged, energy=t.energy,
    waiting_on=t.waiting_on, delegated_at=t.delegated_at, follow_up_at=t.follow_up_at, field_skips=t.field_skips,
    card_intent=t.card_intent, project_id=t.project_id, in_inbox=not p_file, suggestion=t.suggestion,
    complete_with_last=case when jsonb_array_length(p_patch->'steps')>0 then false else t.complete_with_last end
  where x.id=p_id and x.user_id=uid returning x.* into t;
  if prior <> tags then
    delete from public.task_tags x where x.task_id=p_id and x.user_id=uid and not x.tag_id=any(tags);
    insert into public.task_tags(user_id,task_id,tag_id) select uid,p_id,g from unnest(tags) g where not g=any(prior);
  end if;
  select coalesce(max(c.sort)+1,0) into pos from public.tasks c where c.user_id=uid and c.parent_id=p_id;
  for s in select * from jsonb_array_elements(p_patch->'steps') loop
    if jsonb_typeof(s)<>'object' or s-array['title','estimate_minutes','after']<>'{}'
       or jsonb_typeof(s->'title') is distinct from 'string' or s->>'title' !~ '[^[:space:]]'
       or jsonb_typeof(s->'estimate_minutes') not in ('number','null') or (s->>'estimate_minutes')::int<1
       or jsonb_typeof(s->'after')<>'array' then raise exception 'Invalid step.'; end if;
    if lower(trim(s->>'title'))=lower(trim(t.title)) or exists (
      select 1 from public.tasks c where c.user_id=uid and c.parent_id=p_id and c.dropped_at is null
        and lower(trim(c.title))=lower(trim(s->>'title'))) then raise exception 'That step repeats the card or another step.'; end if;
    insert into public.tasks(user_id,parent_id,project_id,in_inbox,title,estimate_minutes,sort,complete_with_last)
      values(uid,p_id,t.project_id,false,trim(s->>'title'),(s->>'estimate_minutes')::int,pos,false) returning * into child;
    for dep in select * from jsonb_array_elements(s->'after') loop
      if jsonb_typeof(dep)<>'number' or dep::text !~ '^[0-9]+$' or dep::text::int>=cardinality(ids) then
        raise exception 'A dependency must name an earlier selected step.';
      end if;
      insert into public.task_waits(user_id,task_id,waits_for) values(uid,child.id,ids[dep::text::int+1]) returning * into w;
      waits := waits || to_jsonb(w);
    end loop;
    ids := ids || child.id; steps := steps || to_jsonb(child); pos := pos+1;
  end loop;
  insert into revitalize_private.changes(user_id,task_id,original,original_tags,step_ids,saved_hash)
    values(uid,p_id,to_jsonb(base),prior,ids,revitalize_private.fingerprint(uid,p_id)) returning id into receipt;
  return jsonb_build_object('undo_id',receipt,'task',t,'steps',steps,'tag_ids',tags,'waits',waits);
end $$;
revoke execute on function public.revitalize_card(uuid,timestamptz,jsonb,boolean,uuid) from public,anon;
grant execute on function public.revitalize_card(uuid,timestamptz,jsonb,boolean,uuid) to authenticated,service_role;

create function public.revitalize_undo(p_undo_id uuid, owner uuid default null)
returns jsonb language plpgsql security invoker set search_path = '' set timezone = 'UTC' as $$
declare
  uid uuid := coalesce(auth.uid(),owner);
  change revitalize_private.changes; base public.tasks; t public.tasks; steps jsonb;
begin
  if uid is null or (owner is not null and uid<>owner) then raise exception 'Not allowed.'; end if;
  select * into change from revitalize_private.changes c where c.user_id=uid and c.id=p_undo_id and c.undone_at is null for update;
  if not found then raise exception 'That undo is no longer available.'; end if;
  select * into t from public.tasks x where x.id=change.task_id and x.user_id=uid for update;
  if not found or revitalize_private.fingerprint(uid,change.task_id) is distinct from change.saved_hash then
    raise exception 'This card or its steps changed. Undo would overwrite later work.';
  end if;
  base := jsonb_populate_record(null::public.tasks,change.original);
  -- Remove only the saved steps' own waits before dropping them so nothing is unblocked.
  delete from public.task_waits w where w.user_id=uid and w.task_id=any(change.step_ids) and w.waits_for=any(change.step_ids);
  update public.tasks x set dropped_at=now()
    where x.user_id=uid and x.parent_id=change.task_id and x.id=any(change.step_ids);
  delete from public.task_tags x where x.task_id=change.task_id and x.user_id=uid and not x.tag_id=any(change.original_tags);
  insert into public.task_tags(user_id,task_id,tag_id)
    select uid,change.task_id,g from unnest(change.original_tags) g where not exists
      (select 1 from public.task_tags x where x.user_id=uid and x.task_id=change.task_id and x.tag_id=g);
  update public.tasks x set title=base.title, notes=base.notes, gain=base.gain, gain_by=base.gain_by,
    estimate_minutes=base.estimate_minutes, planned_at=base.planned_at, due_at=base.due_at, flagged=base.flagged, energy=base.energy,
    waiting_on=base.waiting_on, delegated_at=base.delegated_at, follow_up_at=base.follow_up_at, field_skips=base.field_skips,
    card_intent=base.card_intent, project_id=base.project_id, in_inbox=base.in_inbox, suggestion=base.suggestion,
    complete_with_last=base.complete_with_last
  where x.id=change.task_id and x.user_id=uid returning x.* into t;
  select coalesce(jsonb_agg(c order by c.sort),'[]') into steps from public.tasks c where c.user_id=uid and c.id=any(change.step_ids);
  update revitalize_private.changes c set undone_at=now() where c.id=p_undo_id and c.user_id=uid;
  return jsonb_build_object('undo_id',p_undo_id,'task',t,'steps',steps,'tag_ids',change.original_tags,'waits','[]'::jsonb);
end $$;
revoke execute on function public.revitalize_undo(uuid,uuid) from public,anon;
grant execute on function public.revitalize_undo(uuid,uuid) to authenticated,service_role;

-- The MCP's whole-library snapshot carries the new column.
create or replace function public.mcp_snapshot(owner uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'tasks', (select jsonb_build_object('cols', to_jsonb(array['id','project_id','parent_id','in_inbox','title','notes','flagged','defer_at','due_at','completed_at','dropped_at','source','sort','created_at','updated_at','completion_note','planned_at','estimate_minutes','place_id','location_trigger','location_radius_m','repeat_rule','steps_in_order','external_ref','import_id','energy','waiting_on','delegated_at','follow_up_at','agenda_for','tickler','reference_id','scheduled_at','scheduled_minutes','checklist_id','gain','gain_cost','gain_by','gain_met','clarify_skips','reading_type','reading_state','reading_url','reading_notes_done','important','folder_path','steps_single','complete_with_last','on_unblock','daily','suggestion','source_link','field_skips','card_intent']),
                                        'rows', coalesce(jsonb_agg(jsonb_build_array(t.id,t.project_id,t.parent_id,t.in_inbox,t.title,t.notes,t.flagged,t.defer_at,t.due_at,t.completed_at,t.dropped_at,t.source,t.sort,t.created_at,t.updated_at,t.completion_note,t.planned_at,t.estimate_minutes,t.place_id,t.location_trigger,t.location_radius_m,t.repeat_rule,t.steps_in_order,t.external_ref,t.import_id,t.energy,t.waiting_on,t.delegated_at,t.follow_up_at,t.agenda_for,t.tickler,t.reference_id,t.scheduled_at,t.scheduled_minutes,t.checklist_id,t.gain,t.gain_cost,t.gain_by,t.gain_met,t.clarify_skips,t.reading_type,t.reading_state,t.reading_url,t.reading_notes_done,t.important,t.folder_path,t.steps_single,t.complete_with_last,t.on_unblock,t.daily,t.suggestion,t.source_link,t.field_skips,t.card_intent) order by t.id), '[]'::jsonb))
                from public.tasks t where t.user_id = owner and t.completed_at is null and t.dropped_at is null),
    'tags', coalesce((select jsonb_agg(to_jsonb(g) order by g.id) from public.tags g where g.user_id = owner), '[]'::jsonb),
    'task_tags', coalesce((select jsonb_agg(jsonb_build_object('task_id', x.task_id, 'tag_id', x.tag_id) order by x.task_id, x.tag_id)
                            from public.task_tags x where x.user_id = owner), '[]'::jsonb),
    'project_tags', coalesce((select jsonb_agg(jsonb_build_object('project_id', x.project_id, 'tag_id', x.tag_id) order by x.project_id, x.tag_id)
                               from public.project_tags x where x.user_id = owner), '[]'::jsonb),
    'projects', coalesce((select jsonb_agg(to_jsonb(p) order by p.id) from public.projects p where p.user_id = owner), '[]'::jsonb),
    'people', coalesce((select jsonb_agg(to_jsonb(p) order by p.id) from public.people p where p.user_id = owner), '[]'::jsonb),
    'places', coalesce((select jsonb_agg(to_jsonb(p) order by p.id) from public.places p where p.user_id = owner), '[]'::jsonb),
    'task_waits', coalesce((select jsonb_agg(jsonb_build_object('task_id', w.task_id, 'waits_for', w.waits_for) order by w.task_id, w.waits_for)
                             from public.task_waits w where w.user_id = owner), '[]'::jsonb)
  );
$$;
