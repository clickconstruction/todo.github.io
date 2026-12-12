// Today's buckets: the page behind the sidebar's gauge. Each bucket is a step further in than the one
// above, and pours into the next when it is full. Tick its lines (a daily, a label, a card), add to it, and
// say "Not today" to the open one. The order is a nudge (GATE in js/buckets.js): a later bucket waits its
// turn but can be ticked, and a tick made ahead lights the open bucket and says once which one is still
// open. Under 'lock' the later buckets' ticks are refused instead. Adding, renaming and ordering are never
// held back. Model and rules: js/buckets.js, js/bucket-rules.js.
import { db, app, sb, run, esc, byId, isOpen, toast, ask, taskSort, $ } from '../state.js';
import { setCompleted } from '../data.js';
import { isDaily, isCheck, tickDaily, summary, tierLabel } from '../dailies.js';
import { isOverdue, isDueToday, fmtDate, startOfToday, addDays } from '../dates.js';
import { dayKey } from '../daily-rules.js';
import { titleHtml } from '../rows.js';
import { canTick, minutesLine } from '../bucket-rules.js';
import { SIX, listOf, addMany, createAndAdd, setList } from './six.js';
import { openSixPicker } from '../six-picker.js';
import * as B from '../buckets.js';

const dayOf = (key) => new Date(`${key}T12:00:00`);
const projName = (t) => (t.project_id ? (byId(db.projects, t.project_id) || {}).name || '' : t.in_inbox ? 'Inbox' : '');
const DOT = { full: 'done', skipped: 'skip', open: 'open', none: 'off' };
const DOT_WORD = { full: 'full', skipped: 'skipped', open: 'left open', none: 'no record' };

// ---------- a line ----------
function lineHtml(l, r) {
  const locked = !canTick(r.state);
  const why = locked ? ' aria-disabled="true" title="Locked until the bucket above is full or set aside for today"' : ''; // still pressable: a press says why
  const off = `<button type="button" class="bk-x" data-bk="line" data-kind="${l.kind}" data-id="${l.id}" aria-label="Move or take out “${esc(l.title)}”">⋯</button>`;
  if (l.kind === 'card') {
    const t = l.task;
    const chips = [projName(t) && `<span class="chip">${esc(projName(t))}</span>`, t.due_at && isOpen(t) && `<span class="chip red">${isOverdue(t) ? 'overdue' : isDueToday(t) ? 'due today' : `due ${esc(fmtDate(t.due_at))}`}</span>`, l.carried && '<span class="chip">from yesterday</span>', t.estimate_minutes && `<span class="chip">${t.estimate_minutes} min</span>`, l.off && '<span class="chip">dropped</span>'].filter(Boolean).join('');
    return `<li class="bk-line card ${l.ticked ? 'done' : ''} ${l.off ? 'dropped' : ''}" data-bk-line="${l.id}">
      <button type="button" class="check ${l.ticked ? 'done' : l.off ? 'dropped' : isOverdue(t) ? 'overdue' : t.flagged ? 'flagged' : ''}" data-bk="tick" data-kind="card" data-id="${l.id}" aria-pressed="${l.ticked}" aria-label="${l.ticked ? 'Done; tap to reopen' : `Done: ${esc(l.title)}`}"${l.off ? ' disabled' : why}>${l.off ? '✕' : '✓'}</button>
      <div class="row-main" data-task="${t.id}"><div class="row-title">${titleHtml(t.title)}</div><div class="row-meta"><span class="bk-kind">card</span>${chips}</div></div>${off}</li>`;
  }
  const meta = l.kind === 'daily'
    ? `<span class="bk-kind">daily</span>${summary(l.task) ? `<span>${esc(summary(l.task))}</span>` : ''}`
    : `<span class="bk-kind">label</span><span>${l.every ? 'every day' : 'today only'}</span>${l.carried ? '<span class="chip">from yesterday</span>' : ''}`;
  return `<li class="bk-line ${l.kind} ${l.ticked ? 'done' : ''}" data-bk-line="${l.id}">
    <button type="button" class="dly-box ${l.ticked ? 'on' : ''}" data-bk="tick" data-kind="${l.kind}" data-id="${l.id}" aria-pressed="${l.ticked}" aria-label="${l.ticked ? 'Un-tick' : 'Tick'} “${esc(l.title)}” for today"${why}>✓</button>
    <div class="row-main"${l.kind === 'daily' ? ` data-task="${l.task.id}"` : ''}><div class="row-title">${esc(l.title)}</div><div class="row-meta">${meta}</div></div>${off}</li>`;
}

// ---------- a bucket ----------
function historyHtml(r, key) {
  const { hist, line } = B.historyOf(r.id, key);
  if (!line) return '';
  return `<p class="bk-hist" title="The seven days before today, oldest first"><span class="bk-dots" role="img" aria-label="${esc(hist.map((d) => `${dayOf(d.day).toLocaleDateString(undefined, { weekday: 'short' })} ${DOT_WORD[d.state]}`).join(', '))}">${hist.map((d) => `<i class="bk-dot ${DOT[d.state]}"></i>`).join('')}</span><span>${esc(line)}</span></p>`;
}
function menuHtml(r, i, n) {
  const b = r.bucket;
  return `<details class="head-menu bk-menu"><summary class="icon-btn" aria-label="More for ${esc(r.name)}">⋯</summary><div class="menu">
    <button type="button" data-bk="rename" data-bucket="${r.id}">Rename</button>
    <button type="button" data-bk="goal" data-bucket="${r.id}">${b.minutes ? `Time goal: ${b.minutes} min` : 'Time goal…'}<span class="hint">${b.minutes ? 'Change it, or take it off' : 'Minutes that fill it too, as well as its ticks'}</span></button>
    <button type="button" data-bk="up" data-bucket="${r.id}" ${i === 0 ? 'disabled' : ''}>Move up<span class="hint">It fills before the one below</span></button>
    <button type="button" data-bk="down" data-bucket="${r.id}" ${i >= n - 1 ? 'disabled' : ''}>Move down</button>
    ${b.six ? '<span class="bk-menu-note hint">Six’s cards land here</span>' : `<button type="button" data-bk="six" data-bucket="${r.id}">Six’s cards land here<span class="hint">A card added in Six or the Daily review goes in this bucket</span></button>`}
    <button type="button" data-bk="away" data-bucket="${r.id}">Put away<span class="hint">Kept with its lines; bring it back below</span></button>
  </div></details>`;
}
function bucketHtml(r, i, st, lineCount) {
  const p = B.pouring();
  const lit = p ? (p.from === r.id ? ' poured' : p.to === r.id ? ' opening' : '') : '';
  const on = r.id === st.openId;
  const mark = `<span class="bk-mark" aria-hidden="true">${B.MARK[r.state]}</span>`;
  const above = st.rows.find((x) => x.id === st.openId);
  if (r.kind === 'rest') {
    const reached = r.state === 'rest';
    return `<section class="bk rest ${r.state}${on ? ' on' : ''}${lit}" style="--i:${i}" data-bucket="${r.id}" aria-label="${esc(`${r.name}: ${B.WORD[r.state]}`)}">
      <header class="bk-head">${mark}<h2 class="bk-name">${esc(r.name)}</h2><span class="bk-n">${reached ? 'open' : 'the rest of your lists'}</span>
        <details class="head-menu bk-menu"><summary class="icon-btn" aria-label="More for ${esc(r.name)}">⋯</summary><div class="menu"><button type="button" data-bk="rename" data-bucket="${r.id}">Rename</button></div></details></header>
      ${reached ? `<p class="bk-through">You are through today’s buckets. The rest is yours:</p><p class="bk-links"><a class="chip acc" href="#forecast">Forecast</a><a class="chip acc" href="#now">What now?</a><a class="chip acc" href="#six">Six</a><a class="chip acc" href="#inbox">Inbox</a><a class="chip acc" href="#projects">Projects</a></p>`
    : `<p class="hint bk-wait">Where the day goes once the buckets above are full or set aside. It holds nothing of its own, and it never blocks your other pages.</p>`}
    </section>`;
  }
  const locked = r.state === 'locked';
  // A time goal: the minutes spent today, a timer, a quick "+15", and the number itself to correct it.
  const time = r.goal ? `<div class="bk-time${r.timing ? ' running' : ''}">
      <button type="button" class="bk-min" data-bk="set-min" data-bucket="${r.id}" title="Correct today’s minutes" aria-label="${esc(`${minutesLine(r)}. Correct it`)}"><span aria-hidden="true">⏱</span> <b>${r.minutes}</b> of ${r.goal} min</button>
      ${r.timing ? `<button type="button" class="btn small bk-stop" data-bk="timer-stop" data-bucket="${r.id}">■ Stop · <span data-bk-clock="${esc(r.timing)}">${B.clockText(r.timing)}</span></button>` : `<button type="button" class="btn small" data-bk="timer-start" data-bucket="${r.id}">▶ ${r.minutes ? 'Go on' : 'Start'}</button>`}
      <button type="button" class="link-btn" data-bk="add-min" data-bucket="${r.id}" data-n="15">＋15 min</button>
      <span class="hint bk-time-why">${r.by === 'minutes' ? 'filled by time' : r.by === 'ticks' ? '' : r.total ? `fills at ${r.goal} min, or when every line is ticked` : `fills at ${r.goal} min`}</span></div>` : '';
  const state = r.state === 'skipped' ? '<span class="chip bk-skipchip">not today</span>' : r.state === 'full' ? `<span class="chip ok">full${r.by === 'minutes' ? ` · ${r.minutes} min` : ''}</span>` : locked || r.state === 'waiting' ? `<span class="hint bk-lockword">${locked ? 'opens ' : ''}after “${esc(above ? above.name : 'the one above')}”</span>` : '';
  const emptyWord = !r.lines.length ? `<li class="bk-none hint">${r.state === 'empty' ? 'Nothing in here today, so there is nothing to finish. Add a line, or say Not today.' : 'Nothing in here today.'}</li>` : '';
  return `<section class="bk ${r.state}${on ? ' on' : ''}${lit}" style="--i:${i};--fill:${B.fillOf(r)}%" data-bucket="${r.id}" aria-label="${esc(`${r.name}: ${B.WORD[r.state]}${r.total ? `, ${r.done} of ${r.total}` : ''}`)}">
    <header class="bk-head">${mark}<h2 class="bk-name">${esc(r.name)}</h2><span class="bk-n">${r.total ? `${r.done} of ${r.total}` : ''}</span>${state}${menuHtml(r, i, lineCount)}</header>
    <div class="bk-bar" aria-hidden="true"><i></i></div>
    ${time}
    ${historyHtml(r, st.key)}
    <ul class="bk-lines">${r.lines.map((l) => lineHtml(l, r)).join('')}${r.goal && !r.lines.length ? '' : emptyWord}</ul>
    <div class="bk-foot"><span class="bk-adds"><button type="button" class="link-btn" data-bk="add-card" data-bucket="${r.id}">＋ Card</button><button type="button" class="link-btn" data-bk="add-daily" data-bucket="${r.id}">＋ Daily</button><button type="button" class="link-btn" data-bk="add-label" data-bucket="${r.id}">＋ Label</button>${r.bucket.six && listOf(st.key).length < SIX ? `<button type="button" class="link-btn bk-suggest" data-bk="suggest" data-bucket="${r.id}" title="Cards to pick for today’s free places, each with its reason">✦ Suggest${listOf(st.key).length ? '' : ' six'}</button>` : ''}</span>
      ${on ? `<button type="button" class="btn small" data-bk="skip" data-bucket="${r.id}" title="Set this bucket aside for today. It is recorded as skipped, not full, and the next one opens.">Not today</button>` : r.state === 'skipped' ? `<button type="button" class="link-btn muted" data-bk="unskip" data-bucket="${r.id}">Take it back</button>` : ''}</div>
  </section>`;
}

// ---------- the page ----------
function mockBar() {
  if (!window.__mock || !window.__mock.jump) return '';
  const n = window.__mock.shiftDays || 0;
  return `<p class="bk-mock" data-bk-mock><b>Mock data only.</b> ${n ? `The mock’s clock is ${n} day${n === 1 ? '' : 's'} ahead: this is ${esc(new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }))}.` : 'Saved in this browser, so a reload finds the day as you left it.'}
    <button type="button" class="link-btn" data-bk="mock-tomorrow">See tomorrow morning →</button>${n ? '<button type="button" class="link-btn" data-bk="mock-back">Back to the real day</button>' : ''}<button type="button" class="link-btn muted" data-bk="mock-over">Start the mock over</button></p>`;
}
function setupHtml() {
  return `<div class="view-head"><h1 class="buckets">Today’s buckets</h1></div>
    <div class="six-empty bk-setup"><p>A day as a row of buckets, each pouring into the next: first what keeps you level, then what must happen, then one project moved, then everything else. A bucket holds dailies, cards picked for today and plain labels; the next one opens when it is full, or when you say “Not today”.</p>
    <p class="hint">${B.GATE === 'lock' ? 'Nothing else in the app is ever blocked by it.' : 'The order is a nudge, not a lock: you can tick ahead, and nothing in the app is ever blocked by it.'}</p>
    <button type="button" class="btn primary" data-bk="setup">Set up four buckets</button></div>${mockBar()}`;
}
export function viewBuckets() {
  if (!B.hasBuckets()) return setupHtml();
  const st = B.frame();
  B.ensureCarry();
  const lined = st.rows.filter((r) => r.kind !== 'rest');
  const full = lined.filter((r) => r.state === 'full').length;
  const skipped = lined.filter((r) => r.state === 'skipped').length;
  const sum = st.through ? `through${skipped ? ` · ${full} full, ${skipped} not today` : ` · all ${full} full ✓`}` : `${full} of ${lined.length} full${skipped ? ` · ${skipped} not today` : ''}`;
  const c = B.carriedToday(st.key);
  const what = [c.cards.length && `${c.cards.length} card${c.cards.length === 1 ? '' : 's'}`, c.labels.length && `${c.labels.length} label${c.labels.length === 1 ? '' : 's'}`].filter(Boolean).join(' and ');
  const away = B.putAwayBuckets();
  const p = B.pouring();
  const flow = st.rows.map((r, i) => `${bucketHtml(r, i, st, lined.length)}${i < st.rows.length - 1 ? `<div class="bk-spout${p && p.from === r.id && p.to && !p.nudge ? ' pouring' : ''}${['full', 'skipped'].includes(r.state) ? ' ran' : ''}" style="--i:${i}" aria-hidden="true"></div>` : ''}`).join('');
  return `<div class="view-head" data-ps-hint="today’s buckets"><h1 class="buckets">Today’s buckets</h1></div>
    <p class="view-sub">${esc(dayOf(st.key).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }))} · ${sum}</p>
    ${c.n ? `<div class="six-carried" role="status"><span>${what} came over from yesterday${c.n === 1 ? ' and sits in its bucket' : ', each in its bucket'}.</span><button type="button" class="link-btn" data-bk="uncarry">Undo</button></div>` : ''}
    <div class="bk-flow">${flow}</div>
    <div class="bk-under"><button type="button" class="link-btn" data-bk="new-bucket">＋ Bucket</button>
      ${away.length ? `<details class="bk-away"><summary class="link-btn muted">Put away (${away.length})</summary><ul>${away.map((b) => `<li><span>${esc(b.name)}</span><button type="button" class="btn small" data-bk="back" data-bucket="${b.id}">Bring back</button></li>`).join('')}</ul></details>` : ''}</div>
    <p class="hint bk-rule">${B.GATE === 'lock' ? 'The gate is only here and in the gauge. Capture, the Inbox and every other page stay open, and a tick made anywhere counts.' : 'The order is a nudge, not a lock. Tick ahead when you need to: the gauge keeps pointing at the first bucket that is not full, and a tick made anywhere counts.'}</p>
    ${mockBar()}`;
}

// ---------- sheets ----------
function openAddLabel(b) {
  const dlg = $('#sheet2');
  dlg.innerHTML = `<form method="dialog" class="ask-form bk-form"><h2>A label in “${esc(b.name)}”</h2>
    <input type="text" name="title" placeholder="Lunch away from the desk" aria-label="Label" autocomplete="off" maxlength="200" required data-bwignore data-1p-ignore data-lpignore="true">
    <div class="bk-choice" role="radiogroup" aria-label="How often"><label class="chip-radio"><input type="radio" name="every" value="" checked> Today only</label><label class="chip-radio"><input type="radio" name="every" value="1"> Every day</label></div>
    <p class="hint">A plain line with a tick for today. It belongs to no card. Left unticked, a today-only label comes over to tomorrow once.</p>
    <div class="actions"><div class="right"><button type="button" class="btn" data-cancel>Cancel</button><button type="submit" class="btn primary">Add</button></div></div></form>`;
  const form = $('form', dlg);
  form.onsubmit = (e) => { // a plain function: stop the browser first, close, then save
    e.preventDefault();
    const title = form.elements.title.value.trim();
    const every = !!form.elements.every.value;
    dlg.close();
    if (title) B.addLabel(b, title, every).then(() => toast(every ? 'Label added · back every morning' : 'Label added for today'));
  };
  $('[data-cancel]', form).onclick = () => dlg.close();
  dlg.showModal();
  form.elements.title.focus();
}
function openAddDaily(b) {
  const used = new Set(B.liveLines().filter((l) => l.kind === 'daily').map((l) => l.task_id));
  const free = db.tasks.filter((t) => isDaily(t) && !isCheck(t) && !used.has(t.id)).sort(taskSort);
  const dlg = $('#sheet2');
  dlg.innerHTML = `<form method="dialog" class="ask-form bk-form"><h2>Dailies in “${esc(b.name)}”</h2>
    ${free.length ? `<ul class="bk-pick">${free.map((t) => `<li><label><input type="checkbox" name="pick" value="${t.id}"> <span>${esc(t.title)}</span> <span class="hint">${esc(tierLabel(t.daily.tier))}</span></label></li>`).join('')}</ul>` : '<p class="hint">Every daily you have is already in a bucket.</p>'}
    <label class="bk-new"><span class="hint">Or a new one</span><input type="text" name="title" placeholder="Walk before screens" aria-label="A new daily" autocomplete="off" maxlength="200" data-bwignore data-1p-ignore data-lpignore="true"></label>
    <select name="tier" aria-label="How firmly"><option value="must">Have to, every day</option><option value="should" selected>Should, most days</option></select>
    <p class="hint">The same checkbox as in Forecast → Today: tick it in either place. It starts fresh each morning.</p>
    <div class="actions"><div class="right"><button type="button" class="btn" data-cancel>Cancel</button><button type="submit" class="btn primary">Add</button></div></div></form>`;
  const form = $('form', dlg);
  form.onsubmit = (e) => {
    e.preventDefault();
    const picked = [...form.querySelectorAll('input[name=pick]:checked')].map((x) => byId(db.tasks, x.value)).filter(Boolean);
    const title = form.elements.title.value.trim();
    const tier = form.elements.tier.value;
    dlg.close();
    (async () => {
      const list = [...picked];
      if (title) { const [row] = await run(sb.from('tasks').insert({ title, in_inbox: false, daily: { tier } }).select()); db.tasks.push(row); list.push(row); }
      if (list.length) { await B.addDailyLines(b, list); toast(list.length === 1 ? 'Daily added to the bucket' : `${list.length} dailies added to the bucket`); }
    })();
  };
  $('[data-cancel]', form).onclick = () => dlg.close();
  dlg.showModal();
}
// A line's own sheet: move it to another bucket, or take it out. Nothing is deleted: a label is put away, a
// daily goes back to being only in Today, a card comes off today's list.
function openLine(l, r, st) {
  const dlg = $('#sheet2');
  const others = st.rows.filter((x) => x.kind !== 'rest' && x.id !== r.id);
  const what = l.kind === 'card' ? 'A card picked for today.' : l.kind === 'daily' ? 'A daily: the same checkbox as in Forecast → Today.' : l.every ? 'A label that comes back every morning.' : 'A label for today only.';
  dlg.innerHTML = `<form method="dialog" class="ask-form bk-form"><h2>${esc(l.title)}</h2><p class="hint">${what} In “${esc(r.name)}”.</p>
    <div class="bk-moves">${others.map((x) => `<button type="button" class="btn" data-to="${x.id}">Move to “${esc(x.name)}”</button>`).join('')}
    <button type="button" class="btn" data-out>${l.kind === 'card' ? 'Take off today’s list' : l.kind === 'daily' ? 'Take out of the buckets (it stays in Today)' : 'Put this label away'}</button></div>
    <div class="actions"><div class="right"><button type="button" class="btn" data-cancel>Close</button></div></div></form>`;
  const form = $('form', dlg);
  form.onclick = (e) => {
    const to = e.target.closest('[data-to]');
    if (to) { dlg.close(); const name = (byId(db.dayBuckets, to.dataset.to) || {}).name; (l.kind === 'card' ? B.placeCards([l.id], to.dataset.to).then(() => setList(B.todayKey(), B.groupedFocus())) : B.moveLine(l.line, to.dataset.to)).then(() => { app.render(); toast(`Moved to “${name}”`); }); return; }
    if (e.target.closest('[data-out]')) { dlg.close(); takeOut(l); return; }
    if (e.target.closest('[data-cancel]')) dlg.close();
  };
  dlg.showModal();
}
function takeOut(l) {
  const key = B.todayKey();
  if (l.kind === 'card') {
    const list = listOf(key); const i = list.indexOf(l.id);
    if (i < 0) return;
    setList(key, list.filter((id) => id !== l.id)); // here at once; the write follows
    app.render();
    toast(`“${l.title}” is off today’s list`, [{ label: 'Undo', run: () => { const now = listOf(key); if (now.length < SIX && !now.includes(l.id)) { now.splice(Math.min(i, now.length), 0, l.id); setList(key, now); app.render(); } } }]);
    return;
  }
  B.putAwayLine(l.line, true).then(() => toast(l.kind === 'daily' ? 'Out of the buckets · still in Today' : 'Label put away', [{ label: 'Undo', run: () => B.putAwayLine(l.line, false) }]));
}
// Cards come from the day's own list (Six's): the same picker, the same six places.
function openAddCard(b, suggest = false) {
  const key = B.todayKey();
  const list = listOf(key);
  if (list.length >= SIX) { toast('Today already has six cards. Finish one, or take one off.'); return; }
  const tomorrow = dayKey(addDays(startOfToday(), 1));
  const land = async (fresh) => { if (fresh && fresh.length) { await B.placeCards(fresh, b.id, key); await setList(key, B.groupedFocus(key)); app.render(); } };
  const before = (fresh) => { B.placeHere(fresh, b.id, key); const n = list.length + fresh.length; return `${fresh.length === 1 ? 'Added' : `${fresh.length} added`} to “${b.name}” · ${n} of ${SIX} cards today`; };
  openSixPicker({ key, which: 'today', free: SIX - list.length, listed: new Set(list), other: { which: 'tomorrow', ids: listOf(tomorrow) },
    onAdd: async (ids) => land(await addMany(key, ids, { before })), onCreate: async (a, ids) => land(await createAndAdd(key, a, ids, { before })), onClose: () => { if (location.hash.startsWith('#buckets')) app.render(); }, suggest });
}

// ---------- actions ----------
export async function bucketsAction(el) {
  const a = el.dataset.bk;
  const key = B.todayKey();
  const b = el.dataset.bucket && byId(db.dayBuckets || [], el.dataset.bucket);
  if (a === 'setup') { el.disabled = true; await B.setUpBuckets(); return; }
  if (a === 'mock-tomorrow') { window.__mock.jump(1); return; }
  if (a === 'mock-back') { window.__mock.jump(-(window.__mock.shiftDays || 0)); return; }
  if (a === 'mock-over') { window.__mock.startOver(); return; }
  if (a === 'uncarry') { await B.undoCarry(key); toast('Yesterday’s leftovers are off today'); return; }
  if (a === 'new-bucket') { const name = await ask('A new bucket', { placeholder: 'Deep work', hint: 'It goes last, above the rest of your lists. Move it from its ⋯.', ok: 'Add' }); if (name) await B.addBucket(name); return; }
  if (a === 'back' && b) { await B.patchBucket(b, { archived_at: null }); toast(`“${b.name}” is back`); return; }
  if (a === 'tick' || a === 'line') {
    const st = B.frame();
    const r = st.rows.find((x) => x.lines.some((l) => l.id === el.dataset.id && l.kind === el.dataset.kind));
    const l = r && r.lines.find((x) => x.id === el.dataset.id && x.kind === el.dataset.kind);
    if (!l) return;
    if (a === 'line') { openLine(l, r, st); return; }
    if (!canTick(r.state)) { const open = st.rows.find((x) => x.id === st.openId); toast(open ? `Locked until “${open.name}” is full. “Not today” there opens the next.` : 'Locked for now'); return; }
    // Ticked ahead of its turn: it counts, the open bucket lights up, and a line says once which one that is.
    // A card's own "Completed · Undo" is left alone.
    const said = r.state === 'waiting' && !l.ticked ? B.nudge(st) : '';
    if (l.kind === 'label') { await B.tickLabel(l.id, !l.ticked, key); if (said) toast(said); return; }
    if (l.kind === 'daily') { await tickDaily(l.task, !l.ticked, key); if (said) toast(said); return; }
    el.closest('.bk-line').classList.add('six-busy'); // a card: done, as anywhere else
    await setCompleted(l.task, !l.ticked);
    return;
  }
  if (!b) return;
  if (a === 'skip') { await B.skipBucket(b.id, true, key); toast(`“${b.name}”: not today`, [{ label: 'Undo', run: () => B.skipBucket(b.id, false, key) }]); return; }
  if (a === 'unskip') { await B.skipBucket(b.id, false, key); return; }
  if (a === 'rename') { const name = await ask('Rename the bucket', { value: b.name, ok: 'Save' }); if (name && name !== b.name) await B.patchBucket(b, { name: name.slice(0, 60) }); return; }
  if (a === 'goal') {
    const v = await ask('Minutes that fill this bucket', { value: b.minutes ? String(b.minutes) : '', placeholder: '45', hint: 'It is full when the minutes spent today reach this, or when every line is ticked, whichever comes first. 0 takes the goal off.', ok: 'Save' });
    if (v == null) return;
    const n = Math.round(Number(String(v).trim()));
    if (!Number.isFinite(n) || n < 0 || n > 600) { toast('A number of minutes, up to 600'); return; }
    await B.patchBucket(b, { minutes: n || null });
    toast(n ? `“${b.name}” also fills at ${n} minutes` : `“${b.name}” fills by its ticks only`);
    return;
  }
  if (a === 'timer-start' || a === 'timer-stop' || a === 'add-min' || a === 'set-min') {
    const st = B.frame();
    const r = st.rows.find((x) => x.id === b.id);
    if (!r || !r.goal) return;
    if (a === 'set-min') {
      if (r.timing) await B.timer(b.id, false, key); // stop first, so the number corrected is the whole of it
      const now = B.frame().rows.find((x) => x.id === b.id).minutes;
      const v = await ask(`Minutes in “${b.name}” today`, { value: String(now), hint: `Its goal is ${r.goal} minutes.`, ok: 'Save' });
      if (v == null) return;
      const n = Math.round(Number(String(v).trim()));
      if (!Number.isFinite(n) || n < 0 || n > 1440) { toast('A number of minutes'); return; }
      await B.setMinutes(b.id, n, key);
      return;
    }
    // Time spent ahead of the bucket's turn counts too; the nudge says which bucket is still open.
    const said = r.state === 'waiting' && a !== 'timer-stop' ? B.nudge(st) : '';
    if (a === 'add-min') {
      const add = Number(el.dataset.n) || 15;
      const before = r.minutes; // with what a running timer has counted: writing the total down stops it
      await B.setMinutes(b.id, before + add, key);
      toast(said || `${add} minutes added to “${b.name}”`, [{ label: 'Undo', run: () => B.setMinutes(b.id, Math.max(0, ((B.bagOf(key).minutes || {})[b.id] || 0) - add), key) }]);
      return;
    }
    await B.timer(b.id, a === 'timer-start', key);
    if (said) toast(said);
    return;
  }
  if (a === 'up' || a === 'down') { await B.moveBucket(b, a === 'up' ? -1 : 1); return; }
  if (a === 'six') { await B.patchBucket(b, { six: true }); toast(`Six’s cards now land in “${b.name}”`); return; }
  if (a === 'away') { await B.patchBucket(b, { archived_at: new Date().toISOString() }); toast(`“${b.name}” put away`, [{ label: 'Undo', run: () => B.patchBucket(b, { archived_at: null }) }]); return; }
  if (a === 'add-label') { openAddLabel(b); return; }
  if (a === 'add-daily') { openAddDaily(b); return; }
  if (a === 'add-card') openAddCard(b);
  if (a === 'suggest') openAddCard(b, true);
}
