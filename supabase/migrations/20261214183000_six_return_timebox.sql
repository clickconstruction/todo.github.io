-- The Today and Tomorrow actions in Six. Keep the timebox and both lists in one transaction.
-- The page checks subscribed calendars. Recheck app events and other tasks at commit time.
create or replace function public.six_move_timebox(
  p_task uuid, p_day date, p_original timestamptz, p_minutes int, p_start timestamptz, p_zone text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  target_day date := (p_start at time zone p_zone)::date;
  src public.daily_reviews;
  dst public.daily_reviews;
  card public.tasks;
  finish timestamptz;
  conflict record;
begin
  if uid is null then raise exception 'Sign in to move this timebox.'; end if;
  if p_day is null or target_day is null or abs(target_day - p_day) <> 1 then
    raise exception 'Choose a time on the adjacent day.';
  end if;
  if target_day < p_day and p_start < statement_timestamp() then
    raise exception 'That start time has passed. Choose a later time today.';
  end if;
  -- Opposite moves from different devices acquire list locks in the same order.
  perform 1 from public.daily_reviews where user_id = uid and day in (p_day, target_day) order by day for update;
  select * into src from public.daily_reviews where user_id = uid and day = p_day for update;
  if src.id is null or not (src.focus ? p_task::text) then raise exception 'This card is no longer on the original list.'; end if;
  select * into card from public.tasks where user_id = uid and id = p_task for update;
  if card.id is null or card.completed_at is not null or card.dropped_at is not null
    or card.scheduled_at is null or card.scheduled_at is distinct from p_original
    or coalesce(card.scheduled_minutes, 30) is distinct from p_minutes then
    raise exception 'The card changed. Check its time and try again.';
  end if;
  finish := p_start + make_interval(mins => p_minutes);
  select * into conflict from (
    select e.starts_at as start_at, e.ends_at as end_at from public.events e
    where e.user_id = uid and e.archived_at is null and not e.all_day and e.starts_at < finish and e.ends_at > p_start
    union all
    select t.scheduled_at, t.scheduled_at + make_interval(mins => coalesce(t.scheduled_minutes, 30)) from public.tasks t
    where t.user_id = uid and t.id <> p_task and t.completed_at is null and t.dropped_at is null
      and t.scheduled_at < finish and t.scheduled_at + make_interval(mins => coalesce(t.scheduled_minutes, 30)) > p_start
  ) busy limit 1;
  if found then
    return jsonb_build_object('busy', jsonb_build_object('start', conflict.start_at, 'end', conflict.end_at));
  end if;
  insert into public.daily_reviews (user_id, day) values (uid, target_day) on conflict (user_id, day) do nothing;
  select * into strict dst from public.daily_reviews where user_id = uid and day = target_day for update;
  if not (dst.focus ? p_task::text) then
    if jsonb_array_length(dst.focus) >= 6 then
      raise exception '% already has six.', case when target_day < p_day then 'Today' else 'Tomorrow' end;
    end if;
    update public.daily_reviews set focus = focus || jsonb_build_array(p_task)
      where id = dst.id and user_id = uid returning * into strict dst;
  end if;
  update public.daily_reviews set focus = focus - p_task::text, carried = carried - p_task::text
    where id = src.id and user_id = uid returning * into strict src;
  update public.tasks set scheduled_at = p_start, planned_at = p_start
    where id = p_task and user_id = uid returning * into strict card;
  return jsonb_build_object('source', src, 'destination', dst, 'task', card);
end $$;
revoke execute on function public.six_move_timebox(uuid,date,timestamptz,int,timestamptz,text) from public, anon;
grant execute on function public.six_move_timebox(uuid,date,timestamptz,int,timestamptz,text) to authenticated;
