-- Pairing codes (migration 20261117000001): the owner makes and reads their own codes and nobody else's; the
-- database sets the ten minutes whatever the client sends; a client can neither change nor delete a code, nor
-- call pairing_redeem; the server trades a live code once for a token row that belongs to the code's owner,
-- and refuses an unknown, a used and an expired code in words; a failed trade leaves the code unspent;
-- revoking the token leaves the spent code in place. One rolled-back transaction.
begin;
insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-000000000000','authenticated','authenticated','pair-a@test.invalid'),
  ('00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-000000000000','authenticated','authenticated','pair-b@test.invalid');
create temp table r (n int generated always as identity, test text, ok boolean, detail text); grant all on r to authenticated;

-- A signs in and makes a code, trying to give it a year and to mark it used already.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
insert into public.pairing_codes (id, code_hash, expires_at, used_at, computer) values
  ('00000000-0000-0000-0000-00000000c001', repeat('a', 64), now() + interval '1 year', now(), 'forged');
insert into public.pairing_codes (id, code_hash) values ('00000000-0000-0000-0000-00000000c002', repeat('b', 64)), ('00000000-0000-0000-0000-00000000c003', repeat('c', 64));
insert into r (test, ok, detail) select 'the database sets ten minutes and clears what a redemption writes, whatever the client sent',
  expires_at between now() + interval '9 minutes' and now() + interval '10 minutes' and used_at is null and computer is null and token_id is null, row_to_json(c)::text
  from public.pairing_codes c where id = '00000000-0000-0000-0000-00000000c001';
do $$ begin insert into public.pairing_codes (code_hash) values ('not-a-hash'); insert into r (test, ok) values ('only a SHA-256 hash is accepted as a code', false);
exception when others then insert into r (test, ok, detail) values ('only a SHA-256 hash is accepted as a code', sqlerrm like '%check constraint%', sqlerrm); end $$;
do $$ begin insert into public.pairing_codes (code_hash, user_id) values (repeat('d', 64), '00000000-0000-0000-0000-0000000000a2'); insert into r (test, ok) values ('a code can''t be made for someone else', false);
exception when others then insert into r (test, ok, detail) values ('a code can''t be made for someone else', sqlerrm like '%row-level security%', sqlerrm); end $$;
-- The owner can't stretch, re-arm or remove a code.
update public.pairing_codes set expires_at = now() + interval '1 year', used_at = null where id = '00000000-0000-0000-0000-00000000c001';
insert into r (test, ok, detail) select 'the owner can''t change a code', expires_at < now() + interval '11 minutes', expires_at::text from public.pairing_codes where id = '00000000-0000-0000-0000-00000000c001';
delete from public.pairing_codes where id = '00000000-0000-0000-0000-00000000c001';
insert into r (test, ok) select 'the owner can''t delete a code', exists (select 1 from public.pairing_codes where id = '00000000-0000-0000-0000-00000000c001');
do $$ begin perform public.pairing_redeem(repeat('a', 64), repeat('1', 64), 'abcd', 'Mine'); insert into r (test, ok) values ('a signed-in user can''t call pairing_redeem', false);
exception when others then insert into r (test, ok, detail) values ('a signed-in user can''t call pairing_redeem', sqlerrm like '%permission denied%', sqlerrm); end $$;

-- B signs in: A's codes aren't there.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
insert into r (test, ok, detail) select 'another user sees none of them', count(*) = 0, count(*)::text from public.pairing_codes;
insert into public.pairing_codes (id, code_hash) values ('00000000-0000-0000-0000-00000000c0b1', repeat('e', 64));
reset role;

-- The server trades them.
set local role service_role;
create temp table t1 as select public.pairing_redeem(repeat('a', 64), repeat('1', 64), 'abcd', E'  Claude Code on test-mac\n ') as v;
reset role;
insert into r (test, ok, detail) select 'a live code makes one full-access token for the code''s owner, named for the computer',
  (v->>'ok')::boolean and v->>'name' = 'Claude Code on test-mac'
  and exists (select 1 from public.api_tokens k where k.id = (v->>'token_id')::uuid and k.user_id = '00000000-0000-0000-0000-0000000000a1' and k.token_hash = repeat('1', 64) and k.token_hint = 'abcd' and k.name = 'Claude Code on test-mac' and k.scope = 'full'), v::text from t1;
insert into r (test, ok, detail) select 'the code is marked used, with the token and the name', c.used_at is not null and c.token_id = (select (v->>'token_id')::uuid from t1) and c.computer = 'Claude Code on test-mac', row_to_json(c)::text
  from public.pairing_codes c where id = '00000000-0000-0000-0000-00000000c001';
insert into r (test, ok, detail) select 'a used code is refused, and makes no second token',
  v->>'why' = 'used' and (select count(*) from public.api_tokens where user_id = '00000000-0000-0000-0000-0000000000a1') = 1, v::text
  from (select public.pairing_redeem(repeat('a', 64), repeat('2', 64), 'efgh', 'Again') as v) x;
insert into r (test, ok, detail) select 'an unknown code is refused', v->>'why' = 'unknown', v::text from (select public.pairing_redeem(repeat('f', 64), repeat('3', 64), 'ijkl', 'Nobody') as v) x;
-- Ten minutes pass for the second code (only the server could write this).
alter table public.pairing_codes disable trigger pairing_codes_fresh;
update public.pairing_codes set created_at = now() - interval '11 minutes', expires_at = now() - interval '1 minute' where id = '00000000-0000-0000-0000-00000000c002';
alter table public.pairing_codes enable trigger pairing_codes_fresh;
insert into r (test, ok, detail) select 'an expired code is refused, and stays unspent', v->>'why' = 'expired' and (select used_at is null from public.pairing_codes where id = '00000000-0000-0000-0000-00000000c002'), v::text
  from (select public.pairing_redeem(repeat('b', 64), repeat('4', 64), 'mnop', 'Late') as v) x;
-- A trade that fails (no usable token hash) leaves the code live for a proper one, which gets the date for a name.
do $$ begin perform public.pairing_redeem(repeat('c', 64), 'short', 'qrst', null); insert into r (test, ok) values ('a trade without a token hash fails', false);
exception when others then insert into r (test, ok, detail) values ('a trade without a token hash fails', sqlerrm like '%token hash%', sqlerrm); end $$;
insert into r (test, ok, detail) select 'the failed trade left the code live; with no name the token is named for the day',
  (v->>'ok')::boolean and v->>'name' = 'Paired ' || to_char(now(), 'YYYY-MM-DD'), v::text from (select public.pairing_redeem(repeat('c', 64), repeat('5', 64), 'qrst', E' \n ') as v) x;
create temp table t2 as select public.pairing_redeem(repeat('e', 64), repeat('6', 64), 'uvwx', 'B''s laptop') as v;
insert into r (test, ok, detail) select 'another user''s code makes a token for that user only',
  (v->>'ok')::boolean and (select user_id from public.api_tokens where id = (v->>'token_id')::uuid) = '00000000-0000-0000-0000-0000000000a2'
  and (select count(*) from public.api_tokens where user_id = '00000000-0000-0000-0000-0000000000a1') = 2, v::text from t2;

-- The owner sees it spent in the app, and revokes the token like any other: the code stays, spent.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
insert into r (test, ok) select 'the owner reads the spent code and the new token', (select used_at is not null from public.pairing_codes where id = '00000000-0000-0000-0000-00000000c001') and exists (select 1 from public.api_tokens where name = 'Claude Code on test-mac');
delete from public.api_tokens where token_hash = repeat('1', 64);
insert into r (test, ok, detail) select 'revoking the token leaves the code in place, still spent', c.used_at is not null and c.token_id is null and c.computer = 'Claude Code on test-mac', row_to_json(c)::text
  from public.pairing_codes c where id = '00000000-0000-0000-0000-00000000c001';
reset role;
do $$ begin delete from public.pairing_codes where id = '00000000-0000-0000-0000-00000000c001'; insert into r (test, ok) values ('even the server can''t delete a code', false);
exception when others then insert into r (test, ok, detail) values ('even the server can''t delete a code', sqlerrm like '%not deleted%', sqlerrm); end $$;
select count(*) filter (where ok) as passed, count(*) as total, string_agg(case when not ok then test || ': ' || coalesce(detail, '') end, '; ') as failed from r;
rollback;
