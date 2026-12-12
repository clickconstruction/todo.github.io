// The sheet for one thing on the shelf, in two panes as the Delegate dialog has (stacked on a phone, the
// left one on top). Left, where it stands: its shape and name, the three stages as buttons (each with the
// day it was reached, "skipped" or "not yet"; a press moves it, which is the way without a drag), when it was
// last worked on, its project with its next action, and its dated history folded away. Right, what you
// decide and keep: the two questions, where its files are (device · path), the people on its project, notes.
// It saves as you type; Done only closes, and "Take off the shelf" puts the item away (nothing is deleted).
//
// With a project attached, the two answers and the notes are the project's own fields (its "What do I
// gain?", its cost to build, its notes), and the people are the project's people: the shelf holds no copy.
// Files: a browser hands a page only the name of a dropped folder, so the drop fills in the name, the
// device is the name this browser was given once, the path is proposed and the person confirms. Nothing is
// uploaded, and the sheet says so.
import { db, app, $, esc, byId, openSheet, ask, toast, isOpen } from '../state.js';
import { nextAction } from '../availability.js';
import * as R from '../shelf-rules.js';
import { readItem, projectOf, filesOf, linesOf, nameOf, saveItem, saveAnswers, moveItem, unmove, putAway, attachProject, detachProject, makeProject, logWork, redateLine, addFile, putFileAway,
  deviceName, setDeviceName, knownDevices, deviceHint, itemOfProject, isLiveProject, shapeSvg } from '../shelf.js';
import { folderButton, isMac, todoFolder, shortPath } from '../folders.js';
import { peopleOn, livePeople, onProject, putOnProject, takeOffProject, setProjectRole, personNamed, initials } from '../gtd.js';
import { fmtDate } from '../dates.js';

let open = null; // { id, flash, hist, drop, timer, saving }
const item = () => (open ? byId(db.shelfItems || [], open.id) : null);
const form = () => $('#sheet form.sf-item');
// A day in the middle of a sentence: "since today", "since Nov 4".
const day = (iso) => { const w = fmtDate(iso); return /^(Today|Yesterday|Tomorrow)$/.test(w) ? w.toLowerCase() : w; };
const PATH_OK = /^(~|\/|[A-Za-z]:[\\/])/;

// ----- the parts, each drawn on its own so a save never replaces the box being typed in -----
// Two panes, as the Delegate dialog has: on the left where it stands (its stage, when it was last worked on,
// its project), on the right what you decide and keep (the two questions, files, people, notes).
function stageHtml(it) {
  const cur = R.shapeIndex(it.shape);
  const word = (x) => (x.state === 'here' ? `since ${day(x.at)}` : x.state === 'reached' ? `${R.shapeIndex(x.key) < cur ? 'reached' : 'was here'} ${day(x.at)}` : x.state === 'skipped' ? 'skipped' : 'not yet');
  return `<div class="sf-stage" role="group" aria-label="Which stage it is at">${R.stagesOf(it, db.shelfLog || []).map((x) => { const s = R.shapeOf(x.key); const on = x.state === 'here';
    return `<button type="button" class="sf-stage-btn ${x.state}${on ? ' on' : ''}" data-move="${s.key}" data-state="${x.state}" aria-pressed="${on}" ${it.archived_at ? 'disabled' : ''} title="${on ? 'It is here' : `Move it here (${esc(R.stageName(s.key))}), as of today`}">${shapeSvg(s.key, 24)}<span class="sf-stage-name"><b>${s.one}</b> <span class="sf-soft">· ${esc(s.label)}</span></span><span class="sf-stage-sub">${esc(word(x))}</span></button>`; }).join('')}</div>
    ${open.flash ? `<p class="sf-flash" role="status">${esc(open.flash.text)}${open.flash.undo ? ' <button type="button" class="link-btn" data-undo>Undo</button>' : ''}</p>` : ''}`;
}
function whenHtml(it, r) {
  const { last, dust, activity } = r;
  const label = '<span class="field-label">Last worked on</span>';
  if (it.archived_at) return `<div class="sf-block sf-when">${label}<p class="sf-recency">Taken off the shelf ${esc(R.agoWords(it.archived_at))}. It keeps its answers, files and history.</p></div>`;
  const log = '<button type="button" class="btn small" data-log>+ Log progress</button>';
  if (r.waiting) return `<div class="sf-block sf-when">${label}<p class="sf-recency">Reading what was done lately…</p>${log}</div>`;
  const what = last.at ? R.whatWords(last) : '';
  const main = dust.dusty ? `<b class="sf-dustword"><span aria-hidden="true">⏳</span> Gathering dust</b> · ${last.at ? `nothing for ${esc(R.spanWords(last.since))}` : `on the shelf ${esc(R.spanWords(last.since))}, no work yet`}`
    : last.at ? `<b>${esc(R.agoWords(last.at))}</b> · ${esc(what)}`
      : `Not yet. On the shelf since ${esc(day(last.shelved))}`;
  const lately = [dust.dusty && last.at ? `Last: ${what}, ${day(last.at)}` : '', activity ? (activity.done_recent ? `${activity.done_recent} card${activity.done_recent === 1 ? '' : 's'} done this month` : 'no card done this month') : ''].filter(Boolean).join(' · ');
  return `<div class="sf-block sf-when${dust.dusty ? ' dusty' : ''}">${label}<p class="sf-recency">${main}</p>${lately ? `<p class="sf-lately">${esc(lately)}</p>` : ''}${log}</div>`;
}
function projectHtml(it, p) {
  const label = '<span class="field-label">Project</span>';
  if (p) {
    const openN = db.tasks.filter((t) => t.project_id === p.id && isOpen(t) && !t.daily).length;
    const next = nextAction(p);
    return `<div class="sf-block sf-project">${label}<p class="sf-proj-name">🗂️ <b>${esc(p.name)}</b>${p.status !== 'active' ? ` <span class="chip">${esc({ on_hold: 'On hold', completed: 'Completed', dropped: 'Dropped' }[p.status] || p.status)}</span>` : ''}</p>
      <p class="sf-proj-count">${openN ? `${openN} open card${openN === 1 ? '' : 's'}` : 'No open cards'}</p>
      <p class="sf-proj-next">${next ? `<span class="chip next">Next</span> ${esc(next.title)}` : openN ? 'No next action is available now.' : 'No next action yet.'}</p>
      <div class="sf-proj"><a class="btn small sf-proj-link" href="#project/${p.id}" data-go>Open project <span aria-hidden="true">→</span></a><button type="button" class="link-btn muted" data-detach title="The project stays as it is; this goes back to being an idea on the shelf">Detach</button></div></div>`;
  }
  if (it.project_id) return `<div class="sf-block sf-project">${label}<p class="hint">Its project is not loaded here.</p></div>`;
  return `<div class="sf-block sf-project">${label}<p class="hint sf-proj-none">None: it can stay an idea.</p><div class="sf-proj"><button type="button" class="btn small" data-attach>Attach a project</button><button type="button" class="btn small" data-make title="Makes a project of the same name, with these answers and notes">Make it a project</button></div></div>`;
}
// What the idea answered before a project was attached, where the project answers differently: shown until chosen.
function earlierHtml(it, p, q) {
  const mine = String(it[q.key] || '').trim();
  if (!p || !mine || mine === String(p[q.project] || '').trim()) return '';
  return `<p class="sf-earlier">The idea’s own answer: “${esc(mine)}” <button type="button" class="link-btn" data-use="${q.key}">Use this instead</button> <button type="button" class="link-btn" data-to-notes="${q.key}">Move it to the notes</button></p>`;
}
function answersHtml(it, p) {
  const a = R.answersOf(it, p);
  const where = { best: 'the project’s “What do I gain?”', cost: 'the project’s cost to build' };
  return R.QUESTIONS.map((q) => `<label class="sf-q-field${a[q.key] ? '' : ' open'}"><span class="sf-q-ask">${esc(q.ask)}${a[q.key] ? '' : ' <span class="sf-q-open">open</span>'}</span>
      <textarea name="${q.key}" rows="2" maxlength="500" placeholder="${esc(q.placeholder)}">${esc(a[q.key])}</textarea>${p ? `<span class="hint">Saved as ${where[q.key]}.</span>` : ''}</label>${earlierHtml(it, p, q)}`).join('');
}
function notesHtml(it, p) {
  return `<label class="sf-notes"><span class="field-label">Notes</span><textarea name="notes" rows="3" placeholder="What you know so far, where you left off…">${esc(R.answersOf(it, p).notes)}</textarea>${p ? '<span class="hint">The project’s notes.</span>' : ''}</label>`;
}
function filesHtml(it, p) {
  const here = deviceName();
  const rows = filesOf(it);
  const d = open.drop;
  // Every place has a button: 📂 opens it when it is on this Mac; a place on another device can only be copied.
  const go = (path, mine) => (mine && isMac() ? folderButton(path, { label: '📂', cls: 'icon-btn' }) : `<button type="button" class="icon-btn" data-copy-path="${esc(path)}" aria-label="Copy the path ${esc(path)}" title="Copy the path (it is on another device, so it can’t be opened from here)">📋</button>`);
  const row = (f) => `<li><span class="sf-dev${f.device ? '' : ' none'}">${esc(f.device || 'no device')}</span><span class="sf-path" title="${esc(f.path)}">${esc(shortPath(f.path))}</span>${go(f.path, f.device && f.device === here)}<button type="button" class="icon-btn" data-file-away="${f.id}" aria-label="Put this place away: ${esc(f.path)}" title="Put away (nothing on the disk is touched)">✕</button></li>`;
  return `<div class="sf-block sf-files-block"><span class="field-label">Files <span class="hint">where they are kept · nothing is uploaded</span></span>
    <ul class="sf-files">${p && p.folder_path ? `<li class="sf-file-proj"><span class="sf-dev">project’s folder</span><span class="sf-path" title="${esc(p.folder_path)}">${esc(shortPath(p.folder_path))}</span>${go(p.folder_path, true)}</li>` : ''}${rows.map(row).join('')}</ul>
    ${!rows.length && !(p && p.folder_path) ? '<p class="hint sf-files-none">No place written down yet.</p>' : ''}
    <div class="sf-drop${d ? ' got' : ''}" data-drop tabindex="0" role="group" aria-label="Add a place for its files">
      <p class="sf-drop-say">${d ? esc(d.say) : `<b>Drop a folder here</b>, or type its path. Only its name reaches this page; nothing is read or uploaded.${isMac() ? ' For the exact path: in Finder, right-click the folder, hold ⌥ and choose “Copy … as Pathname”, then paste.' : ''}`}</p>
      <div class="sf-file-form"><input type="text" name="file_path" maxlength="500" value="${esc(d ? d.path : '')}" placeholder="${esc(todoFolder() ? `${todoFolder()}/…` : '~/Documents/…')}" aria-label="Path" autocomplete="off" spellcheck="false">
        <span class="sf-on">on</span><input type="text" name="file_device" list="sf-devices" maxlength="60" value="${esc(d ? d.device : here)}" placeholder="${esc(deviceHint())}" aria-label="Device" title="The device the folder is on" autocomplete="off"><datalist id="sf-devices">${knownDevices().map((x) => `<option value="${esc(x)}">`).join('')}</datalist>
        <button type="button" class="btn small primary" data-file-add>Add</button>${d ? '<button type="button" class="btn small" data-file-clear>Clear</button>' : ''}</div>
      <p class="hint sf-device-line">${here ? `This browser is “${esc(here)}”. <button type="button" class="link-btn" data-device-rename>Rename</button>` : 'Name this device once: it is kept in this browser, and the next place you add starts with it.'}</p>
    </div></div>`;
}
function peopleHtml(it, p) {
  if (!p) return `<div class="sf-block"><span class="field-label">People</span><p class="hint sf-people-none">People belong to a project, each with a role and what you are waiting on them for. <button type="button" class="link-btn" data-make>Make it a project</button> or attach one to add them. Until then, name them in the notes.</p></div>`;
  const on = peopleOn(p.id);
  const candidates = livePeople().filter((x) => !onProject(x, p.id));
  return `<div class="sf-block"><span class="field-label">People <span class="hint">the project’s own</span></span>
    ${on.length ? `<ul class="sf-people">${on.map(({ person: x, link }) => `<li><a class="sf-person" href="#person/${x.id}" data-go><span class="av" aria-hidden="true">${esc(initials(x.name))}</span>${esc(x.name)}</a><button type="button" class="chip role chip-btn ${link.role ? '' : 'empty'}" data-role="${x.id}" title="Their role on this project">${esc(link.role || 'role…')}</button><button type="button" class="icon-btn" data-off="${x.id}" aria-label="Take ${esc(x.name)} off the project" title="Take them off the project; nothing else changes">✕</button></li>`).join('')}</ul>` : '<p class="hint">Nobody is on the project yet.</p>'}
    <select class="pick sf-add-person" data-add-person data-no-search aria-label="Put a person on the project"><option value="">+ Person</option>${candidates.map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}<option value="new">New person…</option></select></div>`;
}
// The dated lines, folded away under the left pane: the stage buttons already say the dates that matter,
// and this is where a date is corrected by hand.
function historyHtml(it) {
  const lines = linesOf(it).slice().reverse();
  return `<details class="sf-hist"${open.hist ? ' open' : ''}><summary>History <span class="hint">${lines.length} line${lines.length === 1 ? '' : 's'} · press a date to correct it</span></summary><ul class="sf-history">${lines.map((l) => `<li><button type="button" class="sf-h-date" data-when="${l.id}" title="Change the day this happened" aria-label="${esc(fmtDate(l.at))}: change the day">${esc(fmtDate(l.at))}</button><span>${esc(R.lineWords(l))}</span></li>`).join('')}</ul></details>`;
}

function html(it) {
  const p = projectOf(it);
  const r = readItem(it);
  return `<div class="sf-panes">
    <section class="sf-pane sf-pane-stand" aria-label="Where it stands">
      <span class="dg-eyebrow">Where it stands</span>
      <div class="sf-item-head"><span class="sf-head-shape" data-part="shape">${shapeSvg(it.shape, 30)}</span>${p ? `<h2 class="sf-item-name">${esc(p.name)}</h2>` : `<input type="text" class="sf-item-name" name="name" value="${esc(it.name)}" maxlength="200" aria-label="Name" autocomplete="off" required>`}</div>
      <div data-part="stage">${stageHtml(it)}</div>
      <div data-part="when">${whenHtml(it, r)}</div>
      <div data-part="project">${projectHtml(it, p)}</div>
      <div data-part="history">${historyHtml(it)}</div>
    </section>
    <section class="sf-pane sf-pane-keep" aria-label="What you decide and keep">
      <span class="dg-eyebrow">What you decide and keep <span class="save-state" aria-live="polite"></span></span>
      <div data-part="answers">${answersHtml(it, p)}</div>
      <div data-part="files">${filesHtml(it, p)}</div>
      <div data-part="people">${peopleHtml(it, p)}</div>
      <div data-part="notes">${notesHtml(it, p)}</div>
    </section></div>
    <div class="actions">${it.archived_at ? '<button type="button" class="btn" data-bring-back>Put back on the shelf</button>' : '<button type="button" class="btn" data-put-away title="Takes it off the shelf only. Its project is untouched and nothing is deleted: it keeps its answers, files and history, and can be put back.">Take off the shelf</button>'}<div class="right"><button type="submit" class="btn primary">Done</button></div></div>`;
}
const PARTS = { shape: (it) => shapeSvg(it.shape, 30), stage: (it) => stageHtml(it), when: (it, p, r) => whenHtml(it, r), project: (it, p) => projectHtml(it, p), answers: (it, p) => answersHtml(it, p), notes: (it, p) => notesHtml(it, p), files: (it, p) => filesHtml(it, p), people: (it, p) => peopleHtml(it, p), history: (it) => historyHtml(it) };
function part(...names) {
  const f = form(); const it = item();
  if (!f || !it) return;
  const p = projectOf(it); const r = readItem(it);
  names.forEach((n) => { const el = $(`[data-part="${n}"]`, f); if (el) el.innerHTML = PARTS[n](it, p, r); });
  grow();
}
function drawAll() { const f = form(); const it = item(); if (!f || !it) return; f.innerHTML = html(it); grow(); }
const grow = () => { const f = form(); if (f) f.querySelectorAll('textarea').forEach((el) => { el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight + 2, 260)}px`; }); };
// The read of what was done lately came in while the sheet was open (js/views/shelf.js calls this).
export function redrawShelfItem() { if (open && form()) part('when', 'project'); }

// ----- saving as you type -----
const said = (words) => { const f = form(); const s = f && $('.save-state', f); if (s) s.textContent = words; };
async function save() {
  if (!open) return;
  clearTimeout(open.timer); open.timer = null;
  const f = form(); const it = item();
  if (!f || !it) return;
  const val = (n) => (f.elements[n] ? f.elements[n].value : undefined);
  const name = val('name');
  const best = val('best') === undefined ? undefined : val('best').trim().slice(0, 500);
  const cost = val('cost') === undefined ? undefined : val('cost').trim().slice(0, 500);
  const notes = val('notes');
  open.saving = (open.saving || Promise.resolve()).catch(() => {}).then(async () => {
    const cur = item(); if (!cur) return;
    if (name !== undefined && name.trim() && name.trim() !== cur.name) await saveItem(cur, { name: name.trim().slice(0, 200) });
    await saveAnswers(cur, { best, cost, notes });
  });
  try { await open.saving; said('Saved ✓'); } catch { said('Not saved'); }
  if (open && form()) { markOpen(); if (!projectOf(item())) app.render(); }
}
const soon = () => { if (!open) return; clearTimeout(open.timer); said('Editing…'); open.timer = setTimeout(save, 500); };
const flush = () => (open && open.timer ? save() : (open && open.saving) || Promise.resolve());
// The "open" word beside a question, kept in step without redrawing the box being typed in.
function markOpen() {
  const f = form(); if (!f) return;
  R.QUESTIONS.forEach((q) => { const box = f.elements[q.key]; if (!box) return; const label = box.closest('.sf-q-field'); const empty = !box.value.trim(); label.classList.toggle('open', empty); const mark = $('.sf-q-open', label); if (empty && !mark) $('.sf-q-ask', label).insertAdjacentHTML('beforeend', ' <span class="sf-q-open">open</span>'); if (!empty && mark) mark.remove(); });
}

// ----- a folder dropped on the sheet: what the browser really hands over -----
// → { name, isDir, count, path, raw }. `raw` is everything the drop carried, kept on window.__sfLastDrop so
// it can be looked at; `path` is a real path only when the browser gave one (a file: link, or dropped text).
export function readDrop(dt) {
  const raw = { types: [...(dt.types || [])], items: [], uriList: '', plain: '' };
  try { raw.uriList = dt.getData('text/uri-list') || ''; } catch { /* not readable */ }
  try { raw.plain = dt.getData('text/plain') || ''; } catch { /* not readable */ }
  [...(dt.items || [])].forEach((x) => {
    if (x.kind !== 'file') { raw.items.push({ kind: x.kind, type: x.type }); return; }
    const entry = x.webkitGetAsEntry ? x.webkitGetAsEntry() : null;
    const file = x.getAsFile ? x.getAsFile() : null;
    raw.items.push({ kind: 'file', type: x.type, name: entry ? entry.name : file ? file.name : '', isDirectory: entry ? entry.isDirectory : null, fullPath: entry ? entry.fullPath : null,
      filePath: file && 'path' in file ? file.path : undefined, webkitRelativePath: file ? file.webkitRelativePath : undefined, size: file ? file.size : undefined, handle: typeof x.getAsFileSystemHandle === 'function' });
  });
  const files = raw.items.filter((x) => x.kind === 'file');
  const first = files[0] || null;
  const path = R.pathFromText(raw.uriList) || (!first ? R.pathFromText(raw.plain) : '') || (first && first.filePath && PATH_OK.test(first.filePath) ? first.filePath : '');
  window.__sfLastDrop = raw;
  return { name: first ? first.name : R.lastSegment(path), isDir: first ? first.isDirectory : null, count: files.length, path, raw };
}
function onDrop(e) {
  e.preventDefault();
  const box = e.target.closest('[data-drop]'); if (box) box.classList.remove('over');
  const got = readDrop(e.dataTransfer);
  const here = deviceName();
  if (!got.name && !got.path) { open.drop = { device: here, path: '', say: 'Nothing readable was dropped. Type where the folder is.' }; part('files'); return; }
  const guess = got.path || got.isDir === false ? '' : R.proposePath(got.name, todoFolder()); // a file's own name is no folder: nothing to guess from
  const more = got.count > 1 ? ` (the first of ${got.count} dropped)` : '';
  const only = `Your browser passed only the name, “${got.name}”${got.isDir === false ? '' : more}: not where it is, and not this computer’s name. Nothing was read or uploaded.`;
  const say = got.path ? `Your browser passed the full path${more}. Nothing was read or uploaded. Check it, then Add.`
    : got.isDir === false ? `That is a file, “${got.name}”${more}; a place is the folder it is in. ${only} Type the folder’s path (it starts with / or ~), then Add.`
      : guess ? `${only} The path below is a guess under your _Todo folder. Check it, then Add.`
        : `${only} Type what comes before the name (it starts with / or ~), then Add.`;
  open.drop = { device: here, path: got.path ? shortPath(got.path) : guess || (got.isDir === false ? '' : got.name), say };
  part('files');
  const f = form(); const path = f.elements.file_path;
  (here ? path : f.elements.file_device).focus();
  if (here && !got.path && !guess) path.setSelectionRange(0, 0);
}
async function addPlace() {
  const f = form(); const it = item();
  const device = f.elements.file_device.value.trim(); const path = f.elements.file_path.value.trim();
  const fail = (words, el) => { open.drop = { device, path, say: words }; part('files'); form().elements[el].focus(); };
  if (!path) return fail('Where is it? Type or paste the folder’s path.', 'file_path');
  if (!PATH_OK.test(path)) return fail(`“${path}” is only a name. A path starts with / or ~ (or a drive letter): type what comes before it.`, 'file_path');
  if (!device) return fail('Which device is it on? Give this one a name, e.g. ' + deviceHint() + '.', 'file_device');
  const first = !deviceName();
  if (first) setDeviceName(device);
  await addFile(it, { device, path });
  open.drop = first ? { device, path: '', say: `Added. This browser is now “${device}”: the next place you add here starts with it.` } : null;
  part('files');
}

// ----- picking a project to attach (over the sheet, on #sheet2) -----
function pickProject(title) {
  const dlg = $('#sheet2');
  const rows = (q) => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const all = db.projects.filter(isLiveProject).filter((p) => words.every((w) => p.name.toLowerCase().includes(w))).sort((a, b) => a.name.localeCompare(b.name));
    return `${all.slice(0, 40).map((p) => { const on = itemOfProject(p.id); return on ? `<div class="sf-pick-row"><span class="sf-pick-name">${esc(p.name)}</span><span class="sf-pick-on">${shapeSvg(on.shape, 16)} on the shelf</span></div>` : `<button type="button" class="sf-pick-row sf-pick-btn" data-pick="${p.id}"><span class="sf-pick-name">${esc(p.name)}</span><span class="hint">attach</span></button>`; }).join('') || '<p class="hint">No project matches.</p>'}${all.length > 40 ? `<p class="hint">${all.length - 40} more: type to narrow.</p>` : ''}`;
  };
  dlg.innerHTML = `<form method="dialog" class="ask-form sf-pick-form"><h2>${esc(title)}</h2><input type="search" name="q" placeholder="Find a project…" autocomplete="off" aria-label="Find a project"><div class="sf-pick">${rows('')}</div><div class="actions"><div class="right"><button type="button" class="btn" data-cancel>Cancel</button></div></div></form>`;
  const f = $('form', dlg);
  return new Promise((resolve) => {
    let settled = false;
    const done = (p) => { if (settled) return; settled = true; if (dlg.open) dlg.close(); resolve(p); };
    f.onsubmit = (e) => { e.preventDefault(); const one = f.querySelectorAll('[data-pick]'); if (one.length === 1) done(byId(db.projects, one[0].dataset.pick)); };
    f.oninput = (e) => { if (e.target.name === 'q') $('.sf-pick', f).innerHTML = rows(e.target.value); };
    f.onclick = (e) => { if (e.target.closest('[data-cancel]')) { done(null); return; } const b = e.target.closest('[data-pick]'); if (b) done(byId(db.projects, b.dataset.pick)); };
    dlg.addEventListener('close', () => done(null), { once: true });
    dlg.showModal();
    f.elements.q.focus();
  });
}

// ----- clicks, changes and keys inside the sheet -----
async function onClick(e) {
  const c = (sel) => e.target.closest(sel);
  const it = item(); if (!it) return;
  const sheet = $('#sheet');
  if (c('[data-go]')) { await flush(); const fin = open.finish; sheet.close(); fin(); return; } // the link itself goes where it points
  const mv = c('[data-move]');
  if (mv) {
    if (mv.dataset.move === it.shape) return;
    await flush();
    const line = await moveItem(it, mv.dataset.move);
    open.flash = { text: `Moved: it is now ${R.aStage(mv.dataset.move)}, as of today.`, undo: line };
    part('shape', 'stage', 'when', 'history'); app.render();
    const b = $(`[data-move="${mv.dataset.move}"]`, form()); if (b) b.focus();
    return;
  }
  if (c('[data-undo]') && open.flash && open.flash.undo) { await unmove(open.flash.undo); open.flash = { text: 'Put back where it was.' }; part('shape', 'stage', 'when', 'history'); app.render(); return; }
  if (c('[data-log]')) {
    const note = await ask('What moved?', { placeholder: 'Got the parser passing', hint: 'One line. It shows on the tile and counts as worked on, today.', ok: 'Log it' });
    if (note === null) return;
    await logWork(it, note); part('when', 'history'); app.render(); return;
  }
  if (c('[data-attach]')) {
    await flush();
    const p = await pickProject(`Attach a project to “${it.name}”`);
    if (!p) return;
    await attachProject(item(), p); open.flash = null; drawAll(); app.render(); said('Attached ✓'); return;
  }
  if (c('[data-make]')) { await flush(); const p = await makeProject(item()); drawAll(); app.render(); said(`Project “${p.name}” made ✓`); return; }
  if (c('[data-detach]')) { await flush(); await detachProject(it); drawAll(); app.render(); said('Detached ✓'); return; }
  const use = c('[data-use]'); const toNotes = c('[data-to-notes]');
  if (use || toNotes) {
    await flush();
    const q = R.QUESTIONS.find((x) => x.key === (use || toNotes).dataset[use ? 'use' : 'toNotes']); const p = projectOf(it); const mine = String(it[q.key] || '').trim();
    if (use) await saveAnswers(it, { [q.key]: mine });
    else await saveAnswers(it, { notes: `${p.notes ? `${p.notes.replace(/\s+$/, '')}\n\n` : ''}${q.ask} (the idea’s answer) ${mine}` });
    await saveItem(item(), { [q.key]: '' });
    part('answers', 'notes'); app.render(); return;
  }
  const copy = c('[data-copy-path]');
  if (copy) { try { await navigator.clipboard.writeText(copy.dataset.copyPath); said('Path copied ✓'); } catch { said('Could not copy: select the path instead'); } return; }
  if (c('[data-file-add]')) { await addPlace(); return; }
  if (c('[data-file-clear]')) { open.drop = null; part('files'); return; }
  const away = c('[data-file-away]');
  if (away) { const f = filesOf(it).find((x) => x.id === away.dataset.fileAway); if (f) { await putFileAway(f); open.drop = null; part('files'); said('Place put away'); } return; }
  if (c('[data-device-rename]')) { const n = await ask('This device’s name', { value: deviceName(), placeholder: deviceHint(), hint: 'Kept in this browser only. Places already written down keep the name they were given.', ok: 'Save' }); if (n !== null) { setDeviceName(n); open.drop = null; part('files'); } return; }
  const role = c('[data-role]');
  if (role) { const p = projectOf(it); const x = byId(db.people || [], role.dataset.role); const l = x && p && onProject(x, p.id); if (!l) return; const w = await ask(`${x.name}’s role on this project`, { value: l.role || '', placeholder: 'customer, crew, supplier…', hint: 'A word that shows next to their name. Type - to clear it.', ok: 'Save' }); if (w === null) return; await setProjectRole(l, w === '-' ? '' : w.slice(0, 40)); part('people'); return; }
  const off = c('[data-off]');
  if (off) { const p = projectOf(it); const x = byId(db.people || [], off.dataset.off); if (x && p) { await takeOffProject(x, p.id); part('people'); said(`${x.name} is off the project`); } return; }
  const when = c('[data-when]');
  if (when) {
    const l = linesOf(it).find((x) => x.id === when.dataset.when); if (!l) return;
    const typed = await ask(`When? “${R.lineWords(l)}”`, { value: R.dayText(l.at), placeholder: '2019, March 2024, 3/15/2024…', hint: 'The day it really happened: a year, a month or a date. “Last worked on” and “gathering dust” follow it.', ok: 'Save' });
    if (typed === null) return;
    const iso = R.readDay(typed);
    if (!iso) { said(`“${typed}” is not a day that has happened`); return; }
    await redateLine(l, iso); part('stage', 'when', 'history'); app.render(); said('Date changed ✓'); return;
  }
  if (c('[data-put-away]')) { await flush(); const name = nameOf(it); await putAway(it, true); const fin = open.finish; sheet.close(); fin(); toast(`${name} taken off the shelf`, [{ label: 'Undo', run: async () => { await putAway(byId(db.shelfItems, it.id), false); app.render(); } }]); return; }
  if (c('[data-bring-back]')) { await putAway(it, false); drawAll(); app.render(); }
}
async function onChange(e) {
  const ap = e.target.closest('[data-add-person]');
  if (!ap) return;
  const it = item(); const p = it && projectOf(it); const v = ap.value; ap.value = '';
  if (!p || !v) return;
  let x = v === 'new' ? null : byId(db.people || [], v);
  if (v === 'new') { const name = await ask('New person', { placeholder: 'Their name', ok: 'Add' }); if (name === null) return; x = await personNamed(name); }
  if (x) { await putOnProject(x, p.id); part('people'); }
}

export function openShelfItem(id) {
  const it = byId(db.shelfItems || [], id);
  if (!it) return;
  open = { id, flash: null, hist: false, drop: null, timer: null, saving: null };
  const sheet = openSheet('<form method="dialog" class="sf-item" novalidate></form>');
  sheet.classList.add('wide');
  const f = form();
  f.innerHTML = html(it);
  f.addEventListener('click', onClick);
  f.addEventListener('change', onChange);
  f.addEventListener('input', (e) => { if (e.target.tagName === 'TEXTAREA') { e.target.style.height = 'auto'; e.target.style.height = `${Math.min(e.target.scrollHeight + 2, 260)}px`; } if (['name', 'best', 'cost', 'notes'].includes(e.target.name)) soon(); });
  f.addEventListener('keydown', (e) => { if (e.key === 'Enter' && ['file_device', 'file_path'].includes(e.target.name)) { e.preventDefault(); addPlace(); } });
  f.addEventListener('dragover', (e) => { const box = e.target.closest('[data-drop]') || $('[data-drop]', f); e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; /* every drag of files allows a copy; a browser refuses the drop when the effect asked for is not allowed */ box.classList.add('over'); });
  f.addEventListener('dragleave', (e) => { if (!f.contains(e.relatedTarget)) { const box = $('[data-drop]', f); if (box) box.classList.remove('over'); } });
  f.addEventListener('drop', onDrop);
  f.addEventListener('toggle', (e) => { if (open && e.target.classList && e.target.classList.contains('sf-hist')) open.hist = e.target.open; }, true);
  const mine = open;
  // Done with this sheet: save what is on its way, forget it, draw the page. Said by Done itself and by the
  // dialog's close event (Esc). A browser sends that event late, with the next frame: one left over from the
  // sheet before this one must not end this one, so it is ignored while the dialog is showing.
  const finish = async () => { if (open !== mine) return; await flush().catch(() => {}); if (open === mine) open = null; app.render(); };
  mine.finish = finish; // whatever closes the sheet itself says so too: the close event may come a frame late, or not at all in a tab nobody is looking at
  const onClose = () => { if (sheet.open) return; sheet.removeEventListener('close', onClose); finish(); };
  sheet.addEventListener('close', onClose);
  f.addEventListener('submit', async (e) => { e.preventDefault(); await flush().catch(() => {}); sheet.close(); finish(); });
  sheet.showModal();
  grow();
}
