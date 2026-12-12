// Projects list (by folder), a folder's own page and the single-project view.
import { referencesFor } from '../gtd.js';
import { outcomeLine, whyBox } from './review.js';
import { db, app, $, esc, byId, isOpen, taskSort, bySort, projectTagsFor, tagLabel, PROJECT_STATUSES, isCollapsed, setCollapsed, foldKey } from '../state.js';
import { isOverdue } from '../dates.js';
import { projectRow, treeList } from '../rows.js';
import { flattenTree } from '../tree.js';
import { PROJECT_KINDS, nextAction } from '../availability.js';
import { filterBar, applyFilter, closedFor, withClosed, filterNote } from '../filter.js';
import { templatesSectionHtml } from './templates.js';
import { folderButton } from '../folders.js';
import { foldersAbove, foldersInside, nameUnder } from '../folder-tree.js';
import { projectPeopleHtml } from './gtd.js';
import { itemOfProject, shapeSvg } from '../shelf.js';
import { shapeOf } from '../shelf-rules.js';

const isLive = (p) => p.status === 'active' || p.status === 'on_hold';
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const hiddenWords = (inactive, archived) => [inactive && `${inactive} completed/dropped`, archived && `${plural(archived, 'archived folder')}`].filter(Boolean).join(', ');

// Folding: a folder's chevron hides its projects and leaves the heading, which always counts them and,
// while folded, wears the rows' red badge: the overdue actions now out of sight, added up. Which folders
// are folded is kept on this device with the folded action groups (isCollapsed in js/state.js, key
// "folder:<id>"). The rows stay in the page, hidden by CSS, so the page search still finds them: while it
// is filtering, every folder shows what matched and the chevrons step aside (#view.ps-on, set by
// js/page-search.js).
const CHEV = '<svg class="fold-chev" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M4.5 2.5 8 6l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const foldTip = (folded) => (folded ? 'Show these projects' : 'Hide these projects');
// Overdue open actions per project, in one pass over the library (never one scan per folder).
function overdueByProject() {
  const m = new Map();
  db.tasks.forEach((t) => { if (t.project_id && isOpen(t) && isOverdue(t)) m.set(t.project_id, (m.get(t.project_id) || 0) + 1); });
  return m;
}

// One block of projects under a heading. An empty one has nothing to fold, so it gets no chevron.
function foldBlock({ key, label, heading, actions = '', words, muted = false, ps, overdue }) {
  const can = ps.length > 0;
  const folded = can && isCollapsed(key);
  const late = can ? ps.reduce((n, p) => n + (overdue.get(p.id) || 0), 0) : 0;
  const rowsId = `fold-${key.replace(/[^\w-]/g, '-')}`;
  return `<div class="folder-block${folded ? ' folded' : ''}"${can ? ` data-fold-block="${esc(key)}"` : ''}${words ? ` data-ps-words="${esc(words)}"` : ''}><div class="folder-title ${muted ? 'muted' : ''}"><span class="folder-name">${can
    ? `<button type="button" class="folder-fold" data-fold="${esc(key)}" aria-expanded="${!folded}" aria-controls="${rowsId}" aria-label="Projects in ${esc(label)}" title="${foldTip(folded)}">${CHEV}</button>`
    : '<span class="folder-fold-gap" aria-hidden="true"></span>'}<span class="folder-words">${heading}${can ? `<span class="folder-n">${plural(ps.length, 'project')}</span>` : ''}</span></span>
    <span class="folder-actions">${late ? `<span class="folder-due" role="img" aria-label="${plural(late, 'overdue action')} inside" title="${plural(late, 'overdue action')} inside">${late}</span>` : ''}${actions}</span></div>
    <div class="folder-rows" id="${rowsId}">${ps.map(projectRow).join('') || '<p class="empty" style="padding:8px 0">No projects</p>'}</div></div>`;
}

// One folder on a list: its chevron, its name (which opens the folder's own page), its buttons, its projects.
// The page search (js/page-search.js) reads data-ps-words, so a folder's name finds every project in it.
function folderBlock(f, ps, overdue, name = f.name) {
  return foldBlock({ key: foldKey(f.id), label: f.name, words: f.name, muted: !!f.archived_at, ps, overdue,
    heading: `<a class="folder-link" href="#projects/${f.id}" title="Open this folder">${f.archived_at ? '🗄️' : '📁'} ${esc(name)}${f.archived_at ? ' (archived)' : ''}<span class="folder-go" aria-hidden="true">›</span></a>`,
    actions: `${f.archived_at ? '' : `<button class="icon-btn" data-add-project="${f.id}" aria-label="New project in ${esc(f.name)}">+</button>`}<button class="icon-btn" data-edit-folder="${f.id}" aria-label="Edit folder ${esc(f.name)}">✎</button>` });
}

// "Fold all" beside the count, when the page has more than one folder to fold; "Open all" once they all are.
const foldAllWords = (every) => `${CHEV}${every ? 'Open all' : 'Fold all'}`;
function foldAllHtml(keys) {
  if (keys.length < 2) return '';
  const every = keys.every(isCollapsed);
  return `<span class="fold-all-wrap"> · <button type="button" class="link-btn fold-all${every ? ' folded' : ''}" data-fold-all>${foldAllWords(every)}</button></span>`;
}

// A press on a chevron, on the bare part of a folder's heading (a bigger target for the same thing; the name
// and the buttons keep their own jobs) or on Fold all. The page is not redrawn: the pressed button keeps
// the focus (so Space and Enter go on working) and the heading stays where it was on the screen.
export function foldAction(el) {
  if ($('#view').classList.contains('ps-on')) return; // the search is showing what matched; folding waits for a clear box
  const top = el.getBoundingClientRect().top;
  const blocks = [...document.querySelectorAll('#view [data-fold-block]')];
  const set = (block, folded) => {
    setCollapsed(block.dataset.foldBlock, folded);
    block.classList.toggle('folded', folded);
    const b = $('.folder-fold', block);
    b.setAttribute('aria-expanded', String(!folded)); b.title = foldTip(folded);
  };
  if (!('foldAll' in el.dataset)) { const block = el.closest('[data-fold-block]'); set(block, !block.classList.contains('folded')); }
  else { const fold = !blocks.every((x) => x.classList.contains('folded')); blocks.forEach((x) => set(x, fold)); }
  const all = $('#view [data-fold-all]');
  if (all) { const every = blocks.every((x) => x.classList.contains('folded')); all.classList.toggle('folded', every); all.innerHTML = foldAllWords(every); }
  holdPlace(el, top);
}

// Keep what was pressed where it was on the screen. Folding a folder near the end can leave the page too
// short to stay scrolled this far, and the browser would then slide everything down; a blank block at the
// end of the list holds the place instead. It shrinks away as it is scrolled out of sight (never moving the
// page) and the next draw of the page drops it.
function holdPlace(el, top) {
  const short = el.getBoundingClientRect().top - top;
  if (short > 0.5) {
    let pad = $('#view .fold-pad');
    if (!pad) { pad = document.createElement('div'); pad.className = 'fold-pad'; pad.setAttribute('aria-hidden', 'true'); $('#view').append(pad); }
    pad.style.height = `${pad.offsetHeight + short}px`;
  }
  const moved = el.getBoundingClientRect().top - top;
  if (moved) window.scrollBy(0, moved);
  trimPad();
}
function trimPad() {
  const pad = $('#view .fold-pad');
  if (!pad) return;
  const need = Math.min(pad.offsetHeight, window.innerHeight - pad.getBoundingClientRect().top);
  if (need < 1) pad.remove(); else pad.style.height = `${need}px`;
}
window.addEventListener('scroll', trimPad, { passive: true });

// #projects is every folder; #projects/<folder id> is one folder's own page (viewFolder).
export function viewProjects(folderId) {
  if (folderId) return viewFolder(folderId);
  const shown = db.projects.filter((p) => app.showInactive || isLive(p));
  const liveCount = db.projects.filter(isLive).length;
  const hiddenLabel = hiddenWords(db.projects.length - liveCount, db.folders.filter((f) => f.archived_at).length);
  const overdue = overdueByProject();
  const folders = db.folders.filter((f) => app.showInactive || !f.archived_at).sort(bySort).map((f) => [f, shown.filter((p) => p.folder_id === f.id).sort(bySort)]);
  const loose = shown.filter((p) => !p.folder_id || !byId(db.folders, p.folder_id)).sort(bySort);
  const titled = db.folders.length > 0; // with no folders at all the loose projects are the whole list, under no heading
  const keys = [...folders.filter(([, ps]) => ps.length).map(([f]) => foldKey(f.id)), ...(loose.length && titled ? [foldKey(null)] : [])];
  let html = `<div class="view-head" data-ps-hint="Find a project or folder…"><h1>Projects</h1><span><button class="btn small" data-act="new-folder">+ Folder</button> <button class="btn small primary" data-act="new-project">+ Project</button></span></div>
    <p class="view-sub">${liveCount} active project${liveCount === 1 ? '' : 's'}${hiddenLabel ? ` · <a href="#projects" data-act="toggle-inactive">${app.showInactive ? 'hide' : 'show'} ${hiddenLabel}</a>` : ''}${foldAllHtml(keys)}</p>`;
  folders.forEach(([f, ps]) => { html += folderBlock(f, ps, overdue); });
  if (loose.length) html += titled ? foldBlock({ key: foldKey(null), label: 'no folder', heading: '<span class="folder-plain">No folder</span>', ps: loose, overdue }) : `<div class="folder-block">${loose.map(projectRow).join('')}</div>`;
  if (!db.projects.length) html += '<p class="empty">No projects yet. A project is any outcome that takes more than one action.</p>';
  return html + templatesSectionHtml();
}

// A folder's own page: its projects first, then each folder inside it with its projects (js/folder-tree.js
// reads "Jobs › OPHA" as OPHA inside Jobs); a folder inside folds as it does on Projects, remembered the
// same way. Reached from a folder's name on Projects, the 📁 chip in search results and the folder in a
// project's top line.
function viewFolder(id) {
  const f = byId(db.folders, id);
  if (!f) return '<a class="back" href="#projects">‹ Projects</a><p class="empty">Folder not found.</p>';
  const above = foldersAbove(db.folders, f);
  const everyInside = foldersInside(db.folders, f);
  const inside = everyInside.filter((x) => app.showInactive || !x.archived_at).sort(bySort);
  const ids = new Set([f.id, ...everyInside.map((x) => x.id)]);
  const all = db.projects.filter((p) => ids.has(p.folder_id));
  const live = all.filter(isLive).length;
  const hiddenLabel = hiddenWords(all.length - live, everyInside.filter((x) => x.archived_at).length);
  const of = (x) => all.filter((p) => p.folder_id === x.id && (app.showInactive || isLive(p))).sort(bySort);
  const own = of(f);
  const overdue = overdueByProject();
  const title = nameUnder(above[above.length - 1], f);
  return `<nav class="crumbs" aria-label="Where this folder is"><a class="back" href="#projects">‹ Projects</a>${above.map((x, i) => `<span class="crumb-sep" aria-hidden="true">/</span><a class="back" href="#projects/${x.id}">📁 ${esc(nameUnder(above[i - 1], x))}</a>`).join('')}</nav>
    <div class="view-head" data-ps-hint="Find a project here…"><h1>${f.archived_at ? '🗄️' : '📁'} ${esc(title)}${f.archived_at ? ' (archived)' : ''}</h1><span><button class="btn small" data-edit-folder="${f.id}">Edit folder</button>${f.archived_at ? '' : ` <button class="btn small primary" data-add-project="${f.id}">+ Project</button>`}</span></div>
    <p class="view-sub">${plural(live, 'active project')}${inside.length ? ` · ${plural(inside.length, 'folder')} inside` : ''}${hiddenLabel ? ` · <a href="#projects/${f.id}" data-act="toggle-inactive">${app.showInactive ? 'hide' : 'show'} ${hiddenLabel}</a>` : ''}${foldAllHtml(inside.filter((x) => of(x).length).map((x) => foldKey(x.id)))}</p>
    ${own.length ? `<div class="folder-block">${own.map(projectRow).join('')}</div>` : inside.length ? '' : '<p class="empty">No projects in this folder yet.</p>'}
    ${inside.map((x) => folderBlock(x, of(x), overdue, nameUnder(f, x))).join('')}`;
}

// The ⋯ menu for a page's less-used actions (closes on any choice; see main.js).
export const headMenu = (items) => `<details class="head-menu"><summary class="btn small" aria-label="More actions" title="More actions">⋯</summary><div class="menu">${items.filter(Boolean).join('')}</div></details>`;

// Support material filed in Reference for this project.
function referenceBox(p) {
  const refs = referencesFor(p.id);
  if (!refs.length) return '';
  return `<details class="ref-box"><summary>🗄 Reference · ${refs.length} <span class="hint">${refs.slice(0, 3).map((r) => esc(r.title)).join(' · ')}${refs.length > 3 ? ' …' : ''}</span></summary>
    <div class="group-list">${refs.map((r) => `<a class="group-row" href="#reference/${r.id}"><span>${r.secret_value ? '🔑 ' : ''}${esc(r.title)}</span></a>`).join('')}</div>
    <button class="btn small" data-gtd="new-ref" data-project="${p.id}">+ Add</button></details>`;
}

export function viewProject(id) {
  const p = byId(db.projects, id);
  if (!p) return '<a class="back" href="#projects">‹ Projects</a><p class="empty">Project not found.</p>';
  const local = db.tasks.filter((t) => t.project_id === p.id);
  const all = withClosed(local, closedFor(`project:${p.id}`, (q) => q.eq('project_id', p.id)));
  const tasks = applyFilter(all).sort(taskSort);
  const entries = flattenTree(tasks);
  const ordered = entries.map((e) => e.t);
  const folder = p.folder_id && byId(db.folders, p.folder_id);
  return `<nav class="crumbs" aria-label="Where this project is"><a class="back" href="#projects">‹ Projects</a>${folder ? `<span class="crumb-sep" aria-hidden="true">/</span><a class="back" href="#projects/${folder.id}">📁 ${esc(folder.name)}</a>` : ''}</nav>
    <div class="view-head"><h1>${esc(p.name)}</h1>${folderButton(p.folder_path)}${headMenu([
      `<a href="#plan/${p.id}">Plan it <span class="hint">purpose, outcome, next actions</span></a>`,
      `<button type="button" data-edit-project="${p.id}">Edit project</button>`,
      `<button type="button" data-flag-project="${p.id}" class="flag-btn ${p.flagged ? 'on' : ''}" aria-pressed="${!!p.flagged}">${p.flagged ? 'Unflag' : 'Flag'}</button>`,
      ordered.filter((t) => !t.completed_at).length > 1 ? `<button type="button" data-act="toggle-reorder">${app.reorder === p.id ? 'Done reordering' : 'Reorder actions'}</button>` : '',
      `<button type="button" data-focus-here="${p.id}">Focus on this project</button>`,
      `<button type="button" data-save-template="${p.id}">Save as template</button>`,
      isLive(p) && !itemOfProject(p.id) ? `<button type="button" data-sf="shelve" data-project="${p.id}">Put on the shelf <span class="hint">book, beaker or business</span></button>` : '',
      `<button type="button" data-fr-start="project" data-id="${p.id}" data-title="Full Review · ${esc(p.name)}">Full Review <span class="hint">one card at a time, with Claude</span></button>`,
    ])}</div>
    ${p.template_id && byId(db.templates || [], p.template_id) ? `<p class="view-sub from-template">From the template <a href="#template/${p.template_id}">${esc(byId(db.templates, p.template_id).name)}</a></p>` : ''}
    ${outcomeLine(p)}
    ${whyBox(p)}
    ${p.area_id || p.goal_id ? `<p class="view-sub hz-chips">${p.area_id && byId(db.areas || [], p.area_id) ? `<a class="chip" href="#area/${p.area_id}">⛰ ${esc(byId(db.areas, p.area_id).name)}</a>` : ''}${p.goal_id && byId(db.goals || [], p.goal_id) ? `<a class="chip" href="#goal/${p.goal_id}">🎯 ${esc(byId(db.goals, p.goal_id).title)}</a>` : ''}</p>` : ''}
    ${p.notes ? `<p class="view-sub" style="white-space:pre-wrap">${esc(p.notes)}</p>` : ''}
    <p class="view-sub project-props"><select class="status-chip" data-project-status="${p.id}" aria-label="Project status">${PROJECT_STATUSES.map(([v, l]) => `<option value="${v}" ${p.status === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <span class="chip" title="${esc(PROJECT_KINDS.find(([v]) => v === p.kind)[2])}">${PROJECT_KINDS.find(([v]) => v === p.kind)[1]}</span>
      ${p.complete_with_last ? '<span class="chip" title="Completes when its last action is done">Auto-complete</span>' : ''}
      ${p.flagged ? '<span class="chip flagged-chip" title="Flagged">⚑ Flagged</span>' : ''}
      ${itemOfProject(p.id) ? `<a class="chip sf-chip" href="#shelf" data-sf="open" data-id="${itemOfProject(p.id).id}" title="On the shelf: open it there">${shapeSvg(itemOfProject(p.id).shape, 14)} ${shapeOf(itemOfProject(p.id).shape).one} <span class="sf-soft">· ${shapeOf(itemOfProject(p.id).shape).label}</span> on the shelf</a>` : ''}
      ${projectTagsFor(p.id).map((tg) => `<a class="chip" href="#tag/${tg.id}">${esc(tagLabel(tg))}</a>`).join('')}
      ${app.reorder === p.id ? '<button class="btn small primary" data-act="toggle-reorder">Done reordering</button>' : ''}</p>
    ${referenceBox(p)}
    ${filterBar()}${filterNote(local)}
    <form class="capture" data-capture data-project="${p.id}"><input type="text" name="title" placeholder="Add an action to ${esc(p.name)}…" autocomplete="off" enterkeyhint="done"><button class="btn primary">Add</button></form>
    ${treeList(entries, { showProject: false, markNext: p.status === 'active' ? nextAction(p) : null, reorder: app.reorder === p.id }) || (local.some(isOpen) ? '<p class="empty">Nothing matches this filter.</p>' : '<p class="empty">No actions. What is the very next physical step?</p>')}
    ${projectPeopleHtml(p)}
    <p class="view-sub" style="margin-top:20px"><a href="#done/all/${p.id}">✓ Completed in this project →</a></p>`;
}
