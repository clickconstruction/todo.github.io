-- Independent of field_preferences so changing the display never changes priorities.
alter table public.user_settings add column field_label_display text not null default 'words'
  check (field_label_display in ('words','circles'));
