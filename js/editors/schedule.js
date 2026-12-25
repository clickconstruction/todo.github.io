// Schedule it: pick a day and a time (free slots come from your calendars and other scheduled
// actions), and it's a time block: in Forecast's day view, your calendar feed, and one tap to add to
// Google or Apple Calendar (your calendar opens pre-filled; nothing is sent for you).
import { db, app, sb, run, syncRow, esc, byId, openSheet, $, toast } from '../state.js';
import { startOfToday, addDays } from '../dates.js';
import { calendarEvents, liveCalendars, waitForCalendars, calendarErrors } from '../calendars.js';
import { freeSlots, busyBlocks, eventOf, icsCalendar, googleCalendarUrl } from '../schedule.js';
import { ownEvents } from '../events.js';
import { dayKey } from '../gtd.js';

const DAY_FROM = 7; const DAY_TO = 19; // slots are offered between 7am and 7pm
const fmtT = (iso) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const fmtMin = (m) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60}` : ''}` : `${m} min`);

function busyFor(key, id, through = key) {
  const events = [...(liveCalendars().some(c => c.enabled) ? calendarEvents(key, through) : []), ...ownEvents(key, through)];
  return busyBlocks(events, db.tasks, id);
}

export function slotsFor(key, t, need) {
  const day = new Date(`${key}T00:00:00`);
  const from = new Date(day); from.setHours(DAY_FROM, 0, 0, 0);
  const to = new Date(day); to.setHours(DAY_TO, 0, 0, 0);
  return freeSlots(busyFor(key, t.id), from.getTime(), to.getTime(), need).slice(0, 6);
}

// Keep the local clock time across date and daylight-saving changes. A skipped hour needs a choice.
const clockValue = date => [date.getHours(), date.getMinutes()].map(n => String(n).padStart(2, '0')).join(':');
export function timeboxWindow(id, original, minutes, key, conflicts = []) {
  const old = new Date(original);
  const wanted = new Date(`${key}T${clockValue(old)}:00`);
  wanted.setSeconds(old.getSeconds(), old.getMilliseconds());
  const exists = dayKey(wanted) === key && clockValue(wanted) === clockValue(old);
  const length = minutes * 60000;
  const finishDay = dayKey(new Date(new Date(`${key}T23:59:59`).getTime() + length));
  const busy = () => [...busyFor(key, id, finishDay), ...conflicts];
  const clear = (start, blocks) => !blocks.some(b => Date.parse(b.start) < start.getTime() + length && Date.parse(b.end) > start.getTime());
  return { wanted, exists, length, busy, clear };
}

export async function calendarsReady() {
  let timer;
  try {
    return await Promise.race([waitForCalendars().then(() => !calendarErrors().length),
      new Promise(resolve => { timer = setTimeout(() => resolve(false), 6000); })]);
  } finally { clearTimeout(timer); }
}

export function timeboxChoices(key, minutes, span, allowOriginal = true) {
  const { wanted, exists, length, busy, clear } = span;
  const today = key === dayKey(startOfToday());
  const from = new Date(`${key}T00:00:00`), to = new Date(from);
  from.setHours(DAY_FROM); to.setHours(DAY_TO);
  const blocks = busy();
  const starts = new Map();
  function collect(until) {
    for (const gap of freeSlots(blocks, +from, +until, minutes)) {
      for (let at = Date.parse(gap.start); at + length <= Date.parse(gap.end); at += 15 * 60000) {
        const date = new Date(at);
        starts.set(clockValue(date), date);
      }
    }
  }
  collect(to);
  // A late return to Today can still fit this evening after normal working hours.
  if (today && !starts.size) collect(addDays(startOfToday(), 1));
  if (exists && +wanted >= Date.now() && clear(wanted, blocks) && allowOriginal) starts.set(clockValue(wanted), wanted);
  // Leave room for the nearest option on each side of a conflict, then fill by distance.
  const nearest = [...starts.values()].sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted));
  const before = nearest.find(d => d < wanted), after = nearest.find(d => d >= wanted);
  return [...new Set([before, after, ...nearest].filter(Boolean))].slice(0, 4).sort((a, b) => a - b);
}

export async function timeboxMoveStart(id, original, minutes, key, conflicts, hash) {
  const today = key === dayKey(startOfToday());
  const target = today ? 'today' : 'tomorrow';
  const source = today ? 'tomorrow' : 'today';
  const old = new Date(original);
  const span = timeboxWindow(id, original, minutes, key, conflicts);
  const { wanted, exists, length, busy, clear } = span;
  const verified = await calendarsReady();
  if (location.hash !== hash || document.querySelector('dialog[open]')) return null;
  if (exists && +wanted >= Date.now() && verified && !conflicts.length && clear(wanted, busy())) return wanted;

  const range = start => `${fmtT(start)} – ${fmtT(start.getTime() + length)}`;
  const sheet = openSheet(`<form class="gtd-sheet sched-form" aria-label="Choose a time ${target}" data-move-box>
    <h2>Move to ${target}</h2><p class="gtd-item">${esc(byId(db.tasks, id)?.title || '')}</p>
    <p class="hint" data-reason></p>
    <div class="field"><span class="field-label">${fmtMin(minutes)} ${target}</span><div class="sched-slots" data-slots></div></div>
    <label>Or choose a start time<input type="time" name="time" required step="60"></label>
    <span class="hint" role="status" data-status></span>
    <div class="actions"><button type="button" class="btn" data-cancel>Cancel</button>
      <button type="submit" class="btn primary" data-go disabled>Move to ${target}</button></div>
  </form>`);
  const form = $('form', sheet), input = form.elements.time;
  const submit = $('[data-go]', form), status = $('[data-status]', form);
  const reason = !exists ? `${fmtT(old)} doesn’t exist ${target} because the clocks change.`
    : +wanted < Date.now() ? `${fmtT(wanted)} has already passed. Choose a later time today.`
    : conflicts.length ? 'That time was just taken. Choose another start.'
    : !clear(wanted, busy()) ? `${range(wanted)} is busy ${target}. Choose another start.` : '';
  $('[data-reason]', form).textContent = [reason, verified ? '' : `Some calendars couldn’t be checked. Confirm a time or cancel to keep ${source}’s plan.`].filter(Boolean).join(' ');
  // Offer actual timeboxes nearest the original start, not the whole free interval.
  function options() {
    const list = timeboxChoices(key, minutes, span, !conflicts.length);
    $('[data-slots]', form).innerHTML = list.map(d => `<button class="sched-slot" type="button" data-slot="${clockValue(d)}" aria-pressed="false">${range(d)}</button>`).join('')
      || (today ? '<span class="hint">No suggested times left today. Enter a time or cancel to keep tomorrow’s plan.</span>'
        : '<span class="hint">No room between 7 am and 7 pm. Try another time or cancel to keep today’s plan.</span>');
  }
  function selected() {
    const start = new Date(`${key}T${input.value}:00`);
    const past = +start < Date.now();
    const valid = input.value && !past && clockValue(start) === input.value && dayKey(start) === key && clear(start, busy());
    submit.disabled = !valid;
    status.textContent = !input.value ? '' : valid ? `${today ? 'Today' : 'Tomorrow'} · ${range(start)}`
      : past ? 'That start has passed. Choose a later time.' : 'That time isn’t available. Choose another start.';
    for (const button of form.querySelectorAll('[data-slot]')) {
      const chosen = !!valid && button.dataset.slot === input.value;
      button.classList.toggle('on', chosen);
      button.setAttribute('aria-pressed', String(chosen));
    }
    return valid ? start : null;
  }
  options();
  form.onclick = e => {
    const button = e.target.closest('[data-slot]');
    if (button) { input.value = button.dataset.slot; selected(); }
  };
  input.oninput = selected;
  return new Promise(resolve => {
    // Settled here, not in the close event: browsers send that with the next frame, which a hidden tab
    // never draws, and Six takes no other move until this one is settled. The close event still covers
    // Escape; one left over from an earlier sheet can come while this one is open, and is not ours.
    let settled = false;
    const done = answer => {
      if (settled) return;
      settled = true;
      window.removeEventListener('hashchange', cancel);
      sheet.removeEventListener('close', closed);
      if (sheet.open) sheet.close();
      resolve(answer);
    };
    const cancel = () => done(null);
    const closed = () => { if (!sheet.open) done(null); };
    window.addEventListener('hashchange', cancel);
    $('[data-cancel]', form).onclick = cancel;
    sheet.addEventListener('close', closed);
    form.onsubmit = async e => {
      e.preventDefault();
      if (submit.disabled) return;
      submit.disabled = true;
      const checked = await calendarsReady();
      if (!sheet.open || !form.isConnected) return;
      const start = selected();
      if (!start) { options(); selected(); return; }
      if (verified && !checked) {
        status.textContent = 'Couldn’t recheck your calendars. Cancel and try again.';
        return;
      }
      done(start);
    };
    sheet.showModal();
  });
}

export function openSchedule(t, { onDone = () => {}, timeboxDay = null, initialMinutes = null } = {}) {
  const need = t.scheduled_minutes || initialMinutes || t.estimate_minutes || 30;
  const today = startOfToday();
  const cur = t.scheduled_at ? new Date(t.scheduled_at) : null;
  let key = cur ? dayKey(cur) : timeboxDay || dayKey(today);
  let at = cur ? `${String(cur.getHours()).padStart(2, '0')}:${String(cur.getMinutes()).padStart(2, '0')}` : '';
  const sheet = openSheet(`<form method="dialog" class="gtd-sheet sched-form"><h2>${timeboxDay ? 'Timebox' : 'Schedule it'}</h2><p class="gtd-item">${esc(t.title)}</p>
    <div class="chip-row" data-days></div>
    <div class="grid2"><label>Day<input type="date" name="day" value="${key}" min="${dayKey(today)}"></label>
      <label>How long<select name="minutes">${[15, 30, 45, 60, 90, 120, 180, 240].concat(need).filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b).map((m) => `<option value="${m}" ${m === need ? 'selected' : ''}>${fmtMin(m)}</option>`).join('')}</select></label></div>
    <div class="field"><span class="field-label" data-slots-title></span><div class="sched-slots" data-slots></div></div>
    <label>Or a time<input type="time" name="time" value="${at}" step="300"></label>
    <div class="actions">${t.scheduled_at ? '<button type="button" class="btn danger" data-unschedule>Unschedule</button>' : ''}<div class="right"><button type="button" class="btn" data-cancel>Cancel</button><button type="submit" class="btn primary" data-go>Schedule</button></div></div></form>`);
  const form = $('form', sheet);
  const draw = () => {
    key = form.elements.day.value || key;
    const mins = Number(form.elements.minutes.value);
    const days = [0, 1, 2, 3, 4].map((i) => addDays(today, i));
    $('[data-days]', form).innerHTML = days.map((d, i) => `<button type="button" class="chip-btn ${dayKey(d) === key ? 'on' : ''}" data-day="${dayKey(d)}">${i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : d.toLocaleDateString(undefined, { weekday: 'short' })}</button>`).join('');
    const slots = slotsFor(key, t, mins);
    const hasCal = liveCalendars().some((c) => c.enabled);
    $('[data-slots-title]', form).textContent = slots.length ? `Free ${key === dayKey(today) ? 'today' : 'that day'}${hasCal ? ' (from your calendars)' : ''}` : 'No free slot that long between 7am and 7pm';
    $('[data-slots]', form).innerHTML = slots.map((s) => { const v = `${String(new Date(s.start).getHours()).padStart(2, '0')}:${String(new Date(s.start).getMinutes()).padStart(2, '0')}`; return `<button type="button" class="sched-slot ${form.elements.time.value === v ? 'on' : ''}" data-slot="${v}"><span>${fmtT(s.start)} – ${fmtT(s.end)}</span><span class="hint">${fmtMin(s.minutes)}</span></button>`; }).join('');
    const v = form.elements.time.value;
    if (timeboxDay && v) {
      const start = new Date(`${key}T${v}:00`);
      const end = new Date(start.getTime() + mins * 60000);
      $('[data-go]', form).textContent = `Save ${fmtT(start)} – ${fmtT(end)}`;
      return;
    }
    $('[data-go]', form).textContent = v ? `Schedule ${fmtT(new Date(`${key}T${v}:00`).toISOString())}` : 'Schedule';
  };
  form.addEventListener('click', (e) => {
    const d = e.target.closest('[data-day]'); if (d) { form.elements.day.value = d.dataset.day; draw(); return; }
    const s = e.target.closest('[data-slot]'); if (s) { form.elements.time.value = s.dataset.slot; draw(); }
  });
  form.addEventListener('input', draw);
  form.addEventListener('change', draw);
  $('[data-cancel]', form).onclick = () => sheet.close();
  const un = $('[data-unschedule]', form);
  if (un) un.onclick = async () => { sheet.close(); await patch(t, { scheduled_at: null, scheduled_minutes: null }); toast('Unscheduled'); onDone(); };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const v = form.elements.time.value;
    if (!v) { form.elements.time.focus(); $('[data-slots-title]', form).textContent = 'Pick a free slot or a time'; return; }
    const start = new Date(`${form.elements.day.value}T${v}:00`);
    if (timeboxDay) {
      const end = new Date(start.getTime() + Number(form.elements.minutes.value) * 60000);
      const overlap = busyFor(key, t.id, dayKey(end)).some(b => Date.parse(b.start) < end.getTime() && Date.parse(b.end) > start.getTime());
      if (overlap || start.getTime() < Date.now() - 60000) {
        draw();
        $('[data-slots-title]', form).textContent = overlap ? 'That overlaps another commitment. Choose a different time.' : 'That start has passed. Choose a later time.';
        form.elements.time.focus();
        return;
      }
    }
    sheet.close();
    const row = await patch(t, { scheduled_at: start.toISOString(), scheduled_minutes: Number(form.elements.minutes.value), planned_at: start.toISOString() });
    toast(`Scheduled ${start.toLocaleDateString(undefined, { weekday: 'short' })} ${fmtT(start.toISOString())}`, [{ label: 'Add to Google', run: () => addToGoogle(row) }, { label: 'Apple', run: () => addToApple(row) }]);
    onDone(row);
  };
  draw();
  sheet.showModal();
}

async function patch(t, fields) {
  const [row] = await run(sb.from('tasks').update(fields).eq('id', t.id).select());
  const live = syncRow('tasks', t, row);
  app.render();
  return live;
}

const eventFor = (t) => eventOf(t, { project: (byId(db.projects, t.project_id) || {}).name || null, appUrl: `${location.origin}${location.pathname}` });
// Google: its "new event" page, pre-filled. Apple: an .ics file your phone offers to add.
export const addToGoogle = (t) => { const url = googleCalendarUrl(eventFor(t)); if (window.__openLink) window.__openLink(url); else window.open(url, '_blank', 'noopener'); };
export function addToApple(t) {
  const ics = icsCalendar([eventFor(t)]);
  if (window.__openLink) { window.__openLink(`ics:${ics}`); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  a.download = `${t.title.replace(/[^\w\- ]+/g, '').slice(0, 40) || 'event'}.ics`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export const scheduledLabel = (t) => { const d = new Date(t.scheduled_at); const k = dayKey(d); const today = dayKey(startOfToday()); return `${k === today ? '' : `${d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} `}${fmtT(t.scheduled_at)}`; };
