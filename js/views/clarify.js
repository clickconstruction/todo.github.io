// Clarify (Process Inbox): one item at a time, one decision each. 1 Next action · 2 Do it now
// (2-minute timer) · 3 Delegate · 4 Project · 5 Someday · 6 Tickler · 7 Trash · 8 Reference · 9 Slipbox,
// in three rows by the question they answer (do something · not now · not an action). On a wide screen
// the item sits on the left and the decision on the right. A suggestion is one press (the button, or ⏎):
// Claude's, when it has drafted one on the item (tasks.suggestion, js/inbox-suggestion.js; items with one
// come first, Dismiss takes it down, and a prompt to draft the rest is a copy away), else a project and tags
// from similar items (the app's own, and it says so). c copies the item for Claude, C offers the asks.
// Every decision can be undone (↶), and Skip leaves an item for later in this session.
// The title is edited where it stands: a click turns it into a field of the same size (see "the title" below).
import { db, app, sb, run, syncRow, esc, byId, isOpen, taskSort, tagsFor, toast, tagLabel } from '../state.js';
import { startOfToday, addDays, fmtDate, atDefaultTime } from '../dates.js';
import { saveTask, setLinks, convertToProject, capture, afterTaskWrite } from '../data.js';
import { titleHtml } from '../rows.js';
import { tagPickerHtml, wireTagPicker } from '../editors/tagPicker.js';
import { attachmentsFor, signedUrl } from '../editors/attachField.js';
import { ENERGY, isTickled, returnedFromTickler, suggestFor, makeSomeday, fileToReference, topics, saveReference, dayKey, somedayCategories, delegate, tickle, archiveContact } from '../gtd.js';
import { openDelegate, openTickle } from '../editors/gtd.js';
import { openReview } from './weekly.js';
import { gainOf, isWeak } from '../gain.js';
import { copyWithPairing, PAIR_MINUTES } from '../pairing.js';
import { hasRevision, pendingSuggestion, suggestionWords, DRAFT_PROMPT } from '../inbox-suggestion.js';
// Revitalize is the default. [data-clarify="classic"] switches to the original
// one-press workflow. 1–9 still choose classic decisions. Enter in a draft
// never files it. A revision always returns to the explicit review.
import { renderRevitalize, mountRevitalize, undoRevision, refreshDirty, guardDraft, revKey } from '../revitalize/card.js';
import { sourceButton } from '../folders.js';

export const CHOICES = [
  ['next', 'Next action', 'I’ll do it'],
  ['now', 'Do it now', 'under 2 min'],
  ['delegate', 'Delegate', 'someone else'],
  ['project', 'Project', 'several steps'],
  ['someday', 'Someday', 'maybe later'],
  ['tickler', 'Tickler', 'remind me on a day'],
  ['trash', 'Trash', 'not needed'],
  ['reference', 'Reference', 'just information'],
  ['slipbox', 'Slipbox', 'an idea to think with'],
];
// The choices by the question they answer; the keys stay 1–9 in CHOICES order.
const GROUPS = [['Do something', 'it leads to an action', ['next', 'now', 'delegate', 'project']], ['Not now', 'keep it, out of the way', ['someday', 'tickler']], ['Not an action', 'nothing to do', ['trash', 'reference', 'slipbox']]];
// Columns an undo puts back.
const COLS = ['in_inbox', 'project_id', 'parent_id', 'completed_at', 'dropped_at', 'completion_note', 'planned_at', 'defer_at', 'flagged', 'energy', 'waiting_on', 'follow_up_at', 'delegated_at', 'agenda_for', 'tickler', 'reference_id', 'suggestion'];

const state = () => (app.clarify ||= { skipped: new Set(), history: [], mode: null, counts: {}, done: 0 });
// Items Claude has drafted a suggestion on come first: they are one press each.
export const clarifyQueue = () => db.tasks.filter((t) => t.in_inbox && !t.parent_id && isOpen(t) && !isTickled(t)).sort((a, b) => ((pendingSuggestion(b) ? 1 : 0) - (pendingSuggestion(a) ? 1 : 0)) || taskSort(a, b));
// The item on screen stays until it is decided or skipped: a suggestion arriving or being dismissed elsewhere
// in the queue never swaps it out from under you.
const current = () => {
  const s = state();
  const q = clarifyQueue().filter((t) => !s.skipped.has(t.id));
  const t = (s.currentId && q.find((x) => x.id === s.currentId)) || q[0] || null;
  s.currentId = t ? t.id : null;
  return t;
};

// ---------- the title, edited where it stands ----------
// A click on the title (or ⏎ / Space with it in focus) swaps it for a field in the same place, with the same type
// and wrapping, so nothing on the card moves; a click on a link in it still opens the link. ⏎ or leaving the field
// saves, Esc puts the old title back, and an empty one is never saved. While it is open it lives in state().title
// ({ id, value, start, end, focused }): every draw reads the live field first and puts its text, caret and focus
// back after (as the mind sweep does for its box, v162), so a live update or another save never throws away what
// was typed. Only the title's own element is swapped on open and close, never the view: a title saved by leaving
// the field for a button must not redraw the button between its press and its click (v128).
const titleBox = () => document.querySelector('[data-cl-title-edit]');
const titleBlock = (t) => {
  const e = state().title;
  if (e && e.id === t.id) return `<b class="cl-title editing" data-value="${esc(e.value)}"><textarea data-cl-title-edit="${t.id}" rows="1" aria-label="Title" autocomplete="off" spellcheck="true" enterkeyhint="done">${esc(e.value)}</textarea></b>`;
  return `<b class="cl-title" data-cl-title="${t.id}" role="button" tabindex="0" title="Click to edit the title">${titleHtml(t.title)}</b>`;
};
function rememberTitle() {
  const e = state().title; const el = titleBox();
  if (e && el) Object.assign(e, { value: el.value, start: el.selectionStart, end: el.selectionEnd, focused: document.activeElement === el });
}
function focusTitle() {
  const e = state().title; const el = titleBox();
  if (!e || !el || !e.focused) return;
  el.focus({ preventScroll: true });
  try { el.setSelectionRange(e.start ?? e.value.length, e.end ?? e.value.length); } catch { /* not a text field */ }
}
function drawTitle(t) {
  const el = document.querySelector('.cl-item .cl-title');
  if (!el) return;
  el.outerHTML = titleBlock(t);
  focusTitle();
}
function openTitle(id, sel) {
  const t = current();
  if (!t || t.id !== id || state().title) return;
  const end = t.title.length;
  state().title = { id, value: t.title, start: sel ? sel[0] : end, end: sel ? sel[1] : end, focused: true };
  drawTitle(t);
}
// Where in the title a click landed, or what was selected in it, so the caret starts there. A link stands for its
// whole URL, so with one in the title the places don't line up and the caret goes to the end.
function placeIn(el, e) {
  if (el.querySelector('a')) return null;
  const sel = getSelection();
  if (sel && !sel.isCollapsed && sel.anchorNode && sel.anchorNode.nodeType === 3 && sel.anchorNode === sel.focusNode && el.contains(sel.anchorNode)) return [Math.min(sel.anchorOffset, sel.focusOffset), Math.max(sel.anchorOffset, sel.focusOffset)];
  const p = document.caretPositionFromPoint ? document.caretPositionFromPoint(e.clientX, e.clientY) : null;
  const r = !p && document.caretRangeFromPoint ? document.caretRangeFromPoint(e.clientX, e.clientY) : null;
  const node = p ? p.offsetNode : r && r.startContainer;
  const at = p ? p.offset : r && r.startOffset;
  return node && node.nodeType === 3 && el.contains(node) ? [at, at] : null;
}
// A press in progress: a draw between its down and its up would lose the click (v128).
let pressed = false;
document.addEventListener('pointerdown', () => { pressed = true; }, true);
['pointerup', 'pointercancel'].forEach((n) => document.addEventListener(n, () => { pressed = false; }, true));
const afterPress = () => new Promise((done) => { let n = 0; const look = () => (pressed && n++ < 60 ? setTimeout(look, 30) : setTimeout(done, 0)); look(); });
// A title on its way to the server. A decision waits for it, so the row a decision gets back never crosses it.
let titleSave = null;
async function closeTitle(save) {
  const s = state(); const e = s.title;
  if (!e) return;
  const el = titleBox();
  const value = (el ? el.value : e.value).replace(/\s+/g, ' ').trim();
  s.title = null;
  const t = byId(db.tasks, e.id);
  if (!t) return;
  if (!save || !value || value === t.title) {
    drawTitle(t);
    if (save && !value) toast('A title can’t be empty, so it stays as it was');
    return;
  }
  const old = t.title;
  const panelTitle = () => { const f = document.querySelector(`#inspector form[data-inspector-task="${t.id}"]`); return f && f.elements.title; };
  const inPanel = (from, to) => { const f = panelTitle(); if (f && f.value === from) { f.value = to; if (f.form.fitTitle) f.form.fitTitle(); } }; // the panel's own field, when it shows this card and is untouched
  t.title = value; // shown at once; the row that comes back settles it
  drawTitle(t);
  inPanel(old, value);
  const job = (async () => {
    try {
      const [row] = await run(sb.from('tasks').update({ title: value }).eq('id', t.id).select());
      syncRow('tasks', t, row);
      await afterTaskWrite(row);
    } catch { // run() has said why; the old title is back and the field is open again with what was typed
      (byId(db.tasks, t.id) || t).title = old;
      inPanel(value, old);
      const now = current();
      if (now && now.id === t.id && !state().title) state().title = { id: t.id, value, start: value.length, end: value.length, focused: document.activeElement === document.body };
    }
  })();
  titleSave = job;
  await job;
  if (titleSave === job) titleSave = null;
  await afterPress();
  app.render();
}

function snapshot(t) {
  return { id: t.id, row: Object.fromEntries(COLS.map((k) => [k, t[k] ?? null])), tagIds: tagsFor(t.id).map((g) => g.id) };
}
// Record what an action changed so ↶ can put it back; `undo` handles anything extra it created.
function record(snap, kind, undo = null) {
  const s = state();
  s.history.push({ ...snap, kind, undo });
  s.counts[kind] = (s.counts[kind] || 0) + 1;
  s.done += 1;
  s.mode = null;
  stopTimer();
  app.render();
}

export async function undoLast() {
  if (titleSave) await titleSave;
  const s = state();
  if (s.revPending) return;
  if (s.history.at(-1)?.undo_id) return undoRevision(s);
  const h = s.history.pop();
  if (!h) return;
  const t = byId(db.tasks, h.id);
  if (h.undo) await h.undo();
  const [row] = await run(sb.from('tasks').update(h.row).eq('id', h.id).select());
  if (t) syncRow('tasks', t, row); else db.tasks.push(row);
  await setLinks('task_tags', 'taskTags', 'task_id', h.id, h.tagIds);
  s.counts[h.kind] -= 1;
  s.done -= 1;
  s.skipped.delete(h.id);
  s.currentId = h.id; // the item Undo put back is the one on screen
  s.mode = null;
  app.render();
  toast('Undone');
}

// ---------- the 2-minute timer ----------
let timer = null;
function stopTimer() { clearInterval(timer); timer = null; }
function startTimer() {
  stopTimer();
  const s = state();
  s.timerStart = Date.now();
  timer = setInterval(() => {
    const el = document.querySelector('[data-clarify-timer]');
    if (!el || s.mode !== 'now') { stopTimer(); return; }
    const left = Math.max(0, 120 - Math.floor((Date.now() - s.timerStart) / 1000));
    el.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    el.classList.toggle('over', left === 0);
  }, 250);
}

// ---------- rendering ----------
const progressBar = (n, total) => `<div class="cl-progress" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${n}" aria-label="${n} of ${total}"><i style="width:${total ? Math.round((n / total) * 100) : 100}%"></i></div>`;
const WHEN = () => [['', 'No date'], [dayKey(startOfToday()), 'Today'], [dayKey(addDays(startOfToday(), 1)), 'Tomorrow']];

function itemCard(t, revitalizing = false) {
  const inherited = !revitalizing && !t.gain?.trim() && gainOf(t, db.projects);
  const files = attachmentsFor('task_id', t.id).length;
  const meta = [`Captured ${esc(fmtDate(t.created_at))}`, returnedFromTickler(t) && '📆 from the tickler', files && `📎 ${files}`].filter(Boolean).join(' · ');
  const pics = attachmentsFor('task_id', t.id).filter((a) => a.mime.startsWith('image/')).slice(0, 4);
  return `<div class="cl-item">${revitalizing ? '<span class="rv-current">Current card</span><b class="rv-title">'+titleHtml(t.title)+'</b>' : titleBlock(t)}<span class="cl-meta">${meta}</span>
    ${pics.length ? `<div class="cl-pics">${pics.map((a) => `<img class="cl-thumb" data-cl-thumb="${esc(a.path)}" alt="${esc(a.name)}">`).join('')}</div>` : ''}
    ${t.notes ? `<p class="cl-notes">${esc(t.notes.slice(0, 400))}${t.notes.length > 400 ? '…' : ''}</p>` : ''}
    ${revitalizing ? '' : `<label class="gain-card cl-gain-row"><span class="gain-label"><span aria-hidden="true">✦</span> What do I gain?</span>
      <input type="text" data-cl-gain="${t.id}" value="${esc(t.gain || '')}" maxlength="500" placeholder="${inherited ? 'Add a card-specific gain' : 'Say it in one line, or skip'}" autocomplete="off"></label>
    ${inherited ? `<p class="hint">From ${esc(inherited.project)} · ${esc(inherited.text)}</p>` : ''}
    ${t.gain_by === 'agent' ? '<span class="chip sug" role="img" aria-label="Assistant suggestion" title="Assistant suggestion">✦</span>' : ''}
    `}
    <div class="cl-acts"><button type="button" class="btn small" data-task="${t.id}">Edit details</button>${sourceButton(t.source_link)}<button type="button" class="btn small" data-clarify="ask" title="Copy this item to paste into a chat (c). C offers the usual asks.">Ask assistant…<kbd>c</kbd></button></div></div>
    ${!revitalizing && !inherited && !t.field_skips?.includes('gain') && app.settings?.field_preferences?.gain !== 'unnecessary' && isWeak(t) ? `<div class="gain-weak cl-gain"><p>No gain written, and you’ve skipped this ${t.clarify_skips} times.</p>
      <div class="st-btns"><button class="btn small" data-cl-gain-focus>Add a gain</button><button class="btn small" data-clarify="someday">Someday</button><button class="btn small" data-clarify="trash">Drop</button></div></div>` : ''}`;
}

function nextForm(t) {
  const sug = suggestFor(t);
  const s = state();
  const projectId = s.draft?.project_id ?? (sug ? sug.project.id : (t.project_id || ''));
  const projects = db.projects.filter((p) => ['active', 'on_hold'].includes(p.status)).sort((a, b) => a.name.localeCompare(b.name));
  const when = WHEN();
  return `<form class="cl-form" data-clarify-form="next">
    <label class="field"><span class="field-label">Where does it go?</span><select name="project_id" data-create="project"><option value="">No project (single action)</option>
      ${projects.map((p) => `<option value="${p.id}" ${p.id === projectId ? 'selected' : ''}>${esc(p.name)}${sug && sug.project.id === p.id ? ' · suggested' : ''}</option>`).join('')}</select></label>
    <div class="field cl-tags">${tagPickerHtml('where can you do it?')}</div>
    <div class="field"><span class="field-label">When?</span><div class="segmented" role="radiogroup" aria-label="When">
      ${when.map(([v, l]) => `<label><input type="radio" name="when" value="${v}" ${v === '' ? 'checked' : ''}><span>${l}</span></label>`).join('')}
      <label><input type="radio" name="when" value="pick"><span>Pick date</span></label></div><input type="date" name="when_date" hidden aria-label="Planned date"></div>
    <div class="field"><span class="field-label">Energy</span><div class="segmented" role="radiogroup" aria-label="Energy">
      <label><input type="radio" name="energy" value="" checked><span>—</span></label>${ENERGY.map(([v, l]) => `<label><input type="radio" name="energy" value="${v}"><span>${l}</span></label>`).join('')}</div></div>
    <p class="form-error" data-cl-error hidden>Pick a project or a tag, so it leaves the Inbox.</p>
    <div class="cl-foot"><button type="button" class="btn" data-clarify="back">‹ Back</button>
      <span><label class="flag-pill" title="Flag"><input type="checkbox" name="flagged"><span aria-hidden="true">⚑</span><span class="sr-only">Flag</span></label>
      <button type="submit" class="btn primary">Save · next ⏎</button></span></div>
  </form>`;
}

function projectForm(t) {
  const folders = db.folders.filter((f) => !f.archived_at).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
  return `<form class="cl-form" data-clarify-form="project">
    <label>Project (the outcome)<input type="text" name="name" value="${esc(t.title)}" required autocomplete="off"></label>
    ${folders.length ? `<label>Folder<select name="folder_id"><option value="">No folder</option>${folders.map((f) => `<option value="${f.id}">${esc(f.name)}</option>`).join('')}</select></label>` : ''}
    <label>Done looks like <span class="hint">optional</span><input type="text" name="outcome" placeholder="Permit approved and posted on site" maxlength="1000" autocomplete="off"></label>
    <label>Very next action<input type="text" name="first" placeholder="e.g. Call Hiro about dates" autocomplete="off"></label>
    <p class="hint">The item becomes the project (its notes and steps come along).${db.templates && db.templates.some((x) => !x.archived_at) ? ' Or <a href="#projects">start from a template</a>.' : ''}</p>
    <div class="cl-foot"><button type="button" class="btn" data-clarify="back">‹ Back</button><button type="submit" class="btn primary">Create project ⏎</button></div>
  </form>`;
}

function referenceForm(t) {
  const sug = suggestFor(t);
  return `<form class="cl-form" data-clarify-form="reference">
    <label>Topic<input type="text" name="topic" list="cl-topics" value="${esc(sug ? sug.project.name : '')}" placeholder="Home, Smith job…" autocomplete="off">
      <datalist id="cl-topics">${topics().map((x) => `<option value="${esc(x)}">`).join('')}</datalist></label>
    <p class="hint">Filed in Reference with its notes and attachments; it leaves the Inbox.</p>
    <div class="cl-foot"><button type="button" class="btn" data-clarify="back">‹ Back</button><button type="submit" class="btn primary">File it ⏎</button></div>
  </form>`;
}

function slipboxForm(t) {
  return `<form class="cl-form" data-clarify-form="slipbox">
    <label>One idea, in your own words<input type="text" name="title" value="${esc(t.title)}" maxlength="300" autocomplete="off"></label>
    <label>Source <span class="hint">optional</span><input type="text" name="source" maxlength="500" placeholder="Book and page, article, conversation…" autocomplete="off"></label>
    <p class="hint">A fleeting note in your slipbox (its notes come too); it leaves the Inbox. Not an action: it never shows up in your lists.</p>
    <div class="cl-foot"><button type="button" class="btn" data-clarify="back">‹ Back</button><button type="submit" class="btn primary">Save to slipbox ⏎</button></div>
  </form>`;
}

function somedayForm() {
  const cats = somedayCategories();
  return `<form class="cl-form" data-clarify-form="someday">
    <div class="field"><span class="field-label">Category <span class="hint">optional</span></span><div class="segmented cl-cats" role="radiogroup" aria-label="Category">
      <label><input type="radio" name="category" value="" checked><span>None</span></label>${cats.map((g) => `<label><input type="radio" name="category" value="${esc(g.name)}"><span>${esc(g.name)}</span></label>`).join('')}</div></div>
    <label>Or a new category<input type="text" name="new_category" placeholder="Travel, Learn, Home…" maxlength="60" autocomplete="off"></label>
    <p class="hint">Parked in Someday/Maybe: out of your lists, looked at in the Weekly Review.</p>
    <div class="cl-foot"><button type="button" class="btn" data-clarify="back">‹ Back</button><button type="submit" class="btn primary">Park it ⏎</button></div>
  </form>`;
}

function nowPanel() {
  return `<div class="cl-now"><div class="cl-timer" data-clarify-timer aria-live="off">2:00</div><p class="hint">The 2-minute rule: if it takes less than two minutes, do it now.</p>
    <div class="cl-foot"><button class="btn" data-clarify="longer">Taking longer: make it an action</button><button class="btn primary" data-clarify="did-it">✓ Done ⏎</button></div></div>`;
}

// ---------- Claude's suggestion on the item ----------
const DAY = (key) => (key ? fmtDate(new Date(`${key}T00:00:00`).toISOString()) : '');
const namesFor = (s) => ({
  project: (s.project_id && (byId(db.projects, s.project_id) || {}).name) || s.project_name,
  tags: (s.tag_ids || []).map((id) => byId(db.tags, id)).filter(Boolean).map(tagLabel).concat(s.tag_ids ? [] : (s.tag_labels || [])),
  person: (s.person_id && (byId(db.people || [], s.person_id) || {}).name) || s.person_name,
  day: DAY,
});
function claudeBar(s) {
  const [what, ...rest] = suggestionWords(s, namesFor(s));
  return `<div class="cl-claude" data-cl-claude><div class="cl-claude-head"><span class="chip sug">✦ Assistant suggests</span>${s.note ? `<span class="cl-claude-note">${esc(s.note)}</span>` : ''}</div>
    <button type="button" class="cl-sug" data-clarify="submit-suggestion" title="Apply this suggestion (⏎)"><span class="cl-sug-ok" aria-hidden="true">✓</span>${esc(what)}${rest.map((x) => `<span class="chip">${esc(x)}</span>`).join('')}<kbd>⏎</kbd></button>
    <div class="cl-claude-foot"><button type="button" class="btn small" data-clarify="dismiss-suggestion">Dismiss</button><span class="hint">Or pick another choice on the right; nothing changes until you press.</span></div></div>`;
}
// How many items have one, and a prompt that asks your assistant to draft the rest.
function draftLine(queue) {
  const n = queue.filter(pendingSuggestion).length;
  const words = n ? `${n} of ${queue.length} ${n === 1 ? 'has' : 'have'} a suggestion from your assistant` : 'No suggestions from your assistant yet';
  const btn = n < queue.length ? '<button type="button" class="link-btn" data-clarify="draft-prompt" aria-haspopup="dialog">Draft my Inbox…</button>' : '';
  return `<div class="cl-draft"><span aria-hidden="true">✦</span><span>${words}</span>${btn}</div>`;
}
const KIND = { next_action: 'next', done: 'now' }; // the suggestion's decision names → the choice they count as
// Submit: the suggestion goes through the same code as the choice it names. applied_at is written in the same update
// where there is one, else right after the step succeeds (replacing the resolved_at the trigger stamps as the item
// leaves the Inbox), so a step that fails never leaves a suggestion marked applied.
async function applySuggestion(t, s) {
  const snap = snapshot(t);
  const applied = { ...s, applied_at: new Date().toISOString() };
  const stamp = async () => { const [row] = await run(sb.from('tasks').update({ suggestion: applied }).eq('id', t.id).select()); syncRow('tasks', t, row); };
  const dayIso = (key) => atDefaultTime(new Date(`${key}T00:00:00`), 'planned_at').toISOString();
  let undo = null; let msg = '';
  switch (s.decision) {
    case 'next_action': {
      const tagIds = (s.tag_ids || []).filter((id) => byId(db.tags, id));
      const project_id = s.project_id && byId(db.projects, s.project_id) ? s.project_id : null;
      if (!project_id && !tagIds.length) { toast('The suggestion names no project or tag that is still there'); return; }
      await saveTask(t, { project_id, tickler: false, suggestion: applied, ...(s.planned ? { planned_at: dayIso(s.planned) } : {}), ...(typeof s.flagged === 'boolean' ? { flagged: s.flagged } : {}), ...(s.energy ? { energy: s.energy } : {}) }, tagIds);
      msg = project_id ? `Filed in ${byId(db.projects, project_id).name}` : 'Filed as a next action';
      break;
    }
    case 'done': { const [row] = await run(sb.from('tasks').update({ completed_at: new Date().toISOString(), suggestion: applied }).eq('id', t.id).select()); syncRow('tasks', t, row); msg = 'Done'; break; }
    case 'trash': { const [row] = await run(sb.from('tasks').update({ dropped_at: new Date().toISOString(), suggestion: applied }).eq('id', t.id).select()); syncRow('tasks', t, row); msg = 'Trashed (never deleted)'; break; }
    case 'delegate': {
      const p = byId(db.people || [], s.person_id);
      if (!p) { toast('The suggestion names a person who is no longer there'); return; }
      await delegate(t, p, s.follow_up ? { followUpKey: s.follow_up } : {});
      await stamp();
      msg = `Delegated to ${p.name}`;
      break;
    }
    case 'tickler': { if (!s.date) return; await tickle(t, s.date); await stamp(); msg = `In the tickler until ${DAY(s.date)}`; break; }
    case 'someday': { await makeSomeday(t, s.category || ''); await stamp(); msg = `Parked in Someday/Maybe${s.category ? ` · ${s.category}` : ''}`; break; }
    case 'project': {
      const name = String(s.name || '').trim();
      if (name && name !== t.title) { snap.row.title = t.title; const [r] = await run(sb.from('tasks').update({ title: name }).eq('id', t.id).select()); syncRow('tasks', t, r); }
      const pid = await convertToProject(byId(db.tasks, t.id) || t);
      const p = byId(db.projects, pid);
      if (p && s.first_action) await capture(s.first_action, { project_id: p.id, in_inbox: false });
      await stamp();
      undo = async () => { if (p) { const [r] = await run(sb.from('projects').update({ status: 'dropped' }).eq('id', p.id).select()); syncRow('projects', p, r); } };
      msg = `Project “${name || t.title}” created`;
      break;
    }
    case 'reference': {
      const files = attachmentsFor('task_id', t.id).map((a) => a.id);
      const topic = String(s.topic || '').trim();
      const ref = await fileToReference(t, topic);
      const proj = db.projects.find((p) => p.name.toLowerCase() === topic.toLowerCase() && ['active', 'on_hold'].includes(p.status));
      if (proj) await saveReference(ref, { project_id: proj.id });
      await stamp();
      undo = async () => {
        await saveReference(ref, { archived_at: new Date().toISOString() });
        for (const id of files) { const a = byId(db.attachments, id); const [r] = await run(sb.from('attachments').update({ reference_id: null, task_id: t.id }).eq('id', id).select()); if (a) syncRow('attachments', a, r); }
      };
      msg = `Filed in Reference${topic ? ` · ${topic}` : ''}`;
      break;
    }
    case 'slipbox': {
      const noteId = await run(sb.rpc('slipbox_from_task', { task: t.id, title: String(s.title || '').trim() || t.title, body: t.notes || '', source: String(s.source || '').trim() }));
      const [row] = await run(sb.from('tasks').select('*').eq('id', t.id)); syncRow('tasks', t, row);
      const [note] = await run(sb.from('slipbox_notes').select('*').eq('id', noteId)); if (note) (db.slipbox ||= []).push(note);
      await stamp();
      undo = async () => { const [r] = await run(sb.from('slipbox_notes').update({ archived_at: new Date().toISOString() }).eq('id', noteId).select()); const n = byId(db.slipbox || [], noteId); if (n) syncRow('slipbox', n, r); };
      msg = 'Saved to your slipbox';
      break;
    }
    case 'reading': {
      await run(sb.rpc('reading_set', { task: t.id, state: 'up_next', rtype: s.type || null }));
      const [row] = await run(sb.from('tasks').select('*').eq('id', t.id)); syncRow('tasks', t, row);
      await stamp();
      msg = 'On Reading & watching';
      break;
    }
    default: return;
  }
  record(snap, KIND[s.decision] || s.decision, undo);
  toast(msg);
}
function openInboxPrompt() {
  const dlg = document.querySelector('#sheet2');
  dlg.innerHTML = `<form method="dialog" class="inbox-request">
    <div class="ir-head"><h2 id="ir-title">Draft my Inbox</h2><button type="button" data-ir-close aria-label="Close">×</button></div>
    <p>Copy one request and paste it into your assistant. You’ll review the suggestions here before anything changes.</p>
    <section class="ir-plain">
      <strong>Already connected or unsure?</strong>
      <p>Start here for ChatGPT, Codex or Claude. If your assistant can list your Inbox, you’re connected.</p>
      <button type="button" class="btn primary" data-copy-way="plain">Copy Inbox request</button>
      <div data-ir-manual hidden><label>Copy this request by hand<textarea rows="5" readonly></textarea></label></div>
    </section>
    <details>
      <summary>Connect Claude Code on a new computer</summary>
      <p>Use this only if Claude Code can’t access Todo Tooling. This copy includes the same request and a one-time code that expires in ${PAIR_MINUTES} minutes.</p>
      <p>Paste it into Claude Code on that computer. After setup, start a new session and paste the request again.</p>
      <button type="button" class="btn" data-copy-way="pair">Copy request with setup code</button>
    </details>
    <div class="ir-foot"><button class="btn" type="button" data-ir-close>Cancel</button></div>
  </form>`;
  const form = dlg.querySelector('.inbox-request');
  dlg.setAttribute('aria-labelledby', 'ir-title');
  const unlabel = () => {
    if (dlg.getAttribute('aria-labelledby') === 'ir-title') dlg.removeAttribute('aria-labelledby');
  };
  dlg.addEventListener('close', unlabel, { once: true });
  form.querySelectorAll('[data-ir-close]').forEach(b => { b.onclick = () => dlg.close(); });
  const plain = form.querySelector('[data-copy-way="plain"]');
  plain.onclick = async () => {
    try {
      await navigator.clipboard.writeText(DRAFT_PROMPT);
      if (form.isConnected && dlg.open) dlg.close();
      toast('Inbox request copied. Paste it into your assistant.');
    } catch {
      if (!form.isConnected || !dlg.open) return;
      form.querySelector('[data-ir-manual]').hidden = false;
      const field = form.querySelector('textarea');
      field.value = DRAFT_PROMPT;
      field.focus();
      field.select();
    }
  };
  form.querySelector('[data-copy-way="pair"]').onclick = () => { unlabel(); copyWithPairing(DRAFT_PROMPT); };
  if (!dlg.open) dlg.showModal();
  plain.focus();
}

export function viewClarify() {
  const s = state();
  drawing = true; queueMicrotask(() => { drawing = false; }); // this draw takes the open title field with it; mountClarify puts it back
  rememberTitle();
  const t = current();
  refreshDirty(s);
  if (s.title && (!t || s.title.id !== t.id || (!s.classic && !s.mode))) s.title = null;
  const remaining = clarifyQueue().filter((x) => !s.skipped.has(x.id)).length;
  const total = s.done + remaining + s.skipped.size;
  const previous = (s.revBack || []).some(id => s.skipped.has(id) && clarifyQueue().some(x => x.id === id));
  const controls = `<div class="rv-tools">
    ${previous ? '<button class="btn small" data-clarify="previous">‹ Back</button>' : ''}
    ${s.history.at(-1)?.undo_id ? '<button class="btn small" data-task="'+esc(s.history.at(-1).id)+'">View result</button>' : ''}
    ${t && !s.mode ? '<button class="btn small" data-clarify="classic">'+(s.classic ? '✦ Revitalize' : 'Classic decisions')+'</button>' : ''}
    ${t && !s.classic && !s.mode ? '<button class="btn small" data-clarify="undo" '+(s.history.length ? '' : 'disabled')+'>↶ Undo</button><button class="btn small" data-clarify="skip">Skip →</button>' : ''}
    </div>`;
  const head = `${openReview() ? '<a class="back" href="#weekly/inbox">‹ Weekly Review</a>' : ''}<div class="view-head"><h1 class="inbox">Process Inbox</h1>${controls}</div>
    <div class="cl-sub">${t ? `<b class="cl-count">${s.done + 1} of ${total}</b><span>${remaining - 1 + s.skipped.size} to go</span>` : `<span class="cl-count">${s.done} of ${total}</span>`}${progressBar(s.done, total)}</div>`;
  if (!t) {
    const c = s.counts;
    const summary = CHOICES.filter(([k]) => c[k]).map(([k, l]) => `${c[k]} ${l.toLowerCase()}`).join(' · ');
    return `${head}<div class="cl-done"><div class="cl-big">🎉</div><h2>${s.skipped.size ? `Done, except ${s.skipped.size} skipped` : 'Inbox zero'}</h2>
      ${s.done ? `<p>You clarified ${s.done} item${s.done === 1 ? '' : 's'}${summary ? `: ${summary}` : ''}.</p>` : '<p>Nothing to clarify.</p>'}
      <p>${s.skipped.size ? '<button class="btn" data-clarify="unskip">Go through the skipped ones</button> ' : ''}${s.history.length ? '<button class="btn" data-clarify="undo">↶ Undo last</button> ' : ''}${openReview() ? '<a class="btn primary" href="#weekly/inbox">Back to the Weekly Review</a>' : '<a class="btn primary" href="#inbox">Back to the Inbox</a>'}</p></div>`;
  }
  let body;
  if (s.mode === 'next') body = nextForm(t);
  else if (s.mode === 'project') body = projectForm(t);
  else if (s.mode === 'reference') body = referenceForm(t);
  else if (s.mode === 'now') body = nowPanel();
  else if (s.mode === 'someday') body = somedayForm();
  else if (s.mode === 'slipbox') body = slipboxForm(t);
  const cs = pendingSuggestion(t);
  const sug = s.mode || cs ? null : suggestFor(t);
  if (!s.mode) {
    const choice = (k) => { const i = CHOICES.findIndex(([x]) => x === k); const [, l, sub] = CHOICES[i]; return `<button class="cl-choice ${i === 0 ? 'pri' : ''} ${k === 'trash' ? 'warn' : ''}" data-clarify="${k}"><kbd>${i + 1}</kbd><span class="cl-ct"><b>${l}</b><span>${sub}</span></span></button>`; };
    body = `<div class="cl-qrow"><p class="cl-q">${sug || cs ? 'Or, what is it?' : 'What is it?'}</p><span class="hint cl-keys">1–9 choose</span></div>
      ${GROUPS.map(([label, hint, keys]) => `<div class="cl-glabel">${label}<span>${hint}</span></div><div class="cl-grid">${keys.map(choice).join('')}</div>`).join('')}`;
  }
  // The suggestion is one press: the button files it (⏎ does too) with the project and tags it names.
  // It is the app's own (suggestFor: similar items already filed, else a project its words name), and says so,
  // since the line above it speaks of Claude's.
  const sugBtn = sug ? `<div class="cl-own" data-cl-own><div class="cl-claude-head"><span class="chip">The app suggests</span><span>${sug.via ? 'going by its words' : 'going by similar items you’ve filed'}</span></div>
    <button type="button" class="cl-sug" data-clarify="suggested" title="File it with this project and these tags (⏎)"><span class="cl-sug-ok" aria-hidden="true">✓</span>File it as suggested<span class="chip">${esc(sug.project.name)}</span>${sug.tags.map((g) => `<span class="chip">${esc(tagLabel(g))}</span>`).join('')}<kbd>⏎</kbd></button></div>` : '';
  const modern = !s.classic && !s.mode;
  const rev = modern ? renderRevitalize(s, t) : '';
  const legacy = hasRevision(cs) ? (modern ? '' : '<button class="btn" data-clarify="classic">Review proposed changes</button>') : cs ? claudeBar(cs) : sugBtn;
  if (modern) {
    const quick = guardDraft(s, t) || !cs ? '' : legacy;
    return `${head}<div class="cl-stage rv-stage"><div class="cl-cols"><div class="cl-left">
      ${itemCard(t,true)}${quick}
      </div><div class="cl-right">${rev}</div></div></div>
      <div class="rv-more"><span class="hint">1–9 Classic decisions · S skip · Z undo</span>
      ${draftLine(clarifyQueue().filter((x) => !s.skipped.has(x.id)))}</div>`;
  }
  return `${head}${draftLine(clarifyQueue().filter((x) => !s.skipped.has(x.id)))}<div class="cl-stage"><div class="cl-cols"><div class="cl-left">${itemCard(t)}${legacy}</div><div class="cl-right">${body}</div></div></div>
    <div class="cl-bar"><button class="btn small" data-clarify="undo" ${s.history.length ? '' : 'disabled'}>↶ Undo</button><span class="hint cl-keys">1–9 choose · ⏎ save · Esc back</span><button class="btn small" data-clarify="skip">Skip →</button></div>`;
}

// After render: wire the next-action form's tag chips (prefilled from the suggestion).
let drawing = false;
export function mountClarify() {
  const s = state();
  drawing = false;
  if (document.querySelector('[data-rv-card]')) mountRevitalize(s);
  document.querySelectorAll('[data-cl-thumb]').forEach(async (img) => { try { img.src = await signedUrl(img.dataset.clThumb); } catch { img.remove(); } });
  const form = document.querySelector('[data-clarify-form="next"]');
  if (form) {
    const t = current();
    const sug = t && suggestFor(t);
    const initial = s.draft?.tagIds || (t ? tagsFor(t.id).map((g) => g.id) : []);
    s.pickTags = wireTagPicker(form, initial.length ? initial : sug ? sug.tags.map((g) => g.id) : []);
    form.addEventListener('change', () => { form.elements.when_date.hidden = form.elements.when.value !== 'pick'; });
    if (s.draft?.flagged) form.elements.flagged.checked = true;
    s.draft = null;
  }
  const first = document.querySelector('.cl-form input[type=text]');
  if (s.title && s.title.focused) focusTitle(); // the title was being typed in: the caret goes back there, not to the form
  else if (first && !matchMedia('(pointer: coarse)').matches) first.focus();
  if (s.mode === 'now' && !timer) startTimer();
}

// ---------- decisions ----------
async function submitForm(form) {
  if (titleSave) await titleSave;
  const t = current();
  if (!t) return;
  const s = state();
  const snap = snapshot(t);
  const kind = form.dataset.clarifyForm;
  if (kind === 'next') {
    const f = new FormData(form);
    const tagIds = s.pickTags ? s.pickTags() : [];
    const project_id = f.get('project_id') || null;
    if (!project_id && !tagIds.length) { form.querySelector('[data-cl-error]').hidden = false; return; }
    const whenV = f.get('when') === 'pick' ? f.get('when_date') : f.get('when');
    await saveTask(t, { project_id, flagged: f.get('flagged') === 'on', energy: f.get('energy') || null, tickler: false, planned_at: whenV ? atDefaultTime(new Date(`${whenV}T00:00:00`), 'planned_at').toISOString() : t.planned_at || null }, tagIds);
    record(snap, 'next');
  } else if (kind === 'project') {
    const f = new FormData(form);
    const name = String(f.get('name') || '').trim();
    if (!name) return;
    if (name !== t.title) { snap.row.title = t.title; const [r] = await run(sb.from('tasks').update({ title: name }).eq('id', t.id).select()); syncRow('tasks', t, r); }
    const pid = await convertToProject(byId(db.tasks, t.id) || t);
    const p = byId(db.projects, pid);
    const extra = { ...(f.get('folder_id') ? { folder_id: f.get('folder_id') } : {}), ...(String(f.get('outcome') || '').trim() ? { outcome: String(f.get('outcome')).trim() } : {}) };
    if (p && Object.keys(extra).length) { const [r] = await run(sb.from('projects').update(extra).eq('id', p.id).select()); syncRow('projects', p, r); }
    const first = String(f.get('first') || '').trim();
    if (p && first) await capture(first, { project_id: p.id, in_inbox: false });
    record(snap, 'project', async () => {
      if (p) { const [r] = await run(sb.from('projects').update({ status: 'dropped' }).eq('id', p.id).select()); syncRow('projects', p, r); }
    });
    toast(`Project “${name}” created`, [{ label: 'Plan it', run: () => { location.hash = `#plan/${pid}`; } }, { label: 'Open', run: () => { location.hash = `#project/${pid}`; } }]);
  } else if (kind === 'someday') {
    const f = new FormData(form);
    const category = String(f.get('new_category') || '').trim() || String(f.get('category') || '');
    await makeSomeday(t, category);
    toast(`Parked in Someday/Maybe${category ? ` · ${category}` : ''}`);
    record(snap, 'someday');
  } else if (kind === 'slipbox') {
    const f = new FormData(form);
    const noteId = await run(sb.rpc('slipbox_from_task', { task: t.id, title: String(f.get('title') || '').trim() || t.title, body: t.notes || '', source: String(f.get('source') || '').trim() }));
    const [row] = await run(sb.from('tasks').select('*').eq('id', t.id)); syncRow('tasks', t, row);
    const [note] = await run(sb.from('slipbox_notes').select('*').eq('id', noteId)); if (note) (db.slipbox ||= []).push(note);
    record(snap, 'slipbox', async () => {
      const [r] = await run(sb.from('slipbox_notes').update({ archived_at: new Date().toISOString() }).eq('id', noteId).select());
      const n = byId(db.slipbox || [], noteId); if (n) syncRow('slipbox', n, r);
    });
    toast('Saved to your slipbox', [{ label: 'Open', run: () => { location.hash = `#slipbox/${noteId}`; } }]);
  } else if (kind === 'reference') {
    const topic = String(new FormData(form).get('topic') || '').trim();
    const files = attachmentsFor('task_id', t.id).map((a) => a.id);
    const ref = await fileToReference(t, topic);
    const proj = db.projects.find((p) => p.name.toLowerCase() === topic.toLowerCase() && ['active', 'on_hold'].includes(p.status));
    if (proj) await saveReference(ref, { project_id: proj.id });
    record(snap, 'reference', async () => {
      await saveReference(ref, { archived_at: new Date().toISOString() });
      for (const id of files) { const a = byId(db.attachments, id); const [r] = await run(sb.from('attachments').update({ reference_id: null, task_id: t.id }).eq('id', id).select()); if (a) syncRow('attachments', a, r); }
    });
    toast(`Filed in Reference${topic ? ` · ${topic}` : ''}`, [{ label: 'Open', run: () => { location.hash = `#reference/${ref.id}`; } }]);
  }
}

export async function clarifyAction(action) {
  if (titleSave) await titleSave;
  if (action === 'ask' || action === 'asks') { // ask: the card copied at once (c); asks: the sheet of the usual asks (C)
    const t = current();
    if (t) { const A = await import('../ask-claude.js'); if (action === 'ask') A.copyAsk(t, 'card'); else A.openAskClaude(t); }
    return;
  }
  const s = state();
  const t = current();
  if (s.revPending) return;
  if (action === 'previous') {
    while (s.revBack?.length) {
      const id = s.revBack.pop();
      if (!s.skipped.has(id) || !clarifyQueue().some(x => x.id === id)) continue;
      s.skipped.delete(id); s.currentId = id; s.mode = null; stopTimer(); app.render(); break;
    }
    return;
  }
  if (t && guardDraft(s,t) && !['skip','undo','unskip','draft-prompt'].includes(action)) {
    toast('Apply or discard your Revitalize changes first. Skip keeps them for later.'); return;
  }
  if (action === 'classic') { s.classic = !s.classic; s.mode = null; app.render(); return; }
  if (action === 'undo') return undoLast();
  if (action === 'unskip') { s.skipped.clear(); s.revBack = []; app.render(); return; }
  if (!t) return;
  const snap = snapshot(t);
  switch (action) {
    case 'next': s.mode = 'next'; break;
    case 'suggested': { // one press: the project and tags the suggestion names
      const sug = suggestFor(t);
      if (!sug) { s.mode = 'next'; break; }
      await saveTask(t, { project_id: sug.project.id, tickler: false }, sug.tags.map((g) => g.id));
      record(snap, 'next');
      toast(`Filed in ${sug.project.name}`);
      return;
    }
    case 'submit-suggestion': { const cs = pendingSuggestion(t); if (!cs || hasRevision(cs)) break; await applySuggestion(t, cs); return; }
    case 'dismiss-suggestion': {
      const cs = pendingSuggestion(t); if (!cs) break;
      const [row] = await run(sb.from('tasks').update({ suggestion: { ...cs, resolved_at: new Date().toISOString(), dismissed: true } }).eq('id', t.id).select()); syncRow('tasks', t, row);
      toast('Suggestion dismissed', [{ label: 'Undo', run: async () => { const [r] = await run(sb.from('tasks').update({ suggestion: cs }).eq('id', t.id).select()); syncRow('tasks', t, r); app.render(); } }]);
      break;
    }
    case 'draft-prompt': openInboxPrompt(); return;
    case 'project': s.mode = 'project'; break;
    case 'reference': s.mode = 'reference'; break;
    case 'now': s.mode = 'now'; s.timerStart = Date.now(); stopTimer(); break;
    case 'back': s.mode = null; stopTimer(); break;
    case 'skip': {
      (s.revBack ||= []).push(t.id);
      s.skipped.add(t.id); s.mode = null; stopTimer();
      if (!guardDraft(s,t)) run(sb.from('tasks').update({ clarify_skips: (t.clarify_skips || 0) + 1 }).eq('id', t.id).select()).then(([row]) => syncRow('tasks', t, row)).catch(() => {});
      break;
    }
    case 'longer': s.mode = 'next'; stopTimer(); break;
    case 'did-it': {
      const [row] = await run(sb.from('tasks').update({ completed_at: new Date().toISOString() }).eq('id', t.id).select());
      syncRow('tasks', t, row);
      return record(snap, 'now');
    }
    case 'delegate': return openDelegate(t, { onDone: (p, contact) => record(snap, 'delegate', contact ? () => archiveContact(contact) : null) });
    case 'tickler': return openTickle(t, { onDone: () => record(snap, 'tickler') });
    case 'someday': s.mode = 'someday'; break;
    case 'slipbox': s.mode = 'slipbox'; break;
    case 'trash': {
      const [row] = await run(sb.from('tasks').update({ dropped_at: new Date().toISOString() }).eq('id', t.id).select());
      syncRow('tasks', t, row);
      return record(snap, 'trash');
    }
    default: return;
  }
  app.render();
}

export function onClarifySubmit(e) {
  const form = e.target.closest('[data-clarify-form]');
  if (!form) return false;
  e.preventDefault();
  submitForm(form);
  return true;
}

// Keys while clarifying: 1–9 choose, ⏎ save/done, Esc back, s/→ skip, z/u undo.
export function clarifyKey(e) {
  if (!location.hash.startsWith('#clarify')) return false;
  // The title's own keys come first: ⏎ saves it (it never presses the suggestion), Esc puts the old one back.
  const box = titleBox();
  if (box && document.activeElement === box) {
    if (e.isComposing || e.keyCode === 229) return false;
    if (e.key === 'Enter') { e.preventDefault(); closeTitle(true); return true; }
    if (e.key === 'Escape') { e.preventDefault(); closeTitle(false); return true; }
    return false; // typing: every other key sleeps
  }
  if (revKey(e,state())) return true;
  if (e.metaKey || e.ctrlKey || e.altKey) return false;
  if (document.querySelector('#sheet').open || document.querySelector('#sheet2').open) return false;
  const shown = document.activeElement.closest && document.activeElement.closest('[data-cl-title]');
  if (shown && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openTitle(shown.dataset.clTitle); return true; }
  const s = state();
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && document.activeElement.type !== 'radio' && document.activeElement.type !== 'checkbox';
  if (e.key === 'Escape') { if (s.mode) { e.preventDefault(); clarifyAction('back'); return true; } return false; }
  if (e.key === 'Enter') {
    if (s.mode === 'now') { e.preventDefault(); clarifyAction('did-it'); return true; }
    if (!s.mode && !typing) { const b = document.querySelector('.cl-sug'); if (b) { e.preventDefault(); b.click(); return true; } return false; }
    const form = document.querySelector('[data-clarify-form]');
    if (form && !typing && document.activeElement.tagName !== 'BUTTON') { e.preventDefault(); form.requestSubmit(); return true; }
    return false;
  }
  if (typing) return false;
  if (!s.mode && /^[1-9]$/.test(e.key)) { e.preventDefault(); clarifyAction(CHOICES[Number(e.key) - 1][0]); return true; }
  if (e.key === 's' || e.key === 'ArrowRight') { e.preventDefault(); clarifyAction('skip'); return true; }
  if (e.key === 'C') { e.preventDefault(); clarifyAction('asks'); return true; }
  if (e.key === 'c') { e.preventDefault(); clarifyAction('ask'); return true; }
  if (e.key === 'z' || e.key === 'u') { e.preventDefault(); clarifyAction('undo'); return true; }
  return false;
}

// The title: a click opens it (a link in it stays a link), the field grows with its text, and leaving it saves.
document.addEventListener('click', (e) => {
  const el = e.target.closest && e.target.closest('[data-cl-title]');
  if (el && !e.target.closest('a')) openTitle(el.dataset.clTitle, placeIn(el, e));
});
document.addEventListener('input', (e) => {
  const el = e.target.closest && e.target.closest('[data-cl-title-edit]');
  if (!el) return;
  if (/[\r\n]/.test(el.value)) { const at = el.selectionStart; el.value = el.value.replace(/[\r\n]+/g, ' '); el.setSelectionRange(at, at); } // a title is one line; a pasted break is a space
  el.parentElement.dataset.value = el.value; // the hidden copy that gives the field its height
});
document.addEventListener('focusout', (e) => {
  const el = e.target.closest && e.target.closest('[data-cl-title-edit]');
  // Not when a draw took the field (the new one gets its text), nor when only the window lost focus: still typing.
  if (!el || drawing || !el.isConnected || document.activeElement === el) return;
  closeTitle(true);
});
// Leaving the page with the field open (Back, a link) saves it too; this runs before the draw that follows.
window.addEventListener('hashchange', () => { if (titleBox() && !location.hash.startsWith('#clarify')) closeTitle(true); });

// The gain on the item card saves as you leave the field (Enter too); a suggestion you touch becomes yours.
document.addEventListener('change', async (e) => {
  const el = e.target.closest && e.target.closest('[data-cl-gain]');
  if (!el) return;
  if (titleSave) await titleSave;
  const t = byId(db.tasks, el.dataset.clGain);
  if (!t) return;
  const gain = el.value.trim().slice(0, 500);
  if (gain === (t.gain || '') && t.gain_by !== 'agent') return;
  const [row] = await run(sb.from('tasks').update({ gain, gain_by: null }).eq('id', t.id).select());
  syncRow('tasks', t, row);
  app.render();
});
document.addEventListener('keydown', (e) => {
  const el = e.target.closest && e.target.closest('[data-cl-gain]');
  if (el && e.key === 'Enter') { e.preventDefault(); el.blur(); }
});
document.addEventListener('click', (e) => {
  if (e.target.closest && e.target.closest('[data-cl-gain-focus]')) { const i = document.querySelector('[data-cl-gain]'); if (i) i.focus(); }
});
