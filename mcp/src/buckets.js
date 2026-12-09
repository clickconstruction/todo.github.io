// Day buckets for agents: today as a row of buckets, each pouring into the next. The same rows and the same
// gate as the app (js/buckets.js, js/bucket-rules.js): the structure is day_buckets and day_bucket_lines,
// what belongs to the day is daily_reviews.buckets, changed through the database's bucket_* functions.
// One thing the app counts that this does not: a daily parked by an on-hold tag is still listed here.
import { gate, recordOf, sameRecord, minutesNow, sixBucket, history, tallyLine, DEFAULT_BUCKETS } from '../../js/bucket-rules.js';
import { onDay, isCheck, back } from '../../js/daily-rules.js';

const SIX = 6;
const WORD = { full: 'full', skipped: 'not today', open: 'filling', empty: 'nothing in it yet', waiting: 'after the open one', rest: 'open', later: 'after the buckets' };
const ACTIONS = ['status', 'setup', 'add_bucket', 'rename_bucket', 'move_bucket', 'put_away_bucket', 'bring_back_bucket', 'time_goal', 'six_lands_here',
  'add_label', 'add_daily', 'add_card', 'move_line', 'take_out', 'tick', 'untick', 'not_today', 'take_back', 'minutes', 'add_minutes', 'start_timer', 'stop_timer', 'carry', 'undo_carry'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const inList = (ids) => `in.(${ids.map((id) => `"${id}"`).join(',')})`;
const bySort = (a, b) => ((a.sort || 0) - (b.sort || 0)) || String(a.created_at || '').localeCompare(String(b.created_at || ''));
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

export function bucketsTools({ localDate, zonedToIso }) {
  // The day as the app draws it: every bucket in order with its lines, its state and its count.
  async function read(api, today) {
    const [all, lines, reviews] = await Promise.all([
      api.q(`day_buckets?${api.u}&select=*`),
      api.q(`day_bucket_lines?${api.u}&archived_at=is.null&or=(day.is.null,day.eq.${today})&select=*`),
      api.q(`daily_reviews?${api.u}&day=gte.${back(today, 7)}&day=lte.${today}&select=*`),
    ]);
    const live = all.filter((b) => !b.archived_at).sort((a, b) => ((a.kind === 'rest') - (b.kind === 'rest')) || bySort(a, b));
    const row = reviews.find((r) => r.day === today) || null;
    const bag = { of: {}, ticked: [], skipped: {}, minutes: {}, timing: {}, record: {}, carried_lines: [], lines_carried_at: null, ...((row && row.buckets) || {}) };
    const focus = (row && Array.isArray(row.focus) ? row.focus : []).filter((id) => UUID.test(id));
    const dailyIds = lines.filter((l) => l.kind === 'daily').map((l) => l.task_id);
    const ids = [...new Set([...focus, ...dailyIds])];
    const [tasks, ticks] = await Promise.all([
      ids.length ? api.q(`tasks?${api.u}&id=${inList(ids)}&select=id,title,daily,completed_at,dropped_at,project_id,due_at,planned_at`) : [],
      dailyIds.length ? api.q(`daily_ticks?${api.u}&day=eq.${today}&state=eq.done&task_id=${inList(dailyIds)}&select=task_id`) : [],
    ]);
    const task = new Map(tasks.map((t) => [t.id, t]));
    const ticked = new Set(ticks.map((x) => x.task_id));
    const carried = new Set((row && row.carried) || []);
    const landing = sixBucket(live);
    const bucketOf = (id) => live.find((b) => b.kind !== 'rest' && b.id === bag.of[id]) || landing;
    const at = Date.now();
    const list = live.map((b) => {
      const mine = [];
      if (b.kind !== 'rest') {
        lines.filter((l) => l.bucket_id === b.id).sort(bySort).forEach((l) => {
          if (l.kind === 'daily') {
            const t = task.get(l.task_id);
            if (!t || !t.daily || t.completed_at || t.dropped_at || isCheck(t.daily) || !onDay(t.daily, today)) return; // not asked for today
            mine.push({ kind: 'daily', id: l.id, task: t.id, title: t.title, ticked: ticked.has(t.id) });
          } else mine.push({ kind: 'label', id: l.id, title: l.title, ticked: bag.ticked.includes(l.id), every_day: !l.day || undefined, from_yesterday: !!l.carried_from || undefined });
        });
        focus.forEach((id) => {
          const t = task.get(id);
          if (!t || (bucketOf(id) || {}).id !== b.id) return;
          mine.push({ kind: 'card', id: t.id, title: t.title, ticked: !!t.completed_at, off: (!!t.dropped_at && !t.completed_at) || undefined, from_yesterday: carried.has(id) || undefined });
        });
      }
      return { id: b.id, name: b.name, kind: b.kind, skipped: !!bag.skipped[b.id], lines: mine, bucket: b, goal: b.kind === 'rest' ? 0 : b.minutes || 0, minutes: minutesNow(bag.minutes[b.id], b.minutes ? bag.timing[b.id] : null, at) };
    });
    const g = gate(list, 'nudge');
    return { all, live, lines, reviews, row, bag, focus, task, list, g };
  }
  function shape(st, today) {
    const { g, list, bag, all, reviews } = st;
    const records = {};
    reviews.forEach((r) => { if (r.day !== today && r.buckets && r.buckets.record && Object.keys(r.buckets.record).length) records[r.day] = r.buckets.record; });
    const days = Array.from({ length: 7 }, (_, i) => back(today, 7 - i));
    const open = g.rows.find((r) => r.id === g.openId);
    const left = open ? list.find((b) => b.id === open.id).lines.filter((l) => !l.ticked && !l.off) : [];
    return {
      day: today, through: g.through,
      open: open ? { id: open.id, name: open.name, next: left.length ? left[0].title : undefined } : undefined,
      buckets: g.rows.map((r, i) => {
        const b = list[i];
        if (r.kind === 'rest') return { id: r.id, name: r.name, rest: true, state: WORD[r.state] };
        return {
          id: r.id, name: r.name, state: WORD[r.state], count: `${r.done} of ${r.total}`,
          time: r.goal ? { minutes: r.minutes, goal: r.goal, timer_running: !!bag.timing[r.id] || undefined, filled_by_time: r.by === 'minutes' || undefined } : undefined,
          six_lands_here: b.bucket.six || undefined,
          last_days: tallyLine(history(records, r.id, days)) || undefined,
          lines: b.lines.map((l) => ({ ...l, off: undefined, dropped: l.off })),
        };
      }),
      put_away: all.filter((b) => b.archived_at && b.kind !== 'rest').map((b) => ({ id: b.id, name: b.name })),
      note: g.through ? 'Through today’s buckets: the rest of the lists is open.'
        : open ? `The day points at “${open.name}”. The order is a nudge, not a lock: anything can be ticked ahead, and “not_today” sets the open bucket aside.` : undefined,
    };
  }

  return [{
    name: 'day_buckets',
    description: `Day buckets: today as a row of buckets, each pouring into the next (for example "Keep me level", "Must happen today", "Move one project", then the rest of the lists). A bucket holds lines: dailies (the same checkbox as dailies / Forecast → Today), labels (plain lines with a tick, for today only or every day) and cards picked for today (the same list as six). A bucket is full when every line asked of it today is ticked, or, when it has a time goal, when the minutes spent in it today reach the goal, whichever comes first. The first bucket that is neither full nor set aside is the open one: the day points at it. The order is a nudge, not a lock: later buckets can be ticked, and nothing else in the app is ever blocked.
actions: status (default: every bucket with its state, count, minutes and lines, and which one is open) · setup (the four to start from, when there are none) · add_bucket {name} · rename_bucket {bucket, name} · move_bucket {bucket, to: up|down|a position} · put_away_bucket {bucket} · bring_back_bucket {bucket} (nothing is deleted) · time_goal {bucket, minutes: 1–600, 0 takes it off} · six_lands_here {bucket} (where a card with no bucket of its own sits)
· add_label {bucket, title, every_day?} · add_daily {bucket, id: a daily action (dailies set makes one)} · add_card {bucket, ids} (onto today's list, six at most, planned today, in that bucket) · move_line {line or id or title, bucket} · take_out {line or title} (a label is put away; a daily stays in Today; a card comes off the day with six remove)
· tick / untick {line or title} (a label or a daily; a card is finished with complete_task) · not_today {bucket} (set aside for today: recorded as skipped, never as full) · take_back {bucket}
· minutes {bucket, minutes} (write today's total down) · add_minutes {bucket, minutes} · start_timer {bucket} · stop_timer {bucket} (one timer runs at a time; a stopped one keeps its whole minutes)
· carry (yesterday's unticked one-off labels come over once, and carried cards keep their bucket; the app does this when today is first opened) · undo_carry.
bucket is an id or the bucket's exact name. Unfinished cards carry over every day as in six; a one-off label carries once.`,
    inputSchema: { type: 'object', properties: {
      action: { type: 'string', enum: ACTIONS, default: 'status' },
      bucket: { type: 'string', description: 'a bucket id, or its exact name' },
      name: { type: 'string' }, title: { type: 'string' },
      line: { type: 'string', description: 'a line id from status (a label or a daily line)' },
      id: { type: 'string', description: 'add_daily: the daily action; move_line: a card on today\'s list' },
      ids: { type: 'array', items: { type: 'string' }, description: 'add_card: cards to pick for today' },
      every_day: { type: 'boolean', description: 'add_label: back every morning (default: today only)' },
      minutes: { type: 'integer' },
      to: { type: 'string', description: 'move_bucket: up, down or a position (1 = first)' },
    } },
    async run(api, a) {
      const action = a.action || 'status';
      if (!ACTIONS.includes(action)) throw new Error(`action is one of: ${ACTIONS.join(', ')}`);
      const today = localDate(new Date().toISOString(), api.tz);
      const rpc = (name, body) => api.q(`rpc/${name}`, { method: 'POST', body: { p_day: today, ...body, owner: api.userId } });
      const patch = (table, id, body) => api.q(`${table}?${api.u}&id=eq.${id}`, { method: 'PATCH', prefer: 'return=representation', body });
      let st = await read(api, today);
      const lined = () => st.live.filter((b) => b.kind !== 'rest');
      const nextSort = (rows) => Math.max(-1, ...rows.map((x) => x.sort || 0)) + 1;
      // A bucket by id or exact name; `any` also looks among the ones put away.
      const bucket = (any = false) => {
        const key = String(a.bucket || '').trim();
        if (!key) throw new Error('bucket is required: an id or a name from status.');
        const pool = any ? st.all : st.live;
        const hits = pool.filter((b) => b.id === key.toLowerCase() || same(b.name, key));
        if (hits.length !== 1) throw new Error(hits.length ? `More than one bucket is called "${key}". Pass its id.` : `No bucket like "${key}".${any ? '' : ' status lists them.'}`);
        return hits[0];
      };
      const holdsLines = (b) => { if (b.kind === 'rest') throw new Error('The rest of the lists holds nothing of its own.'); return b; };
      // A line of today by its id, a card's id, or its exact title.
      const line = () => {
        const key = String(a.line || a.id || '').trim().toLowerCase();
        const title = String(a.title || '').trim();
        if (!key && !title) throw new Error('line (an id from status) or title is required.');
        const hits = st.list.flatMap((b) => b.lines.map((l) => ({ ...l, bucket: b }))).filter((l) => (key ? l.id === key || l.task === key : same(l.title, title)));
        if (hits.length !== 1) throw new Error(hits.length ? `More than one line is called "${title}". Pass its id.` : 'No line like that in today’s buckets. status lists them.');
        return hits[0];
      };
      const minutesOf = (n) => { const v = Number(n); if (!Number.isInteger(v) || v < 0) throw new Error('minutes is a whole number.'); return v; };
      const timed = (b) => { if (!b.minutes) throw new Error(`“${b.name}” has no time goal. time_goal sets one.`); return b; };
      let said;

      if (action === 'setup') {
        if (st.live.length) throw new Error('There are buckets already. add_bucket makes another.');
        await api.q('day_buckets', { method: 'POST', body: DEFAULT_BUCKETS.map((b, i) => ({ user_id: api.userId, name: b.name, kind: b.kind, six: !!b.six, sort: i })) });
      }
      if (action === 'add_bucket') {
        const name = String(a.name || '').trim();
        if (!name) throw new Error('name is required.');
        await api.q('day_buckets', { method: 'POST', body: { user_id: api.userId, name: name.slice(0, 60), kind: 'lines', sort: nextSort(lined()) } });
      }
      if (action === 'rename_bucket') {
        const name = String(a.name || '').trim();
        if (!name) throw new Error('name is required.');
        await patch('day_buckets', bucket().id, { name: name.slice(0, 60) });
      }
      if (action === 'move_bucket') {
        const b = holdsLines(bucket());
        const order = lined();
        const i = order.findIndex((x) => x.id === b.id);
        const to = String(a.to || '').toLowerCase();
        const j = to === 'up' ? i - 1 : to === 'down' ? i + 1 : /^\d+$/.test(to) ? Number(to) - 1 : NaN;
        if (!(j >= 0 && j < order.length)) throw new Error(`to is up, down or a position from 1 to ${order.length}.`);
        order.splice(j, 0, ...order.splice(i, 1));
        const moved = order.map((x, k) => ({ x, k })).filter(({ x, k }) => x.sort !== k);
        await Promise.all(moved.map(({ x, k }) => patch('day_buckets', x.id, { sort: k })));
      }
      if (action === 'put_away_bucket') await patch('day_buckets', holdsLines(bucket()).id, { archived_at: new Date().toISOString() });
      if (action === 'bring_back_bucket') { const b = bucket(true); if (!b.archived_at) throw new Error(`“${b.name}” is not put away.`); await patch('day_buckets', b.id, { archived_at: null }); }
      if (action === 'time_goal') {
        const b = holdsLines(bucket());
        const n = minutesOf(a.minutes);
        if (n > 600) throw new Error('A time goal is 1 to 600 minutes; 0 takes it off.');
        await patch('day_buckets', b.id, { minutes: n || null });
        said = n ? `“${b.name}” is also full at ${n} minutes today.` : `“${b.name}” fills by its ticks only.`;
      }
      if (action === 'six_lands_here') await patch('day_buckets', holdsLines(bucket()).id, { six: true });

      if (action === 'add_label') {
        const b = holdsLines(bucket());
        const title = String(a.title || '').trim();
        if (!title) throw new Error('title is required.');
        await api.q('day_bucket_lines', { method: 'POST', body: { user_id: api.userId, bucket_id: b.id, kind: 'label', title: title.slice(0, 200), day: a.every_day ? null : today, sort: nextSort(st.lines.filter((l) => l.bucket_id === b.id)) } });
      }
      if (action === 'add_daily') {
        const b = holdsLines(bucket());
        const t = await api.task(a.id);
        if (!t.daily || isCheck(t.daily) || t.completed_at || t.dropped_at) throw new Error(`"${t.title}" is not a daily action. dailies set makes it one.`);
        await api.q('day_bucket_lines', { method: 'POST', body: { user_id: api.userId, bucket_id: b.id, kind: 'daily', task_id: t.id, sort: nextSort(st.lines.filter((l) => l.bucket_id === b.id)) } });
      }
      if (action === 'add_card') {
        const b = holdsLines(bucket());
        const ids = [...new Set((a.ids || (a.id ? [a.id] : [])).map((x) => String(x).toLowerCase()))];
        if (!ids.length) throw new Error('Pass ids to add.');
        const fresh = ids.filter((x) => !st.focus.includes(x));
        if (st.focus.length + fresh.length > SIX) throw new Error(`Six cards is the day’s limit: today has ${st.focus.length} and ${fresh.length} more would make ${st.focus.length + fresh.length}. Finish one or take one off (six remove) first.`);
        const cards = fresh.length ? await api.q(`tasks?${api.u}&id=${inList(fresh.map((x) => { if (!UUID.test(x)) throw new Error('ids are card ids.'); return x; }))}&select=id,title,completed_at,dropped_at,planned_at,daily`) : [];
        if (cards.length !== fresh.length) throw new Error('Task not found');
        const shut = cards.find((t) => t.completed_at || t.dropped_at || t.daily);
        if (shut) throw new Error(`"${shut.title}" is ${shut.daily ? 'a daily: add_daily puts it in a bucket' : 'not open'}.`);
        // On the day's list means planned for that day, as in six.
        const off = cards.filter((t) => !t.planned_at || t.planned_at < zonedToIso(today, 0, api.tz) || t.planned_at >= zonedToIso(today, 24, api.tz));
        if (off.length) await api.q(`tasks?${api.u}&id=${inList(off.map((t) => t.id))}`, { method: 'PATCH', body: { planned_at: zonedToIso(today, api.hours.planned, api.tz) } });
        await rpc('bucket_place', { p_tasks: ids, p_bucket: b.id }); // makes the day's row when there is none
        if (fresh.length) await api.q(`daily_reviews?${api.u}&day=eq.${today}`, { method: 'PATCH', body: { focus: [...st.focus, ...fresh] } });
      }
      if (action === 'move_line') {
        const b = holdsLines(bucket());
        const l = line();
        if (l.kind === 'card') await rpc('bucket_place', { p_tasks: [l.id], p_bucket: b.id });
        else await patch('day_bucket_lines', l.id, { bucket_id: b.id, sort: nextSort(st.lines.filter((x) => x.bucket_id === b.id)) });
      }
      if (action === 'take_out') {
        const l = line();
        if (l.kind === 'card') throw new Error('A card comes off today’s list with six remove, and is finished with complete_task.');
        await patch('day_bucket_lines', l.id, { archived_at: new Date().toISOString() });
        said = l.kind === 'daily' ? 'Out of the buckets; it is still a daily in Today.' : 'The label is put away.';
      }
      if (action === 'tick' || action === 'untick') {
        const l = line();
        const on = action === 'tick';
        if (l.kind === 'card') throw new Error(on ? 'A card is finished with complete_task.' : 'A finished card is reopened with update_task.');
        if (l.kind === 'label') await rpc('bucket_tick', { p_line: l.id, p_on: on });
        else { // a daily: its tick for the day, kept as cleared when taken back
          const [cur] = await api.q(`daily_ticks?${api.u}&task_id=eq.${l.task}&day=eq.${today}&select=id,state`);
          const state = on ? 'done' : 'cleared';
          if (cur) { if (cur.state !== state) await api.q(`daily_ticks?${api.u}&id=eq.${cur.id}`, { method: 'PATCH', body: { state } }); }
          else if (on) await api.q('daily_ticks', { method: 'POST', body: { user_id: api.userId, task_id: l.task, day: today } });
        }
        const open = st.g.rows.find((r) => r.id === st.g.openId);
        if (on && open && open.kind !== 'rest' && l.bucket.id !== open.id && st.g.rows.find((r) => r.id === l.bucket.id).state === 'waiting') said = `Ticked ahead of its turn: “${open.name}” is still the open bucket.`;
      }
      if (action === 'not_today') await rpc('bucket_skip', { p_bucket: holdsLines(bucket()).id, p_on: true });
      if (action === 'take_back') await rpc('bucket_skip', { p_bucket: holdsLines(bucket()).id, p_on: false });
      if (action === 'minutes') { const n = minutesOf(a.minutes); if (n > 1440) throw new Error('A day has 1440 minutes.'); await rpc('bucket_minutes', { p_bucket: timed(holdsLines(bucket())).id, p_minutes: n }); }
      if (action === 'add_minutes') {
        const b = timed(holdsLines(bucket()));
        const n = minutesOf(a.minutes);
        const now = st.g.rows.find((r) => r.id === b.id).minutes; // with what a running timer has counted: writing the total down stops it
        await rpc('bucket_minutes', { p_bucket: b.id, p_minutes: Math.min(1440, now + n) });
      }
      if (action === 'start_timer') await rpc('bucket_timer', { p_bucket: timed(holdsLines(bucket())).id, p_on: true });
      if (action === 'stop_timer') await rpc('bucket_timer', { p_bucket: timed(holdsLines(bucket())).id, p_on: false });
      if (action === 'carry') {
        if (!(st.row && st.row.carried_at)) {
          const r = await api.q('rpc/six_carry', { method: 'POST', body: { p_day: today, owner: api.userId } });
          const ids = ((r && r.carried) || []).filter((x) => UUID.test(x));
          const cards = ids.length ? await api.q(`tasks?${api.u}&id=${inList(ids)}&select=id,planned_at`) : [];
          const off = cards.filter((t) => !t.planned_at || t.planned_at < zonedToIso(today, 0, api.tz) || t.planned_at >= zonedToIso(today, 24, api.tz));
          if (off.length) await api.q(`tasks?${api.u}&id=${inList(off.map((t) => t.id))}`, { method: 'PATCH', body: { planned_at: zonedToIso(today, api.hours.planned, api.tz) } });
        }
        await rpc('bucket_carry', {});
      }
      if (action === 'undo_carry') { await api.q('rpc/six_uncarry', { method: 'POST', body: { p_day: today, owner: api.userId } }); await rpc('bucket_uncarry', {}); }

      if (action !== 'status') {
        st = await read(api, today);
        // How the day stands now, on the day's row (the app writes the same record when it is open).
        const rec = recordOf(st.g.rows);
        if (lined().length && !sameRecord(rec, st.bag.record)) await rpc('bucket_record', { p_record: rec });
      }
      if (!st.live.length) return { day: today, buckets: [], note: 'No buckets yet. setup makes the four to start from: "Keep me level", "Must happen today", "Move one project" and "Everything else".' };
      const out = shape(st, today);
      return said ? { ...out, said } : out;
    },
  }];
}
