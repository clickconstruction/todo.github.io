// The shelf (books, beakers, businesses): what the page and the item's sheet read and write. The rules are in
// js/shelf-rules.js (no imports); this file is the app's side: the three tables (shelf_items, shelf_log,
// shelf_files), the one read of what was done lately in the projects on the shelf (rpc shelf_activity, since
// the app only keeps the last day of finished cards), and this device's name.
//
// The three tables are loaded with everything else (loadAll in js/data.js, softly).
//
// Nothing here deletes: an item is put away, a place for files is put away, a move made by mistake is taken
// back by archiving its line. The database writes the dated lines itself (put on the shelf, moved, put
// away, brought back); the app only writes "worked on it".
import { sb, db, app, run, byId, syncRow } from './state.js';
import { updateProject } from './data.js';
import * as R from './shelf-rules.js';

export const allItems = () => db.shelfItems || [];
export const liveItems = () => allItems().filter((i) => !i.archived_at);
export const awayItems = () => allItems().filter((i) => i.archived_at);
export const itemOfProject = (projectId) => liveItems().find((i) => i.project_id === projectId) || null;
export const projectOf = (item) => (item && item.project_id ? byId(db.projects, item.project_id) || null : null);
export const nameOf = (item) => { const p = projectOf(item); return (p && p.name) || item.name || 'Untitled'; };
export const filesOf = (item) => (db.shelfFiles || []).filter((f) => f.item_id === item.id && !f.archived_at).sort((a, b) => (a.sort - b.sort) || String(a.created_at).localeCompare(String(b.created_at)));
export const linesOf = (item) => R.linesOf(db.shelfLog || [], item.id);
export const isLiveProject = (p) => p.status === 'active' || p.status === 'on_hold';

// ----- lately: one read for every project on the shelf, kept for a minute -----
const FRESH = 60000;
export async function loadActivity({ force = false } = {}) {
  const a = app.shelfActivity;
  if (a && (a.loading || (!force && Date.now() - a.at < FRESH))) return a.promise || null;
  if (!liveItems().some((i) => i.project_id)) { app.shelfActivity = { rows: [], at: Date.now() }; return null; }
  const promise = (async () => {
    let rows = [];
    try { const { data } = await sb.rpc('shelf_activity', { recent: new Date(Date.now() - R.RECENT_DAYS * 86400000).toISOString() }); rows = data || []; } catch { rows = []; }
    app.shelfActivity = { rows, at: Date.now() };
    if (app.onShelfActivity) app.onShelfActivity();
  })();
  app.shelfActivity = { loading: true, rows: a ? a.rows : null, at: 0, promise };
  return promise;
}
// What the read said, brought up to the minute with what this session holds: a card finished or added here
// since the read counts at once.
export function activityOf(item) {
  if (!item.project_id) return null;
  const a = app.shelfActivity;
  if (!a || !a.rows) return null;
  const row = { project_id: item.project_id, last_done: null, done_recent: 0, last_added: null, open: 0, ...(a.rows.find((r) => r.project_id === item.project_id) || {}) };
  const local = db.tasks.filter((t) => t.project_id === item.project_id && !t.daily && !t.dropped_at);
  const readAt = new Date(a.at).toISOString();
  local.forEach((t) => {
    if (t.completed_at && (!row.last_done || t.completed_at > row.last_done)) row.last_done = t.completed_at;
    if (t.completed_at && t.completed_at > readAt) row.done_recent += 1;
    if (!row.last_added || t.created_at > row.last_added) row.last_added = t.created_at;
  });
  row.open = local.filter((t) => !t.completed_at).length;
  return row;
}
// Everything a tile and the sheet say about one item.
export function readItem(item, now = Date.now()) {
  const project = projectOf(item);
  const activity = activityOf(item);
  const waiting = !!item.project_id && !activity; // the read is on its way
  const last = R.lastWorked(item, { activity, log: db.shelfLog || [] });
  const dust = waiting ? { dusty: false, days: 0 } : R.dustOf(item, last, now);
  return { item, project, activity, waiting, last, dust, name: nameOf(item), open: R.questionsOpen(item, project), lately: waiting ? '' : R.latelyLine(item, last, activity), since: R.sinceOf(item, db.shelfLog || []) };
}

// ----- writes -----
const again = async (itemId) => { // the lines the database wrote for this item
  const rows = await run(sb.from('shelf_log').select('*').eq('item_id', itemId).is('archived_at', null));
  db.shelfLog = [...(db.shelfLog || []).filter((l) => l.item_id !== itemId), ...rows];
};
const nextSort = () => Math.max(-1, ...allItems().map((i) => i.sort || 0)) + 1;

export async function addIdea(name, shape = 'book') {
  const n = String(name || '').trim().slice(0, 200);
  if (!n) return null;
  const [row] = await run(sb.from('shelf_items').insert({ name: n, shape, sort: nextSort() }).select());
  db.shelfItems.push(row);
  await again(row.id);
  return row;
}
// A project is on the shelf at most once. One that was put away comes back as the same item, with its history.
export async function shelveProject(project, shape = 'beaker') {
  const live = itemOfProject(project.id);
  if (live) return live;
  const away = awayItems().find((i) => i.project_id === project.id);
  let row;
  if (away) { [row] = await run(sb.from('shelf_items').update({ archived_at: null, shape }).eq('id', away.id).select()); syncRow('shelfItems', away, row); } else { [row] = await run(sb.from('shelf_items').insert({ name: project.name, project_id: project.id, shape, sort: nextSort() }).select()); db.shelfItems.push(row); }
  await again(row.id);
  app.shelfActivity = null;
  return row;
}
// A move to another shelf: a deliberate act, and the database dates it. → the move's line (for Undo).
export async function moveItem(item, shape) {
  if (!R.SHAPE_KEYS.includes(shape) || item.shape === shape) return null;
  const [row] = await run(sb.from('shelf_items').update({ shape }).eq('id', item.id).select());
  syncRow('shelfItems', item, row);
  await again(item.id);
  const moves = linesOf(row).filter((l) => l.kind === 'moved');
  return moves[moves.length - 1] || null;
}
export async function unmove(line) {
  const row = await run(sb.rpc('shelf_unmove', { p_log: line.id }));
  if (row) syncRow('shelfItems', byId(db.shelfItems, row.id), row);
  await again(line.item_id);
  return row;
}
export async function putAway(item, on = true) {
  const [row] = await run(sb.from('shelf_items').update({ archived_at: on ? new Date().toISOString() : null }).eq('id', item.id).select());
  syncRow('shelfItems', item, row);
  await again(item.id);
  return row;
}
export async function saveItem(item, fields) {
  const [row] = await run(sb.from('shelf_items').update(fields).eq('id', item.id).select());
  return syncRow('shelfItems', item, row);
}
// The two answers and the notes. With a project they are the project's own fields; without one, the item's.
export async function saveAnswers(item, { best, cost, notes }) {
  const p = projectOf(item);
  if (!p) {
    const f = {};
    if (best !== undefined && best !== (item.best || '')) f.best = best;
    if (cost !== undefined && cost !== (item.cost || '')) f.cost = cost;
    if (notes !== undefined && notes !== (item.notes || '')) f.notes = notes;
    return Object.keys(f).length ? saveItem(item, f) : item;
  }
  const f = {};
  if (best !== undefined && best !== (p.purpose || '')) { f.purpose = best; f.purpose_by = null; } // an edited suggestion becomes yours
  if (cost !== undefined && cost !== (p.build_cost || '')) f.build_cost = cost;
  if (notes !== undefined && notes !== (p.notes || '')) f.notes = notes;
  if (Object.keys(f).length) await updateProject(p, f);
  return item;
}
// Attach a project to an idea. What the idea already answered goes to the project where the project says
// nothing; where both say something, the project's stands and the idea's stays on the item until the
// person chooses (the sheet shows it).
export async function attachProject(item, project) {
  const give = {};
  if (String(item.best || '').trim() && !String(project.purpose || '').trim()) { give.purpose = item.best.trim(); give.purpose_by = null; }
  if (String(item.cost || '').trim() && !String(project.build_cost || '').trim()) give.build_cost = item.cost.trim();
  if (String(item.notes || '').trim() && !String(project.notes || '').trim()) give.notes = item.notes;
  const row = await saveItem(item, { project_id: project.id, ...(give.purpose ? { best: '' } : {}), ...(give.build_cost ? { cost: '' } : {}), ...(give.notes !== undefined ? { notes: '' } : {}) });
  if (Object.keys(give).length) await updateProject(project, give);
  app.shelfActivity = null;
  return row;
}
export async function detachProject(item) {
  const p = projectOf(item);
  const row = await saveItem(item, { project_id: null, name: (p && p.name) || item.name || 'Untitled' });
  return row;
}
// An idea becomes a project of the same name, carrying its answers and notes.
export async function makeProject(item) {
  const [p] = await run(sb.from('projects').insert({ name: (item.name || 'Untitled').slice(0, 200), status: 'active', kind: 'parallel', sort: db.projects.length, purpose: String(item.best || '').trim(), build_cost: String(item.cost || '').trim(), notes: item.notes || '' }).select());
  db.projects.push(p);
  await saveItem(item, { project_id: p.id, best: '', cost: '', notes: '' });
  app.shelfActivity = null;
  return p;
}
export async function logWork(item, note = '') {
  const [row] = await run(sb.from('shelf_log').insert({ item_id: item.id, kind: 'worked', note: String(note || '').trim().slice(0, 300) }).select());
  (db.shelfLog = db.shelfLog || []).push(row);
  return row;
}
// The day a line of history happened, corrected by hand ("it became a business in 2019").
export async function redateLine(line, iso) {
  const [row] = await run(sb.from('shelf_log').update({ at: iso }).eq('id', line.id).select());
  db.shelfLog = [...(db.shelfLog || []).filter((l) => l.id !== line.id), row];
  return row;
}
export async function archiveLine(line, on = true) {
  const [row] = await run(sb.from('shelf_log').update({ archived_at: on ? new Date().toISOString() : null }).eq('id', line.id).select());
  db.shelfLog = (db.shelfLog || []).filter((l) => l.id !== line.id);
  if (!on) db.shelfLog.push(row);
  return row;
}
export async function addFile(item, { device, path }) {
  const p = String(path || '').trim().slice(0, 500);
  if (!p) return null;
  const sort = Math.max(-1, ...filesOf(item).map((f) => f.sort || 0)) + 1;
  const [row] = await run(sb.from('shelf_files').insert({ item_id: item.id, device: String(device || '').trim().slice(0, 60), path: p, sort }).select());
  (db.shelfFiles = db.shelfFiles || []).push(row);
  return row;
}
export async function putFileAway(file, on = true) {
  const [row] = await run(sb.from('shelf_files').update({ archived_at: on ? new Date().toISOString() : null }).eq('id', file.id).select());
  db.shelfFiles = (db.shelfFiles || []).filter((f) => f.id !== file.id);
  if (!on) db.shelfFiles.push(row);
  return row;
}

// ----- this device's name: given once, kept in this browser like the other device settings -----
const DEVICE_KEY = 'todo.device.name';
export const deviceName = () => { try { return (localStorage.getItem(DEVICE_KEY) || '').trim(); } catch { return ''; } };
export function setDeviceName(name) {
  const n = String(name || '').trim().slice(0, 60);
  try { if (n) localStorage.setItem(DEVICE_KEY, n); else localStorage.removeItem(DEVICE_KEY); } catch { /* private mode: this session only */ }
  return n;
}
// Names already used for devices, this one first: offered when a place is typed.
export const knownDevices = () => [...new Set([deviceName(), ...(db.shelfFiles || []).map((f) => f.device)].filter(Boolean))];
// A word for the kind of machine this is, for the box's placeholder (never the computer's own name: a page can't read it).
export const deviceHint = () => { const ua = navigator.userAgent; return /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(ua) ? 'Phone' : /Macintosh|Mac OS X/.test(ua) ? 'Office Mac' : /Windows/.test(ua) ? 'Office PC' : 'Laptop'; };

// ----- the three outlines: one drawing each, used small on a tile and larger in the sheet and the headings -----
const PATHS = {
  book: '<path d="M5.5 4.5h10.75a1.75 1.75 0 0 1 1.75 1.75V19.5H7.25a1.75 1.75 0 0 1-1.75-1.75z"/><path d="M5.5 17.75A1.75 1.75 0 0 1 7.25 16H18"/><path d="M9 8.25h5.5"/>',
  beaker: '<path d="M9 3.5h6"/><path d="M10 3.5v5.4l-4.9 8.6a2 2 0 0 0 1.75 3h10.3a2 2 0 0 0 1.75-3L14 8.9V3.5"/><path d="M7.3 14.5h9.4"/>',
  business: '<path d="M3.5 9.25 5 4.5h14l1.5 4.75"/><path d="M3.5 9.25a2.125 2.125 0 0 0 4.25 0 2.125 2.125 0 0 0 4.25 0 2.125 2.125 0 0 0 4.25 0 2.125 2.125 0 0 0 4.25 0"/><path d="M5 11.75v7.75h14v-7.75"/><path d="M10 19.5v-4.25h4v4.25"/>',
};
export const shapeSvg = (key, size = 20) => `<svg class="sf-svg" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[key]}</svg>`;
// The three shapes in a row with this item's own marked: filled, with a bar under it, and said in words for a
// screen reader. Never colour alone.
export function positionHtml(shape, size = 20) {
  const i = R.shapeIndex(shape);
  return `<span class="sf-pos" role="img" aria-label="${R.stageName(shape)}: shelf ${i + 1} of 3">${R.SHAPES.map((s, j) => `${j ? '<i class="sf-link" aria-hidden="true"></i>' : ''}<span class="sf-sh${s.key === shape ? ' on' : ''}" title="${R.stageName(s.key)}${s.key === shape ? ' (it is here)' : ''}">${shapeSvg(s.key, size)}</span>`).join('')}</span>`;
}

// The sheet is open: a folder dropped beside it must not make the browser leave the page to show the folder.
window.addEventListener('dragover', (e) => { if (document.querySelector('#sheet[open] form.sf-item')) e.preventDefault(); });
window.addEventListener('drop', (e) => { if (document.querySelector('#sheet[open] form.sf-item')) e.preventDefault(); });
