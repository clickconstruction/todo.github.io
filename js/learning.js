// Device preference only. Opening or closing help must leave the current page and any draft intact.
import { pages, sources, sections, featured, benefitLead } from './lessons.js';

const $ = (query, root = document) => root.querySelector(query);
const dialog = $('#learning');
const toggle = $('#learn-switch');
const all = $('#learn-all');
const key = 'todo.learning';
let enabled = false;
try { enabled = localStorage.getItem(key) === 'on'; } catch { /* session only */ }

function helpButton(id, label = '') {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'learn-info';
  button.title = 'Learn about ' + pages[id].name;
  button.setAttribute('aria-label', button.title);
  button.setAttribute('aria-haspopup', 'dialog');
  button.innerHTML = label + '<svg width="19" height="19" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" aria-hidden="true"><circle cx="10" cy="10" r="8"/><path stroke-linecap="round" d="M9 9h1v5m-1 0h2M10 6v.2"/></svg>';
  button.onclick = e => { e.stopPropagation(); explain(id); };
  button.onkeydown = e => e.stopPropagation();
  return button;
}

// A separate button, never an interactive element nested in a link.
function decorate(link, id) {
  if (!featured.includes(id) || link.closest('.learn-row')) return;
  const row = document.createElement('div');
  row.className = 'learn-row';
  link.replaceWith(row);
  row.append(link, helpButton(id));
}

export function mountMoreLessons(sheet) {
  if (!enabled) return;
  sheet.querySelectorAll('[data-more-link]').forEach(a => decorate(a, a.hash === '#horizons/tree' ? 'tree' : a.hash.slice(1)));
}

function syncNavigation() {
  toggle.setAttribute('aria-checked', String(enabled));
  all.hidden = !enabled;
  if (enabled) document.querySelectorAll('.tabs a[data-nav]').forEach(a => decorate(a, a.dataset.nav));
  else document.querySelectorAll('.tabs .learn-row, .more-links .learn-row').forEach(row => row.replaceWith(row.firstElementChild));
}

const aliases = { perspective: 'perspectives', tag: 'tags', checklist: 'checklists', area: 'horizons', goal: 'horizons', places: 'nearby' };
export function mountLearning(view, args) {
  document.querySelectorAll('#view .learn-info, .learn-bar .learn-info').forEach(button => button.remove());
  const guide = $('#view [data-timebox-guide]');
  if (guide) {
    guide.onclick = () => explain('timeboxing');
    guide.onkeydown = e => e.stopPropagation();
  }
  if (!enabled || view === 'sheets') return;
  const id = view === 'horizons' && args[0] === 'tree' ? 'tree'
    : view === 'weekly' && args[0] === 'sweep' ? 'sweep' : aliases[view] || view;
  if (!Object.hasOwn(pages, id)) return;
  const heading = $('#view .view-head h1') || $('#view h1');
  if (heading) heading.append(helpButton(id));
  else all.before(helpButton(id));
  if (view === 'daily' || view === 'forecast') {
    const target = $('#view .dv-sec:has(a[href="#six"])') || $('#view .view-head');
    target?.after(helpButton('timeboxing', 'Timeboxing'));
  }
}

syncNavigation();
toggle.onclick = () => {
  enabled = !enabled;
  try { localStorage.setItem(key, enabled ? 'on' : 'off'); } catch { /* session only */ }
  syncNavigation();
  const [view, ...args] = (location.hash.slice(1) || 'inbox').split('/');
  mountLearning(view, args);
};
all.onclick = () => directory();
for (const element of [toggle, all, dialog]) element.addEventListener('keydown', e => e.stopPropagation());
export function closeLearning() { if (dialog.open) dialog.close(); }
window.addEventListener('hashchange', closeLearning);

function show(header, content) {
  dialog.innerHTML = `<div class="learn-head">${header}<button type="button" class="learn-close" aria-label="Close learning">×</button></div>
    <div class="learn-body">${content}</div>`;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  $('#learn-title').focus({ preventScroll: true });
}

function directory(back) {
  show('<h2 id="learn-title" tabindex="-1">All lessons</h2>',
    '<input type="search" placeholder="Search by method, view or benefit" aria-label="Search lessons" autocomplete="off"><div id="learn-list"></div>');
  const input = $('input', dialog);
  function filter() {
    const query = input.value.trim().toLowerCase();
    $('#learn-list').innerHTML = sections.map(([name, ids]) => {
      const items = ids.map(id => pages[id]).filter(p => [p.name, p.kind, p.value, p.title, p.id,
        p.id === 'tree' ? 'tech tree dependencies' : p.id === 'timeboxing' ? 'time box time boxing fit in' : ''
      ].join(' ').toLowerCase().includes(query));
      return items.length ? `<h3 class="learn-caption">${name}</h3>` + items.map(p =>
        `<button class="learn-item" data-topic="${p.id}"><span aria-hidden="true">${p.icon}</span>${p.name}<small>${p.value}</small><span aria-hidden="true">›</span></button>`
      ).join('') : '';
    }).join('') || '<p>No matching lessons. Try “Control” or “Timeboxing”.</p>';
  }
  input.oninput = filter;
  input.value = back?.query || '';
  filter();
  if (back) {
    dialog.scrollTop = back.scroll;
    $(`[data-topic="${back.id}"]`, dialog)?.focus({ preventScroll: true });
  }
}

// Context-specific views need an actual selection. Never substitute a sample ID.
function destination(p) {
  const [view, id] = location.hash.slice(1).split('/');
  const project = ['project', 'plan'].includes(view) && id;
  const targets = {
    six: ['six/tomorrow', 'Plan tomorrow’s Six'], tree: ['horizons/tree', 'Open Tech Tree'],
    project: project ? ['project/' + project, 'Open project'] : ['projects', 'Choose a project'],
    plan: project ? ['plan/' + project, 'Plan this project'] : ['projects', 'Choose a project'],
    person: ['waiting', 'Open Waiting For'], timeboxing: ['timeboxing', 'Open Timeboxing'],
    full: $('[data-nav="full"]').classList.contains('nav-absent')
      ? ['projects', 'Choose a project'] : [$('[data-nav="full"]').hash.slice(1), 'Resume Full Review']
  };
  if (p.id === 'focus' || p.id === 'capture') return `<button class="btn primary" data-launch="${p.id}">Open ${p.name}</button>`;
  const [route, label] = targets[p.id] || [p.id, 'Open ' + p.name];
  if (location.hash === '#' + route || (view === 'person' && p.id === 'person')) return '';
  return `<a class="btn primary" data-launch href="#${encodeURI(route)}">${label}</a>`;
}

function result(p, i) {
  const [, label, main, after] = p.choice.items[i];
  return `<div class="learn-example"><b class="learn-caption">${label}</b>${main}</div>${after ? '<p>' + after + '</p>' : ''}`;
}
function example(p) {
  if (!p.choice) return `<div class="learn-example"><b class="learn-caption">${p.label || 'For example'}</b>${p.example}</div>`;
  const c = p.choice;
  return `<fieldset><legend>${c.question}</legend>${c.items.map(([option], i) =>
    `<label><input type="radio" name="practice" value="${i}" ${i === c.initial ? 'checked' : ''}>${option}</label>`
  ).join('')}</fieldset><div id="learn-answer" aria-live="polite" aria-atomic="true">${result(p, c.initial)}</div>`;
}

function explain(id, back) {
  const p = pages[id];
  show(`<div>${p.name}<small>${p.kind}</small></div>`,
    `<h2 id="learn-title" tabindex="-1"><span>${benefitLead(p)}</span>${p.value}</h2>
     <h3 class="learn-opening">${p.title}</h3><p>${Array.isArray(p.why) ? p.why.join('</p><p>') : p.why}</p>
     ${example(p)}
     ${id === 'timeboxing' ? '<details><summary>Try a timebox on a sample day</summary><div id="learn-box"></div></details>' : ''}
     ${p.here ? (id === 'six' ? '' : '<h3>In Todo Tooling</h3>') + '<p>' + p.here + '</p>' : ''}
     <h3>${p.cue}</h3><p>${p.skip}</p>
     <div class="learn-actions">${destination(p)}<button class="btn" data-topic="${p.related}">${pages[p.related].name} →</button></div>
     ${p.sources ? '<h3 class="learn-caption">Further reading</h3>' + p.sources.split(' ').map(s =>
       `<a class="learn-source" href="${sources[s][1]}" target="_blank" rel="noopener noreferrer">${sources[s][0]} ↗</a>`).join('') : ''}
     <button class="learn-back">‹ All lessons</button>`);
  $('.learn-back', dialog).onclick = () => directory(back);
  $('fieldset', dialog)?.addEventListener('change', e => {
    $('#learn-answer').innerHTML = result(p, Number(e.target.value));
  });
  if (id === 'timeboxing') practiceTimebox();
}

dialog.onclick = e => {
  e.stopPropagation();
  const topic = e.target.closest('[data-topic]')?.dataset.topic;
  if (topic) {
    const input = $('input[type=search]', dialog);
    explain(topic, input && { id: topic, query: input.value, scroll: dialog.scrollTop });
  }
  if (e.target.closest('.learn-close') || (e.target === dialog && e.clientX < dialog.getBoundingClientRect().left)) closeLearning();
  const launch = e.target.closest('[data-launch]');
  if (launch) {
    closeLearning();
    const more = $('#sheet[open]:has([data-more-link])');
    more?.close();
    if (launch.dataset.launch === 'focus') $('.nav-focus').click();
    if (launch.dataset.launch === 'capture') $('#fab').click();
  }
};

// Practice stays entirely inside this dialog. Only the regular Fit in flow can schedule real work.
function practiceTimebox() {
  const box = $('#learn-box');
  const scopes = {
    15: 'Write the first three instructions.', 30: 'Write three instructions and try them once.',
    45: 'Test the whole exercise, including cleanup.', 60: 'Invite a volunteer to try it and revise one step.'
  };
  const stop = n => n === 60 ? '11:00' : '10:' + n;
  let minutes = 30, reserved = 0, answer = '';
  function draw(focus) {
    box.innerHTML = `<h3>Sketch the opening exercise</h3><p>How much time will you give it?</p>
      <div class="learn-options" role="group" aria-label="Time limit">${[15,30,45,60].map(n =>
        `<button class="btn" data-min="${n}" aria-pressed="${n === minutes}">${n} min</button>`).join('')}</div>
      <p role="status"><strong>10:00–${stop(minutes)} am</strong><br>${scopes[minutes]}</p>
      <div class="learn-options"><button class="btn primary" data-reserve ${reserved === minutes ? 'disabled' : ''}>${reserved === minutes ? 'On sample calendar' : reserved ? 'Change timebox' : 'Add to sample calendar'}</button>
      ${reserved ? '<button class="btn" data-remove>Remove block</button>' : ''}</div>
      ${reserved ? `<h3 tabindex="-1">It’s ${stop(reserved)} am. The second instruction still confuses people.</h3>
      <div class="learn-options"><button class="btn" data-end="next" aria-pressed="${answer === 'next'}">Leave a next step</button>
      <button class="btn" data-end="more" aria-pressed="${answer === 'more'}">Keep polishing</button></div>
      <p role="status">${answer === 'next' ? 'Write “Show how to ink the roller” and decide when to test it. The timebox is over. The work can stay open.' : answer ? 'How much more time is this worth? Stop here, then choose another short box if the fix deserves one.' : ''}</p>` : ''}
      <div class="learn-example"><b class="learn-caption">Sample calendar</b>${reserved ? '10:00–' + stop(reserved) + ' am · Sketch the opening exercise<br>' : ''}2–3 pm · Studio visit</div>
      <p>This practice leaves your calendar and tasks untouched.</p>`;
    if (focus) $(focus, box).focus();
  }
  box.onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.min) { minutes = Number(b.dataset.min); draw(`[data-min="${minutes}"]`); }
    else if (b.dataset.end) { answer = b.dataset.end; draw(`[data-end="${answer}"]`); }
    else { reserved = b.hasAttribute('data-reserve') ? minutes : 0; answer = ''; draw(reserved ? 'h3[tabindex]' : '[data-reserve]'); }
  };
  draw();
}
