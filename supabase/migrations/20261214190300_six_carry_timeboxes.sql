-- Retain yesterday's reservation separately for Undo and for choices across devices.
alter table public.daily_reviews add column carry_boxes jsonb not null default '{}'::jsonb;

-- Serialize decisions on the same day, including two carried cards competing for a slot.
-- Calendar subscriptions are checked by the client. Recheck native events and tasks here.
create function public.six_carry_timebox(
  p_day date, p_task uuid, p_zone text, p_action text, p_original timestamptz,
  p_minutes int, p_start timestamptz, p_plan timestamptz, p_reason text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  review public.daily_reviews;
  card public.tasks;
  box jsonb;
  slot timestamptz := p_start;
  finish timestamptz;
  reason text;
begin
  if uid is null then raise exception 'Sign in to schedule this card.'; end if;
  if p_day is null or p_zone is null or p_action is null or p_action not in ('carry','pick','skip') then
    raise exception 'Invalid carryover request.';
  end if;
  select * into review from public.daily_reviews where user_id = uid and day = p_day for update;
  select * into card from public.tasks where user_id = uid and id = p_task for update;
  if card.id is null or review.id is null then raise exception 'The card or list is no longer available.'; end if;
  box := review.carry_boxes -> p_task::text;
  if not (review.carried ? p_task::text and review.focus ? p_task::text)
     or card.completed_at is not null or card.dropped_at is not null
     or (p_action = 'carry' and (box is not null or card.scheduled_at is null
       or card.scheduled_at is distinct from p_original or coalesce(card.scheduled_minutes,30) is distinct from p_minutes
       or (card.scheduled_at at time zone p_zone)::date >= p_day
       or card.scheduled_at + make_interval(mins => p_minutes) > statement_timestamp()))
     or (p_action <> 'carry' and (box is null or box->>'status' <> 'pending' or card.scheduled_at is not null
       or card.planned_at is distinct from (box->>'plan')::timestamptz
       or (box->>'minutes')::int is distinct from p_minutes)) then
    return jsonb_build_object('review', review, 'task', card, 'status', 'unchanged');
  end if;
  if p_action = 'carry' then
    if p_plan is null or (p_plan at time zone p_zone)::date <> p_day then raise exception 'Check the planning date.'; end if;
    box := jsonb_build_object('original', card.scheduled_at, 'minutes', p_minutes,
      'prior_minutes', card.scheduled_minutes, 'prior_plan', card.planned_at);
    if slot is null then
      reason := case when p_reason in ('busy','passed','clock','calendar') then p_reason else 'busy' end;
    elsif (slot at time zone p_zone)::time <> (card.scheduled_at at time zone p_zone)::time then
      raise exception 'Check the original start time.';
    end if;
  elsif p_action = 'skip' then
    slot := null;
  elsif slot is null then
    raise exception 'Choose a start time.';
  end if;
  if slot is not null then
    if (slot at time zone p_zone)::date <> p_day then raise exception 'Choose a start today.'; end if;
    finish := slot + make_interval(mins => p_minutes);
    if slot < statement_timestamp() then reason := 'passed';
    elsif exists (select from public.events e where e.user_id = uid and e.archived_at is null and not e.all_day
      and e.starts_at < finish and e.ends_at > slot)
      or exists (select from public.tasks t where t.user_id = uid and t.id <> p_task and t.completed_at is null
        and t.dropped_at is null and t.scheduled_at < finish
        and t.scheduled_at + make_interval(mins => coalesce(t.scheduled_minutes,30)) > slot) then
      reason := 'busy';
    end if;
    if reason is not null then
      if p_action = 'pick' then return jsonb_build_object('status', reason); end if;
      slot := null;
    end if;
  end if;
  if p_action <> 'skip' then
    update public.tasks set scheduled_at = slot, scheduled_minutes = case when slot is not null then p_minutes end,
      planned_at = coalesce(slot,p_plan) where id = p_task and user_id = uid returning * into strict card;
  end if;
  box := box || jsonb_build_object('status', case when p_action = 'skip' then 'skipped' when slot is null then 'pending' else 'booked' end,
    'reason', reason, 'assigned', slot, 'plan', card.planned_at);
  update public.daily_reviews set carry_boxes = jsonb_set(carry_boxes, array[p_task::text], box)
    where user_id = uid and day = p_day returning * into strict review;
  return jsonb_build_object('review', review, 'task', card, 'status', box->>'status');
end $$;
revoke execute on function public.six_carry_timebox(date,uuid,text,text,timestamptz,int,timestamptz,timestamptz,text) from public, anon;
grant execute on function public.six_carry_timebox(date,uuid,text,text,timestamptz,int,timestamptz,timestamptz,text) to authenticated;

-- Undo restores only timeboxes that still match the carryover. Preserve later manual edits.
create or replace function public.six_uncarry(p_day date, owner uuid default null) returns public.daily_reviews
language plpgsql set search_path = '' as $$
declare
  uid uuid := coalesce((select auth.uid()), six_uncarry.owner);
  cur public.daily_reviews;
  kept jsonb;
begin
  if uid is null then raise exception 'Not signed in.'; end if;
  select * into cur from public.daily_reviews d where d.user_id = uid and d.day = p_day for update;
  if cur.id is null then raise exception 'No list for that day.'; end if;
  update public.tasks t set scheduled_at = (b.value->>'original')::timestamptz,
    scheduled_minutes = (b.value->>'prior_minutes')::int, planned_at = (b.value->>'prior_plan')::timestamptz
  from jsonb_each(cur.carry_boxes) b
  where t.user_id = uid and t.id::text = b.key and cur.carried ? b.key and cur.focus ? b.key
    and t.completed_at is null and t.dropped_at is null
    and t.planned_at is not distinct from (b.value->>'plan')::timestamptz
    and t.scheduled_at is not distinct from (b.value->>'assigned')::timestamptz
    and (t.scheduled_at is null or t.scheduled_minutes = (b.value->>'minutes')::int);
  select coalesce(jsonb_agg(v order by o), '[]') into kept
  from (select value as v, ordinality as o from jsonb_array_elements(cur.focus) with ordinality) z where not (cur.carried @> jsonb_build_array(v));
  update public.daily_reviews d set focus = kept, carried = '[]', carry_boxes = '{}' where d.id = cur.id returning * into cur;
  return cur;
end $$;
revoke execute on function public.six_uncarry(date, uuid) from public, anon;
grant execute on function public.six_uncarry(date, uuid) to authenticated, service_role;
