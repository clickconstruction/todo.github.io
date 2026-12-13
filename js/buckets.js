// Day buckets: a day is a row of buckets, each pouring into the next (the rules are in js/bucket-rules.js).
// This file is the model and the gauge; the page is js/views/buckets.js.
//
// What comes back every morning is the structure: the buckets (day_buckets) and their lines
// (day_bucket_lines): a daily line points at an existing daily action, so it is the same checkbox as in
// Forecast → Today (tasks.daily, daily_ticks), and a label is a plain line that belongs to no card, either
// every day (day null) or for one day only.
// What belongs to one day lives on that day's row, beside Six's list: daily_reviews.focus is still the one
// list of cards picked for the day (Six, the Daily review's focus and the buckets all show it), and
// daily_reviews.buckets says which bucket each card sits in (`of`), which labels are ticked (`ticked`),
// which buckets were skipped (`skipped`), the minutes spent in a bucket that has a time goal (`minutes`, and
// `timing` while its timer runs) and how the day stood (`record`). A card with no bucket lands in
// the bucket marked for Six's cards. Each piece is changed through its own database function (bucket_tick,
// bucket_skip, bucket_place, bucket_minutes, bucket_timer, bucket_record, bucket_carry, bucket_uncarry), so two devices never overwrite
// each other's day.
import { db, app, sb, run, esc, byId, onHoldTagFor, inflight } from './state.js';
import { isDaily, isCheck, onDay, isTicked } from './dailies.js';
import { dayKey } from './daily-rules.js';
import { atDefaultTime } from './dates.js';
import * as R from './bucket-rules.js';

// How the order is held: 'nudge' (tick anywhere; the day points at the first bucket that is not full) or
// 'lock' (later buckets cannot be ticked on the page). See js/bucket-rules.js.
export const GATE = 'nudge';

export const todayKey = () => dayKey(new Date());
const backKey = (key, n) => { const d = new Date(`${key}T12:00:00`); d.setDate(d.getDate() - n); return dayKey(d); };
export const reviewRow = (key = todayKey()) => (db.dailyReviews || []).find((r) => r.day === key) || null;
const EMPTY = () => ({ of: {}, ticked: [], skipped: {}, minutes: {}, timing: {}, record: {}, carried_lines: [], lines_carried_at: null });
export const bagOf = (key = todayKey()) => ({ ...EMPTY(), ...((reviewRow(key) || {}).buckets || {}) });

// The buckets in order; the rest of the lists is always last.
export const liveBuckets = () => (db.dayBuckets || []).filter((b) => !b.archived_at)
  .sort((a, b) => ((a.kind === 'rest') - (b.kind === 'rest')) || (a.sort - b.sort) || String(a.created_at || '').localeCompare(String(b.created_at || '')));
export const putAwayBuckets = () => (db.dayBuckets || []).filter((b) => b.archived_at && b.kind !== 'rest');
export const hasBuckets = () => liveBuckets().some((b) => b.kind !== 'rest');
export const liveLines = () => (db.bucketLines || []).filter((l) => !l.archived_at);
const bySort = (a, b) => (a.sort - b.sort) || String(a.created_at || '').localeCompare(String(b.created_at || ''));

// Which bucket a card of the day sits in: its own, else the one Six's cards land in.
export function bucketOfCard(id, key = todayKey()) {
  const live = liveBuckets();
  return live.find((b) => b.kind !== 'rest' && b.id === bagOf(key).of[id]) || R.sixBucket(live);
}

// A bucket's lines for a day: its dailies asked for that day, its labels (every day, or that day's), then
// the day's cards that sit in it, in the order of the day's list.
export function linesOf(b, key = todayKey()) {
  if (b.kind === 'rest') return [];
  const bag = bagOf(key);
  const out = [];
  liveLines().filter((l) => l.bucket_id === b.id && (!l.day || l.day === key)).sort(bySort).forEach((l) => {
    if (l.kind === 'daily') {
      const t = byId(db.tasks, l.task_id);
      if (!t || !isDaily(t) || isCheck(t) || !onDay(t, key) || onHoldTagFor(t)) return; // not asked for today
      out.push({ kind: 'daily', id: l.id, line: l, task: t, title: t.title, ticked: isTicked(t, key) });
    } else out.push({ kind: 'label', id: l.id, line: l, title: l.title, ticked: bag.ticked.includes(l.id), every: !l.day, carried: !!l.carried_from });
  });
  const row = reviewRow(key);
  const carried = new Set((row && row.carried) || []);
  ((row && row.focus) || []).forEach((id) => {
    const t = byId(db.tasks, id);
    if (!t || (bucketOfCard(id, key) || {}).id !== b.id) return;
    out.push({ kind: 'card', id: t.id, task: t, title: t.title, ticked: !!t.completed_at, off: !!t.dropped_at && !t.completed_at, carried: carried.has(id) });
  });
  return out;
}

// Where the day stands: every bucket with its lines, its state and its count.
export function dayState(key = todayKey()) {
  const bag = bagOf(key);
  const at = Date.now();
  // A bucket with a time goal: the minutes written down today, and the run of its timer while it is going.
  const list = liveBuckets().map((b) => ({ id: b.id, name: b.name, kind: b.kind, six: b.six, skipped: !!bag.skipped[b.id], lines: linesOf(b, key), bucket: b, goal: b.kind === 'rest' ? 0 : b.minutes || 0, minutes: R.minutesNow(bag.minutes[b.id], b.minutes ? bag.timing[b.id] : null, at) }));
  const g = R.gate(list, GATE);
  return { key, openId: g.openId, through: g.through, rows: g.rows.map((r, i) => ({ ...r, lines: list[i].lines, bucket: list[i].bucket, skippedAt: bag.skipped[r.id] || null, timing: r.goal ? bag.timing[r.id] || null : null })) };
}

// ---------- one look per draw ----------
// The router asks once at the start of a draw (beginDraw) and the page, the strip and the gauge all read
// that look, so they agree; the look also notices a bucket that has just filled or opened since the last
// draw, which is what the pour is drawn from. Marks last a moment, so a second draw right behind the first
// (a save returning) does not cut the motion off.
let FRAME = null;
let last = null; // { key, states } as of the last draw
let pour = null; // { from, to, until, nudge? }
let nudgedAt = null; // the open bucket the last nudge spoke of, so it is said once and not at every tick
function notice(st) {
  const now = {};
  st.rows.forEach((r) => { now[r.id] = r.state; });
  if (last && last.key === st.key) {
    const was = (r) => last.states[r.id];
    const filled = st.rows.find((r) => r.state === 'full' && was(r) && was(r) !== 'full' && was(r) !== 'locked');
    const opened = st.rows.find((r) => ['open', 'empty', 'rest'].includes(r.state) && ['locked', 'waiting', 'later'].includes(was(r)));
    const pointed = pour && pour.nudge && Date.now() < pour.until ? pour.to : null; // a bucket filled ahead keeps the nudge lit
    if (filled || opened) pour = { from: filled ? filled.id : null, to: opened ? opened.id : pointed, nudge: !opened && !!pointed, until: Date.now() + 1500 };
  }
  // A mark only stands while it is still true (a tick taken straight back leaves nothing lit).
  if (pour && ((pour.from && now[pour.from] !== 'full') || (pour.to && !['open', 'empty', 'rest'].includes(now[pour.to])))) pour = null;
  last = { key: st.key, states: now };
}
export function beginDraw() { FRAME = dayState(); notice(FRAME); return FRAME; }
export function endDraw() { FRAME = null; }
export const frame = () => FRAME || dayState();
export const pouring = () => (pour && Date.now() < pour.until ? pour : null);
// The nudge: something was ticked in a bucket whose turn has not come. The open bucket lights up (here and
// in the gauge) with the next draw, and the words to say are returned once per open bucket, '' after that.
export function nudge(st = frame()) {
  const open = st.rows.find((r) => r.id === st.openId);
  if (!open || open.kind === 'rest') return '';
  pour = { from: null, to: open.id, nudge: true, until: Date.now() + 1500 };
  if (nudgedAt === open.id) return '';
  nudgedAt = open.id;
  return `“${open.name}” is still open${open.total ? ` · ${open.done} of ${open.total}` : ''}`;
}
export const forgetPour = () => { pour = null; last = null; nudgedAt = null; };
export const __resetBuckets = () => { pour = null; last = null; carriedFor = null; nudgedAt = null; if (ticker) { clearInterval(ticker); ticker = null; } if (watcher) { clearInterval(watcher); watcher = null; } lookedAt = 0; behind = false; }; // the smoke suite: a fresh day

// ---------- the day's row, here first, then in the database ----------
function localRow(key) {
  let r = reviewRow(key);
  if (!r) { r = { id: null, day: key, focus: [], carried: [], carried_at: null, started_at: null, shutdown_at: null, buckets: {} }; (db.dailyReviews = db.dailyReviews || []).unshift(r); }
  r.buckets = { ...EMPTY(), ...(r.buckets || {}) };
  return r;
}
function takeRow(row) {
  const r = Array.isArray(row) ? row[0] : row;
  if (!r || !r.day) return null;
  const old = reviewRow(r.day);
  if (old) return Object.assign(old, r);
  (db.dailyReviews = db.dailyReviews || []).unshift(r);
  return r;
}
// One change to the day: `change` makes it here and the screen is drawn at once; the database function
// follows. If it refuses, the day's row is read back, so the screen is honest.
async function change(key, name, args, local) {
  seq += 1; // a look elsewhere that started before this is already old
  local(localRow(key).buckets);
  app.render();
  try { takeRow(await run(sb.rpc(name, { p_day: key, ...args }))); } catch {
    try { takeRow(await run(sb.from('daily_reviews').select('*').eq('day', key))); } catch { /* offline: the next load reads it */ }
    app.render();
  }
}
export const tickLabel = (lineId, on, key = todayKey()) => change(key, 'bucket_tick', { p_line: lineId, p_on: on }, (bag) => { bag.ticked = on ? [...new Set([...bag.ticked, lineId])] : bag.ticked.filter((x) => x !== lineId); });
export const skipBucket = (bucketId, on, key = todayKey()) => change(key, 'bucket_skip', { p_bucket: bucketId, p_on: on }, (bag) => { bag.skipped = { ...bag.skipped }; if (on) bag.skipped[bucketId] = new Date().toISOString(); else delete bag.skipped[bucketId]; });
// Minutes in a bucket with a time goal. setMinutes() writes the day's total down (a correction, or "+15");
// timer() starts or stops its timer. One timer runs at a time: starting one stops the other and keeps its
// minutes. The database does the sums with its own clock; this is the same sum, drawn at once.
const elapsed = (since) => (since ? Math.max(0, Math.floor((Date.now() - Date.parse(since)) / 60000)) : 0);
export const setMinutes = (bucketId, n, key = todayKey()) => change(key, 'bucket_minutes', { p_bucket: bucketId, p_minutes: n }, (bag) => { bag.minutes = { ...bag.minutes, [bucketId]: n }; bag.timing = { ...bag.timing }; delete bag.timing[bucketId]; });
export const timer = (bucketId, on, key = todayKey()) => change(key, 'bucket_timer', { p_bucket: bucketId, p_on: on }, (bag) => {
  bag.minutes = { ...bag.minutes }; bag.timing = { ...bag.timing };
  Object.keys(bag.timing).filter((id) => (on ? id !== bucketId : id === bucketId)).forEach((id) => { bag.minutes[id] = (bag.minutes[id] || 0) + elapsed(bag.timing[id]); delete bag.timing[id]; });
  if (on && !bag.timing[bucketId]) bag.timing[bucketId] = new Date().toISOString();
});
// While a timer runs the page's clock counts by the second (its text only), and once a minute, or when the
// goal is reached, the numbers are drawn again: the whole page on the buckets page, only the gauge anywhere
// else (other pages have their own rules about redrawing), and never while a sheet is open, a field has the
// focus or something is being pressed.
let ticker = null;
let tickStamp = '';
const runningNow = () => frame().rows.filter((r) => r.timing);
const stampOf = (st) => st.rows.map((r) => `${r.state}:${r.minutes || 0}:${r.timing || ''}`).join('|');
export const clockText = (since) => { const s = Math.max(0, Math.floor((Date.now() - Date.parse(since)) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const busy = () => {
  const el = document.activeElement;
  const typing = !!el && !!el.tagName && (/INPUT|TEXTAREA|SELECT/.test(el.tagName) || el.isContentEditable) && !(el.closest('dialog') && !el.closest('dialog').open);
  return typing || !!document.querySelector('dialog[open]') || !!document.querySelector(':active');
};
function onTick() {
  if (!app.user || !runningNow().length) { clearInterval(ticker); ticker = null; return; }
  document.querySelectorAll('[data-bk-clock]').forEach((el) => { el.textContent = clockText(el.dataset.bkClock); });
  const stamp = stampOf(dayState());
  if (stamp === tickStamp || busy()) return; // busy: the same look next second
  tickStamp = stamp;
  if (location.hash.startsWith('#buckets')) { app.render(); return; }
  const a = document.querySelector('a[data-nav="buckets"]');
  if (a) { beginDraw(); a.innerHTML = gaugeHtml(); endDraw(); }
  syncRecordSoon();
}
// Called after every draw: the ticker runs only while a timer does.
export function ensureTicker() {
  if (!hasBuckets() || !runningNow().length) { if (ticker) { clearInterval(ticker); ticker = null; } return; }
  tickStamp = stampOf(frame());
  if (!ticker) ticker = setInterval(onTick, window.__bkTickMs || 1000);
}
// ---------- changes made elsewhere ----------
// Claude's day_buckets tool and another device write the same rows. While the buckets page is open they are
// read again every 20 seconds: the day's row, the buckets, their lines, and the cards and dailies shown.
// On any other page only the day's row is read, once a minute, for the gauge (Six reads it itself while it
// is open). What was read is drawn by the same rule as the timer: the whole page on the buckets page, only
// the gauge elsewhere, and never under a sheet, a field or a press; it waits and is drawn when that is over.
let watcher = null;
let lookedAt = 0;
let looking = false;
let behind = false; // something was read that is not on the screen yet
let seq = 0; // counts the changes made here
const lookStamp = () => JSON.stringify(dayState().rows.map((r) => [r.id, r.name, r.state, r.goal, r.minutes, r.timing, r.skippedAt, r.lines.map((l) => [l.kind, l.id, l.title, l.ticked, !!l.off])]));
const quiet = async (q) => { try { const { data, error } = await q; return error ? null : data || []; } catch { return null; } };
const merge = (list, rows) => (rows || []).forEach((row) => { const old = byId(list, row.id); if (old) Object.assign(old, row); else list.push(row); });
function drawWhatCame() {
  if (busy()) { behind = true; return; }
  behind = false;
  if (location.hash.startsWith('#buckets')) { app.render(); return; }
  const a = document.querySelector('a[data-nav="buckets"]');
  if (a) { beginDraw(); a.innerHTML = gaugeHtml(); endDraw(); }
}
async function look() {
  if (!app.user || !hasBuckets()) { clearInterval(watcher); watcher = null; return; }
  if (behind && !busy()) drawWhatCame();
  const page = location.hash.startsWith('#buckets');
  if (looking || app.libraryLoading || inflight.n || document.visibilityState === 'hidden' || location.hash.startsWith('#six')) return;
  if (Date.now() - lookedAt < (window.__bkLookMs || (page ? 20000 : 60000))) return;
  looking = true; lookedAt = Date.now();
  try {
    const key = todayKey(); const at = seq; const before = lookStamp();
    const lineTasks = page ? liveLines().filter((l) => l.kind === 'daily').map((l) => l.task_id) : [];
    const [rows, buckets, lines, ticks] = await Promise.all([
      quiet(sb.from('daily_reviews').select('*').eq('day', key)),
      page ? quiet(sb.from('day_buckets').select('*')) : null,
      page ? quiet(sb.from('day_bucket_lines').select('*').is('archived_at', null).or(`day.is.null,day.gte.${backKey(key, 7)}`)) : null,
      lineTasks.length ? quiet(sb.from('daily_ticks').select('*').eq('day', key).in('task_id', lineTasks)) : null,
    ]);
    if (at !== seq || inflight.n || !rows) return; // changed here meanwhile, or offline: the next look reads it
    const row = rows[0];
    // The cards the day names and the dailies in the buckets, as they are now (one read).
    const ids = page ? [...new Set([...((row && row.focus) || []), ...(lines || []).filter((l) => l.kind === 'daily').map((l) => l.task_id)])] : ((row && row.focus) || []).filter((id) => !byId(db.tasks, id));
    const tasks = ids.length ? await quiet(sb.from('tasks').select('*').in('id', ids)) : null;
    if (at !== seq || inflight.n) return;
    if (row) takeRow(row);
    if (buckets) db.dayBuckets = buckets;
    if (lines) db.bucketLines = lines;
    merge(db.tasks, tasks);
    merge((db.dailyTicks = db.dailyTicks || []), ticks);
    if (lookStamp() !== before) drawWhatCame();
  } finally { looking = false; }
}
// Called after every draw: the watch runs while there are buckets.
export function ensureWatch() {
  if (!app.user || !hasBuckets()) { if (watcher) { clearInterval(watcher); watcher = null; } return; }
  if (!watcher) { lookedAt = Date.now(); watcher = setInterval(look, Math.min(5000, window.__bkLookMs || 5000)); }
}
// Cards into a bucket. placeHere() only says so on this screen (before the cards land on the day's list, so
// they are never drawn in the wrong bucket); placeCards() also tells the database.
export function placeHere(ids, bucketId, key = todayKey()) { const bag = localRow(key).buckets; bag.of = { ...bag.of }; ids.forEach((id) => { bag.of[id] = bucketId; }); }
export const placeCards = (ids, bucketId, key = todayKey()) => change(key, 'bucket_place', { p_tasks: ids, p_bucket: bucketId }, (bag) => { bag.of = { ...bag.of }; ids.forEach((id) => { if (bucketId) bag.of[id] = bucketId; else delete bag.of[id]; }); });
// The day's cards in bucket order, so Six's first-then-second agrees with the buckets.
export const groupedFocus = (key = todayKey()) => R.groupFocus(((reviewRow(key) || {}).focus || []), bagOf(key).of, liveBuckets());

// ---------- loading ----------
// Read apart from the rest of the library and without a word when it fails: where the tables are not there
// yet, the app runs as before and the sidebar shows a plain link.
export async function loadBuckets() {
  try {
    const since = backKey(todayKey(), 7); // one-off lines of the last few days: yesterday's are what can come over
    const [b, l] = await Promise.all([sb.from('day_buckets').select('*'), sb.from('day_bucket_lines').select('*').is('archived_at', null).or(`day.is.null,day.gte.${since}`)]);
    db.dayBuckets = b.error ? [] : b.data || [];
    db.bucketLines = l.error ? [] : l.data || [];
  } catch { db.dayBuckets = db.dayBuckets || []; db.bucketLines = db.bucketLines || []; }
}

// ---------- yesterday's leftovers, once ----------
// Cards come over as Six brings them (six_carry: the open leftovers of the latest earlier day, to the top of
// today's list, once, with Undo) and keep the bucket they were in. One-off labels left unticked come over the
// same way (bucket_carry), marked "from yesterday", and only once: a label that came over and was left again
// stays behind in its day's record. Asked for the first time today's buckets are shown anywhere.
let carriedFor = null;
export function ensureCarry() {
  const key = todayKey();
  if (carriedFor === key || !app.user || app.libraryLoading || !hasBuckets()) return;
  carriedFor = key;
  const r = reviewRow(key);
  if (r && r.carried_at && r.buckets && r.buckets.lines_carried_at) return;
  (async () => {
    try {
      if (!(r && r.carried_at)) {
        const row = takeRow(await run(sb.rpc('six_carry', { p_day: key })));
        for (const id of (row && row.carried) || []) { // carried cards are planned today, as Six does it
          const t = byId(db.tasks, id);
          if (t && !(t.planned_at && dayKey(new Date(t.planned_at)) === key)) { const [x] = await run(sb.from('tasks').update({ planned_at: atDefaultTime(new Date(`${key}T12:00:00`), 'planned_at').toISOString() }).eq('id', id).select()); Object.assign(t, x); }
        }
      }
      takeRow(await run(sb.rpc('bucket_carry', { p_day: key })));
      await loadBuckets();
      app.render();
    } catch { /* the next load tries again */ carriedFor = null; }
  })();
}
// What came over today: cards and labels.
export function carriedToday(key = todayKey()) {
  const r = reviewRow(key);
  const cards = ((r && r.carried) || []).filter((id) => (r.focus || []).includes(id) && byId(db.tasks, id));
  const labels = bagOf(key).carried_lines.filter((id) => liveLines().some((l) => l.id === id));
  return { cards, labels, n: cards.length + labels.length };
}
export async function undoCarry(key = todayKey()) {
  const { cards } = carriedToday(key);
  const r = localRow(key);
  r.focus = (r.focus || []).filter((id) => !cards.includes(id)); r.carried = [];
  const gone = new Set(r.buckets.carried_lines);
  (db.bucketLines || []).forEach((l) => { if (gone.has(l.id)) l.archived_at = new Date().toISOString(); });
  r.buckets.carried_lines = [];
  app.render();
  try {
    takeRow(await run(sb.rpc('six_uncarry', { p_day: key })));
    takeRow(await run(sb.rpc('bucket_uncarry', { p_day: key })));
  } catch { await loadBuckets(); }
  app.render();
}

// ---------- the record ----------
// How the day stood, written on the day's row whenever it changes (however it changed: a daily ticked in
// Today, a card finished in its project). The last word written that day is the day's record.
let recT = null;
export function syncRecordSoon() {
  if (recT || !app.user || app.libraryLoading || !hasBuckets()) return;
  recT = setTimeout(async () => {
    recT = null;
    if (!app.user || !hasBuckets()) return;
    const key = todayKey();
    const rec = R.recordOf(dayState(key).rows);
    if (R.sameRecord(rec, bagOf(key).record)) return;
    localRow(key).buckets.record = rec;
    try { takeRow(await run(sb.rpc('bucket_record', { p_day: key, p_record: rec }))); } catch { /* the next change writes it */ }
  }, 400);
}
// A bucket over the seven days before today, oldest first, and its line ("full 5 of the last 7 days").
export function historyOf(bucketId, key = todayKey(), n = 7) {
  const days = Array.from({ length: n }, (_, i) => backKey(key, n - i));
  const records = {};
  (db.dailyReviews || []).forEach((r) => { if (r.buckets && r.buckets.record && Object.keys(r.buckets.record).length) records[r.day] = r.buckets.record; });
  const hist = R.history(records, bucketId, days);
  return { hist, line: R.tallyLine(hist) };
}

// ---------- the gauge ----------
const RING = '<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><circle cx="6" cy="6" r="3.4" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>';
const LOCK = '<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><rect x="2.2" y="5.4" width="7.6" height="5.2" rx="1.2" fill="currentColor"/><path d="M3.9 5.4V3.9a2.1 2.1 0 0 1 4.2 0v1.5" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>';
export const MARK = { full: '✓', skipped: '↷', open: '▸', empty: '▸', waiting: RING, locked: LOCK, later: GATE === 'lock' ? LOCK : RING, rest: '▸' };
export const WORD = { full: 'full', skipped: 'not today', open: 'filling', empty: 'nothing in it yet', waiting: 'after the open one', locked: 'locked', later: 'after the buckets', rest: 'open' };
// A bucket with a time goal shows its minutes when they are the further along (or all there is to show).
const ticksPart = (r) => (r.total ? r.done / r.total : 0);
const minsPart = (r) => (r.goal ? Math.min(1, r.minutes / r.goal) : 0);
export const byMinutes = (r) => !!r.goal && (r.by === 'minutes' || !r.total || !!r.timing || (r.by !== 'ticks' && minsPart(r) > ticksPart(r)));
export const countOf = (r) => (r.kind === 'rest' ? (r.state === 'rest' ? 'open' : '') : byMinutes(r) ? `${r.minutes}/${r.goal}m` : r.state === 'skipped' ? (r.total ? `${r.done} of ${r.total}` : 'skipped') : r.total ? `${r.done} of ${r.total}` : '0');
export const fillOf = (r) => (r.kind === 'rest' ? (r.state === 'rest' ? 100 : 0) : Math.round(Math.max(ticksPart(r), minsPart(r)) * 100));
const spoken = (rows) => `Today’s buckets. ${rows.map((r) => `${r.name}: ${WORD[r.state]}${r.kind !== 'rest' && r.total ? `, ${r.done} of ${r.total}` : ''}${r.goal ? `, ${R.minutesLine(r)}${r.timing ? ', timer running' : ''}` : ''}`).join('. ')}.`;
const lit = (id) => { const p = pouring(); return p ? (p.from === id ? ' poured' : p.to === id ? ' opening' : '') : ''; };

// The sidebar's gauge: one stepped row per bucket (each a little further in, as a cascade), with its name,
// "2 of 3", its level as the row's own fill, and a mark for its state. With no buckets yet, a plain link.
// Under the open bucket, one quiet line: what is next in it (the first line not ticked yet).
export const nextIn = (r) => { const l = r && r.kind !== 'rest' ? (r.lines || []).find((x) => !x.ticked && !x.off) : null; return l ? l.title : ''; };
// The gauge has a fold of its own (the arrow beside "Today"): one line instead of a row per bucket. It is
// view state of this device, kept in the same set as the sidebar's folded groups (KEY in js/sidebar.js)
// under 'today'; every writer of the gauge goes through gaugeHtml(), so they all draw the folded form.
export const gaugeFolded = () => { try { return JSON.parse(localStorage.getItem('todo.nav.collapsed') || '[]').includes('today'); } catch { return false; } };
// Folded: the open bucket and its count, or "Through the buckets" once only the rest of the lists is left.
function lineHtml() {
  const { rows, openId } = frame();
  const r = rows.find((x) => x.id === openId);
  const row = !r || r.kind === 'rest'
    ? `<span class="gz-row full" style="--i:0;--fill:100%"${r ? ` title="${esc(`${r.name}: ${WORD[r.state]}`)}"` : ''}><i class="gz-fill"></i><span class="gz-mark">✓</span><span class="gz-name">Through the buckets</span></span>`
    : `<span class="gz-row ${r.state} on${r.timing ? ' timing' : ''}${lit(r.id)}" style="--i:0;--fill:${fillOf(r)}%" title="${esc(`${r.name}: ${WORD[r.state]}`)}"><i class="gz-fill"></i><span class="gz-mark">${MARK[r.state]}</span><span class="gz-name">${esc(r.name)}</span><span class="gz-n">${countOf(r)}</span></span>`;
  return `<span class="gz gz-line" role="img" aria-label="${esc(spoken(rows))}">${row}</span>`;
}
export function gaugeHtml() {
  if (!hasBuckets()) return '<span class="tab-icon">🪣</span><span>Day buckets</span>';
  if (gaugeFolded()) return lineHtml();
  const { rows, openId } = frame();
  return `<span class="gz" role="img" aria-label="${esc(spoken(rows))}">${rows.map((r, i) => `<span class="gz-row ${r.state}${r.id === openId ? ' on' : ''}${r.timing ? ' timing' : ''}${lit(r.id)}" style="--i:${i};--fill:${fillOf(r)}%" title="${esc(`${r.name}: ${WORD[r.state]}`)}"><i class="gz-fill"></i><span class="gz-mark">${MARK[r.state]}</span><span class="gz-name">${esc(r.name)}</span><span class="gz-n">${countOf(r)}</span></span>${r.id === openId && (nextIn(r) || r.state === 'empty') ? `<span class="gz-next" style="--i:${i}">${nextIn(r) ? `next: ${esc(nextIn(r))}` : 'nothing in it yet'}</span>` : ''}`).join('')}</span>`;
}
// Phones have no sidebar on screen: the same gauge as one strip at the top of Forecast → Today. The open
// bucket takes the room (name, count, level); the others are a mark each, in order.
export function stripHtml() {
  if (!hasBuckets()) return '';
  const { rows, openId } = frame();
  return `<a class="bk-strip" href="#buckets" aria-label="${esc(spoken(rows))}">${rows.map((r) => (r.id === openId
    ? `<span class="bs-seg on ${r.state}${r.timing ? ' timing' : ''}${lit(r.id)}" style="--fill:${fillOf(r)}%"><i class="bs-fill"></i><span class="bs-mark">${MARK[r.state]}</span><b class="bs-name">${esc(r.name)}</b><span class="bs-n">${countOf(r)}</span></span>`
    : `<span class="bs-seg ${r.state}${r.timing ? ' timing' : ''}${lit(r.id)}"><span class="bs-mark">${MARK[r.state]}</span></span>`)).join('')}</a>`;
}

// ---------- the structure: buckets and their lines (put away, never deleted) ----------
const nextSort = (list) => Math.max(-1, ...list.map((x) => x.sort || 0)) + 1;
export async function addBucket(name) {
  const [row] = await run(sb.from('day_buckets').insert({ name: String(name).trim().slice(0, 60), kind: 'lines', sort: nextSort(liveBuckets().filter((b) => b.kind !== 'rest')) }).select());
  (db.dayBuckets = db.dayBuckets || []).push(row);
  app.render();
  return row;
}
export async function patchBucket(b, fields) {
  const [row] = await run(sb.from('day_buckets').update(fields).eq('id', b.id).select());
  Object.assign(byId(db.dayBuckets, b.id) || b, row);
  if (fields.six) db.dayBuckets.forEach((x) => { if (x.id !== b.id) x.six = false; }); // the database keeps it to one
  app.render();
}
export async function moveBucket(b, dir) {
  const list = liveBuckets().filter((x) => x.kind !== 'rest');
  const i = list.findIndex((x) => x.id === b.id); const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  list.forEach((x, k) => { x.want = k; });
  const moved = list.filter((x) => x.sort !== x.want);
  moved.forEach((x) => { x.sort = x.want; });
  list.forEach((x) => { delete x.want; });
  app.render();
  await Promise.all(moved.map((x) => run(sb.from('day_buckets').update({ sort: x.sort }).eq('id', x.id).select())));
}
// The four to start from.
export async function setUpBuckets() {
  const rows = await run(sb.from('day_buckets').insert(R.DEFAULT_BUCKETS.map((b, i) => ({ name: b.name, kind: b.kind, six: !!b.six, sort: i }))).select());
  db.dayBuckets = [...(db.dayBuckets || []), ...rows];
  app.render();
}
export async function addLabel(b, title, every, key = todayKey()) {
  const [row] = await run(sb.from('day_bucket_lines').insert({ bucket_id: b.id, kind: 'label', title: String(title).trim().slice(0, 200), day: every ? null : key, sort: nextSort(liveLines().filter((l) => l.bucket_id === b.id)) }).select());
  (db.bucketLines = db.bucketLines || []).push(row);
  app.render();
  return row;
}
export async function addDailyLines(b, tasks) {
  let sort = nextSort(liveLines().filter((l) => l.bucket_id === b.id));
  const rows = await run(sb.from('day_bucket_lines').insert(tasks.map((t) => ({ bucket_id: b.id, kind: 'daily', task_id: t.id, sort: sort++ }))).select());
  (db.bucketLines = db.bucketLines || []).push(...rows);
  app.render();
  return rows;
}
export async function moveLine(l, bucketId) {
  const [row] = await run(sb.from('day_bucket_lines').update({ bucket_id: bucketId, sort: nextSort(liveLines().filter((x) => x.bucket_id === bucketId)) }).eq('id', l.id).select());
  Object.assign(byId(db.bucketLines, l.id) || l, row);
  app.render();
}
export async function putAwayLine(l, away = true) {
  const [row] = await run(sb.from('day_bucket_lines').update({ archived_at: away ? new Date().toISOString() : null }).eq('id', l.id).select());
  const mine = byId(db.bucketLines, l.id);
  if (mine) Object.assign(mine, row); else db.bucketLines.push(row);
  app.render();
}
