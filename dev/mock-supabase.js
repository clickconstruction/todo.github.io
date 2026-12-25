// Local UI test harness: an in-memory stand-in for Supabase, loaded only on
// localhost with ?mock in the URL (see index.html). It supports the query chains
// the app uses and mirrors the database rules (no deletes, group completion,
// complete-with-last-action, review schedule) so UI tests match production.
// Inspect or reset state from the console: window.__mock.tables, window.__mock.reset().
(function () {
  const uid = 'u1';
  // Trying things by hand: the mock keeps its tables in this browser (localStorage), so a reload finds them as
  // they were left, and its clock can be moved on a day at a time to see tomorrow start (window.__mock.jump(1), or
  // the links at the foot of the buckets page). __mock.reset() (the smoke suites) goes back to the plain seed on
  // the real clock and stops saving, so a suite never reads or leaves a saved day.
  const STORE = 'todo.mock.v1';
  const SHIFT = 'todo.mock.shift';
  const RealDate = Date;
  const stored = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const shiftDays = Number(stored(SHIFT)) || 0;
  let shiftMs = shiftDays * 86400000;
  if (shiftDays) {
    class MockDate extends RealDate {
      constructor(...a) { if (a.length) super(...a); else super(RealDate.now() + shiftMs); }
      static now() { return RealDate.now() + shiftMs; }
    }
    window.Date = MockDate;
  }
  let n = 0;
  const id = () => `m${++n}`;
  const now = () => new Date().toISOString();
  const at = (days, hour = 10) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0); return d.toISOString(); };

  function seed() {
    const T = (o) => ({ user_id: uid, field_skips: [], card_intent: null, complete_with_last: true, parent_id: null, project_id: null, in_inbox: false, notes: '', completion_note: '', flagged: false,
      defer_at: null, planned_at: null, due_at: null, estimate_minutes: null, completed_at: null, dropped_at: null, source: 'app',
      energy: null, daily: null, waiting_on: null, delegated_at: null, follow_up_at: null, agenda_for: null, tickler: false, reference_id: null, sort: 0, created_at: at(-20), updated_at: at(-1), ...o });
    const P = (o) => ({ user_id: uid, folder_id: null, notes: '', status: 'active', kind: 'parallel', complete_with_last: false, flagged: false,
      review_every_days: 7, review_every: 1, review_unit: 'week', last_reviewed_at: null, next_review_at: null, completed_at: null, sort: 0,
      defer_at: null, planned_at: null, due_at: null, estimate_minutes: null, place_id: null, location_trigger: null, location_radius_m: null,
      created_at: at(-30), updated_at: at(-1), ...o });
    return {
      folders: [
        { id: 'f1', user_id: uid, name: 'PRIORITIES', sort: 0, archived_at: null, created_at: at(-40) },
        { id: 'f2', user_id: uid, name: 'Personal', sort: 1, archived_at: null, created_at: at(-40) },
      ],
      projects: [
        P({ id: 'p1', folder_id: 'f1', name: 'Click Plumbing', sort: 0, last_reviewed_at: at(-10) }),
        P({ id: 'p2', folder_id: 'f2', name: 'End of Life Planning', kind: 'sequential', sort: 1, notes: 'Make sure family knows what to do.' }),
        P({ id: 'p3', folder_id: 'f2', name: 'Driveway Trailer', sort: 2, complete_with_last: true, last_reviewed_at: at(-1) }),
        P({ id: 'p4', folder_id: null, name: 'Errands', kind: 'single_actions', sort: 3, flagged: true }),
        P({ id: 'p5', folder_id: 'f1', name: 'Doctor integration', status: 'on_hold', sort: 4, last_reviewed_at: at(-100) }),
      ],
      tags: [
        { id: 'g1', user_id: uid, name: 'Laptop', parent_id: null, sort: 0 },
        { id: 'g2', user_id: uid, name: 'Phone', parent_id: null, sort: 1 },
        { id: 'g3', user_id: uid, name: 'Waiting', parent_id: null, sort: 2 },
        { id: 'g4', user_id: uid, name: 'Hiro', parent_id: 'g3', sort: 0 },
      ],
      task_tags: [
        { task_id: 't1', tag_id: 'g2', user_id: uid },
        { task_id: 't6', tag_id: 'g1', user_id: uid },
        { task_id: 't10', tag_id: 'g4', user_id: uid },
      ],
      project_tags: [{ project_id: 'p1', tag_id: 'g1', user_id: uid }],
      tasks: [
        T({ id: 't1', project_id: 'p1', title: 'Call GVEC about utilities', notes: 'Account 4471', due_at: at(-2, 17), estimate_minutes: 15, sort: 0 }),
        T({ id: 't2', project_id: 'p1', title: 'Order fittings for Jodi', planned_at: at(0, 9), sort: 1 }),
        T({ id: 't3', project_id: 'p1', title: 'Get plans released', due_at: at(0, 17), flagged: true, sort: 2 }),
        T({ id: 't4', project_id: 'p2', title: 'Write recovery instructions', sort: 0, estimate_minutes: 60 }),
        T({ id: 't5', project_id: 'p2', title: 'Make funeral playlist', sort: 1 }),
        T({ id: 't6', project_id: 'p2', title: 'Inside deadmans switch', sort: 2 }),
        T({ id: 't7', project_id: 'p2', parent_id: 't6', title: 'Asset holdings list', sort: 0 }),
        T({ id: 't8', project_id: 'p2', parent_id: 't6', title: 'Last will and testament', sort: 1 }),
        T({ id: 't9', project_id: 'p3', title: 'Measure driveway', planned_at: at(2, 9), sort: 0 }),
        T({ id: 't10', project_id: 'p4', title: 'Pick up cp33', defer_at: at(3, 0), sort: 0, estimate_minutes: 5 }),
        T({ id: 't11', project_id: 'p4', title: 'Buy fuel filter', sort: 1, estimate_minutes: 30 }),
        T({ id: 't12', in_inbox: true, title: 'Frog Pond EIN', notes: 'Emailed by robert@douglasmining.com', source: 'email' }),
        T({ id: 't13', in_inbox: true, title: 'Build a 2m telescope' }),
        T({ id: 'c1', project_id: 'p1', title: 'Send Jodi the plumbing plans', completed_at: at(-1, 9), completion_note: 'Sent all three sets.' }),
        T({ id: 'd1', project_id: 'p3', title: 'Rent a utility trailer', dropped_at: at(-5) }),
      ],
      places: [
        { id: 'pl1', user_id: uid, name: 'Home Depot', address: '1000 Main St', lat: 29.7600, lng: -95.3700, google_place_id: null, radius_m: 402, notes: '', archived_at: null, created_at: at(-9), updated_at: at(-9) },
        { id: 'pl2', user_id: uid, name: 'Office', address: '200 Travis St', lat: 29.8000, lng: -95.3700, google_place_id: null, radius_m: 152, notes: '', archived_at: null, created_at: at(-9), updated_at: at(-9) },
        { id: 'pl3', user_id: uid, name: 'Old storage unit', address: '', lat: 29.9, lng: -95.5, google_place_id: null, radius_m: 402, notes: '', archived_at: at(-2), created_at: at(-30), updated_at: at(-2) },
      ],
      shelf_items: [], shelf_log: [], shelf_files: [],
      revitalize_changes: [], daily_ticks: [], day_buckets: [], day_bucket_lines: [], tree_links: [], trees: [], tree_stages: [], tree_items: [], task_waits: [], events: [], perspectives: [], imports: [], settle_ops: [], review_sessions: [], review_items: [], slipbox_notes: [], project_templates: [], user_settings: [], calendars: [], people: [], people_groups: [], project_people: [], task_contacts: [], reference_items: [], weekly_reviews: [], areas: [], goals: [], checklists: [], checklist_runs: [], daily_reviews: [], api_tokens: [], pairing_codes: [], push_subscriptions: [], notifications: [], attachments: [], push_log: [], item_history: [], email_senders: [{ id: 'e1', user_id: uid, email: 'robert@douglasmining.com', created_at: at(-10) }],
    };
  }

  let tables;
  let R = null; // js/repeat.js, for mirroring the repeat trigger
  import('/js/repeat.js').then((m) => { R = m; });
  let keeping = false; // true while the tables are being tried by hand (saved to this browser)
  const reset = () => { n = 0; keeping = false; shiftMs = 0; tables = seed(); tables.projects.forEach(reviewSchedule); window.__mock.tables = tables; };
  let saveT = null;
  const saveNow = () => { saveT = null; if (!keeping || tables.tasks.length > 2000) return; try { localStorage.setItem(STORE, JSON.stringify({ n, tables })); } catch { /* full or private: this session only */ } };
  const touch = () => { if (keeping && !saveT) saveT = setTimeout(saveNow, 150); };
  window.addEventListener('pagehide', () => { if (saveT) { clearTimeout(saveT); saveNow(); } });
  function restore() {
    try { const kept = JSON.parse(stored(STORE) || 'null'); if (!kept || !kept.tables || !kept.tables.trees || !kept.tables.day_buckets || !kept.tables.shelf_items) return false; n = kept.n || 0; tables = kept.tables; Object.keys(seed()).forEach((k) => { if (!tables[k]) tables[k] = []; }); window.__mock.tables = tables; return true; } catch { return false; }
  }
  // What came in over the last weeks, on top of the plain seed: cards by email, the Shortcut and Claude, some
  // still in the Inbox (one from months ago), some filed, done and dropped, so Last added has days to show and
  // its count line has every part. The suites start from the plain seed and add what they need.
  function demoAdded() {
    const mins = (m) => { const d = new Date(); const s = new Date(d); s.setHours(0, 0, 0, 0); return new Date(Math.max(s.getTime(), d.getTime() - m * 60000)).toISOString(); }; // today, never before midnight
    const on = (iso) => ({ created_at: iso, updated_at: iso });
    const T = (o) => ({ ...DEFAULTS.tasks(), user_id: uid, in_inbox: false, sort: 0, ...o });
    tables.tasks.push(
      T({ id: 'da1', title: 'Call the county about the culvert permit', in_inbox: true, source: 'capture', ...on(mins(12)) }),
      T({ id: 'da2', title: 'Quote for the Hendricks water heater', in_inbox: true, source: 'email', notes: 'Emailed by jodi@clickplumbing.example', ...on(mins(95)) }),
      T({ id: 'da3', title: 'Order 3/4" fittings for the van', project_id: 'p1', source: 'mcp', ...on(mins(180)) }),
      T({ id: 'da4', title: 'Pick up the trailer plates', project_id: 'p4', completed_at: mins(30), ...on(mins(240)) }),
      T({ id: 'da5', title: 'Ask the HOA about the gravel pad', in_inbox: true, ...on(at(-1, 17)) }),
      T({ id: 'da6', title: 'Scan the will and send it to the attorney', project_id: 'p2', source: 'mcp', ...on(at(-1, 11)) }),
      T({ id: 'da7', title: 'Renew the truck registration', project_id: 'p4', completed_at: at(-1, 15), ...on(at(-1, 9)) }),
      T({ id: 'da8', title: 'Idea: a podcast about pipe', dropped_at: at(-2, 9), source: 'capture', ...on(at(-3, 22)) }),
      T({ id: 'da9', title: 'Price a second van', project_id: 'p1', source: 'email', ...on(at(-3, 14)) }),
      T({ id: 'da10', title: 'Thank-you note to the Garcias', in_inbox: true, source: 'share', ...on(at(-5, 13)) }),
      T({ id: 'da11', title: 'Compare trailer insurance quotes', project_id: 'p3', ...on(at(-9, 10)) }),
      T({ id: 'da12', title: 'Book the septic inspection', project_id: 'p4', completed_at: at(-8, 16), source: 'email', ...on(at(-12, 8)) }),
      T({ id: 'da13', title: 'Look into a backflow certification', in_inbox: true, ...on(at(-24, 19)) }),
      T({ id: 'da14', title: 'Find the receipt for the pressure washer', in_inbox: true, source: 'capture', ...on(at(-47, 12)) }),
      T({ id: 'da15', title: 'Old idea: rent out the storage unit', in_inbox: true, ...on(at(-131, 20)) }),
    );
  }
  // Two believable trees with stages, on top of the plain seed: a driveway trailer (cards that wait on cards, a
  // card that needs a milestone, a project on hold behind a card) and a business tree with a cleared first
  // stage and a link Claude proposed. The suites start from the plain seed and add what they need.
  function demoTrees() {
    const stamp = (days, hour) => ({ created_at: at(days, hour), updated_at: at(days, hour) });
    const T = (o) => ({ ...DEFAULTS.tasks(), user_id: uid, in_inbox: false, sort: 0, ...stamp(-14), ...o });
    const G = (o) => ({ ...DEFAULTS.goals(), user_id: uid, ...stamp(-30), ...o });
    const P = (o) => ({ ...DEFAULTS.projects(), user_id: uid, sort: tables.projects.length, ...stamp(-30), ...o });
    tables.projects.push(P({ id: 'px1', name: 'Gravel pad for the trailer', folder_id: 'f2', status: 'on_hold' }), P({ id: 'px2', name: 'Hire a second plumber', folder_id: 'f1' }));
    tables.projects.forEach(reviewSchedule);
    tables.tasks.push(
      T({ id: 'tx1', project_id: 'p3', title: 'Check HOA rules for trailers', completed_at: at(-3, 15), sort: 1 }),
      T({ id: 'tx2', project_id: 'p3', title: 'Pick a trailer size', sort: 2 }),
      T({ id: 'tx3', project_id: 'p3', title: 'Get three quotes', sort: 3 }),
      T({ id: 'tx4', project_id: 'p3', title: 'Order the trailer', sort: 4 }),
      T({ id: 'tx5', project_id: 'px1', title: 'Mark out the pad', sort: 0 }),
      T({ id: 'tx6', project_id: 'px1', title: 'Order gravel', sort: 1 }),
      T({ id: 'tx7', project_id: 'p1', title: 'Register the business', completed_at: at(-20, 11), sort: 5 }),
    );
    tables.goals.push(
      G({ id: 'gx1', title: 'Trailer parked at home', kind: 'destination', sort: 0 }),
      G({ id: 'gx2', title: 'Budget agreed: under $4,000', kind: 'milestone', sort: 1 }),
      G({ id: 'gx3', title: 'Ten paying customers', kind: 'destination', sort: 2 }),
      G({ id: 'gx4', title: 'First pilot customer signed', kind: 'milestone', sort: 3 }),
      G({ id: 'gx5', title: 'Pricing sheet agreed', kind: 'milestone', status: 'achieved', achieved_at: at(-12, 16), sort: 4 }),
    );
    const W = (task_id, waits_for) => tables.task_waits.push({ id: id(), user_id: uid, task_id, waits_for, created_at: at(-10) });
    W('tx2', 't9'); W('tx3', 'tx2'); W('tx4', 'tx3'); W('t2', 't3');
    const L = (node, req, o = {}) => tables.tree_links.push({ ...DEFAULTS.tree_links(), id: id(), user_id: uid, node_kind: node[0], node_id: node[1], requires_kind: req[0], requires_id: req[1], ...stamp(-10), ...o });
    L(['task', 'tx4'], ['goal', 'gx2']); L(['project', 'px1'], ['task', 'tx4']); L(['goal', 'gx1'], ['project', 'px1']);
    L(['task', 't3'], ['goal', 'gx5']); L(['goal', 'gx4'], ['task', 't2']); L(['goal', 'gx4'], ['task', 't1']);
    L(['project', 'p5'], ['goal', 'gx4']); L(['project', 'px2'], ['goal', 'gx4']); L(['goal', 'gx3'], ['project', 'p5']);
    L(['goal', 'gx3'], ['project', 'px2'], { state: 'proposed', proposed_by: 'agent', why: 'Your notes say one plumber can’t serve ten customers.' });
    const tree = (tid, name, sort, stages, cells) => {
      tables.trees.push({ ...DEFAULTS.trees(), id: tid, user_id: uid, name, sort, ...stamp(-9) });
      stages.forEach((s, i) => tables.tree_stages.push({ ...DEFAULTS.tree_stages(), id: `${tid}s${i + 1}`, user_id: uid, tree_id: tid, name: s, sort: i, ...stamp(-9) }));
      cells.forEach(([stage, row, kind, item]) => tables.tree_items.push({ ...DEFAULTS.tree_items(), id: id(), user_id: uid, tree_id: tid, stage_id: `${tid}s${stage}`, item_kind: kind, item_id: item, row, ...stamp(-9) }));
    };
    tree('trA', 'Driveway trailer', 0, ['Plan', 'Buy', 'Build', 'Parked'], [
      [1, 0, 'task', 't9'], [1, 1, 'task', 'tx1'], [1, 2, 'goal', 'gx2'],
      [2, 0, 'task', 'tx2'], [2, 1, 'task', 'tx3'], [2, 2, 'task', 'tx4'],
      [3, 2, 'project', 'px1'], [4, 2, 'goal', 'gx1'],
    ]);
    tree('trB', 'Click Plumbing: ten customers', 1, ['Foundations', 'Pilot', 'Launch', 'Grow', 'There'], [
      [1, 0, 'task', 'tx7'], [1, 1, 'goal', 'gx5'],
      [2, 0, 'task', 'c1'], [2, 1, 'task', 't3'], [2, 2, 'task', 't2'], [2, 3, 'task', 't1'],
      [3, 2, 'goal', 'gx4'], [4, 1, 'project', 'p5'], [4, 3, 'project', 'px2'], [5, 2, 'goal', 'gx3'],
    ]);
  }
  // A believable day for the day buckets, on top of the plain seed: four buckets, two dailies and a label that
  // come back every morning, three cards picked for today, a week of records, and yesterday's leftovers (a card
  // and a one-off label) waiting to come over. The suites start from the plain seed and add what they need.
  function demoDay() {
    const key = (days) => dayStr(new Date(at(days)));
    const stamp = (days, hour) => ({ created_at: at(days, hour), updated_at: at(days, hour) });
    const T = (o) => ({ ...DEFAULTS.tasks(), user_id: uid, in_inbox: false, sort: 0, ...stamp(-30), ...o });
    tables.tasks.push(
      T({ id: 'dl1', title: 'Walk before screens', daily: { tier: 'must', since: key(-30) } }),
      T({ id: 'dl2', title: 'Ten quiet minutes', daily: { tier: 'must', since: key(-30) } }),
      T({ id: 'dl3', title: 'Stretch the back', daily: { tier: 'should', since: key(-30) }, sort: 1 }),
    );
    const tick = (task_id, days) => ({ id: id(), user_id: uid, task_id, day: key(days), state: 'done', ...stamp(days, 7) });
    [0, -1, -2, -4, -5, -6, -7, -8].forEach((d) => tables.daily_ticks.push(tick('dl1', d)));
    [0, -1, -3, -4, -6, -7].forEach((d) => tables.daily_ticks.push(tick('dl2', d)));
    [-1, -4].forEach((d) => tables.daily_ticks.push(tick('dl3', d)));
    const B = (o) => ({ ...DEFAULTS.day_buckets(), user_id: uid, ...stamp(-30), ...o });
    tables.day_buckets.push(
      B({ id: 'bk1', name: 'Keep me level', sort: 0 }),
      B({ id: 'bk2', name: 'Must happen today', sort: 1, six: true }),
      B({ id: 'bk3', name: 'Move one project', sort: 2, minutes: 45 }),
      B({ id: 'bk4', name: 'Everything else', sort: 3, kind: 'rest' }),
    );
    const L = (o) => ({ ...DEFAULTS.day_bucket_lines(), user_id: uid, sort: 0, ...stamp(-30), ...o });
    tables.day_bucket_lines.push(
      L({ id: 'ln1', bucket_id: 'bk1', kind: 'daily', task_id: 'dl1', sort: 0 }),
      L({ id: 'ln2', bucket_id: 'bk1', kind: 'daily', task_id: 'dl2', sort: 1 }),
      L({ id: 'ln3', bucket_id: 'bk1', kind: 'label', title: 'Lunch away from the desk', sort: 2 }),
      L({ id: 'ln4', bucket_id: 'bk2', kind: 'label', title: 'Text Dale about Saturday', day: key(-1), ...stamp(-1, 8) }),
      L({ id: 'ln5', bucket_id: 'bk2', kind: 'label', title: 'Thank-you note to Hiro', day: key(-1), sort: 1, ...stamp(-1, 8) }),
    );
    const rec = (a, b, c) => ({ bk1: { name: 'Keep me level', state: a[0], done: a[1], total: 3 }, bk2: { name: 'Must happen today', state: b[0], done: b[1], total: b[2] }, bk3: { name: 'Move one project', state: c[0], done: c[1], total: 1 } });
    const day = (days, o) => ({ ...DEFAULTS.daily_reviews(), id: id(), user_id: uid, day: key(days), ...stamp(days, 8), ...o });
    tables.daily_reviews.push(
      day(-7, { buckets: { record: rec(['full', 3], ['full', 2, 2], ['full', 1]) } }),
      day(-6, { buckets: { record: rec(['full', 3], ['open', 1, 3], ['open', 0]) } }),
      day(-5, { buckets: { record: rec(['skipped', 1], ['full', 3, 3], ['open', 0]) } }),
      day(-4, { buckets: { record: rec(['full', 3], ['full', 2, 2], ['full', 1]) } }),
      day(-3, { buckets: { record: rec(['open', 2], ['open', 0, 3], ['open', 0]) } }),
      day(-2, { buckets: { record: rec(['full', 3], ['full', 3, 3], ['skipped', 0]) } }),
      day(-1, { focus: ['t11', 'c1'], buckets: { of: { t11: 'bk2', c1: 'bk2' }, ticked: ['ln3', 'ln5'], skipped: {}, record: rec(['full', 3], ['open', 2, 4], ['open', 0]) } }),
      day(0, { focus: ['t3', 't2', 't4'], buckets: { of: { t3: 'bk2', t2: 'bk2', t4: 'bk3' }, ticked: [], skipped: {} } }),
    );
    const t4 = tables.tasks.find((x) => x.id === 't4'); if (t4) t4.planned_at = at(0, 9);
  }

  // A believable shelf, on top of the plain seed (and of the two fixtures above, when they are there): a few
  // books, beakers and businesses, some with a project and some just an idea, one beaker that went quiet seven
  // weeks ago, answers given and missing, places for files on two devices, people on one project, and a
  // history of moves. The suites start from the plain seed and add what they need.
  function demoShelf() {
    const stamp = (days, hour) => ({ created_at: at(days, hour), updated_at: at(days, hour) });
    const T = (o) => ({ ...DEFAULTS.tasks(), user_id: uid, in_inbox: false, sort: 0, ...stamp(-40), ...o });
    const P = (o) => ({ ...DEFAULTS.projects(), user_id: uid, sort: tables.projects.length, ...stamp(-200), ...o });
    tables.projects.push(
      P({ id: 'pz1', name: 'Pipe-sizing calculator', folder_id: 'f1', purpose: 'Every estimate sized in a minute, on the truck, without the code book', build_cost: 'About 40 evenings, and the fixture-unit tables typed in by hand', outcome: 'Jodi sizes a house from her phone', folder_path: '~/Code/pipe-sizing', notes: 'Started as a spreadsheet. The spreadsheet is still the test.' }),
      P({ id: 'pz2', name: 'Rainwater tank kits', folder_id: 'f1', notes: 'Two tanks in the yard. First-flush diverter still leaks.' }),
    );
    tables.projects.forEach(reviewSchedule);
    const p1 = tables.projects.find((x) => x.id === 'p1');
    if (p1) Object.assign(p1, { purpose: 'Steady work for both crews, and Fridays off', build_cost: 'My weekdays, the van payments, and a second licensed plumber by spring', folder_path: p1.folder_path || '~/_SYNC/Click Plumbing' });
    const p2 = tables.projects.find((x) => x.id === 'p2');
    if (p2) Object.assign(p2, { purpose: 'Nobody has to guess what I wanted' });
    tables.tasks.push(
      T({ id: 'tz1', project_id: 'pz1', title: 'Type in the fixture-unit table', completed_at: at(-19, 20), ...stamp(-30) }),
      T({ id: 'tz2', project_id: 'pz1', title: 'Size a branch from fixture units', completed_at: at(-11, 21), ...stamp(-25) }),
      T({ id: 'tz3', project_id: 'pz1', title: 'Check three houses against the spreadsheet', completed_at: at(-4, 19), ...stamp(-12) }),
      T({ id: 'tz4', project_id: 'pz1', title: 'Make it work on a phone', completed_at: at(-1, 22), ...stamp(-6) }),
      T({ id: 'tz5', project_id: 'pz1', title: 'Add gas pipe sizing', sort: 1, ...stamp(-1, 22) }),
      T({ id: 'tz6', project_id: 'pz1', title: 'Ask Jodi to try it on the Hendricks job', sort: 2, ...stamp(-4) }),
      T({ id: 'tz7', project_id: 'pz2', title: 'Plumb the second tank', completed_at: at(-47, 16), ...stamp(-60) }),
      T({ id: 'tz8', project_id: 'pz2', title: 'Fix the first-flush diverter', sort: 1, ...stamp(-52) }),
      T({ id: 'tz9', project_id: 'pz2', title: 'Price a kit: tank, pump, filter', sort: 2, ...stamp(-52) }),
    );
    // The trailer is a beaker that is moving: it needs a card finished lately whether or not the day's fixture is there.
    if (tables.projects.some((x) => x.id === 'p3') && !tables.tasks.some((x) => x.project_id === 'p3' && x.completed_at && x.completed_at > at(-13, 0))) tables.tasks.push(T({ id: 'tz10', project_id: 'p3', title: 'Rewire the trailer lights', completed_at: at(-3, 18), ...stamp(-9) }));
    const people = [['pe1', 'Jodi Reyes', 'office'], ['pe2', 'Hiro Tanaka', 'supplier'], ['pe3', 'Dale Whitcomb', 'crew lead']];
    people.forEach(([pid, name, role], i) => {
      if (!tables.people.some((x) => x.id === pid)) tables.people.push({ ...DEFAULTS.people(), id: pid, user_id: uid, name, sort: i, ...stamp(-90) });
      if (!tables.project_people.some((x) => x.person_id === pid && x.project_id === 'p1')) tables.project_people.push({ ...DEFAULTS.project_people(), id: id(), user_id: uid, project_id: 'p1', person_id: pid, role, ...stamp(-90) });
    });
    tables.project_people.push({ ...DEFAULTS.project_people(), id: id(), user_id: uid, project_id: 'pz1', person_id: 'pe1', role: 'first user', ...stamp(-20) });
    if (!tables.user_settings.length) tables.user_settings.push({ ...DEFAULTS.user_settings(), id: id(), user_id: uid, todo_folder: '~/_SYNC/_Todo', ...stamp(-90) });
    // An item and its dated lines: [days ago, kind, from, to, note].
    const item = (iid, o, lines, files = []) => {
      const first = lines[0];
      tables.shelf_items.push({ ...DEFAULTS.shelf_items(), id: iid, user_id: uid, sort: tables.shelf_items.length, ...stamp(first[0]), ...o });
      lines.forEach(([days, kind, from, to, note]) => tables.shelf_log.push({ ...DEFAULTS.shelf_log(), id: id(), user_id: uid, item_id: iid, kind, from_shape: from || null, to_shape: to || null, note: note || '', at: at(days, 16), ...stamp(days, 16) }));
      files.forEach(([device, path], i) => tables.shelf_files.push({ ...DEFAULTS.shelf_files(), id: id(), user_id: uid, item_id: iid, device, path, sort: i, ...stamp(first[0]) }));
    };
    item('sh1', { shape: 'business', project_id: 'p1', name: 'Click Plumbing' }, [[-700, 'shelved', null, 'beaker'], [-520, 'moved', 'beaker', 'business']], [['Office Mac', '~/_SYNC/Click Plumbing/Jobs'], ['Laptop', '~/Documents/Click Plumbing']]);
    item('sh2', { shape: 'business', name: 'Frog Pond Holdings', best: 'The lot pays its own taxes and a little more', cost: '', notes: 'EIN letter is in the Inbox.' }, [[-400, 'shelved', null, 'book'], [-260, 'moved', 'book', 'beaker'], [-95, 'moved', 'beaker', 'business'], [-33, 'worked', null, null, 'Renewed the lease with the Hendricks']], [['Office Mac', '~/_SYNC/Frog Pond']]);
    item('sh3', { shape: 'beaker', project_id: 'pz1', name: 'Pipe-sizing calculator' }, [[-120, 'shelved', null, 'book'], [-38, 'moved', 'book', 'beaker']], [['Laptop', '~/Code/pipe-sizing-notes']]);
    item('sh4', { shape: 'beaker', project_id: 'p3', name: 'Driveway Trailer' }, [[-64, 'shelved', null, 'book'], [-21, 'moved', 'book', 'beaker']]);
    item('sh5', { shape: 'beaker', project_id: 'pz2', name: 'Rainwater tank kits' }, [[-150, 'shelved', null, 'book'], [-75, 'moved', 'book', 'beaker']], [['Office Mac', '~/_SYNC/_Todo/Rainwater tank kits']]);
    item('sh6', { shape: 'book', name: '2 m telescope', best: 'First light on a mirror I ground myself', cost: '', notes: 'Start with a 6-inch. The 2 m is the joke that keeps me reading.' }, [[-48, 'shelved', null, 'book'], [-6, 'worked', null, null, 'Priced mirror blanks: a 6-inch is $90']]);
    item('sh7', { shape: 'book', name: 'Orbital mechanics', notes: '' }, [[-155, 'shelved', null, 'book'], [-140, 'worked', null, null, 'Chapter 2 of Bate, Mueller and White']]);
    item('sh8', { shape: 'book', project_id: 'p2', name: 'End of Life Planning' }, [[-30, 'shelved', null, 'book']]);
    item('sh9', { shape: 'book', name: 'Crew scheduling app', best: '', cost: '', notes: 'Maybe the calculator grows into this.', archived_at: at(-10) }, [[-90, 'shelved', null, 'book'], [-10, 'put_away', 'book', null]]);
  }

  // ----- mirrored database rules -----
  const isOpen = (t) => !t.completed_at && !t.dropped_at;
  // Mirrors projects_review_schedule(): every N day|week|month|year (calendar months), days kept in step,
  // an explicitly set next_review_at kept until the cadence or last review changes.
  const UNIT_DAYS = { day: 1, week: 7, month: 30, year: 365 };
  function reviewSchedule(p, before) {
    const daysOnly = before ? p.review_every_days !== before.review_every_days && p.review_every === before.review_every && p.review_unit === before.review_unit
      : (p.review_every || 1) === 1 && (p.review_unit || 'week') === 'week' && p.review_every_days && p.review_every_days !== 7;
    if (daysOnly) {
      const d = p.review_every_days;
      p.review_unit = d % 365 === 0 ? 'year' : d % 30 === 0 ? 'month' : d % 7 === 0 ? 'week' : 'day';
      p.review_every = d / UNIT_DAYS[p.review_unit];
    }
    p.review_every = p.review_every || 1; p.review_unit = p.review_unit || 'week';
    p.review_every_days = Math.min(3650, p.review_every * UNIT_DAYS[p.review_unit]);
    const cadence = !before || p.review_every !== before.review_every || p.review_unit !== before.review_unit || p.last_reviewed_at !== before.last_reviewed_at;
    if (!cadence && p.next_review_at) return;
    const base = new Date(p.last_reviewed_at || p.created_at || now());
    if (p.review_unit === 'month' || p.review_unit === 'year') {
      const day = base.getUTCDate();
      base.setUTCDate(1);
      base.setUTCMonth(base.getUTCMonth() + p.review_every * (p.review_unit === 'year' ? 12 : 1));
      const last = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0)).getUTCDate();
      base.setUTCDate(Math.min(day, last));
    } else base.setDate(base.getDate() + p.review_every * UNIT_DAYS[p.review_unit]);
    p.next_review_at = base.toISOString();
  }
  function projectStatusChange(p, oldStatus) {
    const closed = (s) => s === 'completed' || s === 'dropped';
    if (closed(p.status) && !closed(oldStatus)) p.completed_at = p.completed_at || now();
    else if (!closed(p.status)) p.completed_at = null;
    if (p.status === 'completed' && oldStatus !== 'completed' && p.repeat_rule) repeatProject(p);
  }
  // Mirrors tasks_repeat(): completing a repeating task clones the next occurrence (tags,
  // sub-actions, dates moved together); the completed one stops repeating.
  function cloneTask(t, shiftMs, parentId, projectId, rule, deferOverride) {
    const move = (iso) => (iso ? new Date(new Date(iso).getTime() + shiftMs).toISOString() : null);
    const c = { ...t, id: id(), parent_id: parentId, project_id: projectId, completed_at: null, dropped_at: null, completion_note: '',
      defer_at: deferOverride || move(t.defer_at), planned_at: move(t.planned_at), due_at: move(t.due_at), scheduled_at: move(t.scheduled_at), source: 'repeat', repeat_rule: rule,
      created_at: now(), updated_at: now() };
    tables.tasks.push(c);
    tables.task_tags.filter((x) => x.task_id === t.id).forEach((x) => tables.task_tags.push({ ...x, task_id: c.id }));
    tables.notifications.filter((n) => n.task_id === t.id).forEach((n) => {
      const copy = { ...n, id: id(), task_id: c.id, sent_at: null, at: n.at ? move(n.at) : null };
      tables.notifications.push(copy); fireAt(copy);
    });
    return c;
  }
  function repeatTask(t) {
    const parent = t.parent_id && tables.tasks.find((x) => x.id === t.parent_id);
    if (!(parent && parent.completed_at) && R) {
      const next = R.nextOccurrence(t, t.completed_at);
      if (next) {
        const rule = { ...t.repeat_rule, n: (t.repeat_rule.n || 1) + 1 };
        const anchor = t.due_at || t.planned_at || t.defer_at;
        const shift = anchor ? next.next - new Date(anchor) : 0;
        const c = cloneTask(t, shift, t.parent_id, t.project_id, rule, anchor ? null : next.defer_at);
        const cloneSteps = (src, dst) => tables.tasks.filter((x) => x.parent_id === src && !x.dropped_at && x.id !== dst).forEach((k) => cloneSteps(k.id, cloneTask(k, shift, dst, k.project_id, k.repeat_rule || null).id));
        cloneSteps(t.id, c.id);
      }
    }
    t.repeat_rule = null;
  }
  function repeatProject(p) {
    if (!R) return;
    const next = R.nextOccurrence(p, p.completed_at || now());
    const rule = p.repeat_rule;
    p.repeat_rule = null;
    if (!next) return;
    const anchor = p.due_at || p.planned_at || p.defer_at || p.created_at;
    const shift = next.next - new Date(anchor);
    const move = (iso) => (iso ? new Date(new Date(iso).getTime() + shift).toISOString() : null);
    const np = { ...p, id: id(), status: 'active', completed_at: null, last_reviewed_at: null, created_at: now(), updated_at: now(),
      defer_at: p.due_at || p.planned_at || p.defer_at ? move(p.defer_at) : next.defer_at, planned_at: move(p.planned_at), due_at: move(p.due_at),
      repeat_rule: { ...rule, n: (rule.n || 1) + 1 } };
    reviewSchedule(np);
    tables.projects.push(np);
    tables.project_tags.filter((x) => x.project_id === p.id).forEach((x) => tables.project_tags.push({ ...x, project_id: np.id }));
    const cloneSteps = (src, dst) => tables.tasks.filter((x) => x.parent_id === src && !x.dropped_at).forEach((k) => cloneSteps(k.id, cloneTask(k, shift, dst, np.id, k.repeat_rule || null).id));
    tables.tasks.filter((t) => t.project_id === p.id && !t.parent_id && !t.dropped_at).forEach((t) => cloneSteps(t.id, cloneTask(t, shift, null, np.id, t.repeat_rule || null).id));
  }

  // Mirrors notifications_fire_at(): fire time follows the item's dates; moving it re-arms.
  function fireAt(n, before) {
    const item = n.task_id ? tables.tasks.find((t) => t.id === n.task_id) : tables.projects.find((p) => p.id === n.project_id);
    const base = n.kind === 'at' ? n.at : item && { before_due: item.due_at, before_planned: item.planned_at, at_defer: item.defer_at }[n.kind];
    const fire = base ? new Date(new Date(base) - (n.kind === 'at' ? 0 : (n.offset_minutes || 0) * 60000)).toISOString() : null;
    if (before && fire !== before.fire_at) n.sent_at = null;
    n.fire_at = fire;
  }

  // Mirrors the item_history triggers (fields the app edits).
  const TRACK = ['title', 'name', 'notes', 'project_id', 'flagged', 'defer_at', 'planned_at', 'due_at', 'estimate_minutes', 'completed_at', 'dropped_at', 'status', 'place_id', 'repeat_rule'];
  function history(row, field, oldV, newV) {
    tables.item_history.push({ id: tables.item_history.length + 1, user_id: uid, task_id: row.task_id || null, project_id: row.task_id ? null : row.project_id || null,
      field, old_value: oldV, new_value: newV, source: 'app', changed_at: now() });
  }
  function logChanges(table, before, r) {
    TRACK.forEach((k) => {
      if (k in r && JSON.stringify(before[k] ?? null) !== JSON.stringify(r[k] ?? null)) {
        tables.item_history.push({ id: tables.item_history.length + 1, user_id: uid, task_id: table === 'tasks' ? r.id : null, project_id: table === 'projects' ? r.id : null,
          field: k, old_value: before[k] ?? null, new_value: r[k] ?? null, source: 'app', changed_at: now() });
      }
    });
  }

  // Mirrors tree_links_guard and tree_accept (migration 20261103000001).
  function linkGuard(r, id0) {
    if (r.archived_at) return null;
    const owned = (kind, id) => (kind === 'goal' ? tables.goals : kind === 'project' ? tables.projects : kind === 'task' ? tables.tasks : []).some((x) => x.id === id && x.user_id === r.user_id);
    // A card can be the locked one (migration 20261119000001): only behind a goal or a project, since a card
    // waits for a card through task_waits, and never behind the project it is in.
    if (r.node_kind === 'task' && r.requires_id && r.requires_kind === 'task') return 'A card waits for a card through “Waits for”, not a tree link.';
    if (r.node_kind === 'task' && r.requires_kind === 'project' && tables.tasks.some((t) => t.id === r.node_id && t.project_id === r.requires_id)) return 'A card can’t wait for the project it is in: the project is done when its cards are.';
    if (!owned(r.node_kind, r.node_id)) return 'That goal or project isn’t yours.';
    if (!r.requires_id) return r.state === 'proposed' && String(r.requires_title || '').trim() ? null : 'new row for relation "tree_links" violates check constraint';
    if (!owned(r.requires_kind, r.requires_id)) return 'That goal or project isn’t yours.';
    if (r.node_kind === r.requires_kind && r.node_id === r.requires_id) return 'A goal or project can’t require itself.';
    if (r.requires_kind === 'task' && r.node_kind === 'project' && tables.tasks.some((t) => t.id === r.requires_id && t.project_id === r.node_id)) return 'A project can’t require a card inside itself: on hold, it would hide the card that opens it.';
    const livel = tables.tree_links.filter((l) => !l.archived_at && l.requires_id && l.id !== id0);
    if (livel.some((l) => l.node_kind === r.node_kind && l.node_id === r.node_id && l.requires_kind === r.requires_kind && l.requires_id === r.requires_id)) return 'duplicate key value violates unique constraint "tree_links_once"';
    return restsOn(`${r.requires_kind}:${r.requires_id}`, `${r.node_kind}:${r.node_id}`, id0) ? 'That would make a loop: it already rests on this one.' : null;
  }
  // Does `from` rest on `target`? One walk over both kinds of "comes first": tree links and "Waits for"
  // (a card also rests on its project), so a loop can't be made half in one table and half in the other.
  function restsOn(from, target, skipLink) {
    const livel = tables.tree_links.filter((l) => !l.archived_at && l.requires_id && l.id !== skipLink);
    const seen = new Set(); const stack = [from];
    while (stack.length) {
      const k = stack.pop();
      if (k === target) return true;
      if (seen.has(k)) continue;
      seen.add(k);
      livel.filter((l) => `${l.node_kind}:${l.node_id}` === k).forEach((l) => stack.push(`${l.requires_kind}:${l.requires_id}`));
      if (k.startsWith('task:')) {
        const t = tables.tasks.find((x) => x.id === k.slice(5));
        if (t && t.project_id) stack.push(`project:${t.project_id}`);
        tables.task_waits.filter((w) => w.task_id === k.slice(5)).forEach((w) => stack.push(`task:${w.waits_for}`));
      }
    }
    return false;
  }
  // Trees with stages: mirrors tree_stages_guard and tree_items_guard (migration 20261119000001).
  function treeGuardRow(r) { return String(r.name || '').trim() ? (['none', 'stages'].includes(r.gate) ? null : 'A tree’s gate is none or stages.') : 'A tree needs a name.'; }
  function stageGuard(r, before) {
    if (!String(r.name || '').trim()) return 'A stage needs a name.';
    if (!tables.trees.some((x) => x.id === r.tree_id && x.user_id === r.user_id)) return 'That tree isn’t yours.';
    if (before && before.tree_id !== r.tree_id) return 'A stage stays in its tree.';
    if (r.archived_at && !(before && before.archived_at) && tables.tree_items.some((x) => x.stage_id === r.id && !x.archived_at)) return 'Move its items to another stage first.';
    return null;
  }
  function treeItemGuard(r, before) {
    if (before && (before.tree_id !== r.tree_id || before.item_kind !== r.item_kind || before.item_id !== r.item_id)) return 'A place on a tree stays with its item and its tree.';
    if (r.archived_at) return null; // taking an item off a tree is always allowed
    const stage = tables.tree_stages.find((x) => x.id === r.stage_id && x.user_id === r.user_id);
    if (!stage || stage.tree_id !== r.tree_id) return 'That stage isn’t in this tree.';
    if (stage.archived_at) return 'That stage was put away.';
    const list = r.item_kind === 'goal' ? tables.goals : r.item_kind === 'project' ? tables.projects : r.item_kind === 'task' ? tables.tasks : null;
    if (!list) return 'new row for relation "tree_items" violates check constraint "tree_items_item_kind_check"';
    if (!list.some((x) => x.id === r.item_id && x.user_id === r.user_id)) return 'That item isn’t yours.';
    if (tables.tree_items.some((x) => x.id !== r.id && !x.archived_at && x.tree_id === r.tree_id && x.item_kind === r.item_kind && x.item_id === r.item_id)) return 'duplicate key value violates unique constraint "tree_items_once"';
    if (!(Number.isInteger(r.row) && r.row >= 0)) return 'new row for relation "tree_items" violates check constraint "tree_items_row_check"';
    return null;
  }
  // Mirrors task_contacts_guard and task_contacts_first_ask (migration 20261116000001): both ends are the
  // owner's, a contact stays on its card, person and kind, and the first ask is the card's delegated_at.
  const VIA = ['email', 'text', 'in_person', 'phone', 'chat', 'task_list'];
  function contactGuard(r, before) {
    if (before && (before.task_id !== r.task_id || before.person_id !== r.person_id || before.kind !== r.kind)) return 'A contact stays on its card and its person.';
    if (!tables.tasks.some((t) => t.id === r.task_id && t.user_id === r.user_id) || !tables.people.some((p) => p.id === r.person_id && p.user_id === r.user_id)) return 'The card and the person must both be yours.';
    if (!['ask', 'nudge'].includes(r.kind) || !VIA.includes(r.via)) return 'new row for relation "task_contacts" violates check constraint';
    return null;
  }
  function firstAsk(r, before) {
    if (r.kind !== 'ask') return;
    const t = tables.tasks.find((x) => x.id === r.task_id);
    if (!t || t.waiting_on !== r.person_id) return;
    const ms = (iso) => new Date(iso).getTime();
    if (!r.archived_at && (!t.delegated_at || ms(r.at) < ms(t.delegated_at))) { t.delegated_at = r.at; return; }
    if (before && !before.archived_at && t.delegated_at && ms(before.at) === ms(t.delegated_at) && (ms(r.at) !== ms(before.at) || r.archived_at)) {
      const left = tables.task_contacts.filter((c) => c.task_id === t.id && c.person_id === r.person_id && c.kind === 'ask' && !c.archived_at && ms(c.at) >= ms(before.at)).map((c) => c.at).sort((a, b) => ms(a) - ms(b))[0];
      if (left) t.delegated_at = left;
    }
  }
  // Mirrors tasks_daily_guard / daily_ticks_guard (migration 20261101000001).
  const dayStr = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  function tickGuard(r, before) {
    const t = tables.tasks.find((x) => x.id === r.task_id && x.user_id === r.user_id);
    if (!t) return 'That action isn’t yours.';
    if (before && (before.task_id !== r.task_id || before.day !== r.day)) return 'A tick stays on its action and day.';
    if (r.state === 'done' && (!before || before.state !== 'done')) {
      if (!t.daily) return 'That action isn’t a daily one.';
      if (!isOpen(t)) return 'That action is closed.';
      if (r.day > dayStr(new Date(Date.now() + 86400000))) return 'That day hasn’t come yet.';
      if (!before && tables.daily_ticks.some((x) => x.task_id === r.task_id && x.day === r.day)) return 'duplicate key value violates unique constraint "daily_ticks_task_id_day_key"';
    }
    return null;
  }
  // Day buckets: mirrors of day_buckets_guard and day_bucket_lines_guard (migration 20261118000001).
  function bucketGuard(r, before) {
    if (!String(r.name || '').trim()) return 'A bucket needs a name.';
    if (!['lines', 'rest'].includes(r.kind)) return 'A bucket holds lines, or is the rest of your lists.';
    if (before && before.kind !== r.kind) return 'A bucket keeps its kind.';
    if (r.kind === 'rest' && !r.archived_at && tables.day_buckets.some((x) => x.user_id === r.user_id && x.kind === 'rest' && !x.archived_at && x.id !== r.id)) return 'One bucket is the rest of your lists.';
    if (r.kind === 'rest' && r.six) return 'The rest of your lists holds no cards.';
    if (r.minutes != null && (!Number.isInteger(r.minutes) || r.minutes < 1 || r.minutes > 600 || r.kind === 'rest')) return 'A time goal is a number of minutes, from 1 to 600.';
    return null;
  }
  function bucketLineGuard(r, before) {
    const b = tables.day_buckets.find((x) => x.id === r.bucket_id && x.user_id === r.user_id);
    if (!b) return 'That bucket isn’t yours.';
    if (b.kind === 'rest') return 'The rest of your lists has no lines of its own.';
    if (before && (before.kind !== r.kind || before.task_id !== r.task_id || before.day !== r.day)) return 'A line keeps its kind, its action and its day.';
    if (r.archived_at) return null; // putting a line away is always allowed
    if (b.archived_at) return 'That bucket was put away.';
    if (r.kind === 'daily') {
      const t = tables.tasks.find((x) => x.id === r.task_id && x.user_id === r.user_id);
      if (!t || !t.daily || t.daily.every) return 'That action isn’t a daily one.';
      if (r.day) return 'A daily line comes back every day.';
      if (tables.day_bucket_lines.some((x) => x.user_id === r.user_id && x.kind === 'daily' && x.task_id === r.task_id && !x.archived_at && x.id !== r.id)) return 'That daily is already in a bucket.';
    } else if (r.kind === 'label') {
      if (!String(r.title || '').trim()) return 'A label needs some words.';
      if (r.task_id) return 'A label belongs to no card.';
    } else return 'A line is a daily or a label; cards are the day’s list.';
    return null;
  }
  function taskRules(t, before) {
    if (t.daily) {
      if (!['must', 'should', 'could'].includes(t.daily.tier) || (t.daily.every && !['week', 'month', 'quarter', 'year'].includes(t.daily.every))) { t.daily = before ? before.daily || null : null; } // every: 20261107000001, quarter: 20261108000001, year: 20261109000001
      else { t.repeat_rule = null; t.due_at = null; t.planned_at = null; t.defer_at = null; if (!t.daily.since) t.daily = { ...t.daily, since: (before && before.daily && before.daily.since) || dayStr(new Date()) }; }
    }
    // tasks_people_guard: delegated_at when waiting_on changes; no follow-up without a person.
    if (t.waiting_on && (!before || before.waiting_on !== t.waiting_on) && !t.delegated_at) t.delegated_at = now();
    if (!t.waiting_on) t.follow_up_at = null;
    const wasOpen = !before || isOpen(before);
    if (wasOpen && t.completed_at && !t.dropped_at && t.repeat_rule) repeatTask(t); // runs first, like tasks_0_repeat
    if (wasOpen && !isOpen(t)) { // closing a task closes its open steps, all the way down
      tables.tasks.filter((c) => c.parent_id === t.id && isOpen(c)).forEach((c) => {
        const b = { ...c };
        if (t.completed_at) c.completed_at = t.completed_at; else c.dropped_at = t.dropped_at;
        taskRules(c, b);
      });
    }
    if (wasOpen && !isOpen(t)) { // tasks_unblock(): cards now waiting on nothing open are planned for today
      tables.task_waits.filter((w) => w.waits_for === t.id).forEach((w) => {
        const x = tables.tasks.find((r) => r.id === w.task_id);
        if (!x || !isOpen(x) || x.on_unblock === 'none' || (x.planned_at && x.planned_at <= now())) return;
        const still = tables.task_waits.some((o) => { const b = o.task_id === x.id && tables.tasks.find((r) => r.id === o.waits_for); return b && isOpen(b); });
        if (!still) x.planned_at = now();
      });
    }
    if (t.parent_id) {
      const parent = tables.tasks.find((x) => x.id === t.parent_id);
      const kids = tables.tasks.filter((x) => x.parent_id === t.parent_id);
      if (parent && !isOpen(t) && !kids.some(isOpen) && kids.some((k) => k.completed_at) && isOpen(parent) && parent.complete_with_last !== false && !parent.steps_single) {
        const b = { ...parent }; parent.completed_at = now(); taskRules(parent, b);
      } else if (parent && isOpen(t) && parent.completed_at) {
        const b = { ...parent }; parent.completed_at = null; taskRules(parent, b); // reopen upwards
      }
    }
    if (t.project_id && t.completed_at && (!before || !before.completed_at)) {
      const p = tables.projects.find((x) => x.id === t.project_id);
      if (p && p.complete_with_last && ['active', 'on_hold'].includes(p.status)
          && !tables.tasks.some((x) => x.project_id === p.id && isOpen(x))) {
        const old = p.status; p.status = 'completed'; projectStatusChange(p, old);
      }
    }
  }
  // Mirrors tasks_tree_guard(): steps live in their parent's project, no loops, max 4 levels.
  const byTask = (id) => tables.tasks.find((x) => x.id === id);
  function treeGuard(t) {
    if (!t.parent_id) return null;
    if (t.parent_id === t.id) return 'A task can’t be a step of itself.';
    const p = byTask(t.parent_id);
    if (!p) return 'Parent task not found.';
    let depth = 1; let cur = p.parent_id;
    while (cur) { if (cur === t.id) return 'A task can’t be a step of one of its own steps.'; depth++; cur = (byTask(cur) || {}).parent_id; if (depth > 10) break; }
    const height = (id) => { const kids = tables.tasks.filter((x) => x.parent_id === id); return kids.length ? 1 + Math.max(...kids.map((k) => height(k.id))) : 0; };
    if (depth + 1 + (t.id ? height(t.id) : 0) > 4) return 'Steps can go 4 levels deep. Turn the big step into a project instead.';
    t.project_id = p.project_id; t.in_inbox = false;
    return null;
  }
  // Mirrors task_waits_guard(): no self-links, no loops, not a card's own steps or parent.
  function waitsGuard(w) {
    if (w.task_id === w.waits_for) return 'A card can’t wait for itself.';
    const seen = new Set(); const stack = [w.waits_for];
    while (stack.length) { const c = stack.pop(); if (c === w.task_id) return 'That would make a loop: those cards would wait for each other.'; if (seen.has(c)) continue; seen.add(c); tables.task_waits.filter((x) => x.task_id === c).forEach((x) => stack.push(x.waits_for)); }
    if (tables.tree_links.some((l) => !l.archived_at && l.requires_id) && restsOn(`task:${w.waits_for}`, `task:${w.task_id}`)) return 'That would make a loop: it already rests on this one.'; // through the tech tree's links
    const up = (id) => { const out = []; let cur = (byTask(id) || {}).parent_id; while (cur) { out.push(cur); cur = (byTask(cur) || {}).parent_id; } return out; };
    if (up(w.task_id).includes(w.waits_for) || up(w.waits_for).includes(w.task_id)) return 'A card can’t wait for one of its own steps, or for the card it’s a step of.';
    return null;
  }
  // Mirrors tasks_tree_follow(): moving a task moves its steps.
  function follow(t) { tables.tasks.filter((c) => c.parent_id === t.id).forEach((c) => { if (c.project_id !== t.project_id) { c.project_id = t.project_id; follow(c); } }); }

  // Mirrors revitalize_card and revitalize_undo. Stage the full patch before writing
  // and retain a snapshot of the affected family and its links for guarded Undo.
  const cardFields = ['title', 'gain', 'notes', 'steps', 'project', 'tags', 'duration', 'planned', 'due', 'person', 'follow'];
  function fieldError(table, r) {
    if (table === 'tasks') {
      if ('field_skips' in r && (!Array.isArray(r.field_skips) || r.field_skips.some((k) => !cardFields.includes(k)))) return 'Invalid field skips.';
      if (r.card_intent != null && !['single', 'outcome', 'delegate', 'timebox', 'file'].includes(r.card_intent)) return 'Invalid card intent.';
    }
    if (table === 'user_settings' && 'field_label_display' in r && !['words', 'circles'].includes(r.field_label_display)) return 'Invalid field label display.';
    if (table === 'user_settings' && 'field_preferences' in r) {
      const p = r.field_preferences;
      if (!p || typeof p !== 'object' || Array.isArray(p) || Object.entries(p).some(([k, v]) => !cardFields.includes(k) || !['essential', 'helpful', 'unnecessary'].includes(v))) return 'Invalid field preferences.';
    }
  }
  function cardFamily(card) {
    const family = new Set([card]);
    for (const parent of family) tables.tasks.forEach((t) => { if (t.parent_id === parent && t.user_id === uid) family.add(t.id); });
    return family;
  }
  function cardFingerprint(card) {
    const family = cardFamily(card);
    return JSON.stringify([
      tables.tasks.filter((x) => family.has(x.id)),
      ...['task_tags', 'task_contacts', 'notifications', 'attachments'].map((name) => tables[name].filter((x) => family.has(x.task_id))),
      tables.task_waits.filter((x) => family.has(x.task_id) || family.has(x.waits_for)),
      tables.tree_links.filter((x) => family.has(x.node_id) || family.has(x.requires_id)),
      tables.tree_items.filter((x) => family.has(x.item_id)),
    ]);
  }
  function revitalize(args, undo) {
    const fail = (message) => ({ data: null, error: { message } });
    if (args.owner != null && args.owner !== uid) return fail('Not allowed.');
    const saved = undo && tables.revitalize_changes.find((x) => x.id === args.p_undo_id && x.user_id === uid && !x.undone_at);
    if (undo && !saved) return fail('That undo is no longer available.');
    const t = byTask(undo ? saved.before.id : args.p_id);
    const before = structuredClone(t);
    const tags = (task) => tables.task_tags.filter((x) => x.task_id === task && x.user_id === uid).map((x) => x.tag_id).sort();
    const prior = tags(t?.id);
    // Old browser fixtures may omit blank columns. Return explicit defaults so a
    // client merging an Undo result also clears fields that were previously empty.
    const output = (undo_id, steps, waits) => ({ data: structuredClone({
      undo_id, task: { ...DEFAULTS.tasks(), suggestion: null, ...t }, steps, waits, tag_ids: tags(t.id),
    }), error: null });
    const write = (next, tagIds) => {
      Object.assign(t, next, { updated_at: now() });
      taskRules(t, before);
      follow(t);
      logChanges('tasks', before, t);
      tables.notifications.filter((r) => r.task_id === t.id).forEach((r) => fireAt(r, { ...r }));
      tables.task_tags = tables.task_tags.filter((x) => x.task_id !== t.id || x.user_id !== uid || tagIds.includes(x.tag_id));
      for (const tag_id of tagIds) if (!prior.includes(tag_id)) tables.task_tags.push({ task_id: t.id, user_id: uid, tag_id });
    };
    if (undo) {
      if (!t || saved.hash !== cardFingerprint(t.id)) return fail('This card or its steps changed. Undo would overwrite later work.');
      tables.task_waits = tables.task_waits.filter((w) => !saved.ids.includes(w.task_id) || !saved.ids.includes(w.waits_for));
      const dropped = saved.ids.map(byTask);
      dropped.forEach((s) => { const old = { ...s }; s.updated_at = s.dropped_at = now(); taskRules(s, old); logChanges('tasks', old, s); });
      Object.keys(t).forEach((k) => { if (!(k in saved.before)) delete t[k]; });
      write(saved.before, saved.tags);
      saved.undone_at = now();
      return output(saved.id, dropped, []);
    }
    if (!t || t.user_id !== uid || !t.in_inbox || !isOpen(t) || t.parent_id) return fail('Choose an open Inbox card.');
    if (!args.p_updated_at || args.p_updated_at !== t.updated_at) return fail('This card changed. Reload before saving.');
    const p = args.p_patch;
    const columns = ['title', 'gain', 'notes', 'estimate_minutes', 'planned_at', 'due_at', 'project_id', 'waiting_on', 'follow_up_at', 'field_skips', 'card_intent', 'energy', 'flagged'];
    const meta = ['tag_ids', 'expected_tag_ids', 'steps', 'resolve_suggestion'];
    if (!p || typeof p !== 'object' || Array.isArray(p) || typeof args.p_file !== 'boolean'
      || Object.keys(p).some((k) => !columns.includes(k) && !meta.includes(k))) return fail('Invalid card changes.');
    if (['tag_ids', 'expected_tag_ids', 'steps'].some((k) => k in p && !Array.isArray(p[k]))
      || ['resolve_suggestion', 'flagged'].some((k) => k in p && typeof p[k] !== 'boolean')
      || ['title', 'gain', 'notes'].some((k) => k in p && typeof p[k] !== 'string')) return fail('Invalid card field type.');
    if (p.expected_tag_ids && JSON.stringify([...p.expected_tag_ids].sort()) !== JSON.stringify(prior)) return fail('This card’s tags changed. Reload before saving.');
    const minutes = (m) => m == null || (Number.isInteger(m) && m >= 1 && m <= 100000);
    const next = { ...t, ...structuredClone(p) };
    meta.forEach((k) => delete next[k]);
    const err = fieldError('tasks', next);
    if (err) return fail(err);
    if (!next.title.trim()) return fail('Give this card a title.');
    if (!minutes(p.estimate_minutes) || [...(next.gain || '')].length > 500 || (next.energy != null && !['low', 'medium', 'high'].includes(next.energy))) return fail('Invalid duration, gain or energy.');
    if (['planned_at', 'due_at', 'follow_up_at'].some((k) => p[k] != null && (typeof p[k] !== 'string' || !Number.isFinite(Date.parse(p[k]))))) return fail('Use a valid date.');
    if (next.daily && (next.planned_at || next.due_at)) return fail('Daily cards cannot have dates.');
    if ('gain' in p) next.gain_by = null;
    if (next.project_id != null && (args.p_file || 'project_id' in p) && !tables.projects.some((x) => x.user_id === uid && x.id === next.project_id && ['active', 'on_hold'].includes(x.status))) return fail('Choose a live project.');
    if (next.project_id && next.project_id !== t.project_id && [...cardFamily(t.id)].some((c) => restsOn('project:' + next.project_id, 'task:' + c)
      || tables.tree_links.some((l) => !l.archived_at && l.node_id === c && l.requires_id === next.project_id))) return fail('Choose a project that does not conflict with these dependencies.');
    if (next.waiting_on != null && (args.p_file || 'waiting_on' in p || 'follow_up_at' in p) && !tables.people.some((x) => x.user_id === uid && x.id === next.waiting_on && !x.archived_at)) return fail('Choose a current person.');
    if (next.waiting_on !== t.waiting_on) { next.delegated_at = null; if (!('follow_up_at' in p)) next.follow_up_at = null; }
    if (!next.waiting_on && (next.follow_up_at || next.card_intent === 'delegate' || (p.resolve_suggestion && t.suggestion?.decision === 'delegate'))) return fail('Choose a person for delegation or follow-up.');
    const tagIds = p.tag_ids || prior;
    const active = (key) => tables.tags.some((g) => g.id === key && g.user_id === uid && g.status !== 'dropped');
    if (new Set(tagIds).size !== tagIds.length || tagIds.some((key) => !prior.includes(key) && !active(key))) return fail('Choose distinct live tags.');
    if (args.p_file && !next.project_id && !tagIds.some(active)) return fail('Choose a project or tag before filing.');
    next.in_inbox = !args.p_file;
    const pending = t.suggestion && !t.suggestion.applied_at && !t.suggestion.resolved_at;
    if (p.resolve_suggestion && !pending) return fail('That suggestion is no longer pending.');
    if (pending && (p.resolve_suggestion || args.p_file)) next.suggestion = { ...t.suggestion, [p.resolve_suggestion ? 'applied_at' : 'resolved_at']: now() };
    if (p.steps?.length > 40) return fail('Select up to 40 steps.');
    const siblings = tables.tasks.filter((x) => x.parent_id === t.id);
    const names = new Set([next.title, ...siblings.filter((x) => !x.dropped_at).map((x) => x.title)].map((x) => x.trim().toLowerCase()));
    let sort = Math.max(-1, ...siblings.map((x) => x.sort || 0)) + 1;
    const steps = [], waits = [];
    for (const s of p.steps || []) {
      if (typeof s?.title !== 'string' || !s.title.trim() || !minutes(s.estimate_minutes) || Object.keys(s).some((k) => !['title', 'estimate_minutes', 'after'].includes(k))) return fail('Invalid step.');
      const key = s.title.trim().toLowerCase();
      if (names.has(key)) return fail('That step repeats the card or another step.');
      names.add(key);
      const child = { ...DEFAULTS.tasks(), user_id: uid, id: id(), parent_id: t.id, project_id: next.project_id, title: s.title.trim(),
        estimate_minutes: s.estimate_minutes ?? null, in_inbox: false, complete_with_last: false, sort: sort++, created_at: now(), updated_at: now() };
      const after = s.after === undefined ? [] : s.after;
      if (!Array.isArray(after) || new Set(after).size !== after.length || after.some((i) => !Number.isInteger(i) || !steps[i])) return fail('A dependency must name an earlier selected step.');
      for (const i of after) waits.push({ user_id: uid, task_id: child.id, waits_for: steps[i].id, created_at: now() });
      steps.push(child);
    }
    if (steps.length) next.complete_with_last = false;
    write(next, tagIds);
    tables.tasks.push(...steps);
    tables.task_waits.push(...waits);
    const receipt = { id: id(), user_id: uid, before, tags: prior, ids: steps.map((s) => s.id), hash: cardFingerprint(t.id) };
    tables.revitalize_changes.push(receipt);
    return output(receipt.id, steps, waits);
  }

  // The shelf (books, beakers, businesses): mirrors of the rules its tables carry (migration 20261122000001;
  // the SQL is tested in supabase/tests/shelf.sql). An item is a name on one of three shelves, with or without a project; a
  // project is on the shelf at most once; nothing is deleted (an item is put away). The database, not the
  // caller, writes the history: putting an item on the shelf, every move to another shelf, putting it away
  // and bringing it back each leave a dated row in shelf_log, so the app and the Worker cannot forget to.
  const SHELF_SHAPES = ['book', 'beaker', 'business'];
  const SHELF_KINDS = ['shelved', 'moved', 'worked', 'put_away', 'brought_back'];
  function shelfItemGuard(r, before) {
    if (!SHELF_SHAPES.includes(r.shape)) return 'A shelf item is a book, a beaker or a business.';
    if (r.project_id) {
      if (!tables.projects.some((x) => x.id === r.project_id && x.user_id === r.user_id)) return 'That project isn’t yours.';
      if (!r.archived_at && tables.shelf_items.some((x) => x.id !== r.id && !x.archived_at && x.user_id === r.user_id && x.project_id === r.project_id)) return 'That project is already on the shelf.';
    } else if (!String(r.name || '').trim()) return 'Something on the shelf needs a name or a project.';
    if (String(r.name || '').length > 200) return 'A name is 200 characters at most.';
    if (before && before.user_id !== r.user_id) return 'An item stays with its owner.';
    return null;
  }
  function shelfLogGuard(r, before) {
    if (!tables.shelf_items.some((x) => x.id === r.item_id && x.user_id === r.user_id)) return 'That shelf item isn’t yours.';
    if (!SHELF_KINDS.includes(r.kind)) return 'new row for relation "shelf_log" violates check constraint "shelf_log_kind_check"';
    if (before && (before.item_id !== r.item_id || before.kind !== r.kind)) return 'A line of the shelf’s history stays where it is.';
    if (!before && r.kind !== 'worked') return 'The shelf writes that line itself.'; // only "worked on it" is written by hand
    if (new Date(r.at).getTime() > Date.now() + 60000) return 'A line of the shelf’s history can’t be dated in the future.';
    return null;
  }
  function shelfFileGuard(r, before) {
    if (!tables.shelf_items.some((x) => x.id === r.item_id && x.user_id === r.user_id)) return 'That shelf item isn’t yours.';
    if (before && before.item_id !== r.item_id) return 'A place for files stays with its item.';
    if (!String(r.path || '').trim()) return 'Where are the files? A path is needed.';
    if (String(r.path).length > 500 || String(r.device || '').length > 60) return 'That is too long.';
    return null;
  }
  const SHELF_GUARDS = { shelf_items: shelfItemGuard, shelf_log: shelfLogGuard, shelf_files: shelfFileGuard };
  // shelf_items_log (trigger): the dated lines. A session setting (shelf.quiet) lets shelf_unmove take a move back without one.
  let shelfQuiet = false;
  function shelfLogs(r, before) {
    if (shelfQuiet) return;
    const line = (o) => tables.shelf_log.push({ ...DEFAULTS.shelf_log(), id: id(), user_id: r.user_id, item_id: r.id, created_at: now(), updated_at: now(), at: now(), ...o });
    if (!before) { line({ kind: 'shelved', to_shape: r.shape }); return; }
    if (before.shape !== r.shape) line({ kind: 'moved', from_shape: before.shape, to_shape: r.shape });
    if (r.archived_at && !before.archived_at) line({ kind: 'put_away', from_shape: r.shape });
    if (!r.archived_at && before.archived_at) line({ kind: 'brought_back', to_shape: r.shape });
  }

  // Column defaults the real database fills in (and returns) on insert.
  const DEFAULTS = {
    pairing_codes: () => ({ expires_at: new Date(Date.now() + 600000).toISOString(), used_at: null, token_id: null, computer: null }), // the database sets the ten minutes (pairing_codes_fresh)
    tasks: () => ({ field_skips: [], card_intent: null, project_id: null, parent_id: null, in_inbox: true, notes: '', completion_note: '', flagged: false, defer_at: null, planned_at: null,
      due_at: null, estimate_minutes: null, completed_at: null, dropped_at: null, source: 'app', place_id: null, location_trigger: null, location_radius_m: null, repeat_rule: null, steps_in_order: false, steps_single: false, complete_with_last: true, on_unblock: 'forecast', scheduled_at: null, scheduled_minutes: null, checklist_id: null,
      energy: null, daily: null, waiting_on: null, delegated_at: null, follow_up_at: null, agenda_for: null, tickler: false, reference_id: null, gain: '', gain_cost: '', gain_by: null, gain_met: null, clarify_skips: 0, reading_type: null, reading_state: null, reading_url: null, reading_notes_done: false, important: null, folder_path: null, source_link: null }),
    projects: () => ({ folder_id: null, folder_path: null, notes: '', status: 'active', kind: 'parallel', complete_with_last: false, flagged: false, review_every_days: 7,
      review_every: 1, review_unit: 'week', last_reviewed_at: null, completed_at: null, defer_at: null, planned_at: null, due_at: null, estimate_minutes: null,
      place_id: null, location_trigger: null, location_radius_m: null, next_review_at: null, repeat_rule: null, outcome: '', build_cost: '', area_id: null, goal_id: null, purpose: '', purpose_by: null, principles: '', plan: null }),
    folders: () => ({ archived_at: null }),
    tags: () => ({ parent_id: null, status: 'active', place_id: null, location_trigger: null, location_radius_m: null }),
    places: () => ({ address: '', google_place_id: null, radius_m: 402, notes: '', archived_at: null }),
    events: () => ({ notes: '', location: '', url: '', all_day: false, project_id: null, place_id: null, task_id: null, lat: null, lng: null, drive_minutes: null, drive_from: null, source: 'app', archived_at: null }),
    calendars: () => ({ color: '#1D9E75', enabled: true, sort: 0, last_ok_at: null, last_error: null, event_count: null, archived_at: null }),
    user_settings: () => ({ field_label_display: 'words', field_preferences: {}, due_minutes: 1020, defer_minutes: 0, planned_minutes: 540, forecast_tag_id: null, distance_place_id: null, timezone: null, review_day: 5, review_minutes: 900, review_notify: true, review_notified_at: null, trigger_hidden: [], trigger_custom: [], purpose: '', purpose_read_at: null, vision: '', vision_year: null, vision_read_at: null, waiting_followup_days: 7, daily_notify: false, daily_minutes: 420, daily_weekdays_only: true, daily_notified_at: null, horizons_quarter_at: null, horizons_year_at: null, horizons_month_at: null, sidebar: {}, matrix_urgent_days: 7, todo_folder: null, folder_shortcut: 'Open in Finder' }),
    daily_reviews: () => ({ started_at: null, shutdown_at: null, focus: [], carried: [], carried_at: null, buckets: {} }),
    day_buckets: () => ({ kind: 'lines', six: false, minutes: null, archived_at: null }),
    day_bucket_lines: () => ({ task_id: null, title: '', day: null, carried_from: null, archived_at: null }),
    slipbox_notes: () => ({ body: '', source: '', source_url: null, kind: 'fleeting', from_task_id: null, reading_task_id: null, processed_at: null, archived_at: null }),
    review_sessions: () => ({ title: 'Full Review', scope: {}, current_item: null, status: 'active', agent_seen_at: null, agent_status: '', finished_at: null }),
    review_items: () => ({ task_id: null, grp: null, priority: false, status: 'pending', decision: null, decided_by: null, note: '', changed: {}, before: [], reviewed_at: null, suggestion: null }),
    checklists: () => ({ items: [], complete_action: true, reflect: false, sort: 0, archived_at: null }),
    daily_ticks: () => ({ state: 'done' }),
    checklist_runs: () => ({ started_at: new Date().toISOString(), finished_at: null, ticked: [], total: 0, notes: {} }),
    areas: () => ({ standards: '', review_every_days: 30, last_reviewed_at: null, sort: 0, archived_at: null }),
    tree_links: () => ({ requires_kind: null, requires_id: null, requires_title: null, state: 'accepted', proposed_by: 'user', why: '', archived_at: null }),
    trees: () => ({ gate: 'none', from_kind: null, from_id: null, archived_at: null }),
    tree_stages: () => ({ archived_at: null }),
    tree_items: () => ({ row: 0, archived_at: null }),
    shelf_items: () => ({ shape: 'book', project_id: null, name: '', best: '', cost: '', notes: '', archived_at: null }),
    shelf_log: () => ({ kind: 'worked', from_shape: null, to_shape: null, note: '', at: now(), archived_at: null }),
    shelf_files: () => ({ device: '', path: '', archived_at: null }),
    goals: () => ({ kind: 'goal', why: '', area_id: null, target_date: null, status: 'active', achieved_at: null, review_every_days: 30, last_reviewed_at: null, sort: 0 }),
    weekly_reviews: () => ({ started_at: new Date().toISOString(), completed_at: null, abandoned_at: null, steps: {}, stats: {} }),
    project_templates: () => ({ icon: '📋', folder_id: null, schedule: null, next_run_at: null, last_run_at: null, sort: 0, archived_at: null }),
    perspectives: () => ({ icon: '🔭', rules: { v: 1, match: 'all', rules: [] }, options: { show: 'available', group_by: 'project', sort_by: 'project', layout: 'tree' }, badge: false, pinned: true, sort: 0, archived_at: null }),
    notifications: () => ({ task_id: null, project_id: null, offset_minutes: 0, at: null, sent_at: null }),
    people: () => ({ email: null, phone: null, notes: '', tag_id: null, group_id: null, sort: 0, archived_at: null, added_via: 'app' }),
    people_groups: () => ({ sort: 0, archived_at: null }),
    task_contacts: () => ({ kind: 'ask', at: now(), note: '', archived_at: null }),
    project_people: () => ({ role: '' }),
    reference_items: () => ({ body: '', topic: '', secret_value: null, project_id: null, archived_at: null }),
    attachments: () => ({ task_id: null, project_id: null, reference_id: null, size: 0, mime: 'application/octet-stream', archived_at: null }),
  };
  const NO_DELETE = { shelf_items: 'what is on the shelf is put away, not deleted.', shelf_log: 'the shelf’s history is kept.', shelf_files: 'a place for files is put away, not deleted.', pairing_codes: 'pairing_codes are archived, not deleted.', tree_links: 'links are archived, not deleted.', trees: 'trees are put away, not deleted.', tree_stages: 'stages are put away, not deleted.', tree_items: 'a place on a tree is archived, not deleted.', daily_ticks: 'ticks are kept.', daily_reviews: 'daily reviews are kept.', day_buckets: 'buckets are put away, not deleted.', day_bucket_lines: 'lines are put away, not deleted.', checklists: 'checklists are archived, not deleted.', checklist_runs: 'runs are kept.', areas: 'areas are archived, not deleted.', goals: 'goals are achieved or dropped, not deleted.', weekly_reviews: 'reviews are kept.', people: 'people are archived, not deleted.', people_groups: 'groups are archived, not deleted.', task_contacts: 'contacts are kept, not deleted.', reference_items: 'reference items are archived, not deleted.', calendars: 'calendars are archived, not deleted.', events: 'events are archived, not deleted.', project_templates: 'templates are archived, not deleted.', imports: 'imports are kept.', perspectives: 'perspectives are archived, not deleted.', attachments: 'attachments are archived, not deleted.', places: 'places are archived, not deleted.', tasks: 'tasks are archived, not deleted.', projects: 'projects are archived, not deleted.', folders: 'folders are archived, not deleted.' };

  // ----- PostgREST-ish filter parsing for .or() strings -----
  function splitTop(s) {
    const out = []; let depth = 0; let cur = '';
    for (const ch of s) {
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
    }
    if (cur) out.push(cur);
    return out;
  }
  function cond(expr) {
    if (expr.startsWith('and(')) { const parts = splitTop(expr.slice(4, -1)).map(cond); return (r) => parts.every((f) => f(r)); }
    if (expr.startsWith('or(')) { const parts = splitTop(expr.slice(3, -1)).map(cond); return (r) => parts.some((f) => f(r)); }
    const [col, op, ...rest] = expr.split('.');
    const val = rest.join('.');
    switch (op) {
      case 'is': return (r) => (val === 'null' ? r[col] == null : String(r[col]) === val);
      case 'not': return (r) => (val === 'is.null' ? r[col] != null : true);
      case 'eq': return (r) => String(r[col]) === val;
      case 'gte': return (r) => r[col] != null && r[col] >= val;
      case 'gt': return (r) => r[col] != null && r[col] > val;
      case 'lt': return (r) => r[col] != null && r[col] < val;
      case 'lte': return (r) => r[col] != null && r[col] <= val;
      case 'ilike': { const needle = val.replace(/\*/g, '').toLowerCase(); return (r) => String(r[col] || '').toLowerCase().includes(needle); }
      case 'in': { const list = val.slice(1, -1).split(',').map((x) => x.replace(/"/g, '')); return (r) => list.includes(String(r[col])); }
      default: return () => true;
    }
  }

  function builder(table) {
    const st = { op: 'select', filters: [], payload: null, order: null, asc: true, limit: Infinity, offset: 0 };
    const match = (r) => st.filters.every((f) => f(r));
    const copy = (r) => JSON.parse(JSON.stringify(r));
    const exec = () => {
      if (!tables[table]) return { data: null, error: { message: `relation "${table}" does not exist` } };
      const rows = tables[table];
      if ((table === 'tasks' || table === 'user_settings') && ['insert', 'update', 'upsert'].includes(st.op)) {
        for (const row of [].concat(st.payload)) { const message = fieldError(table, row); if (message) return { data: null, error: { message } }; }
      }
      if (st.op === 'insert') {
        const add = [].concat(st.payload).map((p) => ({ id: id(), user_id: uid, created_at: now(), updated_at: now(), sort: 0, ...(DEFAULTS[table] ? DEFAULTS[table]() : {}), ...p }));
        if (table === 'tasks') { for (const r of add) { const err = treeGuard(r); if (err) return { data: null, error: { message: err } }; } }
        if (table === 'task_waits') { for (const r of add) { const err = waitsGuard(r); if (err) return { data: null, error: { message: err } }; } }
        if (table === 'daily_ticks') { for (const r of add) { const err = tickGuard(r, null); if (err) return { data: null, error: { message: err } }; } }
        if (table === 'day_buckets') { for (const r of add) { const err = bucketGuard(r, null); if (err) return { data: null, error: { message: err } }; } }
        if (table === 'day_bucket_lines') { for (const r of add) { const err = bucketLineGuard(r, null); if (err) return { data: null, error: { message: err } }; } }
        if (table === 'tree_links') { for (const r of add) { const err = linkGuard(r, null); if (err) return { data: null, error: { message: err } }; } }
        if (table === 'trees') { for (const r of add) { const err = treeGuardRow(r); if (err) return { data: null, error: { message: err } }; } }
        if (table === 'tree_stages') { for (const r of add) { const err = stageGuard(r, null); if (err) return { data: null, error: { message: err } }; } }
        if (table === 'tree_items') { for (const r of add) { const err = treeItemGuard(r, null); if (err) return { data: null, error: { message: err } }; } }
        if (SHELF_GUARDS[table]) { for (const r of add) { const err = SHELF_GUARDS[table](r, null); if (err) return { data: null, error: { message: err } }; } }
        if (table === 'task_contacts') { for (const r of add) { const err = contactGuard(r, null); if (err) return { data: null, error: { message: err } }; } }
        if (table === 'goals') { for (const r of add) { if (!['goal', 'milestone', 'destination'].includes(r.kind)) return { data: null, error: { message: 'new row for relation "goals" violates check constraint' } }; } }
        rows.push(...add);
        add.forEach((r) => { if (table === 'shelf_items') shelfLogs(r, null); if (table === 'projects') { reviewSchedule(r); projectStatusChange(r, null); } if (table === 'tasks') taskRules(r, null); if (table === 'notifications') { fireAt(r); history(r, 'notification', null, { kind: r.kind, offset_minutes: r.offset_minutes, at: r.at }); } if (table === 'task_contacts') firstAsk(r, null); });
        return { data: add.map(copy), error: null };
      }
      if (st.op === 'update') {
        const hit = rows.filter(match);
        if (table === 'tasks' && ('parent_id' in st.payload || 'project_id' in st.payload)) {
          for (const r of hit) { const trial = { ...r, ...st.payload }; const err = treeGuard(trial); if (err) return { data: null, error: { message: err } }; st.payload = { ...st.payload, project_id: trial.project_id, in_inbox: trial.in_inbox }; }
        }
        if (table === 'daily_ticks') { for (const r of hit) { const err = tickGuard({ ...r, ...st.payload }, r); if (err) return { data: null, error: { message: err } }; } }
        if (table === 'day_buckets') { for (const r of hit) { const err = bucketGuard({ ...r, ...st.payload }, r); if (err) return { data: null, error: { message: err } }; } }
        if (table === 'day_bucket_lines') { for (const r of hit) { const err = bucketLineGuard({ ...r, ...st.payload }, r); if (err) return { data: null, error: { message: err } }; } }
        if (table === 'tree_links') { for (const r of hit) { const err = linkGuard({ ...r, ...st.payload }, r.id); if (err) return { data: null, error: { message: err } }; } }
        if (table === 'trees') { for (const r of hit) { const err = treeGuardRow({ ...r, ...st.payload }); if (err) return { data: null, error: { message: err } }; } }
        if (table === 'tree_stages') { for (const r of hit) { const err = stageGuard({ ...r, ...st.payload }, r); if (err) return { data: null, error: { message: err } }; } }
        if (table === 'tree_items') { for (const r of hit) { const err = treeItemGuard({ ...r, ...st.payload }, r); if (err) return { data: null, error: { message: err } }; } }
        if (SHELF_GUARDS[table]) { for (const r of hit) { const err = SHELF_GUARDS[table]({ ...r, ...st.payload }, r); if (err) return { data: null, error: { message: err } }; } }
        if (table === 'task_contacts') { for (const r of hit) { const err = contactGuard({ ...r, ...st.payload }, r); if (err) return { data: null, error: { message: err } }; } }
        hit.forEach((r) => {
          const before = { ...r };
          Object.assign(r, st.payload, { updated_at: now() });
          if (table === 'user_settings') ['purpose', 'vision'].forEach((k) => { if (r[`${k}_read_at`] && r[`${k}_read_at`] !== before[`${k}_read_at`]) r[k] = String(r[k] || '').replace(/^([ \t]*(?:[-*][ \t]+)?)\[[xX]\]/gm, '$1[ ]'); }); // mirrors user_settings_read_clears (20261102000001)
          if (table === 'projects') { reviewSchedule(r, before); projectStatusChange(r, before.status); }
          if (table === 'shelf_items') shelfLogs(r, before);
          if (table === 'day_buckets' && r.six && !before.six) tables.day_buckets.forEach((x) => { if (x.id !== r.id && x.user_id === r.user_id) x.six = false; }); // one bucket takes Six's cards
          if (table === 'people_groups' && r.archived_at && !before.archived_at) tables.people.forEach((p) => { if (p.group_id === r.id) p.group_id = null; }); // people_groups_archive
          if (table === 'tasks') taskRules(r, before);
          if (table === 'task_contacts') firstAsk(r, before);
          if (table === 'tasks' && r.project_id !== before.project_id) follow(r);
          if (table === 'notifications') fireAt(r, before);
          if (table === 'tasks' || table === 'projects') logChanges(table, before, r);
          if ((table === 'tasks' || table === 'projects') && ['due_at', 'planned_at', 'defer_at'].some((k) => r[k] !== before[k])) {
            tables.notifications.filter((n) => n[table === 'tasks' ? 'task_id' : 'project_id'] === r.id).forEach((n) => { const b = { ...n }; fireAt(n, b); });
          }
        });
        return { data: hit.map(copy), error: null };
      }
      if (st.op === 'delete' && table === 'notifications') rows.filter(match).forEach((n) => history(n, 'notification', { kind: n.kind, offset_minutes: n.offset_minutes, at: n.at }, null));
      if (st.op === 'delete') {
        if (NO_DELETE[table] && rows.some(match)) return { data: null, error: { message: NO_DELETE[table] } };
        tables[table] = rows.filter((r) => !match(r));
        return { data: [], error: null };
      }
      let out = rows.filter(match).map(copy);
      if (st.orders && st.orders.length) out.sort((a, b) => { for (const [k, asc] of st.orders) { const x = a[k] ?? ''; const y = b[k] ?? ''; if (x < y) return asc ? -1 : 1; if (x > y) return asc ? 1 : -1; } return 0; });
      return { data: out.slice(st.offset, st.offset + Math.min(st.limit, 1000)), error: null, ...(st.count ? { count: out.length } : {}) }; // the server caps a request at 1,000 rows
    };
    const b = {
      select(_cols, opts) { if (opts && opts.count) st.count = true; return b; },
      order(k, o) { (st.orders ||= []).push([k, !(o && o.ascending === false)]); return b; },
      limit(x) { st.limit = x; return b; },
      range(from, to) { st.offset = from; st.limit = to - from + 1; return b; },
      insert(p) { st.op = 'insert'; st.payload = p; return b; },
      update(p) { st.op = 'update'; st.payload = p; return b; },
      delete() { st.op = 'delete'; return b; },
      eq(k, v) { st.filters.push((r) => r[k] === v); return b; },
      neq(k, v) { st.filters.push((r) => r[k] !== v); return b; },
      is(k, v) { st.filters.push((r) => (v === null ? r[k] == null : r[k] === v)); return b; },
      not(k, op, v) { st.filters.push(op === 'is' && v === null ? (r) => r[k] != null : () => true); return b; },
      gte(k, v) { st.filters.push((r) => r[k] != null && r[k] >= v); return b; },
      lt(k, v) { st.filters.push((r) => r[k] != null && r[k] < v); return b; },
      lte(k, v) { st.filters.push((r) => r[k] != null && r[k] <= v); return b; },
      in(k, vs) { st.filters.push((r) => vs.includes(r[k])); return b; },
      or(expr) { const parts = splitTop(expr).map(cond); st.filters.push((r) => parts.some((f) => f(r))); return b; },
      // window.__mockDelay (ms) imitates a slow network, to see what the app shows while a write is on its way.
      then(res, rej) { const out = exec(); if (st.op !== 'select') touch(); return (window.__mockDelay ? new Promise((r) => setTimeout(() => r(out), window.__mockDelay)) : Promise.resolve(out)).then(res, rej); },
    };
    return b;
  }

  const user = { id: uid, email: 'test@localhost' };
  window.__mock = { reset, get tables() { return tables; }, set tables(v) { tables = v; },
    demoTrees: () => { demoTrees(); }, // the trees fixture, on top of whatever the tables hold
    demoShelf: () => { demoShelf(); }, // the shelf fixture, on top of whatever the tables hold
    demoDay: () => { demoDay(); }, // the day-buckets fixture, on top of whatever the tables hold (a suite calls it after reset)
    demoAdded: () => { demoAdded(); }, // cards that came in over the last weeks and months, on top of whatever the tables hold
    get shiftDays() { return shiftMs / 86400000; },
    jump(days) { if (saveT) clearTimeout(saveT); saveNow(); try { const to = shiftDays + days; if (to) localStorage.setItem(SHIFT, String(to)); else localStorage.removeItem(SHIFT); } catch { /* ignore */ } location.reload(); },
    startOver() { keeping = false; try { localStorage.removeItem(STORE); localStorage.removeItem(SHIFT); } catch { /* ignore */ } location.reload(); } };
  if (!restore()) { reset(); demoTrees(); demoDay(); demoShelf(); demoAdded(); }
  keeping = true; saveNow();
  window.supabase = {
    createClient: () => ({
      from: builder,
      // Private file storage (in memory): upload + signed URLs as blob: URLs.
      storage: {
        from: (bucket) => ({
          async upload(path, file) {
            window.__mock.files = window.__mock.files || {};
            if (window.__mock.files[path]) return { data: null, error: { message: 'The resource already exists' } };
            window.__mock.files[path] = file;
            return { data: { path }, error: null };
          },
          async createSignedUrl(path) {
            const f = window.__mock.files && window.__mock.files[path];
            return f ? { data: { signedUrl: URL.createObjectURL(f) }, error: null } : { data: null, error: { message: 'Object not found' } };
          },
        }),
      },
      // Database functions the app calls.
      async rpc(name, args) {
        touch();
        if (name === 'revitalize_card' || name === 'revitalize_undo') return revitalize(args, name === 'revitalize_undo');
        // Day buckets: what belongs to one day lives on that day's row (daily_reviews.buckets), changed one
        // piece at a time so two devices never overwrite each other. Mirrors of the bucket_* functions (migration 20261118000001).
        if (/^bucket_(tick|skip|place|minutes|timer|record|carry|uncarry)$/.test(name)) {
          const day = args.p_day;
          const fail = (message) => ({ data: null, error: { message } });
          if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '')) return fail('Which day?');
          if (day > dayStr(new Date(Date.now() + 86400000))) return fail('That day hasn’t come yet.');
          const liveBucket = (bid) => tables.day_buckets.find((x) => x.id === bid && x.user_id === uid && !x.archived_at && x.kind === 'lines');
          let r = tables.daily_reviews.find((x) => x.day === day && x.user_id === uid);
          const row = () => { if (!r) { r = { ...DEFAULTS.daily_reviews(), id: id(), user_id: uid, day, created_at: now(), updated_at: now() }; tables.daily_reviews.push(r); } return r; };
          const bk = { of: {}, ticked: [], skipped: {}, minutes: {}, timing: {}, record: {}, carried_lines: [], lines_carried_at: null, ...((r && r.buckets) || {}) };
          const out = () => { row().buckets = bk; r.updated_at = now(); return { data: JSON.parse(JSON.stringify(r)), error: null }; };
          if (name === 'bucket_tick') {
            const l = tables.day_bucket_lines.find((x) => x.id === args.p_line && x.user_id === uid);
            if (!l || l.kind !== 'label') return fail('That line isn’t a label of yours.');
            if (l.day && l.day !== day) return fail('That label belongs to another day.');
            if (args.p_on && l.archived_at) return fail('That label was put away.');
            bk.ticked = args.p_on ? [...new Set([...bk.ticked, l.id])] : bk.ticked.filter((x) => x !== l.id);
            return out();
          }
          if (name === 'bucket_skip') {
            if (!liveBucket(args.p_bucket)) return fail('That bucket isn’t yours.');
            bk.skipped = { ...bk.skipped };
            if (args.p_on) bk.skipped[args.p_bucket] = bk.skipped[args.p_bucket] || now(); else delete bk.skipped[args.p_bucket];
            return out();
          }
          // Minutes spent in a bucket that has a time goal: the day's total written down, or a timer. The
          // database's clock does the sum, one timer runs at a time, and a stopped timer's whole minutes are kept.
          if (name === 'bucket_minutes' || name === 'bucket_timer') {
            const b = liveBucket(args.p_bucket);
            if (!b) return fail('That bucket isn’t yours.');
            if (!b.minutes) return fail('That bucket has no time goal.');
            bk.minutes = { ...bk.minutes }; bk.timing = { ...bk.timing };
            const stop = (bid) => { const since = bk.timing[bid]; if (!since) return; bk.minutes[bid] = (bk.minutes[bid] || 0) + Math.max(0, Math.floor((Date.now() - Date.parse(since)) / 60000)); delete bk.timing[bid]; };
            if (name === 'bucket_minutes') {
              if (!Number.isInteger(args.p_minutes) || args.p_minutes < 0 || args.p_minutes > 1440) return fail('Minutes are a whole number, 0 to 1440.');
              stop(b.id); // what is written down is the whole of it
              bk.minutes[b.id] = args.p_minutes;
              return out();
            }
            if (args.p_on) { Object.keys(bk.timing).filter((x) => x !== b.id).forEach(stop); bk.timing[b.id] = bk.timing[b.id] || now(); } else stop(b.id);
            return out();
          }
          if (name === 'bucket_place') {
            if (args.p_bucket && !liveBucket(args.p_bucket)) return fail('That bucket isn’t yours.');
            bk.of = { ...bk.of };
            for (const tid of args.p_tasks || []) {
              if (!tables.tasks.some((x) => x.id === tid && x.user_id === uid)) return fail('That card isn’t yours.');
              if (args.p_bucket) bk.of[tid] = args.p_bucket; else delete bk.of[tid];
            }
            return out();
          }
          if (name === 'bucket_record') {
            const rec = args.p_record || {};
            for (const [bid, v] of Object.entries(rec)) {
              if (!tables.day_buckets.some((x) => x.id === bid && x.user_id === uid)) return fail('That bucket isn’t yours.');
              if (!v || !['full', 'skipped', 'open'].includes(v.state)) return fail('A bucket was full, skipped or left open.');
            }
            bk.record = rec;
            return out();
          }
          if (name === 'bucket_carry') {
            row();
            if (!bk.lines_carried_at) {
              // One-off labels left unticked on the latest earlier day that had any come over, once each: a label
              // that already came over and was left again stays behind.
              const mine = tables.day_bucket_lines.filter((x) => x.user_id === uid && x.kind === 'label' && !x.archived_at && liveBucket(x.bucket_id));
              const pd = mine.filter((x) => x.day && x.day < day).map((x) => x.day).sort().pop();
              const prevTicked = pd ? (((tables.daily_reviews.find((x) => x.day === pd && x.user_id === uid) || {}).buckets || {}).ticked || []) : [];
              const left = pd ? mine.filter((x) => x.day === pd && !x.carried_from && !prevTicked.includes(x.id)) : [];
              const made = left.map((l) => ({ ...l, id: id(), day, carried_from: l.id, created_at: now(), updated_at: now() }));
              tables.day_bucket_lines.push(...made);
              bk.carried_lines = made.map((x) => x.id);
              // Cards that Six's carry brought keep the bucket they were in.
              const prev = tables.daily_reviews.filter((x) => x.user_id === uid && x.day < day).sort((a, b) => b.day.localeCompare(a.day))[0];
              const pof = (prev && prev.buckets && prev.buckets.of) || {};
              bk.of = { ...bk.of };
              (r.carried || []).forEach((tid) => { if (!bk.of[tid] && pof[tid] && liveBucket(pof[tid])) bk.of[tid] = pof[tid]; });
              bk.lines_carried_at = now();
            }
            return out();
          }
          if (name === 'bucket_uncarry') {
            tables.day_bucket_lines.forEach((l) => { if (bk.carried_lines.includes(l.id) && !l.archived_at) { l.archived_at = now(); l.updated_at = now(); } });
            bk.carried_lines = [];
            return out();
          }
        }
        if (name === 'repeat_skip') {
          const t = tables.tasks.find((x) => x.id === args.task_id);
          if (!t || !t.repeat_rule || !R) return { data: null, error: { message: 'Not a repeating action you own.' } };
          const anchor = t.due_at || t.planned_at || t.defer_at;
          const next = R.nextAnchor({ ...t.repeat_rule, from: 'assigned' }, anchor ? new Date(anchor) : new Date(), new Date());
          const shift = next - new Date(anchor || now());
          const move = (iso) => (iso ? new Date(new Date(iso).getTime() + shift).toISOString() : null);
          Object.assign(t, { defer_at: anchor ? move(t.defer_at) : next.toISOString(), planned_at: move(t.planned_at), due_at: move(t.due_at),
            repeat_rule: { ...t.repeat_rule, n: (t.repeat_rule.n || 1) + 1 }, updated_at: now() });
          return { data: JSON.parse(JSON.stringify(t)), error: null };
        }
        if (name === 'convert_to_project') {
          const t = tables.tasks.find((x) => x.id === args.task_id);
          if (!t || t.completed_at || t.dropped_at) return { data: null, error: { message: 'Only open tasks can become projects.' } };
          const src = t.project_id && tables.projects.find((x) => x.id === t.project_id);
          const pid = id();
          const np = { id: pid, user_id: uid, folder_id: src ? src.folder_id : null, name: t.title, notes: t.notes, status: 'active', kind: t.steps_in_order ? 'sequential' : 'parallel',
            complete_with_last: false, flagged: t.flagged, review_every_days: 7, review_every: 1, review_unit: 'week', last_reviewed_at: null, completed_at: null,
            defer_at: t.defer_at, planned_at: t.planned_at, due_at: t.due_at, estimate_minutes: t.estimate_minutes, place_id: t.place_id, location_trigger: t.location_trigger,
            location_radius_m: t.location_radius_m, next_review_at: null, repeat_rule: null, sort: tables.projects.length, created_at: now(), updated_at: now() };
          reviewSchedule(np);
          tables.projects.push(np);
          tables.task_tags.filter((x) => x.task_id === t.id).forEach((x) => tables.project_tags.push({ project_id: pid, tag_id: x.tag_id, user_id: uid }));
          tables.tasks.filter((c) => c.parent_id === t.id).forEach((c) => { c.parent_id = null; c.project_id = pid; follow(c); });
          t.dropped_at = now(); t.completion_note = `Became the project “${t.title}”`;
          return { data: pid, error: null };
        }
        // Mirrors apply_project_plan() / undo_project_plan() (migration 20261007000001).
        if (name === 'apply_project_plan') {
          const p = tables.projects.find((x) => x.id === args.project);
          if (!p) return { data: null, error: { message: 'Project not found.' } };
          const pl = p.plan || {};
          if (pl.applied) return { data: null, error: { message: 'This plan was already created. Undo it first to create it again.' } };
          const ideas = pl.ideas || []; const ids = []; const refs = [];
          let n = Math.max(-1, ...tables.tasks.filter((t) => t.project_id === p.id && !t.parent_id).map((t) => t.sort || 0)) + 1;
          const add = (o) => { const t = { ...DEFAULTS.tasks(), id: id(), user_id: uid, in_inbox: false, created_at: now(), updated_at: now(), ...o }; tables.tasks.push(t); ids.push(t.id); return t; };
          const lead = (list, nx) => [...list.filter((i) => i.id === nx), ...list.filter((i) => i.id !== nx)];
          lead(ideas.filter((i) => !i.bucket || i.bucket === 'action'), (pl.next || {}).project).forEach((i) => add({ title: i.text, project_id: p.id, sort: n++ }));
          (pl.groups || []).forEach((g) => {
            const mine = ideas.filter((i) => i.bucket === `g:${g.id}`);
            if (!mine.length) return;
            const gt = add({ title: g.name, project_id: p.id, sort: n++, steps_in_order: !!g.in_order });
            lead(mine, (pl.next || {})[g.id]).forEach((i, k) => add({ title: i.text, project_id: p.id, parent_id: gt.id, sort: k }));
          });
          const some = ideas.filter((i) => i.bucket === 'someday');
          if (some.length) {
            let tag = tables.tags.find((g) => !g.parent_id && /^someday/i.test(g.name));
            if (!tag) { tag = { id: id(), user_id: uid, name: 'Someday', parent_id: null, status: 'on_hold', sort: 0 }; tables.tags.push(tag); } else tag.status = 'on_hold';
            some.forEach((i) => { const t = add({ title: i.text, project_id: p.id, sort: n++ }); tables.task_tags.push({ task_id: t.id, tag_id: tag.id, user_id: uid, created_at: now() }); });
          }
          ideas.filter((i) => i.bucket === 'reference').forEach((i) => { const r = { ...DEFAULTS.reference_items(), id: id(), user_id: uid, title: i.text, topic: p.name, project_id: p.id, created_at: now(), updated_at: now() }; tables.reference_items.push(r); refs.push(r.id); });
          p.plan = { ...pl, applied: { at: now(), task_ids: ids, reference_ids: refs } };
          return { data: { tasks: ids.length, references: refs.length, task_ids: ids, reference_ids: refs }, error: null };
        }
        if (name === 'undo_project_plan') {
          const p = tables.projects.find((x) => x.id === args.project);
          const a = p && p.plan && p.plan.applied;
          if (!a) return { data: null, error: { message: 'Nothing to undo.' } };
          let d = 0;
          tables.tasks.filter((t) => a.task_ids.includes(t.id) && !t.completed_at && !t.dropped_at).forEach((t) => { t.dropped_at = now(); d += 1; });
          tables.reference_items.filter((r) => a.reference_ids.includes(r.id)).forEach((r) => { r.archived_at = now(); });
          const { applied, ...rest } = p.plan; p.plan = rest;
          return { data: { tasks_dropped: d, references_archived: a.reference_ids.length }, error: null };
        }
        // Mirrors import_omnifocus() / undo_import() (migrations 20260929000001/2).
        if (name === 'import_omnifocus') {
          const P = args.payload || {};
          const snapshot = args.dry_run ? JSON.stringify(tables) : null;
          const imp = args.batch || id();
          if (args.batch && !tables.imports.some((i) => i.id === args.batch && !i.undone_at)) return { data: null, error: { message: 'Import not found (or it was undone).' } };
          if (!args.batch) tables.imports.push({ id: imp, user_id: uid, source: P.source || 'omnifocus', counts: {}, settle: {}, created_at: now(), undone_at: null });
          const c = { folders: 0, folders_merged: 0, tags: 0, tags_merged: 0, projects: 0, projects_skipped: 0, tasks: 0, tasks_skipped: 0 };
          const byRef = (list, r) => list.find((x) => x.external_ref && x.external_ref === r);
          (P.folders || []).forEach((f) => {
            if (byRef(tables.folders, f.ref)) return;
            const same = tables.folders.find((x) => !x.external_ref && !x.archived_at && x.name.toLowerCase() === f.name.toLowerCase());
            if (same) { same.external_ref = f.ref; c.folders_merged++; return; }
            tables.folders.push({ id: id(), user_id: uid, name: f.name, sort: 1000 + (f.sort || 0), archived_at: null, external_ref: f.ref, import_id: imp, created_at: f.created_at || now() });
            c.folders++;
          });
          [...(P.tags || [])].sort((a, b) => a.depth - b.depth).forEach((g) => {
            if (byRef(tables.tags, g.ref)) return;
            const parent = g.parent_ref ? (byRef(tables.tags, g.parent_ref) || {}).id || null : null;
            const same = tables.tags.find((x) => !x.external_ref && x.name.toLowerCase() === g.name.toLowerCase() && (x.parent_id || null) === parent);
            if (same) { same.external_ref = g.ref; c.tags_merged++; return; }
            tables.tags.push({ id: id(), user_id: uid, name: g.name, parent_id: parent, status: g.status || 'active', sort: 1000 + (g.sort || 0), place_id: null, location_trigger: null, location_radius_m: null, external_ref: g.ref, import_id: imp });
            c.tags++;
          });
          (P.projects || []).forEach((x) => {
            if (byRef(tables.projects, x.ref)) { c.projects_skipped++; return; }
            const np = { ...DEFAULTS.projects(), id: id(), user_id: uid, name: x.name, notes: x.notes || '', folder_id: x.folder_ref ? (byRef(tables.folders, x.folder_ref) || {}).id || null : null,
              status: x.status || 'active', kind: x.kind || 'parallel', complete_with_last: !!x.complete_with_last, flagged: !!x.flagged, defer_at: x.defer_at || null, planned_at: x.planned_at || null,
              due_at: x.due_at || null, estimate_minutes: x.estimate_minutes || null, repeat_rule: x.repeat_rule || null, review_every: x.review_every || 1, review_unit: x.review_unit || 'week',
              last_reviewed_at: x.last_reviewed_at || null, next_review_at: x.next_review_at || null, completed_at: x.completed_at || null, sort: 1000 + (x.sort || 0),
              external_ref: x.ref, import_id: imp, created_at: x.created_at || now(), updated_at: x.updated_at || x.created_at || now() };
            reviewSchedule(np);
            tables.projects.push(np);
            (x.tag_refs || []).forEach((r) => { const g = byRef(tables.tags, r); if (g) tables.project_tags.push({ project_id: np.id, tag_id: g.id, user_id: uid }); });
            c.projects++;
          });
          [...(P.tasks || [])].sort((a, b) => (a.depth || 1) - (b.depth || 1)).forEach((x) => {
            if (byRef(tables.tasks, x.ref)) { c.tasks_skipped++; return; }
            const parent = x.parent_ref ? byRef(tables.tasks, x.parent_ref) : null;
            const project = x.project_ref ? byRef(tables.projects, x.project_ref) : null;
            const nt = { ...DEFAULTS.tasks(), id: id(), user_id: uid, title: x.title, notes: x.notes || '', project_id: parent ? parent.project_id : project ? project.id : null, parent_id: parent ? parent.id : null,
              in_inbox: parent ? false : !!x.in_inbox, flagged: !!x.flagged, defer_at: x.defer_at || null, planned_at: x.planned_at || null, due_at: x.due_at || null,
              estimate_minutes: x.estimate_minutes || null, repeat_rule: x.repeat_rule || null, steps_in_order: !!x.steps_in_order, completed_at: x.completed_at || null,
              dropped_at: x.completed_at ? null : x.dropped_at || null, sort: x.sort || 0, source: 'omnifocus', external_ref: x.ref, import_id: imp,
              created_at: x.created_at || now(), updated_at: x.updated_at || x.created_at || now() };
            tables.tasks.push(nt);
            (x.tag_refs || []).forEach((r) => { const g = byRef(tables.tags, r); if (g) tables.task_tags.push({ task_id: nt.id, tag_id: g.id, user_id: uid }); });
            c.tasks++;
          });
          const mine = tables.tasks.filter((t) => t.import_id === imp && !t.completed_at && !t.dropped_at);
          Object.assign(c, { open_tasks: mine.length, inbox: mine.filter((t) => t.in_inbox).length,
            review_due: tables.projects.filter((p) => p.import_id === imp && ['active', 'on_hold'].includes(p.status) && p.next_review_at && p.next_review_at <= now()).length });
          if (args.dry_run) { tables = JSON.parse(snapshot); window.__mock.tables = tables; return { data: { ...c, dry_run: true }, error: null }; }
          const rec = tables.imports.find((i) => i.id === imp);
          Object.keys(c).forEach((k) => { rec.counts[k] = ['open_tasks', 'inbox', 'review_due'].includes(k) ? c[k] : (rec.counts[k] || 0) + c[k]; });
          return { data: { ...c, import_id: imp, dry_run: false }, error: null };
        }
        if (name === 'undo_import') {
          const rec = tables.imports.find((i) => i.id === args.batch && !i.undone_at);
          if (!rec) return { data: null, error: { message: 'Import not found or already undone.' } };
          let tasksDropped = 0; let projectsDropped = 0; let folders = 0;
          tables.tasks.filter((t) => t.import_id === rec.id).forEach((t) => { if (!t.completed_at && !t.dropped_at) { t.dropped_at = now(); tasksDropped++; } t.external_ref = null; });
          tables.projects.filter((p) => p.import_id === rec.id).forEach((p) => { if (['active', 'on_hold'].includes(p.status)) { p.status = 'dropped'; projectsDropped++; } p.external_ref = null; });
          tables.folders.filter((f) => f.import_id === rec.id && !f.archived_at && !tables.projects.some((p) => p.folder_id === f.id && ['active', 'on_hold'].includes(p.status)))
            .forEach((f) => { f.archived_at = now(); f.external_ref = null; folders++; });
          rec.undone_at = now();
          return { data: { tasks_dropped: tasksDropped, projects_dropped: projectsDropped, folders_archived: folders }, error: null };
        }
        // Mirrors reading_set() / slipbox_from_task() (migration 20261017000001).
        const guessType = (s) => (/\b(watch|video|youtube|film|movie|documentary)\b/i.test(s) ? 'video' : /\b(listen|podcast|episode|audiobook)\b/i.test(s) ? 'podcast' : /\b(book|novel)\b|archive\.org/i.test(s) ? 'book' : /https?:\/\//i.test(s) ? 'article' : /^\s*read\b/i.test(s) ? 'book' : 'other');
        const somedayOf = (create) => { let g = tables.tags.find((x) => !x.parent_id && /^someday/i.test(x.name)); if (!g && create) { g = { ...DEFAULTS.tags(), id: id(), user_id: uid, name: 'Someday', status: 'on_hold', sort: 0, created_at: now() }; tables.tags.push(g); } return g; };
        // The shelf: what was done lately in each project that is on it, in one read (mirror of shelf_activity:
        // the app holds only the last day of finished cards). last_done and last_added look back as far as there is.
        if (name === 'shelf_activity') {
          const on = new Set(tables.shelf_items.filter((x) => x.user_id === uid && !x.archived_at && x.project_id).map((x) => x.project_id));
          const by = new Map([...on].map((pid) => [pid, { project_id: pid, last_done: null, done_recent: 0, last_added: null, open: 0 }]));
          tables.tasks.filter((x) => x.user_id === uid && on.has(x.project_id) && !x.daily).forEach((x) => {
            const r = by.get(x.project_id);
            if (x.completed_at) { if (!r.last_done || x.completed_at > r.last_done) r.last_done = x.completed_at; if (x.completed_at >= args.recent) r.done_recent += 1; }
            else if (!x.dropped_at) r.open += 1;
            if (!x.dropped_at && (!r.last_added || x.created_at > r.last_added)) r.last_added = x.created_at;
          });
          return { data: [...by.values()], error: null };
        }
        // shelf_unmove: take the latest move of an item back (a slip), without a new line: the move's line is archived.
        if (name === 'shelf_unmove') {
          const l = tables.shelf_log.find((x) => x.id === args.p_log && x.user_id === uid && x.kind === 'moved' && !x.archived_at);
          const it = l && tables.shelf_items.find((x) => x.id === l.item_id);
          if (!it) return { data: null, error: { message: 'That move isn’t there to take back.' } };
          const later = tables.shelf_log.some((x) => x.item_id === it.id && x.kind === 'moved' && !x.archived_at && x.at > l.at);
          if (later || it.shape !== l.to_shape) return { data: null, error: { message: 'It has moved again since.' } };
          shelfQuiet = true; it.shape = l.from_shape; it.updated_at = now(); shelfQuiet = false;
          l.archived_at = now(); l.updated_at = now();
          return { data: JSON.parse(JSON.stringify(it)), error: null };
        }
        if (name === 'tree_activity') { // mirrors tree_activity (20261105000001)
          const by = new Map();
          tables.tasks.filter((x) => x.user_id === uid && x.project_id && ((x.completed_at && x.completed_at >= args.since) || (!x.completed_at && !x.dropped_at))).forEach((x) => { const r = by.get(x.project_id) || { project_id: x.project_id, done: 0, last: null, open: 0 }; if (x.completed_at) { r.done += 1; if (!r.last || x.completed_at > r.last) r.last = x.completed_at; } else r.open += 1; by.set(x.project_id, r); });
          return { data: [...by.values()], error: null };
        }
        if (name === 'tree_accept') {
          const l = tables.tree_links.find((x) => x.id === args.link && x.user_id === uid && !x.archived_at);
          if (!l) return { data: null, error: { message: 'Link not found.' } };
          let made = false;
          if (!l.requires_id) {
            const want = String(l.requires_title).trim().toLowerCase();
            let g = tables.goals.find((x) => x.user_id === uid && x.title.trim().toLowerCase() === want && x.status !== 'dropped');
            if (!g) { g = { ...DEFAULTS.goals(), id: id(), user_id: uid, title: String(l.requires_title).trim(), kind: 'milestone', created_at: now(), updated_at: now() }; tables.goals.push(g); made = true; }
            if (tables.tree_links.some((x) => !x.archived_at && x.id !== l.id && x.node_kind === l.node_kind && x.node_id === l.node_id && x.requires_id === g.id)) { l.archived_at = now(); return { data: { id: l.id, already: true, requires_id: g.id }, error: null }; }
            Object.assign(l, { requires_kind: 'goal', requires_id: g.id });
          }
          l.state = 'accepted'; l.updated_at = now();
          return { data: { id: l.id, requires_kind: l.requires_kind, requires_id: l.requires_id, milestone_made: made }, error: null };
        }
        // Mirrors matrix_park() / matrix_unpark() (migration 20261018000001).
        if (name === 'matrix_park') {
          const g = somedayOf(true); g.status = 'on_hold';
          const parked = (args.ids || []).filter((x) => { const t = tables.tasks.find((y) => y.id === x); return t && t.user_id === uid && !t.completed_at && !t.dropped_at && !tables.task_tags.some((l) => l.task_id === x && l.tag_id === g.id); });
          parked.forEach((x) => { tables.task_tags.push({ task_id: x, tag_id: g.id, user_id: uid, created_at: now() }); const t = tables.tasks.find((y) => y.id === x); if (t.in_inbox || t.tickler) Object.assign(t, { in_inbox: false, tickler: false }); });
          return { data: { parked, tag: g.id }, error: null };
        }
        if (name === 'matrix_unpark') {
          const g = somedayOf(false); const set = new Set(args.ids || []);
          const before = tables.task_tags.length;
          if (g) tables.task_tags = tables.task_tags.filter((l) => !(set.has(l.task_id) && l.tag_id === g.id));
          return { data: { unparked: before - tables.task_tags.length }, error: null };
        }
        if (name === 'reading_set') {
          const t = tables.tasks.find((x) => x.id === args.task);
          if (!t) return { data: null, error: { message: 'Action not found.' } };
          const url = t.reading_url || ((`${t.title} ${t.notes || ''}`).match(/https?:\/\/[^\s)>\]]+/) || [null])[0];
          const type = args.rtype || t.reading_type || guessType(t.title);
          if (args.state === 'up_next') { const g = somedayOf(true); if (!tables.task_tags.some((l) => l.task_id === t.id && l.tag_id === g.id)) tables.task_tags.push({ task_id: t.id, tag_id: g.id, user_id: uid }); Object.assign(t, { reading_state: 'up_next', reading_type: type, reading_url: url, flagged: false }); }
          else if (args.state === 'reading' || args.state === 'finished') {
            const g = somedayOf(false); if (g) tables.task_tags = tables.task_tags.filter((l) => !(l.task_id === t.id && l.tag_id === g.id));
            Object.assign(t, { reading_state: args.state, reading_type: type, reading_url: url }, args.state === 'reading' ? { completed_at: null, dropped_at: null } : { completed_at: t.completed_at || now(), reading_notes_done: false });
          } else t.reading_state = null;
          t.updated_at = now();
          return { data: { id: t.id, reading_state: t.reading_state, reading_type: t.reading_type }, error: null };
        }
        if (name === 'slipbox_from_task') {
          const t = tables.tasks.find((x) => x.id === args.task);
          if (!t) return { data: null, error: { message: 'Action not found.' } };
          const n = { ...DEFAULTS.slipbox_notes(), id: id(), user_id: uid, title: String(args.title || t.title).slice(0, 300), body: args.body ?? t.notes ?? '', source: args.source || '', from_task_id: t.id, created_at: now(), updated_at: now() };
          tables.slipbox_notes.push(n);
          t.dropped_at = t.dropped_at || now();
          return { data: n.id, error: null };
        }
        if (name === 'six_carry_timebox') {
          const {p_task: taskId, p_day: day, p_action: action, p_original: original, p_start: start, p_minutes: minutes} = args;
          const r = tables.daily_reviews.find(x => x.day === day && x.user_id === uid);
          const t = tables.tasks.find(x => x.id === taskId && x.user_id === uid);
          if (!r || !t) return {data: null, error: {message: 'Card or list missing'}};
          const boxes = r.carry_boxes ||= {};
          const box = boxes[taskId];
          const reply = status => ({data: JSON.parse(JSON.stringify({status, review:r, task:t})), error:null});
          if (!r.focus.includes(taskId) || !r.carried.includes(taskId) || t.completed_at || t.dropped_at) return reply('unchanged');
          if (action === 'carry') {
            if (box || !original || original !== t.scheduled_at || Date.parse(original) + minutes * 60000 > Date.now() ||
                new Date(original).toLocaleDateString('sv', {timeZone:args.p_zone}) >= day) return reply('unchanged');
          } else if (!box || box.status !== 'pending' || t.scheduled_at || t.planned_at !== box.plan) return reply('unchanged');
          let reason = args.p_reason;
          if (start) {
            const from = Date.parse(start), end = from + minutes * 60000;
            if (from < Date.now()) reason = 'passed';
            else if (tables.events.some(e => e.user_id === uid && !e.archived_at && !e.all_day && Date.parse(e.starts_at) < end && Date.parse(e.ends_at) > from)
              || tables.tasks.some(x => x.id !== taskId && x.user_id === uid && !x.completed_at && !x.dropped_at && x.scheduled_at &&
                Date.parse(x.scheduled_at) < end && Date.parse(x.scheduled_at) + (x.scheduled_minutes || 30) * 60000 > from)) reason = 'busy';
            if (reason && action === 'pick') return {data: {status:reason}, error:null};
          }
          const prior = box || {original, minutes, prior_minutes:t.scheduled_minutes, prior_plan:t.planned_at};
          if (action !== 'skip') {
            t.scheduled_at = reason ? null : start;
            t.scheduled_minutes = t.scheduled_at ? minutes : null;
            t.planned_at = t.scheduled_at || args.p_plan;
            t.updated_at = now();
          }
          const status = action === 'skip' ? 'skipped' : t.scheduled_at ? 'booked' : 'pending';
          boxes[taskId] = {...prior, status, reason, assigned:t.scheduled_at, plan:t.planned_at};
          r.updated_at = now();
          return reply(status);
        }
        if (name === 'six_move_timebox') {
          const src = tables.daily_reviews.find(r => r.user_id === uid && r.day === args.p_day);
          const card = tables.tasks.find(t => t.user_id === uid && t.id === args.p_task);
          const fail = message => ({ data: null, error: { message } });
          if (!card || !src?.focus.includes(card.id) || card.completed_at || card.dropped_at || card.scheduled_at !== args.p_original ||
              (card.scheduled_minutes || 30) !== args.p_minutes) return fail('The card changed. Check its time and try again.');
          const start = Date.parse(args.p_start), end = start + args.p_minutes * 60000;
          const day = new Date(start).toLocaleDateString('sv', { timeZone: args.p_zone });
          const backward = day < args.p_day;
          if (Math.abs(Date.parse(day) - Date.parse(args.p_day)) !== 86400000) return fail('Choose a time on the adjacent day.');
          if (backward && start < Date.now()) return fail('That start time has passed. Choose a later time today.');
          const busy = [
            ...tables.tasks.filter(t => t.user_id === uid && t.id !== card.id && t.scheduled_at && !t.completed_at && !t.dropped_at)
              .map(t => ({ start: t.scheduled_at, end: new Date(Date.parse(t.scheduled_at) + (t.scheduled_minutes || 30) * 60000).toISOString() })),
            ...tables.events.filter(e => e.user_id === uid && !e.all_day && !e.archived_at).map(e => ({ start: e.starts_at, end: e.ends_at }))
          ].find(b => Date.parse(b.start) < end && Date.parse(b.end) > start);
          if (busy) return { data: { busy }, error: null };
          let dst = tables.daily_reviews.find(r => r.user_id === uid && r.day === day);
          if (!dst) { dst = { ...DEFAULTS.daily_reviews(), id: id(), user_id: uid, day, created_at: now() }; tables.daily_reviews.push(dst); }
          if (!dst.focus.includes(card.id)) {
            if (dst.focus.length >= 6) return fail(backward ? 'Today already has six.' : 'Tomorrow already has six.');
            dst.focus.push(card.id);
          }
          src.focus = src.focus.filter(x => x !== card.id);
          src.carried = (src.carried || []).filter(x => x !== card.id);
          card.scheduled_at = card.planned_at = args.p_start;
          card.updated_at = src.updated_at = dst.updated_at = now();
          return { data: JSON.parse(JSON.stringify({ source: src, destination: dst, task: card })), error: null };
        }
        // Mirrors six_carry() / six_uncarry() (migration 20261112000001): yesterday's open leftovers to the top of a day, once.
        if (name === 'six_carry' || name === 'six_uncarry') {
          const day = args.p_day;
          let r = tables.daily_reviews.find((x) => x.day === day && x.user_id === uid);
          if (name === 'six_carry') {
            if (!r) { r = { ...DEFAULTS.daily_reviews(), id: id(), user_id: uid, day, created_at: now(), updated_at: now() }; tables.daily_reviews.push(r); }
            if (!r.carried_at) {
              const prev = tables.daily_reviews.filter((x) => x.user_id === uid && x.day < day).sort((a, b) => b.day.localeCompare(a.day))[0];
              const left = prev ? prev.focus.filter((tid) => { const t = tables.tasks.find((x) => x.id === tid && x.user_id === uid); return t && !t.completed_at && !t.dropped_at && !r.focus.includes(tid); }) : [];
              const fit = left.slice(0, Math.max(0, 6 - r.focus.length));
              r.focus = [...fit, ...r.focus]; r.carried = fit; r.carried_at = now(); r.updated_at = now();
            }
            return { data: JSON.parse(JSON.stringify(r)), error: null }; // a fresh object, as the server sends
          }
          if (!r) return { data: null, error: { message: 'No list for that day.' } };
          for (const [tid, box] of Object.entries(r.carry_boxes || {})) {
            const card = tables.tasks.find(t => t.id === tid && t.user_id === uid);
            if (card && r.carried.includes(tid) && r.focus.includes(tid) && !card.completed_at && !card.dropped_at &&
                card.planned_at === box.plan && card.scheduled_at === box.assigned && (!box.assigned || box.minutes === card.scheduled_minutes)) {
              Object.assign(card, { scheduled_at: box.original, scheduled_minutes: box.prior_minutes, planned_at: box.prior_plan, updated_at: now() });
            }
          }
          r.carry_boxes = {};
          r.focus = r.focus.filter((tid) => !(r.carried || []).includes(tid)); r.carried = []; r.updated_at = now();
          return { data: JSON.parse(JSON.stringify(r)), error: null };
        }
        // Mirrors review_apply() (migration 20261016000001): apply the suggestion's fields, then decide.
        if (name === 'review_apply') {
          const it = tables.review_items.find((x) => x.id === args.item);
          if (!it) return { data: null, error: { message: 'Card not found.' } };
          if (it.status !== 'pending') return { data: null, error: { message: 'That card was already decided (undo it first).' } };
          const s = it.suggestion;
          if (!s || !s.decision) return { data: null, error: { message: 'No suggestion to submit on this card.' } };
          let snap = null; let stepsSnap = null; let ckSnap = null; let dySnap = null; let trSnap = null;
          if (it.kind === 'group') { if (s.proposal) it.grp = { ...it.grp, proposal: s.proposal }; }
          else {
            const t = tables.tasks.find((x) => x.id === it.task_id);
            snap = { t: 'fields', id: t.id, title: t.title, notes: t.notes ?? '', gain: t.gain, gain_by: t.gain_by, project_id: t.project_id, in_inbox: t.in_inbox, folder_path: t.folder_path ?? null, planned_at: t.planned_at, due_at: t.due_at, defer_at: t.defer_at, flagged: t.flagged, tags: tables.task_tags.filter((l) => l.task_id === t.id).map((l) => l.tag_id) };
            if (s.title) t.title = s.title;
            if (String(s.task_notes || '').trim()) t.notes = String(s.task_notes).slice(0, 6000); // mirrors 20261031000001
            if ('gain' in s) { t.gain = s.gain || ''; t.gain_by = s.gain_suggested ? 'agent' : null; }
            if ('project_id' in s) { t.project_id = s.project_id; if (s.project_id) t.in_inbox = false; }
            if ('folder' in s) t.folder_path = String(s.folder || '').trim() || null; if ('planned' in s) t.planned_at = s.planned; if ('due' in s) t.due_at = s.due; if ('defer' in s) t.defer_at = s.defer; if ('flagged' in s) t.flagged = !!s.flagged;
            (s.add_tag_ids || []).forEach((g) => { if (!tables.task_tags.some((l) => l.task_id === t.id && l.tag_id === g)) tables.task_tags.push({ task_id: t.id, tag_id: g, user_id: uid }); });
            (s.add_tag_names || []).forEach((nm) => { let g = tables.tags.find((x) => x.name.toLowerCase() === nm.toLowerCase()); if (!g) { g = { ...DEFAULTS.tags(), id: id(), user_id: uid, name: nm, sort: 0, created_at: now() }; tables.tags.push(g); } if (!tables.task_tags.some((l) => l.task_id === t.id && l.tag_id === g.id)) tables.task_tags.push({ task_id: t.id, tag_id: g.id, user_id: uid }); });
            tables.task_tags = tables.task_tags.filter((l) => !(l.task_id === t.id && (s.remove_tag_ids || []).includes(l.tag_id)));
            t.updated_at = now();
            if (s.daily && typeof s.daily === 'object' && s.decision === 'keep') { // mirrors 20261101000001
              dySnap = { t: 'daily', id: t.id, daily: t.daily || null, repeat_rule: t.repeat_rule || null };
              const b = { ...t }; t.daily = { tier: s.daily.tier, ...(s.daily.weekdays ? { weekdays: s.daily.weekdays } : {}), ...(s.daily.every ? { every: s.daily.every } : {}) }; taskRules(t, b); // every: 20261107000001
            }
            if (Array.isArray(s.steps) && s.steps.length && ['keep', 'someday'].includes(s.decision)) { // mirrors migration 20261020000001
              const addSteps = (parent, list) => { const base = Math.max(-1, ...tables.tasks.filter((c) => c.parent_id === parent.id).map((c) => c.sort || 0)) + 1; let i = 0; return list.flatMap((x) => { const o = x && typeof x === 'object' ? x : { title: x }; const title = String(o.title || '').trim(); if (!title) return []; const row = { ...DEFAULTS.tasks(), id: id(), user_id: uid, title, parent_id: parent.id, project_id: parent.project_id, in_inbox: false, sort: base + i++, steps_in_order: !!o.in_order, created_at: now(), updated_at: now() }; tables.tasks.push(row); return [row.id, ...(Array.isArray(o.steps) ? addSteps(row, o.steps) : [])]; }); }; // mirrors 20261028000001 (nested)
              const ids = addSteps(t, s.steps);
              stepsSnap = { t: 'steps', id: t.id, ids, steps_in_order: !!t.steps_in_order };
              if ('steps_in_order' in s) t.steps_in_order = !!s.steps_in_order;
            }
            if (s.tree && Array.isArray(s.tree.items) && ['keep', 'someday'].includes(s.decision)) { // mirrors review_tree_apply (20261105000001)
              const made = { t: 'tree', goals: [], tasks: [], links: [] }; const at = [];
              const undoMade = () => { tables.goals = tables.goals.filter((g) => !made.goals.includes(g.id)); tables.tasks = tables.tasks.filter((x) => !made.tasks.includes(x.id)); tables.tree_links = tables.tree_links.filter((l) => !made.links.includes(l.id)); };
              for (const x of s.tree.items) {
                if (x.exists) { const list = x.exists.kind === 'goal' ? tables.goals : x.exists.kind === 'project' ? tables.projects : tables.tasks; if (!list.some((r) => r.id === x.exists.id && r.user_id === uid)) { undoMade(); return { data: null, error: { message: `Something this suggestion builds on is gone: ${x.title}` } }; } at.push([x.exists.kind, x.exists.id]); }
                else if (x.kind === 'card') { const r = { ...DEFAULTS.tasks(), id: id(), user_id: uid, title: x.title, project_id: x.project_id || null, in_inbox: !x.project_id, source: 'review', sort: 0, created_at: now(), updated_at: now() }; tables.tasks.push(r); made.tasks.push(r.id); at.push(['task', r.id]); }
                else { const r = { ...DEFAULTS.goals(), id: id(), user_id: uid, title: x.title, kind: x.kind, created_at: now(), updated_at: now() }; tables.goals.push(r); made.goals.push(r.id); at.push(['goal', r.id]); }
              }
              for (const l of s.tree.links || []) {
                const [nk, ni] = at[l.node]; const [rk, ri] = at[l.requires];
                if (tables.tree_links.some((x) => !x.archived_at && x.state === 'accepted' && x.node_id === ni && x.requires_id === ri)) continue;
                const was = tables.tree_links.find((x) => !x.archived_at && x.state === 'proposed' && x.node_id === ni && x.requires_id === ri);
                if (was) { was.state = 'accepted'; made.links.push(was.id); continue; }
                const r = { ...DEFAULTS.tree_links(), id: id(), user_id: uid, node_kind: nk, node_id: ni, requires_kind: rk, requires_id: ri, proposed_by: 'agent', created_at: now(), updated_at: now() };
                const err = linkGuard(r, null);
                if (err) { undoMade(); return { data: null, error: { message: err } }; }
                tables.tree_links.push(r); made.links.push(r.id);
              }
              trSnap = made;
            }
            if (s.checklist && typeof s.checklist === 'object' && ['keep', 'someday'].includes(s.decision)) { // mirrors 20261030000001
              let made = null; let ckid = s.checklist.id || null;
              if (!ckid) { const c = { ...DEFAULTS.checklists(), id: id(), user_id: uid, name: s.checklist.name, items: s.checklist.items || [], reflect: !!s.checklist.reflect, complete_action: s.checklist.complete_action !== false, created_at: now(), updated_at: now() }; tables.checklists.push(c); made = ckid = c.id; }
              ckSnap = { t: 'checklist', id: t.id, prev: t.checklist_id || null, made };
              t.checklist_id = ckid;
            }
          }
          const res = await this.rpc('review_decide', { item: it.id, decision: s.decision, by: 'user', note: s.note });
          if (res.error) return res;
          if (snap) it.before = [...(it.before || []), ...(dySnap ? [dySnap] : []), snap, ...(stepsSnap ? [stepsSnap] : []), ...(ckSnap ? [ckSnap] : []), ...(trSnap ? [trSnap] : [])];
          it.suggestion = { ...s, applied_at: now() };
          return res;
        }
        // Mirrors review_decide() / review_undo() (migration 20261015000001).
        if (name === 'review_decide' || name === 'review_undo') {
          const it = tables.review_items.find((x) => x.id === args.item);
          if (!it) return { data: null, error: { message: 'Card not found.' } };
          const openT = (t) => t && !t.completed_at && !t.dropped_at;
          const next = (sid, after) => { const p = tables.review_items.filter((x) => x.session_id === sid && x.status === 'pending').sort((a, b) => a.sort - b.sort); return (p.find((x) => x.sort > after) || p[0] || {}).id || null; };
          const ses = tables.review_sessions.find((s) => s.id === it.session_id);
          const somedayTag = () => { let g = tables.tags.find((x) => !x.parent_id && /^someday/i.test(x.name)); if (!g) { g = { ...DEFAULTS.tags(), id: id(), user_id: uid, name: 'Someday', status: 'on_hold', sort: 0, created_at: now() }; tables.tags.push(g); } return g; };
          if (name === 'review_undo') {
            if (!['reviewed', 'skipped'].includes(it.status)) return { data: null, error: { message: 'Nothing to undo on that card.' } };
            (it.before || []).forEach((e) => {
              if (e.t === 'someday_tag') tables.task_tags = tables.task_tags.filter((x) => !(x.tag_id === e.tag && e.ids.includes(x.task_id)));
              if (e.t === 'task') Object.assign(tables.tasks.find((t) => t.id === e.id), { completed_at: e.completed_at, dropped_at: e.dropped_at });
              if (e.t === 'project') tables.projects.find((p) => p.id === e.id).status = e.status;
              if (e.t === 'reading') { Object.assign(tables.tasks.find((t) => t.id === e.id), { reading_state: e.reading_state, reading_type: e.reading_type }); if (e.someday_added) { const g = somedayOf(false); if (g) tables.task_tags = tables.task_tags.filter((l) => !(l.task_id === e.id && l.tag_id === g.id)); } }
              if (e.t === 'slipbox') { const n = tables.slipbox_notes.find((x) => x.id === e.note); if (n) n.archived_at = now(); tables.tasks.find((t) => t.id === e.id).dropped_at = e.dropped_at; }
              if (e.t === 'checklist') { const tk = tables.tasks.find((x) => x.id === e.id); if (tk) tk.checklist_id = e.prev || null; const mc = e.made && tables.checklists.find((c) => c.id === e.made); if (mc) mc.archived_at = now(); }
              if (e.t === 'steps') { tables.tasks.forEach((c) => { if (e.ids.includes(c.id) && !c.completed_at && !c.dropped_at) c.dropped_at = now(); }); const p0 = tables.tasks.find((t) => t.id === e.id); if (p0) p0.steps_in_order = !!e.steps_in_order; }
              if (e.t === 'tree') { tables.tree_links.forEach((l) => { if ((e.links || []).includes(l.id)) l.archived_at = now(); }); tables.goals.forEach((g) => { if ((e.goals || []).includes(g.id)) g.status = 'dropped'; }); tables.tasks.forEach((x) => { if ((e.tasks || []).includes(x.id) && !x.completed_at) x.dropped_at = now(); }); }
              if (e.t === 'daily') Object.assign(tables.tasks.find((t) => t.id === e.id), { daily: e.daily || null, repeat_rule: e.repeat_rule || null });
              if (e.t === 'fields') { Object.assign(tables.tasks.find((t) => t.id === e.id), { folder_path: e.folder_path ?? null, title: e.title, ...('notes' in e ? { notes: e.notes ?? '' } : {}), gain: e.gain, gain_by: e.gain_by, project_id: e.project_id, in_inbox: e.in_inbox, planned_at: e.planned_at, due_at: e.due_at, defer_at: e.defer_at, flagged: e.flagged });
                tables.task_tags = tables.task_tags.filter((l) => l.task_id !== e.id).concat(e.tags.map((g) => ({ task_id: e.id, tag_id: g, user_id: uid }))); }
              if (e.t === 'expanded') tables.review_items.filter((x) => x.session_id === it.session_id && x.sort > it.sort && x.sort < it.sort + 1 && x.kind === 'task' && x.status === 'pending').forEach((x) => { x.status = 'void'; });
            });
            Object.assign(it, { status: 'pending', decision: null, decided_by: null, before: [], reviewed_at: null, updated_at: now(), suggestion: it.suggestion ? (({ applied_at, ...rest }) => rest)(it.suggestion) : null });
            Object.assign(ses, { current_item: it.id, status: 'active', finished_at: null, updated_at: now() });
            return { data: { restored: 1, current: it.id }, error: null };
          }
          if (it.status !== 'pending') return { data: null, error: { message: 'That card was already decided (undo it first).' } };
          const d = args.decision;
          let ids = (it.kind === 'task' ? [it.task_id] : (it.grp.task_ids || [])).filter((x) => openT(tables.tasks.find((t) => t.id === x)));
          let op = { someday: 'someday', done: 'done', drop: 'drop' }[d] || (d === 'accept' ? ((it.grp.proposal || {}).op || 'someday') : null);
          if (op === 'keep_newest') { const keep = (it.grp.proposal.keep ?? 20); const touched = (t) => Math.max(Date.parse(t.updated_at || 0) || 0, Date.parse(t.created_at || 0) || 0); ids = ids.map((x) => tables.tasks.find((t) => t.id === x)).sort((a, b) => touched(b) - touched(a)).slice(keep).map((t) => t.id); op = 'someday'; }
          let before = [];
          if (op === 'someday') { const g = somedayTag(); const add = ids.filter((x) => !tables.task_tags.some((l) => l.task_id === x && l.tag_id === g.id)); add.forEach((x) => tables.task_tags.push({ task_id: x, tag_id: g.id, user_id: uid, created_at: now() })); before = [{ t: 'someday_tag', tag: g.id, ids: add }]; }
          if (op === 'done' || op === 'drop') { before = ids.map((x) => { const t = tables.tasks.find((y) => y.id === x); return { t: 'task', id: x, completed_at: t.completed_at, dropped_at: t.dropped_at }; }); ids.forEach((x) => { const t = tables.tasks.find((y) => y.id === x); if (op === 'done') t.completed_at = now(); else t.dropped_at = now(); }); }
          if (op === 'park') { const ps = tables.projects.filter((p) => p.status === 'active' && ids.some((x) => (tables.tasks.find((t) => t.id === x) || {}).project_id === p.id)); before = ps.map((p) => ({ t: 'project', id: p.id, status: p.status })); ps.forEach((p) => { p.status = 'on_hold'; }); }
          if (d === 'reading') { const t = tables.tasks.find((x) => x.id === ids[0]); const g0 = somedayOf(false); before = [{ t: 'reading', id: t.id, reading_state: t.reading_state, reading_type: t.reading_type, someday_added: !(g0 && tables.task_tags.some((l) => l.task_id === t.id && l.tag_id === g0.id)) }]; await this.rpc('reading_set', { task: t.id, state: 'up_next' }); }
          if (d === 'slipbox') { const t = tables.tasks.find((x) => x.id === ids[0]); const n = { ...DEFAULTS.slipbox_notes(), id: id(), user_id: uid, title: t.title.slice(0, 300), body: t.notes || '', from_task_id: t.id, created_at: now(), updated_at: now() }; tables.slipbox_notes.push(n); before = [{ t: 'slipbox', note: n.id, id: t.id, dropped_at: t.dropped_at }]; t.dropped_at = now(); }
          if (d === 'one_by_one') { ids.forEach((x, i) => tables.review_items.push({ ...DEFAULTS.review_items(), id: id(), session_id: it.session_id, user_id: uid, sort: it.sort + (i + 1) / (ids.length + 1), kind: 'task', task_id: x, created_at: now(), updated_at: now() })); before = [{ t: 'expanded' }]; }
          Object.assign(it, { status: d === 'skip' ? 'skipped' : 'reviewed', decision: d, decided_by: args.by === 'agent' ? 'agent' : 'user', note: args.note ?? it.note, before, reviewed_at: now(), updated_at: now() });
          const nx = next(it.session_id, it.sort);
          Object.assign(ses, { current_item: nx, status: nx ? 'active' : 'done', finished_at: nx ? null : now(), updated_at: now(), ...(args.by === 'agent' ? { agent_seen_at: now(), agent_status: '' } : {}) });
          return { data: { changed: ids.length, next: nx }, error: null };
        }
        // Mirrors settle_apply() / settle_undo() (migration 20261012000001).
        if (name === 'settle_apply') {
          const { batch, op, args: a = {} } = args;
          if (!tables.imports.some((i) => i.id === batch && !i.undone_at)) return { data: null, error: { message: 'Import not found.' } };
          const openT = (t) => !t.completed_at && !t.dropped_at;
          let ids = (a.ids || []).filter((x) => tables.tasks.some((t) => t.id === x && t.import_id === batch && openT(t)));
          let before = []; let n = 0;
          if (op === 'someday') {
            let tag = tables.tags.find((g) => !g.parent_id && /^someday/i.test(g.name));
            if (!tag) { tag = { ...DEFAULTS.tags(), id: id(), user_id: uid, name: 'Someday', status: 'on_hold', sort: 0, created_at: now() }; tables.tags.push(tag); } else tag.status = 'on_hold';
            const parked = (x) => tables.task_tags.some((y) => y.task_id === x && y.tag_id === tag.id);
            const groups = tables.tasks.filter((g) => g.import_id === batch && openT(g) && !ids.includes(g.id)
              && tables.tasks.some((c) => c.parent_id === g.id && openT(c)) && tables.tasks.filter((c) => c.parent_id === g.id && openT(c)).every((c) => ids.includes(c.id) || parked(c.id)));
            ids = ids.concat(groups.map((g) => g.id));
            const add = ids.filter((x) => !parked(x));
            add.forEach((x) => tables.task_tags.push({ task_id: x, tag_id: tag.id, user_id: uid, created_at: now() }));
            n = add.length; before = [{ t: 'someday_tag', tag: tag.id, ids: add }];
          } else if (['complete', 'drop', 'unflag', 'clear_due', 'plan'].includes(op)) {
            const desc = (list) => { const out = []; const walk = (pid) => tables.tasks.filter((c) => c.parent_id === pid).forEach((c) => { out.push(c.id); walk(c.id); }); list.forEach(walk); return out; };
            const touched = [...new Set([...ids, ...(['complete', 'drop'].includes(op) ? desc(ids) : [])])];
            before = touched.map((x) => { const t = tables.tasks.find((y) => y.id === x); return { t: 'task', id: x, completed_at: t.completed_at, dropped_at: t.dropped_at, flagged: t.flagged, due_at: t.due_at, planned_at: t.planned_at, updated_at: t.updated_at }; });
            const at = now();
            ids.forEach((x) => { const t = tables.tasks.find((y) => y.id === x);
              if (op === 'complete') t.completed_at = at; if (op === 'drop') t.dropped_at = at; if (op === 'unflag') t.flagged = false;
              if (op === 'clear_due' || op === 'plan') t.due_at = null; if (op === 'plan') t.planned_at = a.at; t.updated_at = at; });
            if (['complete', 'drop'].includes(op)) desc(ids).forEach((x) => { const t = tables.tasks.find((y) => y.id === x); if (openT(t)) { if (op === 'complete') t.completed_at = at; else t.dropped_at = at; } });
            n = ids.length;
          } else if (op === 'project_status') {
            if (!['active', 'on_hold', 'completed', 'dropped'].includes(a.status)) return { data: null, error: { message: 'Unknown status.' } };
            const ps = tables.projects.filter((p) => (a.ids || []).includes(p.id) && p.import_id === batch && p.status !== a.status);
            before = ps.map((p) => ({ t: 'project', id: p.id, status: p.status })); ps.forEach((p) => { p.status = a.status; }); n = ps.length;
          } else if (op === 'review_dates') {
            (a.items || []).forEach((it) => { const p = tables.projects.find((x) => x.id === it.id && x.import_id === batch); if (p) { before.push({ t: 'review', id: p.id, next_review_at: p.next_review_at }); p.next_review_at = it.at; n++; } });
          } else if (op === 'drop_tags') {
            const gs = tables.tags.filter((g) => (a.ids || []).includes(g.id) && g.import_id === batch && g.status !== 'dropped');
            before = gs.map((g) => ({ t: 'tag', id: g.id, status: g.status })); gs.forEach((g) => { g.status = 'dropped'; }); n = gs.length;
          } else return { data: null, error: { message: 'Unknown settle op.' } };
          const o = { id: id(), user_id: uid, import_id: batch, op, changed: n, before, undone_at: null, created_at: now() };
          tables.settle_ops.push(o);
          return { data: { op_id: o.id, changed: n }, error: null };
        }
        if (name === 'settle_undo') {
          const o = tables.settle_ops.find((x) => x.id === args.op_id);
          if (!o) return { data: null, error: { message: 'Nothing to undo.' } };
          if (o.undone_at) return { data: null, error: { message: 'Already undone.' } };
          let n = 0;
          o.before.forEach((e) => {
            if (e.t === 'someday_tag') { tables.task_tags = tables.task_tags.filter((x) => !(x.tag_id === e.tag && e.ids.includes(x.task_id))); n += e.ids.length; }
            if (e.t === 'task') { Object.assign(tables.tasks.find((t) => t.id === e.id), { completed_at: e.completed_at, dropped_at: e.dropped_at, flagged: e.flagged, due_at: e.due_at, planned_at: e.planned_at, updated_at: e.updated_at }); n++; }
            if (e.t === 'project') { tables.projects.find((p) => p.id === e.id).status = e.status; n++; }
            if (e.t === 'review') { tables.projects.find((p) => p.id === e.id).next_review_at = e.next_review_at; n++; }
            if (e.t === 'tag') { tables.tags.find((g) => g.id === e.id).status = e.status; n++; }
          });
          o.undone_at = now();
          window.__mock.tables = tables;
          return { data: { restored: n }, error: null };
        }
        // Mirrors create_from_template() (migration 20261001000001), in the device's zone.
        if (name === 'create_from_template') {
          const t = tables.project_templates.find((x) => x.id === args.template && !x.archived_at);
          if (!t) return { data: null, error: { message: 'Template not found.' } };
          const key = args.anchor || new Date().toISOString().slice(0, 10);
          const vars = { ...Object.fromEntries((t.body.blanks || []).map((b) => [b.name, b.default || ''])), ...Object.fromEntries(Object.entries(args.vars || {}).filter(([, v]) => v !== '')) };
          const d = new Date(`${key}T12:00:00Z`);
          const built = { Date: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }), Month: d.toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' }), Year: String(d.getUTCFullYear()) };
          const b = JSON.parse(JSON.stringify(t.body).replace(/«([^«»]{1,40})»/g, (m, n) => (vars[n] !== undefined ? JSON.stringify(String(vars[n])).slice(1, -1) : built[n] !== undefined ? built[n] : m)));
          const at = (o, hour) => { if (typeof o !== 'number') return null; const x = new Date(`${key}T00:00:00`); x.setDate(x.getDate() + o); x.setHours(hour, 0, 0, 0); return x.toISOString(); };
          const pid = id();
          const np = { ...DEFAULTS.projects(), id: pid, user_id: uid, name: (args.name || b.name || t.name), notes: b.notes || '', folder_id: args.folder || t.folder_id || null, kind: b.kind || 'parallel',
            complete_with_last: !!b.complete_with_last, flagged: !!b.flagged, review_every: b.review_every || 1, review_unit: b.review_unit || 'week',
            defer_at: at(b.project_defer, 0), planned_at: at(b.project_planned, 9), due_at: at(b.project_due, 17), template_id: t.id, sort: tables.projects.length, created_at: now(), updated_at: now() };
          reviewSchedule(np);
          tables.projects.push(np);
          (b.tag_ids || []).forEach((g) => { if (tables.tags.some((x) => x.id === g)) tables.project_tags.push({ project_id: pid, tag_id: g, user_id: uid }); });
          const add = (list, parent, depth) => (list || []).forEach((a, i) => {
            if (!String(a.title || '').trim()) return;
            const nt = { ...DEFAULTS.tasks(), id: id(), user_id: uid, title: a.title, notes: a.notes || '', project_id: pid, parent_id: parent, in_inbox: false, flagged: !!a.flagged,
              estimate_minutes: a.estimate_minutes || null, steps_in_order: !!a.steps_in_order, defer_at: at(a.defer, 0), planned_at: at(a.planned, 9), due_at: at(a.due, 17), sort: i, source: 'template', created_at: now(), updated_at: now() };
            tables.tasks.push(nt);
            (a.tag_ids || []).forEach((g) => { if (tables.tags.some((x) => x.id === g)) tables.task_tags.push({ task_id: nt.id, tag_id: g, user_id: uid }); });
            if (depth < 4) add(a.steps, nt.id, depth + 1);
          });
          add(b.actions, null, 1);
          t.last_run_at = now();
          return { data: pid, error: null };
        }
        return { data: null, error: { message: `function ${name} does not exist` } };
      },
      auth: {
        onAuthStateChange(cb) { setTimeout(() => cb('SIGNED_IN', { user }), 0); return { data: { subscription: { unsubscribe() {} } } }; },
        signOut() {}, signInWithPassword: async () => ({ error: null }), signUp: async () => ({ data: {}, error: null }),
        async getSession() { return { data: { session: { access_token: 'mock-jwt', user } } }; },
      },
    }),
  };
})();
