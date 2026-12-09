-- Pairing codes: a prompt copied "for a computer that isn't connected yet" carries a code that the computer's
-- Claude trades, once, for its own agent token (the Worker's POST /pair). So a token never rides in a prompt:
-- the code is useless ten minutes after it was made and the moment it has been used.
--   * Made in the app by the signed-in user. Only the SHA-256 hash of the code is stored (as with api_tokens).
--   * The database sets the lifetime, not the client: a trigger stamps created_at and expires_at on insert
--     and clears everything a redemption writes.
--   * A used or expired code is spent, never deleted. Owners can read and make codes; nobody but the
--     server can change one.
--   * pairing_redeem (server only) checks the code, makes the token row and marks the code used in one
--     transaction, with the row locked, so a code can never be traded twice.
create table public.pairing_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '10 minutes',
  used_at timestamptz,
  token_id uuid references public.api_tokens(id) on delete set null, -- the token it made (null again once revoked)
  computer text                                                      -- the name that token was given
);
create index on public.pairing_codes (user_id, created_at desc);

alter table public.pairing_codes enable row level security;
create policy "owner select" on public.pairing_codes for select to authenticated using ((select auth.uid()) = user_id);
create policy "owner insert" on public.pairing_codes for insert to authenticated with check ((select auth.uid()) = user_id);
-- No update and no delete policy: a code changes only when the server redeems it.

create or replace function public.pairing_codes_fresh() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.created_at := now();
  new.expires_at := now() + interval '10 minutes';
  new.used_at := null;
  new.token_id := null;
  new.computer := null;
  return new;
end $$;
create trigger pairing_codes_fresh before insert on public.pairing_codes
  for each row execute function public.pairing_codes_fresh();

create trigger pairing_codes_no_delete before delete on public.pairing_codes
  for each row execute function public.forbid_delete();

-- pairing_redeem(code hash, token hash, token hint, name): trade a live code for a token row, once.
-- Returns {ok: true, token_id, name} or {ok: false, why: 'unknown' | 'used' | 'expired'}. The caller (the
-- Worker) mints the token and sends only its hash, as the app does when it creates one.
create or replace function public.pairing_redeem(p_code_hash text, p_token_hash text, p_token_hint text, p_name text default null) returns jsonb
language plpgsql set search_path = '' as $$
declare
  c public.pairing_codes;
  tid uuid;
  nm text;
begin
  select * into c from public.pairing_codes x where x.code_hash = p_code_hash for update;
  if c.id is null then return jsonb_build_object('ok', false, 'why', 'unknown'); end if;
  if c.used_at is not null then return jsonb_build_object('ok', false, 'why', 'used'); end if;
  if c.expires_at <= now() then return jsonb_build_object('ok', false, 'why', 'expired'); end if;
  if coalesce(p_token_hash, '') !~ '^[0-9a-f]{64}$' or coalesce(p_token_hint, '') !~ '^[A-Za-z0-9_-]{4}$' then
    raise exception 'A token hash and a four-character hint are required.';
  end if;
  nm := nullif(btrim(left(regexp_replace(coalesce(p_name, ''), '[[:cntrl:]]', '', 'g'), 80)), '');
  if nm is null then nm := 'Paired ' || to_char(now(), 'YYYY-MM-DD'); end if;
  insert into public.api_tokens (user_id, name, token_hash, token_hint) values (c.user_id, nm, p_token_hash, p_token_hint) returning id into tid;
  update public.pairing_codes x set used_at = now(), token_id = tid, computer = nm where x.id = c.id;
  return jsonb_build_object('ok', true, 'token_id', tid, 'name', nm);
end $$;
revoke execute on function public.pairing_redeem(text, text, text, text) from public, anon, authenticated;
grant execute on function public.pairing_redeem(text, text, text, text) to service_role;
