-- The shelf (migration 20261122000001). One rolled-back transaction; every row ok = true.
begin;
insert into auth.users (id, instance_id, aud, role, email) values ('00000000-0000-0000-0000-0000001c0001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','sf1@test.invalid'),('00000000-0000-0000-0000-0000001c0002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','sf2@test.invalid');
create temp table r (n int generated always as identity, test text, ok boolean, detail text); grant all on r to authenticated;
-- the other account: a project, and an idea on its shelf
insert into public.projects (id, user_id, name) values ('00000000-0000-0000-0000-0000001c00f1', '00000000-0000-0000-0000-0000001c0002', 'Their project');
insert into public.shelf_items (id, user_id, name) values ('00000000-0000-0000-0000-0000001c00f2', '00000000-0000-0000-0000-0000001c0002', 'Their idea');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000001c0001","role":"authenticated"}', true);
insert into public.projects (id, name) values ('00000000-0000-0000-0000-0000001c0011', 'Pipe-sizing calculator'), ('00000000-0000-0000-0000-0000001c0012', 'Not on the shelf');
insert into r (test, ok, detail) select 'a project starts with no cost to build', build_cost = '', build_cost from public.projects where id = '00000000-0000-0000-0000-0000001c0011';
insert into public.tasks (id, title, in_inbox, project_id, completed_at) values
  ('00000000-0000-0000-0000-0000001c0021', 'Done lately', false, '00000000-0000-0000-0000-0000001c0011', now() - interval '2 days'),
  ('00000000-0000-0000-0000-0000001c0022', 'Done long ago', false, '00000000-0000-0000-0000-0000001c0011', now() - interval '90 days'),
  ('00000000-0000-0000-0000-0000001c0023', 'Still open', false, '00000000-0000-0000-0000-0000001c0011', null),
  ('00000000-0000-0000-0000-0000001c0024', 'Open elsewhere', false, '00000000-0000-0000-0000-0000001c0012', null);
insert into public.tasks (id, title, in_inbox, project_id, daily) values ('00000000-0000-0000-0000-0000001c0025', 'A daily in the project', false, '00000000-0000-0000-0000-0000001c0011', '{"tier":"should"}');

-- ── items ──
insert into r (test, ok, detail) select 'the other account''s shelf is not seen', count(*) = 0, count(*)::text from public.shelf_items;
insert into public.shelf_items (id, name) values ('00000000-0000-0000-0000-0000001c0031', 'Solar kiln');
insert into r (test, ok, detail) select 'an idea lands on Books, and the database writes "shelved"', (select shape from public.shelf_items where id = '00000000-0000-0000-0000-0000001c0031') = 'book' and count(*) = 1 and min(kind) = 'shelved' and min(to_shape) = 'book', count(*)::text from public.shelf_log where item_id = '00000000-0000-0000-0000-0000001c0031';
do $$ begin insert into public.shelf_items (name) values ('   '); insert into r (test, ok, detail) values ('an item needs a name or a project', false, 'was allowed');
exception when others then insert into r (test, ok, detail) values ('an item needs a name or a project', sqlerrm like '%name or a project%', sqlerrm); end $$;
do $$ begin insert into public.shelf_items (name, shape) values ('A kind that is not one', 'bottle'); insert into r (test, ok, detail) values ('a shape is a book, a beaker or a business', false, 'was allowed');
exception when check_violation then insert into r (test, ok, detail) values ('a shape is a book, a beaker or a business', true, sqlerrm); end $$;
do $$ begin insert into public.shelf_items (project_id) values ('00000000-0000-0000-0000-0000001c00f1'); insert into r (test, ok, detail) values ('someone else''s project can''t be shelved', false, 'was allowed');
exception when others then insert into r (test, ok, detail) values ('someone else''s project can''t be shelved', sqlerrm like '%isn’t yours%', sqlerrm); end $$;
insert into public.shelf_items (id, project_id, shape) values ('00000000-0000-0000-0000-0000001c0032', '00000000-0000-0000-0000-0000001c0011', 'beaker');
do $$ begin insert into public.shelf_items (project_id) values ('00000000-0000-0000-0000-0000001c0011'); insert into r (test, ok, detail) values ('a project is on the shelf at most once', false, 'was allowed');
exception when others then insert into r (test, ok, detail) values ('a project is on the shelf at most once', sqlerrm like '%already on the shelf%', sqlerrm); end $$;
do $$ begin delete from public.shelf_items where id = '00000000-0000-0000-0000-0000001c0031'; insert into r (test, ok, detail) values ('an item can''t be deleted', exists (select 1 from public.shelf_items where id = '00000000-0000-0000-0000-0000001c0031'), 'no error; still there');
exception when others then insert into r (test, ok, detail) values ('an item can''t be deleted', true, sqlerrm); end $$;

-- ── moves and the history ──
update public.shelf_items set shape = 'beaker' where id = '00000000-0000-0000-0000-0000001c0031';
insert into r (test, ok, detail) select 'a move is dated by the database: moved, book → beaker', count(*) = 1 and min(from_shape) = 'book' and min(to_shape) = 'beaker', count(*)::text from public.shelf_log where item_id = '00000000-0000-0000-0000-0000001c0031' and kind = 'moved';
update public.shelf_items set notes = 'A note changes nothing in the history' where id = '00000000-0000-0000-0000-0000001c0031';
insert into r (test, ok, detail) select 'an edit that is not a move writes no line', count(*) = 2, count(*)::text from public.shelf_log where item_id = '00000000-0000-0000-0000-0000001c0031';
do $$ begin insert into public.shelf_log (item_id, kind, from_shape, to_shape) values ('00000000-0000-0000-0000-0000001c0031', 'moved', 'beaker', 'business'); insert into r (test, ok, detail) values ('a move can''t be written by hand', false, 'was allowed');
exception when others then insert into r (test, ok, detail) values ('a move can''t be written by hand', sqlerrm like '%writes that line itself%', sqlerrm); end $$;
insert into public.shelf_log (id, item_id, kind, note) values ('00000000-0000-0000-0000-0000001c0041', '00000000-0000-0000-0000-0000001c0031', 'worked', 'Cut the polycarbonate');
insert into r (test, ok, detail) select 'progress is logged by hand', count(*) = 1, count(*)::text from public.shelf_log where id = '00000000-0000-0000-0000-0000001c0041';
do $$ begin insert into public.shelf_log (item_id, kind, note, at) values ('00000000-0000-0000-0000-0000001c0031', 'worked', 'Tomorrow''s work', now() + interval '2 days'); insert into r (test, ok, detail) values ('a line can''t be dated in the future', false, 'was allowed');
exception when others then insert into r (test, ok, detail) values ('a line can''t be dated in the future', sqlerrm like '%future%', sqlerrm); end $$;
update public.shelf_log set at = '2025-03-01T12:00:00Z' where item_id = '00000000-0000-0000-0000-0000001c0031' and kind = 'shelved';
insert into r (test, ok, detail) select 'a line''s day can be corrected', at = '2025-03-01T12:00:00Z', at::text from public.shelf_log where item_id = '00000000-0000-0000-0000-0000001c0031' and kind = 'shelved';
do $$ begin update public.shelf_log set kind = 'moved' where id = '00000000-0000-0000-0000-0000001c0041'; insert into r (test, ok, detail) values ('a line keeps its kind', false, 'was allowed');
exception when others then insert into r (test, ok, detail) values ('a line keeps its kind', sqlerrm like '%stays where it is%', sqlerrm); end $$;
do $$ begin insert into public.shelf_log (item_id, kind) values ('00000000-0000-0000-0000-0000001c00f2', 'worked'); insert into r (test, ok, detail) values ('no line on someone else''s item', false, 'was allowed');
exception when others then insert into r (test, ok, detail) values ('no line on someone else''s item', true, sqlerrm); end $$;
do $$ begin delete from public.shelf_log where id = '00000000-0000-0000-0000-0000001c0041'; insert into r (test, ok, detail) values ('a line can''t be deleted', exists (select 1 from public.shelf_log where id = '00000000-0000-0000-0000-0000001c0041'), 'no error; still there');
exception when others then insert into r (test, ok, detail) values ('a line can''t be deleted', true, sqlerrm); end $$;

-- ── taking a slip back ──
select public.shelf_unmove((select id from public.shelf_log where item_id = '00000000-0000-0000-0000-0000001c0031' and kind = 'moved' and archived_at is null));
insert into r (test, ok, detail) select 'shelf_unmove puts it back, archives the move and writes no new line',
  (select shape from public.shelf_items where id = '00000000-0000-0000-0000-0000001c0031') = 'book'
  and count(*) filter (where kind = 'moved' and archived_at is not null) = 1 and count(*) filter (where kind = 'moved' and archived_at is null) = 0 and count(*) = 3, count(*)::text
  from public.shelf_log where item_id = '00000000-0000-0000-0000-0000001c0031';
do $$ begin perform public.shelf_unmove((select id from public.shelf_log where item_id = '00000000-0000-0000-0000-0000001c0031' and kind = 'moved')); insert into r (test, ok, detail) values ('a move already taken back can''t be taken back again', false, 'was allowed');
exception when others then insert into r (test, ok, detail) values ('a move already taken back can''t be taken back again', sqlerrm like '%isn’t there%', sqlerrm); end $$;
update public.shelf_items set shape = 'beaker' where id = '00000000-0000-0000-0000-0000001c0031';
update public.shelf_log set at = now() - interval '1 hour' where item_id = '00000000-0000-0000-0000-0000001c0031' and kind = 'moved' and archived_at is null;
update public.shelf_items set shape = 'business' where id = '00000000-0000-0000-0000-0000001c0031';
do $$ begin perform public.shelf_unmove((select id from public.shelf_log where item_id = '00000000-0000-0000-0000-0000001c0031' and kind = 'moved' and archived_at is null and to_shape = 'beaker')); insert into r (test, ok, detail) values ('only the latest move can be taken back', false, 'was allowed');
exception when others then insert into r (test, ok, detail) values ('only the latest move can be taken back', sqlerrm like '%moved again%', sqlerrm); end $$;

-- ── taken off the shelf, and put back ──
update public.shelf_items set archived_at = now() where id = '00000000-0000-0000-0000-0000001c0032';
insert into r (test, ok, detail) select 'taking an item off writes "put_away"', count(*) = 1, count(*)::text from public.shelf_log where item_id = '00000000-0000-0000-0000-0000001c0032' and kind = 'put_away';
insert into public.shelf_items (id, project_id) values ('00000000-0000-0000-0000-0000001c0033', '00000000-0000-0000-0000-0000001c0011');
do $$ begin update public.shelf_items set archived_at = null where id = '00000000-0000-0000-0000-0000001c0032'; insert into r (test, ok, detail) values ('an item can''t come back while its project is on the shelf again', false, 'was allowed');
exception when others then insert into r (test, ok, detail) values ('an item can''t come back while its project is on the shelf again', sqlerrm like '%already on the shelf%', sqlerrm); end $$;
update public.shelf_items set archived_at = now() where id = '00000000-0000-0000-0000-0000001c0033';
update public.shelf_items set archived_at = null where id = '00000000-0000-0000-0000-0000001c0032';
insert into r (test, ok, detail) select 'putting it back writes "brought_back", and its history is whole', count(*) filter (where kind = 'brought_back') = 1 and count(*) = 3, string_agg(kind, ',' order by at, kind) from public.shelf_log where item_id = '00000000-0000-0000-0000-0000001c0032';

-- ── places for files ──
insert into public.shelf_files (id, item_id, device, path) values ('00000000-0000-0000-0000-0000001c0051', '00000000-0000-0000-0000-0000001c0031', 'Shop Mac', '~/_SYNC/_Todo/solar-kiln');
do $$ begin insert into public.shelf_files (item_id, device, path) values ('00000000-0000-0000-0000-0000001c0031', 'Shop Mac', '  '); insert into r (test, ok, detail) values ('a place needs a path', false, 'was allowed');
exception when others then insert into r (test, ok, detail) values ('a place needs a path', true, sqlerrm); end $$;
do $$ begin insert into public.shelf_files (item_id, path) values ('00000000-0000-0000-0000-0000001c00f2', '~/theirs'); insert into r (test, ok, detail) values ('no place on someone else''s item', false, 'was allowed');
exception when others then insert into r (test, ok, detail) values ('no place on someone else''s item', true, sqlerrm); end $$;
do $$ begin update public.shelf_files set item_id = '00000000-0000-0000-0000-0000001c0032' where id = '00000000-0000-0000-0000-0000001c0051'; insert into r (test, ok, detail) values ('a place stays with its item', false, 'was allowed');
exception when others then insert into r (test, ok, detail) values ('a place stays with its item', sqlerrm like '%stays with its item%', sqlerrm); end $$;
update public.shelf_files set archived_at = now() where id = '00000000-0000-0000-0000-0000001c0051';
do $$ begin delete from public.shelf_files where id = '00000000-0000-0000-0000-0000001c0051'; insert into r (test, ok, detail) values ('a place is put away, never deleted', exists (select 1 from public.shelf_files where id = '00000000-0000-0000-0000-0000001c0051'), 'no error; still there');
exception when others then insert into r (test, ok, detail) values ('a place is put away, never deleted', true, sqlerrm); end $$;

-- ── what was done lately ──
insert into r (test, ok, detail) select 'shelf_activity: one row per project on the shelf, dailies not counted',
  jsonb_array_length(a) = 1 and a->0->>'project_id' = '00000000-0000-0000-0000-0000001c0011' and (a->0->>'done_recent')::int = 1 and (a->0->>'open')::int = 1
  and (a->0->>'last_done')::timestamptz > now() - interval '3 days' and a->0->>'last_added' is not null, a::text
  from (select public.shelf_activity(now() - interval '30 days') as a) x;

-- ── the other account ──
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000001c0002","role":"authenticated"}', true);
insert into r (test, ok, detail) select 'the other account sees only its own idea, with its own "shelved" line', (select count(*) from public.shelf_items) = 1 and (select count(*) from public.shelf_log) = 1 and (select count(*) from public.shelf_files) = 0, '';
insert into r (test, ok, detail) select 'and nothing of this shelf in its activity', public.shelf_activity(now() - interval '30 days') = '[]'::jsonb, '';
do $$ begin perform public.shelf_unmove((select id from public.shelf_log where kind = 'moved' limit 1)); insert into r (test, ok, detail) values ('it can''t take back someone else''s move', false, 'was allowed');
exception when others then insert into r (test, ok, detail) values ('it can''t take back someone else''s move', sqlerrm like '%isn’t there%', sqlerrm); end $$;
update public.shelf_items set shape = 'business' where id = '00000000-0000-0000-0000-0000001c0031';
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000001c0001","role":"authenticated"}', true);
insert into r (test, ok, detail) select 'and can''t move someone else''s item', shape = 'business' and updated_at < now() + interval '1 second', shape from public.shelf_items where id = '00000000-0000-0000-0000-0000001c0031';

-- ── the Worker's way in: service role, naming the owner ──
reset role;
select set_config('request.jwt.claims', '', true);
insert into r (test, ok, detail) select 'the Worker reads the activity by naming the owner', jsonb_array_length(public.shelf_activity(now() - interval '30 days', '00000000-0000-0000-0000-0000001c0001')) = 1, '';
select public.shelf_unmove((select id from public.shelf_log where item_id = '00000000-0000-0000-0000-0000001c0031' and kind = 'moved' and archived_at is null and to_shape = 'business'), '00000000-0000-0000-0000-0000001c0001');
insert into r (test, ok, detail) select 'and takes back a move for the owner', shape = 'beaker', shape from public.shelf_items where id = '00000000-0000-0000-0000-0000001c0031';

select test, ok, detail from r order by n;
rollback;
