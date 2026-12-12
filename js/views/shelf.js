// The Shelf: books, beakers, businesses. Three shelves, read as stages in that order, holding only what was
// put there on purpose: a project, or an idea with no project yet. A tile is the item's name, the three
// shapes with its own marked, and when it was last worked on, because that is what the shelf is for:
// seeing what moved lately and what has gone quiet. A quiet one reads "gathering dust".
//
// The rules are js/shelf-rules.js, the data js/shelf.js, the item's sheet js/editors/shelf.js. A tile is
// dragged to another shelf with a mouse or a pen; the sheet's shelf buttons do the same for keys and phones.
import { db, app, $, esc, openSheet, toast, bySort, byId } from '../state.js';
import * as R from '../shelf-rules.js';
import { liveItems, awayItems, readItem, loadActivity, addIdea, shelveProject, moveItem, unmove, putAway, itemOfProject, isLiveProject, nameOf, shapeSvg, positionHtml } from '../shelf.js';
import { openShelfItem, redrawShelfItem } from '../editors/shelf.js';
import { navFlag, setNavFlag } from '../sidebar.js';

const COBWEB = '<svg class="sf-web" viewBox="0 0 40 40" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" aria-hidden="true"><path d="M40 0 4 6M40 0 14 22M40 0 30 34M40 0 39 38"/><path d="M28 2q-1 6 3 9 4 3 8 2"/><path d="M17 4q-1 10 6 15 7 5 16 4"/><path d="M8 5q0 13 9 20t22 8"/></svg>';
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const state = () => (app.shelf = app.shelf || { away: false });

function tileHtml(r) {
  const { item, dust, last, waiting } = r;
  const when = waiting ? '<span class="sf-when sf-wait">…</span>'
    : dust.dusty ? `<span class="sf-when sf-dustword">gathering dust · ${esc(R.spanWords(last.since))}</span>`
      : last.at ? `<span class="sf-when">${esc(R.agoWords(last.at))}</span>`
        : `<span class="sf-when sf-new">not worked on yet</span>`;
  const said = `${r.name}. ${R.shapeOf(item.shape).one}, ${R.shapeOf(item.shape).label.toLowerCase()}. ${dust.dusty ? `Gathering dust, ${R.spanWords(last.since)}` : last.at ? `Last worked on ${R.agoWords(last.at)}` : 'Not worked on yet'}.${r.open ? ` ${plural(r.open, 'question')} open.` : ''}`;
  return `<button type="button" class="sf-tile${dust.dusty ? ' dusty' : ''}" data-sf="open" data-id="${item.id}" data-sf-tile="${item.shape}" aria-label="${esc(said)}">
    ${dust.dusty ? COBWEB : ''}
    <span class="sf-top">${positionHtml(item.shape)}${r.open ? `<span class="sf-q" title="${r.open === 2 ? 'Neither question is answered yet' : 'One question is not answered yet'}">${r.open === 2 ? '2 questions open' : '1 question open'}</span>` : ''}</span>
    <b class="sf-name">${esc(r.name)}</b>
    ${when}
    <span class="sf-line">${esc(r.lately)}</span>
  </button>`;
}

function shelfHtml(s, rows) {
  const dusty = rows.filter((r) => r.dust.dusty).length;
  return `<section class="sf-shelf" data-sf-shelf="${s.key}" aria-label="${R.shelfName(s.key)}">
    <div class="sf-head"><span class="sf-head-ic">${shapeSvg(s.key, 26)}</span><h2>${s.many} <span class="sf-soft">· ${esc(s.label)}</span></h2>
      <span class="sf-count">${rows.length || ''}${dusty ? ` <span class="sf-count-dust">· ${dusty} gathering dust</span>` : ''}</span>
      <button type="button" class="btn small sf-add-btn" data-sf="add" data-shape="${s.key}" aria-label="Add to ${s.many}">+ Add</button></div>
    <div class="sf-row">${rows.map(tileHtml).join('') || `<p class="sf-empty">Nothing here yet. Press + Add${matchMedia('(hover: hover)').matches ? ', or drag something here' : ''}.</p>`}</div>
    <div class="sf-plank" aria-hidden="true"></div>
  </section>`;
}

export function viewShelf() {
  loadActivity();
  const st = state();
  const rows = liveItems().map((i) => readItem(i));
  const away = awayItems();
  const dusty = rows.filter((r) => r.dust.dusty).length;
  const open = rows.filter((r) => r.open).length;
  const sub = rows.length
    ? [plural(rows.length, 'thing') + ' on the shelf', dusty ? `<b class="sf-sub-dust">${dusty} gathering dust</b>` : '', open ? `${open} with questions open` : ''].filter(Boolean).join(' · ')
    : 'A shelf for the few things you are learning, trying and running. Put something on it.';
  return `<div class="view-head" data-ps-hint="Find something on the shelf…"><h1>Shelf</h1><span><button class="btn small" data-sf="add" data-shape="book" data-focus="idea">+ Idea</button> <button class="btn small primary" data-sf="add" data-shape="beaker" data-focus="project">Shelve a project</button></span></div>
    <p class="view-sub sf-sub">${sub}${away.length ? ` · <button type="button" class="link-btn" data-sf="toggle-away" aria-expanded="${!!st.away}">${st.away ? 'hide' : 'show'} ${away.length} taken off the shelf</button>` : ''}</p>
    <div class="sf-case">${R.SHAPES.map((s) => shelfHtml(s, R.sortShelf(rows.filter((r) => r.item.shape === s.key)))).join('')}</div>
    ${st.away && away.length ? `<h2 class="section-title">Taken off the shelf</h2><div class="group-list sf-away">${away.map((i) => `<div class="group-row sf-away-row"><span class="sf-away-name">${shapeSvg(i.shape, 18)} ${esc(nameOf(i))}<span class="group-sub">${esc(R.stageName(i.shape))} · taken off ${esc(R.agoWords(i.archived_at))}</span></span><span class="row-actions"><button class="btn small" data-sf="open" data-id="${i.id}">Open</button><button class="btn small" data-sf="bring-back" data-id="${i.id}">Put back</button></span></div>`).join('')}</div>` : ''}`;
}

// ----- the sidebar's row: a count per shelf, a badge for what is gathering dust, and a small list of those -----
// The row is index.html's (so the router's "active" mark stays on its link); this fills it. The list under it
// is closed until its chevron is pressed, and that choice is kept on the device with the other folded groups.
const DUST_SHOWN = 3;
const OPEN_FLAG = 'shelf-dust-open';
export function drawShelfNav() {
  const box = $('.tabs [data-nav="shelf"]');
  if (!box) return;
  const link = $('a', box); const fold = $('[data-sf-nav="fold"]', box); const list = $('.sf-nav-list', box);
  const hiddenInCustomize = (((app.settings || {}).sidebar || {}).hidden || []).includes('shelf');
  const rows = liveItems().map((i) => readItem(i));
  if (rows.length && !hiddenInCustomize) loadActivity();
  const dusty = R.dustiest(rows);
  const n = (key) => rows.filter((r) => r.item.shape === key).length;
  const counts = R.SHAPES.map((s) => `${n(s.key)} ${n(s.key) === 1 ? s.one.toLowerCase() : s.many.toLowerCase()} (${s.label.toLowerCase()})`).join(', ');
  link.innerHTML = `<span class="tab-icon">🧪</span><span class="sf-nav-name">Shelf</span>${rows.length ? `<span class="sf-nav-counts" aria-hidden="true">${R.SHAPES.map((s) => `<span class="sf-nav-n${n(s.key) ? '' : ' zero'}" title="${esc(`${R.shelfName(s.key)}: ${n(s.key)}`)}">${shapeSvg(s.key, 11)}${n(s.key)}</span>`).join('')}</span>` : ''}${dusty.length ? `<b class="sf-nav-dust" title="${dusty.length} gathering dust" aria-hidden="true">⏳${dusty.length}</b>` : ''}`;
  link.setAttribute('aria-label', rows.length ? `Shelf: ${counts}${dusty.length ? `; ${dusty.length} gathering dust` : ''}` : 'Shelf');
  link.title = rows.length ? `${counts}${dusty.length ? ` · ${dusty.length} gathering dust` : ''}` : 'Books, beakers and businesses: what you are planning, building and selling';
  const open = navFlag(OPEN_FLAG) && dusty.length > 0;
  box.classList.toggle('has-dust', dusty.length > 0);
  // Room for one two-digit number; with more, the row gives up its 🧪 (the three shapes still say what it is).
  box.classList.toggle('tight', `${R.SHAPES.map((x) => n(x.key)).join('')}${dusty.length || ''}`.length > 5);
  fold.hidden = !dusty.length;
  fold.setAttribute('aria-expanded', String(open));
  fold.setAttribute('aria-label', open ? 'Hide what is gathering dust' : `Show what is gathering dust (${dusty.length})`);
  fold.firstElementChild.textContent = open ? '▾' : '▸';
  list.hidden = !open;
  list.innerHTML = open ? `<span class="sf-nav-head">Gathering dust</span>${dusty.slice(0, DUST_SHOWN).map((r) => `<button type="button" class="sf-nav-row" data-sf-nav="open" data-id="${r.item.id}" title="${esc(`${r.name} · ${R.stageName(r.item.shape)}`)}"><span class="sf-nav-item">${shapeSvg(r.item.shape, 13)}<span>${esc(r.name)}</span></span><span class="sf-nav-days">${esc(R.quietWords(r.last, r.dust))}</span></button>`).join('')}${dusty.length > DUST_SHOWN ? `<a class="sf-nav-more" href="#shelf">${dusty.length - DUST_SHOWN} more on the shelf</a>` : ''}` : '';
}
document.addEventListener('click', (e) => {
  const el = e.target.closest && e.target.closest('.tabs [data-sf-nav]');
  if (!el) return;
  e.preventDefault();
  if (el.dataset.sfNav === 'fold') { setNavFlag(OPEN_FLAG, !navFlag(OPEN_FLAG)); drawShelfNav(); $('.tabs [data-sf-nav="fold"]').focus(); return; }
  if (el.dataset.sfNav === 'open') openShelfItem(el.dataset.id);
});

// The read of what was done lately arrives after the first draw: the sidebar's row at once, the page again
// when it is the one showing, but never under a drag or a field.
app.onShelfActivity = () => {
  drawShelfNav();
  redrawShelfItem();
  if (!location.hash.startsWith('#shelf')) return;
  if (drag) { drag.redraw = true; return; }
  const sheet = $('#sheet');
  if (sheet.open || $('#sheet2').open) return; // the sheet draws the page when it closes
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return; // typing in the page's search box
  app.render();
};

// ----- putting something on the shelf: a new idea, or a project you already have -----
const SHOWN = 40;
function addHtml(shape, q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const folderName = (p) => (p.folder_id && (byId(db.folders, p.folder_id) || {}).name) || '';
  const all = db.projects.filter(isLiveProject).filter((p) => { const hay = `${p.name} ${folderName(p)}`.toLowerCase(); return words.every((w) => hay.includes(w)); }).sort((a, b) => a.name.localeCompare(b.name));
  const free = all.filter((p) => !itemOfProject(p.id));
  const list = all.slice(0, SHOWN);
  return `<h2>Put on the shelf</h2>
    <div class="segmented sf-shape-pick" role="radiogroup" aria-label="Which shelf">${R.SHAPES.map((x) => `<label><input type="radio" name="shape" value="${x.key}" ${x.key === shape ? 'checked' : ''}><span>${shapeSvg(x.key, 18)} ${x.one} <i class="sf-soft">· ${esc(x.label)}</i></span></label>`).join('')}</div>
    <label>A new idea, with no project yet<span class="sf-add-row"><input type="text" name="name" maxlength="200" placeholder="Name it" autocomplete="off"><button type="submit" class="btn primary" data-sf-add-idea>Add</button></span></label>
    <label>Or a project you already have<input type="search" name="q" value="${esc(q)}" placeholder="Find one of your ${db.projects.filter(isLiveProject).length} projects…" autocomplete="off"></label>
    <div class="sf-pick" role="list">${list.map((p) => { const on = itemOfProject(p.id); return `<div class="sf-pick-row" role="listitem"><span class="sf-pick-name">${esc(p.name)}${folderName(p) ? `<span class="group-sub">${esc(folderName(p))}${p.status === 'on_hold' ? ' · on hold' : ''}</span>` : p.status === 'on_hold' ? '<span class="group-sub">on hold</span>' : ''}</span>${on ? `<span class="sf-pick-on">${shapeSvg(on.shape, 16)} on the shelf</span>` : `<button type="button" class="btn small" data-sf-shelve="${p.id}">Shelve</button>`}</div>`; }).join('') || `<p class="hint">No project matches “${esc(q)}”.</p>`}</div>
    ${all.length > SHOWN ? `<p class="hint">${all.length - SHOWN} more: type to narrow.</p>` : free.length === 0 && all.length ? '<p class="hint">Every project that matches is on the shelf already.</p>' : ''}
    <div class="actions"><span class="hint sf-add-said" aria-live="polite"></span><div class="right"><button type="button" class="btn" data-cancel>Done</button></div></div>`;
}
export function openAdd(shape = 'book', focus = 'idea') {
  const sheet = openSheet('<form method="dialog" class="sf-add"></form>');
  const form = $('form', sheet);
  let cur = R.SHAPE_KEYS.includes(shape) ? shape : 'book';
  const draw = (keep) => {
    const q = form.elements.q ? form.elements.q.value : '';
    const name = form.elements.name ? form.elements.name.value : '';
    const said = $('.sf-add-said', form) ? $('.sf-add-said', form).textContent : '';
    form.innerHTML = addHtml(cur, q);
    form.elements.name.value = name;
    $('.sf-add-said', form).textContent = said;
    if (keep && form.elements[keep]) { const el = form.elements[keep]; el.focus(); if (el.setSelectionRange) el.setSelectionRange(el.value.length, el.value.length); }
  };
  const say = (words) => { $('.sf-add-said', form).textContent = words; };
  draw();
  form.addEventListener('change', (e) => { if (e.target.name === 'shape') { cur = e.target.value; draw(); form.querySelector('input[name=shape]:checked').focus(); } });
  form.addEventListener('input', (e) => { if (e.target.name === 'q') draw('q'); });
  form.addEventListener('click', async (e) => {
    if (e.target.closest('[data-cancel]')) { sheet.close(); return; }
    const b = e.target.closest('[data-sf-shelve]');
    if (!b || b.disabled) return;
    b.disabled = true;
    const p = byId(db.projects, b.dataset.sfShelve);
    if (!p) return;
    await shelveProject(p, cur);
    app.render();
    draw();
    say(`“${p.name}” is on the shelf as ${R.aStage(cur)}.`);
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = form.elements.name.value.trim();
    if (!name) { form.elements.name.focus(); return; }
    form.elements.name.value = '';
    const row = await addIdea(name, cur);
    app.render();
    draw('name');
    if (row) say(`“${row.name}” is on the shelf as ${R.aStage(cur)}.`);
  });
  sheet.showModal();
  (focus === 'project' ? form.elements.q : form.elements.name).focus();
}

// From a project's own page: one press per shelf.
export function openShelveOne(project) {
  const sheet = openSheet(`<form method="dialog" class="sf-add sf-one"><h2>Put “${esc(project.name)}” on the shelf</h2>
    <div class="sf-one-row">${R.SHAPES.map((s) => `<button type="button" class="sf-stage-btn" data-as="${s.key}">${shapeSvg(s.key, 30)}<b>${s.one}</b><span class="sf-stage-sub">${esc(s.label)}</span></button>`).join('')}</div>
    <div class="actions"><div class="right"><button type="button" class="btn" data-cancel>Cancel</button></div></div></form>`);
  $('form', sheet).onclick = async (e) => {
    if (e.target.closest('[data-cancel]')) { sheet.close(); return; }
    const b = e.target.closest('[data-as]');
    if (!b) return;
    sheet.close();
    const row = await shelveProject(project, b.dataset.as);
    app.render();
    toast(`On the shelf as ${R.aStage(b.dataset.as)}`, [{ label: 'Open', run: () => openShelfItem(row.id) }]);
  };
  sheet.showModal();
}

// ----- a move, said and undoable -----
export async function moveTo(item, shape, { quiet = false } = {}) {
  const line = await moveItem(item, shape);
  app.render();
  if (line && !quiet) toast(`${nameOf(item)} is now ${R.aStage(shape)}`, [{ label: 'Undo', run: async () => { await unmove(line); app.render(); } }]);
  return line;
}

// ----- clicks in the page (data-sf) -----
export async function shelfAction(el) {
  const act = el.dataset.sf;
  const item = el.dataset.id ? byId(db.shelfItems || [], el.dataset.id) : null;
  if (act === 'open') { if (suppressClick) return; if (item) openShelfItem(item.id); return; }
  if (act === 'add') { openAdd(el.dataset.shape || 'book', el.dataset.focus || 'idea'); return; }
  if (act === 'shelve') { const p = byId(db.projects, el.dataset.project); if (p) openShelveOne(p); return; }
  if (act === 'toggle-away') { state().away = !state().away; app.render(); return; }
  if (act === 'bring-back' && item) { await putAway(item, false); app.render(); toast(`${nameOf(item)} is back on the shelf`); }
}

// ----- drag a tile to another shelf (mouse and pen; a finger scrolls, and uses the sheet's buttons) -----
// Pointer events on the window, as the tree's canvas does: the draw waits for the drop, and a press that
// never moved is still a click.
let drag = null;
let suppressClick = false;
const SLOP = 6;
const shelfAt = (x, y) => { const el = document.elementFromPoint(x, y); return el && el.closest ? el.closest('[data-sf-shelf]') : null; };
function onDown(e) {
  if (e.pointerType === 'touch' || e.button !== 0) return;
  const tile = e.target.closest && e.target.closest('#view [data-sf-tile]');
  if (!tile) return;
  drag = { tile, id: tile.dataset.id, from: tile.dataset.sfTile, x: e.clientX, y: e.clientY, moving: false, ghost: null, over: null };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
  window.addEventListener('keydown', onDragKey, true);
}
function onMove(e) {
  if (!drag) return;
  if (!drag.moving) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < SLOP) return;
    drag.moving = true;
    const box = drag.tile.getBoundingClientRect();
    drag.dx = drag.x - box.left; drag.dy = drag.y - box.top;
    const g = drag.tile.cloneNode(true);
    g.classList.add('sf-ghost'); g.removeAttribute('data-sf'); g.removeAttribute('data-sf-tile'); g.setAttribute('aria-hidden', 'true');
    g.style.width = `${box.width}px`; g.style.height = `${box.height}px`;
    document.body.append(g);
    drag.ghost = g;
    drag.tile.classList.add('sf-lifted');
    document.body.classList.add('sf-dragging');
  }
  e.preventDefault();
  drag.ghost.style.transform = `translate(${e.clientX - drag.dx}px, ${e.clientY - drag.dy}px) rotate(-1.5deg)`;
  const over = shelfAt(e.clientX, e.clientY);
  if (over !== drag.over) {
    if (drag.over) drag.over.classList.remove('sf-over', 'sf-over-same');
    drag.over = over;
    if (over) over.classList.add(over.dataset.sfShelf === drag.from ? 'sf-over-same' : 'sf-over');
  }
}
function endDrag() {
  window.removeEventListener('pointermove', onMove);
  window.removeEventListener('pointerup', onUp);
  window.removeEventListener('pointercancel', onCancel);
  window.removeEventListener('keydown', onDragKey, true);
  const d = drag; drag = null;
  if (!d) return null;
  if (d.ghost) d.ghost.remove();
  if (d.over) d.over.classList.remove('sf-over', 'sf-over-same');
  d.tile.classList.remove('sf-lifted');
  document.body.classList.remove('sf-dragging');
  return d;
}
async function onUp(e) {
  const d = endDrag();
  if (!d || !d.moving) return;
  suppressClick = true; setTimeout(() => { suppressClick = false; }, 0); // the click that follows a drag opens nothing
  const over = shelfAt(e.clientX, e.clientY);
  const to = over && over.dataset.sfShelf;
  const item = byId(db.shelfItems || [], d.id);
  if (item && to && to !== d.from) await moveTo(item, to);
  else if (d.redraw) app.render();
}
function onCancel() { const d = endDrag(); if (d && d.redraw) app.render(); }
function onDragKey(e) { if (e.key === 'Escape' && drag) { e.preventDefault(); e.stopPropagation(); onCancel(); } }
document.addEventListener('pointerdown', onDown);
