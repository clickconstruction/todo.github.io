// The shelf's rules: books, beakers, businesses. No imports, so the Worker can share them (as js/tree-rules.js
// and js/bucket-rules.js are shared). Everything here is a plain function of what it is given.
//
// An item on the shelf is a name on one of three shelves, which are stages in this order: a book (planning),
// a beaker (building), a business (selling). It may have a project attached. The shelf is a chosen set: nothing is on it unless it was put there.

// `label` is the soft word beside each name (Robert, 2026-12-12: "Books are 'Planning', Beakers are
// 'Building' and Business' are 'Selling'"). This is the one place they are written: change them here.
export const SHAPES = [
  { key: 'book', one: 'Book', many: 'Books', a: 'a book', label: 'Planning' },
  { key: 'beaker', one: 'Beaker', many: 'Beakers', a: 'a beaker', label: 'Building' },
  { key: 'business', one: 'Business', many: 'Businesses', a: 'a business', label: 'Selling' },
];
export const SHAPE_KEYS = SHAPES.map((s) => s.key);
export const shapeOf = (key) => SHAPES.find((s) => s.key === key) || SHAPES[0];
export const shapeIndex = (key) => Math.max(0, SHAPE_KEYS.indexOf(key));
export const nextShape = (key) => SHAPE_KEYS[shapeIndex(key) + 1] || null;
export const prevShape = (key) => SHAPE_KEYS[shapeIndex(key) - 1] || null;
// The stage in words wherever it is spelled out: "Beaker · Building", "Beakers · Building", "a beaker (building)".
export const stageName = (key) => { const s = shapeOf(key); return `${s.one} · ${s.label}`; };
export const shelfName = (key) => { const s = shapeOf(key); return `${s.many} · ${s.label}`; };
export const aStage = (key) => { const s = shapeOf(key); return `${s.a} (${s.label.toLowerCase()})`; };

// Days of quiet before an item reads "gathering dust". A constant, one number per shelf: an experiment
// nobody has touched for two weeks is not running, a business can go a month between cards, and a book is
// allowed to rest for two.
export const DUST_DAYS = { book: 60, beaker: 14, business: 30 };
// "4 cards done this month" counts this many days back.
export const RECENT_DAYS = 30;
// What counts as "worked on": a card of its project finished, a card added to its project, a line of
// progress logged on the item, and a move to another shelf. Not an edit to a card (a review or a re-plan
// touches dozens at once and would dust everything off), and not putting the item on the shelf.
export const COUNTS = ['done', 'added', 'worked', 'moved'];

const DAY = 86400000;
const time = (iso) => (iso ? new Date(iso).getTime() : NaN);
const dayNumber = (ms) => { const d = new Date(ms); return Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / DAY + 0.5); };
// Whole calendar days between two moments (yesterday evening to this morning is 1).
export const daysBetween = (from, to = Date.now()) => dayNumber(typeof to === 'number' ? to : time(to)) - dayNumber(typeof from === 'number' ? from : time(from));

// "today", "yesterday", "5 days ago", "3 weeks ago", "4 months ago", "over a year ago".
export function agoWords(iso, now = Date.now()) {
  if (!iso) return '';
  const d = daysBetween(iso, now);
  if (d <= 0) return 'today';
  if (d === 1) return 'yesterday';
  if (d < 14) return `${d} days ago`;
  if (d < 60) return `${Math.floor(d / 7)} weeks ago`;
  if (d < 365) return `${Math.floor(d / 30)} months ago`;
  return d < 730 ? 'over a year ago' : `${Math.floor(d / 365)} years ago`;
}
// The same length without "ago", for "gathering dust · 7 weeks".
export const spanWords = (iso, now = Date.now()) => {
  const d = Math.max(0, daysBetween(iso, now));
  if (d < 14) return `${d} day${d === 1 ? '' : 's'}`;
  if (d < 60) return `${Math.floor(d / 7)} weeks`;
  if (d < 365) return `${Math.floor(d / 30)} months`;
  return d < 730 ? 'over a year' : `${Math.floor(d / 365)} years`;
};

// The live lines of an item's history, oldest first.
export const linesOf = (log, itemId) => (log || []).filter((l) => l.item_id === itemId && !l.archived_at).sort((a, b) => String(a.at).localeCompare(String(b.at)));

// When was this last worked on, and what was it?
//   item      the shelf item
//   activity  { last_done, done_recent, last_added, open } for its project (rpc shelf_activity), or null
//   log       the shelf's history (any items; this one's lines are picked out)
// → { at, what: 'done'|'added'|'worked'|'moved'|null, note, since } where `since` is the moment quiet is
//   counted from: `at`, or the day it was put on the shelf when nothing has counted yet.
export function lastWorked(item, { activity = null, log = [] } = {}) {
  const lines = linesOf(log, item.id);
  const c = [];
  if (item.project_id && activity) {
    if (activity.last_done) c.push({ at: activity.last_done, what: 'done' });
    if (activity.last_added) c.push({ at: activity.last_added, what: 'added' });
  }
  lines.forEach((l) => { if (l.kind === 'worked' || l.kind === 'moved') c.push({ at: l.at, what: l.kind, note: l.note || '', to: l.to_shape }); });
  const best = c.filter((x) => COUNTS.includes(x.what)).sort((a, b) => time(b.at) - time(a.at))[0] || null;
  const shelved = (lines.find((l) => l.kind === 'shelved') || {}).at || item.created_at || null;
  return { at: best ? best.at : null, what: best ? best.what : null, note: (best && best.note) || '', to: (best && best.to) || null, since: best ? best.at : shelved, shelved };
}

// Gathering dust: on a shelf (not put away) and quiet for that shelf's number of days.
export function dustOf(item, last, now = Date.now()) {
  if (item.archived_at || !last.since) return { dusty: false, days: 0 };
  const days = daysBetween(last.since, now);
  return { dusty: days >= (DUST_DAYS[item.shape] || 30), days };
}

// The one line under "last worked on": what happened lately.
export function latelyLine(item, last, activity) {
  if (item.project_id && activity) {
    const n = activity.done_recent || 0;
    const open = activity.open || 0;
    if (n) return `${n} card${n === 1 ? '' : 's'} done this month`;
    return open ? `nothing done this month · ${open} open` : 'no cards yet';
  }
  if (last.what === 'worked' && last.note) return `“${last.note}”`;
  if (last.what === 'moved') return `became ${aStage(last.to)} ${inMonth(last.at)}`;
  return item.project_id ? '' : 'an idea · no project yet';
}
// What the latest work was, in a few words (the modal says it beside the date).
export const whatWords = (last) => ({ done: 'a card finished', added: 'a card added', worked: last.note ? `“${last.note}”` : 'progress logged', moved: `became ${aStage(last.to)}` }[last.what] || '');

// The two questions. For an item with a project they are the project's own fields (its "What do I gain?"
// and its cost to build), so the shelf and the project editor never hold two answers.
export const QUESTIONS = [
  { key: 'best', project: 'purpose', ask: 'If I build this, what is the best possible outcome?', placeholder: 'Every estimate sized in a minute, on the truck' },
  { key: 'cost', project: 'build_cost', ask: 'If I try to build this, what does it cost?', placeholder: 'About 40 evenings, and $600 of parts' },
];
export const answersOf = (item, project) => ({
  best: String((project ? project.purpose : item.best) || '').trim(),
  cost: String((project ? project.build_cost : item.cost) || '').trim(),
  notes: String((project ? project.notes : item.notes) || ''),
});
export const questionsOpen = (item, project) => { const a = answersOf(item, project); return (a.best ? 0 : 1) + (a.cost ? 0 : 1); };

// Most recently worked on first; what was never worked on last, newest on the shelf first.
export function sortShelf(rows) {
  return [...rows].sort((a, b) => {
    const x = time(a.last.at); const y = time(b.last.at);
    if (!Number.isNaN(x) || !Number.isNaN(y)) { if (Number.isNaN(x)) return 1; if (Number.isNaN(y)) return -1; if (x !== y) return y - x; }
    return (time(b.last.shelved) || 0) - (time(a.last.shelved) || 0);
  });
}

// How long a dusty item has sat, in the sidebar's few words: "41 days", "4 months", or "no work yet" when
// nothing has counted since it was put on the shelf.
export const quietWords = (last, dust, now = Date.now()) => (!last.at ? 'no work yet' : dust.days < 100 ? `${dust.days} day${dust.days === 1 ? '' : 's'}` : spanWords(last.since, now));
// The dusty ones, longest quiet first: what the sidebar's "Gathering dust" list names. rows = readItem()s.
export const dustiest = (rows) => rows.filter((r) => r.dust.dusty).sort((a, b) => b.dust.days - a.dust.days);

// Where an item stands on each of the three stages, for the sheet's buttons:
//   here     it is on this shelf now (at = since when)
//   reached  it was on this shelf once (at = the latest time it got there)
//   skipped  an earlier stage it never stood on (put straight on a later shelf, or moved past it)
//   ahead    a later stage it has not reached
export function stagesOf(item, log) {
  const lines = linesOf(log, item.id).filter((l) => (l.kind === 'shelved' || l.kind === 'moved') && l.to_shape);
  const cur = shapeIndex(item.shape);
  return SHAPES.map((s, i) => {
    const hits = lines.filter((l) => l.to_shape === s.key);
    const at = hits.length ? hits[hits.length - 1].at : null;
    if (i === cur) return { key: s.key, state: 'here', at: sinceOf(item, log) };
    return { key: s.key, state: at ? 'reached' : i < cur ? 'skipped' : 'ahead', at };
  });
}

// "Beaker since Nov 12": the latest live line that put the item on the shelf it is on now.
export function sinceOf(item, log) {
  const lines = linesOf(log, item.id).filter((l) => (l.kind === 'moved' || l.kind === 'shelved' || l.kind === 'brought_back') && l.to_shape === item.shape);
  const moved = lines.filter((l) => l.kind !== 'brought_back');
  return (moved[moved.length - 1] || lines[lines.length - 1] || {}).at || item.created_at || null;
}
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
// "in March", or "in March 2025" when that was another year.
export const inMonth = (iso, now = Date.now()) => { const d = new Date(iso); return `in ${MONTHS[d.getMonth()]}${d.getFullYear() === new Date(now).getFullYear() ? '' : ` ${d.getFullYear()}`}`; };
// A day typed by hand for a line of history ("it became a business in 2019"): "2019", "2024-03",
// "2024-03-15", "3/15/2024", "March 2024", "Mar 15", "15 Mar 2024", "today", "yesterday".
// → an ISO moment at local noon, or null when it can't be read or is in the future. A day with no year is
// the latest one that is not in the future.
export function readDay(text, now = Date.now()) {
  const s = String(text || '').trim().toLowerCase().replace(/,/g, ' ').replace(/\s+/g, ' ');
  if (!s) return null;
  const t = new Date(now);
  const make = (y, m, d, loose) => {
    if (m < 0 || m > 11 || d < 1 || d > 31) return null;
    let x = new Date(y, m, d, 12);
    if (x.getMonth() !== m) return null; // February 31
    if (loose && dayNumber(x.getTime()) > dayNumber(now)) x = new Date(y - 1, m, d, 12);
    if (dayNumber(x.getTime()) > dayNumber(now)) return null;
    return (x.getTime() > now ? t : x).toISOString();
  };
  if (s === 'today') return t.toISOString();
  if (s === 'yesterday') return new Date(t.getFullYear(), t.getMonth(), t.getDate() - 1, 12).toISOString();
  let m = /^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?$/.exec(s);
  if (m) return make(+m[1], m[2] ? +m[2] - 1 : 0, m[3] ? +m[3] : 1, false);
  m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(s);
  if (m) return make(m[3] ? +m[3] : t.getFullYear(), +m[1] - 1, +m[2], !m[3]);
  const month = (w) => MONTHS.findIndex((n) => w.length >= 3 && n.toLowerCase().startsWith(w.replace(/\.$/, '')));
  const parts = s.split(' ');
  const mi = parts.findIndex((w) => /^[a-z]/.test(w));
  if (mi < 0 || month(parts[mi]) < 0) return null;
  const nums = parts.filter((w, i) => i !== mi);
  if (nums.length > 2 || nums.some((w) => !/^\d{1,4}$/.test(w))) return null;
  const year = nums.find((w) => w.length === 4);
  const day = nums.find((w) => w.length <= 2);
  if (nums.length === 2 && (!year || !day)) return null;
  return make(year ? +year : t.getFullYear(), month(parts[mi]), day ? +day : 1, !year);
}
// The day of a moment as YYYY-MM-DD in local time (what the date question starts with).
export const dayText = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// One line of history in words: "became a beaker", "put on the shelf as a book", "progress: …".
export function lineWords(l) {
  if (l.kind === 'shelved') return `Put on the shelf as ${aStage(l.to_shape)}`;
  if (l.kind === 'moved') return `Became ${aStage(l.to_shape)}${l.from_shape ? `, was ${shapeOf(l.from_shape).a}` : ''}`;
  if (l.kind === 'put_away') return 'Taken off the shelf';
  if (l.kind === 'brought_back') return 'Put back on the shelf';
  return l.note ? `Worked on it: ${l.note}` : 'Worked on it';
}

// A place for files: "device · path". A browser hands a web page only the name of a dropped folder: not
// where it is and not the computer's name. So the path is proposed (under the _Todo folder when one is set)
// and the person confirms it; the device is the name this browser was given once.
export const cleanFolderName = (name) => String(name || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
export const proposePath = (name, todoFolder) => { const n = cleanFolderName(name); const base = String(todoFolder || '').trim().replace(/\/+$/, ''); return n && base ? `${base}/${n}` : ''; };
// A real path when the browser did give one (a file: link in the drop, or a typed or pasted path), else ''.
export function pathFromText(text) {
  const s = String(text || '').split(/\r?\n/).map((x) => x.trim()).find((x) => x && !x.startsWith('#')) || '';
  if (/^file:\/\//i.test(s)) { try { const p = decodeURIComponent(new URL(s).pathname); return /^\/\.file\//.test(p) ? '' : p.replace(/\/+$/, '') || ''; } catch { return ''; } }
  return /^(~|\/)[^\n]*$/.test(s) && s.length <= 500 && s.length > 1 ? s.replace(/\/+$/, '') : '';
}
export const lastSegment = (path) => String(path || '').replace(/\/+$/, '').split('/').pop() || '';
