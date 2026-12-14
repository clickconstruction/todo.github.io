-- Transactional test for both app and Worker access. Any failed check aborts the test.
begin;
insert into auth.users(id,instance_id,aud,role,email) values
('00000000-0000-0000-0000-000000000af1','00000000-0000-0000-0000-000000000000','authenticated','authenticated','revitalize-a@test.invalid'),
('00000000-0000-0000-0000-000000000af2','00000000-0000-0000-0000-000000000000','authenticated','authenticated','revitalize-b@test.invalid');
set local role service_role;
do $$
declare
  a uuid := '00000000-0000-0000-0000-000000000af1'; b uuid := '00000000-0000-0000-0000-000000000af2';
  card public.tasks; x jsonb; y jsonb; other uuid; refused boolean;
begin
  insert into public.tasks(user_id,title) values(a,'A') returning * into card;
  insert into public.tags(user_id,name) values(b,'Not mine') returning id into other;
  foreach x in array array['{}'::jsonb,jsonb_build_object('tag_ids',array[other])] loop
    refused := false;
    begin
      perform public.revitalize_card(card.id,card.updated_at,x,false,case when x='{}' then b else a end);
    exception when others then refused := true; end;
    if not refused then raise exception 'Worker crossed accounts.'; end if;
  end loop;
  x := public.revitalize_card(card.id,card.updated_at,'{"field_skips":["due"],"card_intent":"single"}',false,a);
  y := public.mcp_snapshot(a)->'tasks';
  if not (y->'cols' ?& array['card_intent','field_skips']) or y->'rows'->0->-2 <> '["due"]' or y->'rows'->0->>-1 <> 'single'
     or x->'task'->>'in_inbox'<>'true' then raise exception 'Snapshot or save-in-Inbox failed.'; end if;
  begin
    perform public.revitalize_undo((x->>'undo_id')::uuid,b);
    raise exception 'Foreign undo accepted.';
  exception when others then if sqlerrm <> 'That undo is no longer available.' then raise; end if; end;
  perform public.revitalize_undo((x->>'undo_id')::uuid,a);
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000af1","role":"authenticated"}',true);
do $$
declare
  card public.tasks; prior uuid; tag uuid; project uuid; person uuid; old_step uuid;
  p jsonb; x jsonb; y jsonb; undo uuid; s1 uuid; s2 uuid; refused boolean; scenario text;
begin
  insert into public.user_settings(field_preferences) values('{"title":"essential","gain":"helpful","due":"unnecessary"}')
    on conflict(user_id) do update set field_preferences=excluded.field_preferences;
  foreach p in array array['{"gain":"other"}'::jsonb,'{"steps":null}','{"other":"helpful"}','{"notes":["essential"]}'] loop
    begin
      update public.user_settings set field_preferences=p where user_id=auth.uid();
      raise exception 'Bad preference accepted: %',p;
    exception when check_violation then null; end;
  end loop;
  insert into public.tags(name) values('Existing') returning id into prior;
  insert into public.tags(name) values('New') returning id into tag;
  insert into public.projects(name) values('Project') returning id into project;
  insert into public.people(name) values('Person') returning id into person;
  insert into public.tasks(title,notes,gain,gain_by,source,source_link,suggestion,updated_at)
    values('Old','Keep','Value','agent','email','localmail://entry/30','{"decision":"delegate"}',now()-interval '5 minutes') returning * into card;
  insert into public.task_tags(task_id,tag_id) values(card.id,prior);
  insert into public.tasks(title,parent_id,sort) values('Already here',card.id,12) returning id into old_step;
  foreach p in array array[
    '{"title":"  "}'::jsonb,'{"field_skips":["abc"]}','{"tag_ids":[]}', '{"expected_tag_ids":[]}', '{"card_intent":"delegate"}',
    '{"follow_up_at":"2030-04-03"}','{"waiting_on":"00000000-0000-0000-0000-000000000af2"}',
    '{"project_id":"00000000-0000-0000-0000-000000000af2"}','{"user_id":null}','{"estimate_minutes":-1}',
    '{"title":"Rollback","steps":[{"title":"First"},{"title":"Later","after":[1]}]}',
    '{"title":"Rollback","steps":[{"title":"First"},{"title":"Later","after":[0,0]}]}',
    '{"steps":[{"title":"Already here"}]}','{"steps":[{"title":"  "}]}'] loop
    refused:=false;
    begin perform public.revitalize_card(card.id,card.updated_at,p,true);
    exception when others then refused:=true; end;
    if not refused then raise exception 'Invalid patch accepted: %',p; end if;
  end loop;
  if (select count(*) from public.tasks where parent_id=card.id)<>1 or (select title from public.tasks where id=card.id)<>'Old'
    then raise exception 'Invalid patch left partial changes.'; end if;
  begin
    perform public.revitalize_card(card.id,now(),'{}',false);
    raise exception 'Stale save accepted.';
  exception when others then if sqlerrm not like 'This card changed.%' then raise; end if; end;
  begin
    perform public.revitalize_card(card.id,card.updated_at,'{}',false,'00000000-0000-0000-0000-000000000af2');
    raise exception 'Owner override accepted.';
  exception when others then if sqlerrm<>'Not allowed.' then raise; end if; end;
  p:=jsonb_build_object('project_id',project,'waiting_on',person,'expected_tag_ids',array[prior],'tag_ids',array[tag])
    || '{"card_intent":"delegate","field_skips":["due"],"title":"Edited","gain":"New gain","estimate_minutes":25,"energy":"low","flagged":true,
         "resolve_suggestion":true,"follow_up_at":"2030-04-03T12:00:00Z","planned_at":"2030-04-01","steps":[{"title":"First","estimate_minutes":10},{"title":"Second","after":[0]}]}'::jsonb;
  x:=public.revitalize_card(card.id,card.updated_at,p,true);
  undo:=(x->>'undo_id')::uuid; s1:=(x#>>'{steps,0,id}')::uuid; s2:=(x#>>'{steps,1,id}')::uuid;
  if undo is null or s1 is null or s2 is null or not (x->'task' @> '{"title":"Edited","in_inbox":false,"notes":"Keep","gain_by":null,"flagged":true,
    "complete_with_last":false,"card_intent":"delegate","field_skips":["due"],"source_link":"localmail://entry/30"}')
    or not (x#>'{task,suggestion}' ? 'applied_at') or x#>>'{task,delegated_at}' is null or x->'tag_ids'<>to_jsonb(array[tag])
    or x#>>'{steps,0,sort}'<>'13' or x#>>'{steps,0,estimate_minutes}'<>'10' or (select project_id from public.tasks where id=old_step) is distinct from project
    or not exists (select 1 from public.task_waits where task_id=s2 and waits_for=s1)
    or exists (select 1 from public.task_contacts where task_id=card.id) then raise exception 'Apply failed: %',x; end if;
  begin
    perform public.revitalize_card(card.id,now(),'{}',false);
    raise exception 'Filed card accepted.';
  exception when others then if sqlerrm<>'Choose an open Inbox card.' then raise; end if; end;
  -- Each deliberate exception rolls back the simulated later change before the next case.
  foreach scenario in array array['card','tag','wait','step','new child','attachment','notification','completion'] loop
    begin
      case scenario
      when 'card' then update public.tasks set notes='Later' where id=card.id;
      when 'tag' then delete from public.task_tags where task_id=card.id;
      when 'wait' then delete from public.task_waits where task_id=s2;
      when 'step' then update public.tasks set title='Later' where id=s1;
      when 'new child' then insert into public.tasks(parent_id,title) values(s1,'Keep me');
      when 'attachment' then insert into public.attachments(task_id,path,name) values (s1,auth.uid()::text||'/test','file');
      when 'notification' then insert into public.notifications(task_id,kind) values (s1,'before_due');
      when 'completion' then
        update public.tasks set completed_at=now() where parent_id=card.id;
        if (select completed_at from public.tasks where id=card.id) is not null then raise exception 'Card auto-completed.'; end if;
      end case;
      perform public.revitalize_undo(undo);
      raise exception 'Stale undo accepted after %',scenario;
    exception when others then if sqlerrm not like 'This card or its steps changed.%' then raise; end if; end;
  end loop;
  y:=public.revitalize_undo(undo);
  if (y->'task')-'updated_at' is distinct from to_jsonb(card)-'updated_at' or y->'tag_ids'<>to_jsonb(array[prior])
    or (select count(*) from public.tasks where parent_id=card.id and dropped_at is not null)<>2
    or not exists(select 1 from public.tasks where id=old_step and project_id is null and dropped_at is null)
    or exists(select 1 from public.task_waits where task_id=s2) or jsonb_array_length(y->'steps')<>2 then raise exception 'Undo failed: %',y; end if;
  begin
    perform public.revitalize_undo(undo);
    raise exception 'Replayed undo accepted.';
  exception when others then if sqlerrm<>'That undo is no longer available.' then raise; end if; end;
  x:=public.revitalize_card(card.id,now(),'{}',true);
  if not (x#>'{task,suggestion}' ? 'resolved_at') then raise exception 'Filing failed to settle suggestion.'; end if;
end $$;
reset role;
select 'Revitalize Card checks passed' as result;
rollback;
