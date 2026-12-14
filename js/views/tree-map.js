import { styles } from './tree-map-style.js';
import { mapStore } from './tree-map-data.js';

export function mountTreeMap(host, hooks) {
  if (host.refreshMap) {
    host.refreshMap();
    return;
  }
  const store = mapStore(host.dataset.treeMap, hooks);
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>${styles}</style><div id="surface">
<nav aria-label="Tree controls"></nav>
<header></header>
<main id="layout">
<section id="work" aria-label="Tech tree">
<div id="stages"></div>
<div id="canvas" tabindex="0" aria-label="Tree map. Drag to pan, use plus and minus to zoom.">
<div id="lanes"></div>
<div id="world"><svg id="edges" width="1" height="1"></svg><div id="nodes"></div><div id="slot" hidden></div><svg width="1" height="1" id="ghost"></svg></div>
</div>
<div id="list" hidden></div>
<div id="dock"></div>
<div id="banner" hidden class="row"></div>
</section>
<aside id="rail" aria-label="Destination path" hidden></aside>
</main>
<section id="pop" class="panel" aria-label="Item editor" hidden></section>
<dialog id="modal"></dialog>
<div id="toast" class="row" hidden role="status"></div>
</div>`;
  const controller = new AbortController();
  const listen = (target, event, fn, capture = false) =>
    target?.addEventListener(event, fn, { signal: controller.signal, capture });
  const $ = (s) => root.querySelector(s),
    $$ = (s) => [...root.querySelectorAll(s)];
  const html = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const clamp = (v, l, h) => Math.max(l, Math.min(h, v));
  const paths = {
    up: 'M6 15l6-6 6 6',
    check: 'M5 12l5 5L20 6',
    completed: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M7 12l3 3 7-7',
    pause: 'M8 5v14M16 5v14',
    available: 'M4 13L14 2l-2 8h8L9 22l3-9z',
    pursuing: 'M3 12a9 9 0 1 0 9-9 M12 12l9-9m0 5V3h-5 M8 12a4 4 0 1 0 4-4',
    locked: 'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3m-4 5v2',
    proposed: 'M9 5q1 6 7 8-6 1-7 8-2-6-7-8 6-2 7-8z M18 2v6m-3-3h6m-2 12v4m-2-2h4',
    unmapped: 'M4 7a9 9 0 1 0 4-4 M10 9a2.5 2.5 0 1 1 4 2l-2 2v1m0 3v.2',
    plus: 'M12 5v14M5 12h14',
    minus: 'M5 12h14',
    x: 'M6 6l12 12M18 6L6 18',
    right: 'M9 5l7 7-7 7',
    down: 'M6 9l6 6 6-6',
    undo: 'M9 4L3 10l6 6M3 10h11q7 0 7 7v2',
    reset: 'M4 5v6h6 M4 11a8 8 0 1 1 2 7',
    search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
    help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 1 1 5 2l-2 2v1m0 3v.2',
    flag: 'M5 22V3c5-4 9 4 15 0v11c-7 4-9-4-15 0',
    six: 'M3 5l1.5 1.5L7 4m3 2h11M3 12l1.5 1.5L7 11m3 2h11M3 19l1.5 1.5L7 18m3 2h11',
    tree: 'M3 9h6v6H3zM15 3h6v6h-6zM15 15h6v6h-6zM9 12h3V6h3m-3 6v6h3',
    fit: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6M8 8h8v8H8z',
    full: 'M14 4h6v6m0-6-7 7M4 14v6h6m-6 0 7-7',
    exit: 'M20 10h-6V4m0 6 7-7M4 14h6v6m0-6-7 7',
    edit: 'M4 16 17 3l4 4L8 20l-5 1zm10-10 4 4',
    history: 'M3 4v6h6M3 10a9 9 0 1 1 2 8M12 7v5l4 2',
    unlink: 'M9 15l6-6M7 11l-3 3a4 4 0 0 0 6 6l3-3M11 7l3-3a4 4 0 0 1 6 6l-3 3M3 3l18 18',
    move: 'M12 2v20m-3-3 3 3 3-3M9 5l3-3 3 3M2 12h20m-3-3 3 3-3 3M5 9l-3 3 3 3',
    card: 'M3 5h18v14H3zM7 10h10m-10 4h6',
    milestone: 'M12 2l10 10-10 10L2 12z',
    project: 'M2 6h8l2 3h10l-2 11H3z',
    goal: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
    route:
      'M8 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0m14-10a3 3 0 1 1-6 0 3 3 0 1 1 6 0M8 17h10a2.5 2.5 0 1 0 0-5H6a2.5 2.5 0 0 1 0-5h10',
    list: 'M4 5h1m4 0h12M4 12h1m4 0h12M4 19h1m4 0h12',
  };
  paths.destination = paths.flag;
  const ico = (k, size = 17) =>
    `<svg aria-hidden="true" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[k]}"/></svg>`;
  const btn = (act, icon, label, css = 'btn', desc = label, extra = '') =>
    `<button type="button" data-act="${act}" class="${css}" title="${html(desc)}" aria-label="${html(desc)}" ${extra}>${icon ? ico(icon) : ''}${label}</button>`;
  const single = (act, icon, desc, extra = '') => btn(act, icon, '', 'icon', desc, extra);
  const closeBtn = (act) => single(act, 'x', 'Close');
  const kinds = ['card', 'milestone', 'project', 'goal', 'destination'];
  const cap = (t) => t[0].toUpperCase() + t.slice(1);
  const statusName = (s) => (s === 'pursuing' ? 'In progress' : s === 'unmapped' ? 'No path yet' : cap(s));
  const status = (s) => `<span class="status ${s}">${ico(s, 15)}${statusName(s)}</span>`;

  // Two-tone drawings for the five item kinds.
  const artPaths = {
    card: ['M4 8h32v24H4z', 'M11 16h18m-18 7h10'],
    milestone: ['M20 4l16 16-16 16L4 20z', 'M14 20l4 4 8-9'],
    project: ['M4 9h12l4 5h16v18H4z', 'M4 19h32'],
    destination: ['M8 6C14 0 26 14 33 6v17c-9 7-17-5-25 0z', 'M8 5v31'],
    goal: ['M35 20a15 15 0 1 1-30 0 15 15 0 1 1 30 0', 'M28 20a8 8 0 1 1-16 0 8 8 0 1 1 16 0M20 20l15-15m-6 0v6h6'],
  };
  function art(n) {
    const [shape, lines] = artPaths[n.kind] || artPaths.card;
    return `<span class="art ${state(n)}"><svg aria-hidden="true" viewBox="0 0 40 40" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"><path d="${shape}" fill="var(--lite)" fill-opacity=".58"/><path d="${lines}" fill="none"/></svg></span>`;
  }
  let db,
    stages,
    links,
    adjacent,
    busy = false;
  function snapshot(data = store.read()) {
    db = data;
    stages = db.stages.map((t) => t.name);
    links = new Map(db.edges.map(([a, b, l]) => [a + '|' + b, l]));
    db.edges = db.edges.map(([a, b]) => [a, b]);
    adjacent = [new Map(), new Map()];
    for (const pair of db.edges)
      for (const dir of [0, 1]) {
        const from = pair[1 - dir];
        if (!adjacent[dir].has(from)) adjacent[dir].set(from, []);
        adjacent[dir].get(from).push(pair);
      }
    if (!db.all.get(pathID)?.item) pathID = '';
    if (!db.all.get(selected)?.item) {
      selected = '';
      picking = '';
    }
  }
  const undoStack = [];
  let selected = '',
    pathID = '',
    filter = '',
    picking = '',
    listMode = innerWidth < 761,
    toastTimer;
  const canvas = $('#canvas'),
    pop = $('#pop'),
    rail = $('#rail'),
    modal = $('#modal');
  snapshot();
  const get = (id) => db.all.get(id);
  const optional = ([a, b]) => links.get(a + '|' + b)?.state === 'proposed';
  const related = (id, dir = 1, all = false) =>
    (adjacent[dir].get(id) || []).filter((e) => all || !optional(e)).map((e) => get(e[dir]));
  const needs = (n) => related(n.id, 0);
  const leads = (n) => related(n.id);
  const unmet = (n) => needs(n).filter((p) => !p.done);
  function state(n) {
    if (n.done) return 'completed';
    if (n.blocked || unmet(n).length) return 'locked';
    if (n.kind === 'destination' && !needs(n).length) return 'unmapped';
    return n.active ? 'pursuing' : 'available';
  }
  const ready = (n) => ['available', 'pursuing'].includes(state(n));
  function reach(id, dir = 1, all = false) {
    const seen = new Set(),
      q = [id];
    while (q.length) {
      const k = q.pop();
      if (seen.has(k)) continue;
      seen.add(k);
      for (const p of related(k, dir, all)) q.push(p.id);
    }
    return seen;
  }
  function trouble(a, b) {
    if (a === b) return 'An item cannot require itself.';
    if (links.has(a + '|' + b)) return 'These items are already linked in this direction.';

    if (reach(b, 1, true).has(a)) return 'That would create a cycle. The second item already leads to the first.';
    if (get(b)?.done) return 'Reopen the completed item before giving it a requirement.';
    return store.trouble(a, b);
  }
  const ordered = () => db.nodes.slice().sort((a, b) => a.c - b.c || a.r - b.r);
  const route = () => (pathID ? reach(pathID, 0) : null);
  function impact(n, scope = route()) {
    const future = [...reach(n.id)].filter((k) => k !== n.id && !get(k).done && (!scope || scope.has(k)));
    const opens = leads(n).filter((t) => future.includes(t.id) && unmet(t).length === 1);
    return { total: future.length, opens };
  }
  function ranked(scope = route()) {
    return (scope ? [...scope].map(get) : ordered())
      .filter(ready)
      .map((n) => ({ n, ...impact(n, scope) }))
      .sort((a, b) => b.total - a.total || b.opens.length - a.opens.length);
  }
  function notice(message, error = false, undo = true, jump = '') {
    const el = $('#toast');
    clearTimeout(toastTimer);
    el.classList.toggle('error', error);
    el.innerHTML = `<span>${html(message)}</span>${jump ? btn('jump', '', 'Show', 'link', 'Show unlocked item', `data-id="${jump}"`) : ''}${!error && undo && undoStack.length ? btn('undo', 'undo', 'Undo', 'link') : ''}${single('hideToast', 'x', 'Close notice')}`;
    el.hidden = false;
    toastTimer = setTimeout(() => (el.hidden = true), 4400);
  }
  function failure(e) {
    const msg = e.message || 'Could not save changes. Try again.';
    if (modal.open) {
      let el = modal.querySelector('.saveError');
      if (!el) {
        el = document.createElement('div');
        el.className = 'fail saveError';
        el.setAttribute('role', 'alert');
        ($('#plan') || modal).append(el);
      }
      el.textContent = msg;
      el.scrollIntoView({ block: 'nearest' });
    } else if ($('#invalid')) {
      $('#invalid').hidden = false;
      $('#invalid').textContent = msg;
    } else notice(msg, true);
  }
  function saving(flag) {
    busy = flag;
    $('#surface').setAttribute('aria-busy', String(flag));
  }
  async function write(message, operation, inspectAfter = false, reversing = false) {
    if (busy) return;
    saving(true);
    try {
      const before = new Map(db.nodes.map((n) => [n.id, state(n)]));
      const clearedBefore = stages.map((_, i) => cleared(i));
      const result = await operation();
      if (!result || !host.isConnected) return;
      snapshot();
      const opened = db.nodes.filter((n) => before.get(n.id) === 'locked' && ready(n));
      if (opened.length)
        message +=
          ' · Unlocked ' +
          opened
            .slice(0, 2)
            .map((n) => n.title)
            .join(', ') +
          (opened.length > 2 ? ' +' + (opened.length - 2) : '');
      stages.forEach((name, i) => {
        if (!clearedBefore[i] && cleared(i)) message += ' · ' + name + ' cleared';
      });
      if (reversing) undoStack.pop();
      else if (result.undo) {
        undoStack.push(result.undo);
        if (undoStack.length > 30) undoStack.shift();
      } else undoStack.length = 0;
      if (modal.open) modal.close();
      closePop();
      filter = '';
      picking = '';
      selected = get(result.focus)?.item ? result.focus : '';
      store.render();
      render();
      reveal(get(selected));
      if (inspectAfter && selected) inspect(selected);
      else if (selected) focusNode(selected);
      opened.forEach((t) => nodeEl(t.id)?.classList.add('opened'));
      if (result.native) $('#toast').hidden = true;
      else notice(message, false, !reversing, opened[0]?.id || '');
    } catch (e) {
      failure(e);
    } finally {
      saving(false);
    }
  }
  function undo() {
    if (undoStack.length)
      write(
        'Undone',
        async () => {
          await undoStack.at(-1)();
          return {};
        },
        false,
        true,
      );
  }
  function connect(a, b) {
    const reason = trouble(a, b);
    if (reason) return notice(reason, true);
    write('Linked items', () => store.link(a, b));
  }
  function unlink(a, b) {
    write('Removed requirement', () => store.unlink(a, b, links.get(a + '|' + b)));
  }
  function proposals(id) {
    return db.proposals
      .map((p, i) =>
        id && p.to !== id && p.from !== id
          ? ''
          : `<div class="proposal stack">
 <p><b>${html(get(p.to).title)}</b> would require <b>${html(p.title)}</b>.${p.from ? '' : ' Accepting creates a milestone.'}</p>
 ${p.link.why ? `<small>${html(p.link.why)}</small>` : ''}
 <div class="row">${btn('accept', 'check', 'Accept', 'btn primary grow', 'Accept proposal', `data-id="${i}"`)}${btn('dismiss', 'x', 'Dismiss', 'btn grow', 'Dismiss proposal', `data-id="${i}"`)}</div></div>`,
      )
      .join('');
  }
  const W = 224,
    H = 108,
    DX = 284,
    DY = 137;
  const X = (n) => n.c * DX,
    Y = (n) => n.r * DY;
  const extent = () => [(stages.length - 1) * DX + W, Math.max(0, ...db.nodes.map(Y)) + H];
  let tx = 0,
    ty = 0,
    z = 1,
    autoFit = true,
    miniState,
    editor = null,
    drag = null;
  function chromeUI() {
    $('nav').innerHTML = `<a class="back" href="#horizons/tree">‹ Trees</a>
 ${btn('classic', '', 'Classic', 'btn tiny classic', 'Classic board and stage settings')}
 <div class="grow"></div>
 <button id="find" data-act="search" aria-label="Find an item">${ico('search')}<span>Find an item</span><span class="grow"></span><kbd>⌘ K</kbd></button>
 ${btn('undo', 'undo', '<span>Undo</span>', 'quiet', 'Undo last change', undoStack.length ? '' : 'disabled')}
 ${btn('stage', 'plus', '<span>Stage</span>', 'quiet', 'Add stage')}<div class="spacer"></div>${single('help', 'help', 'How to use the tree')}`;
    $('header').innerHTML = `<div class="grow"><h1 title="${html(db.name)}">${html(db.name)}</h1><div class="legend">
 ${['completed', 'available', 'pursuing', 'locked', 'proposed', 'unmapped']
   .map((s) => {
     const count = s === 'proposed' ? db.proposals.length : db.nodes.filter((n) => state(n) === s).length;
     return count
       ? `<button data-act="${s === 'proposed' ? 'proposals' : 'filter'}" data-id="${s}" class="${s} ${filter === s ? 'on' : ''}" aria-pressed="${s === filter}" title="${s === 'proposed' ? 'Review proposed requirements' : 'Highlight ' + statusName(s).toLowerCase() + ' items'}"><span class="status">${ico(s, 15)}</span>${statusName(s)} <b>${count}</b></button>`
       : '';
   })
   .join('')}</div></div>
 <div class="tools">
 ${listMode && $('#surface').classList.contains('focus') ? single('full', 'exit', 'Exit full screen') : ''}${single('list', listMode ? 'tree' : 'list', listMode ? 'Show map' : 'List by stage')}
 <div class="spacer hid"></div>
 ${btn('dest', 'route', 'Trace path', 'btn ' + (pathID ? 'soft' : ''), 'Trace path to a destination')}
 ${btn('six', 'six', `<span>Today<span class="todaySuffix">’s list</span></span><span class="count">${db.six.length}/6</span>`, 'btn', 'Today’s list · Choose up to six cards')}
 ${btn('add', 'plus', 'Add item', 'btn primary')}
 </div>`;
    $('#dock').innerHTML =
      `<div id="zoom">${single('out', 'minus', 'Zoom out')}${btn('actual', '', Math.round(z * 100) + '%', '', 'Zoom to 100%', 'id="percent"')}${single('in', 'plus', 'Zoom in')}<div class="spacer"></div>${single('fit', 'fit', 'Fit all')}${single('full', $('#surface').classList.contains('focus') ? 'exit' : 'full', 'Toggle full screen')}</div>
 <span class="hint">Drag to pan · Scroll to zoom · Drag a dot to link · Right-click to add a card</span><div class="grow"></div><div id="mini" role="img" aria-label="Minimap" title="Click or drag to navigate"></div>`;
    $('#dock').hidden = listMode;
  }
  function cleared(c) {
    const group = db.nodes.filter((n) => n.c === c);
    return group.length > 0 && group.every((n) => n.done);
  }
  function stage(c) {
    const inStage = db.nodes.filter((n) => n.c === c),
      done = inStage.filter((n) => n.done).length;
    const clear = inStage.length && done === inStage.length;
    const current = c === ordered().find((n) => !n.done)?.c;
    const w = Math.max(122, W * z);
    return `<div class="stage ${clear ? 'cleared' : current ? 'current' : ''}" data-column="${c}" style="${listMode ? '' : `left:${tx + (DX * c + W / 2) * z - w / 2}px;width:${w}px;${z < 0.74 ? 'font-size:13px;gap:5px' : ''}`}"><span class="num">${String(c + 1).padStart(2, '0')}</span><button class="name" data-act="renameStage" data-id="${c}" title="Rename stage">${html(stages[c])}</button><span class="tally">${clear && (listMode || z > 0.67) ? ico('completed', 15) : ''}${done}/${inStage.length}</span>${listMode ? single('addCard', 'plus', 'Add card to ' + stages[c], `data-id="${c}"`) : ''}</div>`;
  }
  function nodeHTML(n, scope) {
    const s = state(n),
      id = n.id;
    const dim = (scope && !scope.has(id)) || (filter && filter !== s);
    const disabled = picking && trouble(...pair(id));
    const expl = leads(n)
      .map((t) => t.title)
      .join(', ');
    return `<button data-id="${id}" data-act="inspect" class="node ${s} ${selected === id ? 'selected' : ''} ${(dim || disabled) && selected !== id ? 'dim' : ''}" style="${listMode ? '' : `left:${X(n)}px;top:${Y(n)}px`}" title="${html(n.title + (expl ? ' → ' + expl : ''))}" aria-label="${html(n.title + ', ' + cap(n.kind) + ', ' + statusName(s))}">
 <span class="nodeMain">${art(n)}<strong>${html(n.title)}</strong></span>
 <span class="nodeFoot">${status(s)}<span class="type">${db.six.includes(id) ? ico('six', 15) : ico(n.kind, 14)}${cap(n.kind)}</span>${listMode ? `<small>${unmet(n).length ? unmet(n).length + ' unmet' : expl ? 'Leads to ' + leads(n).length : ''}</small>` : ''}</span>
 <span class="port" title="Drag to an item or blank space to add what comes next"></span></button>`;
  }
  function line(a, b) {
    const x = X(a) + W,
      y = Y(a) + H / 2,
      u = X(b) - 3,
      v = Y(b) + H / 2;
    if (b.c === a.c + 1) return `M${x} ${y} C${x + 38} ${y} ${u - 38} ${v} ${u} ${v}`;
    // Route across gaps when a link doubles back or skips a column.
    const min = Math.min(a.c, b.c),
      max = Math.max(a.c, b.c);
    const blocks = db.nodes.filter((n) => n.c >= min && n.c <= max);
    let band = -17,
      cost = Infinity;
    for (const h of [-17, ...blocks.flatMap((n) => [Y(n) - 17, Y(n) + H + 17])]) {
      if (blocks.some((n) => h >= Y(n) - 8 && h <= Y(n) + H + 8)) continue;
      const score = Math.abs(y - h) + Math.abs(v - h);
      if (score < cost) {
        cost = score;
        band = h;
      }
    }
    return `M${x} ${y}H${x + 20}V${band}H${u - 19}V${v}H${u}`;
  }
  function drawEdges(scope) {
    const colors = {
      green: '#43ad86',
      grey: '#a4adbf',
      purple: '#9380ed',
      gold: '#d89b2d',
      dash: '#a58ac9',
      lit: '#5b4df0',
    };
    $('#edges').innerHTML =
      `<defs>${Object.entries(colors)
        .map(
          ([k, c]) =>
            `<marker id="arrow${k}" viewBox="0 0 8 8" markerWidth="7" markerHeight="7" refX="7" refY="4" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0L8 4L0 8Z" fill="${c}"/></marker>`,
        )
        .join('')}</defs>` +
      db.edges
        .filter((e) => e.every((k) => get(k)?.item))
        .map((e) => {
          const [a, b] = e.map(get),
            d = line(a, b),
            dash = optional(e);
          const lit = e.includes(selected);
          const dim =
            (scope && (dash || !e.every((k) => scope.has(k)))) || (filter && !e.some((k) => state(get(k)) === filter));
          const color = lit
            ? 'lit'
            : dash
              ? 'dash'
              : a.done
                ? 'green'
                : ready(a)
                  ? a.active
                    ? 'gold'
                    : 'purple'
                  : 'grey';
          return `<g opacity="${dim && !lit ? 0.22 : 1}"><path class="edgeHit" d="${d}" data-act="edge" data-id="${e.join('|')}"/><path class="edge" d="${d}" style="--c:${colors[color]};stroke-linejoin:round" marker-end="url(#arrow${color})" ${dash ? 'stroke-dasharray="6 5"' : ''}/></g>`;
        })
        .join('');
  }
  function draw() {
    const scope = route(),
      items = ordered();
    $('#list').hidden = !listMode;
    canvas.hidden = $('#stages').hidden = listMode;
    $('#nodes').innerHTML = '';
    $('#list').innerHTML = '';
    if (listMode) {
      $('#list').innerHTML = stages
        .map(
          (_, c) =>
            `<section data-column="${c}">${stage(c)}${items
              .filter((n) => n.c === c)
              .map((n) => nodeHTML(n, scope))
              .join('')}</section>`,
        )
        .join('');
    } else {
      $('#nodes').innerHTML = items.map((n) => nodeHTML(n, scope)).join('');
      drawEdges(scope);
      transform();
    }
    $('#banner').hidden = !picking && !filter;
    $('#banner').innerHTML = picking
      ? `<span>${picking === 'requires' ? 'Pick a prerequisite for' : 'Pick what follows'} “${html(get(selected).title)}”</span>${btn('clear', '', 'Cancel', 'link')}`
      : filter
        ? `<span>Highlighting ${filter ? statusName(filter).toLowerCase() : ''}</span>${btn('clear', '', 'Show all', 'link')}`
        : '';
  }
  function render(refit = false) {
    chromeUI();
    drawRail();
    draw();
    if (!listMode && (refit || autoFit)) fit();
  }
  function transform() {
    if (listMode) return;
    $('#world').style.transform = `translate(${tx}px,${ty}px) scale(${z})`;
    canvas.style.backgroundPosition = `${tx}px ${ty}px`;
    $('#stages').innerHTML =
      z >= 0.52
        ? stages.map((_, c) => stage(c)).join('')
        : stages
            .map(
              (s, c) =>
                `<div class="stage" style="left:${tx + (DX * c + W / 2) * z - 9}px;font-size:12px" title="${html(s)}">${c + 1}</div>`,
            )
            .join('');
    $('#lanes').innerHTML = stages
      .slice(1)
      .map((_, i) => `<div class="lane" style="left:${tx + (i * DX + (DX + W) / 2) * z}px"></div>`)
      .join('');
    $('#percent').textContent = Math.round(z * 100) + '%';
    const [w, h] = extent(),
      mw = 150,
      mh = 64,
      s = Math.min((mw - 6) / w, (mh - 5) / h);
    const ox = (mw - w * s) / 2,
      oy = (mh - h * s) / 2;
    miniState = { s, ox, oy, mw, mh };
    $('#mini').innerHTML =
      `<svg viewBox="0 0 150 64" preserveAspectRatio="none" aria-hidden="true">${db.nodes.map((n) => `<rect class="${state(n)}" x="${ox + X(n) * s}" y="${oy + Y(n) * s}" width="${W * s}" height="${H * s}" rx="2" fill="var(--border)"/>`).join('')}<rect x="${Math.max(0.8, ox - (tx / z) * s)}" y="${Math.max(0.8, oy - (ty / z) * s)}" width="${Math.max(0, Math.min(mw - 0.8, ox + ((canvas.clientWidth - tx) / z) * s) - Math.max(0.8, ox - (tx / z) * s))}" height="${Math.max(0, Math.min(mh - 0.8, oy + ((canvas.clientHeight - ty) / z) * s) - Math.max(0.8, oy - (ty / z) * s))}" fill="#5b4df00d" stroke="#7968ef" stroke-width="1.3" rx="3"/></svg>`;
  }
  function usable() {
    return Math.max(150, canvas.clientHeight - (innerHeight <= 790 || innerWidth <= 760 ? 68 : 87));
  }
  function fit() {
    if (listMode) return;
    autoFit = true;
    const [w, h] = extent(),
      cw = canvas.clientWidth,
      ch = usable();
    z = Math.max(0.04, Math.min((cw - 42) / w, (ch - 36) / h, 1.32));
    tx = (cw - w * z) / 2;
    ty = (ch - h * z) / 2 + 5;
    transform();
  }
  function zoom(next, x = canvas.clientWidth / 2, y = usable() / 2) {
    autoFit = false;
    next = clamp(next, 0.04, 2.1);
    tx = x - ((x - tx) * next) / z;
    ty = y - ((y - ty) * next) / z;
    z = next;
    transform();
  }
  function reveal(n, center = false) {
    if (!n) return;
    if (listMode) {
      nodeEl(n.id)?.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (center && z < 0.84) zoom(0.91);
    const x = X(n) * z + tx,
      y = Y(n) * z + ty,
      w = canvas.clientWidth,
      h = usable();
    if (center || x < 12 || x + W * z > w - 14 || y < 10 || y + H * z > h) {
      autoFit = false;
      tx += center || W * z > w - 28 ? (w - W * z) / 2 - x : clamp(x, 16, w - W * z - 16) - x;
      ty += center || H * z > h - 20 ? (h - H * z) / 2 - y : clamp(y, 10, h - H * z - 10) - y;
      transform();
    }
  }
  const nodeEl = (id) => $('.node[data-id="' + id + '"]');
  function focusNode(id) {
    nodeEl(id)?.focus({ preventScroll: true });
  }
  function clearContext() {
    closePop();
    selected = '';
    filter = '';
    picking = '';
    pathID = '';
  }
  function closePop() {
    pop.hidden = true;
    pop.innerHTML = '';
    editor = null;
  }
  function escapePop() {
    const id = selected;
    closePop();
    selected = '';
    picking = '';
    draw();
    focusNode(id);
  }
  function placePop(rect) {
    pop.hidden = false;
    if (innerWidth <= 760) {
      pop.style.removeProperty('top');
      pop.style.removeProperty('left');
      return;
    }
    const w = pop.offsetWidth,
      h = pop.offsetHeight;
    const x = rect.right + w + 24 < innerWidth ? rect.right + 14 : rect.left - w - 14;
    pop.style.left = clamp(x, 10, innerWidth - w - 10) + 'px';
    pop.style.top = clamp(rect.top - 16, 10, innerHeight - h - 10) + 'px';
  }

  const item = (n, act = 'jump', hint = '', suffix = '') =>
    `<button class="item" data-act="${act}" data-id="${n.id}">${art(n)}<span class="grow">${html(n.title)}<small>${hint || cap(n.kind) + ' · ' + (n.item ? html(stages[n.c]) + ' · ' + statusName(state(n)) : 'Library')}</small></span>${suffix}</button>`;
  const pair = (id) => (picking === 'requires' ? [id, selected] : [selected, id]);
  function todayAction(id) {
    const pos = db.six.indexOf(id),
      full = db.six.length === 6;
    const title = pos >= 0 ? 'View today’s list' : full ? 'Manage today’s list' : 'Plan for today';
    const hint =
      pos >= 0
        ? 'This card is #' + (pos + 1) + ' on your list.'
        : full
          ? 'All six spots are taken. Remove a card to make room.'
          : 'Choose up to six cards. Review before saving.';
    return `<button class="todayAction" data-act="six">${ico('six', 19)}<span class="grow">${title}<small>${hint}</small></span>${ico('right', 16)}</button>`;
  }
  function inspect(id, center = false) {
    $('#toast').hidden = true;
    if (picking) return connect(...pair(id));
    if (modal.open) modal.close();
    const n = get(id);
    if (!n) return;
    if (!n.item) {
      closePop();
      store.open(id);
      return;
    }
    if (innerWidth <= 960 && !rail.hidden) rail.hidden = true;
    closePop();
    selected = id;
    filter = '';
    chromeUI();
    draw();
    reveal(n, center);
    const label = state(n),
      blocked = unmet(n),
      open = impact(n, null).opens;
    const links = (dir) => {
      const group = related(id, dir);
      if (!group.length) return '';
      return `<div><div class="group">${dir ? 'Unlocks' : 'Requires'} · ${group.length}</div>${group
        .map((t) => {
          const [a, b] = dir ? [n, t] : [t, n];
          const left = unmet(t).filter((r) => r !== n);
          const hint =
            dir && !t.done && !n.done
              ? left.length
                ? 'Also needs ' + html(left.map((p) => p.title).join(', '))
                : 'Opens when finished'
              : status(state(t));
          return `<div class="minirow">${item(t, 'jump', hint)}${single('unlink', 'unlink', 'Unlink ' + t.title, `data-id="${a.id}|${b.id}"`)}</div>`;
        })
        .join('')}</div>`;
    };
    pop.innerHTML = `<div class="stack">
 <div class="row">${status(label)}<small class="grow">${cap(n.kind)} · ${html(stages[n.c])}</small>${n.versions?.length ? single('history', 'history', 'Edit history') : ''}${single('edit', 'edit', 'Edit name and description')}${closeBtn('close')}</div>
 <h2><button class="editable" data-act="edit" title="Edit name">${html(n.title)}</button></h2>
 <div class="sub"><button class="editable${n.note ? '' : ' empty'}" data-act="edit" data-id="note" title="Edit description">${html(n.note || '+ Add a description')}</button></div>
 ${proposals(id)}
 <div class="segment" role="group" aria-labelledby="stepLabel">
 <div id="stepLabel">Add a step</div>
 ${n.done ? '' : btn('requires', 'plus', 'Before', '', 'Before · This item requires the new step')}${btn('unlocks', 'plus', 'After', '', 'After · This item unlocks the new step')}${btn('parallel', 'plus', 'Alongside', '', 'Alongside · Add a parallel step without a link')}</div>
 <div id="info" class="stack">
 ${label === 'unmapped' ? '<p class="note">Choose Before to add the first step toward this destination.</p>' : blocked.length && !n.done ? `<div class="note">Waiting on ${blocked.length} requirement${blocked.length > 1 ? 's' : ''}.</div>` : ready(n) && open.length ? `<p class="note">Finishing now opens <b>${html(open.map((t) => t.title).join(', '))}</b>.</p>` : ''}
 <div class="row wrap">
 ${n.done ? btn('finish', 'undo', 'Reopen') : ready(n) ? btn('finish', 'check', 'Complete', 'btn primary grow') + btn('pursue', n.active ? 'pause' : 'pursuing', n.held ? 'Start project' : n.active ? 'Pause work' : 'Start working', 'btn grow', n.held ? 'Start project · Make active across the app' : n.active ? 'Pause work · Mark as available' : 'Start working · Mark as in progress on this device') : ''}
 ${n.kind === 'destination' ? btn('trace', 'route', 'Trace path', 'btn soft grow') : ''}
 </div>
 ${n.kind === 'card' && ((ready(n) && n.canPlan) || db.six.includes(id)) ? todayAction(id) : ''}
 ${label === 'locked' && !blocked.length ? `<p class="note">${n.gated ? 'Finish the previous stages first.' : 'Open the item to check its availability.'}</p>` : ''}
 ${n.held ? '<small>Project on hold. Starting it will reactivate the project.</small>' : ''}
 ${label === 'locked' && n.kind === 'project' && !n.held ? btn('hold', 'pause', 'Put project on hold') : ''}
 </div>
 <div id="relations" class="stack">${links(0)}${links(1)}</div>
 <div class="rule"></div>
 <div class="row between">${btn('open', '', 'Open ' + n.kind, 'link')}${btn('detach', '', 'Take off tree', 'link', 'Keeps the item and links in your library')}</div>
 <div class="row"><small class="grow">Move item</small>${['←', '↑', '↓', '→'].map((val, i) => btn('nudge', '', val, 'btn tiny', ['Stage left', 'Move up', 'Move down', 'Stage right'][i], `data-id="${i}" ${[n.c === 0, n.r === 0, false, n.c === stages.length - 1][i] ? 'disabled' : ''}`)).join('')}</div></div>`;
    pop.scrollTop = 0;
    placePop(nodeEl(id).getBoundingClientRect());
    if (innerWidth > 760)
      pop.querySelector('.segment button:not(:disabled),[data-act=accept]')?.focus({ preventScroll: true });
  }
  // Text revisions are local to one item. Restoring never rewinds its links or progress.
  function updateText(n, title, note, restore = false) {
    const message = restore ? 'Earlier version restored' : 'Changes saved';
    write(message, () => store.edit(n, title, note), true);
  }
  function textHistory(n) {
    const version = (v, i) => `<div class="version stack ${i < 0 ? 'current' : ''}">
 <div class="row between"><small>${i < 0 ? 'Current version' : (i === 0 ? 'Previous version' : 'Earlier version') + ' · ' + new Date(v.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</small>
 ${i < 0 ? '' : btn('restoreText', 'undo', 'Restore', 'btn tiny', 'Restore this name and description', `data-id="${i}" ${n.title === v.title && (n.note || '') === v.note ? 'disabled' : ''}`)}</div>
 <h3>${html(v.title)}</h3><p class="sub">${html(v.note || 'No description')}</p></div>`;
    pop.innerHTML = `<div class="stack"><div class="row between">${btn('backItem', '', '‹ Back to item', 'link')}${closeBtn('close')}</div>
 <h2>Edit history</h2><p class="sub">On this device only. Restore just the name and description. Links, progress and placement stay as they are.</p>
 ${version(n, -1)}${n.versions.map(version).join('')}</div>`;
    pop.scrollTop = 0;
    placePop(nodeEl(n.id).getBoundingClientRect());
    pop.querySelector('button').focus({ preventScroll: true });
  }
  function editText(n, field) {
    const rect = pop.getBoundingClientRect();
    pop.innerHTML = `<form id="detailsForm" class="stack">
 <div class="row">${status(state(n))}<small class="grow">${cap(n.kind)} · ${html(stages[n.c])}</small></div>
 <label class="field">Name<input id="editName" required maxlength="120" autocomplete="off"></label>
 <label class="field">Description<textarea id="editNote" rows="4" placeholder="Add a description…"></textarea></label>
 <div id="editHint" class="fail" role="status"></div>
 <div class="row">${btn('backItem', '', 'Cancel', 'btn')}<button class="btn primary" type="submit" disabled>${ico('check')}Save changes</button></div>
 </form>`;
    const form = $('#detailsForm'),
      title = $('#editName'),
      note = $('#editNote'),
      submit = form.querySelector('[type=submit]');
    title.value = n.title;
    note.value = n.note || '';
    form.oninput = () => {
      const blank = !title.value.trim();
      form.dataset.dirty = String(title.value !== n.title || note.value !== (n.note || ''));
      submit.disabled = blank || (title.value.trim() === n.title && note.value.trim() === (n.note || ''));
      $('#editHint').textContent = blank ? 'Give this item a name before saving.' : '';
    };
    form.onsubmit = (e) => {
      e.preventDefault();
      if (!submit.disabled) updateText(n, title.value.trim(), note.value.trim());
    };
    pop.scrollTop = 0;
    pop.style.top = clamp(rect.top, 10, innerHeight - pop.offsetHeight - 10) + 'px';
    const input = field === 'note' ? note : title;
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }
  function pendingText() {
    return $('#detailsForm')?.dataset.dirty === 'true';
  }
  function edgePanel(a, b, rect) {
    const from = get(a),
      to = get(b);
    if (optional([a, b])) return inspect(b);
    selected = '';
    closePop();
    draw();
    pop.innerHTML = `<div class="stack"><div class="row between"><h3>${from.kind === 'card' && to.kind === 'card' ? 'Waits for' : 'Requirement'}</h3>${closeBtn('close')}</div><p><b>${html(to.title)}</b> requires <b>${html(from.title)}</b>.</p>${btn('unlink', 'unlink', 'Unlink', 'btn', 'Unlink', `data-id="${a}|${b}"`)}</div>`;
    placePop(rect);
    pop.querySelector('[data-act=unlink]').focus({ preventScroll: true });
  }
  const options = (arr, selected) =>
    arr.map((t, i) => `<option value="${i}" ${i === selected ? 'selected' : ''}>${html(cap(t))}</option>`).join('');
  function field(id, label, items, index) {
    return `<label class="field grow">${label}<span class="selectWrap"><select id="${id}">${options(items, index)}</select>${ico('down', 16)}</span></label>`;
  }
  function compose(mode, point = null) {
    const n = get(selected),
      adding = mode === 'new',
      peer = mode === 'parallel';
    const c = point?.c ?? (adding ? 0 : clamp(n.c + (peer ? 0 : mode === 'requires' ? -1 : 1), 0, stages.length - 1));
    const rect =
      point?.rect || (n && nodeEl(n.id)?.getBoundingClientRect()) || $('[data-act=add]').getBoundingClientRect();
    const title = {
      new: 'Add an item',
      requires: 'What comes first?',
      unlocks: 'What comes next?',
      parallel: 'What can happen alongside it?',
    }[mode];
    const topic = n ? `<b>“${html(n.title)}”</b>` : '';
    const explanation = adding
      ? ''
      : peer
        ? `This step sits beside ${topic}. Neither has to wait for the other.`
        : mode === 'requires'
          ? `Finish this step before you start ${topic}.`
          : n.done
            ? `${topic} is complete. Add the next step here.`
            : `This step waits until you finish ${topic}.`;
    editor = { mode, c, point, rect, index: -1, existing: false };
    pop.innerHTML = `<div id="entry" class="stack">
 <div class="row between">${n ? btn('backItem', '', '‹ Back to item', 'link') : ''}<div class="grow"></div>${closeBtn('close')}</div>
 <h2>${title}</h2>
 ${explanation ? `<p>${explanation}</p>` : ''}
 <input id="name" autocomplete="off" maxlength="120" placeholder="${adding ? 'Name your item' : 'Name the new step'}" aria-label="Item name">
 <div id="invalid" role="alert" class="fail" hidden></div>
 <div id="newFields" class="stack">
 <details id="settings">
 <summary><span id="defaults"></span><span class="row">Change ${ico('down', 15)}</span></summary>
 <div class="row fields">${field('kind', 'Item type', kinds, 0)}${peer ? '' : field('stage', 'Stage', stages, c)}</div>
 </details>
 ${btn('create', 'plus', 'Add card', 'btn primary')}
 </div>
 <div id="matches" hidden></div><div class="rule"></div>
 <button type="button" class="link switch" data-act="switchMode"></button>
 </div>`;
    const input = $('#name');
    input.oninput = () => {
      $('#invalid').hidden = true;
      if (editor.existing) matches();
    };
    const settings = $('#settings');
    settings.onchange = () => {
      const kind = kinds[$('#kind').selectedIndex],
        action = $('#newFields [data-act=create]');
      $('#defaults').textContent = cap(kind) + ' in ' + stages[$('#stage')?.selectedIndex ?? c];
      action.innerHTML = ico('plus') + 'Add ' + kind;
      action.setAttribute('aria-label', 'Add ' + kind);
      action.title = 'Add ' + kind;
    };
    settings.onchange();
    settings.ontoggle = () => {
      if (editor?.rect === rect && settings.isConnected) placePop(rect);
    };
    entryMode(false);
    placePop(rect);
    input.focus({ preventScroll: true });
    input.select();
    pop.scrollTop = 0;
  }
  function entryMode(existing) {
    const input = $('#name'),
      canLink = ['requires', 'unlocks'].includes(editor.mode);
    editor.existing = existing;
    editor.index = -1;
    $('#invalid').hidden = true;
    $('#newFields').hidden = existing;
    $('#matches').hidden = !existing;
    input.placeholder = existing ? 'Search by name' : editor.mode === 'new' ? 'Name your item' : 'Name the new step';
    $('#entry .switch').innerHTML = existing
      ? ico('plus') + 'Create a new item'
      : ico('search') + (canLink ? 'Link an existing item' : 'Use an item from the library');
    if (existing) matches();
    else placePop(editor.rect);
    input.focus({ preventScroll: true });
  }
  function matches() {
    const { mode, rect } = editor;
    const q = $('#name').value.trim().toLowerCase();
    const canLink = ['requires', 'unlocks'].includes(mode);
    const pool = [
      ...(canLink ? ordered().filter((n) => n.id !== selected) : []),
      ...store.library().filter((n) => !get(n.id)?.item),
    ];
    const hits = pool
      .filter((n) => n.title.toLowerCase().includes(q))
      .sort((a, b) => Number(b.title.toLowerCase().startsWith(q)) - Number(a.title.toLowerCase().startsWith(q)))
      .slice(0, 50);
    editor.index = hits.length ? 0 : -1;
    $('#invalid').hidden = true;
    $('#matches').innerHTML =
      `<div class="row between"><div class="group">${canLink ? 'Choose an item' : 'Library'}</div>${canLink ? btn('pick', 'tree', 'Pick on tree', 'link') : ''}</div><div class="roll">${hits.map((n) => item(n, 'reuse', '', ico('right', 14))).join('') || '<small>No matches. Try another name or create a new item.</small>'}</div>`;
    $('#matches .item')?.classList.add('chosen');
    placePop(rect);
  }
  function create(existing = '') {
    const { mode, point } = editor,
      n = get(selected),
      name = $('#name').value.trim(),
      kind = kinds[$('#kind')?.selectedIndex || 0];
    const fail = (msg) => {
      $('#invalid').textContent = msg;
      $('#invalid').hidden = false;
      placePop(editor.rect);
    };
    if (!existing && !name) return fail('Enter a name first.');
    if (existing && get(existing)?.item && ['requires', 'unlocks'].includes(mode)) {
      const reason = trouble(...(mode === 'requires' ? [existing, selected] : [selected, existing]));
      if (reason) return fail(reason);
    }
    const c = $('#stage')?.selectedIndex ?? editor.c;
    const spec = existing ? { id: existing } : { title: name, kind };
    insertNode(spec, c, point?.r ?? (mode === 'new' ? 0 : n.r + (mode === 'parallel' ? 1 : 0)), mode);
  }
  function insertNode(spec, c, r, mode = 'new') {
    while (db.nodes.some((t) => t.c === c && t.r === r)) r++;
    const message =
      mode === 'new' ? 'Added to tree' : mode === 'parallel' ? 'Added alongside without a link' : 'Linked items';
    write(message, () => store.add(spec, db.stages[c].id, r, selected, mode));
  }
  function moveTo(n, c, r, swap = false) {
    if (!db.stages[c] || r < 0) return;
    write('Moved ' + n.title, () => store.move(n, db.stages[c].id, r, swap));
  }
  function nudge(n, i) {
    const [dc, dr] = [
      [-1, 0],
      [0, -1],
      [0, 1],
      [1, 0],
    ][i];
    moveTo(n, n.c + dc, n.r + dr, !!dr);
  }
  function dialog(title, body) {
    closePop();
    $('#toast').hidden = true;
    modal.innerHTML = `<div class="stack"><div class="row between"><h2>${html(title)}</h2>${closeBtn('cancel')}</div>${body}</div>`;
    if (!modal.open) modal.showModal();
    modal.scrollTop = 0;
  }
  function addCard(c, r = 0) {
    dialog(
      'Add card to ' + stages[c],
      `
 <form id="cardForm" class="stack">
 <label class="stack">Card name
 <input id="cardTitle" autocomplete="off" placeholder="What needs doing?" maxlength="120" required></label>
 <label class="stack"><span>Description <small>(optional)</small></span>
 <textarea id="cardNote" rows="3" placeholder="Add details or context…"></textarea></label>
 <div class="row between">${btn('cancel', '', 'Cancel')}<button type="submit" class="btn primary" disabled>${ico('plus')}Add card</button></div>
 </form>`,
    );
    const form = $('#cardForm'),
      input = $('#cardTitle');
    input.oninput = () => (form.querySelector('[type=submit]').disabled = !input.value.trim());
    form.onkeydown = (e) => {
      if (!e.isComposing && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        form.requestSubmit();
      }
    };
    form.onsubmit = (e) => {
      e.preventDefault();
      const title = input.value.trim();
      if (title) insertNode({ title, note: $('#cardNote').value.trim(), kind: 'card' }, c, r);
    };
    input.focus();
  }
  let searchIndex = 0;
  function find(dest = false) {
    dialog(
      dest ? 'Trace a destination' : 'Find an item',
      `<input id="query" aria-label="Search" placeholder="${dest ? 'Search destinations' : 'Search items, types or stages'}" autocomplete="off"><div class="roll" id="results"></div>`,
    );
    const input = $('#query');
    const refresh = () => {
      searchIndex = 0;
      const query = input.value.toLowerCase().trim();
      const rows = ordered().filter(
        (n) =>
          (!dest || n.kind === 'destination') &&
          [n.title, n.kind, stages[n.c]].some((t) => t.toLowerCase().includes(query)),
      );
      $('#results').innerHTML =
        rows
          .map((n) =>
            item(
              n,
              dest ? 'trace' : 'jump',
              dest ? `${reach(n.id, 0).size - 1} prerequisites · ${status(state(n))}` : '',
              ico(dest ? 'route' : 'right'),
            ),
          )
          .join('') ||
        (dest && !query
          ? '<p>To trace a path, add a destination to this tree and give it a step that comes before it.</p>'
          : '<p>No matching items.</p>');
      $('#results .item')?.classList.add('chosen');
    };
    input.oninput = refresh;
    refresh();
    input.focus();
  }
  function startTrace(id) {
    if (modal.open) modal.close();
    clearContext();
    pathID = id;
    render(true);
  }
  function drawRail() {
    rail.hidden = !pathID;
    if (!pathID) return;
    const n = get(pathID),
      scope = route(),
      items = [...scope].map(get).filter((t) => t !== n);
    const done = items.filter((t) => t.done),
      next = ranked(scope),
      waiting = items.filter((t) => !ready(t) && !t.done);
    const rows = (group) =>
      group
        .map((t) =>
          item(
            t,
            'jump',
            state(t) === 'unmapped'
              ? 'No path yet'
              : t.done
                ? 'Completed'
                : unmet(t).length
                  ? html(
                      'Needs ' +
                        unmet(t)
                          .map((r) => r.title)
                          .join(', '),
                    )
                  : t.gated
                    ? 'Waiting for an earlier stage'
                    : 'Unavailable',
          ),
        )
        .join('');
    rail.innerHTML = `<div class="stack">
 <div><div class="row between"><div class="eyebrow">Destination path</div>${closeBtn('endTrace')}</div>
 <h2>${html(n.title)}</h2><div class="row between">${status(state(n))}${btn('jump', 'search', 'Show item', 'link', 'Show item', `data-id="${n.id}"`)}</div>
 </div>
 <div class="stack">${items.length ? `<div class="row between"><small>${done.length} of ${items.length} prerequisites done</small><b>${Math.round((done.length / items.length) * 100)}%</b></div><div class="progress"><div style="width:${(100 * done.length) / items.length}%"></div></div>` : '<p>No path yet. Open the destination and add a requirement to get started.</p>'}</div>
 <div class="section"><h3>Next actions · ${next.length}</h3>
 <p>Ranked by how many unfinished items depend on each action along this path.</p>
 ${next.map(({ n: t, total, opens }, i) => item(t, 'jump', `${i === 0 && total ? 'Highest impact · ' : ''}${total} downstream<br>${opens.length ? 'Opens ' + html(opens.map((x) => x.title).join(', ')) : 'Opens ' + (t === n ? 'the destination' : '0 immediately')}`, `<span class="rank">${i + 1}</span>`)).join('')}
 ${n.done ? '<p>Destination reached.</p>' : ''}
 </div>
 ${btn('sixPath', 'six', 'Choose cards for today', 'btn primary')}
 <div class="section"><details open><summary>Waiting · ${waiting.length}</summary>${rows(waiting)}</details>
 <details><summary>Completed · ${done.length}</summary>${rows(done)}</details></div>
 <div class="row between">${btn('dest', 'route', 'Change path', 'link')}${btn('endTrace', '', 'Show all', 'link')}</div>
 </div>`;
  }
  let draft = [],
    suggestions = [],
    sixScope,
    planHistory = [];
  async function six(onPath = false, preferred = '') {
    if (busy) return;
    saving(true);
    try {
      snapshot(await store.loadSix());
    } catch (e) {
      failure(e);
      return;
    } finally {
      saving(false);
    }
    if (!host.isConnected) return;
    render();
    sixScope = onPath ? route() : null;
    suggestions = ranked(sixScope).filter((o) => o.n.kind === 'card' && o.n.canPlan);
    draft = db.six.slice();
    planHistory = [];
    if (preferred && draft.length < 6 && !draft.includes(preferred) && suggestions.some((o) => o.n.id === preferred)) {
      planHistory.push(draft);
      draft = [...draft, preferred];
    }
    closePop();
    $('#toast').hidden = true;
    modal.innerHTML = `<div id="plan">
  <div class="row planTop"><span class="planLogo">${ico('six', 25)}</span>
   <div class="grow"><h2>Plan for today</h2><p>Choose up to six cards. Put the one you want to start with first.</p></div>
   ${closeBtn('cancel')}
  </div>
  <div class="planBody">
   <section class="priorities" aria-label="Today’s list"></section>
   <section class="planOptions" aria-label="Available cards">
    <div class="row sectionHead"><h3>Available cards</h3><span class="count" id="availableCount"></span></div>
    ${sixScope ? `<p class="scope">Toward <b>${html(get(pathID).title)}</b></p>` : ''}
    ${suggestions.length > 6 ? '<input id="planSearch" type="search" autocomplete="off" aria-label="Find an available card" placeholder="Find a card…">' : ''}
    <div id="candidates"></div>
   </section>
  </div>
  <div class="row planBottom">
   ${btn('undoPlan', 'undo', 'Undo', 'link', 'Undo last change to this plan')}
   <div class="grow"></div>
   ${btn('cancel', '', 'Cancel', 'btn')}
   ${btn('approve', 'check', 'Save today’s list', 'btn primary')}
  </div>
 </div>`;
    if ($('#planSearch')) $('#planSearch').oninput = planChoices;
    plan();
    modal.showModal();
  }
  function planChoices() {
    const q = $('#planSearch')?.value.trim().toLowerCase() || '';
    const available = suggestions.filter(({ n }) => !draft.includes(n.id));
    const choices = available.filter(({ n }) => n.title.toLowerCase().includes(q));
    const full = draft.length === 6;
    $('#availableCount').textContent = choices.length;
    $('#candidates').innerHTML =
      choices
        .map(({ n, opens }) => {
          const leadsTo = leads(n).filter((t) => !t.done && (!sixScope || sixScope.has(t.id)));
          const target = opens[0] || leadsTo[0];
          const reason = target
            ? (opens.length ? 'Opens ' : 'Helps unlock ') + '“' + target.title + '”'
            : n.active
              ? ''
              : 'Ready to start';
          return `<button class="candidate" data-act="addPick" data-id="${n.id}" data-six="${n.id}" ${full ? 'disabled' : ''} aria-label="Add ${html(n.title)} to today’s list. ${n.active ? 'In progress. ' : ''}${html(reason)}">
    ${art(n)}<span class="grow"><strong>${html(n.title)}</strong>${n.active ? status('pursuing') : ''}${reason ? `<small>${html(reason)}</small>` : ''}</span><span class="addMark">${ico('plus', 18)}</span>
  </button>`;
        })
        .join('') ||
      `<p class="note">${available.length ? 'No matches. Try another name.' : suggestions.length ? 'All available cards are on your list.' : sixScope ? 'There are no available cards on this path.' : 'No cards are available yet.'}</p>`;
  }
  function plan() {
    const picked = draft.map(get),
      full = picked.length === 6;
    const changed = JSON.stringify(draft) !== JSON.stringify(db.six);
    const count = Math.min(6 - picked.length, suggestions.filter((o) => !draft.includes(o.n.id)).length);
    const scroller = $('.planBody'),
      top = scroller.scrollTop;
    $('.priorities').innerHTML =
      `<div class="row sectionHead between"><h3>Today’s list</h3><small aria-live="polite">${picked.length} of 6</small></div>
  <div class="slots" aria-hidden="true">${Array.from({ length: 6 }, (_, i) => `<i class="${i < picked.length ? 'used' : ''}"></i>`).join('')}</div>
  <ol>${picked
    .map(
      (n, i) => `<li class="row priority">
    <span class="rank">${i + 1}</span><div class="grow"><strong>${html(n.title)}</strong>${status(state(n))}</div>
    <div class="row controls">
    ${picked.length > 1 ? single('higher', 'up', 'Move ' + n.title + ' up', `data-id="${i}" ${i ? '' : 'disabled'}`) + single('lower', 'down', 'Move ' + n.title + ' down', `data-id="${i}" ${i === picked.length - 1 ? 'disabled' : ''}`) : ''}
    ${single('remove', 'x', 'Remove ' + n.title + ' from today’s list', `data-id="${n.id}"`)}
    </div></li>`,
    )
    .join('')}</ol>
  ${picked.length ? '' : '<div class="emptyPlan"><strong>What will you work on first?</strong><p>Use + to add a card to your list.</p></div>'}
  ${count ? btn('suggest', 'proposed', `Add ${count} suggested card${count === 1 ? '' : 's'}`, 'suggest', 'Add suggested cards in order of how much they help unlock') : ''}
  ${full ? '<p class="planHint">Your list is full. Remove a card to make room.</p>' : ''}`;
    planChoices();
    $('#plan [data-act=approve]').disabled = !changed;
    $('#plan [data-act=undoPlan]').disabled = !planHistory.length;
    scroller.scrollTop = top;
  }
  function updatePlan(next, focus = '') {
    if (next.length > 6 || JSON.stringify(next) === JSON.stringify(draft)) return;
    planHistory.push(draft);
    draft = next;
    plan();
    if (focus) $(focus)?.focus({ preventScroll: true });
  }
  function undoPlan() {
    if (!planHistory.length) return;
    draft = planHistory.pop();
    plan();
  }
  function movePick(i, delta) {
    const j = i + delta;
    if (j < 0 || j >= draft.length) return;
    const next = draft.slice();
    [next[i], next[j]] = [next[j], next[i]];
    const direction = delta === 1 ? 'lower' : 'higher',
      reverse = delta === 1 ? 'higher' : 'lower';
    const act = j + delta < 0 || j + delta >= next.length ? reverse : direction;
    updatePlan(next, `.priority [data-act="${act}"][data-id="${j}"]`);
    $('.priority:focus-within')?.scrollIntoView({ block: 'nearest' });
  }
  function help() {
    dialog(
      'Using the Tech Tree',
      `
 <p>Changes to items and links apply across the app. Undoing an addition removes it from this tree and keeps the item in your library. Use Classic to organize stages or rename the tree.</p>
 <div><h3>Add a card</h3><p>Right-click in a column or on its heading. In list view, tap + beside the stage. Enter a name and an optional description. Choose Add card or press ⌘/Ctrl + Enter.</p></div>
 <div><h3>Edit an item</h3><p>Tap the name or description at the top of an item. Save changes or press Esc to cancel. After saving, use Undo or the history icon beside the pencil to restore an earlier name and description.</p></div>
 <div><h3>Build a branch</h3><p>Before adds a requirement. After adds a step unlocked by this item. Alongside puts an independent step in the same stage. Type a name and press Enter to create it, or choose Link an existing item. The ↓ key also searches for the name you typed.</p></div>
 <div><h3>Connect and move</h3><p>Drag a right-hand dot to the next item or to blank space. Tap a dot to start an inline entry. Select a line or use the unlink button in an item. Drag the node itself to move it. Stages count progress independently of links.</p></div>
 <div><h3>Work the path</h3><p>Trace a destination to see which actions unlock the most work. Dashed suggestions have no effect until accepted. Start working marks an item in progress on this device. Starting a held project makes it active across the app. Pause work makes it available again. Plan for today lets you preview up to six cards before you save.</p></div>
 <div class="stack"><h3>Keyboard</h3>${[
   ['Find an item', '/ or ⌘ K'],
   ['New item', 'N'],
   ['Navigate nodes', 'Arrows'],
   ['Move focused item', 'Shift + arrows'],
   ['Before / After / Alongside', 'R / U / P'],
   ['Zoom / fit', '+ − / 0'],
   ['Undo', '⌘ or Ctrl + Z'],
   ['Close or cancel', 'Esc'],
 ]
   .map(([a, b]) => `<div class="row between"><span>${a}</span><kbd>${b}</kbd></div>`)
   .join('')}</div>`,
    );
  }
  async function full() {
    const body = $('#surface');
    if (body.classList.contains('focus')) {
      body.classList.remove('focus');
      if (document.fullscreenElement) await document.exitFullscreen();
    } else {
      body.classList.add('focus');
      try {
        await document.documentElement.requestFullscreen();
      } catch {
        notice('Focus view · Use Esc or the diagonal arrows to exit.', false, false);
      }
    }
    render(true);
  }
  listen(document, 'fullscreenchange', () => {
    $('#surface').classList.toggle('focus', !!document.fullscreenElement);
    render(true);
  });
  function action(act, id, el, e) {
    const n = get(selected);
    switch (act) {
      case 'inspect':
        if (e.target.closest('.port') && !picking) {
          inspect(id);
          compose('unlocks');
        } else inspect(id);
        break;
      case 'jump':
        $('#toast').hidden = true;
        inspect(id, true);
        break;
      case 'edge':
        edgePanel(...id.split('|'), { left: e.clientX, right: e.clientX, top: e.clientY });
        break;
      case 'close':
        escapePop();
        break;
      case 'cancel':
        modal.close();
        break;
      case 'hideToast':
        $('#toast').hidden = true;
        break;
      case 'classic':
        store.classic();
        break;
      case 'stage':
      case 'renameStage':
        store.manage(act, db.stages[+id]?.id).catch(failure);
        break;
      case 'open':
        closePop();
        store.open(n.id);
        break;
      case 'detach':
        write('Off this tree · Kept in library', () => store.detach(n.item));
        break;
      case 'hold':
        write('Project on hold', () => store.hold(n));
        break;
      case 'proposals':
        dialog('Proposed requirements', proposals());
        break;
      case 'undo':
        undo();
        break;
      case 'help':
        help();
        break;
      case 'search':
        find();
        break;
      case 'dest':
        if (pathID && rail.hidden) {
          drawRail();
        } else find(true);
        break;
      case 'trace':
        startTrace(id || selected);
        break;
      case 'endTrace':
        clearContext();
        render(true);
        break;
      case 'sixPath':
        six(true);
        break;
      case 'six':
        six(false, pop.contains(el) ? selected : '');
        break;
      case 'higher':
      case 'lower':
        movePick(+id, act === 'higher' ? -1 : 1);
        break;
      case 'addPick':
        if (!draft.includes(id) && suggestions.some((o) => o.n.id === id)) updatePlan([...draft, id]);
        if (!e.detail) ($('#candidates button:enabled') || $('#plan [data-act=approve]')).focus();
        break;
      case 'remove':
        updatePlan(
          draft.filter((k) => k !== id),
          !e.detail ? '#plan [data-act=undoPlan]' : '',
        );
        break;
      case 'suggest':
        updatePlan(
          [...draft, ...suggestions.map((o) => o.n.id).filter((k) => !draft.includes(k))].slice(0, 6),
          '#plan [data-act=undoPlan]',
        );
        $('.planBody').scrollTop = 0;
        break;
      case 'undoPlan':
        undoPlan();
        break;
      case 'approve':
        if (draft.length <= 6) write('Saved today’s list · ' + draft.length + ' of 6', () => store.planSix(db, draft));
        break;
      case 'clear':
      case 'filter': {
        const val = filter;
        clearContext();
        filter = val === id ? '' : id;
        render(true);
        if (filter && listMode)
          nodeEl(ordered().find((n) => state(n) === filter)?.id)?.scrollIntoView({ block: 'center' });
        break;
      }
      case 'list':
        closePop();
        listMode = !listMode;
        render(true);
        if (listMode && innerWidth <= 960) rail.hidden = true;
        break;
      case 'add':
        clearContext();
        render();
        compose('new');
        break;
      case 'addCard':
        addCard(+id);
        break;
      case 'backItem':
        inspect(selected);
        break;
      case 'switchMode':
        entryMode(!editor.existing);
        break;
      case 'edit':
        editText(n, id);
        break;
      case 'history':
        textHistory(n);
        break;
      case 'restoreText': {
        const v = n.versions[+id];
        updateText(n, v.title, v.note, true);
        break;
      }
      case 'unlocks':
      case 'parallel':
      case 'requires':
        compose(act);
        break;
      case 'pick':
        picking = editor.mode;
        closePop();
        draw();
        if (!listMode) fit();
        break;
      case 'reuse':
        create(id);
        break;
      case 'create':
        create();
        break;
      case 'nudge':
        nudge(n, +id);
        break;
      case 'accept':
      case 'dismiss':
        write(act === 'accept' ? 'Accepted requirement' : 'Dismissed proposal', () =>
          store.proposal(db.proposals[+id], act === 'accept'),
        );
        break;
      case 'finish':
        write('Updated progress', () => store.finish(n));
        break;
      case 'pursue':
        write(n.active ? 'Back to available' : 'In progress on this device', () => store.work(n, !n.active));
        break;
      case 'unlink':
        unlink(...id.split('|'));
        break;
      case 'full':
        closePop();
        full();
        break;
      case 'in':
      case 'out':
      case 'actual':
      case 'fit':
        closePop();
        if (act === 'fit') fit();
        else zoom(act === 'actual' ? 1 : z * (act === 'in' ? 1.2 : 1 / 1.2));
        break;
    }
  }
  let skipClick = false;
  root.addEventListener('click', (e) => {
    if (busy) {
      e.preventDefault();
      return;
    }
    if (skipClick && e.detail) {
      skipClick = false;
      return;
    }
    if (pendingText() && !pop.contains(e.target)) {
      e.preventDefault();
      $('#editHint').textContent = 'Save your changes or choose Cancel to leave.';
      return;
    }
    const b = e.target.closest('[data-act]');
    if (!b) {
      if (e.target === modal) {
        const r = modal.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) modal.close();
      } else if (!modal.open && !e.target.closest('#pop,#rail,#dock,#toast') && (selected || !pop.hidden || picking))
        escapePop();
      return;
    }
    const { act, id = '' } = b.dataset;
    if (!pop.contains(b) && !modal.contains(b) && !['inspect', 'edge', 'jump', 'six', 'close', 'trace'].includes(act))
      closePop();
    action(act, id, b, e);
  });

  // Listen through a drag even when the pointer leaves the item.
  function coord(e) {
    const box = canvas.getBoundingClientRect();
    return [(e.clientX - box.left - tx) / z, (e.clientY - box.top - ty) / z];
  }
  function miniPan(e) {
    const r = $('#mini svg').getBoundingClientRect(),
      { ox, oy, s, mw, mh } = miniState;
    autoFit = false;
    tx = canvas.clientWidth / 2 - ((((e.clientX - r.left) * mw) / r.width - ox) / s) * z;
    ty = usable() / 2 - ((((e.clientY - r.top) * mh) / r.height - oy) / s) * z;
    transform();
  }
  function targetAt(e) {
    return root.elementFromPoint(e.clientX, e.clientY)?.closest('.node');
  }
  function cellAt(e) {
    const [x, y] = coord(e);
    return {
      c: clamp(Math.round((x - W / 2) / DX), 0, stages.length - 1),
      r: Math.max(0, Math.round((y - H / 2) / DY)),
    };
  }
  $('#work').addEventListener('contextmenu', (e) => {
    if (busy || pendingText()) {
      e.preventDefault();
      return;
    }
    const column = e.target.closest('[data-column]');
    if (modal.open || (!column && !e.target.closest('#canvas,#stages'))) return;
    e.preventDefault();
    if (drag) endDrag(null, true);
    const node = e.target.closest('.node');
    if (node) {
      const n = get(node.dataset.id);
      addCard(n.c, n.r + 1);
    } else if (column) addCard(Number(column.dataset.column));
    else {
      const { c, r } = cellAt(e);
      addCard(c, r);
    }
  });
  root.addEventListener('pointerdown', (e) => {
    if (busy) return;
    if (pendingText() && !pop.contains(e.target)) {
      e.preventDefault();
      return;
    }
    if (e.button || drag || modal.open) return;
    skipClick = false;
    if (e.target.closest('#mini')) {
      closePop();
      drag = { kind: 'mini', pointer: e.pointerId };
      miniPan(e);
      return;
    }
    if (!canvas.contains(e.target) || e.target.closest('.edgeHit')) return;
    const node = e.target.closest('.node'),
      id = node?.dataset.id;
    if (picking && node) return;
    const kind = e.target.closest('.port') ? 'link' : node ? 'move' : 'pan';
    drag = { kind, id, pointer: e.pointerId, x: e.clientX, y: e.clientY, tx, ty, node, started: false };
  });
  listen(window, 'pointermove', (e) => {
    if (!drag || drag.pointer !== e.pointerId) return;
    if (drag.kind === 'mini') return miniPan(e);
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!drag.started && Math.hypot(dx, dy) < 5) return;
    drag.started = true;
    closePop();
    skipClick = true;
    if (drag.kind === 'pan') {
      autoFit = false;
      tx = drag.tx + dx;
      ty = drag.ty + dy;
      transform();
      canvas.style.cursor = 'grabbing';
      return;
    }
    const n = get(drag.id);
    if (drag.kind === 'link') {
      const target = targetAt(e),
        [x, y] = coord(e);
      $$('.target').forEach((t) => t.classList.remove('target', 'bad'));
      const invalid = target && trouble(n.id, target.dataset.id);
      if (target) target.classList.add('target', ...(invalid ? ['bad'] : []));
      const sx = X(n) + W,
        sy = Y(n) + H / 2;
      $('#ghost').innerHTML =
        `<path d="M${sx} ${sy} C${sx + 72} ${sy} ${x - 72} ${y} ${x} ${y}" stroke="${invalid ? '#c84046' : '#6750ef'}" stroke-width="3" fill="none" stroke-dasharray="7 4"/><circle cx="${x}" cy="${y}" r="5" fill="#6750ef"/>`;
    } else {
      const { c, r } = cellAt(e),
        slot = $('#slot');
      slot.hidden = false;
      slot.style.cssText = `left:${c * DX}px;top:${r * DY}px;width:${W}px;height:${H}px`;
      drag.node.style.transform = `translate(${dx / z}px,${dy / z}px)`;
      drag.node.style.zIndex = 5;
      drag.node.style.opacity = 0.72;
    }
  });
  function endDrag(e, cancel = false) {
    if (!drag || (e && drag.pointer !== e.pointerId)) return;
    const d = drag;
    drag = null;
    if (!d.started) return;
    $('#ghost').innerHTML = '';
    $('#slot').hidden = true;
    canvas.style.cursor = '';
    $$('.target').forEach((t) => t.classList.remove('target', 'bad'));
    if (d.kind === 'pan') return;
    if (d.node) {
      d.node.style.transform = '';
      d.node.style.zIndex = '';
      d.node.style.opacity = '';
    }
    if (cancel || !canvas.contains(root.elementFromPoint(e.clientX, e.clientY))) return;
    const n = get(d.id),
      point = cellAt(e);
    if (d.kind === 'move') {
      if (n.c !== point.c || n.r !== point.r) moveTo(n, point.c, point.r);
    } else {
      const t = targetAt(e);
      if (t) connect(d.id, t.dataset.id);
      else {
        selected = d.id;
        draw();
        point.rect = { left: e.clientX, right: e.clientX, top: e.clientY };
        compose('unlocks', point);
      }
    }
  }
  listen(window, 'pointerup', (e) => endDrag(e));
  listen(window, 'pointercancel', (e) => endDrag(e, true));
  listen(window, 'blur', () => endDrag(null, true));
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (busy || drag || pendingText()) return;
      closePop();
      const r = canvas.getBoundingClientRect();
      zoom(
        z * Math.exp(-clamp(e.deltaY * (e.deltaMode ? 16 : 1), -120, 120) * 0.0019),
        e.clientX - r.left,
        e.clientY - r.top,
      );
    },
    { passive: false },
  );
  function navigate(n, i) {
    let items = ordered().filter((t) =>
      i === 1 || i === 2 ? t.c === n.c && (i === 1 ? t.r < n.r : t.r > n.r) : i === 0 ? t.c < n.c : t.c > n.c,
    );
    const distance = (t) => 1000 * Math.abs(t.c - n.c) + Math.abs(t.r - n.r);
    const next = items.sort((a, b) => distance(a) - distance(b))[0];
    if (next) {
      reveal(next);
      focusNode(next.id);
    }
  }
  root.addEventListener('focusin', (e) => {
    if (e.target.matches('.node') && !drag && pop.hidden) reveal(get(e.target.dataset.id));
  });
  // Keep app shortcuts away from shadow inputs. From the unfocused canvas, let the map handle its own keys.
  listen(
    document,
    'keydown',
    (e) => {
      if (
        e.target === document.body &&
        !document.querySelector('dialog[open]') &&
        !e.altKey &&
        ['n', 'N', '/', '+', '=', '-', '0', 'Escape', ...(e.metaKey || e.ctrlKey ? ['k', 'z'] : [])].includes(e.key)
      )
        mapKey(e);
    },
    true,
  );
  root.addEventListener('keydown', mapKey);
  function mapKey(e) {
    e.stopPropagation();
    if (busy) {
      e.preventDefault();
      return;
    }
    const key = e.key.toLowerCase(),
      typing = e.target.matches('input:not([type=checkbox]),select,textarea');
    const stop = () => e.preventDefault();
    if (modal.open && $('#plan') && !typing && key === 'z' && (e.metaKey || e.ctrlKey)) {
      stop();
      undoPlan();
      return;
    }
    if ($('#detailsForm')) {
      if (e.isComposing) return;
      if (key === 'escape') {
        stop();
        inspect(selected);
      } else if (key === 'enter' && (e.ctrlKey || e.metaKey)) {
        stop();
        $('#detailsForm').requestSubmit();
      }
      return;
    }
    if (key === 'escape') {
      if (modal.open) return;
      stop();
      if (drag) endDrag(null, true);
      else if (editor?.existing) entryMode(false);
      else if (editor && selected) {
        inspect(selected);
      } else if (!pop.hidden || picking || selected) escapePop();
      else if (pathID || filter) {
        clearContext();
        render(true);
      } else if ($('#surface').classList.contains('focus')) full();
      return;
    }
    if (e.target.id === 'name' || e.target.id === 'query') {
      const creating = e.target.id === 'name',
        els = $$(creating ? '#matches .item' : '#results .item');
      if (key === 'enter' && !e.isComposing) {
        stop();
        if (creating && !editor.existing) create();
        else els[creating ? editor.index : searchIndex]?.click();
      } else if (creating && !editor.existing && key === 'arrowdown') {
        stop();
        entryMode(true);
      } else if (els.length && ['arrowdown', 'arrowup'].includes(key)) {
        stop();
        const index = clamp(
          (creating ? editor.index : searchIndex) + (key === 'arrowdown' ? 1 : -1),
          0,
          els.length - 1,
        );
        if (creating) editor.index = index;
        else searchIndex = index;
        els.forEach((b, i) => b.classList.toggle('chosen', i === index));
        els[index]?.scrollIntoView({ block: 'nearest' });
      }
      return;
    }
    if (typing || modal.open || drag) return;
    if (e.metaKey || e.ctrlKey) {
      if (key === 'z') {
        stop();
        undo();
      }
      if (key === 'k') {
        stop();
        find();
      }
      return;
    }
    if (key === '/') {
      stop();
      find();
      return;
    }
    if (key === 'n') {
      stop();
      action('add');
      return;
    }
    if (!listMode && ['+', '=', '-', '0'].includes(key)) {
      stop();
      action(key === '0' ? 'fit' : key === '-' ? 'out' : 'in');
      return;
    }
    const id = e.target.closest('.node')?.dataset.id || selected;
    const i = ['arrowleft', 'arrowup', 'arrowdown', 'arrowright'].indexOf(key);
    if (i >= 0 && e.target.matches('.node')) {
      stop();
      if (e.shiftKey) nudge(get(id), i);
      else navigate(get(id), i);
      return;
    }
    if (i >= 0 && e.target === canvas) {
      stop();
      autoFit = false;
      tx += [60, 0, 0, -60][i];
      ty += [0, 60, -60, 0][i];
      transform();
      return;
    }
    if (id && !picking && ['r', 'u', 'p'].includes(key)) {
      stop();
      if (key === 'r' && get(id).done) return notice('Reopen this item before adding requirements.', true);
      inspect(id);
      compose({ r: 'requires', u: 'unlocks', p: 'parallel' }[key]);
    }
  }
  function keyboardSize() {
    const vp = window.visualViewport;
    if (vp) {
      $('#surface').style.setProperty('--vh', vp.height + 'px');
      pop.style.setProperty('--bottom', Math.max(6, innerHeight - vp.height - vp.offsetTop + 6) + 'px');
    }
  }
  listen(window.visualViewport, 'resize', keyboardSize);
  let lastW = innerWidth;
  listen(window, 'resize', () => {
    keyboardSize();
    if (drag || modal.open) return;
    if (lastW < 761 !== innerWidth < 761) listMode = innerWidth < 761;
    lastW = innerWidth;
    if (!pop.hidden) {
      if (editor) placePop(editor.rect);
      return;
    }
    render(true);
  });
  host.mapBusy = () => busy || !!drag || modal.open || !pop.hidden || !!picking;
  host.refreshMap = () => {
    if (host.mapBusy()) return;
    snapshot();
    render();
  };
  modal.addEventListener('cancel', (e) => {
    if (busy) e.preventDefault();
  });
  const observer = new MutationObserver(() => {
    if (host.isConnected) return;
    controller.abort();
    clearTimeout(toastTimer);
    observer.disconnect();
    size.disconnect();
  });
  observer.observe(host.parentElement, { childList: true });
  const size = new ResizeObserver(() => {
    if (!host.mapBusy() && !listMode && autoFit) fit();
  });
  size.observe(host);
  keyboardSize();
  render(true);
}
