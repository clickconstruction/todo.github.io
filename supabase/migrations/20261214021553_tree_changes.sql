-- The Worker supplies the authenticated owner, never a tool argument. A preview runs the
-- same inserts and guards inside a rolled-back subtransaction. Only apply stores a receipt.
create table public.tree_changes (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  request_hash text not null,
  preview_hash text not null,
  receipt jsonb not null,
  created_at timestamptz not null default now(),
  undone_at timestamptz
);
alter table public.tree_changes enable row level security;
revoke all on public.tree_changes from public,anon,authenticated;
grant select,insert,update on public.tree_changes to service_role;
create index tree_changes_owner on public.tree_changes(user_id,created_at desc);
create trigger tree_changes_no_delete before delete on public.tree_changes for each row execute function public.forbid_delete();

create function public.mcp_tree_plan(p_owner uuid, p_plan jsonb, p_preview text default null)
returns jsonb language plpgsql security invoker set search_path='' set timezone='UTC' as $$
declare
  preview boolean := p_preview is null;
  batch uuid := case when preview then gen_random_uuid() else split_part(p_preview,'.',1)::uuid end;
  request_hash text := encode(sha256(convert_to(p_plan::text,'UTF8')),'hex');
  stamp text; saved public.tree_changes;
  tr public.trees; st public.tree_stages; pos public.tree_items; l public.tree_links; w public.task_waits;
  t public.tasks; g public.goals; pr public.projects;
  is_new boolean := not (p_plan ? 'tree_id');
  stage_name text; stage_sort float8; row_num int;
  n jsonb; k text; typ text; title text; note text; raw_kind text; id_val uuid; proj uuid;
  a jsonb; b jsonb; req text; existing boolean; kept boolean;
  nodes jsonb := '{}'; stage_ids jsonb := '{}'; stage_list jsonb := '[]';
  display jsonb := '[]'; edges jsonb := '[]'; new_stages jsonb := '[]'; new_items jsonb := '[]';
  placed jsonb := '[]'; new_links jsonb := '[]'; waits jsonb := '[]'; view_plan jsonb; receipt jsonb;
  ids uuid[] := '{}'; keys_seen text[] := '{}'; sig timestamptz; fingerprint text;
begin
  if p_owner is null or p_plan is null or jsonb_typeof(p_plan)<>'object'
     or jsonb_typeof(p_plan->'items') is distinct from 'array' or jsonb_array_length(p_plan->'items') not between 1 and 80
     or jsonb_typeof(coalesce(p_plan->'stages','[]'))<>'array' or jsonb_array_length(p_plan->'stages')>24
     or octet_length(p_plan::text)>120000 then raise exception 'Supply 1–80 items, up to 24 new stages and at most 120 KB.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('tree-plan:'||p_owner::text,0));
  if not preview then
    select * into saved from public.tree_changes c where c.id=batch and c.user_id=p_owner;
    if found then
      if saved.request_hash<>request_hash or p_preview<>batch::text||'.'||saved.preview_hash then
        raise exception 'The plan changed. Preview it again.';
      end if;
      if saved.undone_at is not null then raise exception 'Already undone. Preview again to start a new change.'; end if;
      return saved.receipt->'result'||'{"already_applied":true}'::jsonb;
    end if;
  end if;
  begin
    if is_new then
      title:=btrim(p_plan->>'name');
      if coalesce(length(title),0) not between 1 and 120 then raise exception 'Name the new tree (1–120 characters).'; end if;
      if exists(select 1 from public.trees x where x.user_id=p_owner and x.archived_at is null and lower(x.name)=lower(title)) then
        raise exception 'A tree already has this name. Use its tree_id to extend it.';
      end if;
      insert into public.trees(user_id,name,sort) values(p_owner,title,
        (select coalesce(max(x.sort),-1)+1 from public.trees x where x.user_id=p_owner)) returning * into tr;
    else
      select * into tr from public.trees x where x.id=(p_plan->>'tree_id')::uuid and x.user_id=p_owner and x.archived_at is null for update;
      if not found then raise exception 'Choose an active tree by ID from trees list.'; end if;
    end if;
    stage_sort:=0;
    for st in select * from public.tree_stages s where s.user_id=p_owner and s.tree_id=tr.id and s.archived_at is null order by s.sort,s.created_at,s.id for update loop
      if stage_ids ? st.name then raise exception 'Rename duplicate stages in this tree first.'; end if;
      stage_ids:=stage_ids||jsonb_build_object(st.name,st.id);
      stage_list:=stage_list||jsonb_build_object('name',st.name,'id',st.id);
      stage_sort:=greatest(stage_sort,st.sort+1);
    end loop;
    for stage_name in select value from jsonb_array_elements_text(coalesce(p_plan->'stages','[]')) loop
      stage_name:=btrim(stage_name);
      if coalesce(length(stage_name),0) not between 1 and 80 or stage_ids ? stage_name then raise exception 'List only distinct, new stage names (1–80 characters).'; end if;
      insert into public.tree_stages(user_id,tree_id,name,sort) values(p_owner,tr.id,stage_name,stage_sort) returning * into st;
      stage_sort:=stage_sort+1;
      stage_ids:=stage_ids||jsonb_build_object(stage_name,st.id);
      stage_list:=stage_list||jsonb_build_object('name',stage_name,'create',true);
      new_stages:=new_stages||jsonb_build_object('id',st.id,'at',st.updated_at);
    end loop;

    -- Resolve projects first so a new card can use a project key declared anywhere in the plan.
    for n in select value from jsonb_array_elements(p_plan->'items') with ordinality order by (value->>'kind'='project') desc nulls last,ordinality loop
      k:=n->>'key'; typ:=coalesce(n->>'kind','card'); existing:=n?'id';
      if k is null or k !~ '^[a-zA-Z][a-zA-Z0-9_-]{0,47}$' or nodes ? k then raise exception 'Give each item a unique short key starting with a letter.'; end if;
      if typ not in ('card','project','goal','destination','milestone') then raise exception 'Unknown item kind for %.',k; end if;
      raw_kind:=case typ when 'card' then 'task' when 'project' then 'project' else 'goal' end;
      id_val:=(n->>'id')::uuid; proj:=null;
      title:=btrim(n->>'title'); note:=coalesce(n->>'description','');
      if existing and (n?'title' or n?'description' or n?'project') then raise exception 'Existing item % cannot be edited by this operation.',k; end if;
      if not existing and (coalesce(length(title),0) not between 1 and 300 or length(note)>5000) then raise exception 'Check title (1–300) and description (up to 5000) for %.',k; end if;
      if n?'project' and typ<>'card' then raise exception 'Only a new card may name a project.'; end if;
      if typ='project' then
        if existing then
          select * into pr from public.projects p where p.user_id=p_owner and p.id=id_val and p.status<>'dropped' for update;
        else
          if exists(select 1 from public.projects p where p.user_id=p_owner and p.status in ('active','on_hold') and lower(p.name)=lower(title)) then
            raise exception 'Project already exists. Use its ID for %.',k;
          end if;
          insert into public.projects(user_id,name,notes,sort) values(p_owner,title,note,
            (select coalesce(max(p.sort),-1)+1 from public.projects p where p.user_id=p_owner)) returning * into pr;
        end if;
        id_val:=pr.id; title:=pr.name; sig:=pr.updated_at; kept:=pr.status='completed';
      elsif typ='card' then
        if existing then
          select * into t from public.tasks x where x.id=id_val and x.user_id=p_owner and x.dropped_at is null for update;
        else
          if n?'project' then
            a:=nodes->(n->>'project');
            if a->>'kind' is distinct from 'project' or (a->>'done')::boolean then raise exception 'Use an open project key for %.',k; end if;
            proj:=(a->>'id')::uuid;
          end if;
          insert into public.tasks(user_id,title,notes,project_id,in_inbox,source,sort)
            values(p_owner,title,note,proj,proj is null,'mcp',(select coalesce(max(x.sort),-1)+1 from public.tasks x
              where x.user_id=p_owner and x.project_id is not distinct from proj and x.parent_id is null)) returning * into t;
        end if;
        id_val:=t.id; title:=t.title; sig:=t.updated_at; kept:=t.completed_at is not null;
      else
        if existing then
          select * into g from public.goals x where x.user_id=p_owner and x.id=id_val and x.kind=typ and x.status<>'dropped' for update;
        else
          insert into public.goals(user_id,title,kind,why,sort) values(p_owner,title,typ,note,
            (select coalesce(max(x.sort),-1)+1 from public.goals x where x.user_id=p_owner)) returning * into g;
        end if;
        id_val:=g.id; title:=g.title; sig:=g.updated_at; kept:=g.status='achieved';
      end if;
      if id_val is null then raise exception 'No matching live item for % and its kind.',k; end if;
      if id_val=any(ids) then raise exception 'Each existing item needs just one key.'; end if;
      ids:=array_append(ids,id_val);
      nodes:=nodes||jsonb_build_object(k,jsonb_build_object('kind',raw_kind,'id',id_val,'title',title,'done',kept,'at',sig));
      if not existing then
        fingerprint:=encode(sha256(convert_to((case raw_kind when 'task' then to_jsonb(t) when 'project' then to_jsonb(pr) else to_jsonb(g) end)::text,'UTF8')),'hex');
        new_items:=new_items||jsonb_build_object('id',id_val,'kind',raw_kind,'at',sig,'fingerprint',fingerprint);
      end if;
    end loop;

    for n in select value from jsonb_array_elements(p_plan->'items') loop
      k:=n->>'key'; a:=nodes->k; stage_name:=btrim(n->>'stage');
      select * into pos from public.tree_items i where i.user_id=p_owner and i.tree_id=tr.id and i.archived_at is null
        and i.item_kind=a->>'kind' and i.item_id=(a->>'id')::uuid for update;
      kept:=found;
      if kept then
        if stage_name is not null and (stage_ids->>stage_name)::uuid is distinct from pos.stage_id then
          raise exception '% is already placed. Omit its stage to keep it in place.',k;
        end if;
        select s.name into stage_name from public.tree_stages s where s.id=pos.stage_id and s.user_id=p_owner;
      else
        if stage_name is null or not (stage_ids ? stage_name) then raise exception 'Choose an existing or new stage for %.',k; end if;
        select coalesce(max(i."row"),-1)+1 into row_num from public.tree_items i where i.user_id=p_owner and i.stage_id=(stage_ids->>stage_name)::uuid and i.archived_at is null;
        insert into public.tree_items(user_id,tree_id,stage_id,item_kind,item_id,"row")
          values(p_owner,tr.id,(stage_ids->>stage_name)::uuid,a->>'kind',(a->>'id')::uuid,row_num) returning * into pos;
        placed:=placed||jsonb_build_object('id',pos.id,'at',pos.updated_at);
      end if;
      display:=display||jsonb_build_object('key',k,'title',a->>'title','kind',coalesce(n->>'kind','card'),'stage',stage_name,
        'row',pos."row",'placement',case when kept then 'keep' else 'add' end,'create',not (n?'id'),'done',a->'done');
      if n?'id' then display:=jsonb_set(display,'{-1}',(display->-1)||jsonb_build_object('id',n->>'id','version',a->'at'));
      else display:=jsonb_set(display,'{-1}',(display->-1)||jsonb_strip_nulls(jsonb_build_object('description',n->>'description',
        'project',case when a->>'kind'='task' then coalesce(n->>'project','Inbox') end))); end if;

      keys_seen:='{}';
      for req in select value from jsonb_array_elements_text(coalesce(n->'requires','[]')) loop
        if req is null or req=k or req=any(keys_seen) or not (nodes ? req) then raise exception 'Unknown, duplicate or self requirement on %.',k; end if;
        keys_seen:=array_append(keys_seen,req);
        if jsonb_array_length(edges)>=240 then raise exception 'At most 240 links per plan.'; end if;
        b:=nodes->req;
        if a->>'kind'='task' and b->>'kind'='task' then
          select * into w from public.task_waits x where x.user_id=p_owner and x.task_id=(a->>'id')::uuid and x.waits_for=(b->>'id')::uuid for update;
          existing:=found;
          if not existing then
            if (a->>'done')::boolean then raise exception 'Reopen % before adding requirements.',k; end if;
            insert into public.task_waits(user_id,task_id,waits_for) values(p_owner,(a->>'id')::uuid,(b->>'id')::uuid) returning * into w;
            waits:=waits||jsonb_build_object('task',w.task_id,'requires',w.waits_for,'at',w.created_at);
          end if;
        else
          select * into l from public.tree_links x where x.user_id=p_owner and x.archived_at is null
            and x.node_kind=a->>'kind' and x.node_id=(a->>'id')::uuid and x.requires_kind=b->>'kind' and x.requires_id=(b->>'id')::uuid for update;
          existing:=found;
          if existing and l.state='proposed' then raise exception 'Review the existing proposal for % first.',k; end if;
          if not existing then
            if (a->>'done')::boolean then raise exception 'Reopen % before adding requirements.',k; end if;
            insert into public.tree_links(user_id,node_kind,node_id,requires_kind,requires_id,proposed_by)
              values(p_owner,a->>'kind',(a->>'id')::uuid,b->>'kind',(b->>'id')::uuid,'agent') returning * into l;
            new_links:=new_links||jsonb_build_object('id',l.id,'at',l.updated_at);
          end if;
        end if;
        edges:=edges||jsonb_build_object('from',req,'to',k,'create',not existing,'unmet',not (b->>'done')::boolean);
      end loop;
    end loop;
    view_plan:=jsonb_build_object('tree',tr.name,'new_tree',is_new,'stages',stage_list,'items',display,'links',edges);
    stamp:=encode(sha256(convert_to(jsonb_build_array(batch,p_owner,p_plan,view_plan)::text,'UTF8')),'hex');
    if preview then raise exception using errcode='PT901', message='rollback preview'; end if;
    if p_preview<>batch::text||'.'||stamp then raise exception 'The draft or its target changed. Preview again before applying.'; end if;
    receipt:=jsonb_build_object('result',jsonb_build_object('change_id',batch,'tree_id',tr.id,'tree',tr.name,
      'items',(select jsonb_object_agg(x.key,x.value->'id') from jsonb_each(nodes) x),
      'created',jsonb_build_object('stages',jsonb_array_length(new_stages),'items',jsonb_array_length(new_items),
        'placements',jsonb_array_length(placed),'links',jsonb_array_length(new_links)+jsonb_array_length(waits))),
      'new_tree',is_new,'tree_at',tr.updated_at,'stages',new_stages,'items',new_items,'placements',placed,'links',new_links,'waits',waits);
    insert into public.tree_changes(id,user_id,request_hash,preview_hash,receipt) values(batch,p_owner,request_hash,stamp,receipt);
    return receipt->'result';
  exception when sqlstate 'PT901' then
    return view_plan||jsonb_build_object('preview_id',batch::text||'.'||stamp);
  end;
end $$;
revoke execute on function public.mcp_tree_plan(uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.mcp_tree_plan(uuid,jsonb,text) to service_role;

-- Undo the exact additions in reverse order. A conflict aborts the entire transaction.
create function public.mcp_tree_undo(p_owner uuid,p_change uuid)
returns jsonb language plpgsql security invoker set search_path='' set timezone='UTC' as $$
declare
  saved public.tree_changes; r jsonb; x jsonb; target uuid; uid uuid; v timestamptz;
  made uuid[]; tasks_made uuid[]; projects_made uuid[]; goals_made uuid[];
begin
  perform pg_advisory_xact_lock(hashtextextended('tree-plan:'||p_owner::text,0));
  select * into saved from public.tree_changes c where c.user_id=p_owner and c.id=p_change for update;
  if not found then raise exception 'Unknown tree change for this account.'; end if;
  if saved.undone_at is not null then return jsonb_build_object('already_undone',true,'change_id',p_change); end if;
  r:=saved.receipt; target:=(r->'result'->>'tree_id')::uuid;
  perform 1 from public.trees t where t.id=target and t.user_id=p_owner and t.archived_at is null for update;
  if not found then raise exception 'Restore the tree before undoing this change.'; end if;

  for x in select value from jsonb_array_elements(r->'waits') loop
    delete from public.task_waits w where w.user_id=p_owner and w.task_id=(x->>'task')::uuid
      and w.waits_for=(x->>'requires')::uuid and w.created_at=(x->>'at')::timestamptz;
    if not found then raise exception 'A dependency changed. Undo cancelled.'; end if;
  end loop;
  for x in select value from jsonb_array_elements(r->'links') loop
    update public.tree_links l set archived_at=now() where l.user_id=p_owner and l.id=(x->>'id')::uuid
      and l.updated_at=(x->>'at')::timestamptz and l.archived_at is null;
    if not found then raise exception 'A link changed. Undo cancelled.'; end if;
  end loop;
  for x in select value from jsonb_array_elements(r->'placements') loop
    update public.tree_items i set archived_at=now() where i.user_id=p_owner and i.id=(x->>'id')::uuid
      and i.tree_id=target and i.updated_at=(x->>'at')::timestamptz and i.archived_at is null;
    if not found then raise exception 'An item moved or was removed. Undo cancelled.'; end if;
  end loop;

  select coalesce(array_agg((j->>'id')::uuid),'{}'),
    coalesce(array_agg((j->>'id')::uuid) filter(where j->>'kind'='task'),'{}'),
    coalesce(array_agg((j->>'id')::uuid) filter(where j->>'kind'='project'),'{}'),
    coalesce(array_agg((j->>'id')::uuid) filter(where j->>'kind'='goal'),'{}')
    into made,tasks_made,projects_made,goals_made from jsonb_array_elements(r->'items') j;
  perform 1 from public.tasks t where t.user_id=p_owner and t.id=any(tasks_made) for update;
  perform 1 from public.projects p where p.user_id=p_owner and p.id=any(projects_made) for update;
  perform 1 from public.goals g where g.user_id=p_owner and g.id=any(goals_made) for update;
  if exists(select 1 from public.tree_items i where i.user_id=p_owner and i.archived_at is null and i.item_id=any(made))
    or exists(select 1 from public.tree_links l where l.user_id=p_owner and l.archived_at is null and (l.node_id=any(made) or l.requires_id=any(made)))
    or exists(select 1 from public.task_waits w where w.user_id=p_owner and (w.task_id=any(tasks_made) or w.waits_for=any(tasks_made)))
    or exists(select 1 from public.tasks t where t.user_id=p_owner and not (t.id=any(tasks_made)) and (t.parent_id=any(tasks_made) or t.project_id=any(projects_made)))
    or exists(select 1 from public.projects p where p.user_id=p_owner and p.goal_id=any(goals_made))
    or exists(select 1 from public.task_tags x1 where x1.user_id=p_owner and x1.task_id=any(tasks_made))
    or exists(select 1 from public.project_tags x1 where x1.user_id=p_owner and x1.project_id=any(projects_made))
    or exists(select 1 from public.shelf_items x1 where x1.user_id=p_owner and x1.project_id=any(projects_made))
    or exists(select 1 from public.task_contacts x1 where x1.user_id=p_owner and x1.task_id=any(tasks_made))
    or exists(select 1 from public.project_people x1 where x1.user_id=p_owner and x1.project_id=any(projects_made))
    or exists(select 1 from public.day_bucket_lines x1 where x1.user_id=p_owner and x1.task_id=any(tasks_made))
    or exists(select 1 from public.daily_reviews d where d.user_id=p_owner and d.focus ?| tasks_made::text[])
    or exists(select 1 from public.events e where e.user_id=p_owner and (e.task_id=any(tasks_made) or e.project_id=any(projects_made)))
    or exists(select 1 from public.attachments h where h.user_id=p_owner and (h.task_id=any(tasks_made) or h.project_id=any(projects_made)))
    or exists(select 1 from public.reference_items h where h.user_id=p_owner and h.project_id=any(projects_made))
  then raise exception 'These items are now used elsewhere. Nothing was undone.'; end if;
  for x in select value from jsonb_array_elements(r->'items') loop
    uid:=(x->>'id')::uuid; v:=(x->>'at')::timestamptz;
    case x->>'kind'
      when 'task' then update public.tasks t set dropped_at=now() where t.id=uid and t.user_id=p_owner and t.updated_at=v and encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex')=x->>'fingerprint' and t.completed_at is null and t.dropped_at is null;
      when 'project' then update public.projects p set status='dropped' where p.id=uid and p.user_id=p_owner and p.updated_at=v and encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex')=x->>'fingerprint' and p.status='active';
      when 'goal' then update public.goals g set status='dropped' where g.id=uid and g.user_id=p_owner and g.updated_at=v and encode(sha256(convert_to(to_jsonb(g)::text,'UTF8')),'hex')=x->>'fingerprint' and g.status='active';
    end case;
    if not found then raise exception 'An item was edited or completed. Nothing was undone.'; end if;
  end loop;
  for x in select value from jsonb_array_elements(r->'stages') loop
    update public.tree_stages s set archived_at=now() where s.user_id=p_owner and s.id=(x->>'id')::uuid
      and s.tree_id=target and s.updated_at=(x->>'at')::timestamptz and s.archived_at is null;
    if not found then raise exception 'A stage changed. Nothing was undone.'; end if;
  end loop;
  if (r->>'new_tree')::boolean then
    if exists(select 1 from public.tree_stages s where s.user_id=p_owner and s.tree_id=target and s.archived_at is null) then
      raise exception 'This tree has other stages. Nothing was undone.';
    end if;
    update public.trees t set archived_at=now() where t.user_id=p_owner and t.id=target and t.updated_at=(r->>'tree_at')::timestamptz;
    if not found then raise exception 'This tree changed. Nothing was undone.'; end if;
  end if;
  update public.tree_changes c set undone_at=now() where c.id=p_change and c.user_id=p_owner;
  return jsonb_build_object('undone',true,'change_id',p_change,'tree_id',target,'removed',r->'result'->'created');
end $$;
revoke execute on function public.mcp_tree_undo(uuid,uuid) from public,anon,authenticated;
grant execute on function public.mcp_tree_undo(uuid,uuid) to service_role;
