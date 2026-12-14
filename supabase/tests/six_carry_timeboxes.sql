-- Synthetic account only. Roll back all fixtures.
begin;
insert into auth.users (id,instance_id,aud,role,email) values ('00000000-0000-0000-0000-00000001960a','00000000-0000-0000-0000-000000000000','authenticated','authenticated','six-carry-196@test.invalid');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-00000001960a","role":"authenticated"}',true);
do $$
declare
  d date := (now() at time zone 'UTC')::date + 1;
  wanted timestamptz := (d + time '10:00') at time zone 'UTC';
  orig timestamptz := wanted - interval '72 hours';
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid(); f uuid := gen_random_uuid();
  result jsonb;
begin
  insert into public.tasks(id,title,scheduled_at,scheduled_minutes,planned_at) values
    (a,'First',orig,45,orig),(b,'Second',orig,30,orig),(c,'Meeting conflict',orig+interval '2 hours',45,orig),
    (f,'Future',wanted+interval '2 days',30,orig);
  insert into public.daily_reviews(day,focus) values(d-3,jsonb_build_array(a,b,c,f));
  perform public.six_carry(d);
  insert into public.events(title,starts_at,ends_at) values('Meeting',wanted+interval '2 hours 15 minutes',wanted+interval '3 hours');
  result := public.six_carry_timebox(d,a,'UTC','carry',orig,45,wanted,wanted,null);
  if result->>'status' is distinct from 'booked' or not exists(select from public.tasks where id=a and scheduled_at=wanted and scheduled_minutes=45 and planned_at=wanted) then raise exception 'free slot'; end if;
  result := public.six_carry_timebox(d,a,'UTC','carry',orig,45,null,wanted,'passed');
  if result->>'status' is distinct from 'unchanged' then raise exception 'duplicate'; end if;
  result := public.six_carry_timebox(d,b,'UTC','carry',orig,30,wanted,wanted,null);
  if result->>'status' is distinct from 'pending' or not exists(select from public.tasks where id=b and scheduled_at is null and scheduled_minutes is null) then raise exception 'double booking'; end if;
  result := public.six_carry_timebox(d,c,'UTC','carry',orig+interval '2 hours',45,wanted+interval '2 hours',wanted,null);
  if result->>'status' is distinct from 'pending' then raise exception 'native event'; end if;
  result := public.six_carry_timebox(d,c,'UTC','skip',null,45,null,wanted,null);
  if result->>'status' is distinct from 'skipped' or not exists(select from public.daily_reviews where day=d and focus ? c::text) then raise exception 'skip lost card'; end if;
  result := public.six_carry_timebox(d,b,'UTC','pick',null,30,wanted,wanted,null);
  if result->>'status' is distinct from 'busy' then raise exception 'pick must recheck'; end if;
  result := public.six_carry_timebox(d,b,'UTC','pick',null,30,wanted + interval '45 minutes',wanted,null);
  if result->>'status' is distinct from 'booked' or not exists(select from public.tasks where id=b and scheduled_at=wanted+interval '45 minutes' and scheduled_minutes=30) then raise exception 'pick alternative'; end if;
  result := public.six_carry_timebox(d,f,'UTC','carry',wanted+interval '2 days',30,wanted,wanted,null);
  if result->>'status' is distinct from 'unchanged' then raise exception 'changed future booking'; end if;
  update public.tasks set scheduled_at=wanted+interval '5 hours' where id=a;
  perform public.six_uncarry(d);
  if not exists(select from public.tasks where id=b and scheduled_at=orig and scheduled_minutes=30 and planned_at=orig)
    or not exists(select from public.tasks where id=a and scheduled_at=wanted+interval '5 hours') then raise exception 'undo'; end if;
end $$;
select 'six_carry_timeboxes passed' as result;
rollback;
