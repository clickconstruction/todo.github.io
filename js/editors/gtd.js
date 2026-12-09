// Sheets for the GTD practices: Delegate (two panes: the card, and three steps: tell them, their Waiting
// For line, the follow-up; the message is one you send yourself),
// Tickle ("remind me on…"), Person and Reference item. Handlers are set on each sheet's own form,
// so nothing leaks onto the shared #sheet.
import { db, app, $, esc, byId, openSheet, toast, tagLabel, sortedTags } from '../state.js';
import { waitingTagFor, renamePersonTag } from '../gtd.js';
import { startOfToday, addDays, addMonths, toDateTimeInput } from '../dates.js';
import { livePeople, personNamed, savePerson, delegate, draftMessage, messageLink, openLink, waitingLine, VIA, logContact, saveContact, archiveContact, contactsFor, tickle, tickleNew, dayKey, topics, saveReference, initials, liveGroups, projectsOf, putOnProject, takeOffProject } from '../gtd.js';
import { attachFieldHtml, wireAttachField, uploadFiles } from './attachField.js';

export { openLink }; // opening mail/messages lives in js/gtd.js (tests capture the link instead)
const fmtLong = (d) => d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const peopleList = () => `<datalist id="people-list">${livePeople().map((p) => `<option value="${esc(p.name)}">`).join('')}</datalist>`;

// ---------- Delegate ----------
// Two panes (stacked when the dialog is narrow, the card folded): the card on the left to read while writing the ask, and
// three numbered steps on the right whose number turns into a check when the step is satisfied.
//   1 Tell them: who, the message, and a send button. Email and Text open your own app (nothing is sent
//     for you) and stamp how and when; "I already told them" stamps In person, now. The line under them,
//     "Told Jodi by [Email] on [date and time]", can be corrected and set to an earlier time.
//     The people row is live: a name nobody has yet is drawn at its end as it is typed, dashed and tagged
//     New (a preview only: nobody is made before the Move button); people on file who have no chip among the
//     eight get one while the typed text could be them; chips that start like the typed text underline the match.
//   2 Their Waiting For list: the row as it will read there (waitingLine, the same words the list uses).
//   3 Follow up: a day and a time; the default number of days is Settings' waiting_followup_days.
// The footer's one button moves the card. It needs a person and a "told" line, and says which is missing.
const FOLLOW = [[2, '2 days'], [7, '1 week'], [14, '2 weeks']];
const firstOf = (name) => String(name || '').trim().split(/\s+/)[0] || '';
export function openDelegate(t, { person = null, onDone = () => {} } = {}) {
  const current = person || (t.waiting_on && byId(db.people || [], t.waiting_on)) || null;
  const chips = [...new Set([current, ...livePeople()].filter(Boolean))].slice(0, 8);
  const project = t.project_id && byId(db.projects, t.project_id);
  const days = (app.settings || {}).waiting_followup_days || 7;
  const added = t.created_at ? new Date(t.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '';
  const sheet = openSheet(`<form method="dialog" class="gtd-sheet delegate-form dg-form" novalidate><div class="dg">
    <details class="dg-card">
      <summary><span class="dg-eyebrow">Delegating</span><b class="dg-card-title">${esc(t.title)}</b></summary>
      <div class="dg-card-body">
        ${added ? `<p class="dg-fact"><span>Added</span>${esc(added)}</p>` : ''}
        ${t.gain ? `<p class="dg-fact dg-gain"><span>Gain</span>→ ${esc(t.gain)}</p>` : ''}
        <div class="dg-fact"><span>Notes</span>${t.notes ? `<div class="dg-notes">${esc(t.notes)}</div>` : '<i class="hint">none</i>'}</div>
        <p class="dg-fact"><span>Project</span>${project ? `🗂 ${esc(project.name)}` : `<i class="hint">${t.in_inbox ? 'none yet (Inbox)' : 'none'}</i>`}</p>
        <button type="button" class="btn small" data-dg-edit>Edit details</button>
      </div>
    </details>
    <div class="dg-main">
      <h2>Delegate</h2>
      <section class="dg-step" data-dg-step="1">
        <h3><span class="dg-num" data-dg-num>1</span><span>Tell them <span class="hint">who is taking this, and how did you ask?</span></span></h3>
        <div class="chip-row dg-people" role="group" aria-label="People" data-dg-people>${chips.map((p) => `<button type="button" class="chip-btn" data-pick-person="${esc(p.name)}" aria-pressed="false"><span class="av" aria-hidden="true">${esc(initials(p.name))}</span><span class="dg-chip-name">${esc(p.name)}</span></button>`).join('')}</div>
        <label class="dg-else">${chips.length ? 'Someone else' : 'Who'}<input type="text" name="person" list="people-list" placeholder="Name" autocomplete="off" maxlength="100">${peopleList()}</label>
        <p class="hint dg-new-note" data-dg-new-note hidden>New to your people. They are added when you move this card, not before.</p>
        <p class="sr-only" aria-live="polite" data-dg-who-live></p>
        <div class="grid2 contact-fields" data-contact hidden><label data-dg-email>Email<input type="email" name="email" autocomplete="off" placeholder="optional"></label><label data-dg-phone>Phone<input type="tel" name="phone" autocomplete="off" placeholder="optional"></label></div>
        <label>Message <span class="hint">opens your mail or messages app; nothing is sent for you</span><textarea name="message" rows="4"></textarea></label>
        <div class="dg-send"><button type="button" class="btn" data-via="email">Email</button><button type="button" class="btn" data-via="text">Text</button><button type="button" class="btn" data-via="in_person">I already told them</button></div>
        <p class="dg-error" data-dg-send-error role="alert" hidden></p>
        <p class="dg-untold hint" data-dg-untold>Not told yet</p>
        <div class="dg-told" data-dg-told hidden><span>Told <b data-dg-told-name></b> by</span>
          <select name="told_via" aria-label="How you told them">${VIA.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select><span>on</span>
          <input type="datetime-local" name="told_at" aria-label="When you told them"></div>
      </section>
      <section class="dg-step" data-dg-step="2">
        <h3><span class="dg-num" data-dg-num>2</span><span>Their Waiting For list <span class="hint">how this card will read there</span></span></h3>
        <div class="dg-preview" data-dg-preview aria-live="polite"></div>
      </section>
      <section class="dg-step" data-dg-step="3">
        <h3><span class="dg-num" data-dg-num>3</span><span>Follow up <span class="hint">when should this come back to you if you have heard nothing?</span></span></h3>
        <div class="chip-row" role="group" aria-label="Follow up in">${FOLLOW.map(([d, l]) => `<button type="button" class="chip-btn" data-follow-days="${d}" aria-pressed="false">${l}</button>`).join('')}</div>
        <div class="grid2 dg-when"><label>Day<input type="date" name="follow_date" value="${dayKey(addDays(startOfToday(), days))}" min="${dayKey(startOfToday())}"></label><label>Time<input type="time" name="follow_time" value="09:00"></label></div>
      </section>
      <div class="dg-foot"><p class="dg-error" data-dg-error role="alert" hidden></p>
        <div class="actions"><div class="right"><button type="button" class="btn" data-cancel>Cancel</button><button type="submit" class="btn primary" data-dg-move>Move to Waiting For</button></div></div></div>
    </div>
  </div></form>`);
  sheet.classList.add('wide');
  const form = $('form', sheet);
  const el = form.elements;
  const q = (sel) => $(sel, form);
  const byName = (n) => livePeople().find((p) => p.name.toLowerCase() === String(n || '').trim().toLowerCase());
  let picked = current ? current.name : ''; // a chip; typing a name lets go of it
  let edited = false; // the message, once typed in, is left alone
  let told = null; // { via, at: Date } once a send button has been pressed
  // Who it is for, and how to reach them: the person's own address, else what was typed here.
  const who = () => {
    const name = (picked || el.person.value).trim();
    const p = byName(name);
    return { name: p ? p.name : name, p, first: firstOf(p ? p.name : name), email: (p && p.email) || el.email.value.trim(), phone: (p && p.phone) || el.phone.value.trim() };
  };
  const followAt = () => { const d = el.follow_date.value ? new Date(`${el.follow_date.value}T${el.follow_time.value || '09:00'}`) : null; return d && !Number.isNaN(d.getTime()) ? d : null; };
  const say = (box, msg, focus) => { box.textContent = msg; box.hidden = false; if (focus) focus.focus(); };
  // The people row is live while a name is typed. After the (at most eight) chips it opened with come:
  //   - a chip for each person on file who has none and whose name, or a word in it, starts like the typed
  //     text (three at most), and for the chosen one when they have none: ordinary chips, pressed like the rest;
  //   - last, one place for a name nobody has: dashed, tagged New and shown as chosen. It is a preview:
  //     nobody is made before the Move button. With nobody on file it stands empty ("ghost") until a letter
  //     is typed, so the first letter moves nothing.
  // Every chip is made once and kept while the typing goes on, so it comes in once and then only its letters change.
  const row = q('[data-dg-people]');
  const shown = new Set(chips.map((p) => p.name));
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const startAt = (name, low) => { const n = name.toLowerCase(); for (let i = n.indexOf(low); i >= 0; i = n.indexOf(low, i + 1)) if (!i || /\s/.test(n[i - 1])) return i; return -1; };
  const chip = (cls, html) => { const b = document.createElement('button'); b.type = 'button'; b.className = `chip-btn ${cls}`; b.setAttribute('aria-pressed', 'false'); b.innerHTML = html; return b; };
  let slot = null;
  let said = '';
  let sayTimer = 0;
  row.addEventListener('animationend', (e) => e.target.classList.remove('dg-in', 'dg-catch'));
  const syncPeople = (w) => {
    const typed = picked ? '' : el.person.value.trim();
    const low = typed.toLowerCase();
    const before = row.offsetHeight;
    // People on file who have no chip: the chosen one, and those the typed text could be the start of.
    let extra = livePeople().filter((p) => !shown.has(p.name) && (p === w.p || (low && startAt(p.name, low) >= 0)));
    if (extra.length > 3) extra = [...extra.filter((p) => p === w.p), ...extra.filter((p) => p !== w.p)].slice(0, 3);
    const temps = () => [...row.querySelectorAll('[data-dg-temp]')];
    temps().forEach((b) => { if (!extra.some((p) => p.name === b.dataset.pickPerson)) b.remove(); });
    // The place for a new name: only when what is typed is nobody's.
    const kind = w.p ? '' : w.name ? 'new' : chips.length ? '' : 'ghost';
    if (!kind && slot) { slot.remove(); slot = null; }
    if (kind) {
      if (!slot) { slot = chip(kind === 'ghost' ? '' : 'dg-in', '<span class="av" aria-hidden="true"></span><span class="dg-chip-name"></span><span class="dg-tag">New</span>'); row.append(slot); }
      slot.dataset.dgSlot = kind;
      slot.classList.toggle('on', kind === 'new');
      slot.setAttribute('aria-pressed', String(kind === 'new'));
      slot.title = kind === 'new' ? 'New person: added to your people when you move this card' : '';
      $('.av', slot).textContent = kind === 'new' ? initials(w.name) : '+';
      $('.dg-chip-name', slot).textContent = kind === 'new' ? w.name : 'New person';
      $('.dg-tag', slot).hidden = kind !== 'new';
    }
    extra.forEach((p) => {
      if (temps().some((b) => b.dataset.pickPerson === p.name)) return;
      const b = chip('dg-in', `<span class="av" aria-hidden="true">${esc(initials(p.name))}</span><span class="dg-chip-name">${esc(p.name)}</span>`);
      b.dataset.pickPerson = p.name; b.dataset.dgTemp = '';
      row.insertBefore(b, slot);
    });
    // The match is underlined in every chip that starts like the typed text, so the person already on
    // file is the obvious pick before a near-namesake is made.
    row.querySelectorAll('[data-pick-person]').forEach((b) => {
      const name = b.dataset.pickPerson;
      const at = low && name.toLowerCase() !== low ? startAt(name, low) : -1;
      const key = at < 0 ? '' : `${at}:${low.length}`;
      if ((b.dataset.near || '') === key) return;
      const label = $('.dg-chip-name', b);
      if (key) { label.innerHTML = `${esc(name.slice(0, at))}<u class="dg-hit">${esc(name.slice(at, at + low.length))}</u>${esc(name.slice(at + low.length))}`; b.dataset.near = key; }
      else { label.textContent = name; delete b.dataset.near; }
    });
    q('[data-dg-new-note]').hidden = kind !== 'new';
    // A row that wraps slides to its new height rather than jumping.
    const after = row.offsetHeight;
    if (!still && before && after && before !== after && row.animate) row.animate({ height: [`${before}px`, `${after}px`] }, { duration: 160, easing: 'ease-out' });
    // For a screen reader: said once the typing pauses, never letter by letter.
    const line = kind === 'new' ? `New person: ${w.name}` : typed && w.p ? `${w.p.name} is already one of your people` : '';
    if (line !== said) { said = line; clearTimeout(sayTimer); sayTimer = setTimeout(() => { if (form.isConnected) q('[data-dg-who-live]').textContent = line; }, 700); }
  };
  const refresh = () => {
    const w = who();
    syncPeople(w);
    form.querySelectorAll('[data-pick-person]').forEach((b) => {
      const on = !!w.p && b.dataset.pickPerson === w.p.name;
      if (on && !picked && !b.classList.contains('on') && !b.classList.contains('dg-in')) b.classList.add('dg-catch'); // the typed name landed on them
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    });
    // Ask only for the address they don't have yet, once there is a name.
    q('[data-dg-email]').hidden = !!(w.p && w.p.email);
    q('[data-dg-phone]').hidden = !!(w.p && w.p.phone);
    q('[data-contact]').hidden = !w.name || (q('[data-dg-email]').hidden && q('[data-dg-phone]').hidden);
    q('[data-via=email]').textContent = `Email${w.first ? ` ${w.first}` : ''}`;
    q('[data-via=text]').textContent = `Text${w.first ? ` ${w.first}` : ''}`;
    if (!edited) el.message.value = draftMessage({ name: w.name }, t);
    q('[data-dg-untold]').hidden = !!told;
    q('[data-dg-told]').hidden = !told;
    q('[data-dg-told-name]').textContent = w.first || 'them';
    const follow = followAt();
    const dayOf = follow ? dayKey(follow) : '';
    form.querySelectorAll('[data-follow-days]').forEach((b) => { const on = dayOf === dayKey(addDays(startOfToday(), Number(b.dataset.followDays))); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    // The row as Waiting For will show it, under their name.
    const row = { ...t, waiting_on: (w.p && w.p.id) || 'new', delegated_at: told ? told.at.toISOString() : null, follow_up_at: follow ? follow.toISOString() : null };
    q('[data-dg-preview]').innerHTML = `<div class="dg-pv-head"><span class="av" aria-hidden="true">${esc(initials(w.name || '?'))}</span>${esc(w.name || 'Someone')}</div>
      <div class="dg-pv-row"><span class="dg-pv-check" aria-hidden="true"></span><div class="row-main"><div class="row-title">${esc(t.title)}</div><div class="row-meta">${waitingLine(row, { ask: told ? { via: el.told_via.value, at: told.at.toISOString() } : null, nudge: null, untold: true })}</div></div></div>`;
    const ok = { 1: !!w.name && !!told, 2: !!w.name && !!told && !!follow, 3: !!follow };
    form.querySelectorAll('[data-dg-step]').forEach((sec) => { const n = sec.dataset.dgStep; const num = $('[data-dg-num]', sec); sec.classList.toggle('done', ok[n]); num.textContent = ok[n] ? '✓' : n; num.setAttribute('aria-label', ok[n] ? `Step ${n}, done` : `Step ${n}`); });
    q('[data-dg-move]').textContent = w.first ? `Move to ${w.first}’s Waiting For` : 'Move to Waiting For';
  };
  // A send button: Email and Text open your own app with the message; all three stamp how and when.
  const send = (via) => {
    const w = who();
    const box = q('[data-dg-send-error]');
    box.hidden = true;
    if (!w.name) return say(box, 'Choose who this is for first', el.person);
    if (via === 'email' && !w.email) return say(box, `Add an email for ${w.first} first`, el.email);
    if (via === 'text' && !w.phone) return say(box, `Add a phone number for ${w.first} first`, el.phone);
    if (via !== 'in_person') { const link = messageLink({ name: w.name, email: w.email, phone: w.phone }, t, { via, body: el.message.value }); if (link) openLink(link); }
    told = { via, at: new Date() };
    el.told_via.value = via;
    el.told_at.value = toDateTimeInput(told.at.toISOString());
    el.told_at.max = toDateTimeInput(new Date(Date.now() + 60000).toISOString());
    q('[data-dg-error]').hidden = true;
    return refresh();
  };
  el.message.addEventListener('input', () => { edited = true; });
  form.addEventListener('input', (e) => {
    if (e.target === el.message) return;
    if (e.target === el.person) picked = '';
    if (e.target === el.told_at && told) { const d = new Date(el.told_at.value); if (!Number.isNaN(d.getTime())) told.at = d > new Date() ? new Date() : d; }
    if (e.target === el.told_via && told) told.via = el.told_via.value;
    refresh();
  });
  form.addEventListener('change', (e) => { if (e.target === el.told_via && told) { told.via = el.told_via.value; refresh(); } });
  form.addEventListener('click', (e) => {
    const c = (sel) => e.target.closest(sel);
    const pick = c('[data-pick-person]');
    if (c('[data-dg-slot]')) return el.person.focus(); // the typed name's own chip: back to the field to change it
    if (pick) { picked = pick.dataset.pickPerson; el.person.value = ''; q('[data-dg-send-error]').hidden = true; q('[data-dg-error]').hidden = true; return refresh(); }
    const via = c('[data-via]');
    if (via) return send(via.dataset.via);
    const fd = c('[data-follow-days]');
    if (fd) { el.follow_date.value = dayKey(addDays(startOfToday(), Number(fd.dataset.followDays))); return refresh(); }
    if (c('[data-cancel]')) return sheet.close();
    if (c('[data-dg-edit]')) { sheet.close(); if (app.openTask) app.openTask(t.id); }
    return undefined;
  });
  // A plain handler (never async): the native submit is stopped at once, and the save starts without a wait.
  form.onsubmit = (e) => {
    e.preventDefault();
    const w = who();
    const box = q('[data-dg-error]');
    box.hidden = true;
    if (!w.name) return say(box, 'Choose who this is for first', el.person);
    if (!told) return say(box, `Say how you told ${w.first} first: press Email, Text or “I already told them”`);
    const follow = followAt();
    if (!follow) return say(box, 'Pick a day to follow up', el.follow_date);
    const how = { via: told.via, at: told.at.toISOString() };
    const extra = { email: el.email.value.trim() || null, phone: el.phone.value.trim() || null };
    sheet.close();
    // Opened from the panel, the focus goes back into it, and a panel with focus keeps its old fields
    // (it would save "waiting on nobody" over this): let go, so the next draw shows the card as it is now.
    const panel = document.getElementById('inspector');
    if (panel && panel.contains(document.activeElement)) document.activeElement.blur();
    (async () => {
      const p = await personNamed(w.name, extra);
      const contact = await delegate(byId(db.tasks, t.id) || t, p, { followUpAt: follow, via: how.via, at: how.at });
      toast(`Waiting on ${p.name}`);
      onDone(p, contact);
    })();
    return undefined;
  };
  refresh();
  sheet.showModal();
  // Side by side when the dialog itself is wide enough (the same 760px as the styles' container query);
  // stacked, the card is folded to its title so the steps come first.
  q('.dg-card').open = q('.dg').clientWidth >= 760;
  if (!current && (!chips.length || !matchMedia('(pointer: coarse)').matches)) el.person.focus();
}

// One line of a card's contact log: log a nudge (no contact given), or correct one (how, when, a note) or
// take it out (archived, never deleted). On #sheet2, so it can sit over the editor.
export function openContact(t, c = null) {
  const person = byId(db.people || [], c ? c.person_id : t.waiting_on);
  if (!person) return;
  const first = firstOf(person.name);
  const last = contactsFor(t.id).find((x) => x.person_id === person.id);
  const via = c ? c.via : last ? last.via : 'in_person';
  const now = () => toDateTimeInput(new Date(Date.now() + 60000).toISOString());
  const dlg = $('#sheet2');
  dlg.innerHTML = `<form method="dialog" class="gtd-sheet contact-form" novalidate>
    <h2>${c ? `${c.kind === 'nudge' ? 'Nudged' : 'Asked'} ${esc(first)}` : `Log a nudge to ${esc(first)}`}</h2>
    <p class="gtd-item">${esc(t.title)}</p>
    <div class="grid2"><label>How<select name="via">${VIA.map(([v, l]) => `<option value="${v}" ${v === via ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>When<input type="datetime-local" name="at" value="${toDateTimeInput(c ? c.at : new Date().toISOString())}" max="${now()}"></label></div>
    <label>Note <span class="hint">optional</span><input type="text" name="note" maxlength="500" autocomplete="off" value="${esc(c ? c.note || '' : '')}"></label>
    <p class="dg-error" data-ct-error role="alert" hidden></p>
    <div class="actions">${c ? '<button type="button" class="btn danger" data-ct-remove title="Takes it out of the log; it is archived, not deleted">Remove</button>' : ''}
      <div class="right"><button type="button" class="btn" data-cancel>Cancel</button><button type="submit" class="btn primary">${c ? 'Save' : 'Log it'}</button></div></div>
  </form>`;
  const form = $('form', dlg);
  const el = form.elements;
  const shown = el.at.value;
  $('[data-cancel]', form).onclick = () => dlg.close();
  const rm = $('[data-ct-remove]', form);
  if (rm) rm.onclick = () => {
    dlg.close();
    (async () => {
      await archiveContact(c);
      app.render();
      toast('Taken out of the log', [{ label: 'Undo', run: async () => { await archiveContact(c, false); app.render(); } }]);
    })();
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    // The field holds minutes; left as it was, the time stays exact (now, or the line's own), so a nudge
    // logged this minute still sorts after one made seconds ago.
    const at = el.at.value === shown ? (c ? new Date(c.at) : new Date()) : new Date(el.at.value);
    const box = $('[data-ct-error]', form);
    if (Number.isNaN(at.getTime())) { box.textContent = 'Pick when'; box.hidden = false; el.at.focus(); return; }
    if (at > new Date(Date.now() + 60000)) { box.textContent = 'That is still to come; pick now or earlier'; box.hidden = false; el.at.focus(); return; }
    const data = { via: el.via.value, at: at.toISOString(), note: el.note.value.trim() };
    dlg.close();
    (async () => {
      if (c) await saveContact(c, data); else await logContact(byId(db.tasks, t.id) || t, person, { kind: 'nudge', ...data });
      app.render();
      toast(c ? 'Saved' : `Nudge to ${first} logged`);
    })();
  };
  dlg.showModal();
}

// ---------- Tickle ("remind me on…") ----------
const TICKLE = () => { const d = startOfToday(); return [['Tomorrow', addDays(d, 1)], ['Next week', addDays(d, 7)], ['In a month', addMonths(d, 1)], ['In 3 months', addMonths(d, 3)]]; };
// t: an existing item (moved to the tickler), or { title } plus extra fields for a new tickler item.
export function openTickle(t, { onDone = () => {}, extra = {}, title = 'Tickle it' } = {}) {
  const opts = TICKLE();
  const initial = t && t.tickler && t.defer_at ? dayKey(new Date(t.defer_at)) : dayKey(opts[1][1]);
  const sheet = openSheet(`<form method="dialog" class="gtd-sheet tickle-form">
    <h2>${esc(title)}</h2>
    ${t && t.id ? `<p class="gtd-item">${esc(t.title)}</p>` : `<label>What should come back?<input type="text" name="title" value="${esc((t && t.title) || '')}" required autocomplete="off"></label>`}
    <div class="field"><span class="field-label">Bring it back</span><div class="chip-row">${opts.map(([l, d]) => `<button type="button" class="chip-btn" data-day="${dayKey(d)}">${l}</button>`).join('')}</div>
      <input type="date" name="day" value="${initial}" min="${dayKey(addDays(startOfToday(), 1))}" required aria-label="Day"></div>
    <p class="hint" data-when></p>
    <p class="hint">It waits out of sight and lands in your Inbox that morning, with its notes and attachments, ready to clarify.</p>
    <div class="actions"><div class="right"><button type="button" class="btn" data-cancel>Cancel</button><button type="submit" class="btn primary">Tickle</button></div></div>
  </form>`);
  const form = $('form', sheet);
  const when = () => {
    const v = form.elements.day.value;
    $('[data-when]', form).textContent = v ? `${fmtLong(new Date(`${v}T06:00:00`))} · 6am, into your Inbox` : '';
    form.querySelectorAll('[data-day]').forEach((b) => b.classList.toggle('on', b.dataset.day === v));
  };
  form.addEventListener('click', (e) => { const b = e.target.closest('[data-day]'); if (b) { form.elements.day.value = b.dataset.day; when(); } });
  form.addEventListener('input', when);
  $('[data-cancel]', form).onclick = () => sheet.close();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const day = form.elements.day.value;
    if (!day || day <= dayKey(startOfToday())) { form.elements.day.focus(); return; }
    sheet.close();
    const row = t && t.id ? (await tickle(byId(db.tasks, t.id) || t, day), t) : await tickleNew(form.elements.title.value, day, extra);
    toast(`In the tickler until ${fmtLong(new Date(`${day}T06:00:00`))}`);
    onDone(row, day);
  };
  when();
  sheet.showModal();
}

// ---------- Person ----------
export function openPersonEditor(p, { onDone = () => {} } = {}) {
  const tags = sortedTags();
  const sheet = openSheet(`<form method="dialog" class="gtd-sheet person-form">
    <h2>${p ? 'Edit person' : 'New person'}</h2>
    <label>Name<input type="text" name="name" value="${esc(p ? p.name : '')}" required maxlength="100" autocomplete="off"></label>
    <div class="grid2"><label>Email<input type="email" name="email" value="${esc((p && p.email) || '')}" autocomplete="off"></label>
      <label>Phone<input type="tel" name="phone" value="${esc((p && p.phone) || '')}" autocomplete="off"></label></div>
    <label>Tag <span class="hint">items with this tag count as waiting on them; their own tag is “Waiting : their name”</span>
      <select name="tag_id" data-create="tag"><option value="auto" data-auto ${p && p.tag_id ? '' : 'selected'}>Waiting : ${esc(p ? p.name : '…')} · made for them</option><option value="">None</option>${tags.map((g) => `<option value="${g.id}" ${p && p.tag_id === g.id ? 'selected' : ''}>${esc(tagLabel(g))}</option>`).join('')}</select></label>
    <label>Group <span class="hint">shown together on Waiting For; one group each</span>
      <select name="group_id" data-create="people-group"><option value="">None</option>${liveGroups().map((g) => `<option value="${g.id}" ${p && p.group_id === g.id ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>
    <div class="field"><span class="field-label">On projects <span class="hint">as many as they’re part of</span></span>
      <div class="proj-chips" data-proj-chips></div>
      <select name="project_add" class="pick" data-create="project" aria-label="Put them on a project"><option value="">+ Project…</option>${db.projects.filter((pr) => ['active', 'on_hold'].includes(pr.status)).sort((a, b) => a.name.localeCompare(b.name)).map((pr) => `<option value="${pr.id}">${esc(pr.name)}</option>`).join('')}</select></div>
    <label>Notes<textarea name="notes" rows="3" placeholder="Prefers texts after 5pm…">${esc((p && p.notes) || '')}</textarea></label>
    <div class="actions">${p ? `<button type="button" class="btn danger" data-archive>${p.archived_at ? 'Restore' : 'Archive'}</button>` : ''}
      <div class="right"><button type="button" class="btn" data-cancel>Cancel</button><button type="submit" class="btn primary">Save</button></div></div>
  </form>`);
  const form = $('form', sheet);
  $('[data-cancel]', form).onclick = () => sheet.close();
  // The made-for-them option follows the name as it is typed.
  form.elements.name.addEventListener('input', () => { const o = $('[data-auto]', form); if (o) o.textContent = `Waiting : ${form.elements.name.value.trim() || '…'} · made for them`; });
  // The projects they're on: chips, added from the select (which can also make a project), removed with ×.
  const initialProjects = p ? projectsOf(p).map((x) => x.project.id) : [];
  const chosen = new Set(initialProjects);
  const chips = $('[data-proj-chips]', form);
  const drawChips = () => { chips.innerHTML = [...chosen].map((id) => byId(db.projects, id)).filter(Boolean).map((pr) => `<span class="chip on-proj">${esc(pr.name)} <button type="button" data-chip-remove="${pr.id}" aria-label="Take off ${esc(pr.name)}">×</button></span>`).join('') || '<span class="hint">none yet</span>'; };
  drawChips();
  form.elements.project_add.addEventListener('change', () => { const v = form.elements.project_add.value; form.elements.project_add.value = ''; if (v) { chosen.add(v); drawChips(); } });
  chips.addEventListener('click', (e) => { const b = e.target.closest('[data-chip-remove]'); if (b) { chosen.delete(b.dataset.chipRemove); drawChips(); } });
  const archive = $('[data-archive]', form);
  if (archive) archive.onclick = async () => {
    sheet.close();
    const was = p.archived_at;
    await savePerson(p, { archived_at: was ? null : new Date().toISOString() });
    app.render();
    toast(was ? `Restored ${p.name}` : `Archived ${p.name}`, was ? null : [{ label: 'Undo', run: async () => { await savePerson(p, { archived_at: null }); app.render(); } }]);
    onDone(p);
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const fields = { name: f.get('name').trim(), email: f.get('email').trim() || null, phone: f.get('phone').trim() || null, tag_id: f.get('tag_id') || null, notes: f.get('notes'), group_id: f.get('group_id') || null };
    if (!fields.name) return;
    sheet.close();
    if (fields.tag_id === 'auto') { const g = await waitingTagFor(fields.name); fields.tag_id = g ? g.id : null; }
    else if (p) await renamePersonTag(p, fields.name); // their own tag follows a rename
    const row = await savePerson(p, fields);
    await Promise.all([...[...chosen].filter((id) => !initialProjects.includes(id)).map((id) => putOnProject(row, id)), ...initialProjects.filter((id) => !chosen.has(id)).map((id) => takeOffProject(row, id))]);
    app.render();
    onDone(row);
  };
  sheet.showModal();
  if (!p) form.elements.name.focus();
}

// ---------- Reference item ----------
export function openReferenceEditor(r, { defaults = {}, onDone = () => {} } = {}) {
  const v = r || { title: '', body: '', topic: '', secret_value: '', project_id: null, ...defaults };
  const projects = db.projects.filter((p) => ['active', 'on_hold'].includes(p.status) || p.id === v.project_id).sort((a, b) => a.name.localeCompare(b.name));
  const sheet = openSheet(`<form method="dialog" class="gtd-sheet ref-form">
    <h2>${r ? 'Edit reference' : 'New reference'}</h2>
    <label>Title<input type="text" name="title" value="${esc(v.title)}" required maxlength="300" autocomplete="off" placeholder="Gate code, warranty, permit #…"></label>
    <div class="grid2"><label>Topic<input type="text" name="topic" value="${esc(v.topic || '')}" list="topic-list" maxlength="200" autocomplete="off" placeholder="Home, Smith job…">
      <datalist id="topic-list">${topics().map((x) => `<option value="${esc(x)}">`).join('')}</datalist></label>
      <label>Support material for<select name="project_id" data-create="project"><option value="">No project</option>${projects.map((p) => `<option value="${p.id}" ${p.id === v.project_id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label></div>
    <label>Hidden value <span class="hint">a code or number, shown only when you tap Show</span>
      <span class="secret-edit"><input type="password" name="secret_value" value="${esc(v.secret_value || '')}" maxlength="2000" autocomplete="off"><button type="button" class="btn small" data-peek>Show</button></span></label>
    <label>Notes<textarea name="body" rows="6" placeholder="Anything worth keeping">${esc(v.body || '')}</textarea></label>
    ${attachFieldHtml()}
    <div class="actions">${r ? `<button type="button" class="btn danger" data-archive>${r.archived_at ? 'Restore' : 'Archive'}</button>` : ''}
      <div class="right"><button type="button" class="btn" data-cancel>Cancel</button><button type="submit" class="btn primary">Save</button></div></div>
  </form>`);
  const form = $('form', sheet);
  const collectFiles = wireAttachField(form, 'reference_id', r && r.id);
  $('[data-cancel]', form).onclick = () => sheet.close();
  $('[data-peek]', form).onclick = (e) => { const i = form.elements.secret_value; i.type = i.type === 'password' ? 'text' : 'password'; e.target.textContent = i.type === 'password' ? 'Show' : 'Hide'; };
  const archive = $('[data-archive]', form);
  if (archive) archive.onclick = async () => { sheet.close(); await archiveReference(r, !r.archived_at); onDone(r); };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const fields = { title: f.get('title').trim(), topic: f.get('topic').trim(), project_id: f.get('project_id') || null, secret_value: f.get('secret_value') || null, body: f.get('body') };
    if (!fields.title) return;
    const files = collectFiles();
    sheet.close();
    const row = await saveReference(r, fields);
    if (files.length) await uploadFiles('reference_id', row.id, files);
    app.render();
    onDone(row);
  };
  sheet.showModal();
  if (!r) form.elements.title.focus();
}

export async function archiveReference(r, archived = true) {
  await saveReference(r, { archived_at: archived ? new Date().toISOString() : null });
  if (archived && location.hash === `#reference/${r.id}`) location.hash = '#reference';
  app.render();
  if (archived) toast(`Archived “${r.title}”`, [{ label: 'Undo', run: async () => { await saveReference(r, { archived_at: null }); app.render(); } }]);
}
