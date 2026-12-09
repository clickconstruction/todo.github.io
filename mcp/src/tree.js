// Tech tree for agents: goals and projects linked by what they require (rules in js/tree-rules.js, the same
// ones the app uses; the database refuses loops and keeps everything, migration 20261103000001).
import { buildTree, keyOf, opensWith, wouldLoop, cardTrouble, cardLockTrouble, proposeFromLibrary, treeReview, live, stageBoard, placeAt, drawFrom } from '../../js/tree-rules.js';

const OPEN = 'completed_at=is.null&dropped_at=is.null';

export function treeTools() {
  const CARD = 'select=id,title,project_id,parent_id,sort,created_at,completed_at,dropped_at';
  const inIds = (ids) => `in.(${ids.map((x) => `"${x}"`).join(',')})`;
  const cardsBy = async (api, ids) => { // a hundred at a time: an address has a length
    const out = [];
    for (let i = 0; i < ids.length; i += 100) out.push(...await api.q(`tasks?${api.u}&id=${inIds(ids.slice(i, i + 100))}&${CARD}`));
    return out;
  };
  // more: cards to read as well (what a tree with stages holds); waits: also read "Waits for" between the cards.
  const load = async (api, { more = [], waits = false, extra = [] } = {}) => {
    const [goals, projects, links] = await Promise.all([
      api.q(`goals?${api.u}&select=*`), api.q(`projects?${api.u}&select=*`), api.q(`tree_links?${api.u}&archived_at=is.null&select=*`),
    ]);
    // The cards that links name (what a goal or project requires, or a card locked behind one), in one read.
    const ids = [...new Set([...links.filter((l) => l.requires_kind === 'task' && l.requires_id).map((l) => l.requires_id), ...links.filter((l) => l.node_kind === 'task').map((l) => l.node_id), ...more])];
    const tasks = await cardsBy(api, ids);
    const taskWaits = [];
    if (waits && tasks.length) { // and what those cards wait for, even off the tree, so a lock reads the same everywhere
      const seen = new Set(tasks.map((t) => t.id)); let ask = [...seen];
      for (let round = 0; round < 3 && ask.length; round++) {
        const rows = [];
        for (let i = 0; i < ask.length; i += 100) rows.push(...await api.q(`task_waits?${api.u}&task_id=${inIds(ask.slice(i, i + 100))}&select=task_id,waits_for`));
        taskWaits.push(...rows);
        ask = [...new Set(rows.map((w) => w.waits_for))].filter((id) => !seen.has(id));
        ask.forEach((id) => seen.add(id));
        if (ask.length) tasks.push(...await cardsBy(api, ask));
      }
    }
    return { goals, projects, links, tasks, taskWaits, tree: buildTree({ goals, projects, tasks, links, waits: taskWaits, extra }) };
  };
  // A goal or project by id or exact name. kind narrows it when a goal and a project share a name.
  const find = (L, ref, kind) => {
    const r = String(ref || '').trim().toLowerCase();
    if (!r) throw new Error('Name the goal or project (its name or id).');
    const hits = [
      ...L.goals.filter((g) => g.status !== 'dropped' && (g.id === ref || g.title.trim().toLowerCase() === r)).map((g) => ({ kind: 'goal', id: g.id, title: g.title })),
      ...L.projects.filter((p) => p.status !== 'dropped' && (p.id === ref || p.name.trim().toLowerCase() === r)).map((p) => ({ kind: 'project', id: p.id, title: p.name })),
    ].filter((x) => !kind || x.kind === kind);
    if (!hits.length) throw new Error(`No goal or project called “${ref}”. Use list_projects or list_horizons for the exact name; a new milestone goes in as {milestone: "…"}.`);
    if (hits.length > 1) throw new Error(`“${ref}” is both a goal and a project (or there are two). Pass its id, or kind: goal | project.`);
    return hits[0];
  };
  const nodeOut = (tree, x) => ({
    id: x.id, kind: x.kind === 'task' ? 'card' : x.kind, type: x.type === 'project' || x.type === 'goal' || x.type === 'card' ? undefined : x.type, title: x.title, in_project: x.kind === 'task' ? x.in || undefined : undefined, state: x.state,
    needs: x.state === 'locked' ? x.unmet.map((u) => u.title) : undefined,
    on_hold: x.kind === 'project' ? x.held || undefined : undefined,
    note: x.state === 'locked' && x.kind === 'project' && !x.held ? 'locked but still active: offer hold' : x.state === 'ready' ? 'unlocked, still on hold: offer start' : x.state === 'held' ? 'on hold for its own reasons, not the tree’s' : undefined,
    unlocks: x.unlocks.length ? x.unlocks.map((k) => (tree.nodes.get(k) || {}).title).filter(Boolean) : undefined,
  });
  const propOut = (L, l) => ({ id: l.id, node: (L.tree.nodes.get(keyOf(l.node_kind, l.node_id)) || {}).title, requires: l.requires_id ? (L.tree.nodes.get(keyOf(l.requires_kind, l.requires_id)) || {}).title : l.requires_title,
    new_milestone: l.requires_id ? undefined : true, why: l.why || undefined, by: l.proposed_by });
  const openCount = async (api, ids) => {
    if (!ids.length) return {};
    const rows = await api.q(`tasks?${api.u}&${OPEN}&project_id=in.(${ids.map((x) => `"${x}"`).join(',')})&select=id,project_id`);
    return rows.reduce((m, t) => { m[t.project_id] = (m[t.project_id] || 0) + 1; return m; }, {});
  };
  // A card by id, or by its exact title among open cards (card_project narrows it when two share a title).
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const findCard = async (api, L, ref, inProject) => {
    const r = String(ref || '').trim();
    if (!r) throw new Error('card needs the card’s title or id');
    const cols = CARD;
    let hits = UUID.test(r) ? await api.q(`tasks?${api.u}&id=eq.${r}&${cols}`)
      : (await api.q(`tasks?${api.u}&${OPEN}&title=ilike.${encodeURIComponent(r.replace(/[%_*\\]/g, (c) => `\\${c}`))}&limit=20&${cols}`)).filter((t) => t.title.trim().toLowerCase() === r.toLowerCase());
    if (inProject && hits.length > 1) { const p = find(L, inProject, 'project'); hits = hits.filter((t) => t.project_id === p.id); }
    if (!hits.length) throw new Error(`No open card called “${r}”. Use search or list_tasks for its exact title, or pass its id.`);
    if (hits.length > 1) throw new Error(`${hits.length} cards are called “${r}”. Pass the card’s id, or card_project to say which project it is in.`);
    const t = hits[0];
    if (!L.tasks.some((x) => x.id === t.id)) L.tasks.push(t);
    return { kind: 'task', id: t.id, title: t.title, project_id: t.project_id };
  };
  const insert = async (api, L, node, req, extra) => {
    const dup = L.links.find((l) => live(l) && l.node_kind === node.kind && l.node_id === node.id && (req.id ? l.requires_id === req.id : String(l.requires_title || '').trim().toLowerCase() === req.title.trim().toLowerCase()));
    if (dup) return { row: dup, already: true };
    if (node.kind === 'task' && req.kind === 'task') throw new Error('A card waits for a card with update_task waits_for, not a tree link.');
    if (node.kind === 'task' && req.id) { const why = cardLockTrouble(L.tasks.find((t) => t.id === node.id), req); if (why) throw new Error(why); }
    if (req.kind === 'task') { const why = cardTrouble(node, L.tasks.find((t) => t.id === req.id)); if (why) throw new Error(why); }
    if (req.id && wouldLoop(L.links, keyOf(node.kind, node.id), keyOf(req.kind, req.id), L.tasks)) throw new Error(node.id === req.id ? `“${node.title}” can’t require itself.` : `That would make a loop: “${req.title}” already rests on “${node.title}”.`);
    const [row] = await api.q('tree_links', { method: 'POST', prefer: 'return=representation', body: { user_id: api.userId, node_kind: node.kind, node_id: node.id,
      requires_kind: req.id ? req.kind : null, requires_id: req.id || null, requires_title: req.id ? null : req.title, why: '', ...extra } });
    L.links.push(row);
    return { row };
  };
  // What is locked: a goal or project by name, or (locked_card) a card behind a goal or a project.
  const nodeOf = async (api, L, x) => (x.locked_card !== undefined ? findCard(api, L, x.locked_card, x.card_project) : find(L, x.node, x.kind));
  const reqOf = async (api, L, x) => {
    if (x.card !== undefined) return findCard(api, L, x.card, x.card_project);
    if (x.milestone !== undefined) { const title = String(x.milestone || '').trim().slice(0, 300); if (!title) throw new Error('milestone needs its words, e.g. "Can afford to pay someone full time"'); const g = L.goals.find((y) => y.status !== 'dropped' && y.title.trim().toLowerCase() === title.toLowerCase()); return g ? { kind: 'goal', id: g.id, title: g.title } : { title }; }
    return find(L, x.requires, x.requires_kind);
  };

  return [{
    name: 'tech_tree',
    description: `The user's tech tree: goals and projects linked by what they require, so doing certain things unlocks future things. States: achieved · open (everything it requires is done) · ready (a project that is unlocked but still on hold) · locked (needs something first) · held (a project on hold that requires nothing on the tree: leave it be). A milestone is a condition the user ticks ("Can afford to pay someone full time"); a destination is where a branch leads (mark either with save_goal kind). What a goal or project requires can also be a single card (an action or a step): "sometimes it's a little card that opens up a whole other project"; completing that card (complete_task) unlocks what waits on it. A project can't require a card inside itself. A card can be the locked one too (locked_card instead of node), but only behind a goal or a project, never the project it is in: it then leaves the available lists until that is achieved or completed. A card that waits for another card is update_task waits_for, not a link.
Locks are real for projects: a locked project belongs on hold (its actions leave the available lists) and an unlocked one can be started. NEVER hold or start a project, or accept a link, without the user saying so: propose, and tell them what would change.
unmapped is a destination nothing leads to yet: it is not open (nobody can just go and be an astronaut); help the user name its first step, or leave it honestly unmapped.
Trees with stages (the trees tool) lay chosen items out in named stages; links here are the one truth every tree reads.
actions: get {destination? | node?} (the tree: counts, destinations with progress and what is next, the nodes, proposed links; a big tree returns what is open and asks for a destination or node to see a branch) · review {period?: last | quarter | year} (the three questions of a review: what was unlocked, what is open and whether it is moving or stalled, and each destination, to ask whether they still want it) · reviewed (records that the review is done) · link {node | locked_card, requires | card | milestone} (an accepted link, when the user states it) · propose {links: [{node, requires | card | milestone, why}]} (your ideas: shown dashed in the app until they accept) · find {save?} (links already written in the library: "(phase 2)" in a project's name, "Start when…" in an action or notes; save: true stores them as proposals) · accept {id | all: true} · dismiss {id} · unlink {node, requires | card} · hold {project} · start {project}.
node and requires are names or ids of goals or projects (kind / requires_kind: goal | project when a name is both). To answer "what should I work towards?", get with the destination and read next.`,
    inputSchema: { type: 'object', properties: {
      action: { type: 'string', enum: ['get', 'review', 'reviewed', 'link', 'propose', 'find', 'accept', 'dismiss', 'unlink', 'hold', 'start'], default: 'get' },
      period: { type: 'string', enum: ['last', 'quarter', 'year'], description: 'review: since the last review (default when there was one), the last 3 months, or the last year' },
      destination: { type: 'string', description: 'get: only this destination’s branch (goal name or id)' },
      node: { type: 'string' }, kind: { type: 'string', enum: ['goal', 'project'] },
      locked_card: { type: 'string', description: 'link/propose/unlink: the locked side is this card (its id or exact title) instead of node; requires must then be a goal, a milestone or a project' },
      requires: { type: 'string' }, requires_kind: { type: 'string', enum: ['goal', 'project'] },
      card: { type: 'string', description: 'link/propose/unlink: the requirement is this card (an action or step): its id, or its exact title' }, card_project: { type: 'string', description: 'which project the card is in, when two cards share a title' },
      milestone: { type: 'string', description: 'link/propose: the requirement is this condition (found by title, or made when accepted)' },
      links: { type: 'array', description: 'propose: several at once', items: { type: 'object', properties: { node: { type: 'string' }, locked_card: { type: 'string' }, kind: { type: 'string' }, requires: { type: 'string' }, requires_kind: { type: 'string' }, card: { type: 'string' }, card_project: { type: 'string' }, milestone: { type: 'string' }, why: { type: 'string' } } } },
      why: { type: 'string', description: 'propose: one line on why you think so, shown beside the proposal' },
      id: { type: 'string', description: 'accept / dismiss: the proposed link' }, all: { type: 'boolean', description: 'accept: every proposed link' },
      project: { type: 'string', description: 'hold / start: project name or id' },
      save: { type: 'boolean', description: 'find: store what was found as proposals' },
    } },
    async run(api, a) {
      const action = a.action || 'get';
      const L = await load(api);

      if (action === 'link' || action === 'propose') {
        const list = action === 'propose' && Array.isArray(a.links) && a.links.length ? a.links : [a];
        if (list.length > 40) throw new Error('Up to 40 links in one call');
        const pairs = [];
        for (const x of list) pairs.push({ node: await nodeOf(api, L, x), req: await reqOf(api, L, x), why: String(x.why || '').trim().slice(0, 500) }); // all checked before anything is saved
        const out = [];
        for (const p of pairs) {
          if (action === 'link' && !p.req.id) { // a new milestone: made now, since the user stated the link
            const [g] = await api.q('goals', { method: 'POST', prefer: 'return=representation', body: { user_id: api.userId, title: p.req.title, kind: 'milestone' } });
            L.goals.push(g); Object.assign(p.req, { kind: 'goal', id: g.id });
          }
          const r = await insert(api, L, p.node, p.req, action === 'propose' ? { state: 'proposed', proposed_by: 'agent', why: p.why } : {});
          out.push({ id: r.row.id, node: p.node.title, requires: p.req.title, state: r.row.state, already: r.already || undefined });
        }
        const after = buildTree({ goals: L.goals, projects: L.projects, tasks: L.tasks, links: L.links });
        const locked = action === 'link' ? [...new Set(pairs.map((p) => keyOf(p.node.kind, p.node.id)))].map((k) => after.nodes.get(k)).filter((x) => x && x.kind === 'project' && x.state === 'locked' && !x.held) : [];
        const counts = await openCount(api, locked.map((x) => x.id));
        return { [action === 'link' ? 'linked' : 'proposed']: out,
          ...(locked.length ? { now_locked_but_active: locked.map((x) => ({ project: x.title, open_actions: counts[x.id] || 0 })), next: 'Ask the user whether to put these on hold (tech_tree hold): their actions would leave the available lists.' } : {}),
          ...(action === 'link' && pairs.some((p) => p.node.kind === 'task') ? { cards_locked: pairs.filter((p) => p.node.kind === 'task').map((p) => ({ card: p.node.title, until: p.req.title })), note: 'A locked card leaves the available lists until what it requires is achieved or completed.' } : {}),
          ...(action === 'propose' ? { next: 'Shown dashed in the app (Horizons → Tech tree) until the user accepts.' } : {}) };
      }

      if (action === 'find') {
        const tasks = await api.q(`tasks?${api.u}&${OPEN}&title=ilike.${encodeURIComponent('start*when*')}&select=id,title,project_id,completed_at,dropped_at`);
        const found = proposeFromLibrary({ projects: L.projects, tasks, links: L.links });
        if (!a.save || !found.length) return { found: found.map((f) => ({ node: f.node.title, requires: f.requires.title, new_milestone: f.requires.id ? undefined : true, why: f.why })), saved: false, next: found.length ? 'Tell the user what you found; find with save: true stores them as proposals for them to accept.' : 'Nothing new is written into the library.' };
        const rows = await api.q('tree_links', { method: 'POST', prefer: 'return=representation', body: found.map((f) => ({ user_id: api.userId, node_kind: f.node.kind, node_id: f.node.id, state: 'proposed', proposed_by: 'agent', why: f.why.slice(0, 500),
          requires_kind: f.requires.id ? f.requires.kind : null, requires_id: f.requires.id || null, requires_title: f.requires.id ? null : f.requires.title })) });
        return { saved: rows.length, proposals: found.map((f, i) => ({ id: rows[i] && rows[i].id, node: f.node.title, requires: f.requires.title, why: f.why })), next: 'They wait in the app (Horizons → Tech tree) for the user to accept or dismiss.' };
      }

      if (action === 'accept') {
        const ids = a.all ? L.tree.proposals.map((l) => l.id) : [a.id].filter(Boolean);
        if (!ids.length) throw new Error(a.all ? 'No proposed links to accept.' : 'id is required (or all: true)');
        if (!a.all && !L.tree.proposals.some((l) => l.id === a.id)) throw new Error('No proposed link with that id. tech_tree get lists them.');
        const done = [];
        for (const id of ids.slice(0, 40)) done.push(await api.q('rpc/tree_accept', { method: 'POST', body: { link: id, owner: api.userId } }));
        const L2 = await load(api);
        const touched = new Set(L.links.filter((l) => ids.includes(l.id)).map((l) => keyOf(l.node_kind, l.node_id)));
        const locked = [...touched].map((k) => L2.tree.nodes.get(k)).filter((x) => x && x.kind === 'project' && x.state === 'locked' && !x.held);
        const counts = await openCount(api, locked.map((x) => x.id));
        return { accepted: done.length, milestones_made: done.filter((d) => d && d.milestone_made).length || undefined, counts: L2.tree.counts,
          ...(locked.length ? { now_locked_but_active: locked.map((x) => ({ project: x.title, open_actions: counts[x.id] || 0 })), next: 'Ask the user whether to put these on hold (tech_tree hold).' } : {}) };
      }
      if (action === 'dismiss') {
        const l = L.tree.proposals.find((x) => x.id === a.id);
        if (!l) throw new Error('No proposed link with that id.');
        await api.q(`tree_links?${api.u}&id=eq.${l.id}`, { method: 'PATCH', body: { archived_at: new Date().toISOString() } });
        return { dismissed: propOut(L, l) };
      }
      if (action === 'unlink') {
        const node = await nodeOf(api, L, a); const req = a.card !== undefined ? await findCard(api, L, a.card, a.card_project) : find(L, a.requires, a.requires_kind);
        const l = L.links.find((x) => live(x) && x.node_kind === node.kind && x.node_id === node.id && x.requires_id === req.id);
        if (!l) throw new Error(`“${node.title}” doesn’t require “${req.title}”.`);
        await api.q(`tree_links?${api.u}&id=eq.${l.id}`, { method: 'PATCH', body: { archived_at: new Date().toISOString() } });
        return { unlinked: { node: node.title, requires: req.title }, note: 'Archived, not deleted.' };
      }
      if (action === 'hold' || action === 'start') {
        const p = find(L, a.project, 'project');
        const x = L.tree.nodes.get(keyOf('project', p.id));
        if (action === 'start' && x && x.state === 'locked') throw new Error(`“${p.title}” is still locked: it needs ${x.unmet.map((u) => `“${u.title}”`).join(', ')}. Start it anyway with update_project status active, if the user says so.`);
        const counts = await openCount(api, [p.id]);
        await api.q(`projects?${api.u}&id=eq.${p.id}`, { method: 'PATCH', body: { status: action === 'hold' ? 'on_hold' : 'active' } });
        return { project: p.title, status: action === 'hold' ? 'on_hold' : 'active', open_actions: counts[p.id] || 0, note: action === 'hold' ? 'Its actions have left the available lists until it is started.' : 'Its actions are available again.' };
      }

      if (action === 'review' || action === 'reviewed') {
        await api.loadSettings();
        const last = (api.settings || {}).tree_reviewed_at || null;
        if (action === 'reviewed') {
          const now = new Date().toISOString();
          const had = (await api.q(`user_settings?${api.u}&select=user_id`)).length;
          if (had) await api.q(`user_settings?${api.u}`, { method: 'PATCH', body: { tree_reviewed_at: now } });
          else await api.q('user_settings', { method: 'POST', body: { user_id: api.userId, tree_reviewed_at: now } });
          return { reviewed: now.slice(0, 10), before: last ? last.slice(0, 10) : null, next: 'The next review starts from today.' };
        }
        const mode = a.period || (last ? 'last' : 'year');
        const since = mode === 'last' && last ? last : new Date(Date.now() - (mode === 'quarter' ? 92 : 365) * 86400000).toISOString();
        const activity = await api.q('rpc/tree_activity', { method: 'POST', body: { since: new Date(Date.now() - 60 * 86400000).toISOString(), owner: api.userId } });
        const openCounts = Object.fromEntries((activity || []).map((r) => [r.project_id, r.open || 0]));
        const rv = treeReview(L.tree, { since, activity: activity || [], openCounts, projects: L.projects });
        const cap = (list, k = 40) => list.slice(0, k);
        return { since: since.slice(0, 10), last_reviewed: last ? last.slice(0, 10) : null, lately_means: 'the last 60 days',
          unlocked: cap(rv.unlocked).map((u) => ({ title: u.node.title, kind: u.node.kind === 'task' ? 'card' : u.node.kind, on: String(u.at).slice(0, 10), opened: u.opened.length ? u.opened : undefined })),
          open_now: cap(rv.open).map((o) => ({ id: o.node.id, title: o.node.title, kind: o.node.kind === 'task' ? 'card' : o.node.kind, work: o.work, detail: o.detail, towards: o.under || undefined })),
          destinations: cap(rv.destinations).map((d) => ({ id: d.node.id, title: d.node.title, state: d.node.state, done: d.done, of: d.total, next: d.next.length ? d.next.slice(0, 3) : undefined })),
          counts: { unlocked: rv.unlocked.length, open_now: rv.open.length, need_them: rv.open.filter((o) => ['start', 'stalled', 'todo'].includes(o.work)).length, destinations: rv.destinations.length },
          next: 'Go through it with the user, what needs them first: stalled (offer hold, or ask what is in the way), unlocked but on hold (offer start), cards not started (offer a planned date). For each destination ask whether they still want it (save_goal reviewed: true keeps it; status dropped lets it go). Then tech_tree reviewed.' };
      }

      // get
      const dest = a.destination ? find(L, a.destination, 'goal') : null;
      const at = !dest && a.node ? find(L, a.node, a.kind) : null;
      const tree = L.tree;
      const whole = !dest && !at;
      const big = whole && tree.shown.length > 150; // a Worker has about 10 ms: a big tree answers with what is open, and a branch when asked
      const shown = dest ? tree.path(tree.nodes.get(keyOf('goal', dest.id)) || { key: '', requires: [] }).nodes
        : at ? tree.branchOf(keyOf(at.kind, at.id)) : big ? tree.shown.filter((x) => ['open', 'ready', 'unmapped'].includes(x.state)) : tree.shown;
      const achievable = tree.shown.filter((x) => x.state === 'open' && x.type === 'milestone').map((x) => ({ milestone: x.title, would_unlock: opensWith(tree, x.key).map((d) => d.title) })).filter((x) => x.would_unlock.length);
      return { counts: tree.counts,
        destinations: tree.destinations.map((d) => { const p = tree.path(d); return { id: d.id, title: d.title, state: d.state, done: p.done, of: p.total, next: p.next.filter((x) => x.key !== d.key).map((x) => x.title), note: p.total > 1 ? undefined : 'no path yet: nothing is linked to it' }; }),
        nodes: shown.slice().sort((x, y) => x.depth - y.depth || x.title.localeCompare(y.title)).slice(0, 200).map((x) => nodeOut(tree, x)),
        ...(big ? { partial: `The tree has ${tree.shown.length} items: these are the ones open now. Pass destination or node to see a branch.` } : shown.length > 200 ? { partial: `${shown.length - 200} more in this branch.` } : {}),
        proposals: tree.proposals.length ? tree.proposals.slice(0, 60).map((l) => propOut(L, l)) : undefined,
        proposals_more: tree.proposals.length > 60 ? tree.proposals.length - 60 : undefined,
        milestones_to_tick: achievable.length ? achievable : undefined,
        ...(tree.shown.length ? {} : { next: 'The tree is empty. tech_tree find looks for links already written in the library; save_goal kind: destination marks where a branch leads.' }) };
    },
  }, {
    name: 'trees',
    description: `Trees with stages: a tree is a named selection of the user's goals, milestones, projects and cards laid out in stages (named columns, left to right), so they can see what comes first and what it opens. A tree owns only its name, its stages and where each item sits (one stage and one row per item; an item can sit on any number of trees). What an item requires is never the tree's: that is tech_tree link (and update_task waits_for between two cards), so a lock reads the same on every tree. Nothing is deleted: a tree or an empty stage is put away, an item is taken off.
Stages only count (done / total, "cleared" when everything in one is done); they hold nothing back.
actions: list · get {tree} (stages with their items, each with its state and what it needs, and what is next) · create {name, stages?: [names], from_goal? | from_project? | from_folder?} (drawn from one of those, its items come along already laid out by what requires what; otherwise three empty stages unless you name them) · rename {tree, name} · put_away {tree} · restore {tree} · add_stage {tree, name} · rename_stage {tree, stage, name} · move_stage {tree, stage, to} (to: its new place, 1 = first) · put_away_stage {tree, stage} (only when empty) · place {tree, stage, item | card, row?} (puts a goal, milestone or project (item) or a card on the tree, or moves it when it is already there; row 0 is the top, whatever sits there moves down) · take_off {tree, item | card} (it keeps its links).
tree is a name or id; stage is a name, an id or its number (1 = first). To say what comes before what, use tech_tree link.`,
    inputSchema: { type: 'object', properties: {
      action: { type: 'string', enum: ['list', 'get', 'create', 'rename', 'put_away', 'restore', 'add_stage', 'rename_stage', 'move_stage', 'put_away_stage', 'place', 'take_off'], default: 'list' },
      tree: { type: 'string', description: 'the tree: its name or id' }, name: { type: 'string' },
      stages: { type: 'array', items: { type: 'string' }, description: 'create: the stage names, left to right' },
      from_goal: { type: 'string' }, from_project: { type: 'string' }, from_folder: { type: 'string', description: 'create: draw the tree from this goal, project or folder (name or id)' },
      stage: { type: 'string', description: 'a stage: its name, id or number (1 = first)' }, to: { type: 'number', description: 'move_stage: the new place, 1 = first' },
      item: { type: 'string', description: 'place / take_off: a goal, milestone or project (name or id)' }, kind: { type: 'string', enum: ['goal', 'project'] },
      card: { type: 'string', description: 'place / take_off: a card (its id or exact title)' }, card_project: { type: 'string' },
      row: { type: 'number', description: 'place: the row in the stage, 0 = top (default: the end)' },
    } },
    async run(api, a) {
      const action = a.action || 'list';
      const now = () => new Date().toISOString();
      const bySort = (x, y) => (x.sort || 0) - (y.sort || 0) || String(x.created_at || '').localeCompare(String(y.created_at || ''));
      const nextSort = (list) => (list.length ? Math.max(...list.map((x) => x.sort || 0)) + 1 : 0);
      const text = (v, max, what) => { const t = String(v || '').trim().slice(0, max); if (!t) throw new Error(`${what} needs a name`); return t; };
      const pickTree = (trees, ref) => {
        const r = String(ref || '').trim(); if (!r) throw new Error('tree is required: its name or id (trees list shows them)');
        const hits = trees.filter((t) => t.id === r || t.name.trim().toLowerCase() === r.toLowerCase());
        if (!hits.length) throw new Error(`No tree called “${r}”. trees list shows them.`);
        if (hits.length > 1) throw new Error(`${hits.length} trees are called “${r}”. Pass its id.`);
        return hits[0];
      };
      const pickStage = (stages, ref) => {
        const r = String(ref ?? '').trim(); if (!r) throw new Error('stage is required: its name, id or number (1 = first)');
        const s = stages.find((x) => x.id === r) || stages.find((x) => x.name.trim().toLowerCase() === r.toLowerCase()) || (/^\d+$/.test(r) ? stages[Number(r) - 1] : null);
        if (!s) throw new Error(`No stage “${r}” in this tree. Its stages: ${stages.map((x, i) => `${i + 1} ${x.name}`).join(', ') || 'none yet'}.`);
        return s;
      };
      const treeRows = (extra = '') => api.q(`trees?${api.u}&select=*${extra}`);
      const parts = async (t) => {
        const [stages, items] = await Promise.all([api.q(`tree_stages?${api.u}&tree_id=eq.${t.id}&archived_at=is.null&select=*`), api.q(`tree_items?${api.u}&tree_id=eq.${t.id}&archived_at=is.null&select=*`)]);
        return { stages: stages.sort(bySort), items };
      };
      const patch = (table, id, body) => api.q(`${table}?${api.u}&id=eq.${id}`, { method: 'PATCH', prefer: 'return=representation', body });

      if (action === 'list') {
        const [trees, stages, items] = await Promise.all([treeRows('&archived_at=is.null'), api.q(`tree_stages?${api.u}&archived_at=is.null&select=id,tree_id`), api.q(`tree_items?${api.u}&archived_at=is.null&select=id,tree_id`)]);
        const count = (rows, id) => rows.filter((x) => x.tree_id === id).length;
        return { trees: trees.sort(bySort).map((t) => ({ id: t.id, name: t.name, stages: count(stages, t.id), items: count(items, t.id) })),
          ...(trees.length ? {} : { next: 'No trees yet. trees create {name, from_goal | from_project | from_folder} draws one from what is already linked; tech_tree get is the whole library.' }) };
      }
      if (action === 'create') {
        const name0 = String(a.name || '').trim();
        const from = a.from_goal !== undefined ? ['goal', a.from_goal] : a.from_project !== undefined ? ['project', a.from_project] : a.from_folder !== undefined ? ['folder', a.from_folder] : null;
        let drawn = null; let origin = null;
        if (from) {
          const L = await load(api);
          if (from[0] === 'folder') {
            const folders = await api.q(`folders?${api.u}&select=*`);
            const r = String(from[1] || '').trim().toLowerCase();
            const f = folders.filter((x) => !x.archived_at && (x.id === from[1] || x.name.trim().toLowerCase() === r));
            if (f.length !== 1) throw new Error(f.length ? `${f.length} folders are called “${from[1]}”. Pass its id.` : `No folder called “${from[1]}”.`);
            origin = { kind: 'folder', id: f[0].id };
            drawn = drawFrom({ from: origin, goals: L.goals, projects: L.projects, folders, tasks: L.tasks, links: L.links });
          } else {
            const n = find(L, from[1], from[0]);
            origin = { kind: n.kind, id: n.id };
            const own = n.kind === 'project' ? await api.q(`tasks?${api.u}&${OPEN}&project_id=eq.${n.id}&parent_id=is.null&${CARD}`) : [];
            const tasks = [...L.tasks, ...own.filter((t) => !L.tasks.some((x) => x.id === t.id))];
            const waits = []; const ids = tasks.map((t) => t.id);
            for (let i = 0; i < ids.length; i += 100) waits.push(...await api.q(`task_waits?${api.u}&task_id=${inIds(ids.slice(i, i + 100))}&select=task_id,waits_for`));
            drawn = drawFrom({ from: origin, goals: L.goals, projects: L.projects, tasks, links: L.links, waits });
          }
          if (!drawn) throw new Error('That goal, project or folder isn’t there.');
        }
        const name = text(name0 || (drawn && drawn.name), 120, 'A tree');
        const names = (Array.isArray(a.stages) && a.stages.length ? a.stages : drawn ? drawn.stages : ['Stage 1', 'Stage 2', 'Stage 3']).map((x) => text(x, 80, 'A stage'));
        if (names.length > 24) throw new Error('Up to 24 stages in one call');
        if (drawn && names.length < drawn.stages.length) throw new Error(`Drawn from that, the tree needs ${drawn.stages.length} stages; you named ${names.length}.`);
        const [t] = await api.q('trees', { method: 'POST', prefer: 'return=representation', body: { user_id: api.userId, name, sort: nextSort(await treeRows('&archived_at=is.null')), from_kind: origin ? origin.kind : null, from_id: origin ? origin.id : null } });
        const stages = (await api.q('tree_stages', { method: 'POST', prefer: 'return=representation', body: names.map((n, i) => ({ user_id: api.userId, tree_id: t.id, name: n, sort: i })) })).sort(bySort);
        const items = drawn && drawn.items.length ? await api.q('tree_items', { method: 'POST', prefer: 'return=representation', body: drawn.items.map((x) => ({ user_id: api.userId, tree_id: t.id, stage_id: stages[x.stage].id, item_kind: x.kind, item_id: x.id, row: x.row })) }) : [];
        return { created: { id: t.id, name: t.name, stages: stages.map((s) => s.name), items: items.length }, next: items.length ? 'trees get shows it laid out. Move things with trees place; say what comes before what with tech_tree link.' : 'An empty tree: put things on it with trees place {tree, stage, item | card}.' };
      }

      const all = await treeRows(action === 'restore' ? '' : '&archived_at=is.null');
      const t = pickTree(action === 'restore' ? all.filter((x) => x.archived_at) : all, a.tree);
      if (action === 'rename') { const [row] = await patch('trees', t.id, { name: text(a.name, 120, 'A tree') }); return { renamed: { id: row.id, name: row.name, was: t.name } }; }
      if (action === 'put_away') { await patch('trees', t.id, { archived_at: now() }); return { put_away: t.name, note: 'Its items and links are untouched. trees restore brings it back.' }; }
      if (action === 'restore') { await patch('trees', t.id, { archived_at: null }); return { restored: t.name }; }

      const { stages, items } = await parts(t);
      if (action === 'add_stage') { const [row] = await api.q('tree_stages', { method: 'POST', prefer: 'return=representation', body: { user_id: api.userId, tree_id: t.id, name: text(a.name, 80, 'A stage'), sort: nextSort(stages) } }); return { added: row.name, stages: [...stages.map((s) => s.name), row.name] }; }
      if (action === 'rename_stage') { const s = pickStage(stages, a.stage); const [row] = await patch('tree_stages', s.id, { name: text(a.name, 80, 'A stage') }); return { renamed: row.name, was: s.name }; }
      if (action === 'move_stage') {
        const s = pickStage(stages, a.stage); const to = Math.max(1, Math.min(stages.length, Math.round(Number(a.to)) || 0));
        if (!Number.isFinite(Number(a.to))) throw new Error('to is required: the new place, 1 = first');
        const order = stages.filter((x) => x.id !== s.id); order.splice(to - 1, 0, s);
        const moved = order.map((x, i) => ({ x, i })).filter(({ x, i }) => (x.sort || 0) !== i || stages[i].id !== x.id);
        for (const { x, i } of moved) await patch('tree_stages', x.id, { sort: i });
        return { stages: order.map((x) => x.name) };
      }
      if (action === 'put_away_stage') {
        const s = pickStage(stages, a.stage); const n = items.filter((x) => x.stage_id === s.id).length;
        if (n) throw new Error(`“${s.name}” still holds ${n} item${n === 1 ? '' : 's'}: move them to another stage first (trees place), or take them off.`);
        await patch('tree_stages', s.id, { archived_at: now() });
        return { put_away: s.name, stages: stages.filter((x) => x.id !== s.id).map((x) => x.name) };
      }

      if (action === 'place' || action === 'take_off') {
        const L = await load(api);
        const it = a.card !== undefined ? await findCard(api, L, a.card, a.card_project) : find(L, a.item, a.kind);
        const have = items.find((x) => x.item_kind === it.kind && x.item_id === it.id);
        if (action === 'take_off') {
          if (!have) throw new Error(`“${it.title}” isn’t on “${t.name}”.`);
          await patch('tree_items', have.id, { archived_at: now() });
          return { taken_off: it.title, tree: t.name, note: 'It keeps its links.' };
        }
        const s = pickStage(stages, a.stage ?? (have ? have.stage_id : ''));
        const inStage = items.filter((x) => x.stage_id === s.id && (!have || x.id !== have.id));
        const row = a.row === undefined || a.row === null ? (inStage.length ? Math.max(...inStage.map((x) => x.row || 0)) + 1 : 0) : Math.max(0, Math.round(Number(a.row)) || 0);
        let id = have && have.id;
        if (!have) { const [made] = await api.q('tree_items', { method: 'POST', prefer: 'return=representation', body: { user_id: api.userId, tree_id: t.id, stage_id: s.id, item_kind: it.kind, item_id: it.id, row } }); id = made.id; items.push(made); }
        const changes = placeAt(items, id, s.id, row).filter((c) => { const x = items.find((y) => y.id === c.id); return !x || x.stage_id !== c.stage_id || (x.row || 0) !== c.row; });
        for (const c of changes) await patch('tree_items', c.id, { stage_id: c.stage_id, row: c.row });
        return { [have ? 'moved' : 'placed']: it.title, tree: t.name, stage: s.name, row, moved_down: changes.length - (changes.some((c) => c.id === id) ? 1 : 0) || undefined };
      }

      // get
      const cards = items.filter((x) => x.item_kind === 'task').map((x) => x.item_id);
      const L = await load(api, { more: cards, waits: true, extra: items.map((x) => ({ kind: x.item_kind, id: x.item_id })) });
      const board = stageBoard(L.tree, { stages, items, gate: t.gate });
      const out = (c) => ({ id: c.node.id, kind: c.node.kind === 'task' ? 'card' : c.node.kind, type: ['milestone', 'destination'].includes(c.node.type) ? c.node.type : undefined, title: c.node.title, in_project: c.node.kind === 'task' ? c.node.in || undefined : undefined,
        state: c.node.state, row: c.row, needs: c.node.state === 'locked' ? c.node.unmet.map((u) => u.title) : undefined,
        unlocks: c.node.unlocks.length ? c.node.unlocks.map((k) => (L.tree.nodes.get(k) || {}).title).filter(Boolean) : undefined });
      return { id: t.id, name: t.name, done: board.done, of: board.total,
        stages: board.stages.map((s) => ({ id: s.stage.id, name: s.stage.name, done: s.done, of: s.total, cleared: s.cleared || undefined, items: s.items.map(out) })),
        next: board.next.map((n) => n.title),
        ...(board.total ? {} : { note: 'Nothing on this tree yet: trees place {tree, stage, item | card}.' }) };
    },
  }];
}
