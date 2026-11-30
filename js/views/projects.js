// Projects list (by folder), a folder's own page and the single-project view.
import { referencesFor } from '../gtd.js';
import { outcomeLine, whyBox } from './review.js';
import { db, app, esc, byId, isOpen, taskSort, bySort, projectTagsFor, tagLabel, PROJECT_STATUSES } from '../state.js';
import { projectRow, treeList } from '../rows.js';
import { flattenTree } from '../tree.js';
import { PROJECT_KINDS, nextAction } from '../availability.js';
import { filterBar, applyFilter, closedFor, withClosed, filterNote } from '../filter.js';
import { templatesSectionHtml } from './templates.js';
import { folderButton } from '../folders.js';
import { foldersAbove, foldersInside, nameUnder } from '../folder-tree.js';
import { projectPeopleHtml } from './gtd.js';

const isLive = (p) => p.status === 'active' || p.status === 'on_hold';
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const hiddenWords = (inactive, archived) => [inactive && `${inactive} completed/dropped`, archived && `${plural(archived, 'archived folder')}`].filter(Boolean).join(', ');

// One folder on a list: its name (which opens the folder's own page), its buttons, its projects. The page
// search (js/page-search.js) reads data-ps-words, so a folder's name finds every project in it.
function folderBlock(f, ps, { name = f.name, count = false } = {}) {
  return `<div class="folder-block" data-ps-words="${esc(f.name)}"><div class="folder-title ${f.archived_at ? 'muted' : ''}"><span><a class="folder-link" href="#projects/${f.id}" title="Open this folder">${f.archived_at ? '🗄️' : '📁'} ${esc(name)}${f.archived_at ? ' (archived)' : ''}<span class="folder-go" aria-hidden="true">›</span></a>${count ? `<span class="folder-n">${plural(ps.length, 'project')}</span>` : ''}</span>
    <span class="folder-actions">${f.archived_at ? '' : `<button class="icon-btn" data-add-project="${f.id}" aria-label="New project in ${esc(f.name)}">+</button>`}<button class="icon-btn" data-edit-folder="${f.id}" aria-label="Edit folder ${esc(f.name)}">✎</button></span></div>
    ${ps.map(projectRow).join('') || '<p class="empty" style="padding:8px 0">No projects</p>'}</div>`;
}

// #projects is every folder; #projects/<folder id> is one folder's own page (viewFolder).
export function viewProjects(folderId) {
  if (folderId) return viewFolder(folderId);
  const shown = db.projects.filter((p) => app.showInactive || isLive(p));
  const liveCount = db.projects.filter(isLive).length;
  const hiddenLabel = hiddenWords(db.projects.length - liveCount, db.folders.filter((f) => f.archived_at).length);
  let html = `<div class="view-head" data-ps-hint="Find a project or folder…"><h1>Projects</h1><span><button class="btn small" data-act="new-folder">+ Folder</button> <button class="btn small primary" data-act="new-project">+ Project</button></span></div>
    <p class="view-sub">${liveCount} active project${liveCount === 1 ? '' : 's'}${hiddenLabel ? ` · <a href="#projects" data-act="toggle-inactive">${app.showInactive ? 'hide' : 'show'} ${hiddenLabel}</a>` : ''}</p>`;
  db.folders.filter((f) => app.showInactive || !f.archived_at).sort(bySort).forEach((f) => {
    html += folderBlock(f, shown.filter((p) => p.folder_id === f.id).sort(bySort));
  });
  const loose = shown.filter((p) => !p.folder_id || !byId(db.folders, p.folder_id)).sort(bySort);
  if (loose.length) html += `<div class="folder-block">${db.folders.length ? '<div class="folder-title"><span>No folder</span></div>' : ''}${loose.map(projectRow).join('')}</div>`;
  if (!db.projects.length) html += '<p class="empty">No projects yet. A project is any outcome that takes more than one action.</p>';
  return html + templatesSectionHtml();
}

// A folder's own page: its projects first, then each folder inside it with its projects (js/folder-tree.js
// reads "Jobs › OPHA" as OPHA inside Jobs). Reached from a folder's name on Projects, the 📁 chip in search
// results and the folder in a project's top line.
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
  const title = nameUnder(above[above.length - 1], f);
  return `<nav class="crumbs" aria-label="Where this folder is"><a class="back" href="#projects">‹ Projects</a>${above.map((x, i) => `<span class="crumb-sep" aria-hidden="true">/</span><a class="back" href="#projects/${x.id}">📁 ${esc(nameUnder(above[i - 1], x))}</a>`).join('')}</nav>
    <div class="view-head" data-ps-hint="Find a project here…"><h1>${f.archived_at ? '🗄️' : '📁'} ${esc(title)}${f.archived_at ? ' (archived)' : ''}</h1><span><button class="btn small" data-edit-folder="${f.id}">Edit folder</button>${f.archived_at ? '' : ` <button class="btn small primary" data-add-project="${f.id}">+ Project</button>`}</span></div>
    <p class="view-sub">${plural(live, 'active project')}${inside.length ? ` · ${plural(inside.length, 'folder')} inside` : ''}${hiddenLabel ? ` · <a href="#projects/${f.id}" data-act="toggle-inactive">${app.showInactive ? 'hide' : 'show'} ${hiddenLabel}</a>` : ''}</p>
    ${own.length ? `<div class="folder-block">${own.map(projectRow).join('')}</div>` : inside.length ? '' : '<p class="empty">No projects in this folder yet.</p>'}
    ${inside.map((x) => folderBlock(x, of(x), { name: nameUnder(f, x), count: true })).join('')}`;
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
      ${projectTagsFor(p.id).map((tg) => `<a class="chip" href="#tag/${tg.id}">${esc(tagLabel(tg))}</a>`).join('')}
      ${app.reorder === p.id ? '<button class="btn small primary" data-act="toggle-reorder">Done reordering</button>' : ''}</p>
    ${referenceBox(p)}
    ${filterBar()}${filterNote(local)}
    <form class="capture" data-capture data-project="${p.id}"><input type="text" name="title" placeholder="Add an action to ${esc(p.name)}…" autocomplete="off" enterkeyhint="done"><button class="btn primary">Add</button></form>
    ${treeList(entries, { showProject: false, markNext: p.status === 'active' ? nextAction(p) : null, reorder: app.reorder === p.id }) || (local.some(isOpen) ? '<p class="empty">Nothing matches this filter.</p>' : '<p class="empty">No actions. What is the very next physical step?</p>')}
    ${projectPeopleHtml(p)}
    <p class="view-sub" style="margin-top:20px"><a href="#done/all/${p.id}">✓ Completed in this project →</a></p>`;
}
