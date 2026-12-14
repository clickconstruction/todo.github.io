// GTD practices for agents: Clarify one Inbox item, People (Waiting For + Agendas), Delegate (drafts a
// message for the user to send; nothing is sent from here), the Tickler, and Reference. Same rules as
// the app (js/gtd.js). People and reference items are archived, never deleted.
import { STEP_GUIDANCE, SUGGESTION_DECISIONS as DECISIONS, hasRevision, pendingSuggestion, suggestionLine } from '../../js/inbox-suggestion.js';
const ENERGY = ['low', 'medium', 'high'];
const MINUTES = { type: 'integer', minimum: 1, maximum: 10080 };
const REVISION = {
  type: 'object', additionalProperties: false, minProperties: 1,
  description: 'Mode suggest only. Proposed edits for next_action or delegate, pending review in Process Inbox. Include only useful fields. Use next_action for a breakdown. ' + STEP_GUIDANCE,
  properties: {
    title: { type: 'string' }, gain: { type: 'string', maxLength: 500 }, notes: { type: 'string', description: 'Full proposed notes, preserving existing context' },
    estimate_minutes: MINUTES, due: { type: 'string', description: 'YYYY-MM-DD, hard deadlines only' },
    steps: { type: 'array', minItems: 1, maxItems: 40, items: {
      type: 'object', additionalProperties: false, required: ['title'], properties: {
        title: { type: 'string' }, estimate_minutes: MINUTES,
        after: { type: 'array', uniqueItems: true, items: { type: 'integer', minimum: 0 }, description: 'Zero-based indices of earlier new steps this step must wait for.' },
      },
    } },
  },
};
const ymd = (v, what) => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || !Number.isFinite(Date.parse(v)) || new Date(v).toISOString().slice(0, 10) !== v) throw new Error(`${what} must be YYYY-MM-DD`);
  return v;
};
// Validate again on Submit. A pending suggestion is data, never an arbitrary patch for the RPC.
export function revisionOf(input, decision) {
  if (!['next_action', 'delegate'].includes(decision)) throw new Error('revision requires next_action or delegate.');
  const check = (obj, props, label) => {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj) || !Object.keys(obj).length || Object.keys(obj).some((key) => !Object.hasOwn(props, key))) throw new Error(`${label} needs one or more of ${Object.keys(props).join(', ')}.`);
    for (const key of ['title', 'gain', 'notes']) {
      if (key in obj && (typeof obj[key] !== 'string' || !obj[key].trim())) throw new Error(`${label}.${key} needs text.`);
    }
    const n = obj.estimate_minutes;
    if (n !== undefined && (!Number.isInteger(n) || n < MINUTES.minimum || n > MINUTES.maximum)) throw new Error(`${label}.estimate_minutes must be 1 to ${MINUTES.maximum}.`);
  };
  check(input, REVISION.properties, 'revision');
  const r = { ...input };
  if (r.title) r.title = r.title.trim();
  if (r.gain && [...r.gain].length > 500) throw new Error('revision.gain is at most 500 characters.');
  if (r.due !== undefined) ymd(r.due, 'revision.due');
  if (r.steps !== undefined) {
    const spec = REVISION.properties.steps;
    if (!Array.isArray(r.steps) || !r.steps.length || r.steps.length > spec.maxItems) throw new Error('revision.steps must contain 1 to 40 steps.');
    const norm = (title) => title.normalize('NFKC').toLowerCase().replace(/[\p{P}\s]+/gu, ' ').trim();
    const used = new Set([norm(r.title || '')]);
    r.steps = r.steps.map((step, i) => {
      check(step, spec.items.properties, `steps[${i}]`);
      const title = step.title?.trim();
      if (!title || !norm(title) || used.has(norm(title))) throw new Error('Each step needs its own distinct title.');
      used.add(norm(title));
      const { after = [] } = step;
      if (!Array.isArray(after) || after.some((j) => !Number.isInteger(j) || j < 0 || j >= i) || new Set(after).size !== after.length) throw new Error(`steps[${i}].after must list distinct earlier step indices, starting at 0.`);
      return { ...step, title, after };
    });
  }
  return r;
}

export function gtdTools({ OPEN, zonedToIso, localDate, localTime, inList, mustUuid, contactsOf, withContacts, tool }) {
  const today = (api) => localDate(new Date().toISOString(), api.tz);
  const plusDays = (api, n) => localDate(new Date(Date.now() + n * 86400000).toISOString(), api.tz);
  // Inbox suggestions (js/inbox-suggestion.js): one from the arguments clarify_item takes, names resolved to ids.
  // Nothing is created: an unknown project, tag or person is an error, so the user never gets a surprise.
  const findTag = (look, ref) => { const n = String(ref).trim().toLowerCase(); const hit = look.tags.filter((g) => g.id === ref || look.tagLabel(g).toLowerCase() === n || g.name.toLowerCase() === n); return hit.find((g) => g.status !== 'dropped') || hit[0] || null; };
  async function toSuggestion(api, it, look) {
    if (!it.id) throw new Error('suggest: each item needs id');
    if (!DECISIONS.includes(it.decision)) throw new Error(`suggest: decision must be one of ${DECISIONS.join(', ')}`);
    const s = { id: it.id, decision: it.decision };
    if (it.note) s.note = String(it.note).trim().slice(0, 300);
    if (it.revision !== undefined) s.revision = revisionOf(it.revision, it.decision);
    switch (it.decision) {
      case 'delegate':
      case 'next_action': {
        if (it.decision === 'delegate') {
          if (!it.person) throw new Error('delegate needs person');
          const p = await api.resolvePerson(it.person);
          s.person_id = p.id; s.person_name = p.name;
          if (it.follow_up != null) s.follow_up = typeof it.follow_up === 'number' ? plusDays(api, it.follow_up) : ymd(it.follow_up, 'follow_up');
        } else {
          if (it.person || it.follow_up != null) throw new Error('Use delegate for person or follow_up.');
          if (!s.revision && !it.project && !(it.tags || []).length) throw new Error('A next action needs a project or at least one tag');
        }
        if (it.project) { s.project_id = await api.resolveLiveProject(it.project); s.project_name = (look.projects.find((p) => p.id === s.project_id) || {}).name; }
        if ((it.tags || []).length) {
          s.tag_ids = []; s.tag_labels = [];
          for (const ref of it.tags) { const g = findTag(look, ref); if (!g || g.status === 'dropped') throw new Error(`No tag named "${ref}". Use list_tags to choose an existing tag.`); if (!s.tag_ids.includes(g.id)) { s.tag_ids.push(g.id); s.tag_labels.push(look.tagLabel(g)); } }
        }
        if (it.planned) s.planned = ymd(it.planned, 'planned');
        if (typeof it.flagged === 'boolean') s.flagged = it.flagged;
        if (it.energy) { if (!ENERGY.includes(it.energy)) throw new Error(`energy must be one of ${ENERGY.join(', ')}`); s.energy = it.energy; }
        break;
      }
      case 'tickler': if (!it.date) throw new Error('tickler needs date (YYYY-MM-DD)'); s.date = ymd(it.date, 'date'); break;
      case 'project': if (it.name) s.name = String(it.name).trim(); if (it.first_action) s.first_action = String(it.first_action).trim(); break;
      case 'reference': if (it.topic) s.topic = String(it.topic).trim(); break;
      case 'someday': if (it.category) s.category = String(it.category).trim(); break;
      case 'slipbox': if (it.title) s.title = String(it.title).trim(); if (it.source) s.source = String(it.source).trim(); break;
      case 'reading': if (it.type) s.type = it.type; break;
      default: break;
    }
    return s;
  }
  const personOut = (p, extra = {}) => ({ id: p.id, name: p.name, email: p.email || undefined, phone: p.phone || undefined, notes: p.notes || undefined, tag_id: p.tag_id || null, archived: !!p.archived_at || undefined, ...extra });
  const refOut = (r, projects, reveal) => ({
    id: r.id, title: r.title, topic: r.topic || undefined, notes: r.body || undefined,
    project: r.project_id ? ((projects.find((p) => p.id === r.project_id) || {}).name || null) : undefined,
    has_hidden_value: r.secret_value ? true : undefined, hidden_value: reveal && r.secret_value ? r.secret_value : undefined,
    archived: !!r.archived_at || undefined, created_at: r.created_at,
  });
  // The request (or nudge) for the user to send from their own mail/messages app.
  const draft = (p, t, nudge = false) => {
    const first = String(p.name).split(/\s+/)[0];
    const body = nudge ? `Hi ${first}, just checking in on this: ${t.title}. Any update?` : `Hi ${first}, could you take care of this? ${t.title}${t.notes ? `\n\n${t.notes}` : ''}\n\nThanks!`;
    const subject = nudge ? `Following up: ${t.title}` : t.title;
    return {
      to: p.email || p.phone || null, subject, body,
      mailto: p.email ? `mailto:${encodeURIComponent(p.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}` : undefined,
      sms: p.phone ? `sms:${p.phone.replace(/[^\d+]/g, '')}?body=${encodeURIComponent(body)}` : undefined,
      note: 'Not sent. Give the user this draft (or the link) to send themselves.',
    };
  };
  const hourOf = (hhmm) => { if (hhmm === undefined || hhmm === null || hhmm === '') return 9; const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm)); if (!m || +m[1] > 23 || +m[2] > 59) throw new Error('follow_up_time must be HH:MM'); return +m[1] + +m[2] / 60; };
  const followIso = (api, v, hour = 9) => (v === null ? null : zonedToIso(typeof v === 'number' ? plusDays(api, v) : v, hour, api.tz));
  // Keep the edits, dependencies, placement and approval stamp in the same guarded transaction as the app.
  async function submitRevision(api, t, s, applyOnly) {
    if (Date.parse(t.updated_at) > Date.parse(s.at)) throw new Error('The card changed after this draft. Review it in Process Inbox before applying it.');
    const { due, ...patch } = s.revision === undefined ? {} : revisionOf(s.revision, s.decision);
    patch.resolve_suggestion = true;
    if (due) patch.due_at = zonedToIso(due, api.hours.due, api.tz);
    if (s.planned) patch.planned_at = zonedToIso(ymd(s.planned, 'planned'), api.hours.planned, api.tz);
    if (s.flagged !== undefined) patch.flagged = s.flagged;
    if (s.energy) patch.energy = s.energy;
    if (s.project_id) patch.project_id = s.project_id;
    if (s.tag_ids?.length) {
      const old = await api.q(`task_tags?${api.u}&task_id=eq.${t.id}&select=tag_id`);
      patch.expected_tag_ids = old.map((l) => l.tag_id);
      patch.tag_ids = [...new Set([...patch.expected_tag_ids, ...s.tag_ids])];
    }
    if (s.decision === 'delegate') {
      if (!s.person_id) throw new Error('Choose a person before delegating.');
      patch.card_intent = 'delegate';
      patch.waiting_on = s.person_id;
      if (s.follow_up) patch.follow_up_at = followIso(api, ymd(s.follow_up, 'follow_up'), api.hours.planned);
    } else if (patch.steps?.length) patch.card_intent = 'outcome';
    const saved = await api.q('rpc/revitalize_card', { method: 'POST', body: {
      owner: api.userId, p_id: t.id, p_updated_at: t.updated_at, p_patch: patch, p_file: !applyOnly,
    } });
    const { id, title, in_inbox } = saved.task;
    return { applied: s.decision, decision: s.decision, says: suggestionLine(s), item: { id, title, in_inbox },
      steps: saved.steps.map(({ id, title }) => ({ id, title })), undo_id: saved.undo_id };
  }
  // The contact log (task_contacts): how and when someone was told about a card. Only what the user says
  // happened is recorded; a time is an ISO instant or a day (noon that day), never one still to come.
  const VIA = ['email', 'text', 'in_person', 'phone', 'chat', 'task_list'];
  const VIA_PROP = { type: 'string', enum: VIA, description: 'How they were told: email, text, in_person, phone (a call), chat, or task_list (put on their own task list)' };
  const viaOf = (v) => { if (v === undefined || v === null || v === '') return null; if (!VIA.includes(v)) throw new Error(`via must be one of ${VIA.join(', ')}`); return v; };
  const toldAt = (api, v, what = 'asked_at') => {
    if (v === undefined || v === null || v === '') return new Date().toISOString();
    let iso; try { iso = zonedToIso(String(v), 12, api.tz); } catch { throw new Error(`${what} must be a time (ISO) or YYYY-MM-DD`); }
    if (new Date(iso).getTime() > Date.now() + 60000) throw new Error(`${what} is still to come; it says when they were told`);
    return iso;
  };
  const noteOf = (v) => String(v || '').trim().slice(0, 500);
  const logContact = async (api, t, p, { kind, via, at, note }) => {
    const [row] = await api.q('task_contacts', { method: 'POST', prefer: 'return=representation', body: { user_id: api.userId, task_id: t.id, person_id: p.id, kind, via, at, note: noteOf(note) } });
    return { id: row.id, kind, via, at: localTime(at, api.tz), person: p.name, note: noteOf(note) || undefined };
  };
  // Groups (what someone is to the user; one each) and projects (any number, with a role word). Groups are
  // archived, never deleted; the database files an archived group's people under "no group".
  const allGroups = (api) => api.q(`people_groups?${api.u}&order=sort.asc,name.asc&select=*`);
  const groupIdFor = async (api, ref) => {
    const all = await allGroups(api);
    const named = (x) => x.name.toLowerCase() === String(ref).trim().toLowerCase();
    const g = all.find((x) => x.id === ref) || all.find((x) => !x.archived_at && named(x)) || all.find(named);
    if (g) { if (g.archived_at) throw new Error(`Group "${g.name}" is archived; restore it with people_groups first`); return g.id; }
    const name = String(ref).trim().slice(0, 60);
    if (!name) return null;
    const sort = Math.max(-1, ...all.map((x) => x.sort || 0)) + 1;
    const [row] = await api.q('people_groups', { method: 'POST', prefer: 'return=representation', body: { user_id: api.userId, name, sort } });
    return row.id;
  };
  // A person's group and projects, for output.
  const ties = async (api) => {
    const [groups, links, { projects }] = await Promise.all([api.q(`people_groups?${api.u}&select=id,name,archived_at`), api.q(`project_people?${api.u}&select=*`), api.lookups()]);
    return (p) => { const g = p.group_id && groups.find((x) => x.id === p.group_id); return { group: g ? g.name : null, group_id: p.group_id || null, projects: links.filter((l) => l.person_id === p.id).map((l) => { const pr = projects.find((x) => x.id === l.project_id); return pr ? { id: pr.id, name: pr.name, role: l.role || undefined } : null; }).filter(Boolean) }; };
  };
  // Replaces the projects a person is on: each a project name or id, or { project, role }.
  const setPersonProjects = async (api, personId, list) => {
    const want = [];
    for (const e of list) { const ref = typeof e === 'string' ? e : e && e.project; if (!ref) continue; const id = await api.resolveProject(ref); if (!want.some((w) => w.project_id === id)) want.push({ project_id: id, role: String((e && e.role) || '').trim().slice(0, 40) }); }
    const have = await api.q(`project_people?${api.u}&person_id=eq.${personId}&select=*`);
    const gone = have.filter((l) => !want.some((w) => w.project_id === l.project_id)).map((l) => l.id);
    if (gone.length) await api.q(`project_people?${api.u}&id=in.(${gone.join(',')})`, { method: 'DELETE' });
    const add = want.filter((w) => !have.some((l) => l.project_id === w.project_id));
    if (add.length) await api.q('project_people', { method: 'POST', body: add.map((w) => ({ user_id: api.userId, person_id: personId, ...w })) });
    for (const w of want) { const l = have.find((x) => x.project_id === w.project_id); if (l && (l.role || '') !== w.role) await api.q(`project_people?${api.u}&id=eq.${l.id}`, { method: 'PATCH', body: { role: w.role } }); }
  };

  return [
    {
      name: 'clarify_item',
      description: 'Process Inbox decisions. Use mode "suggest" to draft one item or a batch for review. Choose next_action (project or tags), delegate (person, follow_up), done, project (name, first_action), someday (category), tickler (date), trash, reference (topic), slipbox (source) or reading (type). Next actions and delegations may include revision, project, tags, planned, energy and flagged. Use existing names or ids only. A draft can leave filing open. To submit a revision, show all proposed fields and steps and obtain explicit approval first. Decision "suggested" applies the pending suggestion and files it (a revision needs a project or tag to file). Pass apply_only to keep the revised card in the Inbox instead.',
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          decision: { type: 'string', enum: [...DECISIONS, 'suggested'], description: 'The clarify decision; "suggested" presses Submit on the item\'s pending suggestion (when the user says submit)' },
          mode: { type: 'string', enum: ['do', 'suggest', 'undo'], description: 'Use suggest for drafts. Default do applies a decision immediately. Use undo with undo_id only on request.' },
          revision: REVISION,
          undo_id: { type: 'string', description: 'mode undo only. The receipt from submitting a revision.' },
          apply_only: { type: 'boolean', description: 'With decision suggested for next_action or delegate, apply the approved changes and stay in Inbox.' },
          suggested_at: { type: 'string', description: 'When submitting, pass suggestion.at from the reviewed draft to reject a replacement.' },
          note: { type: 'string', description: 'suggest: one line saying why (shown with the suggestion in the app)' },
          items: { type: 'array', items: { type: 'object' }, description: 'suggest: several items at once, each {id, decision, ...the same fields, note}; one call for the whole Inbox. The top-level id and decision may then be left out.' },
          source: { type: 'string', description: 'slipbox: where the idea came from' },
          type: { type: 'string', enum: ['book', 'article', 'video', 'podcast', 'other'], description: 'reading: what kind' },
          project: { type: 'string', description: 'next_action or delegate draft: project name or id' },
          tags: { type: 'array', items: { type: 'string' }, description: 'next_action or delegate draft: contexts like "Phone"' },
          planned: { type: 'string', description: 'next_action or delegate draft: YYYY-MM-DD' },
          energy: { type: 'string', enum: ENERGY },
          flagged: { type: 'boolean' },
          person: { type: 'string', description: 'delegate: who (name or id; new names become people)' },
          follow_up: { type: ['string', 'integer'], description: 'delegate: YYYY-MM-DD or a number of days (default 7)' },
          name: { type: 'string', description: 'project: the outcome (defaults to the item title)' },
          first_action: { type: 'string', description: 'project: the very next action' },
          date: { type: 'string', description: 'tickler: YYYY-MM-DD (after today)' },
          topic: { type: 'string', description: 'reference: topic to file under' },
          category: { type: 'string', description: 'someday: optional category, e.g. Travel (becomes the tag Someday : Travel)' },
        },
        required: [],
      },
      async run(api, a) {
        if (a.mode === 'undo') {
          const out = await api.q('rpc/revitalize_undo', { method: 'POST', body: { p_undo_id: mustUuid(a.undo_id, 'undo_id'), owner: api.userId } });
          return { undone: a.undo_id, id: out.task?.id };
        }
        if (a.mode === 'suggest') { // Pending drafts only. No tasks, steps, projects, people or links created.
          if (a.items?.length && a.revision !== undefined) throw new Error('In a batch, include revision on each item that needs edits.');
          const items = Array.isArray(a.items) && a.items.length ? a.items : [a];
          const look = await api.lookups();
          const list = [];
          for (const it of items) list.push(await toSuggestion(api, it, look));
          const res = await api.q('rpc/inbox_suggest', { method: 'POST', body: { p_items: list, owner: api.userId } });
          const ok = new Set(res.suggested || []);
          return { suggested: ok.size, skipped: res.skipped || [], items: list.filter((s) => ok.has(s.id)).map((s) => ({ ...s, says: suggestionLine(s) })),
            next: 'Review in Process Inbox. Show all proposed changes, including steps, before submitting. Use decision "suggested" only on explicit approval.' };
        }
        if (a.mode !== undefined && a.mode !== 'do') throw new Error('mode must be suggest, do or undo.');
        if (a.revision !== undefined || a.items !== undefined) throw new Error('Use mode "suggest" to draft a revision or batch for approval.');
        if (a.apply_only && a.decision !== 'suggested') throw new Error('apply_only requires decision "suggested".');
        if (!a.id || !a.decision) throw new Error('id and decision are required');
        if (a.decision === 'suggested') { // press Submit for the user: the pending suggestion goes through the decision it names
          const t0 = await api.task(a.id);
          const s = pendingSuggestion(t0);
          if (!s) throw new Error('No pending suggestion on that item (list_inbox shows them).');
          if (!t0.in_inbox) throw new Error('That item has left the Inbox already.');
          if (a.suggested_at !== undefined && a.suggested_at !== s.at) throw new Error('That draft was replaced. Review the current suggestion first.');
          if (hasRevision(s) || a.apply_only) {
            if (!['next_action', 'delegate'].includes(s.decision)) throw new Error('Revisions and apply_only require next_action or delegate.');
            return submitRevision(api, t0, s, a.apply_only);
          }
          const look = await api.lookups();
          const labels = (s.tag_ids || []).map((id) => { const g = look.tags.find((x) => x.id === id); return g ? look.tagLabel(g) : null; }).filter(Boolean);
          const out = await tool('clarify_item').run(api, { id: t0.id, decision: s.decision, project: s.project_id || undefined, tags: labels.length ? labels : undefined, planned: s.planned, flagged: s.flagged, energy: s.energy,
            person: s.person_id, follow_up: s.follow_up, name: s.name, first_action: s.first_action, date: s.date, topic: s.topic, category: s.category, title: s.title, source: s.source, type: s.type });
          await api.q(`tasks?${api.u}&id=eq.${t0.id}`, { method: 'PATCH', body: { suggestion: { ...s, applied_at: new Date().toISOString() } } }); // after: a refused decision leaves it pending
          return { applied: s.decision, says: suggestionLine(s), ...out };
        }
        const t = await api.task(a.id);
        if (t.completed_at || t.dropped_at) throw new Error('That item is already closed');
        const now = new Date().toISOString();
        switch (a.decision) {
          case 'next_action': {
            if (!a.project && !(a.tags || []).length) throw new Error('A next action needs a project or at least one tag');
            return { decision: a.decision, item: await tool('update_task').run(api, { id: t.id, project: a.project, tags: a.tags, planned: a.planned, energy: a.energy, flagged: a.flagged, tickle: null }) };
          }
          case 'done':
            await api.q(`tasks?${api.u}&id=eq.${t.id}`, { method: 'PATCH', body: { completed_at: now } });
            return { decision: a.decision, item: (await api.shape([await api.task(t.id)]))[0] };
          case 'trash':
            await api.q(`tasks?${api.u}&id=eq.${t.id}`, { method: 'PATCH', body: { dropped_at: now } });
            return { decision: a.decision, item: (await api.shape([await api.task(t.id)]))[0], note: 'Dropped (never deleted); restore with update_task status open.' };
          case 'delegate':
            if (!a.person) throw new Error('delegate needs person');
            return { decision: a.decision, ...(await tool('delegate').run(api, { id: t.id, person: a.person, follow_up: a.follow_up, follow_up_time: a.follow_up_time, via: a.via, asked_at: a.asked_at })) };
          case 'tickler':
            if (!a.date) throw new Error('tickler needs date (YYYY-MM-DD)');
            return { decision: a.decision, ...(await tool('tickle').run(api, { id: t.id, date: a.date })) };
          case 'someday': {
            const tags = await api.q(`tags?${api.u}&parent_id=is.null&select=id,name,status`);
            let g = tags.find((x) => /^someday/i.test(x.name));
            if (!g) [g] = await api.q('tags', { method: 'POST', prefer: 'return=representation', body: { user_id: api.userId, name: 'Someday', status: 'on_hold' } });
            else if (g.status !== 'on_hold') await api.q(`tags?${api.u}&id=eq.${g.id}`, { method: 'PATCH', body: { status: 'on_hold' } });
            const label = a.category ? `${g.name} : ${String(a.category).trim()}` : g.name; // update_task creates the sub-tag
            return { decision: a.decision, item: await tool('update_task').run(api, { id: t.id, add_tags: [label], tickle: null }), note: `Parked under the on-hold tag “${g.name}”; set the tag active (or remove it) to bring it back.` };
          }
          case 'project': {
            if (a.name && a.name.trim() !== t.title) await api.q(`tasks?${api.u}&id=eq.${t.id}`, { method: 'PATCH', body: { title: a.name.trim() } });
            const out = await tool('convert_to_project').run(api, { id: t.id });
            if (a.first_action) out.first_action = await tool('capture').run(api, { title: a.first_action, project: out.id });
            return { decision: a.decision, ...out };
          }
          case 'reference': {
            const [ref] = await api.q('reference_items', { method: 'POST', prefer: 'return=representation', body: { user_id: api.userId, title: t.title, body: t.notes || '', topic: a.topic || '' } });
            await api.q(`attachments?${api.u}&task_id=eq.${t.id}&archived_at=is.null`, { method: 'PATCH', body: { task_id: null, reference_id: ref.id } });
            await api.q(`tasks?${api.u}&id=eq.${t.id}`, { method: 'PATCH', body: { dropped_at: now, completion_note: `Filed to Reference: ${a.topic || 'no topic'}`, reference_id: ref.id } });
            const { projects } = await api.lookups();
            return { decision: a.decision, reference: refOut(ref, projects, false) };
          }
          case 'slipbox': {
            const id = await api.q('rpc/slipbox_from_task', { method: 'POST', body: { task: t.id, title: a.title || null, body: null, source: a.source || '', owner: api.userId } });
            return { decision: a.decision, note_id: id, next: 'Saved as a fleeting slipbox note (slipbox tool); the item left the Inbox.' };
          }
          case 'reading': {
            const r = await api.q('rpc/reading_set', { method: 'POST', body: { task: t.id, state: 'up_next', rtype: a.type || null, owner: api.userId } });
            return { decision: a.decision, ...r };
          }
          default: throw new Error(`decision must be one of ${DECISIONS.join(', ')}`);
        }
      },
    },
    {
      name: 'delegate',
      description: 'Delegate an action: it waits on a person (not the user\'s next action) with a follow-up day and time, and stays in its project. Returns a drafted request (mailto/sms link) for the user to send themselves; nothing is sent. New names become people (add email/phone to include a link). When the user says how they told the person, pass via (and asked_at when it was earlier than now): that is recorded as the ask in the card\'s contact log, and the card\'s "asked" time is its earliest ask. Without via nothing is logged; call again with via once they have told them (the follow-up is kept).',
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string' }, person: { type: 'string', description: 'Name or id' },
          follow_up: { type: ['string', 'integer'], description: 'YYYY-MM-DD, or days from today (default: the user\'s Waiting For setting, a week unless changed)' },
          follow_up_time: { type: 'string', description: 'HH:MM in the user\'s time zone (default 09:00)' },
          via: VIA_PROP,
          asked_at: { type: 'string', description: 'When they were told (with via): an ISO time, or YYYY-MM-DD for some time that day. Default now; never a time still to come' },
          note: { type: 'string', description: 'A short note for the log line (with via)' },
          email: { type: 'string' }, phone: { type: 'string' },
        },
        required: ['id', 'person'],
      },
      async run(api, a) {
        const t = await api.task(a.id);
        const via = viaOf(a.via);
        if (!via && (a.asked_at || a.note)) throw new Error('asked_at and note go with via (how they were told)');
        const told = toldAt(api, a.asked_at);
        const hour = hourOf(a.follow_up_time);
        const p = await api.resolvePerson(a.person, { create: true, email: a.email, phone: a.phone });
        // Asked again of the same person: the first ask stays the card's "asked" time, and the follow-up stays
        // unless a new one is given.
        const same = t.waiting_on === p.id;
        const first = same && t.delegated_at && new Date(t.delegated_at) < new Date(told) ? t.delegated_at : told;
        const keep = same && t.follow_up_at && a.follow_up === undefined;
        const follow = keep
          ? (a.follow_up_time ? zonedToIso(localDate(t.follow_up_at, api.tz), hour, api.tz) : t.follow_up_at)
          : followIso(api, a.follow_up ?? ((api.settings || {}).waiting_followup_days || 7), hour);
        await api.q(`tasks?${api.u}&id=eq.${t.id}`, { method: 'PATCH', body: { waiting_on: p.id, delegated_at: first, follow_up_at: follow, in_inbox: false, tickler: false, ...(t.tickler ? { defer_at: null } : {}) } });
        const logged = via ? await logContact(api, t, p, { kind: 'ask', via, at: told, note: a.note }) : undefined;
        const row = await api.task(t.id);
        const [shaped] = await withContacts(api, [row], await api.shape([row]));
        return { item: shaped, person: personOut(p), message: draft(p, t), logged, ...(via ? {} : { not_logged: 'Nothing is in the contact log yet. Once the user has told them, call delegate again with via.' }) };
      },
    },
    {
      name: 'list_waiting',
      description: 'Waiting For: open items delegated to (or tagged for) someone, grouped by person, soonest follow-up first, with follow_up_due when it is today or past, the follow-up with its time (follow_up_at) and contacts: each time the person was told (ask or nudge), how and when, newest first. Offer to nudge (draft_nudge) or mark done.',
      inputSchema: { type: 'object', properties: { person: { type: 'string' }, due_only: { type: 'boolean', description: 'Only follow-ups due today or earlier' } } },
      async run(api, a) {
        const { people, isWaiting, personFor } = await api.waitingRule();
        const open = await api.q(`tasks?${api.u}&${OPEN}&agenda_for=is.null&select=*`);
        const only = a.person ? await api.resolvePerson(a.person) : null;
        const end = zonedToIso(today(api), 24, api.tz);
        const rows = open.filter((t) => isWaiting(t) && (!only || (personFor(t) || {}).id === only.id) && (!a.due_only || (t.follow_up_at && t.follow_up_at < end)))
          .sort((x, y) => String(x.follow_up_at || '9').localeCompare(String(y.follow_up_at || '9')));
        const shaped = await withContacts(api, rows, await api.shape(rows));
        const by = {};
        rows.forEach((t, i) => { const p = personFor(t); const k = p ? p.name : 'Someone'; (by[k] = by[k] || []).push({ ...shaped[i], follow_up_due: !!(t.follow_up_at && t.follow_up_at < end) || undefined }); });
        return { count: rows.length, follow_ups_due: rows.filter((t) => t.follow_up_at && t.follow_up_at < end).length, by_person: by, people: people.length };
      },
    },
    {
      name: 'draft_nudge',
      description: 'Draft a follow-up (nudge) for a waiting item: returns the message and a mailto/sms link for the user to send. Nothing is sent. Optionally snooze the follow-up by days. Once the user says the nudge has gone (or that they nudged another way), pass via (and at when it was earlier): that records the nudge in the card\'s contact log.',
      inputSchema: { type: 'object', properties: { id: { type: 'string' }, snooze_days: { type: 'integer', description: 'Move the follow-up this many days from today' },
        via: { ...VIA_PROP, description: `Record the nudge as made this way. ${VIA_PROP.description}` }, at: { type: 'string', description: 'When they were nudged (with via): an ISO time or YYYY-MM-DD. Default now' }, note: { type: 'string', description: 'A short note for the log line (with via)' } }, required: ['id'] },
      async run(api, a) {
        const t = await api.task(a.id);
        const { personFor } = await api.waitingRule();
        const p = personFor(t);
        if (!p) throw new Error('That item is not waiting on anyone');
        const via = viaOf(a.via);
        if (!via && (a.at || a.note)) throw new Error('at and note go with via (how they were nudged)');
        const at = toldAt(api, a.at, 'at');
        if (a.snooze_days) await api.q(`tasks?${api.u}&id=eq.${t.id}`, { method: 'PATCH', body: { follow_up_at: followIso(api, Number(a.snooze_days)) } });
        const logged = via ? await logContact(api, t, p, { kind: 'nudge', via, at, note: a.note }) : undefined;
        return { person: personOut(p), message: draft(p, t, true), follow_up: a.snooze_days ? plusDays(api, Number(a.snooze_days)) : localDate(t.follow_up_at, api.tz), logged };
      },
    },
    {
      name: 'contact_log',
      description: 'A card\'s contact log: each time the user told someone about it (kind ask = handing it over, nudge = a later check-in), with how (via) and when (at). list reads a card\'s log, newest first. log adds a line (the person defaults to whoever the card waits on). update corrects how, when or the note of one line; remove takes out one made by mistake (archived, never deleted) and restore puts it back. The card\'s "asked" time follows its earliest ask. Record only what the user says happened.',
      inputSchema: { type: 'object', properties: {
        action: { type: 'string', enum: ['list', 'log', 'update', 'remove', 'restore'] },
        id: { type: 'string', description: 'The card (list, log)' },
        contact: { type: 'string', description: 'A log line\'s id (update, remove, restore)' },
        kind: { type: 'string', enum: ['ask', 'nudge'], description: 'log: default nudge' },
        via: VIA_PROP, at: { type: 'string', description: 'When: an ISO time or YYYY-MM-DD. Default now (log); never a time still to come' },
        note: { type: 'string' }, person: { type: 'string', description: 'log: name or id, when not the person the card waits on' },
      }, required: ['action'] },
      async run(api, a) {
        const logOf = async (taskId) => (await contactsOf(api, [taskId])).get(taskId) || [];
        if (a.action === 'list' || a.action === 'log') {
          const t = await api.task(a.id);
          if (a.action === 'log') {
            const via = viaOf(a.via);
            if (!via) throw new Error('log needs via (how they were told)');
            const kind = a.kind || 'nudge';
            if (!['ask', 'nudge'].includes(kind)) throw new Error('kind must be ask or nudge');
            const p = a.person ? await api.resolvePerson(a.person) : (await api.waitingRule()).personFor(t);
            if (!p) throw new Error('That item is not waiting on anyone; say who with person');
            const logged = await logContact(api, t, p, { kind, via, at: toldAt(api, a.at, 'at'), note: a.note });
            return { id: t.id, title: t.title, logged, contacts: await logOf(t.id) };
          }
          return { id: t.id, title: t.title, contacts: await logOf(t.id) };
        }
        if (!['update', 'remove', 'restore'].includes(a.action)) throw new Error('action must be list, log, update, remove or restore');
        const [c] = await api.q(`task_contacts?${api.u}&id=eq.${mustUuid(a.contact, 'contact')}&select=*`);
        if (!c) throw new Error('No such line in the contact log');
        const patch = {};
        if (a.action === 'update') {
          if (a.via !== undefined) patch.via = viaOf(a.via) || c.via;
          if (a.at !== undefined) patch.at = toldAt(api, a.at, 'at');
          if (a.note !== undefined) patch.note = noteOf(a.note);
          if (!Object.keys(patch).length) throw new Error('update needs via, at or note');
        } else patch.archived_at = a.action === 'remove' ? new Date().toISOString() : null;
        await api.q(`task_contacts?${api.u}&id=eq.${c.id}`, { method: 'PATCH', body: patch });
        return { contact: c.id, action: a.action, contacts: await logOf(c.task_id) };
      },
    },
    {
      name: 'list_people',
      description: 'People the user delegates to or meets with, with how many items are waiting on them and on their agenda, their group (what they are to the user) and the projects they are on (with a role). arrange: group nests them by group (a last set with group null), project by the projects they are on (plus not_on_a_project).',
      inputSchema: { type: 'object', properties: { include_archived: { type: 'boolean' }, arrange: { type: 'string', enum: ['group', 'project'] } } },
      async run(api, a) {
        const people = await api.q(`people?${api.u}${a.include_archived ? '' : '&archived_at=is.null'}&order=name.asc&select=*`);
        const [{ isWaiting, personFor }, open, tie] = await Promise.all([api.waitingRule(), api.q(`tasks?${api.u}&${OPEN}&select=*`), ties(api)]);
        const out = people.map((p) => personOut(p, { ...tie(p), waiting: open.filter((t) => !t.agenda_for && isWaiting(t) && (personFor(t) || {}).id === p.id).length, agenda: open.filter((t) => t.agenda_for === p.id).length }));
        if (a.arrange === 'group') {
          const groups = (await allGroups(api)).filter((g) => !g.archived_at);
          return { groups: [...groups.map((g) => ({ group: g.name, id: g.id, people: out.filter((p) => p.group_id === g.id) })), { group: null, people: out.filter((p) => !p.group_id) }] };
        }
        if (a.arrange === 'project') {
          const { projects } = await api.lookups();
          const used = projects.filter((pr) => out.some((p) => p.projects.some((x) => x.id === pr.id))).sort((x, y) => x.name.localeCompare(y.name));
          return { projects: used.map((pr) => ({ project: pr.name, id: pr.id, people: out.filter((p) => p.projects.some((x) => x.id === pr.id)).map((p) => ({ ...p, role: (p.projects.find((x) => x.id === pr.id) || {}).role })) })), not_on_a_project: out.filter((p) => !p.projects.length) };
        }
        return { people: out };
      },
    },
    {
      name: 'save_person',
      description: 'Add or edit a person (name, email, phone, notes, tag, group, projects). A new person gets their own tag, "Waiting : Name" (made if needed), so items with it count as waiting on them; it follows a rename. tag links a different tag instead (made if it does not exist); null for none. group: what they are to the user (Crew, Suppliers, Family; a name or id, made if new; one group each; null for none). projects: replaces the projects they are on, each a project name or id or {project, role}. archived: true archives (never deleted).',
      inputSchema: { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' }, email: { type: ['string', 'null'] }, phone: { type: ['string', 'null'] }, notes: { type: 'string' }, tag: { type: ['string', 'null'] }, group: { type: ['string', 'null'] }, projects: { type: 'array', items: { anyOf: [{ type: 'string' }, { type: 'object', properties: { project: { type: 'string' }, role: { type: 'string' } }, required: ['project'] }] } }, archived: { type: 'boolean' } } },
      async run(api, a) {
        const body = {};
        if (a.name !== undefined) body.name = String(a.name).trim();
        ['email', 'phone', 'notes'].forEach((k) => { if (a[k] !== undefined) body[k] = a[k] === null ? null : String(a[k]).trim(); });
        if (a.archived !== undefined) body.archived_at = a.archived ? new Date().toISOString() : null;
        if (a.group !== undefined) body.group_id = a.group === null ? null : await groupIdFor(api, a.group);
        if (a.tag !== undefined) {
          if (a.tag === null) body.tag_id = null;
          else { const { tags, tagLabel } = await api.lookups(); const g = tags.find((x) => x.id === a.tag || tagLabel(x).toLowerCase() === String(a.tag).toLowerCase()); body.tag_id = g ? g.id : await api.ensureTag(String(a.tag)); }
        }
        if (a.id) {
          const p = await api.resolvePerson(a.id, { archived: true });
          if (body.name && a.tag === undefined) await api.renamePersonTag(p, body.name); // their own tag follows the name
          const [row] = Object.keys(body).length ? await api.q(`people?${api.u}&id=eq.${p.id}`, { method: 'PATCH', prefer: 'return=representation', body }) : [p];
          if (Array.isArray(a.projects)) await setPersonProjects(api, row.id, a.projects);
          return personOut(row, (await ties(api))(row));
        }
        if (!body.name) throw new Error('name is required');
        if (a.tag === undefined) body.tag_id = await api.waitingTagFor(body.name); // their own tag, made if needed
        const [row] = await api.q('people', { method: 'POST', prefer: 'return=representation', body: { user_id: api.userId, ...body } });
        if (Array.isArray(a.projects)) await setPersonProjects(api, row.id, a.projects);
        return personOut(row, (await ties(api))(row));
      },
    },
    {
      name: 'people_groups',
      description: 'People groups on Waiting For: what someone is to the user (Crew, Suppliers, Family); one group per person, set with save_person group. list (default) shows them in order with member counts; save makes one (name) or renames (id + name) and can place it (position, 1-based); archive keeps it but files its people under no group; restore brings it back (its people are not put back). Never deleted.',
      inputSchema: { type: 'object', properties: { action: { type: 'string', enum: ['list', 'save', 'archive', 'restore'] }, id: { type: 'string' }, name: { type: 'string' }, position: { type: 'integer' }, include_archived: { type: 'boolean' } } },
      async run(api, a = {}) {
        const out = (g, people) => ({ id: g.id, name: g.name, people: people ? people.filter((p) => p.group_id === g.id && !p.archived_at).length : undefined, archived: !!g.archived_at || undefined });
        const action = a.action || 'list';
        if (action === 'list') {
          const [all, people] = await Promise.all([allGroups(api), api.q(`people?${api.u}&select=id,group_id,archived_at`)]);
          return { groups: all.filter((g) => !g.archived_at).map((g, i) => ({ ...out(g, people), position: i + 1 })), archived: a.include_archived ? all.filter((g) => g.archived_at).map((g) => out(g)) : undefined };
        }
        const find = async (ref) => { const all = await allGroups(api); const g = all.find((x) => x.id === ref) || all.find((x) => x.name.toLowerCase() === String(ref || '').trim().toLowerCase()); if (!g) throw new Error(`No group "${ref}"`); return g; };
        if (action === 'archive' || action === 'restore') {
          const g = await find(a.id || a.name);
          const [row] = await api.q(`people_groups?${api.u}&id=eq.${g.id}`, { method: 'PATCH', prefer: 'return=representation', body: { archived_at: action === 'archive' ? new Date().toISOString() : null } });
          return { group: out(row), note: action === 'archive' ? 'Kept, not deleted; its people are now under no group.' : undefined };
        }
        const name = a.name !== undefined ? String(a.name).trim().slice(0, 60) : undefined;
        let g = a.id ? await find(a.id) : null;
        if (!g && name) g = (await allGroups(api)).find((x) => !x.archived_at && x.name.toLowerCase() === name.toLowerCase()) || null;
        if (!g) {
          if (!name) throw new Error('name is required');
          const all = await allGroups(api); const sort = Math.max(-1, ...all.map((x) => x.sort || 0)) + 1;
          [g] = await api.q('people_groups', { method: 'POST', prefer: 'return=representation', body: { user_id: api.userId, name, sort } });
        } else if (name && name !== g.name) [g] = await api.q(`people_groups?${api.u}&id=eq.${g.id}`, { method: 'PATCH', prefer: 'return=representation', body: { name } });
        if (a.position) {
          const live = (await allGroups(api)).filter((x) => !x.archived_at && x.id !== g.id);
          live.splice(Math.max(0, Math.min(live.length, a.position - 1)), 0, g);
          for (let i = 0; i < live.length; i++) if (live[i].sort !== i) await api.q(`people_groups?${api.u}&id=eq.${live[i].id}`, { method: 'PATCH', body: { sort: i } });
        }
        return { group: out(g) };
      },
    },
    {
      name: 'add_agenda_item',
      description: 'Add something to discuss with a person (their Agenda). It is not a next action; it shows on their page and under calendar events with their name.',
      inputSchema: { type: 'object', properties: { person: { type: 'string' }, title: { type: 'string' }, notes: { type: 'string' } }, required: ['person', 'title'] },
      async run(api, a) {
        const p = await api.resolvePerson(a.person, { create: true });
        const [row] = await api.q('tasks', { method: 'POST', prefer: 'return=representation', body: { user_id: api.userId, title: String(a.title).trim(), notes: a.notes || '', agenda_for: p.id, in_inbox: false, source: 'mcp' } });
        return { person: p.name, item: (await api.shape([row]))[0] };
      },
    },
    {
      name: 'list_agenda',
      description: 'What to discuss with a person (their Agenda), plus what the user is waiting on them for (each with its contacts: how and when they were asked and nudged). Use before a meeting or call.',
      inputSchema: { type: 'object', properties: { person: { type: 'string' } }, required: ['person'] },
      async run(api, a) {
        const p = await api.resolvePerson(a.person);
        const { isWaiting, personFor } = await api.waitingRule();
        const open = await api.q(`tasks?${api.u}&${OPEN}&select=*`);
        return {
          person: personOut(p),
          agenda: await api.shape(open.filter((t) => t.agenda_for === p.id)),
          waiting_on_them: await (async () => { const rows = open.filter((t) => !t.agenda_for && isWaiting(t) && (personFor(t) || {}).id === p.id); return withContacts(api, rows, await api.shape(rows)); })(),
        };
      },
    },
    {
      name: 'tickle',
      description: 'Tickler: put an item out of sight until a day; at 6am that day it is back in the Inbox to clarify. Pass id to tickle an existing item (it leaves its project), or title to add a new one ("remind me about X on …"). date null takes it out of the tickler now.',
      inputSchema: { type: 'object', properties: { id: { type: 'string' }, title: { type: 'string' }, notes: { type: 'string' }, date: { type: ['string', 'null'], description: 'YYYY-MM-DD after today, or null' }, reference: { type: 'string', description: 'Reference item id to link ("look at this then")' } } },
      async run(api, a) {
        if (a.date !== null && (!a.date || !/^\d{4}-\d{2}-\d{2}$/.test(a.date))) throw new Error('date must be YYYY-MM-DD');
        if (a.date && a.date <= today(api)) throw new Error('Pick a day after today');
        const at = a.date ? zonedToIso(a.date, 6, api.tz) : null;
        let id = a.id;
        if (!id) {
          if (!a.title) throw new Error('Pass id or title');
          if (!a.date) throw new Error('date is required for a new item');
          const [row] = await api.q('tasks', { method: 'POST', prefer: 'return=representation', body: { user_id: api.userId, title: String(a.title).trim(), notes: a.notes || '', tickler: true, in_inbox: true, defer_at: at, reference_id: a.reference || null, source: 'mcp' } });
          id = row.id;
        } else {
          await api.task(id);
          await api.q(`tasks?${api.u}&id=eq.${id}`, { method: 'PATCH', body: a.date ? { tickler: true, in_inbox: true, defer_at: at, project_id: null, parent_id: null } : { defer_at: null } });
        }
        return { item: (await api.shape([await api.task(id)]))[0], back_on: a.date || 'now (in the Inbox)' };
      },
    },
    {
      name: 'list_tickler',
      description: 'Items waiting in the tickler, by the day they come back to the Inbox.',
      inputSchema: { type: 'object', properties: {} },
      async run(api) {
        const rows = await api.q(`tasks?${api.u}&${OPEN}&tickler=is.true&defer_at=gt.${new Date().toISOString()}&order=defer_at.asc&select=*`);
        const shaped = await withContacts(api, rows, await api.shape(rows));
        const by = {};
        shaped.forEach((t) => { (by[t.defer] = by[t.defer] || []).push(t); });
        return { count: rows.length, by_day: by };
      },
    },
    {
      name: 'search_reference',
      description: 'Search the user\'s Reference (non-actionable information: codes, warranties, permits, notes) by words, topic or project. Hidden values (codes) are only included with reveal: true; use it when the user asks for the value.',
      inputSchema: { type: 'object', properties: { query: { type: 'string' }, topic: { type: 'string' }, project: { type: 'string' }, reveal: { type: 'boolean' }, include_archived: { type: 'boolean' }, limit: { type: 'integer', default: 50 } } },
      async run(api, a) {
        const f = [api.u, 'select=*', 'order=topic.asc,title.asc', `limit=${Math.min(+a.limit || 50, 200)}`];
        if (!a.include_archived) f.push('archived_at=is.null');
        if (a.topic) f.push(`topic=ilike.${encodeURIComponent(a.topic)}`);
        if (a.project) f.push(`project_id=eq.${await api.resolveProject(a.project)}`);
        String(a.query || '').toLowerCase().replace(/[%,()*\\]/g, ' ').split(/\s+/).filter(Boolean).forEach((w) => {
          const e = encodeURIComponent(w);
          f.push(`or=(title.ilike.*${e}*,body.ilike.*${e}*,topic.ilike.*${e}*)`);
        });
        const [rows, { projects }] = await Promise.all([api.q(`reference_items?${f.join('&')}`), api.lookups()]);
        const files = rows.length ? await api.q(`attachments?${api.u}&reference_id=${inList(rows.map((r) => r.id))}&archived_at=is.null&select=id,reference_id,name,size,mime`) : [];
        return { count: rows.length, items: rows.map((r) => ({ ...refOut(r, projects, !!a.reveal), attachments: files.some((x) => x.reference_id === r.id) ? files.filter((x) => x.reference_id === r.id).map(({ reference_id, ...x }) => x) : undefined })) };
      },
    },
    {
      name: 'save_reference',
      description: 'Add or edit a Reference item (title, notes, topic, project it supports, hidden_value for a code). archived: true archives it (never deleted).',
      inputSchema: { type: 'object', properties: { id: { type: 'string' }, title: { type: 'string' }, notes: { type: 'string' }, topic: { type: 'string' }, project: { type: ['string', 'null'] }, hidden_value: { type: ['string', 'null'] }, archived: { type: 'boolean' } } },
      async run(api, a) {
        const body = {};
        if (a.title !== undefined) body.title = String(a.title).trim();
        if (a.notes !== undefined) body.body = String(a.notes);
        if (a.topic !== undefined) body.topic = String(a.topic).trim();
        if (a.project !== undefined) body.project_id = a.project === null ? null : await api.resolveProject(a.project);
        if (a.hidden_value !== undefined) body.secret_value = a.hidden_value === null || a.hidden_value === '' ? null : String(a.hidden_value);
        if (a.archived !== undefined) body.archived_at = a.archived ? new Date().toISOString() : null;
        const { projects } = await api.lookups();
        if (a.id) {
          const [row] = await api.q(`reference_items?${api.u}&id=eq.${a.id}`, { method: 'PATCH', prefer: 'return=representation', body });
          if (!row) throw new Error('Reference item not found');
          return refOut(row, projects, false);
        }
        if (!body.title) throw new Error('title is required');
        const [row] = await api.q('reference_items', { method: 'POST', prefer: 'return=representation', body: { user_id: api.userId, ...body } });
        return refOut(row, projects, false);
      },
    },
  ];
}
