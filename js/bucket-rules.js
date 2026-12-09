// Day buckets: the gate. A day is an ordered row of buckets, each pouring into the next. No imports, so the
// MCP Worker can share it (as it shares js/daily-rules.js).
//
// A bucket is full when every line asked of it today is ticked, or, when it has a time goal (`goal`
// minutes), when the minutes spent in it today reach the goal: whichever comes first (Robert asked for the
// minutes, 2026-12-09). The first bucket that is neither full nor skipped is the open one: the day points at it. "Not today" skips the open bucket: it is recorded as
// skipped, never as full, and the next one opens. A bucket with no lines today and no time goal is not
// full either: there is nothing to finish, so it waits for a line or for "Not today". The last bucket (kind 'rest') is the rest of
// the lists: it has no lines, is never full, and is open once everything above it is full or skipped.
//
// Two ways to hold the order (Robert chose the nudge, 2026-12-09):
//   'nudge' (the default): the buckets after the open one wait their turn but can be ticked. One filled
//           ahead reads full at once; the open one stays the first that is not full, and the app says so.
//   'lock':  the buckets after the open one are locked on the buckets page. Ticks made anywhere else still
//           count, so a locked bucket can show "1 of 3"; it is passed at once if it is already full.

// buckets: [{ id, name, kind: 'lines' | 'rest', skipped: bool, lines: [{ ticked: bool, off?: bool }],
//             goal?: minutes that fill it, minutes?: minutes spent today }], in order.
// A line that is `off` (a dropped card) is not asked for: it counts neither as done nor as left.
// → { rows: [{ id, name, kind, state, done, total, goal, minutes, by }], openId, through }
//   by: how a full bucket was filled, 'ticks' or 'minutes' (ticks when both); null when it is not full
//   state: 'full' | 'skipped' | 'open' | 'empty' | 'waiting' (nudge: after the open one) | 'locked' (lock: the same)
//          | 'rest' (the rest bucket, reached) | 'later' (the rest bucket, not yet)
export function gate(buckets, mode = 'nudge') {
  let openId = null;
  let passed = true; // everything so far is full or skipped
  const rows = (buckets || []).map((b) => {
    const asked = (b.lines || []).filter((l) => !l.off);
    const total = asked.length;
    const done = asked.filter((l) => l.ticked).length;
    const goal = b.kind !== 'rest' && b.goal > 0 ? Math.round(b.goal) : 0;
    const minutes = goal ? Math.max(0, Math.floor(b.minutes || 0)) : 0;
    const byTicks = total > 0 && done === total;
    const full = byTicks || (goal > 0 && minutes >= goal);
    let state;
    if (b.kind === 'rest') { state = passed ? 'rest' : 'later'; if (passed && openId === null) openId = b.id; passed = false; }
    else if (!passed && mode === 'lock') state = 'locked';
    else if (full) state = 'full';
    else if (b.skipped) state = 'skipped';
    else if (!passed) state = 'waiting';
    else { state = total || goal ? 'open' : 'empty'; openId = b.id; passed = false; }
    return { id: b.id, name: b.name, kind: b.kind === 'rest' ? 'rest' : 'lines', state, done, total, goal, minutes, by: state === 'full' ? (byTicks ? 'ticks' : 'minutes') : null };
  });
  // A skipped bucket whose lines all got ticked later is full: it was filled, and the record says so.
  // The rest is reached only when every bucket above it is full or skipped, in either mode.
  const through = rows.some((r) => r.state === 'rest');
  return { rows, openId, through };
}

// May a line of this bucket be ticked on the buckets page? Not while it is locked.
export const canTick = (state) => state === 'open' || state === 'full' || state === 'skipped' || state === 'empty' || state === 'waiting';

// The day's record: one entry per bucket with lines. A day says of each bucket that it was full, skipped
// or left open (waiting, locked, empty and still filling all read "open": it was not finished).
export function recordOf(rows) {
  const out = {};
  (rows || []).forEach((r) => {
    if (r.kind === 'rest') return;
    out[r.id] = { name: r.name, state: r.state === 'full' ? 'full' : r.state === 'skipped' ? 'skipped' : 'open', done: r.done, total: r.total };
    if (r.goal) Object.assign(out[r.id], { minutes: r.minutes, goal: r.goal }, r.by ? { by: r.by } : {});
  });
  return out;
}
// The same record, whatever order its keys come in (the database's jsonb keeps its own order).
const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.keys(v).sort().reduce((o, k) => { o[k] = canon(v[k]); return o; }, {}) : v);
export const sameRecord = (a, b) => JSON.stringify(canon(a || {})) === JSON.stringify(canon(b || {}));

// One bucket over the days before today: [{ day, state: 'full' | 'skipped' | 'open' | 'none' }], oldest first.
// records: { 'YYYY-MM-DD': record } ; days: the day keys to look at, oldest first.
export const history = (records, bucketId, days) => days.map((day) => { const r = (records[day] || {})[bucketId]; return { day, state: r ? r.state : 'none' }; });
// "full 5 of the last 7 days", counting only days that have a record; '' when there is none yet.
export function tallyLine(hist) {
  const kept = hist.filter((d) => d.state !== 'none');
  if (!kept.length) return '';
  const full = kept.filter((d) => d.state === 'full').length;
  const skipped = kept.filter((d) => d.state === 'skipped').length;
  return `full ${full} of the last ${kept.length} day${kept.length === 1 ? '' : 's'}${skipped ? ` · skipped ${skipped}` : ''}`;
}

// Minutes spent in a bucket today: what is written down, plus the run of a timer that is going.
// logged: minutes; since: ISO time the timer was started, or null; now: ms.
export const minutesNow = (logged, since, now) => Math.max(0, Math.floor(logged || 0)) + (since ? Math.max(0, Math.floor((now - Date.parse(since)) / 60000)) : 0);
// "25 of 45 min"
export const minutesLine = (r) => `${Math.min(r.minutes, 5999)} of ${r.goal} min`;

// Where a card with no bucket of its own lands: the bucket marked for Six's cards, else the first with lines.
export const sixBucket = (buckets) => (buckets || []).find((b) => b.kind !== 'rest' && b.six) || (buckets || []).find((b) => b.kind !== 'rest') || null;

// The day's cards in bucket order (so Six's "first, then second" agrees with the buckets), each bucket's
// cards keeping the order they had. focus: [task ids]; of: { task id: bucket id }; buckets: in order.
export function groupFocus(focus, of, buckets) {
  const fallback = sixBucket(buckets);
  const place = (id) => { const i = (buckets || []).findIndex((b) => b.kind !== 'rest' && b.id === (of || {})[id]); return i >= 0 ? i : fallback ? buckets.indexOf(fallback) : 0; };
  return (focus || []).map((id, i) => ({ id, i, p: place(id) })).sort((a, b) => a.p - b.p || a.i - b.i).map((x) => x.id);
}

export const DEFAULT_BUCKETS = [
  { name: 'Keep me level', kind: 'lines' },
  { name: 'Must happen today', kind: 'lines', six: true },
  { name: 'Move one project', kind: 'lines' },
  { name: 'Everything else', kind: 'rest' },
];
