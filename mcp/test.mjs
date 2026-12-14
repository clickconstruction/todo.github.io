import worker, { isAuthenticated, emailToTask, availabilityOf, parkedOf } from './src/index.js';
import { createHash } from 'node:crypto';
const TOKEN = 'tt_' + 'a'.repeat(32);
const HASH = createHash('sha256').update(TOKEN).digest('hex');
const UID = '11111111-1111-1111-1111-111111111111';
const db = { shelf_items: [], shelf_log: [], shelf_files: [], trees: [], tree_stages: [], tree_items: [], tasks: [], tags: [], task_tags: [], projects: [], folders: [], api_tokens: [{ id: 't1', user_id: UID, token_hash: HASH, scope: 'full' }], email_senders: [{ id: 'e1', user_id: UID, email: 'owner@example.com' }], project_tags: [], places: [], push_subscriptions: [], notifications: [], attachments: [], push_log: [], item_history: [], perspectives: [], imports: [], project_templates: [], user_settings: [], calendars: [], people: [], people_groups: [], project_people: [], reference_items: [], weekly_reviews: [], areas: [], goals: [], checklists: [], checklist_runs: [], daily_reviews: [], review_sessions: [], review_items: [], slipbox_notes: [], task_waits: [], events: [], daily_ticks: [], tree_links: [], task_contacts: [], day_buckets: [], day_bucket_lines: [] };
let n = 0; const id = () => `00000000-0000-0000-0000-${String(++n).padStart(12, '0')}`;
// Tiny PostgREST imitation: eq/is/in filters, POST/PATCH/DELETE.
const pushed = []; // requests to push services
globalThis.fetch = async (url, init = {}) => {
  if (String(url).startsWith('https://places.googleapis.com')) {
    const q = JSON.parse(init.body).textQuery;
    if (init.headers['X-Goog-Api-Key'] !== 'server-key' || /nowhere/i.test(q)) return new Response(JSON.stringify({}), { status: 200 });
    return new Response(JSON.stringify({ places: [{ id: 'gp1', displayName: { text: 'The Home Depot' }, formattedAddress: '5445 W Alabama St, Houston, TX', location: { latitude: 29.7351, longitude: -95.4710 } }] }), { status: 200 });
  }
  if (String(url).includes('/storage/v1/object/sign/')) { return new Response(JSON.stringify({ signedURL: `/object/sign/attachments/${String(url).split('/sign/attachments/')[1]}?token=t` }), { status: 200 }); }
  if (String(url).includes('/storage/v1/object/attachments/')) {
    globalThis.stored = globalThis.stored || {};
    const key = decodeURIComponent(String(url).split('/object/attachments/')[1]);
    if (!init.headers.apikey) return new Response('no key', { status: 401 });
    globalThis.stored[key] = { body: init.body, type: init.headers['Content-Type'] };
    return new Response(JSON.stringify({ Key: key }), { status: 200 });
  }
  if (String(url).startsWith('https://cal.example/')) {
    const u = String(url);
    if (u.includes('missing')) return new Response('nope', { status: 404 });
    if (u.includes('html')) return new Response('<html>login</html>', { status: 200 });
    const d = new Date(); const pad = (n) => String(n).padStart(2, '0'); const ymd = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
    return new Response(['BEGIN:VCALENDAR', 'X-WR-CALNAME:Work', 'BEGIN:VEVENT', 'UID:1', `DTSTART;TZID=America/Chicago:${ymd}T140000`, `DTEND;TZID=America/Chicago:${ymd}T150000`, 'SUMMARY:Site walk', 'LOCATION:1000 Main St', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n'), { status: 200, headers: { 'content-type': 'text/calendar' } });
  }
  if (String(url).startsWith('https://files.example')) return new Response('drawing bytes', { status: 200, headers: { 'content-type': 'application/pdf' } });
  if (String(url).includes('/auth/v1/user')) {
    const auth = init.headers.Authorization || '';
    return auth === 'Bearer user-jwt' ? new Response(JSON.stringify({ id: UID }), { status: 200 }) : new Response('{}', { status: 401 });
  }
  if (String(url).startsWith('https://push.example')) { pushed.push({ url: String(url), init }); return String(url).includes('gone') ? new Response(null, { status: 410 }) : String(url).includes('badjwt') ? new Response('{"reason":"BadJwtToken"}', { status: 403 }) : new Response(null, { status: 201 }); }
  const rpcCalls = globalThis.rpcCalls = globalThis.rpcCalls || [];
  if (String(url).includes('/rest/v1/rpc/create_from_template')) { // SQL is tested in supabase/tests; here a small mirror
    const b = JSON.parse(init.body); globalThis.tplCalls = (globalThis.tplCalls || []).concat([b]);
    const t = db.project_templates.find((x) => x.id === b.template && x.user_id === b.owner && !x.archived_at);
    if (!t) return new Response(JSON.stringify({ message: 'Template not found.' }), { status: 400 });
    const TPLm = await import('../js/templates.js');
    const pv = TPLm.preview(t.body, { anchorKey: b.anchor || '2026-10-05', vars: { ...Object.fromEntries((t.body.blanks || []).map((x) => [x.name, x.default || ''])), ...b.vars } });
    const pid = id();
    db.projects.push({ id: pid, user_id: b.owner, name: b.name || pv.name, status: 'active', kind: t.body.kind || 'parallel', folder_id: b.folder || t.folder_id || null, sort: 0, template_id: t.id, created_at: new Date().toISOString() });
    pv.actions.filter((x) => x.depth === 1).forEach((x, i) => db.tasks.push({ id: id(), user_id: b.owner, title: x.title, project_id: pid, parent_id: null, in_inbox: false, sort: i, due_at: x.due ? `${x.due}T22:00:00.000Z` : null, completed_at: null, dropped_at: null, created_at: new Date().toISOString() }));
    return new Response(JSON.stringify(pid), { status: 200 });
  }
  if (String(url).includes('/rest/v1/rpc/import_omnifocus')) { // the SQL function is tested in supabase/tests; here: what the tool sends
    const b = JSON.parse(init.body); (globalThis.importCalls = globalThis.importCalls || []).push(b);
    const counts = { folders: b.payload.folders.length, tags: b.payload.tags.length, projects: b.payload.projects.length, tasks: b.payload.tasks.length, open_tasks: b.payload.tasks.filter((t) => !t.completed_at && !t.dropped_at).length, inbox: 1, review_due: 1, tasks_skipped: 0, projects_skipped: 0, folders_merged: 0, tags_merged: 0 };
    if (!b.dry_run) db.imports.push({ id: 'imp-1', user_id: b.owner, source: b.payload.source, counts, created_at: new Date().toISOString(), undone_at: null });
    return new Response(JSON.stringify({ ...counts, dry_run: b.dry_run, ...(b.dry_run ? {} : { import_id: 'imp-1' }) }), { status: 200 });
  }
  if (String(url).includes('/rest/v1/rpc/undo_import')) { const b = JSON.parse(init.body); (globalThis.undoCalls = globalThis.undoCalls || []).push(b); return new Response(JSON.stringify({ tasks_dropped: 9, projects_dropped: 3, folders_archived: 1 }), { status: 200 }); }
  if (String(url).includes('/rest/v1/rpc/inbox_suggest')) { // mirror of migration 20261115000001: the owner's open Inbox items only
    const b = JSON.parse(init.body); const done = []; const skipped = [];
    for (const it of b.p_items) {
      const t = db.tasks.find((x) => x.id === it.id && x.user_id === b.owner);
      if (!t) { skipped.push({ id: it.id, why: 'not found' }); continue; }
      if (t.completed_at || t.dropped_at) { skipped.push({ id: it.id, why: 'closed' }); continue; }
      if (!t.in_inbox) { skipped.push({ id: it.id, why: 'not in the Inbox' }); continue; }
      const { id: _id, applied_at: _a, resolved_at: _r, ...rest } = it;
      t.suggestion = { ...rest, by: 'agent', at: new Date().toISOString() }; done.push(t.id);
    }
    return new Response(JSON.stringify({ suggested: done, skipped }), { status: 200 });
  }
  if (String(url).includes('/rest/v1/rpc/convert_to_project')) { // mirror of the SQL function
    const b = JSON.parse(init.body); const t = db.tasks.find((x) => x.id === b.task_id && x.user_id === b.owner);
    if (!t) return new Response(JSON.stringify({ message: 'Task not found.' }), { status: 400 });
    const pid = id(); db.projects.push({ id: pid, user_id: t.user_id, name: t.title, kind: t.steps_in_order ? 'sequential' : 'parallel', status: 'active', folder_id: null, sort: 99, created_at: new Date().toISOString() });
    db.tasks.filter((x) => x.parent_id === t.id).forEach((x) => { x.parent_id = null; x.project_id = pid; });
    const follow = (pidOf) => db.tasks.filter((x) => x.parent_id && db.tasks.find((y) => y.id === x.parent_id)?.project_id === pid).forEach((x) => { x.project_id = pid; });
    follow(); follow(); follow();
    Object.assign(t, { dropped_at: new Date().toISOString(), completion_note: `Became the project “${t.title}”` });
    return new Response(JSON.stringify(pid), { status: 200 });
  }
  if (String(url).includes('/rest/v1/rpc/task_family')) { // mirror of the SQL function: the task, every step below it, every task above it
    const b = JSON.parse(init.body); const mine = db.tasks.filter((x) => x.user_id === b.owner); const out = new Set();
    const down = (pid, d) => { if (d < 8) mine.filter((x) => x.parent_id === pid).forEach((x) => { out.add(x); down(x.id, d + 1); }); };
    down(b.task_id, 0);
    for (let t = mine.find((x) => x.id === b.task_id), d = 0; t && d < 9; t = mine.find((x) => x.id === t.parent_id), d++) out.add(t);
    return new Response(JSON.stringify([...out]), { status: 200 });
  }
  if (String(url).includes('/rest/v1/rpc/apply_project_plan')) { // SQL is tested in supabase/tests/project_planning.sql; a small mirror
    const b = JSON.parse(init.body); const p = db.projects.find((x) => x.id === b.project && x.user_id === b.owner);
    if (!p) return new Response(JSON.stringify({ message: 'Project not found.' }), { status: 400 });
    if (p.plan && p.plan.applied) return new Response(JSON.stringify({ message: 'This plan was already created. Undo it first to create it again.' }), { status: 400 });
    const pl = p.plan || {}; const ids = [];
    const mk = (o) => { const t = { id: id(), user_id: b.owner, in_inbox: false, completed_at: null, dropped_at: null, parent_id: null, created_at: new Date().toISOString(), ...o }; db.tasks.push(t); ids.push(t.id); return t; };
    (pl.ideas || []).filter((i) => !i.bucket || i.bucket === 'action').forEach((i) => mk({ title: i.text, project_id: p.id }));
    (pl.groups || []).forEach((g) => { const mine = (pl.ideas || []).filter((i) => i.bucket === `g:${g.id}`); if (!mine.length) return; const gt = mk({ title: g.name, project_id: p.id, steps_in_order: !!g.in_order }); mine.forEach((i) => mk({ title: i.text, project_id: p.id, parent_id: gt.id })); });
    p.plan = { ...pl, applied: { at: new Date().toISOString(), task_ids: ids, reference_ids: [] } };
    return new Response(JSON.stringify({ tasks: ids.length, references: 0, task_ids: ids, reference_ids: [] }), { status: 200 });
  }
  if (String(url).includes('/rest/v1/rpc/undo_project_plan')) {
    const b = JSON.parse(init.body); const p = db.projects.find((x) => x.id === b.project);
    const a = p.plan.applied; db.tasks.filter((t) => a.task_ids.includes(t.id)).forEach((t) => { t.dropped_at = new Date().toISOString(); });
    const { applied, ...rest } = p.plan; p.plan = rest;
    return new Response(JSON.stringify({ tasks_dropped: a.task_ids.length, references_archived: 0 }), { status: 200 });
  }
  if (String(url).includes('/rest/v1/rpc/tree_activity')) { // mirror of tree_activity (migration 20261105000001)
    const b = JSON.parse(init.body); const by = new Map();
    db.tasks.filter((t) => t.user_id === b.owner && t.project_id && ((t.completed_at && t.completed_at >= b.since) || (!t.completed_at && !t.dropped_at))).forEach((t) => { const r = by.get(t.project_id) || { project_id: t.project_id, done: 0, last: null, open: 0 }; if (t.completed_at) { r.done += 1; if (!r.last || t.completed_at > r.last) r.last = t.completed_at; } else r.open += 1; by.set(t.project_id, r); });
    return new Response(JSON.stringify([...by.values()]), { status: 200 });
  }
  if (String(url).includes('/rest/v1/rpc/tree_accept')) { // mirror of tree_accept (migration 20261103000001)
    const b = JSON.parse(init.body); const l = db.tree_links.find((x) => x.id === b.link && x.user_id === b.owner && !x.archived_at);
    if (!l) return new Response(JSON.stringify({ message: 'Link not found.' }), { status: 400 });
    let made = false;
    if (!l.requires_id) {
      const want = l.requires_title.trim().toLowerCase();
      let g = db.goals.find((x) => x.user_id === b.owner && x.title.trim().toLowerCase() === want && x.status !== 'dropped');
      if (!g) { g = { id: id(), user_id: b.owner, title: l.requires_title.trim(), kind: 'milestone', status: 'active', why: '', created_at: new Date().toISOString() }; db.goals.push(g); made = true; }
      Object.assign(l, { requires_kind: 'goal', requires_id: g.id });
    }
    l.state = 'accepted';
    return new Response(JSON.stringify({ id: l.id, requires_id: l.requires_id, milestone_made: made }), { status: 200 });
  }
  if (String(url).includes('/rest/v1/rpc/available_task_ids')) { // mirror: the JS rules (matched the SQL on the real library)
    const b = JSON.parse(init.body);
    const open = db.tasks.filter((t) => t.user_id === UID && !t.completed_at && !t.dropped_at);
    // mirror of tree_locked_ids (migration 20261119000001): a card behind a goal or project that isn't done yet
    const notDone = (l) => { const r = (l.requires_kind === 'goal' ? db.goals : l.requires_kind === 'project' ? db.projects : []).find((x) => x.id === l.requires_id && x.user_id === UID); return !!r && !['achieved', 'completed', 'dropped'].includes(r.status); };
    const treeLocked = new Set(db.tree_links.filter((l) => l.user_id === UID && !l.archived_at && l.state === 'accepted' && l.node_kind === 'task' && l.requires_id && notDone(l)).map((l) => l.node_id));
    const parked = parkedOf({ tasks: open, tags: db.tags, taskTags: db.task_tags, projectTags: db.project_tags, people: db.people.filter((p) => !p.archived_at), taskWaits: db.task_waits, treeLocked });
    const { available } = availabilityOf(open, db.projects, b.as_of || new Date().toISOString(), parked);
    let ids = open.filter(available).map((t) => t.id);
    if (b.only_ids) ids = ids.filter((x) => b.only_ids.includes(x));
    globalThis.availCalls = (globalThis.availCalls || 0) + 1;
    return new Response(JSON.stringify(ids), { status: 200 });
  }
  if (String(url).includes('/rest/v1/rpc/mcp_snapshot')) { // mirror of the SQL function (tasks as {cols, rows})
    const mine = (list) => list.filter((r) => r.user_id === UID);
    const open = mine(db.tasks).filter((t) => !t.completed_at && !t.dropped_at).sort((a, b) => (a.id < b.id ? -1 : 1));
    const cols = [...new Set(open.flatMap((t) => Object.keys(t)))].filter((c) => c !== 'user_id');
    globalThis.snapshotCalls = (globalThis.snapshotCalls || 0) + 1;
    return new Response(JSON.stringify({ tasks: { cols, rows: open.map((t) => cols.map((c) => (t[c] === undefined ? null : t[c]))) },
      tags: mine(db.tags), task_tags: db.task_tags.filter((x) => x.user_id === UID || x.user_id === undefined).map(({ task_id, tag_id }) => ({ task_id, tag_id })),
      project_tags: db.project_tags.map(({ project_id, tag_id }) => ({ project_id, tag_id })), projects: mine(db.projects), people: mine(db.people),
      places: mine(db.places), task_waits: db.task_waits.map(({ task_id, waits_for }) => ({ task_id, waits_for })) }), { status: 200 });
  }
  if (String(url).includes('/rest/v1/rpc/six_carry') || String(url).includes('/rest/v1/rpc/six_uncarry')) { // mirror of migration 20261112000001
    const b = JSON.parse(init.body); const day = b.p_day; const owner = b.owner;
    let r = db.daily_reviews.find((x) => x.day === day && x.user_id === owner);
    if (String(url).includes('six_carry')) {
      if (!r) { r = { id: id(), user_id: owner, day, focus: [], carried: [], carried_at: null, started_at: null, shutdown_at: null }; db.daily_reviews.push(r); }
      if (!r.carried_at) {
        const prev = db.daily_reviews.filter((x) => x.user_id === owner && x.day < day).sort((p, q) => q.day.localeCompare(p.day))[0];
        const left = prev ? (prev.focus || []).filter((tid) => { const t = db.tasks.find((x) => x.id === tid && x.user_id === owner); return t && !t.completed_at && !t.dropped_at && !(r.focus || []).includes(tid); }) : [];
        const fit = left.slice(0, Math.max(0, 6 - (r.focus || []).length));
        r.focus = [...fit, ...(r.focus || [])]; r.carried = fit; r.carried_at = new Date().toISOString();
      }
      return new Response(JSON.stringify(r), { status: 200 });
    }
    if (!r) return new Response(JSON.stringify({ message: 'No list for that day.' }), { status: 400 });
    r.focus = (r.focus || []).filter((tid) => !(r.carried || []).includes(tid)); r.carried = [];
    return new Response(JSON.stringify(r), { status: 200 });
  }
  if (String(url).includes('/rest/v1/rpc/pairing_redeem')) { // mirror of migration 20261117000001 (the SQL is tested in supabase/tests/pairing_codes.sql)
    const b = JSON.parse(init.body); (globalThis.pairCalls = globalThis.pairCalls || []).push(b);
    const c = (db.pairing_codes || []).find((x) => x.code_hash === b.p_code_hash);
    const why = !c ? 'unknown' : c.used_at ? 'used' : c.expires_at <= new Date().toISOString() ? 'expired' : null;
    if (why) return new Response(JSON.stringify({ ok: false, why }), { status: 200 });
    const row = { id: id(), user_id: c.user_id, name: b.p_name, token_hash: b.p_token_hash, token_hint: b.p_token_hint, scope: 'full', last_used_at: null, created_at: new Date().toISOString() };
    db.api_tokens.push(row); Object.assign(c, { used_at: new Date().toISOString(), token_id: row.id, computer: b.p_name });
    return new Response(JSON.stringify({ ok: true, token_id: row.id, name: b.p_name }), { status: 200 });
  }
  if (/\/rest\/v1\/rpc\/bucket_(tick|skip|place|minutes|timer|record|carry|uncarry)$/.test(String(url))) { // mirror of migration 20261118000001 (the SQL is tested in supabase/tests/day_buckets.sql)
    const b = JSON.parse(init.body); const fn = String(url).split('/rpc/')[1]; const bad = (message) => new Response(JSON.stringify({ message }), { status: 400 });
    (globalThis.bucketCalls = globalThis.bucketCalls || []).push({ fn, ...b });
    let r = db.daily_reviews.find((x) => x.day === b.p_day && x.user_id === b.owner);
    if (!r) { r = { id: id(), user_id: b.owner, day: b.p_day, focus: [], carried: [], carried_at: null, started_at: null, shutdown_at: null, buckets: {} }; db.daily_reviews.push(r); }
    const bag = r.buckets = { of: {}, ticked: [], skipped: {}, minutes: {}, timing: {}, record: {}, carried_lines: [], lines_carried_at: null, ...(r.buckets || {}) };
    const live = (bid) => db.day_buckets.find((x) => x.id === bid && x.user_id === b.owner && !x.archived_at && x.kind === 'lines');
    const stop = (bid) => { if (!bag.timing[bid]) return; bag.minutes[bid] = (bag.minutes[bid] || 0) + Math.max(0, Math.floor((Date.now() - Date.parse(bag.timing[bid])) / 60000)); delete bag.timing[bid]; };
    if (fn === 'bucket_tick') { const l = db.day_bucket_lines.find((x) => x.id === b.p_line && x.user_id === b.owner); if (!l || l.kind !== 'label') return bad('That line isn’t a label of yours.'); bag.ticked = bag.ticked.filter((x) => x !== l.id); if (b.p_on) bag.ticked.push(l.id); }
    if (fn === 'bucket_skip') { if (!live(b.p_bucket)) return bad('That bucket isn’t yours.'); if (b.p_on) bag.skipped[b.p_bucket] = bag.skipped[b.p_bucket] || new Date().toISOString(); else delete bag.skipped[b.p_bucket]; }
    if (fn === 'bucket_minutes' || fn === 'bucket_timer') {
      const k = live(b.p_bucket); if (!k) return bad('That bucket isn’t yours.'); if (!k.minutes) return bad('That bucket has no time goal.');
      if (fn === 'bucket_minutes') { delete bag.timing[k.id]; bag.minutes[k.id] = b.p_minutes; }
      else if (b.p_on) { Object.keys(bag.timing).filter((x) => x !== k.id).forEach(stop); bag.timing[k.id] = bag.timing[k.id] || new Date().toISOString(); } else stop(k.id);
    }
    if (fn === 'bucket_place') { if (b.p_bucket && !live(b.p_bucket)) return bad('That bucket isn’t yours.'); for (const tid of b.p_tasks) { if (!db.tasks.some((t) => t.id === tid && t.user_id === b.owner)) return bad('That card isn’t yours.'); if (b.p_bucket) bag.of[tid] = b.p_bucket; else delete bag.of[tid]; } }
    if (fn === 'bucket_record') bag.record = b.p_record;
    if (fn === 'bucket_carry' && !bag.lines_carried_at) {
      const mine = db.day_bucket_lines.filter((x) => x.user_id === b.owner && x.kind === 'label' && !x.archived_at && x.day && x.day < b.p_day && live(x.bucket_id));
      const pd = mine.map((x) => x.day).sort().pop();
      const was = ((db.daily_reviews.find((x) => x.user_id === b.owner && x.day === pd) || {}).buckets || {}).ticked || [];
      const made = mine.filter((x) => x.day === pd && !x.carried_from && !was.includes(x.id)).map((x) => ({ ...x, id: id(), day: b.p_day, carried_from: x.id }));
      db.day_bucket_lines.push(...made); bag.carried_lines = made.map((x) => x.id);
      const prev = db.daily_reviews.filter((x) => x.user_id === b.owner && x.day < b.p_day).sort((p, q) => q.day.localeCompare(p.day))[0];
      const pof = (prev && prev.buckets && prev.buckets.of) || {};
      (r.carried || []).forEach((tid) => { if (!bag.of[tid] && pof[tid] && live(pof[tid])) bag.of[tid] = pof[tid]; });
      bag.lines_carried_at = new Date().toISOString();
    }
    if (fn === 'bucket_uncarry') { db.day_bucket_lines.forEach((l) => { if (bag.carried_lines.includes(l.id)) l.archived_at = new Date().toISOString(); }); bag.carried_lines = []; }
    return new Response(JSON.stringify(r), { status: 200 });
  }
  if (String(url).includes('/rest/v1/rpc/shelf_activity')) { // mirror of shelf_activity (migration 20261122000001; the SQL is tested in supabase/tests/shelf.sql)
    const b = JSON.parse(init.body); (globalThis.shelfCalls = globalThis.shelfCalls || []).push(b); const max = (a) => a.sort().pop() || null;
    const on = [...new Set(db.shelf_items.filter((x) => x.user_id === b.owner && !x.archived_at && x.project_id).map((x) => x.project_id))];
    return new Response(JSON.stringify(on.map((pid) => { const ts = db.tasks.filter((t) => t.user_id === b.owner && t.project_id === pid && !t.daily); const done = ts.filter((t) => t.completed_at);
      return { project_id: pid, last_done: max(done.map((t) => t.completed_at)), done_recent: done.filter((t) => t.completed_at >= b.recent).length, last_added: max(ts.filter((t) => !t.dropped_at).map((t) => t.created_at)), open: ts.filter((t) => !t.completed_at && !t.dropped_at).length }; })), { status: 200 });
  }
  if (String(url).includes('/rest/v1/rpc/shelf_unmove')) { // mirror of shelf_unmove: the latest move only, taken back without a new line
    const b = JSON.parse(init.body); (globalThis.shelfCalls = globalThis.shelfCalls || []).push(b); const bad = (message) => new Response(JSON.stringify({ message }), { status: 400 });
    const l = db.shelf_log.find((x) => x.id === b.p_log && x.user_id === b.owner && x.kind === 'moved' && !x.archived_at); const it = l && db.shelf_items.find((x) => x.id === l.item_id && x.user_id === b.owner);
    if (!it) return bad('That move isn’t there to take back.');
    if (it.shape !== l.to_shape || db.shelf_log.some((x) => x.item_id === it.id && x.kind === 'moved' && !x.archived_at && x.at > l.at)) return bad('It has moved again since.');
    it.shape = l.from_shape; l.archived_at = new Date().toISOString();
    return new Response(JSON.stringify(it), { status: 200 });
  }
  if (String(url).includes('/rest/v1/rpc/')) { rpcCalls.push({ fn: String(url).split('/rpc/')[1], body: JSON.parse(init.body) }); return new Response('{}', { status: 200 }); }
  const u = new URL(url); const table = u.pathname.split('/').pop();
  const filters = [...u.searchParams].filter(([k]) => !['select','order','limit','offset','or'].includes(k));
  const ors = [...u.searchParams].filter(([k]) => k === 'or').map(([, v]) => v.slice(1, -1).match(/[a-z_]+\.(?:ilike\.\*[^*]*\*|in\.\([^)]*\)|not\.is\.null|is\.null|is\.(?:true|false)|(?:lt|lte|gte|gt|eq)\.[^,)]+)/g) || []);
  const orMatch = (r) => ors.every((conds) => conds.some((c) => {
    const [k, op, ...rest] = c.split('.'); const v = rest.join('.');
    if (op === 'ilike') return (r[k] || '').toLowerCase().includes(decodeURIComponent(v).replace(/\*/g, '').toLowerCase());
    if (op === 'in') return v.slice(1, -1).split(',').map((x) => x.replace(/"/g, '')).includes(String(r[k]));
    if (op === 'not') return r[k] != null;
    if (op === 'is') return v === 'null' ? r[k] == null : String(!!r[k]) === v;
    if (op === 'lt') return r[k] != null && r[k] < v;
    if (op === 'lte') return r[k] != null && r[k] <= v;
    if (op === 'gt') return r[k] != null && r[k] > v;
    if (op === 'gte') return r[k] != null && r[k] >= v;
    if (op === 'eq') return String(r[k]) === v;
    return false;
  }));
  const match = (r) => filters.every(([k, v]) => {
    const [op, ...rest] = v.split('.'); const val = rest.join('.');
    if (op === 'ilike') return new RegExp(`^${val.split('*').map((x) => x.replace(/\\(.)/g, '$1').replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`, 'i').test(String(r[k] ?? '')); // as PostgREST: * is the wildcard
    if (op === 'eq') return String(r[k]) === val;
    if (op === 'is') return val === 'null' ? r[k] == null : String(r[k]) === val;
    if (op === 'in') return val.slice(1, -1).split(',').map(s => s.replace(/"/g,'')).includes(String(r[k]));
    if (op === 'not') return r[k] != null;
    if (op === 'lt') return r[k] && r[k] < val;
    if (op === 'gt') return r[k] && r[k] > val;
    if (op === 'gte') return r[k] && r[k] >= val;
    if (op === 'lte') return r[k] != null && (typeof r[k] === 'number' ? r[k] <= Number(val) : r[k] <= val);
    return true;
  });
  const m = init.method || 'GET'; const rows = db[table];
  const body = init.body ? JSON.parse(init.body) : null;
  const res = (d, s = 200) => new Response(d === null ? null : JSON.stringify(d), { status: s });
  if (m === 'GET') { const off = +(u.searchParams.get('offset') || 0); const lim = Math.min(+(u.searchParams.get('limit') || 1000), 1000); return res(rows.filter((r) => match(r) && orMatch(r)).slice(off, off + lim)); } // the server caps a request at 1,000 rows
  // Mirror of tasks_tree_guard / tasks_tree_follow: loops, 4 levels, steps live in their parent's project.
  const depth = (tid) => { let d = 0; for (let p = tid; p && d < 12; d++) p = db.tasks.find((x) => x.id === p)?.parent_id; return d; };
  const height = (tid) => { const k = db.tasks.filter((x) => x.parent_id === tid); return k.length ? 1 + Math.max(...k.map((x) => height(x.id))) : 0; };
  const guard = (row, patch) => {
    if (table !== 'tasks' || !patch || !('parent_id' in patch || 'project_id' in patch) || !(patch.parent_id ?? row.parent_id)) return null;
    const pid = patch.parent_id ?? row.parent_id;
    for (let p = pid, i = 0; p && i < 12; i++) { if (p === row.id) return 'A task can’t be a step of one of its own steps.'; p = db.tasks.find((x) => x.id === p)?.parent_id; }
    if (depth(pid) + 1 + (row.id ? height(row.id) : 0) > 4) return 'Steps can go 4 levels deep. Turn the big step into a project instead.';
    patch.project_id = db.tasks.find((x) => x.id === pid).project_id; patch.in_inbox = false;
    return null;
  };
  const follow = (r) => db.tasks.filter((x) => x.parent_id === r.id && x.project_id !== r.project_id).forEach((x) => { x.project_id = r.project_id; follow(x); });
  // Mirror of tasks_daily_guard / daily_ticks_guard (migration 20261101000001).
  const dayStr = (d) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d).map((x) => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}`; }; // the user's day, as the database stamps it
  const dailyGuard = (r, was) => { if (r.daily) { r.repeat_rule = null; r.due_at = null; r.planned_at = null; r.defer_at = null; if (!r.daily.since) r.daily = { ...r.daily, since: (was && was.since) || dayStr(new Date()) }; } };
  if (table === 'daily_ticks' && (m === 'POST' || m === 'PATCH')) for (const b of (m === 'POST' ? [].concat(body) : rows.filter(match).map((r) => ({ ...r, ...body, was: r.state })))) {
    const t = db.tasks.find((x) => x.id === b.task_id && x.user_id === b.user_id);
    if (!t) return res({ message: 'That action isn’t yours.' }, 409);
    if ((b.state || 'done') === 'done' && b.was !== 'done') {
      if (!t.daily) return res({ message: 'That action isn’t a daily one.' }, 400);
      if (t.completed_at || t.dropped_at) return res({ message: 'That action is closed.' }, 400);
      if (b.day > dayStr(new Date(Date.now() + 86400000))) return res({ message: 'That day hasn’t come yet.' }, 400);
      if (m === 'POST' && rows.some((x) => x.task_id === b.task_id && x.day === b.day)) return res({ message: 'duplicate key value violates unique constraint' }, 409);
    }
  }
  if (m === 'PATCH' && table === 'tasks' && body && 'daily' in body) rows.filter(match).forEach((r) => { r.__was = r.daily; });
  if (m === 'POST' && table === 'tasks') for (const b of (Array.isArray(body) ? body : [body])) { const e = guard({}, b); if (e) return res({ message: e }, 400); }
  if (m === 'PATCH' && table === 'tasks') for (const r of rows.filter(match)) { const b = { ...body }; const e = guard(r, b); if (e) return res({ message: e }, 400); Object.assign(r, b); follow(r); }
  // Mirror of the shelf's guards and of shelf_items_log, the history the database writes (migration 20261122000001).
  const shelfLine = (it, o) => db.shelf_log.push({ id: id(), user_id: it.user_id, item_id: it.id, kind: 'worked', from_shape: null, to_shape: null, note: '', at: new Date().toISOString(), archived_at: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...o });
  const shelfTwice = (n, self) => n.project_id && !n.archived_at && db.shelf_items.some((x) => x.id !== self && !x.archived_at && x.user_id === n.user_id && x.project_id === n.project_id);
  if (table === 'shelf_items' && m === 'POST') for (const b of [].concat(body)) { if (shelfTwice(b)) return res({ message: 'That project is already on the shelf.' }, 409); if (!b.project_id && !String(b.name || '').trim()) return res({ message: 'Something on the shelf needs a name or a project.' }, 400); }
  if (table === 'shelf_items' && m === 'PATCH') for (const r of rows.filter(match)) { if (shelfTwice({ ...r, ...body }, r.id)) return res({ message: 'That project is already on the shelf.' }, 409); r.__was = { shape: r.shape, archived_at: r.archived_at }; }
  if (table === 'shelf_log' && m === 'POST') for (const b of [].concat(body)) { if ((b.kind || 'worked') !== 'worked') return res({ message: 'The shelf writes that line itself.' }, 400); }
  if (table === 'shelf_log' && (m === 'POST' || m === 'PATCH') && [].concat(body).some((b) => b.at && new Date(b.at).getTime() > Date.now() + 60000)) return res({ message: 'A line of the shelf’s history can’t be dated in the future.' }, 400);
  if (table === 'shelf_log' && m === 'PATCH' && ('kind' in body || 'item_id' in body)) return res({ message: 'A line of the shelf’s history stays where it is.' }, 400);
  if (m === 'POST' && Array.isArray(body) && body.some((b) => Object.keys(b).sort().join() !== Object.keys(body[0]).sort().join())) return res({ code: 'PGRST102', message: 'All object keys must match' }, 400); // as PostgREST does
  if (m === 'POST') { const add = (Array.isArray(body) ? body : [body]).map(b => ({ id: id(), in_inbox: true, flagged: false, notes: '', created_at: new Date().toISOString(), updated_at: new Date().toISOString(), parent_id: null, project_id: null, completed_at: null, dropped_at: null, due_at: null, defer_at: null, status: 'active', place_id: null, location_trigger: null, location_radius_m: null, ...(table === 'places' ? { radius_m: 402, archived_at: null, address: '', notes: '' } : {}), ...(table === 'checklists' ? { complete_action: true, archived_at: null } : {}), ...(table === 'review_items' ? { status: 'pending', note: '', changed: {}, priority: false } : {}), ...(table === 'checklist_runs' ? { started_at: new Date().toISOString(), finished_at: null } : {}), ...(table === 'daily_ticks' ? { state: 'done' } : {}), ...(table === 'tree_links' ? { state: 'accepted', proposed_by: 'user', archived_at: null } : {}), ...(table === 'goals' ? { kind: 'goal', status: 'active' } : {}), ...(table === 'shelf_items' ? { shape: 'book', name: '', best: '', cost: '', sort: 0, archived_at: null } : {}), ...(table === 'shelf_log' ? { kind: 'worked', from_shape: null, to_shape: null, note: '', at: new Date().toISOString(), archived_at: null } : {}), ...(table === 'shelf_files' ? { device: '', sort: 0, archived_at: null } : {}), ...(table === 'projects' ? { build_cost: '' } : {}), ...b })); if (table === 'tasks') add.forEach((r) => dailyGuard(r)); rows.push(...add); if (table === 'shelf_items') add.forEach((r) => shelfLine(r, { kind: 'shelved', to_shape: r.shape })); return init.headers.Prefer ? res(add, 201) : res(null, 201); }
  if (m === 'PATCH') { const hit = rows.filter((r) => match(r) && orMatch(r)); hit.forEach(r => Object.assign(r, body, 'updated_at' in r ? { updated_at: new Date().toISOString() } : {})); if (table === 'user_settings') hit.forEach((r) => ['purpose', 'vision'].forEach((k) => { if (body[`${k}_read_at`]) r[k] = String(r[k] || '').replace(/^([ \t]*(?:[-*][ \t]+)?)\[[xX]\]/gm, '$1[ ]'); })); // mirror of user_settings_read_clears
  if (table === 'shelf_items') hit.forEach((r) => { const w = r.__was || {}; delete r.__was; if (w.shape !== r.shape) shelfLine(r, { kind: 'moved', from_shape: w.shape, to_shape: r.shape }); if (r.archived_at && !w.archived_at) shelfLine(r, { kind: 'put_away', from_shape: r.shape }); if (!r.archived_at && w.archived_at) shelfLine(r, { kind: 'brought_back', to_shape: r.shape }); });
  if (table === 'people_groups') hit.forEach((g) => { if (g.archived_at) db.people.forEach((p) => { if (p.group_id === g.id) p.group_id = null; }); }); // people_groups_archive
  if (table === 'day_buckets' && body.six) hit.forEach((k) => db.day_buckets.forEach((x) => { if (x.id !== k.id && x.user_id === k.user_id) x.six = false; })); // day_buckets_one_six
  if (table === 'tasks') hit.forEach((r) => { if (!r.waiting_on) r.follow_up_at = null; dailyGuard(r, r.__was); delete r.__was; }); return init.headers.Prefer ? res(hit) : res(null, 204); }
  if (m === 'DELETE') { db[table] = rows.filter(r => !match(r)); return res(null, 204); }
};
const env = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SECRET_KEY: 'sb_secret_test', TIMEZONE: 'America/Chicago' };
const ctx = { waitUntil() {} };
const call = async (method, params, token = TOKEN) => {
  const r = await worker.fetch(new Request('https://mcp.todotooling.com/mcp', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }), env, ctx);
  return { status: r.status, body: r.status === 202 ? null : await r.json() };
};
const tool = async (name, args) => { const r = await call('tools/call', { name, arguments: args }); const c = r.body.result; if (c.isError) throw new Error(c.content[0].text); return JSON.parse(c.content[0].text); };
// A day n days from now in the user's zone, and an instant read in that zone ('YYYY-MM-DDTHH:MM'): dates in
// the tests are relative, so the suite doesn't stop passing as the calendar moves on.
const plusDays = (n) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(Date.now() + n * 86400000)).map((x) => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}`; };
const dayAfter = (ymd, n = 1) => { const [y, m, d] = ymd.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); }; // a calendar day n days on (or back), no clock involved
const chicago = (iso) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(iso)).map((x) => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`; };
const localToday = () => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map((x) => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}`; };
const assert = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('ok -', m); };

assert((await call('initialize', { protocolVersion: '2025-06-18' }, 'tt_wrongwrongwrongwrongwrong')).status === 401, 'bad token -> 401');
const init = await call('initialize', { protocolVersion: '2025-06-18' });
assert(init.body.result.protocolVersion === '2025-06-18' && init.body.result.capabilities.tools, 'initialize');
assert((await worker.fetch(new Request('https://mcp.todotooling.com/mcp', { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` }, body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) }), env, ctx)).status === 202, 'notification -> 202');
const list = await call('tools/list');
const TOOL_NAMES = list.body.result.tools.map((x) => x.name);
assert(list.body.result.tools.length === 89 && list.body.result.tools.every(t => t.inputSchema && !t.run), 'tools/list: 89 tools, no internals leaked');
{
  const plan = { name: 'A cart', stages: ['Explore', 'Open'], items: [
    { key: 'ask', title: 'Ask "<neighbors>"', stage: 'Explore' },
    { key: 'open', kind: 'destination', title: 'First day', stage: 'Open', requires: ['ask'] },
  ] };
  const change_id = '0abda000-1234-4baa-9b54-111111111111';
  const preview_id = change_id + '.' + 'a'.repeat(64);
  const orig = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('/rpc/mcp_tree_')) {
      calls++;
      const body = JSON.parse(init.body);
      if (body.p_owner !== UID) throw new Error('bad owner');
      if (String(url).endsWith('mcp_tree_undo')) return Response.json({undone:body.p_change===change_id});
      if (body.p_preview) return Response.json({change_id,tree_id:change_id});
      return Response.json({preview_id,stages:plan.stages.map(name=>({name})),items:body.p_plan.items,links:[{from:'ask',to:'open'}]});
    }
    if (String(url).includes('/tree_changes?')) {
      if (!String(url).includes('user_id=eq.'+UID)) throw new Error('unscoped changes');
      return Response.json([{id:change_id,result:{tree:plan.name,tree_id:change_id}}]);
    }
    return orig(url,init);
  };
  try {
    const draft = await tool('preview_tree',{plan});
    assert(!draft.saved && draft.mermaid.includes('n0 --> n1') && !draft.mermaid.includes('<neighbors>'), 'tree preview has a safe visual from prerequisite to dependent');
    for (const [name,args] of [['preview_tree',{plan,user_id:'not-me'}],['preview_tree',{plan:{...plan,items:[plan.items[0],plan.items[0]]}}],
      ['preview_tree',{plan:{...plan,items:[plan.items[1]]}}],['apply_tree',{plan,preview_id}],['apply_tree',{plan,preview_id:'other',approved:true}],
      ['undo_tree_changes',{change_id}],['undo_tree_changes',{approved:true}]]){
      const r=await call('tools/call',{name,arguments:args});
      assert(r.body.result.isError && calls===1, name+' refuses invalid or unapproved input before writing');
    }
    const made=await tool('apply_tree',{plan,preview_id,approved:true});
    assert(made.url.endsWith('/'+change_id)&&made.change_id===change_id,'apply returns the tree URL and undo ID');
    assert((await tool('undo_tree_changes',{})).recent[0].tree===plan.name,'recent changes are scoped and read-only');
    assert((await tool('undo_tree_changes',{change_id,approved:true})).undone && calls===3,'one RPC per preview, apply and undo');
  } finally { globalThis.fetch=orig; }
}
const cap = await tool('capture', { title: 'Call GVEC about utilities' });
assert(cap.in_inbox && cap.title === 'Call GVEC about utilities', 'capture lands in inbox');
assert((await tool('list_inbox', {})).count === 1, 'list_inbox shows it');
await tool('create_project', { name: 'Click Plumbing', folder: 'PRIORITIES' });
const up = await tool('update_task', { id: cap.id, project: 'click plumbing', tags: ['Phone', 'Waiting : Hiro'], due: '2026-09-25', flagged: true });
assert(!up.in_inbox && up.project === 'Click Plumbing' && up.tags.includes('Waiting : Hiro') && up.due === '2026-09-25' && up.flagged, 'update_task clarifies out of inbox');
assert(db.task_tags.every(l => l.user_id === UID), 'task_tags scoped to user');
const byTag = await tool('list_tasks', { tag: 'Waiting' });
assert(byTag.count === 1, 'parent tag filter includes children');
const tags = await tool('list_tags', {});
assert(tags.find(t => t.label === 'Waiting : Hiro').open_tasks === 1, 'list_tags counts');
const projs = await tool('list_projects', {});
assert(projs[0].folder === 'PRIORITIES' && projs[0].open_actions === 1, 'list_projects with folder + counts');
const oneShot = await tool('capture', { title: 'Schedule backflow test', project: 'click plumbing', tags: ['Phone', 'Waiting : Hiro'], due: plusDays(4), planned: plusDays(1), flagged: true });
assert(oneShot.planned === plusDays(1) && chicago(db.tasks.find((x) => x.id === oneShot.id).planned_at) === `${plusDays(1)}T09:00`, 'capture: planned date at 9am local');
assert(!oneShot.in_inbox && oneShot.project === 'Click Plumbing' && oneShot.tags.length === 2 && oneShot.due === plusDays(4) && oneShot.flagged, 'capture sets project, tags, due, flag in one call');
assert((await tool('list_tasks', { search: 'backflow hiro' })).count === 1, 'search: words across title + tag must all match');
assert((await tool('list_tasks', { search: 'plumbing' })).items.some((x) => x.title === 'Schedule backflow test'), 'search: matches project name');
assert((await tool('list_tasks', { search: 'backflow nope' })).count === 0, 'search: every word must match');
await tool('create_project', { name: 'Seq', kind: 'sequential', complete_with_last: true });
const s1 = await tool('capture', { title: 'Seq first', project: 'Seq' });
const s2 = await tool('capture', { title: 'Seq second', project: 'Seq' });
assert(db.tasks.find((x) => x.id === s2.id).sort > db.tasks.find((x) => x.id === s1.id).sort, 'capture into project appends at the end');
await tool('update_task', { id: s2.id, move: 'top' });
const afterMove = await tool('list_tasks', { project: 'Seq', available_only: true });
assert(afterMove.items[0].id === s2.id, 'update_task move: top changes the sequential head');
await tool('update_task', { id: s2.id, move: 'bottom' });
const ct = await tool('create_tag', { label: 'Waiting : Mark' });
assert(ct.label === 'Waiting : Mark' && (await tool('create_tag', { label: 'waiting : mark' })).id === ct.id, 'create_tag nests and is idempotent');
const nextActs = await tool('list_tasks', { project: 'Seq', available_only: true });
assert(nextActs.count === 1 && nextActs.items[0].id === s1.id, 'available_only: sequential shows only the head');
const seqRow = (await tool('list_projects', {})).find((x) => x.name === 'Seq');
assert(seqRow.kind === 'sequential' && seqRow.complete_with_last && seqRow.next_action.id === s1.id, 'list_projects: kind, auto-complete, next action');
const est = await tool('update_task', { id: s1.id, estimate_minutes: 10 });
assert(est.estimate_minutes === 10, 'update_task: estimate');
assert((await tool('list_tasks', { project: 'Seq', max_minutes: 15 })).items.every((x) => x.estimate_minutes <= 15), 'list_tasks: max_minutes');
const pTagged = await tool('update_project', { project: 'Seq', flagged: true, tags: ['Errands'] });
assert(pTagged.flagged && pTagged.tags.join() === 'Errands', 'update_project: flag + tags');
const viaTag = await tool('list_tasks', { tag: 'Errands' });
assert(viaTag.count === 2 && viaTag.items[0].project_tags.includes('Errands'), 'tag filter includes actions inherited from project tags');
const fc = await tool('forecast', { days: 30 });
assert(fc.days[plusDays(1)] && fc.days[plusDays(1)].planned.some((x) => x.title === 'Schedule backflow test') && fc.days[plusDays(4)].due.some((x) => x.title === 'Schedule backflow test'), 'forecast: planned and due land on their days');
db.projects.forEach((x) => { if (!x.next_review_at) x.next_review_at = '2020-01-01T00:00:00Z'; });
const lr = await tool('list_review', {});
const seqReview = lr.projects.find((x) => x.name === 'Seq');
assert(lr.due_count >= 1 && seqReview && Array.isArray(seqReview.hints) && seqReview.next_action, 'list_review: due projects with next action + hints');
const mr = await tool('mark_reviewed', { project: 'Seq' });
assert(mr.last_reviewed === localToday(), 'mark_reviewed stamps today');
const ri = await tool('update_project', { project: 'Seq', review_every_days: 30 });
assert(db.projects.find((x) => x.name === 'Seq').review_every_days === 30, 'update_project: review interval');
const fl = await tool('list_flagged', {});
assert(fl.count >= 2 && fl.by_project.Seq && fl.by_project.Seq.length === 2, 'list_flagged includes actions of flagged projects');
const kindChange = await tool('update_project', { project: 'Seq', kind: 'parallel', complete_with_last: false });
assert(kindChange.kind === 'parallel' && kindChange.complete_with_last === false, 'update_project: kind + complete_with_last');
assert((await tool('list_tasks', { project: 'Seq', available_only: true })).count === 2, 'parallel: all available');
const moved = await tool('update_project', { project: 'Click Plumbing', folder: 'Businesses', status: 'on_hold' });
assert(moved.folder === 'Businesses' && moved.status === 'on_hold' && db.folders.length === 2, 'update_project moves to new folder + status');
const unfiled = await tool('update_project', { project: 'click plumbing', folder: null, name: 'Click Plumbing Co' });
assert(unfiled.folder === null && unfiled.name === 'Click Plumbing Co', 'update_project removes folder + renames');
const nf = await tool('create_folder', { name: 'Personal' });
const again = await tool('create_folder', { name: 'personal' });
assert(nf.id === again.id, 'create_folder is idempotent by name');
const ren = await tool('update_folder', { folder: 'Personal', name: 'Home' });
assert(ren.name === 'Home' && !ren.archived, 'update_folder renames');
const arch = await tool('update_folder', { folder: 'Home', archived: true });
assert(arch.archived, 'update_folder archives an empty folder');
const lf = await tool('list_folders', {});
assert(!lf.find((f) => f.name === 'Home') && (await tool('list_folders', { include_archived: true })).find((f) => f.name === 'Home').archived, 'list_folders hides archived unless asked');
assert(!TOOL_NAMES.some((n) => /delete/.test(n)), 'no delete tools exposed');
const sub = await tool('capture', { title: 'Get meter number' });
const subbed = await tool('update_task', { id: sub.id, project: 'Click Plumbing Co', parent: cap.id, add_tags: ['Phone'] });
assert(subbed.parent_id === cap.id && subbed.project === 'Click Plumbing Co' && !subbed.in_inbox && subbed.tags.join() === 'Phone', 'update_task: subtask + add_tags');
const groupView = await tool('get_task', { id: cap.id });
assert(groupView.steps && groupView.steps[0].id === sub.id && groupView.progress.total === 1, 'get_task lists steps with progress');
const pruned = await tool('update_task', { id: sub.id, remove_tags: ['phone'], project: null });
assert(pruned.tags.length === 0 && !pruned.parent_id && pruned.in_inbox, 'update_task: removing project+tags returns item to Inbox (and detaches parent)');
const dropped = await tool('update_task', { id: sub.id, status: 'dropped' });
assert(dropped.status === 'dropped', 'update_task: drop');
const reopened = await tool('update_task', { id: sub.id, status: 'open' });
assert(reopened.status === 'open', 'update_task: reopen');
const done = await tool('complete_task', { id: cap.id, note: 'Spoke to Jan; bill moves next cycle' });
assert(done.completed_at && done.completion_note === 'Spoke to Jan; bill moves next cycle', 'complete_task records time + note');
const again2 = await tool('complete_task', { id: cap.id, note: 'Updated note' });
assert(again2.completed_at === done.completed_at, 'editing the note keeps the original completion time');
const review = await tool('list_completed', {});
assert(review.count >= 1 && review.by_project['Click Plumbing Co'] === 1 && review.items[0].completion_note === 'Updated note' && Object.values(review.by_day)[0] === 1, 'list_completed: this week, by project and day, with note');
assert((await tool('list_completed', { since: '2020-01-01', until: '2020-01-31' })).count === 0, 'list_completed respects date range');
assert((await tool('list_completed', { project: 'none' })).count === 0, 'list_completed filters by project');
const bad = await call('tools/call', { name: 'get_task', arguments: { id: 'nope' } });
assert(bad.body.result.isError, 'invalid id -> tool error, not crash');
const utcDue = db.tasks[0].due_at;
assert(utcDue === '2026-09-25T22:00:00.000Z', `due 5pm Chicago stored as ${utcDue}`);

// ---------- email capture ----------
assert(isAuthenticated('mx.cloudflare.net; dkim=pass header.d=douglasmining.com header.s=google; spf=pass smtp.mailfrom=owner@example.com; dmarc=pass', 'douglasmining.com'), 'auth: dmarc pass');
assert(isAuthenticated('dkim=pass header.d=douglasmining.com; dmarc=none', 'douglasmining.com'), 'auth: aligned dkim');
assert(isAuthenticated('dkim=fail; spf=pass smtp.mailfrom=bounce@mail.douglasmining.com', 'douglasmining.com'), 'auth: aligned spf subdomain');
assert(!isAuthenticated('dkim=pass header.d=evil.com; spf=pass smtp.mailfrom=x@evil.com; dmarc=fail', 'douglasmining.com'), 'auth: unaligned pass rejected');
assert(!isAuthenticated('', 'douglasmining.com'), 'auth: missing results rejected');
const t1 = emailToTask({ subject: 'Fwd: RE: Plans for Jodi', text: 'Please release all three.\r\n\r\n\r\n\r\nThanks', date: '2026-09-22T12:00:00Z', attachments: [{ filename: 'plans.pdf' }] }, 'owner@example.com');
assert(t1.title === 'Plans for Jodi' && t1.notes.includes('Attachments: plans.pdf') && !t1.notes.includes('\n\n\n'), 'emailToTask cleans subject, notes, attachments');
assert(emailToTask({ subject: '', html: '<p>Call GVEC</p><p>re: utilities</p>' }, 'a@b.c').title === 'Call GVEC', 'emailToTask falls back to first body line (html)');

const raw = (from, subject, body) => [`From: Robert <${from}>`, 'To: inbox@todotooling.com', `Subject: ${subject}`, 'Date: Tue, 22 Sep 2026 17:00:00 -0500', 'Content-Type: text/plain; charset=utf-8', '', body].join('\r\n');
const mail = (from, subject, body, auth) => { const m = { from, raw: raw(from, subject, body), headers: new Headers(auth ? { 'arc-authentication-results': auth } : {}), rejected: null, setReject(r) { this.rejected = r; } }; return m; };
const before = db.tasks.length;
const good = mail('owner@example.com', 'Fwd: Call 1st mortgage', 'Ask where to mail payment', 'i=1; mx.cloudflare.net; dkim=pass header.d=douglasmining.com; dmarc=pass');
await worker.email(good, env);
const made = db.tasks[db.tasks.length - 1];
assert(!good.rejected && db.tasks.length === before + 1 && made.title === 'Call 1st mortgage' && made.source === 'email' && made.user_id === UID && made.in_inbox, 'email from approved sender becomes inbox task');
const stranger = mail('someone@else.com', 'Buy crypto', 'spam', 'dmarc=pass');
await worker.email(stranger, env);
assert(stranger.rejected && db.tasks.length === before + 1, 'unknown sender rejected, no task');
const spoof = mail('owner@example.com', 'Spoofed', 'x', 'dkim=pass header.d=evil.com; dmarc=fail');
await worker.email(spoof, env);
assert(spoof.rejected && db.tasks.length === before + 1, 'spoofed From rejected, no task');

// ---------- Web Push crypto ----------
const { encryptPayload, vapidHeader, unb64url, b64url } = await import('./src/push.js');
const subtle = crypto.subtle;
const ua = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
const uaPub = new Uint8Array(await subtle.exportKey('raw', ua.publicKey));
const authSecret = crypto.getRandomValues(new Uint8Array(16));
const keys = { p256dh: b64url(uaPub), auth: b64url(authSecret) };
const hk = async (salt, ikm, info, len) => new Uint8Array(await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), len * 8));
async function decrypt(body) { // what the browser does (RFC 8291)
  const salt = body.slice(0, 16); const idlen = body[20]; const asPub = body.slice(21, 21 + idlen); const cipher = body.slice(21 + idlen);
  const asKey = await subtle.importKey('raw', asPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: asKey }, ua.privateKey, 256));
  const te = new TextEncoder(); const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; a.forEach((x) => { o.set(x, i); i += x.length; }); return o; };
  const ikm = await hk(authSecret, ecdh, cat(te.encode('WebPush: info\0'), uaPub, asPub), 32);
  const cek = await hk(salt, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hk(salt, ikm, te.encode('Content-Encoding: nonce\0'), 12);
  const plain = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: nonce }, await subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']), cipher));
  assert(plain[plain.length - 1] === 2, 'push: final-record delimiter');
  return new TextDecoder().decode(plain.slice(0, -1));
}
const msg = JSON.stringify({ title: '📍 You’re at Home Depot', body: 'Buy fuel filter' });
const sealed = await encryptPayload(msg, keys);
assert(new DataView(sealed.buffer).getUint32(16) === 4096 && sealed[20] === 65, 'push: aes128gcm header (rs 4096, 65-byte key id)');
assert(await decrypt(sealed) === msg, 'push: payload decrypts to the original (RFC 8291 round trip)');
const vapid = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
env.VAPID_PRIVATE_JWK = JSON.stringify(await subtle.exportKey('jwk', vapid.privateKey));
env.VAPID_PUBLIC_KEY = b64url(await subtle.exportKey('raw', vapid.publicKey));
const vh = await vapidHeader('https://push.example.com/abc', env);
const [, jwt, k] = vh.match(/^vapid t=([^,]+), k=(.+)$/);
const [h, c, sig] = jwt.split('.');
assert(JSON.parse(new TextDecoder().decode(unb64url(c))).aud === 'https://push.example.com' && k === env.VAPID_PUBLIC_KEY, 'vapid: audience is the push origin, key attached');
assert(await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, vapid.publicKey, unb64url(sig), new TextEncoder().encode(`${h}.${c}`)), 'vapid: ES256 signature verifies');

// ---------- /geo (iPhone Shortcuts automation) ----------
const GEO = 'tt_' + 'g'.repeat(32);
db.api_tokens.push({ id: 'tg', user_id: UID, token_hash: createHash('sha256').update(GEO).digest('hex'), scope: 'geo' });
const PL = '22222222-2222-2222-2222-222222222222';
const PL2 = '33333333-3333-3333-3333-333333333333';
db.places.push({ id: PL, user_id: UID, name: 'Home Depot', lat: 29.76, lng: -95.37, radius_m: 402, archived_at: null },
  { id: PL2, user_id: UID, name: 'Old unit', lat: 29.9, lng: -95.5, radius_m: 402, archived_at: '2026-01-01T00:00:00Z' });
const tag = { id: 'gt1', user_id: UID, name: 'Hardware', parent_id: null, place_id: PL, location_trigger: 'nearby', location_radius_m: null };
db.tags.push(tag);
const mk = (o) => { const t = { id: id(), user_id: UID, parent_id: null, project_id: null, completed_at: null, dropped_at: null, defer_at: null, place_id: null, location_trigger: null, location_radius_m: null, ...o }; db.tasks.push(t); return t; };
mk({ title: 'Buy fuel filter', place_id: PL, location_trigger: 'arrive' });
const tagged = mk({ title: 'Screws' });
db.task_tags.push({ task_id: tagged.id, tag_id: 'gt1', user_id: UID });
mk({ title: 'Return drill (on leaving)', place_id: PL, location_trigger: 'leave' });
mk({ title: 'Deferred caulk', place_id: PL, location_trigger: 'arrive', defer_at: '2099-01-01T00:00:00Z' });
mk({ title: 'No alert here', place_id: PL });
db.push_subscriptions.push({ id: 'ps1', user_id: UID, endpoint: 'https://push.example.com/dev1', ...keys }, { id: 'ps2', user_id: UID, endpoint: 'https://push.example.com/gone', ...keys });
const geo = async (qs, init = {}) => { const r = await worker.fetch(new Request(`https://mcp.todotooling.com/geo?${qs}`, init), env, ctx); return { status: r.status, body: await r.json() }; };
let g = await geo(`t=${GEO}&place=${PL}&event=arrive`);
assert(g.status === 200 && g.body.actions.sort().join('|') === 'Buy fuel filter|Screws', `geo arrive: own "arrive" + tag-inherited "nearby"; not leave, deferred or alert-less (${g.body.actions})`);
assert(g.body.devices === 2 && g.body.sent === 1 && pushed.length === 2, 'geo: pushed to every device');
assert(!db.push_subscriptions.some((s) => s.id === 'ps2'), 'geo: expired (410) subscription removed');
const last = pushed[0];
assert(last.init.headers['Content-Encoding'] === 'aes128gcm' && /^vapid t=/.test(last.init.headers.Authorization), 'geo: push request is encrypted and VAPID-signed');
assert(JSON.parse(await decrypt(new Uint8Array(last.init.body))).title === '📍 You’re at Home Depot', 'geo: device can read the notification');
g = await geo(`t=${GEO}&place=${PL}&event=leave`);
assert(g.body.actions.join() === 'Return drill (on leaving)', 'geo leave: only leave alerts');
g = await geo('', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t: GEO, event: 'test' }) });
assert(g.status === 200 && g.body.sent === 1, 'geo test (POST body) sends a test notification');
assert((await geo(`t=${GEO}&place=${PL2}&event=arrive`)).status === 404, 'geo: archived place -> 404');
assert((await geo(`t=${GEO}&place=${PL}&event=teleport`)).status === 400, 'geo: bad event -> 400');
assert((await geo(`t=tt_${'x'.repeat(30)}&place=${PL}&event=arrive`)).status === 401, 'geo: unknown key -> 401');
assert((await call('initialize', { protocolVersion: '2025-06-18' }, GEO)).status === 401, 'location key cannot use MCP');
assert((await geo(`t=${TOKEN}&place=${PL}&event=arrive`)).status === 200, 'full token also works at /geo');

// ---------- places via MCP ----------
db.places = db.places.filter((p) => p.id === PL || p.id === PL2); // keep the /geo fixtures
let e = null; try { await tool('create_place', { name: 'Lumber yard', address: 'somewhere' }); } catch (x) { e = x.message; }
assert(/Couldn't find/.test(e || ''), 'create_place by address needs the server key (clear error without it)');
env.GOOGLE_SERVER_KEY = 'server-key';
const hd = await tool('create_place', { name: 'HD Galleria', address: 'Home Depot W Alabama Houston', radius_m: 152 });
assert(hd.name === 'HD Galleria' && hd.lat === 29.7351 && hd.address.includes('Alabama') && hd.radius_m === 152, 'create_place looks up an address, keeps the user\'s name');
const office = await tool('create_place', { name: 'Office', lat: 29.80, lng: -95.37 });
assert(office.radius_m === 402, 'create_place with lat/lng, default ¼ mi radius');
const placed = await tool('update_task', { id: oneShot.id, place: 'hd galleria', location_alert: 'arrive' });
assert(placed.place && placed.place.name === 'HD Galleria' && placed.place.alert === 'arrive' && placed.place.radius_m === 152, 'update_task sets place (by name) and alert');
const looked = await tool('capture', { title: 'Buy PEX crimp rings', place: 'Ferguson plumbing supply Houston', location_alert: 'nearby', location_radius_m: 805 });
assert(looked.place && looked.place.name === 'The Home Depot' && looked.place.radius_m === 805, 'capture with an unknown place looks it up and saves it');
e = null; try { await tool('update_task', { id: looked.id, place: 'nowhere at all' }); } catch (x) { e = x.message; }
assert(/No saved place/.test(e || ''), 'unfindable place -> clear error');
e = null; try { await tool('update_task', { id: looked.id, location_alert: 'teleport' }); } catch (x) { e = x.message; }
assert(/location_alert/.test(e || ''), 'bad alert value rejected');
const tg = await tool('update_tag', { tag: 'Phone', place: 'Office', location_alert: 'nearby' });
assert(tg.place.name === 'Office' && tg.place.alert === 'nearby', 'update_tag gives a tag a place');
const inherited = await tool('get_task', { id: cap.id }); // tagged Phone
assert(inherited.place && inherited.place.name === 'Office' && /tag Phone/.test(inherited.place.inherited_from), 'tasks show a place inherited from a tag');
const proj = await tool('update_project', { project: oneShot.project_id, place: 'Office' });
assert(proj.place && proj.place.name === 'Office', 'update_project sets a place');
const near = await tool('list_nearby', { lat: 29.7352, lng: -95.4711, available_only: false });
const hdg = near.places.find((g) => g.place === 'HD Galleria');
assert(hdg && hdg.distance_m < 30 && hdg.inside_radius && hdg.actions.some((t) => t.title === 'Schedule backflow test'), 'list_nearby: place inside radius, with its actions');
const availOnly = await tool('list_nearby', { lat: 29.7352, lng: -95.4711 });
assert(!availOnly.places.some((g) => g.actions.some((t) => t.title === 'Schedule backflow test')), 'list_nearby hides actions not available now (queued in a sequential project)');
assert(near.places.every((g, i, arr) => !i || arr[i - 1].distance_m <= g.distance_m), 'list_nearby sorted by distance');
const far = await tool('list_nearby', { lat: 40.71, lng: -74.0 });
assert(far.count === 0, 'list_nearby: nothing within 25 mi of New York');
const pl = await tool('list_places', { lat: 29.80, lng: -95.37 });
assert(pl[0].name === 'Office' && pl[0].distance_m === 0 && pl.find((x) => x.name === 'HD Galleria').open_actions === 1 && !pl.some((x) => x.name === 'Old unit'), 'list_places: distances, counts, archived hidden');
const archivedPlace = await tool('update_place', { place: 'HD Galleria', archived: true, radius_m: 300 });
assert(archivedPlace.archived && archivedPlace.radius_m === 300, 'update_place archives (never deletes) and edits radius');
const fallback = (await tool('get_task', { id: oneShot.id })).place;
assert(fallback && fallback.name === 'Office' && fallback.inherited_from === 'tag Phone', 'archived own place stops applying; falls back to an inherited place (tag before project)');
const cleared = await tool('update_task', { id: looked.id, place: null });
assert(!cleared.place && db.tasks.find((t) => t.id === looked.id).location_trigger === null, 'place: null clears place and alert');

// ---------- inspector parity 1 via MCP ----------
const inWeek = (n) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(Date.now() + n * 86400000)).map((x) => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}`; };
const today0 = localToday();
const np = await tool('create_project', { name: 'Kitchen remodel', due: today0, planned: inWeek(-1), estimate_minutes: 600, review_every: 2, review_unit: 'week' });
assert(np.due === today0 && np.planned === inWeek(-1) && np.estimate_minutes === 600 && np.review.every === 2 && np.review.unit === 'week', 'create_project with due, planned, duration, review cadence');
assert(np.created_at && np.changed_at !== undefined, 'projects report created_at / changed_at');
const fcP = await tool('forecast', { days: 3 });
assert(fcP.days[today0].projects.some((p) => p.name === 'Kitchen remodel'), 'forecast lists a project due today');
const tdP = await tool('today', {});
assert(tdP.projects_due.some((p) => p.name === 'Kitchen remodel' && !p.overdue), 'today lists projects due today');
const up2 = await tool('update_project', { project: 'Kitchen remodel', next_review: '2027-01-15', review_unit: 'month', review_every: 1 });
assert(up2.review.next_review === '2027-01-15' && up2.review.unit === 'month', 'update_project sets next review date and unit');
let bad2 = null; try { await tool('update_project', { project: 'Kitchen remodel', review_unit: 'fortnight' }); } catch (x) { bad2 = x.message; }
assert(/review_unit/.test(bad2 || ''), 'bad review_unit rejected');
const kitchenTask = await tool('capture', { title: 'Pick cabinets', project: 'Kitchen remodel' });
assert((await tool('list_tasks', { project: 'Kitchen remodel', available_only: true })).count === 1, 'action available in an undeferred project');
await tool('update_project', { project: 'Kitchen remodel', defer: inWeek(7) });
assert((await tool('list_tasks', { project: 'Kitchen remodel', available_only: true })).count === 0, 'deferring the project hides its actions');
const closedP = await tool('update_project', { project: 'Kitchen remodel', status: 'completed', completed_at: '2026-09-01' });
assert(closedP.status === 'completed' && closedP.completed_at.startsWith('2026-09-01'), 'backdated project completion');
const backT = await tool('update_task', { id: kitchenTask.id, completed_at: '2026-08-30' });
assert(backT.status === 'completed' && backT.completed_at.startsWith('2026-08-30'), 'update_task completed_at backdates (implies completed)');
const droppedT = await tool('update_task', { id: kitchenTask.id, dropped_at: '2026-08-31T15:00:00Z' });
assert(droppedT.status === 'dropped' && droppedT.dropped_at === '2026-08-31T15:00:00.000Z' && !droppedT.completed_at, 'update_task dropped_at backdates a drop');
assert(backT.changed_at !== undefined && backT.created_at, 'tasks report created_at / changed_at');

// ---------- repeat via MCP ----------
const rep = await tool('capture', { title: 'Water the lawn', repeat: { every: 2, unit: 'week', weekdays: [4, 1, 1] }, due: inWeek(1) });
assert(rep.repeat && rep.repeat.every === 2 && rep.repeat.weekdays.join() === '1,4' && rep.repeat.from === 'assigned' && rep.repeat.tz === 'America/Chicago', 'capture with a repeat rule (weekdays cleaned, tz set)');
assert(rep.repeat.summary === 'Every 2 weeks on Mon, Thu', `repeat summary: ${rep.repeat.summary}`);
let repErr = null; try { await tool('update_task', { id: rep.id, repeat: { every: 1, unit: 'fortnight' } }); } catch (x) { repErr = x.message; }
assert(/repeat.unit/.test(repErr || ''), 'bad repeat unit rejected');
const repC = await tool('update_task', { id: rep.id, repeat: { every: 3, unit: 'month', from: 'completion', end_count: 4 } });
assert(repC.repeat.summary === 'Every 3 months, after completion (1 of 4)', `edit repeat: ${repC.repeat.summary}`);
await tool('update_task', { id: rep.id, skip_occurrence: true });
const skipCall = globalThis.rpcCalls.find((c) => c.fn === 'repeat_skip');
assert(skipCall && skipCall.body.task_id === rep.id && skipCall.body.owner === UID, 'skip_occurrence calls repeat_skip scoped to the owner');
let skipErr = null; try { await tool('update_task', { id: kitchenTask.id, skip_occurrence: true }); } catch (x) { skipErr = x.message; }
assert(/repeating/.test(skipErr || ''), 'skip on a non-repeating action is refused');
assert(!(await tool('update_task', { id: rep.id, repeat: null })).repeat, 'repeat: null stops repeating');
const repP = await tool('create_project', { name: 'Monthly close', repeat: { every: 1, unit: 'month' }, due: inWeek(5) });
assert(repP.repeat && repP.repeat.summary === 'Every month', 'projects take a repeat rule');

// ---------- custom notifications via MCP + cron ----------
const rem = await tool('update_task', { id: oneShot.id, notifications: [{ kind: 'before_due', minutes: 60 }, { kind: 'at', at: '2026-10-01T15:00:00Z' }] });
assert(rem.notifications && rem.notifications.length === 2 && rem.notifications.some((n) => n.kind === 'before_due' && n.minutes === 60), 'update_task sets notifications and shows them');
assert(db.notifications.every((n) => n.user_id === UID && n.task_id === oneShot.id), 'notifications scoped to user and task');
let remErr = null; try { await tool('update_task', { id: oneShot.id, notifications: [{ kind: 'at' }] }); } catch (x) { remErr = x.message; }
assert(/needs at/.test(remErr || ''), '"at" notification without a time is refused');
db.notifications.find((n) => n.kind === 'before_due' && n.task_id === oneShot.id).sent_at = 'sent-marker';
await tool('update_task', { id: oneShot.id, notifications: [{ kind: 'before_due', minutes: 60 }] });
assert(db.notifications.filter((n) => n.task_id === oneShot.id).length === 1 && db.notifications.find((n) => n.task_id === oneShot.id).sent_at === 'sent-marker', 'unchanged reminder kept (not re-sent), removed one dropped');
assert((await tool('update_task', { id: oneShot.id, notifications: [] })).notifications === undefined, 'notifications: [] removes them');
const projRem = await tool('update_project', { project: oneShot.project_id, notifications: [{ kind: 'before_due', minutes: 1440 }] });
assert(projRem.notifications.length === 1 && projRem.notifications[0].minutes === 1440, 'projects take notifications');
const capRem = await tool('capture', { title: 'Call the inspector', due: inWeek(2), notifications: [{ kind: 'before_due', minutes: 30 }] });
assert(capRem.notifications && capRem.notifications.length === 1, 'capture with notifications');

const { sendDueReminders, reminderMessage } = await import('./src/reminders.js');
const nowR = new Date();
const openT = mk({ title: 'Pick up permit', due_at: new Date(nowR.getTime() + 3600e3).toISOString() });
const doneT = mk({ title: 'Already done', completed_at: nowR.toISOString() });
db.push_subscriptions.push({ id: 'ps9', user_id: UID, endpoint: 'https://push.example.com/dev9', ...keys });
db.notifications.push(
  { id: 'n1', user_id: UID, task_id: openT.id, project_id: null, kind: 'before_due', offset_minutes: 60, fire_at: new Date(nowR - 30e3).toISOString(), sent_at: null },
  { id: 'n2', user_id: UID, task_id: doneT.id, project_id: null, kind: 'at', offset_minutes: 0, fire_at: new Date(nowR - 60e3).toISOString(), sent_at: null },
  { id: 'n3', user_id: UID, task_id: openT.id, project_id: null, kind: 'at', offset_minutes: 0, fire_at: new Date(nowR.getTime() + 3600e3).toISOString(), sent_at: null },
  { id: 'n4', user_id: UID, task_id: openT.id, project_id: null, kind: 'at', offset_minutes: 0, fire_at: new Date(nowR - 10 * 3600e3).toISOString(), sent_at: null },
);
const pushedBefore = pushed.length;
const restFn = async (path, opts = {}) => { const r = await fetch(`https://x.supabase.co/rest/v1/${path}`, { method: opts.method || 'GET', headers: {}, body: opts.body ? JSON.stringify(opts.body) : undefined }); const t = await r.text(); return t ? JSON.parse(t) : []; };
const out = await sendDueReminders(env, restFn, nowR);
const newPushes = pushed.slice(pushedBefore);
assert(out.due === 2, `cron picks up due, unsent reminders from the last 6h (got ${out.due})`);
assert(newPushes.length >= 1 && newPushes.every((x) => x.url.startsWith('https://push.example.com')), 'cron pushes the live one');
const msgBody = JSON.parse(await decrypt(new Uint8Array(newPushes[newPushes.length - 1].init.body)));
assert(msgBody.title === '⏰ Pick up permit' && /^Due at /.test(msgBody.body) && msgBody.url === `#task/${openT.id}`, `reminder text: ${msgBody.title} / ${msgBody.body}`);
assert(db.notifications.find((n) => n.id === 'n1').sent_at && db.notifications.find((n) => n.id === 'n2').sent_at, 'due reminders marked sent (completed item: no push)');
assert(!db.notifications.find((n) => n.id === 'n3').sent_at && !db.notifications.find((n) => n.id === 'n4').sent_at, 'future and stale reminders untouched');
assert((await sendDueReminders(env, restFn, nowR)).due === 0, 'nothing is sent twice');
assert(reminderMessage({ id: 'x', project_id: 'p', kind: 'at_defer' }, { id: 'p', name: 'Taxes' }, 'America/Chicago').body === 'Project · Available now', 'project reminder text');

// ---------- attachments via MCP ----------
const att1 = await tool('add_attachment', { task: oneShot.id, name: 'call notes.txt', text: 'Spoke to Jodi; plans ready Friday.' });
assert(att1.name === 'call notes.txt' && att1.size === 34 && att1.mime.startsWith('text/plain') && att1.url.includes('/storage/v1/object/sign/attachments/' + UID), 'add_attachment (text) uploads into the user folder and returns a signed link');
const storedKey = Object.keys(globalThis.stored).find((k) => k.endsWith('call notes.txt'));
assert(storedKey && storedKey.startsWith(UID + '/'), 'file stored under the owner folder');
const att2 = await tool('add_attachment', { project: oneShot.project_id, name: 'plans.pdf', url: 'https://files.example/plans.pdf' });
assert(att2.mime === 'application/pdf' && att2.size === 13, 'add_attachment (url) downloads and attaches to a project');
const att3 = await tool('add_attachment', { task: oneShot.id, name: 'tiny.png', base64: 'iVBORw0KGgo=' });
assert(att3.size === 8 && att3.mime === 'application/octet-stream', 'add_attachment (base64)');
let attErr = null; try { await tool('add_attachment', { task: oneShot.id, name: 'x', url: 'file:///etc/passwd' }); } catch (x) { attErr = x.message; }
assert(/http/.test(attErr || ''), 'only http(s) URLs are fetched');
const withFiles = await tool('get_task', { id: oneShot.id });
assert(withFiles.attachments.length === 2 && withFiles.attachments.every((f) => f.url && f.url.includes('token=')), 'get_task lists attachments with download links');
const rm = await tool('remove_attachment', { id: att3.id });
assert(rm.archived && db.attachments.find((x) => x.id === att3.id).archived_at, 'remove_attachment archives');
assert((await tool('get_task', { id: oneShot.id })).attachments.length === 1, 'archived attachment hidden');
await tool('remove_attachment', { id: att3.id, restore: true });
assert((await tool('get_task', { id: oneShot.id })).attachments.length === 2, 'restore brings it back');

// ---------- steps ("eat the elephant") ----------
{
  const big = await tool('capture', { title: 'Build a 2m telescope' });
  const bd = await tool('break_down', { id: big.id, steps: ['Research mirror grinding', ' ', 'Order a mirror blank', 'Grind the mirror'], in_order: true });
  assert(bd.steps.length === 3 && bd.steps.map((x) => x.title).join('|') === 'Research mirror grinding|Order a mirror blank|Grind the mirror' && bd.steps_in_order && bd.progress.total === 3, 'break_down adds steps in order (blank lines skipped)');
  assert(bd.steps.every((x) => !x.in_inbox), 'steps are not Inbox items');
  const grind = bd.steps[2];
  const bd2 = await tool('break_down', { id: grind.id, steps: ['Rough grind', 'Polish'] });
  const tree = await tool('get_task', { id: big.id });
  assert(tree.steps[2].steps.length === 2 && tree.progress.total === 4, 'nested steps; progress counts the smallest steps');
  const rough = bd2.steps[0];
  const partOf = await tool('get_task', { id: rough.id });
  assert(partOf.part_of.map((x) => x.title).join(' < ') === 'Grind the mirror < Build a 2m telescope', 'get_task shows what a step is part of');
  const again = await tool('break_down', { id: big.id, steps: ['Build the tube'] });
  assert(again.steps[3].title === 'Build the tube' && db.tasks.find((x) => x.id === again.steps[3].id).sort > db.tasks.find((x) => x.id === grind.id).sort, 'break_down appends after existing steps');
  // Availability: in order, only the first open step is available (at every level).
  await tool('create_project', { name: 'Telescope shop' });
  await tool('update_task', { id: big.id, project: 'Telescope shop' });
  const bigPid = db.tasks.find((y) => y.id === big.id).project_id;
  assert(bigPid && db.tasks.filter((x) => x.parent_id === grind.id).every((x) => x.project_id === bigPid), 'moving a task takes all its steps along');
  const avail = async () => (await tool('list_tasks', { project: 'Telescope shop', available_only: true })).items.map((x) => x.title);
  let av = await avail();
  assert(av.includes('Research mirror grinding') && !av.includes('Order a mirror blank') && !av.includes('Rough grind') && !av.includes('Build a 2m telescope'), 'available_only: in-order steps wait their turn; a task with steps is not itself available');
  await tool('update_task', { id: big.id, steps_in_order: false });
  av = await avail();
  assert(av.includes('Order a mirror blank') && av.includes('Rough grind') && !av.includes('Grind the mirror'), 'steps_in_order off: all leaf steps available');
  await tool('update_task', { id: grind.id, defer: '2099-01-01' });
  av = await avail();
  assert(!av.includes('Rough grind'), 'a deferred step hides its own steps');
  await tool('update_task', { id: grind.id, defer: null });
  // Move under any open task; loops and depth are refused.
  const loose = await tool('capture', { title: 'Buy grit' });
  const moved = await tool('update_task', { id: loose.id, parent: rough.id });
  assert(moved.parent_id === rough.id && moved.project_id === bigPid && !moved.in_inbox, 'update_task parent: any open task; it joins that project');
  let err = '';
  try { await tool('break_down', { id: loose.id, steps: ['Too deep'] }); } catch (e) { err = e.message; }
  assert(/4 levels/.test(err), 'a 5th level is refused');
  err = '';
  try { await tool('update_task', { id: big.id, parent: rough.id }); } catch (e) { err = e.message; }
  assert(/own steps/.test(err), 'a loop is refused');
  // Convert to project.
  const conv = await tool('convert_to_project', { id: big.id });
  assert(conv.name === 'Build a 2m telescope' && conv.actions.length === 4 && conv.actions.every((x) => !x.parent_id), 'convert_to_project: steps become the project\'s actions');
  assert(db.tasks.find((x) => x.id === big.id).dropped_at && /Became the project/.test(db.tasks.find((x) => x.id === big.id).completion_note), 'the task is dropped with a note, not deleted');
  assert(db.tasks.find((x) => x.id === rough.id).project_id === conv.id, 'deeper steps come along into the project');
}

// ---------- perspectives ----------
{
  const P = await import('../js/perspective-engine.js');
  // Engine unit checks (the same file the app runs).
  const tags = [{ id: 'w', name: 'Waiting', parent_id: null }, { id: 'h', name: 'Hiro', parent_id: 'w' }, { id: 'ph', name: 'Phone', parent_id: null }];
  const now = new Date('2026-09-23T15:00:00Z');
  const T = (o) => ({ id: o.id, title: o.id, sort: 0, created_at: '2026-09-01T00:00:00Z', updated_at: '2026-09-20T00:00:00Z', completed_at: null, dropped_at: null, ...o });
  const data = {
    tasks: [T({ id: 'a', due_at: '2026-09-22T22:00:00Z' }), T({ id: 'b', due_at: '2026-09-23T22:00:00Z', estimate_minutes: 10 }), T({ id: 'c', due_at: '2026-09-27T22:00:00Z' }), T({ id: 'd', flagged: true }), T({ id: 'e', completed_at: '2026-09-22T12:00:00Z' }), T({ id: 'f', project_id: 'pp' })],
    projects: [{ id: 'pp', name: 'Shop', sort: 0 }], folders: [], tags,
    taskTags: [{ task_id: 'a', tag_id: 'h' }, { task_id: 'b', tag_id: 'ph' }], projectTags: [{ project_id: 'pp', tag_id: 'ph' }],
  };
  const ev = (rules, options = { show: 'remaining' }) => P.evaluate({ rules, options }, data, { now, tz: 'America/Chicago' }).tasks.map((t) => t.id).join('');
  assert(ev({ match: 'all', rules: [{ type: 'tag', tags: ['w'] }] }) === 'a', 'engine: a parent tag matches its sub-tags');
  assert(ev({ match: 'all', rules: [{ type: 'tag', tags: ['w'], sub: false }] }) === '', 'engine: sub:false means exactly that tag');
  assert(ev({ match: 'all', rules: [{ type: 'tag', tags: ['ph'] }] }, { show: 'remaining', sort_by: 'title' }) === 'bf', 'engine: project tags count');
  assert(ev({ match: 'any', rules: [{ type: 'overdue' }, { type: 'date', field: 'due', when: 'next', days: 7 }] }, { show: 'remaining', sort_by: 'due' }) === 'abc', 'engine: due soon (overdue or within 7 days), sorted by due');
  assert(ev({ match: 'all', rules: [{ type: 'date', field: 'due', when: 'today' }] }) === 'b', 'engine: today in the user\'s timezone');
  assert(ev({ match: 'none', rules: [{ type: 'flagged' }, { type: 'date', field: 'due', when: 'any' }] }, { show: 'remaining', sort_by: 'title' }) === 'f', 'engine: none-of');
  assert(ev({ match: 'all', rules: [{ type: 'date', field: 'completed', when: 'past', days: 3 }] }, { show: 'all' }) === 'e', 'engine: completed in the last N days');
  assert(ev({ match: 'all', rules: [{ type: 'duration', op: 'max', minutes: 15 }] }) === 'b', 'engine: duration');
  const warn = P.evaluate({ rules: { match: 'all', rules: [{ type: 'mystery' }] }, options: {} }, data, { now, tz: 'America/Chicago' });
  assert(warn.tasks.length === 0 && /doesn’t understand/.test(warn.warnings[0]), 'engine: an unknown rule matches nothing and warns');
  const grouped = P.evaluate({ rules: { match: 'all', rules: [] }, options: { show: 'remaining', group_by: 'due' } }, data, { now, tz: 'America/Chicago' }).groups.map((g) => g.label).join('|');
  assert(grouped === 'Overdue|Today|Next 7 days|No due date', 'engine: group by due date', grouped);
  assert(P.describe({ rules: { match: 'all', rules: [{ type: 'tag', tags: ['h'] }, { match: 'any', rules: [{ type: 'flagged' }, { type: 'duration', op: 'max', minutes: 15 }] }] }, options: { show: 'available' } }, data) === 'Available · tagged Waiting : Hiro · (flagged or 15 min or less)', 'engine: plain-English summary');
  assert(P.validate({ rules: { match: 'all', rules: [{ type: 'date', field: 'due', when: 'soonish' }] } }).length === 1, 'engine: validate catches bad rules');

  // Through MCP.
  const made = await tool('create_perspective', { template: 'calls', badge: true, options: { show: 'remaining' } });
  assert(made.name === 'Calls' && made.summary === 'Remaining · tagged Phone' && made.rules.rules[0].tags.length === 1, 'create_perspective from a template (tag name resolved)');
  let dup = '';
  try { await tool('create_perspective', { template: 'calls' }); } catch (e) { dup = e.message; }
  assert(/already exists/.test(dup), 'perspective names are unique');
  const ran = await tool('run_perspective', { perspective: 'calls' });
  assert(ran.count >= 1 && ran.groups.every((g) => g.items.every((x) => x.tags.includes('Phone') || x.project_tags.includes('Phone'))), 'run_perspective by name returns only matching items, grouped');
  const preview = await tool('run_perspective', { rules: { match: 'all', rules: [{ type: 'tag', tags: ['Waiting'] }] }, options: { show: 'remaining', group_by: 'tag' } });
  assert(preview.name === 'Preview' && preview.count >= 1 && preview.groups.some((g) => g.label === 'Waiting : Hiro'), 'run_perspective previews unsaved rules (names ok)');
  let bad = '';
  try { await tool('run_perspective', { rules: { match: 'all', rules: [{ type: 'tag', tags: ['Nope'] }] } }); } catch (e) { bad = e.message; }
  assert(/No tag called/.test(bad), 'unknown tag names are reported');
  bad = '';
  try { await tool('create_perspective', { name: 'Broken', rules: { match: 'all', rules: [{ type: 'duration', minutes: -1 }] } }); } catch (e) { bad = e.message; }
  assert(/minutes/.test(bad), 'invalid rules are refused with a clear message');
  const quick = await tool('create_perspective', { name: 'Quick calls', icon: '⚡', rules: { match: 'all', rules: [{ type: 'tag', tags: ['Phone'] }, { type: 'duration', op: 'max', minutes: 15 }] } });
  const lp = await tool('list_perspectives', {});
  assert(lp.map((x) => x.name).join() === 'Calls,Quick calls' && lp.every((x) => typeof x.open_count === 'number'), 'list_perspectives in order with counts');
  const upd = await tool('update_perspective', { perspective: quick.id, name: 'Short calls', options: { group_by: 'none' }, move: 'top' });
  assert(upd.name === 'Short calls' && upd.options.group_by === 'none' && upd.options.show === 'available' && upd.options.sort_by === 'project', 'update_perspective renames and merges options');
  assert((await tool('list_perspectives', {}))[0].name === 'Short calls', 'update_perspective move');
  await tool('update_perspective', { perspective: 'Short calls', archived: true });
  assert((await tool('list_perspectives', {})).length === 1 && (await tool('list_perspectives', { include_archived: true })).length === 2, 'archive hides it (never deleted)');
}

// ---------- on-hold tags ----------
{
  const home0 = await tool('create_project', { name: 'Home' });
  const a = await tool('capture', { title: 'Fix gate latch', project: 'Home' });
  const b = await tool('capture', { title: 'Learn Spanish', project: 'Home', tags: ['Someday'] });
  const c = await tool('capture', { title: 'Build a boat', project: 'Home', tags: ['Someday : Big'] });
  const avail = async () => (await tool('list_tasks', { project: 'Home', available_only: true })).items.map((x) => x.title).sort().join('|');
  assert(await avail() === 'Build a boat|Fix gate latch|Learn Spanish', 'before: everything available');
  const held = await tool('update_tag', { tag: 'Someday', status: 'on_hold' });
  assert(held.status === 'on_hold', 'update_tag puts a tag on hold');
  assert(await avail() === 'Fix gate latch', 'on-hold tag (and its sub-tags) park their actions');
  assert((await tool('get_task', { id: b.id })).on_hold === 'Not available: tag “Someday” is on hold', 'get_task says why it isn’t available');
  assert(!(await tool('get_task', { id: a.id })).on_hold, 'others unaffected');
  const tagsNow = await tool('list_tags', {});
  assert(tagsNow.find((t) => t.label === 'Someday').status === 'on_hold' && tagsNow.find((t) => t.label === 'Someday : Big').status === 'on_hold', 'list_tags shows status (sub-tags inherit)');
  const home = (await tool('list_projects', {})).find((x) => x.name === 'Home');
  assert(home.next_action.title === 'Fix gate latch', 'next action skips parked items');
  const pv = await tool('run_perspective', { rules: { match: 'all', rules: [{ type: 'on_hold' }] }, options: { show: 'remaining', group_by: 'none' } });
  assert(pv.count === 2, 'perspective rule on_hold');
  // today: parked items are counted, not listed; rows are short; limit and full
  await tool('update_task', { id: a.id, flagged: true, notes: 'n'.repeat(300) });
  await tool('update_task', { id: b.id, flagged: true });
  await tool('update_task', { id: c.id, flagged: true, due: localToday() });
  const td = await tool('today', {});
  const shown = JSON.stringify([td.overdue, td.due_today, td.planned, td.flagged]);
  assert(td.flagged.some((x) => x.id === a.id) && !shown.includes(b.id) && !shown.includes(c.id) && td.parked.count === 2 && td.parked.tags.Someday === 1 && td.parked.tags['Someday : Big'] === 1, 'today hides parked items from every section and counts them by tag');
  const row = td.flagged.find((x) => x.id === a.id);
  assert(!Object.values(row).some((v) => v === null || v === false) && !('created_at' in row) && !('project_id' in row) && row.project === 'Home' && row.flagged === true && row.notes.length === 160 && row.notes.endsWith('…'), 'today rows are short: no nulls, no timestamps, a clipped note');
  const fullRow = (await tool('today', { full: true })).flagged.find((x) => x.id === a.id);
  assert(fullRow.created_at && fullRow.notes.length === 300 && fullRow.project_id === home0.id, 'today full: every field, as list_tasks returns them');
  const allFlagged = (await tool('today', { limit: 500 })).flagged.length;
  const td1 = await tool('today', { limit: 1 });
  assert(td1.flagged.length === 1 && td1.more.flagged === allFlagged - 1 && /Raise limit/.test(td1.more.note), 'today limit caps each section and more says how many were cut');
  for (const t of [a, b, c]) await tool('update_task', { id: t.id, flagged: false, due: null });
  await tool('update_tag', { tag: 'Someday', status: 'dropped' });
  assert(await avail() === 'Build a boat|Fix gate latch|Learn Spanish' && !(await tool('list_tags', {})).some((t) => t.label === 'Someday') && (await tool('list_tags', { include_dropped: true })).some((t) => t.label === 'Someday'), 'dropped: retired, hidden, holds nothing');
  await tool('update_tag', { tag: 'Someday', status: 'active' });
  let bad = '';
  try { await tool('update_tag', { tag: 'Someday', status: 'paused' }); } catch (e) { bad = e.message; }
  assert(/on_hold/.test(bad), 'bad status refused');
  void c;
}

// ---------- project templates ----------
{
  await tool('create_project', { name: 'Jones remodel', kind: 'sequential' });
  const s1 = await tool('capture', { title: 'Site visit with Jones', project: 'Jones remodel', due: '2026-09-01' });
  await tool('capture', { title: 'Send estimate', project: 'Jones remodel', due: '2026-09-03' });
  await tool('break_down', { id: s1.id, steps: ['Measure'] });
  const saved = await tool('save_as_template', { project: 'Jones remodel', name: 'New job', blanks: [{ find: 'Jones', name: 'Client' }] });
  assert(saved.name === 'New job' && saved.actions === 3 && saved.blanks.join() === 'Client' && saved.kind === 'sequential', 'save_as_template: actions, steps, blanks');
  const body = db.project_templates.find((t) => t.id === saved.id).body;
  assert(body.name === '«Client» remodel' && body.actions[0].title === 'Site visit with «Client»' && body.actions[0].due === 0 && body.actions[1].due === 2 && body.actions[0].steps[0].title === 'Measure', 'dates become days from the start; text becomes blanks');
  assert((await tool('list_templates', {})).some((t) => t.name === 'New job' && t.blanks[0] === 'Client'), 'list_templates');
  const made = await tool('create_from_template', { template: 'new job', date: '2026-10-05', values: { Client: 'Smith' } });
  const call = globalThis.tplCalls.at(-1);
  assert(call.owner === UID && call.anchor === '2026-10-05' && call.vars.Client === 'Smith' && call.tz === 'America/Chicago', 'create_from_template calls the database as the user, in their time zone');
  assert(made.name === 'Smith remodel' && made.from_template === 'New job' && made.actions.some((x) => x.title === 'Site visit with Smith' && x.due === '2026-10-05'), 'the project comes back with its actions');
  const left = await tool('create_from_template', { template: saved.id });
  assert(left.blanks_left_empty && left.blanks_left_empty[0] === 'Client', 'says which blanks were left empty');
  let bad = '';
  try { await tool('update_template', { template: 'New job', body: { actions: [{ title: 'x', due: 1.5 }] } }); } catch (e) { bad = e.message; }
  assert(/whole number/.test(bad), 'update_template validates the body');
  const up = await tool('update_template', { template: 'New job', schedule: { every: 1, unit: 'month', start: '2026-11-01' }, body: { name: 'Job for «Client»', kind: 'parallel', actions: [{ title: 'Call «Client»', due: 0 }] } });
  assert(up.schedule === 'Every month from 2026-11-01' && up.actions === 1 && up.blanks[0] === 'Client' && db.project_templates.find((t) => t.id === saved.id).schedule.tz === 'America/Chicago', 'update_template: body and schedule (in the user\'s zone)');
  await tool('update_template', { template: 'New job', archived: true });
  bad = '';
  try { await tool('create_from_template', { template: 'New job' }); } catch (e) { bad = e.message; }
  assert(/archived/.test(bad) && (await tool('list_templates', {})).every((t) => t.name !== 'New job'), 'archived templates are hidden and can\'t be used');
}

// ---------- settings: default times, time zone, Forecast tag ----------
{
  db.user_settings.push({ user_id: UID, due_minutes: 15 * 60 + 30, planned_minutes: 8 * 60, defer_minutes: 6 * 60, timezone: 'America/New_York', forecast_tag_id: null });
  const t = await tool('capture', { title: 'Settings check', due: '2026-10-05', planned: '2026-10-04', defer: '2026-10-03' });
  const row = db.tasks.find((x) => x.id === t.id);
  assert(row.due_at === '2026-10-05T19:30:00.000Z' && row.planned_at === '2026-10-04T12:00:00.000Z' && row.defer_at === '2026-10-03T10:00:00.000Z', 'plain dates land at the account\'s times, in its time zone', `${row.due_at} ${row.planned_at} ${row.defer_at}`);
  const todayTag = await tool('create_tag', { label: 'Today' });
  db.user_settings[0].forecast_tag_id = todayTag.id;
  const pick = await tool('capture', { title: 'Tagged for today', tags: ['Today'] });
  const fc = await tool('forecast', { days: 2 });
  assert(fc.today_tag && fc.today_tag.tag === 'Today' && fc.today_tag.items.some((x) => x.id === pick.id), 'forecast includes the "always show in Today" tag');
  db.user_settings.length = 0;
}

// ---------- iCal reading (js/ics.js) ----------
{
  const { readFileSync } = await import('node:fs');
  const I = await import('../js/ics.js');
  const cal = I.parseCalendar(readFileSync(new URL('../dev/fixtures/calendar-sample.ics', import.meta.url), 'utf8'), { tz: 'America/Chicago' });
  const wk = I.eventsBetween(cal, '2026-09-21', '2026-09-30', { tz: 'America/Chicago' });
  const at = (title) => wk.filter((e) => e.title === title).map((e) => `${e.days.join('+')}${e.allDay ? '' : '@' + new Date(e.start).toLocaleTimeString('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit' })}`).join(',');
  assert(cal.name === 'Work' && at('Standup') === '2026-09-21@9:00 AM,2026-09-23@9:00 AM,2026-09-30@9:00 AM', 'ics: weekly rule, skipped date (EXDATE), alarms ignored', at('Standup'));
  assert(at('Standup (moved)') === '2026-09-28@10:00 AM', 'ics: a moved occurrence replaces the original');
  assert(at('Jodi out of office') === '2026-09-23+2026-09-24+2026-09-25' && !at('Cancelled call'), 'ics: multi-day all-day event; cancelled events hidden');
  assert(wk.some((e) => e.title === 'Site walk: Smith, Jones' && e.location === '1000 Main St\nHouston'), 'ics: escaped text');
  assert(at("Mom's birthday") === '2026-09-24', 'ics: yearly all-day');
  const nov = I.eventsBetween(cal, '2026-11-01', '2026-11-30', { tz: 'America/Chicago' });
  const outlook = nov.find((e) => e.title.startsWith('Outlook meeting'));
  assert(outlook && outlook.title.endsWith('folded over two lines') && new Date(outlook.start).toISOString() === '2026-11-02T14:00:00.000Z', 'ics: Windows zone names, folded lines, daylight saving');
  assert(nov.filter((e) => e.title === 'Board meeting').map((e) => e.days[0]).join() === '2026-11-10', 'ics: 2nd Tuesday of the month');
  assert(!I.eventsBetween(cal, '2027-01-01', '2027-01-31', { tz: 'America/Chicago' }).some((e) => e.title === 'Board meeting'), 'ics: COUNT ends a series');
}

// ---------- calendars ----------
{
  const cf = async (body, auth = 'Bearer user-jwt') => { const r = await worker.fetch(new Request('https://mcp.todotooling.com/calendar/fetch', { method: 'POST', headers: { Authorization: auth, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), env, ctx); return { status: r.status, text: await r.text() }; };
  assert((await cf({ url: 'https://cal.example/a.ics' }, 'Bearer nope')).status === 401, '/calendar/fetch needs a signed-in user');
  const ok = await cf({ url: 'webcal://cal.example/a.ics' });
  assert(ok.status === 200 && ok.text.startsWith('BEGIN:VCALENDAR'), 'fetches a calendar link (webcal:// works)');
  assert(/https:\/\/ or webcal/.test((await cf({ url: 'http://cal.example/a.ics' })).text), 'only https links');
  assert(/doesn’t exist any more/.test((await cf({ url: 'https://cal.example/missing.ics' })).text), 'a dead link is explained');
  const html = await cf({ url: 'https://cal.example/html' });
  assert(html.status === 422 && !html.text.includes('<html>'), 'non-calendar pages are refused (never passed through)');
  db.calendars.push({ id: '00000000-0000-0000-0000-00000000ca11', user_id: UID, name: 'Work', url: 'https://cal.example/work.ics', color: '#1D9E75', enabled: true, sort: 0, archived_at: null });
  db.calendars.push({ id: '00000000-0000-0000-0000-00000000ca12', user_id: 'someone-else', name: 'Theirs', url: 'https://cal.example/theirs.ics', color: '#1D9E75', enabled: true, sort: 0, archived_at: null });
  assert((await cf({ id: '00000000-0000-0000-0000-00000000ca11' })).status === 200, 'fetches a saved calendar by id');
  assert((await cf({ id: '00000000-0000-0000-0000-00000000ca12' })).status === 404, 'can’t read someone else’s calendar');
  const fc = await tool('forecast', { days: 2 });
  const todayEvents = Object.values(fc.days)[0].events || [];
  assert(todayEvents.some((e) => e.title === 'Site walk' && e.calendar === 'Work' && e.location === '1000 Main St') && !JSON.stringify(fc).includes('cal.example'), 'forecast includes calendar events, never the links');
  db.calendars.length = 0;
  // the calendars tool: what Settings → Calendars does, without ever giving a link back
  const added = await tool('calendars', { action: 'add', url: 'webcal://cal.example/team.ics' });
  const crow = db.calendars.find((c) => c.id === added.id);
  assert(added.name === 'Work' && added.events === 1 && added.shown_in_forecast && crow.url === 'https://cal.example/team.ics' && crow.user_id === UID, 'calendars add: the link is checked, named after the calendar and saved as https');
  assert(!JSON.stringify(added).includes('cal.example'), 'calendars add: the link is not returned');
  const refuse = async (args, re) => { try { await tool('calendars', args); return false; } catch (e) { return re.test(e.message) && !e.message.includes('cal.example'); } };
  assert(await refuse({ action: 'add', url: 'https://cal.example/missing.ics' }, /doesn’t exist any more/) && await refuse({ action: 'add', url: 'http://cal.example/a.ics' }, /https:\/\/ or webcal/) && db.calendars.length === 1, 'calendars add: a dead or plain-http link is refused and nothing is saved');
  db.calendars.push({ id: '00000000-0000-0000-0000-00000000ca12', user_id: 'someone-else', name: 'Theirs', url: 'https://cal.example/theirs.ics', color: '#1D9E75', enabled: true, sort: 0, archived_at: null });
  const listed = await tool('calendars', {});
  assert(listed.calendars.length === 1 && listed.calendars[0].id === added.id && !JSON.stringify(listed).includes('cal.example'), 'calendars list: the owner\'s calendars only, never the links');
  assert(await refuse({ action: 'update', id: '00000000-0000-0000-0000-00000000ca12', enabled: false }, /not found/i) && db.calendars[1].enabled === true, 'calendars update: can’t touch someone else’s calendar');
  const changed = await tool('calendars', { action: 'update', name: 'work', new_name: 'Team', color: '#378ADD', enabled: false });
  assert(changed.name === 'Team' && changed.color === '#378ADD' && changed.shown_in_forecast === false && crow.url === 'https://cal.example/team.ics', 'calendars update: by name; rename, colour and hide, the link untouched');
  assert(await refuse({ action: 'update', id: added.id, color: 'blue' }, /hex colour/) && await refuse({ action: 'update', id: added.id, url: 'https://cal.example/html' }, /isn’t a calendar feed/) && crow.url === 'https://cal.example/team.ics', 'calendars update: a bad colour or a link that isn’t a calendar changes nothing');
  await tool('calendars', { action: 'update', id: added.id, url: 'https://cal.example/new.ics' });
  assert(crow.url === 'https://cal.example/new.ics', 'calendars update: a replacement link is checked and saved');
  const gone = await tool('calendars', { action: 'remove', id: added.id });
  assert(gone.archived && crow.archived_at && db.calendars.length === 2 && (await tool('calendars', {})).calendars.length === 0, 'calendars remove: archived, never deleted');
  const back = await tool('calendars', { action: 'restore', id: added.id });
  assert(!back.archived && crow.archived_at === null, 'calendars restore brings it back');
  db.calendars.length = 0;
}

// ---------- OmniFocus import ----------
{
  const { readFileSync } = await import('node:fs');
  const sample = readFileSync(new URL('../dev/fixtures/omnifocus-sample.json', import.meta.url), 'utf8');
  const pre = await tool('import_omnifocus', { data: sample });
  const call = globalThis.importCalls.at(-1);
  assert(!pre.saved && call.dry_run === true && call.owner === UID && pre.format === 'json' && pre.counts.projects === 3 && pre.counts.open_tasks === 9, 'import_omnifocus previews by default (dry run, as the user)');
  assert(pre.warnings.some((w) => /moved up/.test(w)) && pre.sample.some((l) => /Click Plumbing/.test(l)) && /confirm: true/.test(pre.next), 'preview has warnings, a sample and the next step');
  assert(call.payload.tasks.every((t, i, a) => i === 0 || a[i - 1].depth <= t.depth), 'steps are sent after the tasks they belong to');
  const done = await tool('import_omnifocus', { data: sample, confirm: true, completed: 'all' });
  assert(done.saved && done.import_id === 'imp-1' && globalThis.importCalls.at(-1).dry_run === false && globalThis.importCalls.at(-1).payload.tasks.length > call.payload.tasks.length, 'confirm imports (completed: all brings history)');
  const tp = await tool('import_omnifocus', { data: readFileSync(new URL('../dev/fixtures/omnifocus-sample.taskpaper', import.meta.url), 'utf8') });
  assert(tp.format === 'taskpaper' && tp.counts.projects === 2, 'TaskPaper works through MCP too');
  let bad = '';
  try { await tool('import_omnifocus', { data: 'hello' }); } catch (e) { bad = e.message; }
  assert(/doesn’t look like an OmniFocus export/.test(bad), 'not an export: a clear error');
  const listed = await tool('undo_import', {});
  assert(listed.length === 1 && listed[0].id === 'imp-1' && listed[0].projects >= 3, 'undo_import without an id lists imports');
  let badId = '';
  try { await tool('undo_import', { import_id: 'nope' }); } catch (e) { badId = e.message; }
  assert(/import_id/.test(badId), 'undo_import checks the id');
}

// ---------- delivery log, /push/test, queued tests, history ----------
db.push_log.length = 0;
db.push_subscriptions.push({ id: 'psbad', user_id: UID, endpoint: 'https://push.example.com/badjwt', device: 'iPhone', ...keys });
const pt = async (body, auth = 'Bearer user-jwt') => { const r = await worker.fetch(new Request('https://mcp.todotooling.com/push/test', { method: 'POST', headers: { Authorization: auth, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), env, ctx); return { status: r.status, body: await r.json() }; };
assert((await pt({}, 'Bearer nope')).status === 401, '/push/test needs a signed-in user');
const now1 = await pt({ delay_seconds: 0 });
assert(now1.status === 200 && now1.body.devices >= 2 && now1.body.results.some((x) => x.status === 403 && /BadJwtToken/.test(x.reason)), '/push/test sends now and reports each device, with the push service reason');
const logged = db.push_log.find((x) => x.kind === 'test' && x.sent_at);
assert(logged && logged.user_id === UID && logged.results.some((x) => x.device === 'iPhone' && x.status === 403), 'delivery logged with per-device results');
const later = await pt({ delay_seconds: 60 });
assert(later.body.queued && db.push_log.find((x) => x.id === later.body.queued && !x.sent_at), 'test queued for 1 minute');
const { sendQueuedTests } = await import('./src/deliver.js');
assert(await sendQueuedTests(env, restFn, new Date(Date.now() + 30e3)) === 0, 'queued test not sent early');
assert(await sendQueuedTests(env, restFn, new Date(Date.now() + 61e3)) === 1 && db.push_log.find((x) => x.id === later.body.queued).sent_at, 'cron sends the queued test when due');
db.item_history.push({ id: 1, user_id: UID, task_id: oneShot.id, project_id: null, field: 'due_at', old_value: null, new_value: '2026-10-01T22:00:00Z', source: 'app', changed_at: new Date().toISOString() });
db.push_log.push({ id: 'pl-r', user_id: UID, kind: 'reminder', title: '⏰ Schedule backflow test', task_id: oneShot.id, project_id: null, sent_at: new Date().toISOString(), devices: 1, delivered: 1, results: [], created_at: new Date().toISOString() });
const hist = await tool('get_history', { task: oneShot.id });
assert(hist.changes[0].field === 'due_at' && hist.changes[0].by === 'app' && hist.notifications_sent[0].kind === 'reminder', 'get_history returns changes and notifications sent');
const dl = await tool('list_deliveries', {});
assert(dl.devices.some((d) => d.device === 'iPhone' && d.service === 'push.example.com') && dl.deliveries.length >= 2, 'list_deliveries shows devices and recent sends');
// ---------- GTD: clarify, delegate / waiting / agendas, tickler, reference, energy ----------
{
  const inboxItem = await tool('capture', { title: 'Call Hiro about the backflow permit' });
  const pl = (await tool('list_projects', {})).projects || (await tool('list_projects', {}));
  const projName = (Array.isArray(pl) ? pl : pl.projects || [])[0]?.name || null;
  let err = '';
  try { await tool('clarify_item', { id: inboxItem.id, decision: 'next_action' }); } catch (e) { err = e.message; }
  assert(/project or at least one tag/.test(err), 'clarify next_action needs a project or tag');
  const na = await tool('clarify_item', { id: inboxItem.id, decision: 'next_action', tags: ['Phone'], energy: 'low', planned: '2026-10-05' });
  assert(!na.item.in_inbox && na.item.tags.includes('Phone') && na.item.energy === 'low' && na.item.planned === '2026-10-05', 'clarify next_action: tags, energy, planned; leaves the Inbox');
  const lowOnly = await tool('list_tasks', { max_energy: 'low' });
  assert(lowOnly.items.some((t) => t.id === inboxItem.id) && lowOnly.items.every((t) => t.energy === 'low'), 'list_tasks max_energy');
  // Delegate: drafts a message, never sends; the item waits and isn't available.
  const d1 = await tool('capture', { title: 'Send the permit drawings to the city', tags: ['Laptop'] });
  const del = await tool('delegate', { id: d1.id, person: 'Jodi Park', email: 'jodi@example.com', follow_up: 3 });
  const jodi = db.people.find((p) => p.name === 'Jodi Park');
  assert(jodi && jodi.email === 'jodi@example.com' && del.item.waiting_on === 'Jodi Park' && del.item.follow_up && del.person.name === 'Jodi Park', 'delegate makes a person and waits on them');
  assert(del.message.mailto.startsWith('mailto:jodi%40example.com?subject=Send%20the%20permit') && /Not sent/.test(del.message.note), 'delegate returns a draft for the user to send (nothing sent)');
  const avail = await tool('list_tasks', { available_only: true });
  assert(!avail.items.some((t) => t.id === d1.id), 'a delegated item is not a next action');
  db.tasks.find((t) => t.id === d1.id).follow_up_at = new Date(Date.now() - 86400000).toISOString();
  const w = await tool('list_waiting', {});
  assert(w.count >= 1 && w.follow_ups_due >= 1 && w.by_person['Jodi Park'][0].follow_up_due, 'list_waiting groups by person, flags due follow-ups');
  const fc = await tool('forecast', { days: 2 });
  assert(fc.follow_ups && fc.follow_ups.some((t) => t.id === d1.id), 'forecast lists follow-ups due');
  const nudge = await tool('draft_nudge', { id: d1.id, snooze_days: 2 });
  assert(/just checking in/.test(nudge.message.body) && nudge.follow_up > new Date().toISOString().slice(0, 10), 'draft_nudge drafts a check-in and snoozes');
  const back = await tool('update_task', { id: d1.id, waiting_on: null });
  assert(!back.waiting_on && !db.tasks.find((t) => t.id === d1.id).follow_up_at, 'update_task waiting_on null takes it back');
  const viaUpdate = await tool('update_task', { id: d1.id, waiting_on: 'Jodi' });
  assert(viaUpdate.waiting_on === 'Jodi Park' && viaUpdate.follow_up, 'update_task waiting_on by first name, follow-up defaults to a week');
  // The contact log (task_contacts): how and when they were told. An ask, then nudges; nothing without via.
  {
    const d1row = () => db.tasks.find((t) => t.id === d1.id);
    const was = { follow_up_at: d1row().follow_up_at, delegated_at: d1row().delegated_at };
    assert(!db.task_contacts.some((c) => c.task_id === d1.id) && del.not_logged && del.item.contacts.length === 0, 'delegate, draft_nudge and update_task without via log nothing, and delegate says so');
    const asked = new Date(Date.now() - 2 * 86400000).toISOString();
    const told = await tool('delegate', { id: d1.id, person: 'Jodi', via: 'text', asked_at: asked, follow_up: 4, follow_up_time: '14:30' });
    assert(told.logged.kind === 'ask' && told.logged.via === 'text' && d1row().delegated_at === asked && chicago(d1row().follow_up_at) === `${plusDays(4)}T14:30` && told.item.follow_up_at === `${plusDays(4)}T14:30` && told.item.contacts.length === 1, 'delegate with via and asked_at: the ask is logged, the asked time is set back, the follow-up carries a time');
    const again = await tool('delegate', { id: d1.id, person: 'Jodi', via: 'email', asked_at: new Date(Date.now() - 86400000).toISOString() });
    assert(d1row().delegated_at === asked && chicago(d1row().follow_up_at) === `${plusDays(4)}T14:30` && again.item.contacts.length === 2, 'asked again of the same person: the first ask stays the asked time and the follow-up is kept');
    const nudged = await tool('draft_nudge', { id: d1.id, via: 'phone', note: 'left a voicemail' });
    assert(nudged.logged.kind === 'nudge' && nudged.logged.via === 'phone' && d1row().delegated_at === asked, 'draft_nudge with via records the nudge and leaves the asked time');
    const wl = await tool('list_waiting', { person: 'Jodi Park' });
    const wj = wl.by_person['Jodi Park'].find((t) => t.id === d1.id);
    assert(wj.contacts.length === 3 && wj.contacts[0].kind === 'nudge' && wj.contacts[0].note === 'left a voicemail' && wj.contacts[2].via === 'text' && wj.contacts[2].person === 'Jodi Park', 'list_waiting: each card with its contacts, newest first');
    assert((await tool('get_task', { id: d1.id })).contacts.length === 3, 'get_task on a waiting card returns its contacts');
    const lg = await tool('contact_log', { action: 'log', id: d1.id, via: 'chat' });
    const fixed = await tool('contact_log', { action: 'update', contact: lg.logged.id, via: 'in_person' });
    const gone = await tool('contact_log', { action: 'remove', contact: lg.logged.id });
    assert(lg.logged.kind === 'nudge' && lg.contacts.length === 4 && fixed.contacts.find((c) => c.id === lg.logged.id).via === 'in_person' && gone.contacts.length === 3 && db.task_contacts.find((c) => c.id === lg.logged.id).archived_at, 'contact_log: log a nudge, correct it, remove it (archived, never deleted)');
    err = ''; try { await tool('delegate', { id: d1.id, person: 'Jodi', via: 'text', asked_at: new Date(Date.now() + 86400000).toISOString() }); } catch (e) { err = e.message; }
    assert(/still to come/.test(err), 'an ask cannot be dated in the future');
    err = ''; try { await tool('delegate', { id: d1.id, person: 'Jodi', via: 'pigeon' }); } catch (e) { err = e.message; }
    assert(/via must be one of/.test(err), 'an unknown via is refused');
    Object.assign(d1row(), was); // as the checks below expect it
  }
  // A "Waiting : Hiro" tag becomes Hiro's.
  const hiroTask = await tool('capture', { title: 'Hiro: quote for water heater', tags: ['Waiting : Hiro'] });
  const hiro = await tool('save_person', { name: 'Hiro', tag: 'Waiting : Hiro' });
  const w2 = await tool('list_waiting', { person: 'Hiro' });
  assert(hiro.name === 'Hiro' && w2.count >= 1 && w2.by_person.Hiro.some((t) => t.id === hiroTask.id) && Object.keys(w2.by_person).length === 1, 'a person linked to a Waiting tag: tagged items wait on them');
  // Agendas.
  const ag = await tool('add_agenda_item', { person: 'Jodi Park', title: 'Budget for fixtures' });
  assert(ag.item.agenda_for === 'Jodi Park' && !ag.item.in_inbox, 'add_agenda_item');
  const la = await tool('list_agenda', { person: 'jodi park' });
  assert(la.agenda.length === 1 && la.waiting_on_them.some((t) => t.id === d1.id), 'list_agenda: agenda + what you wait on them for');
  const lp = await tool('list_people', {});
  assert(lp.people.find((p) => p.name === 'Jodi Park').agenda === 1 && lp.people.find((p) => p.name === 'Jodi Park').waiting === 1, 'list_people with counts');
  const arch = await tool('save_person', { id: hiro.id, archived: true });
  assert(arch.archived && db.people.some((p) => p.id === hiro.id), 'people are archived, not deleted');
  // Groups (what someone is to the user) and projects (what they're working on together).
  const crewG = await tool('people_groups', { action: 'save', name: 'Crew' });
  assert(crewG.group && crewG.group.name === 'Crew' && db.people_groups.length === 1, 'people_groups save makes a group');
  await tool('create_project', { name: 'Crew Shed' });
  const sven = await tool('save_person', { name: 'Sven', group: 'crew', projects: [{ project: 'Crew Shed', role: 'crew' }] });
  assert(sven.group === 'Crew' && sven.projects.length === 1 && sven.projects[0].role === 'crew' && db.project_people.length === 1, 'save_person files them in a group (by name, any case) and puts them on a project with a role');
  const sven2 = await tool('save_person', { id: sven.id, group: 'Suppliers' });
  assert(sven2.group === 'Suppliers' && db.people_groups.length === 2, 'an unknown group name is made');
  const byG = await tool('list_people', { arrange: 'group' });
  assert(byG.groups.find((g) => g.group === 'Suppliers').people.some((p) => p.name === 'Sven') && byG.groups[byG.groups.length - 1].group === null, 'list_people arranged by group, the no-group set last');
  const byP = await tool('list_people', { arrange: 'project' });
  assert(byP.projects.find((x) => x.project === 'Crew Shed').people.some((p) => p.name === 'Sven' && p.role === 'crew'), 'list_people arranged by project, with roles');
  const cpId = db.projects.find((p) => p.name === 'Crew Shed').id;
  await tool('update_project', { project: 'Crew Shed', people: ['Sven', { person: 'Jodi Park', role: 'customer' }] });
  assert(db.project_people.filter((l) => l.project_id === cpId).length === 2 && db.project_people.some((l) => l.project_id === cpId && l.role === 'customer'), 'update_project people replaces who is on it');
  await tool('update_project', { project: 'Crew Shed', people: [] });
  assert(db.project_people.filter((l) => l.project_id === cpId).length === 0, 'project links can be removed');
  const supG = db.people_groups.find((g) => g.name === 'Suppliers');
  const archG = await tool('people_groups', { action: 'archive', id: supG.id });
  assert(archG.group.archived && db.people_groups.length === 2 && db.people.find((p) => p.id === sven.id).group_id === null, 'archiving a group keeps it and files its people under no group');
  const lg = await tool('people_groups', { include_archived: true });
  assert(lg.groups.length === 1 && lg.groups[0].position === 1 && lg.archived.length === 1, 'people_groups list: live ones in order, archived apart');
  let refused = null; try { await tool('save_person', { id: sven.id, group: 'Suppliers' }); } catch (e) { refused = e; }
  assert(refused, 'an archived group is refused until restored');
  // Tickler.
  const tk = await tool('tickle', { title: 'Reconsider the gym membership', date: '2099-01-15' });
  assert(tk.item.tickler === 'back in the Inbox on 2099-01-15' && tk.item.in_inbox, 'tickle a new reminder');
  const inbox = await tool('list_inbox', {});
  assert(!inbox.items.some((t) => t.id === tk.item.id), 'tickled items are hidden from list_inbox until their day');
  const lt = await tool('list_tickler', {});
  assert(lt.by_day['2099-01-15'].some((t) => t.id === tk.item.id), 'list_tickler by day');
  let past = ''; try { await tool('tickle', { id: tk.item.id, date: '2000-01-01' }); } catch (e) { past = e.message; }
  assert(/after today/.test(past), 'tickle needs a future day');
  const cl = await tool('clarify_item', { id: tk.item.id, decision: 'next_action', tags: ['Phone'] });
  assert(!cl.item.tickler && !cl.item.in_inbox, 'clarifying a tickler item takes it out of the tickler');
  // Reference.
  const r1 = await tool('save_reference', { title: 'Gate code', topic: 'Smith job', hidden_value: '4411#', notes: 'Side gate on Elm St.' });
  assert(r1.has_hidden_value && !r1.hidden_value, 'save_reference hides the value');
  const s1 = await tool('search_reference', { query: 'gate' });
  const s2 = await tool('search_reference', { query: 'elm', reveal: true });
  assert(s1.items[0].title === 'Gate code' && !s1.items[0].hidden_value && s2.items[0].hidden_value === '4411#', 'search_reference; reveal only when asked');
  const filed = await tool('capture', { title: 'Water heater warranty', notes: 'Serial 123' });
  const fr = await tool('clarify_item', { id: filed.id, decision: 'reference', topic: 'Home' });
  assert(fr.reference.topic === 'Home' && fr.reference.notes === 'Serial 123' && db.tasks.find((t) => t.id === filed.id).dropped_at, 'clarify reference files it (the item is dropped, not deleted)');
  await tool('save_reference', { id: r1.id, archived: true });
  assert((await tool('search_reference', { query: 'gate' })).count === 0 && db.reference_items.some((r) => r.id === r1.id), 'archived reference is hidden, not deleted');
  // Trash / done / someday.
  const tr = await tool('capture', { title: 'Old flyer' });
  await tool('clarify_item', { id: tr.id, decision: 'trash' });
  assert(db.tasks.find((t) => t.id === tr.id).dropped_at, 'clarify trash drops');
  const sd = await tool('capture', { title: 'Learn Italian' });
  const sdo = await tool('clarify_item', { id: sd.id, decision: 'someday' });
  assert(sdo.item.tags.includes('Someday') && db.tags.find((g) => g.name === 'Someday').status === 'on_hold' && !sdo.item.in_inbox, 'clarify someday: on-hold Someday tag');
}
// ---------- Weekly Review, mind sweep, Someday/Maybe ----------
{
  const st0 = await tool('weekly_review', {});
  assert(!st0.in_progress && st0.steps.length === 13 && st0.steps[0].key === 'papers' && st0.steps.find((x) => x.key === 'checks').nothing_to_do && st0.steps.some((x) => x.key === 'notes') && st0.minutes_left > 0, 'weekly_review status before starting');
  const started = await tool('weekly_review', { action: 'start' });
  assert(started.in_progress && db.weekly_reviews.length === 1, 'weekly_review start saves a review');
  const inboxStep = started.steps.find((x) => x.key === 'inbox');
  assert(inboxStep.done || (inboxStep.data && typeof inboxStep.data.count === 'number'), 'inbox step carries its items');
  const staleT = db.tasks.find((t) => !t.completed_at && !t.dropped_at && !t.in_inbox && t.project_id && !t.waiting_on && !t.agenda_for && !t.tickler && (db.projects.find((p) => p.id === t.project_id) || {}).status === 'active');
  if (staleT) staleT.updated_at = new Date(Date.now() - 100 * 86400000).toISOString();
  const st1 = await tool('weekly_review', { action: 'done_step', step: 'papers' });
  const stale = st1.steps.find((x) => x.key === 'stale');
  assert(st1.steps.find((x) => x.key === 'papers').done && (!staleT || (!stale.done && stale.data.items.some((i) => i.id === staleT.id && i.days_untouched >= 99))), 'done_step, and stale actions are listed');
  let bad = ''; try { await tool('weekly_review', { action: 'done_step', step: 'nope' }); } catch (e) { bad = e.message; }
  assert(/step must be/.test(bad), 'done_step checks the step');
  const fin = await tool('weekly_review', { action: 'finish' });
  assert(fin.finished && db.weekly_reviews[0].completed_at && fin.stats.captured >= 0 && fin.streak_weeks === 1, 'finish records stats and streak');
  const prompts = await tool('mind_sweep_prompts', {});
  assert(prompts.count === 56 && prompts.prompts[0].group === 'Work', 'mind_sweep_prompts: the full list');
  db.user_settings.push({ user_id: UID, trigger_hidden: ['t1'], trigger_custom: [{ id: 'c1', group: 'Personal', text: 'Rental properties' }] });
  const p2 = await tool('mind_sweep_prompts', { group: 'Personal' });
  assert(p2.prompts.some((x) => x.prompt === 'Rental properties' && x.yours) && !(await tool('mind_sweep_prompts', {})).prompts.some((x) => x.prompt === 'Projects started but not finished' && x.group === 'Work'), 'mind_sweep_prompts: hidden left out, custom added');
  const sd1 = await tool('capture', { title: 'Drive the Pacific Coast Highway' });
  await tool('clarify_item', { id: sd1.id, decision: 'someday', category: 'Travel' });
  const ls = await tool('list_someday', {});
  assert(ls.by_category.Travel && ls.by_category.Travel[0].id === sd1.id && ls.by_category.Travel[0].parked_days === 0, 'clarify someday with a category; list_someday groups by it');
  const act = await tool('activate_someday', { id: sd1.id, tags: ['Phone'] });
  assert(act.item.tags.includes('Phone') && !act.item.tags.some((x) => /someday/i.test(x)) && !act.item.in_inbox, 'activate_someday: Someday tags off, next action');
}
{
  const { sendReviewReminders, localDayMinutes } = await import('./src/reminders.js');
  const fri4 = new Date('2026-09-25T21:00:00Z'); // Friday 4pm in Chicago
  const ldm = localDayMinutes(fri4, 'America/Chicago');
  assert(ldm.day === 5 && ldm.minutes === 960, 'local weekday and time in the user\'s zone');
  const calls = []; const settings = [{ user_id: 'u9', review_day: 5, review_minutes: 900, review_notified_at: null, timezone: 'America/Chicago' }]; let reviews = [];
  const fakeRest = async (path, opts = {}) => { calls.push([opts.method || 'GET', path, opts.body]); if (path.startsWith('user_settings?review_notify')) return settings; if (path.startsWith('weekly_reviews')) return reviews; if (path.startsWith('push_subscriptions')) return []; return []; };
  assert(await sendReviewReminders(env, fakeRest, fri4) === 1 && calls.some(([m, p, b]) => m === 'POST' && p === 'push_log' && b.kind === 'review' && /Weekly Review/.test(b.title)), 'review reminder sent on the review day after the review time');
  assert(calls.some(([m, p, b]) => m === 'PATCH' && p.startsWith('user_settings?user_id=eq.u9') && b.review_notified_at), 'marked so it is sent once');
  settings[0].review_notified_at = fri4.toISOString();
  assert(await sendReviewReminders(env, fakeRest, new Date(fri4.getTime() + 30 * 60000)) === 0, 'not sent twice');
  settings[0].review_notified_at = null; reviews = [{ id: 'r1' }];
  assert(await sendReviewReminders(env, fakeRest, fri4) === 0, 'not sent if a review was done in the last 5 days');
  reviews = [];
  assert(await sendReviewReminders(env, fakeRest, new Date('2026-09-24T21:00:00Z')) === 0 && await sendReviewReminders(env, fakeRest, new Date('2026-09-25T19:00:00Z')) === 0, 'not on other days or before the time');
}
// ---------- Horizons of Focus, what_now ----------
{
  const area = await tool('save_area', { name: 'Click Plumbing', standards: 'Every job invoiced within 2 days.' });
  const pr = (await tool('create_project', { name: 'Maintenance plan launch', outcome: 'Ten customers on a plan', area: 'Click Plumbing' }));
  assert(pr.outcome === 'Ten customers on a plan' && pr.area_id === area.id, 'create_project with outcome and area');
  let bad = ''; try { await tool('update_project', { project: pr.id, goal: 'Nope' }); } catch (e) { bad = e.message; }
  assert(/No goal "Nope"/.test(bad), 'unknown goal: clear error');
  const goal = await tool('save_goal', { title: 'Grow maintenance revenue', target: '2027-06-30', area: 'Click Plumbing', projects: ['Maintenance plan launch'] });
  assert(goal.status === 'active' && db.projects.find((p) => p.id === pr.id).goal_id === goal.id, 'save_goal links projects');
  const up = await tool('update_project', { project: pr.id, outcome: 'Ten customers signed up' });
  assert(up.outcome === 'Ten customers signed up', 'update_project outcome');
  const before = db.projects.find((p) => p.id === pr.id).folder_id;
  const upf = await tool('update_project', { project: pr.id, mac_folder: '~/_SYNC/MAGA/_Todo/Maintenance plan' });
  assert(upf.mac_folder === '~/_SYNC/MAGA/_Todo/Maintenance plan' && db.projects.find((p) => p.id === pr.id).folder_id === before, 'update_project mac_folder (the app folder stays put)');
  const tf = await tool('capture', { title: 'Sort the bookmarks' });
  const tf2 = await tool('update_task', { id: tf.id, mac_folder: '  ~/_SYNC/MAGA/_Todo/Bookmarks cleanup ' });
  assert(tf2.mac_folder === '~/_SYNC/MAGA/_Todo/Bookmarks cleanup', 'update_task mac_folder (trimmed)');
  await tool('update_task', { id: tf.id, mac_folder: null });
  assert(db.tasks.find((t) => t.id === tf.id).folder_path === null, 'update_task mac_folder null clears it');
  // Source links: a card made by another app on the user's Mac (Local Mail) carries a link back to its entry.
  const sl = await tool('capture', { title: 'Reply to the supplier', notes: 'Open it in Local Mail: localmail://entry/12', source_link: 'localmail://entry/12' });
  assert(sl.source_link === 'localmail://entry/12' && db.tasks.find((t) => t.id === sl.id).source_link === 'localmail://entry/12' && db.tasks.find((t) => t.id === sl.id).in_inbox !== false, 'capture source_link: kept, and the card still lands in the Inbox');
  assert((await tool('get_task', { id: sl.id })).source_link === 'localmail://entry/12' && (await tool('list_inbox', {})).items.find((x) => x.id === sl.id).source_link === 'localmail://entry/12', 'get_task and list_inbox return it (the snapshot carries the column)');
  const slCount = db.tasks.length;
  for (const bad of ['javascript:alert(1)', 'https://example.com/entry/12', 'shortcuts://run-shortcut?name=x', 'localmail://entry/12?x=<script>', 'localmail://entry/1 2', 'LOCALMAIL://entry/12', 'localmail://']) {
    const no = await tool('capture', { title: 'Should not be made', source_link: bad }).catch((e) => e);
    assert(no instanceof Error && /source_link must be a link from an app on the list/.test(no.message), `capture refuses source_link ${bad}`);
    const no2 = await tool('update_task', { id: tf.id, source_link: bad }).catch((e) => e);
    assert(no2 instanceof Error && /source_link/.test(no2.message), `update_task refuses source_link ${bad}`);
  }
  assert(db.tasks.length === slCount && !db.tasks.some((t) => t.title === 'Should not be made') && !db.tasks.find((t) => t.id === tf.id).source_link, 'a refused link makes no card and changes none');
  const sl2 = await tool('update_task', { id: tf.id, source_link: ' localmail://entry/7 ' });
  assert(sl2.source_link === 'localmail://entry/7', 'update_task source_link (trimmed)');
  await tool('update_task', { id: tf.id, source_link: null });
  assert(db.tasks.find((t) => t.id === tf.id).source_link === null && (await tool('get_task', { id: tf.id })).source_link === undefined, 'update_task source_link null takes it off');
  const sl3 = await tool('update_task', { id: sl.id, title: 'Reply to the supplier today' });
  assert(sl3.source_link === 'localmail://entry/12', 'another edit leaves the link alone');
  // capture never leaves a card its caller was not told of (Local Mail asks again on every pass, and nothing is
  // ever deleted). What it would refuse, it refuses before it makes anything…
  const closedParent = await tool('capture', { title: 'A finished parent' }); await tool('complete_task', { id: closedParent.id });
  const cap0 = db.tasks.length, capPeople = db.people.length;
  for (const [why, extra, says] of [
    ['a due that is not a date', { due: 'next week sometime' }, /Invalid date/],
    ['a follow-up that is not a date', { waiting_on: 'Nobody Yet', follow_up: 'soon' }, /Invalid date/],
    ['a blank person to wait on', { waiting_on: '   ' }, /person is required/],
    ['a blank person to talk to', { agenda_for: ' ' }, /person is required/],
    ['an energy off the list', { energy: 'huge' }, /energy must be/],
    ['a schedule that is not a time', { schedule: 'tomorrow at nine' }, /schedule must be/],
    ['a location alert off the list', { location_alert: 'orbit' }, /location_alert must be/],
    ['a repeat that is not a rule', { repeat: { unit: 'fortnight' } }, /repeat\.unit/],
    ['a reminder of no kind', { notifications: [{ kind: 'whenever' }] }, /notification kind/],
    ['a checklist nobody has', { checklist: 'No such checklist' }, /No checklist called/],
    ['a parent that is closed', { parent: closedParent.id }, /Parent must be an open task/],
    ['a parent that is not there', { parent: '00000000-0000-0000-0000-00000000dead' }, /not found/i],
  ]) {
    const no = await tool('capture', { title: 'Should not be half-made', tags: ['Never Made Tag'], source_link: 'localmail://entry/40', ...extra }).catch((e) => e);
    assert(no instanceof Error && says.test(no.message), `capture refuses ${why}`);
  }
  assert(db.tasks.length === cap0 && !db.tasks.some((t) => t.title === 'Should not be half-made') && db.people.length === capPeople && !db.tags.some((g) => g.name === 'Never Made Tag'), 'a refused capture makes nothing: no card, no person, no tag');
  // …and asked again for an entry that has its card (the first answer was lost), it answers that card.
  const again = await tool('capture', { title: 'Reply to the supplier today', notes: 'Asked twice', source_link: 'localmail://entry/12', due: plusDays(3), tags: ['Never Made Tag'] });
  assert(again.id === sl.id && again.already_captured === true && db.tasks.length === cap0 && again.due === null && again.notes === 'Open it in Local Mail: localmail://entry/12' && !again.tags.length && !db.tags.some((g) => g.name === 'Never Made Tag'), 'capture again with the same link and title: the card that is there, nothing made or changed');
  const other = await tool('capture', { title: 'Another mail with that number', source_link: 'localmail://entry/12' });
  assert(other.id !== sl.id && other.already_captured === undefined && db.tasks.length === cap0 + 1, 'the same link with another title is another card (an entry’s number is unique to one install only)');
  await tool('complete_task', { id: other.id });
  const closedAgain = await tool('capture', { title: 'Another mail with that number', source_link: 'localmail://entry/12' });
  assert(closedAgain.id === other.id && closedAgain.already_captured === true && closedAgain.status === 'completed' && db.tasks.length === cap0 + 1, 'a completed card is still its entry’s card: asked again, it is answered, not made anew');
  const twice = [await tool('capture', { title: 'Same words, no link' }), await tool('capture', { title: 'Same words, no link' })];
  assert(twice[0].id !== twice[1].id && db.tasks.length === cap0 + 3, 'without a link, the same title twice is two cards, as before');
  // What cannot be known before the card exists (a place that can't be looked up) no longer hides the card.
  const half = await tool('capture', { title: 'Pick up the fittings', place: 'nowhere at all', flagged: true, source_link: 'localmail://entry/41' });
  assert(!!half.id && /looked up/.test(half.not_set || '') && /update_task/.test(half.next || '') && half.source_link === 'localmail://entry/41' && db.tasks.filter((t) => t.title === 'Pick up the fittings').length === 1, `a card that was made but not finished is answered with not_set, not refused (${half.not_set})`);
  const halfAgain = await tool('capture', { title: 'Pick up the fittings', place: 'nowhere at all', flagged: true, source_link: 'localmail://entry/41' });
  assert(halfAgain.id === half.id && halfAgain.already_captured === true && db.tasks.filter((t) => t.title === 'Pick up the fittings').length === 1, 'and asked again, no second card is made');
  await tool('save_horizon', { kind: 'purpose', text: 'Build things that last.\nTreat people fairly.', read: true });
  await tool('save_horizon', { kind: 'vision', text: 'Two crews, no nights on the phone.', year: 2029 });
  const hz = await tool('list_horizons', {});
  assert(hz.goals.some((g) => g.title === 'Grow maintenance revenue' && g.projects.includes('Maintenance plan launch')) && hz.areas.some((a) => a.name === 'Click Plumbing' && a.standards) && hz.vision.year === 2029 && hz.purpose.text === 'Build things that last.', 'list_horizons: goals, areas, purpose (first line), vision');
  const hzFull = await tool('list_horizons', { include_text: true });
  assert(hzFull.purpose.text.includes('Treat people fairly'), 'list_horizons include_text');
  { // many projects at once: batched, well under Cloudflare's 50 subrequests
    const many = Array.from({ length: 30 }, (_, i) => { const id = `pFd${i}`; db.projects.push({ id, user_id: UID, name: `Feeder ${i}`, status: 'active', kind: 'parallel' }); return i % 2 ? id : `feeder ${i}`; });
    const orig = globalThis.fetch; let n = 0; globalThis.fetch = (...x) => { n++; return orig(...x); };
    const opha = await tool('save_area', { name: 'OPHA · runs off Farm 1', projects: many });
    globalThis.fetch = orig;
    assert(Array.from({ length: 30 }, (_, i) => `pFd${i}`).every((id) => db.projects.find((p) => p.id === id).area_id === opha.id) && n < 15, `save_area links 30 projects (ids and names) in few requests (${n})`);
  }
  const empty = await tool('save_area', { name: 'Health' });
  assert((await tool('list_horizons', {})).areas.find((a) => a.name === 'Health').warnings.includes('nothing active'), 'balance: an area with nothing active is flagged');
  await tool('save_area', { id: 'Health', archived: true });
  assert(db.areas.find((a) => a.id === empty.id).archived_at && !(await tool('list_horizons', {})).areas.some((a) => a.name === 'Health'), 'areas archive, not delete');
  // what_now: goal-serving action ranks above a plain one; context and time filter.
  const act = await tool('capture', { title: 'Call three customers about plans', project: pr.id, tags: ['Phone'], estimate_minutes: 10 });
  const plain = await tool('capture', { title: 'Sort the parts bin', tags: ['Phone'], estimate_minutes: 10 });
  const flagged = await tool('capture', { title: 'Return the inspector’s call', tags: ['Phone'], flagged: true, estimate_minutes: 5 });
  const wn = await tool('what_now', { where: 'Phone', minutes: 15, energy: 'medium', limit: 10 });
  const order = wn.items.map((x) => x.id);
  assert(order.indexOf(flagged.id) < order.indexOf(act.id) && order.indexOf(act.id) < order.indexOf(plain.id), 'what_now ranks flagged > serves a goal > the rest');
  assert(wn.items.find((x) => x.id === act.id).why.includes('serves: Grow maintenance revenue') && wn.items.every((x) => x.tags.includes('Phone') || (x.project_tags || []).includes('Phone')), 'what_now explains why; context filters');
  const short = await tool('what_now', { where: 'Phone', minutes: 5 });
  assert(short.items.every((x) => !x.estimate_minutes || x.estimate_minutes <= 5) && short.items.some((x) => x.id === flagged.id), 'what_now respects the time available');
  const achieved = await tool('save_goal', { id: 'Grow maintenance revenue', status: 'achieved' });
  assert(achieved.status === 'achieved', 'goals are achieved, not deleted');
}
// ---------- plan_project ----------
{
  const pj = await tool('create_project', { name: 'Smith bathroom remodel' });
  const saved = await tool('plan_project', { project: 'Smith bathroom remodel', action: 'save', purpose: 'Usable by the holidays', principles: ['Under $18k', 'Water off 2 days max'], outcome: 'Final inspection passed',
    groups: [{ name: 'Permits', in_order: true }, { name: 'Materials' }],
    ideas: [{ text: 'Book the tile sub', next: true }, { text: 'Pull permit', where: 'Permits', next: true }, { text: 'Rough-in inspection', where: 'Permits' }, { text: 'Order vanity', where: 'Materials' }, { text: 'Heated floor', where: 'someday' }] });
  assert(saved.purpose === 'Usable by the holidays' && saved.principles.length === 2 && saved.preview.groups === 2 && saved.preview.actions === 4 && saved.preview.someday === 1 && saved.ideas.find((i) => i.text === 'Pull permit').next, 'plan_project save: purpose, principles, outcome, ideas, preview');
  let bad = ''; try { await tool('plan_project', { project: pj.id, action: 'save', ideas: [{ text: 'x', where: 'Nowhere' }] }); } catch (e) { bad = e.message; }
  assert(/isn't a group/.test(bad), 'plan_project: unknown group is an error');
  const made = await tool('plan_project', { project: pj.id, action: 'create' });
  assert(made.created.actions === 6 && db.tasks.some((t) => t.title === 'Permits' && t.steps_in_order) && made.project.outcome === 'Final inspection passed' && made.project.principles.length === 2, 'plan_project create');
  const twice = await call('tools/call', { name: 'plan_project', arguments: { project: pj.id, action: 'create' } });
  assert(twice.body.result.isError && /already created/.test(twice.body.result.content[0].text), 'can’t create twice');
  const un = await tool('plan_project', { project: pj.id, action: 'undo' });
  assert(un.undone.tasks_dropped === 6 && db.tasks.filter((t) => t.project_id === pj.id && !t.dropped_at).length === 0, 'plan_project undo drops what it made');
}
// ---------- capture from anywhere, BCC → Waiting For ----------
{
  const CAP = 'tt_' + 'c'.repeat(32);
  db.api_tokens.push({ id: 'cap1', user_id: UID, token_hash: createHash('sha256').update(CAP).digest('hex'), scope: 'capture' });
  const cap = async (body, { token = CAP, type = 'application/json' } = {}) => {
    const r = await worker.fetch(new Request('https://mcp.todotooling.com/capture', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': type }, body: type === 'application/json' ? JSON.stringify(body) : body }), env, ctx);
    return { status: r.status, body: await r.json() };
  };
  const c1 = await cap({ text: 'Order two more cases of PEX elbows' });
  const t = db.tasks.find((x) => x.id === c1.body.id);
  assert(c1.status === 200 && /Captured ✓/.test(c1.body.message) && t.in_inbox && t.title === 'Order two more cases of PEX elbows' && t.source === 'capture', '/capture: text → Inbox item');
  const cg = await cap({ title: 'Price a second trailer', gain: 'Two crews on Fridays' });
  const cgt = await cap({ text: 'Price a van rack → no more ladder runs\nGain: ignored when the title has one' });
  const cgl = await cap({ text: 'Call the bank\nGain: lower rate on the truck loan\nask for Sam' });
  assert(db.tasks.find((x) => x.id === cg.body.id).gain === 'Two crews on Fridays' && db.tasks.find((x) => x.id === cgt.body.id).gain === 'no more ladder runs' && db.tasks.find((x) => x.id === cgt.body.id).title === 'Price a van rack'
    && db.tasks.find((x) => x.id === cgl.body.id).gain === 'lower rate on the truck loan' && db.tasks.find((x) => x.id === cgl.body.id).notes === 'ask for Sam' && !cg.body.fits, '/capture: gain field, "Idea → gain", or a Gain: line (and a capture key reads nothing back)');
  const c2 = await cap({ text: 'https://www.rheem.com/tankless-spec' });
  assert(db.tasks.find((x) => x.id === c2.body.id).title === 'rheem.com/tankless-spec' && db.tasks.find((x) => x.id === c2.body.id).notes.includes('https://www.rheem.com/tankless-spec'), '/capture: a shared link becomes a readable title, link in notes');
  const c3 = await cap({ text: 'Receipt: Home Depot $214', files: [{ name: 'receipt.jpg', mime: 'image/jpeg', base64: btoa('jpegbytes') }] });
  assert(c3.body.attachments === 1 && db.attachments.some((a) => a.task_id === c3.body.id && a.name === 'receipt.jpg' && a.mime === 'image/jpeg'), '/capture: photo attached');
  const fd = new FormData(); fd.append('text', 'Tankless spec sheet'); fd.append('file', new Blob(['%PDF'], { type: 'application/pdf' }), 'spec.pdf');
  const c4r = await worker.fetch(new Request('https://mcp.todotooling.com/capture', { method: 'POST', headers: { Authorization: `Bearer ${CAP}` }, body: fd }), env, ctx);
  const c4 = await c4r.json();
  assert(c4.ok && db.attachments.some((a) => a.task_id === c4.id && a.name === 'spec.pdf'), '/capture: multipart form with a file (Share sheet)');
  const plain = await worker.fetch(new Request('https://mcp.todotooling.com/capture', { method: 'POST', headers: { Authorization: `Bearer ${CAP}`, 'Content-Type': 'text/plain' }, body: 'Call the inspector\nabout Tuesday' }), env, ctx);
  const pj = await plain.json();
  assert(db.tasks.find((x) => x.id === pj.id).title === 'Call the inspector' && db.tasks.find((x) => x.id === pj.id).notes === 'about Tuesday', '/capture: plain text, first line is the title');
  const imgR = await worker.fetch(new Request('https://mcp.todotooling.com/capture', { method: 'POST', headers: { Authorization: `Bearer ${CAP}`, 'Content-Type': 'image/jpeg' }, body: new Uint8Array([255, 216, 255, 224]) }), env, ctx);
  const img = await imgR.json();
  assert(/^Photo · \d{1,2}:\d{2} [AP]M$/.test(img.title) && db.attachments.some((a) => a.task_id === img.id && a.mime === 'image/jpeg' && a.name === 'Photo.jpg'), '/capture: a photo from the Share sheet (raw body) → "Photo · 3:42 PM" with the photo');
  const nT = db.tasks.length;
  const test = await cap({ text: 'Test from Settings', test: true });
  assert(test.body.test && db.tasks.length === nT, '/capture test: checks the key, adds nothing');
  assert((await cap({ text: 'x' }, { token: 'tt_' + 'z'.repeat(32) })).status === 401, '/capture: unknown key refused');
  const geo = 'tt_' + 'g'.repeat(32); db.api_tokens.push({ id: 'geo9', user_id: UID, token_hash: createHash('sha256').update(geo).digest('hex'), scope: 'geo' });
  assert((await cap({ text: 'x' }, { token: geo })).status === 401, '/capture: a location key can’t capture');
  const mcpWithCap = await call('tools/list', {}, CAP);
  assert(mcpWithCap.status === 401, 'a capture key can’t use MCP (read or change anything)');

  // Email: BCC'd (the Inbox isn't in To) → Waiting For on the To person.
  const { followTag, nameFor } = await import('./src/capture.js');
  const fri = followTag('Signed change order [fri]', new Date('2026-09-23T15:00:00Z'), 'America/Chicago');
  assert(fri.subject === 'Signed change order' && fri.days === 2 && followTag('Quote [3d]').days === 3 && followTag('Quote [2w]').days === 14 && followTag('No tag').days === null, 'follow-up tags: [fri], [3d], [2w]');
  assert(nameFor({ address: 'jodi.park@parkhomes.com' }) === 'Jodi Park' && nameFor({ name: 'Hiro Tanaka', address: 'h@x.com' }) === 'Hiro Tanaka', 'names from addresses');
  const rawTo = (to, subject, body, extra = []) => ['From: Robert <owner@example.com>', `To: ${to}`, ...extra, `Subject: ${subject}`, 'Date: Wed, 23 Sep 2026 10:00:00 -0500', 'Content-Type: text/plain; charset=utf-8', '', body].join('\r\n');
  const send = async (raw) => { const m = { from: 'owner@example.com', to: 'inbox@todotooling.com', raw, headers: new Headers({ 'arc-authentication-results': 'dkim=pass header.d=douglasmining.com; dmarc=pass' }), rejected: null, setReject(r) { this.rejected = r; } }; await worker.email(m, env); return m; };
  const n0 = db.tasks.length;
  const bcc = await send(rawTo('Jodi Park <jodi@parkhomes.com>, Hiro <hiro@example.com>', 'Re: Signed change order [3d]', 'Hi Jodi, can you sign and send back the change order?'));
  const w = db.tasks[db.tasks.length - 1];
  const jodiP = db.people.find((p) => p.email === 'jodi@parkhomes.com');
  assert(!bcc.rejected && db.tasks.length === n0 + 1 && w.title === 'Signed change order' && w.waiting_on === jodiP.id && !w.in_inbox && w.follow_up_at && w.delegated_at, 'BCC to the Inbox → Waiting For on the To person, tag stripped');
  assert(jodiP.added_via === 'email' && jodiP.name === 'Jodi Park' && w.notes.includes('Emailed Jodi Park <jodi@parkhomes.com>') && w.notes.includes('Also to: Hiro'), 'the person is created from the email, others noted');
  assert(db.task_contacts.some((c) => c.task_id === w.id && c.kind === 'ask' && c.via === 'email' && c.person_id === jodiP.id && c.user_id === UID), 'the email is logged as the ask, by email');
  const days = Math.round((Date.parse(w.follow_up_at) - Date.now()) / 86400000);
  assert(days >= 2 && days <= 3, 'follow-up from the [3d] tag');
  await send(rawTo('Jodi Park <jodi@parkhomes.com>', 'Permit copy', 'Can you send the permit copy?'));
  const w2 = db.tasks[db.tasks.length - 1];
  assert(w2.waiting_on === jodiP.id && db.people.filter((p) => p.email === 'jodi@parkhomes.com').length === 1, 'the same person is reused by email');
  const d2 = Math.round((Date.parse(w2.follow_up_at) - Date.now()) / 86400000);
  assert(d2 >= 6 && d2 <= 7, 'no tag: the default follow-up (a week)');
  await send(rawTo('Hiro <hiro@example.com>', 'Quote', 'x', ['Cc: inbox@todotooling.com']));
  assert(db.tasks[db.tasks.length - 1].waiting_on === db.people.find((p) => p.email === 'hiro@example.com').id, 'CC works too');
  await send(rawTo('inbox@todotooling.com', 'Buy a trailer lock', 'x'));
  assert(db.tasks[db.tasks.length - 1].in_inbox && !db.tasks[db.tasks.length - 1].waiting_on, 'sent To the Inbox: an Inbox item as before');
  const mp = ['From: Robert <owner@example.com>', 'To: Jodi Park <jodi@parkhomes.com>', 'Subject: Change order to sign', 'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary="b1"', '',
    '--b1', 'Content-Type: text/plain; charset=utf-8', '', 'Attached.', '--b1', 'Content-Type: application/pdf; name="co.pdf"', 'Content-Disposition: attachment; filename="co.pdf"', 'Content-Transfer-Encoding: base64', '', btoa('%PDF-1.4 change order'), '--b1--', ''].join('\r\n');
  await send(mp);
  const wa = db.tasks[db.tasks.length - 1];
  assert(wa.waiting_on && db.attachments.some((a) => a.task_id === wa.id && a.name === 'co.pdf' && a.mime === 'application/pdf'), 'email attachments are saved to the item');
}
// ---------- Schedule it, the calendar feed, checklists ----------
{
  const day = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const est = await tool('capture', { title: 'Write the Smith estimate', project: 'Smith bathroom remodel', estimate_minutes: 90 });
  const sch = await tool('update_task', { id: est.id, schedule: `${day}T10:30` });
  const row = db.tasks.find((t) => t.id === est.id);
  assert(sch.scheduled.at === `${day}T10:30` && sch.scheduled.minutes === 90 && row.planned_at === row.scheduled_at, 'update_task schedule: local time, length from the estimate, also planned');
  let bad = ''; try { await tool('update_task', { id: est.id, schedule: 'tomorrow 3pm' }); } catch (e) { bad = e.message; }
  assert(/YYYY-MM-DDTHH:MM/.test(bad), 'schedule format checked');
  const fc = await tool('forecast', { days: 3 });
  assert(fc.days[day].scheduled.some((t) => t.id === est.id) && !fc.days[day].planned.some((t) => t.id === est.id), 'forecast lists it under scheduled for that day');
  // The feed.
  const FEED = 'tt_' + 'f'.repeat(32);
  db.api_tokens.push({ id: 'feed1', user_id: UID, token_hash: createHash('sha256').update(FEED).digest('hex'), scope: 'feed' });
  const fr = await worker.fetch(new Request(`https://mcp.todotooling.com/feed/${FEED}.ics`), env, ctx);
  const ics = await fr.text();
  assert(fr.status === 200 && fr.headers.get('content-type').startsWith('text/calendar') && ics.includes('BEGIN:VCALENDAR') && ics.includes(`UID:${est.id}@todotooling.com`) && ics.includes('SUMMARY:Write the Smith estimate') && ics.includes('X-WR-CALNAME:Todo Tooling'), 'feed: scheduled actions as events');
  const dt = ics.match(/DTSTART:(\d{8}T\d{6}Z)/)[1]; const de = ics.match(/DTEND:(\d{8}T\d{6}Z)/)[1];
  const toMs = (x) => Date.UTC(+x.slice(0, 4), +x.slice(4, 6) - 1, +x.slice(6, 8), +x.slice(9, 11), +x.slice(11, 13));
  assert((toMs(de) - toMs(dt)) === 90 * 60000, 'feed: event length is the time block');
  assert((await worker.fetch(new Request(`https://mcp.todotooling.com/feed/tt_${'x'.repeat(32)}.ics`), env, ctx)).status === 404, 'feed: unknown or reset link → 404');
  const CAPK = 'tt_' + 'c'.repeat(32);
  assert((await worker.fetch(new Request(`https://mcp.todotooling.com/feed/${CAPK}.ics`), env, ctx)).status === 404, 'feed: a capture key can’t read the feed');
  await tool('update_task', { id: est.id, schedule: null });
  assert(!db.tasks.find((t) => t.id === est.id).scheduled_at, 'unschedule');
  // Checklists.
  const ck = await tool('save_checklist', { name: 'Month-end close', items: ['# Money in', 'Invoice every finished job', 'Chase anything 30+ days', '# Money out', 'Reconcile the card'] });
  assert(ck.items === 3 && ck.sections.join() === 'Money in,Money out' && ck.complete_action, 'save_checklist with sections');
  const me = await tool('capture', { title: 'Month-end close', repeat: { every: 1, unit: 'month' } });
  await tool('save_checklist', { id: 'Month-end close', attach_to: me.id });
  assert(db.tasks.find((t) => t.id === me.id).checklist_id === ck.id, 'attach to an action');
  const r1 = await tool('run_checklist', { checklist: 'Month-end close', task: me.id, tick: ['Invoice every finished job', 2] });
  assert(r1.ticked === 2 && r1.of === 3 && r1.items[0].done && !r1.items[2].done && !r1.finished, 'run_checklist ticks by text or number');
  const rn = await tool('run_checklist', { checklist: 'Month-end close', task: me.id, notes: { 'Invoice every finished job': 'All six sent.', 3: '' } });
  const openRun = db.checklist_runs.find((r) => r.task_id === me.id && !r.finished_at);
  assert(rn.items[0].note === 'All six sent.' && !rn.items[2].note && openRun && Object.values(openRun.notes || {}).join() === 'All six sent.' && rn.ticked === 2, 'run_checklist notes: a line per item, kept with the run, ticks untouched');
  const ck2 = await tool('save_checklist', { name: 'Sharpen the saw', items: ['Mental', 'Spiritual'], reflect: true, complete_action: false });
  assert(ck2.reflect === true && !ck2.complete_action, 'save_checklist reflect: a reflection checklist');
  await tool('save_checklist', { id: ck2.id, archived: true }); // out of the way of the counts below
  const r2 = await tool('run_checklist', { checklist: 'Month-end close', task: me.id, tick: ['reconcile'] });
  assert(r2.finished && r2.action_completed && db.tasks.find((t) => t.id === me.id).completed_at, 'last tick finishes the run and completes the action');
  const lc = await tool('list_checklists', {});
  assert(lc.checklists[0].last_run && lc.checklists[0].last_run.ticked === 3, 'list_checklists shows the last run');
  const solo = await tool('run_checklist', { checklist: ck.id });
  assert(solo.ticked === 0 && solo.items.length === 3, 'a new run starts fresh');
  await tool('save_checklist', { id: ck.id, archived: true });
  assert(db.checklists.find((c) => c.id === ck.id).archived_at && (await tool('list_checklists', {})).checklists.length === 0, 'checklists archive, not delete');
}
// ---------- daily review ----------
{
  const b = await tool('daily_review', {});
  assert(b.day && !b.started && b.must_dos && typeof b.must_dos.inbox_count === 'number' && Array.isArray(b.suggestions) && b.suggestions.every((x) => Array.isArray(x.why)), 'daily_review briefing: calendar, must-dos, suggestions with reasons');
  const picks = b.suggestions.slice(0, 4).map((x) => x.id);
  const f = await tool('daily_review', { action: 'focus', ids: picks });
  assert(f.focus.length === Math.min(6, picks.length) && db.daily_reviews.length === 1 && db.daily_reviews[0].focus.length === f.focus.length, 'focus: up to 6 saved for today');
  const p0 = db.tasks.find((t) => t.id === f.focus[0].id);
  assert(p0.planned_at && Math.abs(Date.parse(p0.planned_at) - Date.now()) < 24 * 3600e3, 'focus items are planned today');
  const st = await tool('daily_review', { action: 'start' });
  assert(st.started && db.daily_reviews[0].started_at, 'start marks the day started');
  await tool('update_task', { id: f.focus[0].id, status: 'completed' });
  const w = await tool('daily_review', { action: 'wrapup' });
  assert(w.done === 1 && w.focus.length === f.focus.length && w.tomorrow.day, 'wrapup: what got done, tomorrow at a glance');
  const rest = w.focus.filter((x) => !x.done);
  const c = await tool('daily_review', { action: 'carry', carry: rest.map((x, i) => ({ id: x.id, to: i === 0 ? 'tomorrow' : 'drop' })) });
  if (rest[0]) { const t = db.tasks.find((x) => x.id === rest[0].id); assert(Date.parse(t.planned_at) > Date.now() && !t.scheduled_at, 'carry: tomorrow'); }
  if (rest[1]) assert(db.tasks.find((x) => x.id === rest[1].id).dropped_at, 'carry: drop (not delete)');
  const sd = await tool('daily_review', { action: 'shutdown' });
  assert(sd.shut_down && db.daily_reviews[0].shutdown_at, 'shutdown closes the day');
  // Morning reminder: off by default; when on, once, weekdays, not after starting.
  const { sendDailyReminders } = await import('./src/reminders.js');
  const calls = []; const settings = [{ user_id: 'u9', daily_minutes: 420, daily_weekdays_only: true, daily_notified_at: null, timezone: 'America/Chicago' }]; let started = [];
  const fake = async (path, opts = {}) => { calls.push([opts.method || 'GET', path, opts.body]); if (path.startsWith('user_settings?daily_notify')) return settings; if (path.startsWith('daily_reviews')) return started; return []; };
  const thu730 = new Date('2026-09-24T12:30:00Z'); // Thu 7:30 in Chicago
  assert(await sendDailyReminders(env, fake, thu730) === 1 && calls.some(([m, p2, bd]) => m === 'POST' && p2 === 'push_log' && bd.kind === 'daily'), 'daily reminder at the user\'s time');
  settings[0].daily_notified_at = thu730.toISOString();
  assert(await sendDailyReminders(env, fake, new Date(thu730.getTime() + 30 * 60000)) === 0, 'once a day');
  settings[0].daily_notified_at = null;
  assert(await sendDailyReminders(env, fake, new Date('2026-09-26T12:30:00Z')) === 0, 'weekdays only: not on Saturday');
  started = [{ id: 'x' }];
  assert(await sendDailyReminders(env, fake, thu730) === 0, 'not if the day was already started');
}
// ---------- a person's own tag: "Waiting : Name", made with them, following a rename ----------
{
  const t1 = await tool('save_person', { name: 'Taunya', email: 'taunya@clickplumbing.com' });
  const g = db.tags.find((x) => x.id === t1.tag_id);
  const parent = g && db.tags.find((x) => x.id === g.parent_id);
  assert(g && g.name === 'Taunya' && parent && /^waiting$/i.test(parent.name), 'a new person gets "Waiting : Name", made for them');
  const t2 = await tool('save_person', { id: t1.id, name: 'Taunya Reyes' });
  assert(t2.tag_id === t1.tag_id && db.tags.find((x) => x.id === t1.tag_id).name === 'Taunya Reyes', 'the tag follows a rename');
  const t3 = await tool('save_person', { name: 'Nobody Tagged', tag: null });
  assert(t3.tag_id === null, 'tag: null keeps a person without one');
  const t4 = await tool('save_person', { name: 'Chris', tag: 'Waiting : Chris O' });
  assert(db.tags.find((x) => x.id === t4.tag_id).name === 'Chris O', 'a tag named for them is made if it does not exist');
}
// ---------- sort by a tag group (Revenue › Maintenance › Relevance), and a child's place in it ----------
{
  const mk = (id, name, parent_id, sort, created_at) => ({ id, user_id: UID, name, parent_id, sort, created_at, status: 'active', place_id: null, location_trigger: null, location_radius_m: null });
  db.tags.push(mk('bk', 'Bucket', null, 50, '2026-10-01T00:00:00Z'), mk('bk1', 'Revenue', 'bk', 0, '2026-10-01T00:00:01Z'), mk('bk2', 'Maintenance', 'bk', 0, '2026-10-01T00:00:02Z'), mk('bk3', 'Relevance', 'bk', 0, '2026-10-01T00:00:03Z'));
  const open = db.tasks.filter((t) => !t.completed_at && !t.dropped_at && !t.parent_id && t.project_id).slice(0, 3);
  const [rel, viaProject, maint] = open;
  db.task_tags.push({ task_id: rel.id, tag_id: 'bk3', user_id: UID }, { task_id: maint.id, tag_id: 'bk2', user_id: UID });
  db.project_tags.push({ project_id: viaProject.project_id, tag_id: 'bk1', user_id: UID });
  const sorted = await tool('list_tasks', { sort_by_tag_group: 'Bucket', limit: 500 });
  const at = (id) => sorted.items.findIndex((x) => x.id === id);
  assert(at(viaProject.id) < at(maint.id) && at(maint.id) < at(rel.id) && /Revenue › Maintenance › Relevance/.test(sorted.note), 'list_tasks sort_by_tag_group: Revenue (via its project) › Maintenance › Relevance');
  const untagged = sorted.items.filter((x) => ![rel.id, viaProject.id, maint.id].includes(x.id) && x.project_id !== viaProject.project_id);
  assert(untagged.every((x) => sorted.items.indexOf(x) > at(rel.id)), 'cards with none of the group come last');
  let err = null; try { await tool('list_tasks', { sort_by_tag_group: 'Nope' }); } catch (e) { err = e.message; }
  assert(/no tag group/i.test(err || ''), 'an unknown group says so');
  const moved = await tool('update_tag', { tag: 'Bucket : Relevance', position: 1 });
  const order = db.tags.filter((t) => t.parent_id === 'bk').sort((x, y) => x.sort - y.sort).map((t) => t.name);
  assert(moved.id === 'bk3' && order.join() === 'Relevance,Revenue,Maintenance', 'update_tag position renumbers the group');
  const again = await tool('list_tasks', { sort_by_tag_group: 'bk', limit: 500 });
  assert(again.items.findIndex((x) => x.id === rel.id) < again.items.findIndex((x) => x.id === viaProject.id), 'the new order sorts lists');
}
// ---------- Six (the Ivy Lee list) ----------
{
  const s0 = await tool('six', {});
  const today = s0.day; // the user's day, as the tool sees it
  const shift = (day, n) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const yest = shift(today, -1); const tmr = shift(today, 1);
  const chi = (iso) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: (db.user_settings[0] && db.user_settings[0].timezone) || 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(iso)).map((x) => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}`; };
  const todayRow = db.daily_reviews.find((r) => r.day === today) || { focus: [] }; // from the daily review above
  const openIds = db.tasks.filter((t) => !t.completed_at && !t.dropped_at && !t.parent_id && !t.in_inbox && !t.daily && !(todayRow.focus || []).includes(t.id)).map((t) => t.id);
  const doneId = db.tasks.find((t) => t.completed_at).id;
  const y = [openIds[0], openIds[1]];
  db.daily_reviews.push({ id: id(), user_id: UID, day: yest, focus: [y[0], doneId, y[1]], carried: [], carried_at: null, started_at: null, shutdown_at: null });
  assert(s0.which === 'today' && s0.count === (todayRow.focus || []).length && s0.limit === 6 && s0.suggestions && Array.isArray(s0.suggestions.next) && Array.isArray(s0.suggestions.due), 'six status: today\'s list, with suggestions');
  { // picks: the cards to offer for the free places, each with its reason as one sentence (js/six-suggest.js)
    const pk = s0.suggestions.picks; const free0 = 6 - s0.count;
    const tmrList = (db.daily_reviews.find((r) => r.day === tmr && r.user_id === UID) || {}).focus || [];
    assert(Array.isArray(pk) && pk.length >= 1 && pk.length <= free0 && pk.every((x) => x.id && x.title && /\.$/.test(x.why) && x.action && x.fact && x.why.includes(x.action) && x.why.includes(x.fact)), 'six status picks: up to the free places, each with why, action and fact');
    assert(pk.every((x) => { const t = db.tasks.find((k) => k.id === x.id); return t && t.user_id === UID && !t.completed_at && !t.dropped_at && !t.in_inbox && !t.daily && !(todayRow.focus || []).includes(x.id) && !tmrList.includes(x.id); }) && new Set(pk.map((x) => x.id)).size === pk.length, 'six status picks: open cards of the owner, none on a list already');
    const late = db.tasks.find((t) => t.id === pk[0].id);
    const dueFirst = db.tasks.some((t) => t.user_id === UID && pk.some((x) => x.id === t.id) && t.due_at && t.due_at < new Date().toISOString());
    assert(!dueFirst || /due/.test(pk[0].why), `six status picks: an overdue card comes first and says so (${pk[0].why})`);
    assert(late && pk[0].why === pk[0].why.trim() && pk[0].why.split('. ').length === 1, 'six status picks: one short sentence');
    const pk2 = (await tool('six', { skip: pk.map((x) => x.id) })).suggestions.picks;
    const pk3 = (await tool('six', { skip: [...pk, ...pk2].map((x) => x.id) })).suggestions.picks;
    assert(pk2.length >= 1 && !pk2.some((x) => pk.some((y) => y.id === x.id)) && !pk3.some((x) => [...pk, ...pk2].some((y) => y.id === x.id)) && pk2.every((x) => x.why && x.action && x.fact), 'six status skip: the next best cards, never one already offered');
  }
  const c = await tool('six', { action: 'carry' });
  assert(c.carried_over.join() === y.join() && c.items[0].id === y[0] && c.items[0].carried_over && c.items[0].rank === 1 && c.now === y[0], 'carry: yesterday\'s open leftovers come first, the done one stays behind');
  assert((await tool('six', { action: 'carry' })).count === c.count, 'carrying again changes nothing');
  const ty = db.tasks.find((t) => t.id === y[0]);
  assert(ty.planned_at && chi(ty.planned_at) === today, 'carried cards are planned today');
  const u = await tool('six', { action: 'undo_carry' });
  assert(!u.carried_over && !u.items.some((x) => x.id === y[0]) && db.daily_reviews.find((r) => r.day === today).carried_at, 'undo_carry takes them off; the day stays marked');
  const free = 6 - u.count;
  const pick = openIds.slice(2, 2 + free + 1);
  let err = null; try { await tool('six', { action: 'add', ids: pick }); } catch (e) { err = e.message; }
  assert(/six is the limit/i.test(err || ''), 'a seventh is refused');
  const ad = await tool('six', { action: 'add', ids: pick.slice(0, free) });
  assert(ad.count === 6 && !ad.suggestions && ad.items[5].id === pick[free - 1] && ad.items[5].rank === 6, 'add: to the end, up to six; no suggestions when full');
  assert(chi(db.tasks.find((t) => t.id === pick[0]).planned_at) === today, 'added cards are planned today');
  const mv = await tool('six', { action: 'move', id: pick[0], to: 'top' });
  assert(mv.items[0].id === pick[0] && mv.now === pick[0], 'move to the top: it is now');
  const mv2 = await tool('six', { action: 'move', id: pick[0], to: '3' });
  assert(mv2.items[2].id === pick[0], 'move to a position');
  const tm = await tool('six', { action: 'tomorrow', id: pick[0] });
  assert(tm.which === 'tomorrow' && tm.count === 1 && tm.items[0].id === pick[0] && !tm.now && db.daily_reviews.find((r) => r.day === today).focus.length === 5, 'tomorrow: off today, onto tomorrow\'s list; no "now" tomorrow');
  assert(chi(db.tasks.find((t) => t.id === pick[0]).planned_at) === tmr, 'planned tomorrow');
  const bk = await tool('six', { action: 'today', id: pick[0] });
  assert(bk.which === 'today' && bk.count === 6 && bk.items[5].id === pick[0], 'today: back on today\'s list, at the end');
  const dropT = db.tasks.find((t) => t.id === pick[1]); dropT.dropped_at = new Date().toISOString();
  const dr = await tool('six', {});
  const dItem = dr.items.find((x) => x.id === pick[1]);
  assert(dItem && dItem.dropped === true && dItem.done === false && dr.now !== pick[1], 'a dropped card stays on the list as dropped, not done, and is never now');
  dropT.dropped_at = null;
  const rm = await tool('six', { action: 'remove', id: pick[0] });
  assert(rm.count === 5 && rm.suggestions && !rm.items.some((x) => x.id === pick[0]), 'remove: off the list, suggestions back');
  const st = await tool('settings', { action: 'set', six_evening_time: '17:30' });
  assert(st.six_evening_time === '17:30' && db.user_settings[0].six_evening_minutes === 1050, 'settings: the evening hour');
}
// ---------- quarterly and yearly horizon reviews ----------
{
  const { bigReviewsDue } = await import('../js/whatnow.js');
  const now = new Date('2026-09-24T12:00:00Z');
  const old = '2025-01-01T00:00:00Z'; const recent = '2026-09-01T00:00:00Z';
  const b1 = bigReviewsDue({ settings: { purpose: 'Build things that last', purpose_read_at: old, vision: '', horizons_quarter_at: null }, areas: [{ id: 'a', created_at: old }], goals: [{ id: 'g', status: 'active', created_at: old, target_date: '2026-06-30', area_id: 'a' }], projects: [{ id: 'p', status: 'active' }], now });
  assert(b1.yearly.join() === 'purpose' && b1.quarterly && b1.lateGoals.length === 1 && b1.areasNoGoal.length === 0 && b1.looseProjects.length === 1, 'bigReviewsDue: yearly read only for written text; quarterly a quarter after setup; late goals; loose projects');
  const b2 = bigReviewsDue({ settings: { purpose: 'x', purpose_read_at: recent, horizons_quarter_at: recent }, areas: [{ id: 'a', created_at: old }], goals: [], projects: [], now });
  assert(!b2.yearly.length && !b2.quarterly && b2.areasNoGoal.length === 1, 'not due right after doing them; areas with no goal noted');
  const b3 = bigReviewsDue({ settings: {}, areas: [{ id: 'a', created_at: recent }], goals: [], projects: [], now });
  assert(!b3.quarterly && !b3.yearly.length, 'not due right after setting up areas; nothing unwritten is due');
  const h = await tool('list_horizons', {});
  assert(h.reviews_due, 'list_horizons reports reviews due');
  let bad = ''; try { await tool('save_horizon', { kind: 'quarterly' }); } catch (e) { bad = e.message; }
  assert(/read: true/.test(bad), 'quarterly check-in needs read: true');
  const q = await tool('save_horizon', { kind: 'quarterly', read: true });
  assert(q.saved.includes('horizons_quarter_at') && db.user_settings.find((x) => x.user_id === UID).horizons_quarter_at, 'save_horizon quarterly records the check-in');
}
// ---------- Settle in (settle_import) and paged reads ----------
{
  const ago = (d) => new Date(Date.now() - d * 86400000).toISOString();
  db.imports.push({ id: 'imS', user_id: UID, source: 'omnifocus', counts: { tasks: 1210, projects: 2 }, settle: {}, created_at: ago(0), undone_at: null });
  db.projects.push({ id: 'pS1', user_id: UID, name: 'Huge list', status: 'active', folder_id: null, import_id: 'imS', next_review_at: null, sort: 1, created_at: ago(900) });
  db.projects.push({ id: 'pS2', user_id: UID, name: 'Small one', status: 'on_hold', folder_id: null, import_id: 'imS', next_review_at: ago(-30), sort: 2, created_at: ago(900) });
  const T0 = { user_id: UID, notes: '', parent_id: null, in_inbox: false, flagged: false, due_at: null, defer_at: null, planned_at: null, scheduled_at: null, repeat_rule: null, completed_at: null, dropped_at: null, import_id: 'imS' };
  for (let i = 0; i < 1200; i++) db.tasks.push({ ...T0, id: `stk${i}`, title: `Backlog ${i}`, project_id: 'pS1', sort: i, created_at: ago(i < 30 ? 5 + i / 1000 : 800), updated_at: ago(i < 30 ? 5 + i / 1000 : 800) }); // stk0 is the newest
  db.tasks.push({ ...T0, id: 'stOld', title: 'Ancient', project_id: 'pS2', created_at: ago(2000), updated_at: ago(2000) });
  db.tasks.push({ ...T0, id: 'stDue', title: 'Overdue bill', project_id: 'pS2', due_at: ago(10), created_at: ago(5), updated_at: ago(5) });
  db.tasks.push({ ...T0, id: 'stFlag', title: 'Flag me', project_id: 'pS2', flagged: true, created_at: ago(5), updated_at: ago(5) });
  const st = await tool('settle_import', { import_id: 'imS' });
  assert(st.import_id === 'imS' && st.total_open === 1203, `settle status reads past the 1,000-row page (${st.total_open})`);
  assert(st.old.find((b) => b.bucket === '4y').count === 1 && st.old.find((b) => b.bucket === '2y').count === 1170 && st.big_projects.length === 1 && st.big_projects[0].open === 1200, 'settle status: age buckets and big projects');
  assert(st.overdue.count === 1 && st.flagged.length === 1 && st.reviews_due === 1 && st.projects_to_decide.length === 2 && st.steps.length === 10, 'settle status: overdue, flagged, reviews due (the on-hold one isn’t due yet), projects');
  const before = rpcCalls.length;
  await tool('settle_import', { import_id: 'imS', action: 'apply', choice: 'keep_newest', project: 'pS1', keep: 20 });
  const kc = rpcCalls[before];
  assert(kc.fn === 'settle_apply' && kc.body.batch === 'imS' && kc.body.op === 'someday' && kc.body.args.ids.length === 1180 && !kc.body.args.ids.includes('stk0') && kc.body.owner === UID, 'keep_newest: the 20 most recent stay, the rest → Someday');
  await tool('settle_import', { import_id: 'imS', action: 'apply', choice: 'plan_overdue' });
  const pc = rpcCalls[rpcCalls.length - 1];
  assert(pc.body.op === 'plan' && pc.body.args.ids.join() === 'stDue' && /T\d\d:00:00/.test(pc.body.args.at), 'plan_overdue: planned today at the planned hour');
  await tool('settle_import', { import_id: 'imS', action: 'apply', choice: 'spread_reviews' });
  assert(rpcCalls[rpcCalls.length - 1].body.args.items.length === 1, 'spread_reviews: the due ones');
  await tool('settle_import', { import_id: 'imS', action: 'undo', op_id: 'op1' });
  assert(rpcCalls[rpcCalls.length - 1].fn === 'settle_undo' && rpcCalls[rpcCalls.length - 1].body.op_id === 'op1', 'undo calls settle_undo');
  await tool('settle_import', { import_id: 'imS', action: 'apply', choice: 'mark_step_done', step: 'big' });
  assert(db.imports.find((x) => x.id === 'imS').settle.steps.big, 'mark_step_done keeps progress on the import');
  let e = ''; try { await tool('settle_import', { import_id: 'imS', action: 'apply', choice: 'old_to_someday', bucket: '9y' }); } catch (x) { e = x.message; }
  assert(/bucket/.test(e), 'bad bucket refused');
  const lt = await tool('list_tasks', { project: 'Huge list', limit: 500 });
  assert(lt.count === 500 && lt.items.length === 500, 'explicit limits still apply');
}
// ---------- What do I gain? ----------
{
  const { rankNow } = await import('../js/whatnow.js');
  const base = { completed_at: null, dropped_at: null, created_at: new Date().toISOString(), project_id: 'pw' };
  const rk = rankNow([{ ...base, id: 'a', title: 'No gain' }, { ...base, id: 'b', title: 'With gain', gain: 'Crews never wait' }], { projects: [{ id: 'pw', status: 'active', purpose: 'Project reason' }], goals: [], endOfToday: new Date(Date.now() + 3600e3) });
  assert(rk.items[0].t.id === 'b' && rk.items[0].gain === 'Crews never wait' && rk.items[1].gain === 'Project reason', 'what_now: a stated gain ranks higher and is returned (else the project\'s)');
  const eg = emailToTask({ subject: 'Fwd: Trailer quote → two crews on Fridays', text: 'From the dealer\nGain: run two crews without renting\nThanks' }, 'a@b.c');
  assert(eg.title === 'Trailer quote' && eg.gain === 'run two crews without renting' && !eg.notes.includes('Gain:'), 'email: a Gain: line (over the subject arrow) is the gain, and leaves the notes');
  assert(emailToTask({ subject: 'Trailer quote -> two crews' }, 'a@b.c').gain === 'two crews', 'email: "Idea -> gain" in the subject');
  db.projects.push({ id: 'pG1', user_id: UID, name: 'Fleet and equipment', status: 'active', purpose: 'Trailers and trucks ready so crews never wait', purpose_by: null, folder_id: null, sort: 50, created_at: new Date().toISOString() });
  const c = await tool('capture', { title: 'Get a quote on a second trailer', gain: 'Run two crews on Fridays without renting' });
  const row = db.tasks.find((t) => t.id === c.id);
  assert(row.gain === 'Run two crews on Fridays without renting' && row.gain_by === null && c.gain === row.gain, 'capture saves the user\'s gain as theirs');
  assert(c.fits && c.fits[0].project === 'Fleet and equipment' && c.next, 'capture says which project the gain fits');
  const c2 = await tool('capture', { title: 'Try drone mapping', gain: 'Faster site surveys', gain_suggested: true });
  assert(db.tasks.find((t) => t.id === c2.id).gain_by === 'agent' && c2.gain_suggested, 'a drafted gain is marked as a suggestion');
  const miss = await tool('gains', {});
  assert(miss.actions.every((x) => x.id !== c.id && x.id !== c2.id) && typeof miss.actions_without_gain === 'number' && miss.projects.every((p) => p.id !== 'pG1'), 'gains missing: only items with no gain');
  const plain = await tool('capture', { title: 'Order fittings for Frog Pond' });
  const sug = await tool('gains', { action: 'suggest', items: [{ id: plain.id, kind: 'task', gain: 'Rough-in passes on time' }, { id: c.id, kind: 'task', gain: 'Overwrite attempt' }, { id: c2.id, kind: 'task', gain: 'Better drafted gain' }] });
  assert(sug.saved === 2 && sug.skipped.length === 1 && sug.skipped[0].id === c.id && db.tasks.find((t) => t.id === c.id).gain === 'Run two crews on Fridays without renting', 'suggest never overwrites the user\'s words (replaces its own earlier draft)');
  assert(db.tasks.find((t) => t.id === plain.id).gain_by === 'agent' && db.tasks.find((t) => t.id === c2.id).gain === 'Better drafted gain', 'suggestions saved as Claude suggested');
  await tool('update_task', { id: plain.id, gain: 'Rough-in inspection passes Friday' });
  assert(db.tasks.find((t) => t.id === plain.id).gain_by === null, 'update_task gain without gain_suggested: now the user\'s');
  const pl = await tool('gains', { action: 'place', id: c.id });
  assert(pl.fits.length && pl.fits[0].project_id === 'pG1', 'gains place');
  await tool('update_task', { id: c.id, status: 'completed', gain_met: 'yes' });
  const rep = await tool('gains', { action: 'report' });
  assert(rep.got_it.yes >= 1 && rep.examples.some((x) => x.title === 'Get a quote on a second trailer'), 'gains report: did completed work pay off');
  await tool('update_project', { project: 'pG1', gain: 'Crews never wait for equipment', gain_suggested: true });
  const pg = db.projects.find((p) => p.id === 'pG1');
  assert(pg.purpose === 'Crews never wait for equipment' && pg.purpose_by === 'agent', 'update_project gain = purpose, marked suggested');
}
// ---------- sidebar: pinned perspectives ----------
{
  const made = await tool('create_perspective', { name: 'Quick pins', rules: { match: 'all', rules: [{ type: 'flagged' }] }, pinned: false });
  assert(made.pinned === false && db.perspectives.find((p) => p.name === 'Quick pins').pinned === false, 'create_perspective: pinned false keeps it out of the sidebar');
  const again = await tool('update_perspective', { perspective: made.id, pinned: true });
  assert(again.pinned === true, 'update_perspective: pin it');
}
// ---------- Full Review (full_review) ----------
{
  const U4 = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const W = U4(901); const S1 = U4(902); const M = (i) => U4(1000 + i);
  const ago = (d) => new Date(Date.now() - d * 86400000).toISOString();
  db.projects.push({ id: 'pRM', user_id: UID, name: 'Movies', status: 'active', folder_id: null, import_id: 'imR', sort: 90, created_at: ago(2000) });
  db.projects.push({ id: 'pRE', user_id: UID, name: 'Estate and legacy', status: 'active', folder_id: null, sort: 91, created_at: ago(10) });
  const T0 = { user_id: UID, notes: '', parent_id: null, in_inbox: false, flagged: false, due_at: null, defer_at: null, planned_at: null, repeat_rule: null, completed_at: null, dropped_at: null, import_id: 'imR', gain: '' };
  db.tasks.push({ ...T0, id: W, title: 'Update my will', project_id: null, created_at: ago(1900), updated_at: ago(1900) });
  for (let i = 0; i < 14; i++) db.tasks.push({ ...T0, id: M(i), title: `Movie ${i}`, project_id: 'pRM', created_at: ago(1500 + i), updated_at: ago(1500 + i) });
  db.tasks.push({ ...T0, id: S1, title: 'Fix the gate latch', project_id: null, created_at: ago(1600), updated_at: ago(1600) });
  const st = await tool('full_review', { action: 'start', import_id: 'imR', title: 'Full Review · test' });
  assert(st.queue.cards === 3 && st.queue.first_because_important === 1 && st.queue.groups === 1 && /#full\//.test(st.app_link), 'full_review start: important first, 14 movies as one group, the rest single');
  assert(st.current.task.title === 'Update my will' && /my will/.test(st.current.why_first) && st.progress.total === 3, 'the first card is the important one, and says why');
  const an = await tool('full_review', { action: 'annotate', gain: 'Family is not left guessing', project: 'Estate and legacy', planned: '2026-10-03', note: 'You said this matters more now.' });
  const w = db.tasks.find((t) => t.id === W);
  const item = db.review_items.find((x) => x.task_id === W);
  assert(w.gain === 'Family is not left guessing' && w.project_id === 'pRE' && w.planned_at && item.changed.gain && item.changed.project && item.changed.dates && item.note === 'You said this matters more now.', 'annotate: updates the action, marks what changed (for the live highlight), keeps the note');
  const ses = db.review_sessions.find((x) => x.id === st.session_id);
  assert(ses.agent_seen_at && ses.agent_status === '' && an.current.task.gain === 'Family is not left guessing', 'presence recorded; the card reflects the change');
  const before = rpcCalls.length;
  await tool('full_review', { action: 'decide', decision: 'keep', note: 'Planned for Saturday' });
  const dc = rpcCalls.slice(before).find((c) => c.fn === 'review_decide');
  assert(dc && dc.body.item === item.id && dc.body.decision === 'keep' && dc.body.by === 'agent' && dc.body.owner === UID, 'decide: review_decide as the agent');
  const grp = db.review_items.find((x) => x.kind === 'group');
  await tool('full_review', { action: 'goto', item_id: grp.id });
  await tool('full_review', { action: 'annotate', proposal: { op: 'keep_newest', keep: 5 }, note: 'A watchlist, not actions' });
  assert(grp.grp.proposal.op === 'keep_newest' && grp.grp.proposal.keep === 5 && grp.changed.proposal, 'a group card’s proposal can be changed before the user accepts');
  await tool('full_review', { action: 'prioritize', task_ids: [M(3)] });
  assert(!grp.grp.task_ids.includes(M(3)) && db.review_items.some((x) => x.task_id === M(3) && x.priority && x.sort > grp.sort && x.sort < grp.sort + 1), 'prioritize pulls one out of its group, right after the current card');
  let bad = ''; try { await tool('full_review', { action: 'decide' }); } catch (e) { bad = e.message; }
  assert(/decision is required/.test(bad), 'decide needs a decision');
  // Suggestions: nothing changes until the user Submits in the app.
  const s1 = db.review_items.find((x) => x.task_id === S1);
  await tool('full_review', { action: 'goto', item_id: s1.id });
  await tool('full_review', { action: 'suggest', decision: 'keep', daily: { tier: 'should', weekdays: [1, 3, 5] } });
  const sgDaily = db.review_items.find((x) => x.suggestion && x.suggestion.daily);
  await tool('full_review', { action: 'suggest', decision: 'keep', daily: 'weekly' });
  assert(db.review_items.find((x) => x.id === s1.id).suggestion.daily.every === 'week' && db.review_items.find((x) => x.id === s1.id).suggestion.daily.tier === 'should', 'full_review suggest: daily "weekly" makes a weekly check');
  await tool('full_review', { action: 'suggest', decision: 'keep', daily: 'quarterly' });
  assert(db.review_items.find((x) => x.id === s1.id).suggestion.daily.every === 'quarter' && db.review_items.find((x) => x.id === s1.id).suggestion.daily.tier === 'should', 'full_review suggest: daily "quarterly" makes a quarterly check');
  await tool('full_review', { action: 'suggest', decision: 'keep', daily: 'yearly' });
  assert(db.review_items.find((x) => x.id === s1.id).suggestion.daily.every === 'year', 'full_review suggest: daily "yearly" makes a yearly check');
  await tool('full_review', { action: 'suggest', decision: 'keep', daily: 'monthly' });
  assert(db.review_items.find((x) => x.id === s1.id).suggestion.daily.every === 'month', 'full_review suggest: daily "monthly" makes a monthly check');
  await tool('full_review', { action: 'suggest', decision: 'keep', daily: { tier: 'should', weekdays: [1, 3, 5] } });
  let badDaily = ''; try { await tool('full_review', { action: 'suggest', decision: 'keep', daily: 'sometimes' }); } catch (e) { badDaily = e.message; }
  assert(sgDaily && sgDaily.suggestion.daily.tier === 'should' && sgDaily.suggestion.daily.weekdays.join() === '1,3,5' && /"must".*"should"/.test(badDaily), 'full_review suggest: a suggestion can make the action daily (tier and days checked)');
  { // a suggestion can carry additions to the tech tree
    db.goals.push({ id: 'gTreeHave', user_id: UID, title: 'Own a home outright', kind: 'destination', status: 'active' });
    await tool('full_review', { action: 'suggest', decision: 'keep', tree: { add: [{ title: 'Astronaut', kind: 'destination' }, { title: 'own a home outright', kind: 'destination' }, { title: 'Read the NASA requirements', kind: 'card', project: 'Estate and legacy' }], links: [{ node: 'Astronaut', requires: 'Read the NASA requirements' }, { node: 'Own a home outright', requires: 'Estate and legacy' }] } });
    const tr = s1.suggestion.tree;
    assert(tr && tr.items.length === 4 && !tr.items[0].exists && tr.items[1].exists.id === 'gTreeHave' && tr.items[2].project_id === 'pRE' && tr.items[3].exists.kind === 'project' && tr.links.length === 2 && tr.links[0].node === 0 && tr.links[0].requires === 2 && tr.links[1].node === 1 && tr.links[1].requires === 3, `suggest tree: new items, what is already there reused, links by place (${JSON.stringify(tr)})`);
    assert(!db.goals.some((g) => g.title === 'Astronaut') && db.tree_links.length === 0, 'suggest tree: nothing is made until Submit');
    const no = async (tree, re) => { try { await tool('full_review', { action: 'suggest', decision: 'keep', tree }); return false; } catch (e) { return re.test(e.message); } };
    assert(await no({ add: [{ title: 'A', kind: 'destination' }, { title: 'B', kind: 'goal' }], links: [{ node: 'A', requires: 'B' }, { node: 'B', requires: 'A' }] }, /loop/) && await no({ add: [{ title: 'A', kind: 'project' }] }, /kind is one of/) && await no({ links: [{ node: 'Nobody knows this', requires: 'Estate and legacy' }] }, /not in tree.add/) && await no({ add: [{ title: 'C', kind: 'card' }, { title: 'D', kind: 'goal' }], links: [{ node: 'C', requires: 'D' }] }, /is a card/), 'suggest tree: loops, unknown names and kinds, and a card that would be locked are refused');
    await tool('full_review', { action: 'suggest', decision: 'keep', tree: JSON.stringify({ add: [{ title: 'Astronaut', kind: 'destination' }] }) });
    assert(s1.suggestion.tree.items.length === 1 && await no('not json', /tree is an object/), 'suggest tree: text from a client that sends objects as text is read');
    db.goals = db.goals.filter((g) => g.id !== 'gTreeHave');
  }
  const sg = await tool('full_review', { action: 'suggest', decision: 'keep', title: 'Fix the gate latch before winter', gain: 'Goats stay in', project: 'Estate and legacy', planned: '2026-10-05', flagged: false, add_tags: ['Brand new tag'], note: 'You said before the cold snap' });
  assert(sg.suggested === 1 && s1.suggestion.decision === 'keep' && s1.suggestion.project_id === 'pRE' && s1.suggestion.project_name === 'Estate and legacy' && /^2026-10-05T/.test(s1.suggestion.planned) && s1.suggestion.add_tag_names.includes('Brand new tag') && !s1.suggestion.ahead, 'suggest: resolved and stored on the card');
  assert(db.tasks.find((t) => t.id === S1).title === 'Fix the gate latch' && !db.tasks.find((t) => t.id === S1).gain, 'suggest changes nothing until the user Submits');
  let bad2 = ''; try { await tool('full_review', { action: 'suggest', decision: 'keep', project: 'No such project' }); } catch (e) { bad2 = e.message; }
  assert(/No active project/.test(bad2), 'a suggestion that doesn’t resolve is refused (nothing saved)');
  let bad3 = ''; try { await tool('full_review', { action: 'suggest', decision: 'accept' }); } catch (e) { bad3 = e.message; }
  assert(/decision must be one of/.test(bad3), 'group decisions aren’t allowed on an action card');
  await tool('full_review', { action: 'suggest', decision: 'keep', title: 'Build container site A', steps: ['Cut out the spot', ' ', 'Run power', 'Insulate'], steps_in_order: true });
  assert(s1.suggestion.steps.join('|') === 'Cut out the spot|Run power|Insulate' && s1.suggestion.steps_in_order === true && !db.tasks.some((t) => t.parent_id === S1 && t.title === 'Run power'), 'suggest steps: blanks skipped, in order, nothing added until Submit');
  let bad4 = ''; try { await tool('full_review', { action: 'suggest', decision: 'drop', steps: ['x'] }); } catch (e) { bad4 = e.message; }
  assert(/Steps go with keep or someday/.test(bad4), 'steps only with keep / someday');
  await tool('full_review', { action: 'suggest', decision: 'keep', steps: ['North Pole', { title: 'Kilimanjaro', in_order: true, steps: ['Book the guide', { title: 'Train', steps: ['Weekly long hike', ' '] }] }, { title: 'Everest' }] });
  const ns = s1.suggestion.steps;
  assert(ns[0] === 'North Pole' && ns[1].title === 'Kilimanjaro' && ns[1].in_order === true && ns[1].steps[0] === 'Book the guide' && ns[1].steps[1].steps.join('|') === 'Weekly long hike' && ns[2] === 'Everest', 'suggest steps can nest: plain titles stay strings, objects keep their steps, blanks skipped');
  let bad5 = ''; try { await tool('full_review', { action: 'suggest', decision: 'keep', steps: [{ title: 'A', steps: [{ title: 'B', steps: [{ title: 'C', steps: ['D'] }] }] }] }); } catch (e) { bad5 = e.message; }
  assert(/three levels/.test(bad5), 'a fourth level under the card is refused');
  await tool('full_review', { action: 'suggest', decision: 'keep', checklist: { name: 'Companies check-in', items: ['# Active', 'ARC Equity', 'Rune PBC', '# On hold', 'WYHF'], reflect: true, complete_action: false } });
  const sc = s1.suggestion.checklist;
  assert(sc.name === 'Companies check-in' && sc.items.length === 3 && sc.items[0].section === 'Active' && sc.items[2].section === 'On hold' && sc.items.every((i) => i.id) && sc.reflect && sc.complete_action === false && !db.checklists.some((c) => c.name === 'Companies check-in'), 'suggest checklist: parsed with sections and ids, nothing made until Submit');
  db.checklists.push({ id: 'ckEx', user_id: UID, name: 'Month-end', items: [{ id: 'q', text: 'Invoice' }], reflect: false, archived_at: null });
  await tool('full_review', { action: 'suggest', decision: 'keep', checklist: 'month-end' });
  assert(s1.suggestion.checklist.id === 'ckEx' && s1.suggestion.checklist.count === 1, 'suggest checklist by name: an existing one');
  let bad6 = ''; try { await tool('full_review', { action: 'suggest', decision: 'keep', checklist: 'Nope' }); } catch (e) { bad6 = e.message; }
  let bad7 = ''; try { await tool('full_review', { action: 'suggest', decision: 'drop', checklist: { name: 'X', items: ['a'] } }); } catch (e) { bad7 = e.message; }
  assert(/No checklist called/.test(bad6) && /keep or someday/.test(bad7), 'an unknown checklist, or a checklist with drop, is refused');
  db.checklists.splice(db.checklists.findIndex((c) => c.id === 'ckEx'), 1);
  const notesBefore = db.tasks.find((t) => t.id === S1).notes;
  await tool('full_review', { action: 'suggest', decision: 'keep', title: 'Send to Tom once a year', task_notes: '\r\nThe letter about the land,\r\nand what we agreed.\n\n  Send it every January.\n\n', note: 'Short title, the whole text in the notes' });
  assert(s1.suggestion.task_notes === 'The letter about the land,\nand what we agreed.\n\n  Send it every January.' && s1.suggestion.note === 'Short title, the whole text in the notes' && !('notes' in s1.suggestion) && db.tasks.find((t) => t.id === S1).notes === notesBefore, 'suggest task_notes: line breaks kept, edges trimmed, apart from the reason; nothing changes until Submit');
  await tool('full_review', { action: 'suggest', decision: 'keep', task_notes: 'x'.repeat(7000) });
  assert(s1.suggestion.task_notes.length === 6000, 'suggest task_notes: at most 6000 characters');
  await tool('full_review', { action: 'suggest', decision: 'keep', task_notes: null });
  const sn1 = 'task_notes' in s1.suggestion;
  await tool('full_review', { action: 'suggest', decision: 'keep', task_notes: '  \n ' });
  assert(!sn1 && !('task_notes' in s1.suggestion), 'suggest task_notes: null or blank leaves the notes unchanged');
  await tool('full_review', { action: 'suggest', decision: 'keep', mac_folder: '~/_SYNC/MAGA/_Todo/Gate latch' });
  assert(s1.suggestion.folder === '~/_SYNC/MAGA/_Todo/Gate latch', 'suggest mac_folder');
  await tool('full_review', { action: 'suggest', decision: 'keep', title: 'Fix the gate latch before winter', gain: 'Goats stay in', project: 'Estate and legacy', planned: '2026-10-05', flagged: false, add_tags: ['Brand new tag'], note: 'You said before the cold snap' });
  const st2 = await tool('full_review', { action: 'status' });
  assert(st2.current.suggestion && st2.current.suggestion.note === 'You said before the cold snap', 'status shows the pending suggestion');
  {
    const before3 = rpcCalls.length;
    await tool('full_review', { action: 'submit' });
    const ap = rpcCalls.slice(before3).find((c) => c.fn === 'review_apply');
    assert(ap && ap.body.item === s1.id && ap.body.owner === UID, 'submit: review_apply on the current card, like the app\'s Submit');
    const sub = db.review_items.find((x) => x.id === s1.id);
    const saved = sub.suggestion; sub.suggestion = null;
    let bad5 = ''; try { await tool('full_review', { action: 'submit' }); } catch (e) { bad5 = e.message; }
    assert(/No suggestion/.test(bad5), 'submit: refuses a card with nothing suggested');
    sub.suggestion = saved;
  }
  const up = await tool('full_review', { action: 'upcoming', count: 3 });
  assert(Array.isArray(up.cards), 'upcoming: the next cards in one go');
  const nextTask = db.review_items.find((x) => x.kind === 'task' && x.status === 'pending' && x.id !== s1.id && x.task_id !== W);
  if (nextTask) {
    const ah = await tool('full_review', { action: 'suggest', items: [{ item_id: nextTask.id, decision: 'someday', task_notes: 'Seen the trailer.\nAsk Sam first.', note: 'Like the other movies' }] });
    assert(ah.items[0].ahead === true && nextTask.suggestion.ahead === true, 'drafted ahead: marked as such');
    assert(nextTask.suggestion.task_notes === 'Seen the trailer.\nAsk Sam first.', 'suggest items [...]: task_notes on each card');
  }
  { // Keep Claude ahead: the app's box, reported by status, settable here, cheap to check
    const wasOn = ses.current_item; // the last card: start from the first one still to do, so there are cards ahead
    const curRow = db.review_items.filter((x) => x.session_id === st.session_id && x.status === 'pending').sort((x, y) => x.sort - y.sort)[0];
    await tool('full_review', { action: 'goto', item_id: curRow.id });
    const later = () => db.review_items.filter((x) => x.session_id === st.session_id && x.status === 'pending' && x.sort > curRow.sort).sort((x, y) => x.sort - y.sort).slice(0, 10);
    const waiting = (x) => x.suggestion && !x.suggestion.applied_at;
    const off = await tool('full_review', { action: 'status' });
    assert(off.draft_ahead && off.draft_ahead.on === false && off.draft_ahead.missing === undefined, 'status: draft_ahead off says only that');
    let badA = ''; try { await tool('full_review', { action: 'ahead' }); } catch (e) { badA = e.message; }
    const on = await tool('full_review', { action: 'ahead', on: true });
    const want = later().filter((x) => !waiting(x)).map((x) => x.id);
    assert(/on: true or false/.test(badA) && ses.draft_ahead === true && on.draft_ahead.on === true && on.draft_ahead.cards === later().length && later().length >= 1
      && on.draft_ahead.missing.join() === want.join() && on.draft_ahead.drafted === later().length - want.length && !on.draft_ahead.missing.includes(curRow.id) && /upcoming/.test(on.draft_ahead.next),
      `ahead on: the switch is saved and status lists the next cards with no suggestion, never the current one (${on.draft_ahead.drafted} of ${on.draft_ahead.cards} drafted)`);
    if (want.length) {
      const target = db.review_items.find((x) => x.id === want[0]);
      await tool('full_review', { action: 'suggest', items: [{ item_id: target.id, decision: target.kind === 'group' ? 'accept' : 'someday' }] });
      const real = globalThis.fetch; let calls = 0; globalThis.fetch = (u, ...x) => { calls += 1; return real(u, ...x); };
      let after; try { after = await tool('full_review', { action: 'status' }); } finally { globalThis.fetch = real; }
      assert(target.suggestion.ahead === true && !after.draft_ahead.missing.includes(target.id) && after.draft_ahead.drafted === on.draft_ahead.drafted + 1 && calls <= 15, `ahead: a drafted card leaves missing, and a check stays far inside 50 requests (${calls})`);
      if (!after.draft_ahead.missing.length) assert(/has a suggestion waiting/.test(after.draft_ahead.next), 'ahead: nothing missing says to look again later');
      target.suggestion = null;
    }
    const stop = await tool('full_review', { action: 'ahead', on: false });
    assert(ses.draft_ahead === false && stop.draft_ahead.on === false, 'ahead off: status says so, and Claude stops');
    await tool('full_review', { action: 'goto', item_id: wasOn });
  }
  const before2 = db.review_items.length;
  const ad = await tool('full_review', { action: 'add', title: 'Ask the bank about a HELOC', gain: 'Cash for the barn without selling' });
  const newTask = db.tasks.find((t) => t.title === 'Ask the bank about a HELOC');
  const newCard = db.review_items.find((x) => x.task_id === (newTask || {}).id);
  assert(newTask && newTask.in_inbox !== false && newTask.gain === 'Cash for the barn without selling' && newCard && db.review_items.length === before2 + 1 && newCard.sort === Math.max(...db.review_items.filter((x) => x.session_id === st.session_id).map((x) => x.sort)) && ad.added.title === 'Ask the bank about a HELOC', 'add: a new idea is captured and becomes the last card');
  const ls = await tool('full_review', { action: 'list' });
  assert(ls.some((x) => x.id === st.session_id), 'list sessions');
}
// ---------- slipbox and reading ----------
{
  const a1 = await tool('slipbox', { action: 'add', title: 'Links beat folders', body: 'A note can live in many places at once.' });
  const a2 = await tool('slipbox', { action: 'add', title: 'Surprise is the test', body: 'Keep what surprises me. See [[Links beat folders]] and [[Not written yet]].', source: 'Ahrens p.112' });
  assert(a1.kind === 'fleeting' && a2.links.includes('Links beat folders'), 'slipbox add: fleeting, [[links]] read from the body');
  const g = await tool('slipbox', { action: 'get', note: 'Links beat folders' });
  assert(g.linked_from.includes('Surprise is the test') && g.links.length === 0, 'slipbox get: backlinks');
  const g2 = await tool('slipbox', { action: 'get', note: a2.id });
  assert(g2.links.join() === 'Links beat folders' && g2.missing_links.join() === 'Not written yet', 'slipbox get: resolved links and ones not written yet');
  const up = await tool('slipbox', { action: 'update', note: a1.id, kind: 'permanent' });
  assert(up.kind === 'permanent' && up.processed, 'slipbox update: permanent = processed');
  const ls = await tool('slipbox', { action: 'list', kind: 'fleeting' });
  assert(ls.fleeting === 1 && ls.notes.length === 1 && ls.notes[0].title === 'Surprise is the test', 'slipbox list: fleeting ones waiting');
  const fq = await tool('slipbox', { action: 'list', q: 'surprises' });
  assert(fq.notes.length === 1, 'slipbox list: search');
  await tool('slipbox', { action: 'archive', note: a1.id });
  assert(db.slipbox_notes.find((n) => n.id === a1.id).archived_at, 'slipbox archive (never deleted)');
  const ft = await tool('capture', { title: 'Idea: a feeder funnels Austin to Kingsbury' });
  const b0 = rpcCalls.length;
  await tool('slipbox', { action: 'from_task', task_id: ft.id, source: 'Robert' });
  assert(rpcCalls.slice(b0).some((c) => c.fn === 'slipbox_from_task' && c.body.task === ft.id && c.body.owner === UID), 'slipbox from_task → slipbox_from_task');
  const b1 = rpcCalls.length;
  const ra = await tool('reading', { action: 'add', title: 'Tales of the Nuclear Age', type: 'book' });
  assert(db.tasks.some((t) => t.title === 'Tales of the Nuclear Age') && rpcCalls.slice(b1).some((c) => c.fn === 'reading_set' && c.body.state === 'up_next' && c.body.rtype === 'book'), 'reading add: captured and put up next');
  const b2 = rpcCalls.length;
  await tool('reading', { action: 'move', task_id: ra.id, state: 'reading' });
  assert(rpcCalls.slice(b2).some((c) => c.fn === 'reading_set' && c.body.state === 'reading'), 'reading move → reading_set');
  const tn = await tool('reading', { action: 'take_notes', task_id: ra.id, body: 'Deterrence depends on belief' });
  assert(db.slipbox_notes.some((n) => n.id === tn.note.id && n.reading_task_id === ra.id && n.source === 'Tales of the Nuclear Age'), 'reading take_notes: a fleeting note linked to it');
  await tool('reading', { action: 'notes_done', task_id: ra.id });
  assert(db.tasks.find((t) => t.id === ra.id).reading_notes_done === true, 'reading notes_done');
  const inb = await tool('capture', { title: 'Read the untools article' });
  const b3 = rpcCalls.length;
  const cr = await tool('clarify_item', { id: inb.id, decision: 'reading', type: 'article' });
  assert(cr.decision === 'reading' && rpcCalls.slice(b3).some((c) => c.fn === 'reading_set' && c.body.rtype === 'article'), 'clarify_item reading');
  const inb2 = await tool('capture', { title: 'Luhmann on surprise' });
  const b4 = rpcCalls.length;
  const cs = await tool('clarify_item', { id: inb2.id, decision: 'slipbox', source: 'Ahrens' });
  assert(cs.decision === 'slipbox' && rpcCalls.slice(b4).some((c) => c.fn === 'slipbox_from_task' && c.body.source === 'Ahrens'), 'clarify_item slipbox');
  db.projects.push({ id: 'pMov', user_id: UID, name: 'Documentaries to see', status: 'active', kind: 'parallel' });
  const b5 = rpcCalls.length;
  await tool('reading', { action: 'from_project', project: 'documentaries to see', type: 'video' });
  await tool('reading', { action: 'undo', op_id: 'op1' });
  assert(rpcCalls.slice(b5).some((c) => c.fn === 'reading_from_project' && c.body.project === 'pMov' && c.body.rtype === 'video' && c.body.flag === false && c.body.owner === UID) && rpcCalls.slice(b5).some((c) => c.fn === 'bulk_undo' && c.body.op_id === 'op1'), 'reading from_project (by name) and undo');
}
// ---------- matrix ----------
{
  const d = (n) => new Date(Date.now() + n * 86400000).toISOString();
  db.goals.push({ id: 'gMx', user_id: UID, title: 'Family ready', status: 'active' });
  db.projects.push({ id: 'pMx', user_id: UID, name: 'Estate', status: 'active', kind: 'parallel', goal_id: 'gMx', flagged: false, defer_at: null });
  const mk = async (title, extra) => { const t = await tool('capture', { title }); Object.assign(db.tasks.find((x) => x.id === t.id), { in_inbox: false, ...extra }); return t.id; };
  const m1 = await mk('Mx renew license', { flagged: true, due_at: d(2) });
  const m2 = await mk('Mx update will', { project_id: 'pMx' });
  const m3 = await mk('Mx gate code', { due_at: d(1) });
  const m4 = await mk('Mx frog pond', { created_at: '2001-01-01T00:00:00Z' });
  const g = await tool('matrix', { action: 'get', limit: 200 });
  const box = (id) => Object.entries(g.boxes).find(([, b]) => b.items.some((x) => x.id === id))?.[0];
  assert(box(m1) === 'do' && box(m2) === 'schedule' && box(m3) === 'delegate' && box(m4) === 'park', `matrix get: the four boxes (${[m1, m2, m3, m4].map(box).join()})`);
  assert(g.boxes.schedule.items.find((x) => x.id === m2).why.includes('goal: Family ready') && g.urgent_days === 7, 'matrix get: reasons and the urgent window');
  await tool('matrix', { action: 'mark', task_id: m4, important: true });
  const g2 = await tool('matrix', { action: 'get', box: 'schedule', limit: 200 });
  assert(g2.boxes.schedule.items.some((x) => x.id === m4 && x.override === '★') && !g2.boxes.park, 'matrix mark ★ → schedule; box filter');
  await tool('matrix', { action: 'mark', task_id: m4, important: null });
  assert(db.tasks.find((x) => x.id === m4).important === null, 'matrix mark null → auto');
  const b0 = rpcCalls.length;
  await tool('matrix', { action: 'park', task_ids: [m4] });
  await tool('matrix', { action: 'unpark', task_ids: [m4] });
  assert(rpcCalls.slice(b0).some((c) => c.fn === 'matrix_park' && c.body.ids[0] === m4 && c.body.owner === UID) && rpcCalls.slice(b0).some((c) => c.fn === 'matrix_unpark'), 'matrix park / unpark → rpc');
  let bad = false; try { await tool('matrix', { action: 'urgent_days', days: 0 }); } catch { bad = true; }
  assert(bad, 'matrix urgent_days: 1 to 60');
}
{ // a big steps tree: get_task stays well inside Cloudflare's 50 requests a call
  await tool('create_project', { name: 'Shop renovation' });
  const root = await tool('capture', { title: 'Renovate the shop', project: 'Shop renovation' });
  const mid = (await tool('break_down', { id: root.id, steps: ['Demo', 'Framing', 'Electrical', 'Plumbing'] })).steps;
  let leaves = 0; const lastLevel = [];
  for (const m of mid) {
    const kids = (await tool('break_down', { id: m.id, steps: [1, 2, 3, 4].map((i) => `${m.title} part ${i}`) })).steps;
    for (const k of kids) { const s = (await tool('break_down', { id: k.id, steps: [1, 2, 3].map((i) => `${k.title} step ${i}`) })).steps; leaves += s.length; lastLevel.push(...s); }
  }
  const total = db.tasks.filter((x) => { for (let p = x.parent_id, i = 0; p && i < 6; i++) { if (p === root.id) return true; p = db.tasks.find((y) => y.id === p)?.parent_id; } return false; }).length;
  db.tasks.find((x) => x.id === lastLevel[0].id).completed_at = new Date().toISOString();
  db.tasks.find((x) => x.id === lastLevel[1].id).dropped_at = new Date().toISOString();
  const real = globalThis.fetch; let count = 0;
  globalThis.fetch = (...x) => { count += 1; return real(...x); };
  let got; try { got = await tool('get_task', { id: root.id }); } finally { globalThis.fetch = real; }
  const flat = (list) => (list || []).flatMap((x) => [x, ...flat(x.steps)]);
  assert(total === 68 && flat(got.steps).length === 68 && got.steps.length === 4 && got.steps[0].steps.length === 4 && got.steps[0].steps[0].steps.length === 3, `get_task: a ${total}-step tree three levels deep comes back whole`);
  assert(got.progress.total === leaves - 1 && got.progress.done === 1, 'get_task: progress over the smallest steps (dropped ones left out)');
  assert(count < 20, `get_task: ${count} requests for a big tree (under 20)`);
  count = 0; globalThis.fetch = (...x) => { count += 1; return real(...x); };
  let leaf; try { leaf = await tool('get_task', { id: lastLevel[5].id }); } finally { globalThis.fetch = real; }
  assert(leaf.part_of.map((x) => x.title).join(' < ') === 'Demo part 2 < Demo < Renovate the shop' && count < 20, `get_task: part_of nearest first in one query (${count} requests)`);
}
{ // steps type and "waits for" links
  await tool('create_project', { name: 'Dad test' });
  const move = await tool('capture', { title: 'Move Dad somewhere I can set up', project: 'Dad test' });
  const kava = await tool('capture', { title: 'Offer kava in his morning tea', project: 'Dad test' });
  const bucket = await tool('capture', { title: 'Gifts for Dad', project: 'Dad test' });
  await tool('break_down', { id: bucket.id, steps: ['Riding jacket', 'Chess set'] });
  await tool('update_task', { id: bucket.id, steps_type: 'single_actions' });
  const row = db.tasks.find((x) => x.id === bucket.id);
  assert(row.steps_single && !row.steps_in_order, 'update_task steps_type single_actions sets the bucket flag');
  let g = await tool('get_task', { id: bucket.id });
  assert(g.steps_type === 'single_actions', 'get_task shows steps_type');
  await tool('update_task', { id: kava.id, add_waits_for: [move.id] });
  assert(db.task_waits.some((w) => w.task_id === kava.id && w.waits_for === move.id), 'add_waits_for links the cards');
  const avail = (await tool('list_tasks', { project: 'Dad test', available_only: true })).items.map((x) => x.title);
  assert(avail.includes('Move Dad somewhere I can set up') && !avail.includes('Offer kava in his morning tea') && !avail.includes('Gifts for Dad') && avail.includes('Riding jacket'), `available_only leaves out waiting cards and buckets (${avail.join(' | ')})`);
  g = await tool('get_task', { id: kava.id });
  const m = await tool('get_task', { id: move.id });
  assert(g.waits_for && g.waits_for[0].id === move.id && g.waits_for[0].done === false && m.unblocks && m.unblocks[0].id === kava.id, 'get_task shows waits_for and unblocks');
  await tool('update_task', { id: kava.id, remove_waits_for: [move.id], complete_with_last: false, on_unblock: 'none' });
  assert(!db.task_waits.some((w) => w.task_id === kava.id) && db.tasks.find((x) => x.id === kava.id).complete_with_last === false && db.tasks.find((x) => x.id === kava.id).on_unblock === 'none', 'remove_waits_for, complete_with_last and on_unblock save');
  await tool('update_task', { id: kava.id, waits_for: [move.id, bucket.id] });
  await tool('update_task', { id: kava.id, waits_for: [] });
  assert(!db.task_waits.some((w) => w.task_id === kava.id), 'waits_for replaces the list ([] clears)');
}
// ---------- Inbox suggestions: an assistant drafts, the user presses Submit ----------
{
  const a = await tool('capture', { title: 'Order the backflow test kit' });
  const b = await tool('capture', { title: 'Old flyer from the trade show' });
  const s1 = await tool('clarify_item', { mode: 'suggest', id: a.id, decision: 'next_action', tags: ['Phone'], note: 'A call for the job' });
  const ta = () => db.tasks.find((t) => t.id === a.id);
  assert(s1.suggested === 1 && ta().suggestion.decision === 'next_action' && ta().suggestion.tag_labels[0] === 'Phone' && ta().suggestion.by === 'agent' && !ta().suggestion.applied_at && ta().in_inbox, 'clarify_item mode suggest: a pending suggestion, tags resolved to existing ones, nothing clarified');
  let err = ''; try { await tool('clarify_item', { mode: 'suggest', id: b.id, decision: 'next_action', tags: ['NoSuchTag'] }); } catch (e) { err = e.message; }
  assert(/No tag named/.test(err), 'suggest: an unknown tag is refused, never created');
  const s2 = await tool('clarify_item', { mode: 'suggest', items: [{ id: b.id, decision: 'trash', note: 'Out of date' }, { id: '00000000-0000-0000-0000-00000000dead', decision: 'trash' }] });
  assert(s2.suggested === 1 && s2.skipped.length === 1 && s2.items[0].says === 'Trash · not needed', 'suggest: several at once in items; what isn’t the user’s Inbox item is skipped and named');
  const inb = await tool('list_inbox', {});
  const ia = inb.items.find((x) => x.id === a.id);
  assert(ia && ia.suggestion && ia.suggestion.decision === 'next_action' && ia.suggestion.says === 'Next action · @Phone' && ia.suggestion.note === 'A call for the job' && inb.suggested >= 2 && !inb.missing.includes(a.id), `list_inbox shows each pending suggestion in words, counts them, and names the items still without one (${JSON.stringify(ia && ia.suggestion)})`);
  const ap = await tool('clarify_item', { id: a.id, decision: 'suggested' });
  assert(ap.applied === 'next_action' && !ta().in_inbox && ta().suggestion.applied_at && db.task_tags.some((l) => l.task_id === a.id), 'decision "suggested" presses Submit: the item is clarified as the suggestion says and the suggestion is stamped applied');
  err = ''; try { await tool('clarify_item', { id: a.id, decision: 'suggested' }); } catch (e) { err = e.message; }
  assert(/No pending suggestion/.test(err), 'nothing pending: refused');
}
{ // Revitalize Card: draft a batch, then submit the exact approved changes in one RPC.
  const card = await tool('capture', { title: 'Lighting' });
  const other = await tool('capture', { title: 'Check reimbursement' });
  const who = db.people.find((p) => p.user_id === UID && !p.archived_at);
  const current = () => db.tasks.find((t) => t.id === card.id);
  const suggest = (args) => tool('clarify_item', { mode: 'suggest', id: card.id, decision: 'next_action', ...args });
  const fails = async (fn, pattern) => { try { await fn(); return false; } catch (e) { return pattern.test(e.message); } };
  await tool('update_task', { id: card.id, field_skips: ['planned', 'planned'], card_intent: 'outcome' });
  const before = await tool('get_task', { id: card.id });
  assert(before.field_skips.join() === 'planned' && before.card_intent === 'outcome' && await fails(() => tool('update_task', { id: card.id, field_skips: ['unknown'] }), /field_skips/), 'card fields: known per-card skips and intent round trip');
  const revision = { title: 'Improve warehouse lighting', gain: 'Lower energy costs', notes: 'Check the current fixtures', estimate_minutes: 60, due: '2027-02-02',
    steps: [{ title: 'Count fixtures', estimate_minutes: 10 }, { title: 'Request a quote', after: [0] }] };
  for (const invalid of [{}, { tags: ['Phone'] }, { due: '2027-02-30' }, { gain: 'a'.repeat(501) }, { estimate_minutes: -1 }, { steps: [{ title: ' ' }] },
    { steps: [{ title: 'Do it', after: [0] }] }, { steps: [{ title: 'A' }, { title: 'B', after: [0,0] }] }, { steps: [{ title: 'Phone' }, { title: 'phone!' }] }]) {
    assert(await fails(() => suggest({ revision: invalid }), /revision|step/) && !current().suggestion, 'invalid revision refused before writing');
  }
  assert(await fails(() => suggest({ revision, decision: 'trash' }), /revision/) && await fails(() => suggest({ revision, mode: 'do', tags: ['Phone'] }), /suggest/) && current().in_inbox, 'revision cannot be ignored on a direct decision or paired with trash');
  const draft = await suggest({ items: [
    { id: card.id, decision: 'next_action', tags: ['Phone'], flagged: false, energy: 'low', note: 'Plan the work', revision },
    { id: other.id, decision: 'delegate', person: who.id, project: 'Dad test', planned: '2027-02-01', follow_up: '2027-02-02', revision: { title: 'Confirm reimbursement' } },
  ] });
  const inbox = await tool('list_inbox', { limit: 500 });
  const s = inbox.items.find((x) => x.id === card.id).suggestion;
  const d = inbox.items.find((x) => x.id === other.id).suggestion;
  assert(draft.suggested === 2 && s.revision.steps[1].after[0] === 0 && s.revision.gain === revision.gain && s.tag_ids.length === 1 && s.note === 'Plan the work' && d.person_id === who.id && d.project_id && d.follow_up === '2027-02-02', 'list_inbox exposes proposed edits, placement, dependencies and handoff details');
  assert(inbox.field_preferences.steps === 'essential' && (await tool('get_task', { id: card.id })).suggestion.at === s.at && current().title === 'Lighting' && !current().gain && current().in_inbox && !db.tasks.some((x) => x.parent_id === card.id), 'draft preserves the card and creates no steps');
  const submit = { id: card.id, decision: 'suggested', suggested_at: s.at };
  assert(await fails(() => tool('clarify_item', { ...submit, suggested_at: 'obsolete' }), /replaced/), 'reject approval for a replaced draft');
  const was = current().updated_at;
  current().updated_at = new Date(Date.parse(s.at) + 5000).toISOString();
  assert(await fails(() => tool('clarify_item', submit), /changed/) && !current().suggestion.applied_at, 'require review after card edits');
  current().updated_at = was;
  const fetch = globalThis.fetch, calls = [], receipt = id();
  globalThis.fetch = async (url, init) => {
    if (!String(url).includes('/rpc/revitalize_')) return fetch(url, init);
    const body = JSON.parse(init.body);
    calls.push(body);
    if (body.owner !== UID) throw new Error('wrong owner');
    if (String(url).endsWith('revitalize_undo')) return Response.json({ task: { id: card.id } });
    return Response.json({ task: { id: body.p_id, title: body.p_patch.title, in_inbox: !body.p_file }, steps: body.p_patch.steps || [], undo_id: receipt });
  };
  try {
    const done = await tool('clarify_item', submit);
    const [c] = calls, p = c.p_patch;
    assert(calls.length === 1 && c.p_file && c.p_updated_at === was && c.p_id === card.id && p.resolve_suggestion && p.card_intent === 'outcome' && p.steps[1].after[0] === 0 && done.steps.length === 2 && done.undo_id === receipt, 'approved steps and dependencies submitted atomically with a revision check and Undo receipt');
    assert(p.tag_ids[0] === s.tag_ids[0] && p.expected_tag_ids.length === 0 && p.gain === revision.gain && p.notes === revision.notes && p.title === revision.title && p.estimate_minutes === 60 && p.flagged === false && p.energy === 'low' && chicago(p.due_at) === '2027-02-02T17:00', 'submitted patch includes complete approved fields with local due time');
    const kept = await tool('clarify_item', { id: other.id, decision: 'suggested', apply_only: true });
    const q = calls[1].p_patch;
    assert(kept.item.in_inbox && q.card_intent === 'delegate' && q.waiting_on === who.id && q.project_id === d.project_id && chicago(q.planned_at) === '2027-02-01T09:00' && chicago(q.follow_up_at) === '2027-02-02T09:00', 'apply only preserves the Inbox and sends approved delegation, placement and dates');
    const undo = await tool('clarify_item', { mode: 'undo', undo_id: done.undo_id });
    assert(undo.id === card.id && calls[2].p_undo_id === receipt, 'undo uses the owner-scoped receipt');
    await suggest({ id: other.id, decision: 'delegate', person: who.id, project: 'Dad test', flagged: false });
    await tool('clarify_item', { id: other.id, decision: 'suggested' });
    assert(calls[3].p_file && calls[3].p_patch.project_id === d.project_id && calls[3].p_patch.flagged === false && calls[3].p_patch.waiting_on === who.id, 'delegation with placement alone also uses the complete patch');
  } finally { globalThis.fetch = fetch; }
}
{ // requests per call: whole-library reads come from one snapshot
  const real = globalThis.fetch; let count = 0; const paths = [];
  globalThis.fetch = (u, ...x) => { count += 1; paths.push(String(u).split('/rest/v1/')[1] || String(u)); return real(u, ...x); };
  const measure = async (name, args) => { count = 0; paths.length = 0; await tool(name, args); return { count, paths: [...paths] }; };
  let m;
  try {
    m = { avail: await measure('list_tasks', { project: 'Dad test', available_only: true }), today: await measure('today', {}), flagged: await measure('list_flagged', { available_only: true }), review: await measure('list_review', {}), projects: await measure('list_projects', {}) };
  } finally { globalThis.fetch = real; }
  const bad = Object.entries(m).filter(([, v]) => v.count > 25);
  assert(!bad.length, `few requests per call (${Object.entries(m).map(([k, v]) => `${k} ${v.count}`).join(', ')})${bad.length ? ` ${JSON.stringify(bad[0][1].paths)}` : ''}`);
  assert(Object.values(m).every((v) => v.paths.filter((p) => p.startsWith('rpc/mcp_snapshot')).length <= 1), 'the snapshot is read at most once a call');
  assert(!m.avail.paths.some((p) => p.startsWith('rpc/mcp_snapshot')) && m.avail.paths.some((p) => p.startsWith('rpc/available_task_ids')), 'one project\'s available actions: the database decides, no whole-library snapshot');
}
// ---------- events: the user's own calendar entries ----------
{
  assert(TOOL_NAMES.includes('events'), 'events tool listed');
  db.projects.push({ id: 'pAdvUSA', user_id: UID, name: 'Adventure USA', status: 'active', kind: 'parallel' });
  const today = localToday();
  const woh = await tool('events', { action: 'add', title: 'Wings Over Houston', start: '2026-10-31', end: '2026-11-01', location: 'Ellington Airport, Houston', url: 'https://wingsoverhouston.com', project: 'Adventure USA', notes: 'Thunderbirds' });
  const row = db.events.find((e) => e.id === woh.id);
  assert(woh.all_day && woh.start === '2026-10-31' && woh.end === '2026-11-01' && woh.days.join() === '2026-10-31,2026-11-01' && woh.project === 'Adventure USA', 'add: an all-day event from two dates, with its project');
  assert(row.starts_at === '2026-10-31T05:00:00.000Z' && row.ends_at === '2026-11-02T06:00:00.000Z' && row.all_day === true && row.source === 'mcp', 'stored as local midnights, end exclusive (across the DST change)');
  const gate = await tool('events', { action: 'add', title: 'Gates open', start: `${today}T08:00` });
  assert(!gate.all_day && gate.start === `${today}T08:00` && gate.end === `${today}T09:00` && !gate.days, 'add: a timed event, an hour long by default, in local time');
  const allToday = await tool('events', { action: 'add', title: 'Company holiday', start: today });
  const many = await tool('events', { action: 'add', items: [
    { title: 'Texas Capital Air Show', start: '2026-11-07', end: '2026-11-08', location: 'San Marcos' },
    { title: 'Amigo Airsho', start: '2026-10-24', end: '2026-10-25', location: 'El Paso', url: 'https://www.amigoairsho.com/', notes: 'Blue Angels' },
  ] });
  assert(many.added === 2 && many.events.length === 2 && db.events.length === 5, 'add items: several in one call, with different fields given (one insert)');
  let bad = ''; try { await tool('events', { action: 'add', title: 'X', start: 'tomorrow' }); } catch (e) { bad = e.message; }
  assert(/YYYY-MM-DD/.test(bad), 'dates are checked');
  bad = ''; try { await tool('events', { action: 'add', title: 'X', start: '2026-10-31', project: 'Nope' }); } catch (e) { bad = e.message; }
  assert(/No project called "Nope"/.test(bad) && db.events.length === 5, 'an unknown project saves nothing');
  bad = ''; try { await tool('events', { action: 'add', title: 'X', start: '2026-10-31', end: '2026-10-30' }); } catch (e) { bad = e.message; }
  assert(/before start/.test(bad), 'end before start is refused');
  const listed = await tool('events', { action: 'list', from: '2026-10-01', to: '2026-11-30' });
  const fixed = listed.events.map((e) => e.title).filter((t) => !['Gates open', 'Company holiday'].includes(t)); // today's two are in the window once October comes
  assert(fixed.join('|') === 'Amigo Airsho|Wings Over Houston|Texas Capital Air Show', `list: a window, in date order (${listed.events.map((e) => e.title).join('|')})`);
  const fc = await tool('forecast', { days: 2 });
  const ev = fc.days[today].events || [];
  assert(ev.some((e) => e.id === gate.id && e.own && e.start === db.events.find((x) => x.id === gate.id).starts_at) && ev.some((e) => e.id === allToday.id && e.all_day === true), 'forecast shows your events on their days');
  const upd = await tool('events', { action: 'update', id: woh.id, title: 'Wings Over Houston 2026', end: '2026-11-02' });
  assert(upd.title === 'Wings Over Houston 2026' && upd.start === '2026-10-31' && upd.days.length === 3 && upd.location === 'Ellington Airport, Houston', 'update: a new end keeps the start; other fields stay');
  const timed = await tool('events', { action: 'update', id: woh.id, all_day: false, start: '2026-10-31T10:30', end: '2026-10-31T16:15' });
  assert(!timed.all_day && timed.start === '2026-10-31T10:30' && timed.end === '2026-10-31T16:15', 'update: all-day → timed');
  const back = await tool('events', { action: 'update', id: woh.id, all_day: true });
  assert(back.all_day && back.start === '2026-10-31' && back.end === '2026-10-31', 'update: timed → all-day keeps the day');
  const gone = await tool('events', { action: 'remove', id: gate.id });
  assert(gone.archived && db.events.find((e) => e.id === gate.id).archived_at && !(await tool('events', { action: 'list' })).events.some((e) => e.id === gate.id), 'remove archives (never deletes)');
  const restored = await tool('events', { action: 'restore', id: gate.id });
  assert(!restored.archived && !db.events.find((e) => e.id === gate.id).archived_at, 'restore brings it back');
  // The feed carries them: all-day as dates (end exclusive), timed as instants, with the location.
  // The feed keeps the last 30 days and the year ahead, so what it is checked with is a week from today, never a fixed date
  // (the October airshows above left the feed on Nov 24, 2026, and this file went red).
  const feedDay = plusDays(7);
  await tool('events', { action: 'add', title: 'Fly-in weekend', start: feedDay, end: dayAfter(feedDay), location: 'Llano', project: 'Adventure USA' });
  const FEED = 'tt_' + 'g'.repeat(32);
  db.api_tokens.push({ id: 'feed2', user_id: UID, token_hash: createHash('sha256').update(FEED).digest('hex'), scope: 'feed' });
  const ics = await (await worker.fetch(new Request(`https://mcp.todotooling.com/feed/${FEED}.ics`), env, ctx)).text();
  assert(ics.includes('SUMMARY:Fly-in weekend') && ics.includes(`DTSTART;VALUE=DATE:${feedDay.replace(/-/g, '')}`) && ics.includes(`DTEND;VALUE=DATE:${dayAfter(feedDay, 2).replace(/-/g, '')}`) && ics.includes('LOCATION:Llano'), 'feed: all-day events as dates, end exclusive, with the location');
  assert(ics.includes('SUMMARY:Gates open') && new RegExp(`UID:${gate.id}@todotooling.com`).test(ics) && !ics.includes('SUMMARY:Company holiday\r\nDTSTART:'), 'feed: timed events as instants');
  assert(ics.includes('Project: Adventure USA'), 'feed: the project in the description');
  // The card an event comes from.
  const card = await tool('capture', { title: 'Add Texas airshows to my calendar' });
  const linked = await tool('events', { action: 'add', title: 'Rose City AirFest', start: '2026-10-09', end: '2026-10-11', task: 'Add Texas airshows to my calendar' });
  assert(linked.card && linked.card.id === card.id && linked.card.title === 'Add Texas airshows to my calendar' && db.events.find((e) => e.id === linked.id).task_id === card.id, 'add: task links the event to its card (by title)');
  bad = ''; try { await tool('events', { action: 'add', title: 'X', start: '2026-10-09', task: 'Nope' }); } catch (e) { bad = e.message; }
  assert(/No open card called "Nope"/.test(bad), 'an unknown card is refused');
  const withCard = (await tool('events', { action: 'list', from: '2026-10-01', to: '2026-10-31' })).events.find((e) => e.id === linked.id);
  assert(withCard.card && withCard.card.title === 'Add Texas airshows to my calendar', 'list shows the card');
  const both = await tool('events', { action: 'add', items: [{ title: 'A', start: '2026-10-12', task: card.id }, { title: 'B', start: '2026-10-13' }] });
  assert(both.events[0].card && both.events[0].card.id === card.id && !both.events[1].card, 'add items: task by id on one, none on the other, one insert');
  const unlinked = await tool('events', { action: 'update', id: linked.id, task: null });
  assert(!unlinked.card && db.events.find((e) => e.id === linked.id).task_id === null, 'update task null unlinks');
  const todayCard = await tool('events', { action: 'add', title: 'Today with card', start: localToday(), task: card.id });
  const fc2 = await tool('forecast', { days: 1 });
  assert((fc2.days[localToday()].events || []).some((e) => e.id === todayCard.id && e.card === 'Add Texas airshows to my calendar'), 'forecast shows the card behind an event');
  // Where it is: the location is geocoded once; list with a position gives miles.
  // Both are read back from the feed below, so they sit a week from today too.
  const located = await tool('events', { action: 'add', title: 'Amigo Airsho', start: feedDay, end: dayAfter(feedDay), location: 'Biggs Army Airfield, El Paso' });
  const lrow = db.events.find((e) => e.id === located.id);
  assert(located.coordinates && Math.abs(lrow.lat - 29.7351) < 1e-4 && Math.abs(lrow.lng + 95.4710) < 1e-4, 'add: the location is geocoded into coordinates');
  const nowhere = await tool('events', { action: 'add', title: 'Somewhere vague', start: feedDay, location: 'nowhere in particular' });
  assert(!nowhere.coordinates && db.events.find((e) => e.id === nowhere.id).lat === null, 'an unknown location leaves no coordinates');
  Object.assign(lrow, { drive_minutes: 35, drive_from: '29.76,-95.37' });
  const same = await tool('events', { action: 'update', id: located.id, title: 'Amigo Airsho 2026' });
  assert(lrow.drive_minutes === 35 && lrow.lat !== null, 'an edit that keeps the location keeps its coordinates and drive time');
  await tool('events', { action: 'update', id: located.id, location: 'Ellington Airport, Houston' });
  assert(lrow.drive_minutes === null && lrow.drive_from === null && lrow.lat !== null, 'a new location is geocoded again and the drive time is reset');
  const near = (await tool('events', { action: 'list', from: dayAfter(feedDay, -4), to: dayAfter(feedDay, 2), from_lat: 29.7610, from_lng: -95.3705 })).events.find((e) => e.id === located.id);
  assert(near.miles > 5 && near.miles < 7, `list with a position: miles (${near.miles})`);
  const ics2 = await (await worker.fetch(new Request(`https://mcp.todotooling.com/feed/${FEED}.ics`), env, ctx)).text();
  assert(ics2.includes('GEO:29.7351;-95.471') && /X-APPLE-STRUCTURED-LOCATION;VALUE=URI;X-APPLE-RADIUS=200;X-TITLE="Ellington Airport, Houston":geo:29\.7351,-95\.471/.test(ics2.replace(/\r\n /g, '')), 'feed: coordinates as GEO and Apple\'s structured location (map, Directions, time to leave)');
  assert(!/SUMMARY:Somewhere vague[\s\S]*?GEO:/.test(ics2.split('SUMMARY:Somewhere vague')[1].split('END:VEVENT')[0]), 'feed: no GEO for an event without coordinates');
  db.events.length = 0;
}

// ---------- tech tree: what unlocks what ----------
{
  const refuse = async (args, re) => { try { await tool('tech_tree', args); return false; } catch (e) { return re.test(e.message); } };
  db.tree_links.length = 0;
  const mk = async (name, status) => { const p = await tool('create_project', { name }); if (status) db.projects.find((x) => x.id === p.id).status = status; return p; };
  const p1 = await mk('Tree Estate Feeder (phase 1)'); const p2 = await mk('Tree Title Feeder (phase 2)'); const p3 = await mk('Tree Mortgage (phase 3)');
  const pa = await mk('Tree Animal Feeder'); const pb = await mk('Tree ButterFly Group');
  await tool('capture', { title: 'Start this when I can afford to pay somone full time: Animal Feeder', project: pa.id });
  await tool('capture', { title: 'Start this when I can afford to pay someone full time: ButterFly', project: pb.id });
  await tool('capture', { title: 'Draft the title chain', project: p2.id }); await tool('capture', { title: 'Find a title attorney', project: p2.id });
  const dest = await tool('save_goal', { title: 'Tree significant assets', kind: 'destination' });
  assert(dest.kind === 'destination' && db.goals.find((g) => g.id === dest.id).kind === 'destination', 'save_goal kind: a destination');
  const empty = await tool('tech_tree', {});
  assert(empty.destinations.length === 1 && empty.destinations[0].note && empty.nodes.length === 1, 'tech_tree get: a destination with no path yet');

  const found = await tool('tech_tree', { action: 'find' });
  assert(found.saved === false && db.tree_links.length === 0 && found.found.filter((f) => /phase/.test(f.node)).length === 2 && found.found.filter((f) => f.requires === 'Can afford to pay someone full time' && f.new_milestone).length === 2, `tech_tree find: reads phases and “Start when…” from the library, and writes nothing (${found.found.length})`);
  const saved = await tool('tech_tree', { action: 'find', save: true });
  assert(saved.saved === 4 && db.tree_links.every((l) => l.state === 'proposed' && l.proposed_by === 'agent' && l.user_id === UID), 'find save: stored as proposals from Claude');
  assert((await tool('tech_tree', { action: 'find' })).found.length === 0, 'find again: nothing new');
  const g1 = await tool('tech_tree', {});
  assert(g1.proposals.length === 4 && g1.counts.locked === 0 && g1.nodes.every((x) => x.state !== 'locked'), 'proposed links lock nothing');

  const phase2 = g1.proposals.find((x) => /phase 2/.test(x.node));
  const acc = await tool('tech_tree', { action: 'accept', id: phase2.id });
  assert(acc.accepted === 1 && acc.now_locked_but_active[0].project === 'Tree Title Feeder (phase 2)' && acc.now_locked_but_active[0].open_actions === 2 && db.projects.find((x) => x.id === p2.id).status === 'active', 'accept: the project is locked, and is NOT put on hold by itself');
  const held = await tool('tech_tree', { action: 'hold', project: 'Tree Title Feeder (phase 2)' });
  assert(held.status === 'on_hold' && held.open_actions === 2 && db.projects.find((x) => x.id === p2.id).status === 'on_hold', 'hold: on the user’s word, the lock is real');
  assert(await refuse({ action: 'start', project: p2.id }, /still locked.*Tree Estate Feeder/), 'start: a locked project says what it still needs');

  const all = await tool('tech_tree', { action: 'accept', all: true });
  const ms = db.goals.filter((g) => g.kind === 'milestone' && g.title === 'Can afford to pay someone full time');
  assert(all.accepted === 3 && all.milestones_made === 1 && ms.length === 1 && db.tree_links.filter((l) => l.requires_id === ms[0].id).length === 2, 'accept all: the shared milestone is made once');
  const g2 = await tool('tech_tree', {});
  assert(g2.milestones_to_tick[0].milestone === ms[0].title && g2.milestones_to_tick[0].would_unlock.length === 2 && g2.nodes.find((x) => x.title === 'Tree Animal Feeder').needs[0] === ms[0].title, 'get: a milestone to tick, and what it would unlock');

  const linked = await tool('tech_tree', { action: 'link', node: 'Tree significant assets', requires: 'Tree Mortgage (phase 3)' });
  assert(linked.linked[0].state === 'accepted' && !linked.now_locked_but_active, 'link: a stated link is accepted at once');
  assert(await refuse({ action: 'link', node: p1.id, requires: 'Tree significant assets' }, /loop/) && await refuse({ action: 'link', node: p1.id, requires: p1.id }, /itself/) && await refuse({ action: 'link', node: 'No such thing', requires: p1.id }, /No goal or project/), 'link: loops, itself and unknown names are refused in words');
  const branch = await tool('tech_tree', { destination: 'Tree significant assets' });
  assert(branch.nodes.length === 4 && branch.destinations[0].of === 4 && branch.destinations[0].next.join() === 'Tree Estate Feeder (phase 1)' && !branch.nodes.some((x) => /Animal/.test(x.title)), 'get destination: its branch, and what is next');

  const card = await tool('capture', { title: 'Find a tree title attorney', project: p1.id }); // while phase 1 is open: a card never goes into a completed project
  db.projects.find((x) => x.id === p1.id).status = 'completed';
  const g3 = await tool('tech_tree', {});
  assert(g3.nodes.find((x) => x.id === p2.id).state === 'ready' && g3.counts.ready === 1, 'phase 1 done: phase 2 is unlocked and waiting to be started');
  const started = await tool('tech_tree', { action: 'start', project: p2.id });
  assert(started.status === 'active' && db.projects.find((x) => x.id === p2.id).status === 'active', 'start: active again');

  // A little card that opens a whole project.
  const own = await tool('capture', { title: 'Draft the tree title chain', project: p3.id });
  db.projects.find((x) => x.id === p3.id).status = 'active';
  const byCard = await tool('tech_tree', { action: 'link', node: p3.id, card: 'find a tree title attorney' });
  const crow = db.tree_links.find((l) => l.requires_kind === 'task');
  assert(byCard.linked[0].requires === 'Find a tree title attorney' && crow.requires_id === card.id && crow.node_id === p3.id && byCard.now_locked_but_active[0].project === 'Tree Mortgage (phase 3)', 'link card: a project can require a single card, found by its title');
  assert(await refuse({ action: 'link', node: p3.id, card: own.id }, /inside itself/) && await refuse({ action: 'link', node: p3.id, card: 'No such card' }, /No open card/) && await refuse({ action: 'link', node: p1.id, card: own.id }, /loop/), 'link card: its own card, an unknown card and a loop through a card are refused in words');
  const withCard = await tool('tech_tree', {});
  const cnode = withCard.nodes.find((x) => x.kind === 'card');
  assert(cnode && cnode.title === 'Find a tree title attorney' && cnode.in_project === 'Tree Estate Feeder (phase 1)' && cnode.unlocks.includes('Tree Mortgage (phase 3)') && withCard.nodes.find((x) => x.id === p3.id).needs.includes('Find a tree title attorney'), 'get: the card is on the tree, with the project it is in and what it unlocks');
  await tool('complete_task', { id: card.id });
  const doneCard = await tool('tech_tree', {});
  assert(doneCard.nodes.find((x) => x.kind === 'card').state === 'achieved' && !(doneCard.nodes.find((x) => x.id === p3.id).needs || []).includes('Find a tree title attorney'), 'finishing the card meets the requirement');
  await tool('tech_tree', { action: 'unlink', node: p3.id, card: card.id });
  assert(db.tree_links.find((l) => l.requires_kind === 'task').archived_at, 'unlink card: archived');
  const prop = await tool('tech_tree', { action: 'propose', links: [{ node: pa.id, milestone: 'Farm 1 paid for', why: 'Every Feeder runs off Farm 1.' }] });
  assert(prop.proposed[0].state === 'proposed' && !db.goals.some((g) => g.title === 'Farm 1 paid for'), 'propose: dashed until accepted; the milestone isn’t made yet');
  await tool('tech_tree', { action: 'dismiss', id: prop.proposed[0].id });
  await tool('tech_tree', { action: 'unlink', node: 'Tree significant assets', requires: p3.id });
  assert(db.tree_links.filter((l) => l.archived_at).length === 3 && db.tree_links.length === 7, 'dismiss and unlink archive; nothing is deleted');
  db.tree_links.push({ id: 'theirs', user_id: 'someone-else', node_kind: 'project', node_id: p1.id, requires_kind: 'project', requires_id: p3.id, state: 'accepted', archived_at: null });
  assert(!(await tool('tech_tree', {})).nodes.find((x) => x.id === p1.id).needs, 'another user’s links are not read');
  const real = globalThis.fetch; let calls = 0; globalThis.fetch = (u, ...x) => { calls += 1; return real(u, ...x); };
  const counted = {}; for (const [k, args] of [['get', {}], ['find', { action: 'find' }], ['hold', { action: 'hold', project: p3.id }]]) { calls = 0; await tool('tech_tree', args); counted[k] = calls; }
  globalThis.fetch = real;
  assert(Object.values(counted).every((v) => v <= 10), `tech_tree: a handful of requests a call (${Object.entries(counted).map(([k, v]) => `${k} ${v}`).join(', ')})`);
  { // the review: three questions
    const now = new Date().toISOString();
    db.tasks.push({ id: 'trA', user_id: UID, title: 'Tree done lately', project_id: pa.id, completed_at: now, dropped_at: null }, { id: 'trB', user_id: UID, title: 'Tree still open', project_id: p2.id, completed_at: null, dropped_at: null }, { id: 'trC', user_id: 'someone-else', title: 'Theirs', project_id: p2.id, completed_at: now, dropped_at: null });
    calls = 0; globalThis.fetch = (u, ...x) => { calls += 1; return real(u, ...x); };
    const rv = await tool('tech_tree', { action: 'review', period: 'year' });
    globalThis.fetch = real;
    const B = rv.open_now.find((o) => o.id === p2.id);
    db.tasks.find((t) => t.id === 'trA').project_id = p2.id;
    const A = (await tool('tech_tree', { action: 'review', period: 'year' })).open_now.find((o) => o.id === p2.id);
    assert(A && A.work === 'moving' && B && B.work === 'stalled' && /3 open actions/.test(B.detail) && rv.open_now.indexOf(B) === 0, `review: what is open, stalled before moving, from one read of activity (${JSON.stringify([A, B])})`);
    assert(rv.destinations.some((d) => d.id === dest.id) && Array.isArray(rv.unlocked) && rv.counts.need_them >= 1 && calls <= 10, `review: destinations to ask about, in a handful of requests (${calls})`);
    const done = await tool('tech_tree', { action: 'reviewed' });
    const st = db.user_settings.find((x) => x.user_id === UID);
    assert(done.reviewed && st && st.tree_reviewed_at && (await tool('tech_tree', { action: 'review' })).last_reviewed === done.reviewed, 'reviewed: recorded, and the next review starts from it');
    const some = await tool('tech_tree', { node: p2.id });
    assert(some.nodes.some((x) => x.id === p2.id) && some.nodes.length < (await tool('tech_tree', {})).nodes.length, 'get node: just that branch');
    db.tasks = db.tasks.filter((t) => !['trA', 'trB', 'trC'].includes(t.id));
  }
  { // a card locked on the tree, and trees with stages
    const titles = (x) => x.items.map((t) => t.title);
    const tp = await mk('Stage Trailer'); const tq = await mk('Stage Gravel pad');
    const c1 = await tool('capture', { title: 'Stage measure driveway', project: tp.id });
    const c2 = await tool('capture', { title: 'Stage order the trailer', project: tp.id });
    const c3 = await tool('capture', { title: 'Stage pour the pad', project: tq.id });
    const ms = await tool('save_goal', { title: 'Stage budget agreed', kind: 'milestone' });
    const lock = await tool('tech_tree', { action: 'link', locked_card: c2.id, requires: ms.id });
    const lrow = db.tree_links.find((l) => l.node_kind === 'task' && !l.archived_at);
    assert(lock.cards_locked[0].card === 'Stage order the trailer' && lock.cards_locked[0].until === 'Stage budget agreed' && lrow.node_id === c2.id && lrow.requires_kind === 'goal' && lrow.user_id === UID, 'link locked_card: a card can be locked behind a milestone');
    const av1 = titles(await tool('list_tasks', { project: tp.id, available_only: true }));
    assert(av1.includes('Stage measure driveway') && !av1.includes('Stage order the trailer'), `a card locked on the tree leaves the available list (${av1})`);
    assert(await refuse({ action: 'link', locked_card: c2.id, requires: tp.id }, /project it is in/) && await refuse({ action: 'link', locked_card: c2.id, card: c1.id }, /waits_for/) && await refuse({ action: 'link', node: ms.id, card: c2.id }, /loop/), 'locked_card: its own project, another card and a loop are refused in words');
    const seen = (await tool('tech_tree', {})).nodes.find((x) => x.id === c2.id);
    assert(seen && seen.kind === 'card' && seen.state === 'locked' && seen.needs.includes('Stage budget agreed'), 'get: the locked card is on the tree, with what it needs');
    await tool('tech_tree', { action: 'link', node: tq.id, card: c2.id });

    const made = await tool('trees', { action: 'create', from_project: tp.id });
    const T = db.trees.find((x) => x.id === made.created.id);
    assert(made.created.name === 'Stage Trailer' && made.created.items >= 3 && T.from_kind === 'project' && T.from_id === tp.id && T.user_id === UID && db.tree_stages.filter((s) => s.tree_id === T.id).length >= 3, `trees create from a project: its cards and what they rest on come along (${JSON.stringify(made.created)})`);
    const got = await tool('trees', { action: 'get', tree: 'stage trailer' });
    const flat = got.stages.flatMap((s) => s.items.map((i) => ({ ...i, stage: s.name })));
    const at = (title) => flat.find((i) => i.title === title);
    assert(at('Stage budget agreed').type === 'milestone' && at('Stage order the trailer').state === 'locked' && at('Stage order the trailer').needs.includes('Stage budget agreed') && got.stages.findIndex((s) => s.name === at('Stage budget agreed').stage) < got.stages.findIndex((s) => s.name === at('Stage order the trailer').stage), 'trees get: what a card needs sits in an earlier stage, and the card says it is locked');
    assert(got.next.includes('Stage measure driveway') && got.next.includes('Stage budget agreed') && !got.next.includes('Stage order the trailer') && got.of === flat.length && got.done === 0, `trees get: next is what is open now (${got.next})`);

    const blank = await tool('trees', { action: 'create', name: 'Stage blank tree', stages: ['Plan', 'Buy', 'Build'] });
    assert(blank.created.items === 0 && blank.created.stages.join() === 'Plan,Buy,Build', 'trees create: an empty tree with named stages');
    const placed = await tool('trees', { action: 'place', tree: blank.created.id, stage: 'Buy', card: c3.id });
    const placed2 = await tool('trees', { action: 'place', tree: blank.created.id, stage: 2, item: tq.id, row: 0 });
    const rowsOf = () => db.tree_items.filter((x) => x.tree_id === blank.created.id && !x.archived_at);
    assert(placed.placed === 'Stage pour the pad' && placed.row === 0 && placed2.placed === 'Stage Gravel pad' && placed2.moved_down === 1 && rowsOf().find((x) => x.item_id === c3.id).row === 1 && rowsOf().find((x) => x.item_id === tq.id).row === 0, 'trees place: a card and a project on a stage; what sat on the row moves down');
    const moved = await tool('trees', { action: 'place', tree: 'Stage blank tree', stage: 'Build', card: c3.id });
    assert(moved.moved === 'Stage pour the pad' && rowsOf().length === 2 && rowsOf().find((x) => x.item_id === c3.id).stage_id === db.tree_stages.find((s) => s.tree_id === blank.created.id && s.name === 'Build').id, 'trees place again: the item moves, it is never there twice');
    const both = await tool('trees', { action: 'place', tree: 'Stage Trailer', stage: 1, card: c3.id });
    assert(both.placed && db.tree_items.filter((x) => x.item_id === c3.id && !x.archived_at).length === 2, 'the same card can sit on two trees');
    await tool('trees', { action: 'add_stage', tree: 'Stage blank tree', name: 'Parked' });
    await tool('trees', { action: 'rename_stage', tree: 'Stage blank tree', stage: 'Parked', name: 'Done' });
    const order = await tool('trees', { action: 'move_stage', tree: 'Stage blank tree', stage: 'Done', to: 1 });
    assert(order.stages.join() === 'Done,Plan,Buy,Build' && (await tool('trees', { action: 'get', tree: 'Stage blank tree' })).stages.map((s) => s.name).join() === 'Done,Plan,Buy,Build', 'stages: add, rename and move');
    const refuseT = async (args, re) => { try { await tool('trees', args); return false; } catch (e) { return re.test(e.message); } };
    assert(await refuseT({ action: 'put_away_stage', tree: 'Stage blank tree', stage: 'Build' }, /still holds 1 item/) && await refuseT({ action: 'place', tree: 'Stage blank tree', stage: 'Nowhere', card: c3.id }, /No stage/) && await refuseT({ action: 'get', tree: 'No such tree' }, /No tree called/), 'a stage with items is not put away; an unknown stage or tree is said in words');
    const off = await tool('trees', { action: 'take_off', tree: 'Stage blank tree', card: c3.id });
    const away = await tool('trees', { action: 'put_away_stage', tree: 'Stage blank tree', stage: 'Build' });
    assert(off.taken_off === 'Stage pour the pad' && db.tree_items.find((x) => x.tree_id === blank.created.id && x.item_id === c3.id).archived_at && away.stages.join() === 'Done,Plan,Buy' && db.tree_stages.find((s) => s.name === 'Build' && s.tree_id === blank.created.id).archived_at, 'take off and put away archive; nothing is deleted');
    await tool('trees', { action: 'rename', tree: 'Stage blank tree', name: 'Stage renamed tree' });
    const list1 = await tool('trees', {});
    await tool('trees', { action: 'put_away', tree: 'Stage renamed tree' });
    const list2 = await tool('trees', {});
    await tool('trees', { action: 'restore', tree: 'Stage renamed tree' });
    assert(list1.trees.length === 2 && list1.trees.find((x) => x.name === 'Stage renamed tree').items === 1 && list2.trees.length === 1 && (await tool('trees', {})).trees.length === 2 && db.trees.length === 2, 'trees list, rename, put away and restore');
    db.trees.push({ id: 'their-tree', user_id: 'someone-else', name: 'Theirs', sort: 0, archived_at: null });
    assert(!(await tool('trees', {})).trees.some((x) => x.name === 'Theirs') && await refuseT({ action: 'get', tree: 'their-tree' }, /No tree called/), 'another user’s trees are not read');
    const real2 = globalThis.fetch; let n2 = 0; const cost = {};
    globalThis.fetch = (u, ...x) => { n2 += 1; return real2(u, ...x); };
    try { for (const [k, args] of [['list', {}], ['get', { action: 'get', tree: 'Stage Trailer' }], ['place', { action: 'place', tree: 'Stage Trailer', stage: 2, card: c3.id }], ['create', { action: 'create', name: 'Stage third', from_goal: ms.id }]]) { n2 = 0; await tool('trees', args); cost[k] = n2; } } finally { globalThis.fetch = real2; }
    assert(Object.values(cost).every((v) => v <= 16), `trees: a handful of requests a call (${Object.entries(cost).map(([k, v]) => `${k} ${v}`).join(', ')})`);

    db.goals.find((g) => g.id === ms.id).status = 'achieved';
    const av2 = titles(await tool('list_tasks', { project: tp.id, available_only: true }));
    assert(av2.includes('Stage order the trailer'), 'the milestone achieved: the card is available again');
    await tool('tech_tree', { action: 'unlink', locked_card: c2.id, requires: ms.id });
    assert(lrow.archived_at, 'unlink locked_card: archived');
    db.trees.length = 0; db.tree_stages.length = 0; db.tree_items.length = 0;
    [tp, tq].forEach((p) => { db.projects.find((x) => x.id === p.id).status = 'dropped'; });
  }
  [p1, p2, p3, pa, pb].forEach((p) => { db.projects.find((x) => x.id === p.id).status = 'dropped'; });
  db.goals = db.goals.filter((g) => g.id !== dest.id && g.kind !== 'milestone'); db.tree_links.length = 0;
}

// ---------- horizons: checkboxes in the purpose text ----------
{
  db.user_settings.length = 0;
  db.user_settings.push({ user_id: UID, purpose: '', vision: '' });
  const urow = db.user_settings[0];
  const saved = await tool('save_horizon', { kind: 'purpose', text: 'PURPOSE\n[ ] Am I making kids\n[x] Am I making businesses\n- [ ] Live, love, learn\nNot a [x] box' });
  assert(saved.checkboxes.of === 3 && saved.checkboxes.ticked === 1, 'save_horizon: counts the checkboxes in the text');
  const hz = await tool('list_horizons', {});
  assert(hz.purpose.checkboxes.of === 3 && hz.purpose.checkboxes.left.join('|') === 'Am I making kids|Live, love, learn', 'list_horizons: which checkboxes are still to tick');
  await tool('save_horizon', { kind: 'purpose', tick: 'am i making kids' });
  assert(/\[x\] Am I making kids/.test(urow.purpose) && /Not a \[x\] box/.test(urow.purpose), 'save_horizon tick: by the line’s text, nothing else touched');
  await tool('save_horizon', { kind: 'purpose', untick: 'businesses' });
  assert(/\[ \] Am I making businesses/.test(urow.purpose), 'save_horizon untick: a part of the line is enough when only one matches');
  let none = ''; try { await tool('save_horizon', { kind: 'purpose', tick: 'am i' }); } catch (e) { none = e.message; }
  assert(/No one checkbox matches/.test(none), 'a tick that matches several checkboxes (or none) is refused');
  const read = await tool('save_horizon', { kind: 'purpose', read: true });
  assert(read.ticks === 'cleared' && !/\[x\] /.test(urow.purpose.replace('Not a [x] box', '')) && /Not a \[x\] box/.test(urow.purpose) && urow.purpose_read_at, 'save_horizon read: the ticks clear, the rest of the text stays');
  db.user_settings.length = 0;
}

// ---------- dailies: a checkbox that starts fresh each day, have to and should ----------
{
  db.daily_ticks.length = 0;
  const refuse = async (name, args, re) => { try { await tool(name, args); return false; } catch (e) { return re.test(e.message); } };
  const dstr = (n) => { const d = new Date(`${localToday()}T12:00`); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const walk = await tool('capture', { title: 'Walk for 30min to relax my mind', due: dstr(3), repeat: { every: 1, unit: 'day' } });
  const meds = await tool('capture', { title: 'Take medication' });
  const plain = await tool('capture', { title: 'An ordinary dailies-test action', project: null });
  const set = await tool('dailies', { action: 'set', id: walk.id, tier: 'should' });
  const wrow = db.tasks.find((t) => t.id === walk.id);
  assert(set.daily === 'Should, most days' && wrow.daily.tier === 'should' && wrow.daily.since && wrow.repeat_rule === null && wrow.due_at === null && /repeat and dates were cleared/.test(set.next), 'dailies set: the action becomes a daily checkbox; its repeat and due date are cleared');
  { // could: a menu of options, never a miss
    const opt = await tool('capture', { title: 'Sing or accent training (5 min)', repeat: { every: 2, unit: 'day' } });
    const setC = await tool('dailies', { action: 'set', id: opt.id, tier: 'could' });
    const crow = db.tasks.find((t) => t.id === opt.id);
    assert(setC.daily === 'Could, if I feel like it' && crow.daily.tier === 'could' && crow.repeat_rule === null, 'dailies set tier could: the action becomes a could');
    db.daily_ticks.push({ id: 'tkc3', user_id: UID, task_id: opt.id, day: dstr(3), state: 'done' });
    db.daily_ticks.push({ id: 'tkc9', user_id: UID, task_id: opt.id, day: dstr(9), state: 'done' });
    const lc = await tool('dailies', {});
    const tdc = await tool('today', {});
    assert(lc.could && lc.could.length === 1 && lc.could[0].id === opt.id && lc.could[0].summary === '2 days this month' && !lc.should.some((x) => x.id === opt.id) && lc.left.could === undefined && /ever missed/.test(lc.could_note)
      && tdc.daily.could && tdc.daily.could[0].id === opt.id && !tdc.daily.should.some((x) => x.id === opt.id), 'list and today: a could is listed apart, counting its days this month, with nothing left to do');
    assert(!(await tool('daily_review', {})).must_dos.daily || !JSON.stringify((await tool('daily_review', {})).must_dos).includes(opt.id), 'a could is never a must-do');
    crow.dropped_at = new Date().toISOString();
  }
  const viaUpdate = await tool('update_task', { id: meds.id, daily: { tier: 'must', weekdays: [1, 2, 3, 4, 5, 6, 0] } });
  const mrow = db.tasks.find((t) => t.id === meds.id);
  assert(viaUpdate.daily.tier === 'must' && viaUpdate.daily.summary === 'Have to, every day' && !mrow.daily.weekdays, 'update_task daily: must; all seven days is every day');
  assert(await refuse('dailies', { action: 'set', id: plain.id, tier: 'sometimes' }, /"must".*"should"/) && await refuse('update_task', { id: plain.id, daily: { tier: 'must', weekdays: [9] } }, /0 \(Sunday\) to 6/) && !db.tasks.find((t) => t.id === plain.id).daily, 'a tier that isn’t must or should, or a weekday that isn’t 0 to 6, is refused');
  // it became daily four days ago: three days ticked, yesterday missed
  mrow.daily = { ...mrow.daily, since: dstr(4) }; wrow.daily = { ...wrow.daily, since: dstr(10) };
  [2, 3, 4].forEach((n) => db.daily_ticks.push({ id: `tk${n}`, user_id: UID, task_id: meds.id, day: dstr(n), state: 'done' }));
  db.daily_ticks.push({ id: 'tkx', user_id: 'someone-else', task_id: meds.id, day: dstr(5), state: 'done' });
  const list = await tool('dailies', {});
  assert(list.have_to.length === 1 && list.have_to[0].id === meds.id && list.have_to[0].summary === 'missed yesterday' && !list.have_to[0].ticked && list.should[0].id === walk.id && list.should[0].summary === '0 of 7 this week' && list.left.have_to === 1, 'dailies list: by tier; a have-to names its missed day, a should counts the week; another user’s tick doesn’t count');
  const ticked = await tool('dailies', { action: 'tick', title: 'take medication' });
  assert(ticked.ticked && db.daily_ticks.some((x) => x.task_id === meds.id && x.day === localToday() && x.state === 'done' && x.user_id === UID) && !mrow.completed_at, 'dailies tick: by title, for today; the action stays open');
  await tool('dailies', { action: 'tick', id: meds.id });
  assert(db.daily_ticks.filter((x) => x.task_id === meds.id && x.day === localToday()).length === 1, 'ticking twice keeps one tick');
  const back1 = await tool('dailies', { action: 'tick', id: meds.id, day: dstr(1) });
  assert(back1.summary === '5 days running' && back1.day === dstr(1), `a missed day can be ticked afterwards (${back1.summary})`);
  const un = await tool('dailies', { action: 'untick', id: meds.id });
  const kept = db.daily_ticks.find((x) => x.task_id === meds.id && x.day === localToday());
  assert(!un.ticked && kept && kept.state === 'cleared', 'dailies untick: the tick is cleared, not deleted');
  assert(await refuse('dailies', { action: 'tick', id: meds.id, day: '2099-01-01' }, /hasn’t come/) && await refuse('dailies', { action: 'tick', id: plain.id }, /No daily action/) && await refuse('dailies', { action: 'tick', title: 'An ordinary dailies-test action' }, /No daily action/), 'a day that hasn’t come, or an action that isn’t daily, can’t be ticked');
  const avail = await tool('list_tasks', { available_only: true, limit: 500 });
  assert(avail.count > 0 && !avail.items.some((t) => [walk.id, meds.id].includes(t.id)) && (await tool('get_task', { id: meds.id })).daily.tier === 'must', 'a daily checkbox is never an available action; get_task says it is daily');
  const td = await tool('today', {});
  assert(td.daily.have_to[0].id === meds.id && td.daily.have_to[0].ticked === false && td.daily.should[0].id === walk.id && !JSON.stringify(td.overdue).includes(walk.id), 'today: the dailies asked for today, and the walk is no longer overdue');
  const br = await tool('daily_review', {});
  assert(br.must_dos.daily.length === 1 && br.must_dos.daily[0].id === meds.id && !JSON.stringify(br.must_dos).includes(walk.id), 'daily_review: an unticked have-to is a must-do; a should never is');
  await tool('dailies', { action: 'tick', id: meds.id });
  assert(!(await tool('daily_review', {})).must_dos.daily, 'daily_review: ticked, it leaves the must-dos');
  const cleared = await tool('dailies', { action: 'clear', id: walk.id });
  assert(cleared.daily === null && wrow.daily === null && (await tool('dailies', {})).should.length === 0, 'dailies clear: an ordinary action again');
  const real = globalThis.fetch; let calls = 0; globalThis.fetch = (u, ...x) => { calls += 1; return real(u, ...x); };
  const counted = {}; for (const [k, args] of [['list', {}], ['tick', { action: 'tick', id: meds.id }], ['set', { action: 'set', id: walk.id, tier: 'should' }]]) { calls = 0; await tool('dailies', args); counted[k] = calls; }
  globalThis.fetch = real;
  assert(Object.values(counted).every((v) => v <= 10), `dailies: a handful of requests a call (${Object.entries(counted).map(([k, v]) => `${k} ${v}`).join(', ')})`);
  { // weekly checks: ticked once per Weekly Review, never in Today; each review starts them fresh
    const wk = await tool('capture', { title: 'Am I reviewing?', due: dstr(3), repeat: { every: 1, unit: 'week' } });
    const setW = await tool('dailies', { action: 'set', id: wk.id, every: 'week' });
    const krow = db.tasks.find((t) => t.id === wk.id);
    assert(setW.daily === 'Every week, in the Weekly Review' && krow.daily.every === 'week' && krow.daily.tier === 'should' && krow.daily.since && krow.repeat_rule === null && krow.due_at === null && setW.ticked === false && /Weekly Review/.test(setW.next), 'dailies set every week: the action becomes a weekly check; its repeat and due date are cleared');
    db.daily_ticks.push({ id: 'tkw', user_id: UID, task_id: wk.id, day: dstr(5), state: 'done', updated_at: new Date(Date.now() - 5 * 86400000).toISOString() }); // ticked five days ago: lapsed (a tick holds 3½ days)
    const l2 = await tool('dailies', {});
    const td2 = await tool('today', {});
    assert(l2.weekly.length === 1 && l2.weekly[0].id === wk.id && l2.weekly[0].ticked === false && !l2.weekly[0].fresh_from && l2.weekly[0].last_ticked === dstr(5) && /last ticked/.test(l2.weekly[0].summary) && l2.left.weekly === 1 && ![...l2.have_to, ...l2.should].some((x) => x.id === wk.id)
      && !JSON.stringify(td2.daily || {}).includes(wk.id) && !JSON.stringify(td2.overdue).includes(wk.id), 'a weekly check is listed apart, never among today’s; a tick older than 3½ days has lapsed');
    assert((await tool('get_task', { id: wk.id })).daily.summary === 'Every week, in the Weekly Review' && !(await tool('list_tasks', { available_only: true, limit: 500 })).items.some((t) => t.id === wk.id), 'get_task says it is weekly; it is never an available action');
    // a review that started four days ago: the tick from three days ago is this review's
    db.weekly_reviews.forEach((r) => { if (!r.completed_at && !r.abandoned_at) r.abandoned_at = new Date().toISOString(); });
    const rev = { id: 'wrW', user_id: UID, started_at: new Date(Date.now() - 4 * 86400000).toISOString(), steps: {}, completed_at: null, abandoned_at: null };
    db.weekly_reviews.push(rev);
    db.daily_ticks.push({ id: 'tkw2', user_id: UID, task_id: wk.id, day: dstr(2), state: 'done', updated_at: new Date(Date.now() - 2 * 86400000).toISOString() }); // ticked two days ago, after the review started
    const real2 = globalThis.fetch; let calls2 = 0; globalThis.fetch = (u, ...x) => { calls2 += 1; return real2(u, ...x); };
    let wr; try { wr = await tool('weekly_review', {}); } finally { globalThis.fetch = real2; }
    const ck = wr.steps.find((x) => x.key === 'checks');
    const l2b = (await tool('dailies', {})).weekly[0];
    assert(ck.done && !ck.nothing_to_do && ck.stage === 'Get current' && l2b.ticked === true && /^ticked .* · fresh from /.test(l2b.summary) && Date.parse(l2b.fresh_from) > Date.now() && calls2 <= 30, `weekly_review: Weekly checks is a step, done once every check is ticked since the review started (${calls2} requests)`);
    const unW = await tool('dailies', { action: 'untick', id: wk.id });
    const ck2 = (await tool('weekly_review', {})).steps.find((x) => x.key === 'checks');
    assert(!unW.ticked && db.daily_ticks.find((x) => x.id === 'tkw2').state === 'cleared' && db.daily_ticks.find((x) => x.id === 'tkw').state === 'done' && !ck2.done && ck2.data.count === 1 && ck2.data.items[0].id === wk.id && ck2.data.items[0].ticked === false && /dailies tick/.test(ck2.data.note), 'untick: the tick from the earlier day is cleared, not deleted, and the step lists what is left');
    const tkW = await tool('dailies', { action: 'tick', title: 'am i reviewing?' });
    assert(tkW.ticked && tkW.last_ticked === localToday() && db.daily_ticks.some((x) => x.task_id === wk.id && x.day === localToday() && x.state === 'done') && !krow.completed_at && (await tool('weekly_review', {})).steps.find((x) => x.key === 'checks').done, 'tick: for this review; the action stays open');
    rev.completed_at = new Date().toISOString();
    db.daily_ticks.filter((x) => x.task_id === wk.id).forEach((x) => { x.day = x.day === localToday() ? dstr(1) : x.day; });
    assert((await tool('dailies', {})).weekly[0].ticked === false, 'the review finished: the next one starts it fresh');
    const viaU = await tool('update_task', { id: plain.id, daily: 'weekly' });
    assert(viaU.daily.every === 'week' && viaU.daily.summary === 'Every week, in the Weekly Review', 'update_task daily "weekly" makes a weekly check');
    const backD = await tool('dailies', { action: 'set', id: plain.id, every: 'day', tier: 'must' });
    assert(backD.daily === 'Have to, every day' && !db.tasks.find((t) => t.id === plain.id).daily.every && await refuse('dailies', { action: 'set', id: plain.id, every: 'fortnight' }, /"day", "week", "month", "quarter" or "year"/), 'set every day makes it daily again; every is day, week, month, quarter or year');
    await tool('dailies', { action: 'clear', id: plain.id });
    krow.dropped_at = new Date().toISOString();
  }
  { // quarterly checks: ticked once per quarterly check-in, never in Today; "Quarterly check-in done" starts them fresh
    const qk = await tool('capture', { title: 'Am I making businesses?', due: dstr(3), repeat: { every: 3, unit: 'month' } });
    const setQ = await tool('dailies', { action: 'set', id: qk.id, every: 'quarter' });
    const qrow = db.tasks.find((t) => t.id === qk.id);
    assert(setQ.daily === 'Every quarter, in the quarterly check-in' && qrow.daily.every === 'quarter' && qrow.daily.tier === 'should' && qrow.daily.since && qrow.repeat_rule === null && qrow.due_at === null && setQ.ticked === false && /quarterly check-in/.test(setQ.next), 'dailies set every quarter: the action becomes a quarterly check; its repeat and due date are cleared');
    let st = db.user_settings.find((x) => x.user_id === UID);
    if (!st) { st = { user_id: UID }; db.user_settings.push(st); }
    st.horizons_quarter_at = new Date(Date.now() - 5 * 86400000).toISOString(); // the last check-in was done five days ago
    db.daily_ticks.push({ id: 'tkq0', user_id: UID, task_id: qk.id, day: dstr(10), state: 'done', updated_at: new Date(Date.now() - 10 * 86400000).toISOString() });
    const l3 = await tool('dailies', {});
    const td3 = await tool('today', {});
    assert(l3.quarterly.length === 1 && l3.quarterly[0].id === qk.id && l3.quarterly[0].ticked === false && l3.quarterly[0].last_ticked === dstr(10) && l3.left.quarterly === 1 && !(l3.weekly || []).some((x) => x.id === qk.id) && ![...l3.have_to, ...l3.should].some((x) => x.id === qk.id)
      && !JSON.stringify(td3.daily || {}).includes(qk.id) && !JSON.stringify(td3.overdue).includes(qk.id) && !(await tool('list_tasks', { available_only: true, limit: 500 })).items.some((t) => t.id === qk.id), 'a quarterly check is listed apart, never among today’s or available; a tick from before the last check-in doesn’t count');
    db.daily_ticks.push({ id: 'tkq2', user_id: UID, task_id: qk.id, day: dstr(2), state: 'done', updated_at: new Date(Date.now() - 2 * 86400000).toISOString() });
    const hz = await tool('list_horizons', {});
    assert(hz.quarterly_checks && hz.quarterly_checks.items.length === 1 && hz.quarterly_checks.items[0].id === qk.id && hz.quarterly_checks.items[0].ticked === true && hz.quarterly_checks.left === 0 && hz.quarterly_checks.last_check_in === dstr(5) && /dailies tick/.test(hz.quarterly_checks.note) && (await tool('dailies', {})).quarterly[0].ticked === true, 'list_horizons lists the quarterly checks; a tick since the last check-in counts');
    // the Weekly Review's horizons step carries them when the check-in is due
    st.horizons_quarter_at = new Date(Date.now() - 100 * 86400000).toISOString();
    const hzStep = (await tool('weekly_review', {})).steps.find((x) => x.key === 'horizons');
    assert(!hzStep.done && hzStep.data.quarterly_checks && hzStep.data.quarterly_checks.length === 1 && hzStep.data.quarterly_checks[0].ticked === true && /quarterly check/.test(hzStep.data.note), 'weekly_review: the horizons step lists the quarterly checks while the check-in is due');
    // a tick on the day of the check-in counts only when it came after the click
    st.horizons_quarter_at = new Date(Date.now() - 60000).toISOString();
    const tq2 = db.daily_ticks.find((x) => x.id === 'tkq2'); tq2.day = localToday(); tq2.updated_at = new Date(Date.now() - 120000).toISOString();
    assert((await tool('dailies', {})).quarterly[0].ticked === false, 'ticked before “Quarterly check-in done” that day: fresh');
    const tkQ = await tool('dailies', { action: 'tick', id: qk.id });
    assert(tkQ.ticked && /quarter/.test(tkQ.next) && Date.parse(tq2.updated_at) > Date.parse(st.horizons_quarter_at) && (await tool('dailies', {})).quarterly[0].ticked === true && !qrow.completed_at, 'ticked again after it: counts for this quarter; the action stays open');
    const unQ = await tool('dailies', { action: 'untick', id: qk.id });
    assert(!unQ.ticked && tq2.state === 'cleared' && db.daily_ticks.find((x) => x.id === 'tkq0').state === 'done' && (await tool('dailies', {})).quarterly[0].ticked === false, 'untick: the tick is cleared, not deleted; earlier ticks stay');
    await tool('dailies', { action: 'tick', title: 'am i making businesses?' });
    await tool('save_horizon', { kind: 'quarterly', read: true });
    assert((await tool('dailies', {})).quarterly[0].ticked === false && (await tool('list_horizons', {})).quarterly_checks.left === 1, '“Quarterly check-in done” (save_horizon quarterly read) starts them fresh');
    const viaQ = await tool('update_task', { id: plain.id, daily: 'quarterly' });
    assert(viaQ.daily.every === 'quarter' && viaQ.daily.summary === 'Every quarter, in the quarterly check-in' && db.tasks.find((t) => t.id === plain.id).repeat_rule === null, 'update_task daily "quarterly" makes a quarterly check');
    await tool('dailies', { action: 'clear', id: plain.id });
    // a tick lapses after 45 days even with no check-in done
    db.daily_ticks.push({ id: 'tkq46', user_id: UID, task_id: qk.id, day: dstr(46), state: 'done', updated_at: new Date(Date.now() - 46 * 86400000).toISOString() });
    st.horizons_quarter_at = null;
    db.daily_ticks.filter((x) => x.task_id === qk.id && x.id !== 'tkq46').forEach((x) => { x.state = 'cleared'; });
    assert((await tool('dailies', {})).quarterly[0].ticked === false, 'a quarterly tick older than 45 days has lapsed');
    db.daily_ticks.push({ id: 'tkq30', user_id: UID, task_id: qk.id, day: dstr(30), state: 'done', updated_at: new Date(Date.now() - 30 * 86400000).toISOString() });
    const q30 = (await tool('dailies', {})).quarterly[0];
    assert(q30.ticked === true && q30.fresh_from.slice(0, 10) === new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10) && /fresh from/.test(q30.summary), 'one 30 days old still holds, and says when it lapses');
    qrow.dropped_at = new Date().toISOString();
  }
  { // yearly checks: ticked once per yearly review (Horizons); a tick holds six months; "Yearly review done" starts them fresh
    const yk = await tool('capture', { title: 'Check the bucket list', due: dstr(3), repeat: { every: 1, unit: 'year' } });
    const setY = await tool('dailies', { action: 'set', id: yk.id, every: 'year' });
    const yrow = db.tasks.find((t) => t.id === yk.id);
    assert(setY.daily === 'Every year, in the yearly review' && yrow.daily.every === 'year' && yrow.daily.tier === 'should' && yrow.repeat_rule === null && yrow.due_at === null && setY.ticked === false && /yearly review/.test(setY.next), 'dailies set every year: the action becomes a yearly check; its repeat and due date are cleared');
    const st = db.user_settings.find((x) => x.user_id === UID); st.horizons_year_at = null;
    db.daily_ticks.push({ id: 'tky200', user_id: UID, task_id: yk.id, day: dstr(200), state: 'done', updated_at: new Date(Date.now() - 200 * 86400000).toISOString() });
    const ly = await tool('dailies', {});
    assert(ly.yearly.length === 1 && ly.yearly[0].ticked === false && ly.yearly[0].last_ticked === dstr(200) && ly.left.yearly === 1 && !(ly.quarterly || []).some((x) => x.id === yk.id), 'a yearly check is listed apart; a tick older than six months has lapsed');
    db.daily_ticks.push({ id: 'tky100', user_id: UID, task_id: yk.id, day: dstr(100), state: 'done', updated_at: new Date(Date.now() - 100 * 86400000).toISOString() });
    const hzY = await tool('list_horizons', {});
    assert(hzY.yearly_checks && hzY.yearly_checks.items[0].id === yk.id && hzY.yearly_checks.items[0].ticked === true && hzY.yearly_checks.left === 0 && hzY.yearly_checks.due === true && /dailies tick/.test(hzY.yearly_checks.note), 'list_horizons lists the yearly checks; the review is due while never done');
    const hzStepY = (await tool('weekly_review', {})).steps.find((x) => x.key === 'horizons');
    assert(!hzStepY.done && hzStepY.data.yearly_checks && hzStepY.data.yearly_checks[0].ticked === true && hzStepY.data.due.some((d) => /yearly review/.test(d)) && /yearly check/.test(hzStepY.data.note), 'weekly_review: the horizons step carries the yearly checks while the yearly review is due');
    const sy = await tool('save_horizon', { kind: 'yearly', read: true });
    const afterY = await tool('dailies', {});
    assert(sy.saved.includes('horizons_year_at') && afterY.yearly[0].ticked === false && !(await tool('list_horizons', {})).yearly_checks.due, '“Yearly review done” (save_horizon yearly read) starts them fresh, and the review is not due for a year');
    const tkY = await tool('dailies', { action: 'tick', id: yk.id });
    assert(tkY.ticked && /this year/.test(tkY.next) && tkY.fresh_from.slice(0, 10) === new Date(Date.now() + 182 * 86400000).toISOString().slice(0, 10), 'ticked again: holds six months');
    { // monthly checks: the same, on the monthly review; a tick holds 15 days
      const mk = await tool('capture', { title: 'Clean up my voice memos', due: dstr(3), repeat: { every: 1, unit: 'month' } });
      const setM = await tool('dailies', { action: 'set', id: mk.id, every: 'month' });
      const mrow = db.tasks.find((t) => t.id === mk.id);
      assert(setM.daily === 'Every month, in the monthly review' && mrow.daily.every === 'month' && mrow.repeat_rule === null && /monthly review/.test(setM.next), 'dailies set every month: the action becomes a monthly check');
      st.horizons_month_at = null;
      db.daily_ticks.push({ id: 'tkm16', user_id: UID, task_id: mk.id, day: dstr(16), state: 'done', updated_at: new Date(Date.now() - 16 * 86400000).toISOString() });
      db.daily_ticks.push({ id: 'tkm10', user_id: UID, task_id: mk.id, day: dstr(10), state: 'done', updated_at: new Date(Date.now() - 10 * 86400000).toISOString() });
      const lm = await tool('dailies', {});
      const hzM = await tool('list_horizons', {});
      assert(lm.monthly.length === 1 && lm.monthly[0].ticked === true && lm.monthly[0].fresh_from.slice(0, 10) === new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10) && hzM.monthly_checks.items[0].id === mk.id && hzM.monthly_checks.due === true, 'a monthly check: a tick 10 days old holds (lapses at 15), listed on the monthly review, due while never done');
      const hzStepM = (await tool('weekly_review', {})).steps.find((x) => x.key === 'horizons');
      assert(hzStepM.data.monthly_checks && hzStepM.data.monthly_checks[0].ticked === true && hzStepM.data.due.some((d) => /monthly review/.test(d)), 'weekly_review: the horizons step carries the monthly checks while the monthly review is due');
      await tool('save_horizon', { kind: 'monthly', read: true });
      assert((await tool('dailies', {})).monthly[0].ticked === false && !(await tool('list_horizons', {})).monthly_checks.due, '“Monthly review done” starts them fresh and the review is not due for a month');
      const viaM = await tool('update_task', { id: plain.id, daily: 'monthly' });
      assert(viaM.daily.every === 'month' && viaM.daily.summary === 'Every month, in the monthly review', 'update_task daily "monthly" makes a monthly check');
      await tool('dailies', { action: 'clear', id: plain.id });
      mrow.dropped_at = new Date().toISOString();
      st.horizons_month_at = null;
    }
    const viaY = await tool('update_task', { id: plain.id, daily: 'yearly' });
    assert(viaY.daily.every === 'year' && viaY.daily.summary === 'Every year, in the yearly review', 'update_task daily "yearly" makes a yearly check');
    await tool('dailies', { action: 'clear', id: plain.id });
    yrow.dropped_at = new Date().toISOString();
    st.horizons_year_at = null;
  }
  [walk.id, meds.id, plain.id].forEach((x) => { const t = db.tasks.find((y) => y.id === x); t.dropped_at = new Date().toISOString(); });
  db.daily_ticks.length = 0;
}

// ---------- settings: what the Settings page holds ----------
{
  db.user_settings.length = 0;
  const refuse = async (args, re) => { try { await tool('settings', args); return false; } catch (e) { return re.test(e.message); } };
  const fresh = await tool('settings', {});
  assert(fresh.due_time === '17:00' && fresh.planned_time === '09:00' && fresh.review_day === 'Friday' && fresh.today_tag === null && db.user_settings.length === 0, 'settings get: the defaults when nothing is saved, and nothing is written');
  const first = await tool('settings', { action: 'set', due_time: '16:30', review_day: 'thursday', daily_notify: true, waiting_followup_days: 10 });
  const srow = db.user_settings.find((x) => x.user_id === UID);
  assert(db.user_settings.length === 1 && srow.due_minutes === 990 && srow.review_day === 4 && srow.daily_notify === true && srow.waiting_followup_days === 10 && first.due_time === '16:30' && first.review_day === 'Thursday', 'settings set: the first save makes the row, in the database\'s units');
  db.user_settings.push({ user_id: 'someone-else', due_minutes: 60 });
  await tool('settings', { action: 'set', planned_time: '08:15' });
  assert(db.user_settings.length === 2 && srow.planned_minutes === 495 && srow.due_minutes === 990 && db.user_settings[1].planned_minutes === undefined, 'settings set: a later save changes only the owner\'s row');
  await tool('settings', { action: 'set', field_preferences: { gain: 'essential' } });
  assert(fresh.field_label_display === 'words', 'field labels default to Words');
  const circles = await tool('settings', { action: 'set', field_label_display: 'circles' });
  assert(circles.field_label_display === 'circles' && circles.field_preferences.gain === 'essential', 'display choice leaves priorities unchanged');
  assert(await refuse({action: 'set', field_label_display: 'unknown'}, /field_label_display/), 'reject unknown display choices');
  const prefs = await tool('settings', { action: 'set', field_preferences: { due: 'helpful' } });
  assert(prefs.field_label_display === 'circles' && (await tool('settings', { action: 'set', field_label_display: 'words' })).field_label_display === 'words', 'display choice persists across priority edits and can be reversed');
  assert(prefs.field_preferences.gain === 'essential' && prefs.field_preferences.due === 'helpful' && (await tool('list_inbox', {})).field_preferences.gain === 'essential' && !db.user_settings[1].field_preferences, 'field preferences merge for this account and guide drafts');
  assert(await refuse({ action: 'set', field_preferences: { gain: 'sometimes' } }, /field_preferences/) && await refuse({ action: 'set', field_preferences: { bogus: 'helpful' } }, /field_preferences/) && srow.field_preferences.gain === 'essential', 'bad field names and priorities leave preferences unchanged');
  assert((await tool('settings', { action: 'set', field_preferences: null })).field_preferences.gain === fresh.field_preferences.gain && !Object.keys(srow.field_preferences).length, 'reset field preferences to shared defaults');
  assert(await refuse({ action: 'set', due_time: '25:00' }, /time like/) && await refuse({ action: 'set', matrix_urgent_days: 90 }, /1 to 60/) && await refuse({ action: 'set', review_day: 'Someday' }, /day of the week/) && await refuse({ action: 'set' }, /Nothing to change/) && srow.due_minutes === 990, 'settings set: a bad time, number or day changes nothing');
  const stag = await tool('create_tag', { label: 'Settings today tag' });
  assert((await tool('settings', { action: 'set', today_tag: 'settings today tag' })).today_tag === 'Settings today tag' && srow.forecast_tag_id === stag.id && await refuse({ action: 'set', today_tag: 'No such tag' }, /No tag called/), 'settings set: the Today tag by name');
  assert((await tool('settings', { action: 'set', today_tag: null })).today_tag === null && srow.forecast_tag_id === null, 'settings set: null clears the Today tag');
  const side = await tool('settings', { action: 'sidebar', hide: ['matrix', 'slipbox'], order: { do: ['now', 'forecast'] } });
  assert(side.sidebar.hidden.join() === 'matrix,slipbox' && side.sidebar.order.do.join() === 'now,forecast' && srow.sidebar.hidden.length === 2, 'settings sidebar: hide views and order a group');
  assert((await tool('settings', { action: 'sidebar', show: ['matrix'] })).sidebar.hidden.join() === 'slipbox' && srow.sidebar.order.do.length === 2, 'settings sidebar: show one again, the order kept');
  assert(await refuse({ action: 'sidebar', hide: ['forecast'] }, /can’t be hidden/) && await refuse({ action: 'sidebar', hide: ['nope'] }, /no sidebar view/) && await refuse({ action: 'sidebar', order: { do: ['projects'] } }, /not in do/) && srow.sidebar.hidden.join() === 'slipbox', 'settings sidebar: Forecast can\'t be hidden, unknown or misplaced views are refused');
  assert((await tool('settings', { action: 'sidebar', reset: true })).sidebar.hidden.length === 0 && Object.keys(srow.sidebar).length === 0, 'settings sidebar: reset');
  const mine = await tool('settings', { action: 'sweep_prompt', add: { group: 'Work', prompt: 'Trucks due for service' } });
  const hid = await tool('settings', { action: 'sweep_prompt', hide: 'calls to make or return' });
  assert(hid.mind_sweep.hidden.some((h) => h.prompt === 'Calls to make or return'), 'settings: which prompts are hidden, by name');
  const shown = await tool('settings', { action: 'sweep_prompt', show: 'Calls to make or return' });
  assert(!shown.mind_sweep.hidden.some((h) => h.prompt === 'Calls to make or return') && await refuse({ action: 'sweep_prompt', show: 'Calls to make or return' }, /isn't a hidden prompt/), 'settings sweep_prompt show: one hidden prompt back; one that isn\'t hidden is refused');
  await tool('settings', { action: 'sweep_prompt', hide: 'calls to make or return' });
  const sweep = await tool('mind_sweep_prompts', {});
  assert(mine.mind_sweep.yours[0].prompt === 'Trucks due for service' && sweep.prompts.some((p) => p.prompt === 'Trucks due for service' && p.yours) && !sweep.prompts.some((p) => p.prompt === 'Calls to make or return'), 'settings sweep_prompt: their own prompt added and a built-in hidden, as the mind sweep then shows');
  await tool('settings', { action: 'sweep_prompt', remove: mine.mind_sweep.yours[0].id });
  const restored = await tool('settings', { action: 'sweep_prompt', restore_hidden: true });
  assert(restored.mind_sweep.yours.length === 0 && restored.mind_sweep.hidden_prompts === 0 && await refuse({ action: 'sweep_prompt', hide: 'Not a prompt' }, /No built-in prompt/), 'settings sweep_prompt: remove theirs, restore the hidden');
  assert(!/token|sender/i.test(JSON.stringify(restored)) && !TOOL_NAMES.some((n) => /token|sender/.test(n)), 'API tokens and approved senders stay out of the MCP');
  db.user_settings.length = 0; db.tags = db.tags.filter((t) => t.id !== stag.id);
}

// ---------- search everything ----------
{
  db.slipbox_notes.push({ id: 'snA', user_id: UID, title: 'Appleseed protocol', body: 'A farm that runs on open-source machines.', kind: 'permanent', archived_at: null });
  db.reference_items.push({ id: 'rfA', user_id: UID, title: 'Appleseed gate code', topic: 'Farm', body: 'The side gate.', secret_value: 'hunter2', archived_at: null });
  db.events.push({ id: 'evA', user_id: UID, title: 'Appleseed farm visit', location: 'Bastrop', notes: '', starts_at: '2026-11-01T05:00:00.000Z', ends_at: '2026-11-02T05:00:00.000Z', all_day: true, archived_at: null });
  db.people.push({ id: 'ppA', user_id: UID, name: 'Tom', email: 'tom@example.com', notes: 'Runs the Appleseed reading group.', archived_at: null });
  const cap = await tool('capture', { title: 'Read the Appleseed notes' });
  const r = await tool('search', { query: 'appleseed' });
  assert(r.actions.some((t) => t.id === cap.id && t.status === 'open') && r.slipbox[0].id === 'snA' && r.reference[0].id === 'rfA' && r.events[0].id === 'evA' && r.people[0].id === 'ppA', 'search: actions, Slipbox, reference, events and people in one call');
  assert(!JSON.stringify(r).includes('hunter2'), 'search never returns a secret value');
  assert(/farm that runs/.test(r.slipbox[0].snippet) && /reading group/.test(r.people[0].snippet), 'search: snippets show where it matched');
  const two = await tool('search', { query: 'appleseed farm' });
  assert(two.events && two.slipbox && !two.people && !(two.actions || []).length, 'search: every word must match');
  const none = await tool('search', { query: 'zzzzqqq' });
  assert(none.none && !none.actions, 'search: nothing matched says so');
  db.places.push({ id: 'plA', user_id: UID, name: 'Appleseed Feed Store', address: '12 Main St, Bastrop', notes: 'Closes at noon on Saturday.', archived_at: null }, { id: 'plB', user_id: UID, name: 'Old Appleseed yard', address: '', notes: '', archived_at: '2026-01-01T00:00:00.000Z' }, { id: 'plC', user_id: 'someone-else', name: 'Appleseed elsewhere', address: '', notes: '', archived_at: null });
  db.checklists.push({ id: 'ckA', user_id: UID, name: 'Opening the farm', items: [{ id: 'i1', text: 'Unlock the gate' }, { id: 'i2', text: 'Check the Appleseed pump' }], sort: 0, archived_at: null }, { id: 'ckB', user_id: UID, name: 'Truck walk-around', items: [{ id: 'i1', text: 'Tyres' }], sort: 1, archived_at: null });
  db.areas.push({ id: 'arA', user_id: UID, name: 'Farm', standards: 'The Appleseed orchard is pruned every winter.', archived_at: null });
  db.goals.push({ id: 'goA', user_id: UID, title: 'Open the Appleseed farm stand', why: 'Sell what we grow.', status: 'achieved' });
  const more = await tool('search', { query: 'appleseed' });
  assert(more.places.length === 1 && more.places[0].id === 'plA' && more.places[0].address === '12 Main St, Bastrop', 'search: places, not archived ones or someone else\'s');
  assert(more.checklists.length === 1 && more.checklists[0].id === 'ckA' && /Appleseed pump/.test(more.checklists[0].snippet), 'search: a checklist by one of its lines');
  assert(more.areas[0].id === 'arA' && /orchard/.test(more.areas[0].snippet) && more.goals[0].id === 'goA' && more.goals[0].status === 'achieved', 'search: areas and goals (a goal says its status)');
  const both = await tool('search', { query: 'farm pump' });
  assert(both.checklists && both.checklists[0].id === 'ckA' && !both.places && !both.areas, 'search: a checklist matches across its name and lines');
  ['places', 'checklists', 'areas', 'goals'].forEach((k) => { db[k] = db[k].filter((x) => !['plA', 'plB', 'plC', 'ckA', 'ckB', 'arA', 'goA'].includes(x.id)); });
  ['slipbox_notes', 'reference_items', 'events', 'people'].forEach((k) => { db[k] = db[k].filter((x) => !['snA', 'rfA', 'evA', 'ppA'].includes(x.id)); });
}
// list_added: what came in lately, newest first, by source; repeats and older ones left out unless asked.
{
  const dAgo = (n) => new Date(Date.now() - n * 86400000 - 60000).toISOString();
  const laA = mk({ title: 'Came by email', in_inbox: true, source: 'email', created_at: dAgo(1) });
  const laB = mk({ title: 'Claude filed this', in_inbox: false, project_id: db.projects[0].id, source: 'mcp', created_at: dAgo(2) });
  const laC = mk({ title: 'A repeat made itself', in_inbox: false, source: 'repeat', created_at: dAgo(0) });
  const laD = mk({ title: 'Captured three weeks ago', in_inbox: true, source: 'app', created_at: dAgo(20) });
  db.projects.push({ id: 'laP', user_id: UID, name: 'Made this week', status: 'active', kind: 'parallel', folder_id: null, sort: 0, created_at: dAgo(3) });
  const la = await tool('list_added', {});
  const ids = la.items.map((x) => x.id);
  assert(ids.includes(laA.id) && ids.includes(laB.id) && !ids.includes(laC.id) && !ids.includes(laD.id), 'list_added: this week, repeats and older ones left out');
  assert(la.items.every((x, i) => !i || la.items[i - 1].created_at >= x.created_at) && la.items.find((x) => x.id === laA.id).how === 'email' && la.items.find((x) => x.id === laB.id).how === 'claude' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(la.items[0].added_at), 'list_added: newest first, each with how it came in and when');
  assert(la.by_source.email >= 1 && la.by_source.claude >= 1 && la.repeats_left_out >= 1 && la.still_in_inbox >= 1 && Object.keys(la.by_day).length >= 2 && la.projects.some((p) => p.id === 'laP' && p.added_at), 'list_added: counts by source and day, the Inbox, and the projects made');
  const laE = await tool('list_added', { source: 'email' });
  assert(laE.count >= 1 && laE.items.every((x) => x.how === 'email') && laE.items.some((x) => x.id === laA.id) && !laE.repeats_left_out, 'list_added: one way in');
  const la30 = await tool('list_added', { days: 30, include_repeats: true, limit: 500 });
  assert(la30.items.some((x) => x.id === laD.id) && la30.items.some((x) => x.id === laC.id) && la30.by_source.repeat >= 1, 'list_added: 30 days, repeats included');
  db.tasks = db.tasks.filter((t) => ![laA.id, laB.id, laC.id, laD.id].includes(t.id)); db.projects = db.projects.filter((p) => p.id !== 'laP');
}
// A completed project of the same name: a live namesake wins, and a card never lands in a closed one.
{
  const now = new Date().toISOString();
  db.projects.push({ id: 'cpMov', user_id: UID, name: 'Namesake films', status: 'completed', completed_at: now, kind: 'parallel', folder_id: null, sort: 0, created_at: now });
  let err = ''; try { await tool('capture', { title: 'Watch the hummingbird film', project: 'namesake films' }); } catch (e) { err = e.message; }
  assert(/is completed/.test(err) && /update_project/.test(err), 'capture refuses a completed project and says how to reopen it');
  const cpT = await tool('capture', { title: 'Watch the hummingbird film' });
  err = ''; try { await tool('update_task', { id: cpT.id, project: 'Namesake films' }); } catch (e) { err = e.message; }
  assert(/is completed/.test(err), 'update_task refuses to move a card into a completed project');
  db.projects.push({ id: 'cpMov2', user_id: UID, name: 'Namesake films', status: 'active', completed_at: null, kind: 'parallel', folder_id: null, sort: 0, created_at: now });
  const cpU = await tool('update_task', { id: cpT.id, project: 'Namesake films' });
  assert(cpU.project_id === 'cpMov2', 'with a live project of that name, the name means the live one');
  db.projects = db.projects.filter((p) => !['cpMov', 'cpMov2'].includes(p.id)); db.tasks = db.tasks.filter((t) => t.id !== cpT.id);
}
// ---------- pairing: POST /pair trades a code from a copied prompt for this computer's own token, once ----------
{
  const hashOf = (s) => createHash('sha256').update(s).digest('hex');
  const UID2 = '22222222-2222-2222-2222-222222222222';
  const mins = (n) => new Date(Date.now() + n * 60000).toISOString();
  const code = (ch) => 'pair_' + ch.repeat(32);
  db.pairing_codes = [
    { id: 'pc1', user_id: UID, code_hash: hashOf(code('A')), expires_at: mins(10), used_at: null },
    { id: 'pc2', user_id: UID, code_hash: hashOf(code('B')), expires_at: mins(-1), used_at: null },
    { id: 'pc3', user_id: UID2, code_hash: hashOf(code('C')), expires_at: mins(10), used_at: null },
    { id: 'pc4', user_id: UID, code_hash: hashOf(code('D')), expires_at: mins(10), used_at: null },
    { id: 'pc5', user_id: UID, code_hash: hashOf(code('E')), expires_at: mins(10), used_at: null },
  ];
  const before = db.api_tokens.length;
  let n = 0; const orig = globalThis.fetch; globalThis.fetch = (...x) => { n++; return orig(...x); };
  const pair = async (body, { type = 'application/x-www-form-urlencoded', method = 'POST', e = env, headers = {} } = {}) => {
    n = 0;
    const r = await worker.fetch(new Request('https://mcp.todotooling.com/pair', { method, headers: { ...(type ? { 'Content-Type': type } : {}), ...headers }, body: method === 'POST' ? body : undefined }), e, ctx);
    const raw = await r.text();
    return { status: r.status, raw, requests: n, cache: r.headers.get('Cache-Control'), kind: r.headers.get('Content-Type') };
  };
  // What the copied command sends: curl -d code=… --data-urlencode "name=…", and it reads the body as the token.
  const ok = await pair(`code=${code('A')}&name=${encodeURIComponent('Claude Code on test-mac\n')}`);
  const tok = ok.raw.trim();
  const row = db.api_tokens.find((x) => x.token_hash === hashOf(tok));
  assert(ok.status === 200 && /^tt_[A-Za-z0-9_-]{43}$/.test(tok) && ok.raw === `${tok}\n` && ok.kind.startsWith('text/plain') && ok.cache === 'no-store', '/pair: a live code answers with a new token and nothing else, as plain text, never cached');
  assert(row && row.user_id === UID && row.scope === 'full' && row.name === 'Claude Code on test-mac' && row.token_hint === tok.slice(-4) && !JSON.stringify(db.api_tokens).includes(tok) && !JSON.stringify(globalThis.pairCalls).includes(tok),
    '/pair: the token row is the owner’s, named for the computer, and only the hash was sent to the database');
  assert(ok.requests === 1, `/pair: one request to the database (${ok.requests})`);
  assert(db.pairing_codes[0].used_at && db.pairing_codes[0].token_id === row.id, '/pair: the code is marked used, with the token it made');
  const viaNew = await call('tools/call', { name: 'list_inbox', arguments: {} }, tok);
  assert(viaNew.status === 200 && !viaNew.body.result.isError, '/pair: the new token opens the MCP');
  const again = await pair(`code=${code('A')}&name=Second`);
  assert(again.status === 410 && /already used/.test(again.raw) && /fresh prompt/.test(again.raw) && !/tt_/.test(again.raw) && db.api_tokens.length === before + 1, '/pair: a used code is refused in words, and makes no second token');
  const late = await pair(`code=${code('B')}`);
  assert(late.status === 410 && /expired/.test(late.raw) && /ten minutes/.test(late.raw) && !db.pairing_codes[1].used_at && db.api_tokens.length === before + 1, '/pair: an expired code is refused in words and stays unspent');
  const unknown = await pair(`code=${code('Z')}`);
  assert(unknown.status === 404 && /does not know this pairing code/.test(unknown.raw) && unknown.requests === 1, '/pair: an unknown code is refused in words');
  for (const [what, body] of [['no code', 'name=x'], ['a short code', 'code=pair_abc'], ['an agent token', `code=${TOKEN}`], ['a code with an injected filter', `code=${code('A')}%26select=*`], ['an empty body', '']]) {
    const r = await pair(body);
    assert(r.status === 400 && /not a pairing code/.test(r.raw) && r.requests === 0, `/pair: ${what} is refused without asking the database`);
  }
  const big = await pair(`code=${'x'.repeat(3000)}`);
  assert(big.status === 413 && big.requests === 0, '/pair: an oversized body is refused unread');
  const get = await pair(null, { method: 'GET', type: '' });
  assert(get.status === 405 && /POST only/.test(get.raw) && get.requests === 0, '/pair: GET is refused (a code never rides in an address)');
  // Another user's code: whoever sends it, the token is for the code's owner and opens only their account.
  const other = await pair(JSON.stringify({ code: code('C') }), { type: 'application/json', headers: { Authorization: `Bearer ${TOKEN}` } });
  const oj = JSON.parse(other.raw); const orow = db.api_tokens.find((x) => x.token_hash === hashOf(oj.token));
  db.tasks.push({ id: 'pairOther', user_id: UID2, title: 'Only the second account sees this', in_inbox: true, completed_at: null, dropped_at: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), notes: '' });
  const theirs = await call('tools/call', { name: 'list_inbox', arguments: {} }, oj.token);
  const mine = await tool('list_inbox', {});
  assert(other.status === 200 && orow.user_id === UID2 && /^Paired [A-Z][a-z]{2} \d{1,2}, \d{4}$/.test(oj.name) && orow.name === oj.name, '/pair: JSON in, JSON out; with no name the token is named for the day');
  assert(theirs.body.result.content[0].text.includes('Only the second account sees this') && !JSON.stringify(mine).includes('Only the second account sees this'), '/pair: another user’s code makes a token for that user only, whoever sends it');
  const jsonLate = await pair(JSON.stringify({ code: code('B') }), { type: 'application/json' });
  assert(jsonLate.status === 410 && /expired/.test(JSON.parse(jsonLate.raw).error), '/pair: a JSON caller gets the reason as { error }');
  // The rate limit: past ten tries a minute an address is turned away before anything is read.
  let asked = null; const limited = { ...env, PAIR_LIMIT: { limit: async (k) => { asked = k; return { success: false }; } } };
  const slow = await pair(`code=${code('D')}`, { e: limited, headers: { 'CF-Connecting-IP': '203.0.113.7' } });
  assert(slow.status === 429 && /Wait a minute/.test(slow.raw) && slow.requests === 0 && asked.key === '203.0.113.7' && !db.pairing_codes[3].used_at, '/pair: over the limit, the address waits and the code is untouched');
  const allowed = await pair(`code=${code('D')}`, { e: { ...env, PAIR_LIMIT: { limit: async () => ({ success: true }) } } });
  assert(allowed.status === 200 && allowed.requests === 1, '/pair: under the limit it goes through');
  // Two at once for one code: the database's row lock lets one through (the mirror answers in turn).
  const [r1, r2] = await Promise.all([pair(`code=${code('E')}`), pair(`code=${code('E')}`)]);
  assert([r1.status, r2.status].sort().join() === '200,410', '/pair: two trades of one code at once make one token');
  // A paired token is an ordinary one: revoked in Settings (the row removed), it stops working.
  db.api_tokens = db.api_tokens.filter((x) => x.id !== row.id);
  assert((await call('tools/list', undefined, tok)).status === 401, '/pair: revoking the token in Settings shuts it out');
  const mcpWithCode = await call('tools/list', undefined, code('D'));
  assert(mcpWithCode.status === 401, 'a pairing code is not a token: the MCP refuses it');
  globalThis.fetch = orig;
  db.api_tokens = db.api_tokens.filter((x) => x.id === 't1' || !x.name || !/^(Paired|Claude Code on|Second)/.test(x.name)); db.tasks = db.tasks.filter((t) => t.id !== 'pairOther'); delete db.pairing_codes;
}
{ // Day buckets: the same rows and the same gate as the app (js/bucket-rules.js)
  const today = localToday(); const yesterday = plusDays(-1);
  db.daily_reviews = []; db.daily_ticks = []; // a fresh day
  const refused = async (args) => { try { await tool('day_buckets', args); return ''; } catch (e) { return e.message; } };
  const stamp = () => ({ created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
  const none = await tool('day_buckets', {});
  assert(none.buckets.length === 0 && /setup/.test(none.note), 'day_buckets: with none yet it says how to start');
  const s0 = await tool('day_buckets', { action: 'setup' });
  const [b1, b2, b3] = s0.buckets.map((b) => b.id);
  assert(s0.buckets.map((b) => b.name).join('|') === 'Keep me level|Must happen today|Move one project|Everything else' && s0.buckets[3].rest && s0.buckets[1].six_lands_here && s0.open.name === 'Keep me level' && s0.buckets[0].state === 'nothing in it yet' && s0.buckets[1].state === 'after the open one' && db.day_buckets.every((b) => b.user_id === UID), 'day_buckets setup: the four to start from, in order, the first one open');
  assert(/already/.test(await refused({ action: 'setup' })), 'day_buckets setup: not twice');
  const mk = (o) => { const t = { id: id(), user_id: UID, in_inbox: false, completed_at: null, dropped_at: null, planned_at: null, notes: '', ...stamp(), ...o }; db.tasks.push(t); return t; };
  const walk = mk({ title: 'Walk before screens', daily: { tier: 'must', since: plusDays(-30) } });
  const c1 = mk({ title: 'Get plans released' }); const c2 = mk({ title: 'Write recovery instructions' });
  await tool('day_buckets', { action: 'add_daily', bucket: 'Keep me level', id: walk.id });
  const s1 = await tool('day_buckets', { action: 'add_label', bucket: 'keep me level', title: 'Lunch away from the desk', every_day: true });
  const lunch = s1.buckets[0].lines[1];
  assert(s1.buckets[0].count === '0 of 2' && s1.buckets[0].state === 'filling' && s1.buckets[0].lines.map((l) => l.kind).join() === 'daily,label' && lunch.every_day && s1.open.next === 'Walk before screens' && db.day_bucket_lines.every((l) => l.user_id === UID), 'day_buckets: a daily and a label in a bucket, found by its name; the open bucket says what is next');
  assert(/not a daily/.test(await refused({ action: 'add_daily', bucket: b1, id: c1.id })), 'day_buckets add_daily: an ordinary card is not a daily line');
  await tool('day_buckets', { action: 'add_card', bucket: 'Move one project', ids: [c2.id] });
  const s3 = await tool('day_buckets', { action: 'add_card', bucket: b2, ids: [c1.id] });
  const row = db.daily_reviews.find((r) => r.day === today && r.user_id === UID);
  assert(row.focus.join() === [c2.id, c1.id].join() && row.buckets.of[c2.id] === b3 && row.buckets.of[c1.id] === b2 && chicago(c1.planned_at).startsWith(today) && s3.buckets[1].lines[0].kind === 'card' && s3.buckets[2].count === '0 of 1', 'day_buckets add_card: onto the day’s list (the one six shows), planned today, each in its bucket');
  const t1 = await tool('day_buckets', { action: 'tick', title: 'Walk before screens' });
  assert(db.daily_ticks.some((x) => x.task_id === walk.id && x.day === today && x.state === 'done') && t1.buckets[0].count === '1 of 2' && t1.open.next === 'Lunch away from the desk', 'day_buckets tick: a daily line is the daily’s own tick for today');
  const t2 = await tool('day_buckets', { action: 'tick', line: lunch.id });
  assert(t2.buckets[0].state === 'full' && t2.open.name === 'Must happen today' && row.buckets.ticked.join() === lunch.id && row.buckets.record[b1].state === 'full' && row.buckets.record[b2].state === 'open', 'day_buckets tick: a full bucket pours into the next, and the day’s record is written');
  assert(/complete_task/.test(await refused({ action: 'tick', title: 'Get plans released' })), 'day_buckets tick: a card is finished with complete_task');
  const u1 = await tool('day_buckets', { action: 'untick', title: 'Walk before screens' });
  assert(u1.open.name === 'Keep me level' && db.daily_ticks.find((x) => x.task_id === walk.id).state === 'cleared', 'day_buckets untick: the tick is cleared, never deleted, and the bucket is open again');
  const ahead = await tool('day_buckets', { action: 'add_label', bucket: b3, title: 'Sketch the plan' });
  const t3 = await tool('day_buckets', { action: 'tick', title: 'Sketch the plan' });
  assert(/ahead of its turn/.test(t3.said) && t3.open.name === 'Keep me level' && t3.buckets[2].count === '1 of 2' && ahead.buckets[2].lines.length === 2, 'day_buckets: the order is a nudge: a tick ahead counts, and it says which bucket is still open');
  await tool('day_buckets', { action: 'tick', title: 'Walk before screens' });
  const n1 = await tool('day_buckets', { action: 'not_today', bucket: 'Must happen today' });
  assert(n1.buckets[1].state === 'not today' && n1.open.name === 'Move one project' && row.buckets.record[b2].state === 'skipped', 'day_buckets not_today: set aside, recorded as skipped, and the next one opens');
  const g1 = await tool('day_buckets', { action: 'time_goal', bucket: 'Move one project', minutes: 45 });
  assert(g1.buckets[2].time.goal === 45 && g1.buckets[2].time.minutes === 0 && /45 minutes/.test(g1.said) && /1 to 600/.test(await refused({ action: 'time_goal', bucket: b3, minutes: 601 })) && /no time goal/.test(await refused({ action: 'start_timer', bucket: b1 })), 'day_buckets time_goal: a bucket can also fill by minutes; a timer needs a goal');
  await tool('day_buckets', { action: 'add_minutes', bucket: b3, minutes: 15 });
  const tm = await tool('day_buckets', { action: 'start_timer', bucket: 'Move one project' });
  assert(tm.buckets[2].time.timer_running && tm.buckets[2].time.minutes === 15 && tm.buckets[2].state === 'filling', 'day_buckets: minutes written down, then a timer');
  row.buckets.timing[b3] = new Date(Date.now() - 31 * 60000).toISOString(); // 31 minutes go by
  const f1 = await tool('day_buckets', {});
  assert(f1.buckets[2].state === 'full' && f1.buckets[2].time.filled_by_time && f1.buckets[2].time.minutes === 46 && f1.through && f1.open.name === 'Everything else' && f1.buckets[3].state === 'open', 'day_buckets: the minutes reaching the goal fill the bucket, and the day is through');
  await tool('day_buckets', { action: 'stop_timer', bucket: b3 });
  assert(row.buckets.minutes[b3] === 46 && !row.buckets.timing[b3] && row.buckets.record[b3].by === 'minutes' && row.buckets.record[b3].goal === 45, 'day_buckets stop_timer: its whole minutes are kept, and the record says it was filled by time');
  await tool('day_buckets', { action: 'take_back', bucket: 'Must happen today' });
  const mv = await tool('day_buckets', { action: 'move_line', title: 'Get plans released', bucket: 'Keep me level' });
  assert(row.buckets.of[c1.id] === b1 && mv.buckets[0].count === '2 of 3' && mv.open.name === 'Keep me level' && row.focus.length === 2, 'day_buckets move_line: a card moves to another bucket and stays on the day’s list');
  const out = await tool('day_buckets', { action: 'take_out', title: 'Lunch away from the desk' });
  assert(db.day_bucket_lines.find((l) => l.id === lunch.id).archived_at && db.day_bucket_lines.length === 3 && /put away/.test(out.said) && out.buckets[0].count === '1 of 2' && /six remove/.test(await refused({ action: 'take_out', title: 'Get plans released' })), 'day_buckets take_out: a label is put away, never deleted; a card comes off with six remove');
  await tool('day_buckets', { action: 'add_bucket', name: 'Deep work' });
  const mb = await tool('day_buckets', { action: 'move_bucket', bucket: 'Deep work', to: '1' });
  assert(mb.buckets.map((b) => b.name).join('|') === 'Deep work|Keep me level|Must happen today|Move one project|Everything else' && mb.open.name === 'Deep work', 'day_buckets add_bucket, move_bucket: a new one goes last of the lined ones and can be moved first');
  await tool('day_buckets', { action: 'rename_bucket', bucket: 'Deep work', name: 'Focus' });
  const pa = await tool('day_buckets', { action: 'put_away_bucket', bucket: 'Focus' });
  assert(pa.put_away.map((b) => b.name).join() === 'Focus' && pa.buckets.length === 4 && db.day_buckets.length === 5 && /rest of the lists/.test(await refused({ action: 'put_away_bucket', bucket: 'Everything else' })), 'day_buckets rename_bucket, put_away_bucket: kept, not deleted; the rest stays');
  const bb = await tool('day_buckets', { action: 'bring_back_bucket', bucket: 'Focus' });
  assert(bb.buckets.length === 5 && !bb.put_away.length, 'day_buckets bring_back_bucket');
  await tool('day_buckets', { action: 'put_away_bucket', bucket: 'Focus' });
  const sx = await tool('day_buckets', { action: 'six_lands_here', bucket: 'Keep me level' });
  assert(sx.buckets[0].six_lands_here && !sx.buckets[1].six_lands_here, 'day_buckets six_lands_here: one bucket takes the cards that have no bucket of their own');
  // Yesterday's one-off label, left unticked, comes over once.
  db.day_bucket_lines.push({ id: id(), user_id: UID, bucket_id: b2, kind: 'label', title: 'Text Dale about Saturday', day: yesterday, sort: 0, ...stamp() });
  db.daily_reviews.push({ id: id(), user_id: UID, day: yesterday, focus: [], carried: [], buckets: { ticked: [] } });
  const cy = await tool('day_buckets', { action: 'carry' });
  const came = cy.buckets[1].lines.find((l) => l.title === 'Text Dale about Saturday');
  const again = await tool('day_buckets', { action: 'carry' });
  assert(came && came.from_yesterday && !came.every_day && again.buckets[1].lines.filter((l) => l.title === 'Text Dale about Saturday').length === 1 && row.carried_at, 'day_buckets carry: yesterday’s unticked label comes over once, marked');
  const un = await tool('day_buckets', { action: 'undo_carry' });
  assert(!un.buckets[1].lines.some((l) => l.title === 'Text Dale about Saturday') && db.day_bucket_lines.find((l) => l.id === came.id).archived_at, 'day_buckets undo_carry: what came over is put away again');
  db.day_buckets.push({ id: id(), user_id: '22222222-2222-2222-2222-222222222222', name: 'Theirs', kind: 'lines', sort: 0, ...stamp() });
  const fin = await tool('day_buckets', {});
  assert(!JSON.stringify(fin).includes('Theirs') && /No bucket/.test(await refused({ action: 'rename_bucket', bucket: 'Theirs', name: 'Mine' })) && globalThis.bucketCalls.every((c) => c.owner === UID && c.p_day === today), 'day_buckets: only the token owner’s buckets, and every change names the owner and today');
}
{ // the shelf: books, beakers, businesses (mcp/src/shelf.js; the database's rules are tested in supabase/tests/shelf.sql)
  const refused = async (args) => { try { await tool('shelf', args); return ''; } catch (e) { return e.message; } };
  const ago = (d) => new Date(Date.now() - d * 86400000).toISOString();
  assert(TOOL_NAMES.includes('shelf'), 'shelf tool listed');
  const empty = await tool('shelf', {});
  assert(empty.on_the_shelf === 0 && empty.shelves.map((s) => s.name).join('|') === 'Books · Planning|Beakers · Building|Businesses · Selling' && /only when they ask/.test(empty.note) && db.shelf_items.length === 0, 'shelf: empty at first, with the three stages and their labels, and nothing is put on it');
  // an idea
  const a1 = await tool('shelf', { action: 'add_idea', name: 'Solar kiln' });
  const kiln = db.shelf_items.find((x) => x.name === 'Solar kiln');
  assert(kiln.shape === 'book' && kiln.user_id === UID && a1.item.stage_name === 'Book · Planning' && a1.item.questions_open === 2 && a1.item.history.length === 1 && /Put on the shelf as a book \(planning\)/.test(a1.item.history[0].line) && /a book \(planning\)/.test(a1.said), 'shelf add_idea: on Books, and the database wrote the first line');
  assert(/already on the shelf/.test(await refused({ action: 'add_idea', name: 'solar kiln' })) && /name is required/.test(await refused({ action: 'add_idea' })) && /stage is one of/.test(await refused({ action: 'add_idea', name: 'X', stage: 'bottle' })), 'shelf add_idea: a name, once, on a real stage');
  await tool('shelf', { action: 'set_answers', item: 'Solar kiln', best: 'Dry my own oak', notes: 'Start small' });
  assert(kiln.best === 'Dry my own oak' && kiln.notes === 'Start small' && (await tool('shelf', { action: 'item', item: kiln.id })).questions_open === 1, 'shelf set_answers: an idea keeps its own answers');
  // moves
  const m1 = await tool('shelf', { action: 'move', item: 'Solar kiln', stage: 'building' });
  assert(kiln.shape === 'beaker' && m1.item.stages.map((x) => x.state).join() === 'reached,here,ahead' && db.shelf_log.filter((l) => l.item_id === kiln.id && l.kind === 'moved' && l.from_shape === 'book' && l.to_shape === 'beaker').length === 1 && m1.item.last_worked_on.what === 'became a beaker (building)', 'shelf move: by label, dated by the database, and it counts as worked on');
  assert(/already a beaker/.test((await tool('shelf', { action: 'move', item: kiln.id, stage: 'beaker' })).said) && db.shelf_log.filter((l) => l.kind === 'moved').length === 1, 'shelf move: to where it is writes nothing');
  const u1 = await tool('shelf', { action: 'undo_move', item: 'Solar kiln' });
  assert(kiln.shape === 'book' && db.shelf_log.filter((l) => l.item_id === kiln.id && l.kind === 'moved').every((l) => l.archived_at) && u1.item.history.length === 1 && globalThis.shelfCalls.some((c) => c.p_log && c.owner === UID) && /no move to take back/.test(await refused({ action: 'undo_move', item: kiln.id })), 'shelf undo_move: back where it was, the line archived, none added');
  await tool('shelf', { action: 'move', item: kiln.id, stage: 'business' });
  assert((await tool('shelf', { action: 'item', item: kiln.id })).stages.map((x) => x.state).join() === 'reached,skipped,here', 'shelf: a stage jumped past reads skipped');
  // progress and dates
  const l1 = await tool('shelf', { action: 'log_progress', item: kiln.id, note: 'Cut the polycarbonate' });
  const worked = db.shelf_log.find((l) => l.kind === 'worked');
  assert(worked.note === 'Cut the polycarbonate' && worked.user_id === UID && l1.item.last_worked_on.what === '“Cut the polycarbonate”', 'shelf log_progress: a "worked" line, and it is the last thing done');
  const moved = db.shelf_log.find((l) => l.item_id === kiln.id && l.kind === 'moved' && !l.archived_at);
  const c1 = await tool('shelf', { action: 'correct_date', line: moved.id, date: '2025-03-01' });
  assert(moved.at.startsWith('2025-03-01') && c1.item.stages[2].day === '2025-03-01' && /hasn’t happened/.test(await refused({ action: 'correct_date', line: moved.id, date: plusDays(3) })) && /YYYY-MM-DD/.test(await refused({ action: 'correct_date', line: moved.id, date: 'March' })), 'shelf correct_date: a line’s real day, never one that has not happened');
  await tool('shelf', { action: 'take_back_line', line: worked.id });
  assert(!!worked.archived_at && !(await tool('shelf', { action: 'item', item: kiln.id })).history.some((h) => h.id === worked.id) && /Only a “worked” line/.test(await refused({ action: 'take_back_line', line: moved.id })), 'shelf take_back_line: a logged line is archived; a move is not taken back this way');
  await tool('shelf', { action: 'bring_back_line', line: worked.id });
  assert(!worked.archived_at && db.shelf_log.length === 4, 'shelf bring_back_line: and back again; nothing was deleted');
  // places for files
  const p1 = await tool('shelf', { action: 'add_place', item: kiln.id, device: 'Shop Mac', path: '~/_SYNC/_Todo/solar-kiln' });
  const place = db.shelf_files[0];
  assert(place.device === 'Shop Mac' && p1.item.places.length === 1 && /Nothing was read or uploaded/.test(p1.said) && /starts with/.test(await refused({ action: 'add_place', item: kiln.id, device: 'Shop Mac', path: 'solar-kiln' })) && /device is required/.test(await refused({ action: 'add_place', item: kiln.id, path: '/x' })), 'shelf add_place: device · path, a real path and a named device');
  await tool('shelf', { action: 'put_away_place', place: place.id });
  const p2 = await tool('shelf', { action: 'item', item: kiln.id });
  await tool('shelf', { action: 'bring_back_place', place: place.id });
  assert(p2.places.length === 0 && p2.places_put_away.length === 1 && db.shelf_files.length === 1 && !place.archived_at, 'shelf places: put away and brought back, never deleted');
  // a project on the shelf
  const proj = await tool('create_project', { name: 'Pipe-sizing calculator', gain: 'Every estimate sized in a minute', cost_to_build: 'About 40 evenings' });
  assert(db.projects.find((p) => p.id === proj.id).build_cost === 'About 40 evenings' && proj.cost_to_build === 'About 40 evenings' && (await tool('update_project', { project: proj.id, cost_to_build: '40 evenings and the tables' })).cost_to_build === '40 evenings and the tables', 'projects carry cost_to_build (the shelf’s second question)');
  db.tasks.push({ id: id(), user_id: UID, title: 'Add gas pipe sizing', project_id: proj.id, in_inbox: false, completed_at: null, dropped_at: null, daily: null, created_at: ago(20), updated_at: ago(20) },
    { id: id(), user_id: UID, title: 'Fixture units', project_id: proj.id, in_inbox: false, completed_at: ago(1), dropped_at: null, daily: null, created_at: ago(40), updated_at: ago(1) });
  const s1 = await tool('shelf', { action: 'shelve_project', project: 'Pipe-sizing calculator' });
  const pipe = db.shelf_items.find((x) => x.project_id === proj.id);
  assert(pipe.shape === 'beaker' && s1.item.project.id === proj.id && s1.item.best_possible_outcome === 'Every estimate sized in a minute' && s1.item.cost_to_build === '40 evenings and the tables' && !s1.item.questions_open && s1.item.last_worked_on.what === 'a card finished' && s1.item.done_this_month === 1 && s1.item.open_cards === 1, 'shelf shelve_project: on Beakers, with the project’s own answers and what was done lately');
  assert(/already on the shelf/.test((await tool('shelf', { action: 'shelve_project', project: proj.id })).said) && db.shelf_items.filter((x) => x.project_id === proj.id).length === 1, 'shelf: a project is on the shelf at most once');
  await tool('shelf', { action: 'set_answers', item: 'Pipe-sizing calculator', best: 'Sized on the truck', cost: 'A winter' });
  const pr = db.projects.find((p) => p.id === proj.id);
  assert(pr.purpose === 'Sized on the truck' && pr.build_cost === 'A winter' && pipe.best === '' && /update_project/.test(await refused({ action: 'rename', item: pipe.id, name: 'Other' })), 'shelf set_answers: with a project they are the project’s fields, and its name is the project’s');
  // gathering dust
  db.shelf_log.filter((l) => l.item_id === kiln.id).forEach((l) => { l.at = ago(120); });
  const dusty = await tool('shelf', {});
  assert(dusty.gathering_dust.length === 1 && dusty.gathering_dust[0].id === kiln.id && dusty.gathering_dust[0].quiet === '4 months' && dusty.shelves[2].items[0].gathering_dust === '4 months' && !dusty.shelves[1].items[0].gathering_dust && dusty.shelves[1].items[0].name === 'Pipe-sizing calculator', 'shelf list: the quiet one reads gathering dust, the worked-on one does not');
  // attach, detach, make a project
  await tool('shelf', { action: 'add_idea', name: 'Rainwater kits', stage: 'beaker' });
  const rain = db.shelf_items.find((x) => x.name === 'Rainwater kits');
  await tool('shelf', { action: 'set_answers', item: rain.id, best: 'Tanks in every yard', cost: 'A van' });
  const proj2 = await tool('create_project', { name: 'Rainwater tank kits', gain: 'Their own answer' });
  const at1 = await tool('shelf', { action: 'attach_project', item: rain.id, project: proj2.id });
  const pr2 = db.projects.find((p) => p.id === proj2.id);
  assert(rain.project_id === proj2.id && pr2.purpose === 'Their own answer' && pr2.build_cost === 'A van' && rain.cost === '' && rain.best === 'Tanks in every yard' && at1.item.kept_on_item.best_possible_outcome === 'Tanks in every yard' && at1.item.name === 'Rainwater tank kits' && /already on the shelf/.test(await refused({ action: 'attach_project', item: kiln.id, project: proj2.id })), 'shelf attach_project: answers go where the project says nothing; where both speak the project’s stands and the idea’s is kept');
  await tool('shelf', { action: 'detach_project', item: rain.id });
  assert(rain.project_id === null && rain.name === 'Rainwater tank kits' && pr2.build_cost === 'A van' && db.projects.some((p) => p.id === proj2.id), 'shelf detach_project: an idea again; the project is as it was');
  assert(/attach_project/.test(await refused({ action: 'make_project', item: rain.id })), 'shelf make_project: a live namesake is attached, not doubled');
  const mk = await tool('shelf', { action: 'make_project', item: kiln.id });
  const made = db.projects.find((p) => p.id === mk.project_id);
  assert(made.name === 'Solar kiln' && made.user_id === UID && made.purpose === 'Dry my own oak' && made.notes === 'Start small' && kiln.project_id === made.id && kiln.best === '' && mk.item.best_possible_outcome === 'Dry my own oak', 'shelf make_project: the idea becomes a project with its answers and notes');
  // off the shelf and back
  const before = db.shelf_items.length;
  const off = await tool('shelf', { action: 'take_off', item: 'Pipe-sizing calculator' });
  assert(!!pipe.archived_at && db.shelf_items.length === before && pr.status === 'active' && /project is untouched/.test(off.said) && db.shelf_log.some((l) => l.item_id === pipe.id && l.kind === 'put_away') && (await tool('shelf', {})).taken_off.some((x) => x.id === pipe.id) && /taken off the shelf/.test(await refused({ action: 'move', item: 'Pipe-sizing calculator', stage: 'book' })), 'shelf take_off: off the shelf, kept, the project untouched');
  const back = await tool('shelf', { action: 'shelve_project', project: proj.id });
  assert(!pipe.archived_at && back.item.id === pipe.id && pipe.shape === 'beaker' && db.shelf_log.some((l) => l.item_id === pipe.id && l.kind === 'brought_back') && /back on the shelf/.test(back.said), 'shelf: shelving it again brings the same item back with its history');
  await tool('shelf', { action: 'take_off', item: pipe.id });
  await tool('shelf', { action: 'put_back', item: pipe.id });
  assert(!pipe.archived_at && back.item.history.length >= 3, 'shelf put_back');
  // another account, and the cost of a call
  db.shelf_items.push({ id: 'their-item', user_id: '22222222-2222-2222-2222-222222222222', name: 'Theirs', shape: 'book', project_id: null, best: '', cost: '', notes: '', sort: 0, archived_at: null, created_at: ago(1), updated_at: ago(1) });
  assert(!JSON.stringify(await tool('shelf', {})).includes('Theirs') && /Nothing on the shelf/.test(await refused({ action: 'move', item: 'Theirs', stage: 'beaker' })) && /Nothing on the shelf/.test(await refused({ action: 'take_off', item: 'their-item' })) && globalThis.shelfCalls.every((c) => c.owner === UID), 'another user’s shelf is not read or changed');
  const real = globalThis.fetch; let n = 0; const cost = {};
  globalThis.fetch = (u, ...x) => { n += 1; return real(u, ...x); };
  try { for (const [k, args] of [['list', {}], ['item', { action: 'item', item: kiln.id }], ['move', { action: 'move', item: rain.id, stage: 'business' }], ['log', { action: 'log_progress', item: rain.id, note: 'Called the tank supplier' }]]) { n = 0; await tool('shelf', args); cost[k] = n; } } finally { globalThis.fetch = real; }
  assert(Object.values(cost).every((v) => v <= 14), `shelf: a handful of requests a call (${Object.entries(cost).map(([k, v]) => `${k} ${v}`).join(', ')})`);
}
console.log('ALL PASSED');
