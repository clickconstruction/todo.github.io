// The shelf for agents: books, beakers, businesses. Three shelves read as stages in order (book = planning,
// beaker = building, business = selling), holding only what the user put there. The same rows and the same
// rules as the app (js/shelf.js, js/shelf-rules.js): shelf_items, shelf_log, shelf_files, and for an item
// with a project the project's own purpose ("What do I gain?"), build_cost and notes. The database writes
// the history (shelved, moved, taken off, put back); this only ever adds a "worked" line. Nothing is
// deleted: an item is taken off the shelf, a place for files is put away, a slip is taken back.
import * as R from '../../js/shelf-rules.js';

const ACTIONS = ['list', 'item', 'add_idea', 'shelve_project', 'move', 'undo_move', 'log_progress', 'set_answers', 'rename', 'add_place', 'put_away_place', 'bring_back_place',
  'attach_project', 'detach_project', 'make_project', 'take_off', 'put_back', 'correct_date', 'take_back_line', 'bring_back_line'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PATH_OK = /^(~|\/|[A-Za-z]:[\\/])/;
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
const LABELS = R.SHAPES.map((s) => `${s.key} = ${s.label.toLowerCase()}`).join(', ');

// "beaker", "Beakers", "building": the stage's key.
export function stageKey(v) {
  const w = String(v || '').trim().toLowerCase();
  const s = R.SHAPES.find((x) => [x.key, x.one, x.many, x.label].some((n) => n.toLowerCase() === w));
  if (!s) throw new Error(`stage is one of: ${R.SHAPES.map((x) => `${x.key} (${x.label.toLowerCase()})`).join(', ')}`);
  return s.key;
}

export function shelfTools({ localDate, zonedToIso }) {
  async function read(api) {
    const [items, log, files, projects] = await Promise.all([
      api.q(`shelf_items?${api.u}&select=*`),
      api.q(`shelf_log?${api.u}&archived_at=is.null&select=*`),
      api.q(`shelf_files?${api.u}&select=*`),
      api.q(`projects?${api.u}&select=id,name,status,purpose,build_cost,notes,folder_path`),
    ]);
    const live = items.filter((i) => !i.archived_at);
    const recent = new Date(Date.now() - R.RECENT_DAYS * 86400000).toISOString();
    const activity = live.some((i) => i.project_id) ? await api.q('rpc/shelf_activity', { method: 'POST', body: { recent, owner: api.userId } }) : [];
    return { items, live, log, files, projects, activity: Array.isArray(activity) ? activity : [] };
  }
  const nameOf = (st, i) => { const p = i.project_id && st.projects.find((x) => x.id === i.project_id); return (p && p.name) || i.name || 'Untitled'; };
  function about(st, i) {
    const project = (i.project_id && st.projects.find((x) => x.id === i.project_id)) || null;
    const activity = i.project_id ? (st.activity.find((r) => r.project_id === i.project_id) || { project_id: i.project_id, last_done: null, done_recent: 0, last_added: null, open: 0 }) : null;
    const last = R.lastWorked(i, { activity, log: st.log });
    return { item: i, project, activity, last, dust: R.dustOf(i, last), name: nameOf(st, i) };
  }
  function brief(api, st, r) {
    const { item: i, project, last, dust, activity } = r;
    const a = R.answersOf(i, project);
    return {
      id: i.id, name: r.name, stage: i.shape, stage_name: R.stageName(i.shape),
      project: project ? { id: project.id, name: project.name, status: project.status } : undefined,
      last_worked_on: last.at ? { day: localDate(last.at, api.tz), what: R.whatWords(last) } : undefined,
      gathering_dust: dust.dusty ? R.quietWords(last, dust) : undefined,
      quiet_days: dust.days,
      done_this_month: activity ? activity.done_recent : undefined, open_cards: activity ? activity.open : undefined,
      best_possible_outcome: a.best || undefined, cost_to_build: a.cost || undefined, questions_open: R.questionsOpen(i, project) || undefined,
      taken_off: i.archived_at ? localDate(i.archived_at, api.tz) : undefined,
    };
  }
  function full(api, st, i) {
    const r = about(st, i);
    const a = R.answersOf(i, r.project);
    const places = st.files.filter((f) => f.item_id === i.id && !f.archived_at).sort((x, y) => (x.sort - y.sort) || String(x.created_at).localeCompare(String(y.created_at)));
    return {
      ...brief(api, st, r),
      notes: a.notes || undefined,
      // an idea's own answers that a project's answers stand over, kept until the user chooses
      kept_on_item: r.project && (String(i.best || '').trim() || String(i.cost || '').trim() || String(i.notes || '').trim()) ? { best_possible_outcome: i.best || undefined, cost_to_build: i.cost || undefined, notes: i.notes || undefined } : undefined,
      stages: R.stagesOf(i, st.log).map((x) => ({ stage: x.key, name: R.stageName(x.key), state: x.state, day: x.at ? localDate(x.at, api.tz) : undefined })),
      places: [...(r.project && r.project.folder_path ? [{ device: 'the project’s folder', path: r.project.folder_path }] : []), ...places.map((f) => ({ id: f.id, device: f.device || undefined, path: f.path }))],
      places_put_away: st.files.filter((f) => f.item_id === i.id && f.archived_at).map((f) => ({ id: f.id, device: f.device || undefined, path: f.path })),
      history: R.linesOf(st.log, i.id).map((l) => ({ id: l.id, day: localDate(l.at, api.tz), line: R.lineWords(l), kind: l.kind })),
      people: r.project ? 'the project’s own: get_project shows them, update_project people sets them' : 'people belong to a project: make_project or attach_project first',
    };
  }
  function listing(api, st) {
    const rows = st.live.map((i) => about(st, i));
    const dusty = R.dustiest(rows);
    return {
      shelves: R.SHAPES.map((s) => ({ stage: s.key, name: R.shelfName(s.key), items: R.sortShelf(rows.filter((r) => r.item.shape === s.key)).map((r) => brief(api, st, r)) })),
      on_the_shelf: rows.length, gathering_dust: dusty.map((r) => ({ id: r.item.id, name: r.name, quiet: R.quietWords(r.last, r.dust) })),
      taken_off: st.items.filter((i) => i.archived_at).map((i) => ({ id: i.id, name: nameOf(st, i), stage: i.shape })),
      note: rows.length ? undefined : 'The shelf is empty. The user chooses what goes on it: add_idea {name} or shelve_project {project}, only when they ask.',
    };
  }

  return [{
    name: 'shelf',
    description: `The shelf: books, beakers, businesses. Three shelves read as stages in order (${LABELS}), holding only what the user chose to put there: a handful of things with a stage and a reading of when each was last worked on. An item is a name (an idea) or one of their projects; a project is on the shelf at most once. Put nothing on the shelf, move nothing and take nothing off unless the user asks.
"Worked on" means a card of its project finished, a card added to it, progress logged here, or a move; an item quiet for its shelf's number of days (${R.SHAPES.map((s) => `${s.key} ${R.DUST_DAYS[s.key]}`).join(', ')}) reads "gathering dust". With a project, the two questions are the project's own gain (purpose) and cost to build, and its notes are the project's notes; an idea keeps its own until a project is attached.
actions: list (default: each shelf with its items, what is gathering dust, what was taken off) · item {item} (one in full: stages, places for files, dated history)
· add_idea {name, stage?} (default book) · shelve_project {project, stage?} (default beaker; one taken off earlier comes back as the same item with its history)
· move {item, stage} (the database dates it) · undo_move {item} (takes the latest move back; its line is archived) · log_progress {item, note?, date?} (after working on it outside the app, say so here)
· set_answers {item, best?, cost?, notes?} · rename {item, name} (an idea; a project's name is update_project's)
· add_place {item, device, path} (where its files are: a device's name and a path starting with / or ~; nothing is uploaded) · put_away_place {place} · bring_back_place {place}
· attach_project {item, project} (the idea's answers go to the project where it says nothing) · detach_project {item} · make_project {item} (the idea becomes a project of the same name)
· take_off {item} (off the shelf; kept, and its project is untouched) · put_back {item}
· correct_date {line, date} (the day a line of history really happened, YYYY-MM-DD, never in the future) · take_back_line {line} (a "worked" line logged by mistake) · bring_back_line {line}.
item is an id or the item's exact name; stage is book | beaker | business (or planning | building | selling). Nothing is ever deleted.`,
    inputSchema: { type: 'object', properties: {
      action: { type: 'string', enum: ACTIONS, default: 'list' },
      item: { type: 'string', description: 'a shelf item id, or its exact name' },
      name: { type: 'string' },
      stage: { type: 'string', description: 'book | beaker | business (planning | building | selling)' },
      project: { type: 'string', description: 'a project id or exact name' },
      note: { type: 'string', description: 'log_progress: what was done, in a few words' },
      date: { type: 'string', description: 'YYYY-MM-DD' },
      best: { type: 'string', description: 'If I build this, what is the best possible outcome?' },
      cost: { type: 'string', description: 'If I try to build this, what does it cost?' },
      notes: { type: 'string' },
      device: { type: 'string', description: 'add_place: the name the user gives the computer, e.g. "Shop Mac"' },
      path: { type: 'string', description: 'add_place: where the files are, e.g. ~/Code/pipe-sizing' },
      place: { type: 'string', description: 'a place id from item' },
      line: { type: 'string', description: 'a history line id from item' },
    } },
    async run(api, a) {
      const action = a.action || 'list';
      if (!ACTIONS.includes(action)) throw new Error(`action is one of: ${ACTIONS.join(', ')}`);
      let st = await read(api);
      const patch = (table, id, body) => api.q(`${table}?${api.u}&id=eq.${id}`, { method: 'PATCH', prefer: 'return=representation', body });
      const post = (table, body) => api.q(table, { method: 'POST', prefer: 'return=representation', body: { user_id: api.userId, ...body } });
      const find = (ref, { away = false } = {}) => {
        if (!ref) throw new Error('item is required: a shelf item id, or its exact name (list shows them)');
        const pool = away ? st.items : st.live;
        const hit = UUID.test(ref) ? pool.find((i) => i.id === ref) : pool.find((i) => same(nameOf(st, i), ref));
        if (!hit) throw new Error(st.items.some((i) => i.archived_at && (i.id === ref || same(nameOf(st, i), ref))) ? `"${ref}" was taken off the shelf: put_back brings it back.` : `Nothing on the shelf called "${ref}". list shows what is there.`);
        return hit;
      };
      const projectOf = (i) => (i.project_id && st.projects.find((p) => p.id === i.project_id)) || null;
      const nextSort = () => Math.max(-1, ...st.items.map((i) => i.sort || 0)) + 1;
      const noon = (date) => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) throw new Error('date is YYYY-MM-DD');
        if (date > localDate(new Date().toISOString(), api.tz)) throw new Error('That day hasn’t happened yet: a line of the shelf’s history can’t be dated in the future.');
        const iso = zonedToIso(date, 12, api.tz); // noon of that day; today before noon is now
        return new Date(iso).getTime() > Date.now() ? new Date().toISOString() : iso;
      };
      const done = async (id, said, extra = {}) => { st = await read(api); const i = st.items.find((x) => x.id === id); return { said, ...extra, item: full(api, st, i) }; };

      if (action === 'list') return listing(api, st);
      if (action === 'item') return full(api, st, find(a.item, { away: true }));

      if (action === 'add_idea') {
        const name = String(a.name || '').trim().slice(0, 200);
        if (!name) throw new Error('name is required');
        if (st.live.some((i) => same(nameOf(st, i), name))) throw new Error(`"${name}" is already on the shelf.`);
        const shape = a.stage ? stageKey(a.stage) : 'book';
        const [row] = await post('shelf_items', { name, shape, sort: nextSort() });
        return done(row.id, `“${name}” is on the shelf as ${R.aStage(shape)}.`);
      }
      if (action === 'shelve_project') {
        if (!a.project) throw new Error('project is required');
        const pid = await api.resolveLiveProject(a.project);
        const p = st.projects.find((x) => x.id === pid);
        const on = st.live.find((i) => i.project_id === pid);
        if (on) return { said: `“${p.name}” is already on the shelf as ${R.aStage(on.shape)}.`, item: full(api, st, on) };
        const away = st.items.find((i) => i.archived_at && i.project_id === pid);
        const shape = a.stage ? stageKey(a.stage) : away ? away.shape : 'beaker';
        const [row] = away ? await patch('shelf_items', away.id, { archived_at: null, shape }) : await post('shelf_items', { name: p.name, project_id: pid, shape, sort: nextSort() });
        return done(row.id, `“${p.name}” is ${away ? 'back ' : ''}on the shelf as ${R.aStage(shape)}.`);
      }
      if (action === 'move') {
        const i = find(a.item);
        const shape = stageKey(a.stage);
        if (i.shape === shape) return { said: `“${nameOf(st, i)}” is already ${R.aStage(shape)}.`, item: full(api, st, i) };
        await patch('shelf_items', i.id, { shape });
        return done(i.id, `Moved: “${nameOf(st, i)}” is now ${R.aStage(shape)}, as of today. undo_move takes it back; correct_date sets the real day.`);
      }
      if (action === 'undo_move') {
        const i = find(a.item);
        const moves = R.linesOf(st.log, i.id).filter((l) => l.kind === 'moved');
        const l = moves[moves.length - 1];
        if (!l) throw new Error(`“${nameOf(st, i)}” has no move to take back.`);
        await api.q('rpc/shelf_unmove', { method: 'POST', body: { p_log: l.id, owner: api.userId } });
        return done(i.id, `Taken back: “${nameOf(st, i)}” is ${R.aStage(l.from_shape)} again.`);
      }
      if (action === 'log_progress') {
        const i = find(a.item);
        const body = { item_id: i.id, kind: 'worked', note: String(a.note || '').trim().slice(0, 300) };
        if (a.date) body.at = noon(a.date);
        await post('shelf_log', body);
        return done(i.id, `Logged on “${nameOf(st, i)}”${body.note ? `: ${body.note}` : ''}.`);
      }
      if (action === 'set_answers') {
        const i = find(a.item);
        if (a.best === undefined && a.cost === undefined && a.notes === undefined) throw new Error('give best, cost or notes');
        const p = projectOf(i);
        const f = {};
        if (p) {
          if (a.best !== undefined) { f.purpose = String(a.best || '').trim().slice(0, 2000); f.purpose_by = null; }
          if (a.cost !== undefined) f.build_cost = String(a.cost || '').trim().slice(0, 2000);
          if (a.notes !== undefined) f.notes = String(a.notes || '');
          await patch('projects', p.id, f);
        } else {
          if (a.best !== undefined) f.best = String(a.best || '').trim().slice(0, 2000);
          if (a.cost !== undefined) f.cost = String(a.cost || '').trim().slice(0, 2000);
          if (a.notes !== undefined) f.notes = String(a.notes || '');
          await patch('shelf_items', i.id, f);
        }
        return done(i.id, p ? `Saved on the project “${p.name}”.` : `Saved on “${nameOf(st, i)}”.`);
      }
      if (action === 'rename') {
        const i = find(a.item);
        const name = String(a.name || '').trim().slice(0, 200);
        if (!name) throw new Error('name is required');
        if (i.project_id) throw new Error('This item is a project: its name is the project’s. Use update_project.');
        await patch('shelf_items', i.id, { name });
        return done(i.id, `Renamed to “${name}”.`);
      }
      if (action === 'add_place') {
        const i = find(a.item);
        const path = String(a.path || '').trim();
        const device = String(a.device || '').trim().slice(0, 60);
        if (!PATH_OK.test(path) || path.length > 500) throw new Error('path is where the files are: it starts with / or ~ (500 characters at most)');
        if (!device) throw new Error('device is required: the name the user gives that computer, e.g. "Shop Mac"');
        const mine = st.files.filter((f) => f.item_id === i.id);
        if (mine.some((f) => !f.archived_at && same(f.device, device) && f.path === path)) return { said: 'That place is already written down.', item: full(api, st, i) };
        await post('shelf_files', { item_id: i.id, device, path, sort: Math.max(-1, ...mine.map((f) => f.sort || 0)) + 1 });
        return done(i.id, `Written down: ${device} · ${path}. Nothing was read or uploaded.`);
      }
      if (action === 'put_away_place' || action === 'bring_back_place') {
        const f = st.files.find((x) => x.id === a.place);
        if (!f) throw new Error('place is a place id from item');
        await patch('shelf_files', f.id, { archived_at: action === 'put_away_place' ? new Date().toISOString() : null });
        return done(f.item_id, action === 'put_away_place' ? 'That place is put away (kept, not deleted).' : 'That place is back.');
      }
      if (action === 'attach_project') {
        const i = find(a.item);
        if (i.project_id) throw new Error(`“${nameOf(st, i)}” already has a project. detach_project first.`);
        if (!a.project) throw new Error('project is required');
        const pid = await api.resolveLiveProject(a.project);
        const p = st.projects.find((x) => x.id === pid);
        if (st.live.some((x) => x.project_id === pid)) throw new Error(`“${p.name}” is already on the shelf.`);
        // What the idea answered goes to the project where the project says nothing; where both say something
        // the project's stands and the idea's stays on the item (kept_on_item) until the user chooses.
        const give = {};
        if (String(i.best || '').trim() && !String(p.purpose || '').trim()) { give.purpose = i.best.trim(); give.purpose_by = null; }
        if (String(i.cost || '').trim() && !String(p.build_cost || '').trim()) give.build_cost = i.cost.trim();
        if (String(i.notes || '').trim() && !String(p.notes || '').trim()) give.notes = i.notes;
        await patch('shelf_items', i.id, { project_id: pid, ...(give.purpose ? { best: '' } : {}), ...(give.build_cost ? { cost: '' } : {}), ...(give.notes !== undefined ? { notes: '' } : {}) });
        if (Object.keys(give).length) await patch('projects', pid, give);
        return done(i.id, `“${i.name}” is now the project “${p.name}” on the shelf.`);
      }
      if (action === 'detach_project') {
        const i = find(a.item);
        const p = projectOf(i);
        if (!p) throw new Error(`“${nameOf(st, i)}” has no project.`);
        await patch('shelf_items', i.id, { project_id: null, name: p.name || i.name || 'Untitled' });
        return done(i.id, `Detached. The project “${p.name}” is as it was; this is an idea on the shelf again.`);
      }
      if (action === 'make_project') {
        const i = find(a.item);
        if (i.project_id) throw new Error(`“${nameOf(st, i)}” already is a project.`);
        const name = (i.name || 'Untitled').slice(0, 200);
        if (st.projects.some((p) => (p.status === 'active' || p.status === 'on_hold') && same(p.name, name))) throw new Error(`A project named “${name}” exists: attach_project puts this idea on it.`);
        const [p] = await post('projects', { name, status: 'active', kind: 'parallel', sort: st.projects.length, purpose: String(i.best || '').trim(), build_cost: String(i.cost || '').trim(), notes: i.notes || '' });
        await patch('shelf_items', i.id, { project_id: p.id, best: '', cost: '', notes: '' });
        return done(i.id, `“${name}” is now a project, with its answers and notes.`, { project_id: p.id });
      }
      if (action === 'take_off') {
        const i = find(a.item);
        await patch('shelf_items', i.id, { archived_at: new Date().toISOString() });
        return done(i.id, `“${nameOf(st, i)}” is off the shelf. It keeps its answers, files and history${i.project_id ? ', and its project is untouched' : ''}; put_back brings it back.`);
      }
      if (action === 'put_back') {
        const i = find(a.item, { away: true });
        if (!i.archived_at) return { said: `“${nameOf(st, i)}” is on the shelf.`, item: full(api, st, i) };
        if (i.project_id && st.live.some((x) => x.project_id === i.project_id)) throw new Error('Its project is on the shelf again as another item.');
        await patch('shelf_items', i.id, { archived_at: null });
        return done(i.id, `“${nameOf(st, i)}” is back on the shelf as ${R.aStage(i.shape)}.`);
      }
      if (action === 'correct_date') {
        const l = st.log.find((x) => x.id === a.line);
        if (!l) throw new Error('line is a history line id from item');
        await patch('shelf_log', l.id, { at: noon(a.date) });
        return done(l.item_id, `That line now reads ${a.date}.`);
      }
      if (action === 'take_back_line' || action === 'bring_back_line') {
        const back = action === 'bring_back_line';
        const [l] = UUID.test(String(a.line || '')) ? await api.q(`shelf_log?${api.u}&id=eq.${a.line}&select=*`) : [];
        if (!l) throw new Error('line is a history line id from item');
        if (l.kind !== 'worked') throw new Error('Only a “worked” line is taken back here. A move is taken back with undo_move; the rest is the shelf’s own record.');
        await patch('shelf_log', l.id, { archived_at: back ? null : new Date().toISOString() });
        return done(l.item_id, back ? 'That line is back.' : 'That line is taken back (kept, not deleted).', back ? {} : { line: l.id });
      }
      throw new Error(`action is one of: ${ACTIONS.join(', ')}`);
    },
  }];
}
