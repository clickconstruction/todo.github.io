-- Synthetic account and cards only. Every change rolls back.
begin;
insert into auth.users (id,instance_id,aud,role,email) values ('00000000-0000-0000-0000-00000001930a','00000000-0000-0000-0000-000000000000','authenticated','authenticated','six-move-193@test.invalid');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-00000001930a","role":"authenticated"}',true);
do $$
declare
  d date := '2031-01-12';
  orig timestamptz := '2031-01-12 10:00-06';
  dest timestamptz := '2031-01-13 10:00-06';
  k uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  result jsonb;
begin
  insert into public.tasks(id,title,scheduled_at,scheduled_minutes) values (k,'Draft',orig,45),(other,'Call',dest + interval '60 minutes',15);
  insert into public.daily_reviews(day,focus,carried) values(d,jsonb_build_array(k),jsonb_build_array(k));
  insert into public.events(title,starts_at,ends_at) values('Visit',dest - interval '30 minutes',dest + interval '15 minutes');
  result := public.six_move_timebox(k,d,orig,45,dest,'America/Chicago');
  if not (result ? 'busy') or exists(select from public.daily_reviews where day = d+1) then raise exception 'event conflict'; end if;
  result := public.six_move_timebox(k,d,orig,45,dest + interval '30 minutes','America/Chicago');
  if not (result ? 'busy') or not exists(select from public.tasks where id = k and scheduled_at = orig) then raise exception 'task conflict'; end if;
  insert into public.daily_reviews(day,focus) values(d + 1,'["a","b","c","d","e","f"]');
  begin
    perform public.six_move_timebox(k,d,orig,45,dest + interval '15 minutes','America/Chicago');
    raise exception 'capacity was ignored';
  exception when others then if sqlerrm <> 'Tomorrow already has six.' then raise; end if; end;
  update public.daily_reviews set focus = jsonb_build_array(other) where day = d+1;
  result := public.six_move_timebox(k,d,orig,45,dest + interval '15 minutes','America/Chicago');
  if not exists(select from public.tasks where id = k and scheduled_at = dest + interval '15 minutes'
    and scheduled_minutes = 45 and planned_at = scheduled_at)
    or result#>'{source,focus}' <> '[]' or result#>'{source,carried}' <> '[]'
    or result#>'{destination,focus}' <> jsonb_build_array(other,k) then raise exception 'incorrect move'; end if;
end $$;
select 'six_move_timebox passed' as result;
rollback;
