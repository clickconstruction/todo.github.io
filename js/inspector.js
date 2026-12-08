// Desktop inspector (≥1100px): a right-hand panel that edits the selected action or
// project in place. Phones and narrower windows keep using the pop-up sheet.
import { db, app, $, byId } from './state.js';
import { renderTaskInspector } from './editors/task.js';
import { renderProjectInspector } from './editors/project.js';
import { toggleCompleted } from './data.js';

const WIDE = window.matchMedia('(min-width: 1100px)');
// Tests can pin the mode (dev/smoke.js): __forceWide / __forceSheet.
export const isWide = () => (window.__forceWide ? true : window.__forceSheet ? false : WIDE.matches);
const panel = () => $('#inspector');

export function select(type, id) {
  const form = panel() && $('form', panel());
  const flush = form && form.flushSave ? form.flushSave() : null; // don't lose pending edits
  app.selected = { type, id };
  Promise.resolve(flush).then(() => { highlight(); renderInspector(true); });
}

export function clearSelection() {
  app.selected = null;
  highlight();
  renderInspector(true);
}

function highlight() {
  document.querySelectorAll('#view .row.selected').forEach((el) => el.classList.remove('selected'));
  const s = app.selected;
  if (s && s.type === 'task') {
    const row = document.querySelector(`#view [data-task="${s.id}"]`);
    if (row) row.classList.add('selected');
  }
}

// Current project page, if any (its project shows in the inspector when nothing is selected).
const pageProject = () => {
  const [view, id] = location.hash.slice(1).split('/');
  return view === 'project' || view === 'review' ? byId(db.projects, id || (app.review && app.review.current)) : null;
};

// Identifies what the panel is showing; the editors update it after their own saves.
export const inspectorKey = (type, row) => `${type}:${row.id}:${row.updated_at}`;

// Re-render after data changes, but never while the user is typing in the panel.
export function renderInspector(force = false) {
  const el = panel();
  if (!el) return;
  const s = app.selected;
  const task = s && s.type === 'task' && byId(db.tasks, s.id);
  const project = s && s.type === 'project' ? byId(db.projects, s.id) : !task && pageProject();
  // The panel only takes room when it has something to show; otherwise the list gets the width.
  const show = isWide() && !!(task || project);
  el.hidden = !show;
  document.body.classList.toggle('has-inspector', show);
  if (!show) { el.dataset.key = 'none'; el.innerHTML = ''; highlight(); return; }
  // Skip while typing in the panel, or while the panel's own save is re-rendering the app.
  if (!force && (el.contains(document.activeElement) || el.dataset.saving)) { highlight(); return; }
  const key = task ? inspectorKey('t', task) : project ? inspectorKey('p', project) : 'none';
  if (!force && el.dataset.key === key) { highlight(); return; }
  el.dataset.key = key;
  if (task) renderTaskInspector(el, task);
  else renderProjectInspector(el, project);
  highlight();
}

// ↑/↓ move the selection through the visible rows.
export function moveSelection(dir) {
  const rows = [...document.querySelectorAll('#view [data-task]')];
  if (!rows.length) return;
  const cur = app.selected && app.selected.type === 'task' ? rows.findIndex((r) => r.dataset.task === app.selected.id) : -1;
  const next = rows[Math.min(rows.length - 1, Math.max(0, cur + dir))];
  select('task', next.dataset.task);
  next.scrollIntoView({ block: 'nearest' });
}

// The check beside the title. The panel sits outside #view, so the click handler for rows (CLICKS in
// js/main.js) never hears it: it is pressed here and goes the same way, toggleCompleted. What was typed in
// the panel is saved first, and the panel is drawn again by force, because the pressed button holds the
// focus and an ordinary draw leaves a panel with the focus in it alone.
document.addEventListener('click', async (e) => {
  const b = e.target.closest && e.target.closest('#inspector [data-check]');
  if (!b || b.disabled) return;
  b.disabled = true; // one press, one change
  try {
    const form = b.closest('form');
    if (form && form.flushSave) await form.flushSave();
    const t = byId(db.tasks, b.dataset.check);
    if (t) await toggleCompleted(t);
  } finally {
    b.disabled = false;
    renderInspector(true);
  }
});

WIDE.addEventListener('change', () => renderInspector(true));
