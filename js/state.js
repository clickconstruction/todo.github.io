// Shared state and small helpers. All data for the signed-in user is loaded into
// `db`; views render from it, and writes go to Supabase first, then update `db`.
// Cross-module hooks (render, caches) live on `app` to avoid circular imports.

export const sb = window.sb;
export const $ = (sel, root = document) => root.querySelector(sel);

export const db = { shelfItems: [], shelfLog: [], shelfFiles: [], dailyTicks: [], treeLinks: [], trees: [], treeStages: [], treeItems: [], tasks: [], projects: [], folders: [], tags: [], taskTags: [], projectTags: [], places: [], notifications: [], attachments: [], perspectives: [], templates: [], calendars: [], people: [], peopleGroups: [], projectPeople: [], contacts: [], references: [], weeklyReviews: [], areas: [], goals: [], checklists: [], checklistRuns: [], dailyReviews: [], imports: [], slipbox: [], reviewSessions: [], events: [], eventTasks: [] };

export const app = {
  user: null,
  render: () => {},
  doneCache: null, // { key, rows } for the Done view
  searchExtra: [], // completed/dropped search matches fetched from the server
  showInactive: false, // Projects view: show completed/dropped projects and archived folders
  reorder: null, // project id currently in reorder mode
  review: null, // { ids, reviewed, current } for the current review session
  reviewStats: null, // projectId -> last completed_at (lazy)
  selected: null, // { type: 'task'|'project', id } shown in the desktop inspector
  here: null, // { lat, lng, accuracy, at } your last position (on this device only)
  locationState: null, // 'granted' | 'prompt' | 'denied' | 'unsupported'
};

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const byId = (list, id) => list.find((x) => x.id === id);
// loadAll() replaces db arrays when the app regains focus, so an object captured
// when a sheet opened may be stale by the time it saves. Write through by id.
export const syncRow = (key, stale, row) => Object.assign(byId(db[key], row.id) || stale, row);

export const isOpen = (t) => !t.completed_at && !t.dropped_at;
// Keep just-completed tasks visible (struck through) until the next reload, so Undo has context.
const sessionStart = new Date();
export const visible = (t) => isOpen(t) || (t.completed_at && new Date(t.completed_at) > sessionStart);

export const taskSort = (a, b) => (a.sort - b.sort) || (new Date(a.created_at) - new Date(b.created_at));
export const bySort = (a, b) => a.sort - b.sort || a.name.localeCompare(b.name);
export const PROJECT_STATUSES = [['active', 'Active'], ['on_hold', 'On hold'], ['completed', 'Completed'], ['dropped', 'Dropped']];

// Tag links by task and by project, built once per screen draw (a synchronous pass) and dropped after
// it (microtask), or sooner if a link list is replaced or changes size. Never scan db.taskTags for one
// task: with 8,000 actions and 10,000 links, the Tags list did that for every action and every tag,
// eleven billion comparisons, and the tab froze for a minute.
let TIX = null;
export function tagIndex() {
  const links = db.taskTags; const plinks = db.projectTags || [];
  if (TIX && TIX.links === links && TIX.plinks === plinks && TIX.n === links.length && TIX.pn === plinks.length) return TIX;
  const byTask = new Map(); links.forEach((x) => { const l = byTask.get(x.task_id); if (l) l.push(x.tag_id); else byTask.set(x.task_id, [x.tag_id]); });
  const byProject = new Map(); plinks.forEach((x) => { const l = byProject.get(x.project_id); if (l) l.push(x.tag_id); else byProject.set(x.project_id, [x.tag_id]); });
  TIX = { links, plinks, n: links.length, pn: plinks.length, byTask, byProject };
  queueMicrotask(() => { TIX = null; });
  return TIX;
}
export const tagsFor = (taskId) => (tagIndex().byTask.get(taskId) || []).map((id) => byId(db.tags, id)).filter(Boolean);
export const projectTagsFor = (projectId) => (tagIndex().byProject.get(projectId) || []).map((id) => byId(db.tags, id)).filter(Boolean);
// A task's own tags plus its project's tags (actions inherit project tags for tag views and filters).
export function effectiveTagIds(t) {
  const x = tagIndex();
  const ids = new Set(x.byTask.get(t.id));
  if (t.project_id) { const l = x.byProject.get(t.project_id); if (l) l.forEach((id) => ids.add(id)); }
  return ids;
}
// A tag group's children in their order: sort, then when they were made, then name. "Sort by the group"
// in lists follows it; the tag editor sets a child's place.
export const tagGroupChildren = (parentId) => db.tags.filter((g) => g.parent_id === parentId && tagStatus(g) !== 'dropped')
  .sort((a, b) => ((a.sort ?? 0) - (b.sort ?? 0)) || String(a.created_at || '').localeCompare(String(b.created_at || '')) || a.name.localeCompare(b.name));
export const tagGroups = () => db.tags.filter((g) => !g.parent_id && tagStatus(g) !== 'dropped' && tagGroupChildren(g.id).length >= 2).sort((a, b) => a.name.localeCompare(b.name));
export const tagLabel = (tag) => {
  const parent = tag.parent_id && byId(db.tags, tag.parent_id);
  return parent ? `${parent.name} : ${tag.name}` : tag.name;
};
// Tags in display order. Dropped tags are retired: left out unless asked for.
export const sortedTags = ({ dropped = false } = {}) => {
  const keep = (t) => dropped || tagStatus(t) !== 'dropped';
  const roots = db.tags.filter((t) => !t.parent_id && keep(t)).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
  return roots.flatMap((r) => [r, ...db.tags.filter((t) => t.parent_id === r.id && keep(t)).sort((a, b) => a.name.localeCompare(b.name))]);
};

// Tag status: active | on_hold | dropped. A sub-tag of an on-hold (or dropped) tag is too.
export function tagStatus(tag) {
  let status = 'active';
  for (let g = tag, i = 0; g && i < 8; i++) {
    if (g.status === 'dropped') return 'dropped';
    if (g.status === 'on_hold') status = 'on_hold';
    g = g.parent_id && byId(db.tags, g.parent_id);
  }
  return status;
}

// The on-hold tag that parks this action (its own tags, its project's, or those of the task it's
// a step of), or null. On hold means not available anywhere.
export function onHoldTagFor(t) {
  if (!db.tags.some((g) => g.status === 'on_hold')) return null; // fast path: nothing on hold
  for (let n = t, i = 0; n && i < 8; i++) {
    for (const id of effectiveTagIds(n)) { const g = byId(db.tags, id); if (g && tagStatus(g) === 'on_hold') return g; }
    n = n.parent_id && byId(db.tasks, n.parent_id);
  }
  return null;
}

export function toast(msg, actions) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>`;
  const list = [].concat(actions || []);
  list.forEach((action) => {
    const b = document.createElement('button');
    b.textContent = action.label;
    b.onclick = () => { el.hidden = true; action.run(); };
    el.appendChild(b);
  });
  el.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { el.hidden = true; }, list.length ? 6000 : 2500);
}

// Database calls still on their way (an update never reloads the page under one), and how many were ever
// sent (a watch that reads what changed elsewhere throws its reading away when this moved meanwhile).
export const inflight = { n: 0, sent: 0 };
export async function run(promise) {
  inflight.n += 1; inflight.sent += 1;
  let res;
  try { res = await promise; } finally { inflight.n -= 1; }
  const { data, error } = res;
  if (error) { toast(error.message); throw error; }
  return data;
}

// Collapsed action groups are a per-viewer preference.
const COLLAPSED_KEY = 'todo.collapsed';
let collapsed;
try { collapsed = new Set(JSON.parse(localStorage.getItem(COLLAPSED_KEY) || '[]')); } catch { collapsed = new Set(); }
export const isCollapsed = (id) => collapsed.has(id);
export function toggleCollapsed(id) {
  collapsed.has(id) ? collapsed.delete(id) : collapsed.add(id);
  try { localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...collapsed])); } catch { /* private mode */ }
}
export function setCollapsed(id, on) { if (collapsed.has(id) !== !!on) toggleCollapsed(id); }
// A project folder folded on Projects sits in the same set, under a key no action's id can be
// ("folder:none" is the No folder block). A project just made opens its folder, so it is never out of sight.
export const foldKey = (folderId) => `folder:${folderId || 'none'}`;
export const showFolder = (folderId) => setCollapsed(foldKey(folderId), false);

// Every sheet (editors, quick entry, token) shares one <dialog>; each opener starts compact.
export function openSheet(html) {
  const sheet = $('#sheet');
  sheet.classList.remove('full', 'wide');
  sheet.innerHTML = html;
  return sheet;
}

// One short answer, asked in the app's own sheet (the browser's prompt() box is unstyled and white
// on the dark app in Safari). Resolves with the trimmed answer, or null when cancelled or left empty.
// It uses #sheet2, so it can sit on top of an open editor.
export function ask(title, { value = '', placeholder = '', hint = '', ok = 'OK' } = {}) {
  const dlg = $('#sheet2');
  dlg.innerHTML = `<form method="dialog" class="ask-form">
    <h2>${esc(title)}</h2>
    <input type="text" name="answer" value="${esc(value)}" placeholder="${esc(placeholder)}" aria-label="${esc(title)}" autocomplete="off" required>
    ${hint ? `<p class="hint">${esc(hint)}</p>` : ''}
    <div class="actions"><div class="right"><button type="button" class="btn" data-cancel>Cancel</button><button type="submit" class="btn primary">${esc(ok)}</button></div></div>
  </form>`;
  const form = $('form', dlg);
  const input = form.elements.answer;
  return new Promise((resolve) => {
    // Answered here, not in the close event: browsers send that with the next frame, which a
    // hidden tab never draws. The close event still covers Escape.
    let settled = false;
    const done = (answer) => { if (settled) return; settled = true; if (dlg.open) dlg.close(); resolve(answer); };
    form.onsubmit = (e) => { e.preventDefault(); done(input.value.trim() || null); };
    $('[data-cancel]', form).onclick = () => done(null);
    dlg.addEventListener('close', () => done(null), { once: true });
    dlg.showModal();
    input.focus();
    input.select();
  });
}
