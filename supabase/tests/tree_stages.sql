-- Trees with stages, and cards locked on the tree (migration 20261118000001). One rolled-back transaction; every row ok = true.
begin;
insert into auth.users (id, instance_id, aud, role, email) values ('00000000-0000-0000-0000-0000001b0001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ts1@test.invalid'),('00000000-0000-0000-0000-0000001b0002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ts2@test.invalid');
create temp table r (n int generated always as identity, test text, ok boolean, detail text); grant all on r to authenticated;
-- the other account: a card, a goal, a tree with one stage
insert into public.tasks (id, user_id, title, in_inbox) values ('00000000-0000-0000-0000-0000001b00f1', '00000000-0000-0000-0000-0000001b0002', 'Their card', false);
insert into public.goals (id, user_id, title) values ('00000000-0000-0000-0000-0000001b00f2', '00000000-0000-0000-0000-0000001b0002', 'Their goal');
insert into public.trees (id, user_id, name) values ('00000000-0000-0000-0000-0000001b00f3', '00000000-0000-0000-0000-0000001b0002', 'Their tree');
insert into public.tree_stages (id, user_id, tree_id, name) values ('00000000-0000-0000-0000-0000001b00f4', '00000000-0000-0000-0000-0000001b0002', '00000000-0000-0000-0000-0000001b00f3', 'Their stage');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000001b0001","role":"authenticated"}', true);
insert into public.projects (id, name) values ('00000000-0000-0000-0000-0000001b0011', 'Driveway trailer'), ('00000000-0000-0000-0000-0000001b0012', 'Gravel pad');
insert into public.tasks (id, title, in_inbox, project_id) values
  ('00000000-0000-0000-0000-0000001b0021', 'Measure driveway', false, '00000000-0000-0000-0000-0000001b0011'),
  ('00000000-0000-0000-0000-0000001b0022', 'Pick a trailer size', false, '00000000-0000-0000-0000-0000001b0011'),
  ('00000000-0000-0000-0000-0000001b0024', 'Order the trailer', false, '00000000-0000-0000-0000-0000001b0011'),
  ('00000000-0000-0000-0000-0000001b0025', 'Book the delivery slot', false, '00000000-0000-0000-0000-0000001b0011');
insert into public.tasks (id, title, in_inbox) values ('00000000-0000-0000-0000-0000001b0023', 'A card in no project', false), ('00000000-0000-0000-0000-0000001b0026', 'Another loose card', false);
insert into public.goals (id, title, kind) values ('00000000-0000-0000-0000-0000001b0031', 'Budget agreed: under $4,000', 'milestone'), ('00000000-0000-0000-0000-0000001b0032', 'Trailer parked at home', 'destination'), ('00000000-0000-0000-0000-0000001b0033', 'HOA says yes', 'milestone');

-- ── a card as the locked side ──
insert into public.tree_links (node_kind, node_id, requires_kind, requires_id) values ('task', '00000000-0000-0000-0000-0000001b0024', 'goal', '00000000-0000-0000-0000-0000001b0031');
insert into public.tree_links (node_kind, node_id, requires_kind, requires_id) values ('task', '00000000-0000-0000-0000-0000001b0023', 'project', '00000000-0000-0000-0000-0000001b0012');
insert into r (test, ok, detail) select 'a card can be locked behind a goal or a project', count(*) = 2, count(*)::text from public.tree_links where node_kind = 'task';
do $$ begin insert into public.tree_links (node_kind, node_id, requires_kind, requires_id) values ('task', '00000000-0000-0000-0000-0000001b0021', 'project', '00000000-0000-0000-0000-0000001b0011'); insert into r (test, ok, detail) values ('a card can''t wait for the project it is in', false, '');
exception when check_violation then insert into r (test, ok, detail) values ('a card can''t wait for the project it is in', sqlerrm like '%project it is in%', sqlerrm); end $$;
do $$ begin insert into public.tree_links (node_kind, node_id, requires_kind, requires_id) values ('task', '00000000-0000-0000-0000-0000001b0021', 'task', '00000000-0000-0000-0000-0000001b0022'); insert into r (test, ok, detail) values ('a card behind a card is “Waits for”, never a tree link', false, '');
exception when check_violation then insert into r (test, ok, detail) values ('a card behind a card is “Waits for”, never a tree link', sqlerrm like '%Waits for%', sqlerrm); end $$;
do $$ begin insert into public.tree_links (node_kind, node_id, requires_kind, requires_id) values ('task', '00000000-0000-0000-0000-0000001b00f1', 'goal', '00000000-0000-0000-0000-0000001b0031'); insert into r (test, ok, detail) values ('can''t lock another account''s card', false, '');
exception when foreign_key_violation then insert into r (test, ok, detail) values ('can''t lock another account''s card', true, sqlerrm); end $$;
do $$ begin insert into public.tree_links (node_kind, node_id, requires_kind, requires_id) values ('task', '00000000-0000-0000-0000-0000001b0021', 'goal', '00000000-0000-0000-0000-0000001b00f2'); insert into r (test, ok, detail) values ('can''t lock a card behind another account''s goal', false, '');
exception when foreign_key_violation then insert into r (test, ok, detail) values ('can''t lock a card behind another account''s goal', true, sqlerrm); end $$;
insert into public.tree_links (node_kind, node_id, requires_title, state, proposed_by) values ('task', '00000000-0000-0000-0000-0000001b0026', 'Permit in hand', 'proposed', 'agent');
insert into r (test, ok, detail) select 'a proposed lock on a card can name a milestone by its words', count(*) = 1, '' from public.tree_links where node_id = '00000000-0000-0000-0000-0000001b0026' and state = 'proposed';

-- ── loops across both tables ──
insert into public.task_waits (task_id, waits_for) values ('00000000-0000-0000-0000-0000001b0022', '00000000-0000-0000-0000-0000001b0021'); -- Pick waits for Measure
insert into public.tree_links (node_kind, node_id, requires_kind, requires_id) values ('task', '00000000-0000-0000-0000-0000001b0021', 'goal', '00000000-0000-0000-0000-0000001b0033'); -- Measure is behind "HOA says yes"
do $$ begin insert into public.tree_links (node_kind, node_id, requires_kind, requires_id) values ('goal', '00000000-0000-0000-0000-0000001b0033', 'task', '00000000-0000-0000-0000-0000001b0022'); insert into r (test, ok, detail) values ('a link that closes a loop through a “Waits for” is refused', false, '');
exception when check_violation then insert into r (test, ok, detail) values ('a link that closes a loop through a “Waits for” is refused', sqlerrm like '%loop%', sqlerrm); end $$;
insert into public.tree_links (node_kind, node_id, requires_kind, requires_id) values ('goal', '00000000-0000-0000-0000-0000001b0032', 'task', '00000000-0000-0000-0000-0000001b0025'); -- the destination needs "Book the delivery slot"
insert into public.tree_links (node_kind, node_id, requires_kind, requires_id) values ('task', '00000000-0000-0000-0000-0000001b0026', 'goal', '00000000-0000-0000-0000-0000001b0032'); -- a loose card is behind the destination
do $$ begin insert into public.task_waits (task_id, waits_for) values ('00000000-0000-0000-0000-0000001b0025', '00000000-0000-0000-0000-0000001b0026'); insert into r (test, ok, detail) values ('a “Waits for” that closes a loop through the tree is refused', false, '');
exception when others then insert into r (test, ok, detail) values ('a “Waits for” that closes a loop through the tree is refused', sqlerrm like '%loop%', sqlerrm); end $$;
insert into public.task_waits (task_id, waits_for) values ('00000000-0000-0000-0000-0000001b0025', '00000000-0000-0000-0000-0000001b0024');
insert into r (test, ok, detail) select 'an ordinary “Waits for” still saves', count(*) = 2, count(*)::text from public.task_waits;
do $$ begin insert into public.task_waits (task_id, waits_for) values ('00000000-0000-0000-0000-0000001b0021', '00000000-0000-0000-0000-0000001b0022'); insert into r (test, ok, detail) values ('two cards still can''t wait for each other', false, '');
exception when others then insert into r (test, ok, detail) values ('two cards still can''t wait for each other', sqlerrm like '%wait for each other%', sqlerrm); end $$;

-- ── trees, stages, places ──
insert into public.trees (id, name) values ('00000000-0000-0000-0000-0000001b0041', 'Driveway trailer'), ('00000000-0000-0000-0000-0000001b0042', 'Second tree');
insert into public.tree_stages (id, tree_id, name, sort) values ('00000000-0000-0000-0000-0000001b0051', '00000000-0000-0000-0000-0000001b0041', 'Plan', 0), ('00000000-0000-0000-0000-0000001b0052', '00000000-0000-0000-0000-0000001b0041', 'Buy', 1), ('00000000-0000-0000-0000-0000001b0053', '00000000-0000-0000-0000-0000001b0042', 'Only', 0);
insert into public.tree_items (id, tree_id, stage_id, item_kind, item_id, "row") values
  ('00000000-0000-0000-0000-0000001b0061', '00000000-0000-0000-0000-0000001b0041', '00000000-0000-0000-0000-0000001b0051', 'task', '00000000-0000-0000-0000-0000001b0021', 0),
  ('00000000-0000-0000-0000-0000001b0062', '00000000-0000-0000-0000-0000001b0041', '00000000-0000-0000-0000-0000001b0051', 'goal', '00000000-0000-0000-0000-0000001b0031', 1),
  ('00000000-0000-0000-0000-0000001b0063', '00000000-0000-0000-0000-0000001b0041', '00000000-0000-0000-0000-0000001b0052', 'project', '00000000-0000-0000-0000-0000001b0012', 0);
insert into r (test, ok, detail) select 'a tree holds a card, a goal and a project, each on a stage and a row', count(*) = 3 and bool_and(user_id = '00000000-0000-0000-0000-0000001b0001'), count(*)::text from public.tree_items;
do $$ begin insert into public.trees (name) values ('   '); insert into r (test, ok, detail) values ('a tree needs a name', false, '');
exception when check_violation then insert into r (test, ok, detail) values ('a tree needs a name', true, sqlerrm); end $$;
do $$ begin insert into public.trees (name, gate) values ('Gated', 'sometimes'); insert into r (test, ok, detail) values ('a tree''s gate is none or stages', false, '');
exception when check_violation then insert into r (test, ok, detail) values ('a tree''s gate is none or stages', true, sqlerrm); end $$;
do $$ begin insert into public.tree_stages (tree_id, name) values ('00000000-0000-0000-0000-0000001b00f3', 'Sneaked in'); insert into r (test, ok, detail) values ('no stage in another account''s tree', false, '');
exception when others then insert into r (test, ok, detail) values ('no stage in another account''s tree', true, sqlerrm); end $$;
do $$ begin insert into public.tree_items (tree_id, stage_id, item_kind, item_id) values ('00000000-0000-0000-0000-0000001b0041', '00000000-0000-0000-0000-0000001b0052', 'task', '00000000-0000-0000-0000-0000001b0021'); insert into r (test, ok, detail) values ('an item sits once on a tree', false, '');
exception when unique_violation then insert into r (test, ok, detail) values ('an item sits once on a tree', true, sqlerrm); end $$;
insert into public.tree_items (tree_id, stage_id, item_kind, item_id) values ('00000000-0000-0000-0000-0000001b0042', '00000000-0000-0000-0000-0000001b0053', 'task', '00000000-0000-0000-0000-0000001b0021');
insert into r (test, ok, detail) select 'the same item can sit on any number of trees', count(*) = 2, count(*)::text from public.tree_items where item_id = '00000000-0000-0000-0000-0000001b0021';
do $$ begin insert into public.tree_items (tree_id, stage_id, item_kind, item_id) values ('00000000-0000-0000-0000-0000001b0041', '00000000-0000-0000-0000-0000001b0053', 'task', '00000000-0000-0000-0000-0000001b0022'); insert into r (test, ok, detail) values ('a stage of another tree is refused', false, '');
exception when foreign_key_violation then insert into r (test, ok, detail) values ('a stage of another tree is refused', sqlerrm like '%isn’t in this tree%', sqlerrm); end $$;
do $$ begin insert into public.tree_items (tree_id, stage_id, item_kind, item_id) values ('00000000-0000-0000-0000-0000001b0041', '00000000-0000-0000-0000-0000001b0051', 'task', '00000000-0000-0000-0000-0000001b00f1'); insert into r (test, ok, detail) values ('another account''s card can''t be placed', false, '');
exception when foreign_key_violation then insert into r (test, ok, detail) values ('another account''s card can''t be placed', sqlerrm like '%isn’t yours%', sqlerrm); end $$;
do $$ begin insert into public.tree_items (tree_id, stage_id, item_kind, item_id, "row") values ('00000000-0000-0000-0000-0000001b0041', '00000000-0000-0000-0000-0000001b0051', 'task', '00000000-0000-0000-0000-0000001b0022', -1); insert into r (test, ok, detail) values ('a row is never negative', false, '');
exception when check_violation then insert into r (test, ok, detail) values ('a row is never negative', true, sqlerrm); end $$;
do $$ begin insert into public.tree_items (tree_id, stage_id, item_kind, item_id) values ('00000000-0000-0000-0000-0000001b0041', '00000000-0000-0000-0000-0000001b0051', 'folder', '00000000-0000-0000-0000-0000001b0022'); insert into r (test, ok, detail) values ('an item is a goal, a project or a card', false, '');
exception when others then insert into r (test, ok, detail) values ('an item is a goal, a project or a card', true, sqlerrm); end $$;
update public.tree_items set stage_id = '00000000-0000-0000-0000-0000001b0052', "row" = 3 where id = '00000000-0000-0000-0000-0000001b0061';
insert into r (test, ok, detail) select 'an item moves to another stage and row of its tree', stage_id = '00000000-0000-0000-0000-0000001b0052' and "row" = 3 and updated_at >= created_at, '' from public.tree_items where id = '00000000-0000-0000-0000-0000001b0061';
do $$ begin update public.tree_items set item_id = '00000000-0000-0000-0000-0000001b0022' where id = '00000000-0000-0000-0000-0000001b0061'; insert into r (test, ok, detail) values ('a place stays with its item', false, '');
exception when check_violation then insert into r (test, ok, detail) values ('a place stays with its item', true, sqlerrm); end $$;
do $$ begin update public.tree_stages set archived_at = now() where id = '00000000-0000-0000-0000-0000001b0052'; insert into r (test, ok, detail) values ('a stage with items in it can''t be put away', false, '');
exception when check_violation then insert into r (test, ok, detail) values ('a stage with items in it can''t be put away', sqlerrm like '%another stage first%', sqlerrm); end $$;
update public.tree_items set archived_at = now() where stage_id = '00000000-0000-0000-0000-0000001b0052';
update public.tree_stages set archived_at = now() where id = '00000000-0000-0000-0000-0000001b0052';
insert into r (test, ok, detail) select 'taken off, its items leave the stage, and the empty stage can be put away', archived_at is not null, '' from public.tree_stages where id = '00000000-0000-0000-0000-0000001b0052';
do $$ begin update public.tree_items set archived_at = null where id = '00000000-0000-0000-0000-0000001b0061'; insert into r (test, ok, detail) values ('nothing goes back onto a stage that was put away', false, '');
exception when check_violation then insert into r (test, ok, detail) values ('nothing goes back onto a stage that was put away', sqlerrm like '%put away%', sqlerrm); end $$;
do $$ begin update public.tree_stages set tree_id = '00000000-0000-0000-0000-0000001b0042' where id = '00000000-0000-0000-0000-0000001b0051'; insert into r (test, ok, detail) values ('a stage stays in its tree', false, '');
exception when check_violation then insert into r (test, ok, detail) values ('a stage stays in its tree', true, sqlerrm); end $$;
delete from public.tree_items; delete from public.tree_stages; delete from public.trees;
insert into r (test, ok, detail) select 'nothing is deleted: trees, stages and places are all still there',
  (select count(*) from public.trees) = 2 and (select count(*) from public.tree_stages) = 3 and (select count(*) from public.tree_items) = 4,
  format('%s trees, %s stages, %s places', (select count(*) from public.trees), (select count(*) from public.tree_stages), (select count(*) from public.tree_items));
update public.trees set archived_at = now() where id = '00000000-0000-0000-0000-0000001b0042';
insert into r (test, ok, detail) select 'a tree put away keeps its stages and places', (select count(*) from public.tree_items where tree_id = '00000000-0000-0000-0000-0000001b0042' and archived_at is null) = 1, '';
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000001b0002","role":"authenticated"}', true);
insert into r (test, ok, detail) select 'another account sees only its own tree', (select count(*) from public.trees) = 1 and (select count(*) from public.tree_stages) = 1 and (select count(*) from public.tree_items) = 0, '';
update public.trees set name = 'Taken over' where id = '00000000-0000-0000-0000-0000001b0041';
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000001b0001","role":"authenticated"}', true);
insert into r (test, ok, detail) select 'and can''t change someone else''s', name = 'Driveway trailer', name from public.trees where id = '00000000-0000-0000-0000-0000001b0041';

-- ── what can be done now (asked the way the Worker asks: as the service) ──
reset role;
insert into r (test, ok, detail) select 'tree_locked_ids: the cards behind a goal or project that isn''t done (accepted links only)',
  public.tree_locked_ids('00000000-0000-0000-0000-0000001b0001') @> array['00000000-0000-0000-0000-0000001b0024', '00000000-0000-0000-0000-0000001b0023', '00000000-0000-0000-0000-0000001b0021']::uuid[]
  and array_length(public.tree_locked_ids('00000000-0000-0000-0000-0000001b0001'), 1) = 4, public.tree_locked_ids('00000000-0000-0000-0000-0000001b0001')::text;
insert into r (test, ok, detail) select 'a card locked on the tree is not available',
  not ('00000000-0000-0000-0000-0000001b0024' = any(a)) and not ('00000000-0000-0000-0000-0000001b0023' = any(a)), a::text
  from (select public.available_task_ids('00000000-0000-0000-0000-0000001b0001') as a) x;
update public.goals set status = 'achieved' where id = '00000000-0000-0000-0000-0000001b0031';
update public.projects set status = 'completed' where id = '00000000-0000-0000-0000-0000001b0012';
insert into r (test, ok, detail) select 'and is available once what it requires is achieved or completed',
  '00000000-0000-0000-0000-0000001b0024' = any(a) and '00000000-0000-0000-0000-0000001b0023' = any(a), a::text
  from (select public.available_task_ids('00000000-0000-0000-0000-0000001b0001') as a) x;
insert into r (test, ok, detail) select 'asked about one card, the answer is the same', public.available_task_ids('00000000-0000-0000-0000-0000001b0001', array['00000000-0000-0000-0000-0000001b0021']::uuid[]) = '{}'
  and public.available_task_ids('00000000-0000-0000-0000-0000001b0001', array['00000000-0000-0000-0000-0000001b0024']::uuid[]) = array['00000000-0000-0000-0000-0000001b0024']::uuid[], '';
update public.tree_links set archived_at = now() where node_id = '00000000-0000-0000-0000-0000001b0021' and node_kind = 'task';
insert into r (test, ok, detail) select 'a lock that was removed (archived) holds nothing', '00000000-0000-0000-0000-0000001b0021' = any(public.available_task_ids('00000000-0000-0000-0000-0000001b0001')), '';
insert into r (test, ok, detail) select 'the other account''s cards are untouched', public.available_task_ids('00000000-0000-0000-0000-0000001b0002') = array['00000000-0000-0000-0000-0000001b00f1']::uuid[], '';
select test, ok, detail from r order by n;
rollback;
