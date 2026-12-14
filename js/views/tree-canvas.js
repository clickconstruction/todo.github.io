// Tech tree, trees with stages (Horizons → Tech tree): a list of trees, and one tree drawn as a canvas of
// named stages, left to right. A tree is a named selection of items (goals, milestones, destinations,
// projects, cards), each in one stage and one row (trees, tree_stages, tree_items). What an item requires is
// not the tree's: it is the same links the whole tree uses (tree_links, and "Waits for" between two cards),
// so a lock reads the same on every tree. Stages only count progress. The rules are in js/tree-rules.js.
//
// Everything is edited on the canvas: drag an item to another cell, drag the handle on its right edge onto
// another item to say "this comes before that", "+" in a stage to add. Each drag has a way without dragging
// (the bar under the canvas, for the keyboard and for phones, where the canvas is a list by stage).
// A drag is never interrupted: it listens on the window and is put back after a redraw (applyDrag), and this
// file's own draw() waits for it to end.
import { db, app, sb, run, esc, byId, toast, openSheet, ask, syncRow, inflight, $ } from '../state.js';
import { mountTreeMap } from './tree-map.js';
import { fmtDate } from '../dates.js';
import { keyOf, live, opensWith, wouldLoop, cardTrouble, cardLockTrouble, stageBoard, placeAt, boardSnap, boardDiff, drawFrom } from '../tree-rules.js';
import { treeOf, freshTree, cardById, addLink, removeLink, offerHold, achieve, setProject, rowsFor, rowsHtml, words, short, TYPE, hrefOf, treeSummary } from './tree.js';
import { select, clearSelection, isWide } from '../inspector.js';

const n = (x) => Number(x || 0).toLocaleString();
const plural = (k, one, many = `${one}s`) => `${n(k)} ${k === 1 ? one : many}`;
const now = () => new Date().toISOString();
const q = (t) => `“${short(t, 40)}”`;

// What the page remembers between draws (never saved): what is selected, a pick in progress ("comes before…"
// by tap), a drag in progress, the last reading of each tree (to see what a change unlocked), sideways scroll.
const S = { sel: null, pick: null, drag: null, pending: false, snap: {}, flash: null, scroll: {}, fresh: null, dragged: 0, hover: null };

export const boardById = (id) => (db.trees || []).find((t) => t.id === id && live(t)) || null;
const stagesOf = (tid) => (db.treeStages || []).filter((s) => s.tree_id === tid && live(s));
const itemsOf = (tid) => (db.treeItems || []).filter((x) => x.tree_id === tid && live(x));
const boardOf = (t) => stageBoard(treeOf(), { stages: stagesOf(t.id), items: itemsOf(t.id), gate: t.gate });
const currentTree = () => { const m = /^#horizons\/tree\/([^/]+)$/.exec(location.hash); return m ? boardById(m[1]) : null; };
const canvasEl = () => $('[data-tb-canvas]');
const nodeEl = (key) => { const c = canvasEl(); return c && c.querySelector(`[data-tb-node="${key}"]`); };

// Anything that changes data redraws the screen, but never under a drag: that draw waits for the drop.
function draw() {
  if (S.drag) { S.pending = true; return; }
  freshTree();
  app.render();
}
// For a live update (another device, Claude): the same draw, which also waits while a link is being picked.
export function redrawBoard() { if (S.pick) { S.pending = true; return; } draw(); }

// ---------- changes made elsewhere ----------
// Claude's trees and tech_tree tools and another device write the same rows. While a tree page is open
// (#horizons/tree…) they are read again at once when the database says one of them changed (listen), every
// 20 seconds as the net under that, and when the window comes back to the front: the trees, their stages
// and places, the links, the waits of the cards they name, and how the goals, projects and cards they name
// stand now. What was read is drawn by redrawBoard(), never under a drag or a pick (those wait in
// S.pending), a sheet, a field or a press: it waits and is drawn when that is over.
// A reading that began before anything was sent from here is thrown away, and read again.
const LOOK_MS = 20000;
const W = { timer: null, lookedAt: 0, looking: false, behind: false, want: false, soon: null, channel: null, named: null };
const onTreePage = () => location.hash.startsWith('#horizons/tree');
const busyNow = () => {
  const el = document.activeElement;
  const typing = !!el && !!el.tagName && (/INPUT|TEXTAREA|SELECT/.test(el.tagName) || el.isContentEditable) && !(el.closest('dialog') && !el.closest('dialog').open);
  return typing || !!document.querySelector('[data-tree-map]')?.mapBusy?.() || !!S.drag || !!document.querySelector('dialog[open]') || !!document.querySelector(':active');
};
const quiet = async (q) => { try { const { data, error } = await q; return error ? null : data || []; } catch { return null; } };
// Rows by id, 150 ids a request (an address has a length); null when any part could not be read.
const readIn = async (table, col, ids) => {
  if (!ids.length) return [];
  const parts = await Promise.all(Array.from({ length: Math.ceil(ids.length / 150) }, (_, i) => quiet(sb.from(table).select('*').in(col, ids.slice(i * 150, i * 150 + 150)))));
  return parts.some((p) => p === null) ? null : parts.flat();
};
// What the tree pages name: the two ends of every live link and every live place.
function namedIds(links, items) {
  const out = { goal: new Set(), project: new Set(), task: new Set() };
  const add = (kind, id) => { if (id && out[kind]) out[kind].add(id); };
  links.filter(live).forEach((l) => { add(l.node_kind, l.node_id); add(l.requires_kind, l.requires_id); });
  items.filter(live).forEach((x) => add(x.item_kind, x.item_id));
  return { goal: [...out.goal], project: [...out.project], task: [...out.task] };
}
// Everything a tree page draws from, as one string: two readings that differ are drawn again.
function lookStamp() {
  const rows = (list, f) => (list || []).filter(live).map(f).sort();
  const named = namedIds(db.treeLinks || [], db.treeItems || []);
  const cards = new Set(named.task);
  return JSON.stringify([
    rows(db.trees, (t) => [t.id, t.name, t.sort, t.gate]),
    rows(db.treeStages, (s) => [s.id, s.tree_id, s.name, s.sort]),
    rows(db.treeItems, (x) => [x.id, x.tree_id, x.stage_id, x.row, x.item_kind, x.item_id]),
    rows(db.treeLinks, (l) => [l.id, l.state, l.node_kind, l.node_id, l.requires_kind, l.requires_id, l.requires_title || '', l.why || '']),
    named.goal.map((id) => byId(db.goals || [], id)).filter(Boolean).map((g) => [g.id, g.title, g.kind, g.status, g.why]).sort(),
    named.project.map((id) => byId(db.projects, id)).filter(Boolean).map((p) => [p.id, p.name, p.status, p.notes]).sort(),
    named.task.map(cardById).filter(Boolean).map((c) => [c.id, c.title, c.notes, c.project_id, !!c.completed_at, !!c.dropped_at]).sort(),
    (db.taskWaits || []).filter((w) => cards.has(w.task_id)).map((w) => `${w.task_id}>${w.waits_for}`).sort(),
  ]);
}
function drawWhatCame() {
  if (!onTreePage()) { W.behind = false; return; }
  if (busyNow()) { W.behind = true; return; }
  W.behind = false;
  redrawBoard();
}
async function look(now = false) {
  if (!app.user || !onTreePage()) { stopWatch(); return; }
  if (W.behind && !busyNow()) drawWhatCame();
  if (W.looking || app.libraryLoading || inflight.n || document.visibilityState === 'hidden') return; // W.want stays: the next tick asks again
  if (!now && !W.want && Date.now() - W.lookedAt < (window.__tbLookMs || LOOK_MS)) return;
  W.looking = true; W.lookedAt = Date.now(); W.want = false;
  let read = false;
  try {
    const at = inflight.sent; freshTree(); const before = lookStamp();
    const [trees, stages, items, links] = await Promise.all([
      quiet(sb.from('trees').select('*').is('archived_at', null).order('sort')),
      quiet(sb.from('tree_stages').select('*').is('archived_at', null).order('sort')),
      quiet(sb.from('tree_items').select('*').is('archived_at', null)),
      quiet(sb.from('tree_links').select('*').is('archived_at', null)),
    ]);
    if (!trees || !stages || !items || !links) { read = true; return; } // offline: the next timed look reads it
    const named = namedIds(links, items);
    const [goals, projects, tasks, waits] = await Promise.all([readIn('goals', 'id', named.goal), readIn('projects', 'id', named.project), readIn('tasks', 'id', named.task), readIn('task_waits', 'task_id', named.task)]);
    if (!goals || !projects || !tasks || !waits) { read = true; return; }
    if (at !== inflight.sent || inflight.n) return; // changed here meanwhile: what was read may be older, so it is read again
    read = true;
    Object.assign(db, { trees, treeStages: stages, treeItems: items, treeLinks: links });
    const merge = (list, rows) => rows.forEach((row) => { const old = byId(list, row.id); if (old) Object.assign(old, row); else list.push(row); });
    merge((db.goals = db.goals || []), goals);
    merge(db.projects, projects);
    db.treeTasks = db.treeTasks || [];
    tasks.forEach((row) => { const old = byId(db.tasks, row.id) || byId(db.treeTasks, row.id); if (old) Object.assign(old, row); else db.treeTasks.push(row); });
    const cards = new Set(named.task);
    db.taskWaits = [...(db.taskWaits || []).filter((w) => !cards.has(w.task_id)), ...waits];
    freshTree(); W.named = null;
    if (lookStamp() !== before) drawWhatCame();
  } finally {
    W.looking = false;
    if (!read) W.want = true; // thrown away: asked again on the next tick
    else if (W.want) lookSoon(); // something else changed while this was being read
  }
}
// Told at once: while a tree page is open the app listens for changes to these rows (Supabase realtime; the
// tables are in its publication since migration 20261121000001, and each subscription is the owner's rows
// only). An event carries nothing into the page: it only says "look now", and the look reads everything as
// before, so a missed, doubled or late event costs nothing. Not every event is news: one that says what this
// page already holds (the echo of a change made here) and one about a goal, project or card no tree names
// are let go. "Waits for" links are not listened to (they are deleted outright, and a delete is told to every
// listener), so a wait made elsewhere comes with the next timed look.
const LIVE = ['trees', 'tree_stages', 'tree_items', 'tree_links', 'goals', 'projects', 'tasks'];
const LISTS = { trees: 'trees', tree_stages: 'treeStages', tree_items: 'treeItems', tree_links: 'treeLinks', goals: 'goals', projects: 'projects' };
const sameTime = (a, b) => !!a && !!b && Date.parse(a) === Date.parse(b);
function lookSoon() {
  W.want = true;
  if (!W.soon) W.soon = setTimeout(() => { W.soon = null; if (W.want) look(true); }, 120); // a burst of changes is one look
}
function onChange(table, p) {
  const row = (p && (p.new && p.new.id ? p.new : p.old)) || {};
  if (!row.id) { lookSoon(); return; }
  const held = table === 'tasks' ? cardById(row.id) : byId(db[LISTS[table]] || [], row.id);
  if (held && p.new && sameTime(held.updated_at, p.new.updated_at)) return; // already here
  if (table === 'goals' || table === 'projects' || table === 'tasks') {
    if (!W.named) { const n = namedIds(db.treeLinks || [], db.treeItems || []); W.named = new Set([...n.goal, ...n.project, ...n.task]); }
    if (!W.named.has(row.id)) return; // not on any tree
  }
  lookSoon();
}
function listen() {
  if (W.channel || !sb.channel || !app.user) return;
  try {
    let ch = sb.channel('trees');
    for (const table of LIVE) ch = ch.on('postgres_changes', { event: '*', schema: 'public', table, filter: `user_id=eq.${app.user.id}` }, (p) => onChange(table, p));
    W.channel = ch.subscribe();
  } catch { W.channel = null; }
}
function stopWatch() {
  if (W.timer) { clearInterval(W.timer); W.timer = null; }
  if (W.soon) { clearTimeout(W.soon); W.soon = null; }
  if (W.channel) { try { sb.removeChannel(W.channel); } catch { /* ignore */ } W.channel = null; }
  W.behind = false; W.want = false; W.named = null;
}
// Called after every draw of a tree page: the watch runs while one is open, and stops itself on leaving.
function ensureWatch() {
  W.named = null; // a draw may follow a change in what the trees name
  if (W.timer || !app.user || !onTreePage()) return;
  W.lookedAt = Date.now(); // what is on the screen was just read or just changed here
  W.timer = setInterval(look, Math.min(2000, window.__tbLookMs || LOOK_MS));
  listen();
}
const lookNow = () => { if (W.timer && document.visibilityState !== 'hidden' && Date.now() - W.lookedAt > 2000) look(true); };
document.addEventListener('visibilitychange', lookNow);
window.addEventListener('focus', lookNow);
window.__resetTreeWatch = () => { stopWatch(); W.lookedAt = 0; W.looking = false; }; // for the smoke suite

// The links between two items that are both on this tree: accepted ones, and proposed ones (dashed).
function edgesOf(board) {
  const out = [];
  board.placed.forEach(({ node }) => {
    node.requires.forEach((r) => { if (board.placed.has(r.key)) out.push({ id: r.link.wait ? `w:${r.link.task_id}:${r.link.waits_for}` : r.link.id, from: r.key, to: node.key, wait: !!r.link.wait, link: r.link }); });
    node.proposed.forEach((p) => { if (p.key && board.placed.has(p.key)) out.push({ id: p.link.id, from: p.key, to: node.key, dash: true, link: p.link }); });
  });
  return out;
}
const edgeById = (board, id) => edgesOf(board).find((e) => e.id === id) || null;

// ---------- the list of trees ----------
const DOT = { achieved: 'd', open: 'o', ready: 'o', locked: 'l', held: 'l', unmapped: 'l' };
function miniMap(board) {
  return `<span class="tb-mini" aria-hidden="true">${board.stages.map((s) => `<span class="tb-mini-col ${s.cleared ? 'cleared' : ''}">${s.items.slice(0, 7).map((c) => `<i class="${DOT[c.node.state] || 'l'}"></i>`).join('') || '<i class="e"></i>'}</span>`).join('')}</span>`;
}
function treeCard(t) {
  const b = boardOf(t);
  const at = b.current ? b.current.index + 1 : b.stages.length;
  const pct = b.total ? Math.round((b.done / b.total) * 100) : 0;
  const where = !b.total ? 'Nothing on it yet' : b.done === b.total ? 'Every stage cleared' : `Stage ${n(at)} of ${n(b.stages.length)}: ${esc(b.current.stage.name)}`;
  return `<a class="tb-tree" href="#horizons/tree/${t.id}" data-tb-tree="${t.id}"><b>${esc(t.name)}</b>${miniMap(b)}
    <span class="hz-bar big"><i style="width:${pct}%"></i></span>
    <span class="hint">${where} · ${n(b.done)} of ${n(b.total)} done${b.next.length ? ` · next: ${esc(b.next.slice(0, 2).map((x) => short(x.title, 26)).join(', '))}` : ''}</span></a>`;
}
export function viewTrees() {
  const tree = treeOf();
  const trees = (db.trees || []).filter(live).sort((a, b) => (a.sort || 0) - (b.sort || 0) || String(a.created_at).localeCompare(String(b.created_at)));
  const ready = tree.shown.filter((x) => x.state === 'ready');
  const all = treeSummary();
  return `<a class="back" href="#horizons">‹ Horizons</a>
    <div class="view-head"><h1 class="horizons">Tech tree</h1><span class="head-actions"><a class="btn small" href="#horizons/tree/review" title="What did I unlock, what is open and am I working on it, and is every destination still one I want?">Review</a><button class="btn small primary" data-tb="new-tree">+ New tree</button></span></div>
    <p class="view-sub">Each tree is one path you are working through: stages left to right, and links that say what unlocks what.</p>
    ${ready.length ? `<div class="tt-ready" role="status">${ready.slice(0, 5).map((x) => `<span><b>Unlocked:</b> ${esc(x.title)} <button class="btn small primary" data-tt="start" data-key="${x.key}">Start it</button></span>`).join('')}${ready.length > 5 ? `<span class="hint">and ${n(ready.length - 5)} more, in the review</span>` : ''}</div>` : ''}
    <div class="tb-trees">${trees.map(treeCard).join('')}
      <a class="tb-tree tb-tree-all" href="#horizons/tree/all"><b>The whole tree</b><span class="hint">Everything linked in your library, in one drawing${tree.shown.length ? `: ${esc(all.sub)}` : ''}</span>${all.chips ? `<span class="tb-chips">${all.chips}</span>` : ''}</a>
      <button class="tb-tree tb-tree-new" data-tb="new-tree"><b>+ New tree</b><span class="hint">Empty, or drawn from a goal, a project or a folder</span></button></div>`;
}

// ---------- one tree ----------
const ICON = { goal: '◎', milestone: '◆', destination: '⚑', project: '▤', card: '' };
function subLine(c, board) {
  const node = c.node;
  if (node.state === 'achieved') return `done${node.at ? ` ${esc(fmtDate(node.at))}` : ''}`;
  if (node.state === 'locked') {
    const first = node.unmet[0];
    const away = node.unmet.filter((u) => !board.placed.has(u.key)).length;
    return `needs ${esc(short(first.title, 24))}${node.unmet.length > 1 ? ` +${node.unmet.length - 1}` : ''}${away ? ' <span class="tb-away" title="Something it needs is not on this tree">↗</span>' : ''}`;
  }
  if (node.state === 'ready') return 'unlocked · on hold';
  if (node.state === 'held') return 'on hold';
  if (node.state === 'unmapped') return 'no path yet';
  if (c.gated) return 'clear the stage before first';
  if (node.type === 'card') return node.in ? `in ${esc(short(node.in, 24))}` : 'a card to do';
  return node.type === 'milestone' ? 'tick it when it’s true' : 'open now';
}
function nodeHtml(c, board) {
  const node = c.node;
  const next = (node.state === 'open' || node.state === 'ready') && !c.gated;
  const tickable = node.state === 'open' && node.kind !== 'project';
  const mark = node.done ? '<span class="tb-mark done" aria-hidden="true">✓</span>'
    : tickable ? `<button class="tb-mark tick" data-tb="done" data-key="${node.key}" aria-label="Mark ${esc(node.title)} done" title="${node.kind === 'task' ? 'Done' : 'It’s true'}"></button>`
      : `<span class="tb-mark ${node.state === 'locked' ? 'lock' : 'type'}" aria-hidden="true">${node.state === 'locked' ? '' : ICON[node.type] || '○'}</span>`;
  const leads = node.unlocks.map((k) => treeOf().nodes.get(k)).filter((x) => x && !x.gone && !x.done);
  return `<div class="tb-node tb-${node.state} tb-type-${node.type} ${next ? 'tb-next' : ''}" style="grid-column:${c.col + 1};grid-row:${c.row + 2}" data-tb="node" data-tb-node="${node.key}" data-item="${c.item.id}" data-stage="${c.stage}" data-row="${c.row}" tabindex="0" role="button" aria-label="${esc(node.title)}: ${esc(TYPE[node.type])}, ${esc(node.state === 'achieved' ? 'done' : node.state)}${node.state === 'locked' ? `, needs ${esc(node.unmet.map((u) => u.title).join(', '))}` : ''}">
    ${mark}<span class="tb-body"><span class="tb-kind">${esc(TYPE[node.type])}${next ? ' <i class="tb-tag">next</i>' : ''}</span><b class="tb-title">${esc(node.title)}</b>
    <span class="tb-sub">${subLine(c, board)}</span>${leads.length ? `<span class="tb-leads">unlocks ${esc(leads.slice(0, 2).map((x) => short(x.title, 24)).join(', '))}${leads.length > 2 ? ` +${leads.length - 2}` : ''}</span>` : ''}
    ${node.state === 'ready' ? `<button class="btn small primary" data-tt="start" data-key="${node.key}">Start it</button>` : ''}</span>
    <span class="tb-handle" data-tb-handle aria-hidden="true" title="Drag onto what this comes before"></span></div>`;
}
let classic = false;
export function viewBoard(t) {
  if (!classic && stagesOf(t.id).length) return `<div data-tree-map="${esc(t.id)}" data-user="${esc(app.user.id)}"></div>`;
  const board = boardOf(t);
  const tree = treeOf();
  const cols = board.stages.length;
  const rows = board.rows + 1; // a free row under the longest stage, to drop into
  const edges = edgesOf(board);
  const dashed = edges.filter((e) => e.dash).length;
  const open = board.next.length;
  const locked = [...board.placed.values()].filter((c) => c.node.state === 'locked').length;
  const head = (s) => `<div class="tb-head ${s.cleared ? 'cleared' : ''} ${board.current && board.current.stage.id === s.stage.id ? 'here' : ''}" style="grid-column:${s.index + 1};grid-row:1;--p:${s.total ? Math.round((s.done / s.total) * 100) : 0}%" data-tb-stage="${s.stage.id}">
      <button class="tb-stage-name" data-tb="rename-stage" data-stage="${s.stage.id}" title="Rename this stage">${esc(s.stage.name)}</button>
      <span class="tb-count" title="${s.cleared ? 'Every item in this stage is done' : ''}">${s.cleared ? '✓ cleared' : s.total ? `${n(s.done)} of ${n(s.total)}` : 'empty'}</span>
      <details class="tb-menu"><summary aria-label="More for the stage ${esc(s.stage.name)}">⋯</summary><div class="tb-menu-list">
        <button data-tb="rename-stage" data-stage="${s.stage.id}">Rename</button>
        <button data-tb="stage-left" data-stage="${s.stage.id}" ${s.index === 0 ? 'disabled' : ''}>Move left</button>
        <button data-tb="stage-right" data-stage="${s.stage.id}" ${s.index === cols - 1 ? 'disabled' : ''}>Move right</button>
        <button data-tb="stage-tidy" data-stage="${s.stage.id}" ${s.items.some((c, i) => c.row !== i) ? '' : 'disabled'} title="Move its items up into the empty rows">Close the gaps</button>
        <button data-tb="stage-away" data-stage="${s.stage.id}" ${s.total ? 'disabled title="Move its items to another stage first"' : ''}>Put away</button></div></details></div>`;
  const lane = (s) => `<div class="tb-lane ${s.cleared ? 'cleared' : ''}" style="grid-column:${s.index + 1};grid-row:1 / -1" aria-hidden="true"></div>`;
  const add = (s) => `<button class="tb-add" style="grid-column:${s.index + 1};grid-row:${s.rows + 2}" data-tb="add" data-stage="${s.stage.id}" data-row="${s.rows}" aria-label="Add to ${esc(s.stage.name)}">+</button>`;
  const slots = board.stages.map((s) => { const taken = new Set(s.items.map((c) => c.row)); taken.add(s.rows);
    return Array.from({ length: rows }, (_, r) => (taken.has(r) ? '' : `<div class="tb-slot" style="grid-column:${s.index + 1};grid-row:${r + 2}" data-stage="${s.stage.id}" data-row="${r}"></div>`)).join(''); }).join('');
  const strip = board.stages.map((s) => `<button class="tb-pill ${s.cleared ? 'cleared' : ''} ${board.current && board.current.stage.id === s.stage.id ? 'here' : ''}" data-tb="jump" data-stage="${s.stage.id}"><i style="width:${s.total ? Math.round((s.done / s.total) * 100) : 0}%"></i><span>${esc(s.stage.name)}</span><em>${s.cleared ? '✓' : s.total ? `${n(s.done)}/${n(s.total)}` : '–'}</em></button>`).join('<span class="tb-pill-join" aria-hidden="true"></span>');
  return `<a class="back" href="#horizons/tree">‹ Trees</a>
    <div class="view-head"><h1 class="horizons"><button class="tb-name" data-tb="rename-tree" title="Rename this tree">${esc(t.name)}</button></h1><span class="head-actions"><button class="btn small" data-tb="add-stage">+ Stage</button>
      ${cols ? '<button class="btn small primary" data-tb="interactive">Interactive map</button>' : ''}
      <details class="tb-menu tb-menu-tree"><summary class="btn small" aria-label="More for this tree">⋯</summary><div class="tb-menu-list"><button data-tb="rename-tree">Rename</button><a href="#horizons/tree/all">See the whole tree</a><button data-tb="tree-away">Put this tree away</button></div></details></span></div>
    <p class="hint tb-counts">${board.total ? `${n(board.done)} of ${n(board.total)} done · ${n(open)} open now · ${n(locked)} locked` : 'Nothing on this tree yet: press + in a stage.'}${dashed ? ` · ${plural(dashed, 'proposed link')}, dashed: select one to accept or dismiss` : ''}</p>
    <div class="tb-wrap" data-tb-board="${t.id}">
      <div class="tb-strip" role="group" aria-label="Stages">${strip}</div>
      <div class="tb-flash" data-tb-flash role="status" aria-live="polite"></div>
      ${cols ? `<div class="tb-scroll" data-tb-scroll><div class="tb-canvas" data-tb-canvas style="--tb-cols:${cols};--tb-rows:${rows}"><svg class="tb-lines" aria-hidden="true"></svg>
        ${board.stages.map(lane).join('')}${slots}
        ${board.stages.map((s) => `${head(s)}${s.items.map((c) => nodeHtml(c, board)).join('')}${add(s)}`).join('')}
        <button class="tb-ghost-stage" style="grid-column:${cols + 1};grid-row:1 / -1" data-tb="add-stage" aria-label="Add a stage"><span>+ Stage</span></button></div></div>`
    : '<p class="empty">No stages yet. <button class="btn small primary" data-tb="add-stage">+ Stage</button></p>'}
      <div class="tb-bar" data-tb-bar role="toolbar" aria-label="The selected item" hidden></div>
    </div>
    <p class="hint tb-legend"><i class="tt-dot tt-achieved"></i>Done <i class="tt-dot tt-open"></i>Open now <i class="tt-dot tt-locked"></i>Locked <span class="tt-dash"></span>Proposed <span class="tb-how">Drag an item to move it · drag the dot on its right edge onto what it comes before · or select it and use the bar</span></p>`;
}

// ---------- after the draw: lines, what changed, the bar ----------
const ARROWS = ['', 'done', 'hot', 'bad'].map((k) => `<marker id="tb-arr${k ? `-${k}` : ''}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z"/></marker>`).join('');
// A line from what comes first (a) to what it unlocks (b), as boxes on the canvas.
function route(a, b) {
  const f = (v) => v.toFixed(1);
  const y1 = a.top + a.height / 2; const y2 = b.top + b.height / 2;
  if (b.left >= a.right + 16) { const x1 = a.right; const x2 = b.left - 6; const mid = (x1 + x2) / 2; return `M${f(x1)} ${f(y1)}C${f(mid)} ${f(y1)} ${f(mid)} ${f(y2)} ${f(x2)} ${f(y2)}`; }
  if (Math.abs(b.left - a.left) < 8) { // the same stage: a bracket in the gap on the right
    const down = y2 > y1 ? 1 : -1; const bulge = 30;
    return `M${f(a.right)} ${f(y1 + 8 * down)}C${f(a.right + bulge)} ${f(y1 + 8 * down)} ${f(b.right + bulge)} ${f(y2 - 8 * down)} ${f(b.right + 6)} ${f(y2 - 8 * down)}`;
  }
  return `M${f(a.left)} ${f(y1)}C${f(a.left - 34)} ${f(y1)} ${f(b.right + 40)} ${f(y2)} ${f(b.right + 6)} ${f(y2)}`; // it sits in an earlier stage: the line runs back
}
const boxIn = (el, canvas) => { const c = canvas.getBoundingClientRect(); const r = el.getBoundingClientRect(); return { left: r.left - c.left, right: r.right - c.left, top: r.top - c.top, height: r.height, width: r.width }; };
function drawLines() {
  const canvas = canvasEl(); const t = currentTree();
  if (!canvas || !t) return;
  const svg = $('.tb-lines', canvas);
  svg.setAttribute('width', canvas.scrollWidth); svg.setAttribute('height', canvas.scrollHeight);
  const board = boardOf(t); const tree = treeOf();
  const sel = S.sel && S.sel.t === 'node' ? S.sel.key : null;
  const paths = edgesOf(board).map((e) => {
    const a = nodeEl(e.from); const b = nodeEl(e.to);
    if (!a || !b) return '';
    const met = (tree.nodes.get(e.from) || {}).done;
    const hot = (S.sel && S.sel.t === 'link' && S.sel.id === e.id) || sel === e.from || sel === e.to;
    const d = route(boxIn(a, canvas), boxIn(b, canvas));
    const lit = met && S.flash && S.flash.tree === t.id && Date.now() - S.flash.at < 1500 && S.flash.unlocked.includes(e.to);
    return `<g class="tb-edge ${e.dash ? 'dash' : ''} ${met ? 'met' : ''} ${hot ? 'hot' : ''} ${S.fresh === e.id || lit ? 'new' : ''}" data-tb="link" data-edge="${esc(e.id)}" data-from="${e.from}" data-to="${e.to}"><path class="hit" d="${d}"/><path class="line" d="${d}" marker-end="url(#tb-arr${hot ? '-hot' : met ? '-done' : ''})"/></g>`;
  });
  svg.innerHTML = `<defs>${ARROWS}</defs>${paths.join('')}<path class="tb-temp" hidden/>`;
  applyTrace();
}
// The path through an item: everything it rests on and everything it leads to, among what is on this tree.
function chainOf(board, tree, key) {
  const out = new Set([key]);
  const walk = (k, next) => next(tree.nodes.get(k) || {}).forEach((x) => { if (board.placed.has(x) && !out.has(x)) { out.add(x); walk(x, next); } });
  walk(key, (x) => (x.requires || []).map((r) => r.key));
  walk(key, (x) => x.unlocks || []);
  return out;
}
// Point at an item (or select it) and its path stays lit while the rest steps back. Marks only: nothing is redrawn.
function applyTrace() {
  const wrap = $('[data-tb-board]'); const t = currentTree();
  if (!wrap || !t) return;
  const key = S.drag || S.pick ? null : S.hover || (S.sel && S.sel.t === 'node' ? S.sel.key : null);
  const board = key ? boardOf(t) : null;
  const on = board && board.placed.has(key) ? chainOf(board, treeOf(), key) : null;
  wrap.classList.toggle('tb-tracing', !!on && on.size > 1);
  wrap.querySelectorAll('.tb-node').forEach((el) => el.classList.toggle('tb-on', !!on && on.has(el.dataset.tbNode)));
  wrap.querySelectorAll('.tb-edge').forEach((el) => el.classList.toggle('on', !!on && on.has(el.dataset.from) && on.has(el.dataset.to)));
}
let hoverT = 0; let hoverWant = null;
document.addEventListener('mouseover', (e) => {
  if (!canvasEl() || matchMedia('(hover: none)').matches) return;
  const el = e.target.closest && e.target.closest('[data-tb-canvas] .tb-node');
  const key = el ? el.dataset.tbNode : null;
  if (key === hoverWant) return;
  hoverWant = key; clearTimeout(hoverT);
  hoverT = setTimeout(() => { S.hover = key; applyTrace(); }, key ? 220 : 90);
});
let sizeWatch = null;
export function mountBoard() {
  ensureWatch();
  const wrap = $('[data-tb-board]');
  if (sizeWatch) { sizeWatch.disconnect(); sizeWatch = null; }
  const host = $('[data-tree-map]');
  if (host) {
    S.sel = S.pick = null;
    mountTreeMap(host, {
      board: boardOf, place, trouble: linkTrouble, done: markDone, open: openItem,
      classic: () => { classic = true; draw(); },
      manage: (act, id) => act === 'stage' ? addStage(currentTree()) : renameStage(id),
    });
    return;
  }
  if (!wrap) { S.sel = null; S.pick = null; return; }
  const t = boardById(wrap.dataset.tbBoard);
  if (!t) return;
  const board = boardOf(t);
  if (S.sel && S.sel.tree !== t.id) { S.sel = null; S.pick = null; }
  const scroller = $('[data-tb-scroll]', wrap);
  if (scroller) { scroller.scrollLeft = S.scroll[t.id] || 0; scroller.addEventListener('scroll', () => { S.scroll[t.id] = scroller.scrollLeft; }, { passive: true }); }
  // What did the last change do? Compare with the last reading of this tree.
  const snap = boardSnap(board);
  const diff = boardDiff(S.snap[t.id], snap);
  S.snap[t.id] = snap;
  if (diff.unlocked.length || diff.cleared.length) {
    const names = diff.unlocked.map((k) => (board.placed.get(k) || {}).node).filter(Boolean).map((x) => x.title);
    const stages = diff.cleared.map((id) => board.stages.find((s) => s.stage.id === id)).filter(Boolean).map((s) => s.stage.name);
    S.flash = { tree: t.id, at: Date.now(), unlocked: diff.unlocked, cleared: diff.cleared, names, stages, all: board.total > 0 && board.done === board.total };
  }
  showFlash(wrap);
  drawLines();
  if (canvasEl() && window.ResizeObserver) { let raf = 0; sizeWatch = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(drawLines); }); sizeWatch.observe(canvasEl()); }
  applySel();
  applyDrag();
}
const FLASH_MS = 5200;
function showFlash(wrap) {
  const f = S.flash; const el = $('[data-tb-flash]', wrap);
  if (!el) return;
  if (!f || f.tree !== wrap.dataset.tbBoard || Date.now() - f.at > FLASH_MS) { el.innerHTML = ''; return; }
  el.innerHTML = `${f.stages.map((s) => `<span class="tb-flash-clear"><b>Stage cleared</b> ${esc(s)}</span>`).join('')}${f.names.length ? `<span class="tb-flash-open"><b>Unlocked</b> ${esc(f.names.slice(0, 3).map((x) => short(x, 30)).join(', '))}${f.names.length > 3 ? ` +${f.names.length - 3}` : ''}</span>` : ''}${f.all ? '<span class="tb-flash-clear"><b>The whole tree is done</b></span>' : ''}`;
  f.unlocked.forEach((k) => { const x = nodeEl(k); if (x) x.classList.add('tb-just-open'); });
  f.cleared.forEach((id) => wrap.querySelectorAll(`[data-tb-stage="${id}"], .tb-pill[data-stage="${id}"]`).forEach((x) => x.classList.add('tb-just-cleared')));
  clearTimeout(showFlash.t);
  showFlash.t = setTimeout(() => { const w = $('[data-tb-board]'); if (w) { const e2 = $('[data-tb-flash]', w); if (e2) e2.innerHTML = ''; w.querySelectorAll('.tb-just-open, .tb-just-cleared').forEach((x) => x.classList.remove('tb-just-open', 'tb-just-cleared')); } }, Math.max(200, FLASH_MS - (Date.now() - f.at)));
}

// ---------- selection and the bar (every drag's other way) ----------
function setSel(sel, { open = true } = {}) {
  const t = currentTree();
  S.sel = sel && t ? { ...sel, tree: t.id } : null;
  if (sel && sel.t === 'node' && open && isWide()) { // as the rest of the app opens a card or a project: the side panel
    const [kind, id] = sel.key.split(':');
    if (kind === 'task' && byId(db.tasks, id)) select('task', id);
    else if (kind === 'project') select('project', id);
    else if (app.selected) clearSelection();
  } else if (!sel && app.selected) clearSelection();
  applySel();
  drawLines();
}
function applySel() {
  const wrap = $('[data-tb-board]'); const t = currentTree();
  if (!wrap || !t) return;
  const board = boardOf(t); const tree = treeOf();
  wrap.querySelectorAll('.tb-node').forEach((el) => {
    const key = el.dataset.tbNode;
    el.classList.toggle('sel', !!S.sel && S.sel.t === 'node' && S.sel.key === key);
    el.classList.remove('tb-can', 'tb-cant', 'tb-need');
    if (S.pick) { const [from, to] = S.pick.dir === 'before' ? [S.pick.from, key] : [key, S.pick.from]; el.classList.add(key === S.pick.from ? 'sel' : linkTrouble(from, to) ? 'tb-cant' : 'tb-can'); }
  });
  wrap.classList.toggle('tb-picking', !!S.pick);
  const sel = S.sel && S.sel.t === 'node' ? tree.nodes.get(S.sel.key) : null;
  if (sel && !S.pick) sel.unmet.forEach((u) => { const el = nodeEl(u.key); if (el) el.classList.add('tb-need'); });
  const bar = $('[data-tb-bar]', wrap);
  const html = barHtml(board, tree);
  bar.hidden = !html; bar.innerHTML = html;
  applyTrace();
  // A phone's bar sits over the list: keep the tapped item in view above it.
  const el = !bar.hidden && !S.pick && S.sel && S.sel.t === 'node' && matchMedia('(max-width: 700px)').matches ? nodeEl(S.sel.key) : null;
  if (el && el.getBoundingClientRect().bottom > bar.getBoundingClientRect().top - 8) el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
function barHtml(board, tree) {
  if (S.pick) {
    const from = tree.nodes.get(S.pick.from);
    return `<span class="tb-bar-t"><b>${S.pick.dir === 'before' ? `Pick what comes after ${esc(q(from.title))}` : `Pick what ${esc(q(from.title))} needs first`}</b><span class="hint">Press the item. Greyed ones would make a loop.</span></span><span class="tb-bar-btns"><button class="btn small" data-tb="pick-cancel">Cancel</button></span>`;
  }
  if (!S.sel) return '';
  if (S.sel.t === 'link') {
    const e = edgeById(board, S.sel.id);
    if (!e) return '';
    const a = tree.nodes.get(e.from); const b = tree.nodes.get(e.to);
    return `<span class="tb-bar-t"><b>${esc(short(a.title, 30))} → ${esc(short(b.title, 30))}</b><span class="hint">${e.dash ? `Proposed${e.link.proposed_by === 'agent' ? ' by Claude' : ''}: ${esc(e.link.why || 'nothing changes until you accept')}` : `${esc(q(b.title))} needs ${esc(q(a.title))}${e.wait ? ' (“Waits for”, the same link the card shows)' : ''}`}</span></span>
      <span class="tb-bar-btns">${e.dash ? `<button class="btn small primary" data-tt="accept" data-id="${e.id}">Accept</button><button class="btn small" data-tt="dismiss" data-id="${e.id}">Dismiss</button>` : `<button class="btn small" data-tb="unlink" data-edge="${esc(e.id)}">Remove link</button>`}<button class="btn small tb-x" data-tb="deselect" aria-label="Close">✕</button></span>`;
  }
  const c = board.placed.get(S.sel.key);
  if (!c) return '';
  const node = c.node; const s = board.stages[c.col];
  const chip = (r, dir) => { const x = tree.nodes.get(r.key); const on = board.placed.has(r.key); const id = r.link.wait ? `w:${r.link.task_id}:${r.link.waits_for}` : r.link.id;
    return `<span class="tb-chip ${x && x.done ? 'met' : ''}">${dir === 'needs' && x && x.done ? '✓ ' : ''}${esc(short(x ? x.title : '', 26))}${on ? '' : `<button data-tb="bring" data-key="${r.key}" title="Not on this tree: add it" aria-label="Add ${esc(x ? x.title : '')} to this tree">+ add</button>`}<button data-tb="unlink" data-edge="${esc(id)}" aria-label="Remove the link to ${esc(x ? x.title : '')}">✕</button></span>`; };
  const unl = node.unlocks.map((k) => { const x = tree.nodes.get(k); const r = x && x.requires.find((y) => y.key === node.key); return r ? chip({ key: k, link: r.link }, 'unlocks') : ''; }).join('');
  const act = node.done ? `<button class="btn small" data-tb="undone" data-key="${node.key}">Not done after all</button>`
    : node.state === 'ready' ? `<button class="btn small primary" data-tt="start" data-key="${node.key}">Start it</button>`
      : `<button class="btn small ${node.state === 'open' ? 'primary' : ''}" data-tb="done" data-key="${node.key}">${node.kind === 'project' ? 'Mark complete' : node.kind === 'goal' ? '✓ It’s true' : '✓ Done'}</button>`;
  return `<span class="tb-bar-t"><b>${esc(short(node.title, 44))}</b><span class="hint">${esc(TYPE[node.type])} · ${esc(s.stage.name)}</span></span>
    <span class="tb-bar-btns"><button class="btn small" data-tb="open" data-key="${node.key}">Open</button>${act}
      <span class="tb-sep"></span><button class="btn small" data-tb="pick" data-dir="before" data-key="${node.key}" title="Say what this comes before">Comes before…</button><button class="btn small" data-tb="pick" data-dir="after" data-key="${node.key}" title="Say what this needs first">Needs…</button>
      <span class="tb-sep"></span><span class="tb-arrows" role="group" aria-label="Move"><button class="btn small" data-tb="nudge" data-dx="-1" ${c.col === 0 ? 'disabled' : ''} aria-label="Move to the stage before" title="To the stage before">◀</button><button class="btn small" data-tb="nudge" data-dy="-1" ${c.row === 0 ? 'disabled' : ''} aria-label="Move up" title="Up">▲</button><button class="btn small" data-tb="nudge" data-dy="1" aria-label="Move down" title="Down">▼</button><button class="btn small" data-tb="nudge" data-dx="1" ${c.col === board.stages.length - 1 ? 'disabled' : ''} aria-label="Move to the next stage" title="To the next stage">▶</button></span>
      <span class="tb-sep"></span><button class="btn small" data-tb="take-off" data-key="${node.key}" title="It stays in your library, with its links">Take off this tree</button><button class="btn small tb-x" data-tb="deselect" aria-label="Close">✕</button></span>
    ${node.requires.length || unl ? `<span class="tb-bar-links">${node.requires.length ? `<span class="hint">needs</span>${node.requires.map((r) => chip(r, 'needs')).join('')}` : ''}${unl ? `<span class="hint">unlocks</span>${unl}` : ''}</span>` : ''}`;
}

// ---------- links ----------
const allCards = () => [...db.tasks, ...(db.treeTasks || [])];
// Why "from comes before to" can't be said, in words; '' when it can.
function linkTrouble(from, to) {
  const tree = treeOf();
  const a = tree.nodes.get(from); const b = tree.nodes.get(to);
  if (!a || !b) return 'That item isn’t there.';
  if (from === to) return 'It can’t come before itself.';
  if (b.requires.some((r) => r.key === from)) return 'That link is already there.';
  if (b.done) return `${q(b.title)} is already done.`;
  if (a.kind === 'task' && b.kind === 'task') {
    const up = (id) => { const out = []; for (let x = cardById(id), i = 0; x && x.parent_id && i < 8; i++) { out.push(x.parent_id); x = cardById(x.parent_id); } return out; };
    if (up(a.id).includes(b.id) || up(b.id).includes(a.id)) return 'A card can’t wait for one of its own steps, or for the card it’s a step of.';
  } else if (a.kind === 'task') { const why = cardTrouble({ kind: b.kind, id: b.id }, cardById(a.id)); if (why) return why; } else if (b.kind === 'task') { const why = cardLockTrouble(cardById(b.id), { kind: a.kind, id: a.id }); if (why) return why; }
  if (wouldLoop(db.treeLinks || [], to, from, allCards(), db.taskWaits || [])) return `That would make a loop: ${q(b.title)} already comes before ${q(a.title)}.`;
  return '';
}
function refuse(why, key) {
  const el = key && nodeEl(key);
  if (el) { el.classList.remove('tb-shake'); void el.offsetWidth; el.classList.add('tb-shake'); setTimeout(() => el.classList.remove('tb-shake'), 500); }
  toast(why);
}
// "from comes before to". Two cards: "Waits for" (the link the cards already use). Anything else: a tree link.
async function connect(from, to) {
  const why = linkTrouble(from, to);
  if (why) { refuse(why, to); return false; }
  const tree = treeOf(); const a = tree.nodes.get(from); const b = tree.nodes.get(to);
  if (a.kind === 'task' && b.kind === 'task') {
    const rows = await run(sb.from('task_waits').insert({ task_id: b.id, waits_for: a.id }).select());
    db.taskWaits.push(...rows);
    S.fresh = `w:${b.id}:${a.id}`;
    draw();
    toast(a.done ? `Linked: ${q(a.title)} comes before ${q(b.title)}` : `${q(b.title)} now waits for ${q(a.title)}`, [{ label: 'Undo', run: () => dropWait(b.id, a.id) }]);
  } else {
    const row = await addLink(to, from, { quiet: true });
    if (!row) return false;
    S.fresh = row.id;
    draw();
    if (!offerHold(to)) toast(a.done ? `Linked: ${q(a.title)} comes before ${q(b.title)}` : `${q(b.title)} is locked until ${q(a.title)} is done`, [{ label: 'Undo', run: () => removeLink(row.id) }]);
  }
  setTimeout(() => { S.fresh = null; }, 1400);
  return true;
}
async function dropWait(taskId, otherId) {
  await run(sb.from('task_waits').delete().eq('task_id', taskId).eq('waits_for', otherId));
  db.taskWaits = db.taskWaits.filter((w) => !(w.task_id === taskId && w.waits_for === otherId));
  draw();
}
async function unlink(edgeId) {
  if (S.sel && S.sel.t === 'link') S.sel = null;
  if (edgeId.startsWith('w:')) {
    const [, taskId, otherId] = edgeId.split(':');
    await dropWait(taskId, otherId);
    toast('Link removed: the card no longer waits', [{ label: 'Undo', run: async () => { const rows = await run(sb.from('task_waits').insert({ task_id: taskId, waits_for: otherId }).select()); db.taskWaits.push(...rows); draw(); } }]);
    return;
  }
  const l = (db.treeLinks || []).find((x) => x.id === edgeId);
  await removeLink(edgeId);
  toast('Link removed', l ? [{ label: 'Undo', run: () => addLink(keyOf(l.node_kind, l.node_id), keyOf(l.requires_kind, l.requires_id), { quiet: true }) }] : []);
}

// ---------- placing ----------
async function writeCells(changes) {
  const rows = changes.filter((c) => { const it = byId(db.treeItems, c.id); return it && (it.stage_id !== c.stage_id || it.row !== c.row); });
  rows.forEach((c) => Object.assign(byId(db.treeItems, c.id), { stage_id: c.stage_id, row: c.row })); // at once: the item lands where it was dropped
  draw();
  await Promise.all(rows.map((c) => run(sb.from('tree_items').update({ stage_id: c.stage_id, row: c.row }).eq('id', c.id).select())));
}
const moveItem = (t, itemId, stageId, row) => writeCells(placeAt(itemsOf(t.id), itemId, stageId, row));
async function nudge(t, key, dx, dy) {
  const board = boardOf(t); const c = board.placed.get(key);
  if (!c) return;
  if (dx) { const s = board.stages[c.col + dx]; if (s) await moveItem(t, c.item.id, s.stage.id, c.row); } else if (dy < 0 && c.row > 0) await moveItem(t, c.item.id, c.stage, c.row - 1);
  else if (dy > 0) { // down: change places with what is right under it, else step into the free row
    const under = board.stages[c.col].items.find((x) => x.row === c.row + 1);
    await writeCells([{ id: c.item.id, stage_id: c.stage, row: c.row + 1 }, ...(under ? [{ id: under.item.id, stage_id: c.stage, row: c.row }] : [])]);
  }
  const el = nodeEl(key); if (el) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
async function place(t, stageId, kind, id, row) {
  const was = itemsOf(t.id).find((x) => x.item_kind === kind && x.item_id === id);
  if (was) { toast('Already on this tree'); return was; }
  const board = boardOf(t); const s = board.stages.find((x) => x.stage.id === stageId);
  const [it] = await run(sb.from('tree_items').insert({ tree_id: t.id, stage_id: stageId, item_kind: kind, item_id: id, row: row ?? (s ? s.rows : 0) }).select());
  db.treeItems.push(it);
  return it;
}
async function takeOff(t, key) {
  const c = boardOf(t).placed.get(key);
  if (!c) return;
  await run(sb.from('tree_items').update({ archived_at: now() }).eq('id', c.item.id).select());
  db.treeItems = db.treeItems.filter((x) => x.id !== c.item.id);
  S.sel = null;
  draw();
  toast(`Off this tree: ${q(c.node.title)} · it keeps its links`, [{ label: 'Undo', run: async () => { const [row] = await run(sb.from('tree_items').update({ archived_at: null }).eq('id', c.item.id).select()); db.treeItems.push(row); draw(); } }]);
}

// ---------- done, and what it unlocked ----------
async function markDone(key, done) {
  const tree = treeOf(); const node = tree.nodes.get(key);
  if (!node) return;
  if (node.kind === 'task') {
    const card = byId(db.tasks, node.id);
    if (!card) { toast('That card was finished a while ago: open it from Search to change it'); return; }
    const { setCompleted, toggleCompleted } = await import('../data.js');
    if (done) await toggleCompleted(card); else await setCompleted(card, false); // the one path for a card's check: its toast says what it unlocked
    return;
  }
  if (node.kind === 'goal' && done) { await achieve(key); return; }
  const opens = done ? opensWith(tree, key) : [];
  if (node.kind === 'goal') { const g = byId(db.goals, node.id); const [row] = await run(sb.from('goals').update({ status: 'active' }).eq('id', node.id).select()); syncRow('goals', g, row); draw(); toast(`Open again: ${short(node.title, 40)}`); return; }
  const was = node.raw.status;
  await setProject(node.id, done ? 'completed' : 'active');
  draw();
  const held = opens.filter((x) => x.kind === 'project' && x.held);
  toast(done ? (opens.length ? `Completed · unlocked: ${opens.map((x) => short(x.title, 30)).join(', ')}` : `Completed: ${short(node.title, 40)}`) : `Active again: ${short(node.title, 40)}`, done ? [
    ...(held.length ? [{ label: held.length === 1 ? 'Start it' : `Start ${held.length}`, run: async () => { for (const x of held) await setProject(x.id, 'active'); draw(); } }] : []),
    { label: 'Undo', run: async () => { await setProject(node.id, was); draw(); } }] : []);
}

// ---------- stages and trees ----------
const nextSort = (list) => Math.max(-1, ...list.map((x) => x.sort || 0)) + 1;
async function addStage(t) {
  const name = await ask('Name the stage', { placeholder: 'What has to be true to get past it?', ok: 'Add stage' });
  if (!name) return;
  const [row] = await run(sb.from('tree_stages').insert({ tree_id: t.id, name: name.slice(0, 80), sort: nextSort(stagesOf(t.id)) }).select());
  db.treeStages.push(row);
  S.scroll[t.id] = 1e6; // show the new stage
  draw();
}
async function renameStage(id) {
  const s = byId(db.treeStages, id);
  const name = s && await ask('Rename the stage', { value: s.name, ok: 'Rename' });
  if (!name || name === s.name) return;
  const [row] = await run(sb.from('tree_stages').update({ name: name.slice(0, 80) }).eq('id', id).select());
  Object.assign(s, row);
  draw();
}
async function shiftStage(t, id, dir) {
  const list = stagesOf(t.id).sort((a, b) => (a.sort || 0) - (b.sort || 0) || String(a.created_at).localeCompare(String(b.created_at)));
  const i = list.findIndex((s) => s.id === id); const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  const moved = list.map((s, k) => ({ s, k })).filter(({ s, k }) => s.sort !== k);
  moved.forEach(({ s, k }) => { s.sort = k; });
  draw();
  await Promise.all(moved.map(({ s, k }) => run(sb.from('tree_stages').update({ sort: k }).eq('id', s.id).select())));
}
// Close the gaps: a stage's items keep their order and move up into its empty rows.
const tidyStage = (t, id) => { const s = boardOf(t).stages.find((x) => x.stage.id === id); return s ? writeCells(s.items.map((c, i) => ({ id: c.item.id, stage_id: id, row: i }))) : null; };
async function putStageAway(id) {
  const s = byId(db.treeStages, id);
  if (!s) return;
  await run(sb.from('tree_stages').update({ archived_at: now() }).eq('id', id).select());
  db.treeStages = db.treeStages.filter((x) => x.id !== id);
  draw();
  toast(`Stage put away: ${short(s.name, 40)}`, [{ label: 'Undo', run: async () => { const [row] = await run(sb.from('tree_stages').update({ archived_at: null }).eq('id', id).select()); db.treeStages.push(row); draw(); } }]);
}
async function renameTree(t) {
  const name = await ask('Rename the tree', { value: t.name, ok: 'Rename' });
  if (!name || name === t.name) return;
  const [row] = await run(sb.from('trees').update({ name: name.slice(0, 120) }).eq('id', t.id).select());
  Object.assign(t, row);
  draw();
}
async function putTreeAway(t) {
  await run(sb.from('trees').update({ archived_at: now() }).eq('id', t.id).select());
  db.trees = db.trees.filter((x) => x.id !== t.id);
  location.hash = '#horizons/tree';
  toast(`Tree put away: ${short(t.name, 40)} · its items and links are untouched`, [{ label: 'Undo', run: async () => { const [row] = await run(sb.from('trees').update({ archived_at: null }).eq('id', t.id).select()); db.trees.push(row); draw(); } }]);
}

// A new tree: empty (three stages to rename), or drawn from a goal, a project or a folder.
function openNewTree() {
  const st = { from: 'empty', id: null, q: '', named: false };
  const SRC = { goal: ['From a goal', 'Search goals'], project: ['From a project', 'Search projects'], folder: ['From a folder', 'Search folders'] };
  const sheet = openSheet(`<form method="dialog" class="gtd-sheet tt-sheet tb-new"><h2>New tree</h2>
    <label>Name<input type="text" name="name" placeholder="What is this tree for?" autocomplete="off" maxlength="120"></label>
    <div class="tb-from" role="group" aria-label="Start from"><button type="button" class="tag-toggle on" data-from="empty">Empty</button>${Object.entries(SRC).map(([k, [l]]) => `<button type="button" class="tag-toggle" data-from="${k}">${l}</button>`).join('')}</div>
    <div data-tb-src hidden><input type="search" class="tl-q" data-tb-srcq autocomplete="off" spellcheck="false" aria-label="Search"><div class="tl-list tb-src-list" data-tb-srclist role="listbox"></div></div>
    <p class="hint" data-tb-preview></p>
    <div class="actions"><div class="right"><button type="button" class="btn" data-cancel>Cancel</button><button type="submit" class="btn primary" data-go>Create tree</button></div></div></form>`);
  const form = $('form', sheet);
  const drawn = () => (st.from === 'empty' || !st.id ? null : drawFrom({ from: { kind: st.from, id: st.id }, goals: db.goals || [], projects: db.projects, folders: db.folders, tasks: allCards(), links: db.treeLinks || [], waits: db.taskWaits || [] }));
  const options = () => {
    const ws = words(st.q); const hit = (x) => ws.every((w) => String(x).toLowerCase().includes(w));
    const list = st.from === 'goal' ? (db.goals || []).filter((g) => g.status !== 'dropped').map((g) => ({ id: g.id, label: g.title, chip: g.kind && g.kind !== 'goal' ? TYPE[g.kind].toLowerCase() : '' }))
      : st.from === 'project' ? db.projects.filter((p) => p.status === 'active' || p.status === 'on_hold').map((p) => ({ id: p.id, label: p.name, chip: p.status === 'on_hold' ? 'on hold' : '' }))
        : (db.folders || []).filter((f) => !f.archived_at).map((f) => ({ id: f.id, label: f.name, chip: '' }));
    return list.filter((x) => hit(x.label)).sort((a, b) => a.label.localeCompare(b.label)).slice(0, 80);
  };
  const paint = () => {
    form.querySelectorAll('[data-from]').forEach((b) => { b.classList.toggle('on', b.dataset.from === st.from); b.setAttribute('aria-pressed', b.dataset.from === st.from); });
    const src = $('[data-tb-src]', form); src.hidden = st.from === 'empty';
    if (st.from !== 'empty') {
      $('[data-tb-srcq]', form).placeholder = SRC[st.from][1];
      const rows = options();
      $('[data-tb-srclist]', form).innerHTML = rows.length ? rows.map((r) => `<div class="tl-row ${st.id === r.id ? 'on' : ''}" role="option" aria-selected="${st.id === r.id}" data-src="${r.id}" style="--d:0"><span class="tl-t">${esc(r.label)}</span>${r.chip ? `<span class="chip">${esc(r.chip)}</span>` : ''}</div>`).join('') : '<div class="tl-none">Nothing matches</div>';
    }
    const d = drawn();
    $('[data-tb-preview]', form).textContent = st.from === 'empty' ? 'Three empty stages to name and fill.' : !st.id ? `Pick ${st.from === 'goal' ? 'the goal' : st.from === 'project' ? 'the project' : 'the folder'} to draw from.`
      : d && d.items.length ? `Draws ${plural(d.items.length, 'item')} in ${plural(d.stages.length, 'stage')}, placed by what unlocks what. Nothing in your library changes.` : 'Nothing in it to draw yet: you get three empty stages.';
    $('[data-go]', form).disabled = st.from !== 'empty' && !st.id;
  };
  $('[data-cancel]', form).onclick = () => sheet.close();
  form.elements.name.addEventListener('input', () => { st.named = !!form.elements.name.value.trim(); });
  form.addEventListener('click', (e) => {
    const f = e.target.closest('[data-from]'); if (f) { st.from = f.dataset.from; st.id = null; st.q = ''; $('[data-tb-srcq]', form).value = ''; paint(); if (st.from !== 'empty') $('[data-tb-srcq]', form).focus(); return; }
    const r = e.target.closest('[data-src]'); if (r) { st.id = r.dataset.src; if (!st.named) form.elements.name.value = (drawn() || {}).name || ''; paint(); }
  });
  $('[data-tb-srcq]', form).addEventListener('input', (e) => { st.q = e.target.value; paint(); });
  form.onsubmit = (e) => {
    e.preventDefault();
    const d = drawn();
    const name = form.elements.name.value.trim() || (d && d.name) || 'New tree';
    sheet.close();
    createTree(name, d, st).catch(() => {});
  };
  paint();
  sheet.showModal();
  form.elements.name.focus();
}
async function createTree(name, d, st) {
  const [t] = await run(sb.from('trees').insert({ name: name.slice(0, 120), sort: nextSort((db.trees || []).filter(live)), from_kind: d ? st.from : null, from_id: d ? st.id : null }).select());
  db.trees.push(t);
  const names = d && d.items.length ? d.stages : ['Stage 1', 'Stage 2', 'Stage 3'];
  const stages = await run(sb.from('tree_stages').insert(names.map((s, i) => ({ tree_id: t.id, name: s, sort: i }))).select());
  db.treeStages.push(...stages);
  const at = [...stages].sort((a, b) => a.sort - b.sort);
  if (d && d.items.length) db.treeItems.push(...await run(sb.from('tree_items').insert(d.items.map((x) => ({ tree_id: t.id, stage_id: at[x.stage].id, item_kind: x.kind, item_id: x.id, row: x.row }))).select()));
  freshTree();
  location.hash = `#horizons/tree/${t.id}`;
  toast(d && d.items.length ? `Drawn: ${plural(d.items.length, 'item')} · rename the stages and move things where they belong` : 'New tree · press + in a stage to add to it');
}

// "+" in a stage: what you have (projects, goals and cards, the linker's own list and search), or a new one.
function openAdd(t, stageId) {
  const stage = byId(db.treeStages, stageId);
  if (!stage) return;
  const st = { q: { req: '' }, open: new Set(), req: null };
  const added = [];
  // A new card goes where this tree's cards mostly live (the project it was drawn from, else the most common one), else the Inbox.
  const home = () => {
    if (t.from_kind === 'project' && byId(db.projects, t.from_id)) return byId(db.projects, t.from_id);
    const tally = new Map();
    itemsOf(t.id).filter((x) => x.item_kind === 'task').forEach((x) => { const c = cardById(x.item_id); if (c && c.project_id) tally.set(c.project_id, (tally.get(c.project_id) || 0) + 1); });
    const top = [...tally.entries()].sort((a, b) => b[1] - a[1])[0];
    const p = top && byId(db.projects, top[0]);
    return p && (p.status === 'active' || p.status === 'on_hold') ? p : null;
  };
  const sheet = openSheet(`<form method="dialog" class="gtd-sheet tt-sheet tb-add-sheet"><div class="tl-h"><h2>Add to ${esc(q(stage.name))}</h2><span class="hint">↑ ↓ move · → opens a project · Enter adds</span></div>
    <input type="search" class="tl-q" data-tb-q placeholder="Search projects, goals and cards, or type a new one" autocomplete="off" spellcheck="false" aria-label="Search, or type a new one">
    <div class="tl-list tb-add-list" data-tb-list role="listbox" aria-label="What to add"></div>
    <div class="actions"><span class="hint tb-added" data-tb-added aria-live="polite"></span><div class="right"><button type="button" class="btn primary" data-cancel>Done</button></div></div></form>`);
  const form = $('form', sheet); const list = $('[data-tb-list]', form); const box = $('[data-tb-q]', form);
  let cur = -1;
  const rows = () => {
    const on = new Set(itemsOf(t.id).map((x) => keyOf(x.item_kind, x.item_id)));
    const typed = st.q.req.trim().slice(0, 300);
    const out = rowsFor('req', st).filter((r) => r.kind !== 'new').map((r) => (r.key && on.has(r.key) ? { ...r, dim: true, here: true, chips: `${r.chips || ''}<span class="chip g">on this tree</span>` } : r));
    if (!typed) return out;
    const p = home();
    const none = out.length === 1 && out[0].kind === 'none';
    return [...(none ? [] : out), { kind: 'head', label: 'New', icon: '＋' },
      { kind: 'new', key: `newcard:${typed}`, label: `New card ${q(typed)} · ${p ? `in ${short(p.name, 28)}` : 'in the Inbox'}`, depth: 1 },
      { kind: 'new', key: `newmilestone:${typed}`, label: `New milestone ${q(typed)}`, depth: 1 },
      { kind: 'new', key: `newproject:${typed}`, label: `New project ${q(typed)}`, depth: 1 }];
  };
  const paint = () => { list.innerHTML = rowsHtml(rows(), 'req', null, words(st.q.req)); cur = -1; };
  const at = (i) => { const els = [...list.querySelectorAll('.tl-row')]; cur = Math.max(0, Math.min(els.length - 1, i)); els.forEach((r, j) => r.classList.toggle('at', j === cur)); if (els[cur]) els[cur].scrollIntoView({ block: 'nearest' }); };
  const pick = async (key) => {
    let kind; let id; let title;
    if (key.startsWith('newcard:')) {
      const p = home(); title = key.slice(8);
      const [row] = await run(sb.from('tasks').insert({ title, ...(p ? { project_id: p.id, in_inbox: false, sort: nextSort(db.tasks.filter((x) => x.project_id === p.id && !x.parent_id)) } : {}) }).select());
      db.tasks.push(row); kind = 'task'; id = row.id;
    } else if (key.startsWith('newmilestone:')) {
      title = key.slice(13);
      const [g] = await run(sb.from('goals').insert({ title, kind: 'milestone' }).select());
      (db.goals = db.goals || []).push(g); kind = 'goal'; id = g.id;
    } else if (key.startsWith('newproject:')) {
      title = key.slice(11);
      const { insertProject } = await import('../data.js');
      const p = await insertProject(title);
      if (!p) return;
      kind = 'project'; id = p.id; title = p.name;
    } else {
      [kind, id] = key.split(':');
      title = kind === 'goal' ? (byId(db.goals, id) || {}).title : kind === 'project' ? (byId(db.projects, id) || {}).name : (cardById(id) || {}).title;
      if (itemsOf(t.id).some((x) => x.item_kind === kind && x.item_id === id)) { toast('Already on this tree'); return; }
    }
    freshTree();
    await place(t, stageId, kind, id);
    added.push(title);
    $('[data-tb-added]', form).textContent = `Added: ${added.slice(-3).map((x) => short(x, 24)).join(', ')}${added.length > 3 ? ` +${added.length - 3}` : ''}`;
    S.sel = { t: 'node', key: keyOf(kind, id), tree: t.id };
    draw();
    if (key.startsWith('new')) { st.q.req = ''; box.value = ''; }
    paint(); box.focus(); box.select();
  };
  $('[data-cancel]', form).onclick = () => sheet.close();
  box.addEventListener('input', () => { st.q.req = box.value; paint(); });
  form.addEventListener('click', (e) => {
    const tg = e.target.closest('[data-tl-toggle]');
    if (tg) { e.preventDefault(); const id = tg.dataset.tlToggle; if (st.open.has(id)) st.open.delete(id); else st.open.add(id); paint(); return; }
    const row = e.target.closest('[data-tl-pick]');
    if (row) pick(row.dataset.tlPick).catch(() => {});
  });
  box.addEventListener('keydown', (e) => {
    const els = [...list.querySelectorAll('.tl-row')];
    if (e.key === 'ArrowDown') { e.preventDefault(); at(cur + 1); } else if (e.key === 'ArrowUp') { e.preventDefault(); at(cur - 1); } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const r = els[cur]; const tg = r && r.querySelector('[data-tl-toggle]');
      if (!tg || box.selectionStart !== box.value.length) return;
      if ((e.key === 'ArrowRight') !== (tg.getAttribute('aria-expanded') === 'true')) { e.preventDefault(); const key = r.dataset.tlPick; tg.click(); at([...list.querySelectorAll('.tl-row')].findIndex((x) => x.dataset.tlPick === key)); }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      // The row you are on; with none, what was typed becomes a new card (the first "New" row).
      const r = els[cur] || els.find((x) => x.dataset.tlPick.startsWith('newcard:'));
      if (r) pick(r.dataset.tlPick).catch(() => {});
    }
  });
  form.onsubmit = (e) => e.preventDefault();
  paint();
  sheet.showModal();
  box.focus();
}

// ---------- clicks ----------
export async function boardAction(el, e) {
  const a = el.dataset.tb;
  if (a === 'interactive') { classic = false; draw(); return; }
  if (a === 'new-tree') { openNewTree(); return; }
  const t = currentTree();
  if (!t) return;
  const menu = el.closest('details.tb-menu'); if (menu && a !== 'node') menu.open = false;
  if (a === 'node') {
    if (Date.now() - S.dragged < 350) return; // the click that ends a drag
    const key = el.dataset.tbNode;
    if (S.pick) { const [from, to] = S.pick.dir === 'before' ? [S.pick.from, key] : [key, S.pick.from]; if (key === S.pick.from) return; const back = S.pick.from; if (await connect(from, to)) { S.pick = null; S.sel = { t: 'node', key: back, tree: t.id }; applySel(); drawLines(); } return; }
    if (S.sel && S.sel.t === 'node' && S.sel.key === key && !isWide()) { openItem(key); return; } // a second tap opens it
    setSel({ t: 'node', key });
  } else if (a === 'link') setSel({ t: 'link', id: el.dataset.edge });
  else if (a === 'deselect') setSel(null);
  else if (a === 'open') openItem(el.dataset.key);
  else if (a === 'pick') { S.pick = { from: el.dataset.key, dir: el.dataset.dir }; applySel(); const first = $('[data-tb-board] .tb-node.tb-can'); if (first && e && e.detail === 0) first.focus(); } // pressed with a key: go to the first item that can be picked
  else if (a === 'pick-cancel') { S.pick = null; applySel(); if (S.pending) { S.pending = false; draw(); } }
  else if (a === 'unlink') await unlink(el.dataset.edge);
  else if (a === 'bring') { const [kind, id] = el.dataset.key.split(':'); const c = boardOf(t).placed.get(S.sel.key); const s = boardOf(t).stages[Math.max(0, c.col - 1)]; await place(t, s.stage.id, kind, id); draw(); }
  else if (a === 'nudge') await nudge(t, S.sel.key, Number(el.dataset.dx || 0), Number(el.dataset.dy || 0));
  else if (a === 'take-off') await takeOff(t, el.dataset.key);
  else if (a === 'done') await markDone(el.dataset.key, true);
  else if (a === 'undone') await markDone(el.dataset.key, false);
  else if (a === 'add') openAdd(t, el.dataset.stage);
  else if (a === 'add-stage') await addStage(t);
  else if (a === 'rename-stage') await renameStage(el.dataset.stage);
  else if (a === 'stage-left' || a === 'stage-right') await shiftStage(t, el.dataset.stage, a === 'stage-left' ? -1 : 1);
  else if (a === 'stage-tidy') await tidyStage(t, el.dataset.stage);
  else if (a === 'stage-away') await putStageAway(el.dataset.stage);
  else if (a === 'rename-tree') await renameTree(t);
  else if (a === 'tree-away') await putTreeAway(t);
  else if (a === 'jump') { const h = $(`[data-tb-stage="${el.dataset.stage}"]`); if (h) h.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest', inline: 'start' }); }
}
function openItem(key) {
  const [kind, id] = key.split(':');
  if (kind === 'task') { if (app.openTask) app.openTask(id); } else if (kind === 'project' && isWide()) select('project', id);
  else location.hash = hrefOf({ kind, id });
}

// ---------- keys ----------
// Enter or Space on an item selects it (or picks it, while a link is being picked); Shift + an arrow moves it,
// an arrow alone walks to the item beside it; Delete removes a selected link; Escape backs out one step.
export function boardKey(e) {
  if (e.metaKey || e.ctrlKey || e.altKey) return false;
  // On the list of trees too, Enter on a tree or a button opens or presses it (the app's Enter is "open the selected row").
  if (!$('[data-tb-board]')) return !!$('.tb-trees') && e.key === 'Enter' && !!document.activeElement.closest('.tb-trees a, .tb-trees button, .view-head a, .view-head button');
  const t = currentTree();
  if (!t || $('#sheet2').open) return false;
  if (e.key === 'Escape') {
    if (S.drag) { endDrag(true); return true; }
    if (S.pick) { S.pick = null; applySel(); return true; }
    if (S.sel) { const key = S.sel.key; setSel(null); const el = key && nodeEl(key); if (el) el.focus(); return true; }
    return false;
  }
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return false;
  // Enter or Space on one of the tree's own buttons (the bar, a menu, a stage's name) presses that button: the
  // app's shortcuts stay out of it, or Enter would ask for a selected row instead of pressing "Comes before…".
  if ((e.key === 'Enter' || e.key === ' ') && document.activeElement.closest('[data-tb-board] button, [data-tb-board] summary, [data-tb-board] a, .view-head button, .view-head summary')) return true;
  if ((e.key === 'Delete' || e.key === 'Backspace') && S.sel && S.sel.t === 'link') { e.preventDefault(); const edge = edgeById(boardOf(t), S.sel.id); if (edge && !edge.dash) unlink(edge.id); return true; }
  const el = document.activeElement.closest && document.activeElement.closest('.tb-node');
  if (!el || document.activeElement !== el) return false;
  const key = el.dataset.tbNode;
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); boardAction(el, e); if (!S.pick) { const b = $('[data-tb-bar] button'); if (b) b.focus(); } return true; }
  const DIR = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (!DIR) return false;
  e.preventDefault();
  const board = boardOf(t); const c = board.placed.get(key);
  if (e.shiftKey) { nudge(t, key, DIR[0], DIR[1]).then(() => { const x = nodeEl(key); if (x) x.focus(); }); return true; }
  let to = null;
  if (DIR[1]) { const col = board.stages[c.col].items; to = col[col.indexOf(c) + DIR[1]]; } else for (let i = c.col + DIR[0]; i >= 0 && i < board.stages.length && !to; i += DIR[0]) to = [...board.stages[i].items].sort((x, y) => Math.abs(x.row - c.row) - Math.abs(y.row - c.row))[0];
  if (to) nodeEl(to.node.key).focus();
  return true;
}

// ---------- drags (mouse and pen; a finger scrolls, and edits by tap) ----------
// A drag listens on the window and looks things up afresh at every move, so a redraw in the middle of one
// (a save coming back, a live update) changes nothing for the hand: applyDrag() puts its marks back.
let armed = null;
const tip = () => { let el = $('#tb-tip'); if (!el) { el = document.createElement('div'); el.id = 'tb-tip'; el.className = 'tb-tip'; el.hidden = true; document.body.appendChild(el); } return el; };
document.addEventListener('pointerdown', (e) => {
  const canvas = e.target.closest && e.target.closest('[data-tb-canvas]');
  if (!canvas || e.button !== 0 || e.pointerType === 'touch' || S.drag) return;
  const handle = e.target.closest('[data-tb-handle]');
  const node = e.target.closest('.tb-node');
  if (!node || (!handle && e.target.closest('button, a, details'))) return;
  armed = { t: handle ? 'link' : 'move', key: node.dataset.tbNode, item: node.dataset.item, x: e.clientX, y: e.clientY, dx: e.clientX - node.getBoundingClientRect().left, dy: e.clientY - node.getBoundingClientRect().top };
  if (handle) { e.preventDefault(); beginDrag(e); }
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
});
function beginDrag(e) {
  S.drag = { ...armed, target: null, px: e.clientX, py: e.clientY };
  S.hover = null; hoverWant = null;
  S.drag.auto = setInterval(autoScroll, 16);
  if (S.pick) S.pick = null;
  if (S.drag.t === 'move') {
    const src = nodeEl(S.drag.key);
    const ghost = src.cloneNode(true);
    ghost.removeAttribute('data-tb-node'); ghost.removeAttribute('data-tb'); ghost.className += ' tb-ghost'; ghost.style.cssText = `width:${src.offsetWidth}px;left:0;top:0`;
    document.body.appendChild(ghost);
    S.drag.ghost = ghost;
  } else { // which items this one may come before: worked out once, when the drag starts
    const t = currentTree(); S.drag.why = new Map();
    if (t) boardOf(t).placed.forEach((c, key) => { if (key !== S.drag.key) S.drag.why.set(key, linkTrouble(S.drag.key, key)); });
  }
  applyDrag();
}
function applyDrag() {
  const wrap = $('[data-tb-board]');
  if (!wrap) return;
  const d = S.drag;
  wrap.classList.toggle('tb-moving', !!d && d.t === 'move');
  wrap.classList.toggle('tb-linking', !!d && d.t === 'link');
  wrap.querySelectorAll('.tb-dragging, .tb-from, .tb-drop, .tb-drop-before, .tb-over').forEach((el) => el.classList.remove('tb-dragging', 'tb-from', 'tb-drop', 'tb-drop-before', 'tb-over'));
  if (!d) { wrap.querySelectorAll('.tb-node').forEach((el) => { if (!S.pick) el.classList.remove('tb-can', 'tb-cant'); }); return; }
  const src = nodeEl(d.key);
  if (src) src.classList.add(d.t === 'move' ? 'tb-dragging' : 'tb-from');
  if (d.t === 'link') wrap.querySelectorAll('.tb-node').forEach((el) => { const why = d.why.get(el.dataset.tbNode); if (why !== undefined) el.classList.add(why ? 'tb-cant' : 'tb-can'); });
  track();
}
// Where the pointer is now: the cell (a move) or the item (a link) under it, and the marks that show it.
function track() {
  const d = S.drag; const canvas = canvasEl();
  if (!d || !canvas) return;
  const under = document.elementsFromPoint(d.px, d.py);
  canvas.querySelectorAll('.tb-drop, .tb-drop-before, .tb-over').forEach((el) => el.classList.remove('tb-drop', 'tb-drop-before', 'tb-over'));
  if (d.t === 'move') {
    d.ghost.style.transform = `translate(${d.px - d.dx}px, ${d.py - d.dy}px) rotate(1.5deg)`;
    const cell = under.find((el) => el.classList && (el.classList.contains('tb-slot') || el.classList.contains('tb-add') || (el.classList.contains('tb-node') && !el.classList.contains('tb-ghost'))));
    const head = !cell && under.find((el) => el.classList && (el.classList.contains('tb-head') || el.classList.contains('tb-lane')));
    d.target = null;
    if (cell && cell.dataset.tbNode !== d.key) { d.target = { stage: cell.dataset.stage, row: Number(cell.dataset.row) }; cell.classList.add(cell.classList.contains('tb-node') ? 'tb-drop-before' : 'tb-drop'); } else if (head) { // over a stage but no cell: the end of that stage
      const col = head.style.gridColumnStart || head.style.gridColumn.split('/')[0].trim();
      const addBtn = [...canvas.querySelectorAll('.tb-add')].find((b) => (b.style.gridColumnStart || b.style.gridColumn.split('/')[0].trim()) === col);
      if (addBtn) { d.target = { stage: addBtn.dataset.stage, row: Number(addBtn.dataset.row) }; addBtn.classList.add('tb-drop'); }
    }
    return;
  }
  const over = under.find((el) => el.classList && el.classList.contains('tb-node') && el.dataset.tbNode !== d.key);
  const src = nodeEl(d.key); const temp = $('.tb-temp', canvas); const tp = tip();
  d.target = over ? { key: over.dataset.tbNode, why: d.why.get(over.dataset.tbNode) || '' } : null;
  if (over) over.classList.add('tb-over');
  if (src && temp) {
    const a = boxIn(src, canvas); const c = canvas.getBoundingClientRect();
    const b = over ? boxIn(over, canvas) : { left: d.px - c.left + 6, right: d.px - c.left - 6, top: d.py - c.top, height: 0 };
    temp.setAttribute('d', over ? route(a, b) : `M${a.right} ${a.top + a.height / 2}L${d.px - c.left} ${d.py - c.top}`);
    temp.setAttribute('class', `tb-temp ${d.target ? (d.target.why ? 'bad' : 'ok') : ''}`);
    temp.setAttribute('marker-end', `url(#tb-arr-${d.target && d.target.why ? 'bad' : 'hot'})`);
    temp.removeAttribute('hidden');
  }
  const tree = treeOf(); const from = tree.nodes.get(d.key); const to = d.target && tree.nodes.get(d.target.key);
  tp.textContent = !to ? 'Drop on what this comes before' : d.target.why || `${q(from.title)} comes before ${q(to.title)}`;
  tp.className = `tb-tip ${to && d.target.why ? 'bad' : to ? 'ok' : ''}`;
  tp.style.transform = `translate(${Math.min(d.px + 14, window.innerWidth - 300)}px, ${d.py + 18}px)`;
  tp.hidden = false;
}
// Held near an edge, a drag (a move or a connect) scrolls the canvas sideways and the page up or down, for as
// long as it is held there, and what is under the pointer is read again as things slide past.
function autoScroll() {
  const d = S.drag; const sc = $('[data-tb-scroll]');
  if (!d || !sc) return;
  const r = sc.getBoundingClientRect(); const page = document.scrollingElement;
  const dx = d.px > r.right - 48 ? 12 : d.px < r.left + 48 ? -12 : 0;
  const dy = d.py > window.innerHeight - 56 ? 12 : d.py < 56 ? -12 : 0;
  const was = [sc.scrollLeft, page.scrollTop];
  if (dx) sc.scrollLeft += dx;
  if (dy) page.scrollTop += dy;
  if (sc.scrollLeft !== was[0] || page.scrollTop !== was[1]) track();
}
function onMove(e) {
  if (!armed) return;
  if (!S.drag) { if (Math.hypot(e.clientX - armed.x, e.clientY - armed.y) < 6) return; beginDrag(e); }
  e.preventDefault();
  S.drag.px = e.clientX; S.drag.py = e.clientY;
  track();
}
function endDrag(cancelled) {
  const d = S.drag;
  window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', onCancel);
  armed = null;
  if (!d) return null;
  clearInterval(d.auto);
  if (d.ghost) d.ghost.remove();
  tip().hidden = true;
  const temp = $('.tb-temp'); if (temp) temp.setAttribute('hidden', '');
  S.drag = null; S.dragged = Date.now();
  applyDrag(); applyTrace();
  if (S.pick) applySel();
  if (cancelled && S.pending) { S.pending = false; draw(); }
  return d;
}
function onCancel() { endDrag(true); }
async function onUp() {
  const d = endDrag(false);
  const t = currentTree();
  const pending = S.pending; S.pending = false;
  try {
    if (d && t && d.t === 'move' && d.target) { const it = byId(db.treeItems, d.item); if (it && (it.stage_id !== d.target.stage || it.row !== d.target.row)) { await moveItem(t, d.item, d.target.stage, d.target.row); return; } } else if (d && t && d.t === 'link' && d.target) { if (d.target.why) refuse(d.target.why, d.target.key); else await connect(d.key, d.target.key); return; }
  } finally { if (pending) draw(); }
}
