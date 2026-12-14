// Task editor: one form builder used by the pop-up sheet (phones, new items) and by the
// desktop inspector panel (edits in place, saving as you go). Plus quick entry.
import { sb, db, app, $, esc, byId, run, syncRow, toast, openSheet, isOpen, taskSort, tagsFor, onHoldTagFor, tagLabel, sortedTags } from '../state.js';
import { FIELD_LABELS } from '../field-policy.js';
import { preferenceButton, openFieldPreferences, taskFields, fieldBadge, fieldPreferences } from '../field-preferences.js';
import { parseCapture, dayLabel } from '../capture-grammar.js';
import { openSearch } from '../select-search.js';
import { atDefaultTime } from '../dates.js';
import { fromDateInput, toDateInput, fromDateTimeInput, HOURS, quickDate } from '../dates.js';
import { dateField, estimateField, dateTimeField, stampsHtml, wireQuickButtons } from '../components.js';
import { saveTask, capture, setLinks, insertProject, projectNamed } from '../data.js';
import { tagPickerHtml, wireTagPicker } from './tagPicker.js';
import { locationFieldHtml, wireLocationField } from './place.js';
import { placeFor } from '../places.js';
import { repeatFieldHtml, wireRepeatField } from './repeatField.js';
import { notifyFieldHtml, wireNotifyField, remindersFor } from './notifyField.js';
import { attachFieldHtml, wireAttachField, uploadFiles } from './attachField.js';
import { historyFieldHtml, wireHistoryField } from './historyField.js';
import { skipOccurrence } from '../data.js';
import { stepsFieldHtml, partOfFieldHtml, wireStepsFields } from './steps.js';
import { waitsFieldHtml, wireWaitsField } from './waitsField.js';
import { openBreakdown } from './breakdown.js';
import { section, prop, propInline, wireProps } from './props.js';
import { ENERGY, ENERGY_ICON, livePeople, contactLogHtml } from '../gtd.js';
import { checklistFieldHtml, wireChecklistField } from '../views/checklists.js';
import { folderFieldHtml, sourceButton } from '../folders.js';
import { openSchedule, addToGoogle, addToApple, scheduledLabel } from './schedule.js';
import { openDelegate, openTickle, openContact } from './gtd.js';
import { gainFieldHtml, wireGainField, offerPlacement } from './gainField.js';
import { gainOf, splitGain } from '../gain.js';
import { dailyFieldHtml, wireDailyField } from '../dailies.js';

// Waiting on someone (with a follow-up day), or something to discuss with them (Agenda).
function waitingFieldHtml(t, task) {
  const people = livePeople();
  const opts = (sel) => `<option value="">Nobody</option>${[...people, ...(db.people || []).filter((p) => p.archived_at && p.id === sel)].map((p) => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}`;
  return `<div class="waiting-field">
    <label>Waiting on <span class="hint">someone else’s move; not your next action</span><select name="waiting_on">${opts(t.waiting_on)}</select></label>
    <div data-follow-box ${t.waiting_on ? '' : 'hidden'}>${dateField('follow_up_at', 'Follow up', t.follow_up_at)}</div>
    <label>Discuss with <span class="hint">on their Agenda</span><select name="agenda_for">${opts(t.agenda_for)}</select></label>
    ${task && isOpen(task) ? `<button type="button" class="btn small" data-delegate-task>⏳ ${t.waiting_on ? 'Ask again or hand to someone else…' : 'Delegate…'}</button>` : ''}
    ${people.length ? '' : '<p class="hint">People are added when you delegate, or in Waiting For.</p>'}
  </div>`;
}

const notesAreLong = (text) => text.length > 280 || text.split('\n').length > 8;

// Layout: title (with complete + flag), notes, Steps, then sections of rows that open to edit
// (Organize, Dates, Repeat and alerts, and Status/files/history). See ./props.js.
function taskFieldsHtml(t, task, { inspector = false } = {}) {
  const projects = db.projects.filter((p) => p.status === 'active' || p.status === 'on_hold' || p.id === t.project_id)
    .sort((a, b) => a.name.localeCompare(b.name));
  const done = !!t.completed_at;
  return `
    <div class="title-row title-wrap">
      ${inspector && task ? `<button type="button" class="check ${done ? 'done' : ''} ${t.flagged ? 'flagged' : ''}" data-check="${task.id}" aria-label="${done ? 'Mark incomplete' : 'Complete'}">✓</button>` : ''}
      <textarea name="title" rows="1" placeholder="What is it?" required autocomplete="off" aria-label="Title" enterkeyhint="done">${esc(t.title)}</textarea>
      <label class="flag-pill" title="Flag"><input type="checkbox" name="flagged" ${t.flagged ? 'checked' : ''}><span aria-hidden="true">⚑</span><span class="sr-only">Flagged</span></label>
    </div>
    <button type="button" class="link-btn title-more" data-title-expand hidden>⤢ Expand</button>
    ${!task || isOpen(t) ? '<div class="fp-editor-head">' + preferenceButton('data-fp') + '</div>' : ''}
    ${gainFieldHtml(t)}
    ${task && isOpen(task) && onHoldTagFor(task) ? `<p class="hold-note">⏸ Not available: tag <a href="#tag/${onHoldTagFor(task).id}">“${esc(tagLabel(onHoldTagFor(task)))}”</a> is on hold.</p>` : ''}
    ${task ? `<div class="ct-log" data-contact-log="${task.id}" ${contactLogHtml(task) ? '' : 'hidden'}>${contactLogHtml(task)}</div>` : ''}
    <label class="notes-field"><span class="sr-only">Notes</span><textarea name="notes" placeholder="Notes" rows="2">${esc(t.notes)}</textarea></label>
    ${sourceButton(t.source_link) ? `<p class="source-row">${sourceButton(t.source_link)}</p>` : ''}
    ${stepsFieldHtml(task)}
    ${checklistFieldHtml(task)}
    ${section('organize', 'Organize', `
      ${partOfFieldHtml(t)}
      ${propInline('Project', `<select name="project_id" data-create="project"><option value="">${task && task.in_inbox ? 'None (Inbox)' : 'None'}</option>
        ${projects.map((p) => `<option value="${p.id}" ${p.id === t.project_id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select><span class="prop-val follows" data-project-follows hidden></span>`)}
      ${prop('tags', 'Tags', tagPickerHtml())}
      ${prop('waiting', 'Waiting on', waitingFieldHtml(t, task))}
      ${prop('waits_for', 'Waits for', waitsFieldHtml(t, task))}
      ${propInline('Energy', `<select name="energy"><option value="">None</option>${ENERGY.map(([v, l]) => `<option value="${v}" ${t.energy === v ? 'selected' : ''}>${ENERGY_ICON[v]} ${l}</option>`).join('')}</select>`)}
      ${propInline('Important', `<select name="important" title="For the Matrix: auto decides from flags, flagged projects and goals"><option value="">Auto</option><option value="yes" ${t.important === true ? 'selected' : ''}>★ Important</option><option value="no" ${t.important === false ? 'selected' : ''}>☆ Not important</option></select>`)}
      <div class="prop prop-inline prop-folder"><span class="prop-label">Folder</span>${folderFieldHtml(t.folder_path, t.title)}</div>`)}
    ${section('dates', 'Dates', `
      ${prop('defer_at', 'Defer until', dateField('defer_at', 'Defer until', t.defer_at))}
      ${prop('planned_at', 'Planned', dateField('planned_at', 'Planned', t.planned_at))}
      ${prop('due_at', 'Due', dateField('due_at', 'Due', t.due_at))}
      ${prop('estimate', 'Duration', estimateField(t.estimate_minutes))}
      ${task && isOpen(task) ? `<div class="sched-row"><span class="prop-label">Scheduled</span><span class="sched-val">${task.scheduled_at ? `⏰ ${esc(scheduledLabel(task))} · ${task.scheduled_minutes || 30} min` : '<span class="hint">Not on your calendar</span>'}</span>
        <span class="sched-btns"><button type="button" class="btn small" data-sched-open>${task.scheduled_at ? 'Change' : 'Schedule it'}</button>${task.scheduled_at ? '<button type="button" class="btn small" data-sched-google>Add to Google</button><button type="button" class="btn small" data-sched-apple>Apple</button>' : ''}</span></div>` : ''}`)}
    ${section('alerts', 'Repeat and alerts', `
      ${prop('daily', 'Every day', dailyFieldHtml(t))}
      ${prop('repeat', 'Repeat', repeatFieldHtml(t, { skippable: !!task && isOpen(task) }))}
      ${prop('notify', 'Notifications', notifyFieldHtml())}
      ${prop('location', 'Location', locationFieldHtml(t, { inherited: task ? placeFor({ ...task, place_id: null }) : null }))}`)}
    ${task ? section('more', 'Status, files and history', `
      ${propInline('Status', `<select name="status">
        <option value="open" ${!t.completed_at && !t.dropped_at ? 'selected' : ''}>Open</option>
        <option value="completed" ${t.completed_at ? 'selected' : ''}>Completed</option>
        <option value="dropped" ${t.dropped_at && !t.completed_at ? 'selected' : ''}>Dropped</option></select>`)}
      <div class="done-box" data-done-box ${t.completed_at ? '' : 'hidden'}>
        ${t.completed_at ? dateTimeField('completed_at_edit', '✓ Completed', t.completed_at) : '<b>✓ Completed when you save</b>'}
        <label>Completion note<textarea name="completion_note" placeholder="Outcome, who you spoke to, what's next…">${esc(t.completion_note || '')}</textarea></label></div>
      <div data-dropped-box ${t.dropped_at && !t.completed_at ? '' : 'hidden'}>${t.dropped_at ? dateTimeField('dropped_at_edit', 'Dropped', t.dropped_at) : ''}</div>
      ${attachFieldHtml()}
      ${historyFieldHtml(task)}`) : section('files', 'Files', attachFieldHtml())}
    ${task && !inspector ? stampsHtml(task) : ''}`;
}

const secondaryButtons = (task) => `
  ${task && isOpen(task) ? '<button type="button" class="btn danger" data-drop>Drop</button><button type="button" class="btn" data-tickle-task title="Out of sight until a day, then back in the Inbox">Tickle…</button>' : ''}
  ${task ? '<button type="button" class="btn" data-ask-claude title="Copy a prompt about this card for an assistant">Ask assistant…</button>' : ''}
  ${task && isOpen(task) && !task.reading_state ? '<button type="button" class="btn" data-to-reading title="Something to read, watch or listen to: onto Reading &amp; watching (up next)">→ Reading &amp; watching</button>' : ''}
`;

// The follow-up field is a day; the card's follow-up also has a time (set in the Delegate dialog). The
// same day keeps the card's own moment, a new day keeps its time of day, and 9:00 is only the default.
function followUpFrom(value, task) {
  const was = task && task.follow_up_at ? new Date(task.follow_up_at) : null;
  if (!value || !was) return fromDateInput(value, 9);
  if (toDateInput(task.follow_up_at) === value) return task.follow_up_at;
  const d = new Date(fromDateInput(value, 9));
  d.setHours(was.getHours(), was.getMinutes(), 0, 0);
  return d.toISOString();
}

// The title is one line of text in a field that wraps, so a long one is read and edited whole: the field is
// as tall as what it holds, up to five wraps (the style sheet's max-height), and scrolls from there. At five
// wraps an Expand button under it opens the title in a box of its own (openTitleSheet). ⏎ saves, as it did
// when the field was one line high, and never breaks the line; a line break that comes another way (a paste,
// a drop) becomes a space. form.fitTitle() sizes the field again after its text is set from outside.
const oneLine = (s) => String(s || '').replace(/\s*\n\s*/g, ' ');
function keepOneLine(ta, onEnter, after) {
  ta.addEventListener('input', () => {
    if (ta.value.includes('\n')) {
      const at = oneLine(ta.value.slice(0, ta.selectionStart)).length;
      ta.value = oneLine(ta.value);
      ta.setSelectionRange(at, at);
    }
    if (after) after();
  });
  ta.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault(); e.stopPropagation(); // one save: the panel's own ⌘⏎ never hears this one
    onEnter();
  });
  // A phone's keyboard may send no ⏎ key at all, only the line break it is about to type.
  ta.addEventListener('beforeinput', (e) => { if (e.inputType === 'insertLineBreak' && !e.isComposing) { e.preventDefault(); onEnter(); } });
}
function wireTitleField(form, task) {
  const ta = form.elements.title;
  const more = $('[data-title-expand]', form);
  const fit = () => {
    if (!ta.clientWidth) return; // not drawn yet (a sheet before it opens): sized when it gets its width
    ta.style.height = 'auto';
    const tall = ta.scrollHeight + ta.offsetHeight - ta.clientHeight; // scrollHeight leaves the border out
    const most = parseFloat(getComputedStyle(ta).maxHeight) || Infinity;
    ta.style.height = `${tall}px`;
    ta.style.overflowY = tall > most ? 'auto' : 'hidden';
    more.hidden = tall < most - 1; // heights are whole pixels, a line is not
  };
  keepOneLine(ta, () => form.requestSubmit(), fit);
  more.onclick = () => openTitleSheet(form, task);
  // The text wraps differently when the field's width changes: the sheet opening, the window, the panel.
  let width = ta.clientWidth;
  if (window.ResizeObserver) new ResizeObserver(() => { if (ta.clientWidth !== width) { width = ta.clientWidth; fit(); } }).observe(ta);
  form.fitTitle = fit;
  fit();
}

// A long title in a box of its own, on #sheet2 so it can sit over the editor. Done puts the text back in the
// form's title field and tells the form it changed: the panel saves it as it saves anything typed there, and
// the editor keeps it for its Save. The panel may have been drawn again meanwhile, so its form is found fresh.
function openTitleSheet(form, task) {
  const dlg = $('#sheet2');
  dlg.innerHTML = `<form method="dialog" class="title-big">
    <h2>Title</h2>
    <textarea name="title_big" rows="8" placeholder="What is it?" required autocomplete="off" aria-label="Title" enterkeyhint="done">${esc(form.elements.title.value)}</textarea>
    <div class="actions"><div class="right"><button type="button" class="btn" data-cancel>Cancel</button><button type="submit" class="btn primary">Done</button></div></div>
  </form>`;
  const f = $('form', dlg);
  const big = f.elements.title_big;
  keepOneLine(big, () => f.requestSubmit());
  $('[data-cancel]', f).onclick = () => dlg.close();
  f.onsubmit = (e) => {
    e.preventDefault();
    const title = oneLine(big.value).trim();
    dlg.close();
    const live = form.isConnected ? form : task && document.querySelector(`#inspector form[data-inspector-task="${task.id}"]`);
    if (!title || !live || live.elements.title.value === title) return;
    live.elements.title.value = title;
    live.fitTitle();
    live.elements.title.dispatchEvent(new Event('change', { bubbles: true }));
  };
  dlg.showModal();
  big.focus();
  big.setSelectionRange(big.value.length, big.value.length);
}

// Hints sit beside the existing inputs. Refresh only these controls so a preference change
// never recreates an editor, loses its text selection or triggers an inspector save.
function wireFieldHints(form, task, selectedTags, onChange) {
  if (!form.querySelector('[data-fp]')) return () => ({});
  const skips = new Set(task.field_skips || []);
  let touched = false;
  const el = form.elements;
  const slots = {};
  const anchors = {
    gain: '.gain-field', notes: '.notes-field', steps: '.steps-field',
    project: '.prop-inline:has([name=project_id])', tags: '[data-prop=tags]',
    duration: '[data-prop=estimate]', planned: '[data-prop=planned_at]', due: '[data-prop=due_at]',
    person: '[data-prop=waiting]', follow: '[data-prop=waiting]',
  };
  for (const [key, selector] of Object.entries(anchors)) {
    const slot = document.createElement('div');
    slot.className = 'fp-editor-hint';
    slot.hidden = true;
    form.querySelector(selector).after(slot);
    slots[key] = slot;
  }
  const gainPlaceholder = el.gain.placeholder;
  const stepTip = form.querySelector('.steps-field:has([data-breakdown]):not(:has(.steps-mini)) > p.hint');
  const check = taskFields();
  function draw() {
    const prefs = fieldPreferences();
    const gaps = check({ ...task, field_skips: [], title: el.title.value, gain: el.gain.value,
      notes: el.notes.value, project_id: el.project_id.value, estimate_minutes: Number(el.estimate_minutes.value),
      planned_at: el.planned_at.value, due_at: el.due_at.value, waiting_on: el.waiting_on.value,
      follow_up_at: el.waiting_on.value && el.follow_up_at.value,
    }, prefs, selectedTags());
    const inherited = !el.gain.value.trim() && gainOf({ project_id: el.project_id.value }, db.projects);
    const source = form.querySelector('.gain-inherit');
    source.hidden = !inherited;
    source.querySelector('.gain-text').textContent = inherited?.text || '';
    el.gain.placeholder = inherited ? 'Add a card-specific gain' : prefs.gain === 'unnecessary' || skips.has('gain') ? '' : gainPlaceholder;
    if (stepTip) stepTip.hidden = prefs.steps === 'unnecessary' || skips.has('steps');
    for (const [key, slot] of Object.entries(slots)) {
      const gap = gaps.find(g => g.key === key);
      const skipped = skips.has(key);
      const label = FIELD_LABELS[key];
      const html = skipped
        ? `<button type="button" class="link-btn" data-skip-field="${key}">Restore ${label} on this card</button>`
        : gap ? `${fieldBadge(gap, 'data-fp', key === 'follow')}
          <button type="button" class="link-btn" data-skip-field="${key}" aria-label="Skip ${label} on this card">Skip on this card</button>` : '';
      if (slot.rendered !== html) {
        slot.rendered = html;
        slot.innerHTML = html;
        slot.hidden = !html;
      }
    }
  }
  form.addEventListener('click', e => {
    const pref = e.target.closest('[data-fp]');
    const key = e.target.closest('[data-skip-field]')?.dataset.skipField;
    if (pref) {
      openFieldPreferences(pref.dataset.key, () => {
        if (!pref.isConnected) form.querySelector('[data-fp]').focus({ preventScroll: true });
      }, pref);
    } else if (key) {
      if (skips.has(key)) skips.delete(key); else skips.add(key);
      touched = true;
      draw();
      slots[key].querySelector('button')?.focus({ preventScroll: true });
      onChange?.();
    }
  });
  form.addEventListener('input', draw);
  form.addEventListener('change', draw);
  form.refreshFieldHints = draw;
  draw();
  return () => touched ? { field_skips: [...skips] } : {};
}

document.addEventListener('fieldpreferenceschange', () => {
  document.querySelectorAll('#inspector form, dialog[open] #editor').forEach(form => form.refreshFieldHints?.());
});

// Wire behaviour shared by sheet and panel; returns collect() → { fields, tagIds } or null.
function wireTaskForm(form, t, task, onTagsChange, stepsOpts = {}) {
  wireQuickButtons(form);
  wireTitleField(form, task);
  wireProps(form);
  const selectedTags = wireTagPicker(form, task ? tagsFor(task.id).map((x) => x.id) : [], () => {
    form.refreshFieldHints?.();
    onTagsChange?.();
  });
  const collectSkips = wireFieldHints(form, t, selectedTags, onTagsChange);

  const collectSteps = wireStepsFields(form, t, task, { onChange: onTagsChange, ...stepsOpts });
  const collectWaits = wireWaitsField(form, task, onTagsChange);
  const collectLocation = wireLocationField(form, onTagsChange);
  const collectRepeat = wireRepeatField(form, t, onTagsChange);
  const collectDaily = wireDailyField(form, t);
  const collectReminders = wireNotifyField(form, remindersFor('task_id', task && task.id), onTagsChange);
  const collectGain = wireGainField(form, t, 'task', onTagsChange);
  const collectFiles = wireAttachField(form, 'task_id', task && task.id);
  wireHistoryField(form, 'task_id', task && task.id);
  wireChecklistField(form, task);
  const cur = () => (task && byId(db.tasks, task.id)) || task;
  const so = $('[data-sched-open]', form); if (so && task) so.onclick = () => openSchedule(cur());
  const sg = $('[data-sched-google]', form); if (sg && task) sg.onclick = () => addToGoogle(cur());
  const sa = $('[data-sched-apple]', form); if (sa && task) sa.onclick = () => addToApple(cur());
  const waitSel = form.elements.waiting_on;
  if (waitSel) waitSel.addEventListener('change', () => {
    $('[data-follow-box]', form).hidden = !waitSel.value;
    const fu = form.elements.follow_up_at; // a week from today unless you pick a day
    if (waitSel.value && !fu.value) { fu.value = quickDate('', '+1w'); fu.dispatchEvent(new Event('change', { bubbles: true })); }
  });
  // Delegate (the panel's head and the Waiting on row): pending edits are saved first, so the dialog shows
  // the card as it is and its save is not undone by an older copy of the form.
  if (task) form.querySelectorAll('[data-delegate-task]').forEach((b) => { b.onclick = async () => { if (form.flushSave) await form.flushSave(); openDelegate(cur()); }; });
  // The contact log: a line opens to be corrected; "Log a nudge…" adds one.
  if (task) form.addEventListener('click', (e) => {
    const line = e.target.closest('[data-contact-edit]');
    if (line) { const c = (db.contacts || []).find((x) => x.id === line.dataset.contactEdit); if (c) openContact(cur(), c); return; }
    if (e.target.closest('[data-log-nudge]')) openContact(cur());
  });
  const rl = $('[data-to-reading]', form);
  if (rl && task) rl.onclick = async () => { const d = form.closest('dialog'); if (d) d.close(); const { toReadingList } = await import('../views/reading.js'); await toReadingList(task.id); };
  const tk = $('[data-tickle-task]', form);
  if (tk && task) tk.onclick = () => openTickle(byId(db.tasks, task.id) || task);
  const ac = $('[data-ask-claude]', form);
  if (ac && task) ac.onclick = async () => { const { openAskClaude } = await import('../ask-claude.js'); openAskClaude(byId(db.tasks, task.id) || task); };
  const skip = $('[data-skip-occurrence]', form);
  if (skip && task) skip.onclick = () => skipOccurrence(task, () => { const sheet = form.closest('dialog'); if (sheet) sheet.close(); });
  if (form.elements.status) {
    form.elements.status.addEventListener('change', () => {
      $('[data-done-box]', form).hidden = form.elements.status.value !== 'completed';
      $('[data-dropped-box]', form).hidden = form.elements.status.value !== 'dropped';
    });
  }

  return () => {
    const f = new FormData(form);
    const fields = {
      title: oneLine(f.get('title')).trim(),
      notes: f.get('notes'),
      ...collectGain(),
      ...collectSkips(),
      project_id: form.elements.project_id.value || null, // read directly: it's disabled while it's a step
      ...collectSteps(),
      ...collectWaits(),
      flagged: f.get('flagged') === 'on',
      defer_at: fromDateInput(f.get('defer_at'), HOURS.defer_at),
      planned_at: fromDateInput(f.get('planned_at'), HOURS.planned_at),
      due_at: fromDateInput(f.get('due_at'), HOURS.due_at),
      estimate_minutes: f.get('estimate_minutes') === '' ? null : Math.max(0, Math.round(Number(f.get('estimate_minutes')))),
      energy: f.get('energy') || null,
      ...(form.elements.folder_path ? { folder_path: form.elements.folder_path.value.trim() || null } : {}),
      ...(form.elements.important ? { important: f.get('important') === 'yes' ? true : f.get('important') === 'no' ? false : null } : {}),
      waiting_on: f.get('waiting_on') || null,
      follow_up_at: f.get('waiting_on') ? followUpFrom(f.get('follow_up_at'), cur()) : null,
      agenda_for: f.get('agenda_for') || null,
      ...collectLocation(),
      repeat_rule: collectRepeat(),
      ...(form.elements.daily_tier ? { daily: collectDaily() } : {}),
      notifications: collectReminders(),
      attachments_pending: collectFiles(),
    };
    if (f.has('status')) {
      const status = f.get('status');
      const cur = (task && byId(db.tasks, task.id)) || t;
      // Completed / dropped times are editable (backdate something you did yesterday).
      const editedDone = f.get('completed_at_edit') ? fromDateTimeInput(f.get('completed_at_edit')) : null;
      const editedDrop = f.get('dropped_at_edit') ? fromDateTimeInput(f.get('dropped_at_edit')) : null;
      fields.completed_at = status === 'completed' ? (editedDone || cur.completed_at || new Date().toISOString()) : null;
      fields.dropped_at = status === 'dropped' ? (editedDrop || cur.dropped_at || new Date().toISOString()) : null;
      fields.completion_note = status === 'completed' ? (f.get('completion_note') || '').trim() : (cur.completion_note || '');
    }
    return fields.title ? { fields, tagIds: selectedTags() } : null;
  };
}

// Save, then offer Undo if this save dropped the item.
async function saveWithDropUndo(task, fields, tagIds) {
  const wasDropped = !!(task && task.dropped_at); // saveTask updates task in place, so read it first
  app.doneCache = null;
  const row = await saveTask(task, fields, tagIds);
  if (task && fields.dropped_at && !wasDropped) {
    const saved = byId(db.tasks, task.id) || task;
    toast('Dropped', { label: 'Undo', run: async () => {
      const [r] = await run(sb.from('tasks').update({ dropped_at: null }).eq('id', saved.id).select());
      syncRow('tasks', saved, r);
      app.render();
    } });
  }
  return row;
}


// opts.onSaved(row) runs after a save, opts.onClose() after Cancel: a screen that opened the editor over
// itself (the Six Add picker) redraws or takes focus back.
export function openEditor(task, defaults = {}, opts = {}) {
  const t = task || { title: '', notes: '', project_id: null, flagged: false, defer_at: null, due_at: null, ...defaults };
  const sheet = openSheet(`<form method="dialog" id="editor">
    <h2>${task ? 'Edit item' : 'New item'}</h2>
    ${taskFieldsHtml(t, task)}
    <div class="actions">${secondaryButtons(task)}
      <div class="right"><button type="button" class="btn" data-cancel>Cancel</button><button type="submit" class="btn primary">Save</button></div>
    </div>
  </form>`);
  const form = $('#editor', sheet);
  // A new item can be broken down right away: save it first, then open the steps sheet.
  const collect = wireTaskForm(form, t, task, undefined, { onBeforeBreakdown: () => { form.dataset.thenBreakdown = '1'; form.requestSubmit(); } });
  $('[data-cancel]', sheet).onclick = () => { sheet.close(); if (opts.onClose) opts.onClose(); };
  // Items are dropped, never deleted: Drop saves the form with status "dropped" (restore via Status → Open).
  const drop = $('[data-drop]', sheet);
  if (drop) drop.onclick = () => { form.elements.status.value = 'dropped'; form.requestSubmit(); };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const data = collect();
    if (!data) return;
    sheet.close();
    const row = await saveWithDropUndo(task, data.fields, data.tagIds);
    if (opts.onSaved) opts.onSaved(row);
    if (form.dataset.thenBreakdown && row) openBreakdown(byId(db.tasks, row.id) || row);
  };
  // Long notes (e.g. a forwarded email) earn the whole screen; re-check as the user types.
  const notes = $('[name=notes]', sheet);
  const fitNotes = () => sheet.classList.toggle('full', notesAreLong(notes.value));
  notes.addEventListener('input', fitNotes);
  fitNotes();
  sheet.showModal();
  form.fitTitle(); // it has its width now
  if (!task) form.elements.title.focus();
}

// Inspector panel: same fields, no Save button; every change saves (debounced), Cmd/Ctrl+Enter saves now.
export function renderTaskInspector(container, task) {
  container.innerHTML = `<form class="inspector-form" data-inspector-task="${task.id}" novalidate>
    <div class="inspector-head"><span class="inspector-kind">Action</span><span class="save-state" aria-live="polite"></span>${isOpen(task) ? '<button type="button" class="btn small insp-delegate" data-delegate-task title="Hand this to someone and track it in Waiting For (A)">⏳ Delegate</button>' : ''}</div>
    ${stampsHtml(task)}
    ${taskFieldsHtml(task, task, { inspector: true })}
    <div class="actions">${secondaryButtons(task)}</div>
  </form>`;
  const form = $('form', container);
  const state = $('.save-state', form);
  let timer;
  const save = async () => {
    clearTimeout(timer);
    const data = collect();
    if (!data) { state.textContent = 'Title required'; return; }
    state.textContent = 'Saving…';
    container.dataset.saving = '1'; // the app re-renders during the save; the panel is already current
    try {
      const row = await saveWithDropUndo(byId(db.tasks, task.id) || task, data.fields, data.tagIds);
      container.dataset.key = `t:${row.id}:${row.updated_at}`;
      state.textContent = 'Saved ✓';
      form.dispatchEvent(new Event('saved')); // refresh an open History
    } finally { delete container.dataset.saving; }
  };
  const soon = () => { clearTimeout(timer); state.textContent = 'Editing…'; timer = setTimeout(save, 400); };
  const collect = wireTaskForm(form, task, task, soon);
  form.addEventListener('change', soon);
  form.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save(); } });
  form.addEventListener('submit', (e) => { e.preventDefault(); save(); });
  const drop = $('[data-drop]', form);
  if (drop) drop.onclick = () => { form.elements.status.value = 'dropped'; save(); };
  form.flushSave = () => (timer ? save() : Promise.resolve());
}

// opts.heading / opts.onCaptured(row): e.g. Full Review adds the capture to the review as a later card.
export function openQuickEntry(opts = {}) {
  const sheet = openSheet(`<form method="dialog" id="quick">
    <h2>${esc(opts.heading || 'Capture to Inbox')}</h2>
    <div class="qe-title"><input type="text" name="title" placeholder="What's on your mind?" autocomplete="off" enterkeyhint="next" data-bwignore data-1p-ignore data-lpignore="true">
      <select name="qe_project" class="qe-select" data-create="project" aria-hidden="true" tabindex="-1"><option value=""></option>${db.projects.filter((p) => p.status === 'active' || p.status === 'on_hold').sort((a, b) => a.name.localeCompare(b.name)).map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></div>
    <div class="qe-chips" data-qe-chips></div>
    <label class="gain-quick"><span class="gain-label"><span aria-hidden="true">✦</span> What do I gain?</span>
      <input type="text" name="gain" maxlength="500" placeholder="Optional · say why it’s worth doing" autocomplete="off" enterkeyhint="done"></label>
    <div class="actions quick-media"><label class="btn" title="Take or choose a photo">📷 Photo<input type="file" accept="image/*" capture="environment" data-quick-file hidden></label>
      <label class="btn" title="Attach a file">📎 File<input type="file" multiple data-quick-file hidden></label>
      <div class="right"><button type="button" class="btn" data-cancel>Cancel</button><button type="submit" class="btn primary">Save</button></div></div>
  </form>`);
  const form = $('#quick', sheet);
  $('[data-cancel]', sheet).onclick = () => sheet.close();
  // What the line carries (js/capture-grammar.js): a project, tags, a due or planned day, shown as chips
  // you can take off; recent projects to tap; "#" opens the project search.
  const pick = { project_id: null, tag_ids: [], due: null, planned: null, drop: new Set() };
  const titleEl = form.elements.title; const selEl = form.elements.qe_project;
  const RECENT = 'todo.capture.recent';
  const recentIds = () => { try { return JSON.parse(localStorage.getItem(RECENT) || '[]'); } catch { return []; } };
  const parsed = () => parseCapture(titleEl.value, { projects: db.projects.filter((p) => p.status === 'active' || p.status === 'on_hold'), tags: sortedTags().map((g) => ({ id: g.id, name: g.name, label: tagLabel(g) })), keep: pick.drop });
  const applied = () => {
    const r = parsed();
    return { title: r.title, gain: r.gain, chips: r.chips, unknownProject: r.unknownProject,
      project_id: pick.project_id || (!pick.drop.has('project') && r.project ? r.project.id : null),
      tag_ids: [...new Set([...pick.tag_ids, ...(pick.drop.has('tag') ? [] : r.tags.map((t) => t.id))])],
      due: pick.due || (pick.drop.has('due') ? null : r.due), planned: pick.planned || (pick.drop.has('planned') ? null : r.planned) };
  };
  const drawChips = () => {
    const a = applied();
    const chips = [];
    if (a.project_id) chips.push(`<button type="button" class="qe-chip on" data-qe-drop="project" title="Take off">🗂️ ${esc((byId(db.projects, a.project_id) || {}).name || '')} ×</button>`);
    a.tag_ids.forEach((id) => { const g = byId(db.tags, id); if (g) chips.push(`<button type="button" class="qe-chip on" data-qe-drop="tag" data-id="${id}" title="Take off">🏷️ ${esc(tagLabel(g))} ×</button>`); });
    if (a.due) chips.push(`<button type="button" class="qe-chip on red" data-qe-drop="due" title="Take off">due ${esc(dayLabel(a.due))} ×</button>`);
    if (a.planned) chips.push(`<button type="button" class="qe-chip on" data-qe-drop="planned" title="Take off">planned ${esc(dayLabel(a.planned))} ×</button>`);
    if (!a.project_id) recentIds().map((id) => byId(db.projects, id)).filter((p) => p && p.status === 'active').slice(0, 3).forEach((p) => chips.push(`<button type="button" class="qe-chip" data-qe-project="${p.id}">＋ ${esc(p.name)}</button>`));
    // A #name no project has: offer to make it (or to reopen a completed one of that name); the card goes in it.
    if (!a.project_id && a.unknownProject) { const { completed } = projectNamed(a.unknownProject); chips.push(`<button type="button" class="qe-chip qe-new" data-qe-make="${esc(a.unknownProject)}" title="${completed ? 'Reopen the completed project of that name and file the card in it' : 'Make this project and file the card in it'}">${completed ? '↻ Reopen' : '＋ New project'} “${esc(a.unknownProject)}”</button>`); }
    chips.push('<span class="hint">#project · @tag · “due fri” · a day word</span>'); // always there, on its own line under the chips
    $('[data-qe-chips]', form).innerHTML = chips.join('');
  };
  titleEl.addEventListener('input', () => { if (titleEl.value.endsWith('#')) openSearch(selEl); drawChips(); });
  selEl.addEventListener('change', () => { if (selEl.value) { pick.project_id = selEl.value; pick.drop.delete('project'); titleEl.value = `${titleEl.value.replace(/#$/, '').trimEnd()} `.replace(/^ $/, ''); } selEl.value = ''; drawChips(); setTimeout(() => titleEl.focus(), 0); });
  $('[data-qe-chips]', form).addEventListener('click', (e) => {
    const off = e.target.closest('[data-qe-drop]'); const on = e.target.closest('[data-qe-project]'); const mk = e.target.closest('[data-qe-make]');
    if (mk) { insertProject(mk.dataset.qeMake).then((p) => { if (p) { pick.project_id = p.id; pick.drop.delete('project'); } drawChips(); titleEl.focus(); }); return; }
    if (off) {
      const k = off.dataset.qeDrop;
      if (k === 'project') { if (pick.project_id) pick.project_id = null; else pick.drop.add('project'); }
      else if (k === 'tag') { const id = off.dataset.id; if (pick.tag_ids.includes(id)) pick.tag_ids = pick.tag_ids.filter((x) => x !== id); else pick.drop.add('tag'); }
      else if (pick[k]) pick[k] = null; else pick.drop.add(k);
    } else if (on) { pick.project_id = on.dataset.qeProject; pick.drop.delete('project'); }
    else return;
    drawChips(); titleEl.focus();
  });
  drawChips();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    // "slip: an idea" → a slipbox note; "read: a title" → the reading list (up next).
    const pre = !opts.onCaptured && String(f.get('title') || '').match(/^\s*(slip|read)\s*:\s*(.+)$/i);
    if (pre) {
      sheet.close();
      if (pre[1].toLowerCase() === 'slip') {
        const { addNote } = await import('../views/slipbox.js');
        const note = await addNote({ title: pre[2].trim().slice(0, 300) });
        app.render();
        toast('Added to your slipbox', { label: 'Open', run: () => { location.hash = `#slipbox/${note.id}`; } });
      } else {
        const row = await capture(pre[2].trim());
        if (row) { const { toReadingList } = await import('../views/reading.js'); await toReadingList(row.id); }
      }
      return;
    }
    // "Idea → gain" in the title works too, and so do #project, @tag and a day (the chips).
    const a = applied();
    const gain = String(f.get('gain') || '').trim() || a.gain;
    if (!a.title) { form.elements.title.focus(); return; }
    sheet.close();
    const at = (day, key) => atDefaultTime(new Date(`${day}T12:00:00`), key).toISOString();
    const row = await capture(a.title, { ...(gain ? { gain } : {}), ...(a.project_id ? { project_id: a.project_id, in_inbox: false } : {}), ...(a.due ? { due_at: at(a.due, 'due_at') } : {}), ...(a.planned ? { planned_at: at(a.planned, 'planned_at') } : {}) });
    if (row && a.tag_ids.length) { await setLinks('task_tags', 'taskTags', 'task_id', row.id, a.tag_ids); app.render(); }
    if (row && a.project_id) { try { localStorage.setItem(RECENT, JSON.stringify([a.project_id, ...recentIds().filter((x) => x !== a.project_id)].slice(0, 5))); } catch { /* private mode */ } }
    if (opts.onCaptured) { await opts.onCaptured(row); return; }
    const when = [a.due && `due ${dayLabel(a.due)}`, a.planned && `planned ${dayLabel(a.planned)}`].filter(Boolean).join(' · ');
    const where = a.project_id ? `Captured to ${(byId(db.projects, a.project_id) || {}).name}` : 'Captured to Inbox';
    if (row && !a.project_id) offerPlacement(row, location.hash === '#inbox' ? '' : `${where}${when ? ` · ${when}` : ''}`); // in the Inbox, only when it fits somewhere
    else if (row) toast(`${where}${when ? ` · ${when}` : ''}`);
    else if (location.hash !== '#inbox') toast('Captured to Inbox');
  };
  // A photo or file: an Inbox item with it attached (titled "Photo · 3:42 PM" unless you typed one).
  form.querySelectorAll('[data-quick-file]').forEach((input) => input.addEventListener('change', async () => {
    const files = [...input.files];
    if (!files.length) return;
    if (!navigator.onLine) { toast('Photos and files need a connection'); return; }
    const typed = String(form.elements.title.value || '').trim();
    const title = typed || (files[0].type.startsWith('image/') ? `Photo · ${new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` : files[0].name);
    sheet.close();
    const [row] = await run(sb.from('tasks').insert({ title: title.slice(0, 300), in_inbox: true }).select());
    db.tasks.push(row);
    app.render();
    const up = await uploadFiles('task_id', row.id, files);
    app.render();
    if (opts.onCaptured) { await opts.onCaptured(row); return; }
    toast(`Captured with ${up.length} ${files[0].type.startsWith('image/') && up.length === 1 ? 'photo' : `file${up.length === 1 ? '' : 's'}`}`);
  }));
  sheet.showModal();
  $('[name=title]', sheet).focus();
}
