-- Mail vault tokens: a token of its own kind for Local Mail's account sync.
--
-- Until now the vault functions took a full-scope token, the kind an agent uses to read and
-- change every task. Signing in for account sync therefore handed Local Mail the whole library,
-- and any full token a person had given to another tool could overwrite or empty their vault.
--
-- api_tokens gets scope 'vault': it reaches mail_vault_get / mail_vault_put / mail_vault_delete
-- and nothing else. The MCP server, capture and the calendar feed each name the scopes they
-- take, and 'vault' is not among them. The vault functions now take only this scope, so a full
-- token no longer reaches the vault. Local Mail makes the token itself when a person signs in to
-- account sync there; nothing in the app makes one.
--
-- mail_vault_sign_out lets a computer hand its own token back when the person signs out of
-- account sync there, so no dead token is left in Settings. It deletes the token it is called
-- with and no other.

alter table public.api_tokens drop constraint api_tokens_scope_check;
alter table public.api_tokens add constraint api_tokens_scope_check check (scope in ('full', 'geo', 'capture', 'feed', 'vault'));

-- The owner of a vault-scope API token, or null. Marks the token as used, as the MCP server does.
create or replace function public.mail_vault_owner(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  k public.api_tokens;
begin
  if coalesce(p_token, '') !~ '^tt_[A-Za-z0-9_-]{20,}$' then return null; end if;
  select * into k from public.api_tokens t
    where t.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex') and t.scope = 'vault';
  if k.id is null then return null; end if;
  update public.api_tokens t set last_used_at = now() where t.id = k.id;
  return k.user_id;
end $$;
revoke execute on function public.mail_vault_owner(text) from public, anon, authenticated;

-- Revokes the vault token it is called with. The vault itself stays. Returns {ok: true} or
-- {ok: false, why: 'token'}.
create or replace function public.mail_vault_sign_out(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  gone int;
begin
  if coalesce(p_token, '') !~ '^tt_[A-Za-z0-9_-]{20,}$' then return jsonb_build_object('ok', false, 'why', 'token'); end if;
  delete from public.api_tokens t
    where t.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex') and t.scope = 'vault';
  get diagnostics gone = row_count;
  if gone = 0 then return jsonb_build_object('ok', false, 'why', 'token'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- Open to every role like the other three: the token is what is checked.
revoke execute on function public.mail_vault_sign_out(text) from public;
grant execute on function public.mail_vault_sign_out(text) to anon, authenticated, service_role;
