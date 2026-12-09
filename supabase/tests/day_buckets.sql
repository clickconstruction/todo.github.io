-- Day buckets (migration 20261118000001). One rolled-back transaction; every row should be ok = true.
begin;
insert into auth.users (id, instance_id, aud, role, email) values ('00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-000000000000','authenticated','authenticated','bk1@test.invalid'),('00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-000000000000','authenticated','authenticated','bk2@test.invalid');
create temp table r (n int generated always as identity, test text, ok boolean, detail text); grant all on r to authenticated;
-- Someone else's bucket, label and card.
insert into public.day_buckets (id, user_id, name) values ('00000000-0000-0000-0000-0000000b0091', '00000000-0000-0000-0000-0000000000b2', 'Theirs');
insert into public.day_bucket_lines (id, user_id, bucket_id, kind, title) values ('00000000-0000-0000-0000-0000000b0092', '00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000b0091', 'label', 'their label');
insert into public.tasks (id, user_id, title) values ('00000000-0000-0000-0000-0000000b0093', '00000000-0000-0000-0000-0000000000b2', 'their card');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);

-- ---------- buckets ----------
insert into public.day_buckets (id, name, kind, six, sort) values
  ('00000000-0000-0000-0000-0000000b0001', 'Keep me level', 'lines', false, 0),
  ('00000000-0000-0000-0000-0000000b0002', 'Must happen today', 'lines', true, 1),
  ('00000000-0000-0000-0000-0000000b0003', 'Move one project', 'lines', false, 2),
  ('00000000-0000-0000-0000-0000000b0004', 'Everything else', 'rest', false, 3);
insert into r (test, ok, detail) select 'four buckets, one of them the rest, one for Six''s cards', count(*) = 4 and count(*) filter (where kind = 'rest') = 1 and count(*) filter (where six) = 1, '' from public.day_buckets;
do $$ begin insert into public.day_buckets (name, kind) values ('Another rest', 'rest'); insert into r (test, ok, detail) values ('a second rest bucket is refused', false, '');
exception when others then insert into r (test, ok, detail) values ('a second rest bucket is refused', true, sqlerrm); end $$;
do $$ begin update public.day_buckets set kind = 'rest' where id = '00000000-0000-0000-0000-0000000b0003'; insert into r (test, ok, detail) values ('a bucket keeps its kind', false, '');
exception when others then insert into r (test, ok, detail) values ('a bucket keeps its kind', true, sqlerrm); end $$;
update public.day_buckets set six = true where id = '00000000-0000-0000-0000-0000000b0001';
insert into r (test, ok, detail) select 'marking a bucket for Six''s cards takes the mark off the other', string_agg(id::text, ',') = '00000000-0000-0000-0000-0000000b0001', string_agg(id::text, ',') from public.day_buckets where six;
update public.day_buckets set six = true where id = '00000000-0000-0000-0000-0000000b0002';
do $$ begin update public.day_buckets set six = true where id = '00000000-0000-0000-0000-0000000b0004'; insert into r (test, ok, detail) values ('the rest bucket takes no cards', false, '');
exception when others then insert into r (test, ok, detail) values ('the rest bucket takes no cards', true, sqlerrm); end $$;
update public.day_buckets set minutes = 45 where id = '00000000-0000-0000-0000-0000000b0003';
do $$ begin update public.day_buckets set minutes = 601 where id = '00000000-0000-0000-0000-0000000b0003'; insert into r (test, ok, detail) values ('a time goal is 1 to 600 minutes', false, '');
exception when others then insert into r (test, ok, detail) values ('a time goal is 1 to 600 minutes', true, sqlerrm); end $$;
do $$ begin update public.day_buckets set minutes = 30 where id = '00000000-0000-0000-0000-0000000b0004'; insert into r (test, ok, detail) values ('the rest bucket has no time goal', false, '');
exception when others then insert into r (test, ok, detail) values ('the rest bucket has no time goal', true, sqlerrm); end $$;
do $$ begin insert into public.day_buckets (name) values ('   '); insert into r (test, ok, detail) values ('a bucket needs a name', false, '');
exception when others then insert into r (test, ok, detail) values ('a bucket needs a name', true, sqlerrm); end $$;
do $$ begin delete from public.day_buckets where id = '00000000-0000-0000-0000-0000000b0003'; insert into r (test, ok, detail) select 'a bucket is never deleted', count(*) = 1, 'no delete policy' from public.day_buckets where id = '00000000-0000-0000-0000-0000000b0003';
exception when others then insert into r (test, ok, detail) values ('a bucket is never deleted', true, sqlerrm); end $$;

-- ---------- lines ----------
insert into public.tasks (id, title, daily) values
  ('00000000-0000-0000-0000-0000000b0011', 'Walk before screens', '{"tier":"must"}'),
  ('00000000-0000-0000-0000-0000000b0012', 'Weekly check', '{"tier":"must","every":"week"}');
insert into public.tasks (id, title) values ('00000000-0000-0000-0000-0000000b0013', 'card one'), ('00000000-0000-0000-0000-0000000b0014', 'card two');
insert into public.day_bucket_lines (id, bucket_id, kind, task_id) values ('00000000-0000-0000-0000-0000000b0021', '00000000-0000-0000-0000-0000000b0001', 'daily', '00000000-0000-0000-0000-0000000b0011');
insert into public.day_bucket_lines (id, bucket_id, kind, title) values ('00000000-0000-0000-0000-0000000b0022', '00000000-0000-0000-0000-0000000b0001', 'label', 'Lunch away from the desk');
insert into public.day_bucket_lines (id, bucket_id, kind, title, day, sort) values
  ('00000000-0000-0000-0000-0000000b0023', '00000000-0000-0000-0000-0000000b0002', 'label', 'Text Dale', '2026-10-12', 0),
  ('00000000-0000-0000-0000-0000000b0024', '00000000-0000-0000-0000-0000000b0002', 'label', 'Thank Hiro', '2026-10-12', 1);
insert into r (test, ok, detail) select 'a daily line and three labels', count(*) = 4, '' from public.day_bucket_lines;
do $$ begin insert into public.day_bucket_lines (bucket_id, kind, task_id) values ('00000000-0000-0000-0000-0000000b0003', 'daily', '00000000-0000-0000-0000-0000000b0011'); insert into r (test, ok, detail) values ('a daily sits in one bucket', false, '');
exception when others then insert into r (test, ok, detail) values ('a daily sits in one bucket', true, sqlerrm); end $$;
do $$ begin insert into public.day_bucket_lines (bucket_id, kind, task_id) values ('00000000-0000-0000-0000-0000000b0001', 'daily', '00000000-0000-0000-0000-0000000b0013'); insert into r (test, ok, detail) values ('an ordinary card is not a daily line', false, '');
exception when others then insert into r (test, ok, detail) values ('an ordinary card is not a daily line', true, sqlerrm); end $$;
do $$ begin insert into public.day_bucket_lines (bucket_id, kind, task_id) values ('00000000-0000-0000-0000-0000000b0001', 'daily', '00000000-0000-0000-0000-0000000b0012'); insert into r (test, ok, detail) values ('a weekly check is not a daily line', false, '');
exception when others then insert into r (test, ok, detail) values ('a weekly check is not a daily line', true, sqlerrm); end $$;
do $$ begin insert into public.day_bucket_lines (bucket_id, kind, title) values ('00000000-0000-0000-0000-0000000b0001', 'label', '  '); insert into r (test, ok, detail) values ('a label needs words', false, '');
exception when others then insert into r (test, ok, detail) values ('a label needs words', true, sqlerrm); end $$;
do $$ begin insert into public.day_bucket_lines (bucket_id, kind, title) values ('00000000-0000-0000-0000-0000000b0004', 'label', 'x'); insert into r (test, ok, detail) values ('the rest bucket has no lines', false, '');
exception when others then insert into r (test, ok, detail) values ('the rest bucket has no lines', true, sqlerrm); end $$;
do $$ begin insert into public.day_bucket_lines (bucket_id, kind, title) values ('00000000-0000-0000-0000-0000000b0091', 'label', 'x'); insert into r (test, ok, detail) values ('no line in someone else''s bucket', false, '');
exception when others then insert into r (test, ok, detail) values ('no line in someone else''s bucket', true, sqlerrm); end $$;
do $$ begin update public.day_bucket_lines set day = '2026-10-14' where id = '00000000-0000-0000-0000-0000000b0023'; insert into r (test, ok, detail) values ('a line keeps its day', false, '');
exception when others then insert into r (test, ok, detail) values ('a line keeps its day', true, sqlerrm); end $$;
update public.day_bucket_lines set bucket_id = '00000000-0000-0000-0000-0000000b0003' where id = '00000000-0000-0000-0000-0000000b0022';
update public.day_bucket_lines set bucket_id = '00000000-0000-0000-0000-0000000b0001' where id = '00000000-0000-0000-0000-0000000b0022';
insert into r (test, ok, detail) select 'a line moves to another bucket and back', bucket_id = '00000000-0000-0000-0000-0000000b0001', '' from public.day_bucket_lines where id = '00000000-0000-0000-0000-0000000b0022';
update public.day_bucket_lines set archived_at = now() where id = '00000000-0000-0000-0000-0000000b0021';
insert into public.day_bucket_lines (id, bucket_id, kind, task_id) values ('00000000-0000-0000-0000-0000000b0025', '00000000-0000-0000-0000-0000000b0003', 'daily', '00000000-0000-0000-0000-0000000b0011');
insert into r (test, ok, detail) select 'a daily taken out can go into another bucket', count(*) = 1, '' from public.day_bucket_lines where kind = 'daily' and archived_at is null;
do $$ begin delete from public.day_bucket_lines where id = '00000000-0000-0000-0000-0000000b0022'; insert into r (test, ok, detail) select 'a line is never deleted', count(*) = 1, 'no delete policy' from public.day_bucket_lines where id = '00000000-0000-0000-0000-0000000b0022';
exception when others then insert into r (test, ok, detail) values ('a line is never deleted', true, sqlerrm); end $$;

-- ---------- a day: ticks, not today, cards ----------
select public.bucket_tick('2026-10-12', '00000000-0000-0000-0000-0000000b0022', true);
select public.bucket_tick('2026-10-12', '00000000-0000-0000-0000-0000000b0022', true);
select public.bucket_tick('2026-10-12', '00000000-0000-0000-0000-0000000b0024', true);
insert into r (test, ok, detail) select 'ticking makes the day''s row; a label is ticked once', buckets->'ticked' = '["00000000-0000-0000-0000-0000000b0022","00000000-0000-0000-0000-0000000b0024"]', (buckets->'ticked')::text from public.daily_reviews where day = '2026-10-12';
select public.bucket_tick('2026-10-12', '00000000-0000-0000-0000-0000000b0022', false);
insert into r (test, ok, detail) select 'a tick is taken back', buckets->'ticked' = '["00000000-0000-0000-0000-0000000b0024"]', (buckets->'ticked')::text from public.daily_reviews where day = '2026-10-12';
do $$ begin perform public.bucket_tick('2026-10-12', '00000000-0000-0000-0000-0000000b0025', true); insert into r (test, ok, detail) values ('a daily is ticked as a daily, not here', false, '');
exception when others then insert into r (test, ok, detail) values ('a daily is ticked as a daily, not here', true, sqlerrm); end $$;
do $$ begin perform public.bucket_tick('2026-10-13', '00000000-0000-0000-0000-0000000b0023', true); insert into r (test, ok, detail) values ('a one-day label is ticked on its day only', false, '');
exception when others then insert into r (test, ok, detail) values ('a one-day label is ticked on its day only', true, sqlerrm); end $$;
do $$ begin perform public.bucket_tick('2026-10-12', '00000000-0000-0000-0000-0000000b0092', true); insert into r (test, ok, detail) values ('someone else''s label is not mine to tick', false, '');
exception when others then insert into r (test, ok, detail) values ('someone else''s label is not mine to tick', true, sqlerrm); end $$;
do $$ begin perform public.bucket_tick(((now() at time zone 'utc')::date + 3), '00000000-0000-0000-0000-0000000b0022', true); insert into r (test, ok, detail) values ('a day that hasn''t come is refused', false, '');
exception when others then insert into r (test, ok, detail) values ('a day that hasn''t come is refused', true, sqlerrm); end $$;
select public.bucket_skip('2026-10-12', '00000000-0000-0000-0000-0000000b0001', true);
select public.bucket_skip('2026-10-12', '00000000-0000-0000-0000-0000000b0001', true);
insert into r (test, ok, detail) select 'Not today is written with its time; the ticks are untouched', (buckets->'skipped'->>'00000000-0000-0000-0000-0000000b0001')::timestamptz = date_trunc('milliseconds', now()) and jsonb_array_length(buckets->'ticked') = 1, (buckets->'skipped')::text from public.daily_reviews where day = '2026-10-12';
select public.bucket_skip('2026-10-12', '00000000-0000-0000-0000-0000000b0001', false);
insert into r (test, ok, detail) select 'and taken back', buckets->'skipped' = '{}', (buckets->'skipped')::text from public.daily_reviews where day = '2026-10-12';
do $$ begin perform public.bucket_skip('2026-10-12', '00000000-0000-0000-0000-0000000b0004', true); insert into r (test, ok, detail) values ('the rest bucket is not skipped', false, '');
exception when others then insert into r (test, ok, detail) values ('the rest bucket is not skipped', true, sqlerrm); end $$;
do $$ begin perform public.bucket_skip('2026-10-12', '00000000-0000-0000-0000-0000000b0091', true); insert into r (test, ok, detail) values ('someone else''s bucket is not skipped', false, '');
exception when others then insert into r (test, ok, detail) values ('someone else''s bucket is not skipped', true, sqlerrm); end $$;
update public.daily_reviews set focus = '["00000000-0000-0000-0000-0000000b0013","00000000-0000-0000-0000-0000000b0014"]' where day = '2026-10-12';
select public.bucket_place('2026-10-12', array['00000000-0000-0000-0000-0000000b0013','00000000-0000-0000-0000-0000000b0014']::uuid[], '00000000-0000-0000-0000-0000000b0003');
select public.bucket_place('2026-10-12', array['00000000-0000-0000-0000-0000000b0014']::uuid[], null);
insert into r (test, ok, detail) select 'cards are put in a bucket, and taken back out; Six''s list is untouched', buckets->'of' = '{"00000000-0000-0000-0000-0000000b0013":"00000000-0000-0000-0000-0000000b0003"}' and jsonb_array_length(focus) = 2, (buckets->'of')::text from public.daily_reviews where day = '2026-10-12';
do $$ begin perform public.bucket_place('2026-10-12', array['00000000-0000-0000-0000-0000000b0093']::uuid[], '00000000-0000-0000-0000-0000000b0003'); insert into r (test, ok, detail) values ('someone else''s card is not placed', false, '');
exception when others then insert into r (test, ok, detail) values ('someone else''s card is not placed', true, sqlerrm); end $$;
do $$ begin perform public.bucket_place('2026-10-12', array['00000000-0000-0000-0000-0000000b0013']::uuid[], '00000000-0000-0000-0000-0000000b0004'); insert into r (test, ok, detail) values ('no card in the rest bucket', false, '');
exception when others then insert into r (test, ok, detail) values ('no card in the rest bucket', true, sqlerrm); end $$;

-- ---------- minutes ----------
do $$ begin perform public.bucket_minutes('2026-10-12', '00000000-0000-0000-0000-0000000b0001', 10); insert into r (test, ok, detail) values ('no minutes without a time goal', false, '');
exception when others then insert into r (test, ok, detail) values ('no minutes without a time goal', true, sqlerrm); end $$;
do $$ begin perform public.bucket_minutes('2026-10-12', '00000000-0000-0000-0000-0000000b0003', 1441); insert into r (test, ok, detail) values ('a day has 1440 minutes', false, '');
exception when others then insert into r (test, ok, detail) values ('a day has 1440 minutes', true, sqlerrm); end $$;
select public.bucket_minutes('2026-10-12', '00000000-0000-0000-0000-0000000b0003', 15);
select public.bucket_timer('2026-10-12', '00000000-0000-0000-0000-0000000b0003', true);
insert into r (test, ok, detail) select 'minutes written down; a timer started by the database''s clock', buckets->'minutes' = '{"00000000-0000-0000-0000-0000000b0003":15}' and (buckets->'timing'->>'00000000-0000-0000-0000-0000000b0003')::timestamptz = date_trunc('milliseconds', now()) and length(buckets->'timing'->>'00000000-0000-0000-0000-0000000b0003') <= 29, buckets::text from public.daily_reviews where day = '2026-10-12';
update public.daily_reviews set buckets = jsonb_set(buckets, '{timing,00000000-0000-0000-0000-0000000b0003}', to_jsonb(now() - interval '31 minutes 40 seconds')) where day = '2026-10-12';
select public.bucket_timer('2026-10-12', '00000000-0000-0000-0000-0000000b0003', true);
insert into r (test, ok, detail) select 'starting a running timer again does not restart it', (buckets->'timing'->>'00000000-0000-0000-0000-0000000b0003')::timestamptz < now(), '' from public.daily_reviews where day = '2026-10-12';
update public.day_buckets set minutes = 20 where id = '00000000-0000-0000-0000-0000000b0002';
select public.bucket_timer('2026-10-12', '00000000-0000-0000-0000-0000000b0002', true);
insert into r (test, ok, detail) select 'one timer at a time: starting another stops the first and keeps its whole minutes', buckets->'minutes' = '{"00000000-0000-0000-0000-0000000b0003":46}' and buckets->'timing' ? '00000000-0000-0000-0000-0000000b0002' and not buckets->'timing' ? '00000000-0000-0000-0000-0000000b0003', buckets::text from public.daily_reviews where day = '2026-10-12';
update public.daily_reviews set buckets = jsonb_set(buckets, '{timing,00000000-0000-0000-0000-0000000b0002}', to_jsonb(now() - interval '5 minutes 59 seconds')) where day = '2026-10-12';
select public.bucket_timer('2026-10-12', '00000000-0000-0000-0000-0000000b0002', false);
insert into r (test, ok, detail) select 'Stop keeps the whole minutes', buckets->'minutes'->>'00000000-0000-0000-0000-0000000b0002' = '5' and buckets->'timing' = '{}', buckets::text from public.daily_reviews where day = '2026-10-12';
select public.bucket_timer('2026-10-12', '00000000-0000-0000-0000-0000000b0003', true);
select public.bucket_minutes('2026-10-12', '00000000-0000-0000-0000-0000000b0003', 50);
insert into r (test, ok, detail) select 'writing the minutes down stops the timer: what is written is the whole of it', buckets->'minutes'->>'00000000-0000-0000-0000-0000000b0003' = '50' and buckets->'timing' = '{}', buckets::text from public.daily_reviews where day = '2026-10-12';

-- ---------- the record ----------
select public.bucket_record('2026-10-12', '{"00000000-0000-0000-0000-0000000b0001":{"name":"Keep me level","state":"open","done":0,"total":1},"00000000-0000-0000-0000-0000000b0003":{"name":"Move one project","state":"full","done":0,"total":1,"minutes":50,"goal":45,"by":"minutes"}}');
insert into r (test, ok, detail) select 'the day''s record is kept, with how a bucket was filled', buckets->'record'->'00000000-0000-0000-0000-0000000b0003'->>'by' = 'minutes' and buckets->'minutes'->>'00000000-0000-0000-0000-0000000b0003' = '50', (buckets->'record')::text from public.daily_reviews where day = '2026-10-12';
do $$ begin perform public.bucket_record('2026-10-12', '{"00000000-0000-0000-0000-0000000b0001":{"state":"great"}}'); insert into r (test, ok, detail) values ('a bucket was full, skipped or left open', false, '');
exception when others then insert into r (test, ok, detail) values ('a bucket was full, skipped or left open', true, sqlerrm); end $$;
do $$ begin perform public.bucket_record('2026-10-12', '{"00000000-0000-0000-0000-0000000b0091":{"state":"full"}}'); insert into r (test, ok, detail) values ('no record for someone else''s bucket', false, '');
exception when others then insert into r (test, ok, detail) values ('no record for someone else''s bucket', true, sqlerrm); end $$;

-- ---------- the next morning ----------
-- Yesterday (10-12): "Text Dale" was left, "Thank Hiro" was ticked; card one sat in bucket 3; a timer was
-- left running from half past eleven at night.
update public.daily_reviews set buckets = jsonb_set(buckets, '{timing,00000000-0000-0000-0000-0000000b0002}', '"2026-10-12T23:30:00+00:00"') where day = '2026-10-12';
select public.six_carry('2026-10-13');
select public.bucket_carry('2026-10-13');
insert into r (test, ok, detail) select 'the label left unticked comes over once, marked; the ticked one stays', count(*) = 1 and bool_and(title = 'Text Dale' and carried_from = '00000000-0000-0000-0000-0000000b0023' and bucket_id = '00000000-0000-0000-0000-0000000b0002'), string_agg(title, ',') from public.day_bucket_lines where day = '2026-10-13';
insert into r (test, ok, detail) select 'the day says what came over', jsonb_array_length(buckets->'carried_lines') = 1 and buckets->>'lines_carried_at' is not null, buckets::text from public.daily_reviews where day = '2026-10-13';
insert into r (test, ok, detail) select 'a card Six carried keeps its bucket', carried ? '00000000-0000-0000-0000-0000000b0013' and buckets->'of'->>'00000000-0000-0000-0000-0000000b0013' = '00000000-0000-0000-0000-0000000b0003' and not buckets->'of' ? '00000000-0000-0000-0000-0000000b0014', (buckets->'of')::text from public.daily_reviews where day = '2026-10-13';
insert into r (test, ok, detail) select 'a timer left running stops at the end of its day', buckets->'timing' = '{}' and buckets->'minutes'->>'00000000-0000-0000-0000-0000000b0002' = '35', buckets::text from public.daily_reviews where day = '2026-10-12';
select public.bucket_carry('2026-10-13');
insert into r (test, ok, detail) select 'carrying again changes nothing', count(*) = 1, '' from public.day_bucket_lines where day = '2026-10-13';
select public.bucket_uncarry('2026-10-13');
insert into r (test, ok, detail) select 'undo puts the carried label away (kept), and the day stays marked', (select count(*) from public.day_bucket_lines where day = '2026-10-13' and archived_at is not null) = 1 and buckets->'carried_lines' = '[]' and buckets->>'lines_carried_at' is not null, buckets::text from public.daily_reviews where day = '2026-10-13';
select public.bucket_carry('2026-10-13');
insert into r (test, ok, detail) select 'after an undo it is not carried again', count(*) = 1, '' from public.day_bucket_lines where day = '2026-10-13';
-- A label that came over and was left again stays behind.
insert into public.day_bucket_lines (id, bucket_id, kind, title, day, carried_from) values ('00000000-0000-0000-0000-0000000b0026', '00000000-0000-0000-0000-0000000b0002', 'label', 'Text Dale', '2026-10-14', '00000000-0000-0000-0000-0000000b0023');
insert into public.day_bucket_lines (id, bucket_id, kind, title, day) values ('00000000-0000-0000-0000-0000000b0027', '00000000-0000-0000-0000-0000000b0002', 'label', 'Fresh one', '2026-10-14');
select public.bucket_carry('2026-10-15');
insert into r (test, ok, detail) select 'a label comes over once only', count(*) = 1 and bool_and(title = 'Fresh one'), string_agg(title, ',') from public.day_bucket_lines where day = '2026-10-15';

-- ---------- someone else, and the MCP ----------
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
set local role authenticated;
insert into r (test, ok, detail) select 'another user sees none of my buckets or lines', (select count(*) from public.day_buckets) = 1 and (select count(*) from public.day_bucket_lines) = 1, '';
do $$ begin perform public.bucket_tick('2026-10-12', '00000000-0000-0000-0000-0000000b0022', true); insert into r (test, ok, detail) values ('another user cannot tick my label', false, '');
exception when others then insert into r (test, ok, detail) values ('another user cannot tick my label', true, sqlerrm); end $$;
do $$ begin perform public.bucket_skip('2026-10-12', '00000000-0000-0000-0000-0000000b0001', true, '00000000-0000-0000-0000-0000000000b1'); insert into r (test, ok, detail) values ('naming an owner does not help a signed-in user', false, '');
exception when others then insert into r (test, ok, detail) values ('naming an owner does not help a signed-in user', true, sqlerrm); end $$;
reset role;
select set_config('request.jwt.claims', '{}', true);
select public.bucket_tick('2026-10-12', '00000000-0000-0000-0000-0000000b0022', true, '00000000-0000-0000-0000-0000000000b1');
insert into r (test, ok, detail) select 'the MCP (service role) changes the owner''s day by naming the owner', buckets->'ticked' ? '00000000-0000-0000-0000-0000000b0022', (buckets->'ticked')::text from public.daily_reviews where user_id = '00000000-0000-0000-0000-0000000000b1' and day = '2026-10-12';
do $$ begin perform public.bucket_tick('2026-10-12', '00000000-0000-0000-0000-0000000b0092', true, '00000000-0000-0000-0000-0000000000b1'); insert into r (test, ok, detail) values ('and only with the owner''s own lines', false, '');
exception when others then insert into r (test, ok, detail) values ('and only with the owner''s own lines', true, sqlerrm); end $$;
select test, ok, detail from r order by n;
rollback;
