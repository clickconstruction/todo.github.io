-- One resumable run per account. Only the Worker can operate it. Store ids and
-- versions, never a second copy of the Inbox or a provider credential.
create table revitalize_private.drafting (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default false,
  state text not null default 'idle',
  todo jsonb not null default '[]', ready uuid[] not null default '{}',
  questions jsonb not null default '{}', skipped int not null default 0,
  total int not null default 0, policy jsonb not null default '{}',
  lease uuid, expires timestamptz, fingerprint bytea, attempts int not null default 0,
  touched timestamptz not null default now()
);
alter table revitalize_private.drafting enable row level security;
revoke all on revitalize_private.drafting from public, anon, authenticated;
grant select, insert, update on revitalize_private.drafting to service_role;

create function public.draft_control(owner uuid, op text, cards uuid[] default '{}')
returns jsonb language plpgsql security invoker set search_path='' as $$
declare j revitalize_private.drafting; work jsonb;
begin
  if op='enable' then
    insert into revitalize_private.drafting(user_id,enabled) values(owner,true)
      on conflict(user_id) do update set enabled=true;
  end if;
  select * into j from revitalize_private.drafting where user_id=owner for update;
  if not found then return '{"enabled":false,"state":"idle"}'; end if;
  if op='disable' then
    update revitalize_private.drafting set enabled=false,state='idle',todo='[]',
      lease=null,ready='{}',questions='{}',total=0,skipped=0 where user_id=owner returning * into j;
  elsif op='stop' and j.state='running' then
    update revitalize_private.drafting set state='paused',lease=null where user_id=owner returning * into j;
  elsif op='start' and j.enabled and j.state<>'running' then
    select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'version',t.updated_at) order by t.created_at,t.id),'[]')
    into work from public.tasks t where t.user_id=owner and t.id=any(cards)
      and t.in_inbox and t.parent_id is null and t.completed_at is null and t.dropped_at is null
      and t.suggestion is null and not (t.tickler and coalesce(t.defer_at>now(),false));
    update revitalize_private.drafting set state=case when work='[]' then 'done' else 'running' end,
      todo=work,total=jsonb_array_length(work),skipped=0,ready='{}',
      questions=coalesce((select jsonb_object_agg(k.key,k.value) from jsonb_each(j.questions) k
        join public.tasks t on t.user_id=owner and t.id=k.key::uuid and t.updated_at=(k.value->>'version')::timestamptz
        where t.in_inbox and t.suggestion is null and not t.id=any(cards)),'{}'),
      policy=coalesce((select field_preferences from public.user_settings where user_id=owner),'{}'),
      lease=null,attempts=0,touched=now() where user_id=owner returning * into j;
  elsif op='resume' and j.enabled and j.state in ('paused','error') then
    update revitalize_private.drafting set state='running',attempts=0,touched=now() where user_id=owner returning * into j;
  end if;
  return jsonb_build_object('enabled',j.enabled,'state',j.state,'total',j.total,
    'remaining',jsonb_array_length(j.todo),'ready',j.ready,'questions',j.questions,'skipped',j.skipped);
end $$;

-- owner is supplied for the signed-in user's fast path. The cron takes the
-- least recently served enabled job and can never create a new one.
create function public.draft_claim(owner uuid default null) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare j revitalize_private.drafting; t public.tasks; ticket uuid:=gen_random_uuid();
  uid uuid; prefs jsonb; body jsonb;
begin
  select * into j from revitalize_private.drafting where enabled and state='running'
    and (owner is null or user_id=owner) and (lease is null or expires<now())
    order by touched limit 1 for update skip locked;
  if not found then return null; end if;
  uid:=j.user_id;
  if j.attempts>=2 then
    update revitalize_private.drafting set state='error',lease=null where user_id=uid;
    return null;
  end if;
  select field_preferences into prefs from public.user_settings where user_id=uid;
  if j.policy<>coalesce(prefs,'{}') then
    update revitalize_private.drafting set state='done',skipped=skipped+jsonb_array_length(todo),
      todo='[]',lease=null where user_id=uid;
    return null;
  end if;
  while j.todo<>'[]' loop
    select * into t from public.tasks x where x.user_id=uid and x.id=(j.todo->0->>'id')::uuid
      and x.updated_at=(j.todo->0->>'version')::timestamptz and x.suggestion is null and x.in_inbox
      and x.parent_id is null and x.completed_at is null and x.dropped_at is null
      and not (x.tickler and coalesce(x.defer_at>now(),false)) for update;
    if found then
      body:=jsonb_build_object('title',left(t.title,500),'notes',left(t.notes,2400),
        'gain',left(t.gain,500),'project_gain',exists(select 1 from public.projects p
          where p.user_id=uid and p.id=t.project_id and nullif(trim(p.purpose),'') is not null),
        'minutes',t.estimate_minutes,'intent',t.card_intent,'skips',t.field_skips,
        'steps',coalesce((select jsonb_agg(left(s.title,220) order by s.sort) from public.tasks s
          where s.parent_id=t.id and s.user_id=uid and s.dropped_at is null),'[]'));
      update revitalize_private.drafting set lease=ticket,expires=now()+interval '70 seconds',
        attempts=attempts+1,touched=now(),fingerprint=revitalize_private.fingerprint(uid,t.id)
        where user_id=uid;
      return jsonb_build_object('owner',uid,'ticket',ticket,'card',body,'policy',j.policy);
    end if;
    update revitalize_private.drafting set todo=todo-0,skipped=skipped+1,attempts=0,lease=null,
      state=case when jsonb_array_length(todo)=1 then 'done' else 'running' end
      where user_id=uid returning * into j;
  end loop;
  return null;
end $$;

create function public.draft_finish(owner uuid, ticket uuid, result jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
declare j revitalize_private.drafting; tid uuid; prefs jsonb; saved uuid[]:='{}';
  ask jsonb:='{}'; missed int:=0; receipt jsonb;
begin
  select * into j from revitalize_private.drafting where user_id=owner and enabled
    and state='running' and lease=ticket for update;
  if not found then return false; end if;
  if result is null or result ? 'error' then
    update revitalize_private.drafting set lease=null,state=case when attempts>=2 then 'error' else 'running' end
      where user_id=owner;
    return false;
  end if;
  tid:=(j.todo->0->>'id')::uuid;
  select field_preferences into prefs from public.user_settings where user_id=owner for share;
  if j.policy<>coalesce(prefs,'{}') or j.fingerprint is distinct from revitalize_private.fingerprint(owner,tid)
     or not exists(select 1 from public.tasks t where t.user_id=owner and t.id=tid and t.in_inbox
       and t.suggestion is null and t.updated_at=(j.todo->0->>'version')::timestamptz) then
    missed:=1;
  elsif nullif(result->>'question','') is not null then
    ask:=jsonb_build_object(tid::text,jsonb_build_object('text',left(result->>'question',350),'version',j.todo->0->'version'));
  elsif jsonb_typeof(result->'revision')='object' and result->'revision'<>'{}' then
    receipt:=public.inbox_suggest(jsonb_build_array(jsonb_build_object('id',tid,'decision','next_action',
      'revision',result->'revision','note',left(result->>'note',350))),owner);
    if receipt->'suggested' ? tid::text then saved:=array[tid]; else missed:=1; end if;
  else missed:=1;
  end if;
  update revitalize_private.drafting set lease=null,attempts=0,touched=now(),todo=todo-0,
    state=case when jsonb_array_length(todo)=1 then 'done' else 'running' end,
    skipped=skipped+missed,ready=ready||saved,questions=questions||ask where user_id=owner;
  return jsonb_array_length(j.todo)>1;
end $$;
revoke execute on function public.draft_control(uuid,text,uuid[]), public.draft_claim(uuid), public.draft_finish(uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.draft_control(uuid,text,uuid[]), public.draft_claim(uuid), public.draft_finish(uuid,uuid,jsonb) to service_role;
