-- Account preferences are protected by the existing user_settings policies.
begin;
insert into auth.users (id, instance_id, aud, role, email) values
 ('00000000-0000-0000-0000-000000000196','00000000-0000-0000-0000-000000000000','authenticated','authenticated','labels-196@test.invalid');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000196","role":"authenticated"}',true);
do $$
declare s public.user_settings;
begin
  insert into public.user_settings(field_preferences) values ('{"gain":"essential"}') returning * into s;
  if s.field_label_display is distinct from 'words' then raise exception 'Expected Words by default'; end if;
  update public.user_settings set field_label_display='circles' where user_id=auth.uid() returning * into s;
  if s.field_label_display is distinct from 'circles' or s.field_preferences <> '{"gain":"essential"}' then
    raise exception 'Changing the display should preserve priority';
  end if;
  begin
    update public.user_settings set field_label_display='unsupported' where user_id=auth.uid();
    raise exception 'Unsupported display accepted';
  exception when check_violation then null; end;
  update public.user_settings set field_label_display='words' where user_id=auth.uid() returning * into s;
  if s.field_label_display is distinct from 'words' then raise exception 'Expected Words on reset'; end if;
end $$;
reset role;
select 'Field label checks passed' as result;
rollback;
