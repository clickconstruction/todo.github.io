// The sidebar gauge and Six can both start carryover. Share one pass in list order so a free
// reservation is claimed by the highest-ranked card before proposing times for the others.
import { db, app, sb, run, syncRow, byId, esc, isOpen, toast } from './state.js';
import { dayKey } from './daily-rules.js';
import { atDefaultTime } from './dates.js';
import { localTz } from './repeat.js';
import { refreshTasks } from './data.js';
import { calendarsReady, timeboxChoices, timeboxWindow } from './editors/schedule.js';

const passes = new Map();
const review = key => db.dailyReviews.find(r => r.day === key);
const clock = value => new Date(value).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const defaultPlan = key => atDefaultTime(new Date(`${key}T12:00:00`), 'planned_at').toISOString();

function previousBlock(task, key) {
  return task?.scheduled_at && isOpen(task) && dayKey(new Date(task.scheduled_at)) < key &&
    Date.parse(task.scheduled_at) + (task.scheduled_minutes || 30) * 60000 <= Date.now();
}

export function needsCarryPlan(row) {
  return row?.carried?.some(id => row.focus.includes(id) && !row.carry_boxes?.[id] && previousBlock(byId(db.tasks, id), row.day));
}

async function writeBox(key, task, action, original, minutes, start, reason = null) {
  const result = await run(sb.rpc('six_carry_timebox', {
    p_day: key, p_task: task.id, p_zone: localTz(), p_action: action,
    p_original: original, p_minutes: minutes, p_start: start?.toISOString() || null,
    p_plan: defaultPlan(key), p_reason: reason
  }));
  if (result.task) syncRow('tasks', task, result.task);
  // Focus and bucket edits are independent of the timebox decision.
  if (result.review && review(key)) review(key).carry_boxes = result.review.carry_boxes;
  return result.status;
}

export function planCarry(row, fresh = true) {
  if (!row?.carried?.length) return;
  const token = row.user_id + '/' + row.day;
  if (!passes.has(token)) passes.set(token, planCards(row, fresh).finally(() => passes.delete(token)));
  return passes.get(token);
}

async function planCards(row, fresh) {
  const key = row.day;
  const missing = row.carried.filter(id => !byId(db.tasks, id));
  if (missing.length) await refreshTasks(missing);
  let verified;
  for (const id of row.carried) {
    const task = byId(db.tasks, id);
    if (!task || !isOpen(task) || !row.focus.includes(id) || row.carry_boxes?.[id]) continue;
    if (previousBlock(task, key)) {
      const original = task.scheduled_at, minutes = task.scheduled_minutes || 30;
      verified ??= await calendarsReady();
      if (dayKey() !== key || app.user?.id !== row.user_id) return;
      if (!review(key)?.carried?.includes(id)) continue;
      const { wanted, exists, clear, busy } = timeboxWindow(id, original, minutes, key);
      const reason = !exists ? 'clock' : +wanted < Date.now() ? 'passed'
        : !verified ? 'calendar' : !clear(wanted, busy()) ? 'busy' : null;
      await writeBox(key, task, 'carry', original, minutes, reason ? null : wanted, reason);
    } else if (fresh && !task.scheduled_at && (!task.planned_at || dayKey(new Date(task.planned_at)) !== key)) {
      const [updated] = await run(sb.from('tasks').update({ planned_at: defaultPlan(key) }).eq('id', id).select());
      syncRow('tasks', task, updated);
    }
  }
}

export function pendingBox(task, key) {
  const row = review(key);
  const box = row?.carry_boxes?.[task.id];
  if (box?.status === 'pending' && !task.scheduled_at && isOpen(task) && row.carried.includes(task.id) &&
      row.focus.includes(task.id) && Date.parse(task.planned_at) === Date.parse(box.plan)) return box;
}

// Inline choices avoid a stack of dialogs when several cards arrive together.
export function carryChoices(task) {
  const key = dayKey();
  const box = pendingBox(task, key);
  if (!box) return '';
  const span = timeboxWindow(task.id, box.original, box.minutes, key);
  const times = timeboxChoices(key, box.minutes, span);
  const reason = {
    passed: `${clock(box.original)} has passed.`, busy: `${clock(box.original)} overlaps another commitment.`,
    clock: 'The clocks changed today.', calendar: 'Some calendars couldn’t be checked.'
  }[box.reason];
  return `<div class="six-times" role="group" aria-label="Timebox ${esc(task.title)}">
    <div>${esc(reason)} ${times.length ? `Pick a ${box.minutes}-minute slot.` : 'No suggested times left today. Use Fit in to choose another time.'}</div>
    <div class="six-options">${times.map(start => `<button type="button" class="btn small" data-six="carry-pick" data-id="${task.id}" data-start="${start.toISOString()}">${clock(start)}–${clock(+start + span.length)}</button>`).join('')}
      <button type="button" class="link-btn" data-six="carry-skip" data-id="${task.id}">Leave unscheduled</button>
    </div></div>`;
}

export async function chooseCarryTime(task, button) {
  const key = dayKey(), box = pendingBox(task, key);
  if (!box || button.disabled) return;
  const start = button.dataset.start ? new Date(button.dataset.start) : null;
  const controls = button.closest('.six-options').querySelectorAll('button');
  controls.forEach(b => { b.disabled = true; });
  try {
    if (start) {
      if (!(await calendarsReady())) { toast('Couldn’t check all calendars. Use Fit in to review the time.'); return; }
      const span = timeboxWindow(task.id, box.original, box.minutes, key);
      if (dayKey(start) !== dayKey() || +start < Date.now() || !span.clear(start, span.busy())) {
        toast('That time is no longer available. Choose another start.'); app.render(); return;
      }
    }
    const status = await writeBox(key, task, start ? 'pick' : 'skip', box.original, box.minutes, start);
    if (status === 'booked') toast(`Scheduled today · ${clock(start)}–${clock(+start + box.minutes * 60000)}`);
    else if (status === 'skipped') toast('Still in Six. Use Fit in whenever you’re ready.');
    else if (status === 'unchanged') toast('This card already changed. Check its time.');
    else toast('That time is no longer available. Choose another start.');
    app.render();
  } finally { controls.forEach(b => { b.disabled = false; }); }
}

export async function undoCarryPlan(row) {
  const ids = Object.keys(row.carry_boxes || {});
  const result = await run(sb.rpc('six_uncarry', { p_day: row.day }));
  if (ids.length) await refreshTasks(ids);
  return result;
}
