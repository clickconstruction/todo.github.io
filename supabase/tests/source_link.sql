-- Source links (migration 20261120000001). One rolled-back transaction; every row should be ok = true.
begin;
insert into auth.users (id, instance_id, aud, role, email) values ('00000000-0000-0000-0000-0000000000fe','00000000-0000-0000-0000-000000000000','authenticated','authenticated','sl@test.invalid');
create temp table r (n int generated always as identity, test text, ok boolean, detail text); grant all on r to authenticated;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000fe","role":"authenticated"}', true);
insert into public.tasks (id, title, in_inbox, source_link) values ('00000000-0000-0000-0000-00000000e701', 'Reply to the supplier', true, 'localmail://entry/12');
insert into r (test, ok, detail) select 'a Local Mail link is kept', source_link = 'localmail://entry/12', coalesce(source_link, '∅') from public.tasks where id = '00000000-0000-0000-0000-00000000e701';
-- Anything that is not an allowed app's link is refused: a script, a web page, another app, a link with a query or a space.
do $$
declare bad text;
begin
  foreach bad in array array['javascript:alert(1)', 'https://example.com/entry/12', 'shortcuts://run-shortcut', 'localmail:entry/12', 'localmail://', 'LOCALMAIL://entry/12',
                             ' localmail://entry/12', 'localmail://entry/1 2', 'localmail://entry/12?x=<script>', 'localmail://entry/12#"onclick', E'localmail://entry/12\njavascript:alert(1)', '',
                             'localmail://' || repeat('9', 201)] loop
    begin
      update public.tasks set source_link = bad where id = '00000000-0000-0000-0000-00000000e701';
      insert into r (test, ok, detail) values ('refused: ' || left(bad, 40), false, 'it was saved');
    exception when check_violation then
      insert into r (test, ok, detail) values ('refused: ' || left(bad, 40), true, '');
    end;
  end loop;
end $$;
insert into r (test, ok, detail) select 'a refused link leaves the card''s own link alone', source_link = 'localmail://entry/12', coalesce(source_link, '∅') from public.tasks where id = '00000000-0000-0000-0000-00000000e701';
reset role;
insert into r (test, ok, detail) select 'the MCP snapshot carries it',
  coalesce((select (x.s->'tasks'->'rows'->0->>(c.ord - 1)::int) = 'localmail://entry/12' from jsonb_array_elements_text(x.s->'tasks'->'cols') with ordinality as c(col, ord) where c.col = 'source_link'), false),
  (x.s->'tasks'->'cols')::text
  from (select public.mcp_snapshot('00000000-0000-0000-0000-0000000000fe') as s) x;
set local role authenticated;
update public.tasks set source_link = null where id = '00000000-0000-0000-0000-00000000e701';
insert into r (test, ok, detail) select 'null takes it off', source_link is null, coalesce(source_link, '∅') from public.tasks where id = '00000000-0000-0000-0000-00000000e701';
reset role;
select count(*) filter (where ok) as passed, count(*) as total, string_agg(case when not ok then test || ': ' || coalesce(detail, '') end, '; ') as failed from r;
rollback;
