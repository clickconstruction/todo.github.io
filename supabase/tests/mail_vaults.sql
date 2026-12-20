-- Mail vault (migrations 20261220065935 and the vault token scope after it): Local Mail reaches the vault with a
-- vault-scope API token and nothing else. An unknown, a malformed, a capture-only and a full-access token are refused
-- in words; the owner can make a vault token in the app and no scope that isn't on the list; a computer can hand its
-- own vault token back and no other kind; a token reaches its owner's vault and no other; a
-- write must name the revision it replaces, and one that does not is refused without changing anything; the bundle
-- before the last write is kept; only an encrypted bundle of a sane size is accepted; a delete empties the vault
-- and the revision still goes up; the owner can see their row in the app, nobody can write the table directly, and
-- nobody can ask which user a token belongs to. One rolled-back transaction.
begin;
insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-000000000000','authenticated','authenticated','vault-a@test.invalid'),
  ('00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-000000000000','authenticated','authenticated','vault-b@test.invalid');
create temp table r (n int generated always as identity, test text, ok boolean, detail text); grant all on r to authenticated, anon;
create temp table tok (who text primary key, token text); grant select on tok to authenticated, anon;
insert into tok values ('a', 'tt_' || repeat('a', 43)), ('a_capture', 'tt_' || repeat('c', 43)), ('a_full', 'tt_' || repeat('f', 43)), ('a_new', 'tt_' || repeat('n', 43)), ('b', 'tt_' || repeat('b', 43)), ('nobody', 'tt_' || repeat('z', 43));
insert into public.api_tokens (user_id, name, token_hash, token_hint, scope)
  select u, n, encode(sha256(convert_to(t.token, 'UTF8')), 'hex'), right(t.token, 4), s from (values
    ('a', '00000000-0000-0000-0000-0000000000a1'::uuid, 'Local Mail account sync on A', 'vault'),
    ('a_full', '00000000-0000-0000-0000-0000000000a1'::uuid, 'Claude Code', 'full'),
    ('a_capture', '00000000-0000-0000-0000-0000000000a1'::uuid, 'Capture', 'capture'),
    ('b', '00000000-0000-0000-0000-0000000000a2'::uuid, 'Local Mail account sync on B', 'vault')) x(who, u, n, s) join tok t using (who);

-- Local Mail calls as the public role, with a token.
set local role anon;
insert into r (test, ok, detail) select 'an unknown token is refused in words', j = '{"ok": false, "why": "token"}', j::text
  from (select public.mail_vault_get((select token from tok where who = 'nobody')) j) x;
insert into r (test, ok, detail) select 'a malformed token is refused', j = '{"ok": false, "why": "token"}', j::text from (select public.mail_vault_put('not-a-token', 0, 'ENC:v1:x', 'A') j) x;
insert into r (test, ok, detail) select 'a capture-only token can''t reach the vault', j = '{"ok": false, "why": "token"}', j::text
  from (select public.mail_vault_put((select token from tok where who = 'a_capture'), 0, 'ENC:v1:x', 'A') j) x;
insert into r (test, ok, detail) select 'a full-access token can''t reach the vault', j = '{"ok": false, "why": "token"}', j::text
  from (select public.mail_vault_put((select token from tok where who = 'a_full'), 0, 'ENC:v1:x', 'A') j) x;
insert into r (test, ok, detail) select 'before any write the vault is empty at revision 0', (j->>'ok')::boolean and (j->>'revision')::int = 0 and j->>'ciphertext' is null, j::text
  from (select public.mail_vault_get((select token from tok where who = 'a')) j) x;
insert into r (test, ok, detail) select 'a write that expects a vault where there is none is refused', j = '{"ok": false, "why": "conflict", "revision": 0}', j::text
  from (select public.mail_vault_put((select token from tok where who = 'a'), 3, 'ENC:v1:late', 'A') j) x;
insert into r (test, ok, detail) select 'the first write makes revision 1', j = '{"ok": true, "revision": 1}', j::text
  from (select public.mail_vault_put((select token from tok where who = 'a'), 0, 'ENC:v1:one', E'  Mac\tmini of A ' || repeat('x', 200)) j) x;
insert into r (test, ok, detail) select 'a second first write is refused and told the revision', j = '{"ok": false, "why": "conflict", "revision": 1}', j::text
  from (select public.mail_vault_put((select token from tok where who = 'a'), 0, 'ENC:v1:other', 'Laptop') j) x;
insert into r (test, ok, detail) select 'the refused write changed nothing', j->>'ciphertext' = 'ENC:v1:one' and (j->>'revision')::int = 1, j::text
  from (select public.mail_vault_get((select token from tok where who = 'a')) j) x;
insert into r (test, ok, detail) select 'the writer''s name is cleaned of control characters and outer spaces and cut to 80 at most', j->>'written_by' like 'Macmini of A x%' and char_length(j->>'written_by') between 70 and 80, j->>'written_by'
  from (select public.mail_vault_get((select token from tok where who = 'a')) j) x;
insert into r (test, ok, detail) select 'a write that names the revision it replaces makes the next one', j = '{"ok": true, "revision": 2}', j::text
  from (select public.mail_vault_put((select token from tok where who = 'a'), 1, 'ENC:v1:two', 'Laptop') j) x;
do $$ begin perform public.mail_vault_put((select token from tok where who = 'a'), 2, 'plain text', 'A'); insert into r (test, ok) values ('only an encrypted bundle is accepted', false);
exception when others then insert into r (test, ok, detail) values ('only an encrypted bundle is accepted', sqlerrm like '%check constraint%', sqlerrm); end $$;
do $$ begin perform public.mail_vault_put((select token from tok where who = 'a'), 2, 'ENC:v1:' || repeat('x', 262144), 'A'); insert into r (test, ok) values ('a bundle over 256 KB is refused', false);
exception when others then insert into r (test, ok, detail) values ('a bundle over 256 KB is refused', sqlerrm like '%check constraint%', sqlerrm); end $$;
insert into r (test, ok, detail) select 'another person''s token reaches their own empty vault, not this one', (j->>'revision')::int = 0 and j->>'ciphertext' is null, j::text
  from (select public.mail_vault_get((select token from tok where who = 'b')) j) x;
insert into r (test, ok, detail) select 'the public role reads nothing from the table', count(*) = 0, count(*)::text from public.mail_vaults;
do $$ begin perform public.mail_vault_owner((select token from tok where who = 'a')); insert into r (test, ok) values ('nobody can ask whose token it is', false);
exception when others then insert into r (test, ok, detail) values ('nobody can ask whose token it is', sqlerrm like '%permission denied%', sqlerrm); end $$;
reset role;

insert into r (test, ok, detail) select 'the bundle before the last write is kept', previous_ciphertext = 'ENC:v1:one' and previous_revision = 1 and ciphertext = 'ENC:v1:two', revision::text
  from public.mail_vaults where user_id = '00000000-0000-0000-0000-0000000000a1';
insert into r (test, ok, detail) select 'using a token marks it used; the others stay as they were', count(*) filter (where last_used_at is not null) = 2 and bool_and(last_used_at is null) filter (where scope = 'capture'), string_agg(name || ':' || coalesce(last_used_at::text, '-'), ', ')
  from public.api_tokens where user_id in ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2');

-- A signs in to the app: the row is theirs to see, and not to write.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
insert into r (test, ok, detail) select 'the owner sees their vault in the app', count(*) = 1, count(*)::text from public.mail_vaults;
do $$ begin insert into public.api_tokens (user_id, name, token_hash, token_hint, scope) select '00000000-0000-0000-0000-0000000000a1', 'Local Mail account sync on C', encode(sha256(convert_to(token, 'UTF8')), 'hex'), right(token, 4), 'vault' from tok where who = 'a_new';
  insert into r (test, ok) values ('the owner can make a vault token, as Local Mail does when they sign in there', true);
exception when others then insert into r (test, ok, detail) values ('the owner can make a vault token, as Local Mail does when they sign in there', false, sqlerrm); end $$;
do $$ begin insert into public.api_tokens (user_id, name, token_hash, token_hint, scope) values ('00000000-0000-0000-0000-0000000000a1', 'Made up', repeat('0', 64), '0000', 'everything'); insert into r (test, ok) values ('a scope that isn''t on the list is refused', false);
exception when others then insert into r (test, ok, detail) values ('a scope that isn''t on the list is refused', sqlerrm like '%check constraint%', sqlerrm); end $$;
update public.mail_vaults set ciphertext = 'ENC:v1:forged', revision = 99;
delete from public.mail_vaults;
insert into r (test, ok, detail) select 'the owner can''t change or delete the row directly', count(*) = 1 and max(ciphertext) = 'ENC:v1:two' and max(revision) = 2, max(ciphertext) from public.mail_vaults;
do $$ begin insert into public.mail_vaults (user_id, ciphertext, written_by) values ('00000000-0000-0000-0000-0000000000a1', 'ENC:v1:x', 'forged'); insert into r (test, ok) values ('the owner can''t insert a row directly', false);
exception when others then insert into r (test, ok, detail) values ('the owner can''t insert a row directly', sqlerrm like '%row-level security%', sqlerrm); end $$;
-- B signs in: A's vault isn't there.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
insert into r (test, ok, detail) select 'another user sees no vault', count(*) = 0, count(*)::text from public.mail_vaults;
reset role;

-- A deletes the vault from Local Mail, then writes again.
set local role anon;
insert into r (test, ok, detail) select 'a delete empties the vault and the revision still goes up', j = '{"ok": true, "deleted": true, "revision": 3}', j::text
  from (select public.mail_vault_delete((select token from tok where who = 'a')) j) x;
insert into r (test, ok, detail) select 'a second delete finds nothing to delete', j = '{"ok": true, "deleted": false, "revision": 3}', j::text
  from (select public.mail_vault_delete((select token from tok where who = 'a')) j) x;
insert into r (test, ok, detail) select 'after a delete the vault is empty at the new revision', (j->>'revision')::int = 3 and j->>'ciphertext' is null, j::text
  from (select public.mail_vault_get((select token from tok where who = 'a')) j) x;
insert into r (test, ok, detail) select 'a write that expects the revision from before the delete is refused', j = '{"ok": false, "why": "conflict", "revision": 3}', j::text
  from (select public.mail_vault_put((select token from tok where who = 'a'), 2, 'ENC:v1:stale', 'Laptop') j) x;
insert into r (test, ok, detail) select 'the next write carries on from there', j = '{"ok": true, "revision": 4}', j::text
  from (select public.mail_vault_put((select token from tok where who = 'a'), 3, 'ENC:v1:four', 'Laptop') j) x;
reset role;
insert into r (test, ok, detail) select 'nothing of the deleted bundles is kept', previous_ciphertext is null and previous_revision is null and ciphertext = 'ENC:v1:four', coalesce(previous_ciphertext, '-')
  from public.mail_vaults where user_id = '00000000-0000-0000-0000-0000000000a1';

-- The new computer's token works; then computer A signs out of account sync and hands its token back.
set local role anon;
insert into r (test, ok, detail) select 'a vault token made in a signed-in session reaches the vault', (j->>'ok')::boolean and j->>'ciphertext' = 'ENC:v1:four', j::text
  from (select public.mail_vault_get((select token from tok where who = 'a_new')) j) x;
insert into r (test, ok, detail) select 'a full-access token can''t be handed back this way', j = '{"ok": false, "why": "token"}', j::text
  from (select public.mail_vault_sign_out((select token from tok where who = 'a_full')) j) x;
insert into r (test, ok, detail) select 'a computer hands its own vault token back', j = '{"ok": true}', j::text
  from (select public.mail_vault_sign_out((select token from tok where who = 'a')) j) x;
insert into r (test, ok, detail) select 'a token that was handed back no longer reaches the vault', j = '{"ok": false, "why": "token"}', j::text
  from (select public.mail_vault_get((select token from tok where who = 'a')) j) x;
insert into r (test, ok, detail) select 'handing it back twice is refused in words', j = '{"ok": false, "why": "token"}', j::text
  from (select public.mail_vault_sign_out((select token from tok where who = 'a')) j) x;
reset role;
insert into r (test, ok, detail) select 'only that one token is gone, and the vault stays', count(*) = 4 and (select ciphertext from public.mail_vaults where user_id = '00000000-0000-0000-0000-0000000000a1') = 'ENC:v1:four', string_agg(name, ', ' order by name)
  from public.api_tokens where user_id in ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2');

select count(*) filter (where ok) as passed, count(*) as total, string_agg(case when not ok then test || ': ' || coalesce(detail, '') end, '; ') as failed from r;
rollback;
