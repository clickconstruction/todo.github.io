-- The contact log (migration 20261116000001): an ask and a nudge are recorded with how and when; a contact's
-- card and person are the owner's own and it stays on them; the first ask is the card's delegated_at, which
-- follows a corrected or earlier time and moves on when that ask is archived; rows are never deleted.
-- One rolled-back transaction; every row should be ok = true.
begin;
insert into auth.users (id, instance_id, aud, role, email) values ('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-000000000000','authenticated','authenticated','tc1@test.invalid'),('00000000-0000-0000-0000-0000000000c2','00000000-0000-0000-0000-000000000000','authenticated','authenticated','tc2@test.invalid');
create temp table r (n int generated always as identity, test text, ok boolean, detail text); grant all on r to authenticated;
-- Someone else's person and card.
insert into public.people (id, user_id, name) values ('00000000-0000-0000-0000-0000000c0009', '00000000-0000-0000-0000-0000000000c2', 'Their plumber');
insert into public.tasks (id, user_id, title, in_inbox) values ('00000000-0000-0000-0000-0000000c0019', '00000000-0000-0000-0000-0000000000c2', 'Their card', false);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);
insert into public.people (id, name) values ('00000000-0000-0000-0000-0000000c0001', 'Jodi'), ('00000000-0000-0000-0000-0000000c0002', 'Hiro');
insert into public.tasks (id, title, in_inbox, waiting_on, delegated_at, follow_up_at) values
  ('00000000-0000-0000-0000-0000000c0011', 'Send the signed change order', false, '00000000-0000-0000-0000-0000000c0001', '2026-12-08T15:00:00Z', '2026-12-15T15:30:00Z');
-- The ask, at the moment the card was handed over.
insert into public.task_contacts (id, task_id, person_id, kind, via, at) values ('00000000-0000-0000-0000-0000000c0021', '00000000-0000-0000-0000-0000000c0011', '00000000-0000-0000-0000-0000000c0001', 'ask', 'text', '2026-12-08T15:00:00Z');
insert into r (test, ok, detail) select 'an ask is recorded with how and when, and is mine', via = 'text' and at = '2026-12-08T15:00:00Z' and user_id = '00000000-0000-0000-0000-0000000000c1' and note = '' and archived_at is null, '' from public.task_contacts where id = '00000000-0000-0000-0000-0000000c0021';
insert into r (test, ok, detail) select 'the follow-up keeps its time of day', follow_up_at = '2026-12-15T15:30:00Z', follow_up_at::text from public.tasks where id = '00000000-0000-0000-0000-0000000c0011';
-- A nudge never moves the first ask.
insert into public.task_contacts (id, task_id, person_id, kind, via, at) values ('00000000-0000-0000-0000-0000000c0022', '00000000-0000-0000-0000-0000000c0011', '00000000-0000-0000-0000-0000000c0001', 'nudge', 'email', '2026-12-01T10:00:00Z');
insert into r (test, ok, detail) select 'a nudge leaves delegated_at alone', delegated_at = '2026-12-08T15:00:00Z', delegated_at::text from public.tasks where id = '00000000-0000-0000-0000-0000000c0011';
-- Back-dating the ask: delegated_at follows.
update public.task_contacts set at = '2026-12-05T18:00:00Z', via = 'phone' where id = '00000000-0000-0000-0000-0000000c0021';
insert into r (test, ok, detail) select 'a back-dated ask: delegated_at follows it', delegated_at = '2026-12-05T18:00:00Z', delegated_at::text from public.tasks where id = '00000000-0000-0000-0000-0000000c0011';
-- Corrected to a later time: it follows that too.
update public.task_contacts set at = '2026-12-06T09:00:00Z' where id = '00000000-0000-0000-0000-0000000c0021';
insert into r (test, ok, detail) select 'the first ask moved later: delegated_at follows it', delegated_at = '2026-12-06T09:00:00Z', delegated_at::text from public.tasks where id = '00000000-0000-0000-0000-0000000c0011';
-- A second ask, later: the first stays the first. An earlier one becomes the first.
insert into public.task_contacts (id, task_id, person_id, kind, via, at) values ('00000000-0000-0000-0000-0000000c0023', '00000000-0000-0000-0000-0000000c0011', '00000000-0000-0000-0000-0000000c0001', 'ask', 'chat', '2026-12-07T12:00:00Z');
insert into r (test, ok, detail) select 'a later ask leaves delegated_at alone', delegated_at = '2026-12-06T09:00:00Z', delegated_at::text from public.tasks where id = '00000000-0000-0000-0000-0000000c0011';
insert into public.task_contacts (id, task_id, person_id, kind, via, at) values ('00000000-0000-0000-0000-0000000c0024', '00000000-0000-0000-0000-0000000c0011', '00000000-0000-0000-0000-0000000c0001', 'ask', 'in_person', '2026-12-04T12:00:00Z');
insert into r (test, ok, detail) select 'an earlier ask becomes the first', delegated_at = '2026-12-04T12:00:00Z', delegated_at::text from public.tasks where id = '00000000-0000-0000-0000-0000000c0011';
-- Archiving the first ask (made by mistake): the next one left is the first.
update public.task_contacts set archived_at = now() where id = '00000000-0000-0000-0000-0000000c0024';
insert into r (test, ok, detail) select 'the first ask archived: the earliest one left is the first', delegated_at = '2026-12-06T09:00:00Z', delegated_at::text from public.tasks where id = '00000000-0000-0000-0000-0000000c0011';
-- An ask to someone the card isn't waiting on changes nothing.
insert into public.task_contacts (task_id, person_id, kind, via, at) values ('00000000-0000-0000-0000-0000000c0011', '00000000-0000-0000-0000-0000000c0002', 'ask', 'email', '2026-11-01T12:00:00Z');
insert into r (test, ok, detail) select 'an ask to someone else leaves delegated_at alone', delegated_at = '2026-12-06T09:00:00Z', delegated_at::text from public.tasks where id = '00000000-0000-0000-0000-0000000c0011';
-- Refused: not mine, not a way of telling, moved to another card or person.
do $$ begin insert into public.task_contacts (task_id, person_id, via) values ('00000000-0000-0000-0000-0000000c0019', '00000000-0000-0000-0000-0000000c0001', 'email'); insert into r (test, ok, detail) values ('never on someone else''s card', false, '');
exception when foreign_key_violation then insert into r (test, ok, detail) values ('never on someone else''s card', true, sqlerrm); end $$;
do $$ begin insert into public.task_contacts (task_id, person_id, via) values ('00000000-0000-0000-0000-0000000c0011', '00000000-0000-0000-0000-0000000c0009', 'email'); insert into r (test, ok, detail) values ('never with someone else''s person', false, '');
exception when foreign_key_violation then insert into r (test, ok, detail) values ('never with someone else''s person', true, sqlerrm); end $$;
do $$ begin insert into public.task_contacts (task_id, person_id, via) values ('00000000-0000-0000-0000-0000000c0011', '00000000-0000-0000-0000-0000000c0001', 'pigeon'); insert into r (test, ok, detail) values ('only the known ways of telling', false, '');
exception when check_violation then insert into r (test, ok, detail) values ('only the known ways of telling', true, sqlerrm); end $$;
do $$ begin update public.task_contacts set person_id = '00000000-0000-0000-0000-0000000c0002' where id = '00000000-0000-0000-0000-0000000c0021'; insert into r (test, ok, detail) values ('a contact stays on its person', false, '');
exception when check_violation then insert into r (test, ok, detail) values ('a contact stays on its person', true, sqlerrm); end $$;
do $$ begin update public.task_contacts set kind = 'nudge' where id = '00000000-0000-0000-0000-0000000c0021'; insert into r (test, ok, detail) values ('an ask stays an ask', false, '');
exception when check_violation then insert into r (test, ok, detail) values ('an ask stays an ask', true, sqlerrm); end $$;
-- A note and the channel can be corrected.
update public.task_contacts set note = 'Left a voicemail', via = 'phone' where id = '00000000-0000-0000-0000-0000000c0022';
insert into r (test, ok, detail) select 'the channel and note can be corrected', via = 'phone' and note = 'Left a voicemail', '' from public.task_contacts where id = '00000000-0000-0000-0000-0000000c0022';
-- Someone else sees none of it.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c2","role":"authenticated"}', true);
insert into r (test, ok, detail) select 'someone else sees none of my contacts', count(*) = 0, count(*)::text from public.task_contacts;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);
-- Never deleted: no policy lets the owner, and the trigger stops everyone else.
delete from public.task_contacts where id = '00000000-0000-0000-0000-0000000c0021';
insert into r (test, ok, detail) select 'the owner can''t delete a contact', count(*) = 1, '' from public.task_contacts where id = '00000000-0000-0000-0000-0000000c0021';
reset role;
do $$ begin delete from public.task_contacts where id = '00000000-0000-0000-0000-0000000c0021'; insert into r (test, ok, detail) values ('a contact is never deleted', false, '');
exception when insufficient_privilege then insert into r (test, ok, detail) values ('a contact is never deleted', true, sqlerrm); end $$;
select n, test, ok, detail from r order by n;
rollback;
