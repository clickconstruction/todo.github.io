// One projection of the app's library. Only placements and stages belong to the individual tree.
import { app, db, sb, run, byId, isOpen, syncRow, toast } from '../state.js';
import { placeAt, keyOf, live } from '../tree-rules.js';
import { treeOf, freshTree, cardById, setProject, offerHold } from './tree.js';
import { insertProject, projectNamed, refreshTasks, capture } from '../data.js';
import { dayKey } from '../gtd.js';
import { startOfToday, addDays } from '../dates.js';
import { rowFor } from './daily.js';
import { planFor, SIX } from './six.js';
import { isAvailable } from '../availability.js';

const now = () => new Date().toISOString();
const today = () => dayKey(startOfToday());
const tomorrow = () => dayKey(addDays(startOfToday(), 1));
const focus = (day) => (rowFor(day)?.focus || []).map((id) => keyOf('task', id));
const changed = () => new Error('This changed elsewhere. Refresh the tree and try again.');
const table = { task: 'tasks', goal: 'goals', project: 'projects' };
const key = (it) => keyOf(it.item_kind, it.item_id);
async function patch(name, row, values) {
  let query = sb.from(name).update(values).eq('id', row.id);
  if (row.updated_at) query = query.eq('updated_at', row.updated_at);
  const [next] = await run(query.select());
  if (!next) throw changed();
  return next;
}
const textOf = (kind, raw) => ({
  title: kind === 'project' ? raw.name : raw.title,
  note: (kind === 'goal' ? raw.why : raw.notes) || '',
});
const taskId = (k) => k.slice(5);
const memory = new Map();
export function mapStore(tid, hooks) {
  const user = app.user.id;
  const prefix = `todo.map.${window.__mock ? 'mock' : 'app'}.${user}.`;
  const placements = () => db.treeItems.filter((i) => i.tree_id === tid && live(i));
  const current = () => {
    const tree = byId(db.trees, tid);
    if (user !== app.user?.id || !tree || !live(tree) || location.hash !== '#horizons/tree/' + tid) throw changed();
    return tree;
  };
  // UI-only markers and ten text revisions stay on this browser per account.
  function prefs(id) {
    const k = prefix + id;
    try {
      return memory.get(k) || JSON.parse(localStorage.getItem(k)) || {};
    } catch {
      return memory.get(k) || {};
    }
  }
  function remember(id, fields) {
    const k = prefix + id,
      value = { ...prefs(id), ...fields };
    try {
      localStorage.setItem(k, JSON.stringify(value));
      memory.delete(k);
    } catch {
      memory.set(k, value);
      toast('Browser storage unavailable. Edit history and progress markers will last for this session.');
    }
  }
  function read() {
    const t = current();
    freshTree();
    const tree = treeOf(),
      board = hooks.board(t);
    const all = new Map(),
      edges = [],
      proposals = [];
    const stages = board.stages.map((s) => s.stage);
    const stack = [...board.placed.keys(), ...focus(today())];
    const plannedElsewhere = new Set(focus(tomorrow()));
    const loaded = new Set(db.tasks.map((t) => t.id));
    // Retain off-tree ancestors. Hiding a requirement must never unlock a card.
    while (stack.length) {
      const id = stack.pop();
      if (all.has(id)) continue;
      const node = tree.nodes.get(id),
        cell = board.placed.get(id);
      const [kind, rawId] = id.split(':');
      const raw = node?.raw || (kind === 'task' && cardById(rawId));
      if (!raw) continue;
      const local = prefs(id),
        done = node?.done ?? !!raw.completed_at;
      const blocked = kind === 'task' && !done && !isAvailable(raw);
      all.set(id, {
        id,
        kind: node?.type || 'card',
        ...textOf(kind, raw),
        done,
        active: !!local.active && !node?.held && !done,
        versions: local.versions,
        held: node?.held,
        blocked: blocked || cell?.gated || node?.state === 'locked',
        gated: !!cell?.gated,
        canPlan: kind === 'task' && !done && !blocked && !plannedElsewhere.has(id) && loaded.has(rawId),
        c: cell?.col,
        r: cell?.row,
        item: cell ? { ...cell.item } : null,
      });
      for (const r of node?.requires || []) {
        const from = tree.nodes.get(r.key);
        if (!from || from.gone) continue;
        stack.push(r.key);
        edges.push([r.key, id, r.link]);
      }
      for (const p of node?.proposed || []) {
        if (!cell) continue;
        proposals.push({ from: p.key, to: id, title: p.title, link: p.link });
        if (p.key && board.placed.has(p.key)) edges.push([p.key, id, p.link]);
      }
    }
    return {
      name: t.name,
      stages,
      all,
      nodes: [...all.values()].filter((n) => n.item),
      edges,
      proposals,
      six: focus(today()),
      day: today(),
    };
  }

  function library() {
    const list = [];
    for (const [kind, rows] of [
      ['goal', db.goals],
      ['project', db.projects],
      ['task', db.tasks],
    ]) {
      for (const r of rows || []) {
        if (kind === 'task' ? !isOpen(r) : !['active', 'on_hold'].includes(r.status)) continue;
        list.push({
          id: keyOf(kind, r.id),
          kind: kind === 'goal' ? r.kind || 'goal' : kind === 'task' ? 'card' : kind,
          title: kind === 'project' ? r.name : r.title,
        });
      }
    }
    return list;
  }
  async function edit(n, title, note) {
    current();
    const [kind, id] = n.id.split(':'),
      bucket = table[kind];
    const raw = kind === 'task' ? cardById(id) : byId(db[bucket], id);
    if (!raw) throw changed();
    // The same edit can be undone after another field changed. Compare the two edited fields,
    // then guard the write with the latest timestamp so a concurrent edit can't be lost.
    const old = textOf(kind, raw);
    if (old.title !== n.title || old.note !== n.note) throw changed();
    if (kind === 'project' && title !== n.title) {
      const named = projectNamed(title);
      if (named.live && named.live.id !== id)
        throw new Error('An active project has that name. Choose a different name.');
    }
    const fields = { [kind === 'project' ? 'name' : 'title']: title, [kind === 'goal' ? 'why' : 'notes']: note };
    const next = await patch(bucket, raw, fields);
    syncRow(bucket, raw, next);
    remember(n.id, {
      versions: [{ title: n.title, note: n.note, at: Date.now() }, ...(prefs(n.id).versions || [])].slice(0, 10),
    });
    return { focus: n.id, undo: () => edit({ ...n, title, note }, n.title, n.note) };
  }
  async function work(n, active) {
    current();
    if (n.held && active) await setProject(n.id.split(':')[1], 'active');
    remember(n.id, { active });
    return {
      focus: n.id,
      undo: async () => {
        current();
        if (n.held && active) await setProject(n.id.split(':')[1], 'on_hold');
        remember(n.id, { active: n.active });
      },
    };
  }
  async function position(changes) {
    current();
    const inverse = [];
    for (const change of changes) {
      const item = byId(db.treeItems, change.id);
      if (!item || item.tree_id !== tid || item.stage_id !== change.fromStage || item.row !== change.fromRow)
        throw changed();
      const old = { id: item.id, stage_id: item.stage_id, row: item.row };
      if (item.row === change.row && item.stage_id === change.stage_id) continue;
      const next = await patch('tree_items', item, { stage_id: change.stage_id, row: change.row });
      syncRow('treeItems', item, next);
      inverse.push({ ...old, fromStage: next.stage_id, fromRow: next.row });
    }
    return { undo: () => position(inverse) };
  }
  async function move(n, stage, row, swap = false) {
    const items = placements(),
      rowId = n.item.id;
    if (byId(items, rowId)?.updated_at !== n.item.updated_at) throw changed();
    const other = swap && items.find((it) => it.stage_id === stage && it.row === row && it.id !== rowId);
    const moves = other
      ? [
          { id: rowId, stage_id: stage, row },
          { id: other.id, stage_id: stage, row: n.r },
        ]
      : placeAt(items, rowId, stage, row);
    const result = await position(
      moves.map((m) => ({ ...m, fromStage: byId(items, m.id).stage_id, fromRow: byId(items, m.id).row })),
    );
    return { ...result, focus: n.id };
  }
  async function detach(item) {
    current();
    const archived = await patch('tree_items', item, { archived_at: now() });
    db.treeItems = db.treeItems.filter((x) => x.id !== item.id);
    return {
      undo: async () => {
        current();
        db.treeItems.push(await patch('tree_items', archived, { archived_at: null }));
      },
    };
  }
  function home(t, anchor) {
    if (t.from_kind !== 'project' || anchor === 'project:' + t.from_id) return null;
    const p = byId(db.projects, t.from_id);
    return p && p.status === 'active' ? p.id : null;
  }
  async function add(spec, stage, row, anchor, mode) {
    const t = current();
    if (!db.treeStages.some((s) => s.id === stage && s.tree_id === tid && live(s))) throw changed();
    let id = spec.id;
    if (!id) {
      if (spec.kind === 'card') {
        const project_id = home(t, anchor);
        if (!navigator.onLine) throw new Error('Connect to add a card to this tree.');
        const task = await capture(spec.title, { notes: spec.note || '', project_id, in_inbox: !project_id });
        if (!task) throw new Error('Card could not be placed. Check the Inbox before retrying.');
        id = keyOf('task', task.id);
      } else if (spec.kind === 'project') {
        const match = projectNamed(spec.title);
        if (match.live) throw new Error('That project exists. Choose it from your library.');
        if (match.completed && !confirm('Reopen the completed project “' + match.completed.name + '”?')) return null;
        id = keyOf('project', (await insertProject(spec.title)).id);
      } else {
        const [g] = await run(sb.from('goals').insert({ kind: spec.kind, title: spec.title }).select());
        db.goals.push(g);
        id = keyOf('goal', g.id);
      }
    }
    const [kind, rawId] = id.split(':');
    const existing = placements().find((i) => key(i) === id);
    if ((mode === 'new' || mode === 'parallel') && existing) throw changed();
    let it, linked;
    try {
      current();
      if (!existing) it = await hooks.place(t, stage, kind, rawId, row);
      freshTree();
      if (mode === 'requires' || mode === 'unlocks') {
        linked = await link(...(mode === 'requires' ? [id, anchor] : [anchor, id]));
      }
    } catch (e) {
      if (it) await detach(it);
      if (!spec.id)
        throw new Error('Created in the library, but not linked. Use the existing item to retry. ' + e.message);
      throw e;
    }
    return {
      focus: id,
      undo: async () => {
        if (linked) await linked.undo();
        if (it) await detach(it);
        if (!spec.id) toast('Removed from the tree. The item remains in your library.');
      },
    };
  }
  async function link(a, b) {
    current();
    freshTree();
    const problem = hooks.trouble(a, b);
    if (problem) throw new Error(problem);
    const [ak, ai] = a.split(':'),
      [bk, bi] = b.split(':');
    let edge;
    if (ak === 'task' && bk === 'task') {
      const [wait] = await run(sb.from('task_waits').insert({ task_id: bi, waits_for: ai }).select());
      db.taskWaits.push(wait);
      edge = { ...wait, wait: true };
    } else {
      [edge] = await run(
        sb.from('tree_links').insert({ node_kind: bk, node_id: bi, requires_kind: ak, requires_id: ai }).select(),
      );
      db.treeLinks.push(edge);
      freshTree();
      offerHold(b);
    }
    return { focus: b, undo: () => unlink(a, b, edge) };
  }
  async function unlink(a, b, edge) {
    current();
    if (edge.wait) {
      await run(sb.from('task_waits').delete().eq('task_id', edge.task_id).eq('waits_for', edge.waits_for));
      db.taskWaits = db.taskWaits.filter((w) => w.task_id !== edge.task_id || w.waits_for !== edge.waits_for);
      return { focus: b, undo: () => link(a, b) };
    }
    const gone = await patch('tree_links', edge, { archived_at: now() });
    db.treeLinks = db.treeLinks.filter((l) => l.id !== edge.id);
    return {
      focus: b,
      undo: async () => {
        current();
        db.treeLinks.push(await patch('tree_links', gone, { archived_at: null }));
      },
    };
  }
  async function proposal(p, accept) {
    current();
    if (!accept) return unlink(p.from, p.to, p.link);
    await run(sb.rpc('tree_accept', { link: p.link.id }));
    const [links, goals] = await Promise.all([
      run(sb.from('tree_links').select('*').is('archived_at', null)),
      run(sb.from('goals').select('*').order('sort')),
    ]);
    db.treeLinks = links;
    db.goals = goals;
    freshTree();
    offerHold(p.to);
    return { focus: p.to };
  }
  // Keep cards outside the current tree in the list. Never overwrite a newer plan.
  async function loadSix() {
    current();
    const days = [today(), tomorrow()];
    const rows = await run(sb.from('daily_reviews').select('*').in('day', days));
    for (const row of rows) {
      const have = rowFor(row.day);
      if (have) Object.assign(have, row);
      else db.dailyReviews.unshift(row);
    }
    const missing = focus(days[0])
      .map(taskId)
      .filter((id) => !byId(db.tasks, id));
    if (missing.length) await refreshTasks(missing);
    if (missing.some((id) => !byId(db.tasks, id)))
      throw new Error('Some of today’s cards could not be loaded. Refresh before editing the list.');
    return read();
  }
  async function planSix(base, list) {
    current();
    if (base.day !== today() || list.length > SIX || new Set(list).size !== list.length) throw changed();
    const latest = await loadSix();
    if (JSON.stringify(base.six) !== JSON.stringify(latest.six))
      throw new Error('Today’s list changed elsewhere. Reopen the planner to review it.');
    const fresh = list.filter((id) => !base.six.includes(id));
    if (fresh.some((id) => !latest.all.get(id)?.canPlan || latest.all.get(id)?.gated)) throw changed();
    const row = rowFor(base.day),
      fields = { focus: list.map(taskId) };
    const next = row?.id
      ? await patch('daily_reviews', row, fields)
      : (
          await run(
            sb
              .from('daily_reviews')
              .insert({ day: base.day, ...fields })
              .select(),
          )
        )[0];
    if (row) Object.assign(row, next);
    else db.dailyReviews.unshift(next);
    try {
      await Promise.all(fresh.map((id) => planFor(byId(db.tasks, taskId(id)), base.day)));
    } catch {
      throw new Error('Your list was saved, but not all planned dates were updated. Check Six.');
    }
    return {};
  }
  return {
    read,
    library,
    edit,
    work,
    move,
    add,
    detach,
    link,
    unlink,
    proposal,
    loadSix,
    planSix,
    finish: async (n) => {
      current();
      if (n.kind === 'card' && !byId(db.tasks, taskId(n.id))) await refreshTasks([taskId(n.id)]);
      await hooks.done(n.id, !n.done);
      freshTree();
      const next = treeOf().nodes.get(n.id);
      if (!next || next.done === n.done) return null;
      remember(n.id, { active: false });
      return { focus: n.id, native: true };
    },
    trouble: hooks.trouble,
    manage: hooks.manage,
    classic: hooks.classic,
    render: () => {
      freshTree();
      app.render();
    },
    open: hooks.open,
    hold: async (n) => {
      current();
      await setProject(n.id.split(':')[1], 'on_hold');
      return { focus: n.id, undo: () => setProject(n.id.split(':')[1], 'active') };
    },
  };
}
