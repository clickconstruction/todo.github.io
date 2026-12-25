// Last added: what came in, newest first, by day. Actions and projects made in the last 7, 30 or 90 days, or
// everything still open however long ago it came in (#added, #added/30, #added/90, #added/all). After the range
// come a way in and a place, in either order, each keeping only that: #added/7/email, #added/all/inbox,
// #added/30/email/filed. A row says when it was added, how it came in (the app says nothing; email, the
// Shortcut, the share sheet, Claude, a template and an import say so) and where it is now: an Inbox chip while
// it waits to be clarified, else the project, tags, who it waits on, the tickler; done and dropped rows are
// struck through. The count line says where everything went ("2 still in the Inbox · 4 filed · 2 done"), and
// each part is a press that keeps only those. What was made together rides on one line: steps on their card
// (whose row counts them), actions on the project they were made with ("with 6 actions"). The next occurrences
// a repeat makes on its own stay out unless asked for (the Repeats chip). Open cards are local; closed ones
// older than the session come from the server once per range (app.addedCache, which findTask in js/main.js
// reads so their rows open; their check is only a mark). All reads nothing from the server: it is the open
// cards, which are all here.
import { db, app, sb, run, esc, isOpen } from '../state.js';
import { startOfToday, addDays, fmtStamp } from '../dates.js';
import { taskRow } from '../rows.js';
import { nextAction } from '../availability.js';
import { isTickled } from '../gtd.js';

export const RANGES = [[7, '7 days'], [30, '30 days'], [90, '90 days'], ['all', 'All']];
// How a card came in (tasks.source; an import sets import_id): key, the tally's label, the row's words, the
// chip's title, and the words of the count line.
export const SOURCES = [
  ['app', 'App', '', 'Added in the app', 'in the app'],
  ['email', 'Email', '✉️ via email', 'Sent or BCC’d to inbox@todotooling.com', 'by email'],
  ['capture', 'Shortcut', '📱 via Shortcut', 'The iPhone Shortcut: Siri, the lock screen, the Action button', 'with the Shortcut'],
  ['share', 'Share sheet', '📱 via share sheet', 'Shared to the app from another app', 'from the share sheet'],
  ['mcp', 'Claude', '🤖 via Claude', 'Added by Claude', 'by Claude'],
  ['template', 'Template', '📋 via template', 'Made from a template', 'from a template'],
  ['import', 'Imported', '📦 imported', 'Brought in by an import', 'by an import'],
  ['repeat', 'Repeats', '🔁 repeat', 'Next occurrences the app made on its own when one was finished', 'as repeats'],
];
// Where a card is now: key, the count line's part, the part's title, and the empty page's words.
export const WHERE = [
  ['inbox', (n) => `${n} still in the Inbox`, 'Only what still waits in the Inbox', 'is still in the Inbox'],
  ['filed', (n) => `${n} filed`, 'Only what left the Inbox and is still open: in a project, tagged, waiting on someone, in the tickler', 'is filed'],
  ['done', (n) => `${n} done`, 'Only what is done', 'is done'],
  ['dropped', (n) => `${n} dropped`, 'Only what was dropped', 'was dropped'],
];
const MAX_ROWS = 400;
const WITH_PROJECT_MS = 5 * 60000; // an action made within five minutes of its project was made with it
const src = (k) => SOURCES.find(([x]) => x === k);
const place = (k) => WHERE.find(([x]) => x === k);
export const sourceOf = (t) => (t.import_id ? 'import' : src(t.source) ? t.source : 'app');
// The Inbox is what the Inbox page lists: a tickled card is put away until its day, so it counts as filed.
export const whereOf = (t) => (t.dropped_at ? 'dropped' : t.completed_at ? 'done' : t.in_inbox && !isTickled(t) ? 'inbox' : 'filed');
const ic = (e) => `<i class="mi" aria-hidden="true">${e}</i> `;
const time = (iso) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const plural = (n, w) => `${n.toLocaleString()} ${w}${n === 1 ? '' : 's'}`;
export const sinceFor = (days) => addDays(startOfToday(), -(days - 1)); // 7 days: today and the six before
const link = (range, way, where) => `#added/${[range, way, where].filter(Boolean).join('/')}`;

// The sidebar's count: cards added today (not the ones a repeat made).
export function addedTodayCount() {
  const d0 = startOfToday();
  return db.tasks.filter((t) => sourceOf(t) !== 'repeat' && new Date(t.created_at) >= d0).length;
}

// Closed cards older than the session aren't local: one read per range, then a redraw with them in.
function loadClosed(key, since) {
  app.addedCache = { key, rows: null };
  run(sb.from('tasks').select('*').gte('created_at', since.toISOString()).or('completed_at.not.is.null,dropped_at.not.is.null').order('created_at', { ascending: false }).limit(1000))
    .then((rows) => { if (app.addedCache && app.addedCache.key === key) { app.addedCache.rows = rows; app.render(); } }, () => {});
}

// "Show more" under a long list: another screenful of the same page (js/main.js presses it, then draws).
export function showMoreAdded() { if (app.addedMore) app.addedMore.n += MAX_ROWS; }

export function viewAdded(rangeArg = '7', ...parts) {
  const all = rangeArg === 'all';
  const days = !all && RANGES.some(([d]) => String(d) === String(rangeArg)) ? Number(rangeArg) : 7;
  const range = all ? 'all' : String(days);
  const only = parts.find((p) => src(p)) || '';
  const where = parts.find((p) => place(p)) || '';
  const since = all ? null : sinceFor(days);
  if (!app.addedCache || app.addedCache.key !== range) { if (all) app.addedCache = { key: range, rows: [] }; else loadClosed(range, since); }
  const page = `${range}/${only}/${where}`;
  if (!app.addedMore || app.addedMore.key !== page) app.addedMore = { key: page, n: 0 };
  // Everything made in the range: open cards (and today's done ones) from the library, the rest from the server.
  // All is what is still open, whenever it came in.
  const localIds = new Set(db.tasks.map((t) => t.id));
  const seen = new Set();
  const tasks = [];
  const take = (t) => { if (!seen.has(t.id) && (all ? isOpen(t) : new Date(t.created_at) >= since)) { seen.add(t.id); tasks.push(t); } };
  db.tasks.forEach(take);
  (app.addedCache.rows || []).forEach(take);
  const projects = db.projects.filter((p) => (all ? p.status === 'active' || p.status === 'on_hold' : new Date(p.created_at) >= since));
  const bySource = new Map();
  const count = (map, k) => map.set(k, (map.get(k) || 0) + 1);
  tasks.forEach((t) => count(bySource, sourceOf(t)));
  const kept = tasks.filter((t) => { const h = sourceOf(t); return only ? h === only : h !== 'repeat'; });
  // Where they are now, counted before a place narrows the list, so the count line always adds up.
  const byWhere = new Map();
  kept.forEach((t) => count(byWhere, whereOf(t)));
  const listed = where ? kept.filter((t) => whereOf(t) === where) : kept;
  // What was made together rides on one line: actions on the project made with them, steps on their card.
  // Narrowed to a place there are no project lines to ride on, so every action has its own row.
  const inRange = new Set(listed.map((t) => t.id));
  const projAt = new Map(projects.map((p) => [p.id, new Date(p.created_at).getTime()]));
  const withProject = (t) => { const at = projAt.get(t.project_id); const d = at === undefined ? NaN : new Date(t.created_at) - at; return d >= -60000 && d <= WITH_PROJECT_MS; };
  const madeWith = new Set(kept.filter(withProject).map((t) => t.project_id));
  const countedProjects = projects.filter((p) => !only || madeWith.has(p.id));
  const shownProjects = where ? [] : countedProjects;
  const actions = new Map(); const foldedTo = new Map();
  const rows = [];
  listed.forEach((t) => {
    if (!where && withProject(t)) { count(actions, t.project_id); foldedTo.set(t.id, t.project_id); return; }
    if (t.parent_id && inRange.has(t.parent_id)) { if (foldedTo.has(t.parent_id)) count(actions, foldedTo.get(t.parent_id)); return; } // a step rides on its card, whose row counts its steps
    rows.push({ at: new Date(t.created_at), t });
  });
  // A day's count is what was added that day, folded cards included, so the days add up to the count line.
  const dayKey = (d) => new Date(d).toDateString();
  const perDay = new Map();
  listed.forEach((t) => count(perDay, dayKey(t.created_at)));
  shownProjects.forEach((p) => count(perDay, dayKey(p.created_at)));
  const items = [...rows, ...shownProjects.map((p) => ({ at: new Date(p.created_at), p }))].sort((a, b) => b.at - a.at);
  const shown = items.slice(0, MAX_ROWS + app.addedMore.n);

  const d0 = startOfToday();
  const dayOf = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dayLabel = (d) => { const diff = Math.round((d0 - dayOf(d)) / 86400000); return diff === 0 ? 'Today' : diff === 1 ? 'Yesterday' : d.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric', ...(d.getFullYear() !== d0.getFullYear() ? { year: 'numeric' } : {}) }); };
  const leadFor = (t) => {
    const how = src(sourceOf(t))[2];
    return `${whereOf(t) === 'inbox' ? '<span class="chip inbox" title="Not clarified yet">Inbox</span>' : ''}<span class="meta-added" title="Added ${esc(fmtStamp(t.created_at))}">${ic('🕓')}${esc(time(t.created_at))}</span>${how ? `<span class="meta-how">${how}</span>` : ''}`;
  };
  // Open actions per project, counted in one pass the first time a project line asks (All can list hundreds).
  let openBy = null;
  const openIn = (id) => { if (!openBy) { openBy = new Map(); db.tasks.forEach((t) => { if (t.project_id && isOpen(t)) count(openBy, t.project_id); }); } return openBy.get(id) || 0; };
  const projectLine = (p) => {
    const n = actions.get(p.id) || 0;
    const openN = openIn(p.id);
    const next = p.status === 'active' ? nextAction(p) : null;
    return `<a class="group-row added-project ${p.status === 'active' ? '' : 'muted'}" href="#project/${p.id}"><span class="dot"></span><span class="group-main"><span>${ic('🗂️')}${esc(p.name)}${p.status === 'active' ? '' : ` (${esc(p.status.replace('_', ' '))})`}</span>
      <span class="group-sub row-meta"><span class="meta-added">${ic('🕓')}${esc(time(p.created_at))}</span><span>New project${n ? `, with ${plural(n, 'action')}` : ''}</span>${next ? `<span>Next: ${esc(next.title)}</span>` : ''}</span></span><span class="count">${openN || ''}</span></a>`;
  };
  // Rows by day; a run of cards is a list, a run of projects a group list.
  let body = ''; let lastDay = ''; let cur = null;
  const close = () => { const s = cur === 'task' ? '</ul>' : cur === 'project' ? '</div>' : ''; cur = null; return s; };
  const begin = (kind) => { if (cur === kind) return ''; const s = close(); cur = kind; return s + (kind === 'task' ? '<ul class="list">' : '<div class="group-list">'); };
  shown.forEach((it) => {
    const dk = it.at.toDateString();
    if (dk !== lastDay) { lastDay = dk; body += close() + `<h2 class="section-title">${esc(dayLabel(it.at))} · ${perDay.get(dk) || 0}</h2>`; }
    body += it.t ? begin('task') + taskRow(it.t, { lead: leadFor(it.t), readOnly: !localIds.has(it.t.id) }) : begin('project') + projectLine(it.p);
  });
  body += close();

  const seg = `<span class="seg" role="tablist" aria-label="How far back">${RANGES.map(([d, l]) => `<a href="${link(d, only, where)}" role="tab" class="${String(d) === range ? 'on' : ''}" aria-selected="${String(d) === range}"${d === 'all' ? ' title="Everything still open, however long ago it came in"' : ''}>${l}</a>`).join('')}</span>`;
  // The count line: what came in, then where it all is now. A part is a press that keeps only those rows
  // (pressed again, or the total, shows everything); the pressed one is a pill.
  const way4 = only ? `${src(only)[4]} ` : '';
  const span = all ? 'since you began' : `in the last ${days} days`;
  const totalText = `${plural(kept.length, all ? 'open action' : 'action')}${countedProjects.length ? ` and ${plural(countedProjects.length, 'project')}` : ''} added ${way4}${span}`;
  const total = where ? `<a class="added-part" href="${link(range, only, '')}" title="Show everything again">${totalText}</a>` : totalText;
  const partsHtml = WHERE.filter(([k]) => byWhere.get(k) || where === k).map(([k, words, title]) => {
    const on = where === k;
    return `<a class="added-part ${on ? 'on' : ''}" data-added-where="${k}" href="${link(range, only, on ? '' : k)}" title="${on ? 'Show everything again' : esc(title)}"${on ? ' aria-current="true"' : ''}>${words((byWhere.get(k) || 0).toLocaleString())}</a>`;
  }).join(' · ');
  const process = where === 'inbox' && byWhere.get('inbox') ? ' · <a href="#clarify">Process Inbox</a>' : '';
  const sub = `${total}${partsHtml ? ` · ${partsHtml}` : ''}${process}`;
  const kinds = SOURCES.filter(([k]) => bySource.get(k));
  const tally = kinds.length > 1 ? `<div class="tally added-tally"><a class="chip ${only ? '' : 'on'}" href="${link(range, '', where)}" title="Everything added, except what repeats made on their own">All · ${tasks.length - (bySource.get('repeat') || 0)}</a>${kinds.map(([k, label, , title]) => `<a class="chip ${only === k ? 'on' : ''}" href="${link(range, k, where)}" title="${esc(title)}">${label} · ${bySource.get(k)}</a>`).join('')}</div>` : '';
  const next = RANGES[RANGES.findIndex(([d]) => String(d) === range) + 1];
  const nothing = where ? `Nothing added ${way4}${span} ${place(where)[3]}.` : `Nothing added ${way4}${span}.`;
  const empty = `<p class="empty">${nothing}${next ? ` <a href="${link(next[0], only, where)}">${next[0] === 'all' ? 'Look at everything still open' : `Look back ${next[1]}`}</a>` : ''}</p>`;
  const left = items.length - shown.length;
  return `<div class="view-head"><h1 class="added">Last added</h1>${seg}</div>
    <p class="view-sub added-sub">${sub}</p>${tally}
    ${shown.length ? body : empty}
    ${left > 0 ? `<p class="hint added-cap">The newest ${shown.length.toLocaleString()} of ${items.length.toLocaleString()}. <button type="button" class="link-btn" data-added-more>Show ${Math.min(MAX_ROWS, left)} more</button></p>` : ''}`;
}
