// Tech tree, the rules (no imports: the app and the MCP Worker both use them).
// A node is a goal or a project that takes part in a link, or a goal marked milestone or destination.
// What a node requires can also be a card (an action or a step): finishing the card opens what waits on it.
// A card can be the locked one too. A card waits on a card through "Waits for" (task_waits: the one truth for
// that, and what makes a card available everywhere else), so those are read here as requirements between the
// cards the tree holds. A card that needs a goal, a milestone or a project says so with a link like any other
// node (tree_links with node_kind 'task'), since "Waits for" can only name a card.
// A link says "this node requires that one" (tree_links; the database refuses loops). States:
//   achieved  the goal is achieved / the project completed
//   open      everything it requires is achieved (or it requires nothing)
//   ready     a project whose requirements are met but which is still on hold: unlocked, not started
//   held      a project on hold that requires nothing on the tree: on hold for its own reasons, not the tree's
//   locked    something it requires isn't achieved yet
//   unmapped  a destination nothing leads to yet: there is no path, so it is not "open" (you can't just go
//             and be an astronaut); it asks to be mapped
// A dropped node neither blocks nor shows. Proposed links (from Claude or the library) are drawn,
// dashed, and block nothing until accepted.
export const keyOf = (kind, id) => `${kind}:${id}`;
export const live = (l) => !l.archived_at;

// waits: task_waits rows; only those between two of `tasks` are read. extra: [{ kind, id }] items to show even
// when nothing links them (what a tree with stages holds). Both are optional: the Worker's whole-library tree
// passes neither.
export function buildTree({ goals = [], projects = [], tasks = [], links = [], waits = [], extra = [] }) {
  const nodes = new Map();
  const goalById = new Map(goals.map((g) => [g.id, g]));
  const projectById = new Map(projects.map((p) => [p.id, p]));
  const taskById = new Map(tasks.map((t) => [t.id, t]));
  const add = (kind, id) => {
    const key = keyOf(kind, id);
    if (nodes.has(key)) return nodes.get(key);
    const row = kind === 'goal' ? goalById.get(id) : kind === 'task' ? taskById.get(id) : projectById.get(id);
    if (!row) return null;
    const n = kind === 'task'
      ? { key, kind, id, title: row.title, type: 'card', done: !!row.completed_at, gone: !!row.dropped_at && !row.completed_at, held: false, at: row.completed_at || null, in: (projectById.get(row.project_id) || {}).name || '' }
      : kind === 'goal'
      ? { key, kind, id, title: row.title, type: row.kind || 'goal', done: row.status === 'achieved', gone: row.status === 'dropped', held: false, at: row.achieved_at || null }
      : { key, kind, id, title: row.name, type: 'project', done: row.status === 'completed', gone: row.status === 'dropped', held: row.status === 'on_hold', at: row.completed_at || null };
    Object.assign(n, { requires: [], proposed: [], unlocks: [], raw: row });
    nodes.set(key, n);
    return n;
  };
  goals.filter((g) => g.kind === 'milestone' || g.kind === 'destination').forEach((g) => add('goal', g.id));
  const pending = []; // proposed links whose requirement is only a title so far (a milestone made on accept)
  links.filter(live).forEach((l) => {
    const n = add(l.node_kind, l.node_id);
    if (!n) return;
    if (!l.requires_id) { if (l.state === 'proposed') { n.proposed.push({ link: l, title: l.requires_title }); pending.push(l); } return; }
    const r = add(l.requires_kind, l.requires_id);
    if (!r) return;
    if (l.state === 'proposed') n.proposed.push({ link: l, key: r.key, title: r.title });
    else { n.requires.push({ link: l, key: r.key }); r.unlocks.push(n.key); }
  });
  waits.forEach((w) => {
    if (!taskById.has(w.task_id) || !taskById.has(w.waits_for)) return;
    const n = add('task', w.task_id); const r = add('task', w.waits_for);
    if (!n || !r || n.requires.some((x) => x.key === r.key)) return;
    n.requires.push({ link: { wait: true, task_id: w.task_id, waits_for: w.waits_for }, key: r.key }); r.unlocks.push(n.key);
  });
  const linked = new Set(nodes.keys());
  extra.forEach((x) => add(x.kind, x.id));
  nodes.forEach((n) => { n.extraOnly = !linked.has(n.key); });
  const shown = [...nodes.values()].filter((n) => !n.gone);
  shown.forEach((n) => {
    n.unmet = n.requires.map((r) => nodes.get(r.key)).filter((r) => r && !r.done && !r.gone);
    n.state = n.done ? 'achieved' : n.unmet.length ? 'locked' : n.type === 'destination' && !n.requires.length ? 'unmapped'
      : n.kind === 'project' && n.held ? (n.requires.length ? 'ready' : 'held') : 'open';
  });
  // Depth: the longest chain of requirements under a node (proposed links count, so they have a place to be drawn).
  const depth = new Map();
  const depthOf = (n, seen = new Set()) => {
    if (depth.has(n.key)) return depth.get(n.key);
    if (seen.has(n.key)) return 0;
    seen.add(n.key);
    const below = [...n.requires, ...n.proposed.filter((p) => p.key)].map((r) => nodes.get(r.key)).filter((r) => r && !r.gone);
    const d = below.length ? 1 + Math.max(...below.map((r) => depthOf(r, seen))) : 0;
    depth.set(n.key, d);
    return d;
  };
  shown.forEach((n) => { n.depth = depthOf(n); });
  // Everything a node rests on, itself included (accepted links only).
  const under = (n, acc = new Map()) => { if (!n || acc.has(n.key) || n.gone) return acc; acc.set(n.key, n); n.requires.forEach((r) => under(nodes.get(r.key), acc)); return acc; };
  const path = (n) => {
    const all = [...under(n).values()];
    return { nodes: all, done: all.filter((x) => x.done).length, total: all.length, next: all.filter((x) => x.state === 'open' || x.state === 'ready').sort((a, b) => a.depth - b.depth) };
  };
  // Branches: nodes joined by links (proposed ones too) sit together; each node gets a row in its branch, so
  // a chain reads straight across. A node joined to nothing is loose (a destination with no path yet).
  const joined = new Map(shown.map((n) => [n.key, new Set()]));
  shown.forEach((n) => [...n.requires, ...n.proposed.filter((p) => p.key)].forEach((r) => { if (joined.has(r.key)) { joined.get(n.key).add(r.key); joined.get(r.key).add(n.key); } }));
  const branches = []; const seenB = new Set();
  [...shown].sort((a, b) => a.depth - b.depth || a.title.localeCompare(b.title)).forEach((n) => {
    if (seenB.has(n.key)) return;
    const group = []; const stack = [n.key];
    while (stack.length) { const k = stack.pop(); if (seenB.has(k)) continue; seenB.add(k); group.push(nodes.get(k)); joined.get(k).forEach((x) => stack.push(x)); }
    group.forEach((x) => { x.branch = branches.length; });
    branches.push(group);
  });
  const loose = branches.filter((g) => g.length === 1).map((g) => g[0]);
  let row = 1;
  branches.filter((g) => g.length > 1).sort((a, b) => b.length - a.length).forEach((g) => {
    const cols = new Map();
    g.forEach((n) => { if (!cols.has(n.depth)) cols.set(n.depth, []); cols.get(n.depth).push(n); });
    // Each node sits on the row of what it requires when that row is free, else the next one down: a chain
    // reads straight across, and what fans out from one node stacks beside it.
    const place = new Map(); let tall = 0;
    [...cols.keys()].sort((a, b) => a - b).forEach((d) => {
      const near = (n) => { const below = [...n.requires, ...n.proposed.filter((p) => p.key)].map((r) => place.get(r.key)).filter((v) => v !== undefined); return below.length ? Math.min(...below) : 1e9; };
      const used = new Set();
      cols.get(d).sort((a, b) => near(a) - near(b) || a.title.localeCompare(b.title)).forEach((n) => {
        let r = near(n) === 1e9 ? 0 : near(n);
        while (used.has(r)) r += 1;
        used.add(r); place.set(n.key, r); n.col = d + 1; n.row = row + r; tall = Math.max(tall, r + 1);
      });
    });
    // What starts a branch lines up with what it leads to, where that row is free in the first column.
    const roots = cols.get(Math.min(...cols.keys())) || [];
    const taken = new Set();
    roots.map((n) => ({ n, want: Math.min(...[1e9, ...n.unlocks.map((k) => place.get(k)).filter((v) => v !== undefined)]) })).sort((a, b) => a.want - b.want).forEach(({ n, want }) => {
      let r = want === 1e9 ? 0 : want;
      while (taken.has(r)) r += 1;
      taken.add(r); place.set(n.key, r); n.row = row + r; tall = Math.max(tall, r + 1);
    });
    row += tall;
  });
  loose.forEach((n) => { n.col = 0; n.row = 0; });
  const destinations = shown.filter((n) => n.type === 'destination');
  const proposals = links.filter((l) => live(l) && l.state === 'proposed');
  const count = (s) => shown.filter((n) => n.state === s).length;
  const branchOf = (key) => { const n = nodes.get(key); return n && branches[n.branch] ? branches[n.branch] : []; };
  return { nodes, shown, loose, branches: branches.filter((g) => g.length > 1), branchOf, destinations, proposals, pending, path,
    counts: { achieved: count('achieved'), open: count('open') + count('ready'), ready: count('ready'), locked: count('locked'), held: count('held'), unmapped: count('unmapped') } };
}

// What would open if this node were achieved now: the nodes it unlocks whose other requirements are met.
export function opensWith(tree, key) {
  const n = tree.nodes.get(key);
  if (!n) return [];
  return n.unlocks.map((k) => tree.nodes.get(k)).filter((d) => d && !d.done && !d.gone && d.unmet.every((u) => u.key === key));
}

// Would adding "node requires req" make a loop? (The database refuses too; this is for a plain sentence first.)
// tasks: the cards, so that a card is known to rest on its project.
// waits: task_waits rows, since a card that waits for a card rests on it too.
export function wouldLoop(links, node, req, tasks = [], waits = []) {
  if (node === req) return true;
  const below = new Map();
  tasks.filter((t) => t.project_id).forEach((t) => below.set(keyOf('task', t.id), [keyOf('project', t.project_id)]));
  waits.forEach((w) => { const k = keyOf('task', w.task_id); if (!below.has(k)) below.set(k, []); below.get(k).push(keyOf('task', w.waits_for)); });
  links.filter((l) => live(l) && l.requires_id).forEach((l) => { const k = keyOf(l.node_kind, l.node_id); if (!below.has(k)) below.set(k, []); below.get(k).push(keyOf(l.requires_kind, l.requires_id)); });
  const seen = new Set(); const stack = [req];
  while (stack.length) { const k = stack.pop(); if (k === node) return true; if (seen.has(k)) continue; seen.add(k); (below.get(k) || []).forEach((x) => stack.push(x)); }
  return false;
}

// Why a card can't be what this node requires, in words; '' when it can.
export function cardTrouble(node, task) {
  if (!task) return 'That card isn’t there.';
  if (node.kind === 'project' && task.project_id === node.id) return 'A project can’t require a card inside itself: on hold, it would hide the card that opens it.';
  return '';
}

// Why this card can't be locked by that goal or project, in words; '' when it can.
export function cardLockTrouble(task, req) {
  if (!task) return 'That card isn’t there.';
  if (req.kind === 'project' && task.project_id === req.id) return 'A card can’t wait for the project it is in: the project is done when its cards are.';
  return '';
}

// ----- trees with stages -----
// A tree is a named selection of items (tree_items: a goal, a project or a card, each in one stage and one
// row of that tree) with its own stages (tree_stages, left to right). What an item requires is not the tree's:
// it comes from the links above, so a lock reads the same in every tree the item is on. A stage only counts:
// "2 of 3", and cleared when every item in it is done. gate 'stages' is the later option ("must clear this
// stage first"): it marks the open items of a stage whose earlier stages are not cleared as `gated`, and
// nothing else changes, so turning it on or off never touches a link.
const bySortThenAge = (a, b) => (a.sort || 0) - (b.sort || 0) || String(a.created_at || '').localeCompare(String(b.created_at || ''));
export function stageBoard(tree, { stages = [], items = [], gate = 'none' } = {}) {
  const cols = stages.filter(live).sort(bySortThenAge);
  const by = new Map(cols.map((s) => [s.id, []]));
  const placed = new Map();
  items.filter(live).forEach((it) => {
    const node = tree.nodes.get(keyOf(it.item_kind, it.item_id));
    if (!node || node.gone || !by.has(it.stage_id) || placed.has(node.key)) return;
    const cell = { item: it, node, row: it.row || 0 };
    by.get(it.stage_id).push(cell); placed.set(node.key, cell);
  });
  let open = true; // false once an earlier stage with items in it is not cleared
  const out = cols.map((s, index) => {
    const list = by.get(s.id).sort((a, b) => (a.item.row || 0) - (b.item.row || 0) || String(a.item.created_at || '').localeCompare(String(b.item.created_at || '')));
    let last = -1; // two items saved on one row (two devices at once): the later one steps down
    list.forEach((c) => { c.row = Math.max(c.item.row || 0, last + 1); last = c.row; c.stage = s.id; c.col = index; });
    const done = list.filter((c) => c.node.done).length;
    const cleared = list.length > 0 && done === list.length;
    const gated = gate === 'stages' && !open;
    list.forEach((c) => { c.gated = gated && !c.node.done; });
    if (list.length && !cleared) open = false;
    return { stage: s, index, items: list, done, total: list.length, cleared, gated,
      clearedAt: cleared ? list.map((c) => c.node.at || '').sort().pop() || null : null, rows: last + 1 };
  });
  const all = out.flatMap((s) => s.items);
  const next = all.filter((c) => (c.node.state === 'open' || c.node.state === 'ready') && !c.gated).map((c) => c.node);
  return { stages: out, placed, next, done: all.filter((c) => c.node.done).length, total: all.length,
    current: out.find((s) => s.total && !s.cleared) || null, rows: Math.max(0, ...out.map((s) => s.rows)) };
}
// Where things sit after one item moves to a cell: it takes the cell, and what was there steps down, pushing
// what is right under it only as far as the next free row. → the rows to write: [{ id, stage_id, row }]
export function placeAt(items, id, stageId, row) {
  const r = Math.max(0, Math.round(row) || 0);
  const col = items.filter((x) => live(x) && x.stage_id === stageId && x.id !== id).sort((a, b) => (a.row || 0) - (b.row || 0));
  const out = [{ id, stage_id: stageId, row: r }];
  let cur = r;
  col.filter((x) => (x.row || 0) >= r).forEach((x) => { if ((x.row || 0) > cur) return; cur += 1; out.push({ id: x.id, stage_id: stageId, row: cur }); });
  return out;
}
// What a change did, from two readings of the same tree: which items came unlocked and which stages cleared.
export const boardSnap = (board) => ({ states: Object.fromEntries([...board.placed.values()].map((c) => [c.node.key, c.node.state])), cleared: Object.fromEntries(board.stages.map((s) => [s.stage.id, s.cleared])) });
export function boardDiff(before, after) {
  if (!before || !after) return { unlocked: [], cleared: [] };
  return { unlocked: Object.keys(after.states).filter((k) => before.states[k] === 'locked' && ['open', 'ready'].includes(after.states[k])),
    cleared: Object.keys(after.cleared).filter((k) => before.cleared[k] === false && after.cleared[k]) };
}
// A first drawing for a new tree, from a goal (everything it rests on, and the projects that serve it), a
// project (its open cards) or a folder (its live projects and what they rest on). Stages come from how deep
// each item sits under the others: what nothing here requires is in the first. Nothing is linked or changed.
// from: { kind: 'goal' | 'project' | 'folder', id } → { name, stages: [name], items: [{ kind, id, stage, row }] }
export function drawFrom({ from, goals = [], projects = [], folders = [], tasks = [], links = [], waits = [] }) {
  const liveP = (p) => p.status === 'active' || p.status === 'on_hold';
  const seeds = []; let name = ''; let last = null;
  if (from.kind === 'goal') {
    const g = goals.find((x) => x.id === from.id);
    if (!g) return null;
    name = g.title; last = keyOf('goal', g.id);
    seeds.push({ kind: 'goal', id: g.id }, ...projects.filter((p) => p.goal_id === g.id && liveP(p)).map((p) => ({ kind: 'project', id: p.id })));
  } else if (from.kind === 'project') {
    const p = projects.find((x) => x.id === from.id);
    if (!p) return null;
    name = p.name;
    seeds.push(...tasks.filter((t) => t.project_id === p.id && !t.parent_id && !t.completed_at && !t.dropped_at).sort(bySortThenAge).map((t) => ({ kind: 'task', id: t.id })));
  } else {
    const f = folders.find((x) => x.id === from.id);
    if (!f) return null;
    name = f.name;
    seeds.push(...projects.filter((p) => p.folder_id === f.id && liveP(p)).sort(bySortThenAge).map((p) => ({ kind: 'project', id: p.id })));
  }
  const seedTasks = new Set(seeds.filter((x) => x.kind === 'task').map((x) => x.id));
  const cards = tasks.filter((t) => seedTasks.has(t.id) || links.some((l) => live(l) && ((l.requires_kind === 'task' && l.requires_id === t.id) || (l.node_kind === 'task' && l.node_id === t.id))));
  const tree = buildTree({ goals, projects, tasks: cards, links, waits, extra: seeds });
  const keys = new Map(); // everything the seeds rest on comes along
  const take = (n) => { if (!n || n.gone || keys.has(n.key)) return; keys.set(n.key, n); n.requires.forEach((r) => take(tree.nodes.get(r.key))); };
  seeds.forEach((x) => take(tree.nodes.get(keyOf(x.kind, x.id))));
  const depth = new Map();
  const depthOf = (n, seen = new Set()) => {
    if (depth.has(n.key)) return depth.get(n.key);
    if (seen.has(n.key)) return 0;
    seen.add(n.key);
    const below = n.requires.map((r) => keys.get(r.key)).filter(Boolean);
    const d = below.length ? 1 + Math.max(...below.map((r) => depthOf(r, seen))) : 0;
    depth.set(n.key, d);
    return d;
  };
  keys.forEach((n) => depthOf(n));
  const count = Math.max(3, 1 + Math.max(0, ...depth.values()));
  if (last && keys.has(last) && keys.size > 1) depth.set(last, count - 1); // where it all leads sits at the far end
  const rowOf = new Map(); const used = new Map();
  const order = [...keys.values()].sort((a, b) => depth.get(a.key) - depth.get(b.key));
  const seedAt = new Map(seeds.map((x, i) => [keyOf(x.kind, x.id), i]));
  order.sort((a, b) => depth.get(a.key) - depth.get(b.key) || (seedAt.get(a.key) ?? 1e6) - (seedAt.get(b.key) ?? 1e6) || a.title.localeCompare(b.title)).forEach((n) => {
    const d = depth.get(n.key);
    const below = n.requires.map((r) => rowOf.get(r.key)).filter((v) => v !== undefined);
    let r = below.length ? Math.min(...below) : 0;
    if (!used.has(d)) used.set(d, new Set());
    while (used.get(d).has(r)) r += 1;
    used.get(d).add(r); rowOf.set(n.key, r);
  });
  return { name, stages: Array.from({ length: count }, (_, i) => `Stage ${i + 1}`),
    items: order.map((n) => ({ kind: n.kind, id: n.id, stage: depth.get(n.key), row: rowOf.get(n.key) })) };
}

// ----- links already written into the library, in words -----
// "(phase 2)" in a project's name: it requires phase 1 of the same run. "Start (this) when …" as an action's
// title or in a project's notes: the project requires that condition, a milestone shared by every project
// that says the same. → [{ node: {kind, id, title}, requires: {kind, id, title} | { title }, why }]
const tidy = (s) => String(s || '').replace(/\s+/g, ' ').trim();
export function conditionTitle(text) {
  let t = tidy(text).replace(/[.:;,\s]+$/, '');
  t = t.replace(/\bsomone\b/gi, 'someone').replace(/^i\s+(can|could|am|have)\b/i, (_, v) => v);
  t = t.replace(/^can afford to pay (a |an )?(personal )?(\w+ )?(someone|somebody|developer|person)\b.*full time$/i, 'Can afford to pay someone full time');
  return t ? t[0].toUpperCase() + t.slice(1) : '';
}
const sameCondition = (a, b) => conditionTitle(a).toLowerCase() === conditionTitle(b).toLowerCase();
export function proposeFromLibrary({ projects = [], tasks = [], links = [] }) {
  const out = [];
  const liveP = projects.filter((p) => p.status === 'active' || p.status === 'on_hold');
  const has = (node, req) => links.some((l) => live(l) && l.node_kind === node.kind && l.node_id === node.id
    && (req.id ? l.requires_id === req.id : l.requires_title && sameCondition(l.requires_title, req.title)))
    || out.some((o) => o.node.id === node.id && (req.id ? o.requires.id === req.id : sameCondition(o.requires.title || '', req.title)));
  const phased = liveP.map((p) => ({ p, m: /\(phase\s*(\d+)\)/i.exec(p.name) })).filter((x) => x.m).map((x) => ({ p: x.p, n: Number(x.m[1]) })).sort((a, b) => a.n - b.n);
  phased.forEach((x) => {
    const prev = phased.filter((y) => y.n < x.n).pop();
    if (!prev) return;
    const node = { kind: 'project', id: x.p.id, title: x.p.name }; const requires = { kind: 'project', id: prev.p.id, title: prev.p.name };
    if (!has(node, requires)) out.push({ node, requires, why: `Its name says phase ${x.n}; “${prev.p.name}” is phase ${prev.n}.` });
  });
  const when = /^\s*start(?:\s+this)?\s+when:?\s+(.+?)\s*$/i;
  const said = [];
  tasks.filter((t) => !t.completed_at && !t.dropped_at && t.project_id).forEach((t) => { const m = when.exec(String(t.title || '').split(/:\s+(?=[A-Z])/)[0]); if (m) said.push({ project_id: t.project_id, text: m[1], from: `an action: “${tidy(t.title).slice(0, 90)}”` }); });
  liveP.forEach((p) => { const line = String(p.notes || '').split('\n').map((l) => when.exec(l)).find(Boolean); if (line) said.push({ project_id: p.id, text: line[1], from: 'its notes' }); });
  said.forEach((s) => {
    const p = liveP.find((x) => x.id === s.project_id);
    const title = conditionTitle(s.text);
    if (!p || !title) return;
    const node = { kind: 'project', id: p.id, title: p.name }; const requires = { title };
    if (!has(node, requires)) out.push({ node, requires, why: `Written in ${s.from}.` });
  });
  return out;
}

// ----- looking back over the tree -----
// The three questions of a review, answered from the tree.
//   since       ISO time: "this year" starts here (the last review, or a year ago)
//   activity    [{ project_id, done, last }]: what was finished in each project lately (rpc tree_activity)
//   openCounts  { project_id: open actions }
//   projects    every project (to say whether a goal's projects are moving)
// → { unlocked: [{ node, at, opened: [titles] }], open: [{ node, work, detail, under }], destinations: [{ node, done, total, next }] }
//   work: moving | stalled | empty (nothing to do in it) | todo (a card not done) | tick (a milestone to tick) | start (unlocked, on hold)
export function treeReview(tree, { since, activity = [], openCounts = {}, projects = [] }) {
  const act = new Map(activity.map((a) => [a.project_id, a]));
  const titleOf = (k) => (tree.nodes.get(k) || {}).title;
  const unlocked = tree.shown.filter((n) => n.done && n.at && n.at >= since).sort((a, b) => String(b.at).localeCompare(String(a.at)))
    .map((n) => ({ node: n, at: n.at, opened: n.unlocks.map((k) => tree.nodes.get(k)).filter((d) => d && !d.gone && d.state !== 'locked').map((d) => d.title) }));
  // Which destination an item leads to (the first whose path holds it).
  const paths = tree.destinations.map((d) => ({ d, keys: new Set(tree.path(d).nodes.map((x) => x.key)) }));
  const under = (n) => { const p = paths.find((x) => x.keys.has(n.key) && x.d.key !== n.key); return p ? p.d.title : ''; };
  const workOf = (n) => {
    if (n.state === 'ready') return { work: 'start', detail: 'unlocked, still on hold' };
    if (n.kind === 'task') return { work: 'todo', detail: n.in ? `a card in ${n.in}` : 'a card' };
    if (n.type === 'milestone') return { work: 'tick', detail: 'tick it when it is true' };
    const mine = n.kind === 'project' ? [n.id] : projects.filter((p) => p.goal_id === n.id && (p.status === 'active' || p.status === 'on_hold')).map((p) => p.id);
    const done = mine.reduce((sum, id) => sum + ((act.get(id) || {}).done || 0), 0);
    const left = mine.reduce((sum, id) => sum + (openCounts[id] || 0), 0);
    if (n.kind === 'goal' && !mine.length) return { work: 'empty', detail: 'no project serves it yet' };
    if (done) return { work: 'moving', detail: `${done} action${done === 1 ? '' : 's'} done lately` };
    return left ? { work: 'stalled', detail: `nothing done lately · ${left} open action${left === 1 ? '' : 's'}` } : { work: 'empty', detail: 'nothing to do in it yet' };
  };
  const ORDER = { start: 0, stalled: 1, todo: 2, empty: 3, tick: 4, moving: 5 };
  const open = tree.shown.filter((n) => n.state === 'open' || n.state === 'ready').map((n) => ({ node: n, ...workOf(n), under: under(n) }))
    .sort((a, b) => ORDER[a.work] - ORDER[b.work] || a.node.title.localeCompare(b.node.title));
  const destinations = tree.destinations.filter((d) => !d.done).map((d) => { const p = tree.path(d); return { node: d, done: p.done, total: p.total, next: p.next.filter((x) => x.key !== d.key).map((x) => x.title) }; });
  return { unlocked, open, destinations, titleOf };
}
