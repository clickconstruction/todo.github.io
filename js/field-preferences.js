import { app, db, isOpen, tagIndex, toast } from './state.js';
import { gainOf } from './gain.js';
import { saveSettings } from './prefs.js';
import { FIELD_DEFAULTS, FIELD_LABELS, FIELD_LEVELS, fieldGaps, normalizeFieldPreferences, taskIntent } from './field-policy.js';

// Keep Enter on the focused button. The app otherwise uses it to open the selected task.
document.body.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.closest?.('.fp-badge, .fp-button, [data-setting-fields], [data-skip-field], [data-field-overview]')) e.stopPropagation();
});

export const fieldPreferences = () => normalizeFieldPreferences(app.settings?.field_preferences);

// A Full Review can include thousands of cards. Index links and open steps once per sweep.
export function taskFields() {
  const tags = tagIndex().byTask;
  const projects = new Map(db.projects.map(p => [p.id, p]));
  const parents = new Set();
  const ready = new Set();
  const open = new Set(db.tasks.filter(isOpen).map(t => t.id));
  const blocked = new Set((db.taskWaits || []).filter(w => open.has(w.waits_for)).map(w => w.task_id));
  for (const t of db.tasks) {
    if (!t.parent_id || t.dropped_at) continue;
    parents.add(t.parent_id);
    if (isOpen(t) && !blocked.has(t.id)) ready.add(t.parent_id);
  }
  const prefs = fieldPreferences();
  return (t, policy = prefs, tagIds = tags.get(t.id)) => fieldGaps({
    title: t.title, gain: gainOf(t, projects)?.text, notes: t.notes, steps: ready.has(t.id),
    tags: tagIds, project: t.project_id, duration: t.estimate_minutes, planned: t.planned_at,
    due: t.due_at, person: t.waiting_on, follow: t.follow_up_at, skip: t.field_skips,
  }, taskIntent(t, parents.has(t.id)), policy);
}

export function preferenceButton(action) {
  return `<button type="button" class="link-btn fp-button" ${action}="preferences" aria-haspopup="dialog">Field preferences</button>`;
}

const circleMode = () => app.settings?.field_label_display === 'circles';
const marks = { essential: '!', helpful: '•', unnecessary: '−' };
const circle = level => `<span class="fp-dot fp-${level}" aria-hidden="true">${marks[level]}</span>`;

export function fieldBadge({ key, level }, action, withLabel = true) {
  const name = FIELD_LABELS[key];
  const label = FIELD_LEVELS[level];
  const description = `${label} · Open Field preferences for ${name}`;
  const compact = circleMode();
  return `<button type="button" class="fp-badge fp-${level}${compact ? ' fp-compact' : ''}" ${action}="preferences" data-key="${key}" aria-haspopup="dialog"
    title="${description}" aria-label="${description}">${compact
      ? circle(level) + (withLabel ? name : '')
      : `${withLabel ? name + ' · ' : ''}${label} <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M2 5h3m4 0h5M2 11h6m4 0h2"/><circle cx="7" cy="5" r="2"/><circle cx="10" cy="11" r="2"/></svg>`}</button>`;
}

function preferenceRow(key, current, target) {
  const name = FIELD_LABELS[key];
  return `<div role="radiogroup" aria-label="${name}" data-pref-row="${key}" class="fp-row${target === key ? ' fp-target' : ''}">
    <b>${name}</b>${Object.entries(FIELD_LEVELS).map(([level, label]) => `
    <label class="fp-${level}"><input type="radio" name="${key}" value="${level}" aria-label="${name} · ${label}" ${current[key] === level ? 'checked' : ''}>
      <span aria-hidden="true">✓</span></label>`).join('')}</div>`;
}

// An independent native dialog leaves the underlying card, inline edit or task sheet mounted.
export function openFieldPreferences(key = null, onSaved = () => {}, origin = document.activeElement) {
  if (document.querySelector('.fp-dialog[open]')) return;
  const scroll = [];
  for (let node = origin; node; node = node.parentElement) {
    if (node.scrollHeight > node.clientHeight || node.scrollWidth > node.clientWidth) scroll.push([node, node.scrollLeft, node.scrollTop]);
  }
  const current = fieldPreferences();
  const display = circleMode() ? 'circles' : 'words';
  const dlg = document.createElement('dialog');
  dlg.className = 'fp-dialog';
  dlg.setAttribute('aria-labelledby', 'fp-title');
  dlg.innerHTML = `<form>
    <header><h2 id="fp-title">Field preferences</h2><button class="icon-btn" type="button" data-close aria-label="Close field preferences">×</button></header>
    <div class="fp-scroll">
      <div class="fp-display">
        <b id="fp-display-title">Field labels</b>
        <div role="radiogroup" aria-labelledby="fp-display-title">
          <label><input type="radio" name="display" value="words" ${display === 'words' ? 'checked' : ''}><span>Words</span></label>
          <label><input type="radio" name="display" value="circles" ${display === 'circles' ? 'checked' : ''}><span>Circles</span></label>
        </div>
      </div>
      <p>Applies to Process Inbox, Six, Full Review and the card editor.</p>
      <p class="fp-guide">${circle('essential')}<span><b>Essential</b> puts a card in “Needs attention” in Full Review when this field is missing.</span></p>
      <p class="fp-guide">${circle('helpful')}<span><b>Helpful</b> gives you an optional tip.</span></p>
      <p class="fp-guide">${circle('unnecessary')}<span><b>Unnecessary</b> turns off suggestions. You can still edit the field.</span></p>
      <p>You can skip Essential and Helpful fields on individual cards.</p>
      <div class="fp-head"><b>Field</b>${Object.entries(FIELD_LEVELS).map(([level, label]) =>
        `<b title="${label}">${circle(level)}<span class="fp-word">${label}</span></b>`).join('')}</div>
      ${Object.keys(current).map(k => preferenceRow(k, current, key)).join('')}
      <p>A project’s gain counts unless the card has its own. Steps apply to outcomes. Saving needs a title. Filing in Process Inbox needs a project or tag, plus a person if you’re waiting for someone.</p>
    </div>
    <footer><span class="fp-impact" role="status"></span>
      <button class="link-btn" type="button" data-defaults>Restore defaults</button>
      <button type="button" class="btn small" data-close>Cancel</button>
      <button type="submit" class="btn small primary">Apply preferences</button>
    </footer>
  </form>`;
  document.body.append(dlg);
  const form = dlg.querySelector('form');
  const output = dlg.querySelector('.fp-impact');
  const draft = () => {
    const { display, ...priorities } = Object.fromEntries(new FormData(form));
    return { display, priorities };
  };
  const tasks = db.tasks.filter(isOpen);
  const gaps = taskFields();
  function impact() {
    const { priorities: next } = draft();
    const count = tasks.filter(t => gaps(t, next).some(g => g.level === 'essential')).length;
    output.textContent = `${count} of ${tasks.length} open cards ${count === 1 ? 'needs' : 'need'} an essential field`;
  }
  let saving = false;
  function close() {
    if (saving) return;
    dlg.close();
    dlg.remove();
    if (origin?.isConnected) origin.focus({ preventScroll: true });
    for (const [node, x, y] of scroll) node.scrollTo({ left: x, top: y, behavior: 'instant' });
  }
  dlg.onkeydown = e => e.stopPropagation(); // no application shortcuts over the dialog
  dlg.oncancel = e => { e.preventDefault(); close(); };
  dlg.querySelectorAll('[data-close]').forEach(b => { b.onclick = close; });
  let outside = false;
  dlg.onpointerdown = e => { outside = e.target === dlg; };
  dlg.onclick = e => { if (outside && e.target === dlg) close(); };
  form.onchange = e => { if (e.target.name !== 'display') impact(); };
  form.querySelector('[data-defaults]').onclick = () => {
    form.elements.namedItem('display').value = 'words';
    for (const [k, v] of Object.entries(FIELD_DEFAULTS)) form.elements.namedItem(k).value = v;
    impact();
  };
  form.onsubmit = async e => {
    e.preventDefault();
    if (saving) return;
    saving = true;
    const next = draft();
    form.querySelectorAll('button,input').forEach(b => { b.disabled = true; });
    output.textContent = 'Saving…';
    try {
      // A display-only edit must leave every field priority untouched.
      const changes = {};
      if (next.display !== display) changes.field_label_display = next.display;
      if (Object.keys(current).some(k => next.priorities[k] !== current[k])) changes.field_preferences = next.priorities;
      if (Object.keys(changes).length) await saveSettings(changes, { quiet: true });
    } catch {
      form.querySelectorAll('button,input').forEach(b => { b.disabled = false; });
      output.textContent = 'Couldn’t save preferences. Try again.';
      return;
    } finally { saving = false; }
    close();
    document.dispatchEvent(new Event('fieldpreferenceschange'));
    onSaved();
    toast('Field preferences saved');
  };
  impact();
  dlg.showModal();
  const target = dlg.querySelector('.fp-target input:checked');
  if (target) {
    target.focus({ preventScroll: true });
    target.closest('.fp-row').scrollIntoView({ block: 'center', behavior: 'instant' });
  }
}
