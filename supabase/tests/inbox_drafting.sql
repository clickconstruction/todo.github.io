begin;
insert into auth.users(id,instance_id,aud,role,email) values
('00000000-0000-0000-0000-000000000dd1','00000000-0000-0000-0000-000000000000','authenticated','authenticated','draft-test@test.invalid'),
('00000000-0000-0000-0000-000000000dd2','00000000-0000-0000-0000-000000000000','authenticated','authenticated','draft-other@test.invalid');
set local role service_role;
do $$
declare a uuid:='00000000-0000-0000-0000-000000000dd1'; b uuid:='00000000-0000-0000-0000-000000000dd2';
  one uuid; two uuid; other uuid; prior uuid; j jsonb; work jsonb; proposal jsonb:='{"revision":{"title":"Compare venues"}}';
begin
  if has_function_privilege('authenticated','public.draft_claim(uuid)','execute')
     or has_function_privilege('anon','public.draft_control(uuid,text,uuid[])','execute') then raise exception 'Private endpoints exposed'; end if;
  insert into public.tasks(user_id,title) values(a,'Workshop') returning id into one;
  insert into public.tasks(user_id,title) values(a,'Map') returning id into two;
  insert into public.tasks(user_id,title) values(b,'Other') returning id into other;
  insert into public.tasks(user_id,title,suggestion) values(a,'Existing','{"decision":"someday"}') returning id into prior;
  if public.draft_control(a,'start',array[one])->>'enabled'<>'false' then raise exception 'Opt in'; end if;
  perform public.draft_control(a,'enable');
  j:=public.draft_control(a,'start',array[one,prior,other]);
  if j->>'total'<>'1' then raise exception 'Bad selection %',j; end if;
  work:=public.draft_claim(a);
  if work->'card'->>'title' is distinct from 'Workshop' or public.draft_claim(a) is not null then raise exception 'Lease'; end if;
  perform public.draft_control(a,'stop');
  perform public.draft_finish(a,(work->>'ticket')::uuid,proposal);
  if (select suggestion is not null from public.tasks where id=one) then raise exception 'Late result'; end if;
  perform public.draft_control(a,'resume');
  work:=public.draft_claim(a);
  update public.tasks set title='Changed' where id=one;
  perform public.draft_finish(a,(work->>'ticket')::uuid,proposal);
  if public.draft_control(a,'status')->>'skipped'<>'1' then raise exception 'Stale'; end if;
  perform public.draft_control(a,'start',array[one]);
  work:=public.draft_claim(a);
  perform public.draft_finish(a,(work->>'ticket')::uuid,proposal);
  if not exists(select from public.tasks where id=one and title='Changed' and in_inbox
      and suggestion->'revision'->>'title'='Compare venues') then raise exception 'Pending only'; end if;
  perform public.draft_control(a,'start',array[two]);
  work:=public.draft_claim(a);
  perform public.draft_finish(a,(work->>'ticket')::uuid,'{"question":"Which location?"}');
  if public.draft_control(a,'status')->'questions'->two::text->>'text' is distinct from 'Which location?' then raise exception 'Question'; end if;
  perform public.draft_control(a,'start',array[two]);
  for i in 1..2 loop
    work:=public.draft_claim(a);
    perform public.draft_finish(a,(work->>'ticket')::uuid,'{"error":true}');
  end loop;
  if public.draft_control(a,'status')->>'state'<>'error' then raise exception 'Retries'; end if;
  perform public.draft_control(a,'disable');
  if public.draft_claim(a) is not null then raise exception 'Disabled'; end if;
end $$;
rollback;
