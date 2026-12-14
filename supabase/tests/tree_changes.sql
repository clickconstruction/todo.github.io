-- Fresh fictional accounts, no retained data. Every failed assertion aborts the transaction.
begin;
insert into auth.users(id, instance_id, aud, role, email)
  select ('00000000-0000-0000-0000-000000ac000'||n)::uuid,'00000000-0000-0000-0000-000000000000','authenticated','authenticated','batch'||n||'@test.invalid'
  from generate_series(1,2) n;
set local role service_role;
do $test$
declare
  u uuid:='00000000-0000-0000-0000-000000ac0001';
  other uuid:='00000000-0000-0000-0000-000000ac0002';
  p jsonb := '{"name":"A tiny bakery","stages":["Validate","Bake","Sell"],"items":[
    {"key":"talk","title":"Interview bakers","description":"Learn what sells","project":"pilot","stage":"Validate"},
    {"key":"pilot","kind":"project","title":"Pilot bakery","stage":"Validate"},
    {"key":"menu","title":"Prepare menu","stage":"Bake","requires":["talk"]},
    {"key":"price","title":"Price a loaf","stage":"Bake"},
    {"key":"oven","kind":"milestone","title":"Oven ready","stage":"Bake","requires":["menu","price"]},
    {"key":"sale","kind":"goal","title":"One sale","stage":"Sell","requires":["oven"]},
    {"key":"win","kind":"destination","title":"Open for business","stage":"Sell","requires":["sale"]}]}';
  d jsonb; a jsonb; b jsonb; e jsonb; x jsonb; cid uuid; tid uuid; card uuid; foreign_card uuid;
begin
  if has_function_privilege('authenticated','public.mcp_tree_plan(uuid,jsonb,text)','EXECUTE')
     or has_function_privilege('anon','public.mcp_tree_undo(uuid,uuid)','EXECUTE')
     or has_table_privilege('authenticated','public.tree_changes','SELECT') then raise exception 'unexpected permissions'; end if;
  d:=public.mcp_tree_plan(u,p);
  if jsonb_array_length(d->'items')<>7 or jsonb_array_length(d->'links')<>5 or exists(select 1 from public.trees where user_id=u)
    or exists(select 1 from public.tasks where user_id=u) or exists(select 1 from public.tree_changes where user_id=u)
    or exists(select 1 from public.item_history where user_id=u) then raise exception 'preview left rows or graph mismatch'; end if;
  begin
    perform public.mcp_tree_plan(u,jsonb_set(p,'{items,0,requires}','["win"]'));
    raise exception 'cycle accepted';
  exception when others then if sqlerrm not ilike '%loop%' then raise; end if; end;
  begin
    perform public.mcp_tree_plan(u,jsonb_set(p,'{items,0,title}','"changed"'),d->>'preview_id');
    raise exception 'altered draft accepted';
  exception when others then if sqlerrm not ilike '%preview again%' then raise; end if; end;
  begin
    perform public.mcp_tree_plan(other,p,d->>'preview_id');
    raise exception 'other owner accepted';
  exception when others then if sqlerrm not ilike '%preview again%' then raise; end if; end;
  insert into public.tasks(user_id,title) values(other,'Private') returning id into foreign_card;
  begin
    perform public.mcp_tree_plan(u,jsonb_set(p,'{items,0}',jsonb_build_object('id',foreign_card,'key','talk','stage','Bake')));
    raise exception 'other card accepted';
  exception when others then if sqlerrm not ilike '%no matching live%' then raise; end if; end;
  a:=public.mcp_tree_plan(u,p,d->>'preview_id');
  tid:=(a->>'tree_id')::uuid; cid:=(a->>'change_id')::uuid; card:=(a->'items'->>'talk')::uuid;
  if not (public.mcp_tree_plan(u,p,d->>'preview_id')->>'already_applied')::boolean then raise exception 'duplicate apply'; end if;
  if (select count(*) from public.tree_items where tree_id=tid)<>7 or (select count(*) from public.tree_links where user_id=u)<>4
    or (select count(*) from public.task_waits where user_id=u)<>1 or not exists(select 1 from public.tasks where user_id=u and id=card
    and not in_inbox and notes='Learn what sells' and project_id=(a->'items'->>'pilot')::uuid) then raise exception 'write mismatch'; end if;
  e:=jsonb_build_object('tree_id',tid,'stages',jsonb_build_array('Grow'),'items',jsonb_build_array(
    jsonb_build_object('key','prev','id',card),jsonb_build_object('key','keep','id',a->'items'->>'menu','requires',jsonb_build_array('prev')),
    '{"key":"next","title":"Ask for feedback","stage":"Grow","requires":["prev"]}'::jsonb));
  b:=public.mcp_tree_plan(u,e);
  x:=public.mcp_tree_plan(u,e,b->>'preview_id');
  if x->'created'<>'{"stages":1,"items":1,"placements":1,"links":1}'::jsonb then raise exception 'extension reused wrong rows';end if;
  begin
    perform public.mcp_tree_undo(other,cid);raise exception 'cross-owner undo succeeded';
  exception when others then if sqlerrm not ilike '%unknown tree change%' then raise; end if; end;
  begin
    perform public.mcp_tree_undo(u,cid); raise exception 'undid over later links';
  exception when others then if sqlerrm not ilike '%used elsewhere%' then raise; end if; end;
  if (select count(*) from public.tree_links where user_id=u and archived_at is null)<>4 then raise exception 'partial undo';end if;
  perform public.mcp_tree_undo(u,(x->>'change_id')::uuid);
  if (select count(*) from public.task_waits where user_id=u)<>1 then raise exception 'removed pre-existing link';end if;
  begin
    update public.tasks set title='Edited after apply' where id=card;
    perform public.mcp_tree_undo(u,cid);raise exception 'undid edited task';
  exception when others then if sqlerrm not ilike '%edited or completed%' then raise;end if;end;
  perform public.mcp_tree_undo(u,cid);
  if not (public.mcp_tree_undo(u,cid)->>'already_undone')::boolean then raise exception 'duplicate undo';end if;
  if exists(select 1 from public.trees where user_id=u and archived_at is null)
    or exists(select 1 from public.tree_items where user_id=u and archived_at is null)
    or exists(select 1 from public.tree_stages where user_id=u and archived_at is null)
    or exists(select 1 from public.tree_links where user_id=u and archived_at is null)
    or exists(select 1 from public.task_waits where user_id=u) or exists(select 1 from public.tasks where user_id=u and dropped_at is null)
    or exists(select 1 from public.projects where user_id=u and status<>'dropped')
    or exists(select 1 from public.goals where user_id=u and status<>'dropped') then raise exception 'incomplete undo';end if;
end $test$;
select 'PASS tree changes' as result;
rollback;
