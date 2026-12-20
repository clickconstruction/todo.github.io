-- Mail vault: account sync for Local Mail, the sister app. One person's mail accounts and saved
-- sign-ins follow them from computer to computer as one bundle, kept here between computers.
--
-- The bundle is encrypted on the person's computer with a key that never comes here, so this
-- database stores something it cannot read. That is how this stays inside the rule of
-- 20261214221331 (never a provider credential): what is held is not a credential anyone here,
-- or anyone who took a copy of this table, could use.
--
-- Local Mail has no signed-in session, only its API token, so it reaches the vault through three
-- functions that take the token: mail_vault_get, mail_vault_put and mail_vault_delete. Each one
-- finds the token's owner first and touches that owner's row and no other. Only a token with full
-- scope works. A write names the revision it replaces; if another computer wrote first it is
-- refused with the current revision and nothing changes. Revisions only go up, also across a
-- delete, so a computer can tell an old bundle put back from the newest one. The bundle before
-- the last write is kept for one step, in case a computer writes a bad one.
create table public.mail_vaults (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null default 1 check (revision > 0),
  ciphertext text check (ciphertext is null or (ciphertext like 'ENC:v1:%' and octet_length(ciphertext) <= 262144)),
  previous_ciphertext text,
  previous_revision bigint,
  written_by text not null check (char_length(written_by) between 1 and 80),
  updated_at timestamptz not null default now()
);

-- The owner may see that their vault exists and who wrote it last. Nobody writes the table
-- directly: there is no insert, update or delete policy, so those go through the functions.
alter table public.mail_vaults enable row level security;
create policy "owner select" on public.mail_vaults for select to authenticated using ((select auth.uid()) = user_id);

-- The owner of a full-scope API token, or null. Marks the token as used, as the MCP server does.
create or replace function public.mail_vault_owner(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  k public.api_tokens;
begin
  if coalesce(p_token, '') !~ '^tt_[A-Za-z0-9_-]{20,}$' then return null; end if;
  select * into k from public.api_tokens t
    where t.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex') and t.scope = 'full';
  if k.id is null then return null; end if;
  update public.api_tokens t set last_used_at = now() where t.id = k.id;
  return k.user_id;
end $$;
revoke execute on function public.mail_vault_owner(text) from public, anon, authenticated;

-- Returns {ok: true, revision, ciphertext, written_by, updated_at} (revision 0 and no ciphertext
-- when nothing was ever written; no ciphertext after a delete) or {ok: false, why: 'token'}.
create or replace function public.mail_vault_get(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.mail_vault_owner(p_token);
  v public.mail_vaults;
begin
  if uid is null then return jsonb_build_object('ok', false, 'why', 'token'); end if;
  select * into v from public.mail_vaults m where m.user_id = uid;
  return jsonb_build_object('ok', true, 'revision', coalesce(v.revision, 0), 'ciphertext', v.ciphertext,
    'written_by', v.written_by, 'updated_at', v.updated_at);
end $$;

-- Writes the bundle over revision p_expected_revision (0 for the first write). Returns
-- {ok: true, revision} or {ok: false, why: 'token' | 'conflict', revision}.
create or replace function public.mail_vault_put(p_token text, p_expected_revision bigint, p_ciphertext text, p_written_by text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.mail_vault_owner(p_token);
  v public.mail_vaults;
  who text;
begin
  if uid is null then return jsonb_build_object('ok', false, 'why', 'token'); end if;
  if p_ciphertext is null then raise exception 'A bundle is required.'; end if;
  who := nullif(btrim(left(regexp_replace(coalesce(p_written_by, ''), '[[:cntrl:]]', '', 'g'), 80)), '');
  if who is null then who := 'Local Mail'; end if;
  select * into v from public.mail_vaults m where m.user_id = uid for update;
  if v.user_id is null then
    if coalesce(p_expected_revision, 0) <> 0 then
      return jsonb_build_object('ok', false, 'why', 'conflict', 'revision', 0);
    end if;
    begin
      insert into public.mail_vaults (user_id, revision, ciphertext, written_by) values (uid, 1, p_ciphertext, who);
    exception when unique_violation then
      -- Another computer wrote the first bundle at the same moment.
      return jsonb_build_object('ok', false, 'why', 'conflict', 'revision', 1);
    end;
    return jsonb_build_object('ok', true, 'revision', 1);
  end if;
  if v.revision is distinct from p_expected_revision then
    return jsonb_build_object('ok', false, 'why', 'conflict', 'revision', v.revision);
  end if;
  -- After a delete there is no bundle to keep, so no earlier revision is named either.
  update public.mail_vaults m set revision = v.revision + 1, ciphertext = p_ciphertext,
    previous_ciphertext = v.ciphertext,
    previous_revision = case when v.ciphertext is null then null else v.revision end, written_by = who, updated_at = now()
    where m.user_id = uid;
  return jsonb_build_object('ok', true, 'revision', v.revision + 1);
end $$;

-- Empties the vault: both bundles go, the revision goes up by one and the row stays, so that
-- revisions never start again. Returns {ok: true, deleted, revision} or {ok: false, why: 'token'}.
create or replace function public.mail_vault_delete(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.mail_vault_owner(p_token);
  v public.mail_vaults;
begin
  if uid is null then return jsonb_build_object('ok', false, 'why', 'token'); end if;
  select * into v from public.mail_vaults m where m.user_id = uid for update;
  if v.user_id is null or v.ciphertext is null then
    return jsonb_build_object('ok', true, 'deleted', false, 'revision', coalesce(v.revision, 0));
  end if;
  update public.mail_vaults m set revision = v.revision + 1, ciphertext = null, previous_ciphertext = null,
    previous_revision = null, updated_at = now() where m.user_id = uid;
  return jsonb_build_object('ok', true, 'deleted', true, 'revision', v.revision + 1);
end $$;

-- Local Mail calls these with the public key and its token, so they are open to every role; the
-- token is what is checked.
revoke execute on function public.mail_vault_get(text) from public;
revoke execute on function public.mail_vault_put(text, bigint, text, text) from public;
revoke execute on function public.mail_vault_delete(text) from public;
grant execute on function public.mail_vault_get(text) to anon, authenticated, service_role;
grant execute on function public.mail_vault_put(text, bigint, text, text) to anon, authenticated, service_role;
grant execute on function public.mail_vault_delete(text) to anon, authenticated, service_role;
