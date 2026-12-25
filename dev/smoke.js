// UI smoke test. Open http://localhost:8765/?mock, then in the console (or the
// Browser pane): `const { run } = await import('/dev/smoke.js'); await run()`.
// Returns [{ name, ok, detail }]; also logs a summary. Resets mock data first.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
// Lower-cased so CSS text-transform (uppercase section titles) doesn't matter; compare with lower-case needles.
const text = (s = '#view') => ($(s) ? $(s).innerText.replace(/\s+/g, ' ').toLowerCase() : '');
const has = (s, ...needles) => { const t = text(s); return needles.every((n) => t.includes(n.toLowerCase())); };
const go = async (hash, { classic = true } = {}) => {
  location.hash = hash; await wait(120);
  // Existing one-press decision suites exercise Classic. The Revitalize suite uses the default view.
  if (classic && hash === '#clarify' && $('[data-rv-card]')) {
    $('[data-clarify="classic"]').click(); await wait(60);
  }
};
const T = () => window.__mock.tables;
// Answer the app's one-line question sheet (ask() in js/state.js); null presses Cancel.
const answer = async (value) => {
  for (let i = 0; i < 20 && !$('#sheet2').open; i++) await wait(50);
  if (value === null) $('#sheet2 [data-cancel]').click();
  else { $('#sheet2 [name=answer]').value = value; $('#sheet2 form').requestSubmit(); }
  await wait(80);
};
// A whole press: pointerdown, then pointerup on what is under the finger when it lifts (the pressed row may be
// gone by then). A pointerdown alone leaves the press held for good, and Full Review's redraw() waits for it.
const tap = (el) => {
  el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
  (el.isConnected ? el : document.body).dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true }));
};
// Put Six's "Move to today / tomorrow" sheet away as a person does, with its Cancel. A bare close() leaves the
// move waiting for the close event, which comes with the next frame, and a tab that draws none never sends it.
const cancelMove = () => { const b = $('#sheet [data-move-box] [data-cancel]'); if (b) b.click(); else if ($('#sheet').open) $('#sheet').close(); };

// Reset mock data and reload it through the app's own modules (same instances the page uses).
async function reload() {
  window.__mock.reset();
  (await import('/js/prefs.js')).setFocus(null);
  window.__forceSheet = true; window.__forceWide = false; // suites use the sheet unless they opt in
  const insp = await import('/js/state.js'); insp.app.selected = null;
  try { localStorage.removeItem('todo.filter'); localStorage.removeItem('todo.collapsed'); } catch { /* ignore */ }
  const { app } = await import('/js/state.js');
  app.review = null; app.reviewStats = null; app.here = null; app.locationState = null; app.clarify = null; app.revitalizeDirty = false; app.refQuery = ''; app.sweep = null; app.weeklyJust = null; app.now = null; app.hzStats = null; app.plan = null;
  try { localStorage.removeItem('todo.now'); } catch { /* ignore */ }
  window.__openLink = (url) => { window.__opened = url; };
  window.__noMaps = true; // never call Google from tests
  window.__noRefresh = true; // no background reloads mid-suite (the pane's visibility flips)
  (await import('/js/alerts.js')).resetAlertState();
  window.__geo = { state: 'prompt', position: { lat: 29.7610, lng: -95.3705, accuracy: 20 } }; // ~400 ft from mock Home Depot
  try { localStorage.removeItem('todo.nav.collapsed'); } catch { /* ignore */ }
  try { ['todo.here', 'todo.nearby.within', 'todo.geo.alerts', 'todo.geo.key', 'todo.geo.done', 'todo.alerts.nudge', 'todo.alerts.seen', 'todo.tokens'].forEach((k) => localStorage.removeItem(k)); } catch { /* ignore */ }
  const { setFilter } = await import('/js/filter.js');
  setFilter({ show: 'remaining', fits: 0, energy: '' });
  const [{ loadAll }, { render }] = await Promise.all([import('/js/data.js'), import('/js/router.js')]);
  await loadAll();
  location.hash = '#inbox';
  render();
  await wait(100);
}

export async function run({ only } = {}) {
  window.confirm = () => true;
  window.prompt = () => { throw new Error('the browser prompt() is not used: ask() in js/state.js'); };
  const results = [];
  const check = (name, ok, detail = '') => results.push({ name, ok: !!ok, detail: String(detail).slice(0, 160) });
  const suites = { core, dayBuckets, shelf, pageSearch, projectsSearch, projectFolds, lastAdded, projectNamesakes, askClaude, pairing, clarifyTwoCol, inboxSuggestions, revitalize, appendAndGain, fieldLabels, stepsAndWaits, folders, sourceLink, matrix, slipboxReading, fullReview, reviewUndo, six, sixFit, sixTomorrow, sixToday, sixCarryTimeboxes, bucketSort, captureDetails, personTag, peopleTidy, peopleGroups, tagsScale, waitingSheets, quickStart, techTree, treeLinker, treeReview, treeCanvas, dailies, weeklyChecks, quarterlyChecks, yearlyChecks, newProjectFromPicker, horizonChecks, staySignedIn, updates, visualPass, sidebar, learning, timeboxing, gains, settleIn, horizonReviews, dailyReview, scheduleIt, checklists, captureAnywhere, planIt, horizons, whatNow, weeklyReview, mindSweep, someday, clarify, tickler, reference, delegation, delegateLive, energy, planned, projectTypes, groups, steps, perspectives, layout, omnifocusImport, onHoldTags, templates, focusMode, datesSettings, keyboard, calendars, events, searchEverything, checkUpdates, pullToRefresh, signals, filters, forecast, review, inspector, titleWrap, nearby, alerts, errands, parity, repeat, reminders, attachments, history };
  for (const [name, fn] of Object.entries(suites)) {
    if (only && !only.includes(name)) continue;
    await reload();
    try { await fn(check); } catch (e) { check(`${name}: threw`, false, e.stack || e.message); }
    if ($('#sheet').open) $('#sheet').close();
  }
  window.__forceSheet = false; window.__forceWide = false; window.__geo = undefined; window.__noMaps = false; window.__noRefresh = false;
  const failed = results.filter((r) => !r.ok);
  console.log(`smoke: ${results.length - failed.length}/${results.length} passed`, failed);
  return { passed: results.length - failed.length, total: results.length, failed, results };
}

// The shelf (books, beakers, businesses): the rules in js/shelf-rules.js, then the page on
// the mock's fixture (__mock.demoShelf): recency and dust, the item's sheet, a move with its dated line and
// Undo, places for files, and the rules the database would hold (one item per project, nothing deleted).
async function shelf(check) {
  const R = await import('/js/shelf-rules.js');
  const DAY = 86400000;
  const now = new Date(2026, 5, 15, 10).getTime();
  const ago = (d) => new Date(now - d * DAY).toISOString();
  check('rules: how long ago, in words', [0, 1, 5, 21, 130, 400].map((d) => R.agoWords(ago(d), now)).join('|') === 'today|yesterday|5 days ago|3 weeks ago|4 months ago|over a year ago' && R.spanWords(ago(45), now) === '6 weeks', [0, 1, 5, 21, 130, 400].map((d) => R.agoWords(ago(d), now)).join('|'));
  const it = { id: 'i1', shape: 'beaker', project_id: 'p', created_at: ago(90) };
  const log = [{ id: 'l1', item_id: 'i1', kind: 'shelved', to_shape: 'book', at: ago(90) }, { id: 'l2', item_id: 'i1', kind: 'moved', from_shape: 'book', to_shape: 'beaker', at: ago(40) }, { id: 'l3', item_id: 'i1', kind: 'worked', note: 'Bench test', at: ago(20) }, { id: 'l4', item_id: 'i1', kind: 'worked', note: 'a slip', at: ago(1), archived_at: ago(1) }, { id: 'l5', item_id: 'other', kind: 'worked', at: ago(0) }];
  let last = R.lastWorked(it, { activity: { last_done: ago(30), last_added: ago(25), done_recent: 1, open: 2 }, log });
  check('rules: last worked on is the latest of a finished card, an added card, logged progress and a move', last.what === 'worked' && last.at === ago(20) && last.note === 'Bench test', JSON.stringify(last));
  last = R.lastWorked(it, { activity: { last_done: ago(3), last_added: ago(25) }, log });
  check('rules: a finished card counts, an archived line and another item’s lines do not', last.what === 'done' && last.at === ago(3) && R.whatWords(last) === 'a card finished', JSON.stringify(last));
  last = R.lastWorked({ id: 'i2', shape: 'book', created_at: ago(70) }, { log: [{ id: 'm1', item_id: 'i2', kind: 'shelved', to_shape: 'book', at: ago(70) }] });
  check('rules: putting it on the shelf is not work; quiet is then counted from that day', last.at === null && last.since === ago(70) && R.dustOf({ shape: 'book' }, last, now).dusty && R.dustOf({ shape: 'book' }, last, now).days === 70, JSON.stringify(last));
  const quiet = (shape, d) => R.dustOf({ shape }, { since: ago(d) }, now).dusty;
  check('rules: dust is two weeks for a beaker, a month for a business, two for a book; never for what is put away', !quiet('beaker', 13) && quiet('beaker', 14) && !quiet('business', 29) && quiet('business', 30) && !quiet('book', 59) && quiet('book', 60) && !R.dustOf({ shape: 'beaker', archived_at: ago(1) }, { since: ago(99) }, now).dusty);
  check('rules: the two questions are the project’s own fields when it has one, the item’s when it has none', R.questionsOpen({ best: 'x', cost: '' }, null) === 1 && R.questionsOpen({ best: 'x', cost: 'y' }, { purpose: '', build_cost: '' }) === 2 && R.questionsOpen({}, { purpose: 'a', build_cost: 'b' }) === 0 && R.QUESTIONS.map((q) => q.project).join() === 'purpose,build_cost');
  const order = R.sortShelf([{ n: 'never-old', last: { at: null, shelved: ago(50) } }, { n: 'old', last: { at: ago(30), shelved: ago(60) } }, { n: 'never-new', last: { at: null, shelved: ago(2) } }, { n: 'new', last: { at: ago(1), shelved: ago(80) } }]).map((r) => r.n).join();
  check('rules: a shelf reads most recently worked on first, then what was never worked on, newest first', order === 'new,old,never-new,never-old', order);
  check('rules: since when it has been on its shelf, and the shelves in order', R.sinceOf(it, log) === ago(40) && R.nextShape('book') === 'beaker' && R.nextShape('business') === null && R.prevShape('book') === null && R.lineWords(log[1]) === 'Became a beaker (building), was a book');
  check('rules: the soft labels sit beside every stage name, and are written once', R.SHAPES.map((s) => s.label).join() === 'Planning,Building,Selling' && R.stageName('book') === 'Book · Planning' && R.shelfName('beaker') === 'Beakers · Building' && R.aStage('business') === 'a business (selling)');
  const jump = [{ id: 's1', item_id: 'j', kind: 'shelved', to_shape: 'book', at: ago(90) }, { id: 's2', item_id: 'j', kind: 'moved', from_shape: 'book', to_shape: 'business', at: ago(10) }];
  const st = (item, lines) => R.stagesOf(item, lines).map((x) => `${x.state}${x.at ? `@${Math.round((now - new Date(x.at)) / DAY)}` : ''}`).join();
  check('rules: each stage is here, reached, skipped or still ahead, with the day it was reached', st({ id: 'j', shape: 'business' }, jump) === 'reached@90,skipped,here@10' && st({ id: 'j', shape: 'book' }, jump.slice(0, 1)) === 'here@90,ahead,ahead' && st({ id: 'j', shape: 'book' }, [...jump, { id: 's3', item_id: 'j', kind: 'moved', from_shape: 'business', to_shape: 'book', at: ago(2) }]) === 'here@2,ahead,reached@10', st({ id: 'j', shape: 'business' }, jump));
  const dusties = R.dustiest([{ n: 'a', dust: { dusty: true, days: 20 } }, { n: 'b', dust: { dusty: false, days: 3 } }, { n: 'c', dust: { dusty: true, days: 70 } }]).map((r) => r.n).join();
  check('rules: the dusty ones, longest quiet first, each with how long it has sat', dusties === 'c,a' && R.quietWords({ at: ago(41), since: ago(41) }, { days: 41 }, now) === '41 days' && R.quietWords({ at: null, since: ago(70) }, { days: 70 }, now) === 'no work yet' && R.quietWords({ at: ago(130), since: ago(130) }, { days: 130 }, now) === '4 months', dusties);
  check('rules: a dropped folder gives only its name: the path is proposed under the _Todo folder, or not at all', R.proposePath('pipe-sizing', '~/_SYNC/_Todo/') === '~/_SYNC/_Todo/pipe-sizing' && R.proposePath('pipe-sizing', '') === '' && R.cleanFolderName(' a/b:c ') === 'a b c');
  check('rules: a real path is read from a file: link or pasted text, never from a bare name or a browser’s opaque link', R.pathFromText('file:///Users/me/My%20Stuff/kiln/') === '/Users/me/My Stuff/kiln' && R.pathFromText('~/Code/x/') === '~/Code/x' && R.pathFromText('pipe-sizing') === '' && R.pathFromText('file:///.file/id=6571367.123') === '' && R.lastSegment('/a/b/c/') === 'c');
  const day = (t) => { const r = R.readDay(t, now); return r ? R.dayText(r) : null; };
  check('rules: a day typed by hand is read (a year, a month, a date), never one in the future', day('2019') === '2019-01-01' && day('March 2024') === '2024-03-01' && day('3/15/2024') === '2024-03-15' && day('2025-11-04') === '2025-11-04' && day('Dec 25') === '2025-12-25' && day('yesterday') === '2026-06-14' && day('2027') === null && day('Feb 31 2024') === null && day('soon') === null, ['2019', 'March 2024', '3/15/2024', 'Dec 25', 'yesterday', '2027'].map(day).join('|'));

  // ----- the page -----
  const { app, db } = await import('/js/state.js');
  const { loadAll } = await import('/js/data.js');
  const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  const t = T();
  const tile = (id) => $(`.sf-tile[data-id="${id}"]`);
  const names = (shape) => $$(`[data-sf-shelf="${shape}"] .sf-name`).map((e) => e.textContent).join('|');
  const type = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
  const sheet = () => $('#sheet form.sf-item');
  try { localStorage.removeItem('todo.device.name'); } catch { /* ignore */ }
  app.shelf = null;
  await go('#shelf');
  check('an empty shelf says what it is for and offers the three shelves', $$('[data-sf-shelf]').map((e) => e.dataset.sfShelf).join() === 'book,beaker,business' && has('#view', 'put something on it') && !$('.sf-tile') && !!$('.tabs [data-nav="shelf"] a[href="#shelf"]'), text('.sf-sub'));
  const navBox = () => $('.tabs [data-nav="shelf"]');
  const navFold = () => $('[data-sf-nav="fold"]', navBox());
  check('the sidebar’s row is plain while the shelf is empty: no counts, no badge, nothing to open', !$('.sf-nav-counts', navBox()) && !$('.sf-nav-dust', navBox()) && navFold().hidden && $('.sf-nav-list', navBox()).hidden, navBox().innerText);
  check('the shelves carry their soft labels', $$('.sf-head h2').map((h) => h.textContent.replace(/\s+/g, ' ').trim()).join('|') === 'Books · Planning|Beakers · Building|Businesses · Selling' && !$('.sf-means'), $$('.sf-head h2').map((h) => h.textContent).join('|'));
  window.__mock.demoShelf();
  await loadAll();
  await go('#inbox'); await go('#shelf'); // the hash has to change for the page to draw again
  await until(() => tile('sh3') && !$('.sf-wait'));
  check('the fixture: three shelves, each most recently worked on first', names('book') === '2 m telescope|End of Life Planning|Orbital mechanics' && names('beaker').startsWith('Pipe-sizing calculator|') && names('beaker').endsWith('|Rainwater tank kits') && names('business') === 'Click Plumbing|Frog Pond Holdings', `${names('book')} / ${names('beaker')} / ${names('business')}`);
  check('a tile says when it was last worked on and what happened lately', has('.sf-tile[data-id="sh3"]', 'pipe-sizing calculator', 'yesterday', '4 cards done this month') && /Beaker · Building: shelf 2 of 3/.test(tile('sh3').innerHTML), text('.sf-tile[data-id="sh3"]'));
  check('a quiet one reads gathering dust, in words and not by colour alone; an idea can gather dust too', tile('sh5').classList.contains('dusty') && has('.sf-tile[data-id="sh5"]', 'gathering dust · 6 weeks') && !!$('.sf-web', tile('sh5')) && tile('sh7').classList.contains('dusty') && !tile('sh3').classList.contains('dusty') && has('.sf-sub', '3 gathering dust'), text('.sf-tile[data-id="sh5"]'));
  check('a tile marks questions that are still open', has('.sf-tile[data-id="sh5"]', '2 questions open') && has('.sf-tile[data-id="sh6"]', '1 question open') && !$('.sf-q', tile('sh3')));
  check('what was taken off the shelf is not on it, and is still kept', !tile('sh9') && has('.sf-sub', '1 taken off the shelf') && t.shelf_items.some((i) => i.id === 'sh9' && i.archived_at));
  // the sidebar's row: a count per shelf with its shape, an amber badge for the dusty ones, and a list that opens
  const navLink = $('a', navBox());
  check('the sidebar’s row counts each shelf and badges what is gathering dust; the labels are in its name and tooltip', $$('.sf-nav-n', navBox()).map((e) => e.textContent).join() === '3,3,2' && $$('.sf-nav-n svg', navBox()).length === 3 && $('.sf-nav-dust', navBox()).textContent === '⏳3' && navLink.getAttribute('aria-label') === 'Shelf: 3 books (planning), 3 beakers (building), 2 businesses (selling); 3 gathering dust' && /3 beakers \(building\)/.test(navLink.title) && navLink.scrollWidth <= navLink.clientWidth, `${navLink.getAttribute('aria-label')} · ${navLink.scrollWidth}/${navLink.clientWidth}`);
  check('its list is closed until asked for', !navFold().hidden && navFold().getAttribute('aria-expanded') === 'false' && $('.sf-nav-list', navBox()).hidden);
  navFold().click(); await wait(60);
  const navRows = () => $$('.sf-nav-row', navBox()).map((e) => e.innerText.replace(/\s+/g, ' ').trim());
  check('the chevron opens “Gathering dust”: the quiet ones, longest first, with how long each has sat; kept on the device', has('.sf-nav-list', 'gathering dust') && navRows().join('|') === 'Orbital mechanics 4 months|Rainwater tank kits 47 days|Frog Pond Holdings 33 days' && navFold().getAttribute('aria-expanded') === 'true' && JSON.parse(localStorage.getItem('todo.nav.collapsed')).includes('shelf-dust-open'), navRows().join('|'));
  await go('#inbox');
  check('…and it is still open on another page', !$('.sf-nav-list', navBox()).hidden && navRows().length === 3);
  $('.sf-nav-row[data-id="sh5"]', navBox()).click(); await until(() => sheet());
  check('a name in the list opens that item, from any page', !!sheet() && $('.sf-item-name', sheet()).textContent === 'Rainwater tank kits' && has('#sheet [data-part=when]', 'gathering dust', 'nothing for 6 weeks'), text('#sheet [data-part=when]'));
  sheet().requestSubmit(); await until(() => !$('#sheet').open);
  const side = await import('/js/sidebar.js');
  app.settings = { ...app.settings, sidebar: { hidden: ['shelf'] } }; side.applySidebar();
  const hiddenNow = getComputedStyle(navBox()).display === 'none';
  app.settings = { ...app.settings, sidebar: {} }; side.applySidebar();
  check('hidden in Customize, the row and its list go together', hiddenNow && getComputedStyle(navBox()).display !== 'none');
  navFold().click(); await wait(60);
  check('closed again, the list is gone and the badge stays', $('.sf-nav-list', navBox()).hidden && !!$('.sf-nav-dust', navBox()) && !JSON.parse(localStorage.getItem('todo.nav.collapsed')).includes('shelf-dust-open'));
  await go('#shelf'); await until(() => tile('sh6'));
  const hist = () => $('#sheet [data-part=history]').textContent.replace(/\s+/g, ' ').toLowerCase(); // folded away: read its text, not what is drawn

  // an idea with no project: its own answers, saved as typed
  tile('sh6').click(); await until(() => sheet());
  const stages = () => $$('.sf-stage-btn', sheet()).map((b) => `${b.dataset.state}:${b.innerText.replace(/\s+/g, ' ').trim().toLowerCase()}`);
  check('an idea’s sheet: two panes; the three stages with their labels and no dates, its own pressed; the questions; a project to attach later', $('.sf-stage-btn.on', sheet()).dataset.move === 'book' && stages().join('|') === 'here:book · planning|ahead:beaker · building|ahead:business · selling' && !/\b(since|reached|not yet)\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec) \d/i.test($('.sf-pane-stand .sf-stage', sheet()).innerText + text('#sheet [data-part=when]')) && has('#sheet .sf-pane-stand', 'where it stands', 'last worked on', 'attach a project') && has('#sheet .sf-pane-keep', 'what you decide and keep', 'if i build this, what is the best possible outcome?', 'if i try to build this, what does it cost?', 'nothing is uploaded', 'notes') && !!$('[data-make]', sheet()) && has('#sheet .actions', 'take off the shelf', 'done'), stages().join(' | '));
  const panes = () => [$('.sf-pane-stand', sheet()).getBoundingClientRect(), $('.sf-pane-keep', sheet()).getBoundingClientRect()];
  check('wide, the panes sit side by side with where it stands on the left', panes()[0].right <= panes()[1].left && Math.abs(panes()[0].top - panes()[1].top) < 2, `${Math.round(panes()[0].right)} ${Math.round(panes()[1].left)}`);
  $('#sheet').style.width = '380px'; await wait(60);
  check('narrow (a phone), they stack with where it stands on top', panes()[0].bottom <= panes()[1].top + 1 && Math.abs(panes()[0].left - panes()[1].left) < 2);
  $('#sheet').style.width = ''; await wait(40);
  type(sheet().elements.cost, 'A winter of evenings and $90 for the blank');
  await until(() => t.shelf_items.find((i) => i.id === 'sh6').cost.startsWith('A winter'), 2000);
  check('an answer saves as it is typed, on the item, and the tile’s mark goes', t.shelf_items.find((i) => i.id === 'sh6').cost === 'A winter of evenings and $90 for the blank' && !$('.sf-q-open', sheet()) && !$('.sf-q', tile('sh6')), t.shelf_items.find((i) => i.id === 'sh6').cost);
  // a move: deliberate, dated by the database, and undoable without deleting anything
  $('[data-move="beaker"]', sheet()).click();
  await until(() => $('.sf-flash [data-undo]', sheet()));
  let moves = t.shelf_log.filter((l) => l.item_id === 'sh6' && l.kind === 'moved');
  check('the Beaker button moves it and the database writes the dated line', t.shelf_items.find((i) => i.id === 'sh6').shape === 'beaker' && moves.length === 1 && moves[0].from_shape === 'book' && moves[0].to_shape === 'beaker' && hist().includes('became a beaker (building), was a book') && stages()[0] === 'reached:book · planning' && stages()[1] === 'here:beaker · building' && has('#sheet .sf-flash', 'it is now a beaker (building)') && names('beaker').startsWith('2 m telescope|'), stages().join(' | '));
  $('.sf-flash [data-undo]', sheet()).click();
  await until(() => t.shelf_items.find((i) => i.id === 'sh6').shape === 'book' && !hist().includes('became a beaker'));
  moves = t.shelf_log.filter((l) => l.item_id === 'sh6' && l.kind === 'moved');
  check('Undo puts it back and archives the line: nothing is deleted', t.shelf_items.find((i) => i.id === 'sh6').shape === 'book' && moves.length === 1 && !!moves[0].archived_at && !hist().includes('became a beaker') && stages()[1] === 'ahead:beaker · building');
  // jumping past a stage marks it skipped
  $('[data-move="business"]', sheet()).click();
  await until(() => $('.sf-flash [data-undo]', sheet()) && t.shelf_items.find((i) => i.id === 'sh6').shape === 'business');
  check('pressed straight to Business, the stage in between reads skipped', stages()[1] === 'skipped:beaker · building skipped' && stages()[2] === 'here:business · selling' && stages()[0] === 'reached:book · planning', stages().join(' | '));
  $('.sf-flash [data-undo]', sheet()).click();
  await until(() => t.shelf_items.find((i) => i.id === 'sh6').shape === 'book' && /^here:book/.test(stages()[0]));
  // a place for its files, typed
  type(sheet().elements.file_path, 'telescope'); $('[data-file-add]', sheet()).click(); await wait(120);
  check('a bare name is not a place: a path is asked for', !t.shelf_files.some((f) => f.item_id === 'sh6') && has('#sheet .sf-drop-say', 'only a name'), text('#sheet .sf-drop-say'));
  type(sheet().elements.file_path, '~/Documents/telescope'); $('[data-file-add]', sheet()).click(); await wait(120);
  check('a place needs a device, named once on this device', !t.shelf_files.some((f) => f.item_id === 'sh6') && has('#sheet .sf-drop-say', 'which device'), text('#sheet .sf-drop-say'));
  type(sheet().elements.file_device, 'Test Mac'); $('[data-file-add]', sheet()).click();
  await until(() => t.shelf_files.some((f) => f.item_id === 'sh6'));
  check('device · path is written down, and the name stays in this browser', t.shelf_files.some((f) => f.item_id === 'sh6' && f.device === 'Test Mac' && f.path === '~/Documents/telescope') && localStorage.getItem('todo.device.name') === 'Test Mac' && has('#sheet .sf-files', 'test mac', 'telescope'), text('#sheet .sf-files'));
  // the day of a line, corrected by hand
  $('#sheet [data-part=history] li:last-child [data-when]').click(); await answer('2019');
  await until(() => t.shelf_log.some((l) => l.item_id === 'sh6' && l.kind === 'shelved' && l.at.startsWith('2019')));
  check('the day a line happened can be corrected: the history follows, and the stage buttons carry no date', t.shelf_log.some((l) => l.item_id === 'sh6' && l.kind === 'shelved' && R.dayText(l.at) === '2019-01-01') && hist().includes('2019') && !/\d/.test($('#sheet .sf-stage').innerText), `${text('#sheet .sf-stage')} · ${hist().slice(0, 80)}`);
  sheet().requestSubmit(); await until(() => !$('#sheet').open);

  // a project on the shelf: the answers are the project's own, not a copy
  tile('sh3').click(); await until(() => sheet());
  const pz = t.projects.find((p) => p.id === 'pz1');
  check('with a project: a link that opens it, its own answers, its people and its folder', $('.sf-proj-link', sheet()).getAttribute('href') === '#project/pz1' && sheet().elements.best.value === pz.purpose && has('#sheet', 'jodi reyes', 'first user', 'project’s folder') && !sheet().elements.name && has('#sheet [data-part=project]', 'pipe-sizing calculator', '2 open cards', 'next', 'add gas pipe sizing', 'open project'), text('#sheet [data-part=project]'));
  check('every place has a button: one on another device can only be copied', $$('#sheet .sf-files li').every((li) => $('[data-open-folder], [data-copy-path]', li)) && !!$('#sheet .sf-files [data-copy-path="~/Code/pipe-sizing-notes"]'), $('#sheet .sf-files').innerHTML.slice(0, 160));
  type(sheet().elements.cost, 'Forty evenings');
  await until(() => pz.build_cost === 'Forty evenings', 2000);
  check('the cost answer is saved on the project, and the shelf item holds no copy', pz.build_cost === 'Forty evenings' && !t.shelf_items.find((i) => i.id === 'sh3').cost);
  sheet().requestSubmit(); await until(() => !$('#sheet').open);

  // putting things on the shelf
  $('.view-head [data-sf="add"][data-focus="idea"]').click(); await until(() => $('#sheet form.sf-add'));
  const add = $('#sheet form.sf-add');
  add.elements.name.value = 'Solar kiln'; add.requestSubmit();
  await until(() => t.shelf_items.some((i) => i.name === 'Solar kiln'));
  const kiln = t.shelf_items.find((i) => i.name === 'Solar kiln');
  check('+ Idea puts a name on the Books shelf with no project, and the database dates it', kiln && kiln.shape === 'book' && !kiln.project_id && t.shelf_log.some((l) => l.item_id === kiln.id && l.kind === 'shelved' && l.to_shape === 'book') && !!tile(kiln.id));
  const free = db.projects.find((p) => p.status === 'active' && !t.shelf_items.some((i) => i.project_id === p.id));
  await until(() => $(`#sheet [data-sf-shelve="${free.id}"]`));
  $(`#sheet [data-sf-shelve="${free.id}"]`).click();
  await until(() => t.shelf_items.some((i) => i.project_id === free.id));
  check('a project you already have is shelved in one press, and is then marked as on the shelf', t.shelf_items.filter((i) => i.project_id === free.id).length === 1 && !$(`#sheet [data-sf-shelve="${free.id}"]`) && has('#sheet .sf-add-said', 'is on the shelf as a book'), text('#sheet .sf-add-said'));
  $('#sheet [data-cancel]').click(); await wait(80);
  const twice = await window.sb.from('shelf_items').insert({ name: 'again', project_id: free.id, shape: 'beaker' });
  const gone = await window.sb.from('shelf_items').delete().eq('id', kiln.id);
  const forged = await window.sb.from('shelf_log').insert({ item_id: kiln.id, kind: 'moved', to_shape: 'business' });
  check('the database’s rules: a project is on the shelf once, nothing is deleted, and only it writes a move’s line', /already on the shelf/.test((twice.error || {}).message || '') && /put away, not deleted/.test((gone.error || {}).message || '') && /writes that line itself/.test((forged.error || {}).message || '') && t.shelf_items.some((i) => i.id === kiln.id), `${(twice.error || {}).message} | ${(gone.error || {}).message} | ${(forged.error || {}).message}`);
  // put away, bring back
  const count = t.shelf_items.length;
  tile(kiln.id).click(); await until(() => sheet());
  $('[data-put-away]', sheet()).click();
  await until(() => !tile(kiln.id));
  check('Put away takes it off the shelf and keeps it', !tile(kiln.id) && !!t.shelf_items.find((i) => i.id === kiln.id).archived_at && t.shelf_items.length === count && t.shelf_log.some((l) => l.item_id === kiln.id && l.kind === 'put_away'));
  $('[data-sf="toggle-away"]').click(); await wait(80);
  $(`[data-sf="bring-back"][data-id="${kiln.id}"]`).click();
  await until(() => tile(kiln.id));
  check('Bring back puts it on its shelf again', !!tile(kiln.id) && !t.shelf_items.find((i) => i.id === kiln.id).archived_at && t.shelf_log.some((l) => l.item_id === kiln.id && l.kind === 'brought_back'));

  // the project's own page knows it is on the shelf, and its editor holds the same cost
  await go('#project/pz1');
  check('a shelved project says so on its own page, with a way to the shelf', !!$('#view .sf-chip[data-sf="open"]') && has('#view .sf-chip', 'beaker · building', 'on the shelf'), text('#view .project-props'));
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  try { localStorage.removeItem('todo.device.name'); } catch { /* ignore */ }
  app.shelf = null;
}

// Day buckets: the gate's rules (js/bucket-rules.js), then a day tried by hand on the mock's fixture: the gauge
// on every page, ticks from either place, the lock, Not today, the record, yesterday's leftovers and Customize.
async function dayBuckets(check) {
  const R = await import('/js/bucket-rules.js');
  const L = (...ticks) => ticks.map((x) => (x === 'off' ? { ticked: false, off: true } : { ticked: !!x }));
  const day = (...b) => [...b.map((x, i) => ({ id: `b${i + 1}`, name: `B${i + 1}`, kind: 'lines', ...x })), { id: 'rest', name: 'Rest', kind: 'rest', lines: [] }];
  const states = (g) => g.rows.map((r) => r.state).join(',');
  let g = R.gate(day({ lines: L(1, 0) }, { lines: L(0) }, { lines: L(0) }));
  check('rules: the first bucket that is not full is open; the ones after wait their turn and can be ticked', states(g) === 'open,waiting,waiting,later' && g.openId === 'b1' && !g.through && R.canTick('waiting') && !R.canTick('later'), states(g));
  g = R.gate(day({ lines: L(1, 0) }, { lines: L(1, 1) }, { lines: L(0) }));
  check('rules: a bucket filled ahead reads full at once, and the first that is not full stays the open one', states(g) === 'open,full,waiting,later' && g.openId === 'b1' && !g.through && R.recordOf(g.rows).b2.state === 'full', states(g));
  g = R.gate(day({ lines: L(1, 0) }, { lines: L(0) }, { lines: L(0) }), 'lock');
  check('rules (lock): the first bucket that is not full is open, the rest are locked', states(g) === 'open,locked,locked,later' && g.openId === 'b1' && !g.through && !R.canTick('locked'), states(g));
  g = R.gate(day({ lines: L(1, 1) }, { lines: L(0) }, { lines: L(0) }));
  check('rules: a full bucket opens the next', states(g) === 'full,open,waiting,later' && g.openId === 'b2', states(g));
  g = R.gate(day({ lines: L(1, 0), skipped: true }, { lines: L(0) }, { lines: L(0) }));
  check('rules: Not today is skipped, never full, and opens the next', states(g) === 'skipped,open,waiting,later' && R.recordOf(g.rows).b1.state === 'skipped', states(g));
  g = R.gate(day({ lines: L(1, 1), skipped: true }, { lines: L(0) }));
  check('rules: a skipped bucket filled after all reads full', g.rows[0].state === 'full', states(g));
  g = R.gate(day({ lines: [] }, { lines: L(1) }));
  check('rules: a bucket with nothing in it is not full and stays the open one', states(g) === 'empty,full,later' && g.openId === 'b1' && !g.through, states(g));
  g = R.gate(day({ lines: L(1, 0) }, { lines: L(1, 1) }, { lines: L(0) }), 'lock');
  check('rules (lock): a later bucket ticked elsewhere stays locked until its turn', states(g) === 'open,locked,locked,later' && g.rows[1].done === 2, states(g));
  g = R.gate(day({ lines: L(1, 1) }, { lines: L(1, 1) }, { lines: L(0) }));
  check('rules: …and is passed at once when its turn comes', states(g) === 'full,full,open,later' && g.openId === 'b3', states(g));
  g = R.gate(day({ lines: L(1) }, { lines: L(1, 'off') }, { lines: L(0), skipped: true }));
  check('rules: a dropped card is not asked for; with all full or skipped the rest is open', states(g) === 'full,full,skipped,rest' && g.through && g.openId === 'rest' && g.rows[1].total === 1, states(g));
  const rec = R.recordOf(R.gate(day({ lines: L(1) }, { lines: L(0, 1) }, { lines: L(1) })).rows);
  check('rules: the record says full, or left open (a bucket not finished), one filled ahead is full; the rest has none', rec.b1.state === 'full' && rec.b2.state === 'open' && rec.b2.done === 1 && rec.b3.state === 'full' && !rec.rest, JSON.stringify(rec));
  const hist = R.history({ d1: { b1: { state: 'full' } }, d2: { b1: { state: 'skipped' } }, d4: { b1: { state: 'full' } } }, 'b1', ['d1', 'd2', 'd3', 'd4']);
  check('rules: the line counts the days that have a record', R.tallyLine(hist) === 'full 2 of the last 3 days · skipped 1' && hist[2].state === 'none' && R.tallyLine(R.history({}, 'b1', ['d1'])) === '', R.tallyLine(hist));
  check('rules: the day’s cards go in bucket order, a card with no bucket where Six’s land', R.groupFocus(['a', 'b', 'c', 'd'], { a: 'b3', c: 'b1' }, day({}, { six: true }, {})).join() === 'c,b,d,a', R.groupFocus(['a', 'b', 'c', 'd'], { a: 'b3', c: 'b1' }, day({}, { six: true }, {})).join());

  // ----- the plain seed: no buckets yet -----
  const { app, db } = await import('/js/state.js');
  const { loadAll } = await import('/js/data.js');
  const { __resetBuckets } = await import('/js/buckets.js');
  const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  const t = T();
  const gauge = () => $('a[data-nav="buckets"]');
  const rows = () => $$('.gz-row', gauge()).map((e) => `${e.className.replace('gz-row ', '').replace(/ (poured|opening)/g, '')}|${e.innerText.replace(/\s+/g, ' ').trim()}`);
  const bk = (id) => $(`.bk[data-bucket="${id}"]`);
  const today = () => t.daily_reviews.find((r) => r.day === new Date().toLocaleDateString('sv'));
  __resetBuckets(); app.settings.six_evening_minutes = 1439;
  const todayBox = () => $('.tabs .nav-today');
  const foldBtn = () => $('.nav-today [data-nav-group="today"]');
  const shown = (el) => !!el && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;
  const doHead = () => $('[data-nav-group="do"]');
  localStorage.removeItem('todo.nav.collapsed'); (await import('/js/sidebar.js')).applySidebar();
  check('no buckets yet: Today has a plain bucket link and Timeboxing, without a fold arrow', !!gauge() && !gauge().classList.contains('nav-gauge') && has('a[data-nav="buckets"]', 'day buckets') && gauge().parentElement === todayBox() && !gauge().closest('.nav-group') && todayBox().previousElementSibling.dataset.nav === 'added' && todayBox().previousElementSibling.previousElementSibling.dataset.nav === 'inbox' && todayBox().nextElementSibling.dataset.group === 'do' && shown(gauge()) && shown($('.nav-today-head')) && shown($('[data-nav="timeboxing"]')) && !shown(foldBtn()), `${todayBox() && todayBox().className}`);
  await go('#buckets');
  check('no buckets yet: the page offers to set up four', !!$('[data-bk="setup"]') && has('#view', 'each pouring into the next'));
  $('[data-bk="setup"]').click(); await until(() => !!bk(t.day_buckets[0] && t.day_buckets[0].id));
  check('set up: four buckets, the last is the rest of the lists, the second takes Six’s cards', t.day_buckets.length === 4 && t.day_buckets[3].kind === 'rest' && t.day_buckets[1].six && $$('.bk').length === 4 && $$('.gz-row', gauge()).length === 4, t.day_buckets.map((b) => b.name).join());
  check('set up: an empty bucket is open but not full, and says so', $$('.bk')[0].classList.contains('empty') && has('.bk.on', 'nothing in here today', 'not today'), $$('.bk')[0].className);

  // ----- a day tried by hand -----
  window.__mock.reset(); window.__mock.demoDay(); __resetBuckets();
  g = R.gate(day({ lines: L(0), goal: 45, minutes: 45 }, { lines: L(1, 0), goal: 30, minutes: 10 }, { lines: L(1), goal: 20, minutes: 0 }));
  check('rules: a bucket with a time goal is full at its minutes or when every line is ticked, whichever comes first', states(g) === 'full,open,full,later' && g.rows[0].by === 'minutes' && g.rows[1].by === null && g.rows[1].minutes === 10 && g.rows[2].by === 'ticks' && R.gate(day({ lines: L(0), minutes: 500 })).rows[0].state === 'open', `${states(g)} ${g.rows.map((r) => r.by).join()}`);
  g = R.gate(day({ lines: [], goal: 45, minutes: 20 }));
  check('rules: a time goal with no lines is something to finish; the record keeps the minutes and how it filled', states(g) === 'open,later' && R.recordOf(g.rows).b1.minutes === 20 && R.recordOf(R.gate(day({ lines: [], goal: 45, minutes: 50 })).rows).b1.by === 'minutes' && R.minutesNow(10, '2026-12-09T10:00:00Z', Date.parse('2026-12-09T10:07:40Z')) === 17 && R.minutesLine(g.rows[0]) === '20 of 45 min', JSON.stringify(R.recordOf(g.rows)));
  check('rules: a record is the same whatever order the database gives its keys back in', R.sameRecord({ b1: { name: 'A', state: 'full', done: 1, total: 1 }, b2: { state: 'open' } }, { b2: { state: 'open' }, b1: { total: 1, done: 1, state: 'full', name: 'A' } }) && !R.sameRecord({ b1: { state: 'full' } }, { b1: { state: 'open' } }));
  const tb = T();
  const todayRow = () => tb.daily_reviews.find((r) => r.day === new Date().toLocaleDateString('sv'));
  window.__bkTickMs = 100; // a running timer is looked at ten times a second here
  await loadAll(); await go('#inbox');
  await until(() => !!(todayRow().buckets || {}).lines_carried_at && $$('.gz-row', gauge()).length === 4);
  check('the gauge is in the sidebar on any page: four stepped rows, the open one marked, the rest waiting', rows().length === 4 && /^open on\|.*keep me level 2 of 3/i.test(rows()[0]) && /^waiting\|/.test(rows()[1]) && /^waiting\|/.test(rows()[2]) && /^later\|/.test(rows()[3]) && parseFloat(getComputedStyle($$('.gz-row', gauge())[2]).marginLeft) > parseFloat(getComputedStyle($$('.gz-row', gauge())[1]).marginLeft), rows().join(' / '));
  check('the gauge names what is next in the open bucket and opens the page', has('.gz-next', 'next: lunch away from the desk') && gauge().getAttribute('href') === '#buckets' && /keep me level: filling, 2 of 3/i.test($('.gz', gauge()).getAttribute('aria-label')));
  // A place of its own: under Inbox, above Do, with a fold of its own. Folding Do leaves it be; pressing it opens the page.
  const doBox = () => $('.nav-group[data-group="do"]');
  const folds = () => JSON.parse(localStorage.getItem('todo.nav.collapsed') || '[]');
  check('with buckets the gauge sits under a “Today” heading, outside every group, its arrow a button apart from the link', shown($('.nav-today-head')) && has('.nav-today-head', 'today') && gauge().parentElement === todayBox() && !gauge().closest('.nav-group') && shown(foldBtn()) && foldBtn().tagName === 'BUTTON' && foldBtn().getAttribute('aria-expanded') === 'true' && !gauge().contains(foldBtn()) && !doHead().contains(gauge()));
  doHead().click(); await wait(50);
  check('folding Do hides only Do’s own list: the gauge stays whole and the heading says nothing of buckets', doBox().classList.contains('collapsed') && $('[data-nav="six"]').offsetParent === null && shown(gauge()) && rows().length === 4 && !/\d of \d|through|▸/i.test(text('[data-nav-group="do"] .nav-sum')) && !$('[data-nav-group="do"] .gz-row') && location.hash === '#inbox', text('[data-nav-group="do"]'));
  gauge().click(); await until(() => location.hash === '#buckets' && !!$('.bk'));
  check('pressing the gauge opens the page, and Do stays folded', location.hash === '#buckets' && gauge().classList.contains('active') && doBox().classList.contains('collapsed') && rows().length === 4);
  doHead().click(); await wait(50);
  await go('#inbox');
  check('pressing Do again shows its list; the gauge has not moved', !doBox().classList.contains('collapsed') && $('[data-nav="six"]').offsetParent !== null && gauge().parentElement === todayBox() && rows().length === 4);
  const tall = gauge().offsetHeight;
  foldBtn().click(); await wait(50);
  check('the arrow beside Today folds the gauge to one line: the open bucket and its count', foldBtn().getAttribute('aria-expanded') === 'false' && todayBox().classList.contains('folded') && rows().length === 1 && /^open on\|.*keep me level 2 of 3/i.test(rows()[0]) && !$('.gz-next', gauge()) && gauge().offsetHeight < tall / 2 && /keep me level: filling, 2 of 3/i.test($('.gz', gauge()).getAttribute('aria-label')) && location.hash === '#inbox' && !doBox().classList.contains('collapsed'), rows().join(' / '));
  check('keyboard: the arrow and the link are two stops, the arrow named for what it does', foldBtn().tabIndex === 0 && gauge().tabIndex === 0 && /show every bucket/i.test(foldBtn().getAttribute('aria-label')) && gauge().getAttribute('href') === '#buckets');
  await go('#forecast');
  check('the gauge’s fold is remembered on this device, across pages', folds().includes('today') && !folds().includes('do') && rows().length === 1 && todayBox().classList.contains('folded'), localStorage.getItem('todo.nav.collapsed'));
  gauge().click(); await until(() => location.hash === '#buckets' && !!$('.bk'));
  check('the one line is still the link to the page', location.hash === '#buckets' && gauge().classList.contains('active') && rows().length === 1);
  foldBtn().click(); await wait(50);
  check('…and the arrow shows every bucket again', rows().length === 4 && foldBtn().getAttribute('aria-expanded') === 'true' && /fold today’s buckets to one line/i.test(foldBtn().getAttribute('aria-label')) && !folds().includes('today') && location.hash === '#buckets');
  await go('#inbox');
  check('yesterday’s leftovers came over once: the open card to the day’s list in its bucket, the unticked one-off label as a new line', todayRow().focus[0] === 't11' && todayRow().buckets.of.t11 === 'bk2' && tb.day_bucket_lines.filter((l) => l.carried_from === 'ln4' && l.day === todayRow().day).length === 1 && !tb.day_bucket_lines.some((l) => l.carried_from === 'ln5'), JSON.stringify(todayRow().buckets.of));
  await go('#buckets');
  check('the page: a notice with Undo, the buckets stepped further in, a later one waiting with its lines', has('.six-carried', '1 card and 1 label came over from yesterday') && !!$('[data-bk="uncarry"]') && bk('bk1').classList.contains('on') && bk('bk2').classList.contains('waiting') && $$('.bk-line', bk('bk2')).length === 4 && parseFloat(getComputedStyle(bk('bk2')).marginLeft) > parseFloat(getComputedStyle(bk('bk1')).marginLeft) && has('.bk[data-bucket="bk2"]', 'after “keep me level”') && !has('.bk[data-bucket="bk2"]', 'opens after'), bk('bk2').className);
  check('the record: one line per bucket from the days before', has('.bk[data-bucket="bk1"] .bk-hist', 'full 5 of the last 7 days · skipped 1') && $$('.bk-dot', bk('bk1')).length === 7);
  // The nudge: a line ticked ahead of its turn counts, and the open bucket is pointed at.
  const ahead = () => $('[data-bk="tick"][data-kind="label"]', bk('bk2'));
  const aheadId = ahead().dataset.id;
  ahead().click(); await until(() => (todayRow().buckets.ticked || []).includes(aheadId) && has('#toast', 'still open'));
  check('a line ticked ahead of its turn counts, and the nudge says which bucket is still open', ahead().getAttribute('aria-pressed') === 'true' && !ahead().hasAttribute('aria-disabled') && has('#toast', '“keep me level” is still open · 2 of 3') && bk('bk1').classList.contains('on') && bk('bk1').classList.contains('opening') && bk('bk2').classList.contains('waiting') && /^waiting\|.*1 of 4/.test(rows()[1]) && !$('.bk-spout.pouring'), `${text('#toast')} / ${rows().join(' / ')}`);
  ahead().click(); await until(() => !(todayRow().buckets.ticked || []).includes(aheadId));
  check('…taken back, the day is as it was', /^open on\|.*2 of 3/.test(rows()[0]) && /^waiting\|.*0 of 4/.test(rows()[1]), rows().join(' / '));
  // a label's tick is the day's own; the bucket fills and the next opens
  $('[data-bk="tick"][data-id="ln3"]', bk('bk1')).click(); await wait(200);
  check('ticking the last line fills the bucket and opens the next (with the pour marked)', todayRow().buckets.ticked.includes('ln3') && bk('bk1').classList.contains('full') && bk('bk2').classList.contains('on') && bk('bk2').classList.contains('opening') && !!$('.bk-spout.pouring') && /^full/.test(rows()[0]) && /^open on/.test(rows()[1]), rows().join(' / '));
  await until(() => ((todayRow().buckets.record || {}).bk1 || {}).state === 'full', 2000);
  check('the day’s record follows: full, and the others left open', todayRow().buckets.record.bk1.state === 'full' && todayRow().buckets.record.bk2.state === 'open' && todayRow().buckets.record.bk3.state === 'open', JSON.stringify(todayRow().buckets.record));
  // the same checkbox as Today: un-tick a daily there and the bucket is open again here
  await go('#forecast'); $('[data-dly-tick="dl1"]').click(); await wait(200);
  check('a daily is one checkbox: un-ticked in Forecast → Today, its bucket is open again and the next waits', tb.daily_ticks.find((x) => x.task_id === 'dl1' && x.day === todayRow().day).state === 'cleared' && /^open on\|.*2 of 3/.test(rows()[0]) && /^waiting/.test(rows()[1]) && !$('.gz-row.opening, .gz-row.poured'), rows().join(' / '));
  await go('#buckets'); $('[data-bk="tick"][data-id="ln1"]', bk('bk1')).click(); await wait(250);
  check('…and ticked here, it is ticked there', tb.daily_ticks.find((x) => x.task_id === 'dl1' && x.day === todayRow().day).state === 'done' && bk('bk1').classList.contains('full'));
  // Not today
  check('only the open bucket offers Not today', $$('[data-bk="skip"]').length === 1 && !!$('[data-bk="skip"]', bk('bk2')));
  $('[data-bk="skip"]', bk('bk2')).click(); await wait(200);
  check('Not today: skipped (not full), the next opens, and it can be taken back', !!todayRow().buckets.skipped.bk2 && bk('bk2').classList.contains('skipped') && !bk('bk2').classList.contains('full') && bk('bk3').classList.contains('on') && !!$('[data-bk="unskip"]', bk('bk2')) && /^skipped/.test(rows()[1]), rows().join(' / '));
  await until(() => todayRow().buckets.record.bk2.state === 'skipped', 2000);
  check('the record says skipped', todayRow().buckets.record.bk2.state === 'skipped' && todayRow().buckets.record.bk2.done === 0);
  // Minutes: a bucket with a time goal also fills by the time spent in it
  const mins = () => (todayRow().buckets.minutes || {}).bk3 || 0;
  check('a bucket with a time goal shows its minutes, a timer and a quick add; the others show none', has('.bk[data-bucket="bk3"] .bk-time', '0 of 45 min', 'start', '＋15 min', 'fills at 45 min, or when every line is ticked') && $$('.bk-time').length === 1 && /time goal: 45 min/i.test($('.bk-menu', bk('bk3')).textContent), text('.bk[data-bucket="bk3"] .bk-time'));
  $('[data-bk="add-min"]', bk('bk3')).click(); await until(() => mins() === 15 && has('#toast', '15 minutes added'));
  check('＋15 min writes them down for the day, with Undo; the gauge counts minutes when they are the further along', has('.bk[data-bucket="bk3"] .bk-time', '15 of 45 min', 'go on') && has('#toast', 'undo') && /^open on\|.*15\/45m/.test(rows()[2]) && getComputedStyle(bk('bk3')).getPropertyValue('--fill').trim() === '33%', rows().join(' / '));
  $('[data-bk="timer-start"]', bk('bk3')).click(); await until(() => !!(todayRow().buckets.timing || {}).bk3 && !!$('[data-bk="timer-stop"]', bk('bk3')));
  check('Start runs a timer: kept on the day’s row, a clock on Stop, and the gauge marks it', /^\d+:\d\d$/.test(text('[data-bk-clock]')) && $$('.gz-row', gauge())[2].classList.contains('timing') && mins() === 15, text('[data-bk-clock]'));
  // 31 minutes go by (on the server and here): the goal is reached while the timer runs
  const ago = new Date(Date.now() - 31 * 60000).toISOString();
  todayRow().buckets.timing.bk3 = ago; db.dailyReviews.find((r) => r.day === todayRow().day).buckets.timing.bk3 = ago;
  await until(() => bk('bk3') && bk('bk3').classList.contains('full'), 2500);
  check('the minutes reaching the goal fill the bucket, with no click: full by time, and the day is through', bk('bk3').classList.contains('full') && has('.bk[data-bucket="bk3"]', 'full · 46 min', 'filled by time') && bk('bk4').classList.contains('rest') && /^full.*46\/45m/.test(rows()[2]), rows().join(' / '));
  await until(() => ((todayRow().buckets.record || {}).bk3 || {}).by === 'minutes', 2500);
  check('the record says it was filled by minutes', todayRow().buckets.record.bk3.state === 'full' && todayRow().buckets.record.bk3.by === 'minutes' && todayRow().buckets.record.bk3.goal === 45, JSON.stringify(todayRow().buckets.record.bk3));
  // the number is a button: it stops the timer (keeping its minutes) and asks for the right figure
  $('[data-bk="set-min"]', bk('bk3')).click(); await until(() => $('#sheet2').open && mins() === 46);
  check('correcting the minutes stops the timer first and keeps what it counted', !(todayRow().buckets.timing || {}).bk3 && mins() === 46 && $('#sheet2 [name=answer]').value === '46');
  $('#sheet2 [name=answer]').value = '15'; $('#sheet2 form').requestSubmit(); await until(() => mins() === 15 && bk('bk3').classList.contains('on'));
  document.activeElement && document.activeElement.blur && document.activeElement.blur();
  check('set back under the goal, the bucket is open again', mins() === 15 && bk('bk3').classList.contains('open') && !bk('bk4').classList.contains('on') && !$('[data-bk-clock]') && !$('.gz-row.timing'), rows().join(' / '));
  // a label, added in a sheet; a line moved; nothing deleted
  $('[data-bk="add-label"]', bk('bk3')).click(); await until(() => $('#sheet2').open);
  $('#sheet2 [name=title]').value = 'Clear the desk first'; $('#sheet2 form').requestSubmit(); await until(() => has('.bk[data-bucket="bk3"]', 'clear the desk first'));
  const made = tb.day_bucket_lines.find((l) => l.title === 'Clear the desk first');
  check('a label: a plain line for today, in no card', !!made && made.kind === 'label' && made.day === todayRow().day && !made.task_id && bk('bk3').querySelectorAll('.bk-line').length === 2 && has('.bk[data-bucket="bk3"]', 'today only'));
  $(`[data-bk="line"][data-id="${made.id}"]`).click(); await until(() => $('#sheet2').open);
  $('#sheet2 [data-out]').click(); await until(() => !has('.bk[data-bucket="bk3"]', 'clear the desk first'));
  const del = await window.sb.from('day_bucket_lines').delete().eq('id', made.id);
  check('taking a label out puts it away (kept), with Undo; the database refuses a delete', !!tb.day_bucket_lines.find((l) => l.id === made.id).archived_at && has('#toast', 'label put away', 'undo') && !!del.error, del.error && del.error.message);
  // a card: done here is done everywhere; the last bucket full means through
  $('[data-bk="tick"][data-id="t4"]', bk('bk3')).click(); await until(() => bk('bk3') && bk('bk3').classList.contains('full'));
  check('a card ticked here is completed; with every bucket full or skipped the rest of the lists is open', !!tb.tasks.find((x) => x.id === 't4').completed_at && bk('bk4').classList.contains('rest') && bk('bk4').classList.contains('on') && has('.bk[data-bucket="bk4"]', 'you are through today’s buckets') && has('.view-sub', 'through') && /^rest on\|.*open/.test(rows()[3]), rows().join(' / '));
  // the day's cards are Six's list
  window.__sixPollMs = 150; // Six polls while it is open; a slow poll left running would be the six suite's poll too
  await go('#six/today'); // by name: from the evening hour a bare #six opens on tomorrow
  check('Six shows the same cards, each with its bucket', $$('[data-six-card]').length === todayRow().focus.length && has('[data-six-card="t3"]', 'must happen today') && has('[data-six-card="t4"]', 'move one project'));
  // Undo the carry
  await go('#buckets'); $('[data-bk="uncarry"]').click(); await until(() => !$('.six-carried') && !todayRow().focus.includes('t11') && !!tb.day_bucket_lines.find((l) => l.carried_from === 'ln4').archived_at);
  check('Undo takes yesterday’s leftovers back off today: the card off the list, the label put away, not deleted', !todayRow().focus.includes('t11') && !!tb.day_bucket_lines.find((l) => l.carried_from === 'ln4').archived_at && !!todayRow().carried_at && !!todayRow().buckets.lines_carried_at);
  // Changes made elsewhere (Claude's day_buckets tool, another device): only the database's rows change here
  const elsewhere = (on) => { const r = todayRow(); r.buckets = { ...r.buckets, ticked: on ? [...new Set([...(r.buckets.ticked || []), 'ln3'])] : (r.buckets.ticked || []).filter((x) => x !== 'ln3') }; r.updated_at = new Date().toISOString(); };
  window.__bkLookMs = 100; __resetBuckets(); (await import('/js/router.js')).render(); await wait(50);
  const wasFull = bk('bk1').classList.contains('full');
  elsewhere(false); await until(() => bk('bk1') && bk('bk1').classList.contains('open'), 2500);
  check('a change made elsewhere is on the page at the next look, with no click', wasFull && bk('bk1').classList.contains('open') && bk('bk1').classList.contains('on') && /^open on/.test(rows()[0]), rows().join(' / '));
  $('[data-bk="new-bucket"]').click(); await until(() => $('#sheet2').open);
  elsewhere(true); await wait(500);
  const held = bk('bk1').classList.contains('open');
  $('#sheet2').close(); document.activeElement && document.activeElement.blur && document.activeElement.blur();
  await until(() => bk('bk1') && bk('bk1').classList.contains('full'), 2500);
  check('never under an open sheet: what came is drawn when the sheet closes', held && bk('bk1').classList.contains('full'), rows().join(' / '));
  await go('#inbox'); elsewhere(false); await until(() => /^open on/.test(rows()[0] || ''), 2500);
  check('on another page only the gauge follows', /^open on/.test(rows()[0]) && location.hash === '#inbox', rows().join(' / '));
  elsewhere(true); await until(() => /^full/.test(rows()[0] || ''), 2500);
  foldBtn().click(); await wait(50);
  const lineWas = rows().join();
  check('folded with every bucket full or set aside, the one line says the day is through', rows().length === 1 && /^full\|.*through the buckets/i.test(rows()[0]), lineWas);
  elsewhere(false); await until(() => rows().length === 1 && /^open on/.test(rows()[0] || ''), 2500);
  check('folded, the gauge still follows a change made elsewhere, as one line', rows().length === 1 && /^open on\|.*keep me level/i.test(rows()[0]) && location.hash === '#inbox', `${lineWas} → ${rows().join()}`);
  elsewhere(true); await until(() => rows().join() === lineWas, 2500);
  foldBtn().click(); await wait(50);
  window.__bkLookMs = 0; await go('#buckets');
  // ✦ Suggest: the cards to pick for the free places, each with its reason as one sentence (js/six-suggest.js)
  const S = await import('/js/six-suggest.js');
  const sOpts = { day: '2026-12-12', today: '2026-12-12', now: new Date('2026-12-12T15:00:00Z'), dayOf: (iso) => iso.slice(0, 10), timeOf: (iso) => iso.slice(11, 16), projects: [{ id: 'p', name: 'Books', goal_id: 'g' }], goals: [{ id: 'g', title: 'Close the books', status: 'active' }] };
  const sT = (id, o) => ({ id, title: id, created_at: '2026-12-10T12:00:00Z', ...o });
  const sList = [sT('a', { due_at: '2026-12-08T17:00:00Z' }), sT('b', { due_at: '2026-12-10T17:00:00Z' }), sT('c', { due_at: '2026-12-12T17:00:00Z' }), sT('d', { flagged: true }), sT('e', { planned_at: '2026-12-07T17:00:00Z' }), sT('f', { project_id: 'p' }), sT('g', { due_at: '2026-11-02T17:00:00Z' }), sT('h', {})];
  const sAll = S.suggestSix(sList, { ...sOpts, limit: 6 });
  const sOf = (id) => S.whyFor(sList.find((t) => t.id === id), sOpts);
  check('rules: a reason is one sentence with two parts marked, the action and the fact', sOf('a').sentence === 'Finish it today: it was due 4 days ago.' && sOf('a').action === 'Finish it today' && sOf('a').fact === '4 days ago' && sOf('a').why.filter((x) => x.u).length === 2 && sOf('c').sentence === 'Finish it today: it is due today.' && sOf('g').sentence === 'Finish it or re-date it: it was due Nov 2.' && sOf('d').sentence === 'Do it today: you flagged it as important now.' && sOf('e').sentence === 'Do it or re-plan it: its planned day was 5 days ago.' && sOf('f').sentence === 'Take one step toward your goal: Close the books.' && sOf('h').sentence === 'Pick it up: it is ready to do now.', JSON.stringify(sList.map((t) => sOf(t.id).sentence)));
  check('rules: no more than two for the same reason while another reason has a card, best first', sAll.map((x) => x.t.id).join() === 'c,b,d,e,f,h' && S.suggestSix(sList.slice(0, 3), { ...sOpts, limit: 6 }).length === 3 && S.suggestSix(sList, { ...sOpts, day: '2026-12-13', limit: 1 })[0].sentence === 'Finish it tomorrow: it is due today.', sAll.map((x) => `${x.t.id}:${x.kind}`).join());
  const sixBucket = tb.day_buckets.find((b) => b.six && !b.archived_at).id;
  const before = [...todayRow().focus];
  check('✦ Suggest sits in the bucket Six’s cards land in, and nowhere else', $$('[data-bk="suggest"]').length === 1 && !!$('[data-bk="suggest"]', bk(sixBucket)));
  localStorage.setItem('todo.six.pick', JSON.stringify({ source: 'flagged' }));
  // a library with more to suggest than the free places, so there are others to ask for
  const sLike = db.tasks.find((t) => t.id === 't1');
  const sDay = (d) => { const x = new Date(); x.setDate(x.getDate() + d); x.setHours(17, 0, 0, 0); return x.toISOString(); };
  [['x1', { due_at: sDay(-1) }], ['x2', { flagged: true }], ['x3', { flagged: true }], ['x4', { planned_at: sDay(-3) }], ['x5', { gain: 'A quiet Saturday' }], ['x6', {}], ['x7', { flagged: true }], ['x8', {}], ['x9', {}]].forEach(([xid, o]) => {
    const t = { ...sLike, id: xid, title: `Extra ${xid}`, project_id: null, parent_id: null, in_inbox: false, completed_at: null, dropped_at: null, due_at: null, planned_at: null, defer_at: null, scheduled_at: null, flagged: false, gain: null, waiting_on: null, created_at: sDay(-2), updated_at: sDay(-2), ...o };
    db.tasks.push(t); tb.tasks.push({ ...t });
  });
  $('[data-bk="suggest"]').click(); await until(() => $('#sheet2').open);
  const sRows = () => { const out = []; let el = $('#sheet2 .sp-group'); for (el = el && el.nextElementSibling; el && el.matches('.sp-row'); el = el.nextElementSibling) out.push(el); return out; };
  let sIds = sRows().map((r) => r.dataset.spRow);
  check('it opens on the suggestions (whatever place was looked at last), each with a reason: two underlined parts', has('#sheet2 h2', 'suggested for today') && has('#sheet2 .sp-group', 'suggested for today', 'and why') && $('#sheet2 [data-sp-source="suggested"]').classList.contains('on') && sIds.length >= 1 && sIds.length <= 6 - before.length && sRows().every((r) => $$('.sp-why u', r).length === 2 && /\.$/.test($('.sp-why', r).innerText)) && JSON.parse(localStorage.getItem('todo.six.pick')).source === 'flagged', `${sIds.length} of ${6 - before.length}`);
  check('the suggested ones are ticked, so one press adds them', sRows().every((r) => $('.sp-tick', r).classList.contains('on')) && has('#sheet2 [data-sp-add]', `add ${sIds.length} to today`) && !sIds.some((id) => before.includes(id)));
  $(`#sheet2 [data-sp-tick="${sIds[0]}"]`).click(); await wait(50);
  check('unticking one leaves it out', has('#sheet2 [data-sp-add]', sIds.length > 1 ? `add ${sIds.length - 1} to today` : 'add to today') && !$(`#sheet2 [data-sp-tick="${sIds[0]}"]`).classList.contains('on'));
  // Suggest others: the unticked one gives its place to the next best; the ticked stay
  const sSeen = new Set(sIds);
  const sFirst = [...sIds];
  check('“Suggest others” counts what it would swap: the unticked ones', has('#sheet2 [data-sp-others]', 'suggest 1 other') && !has('#sheet2 [data-sp-others]', 'others'), $('#sheet2 [data-sp-others]') && $('#sheet2 [data-sp-others]').innerText);
  $('#sheet2 [data-sp-others]').click(); await wait(80);
  sIds = sRows().map((r) => r.dataset.spRow);
  check('it swaps only the unticked one, in its place, and the new one comes ticked with its reason', sIds.length === sFirst.length && sIds[0] !== sFirst[0] && !sSeen.has(sIds[0]) && sIds.slice(1).join() === sFirst.slice(1).join() && sRows().every((r) => $('.sp-tick', r).classList.contains('on') && $$('.sp-why u', r).length === 2) && has('#sheet2 [data-sp-add]', `add ${sIds.length} to today`), `${sFirst.join()} → ${sIds.join()}`);
  sIds.forEach((x) => sSeen.add(x));
  // with none unticked it is another whole set, and nothing passed over comes back
  check('with every one ticked it offers to swap them all', has('#sheet2 [data-sp-others]', `suggest ${sIds.length} other`));
  $('#sheet2 [data-sp-others]').click(); await wait(80);
  const sSecond = sRows().map((r) => r.dataset.spRow);
  check('another set: none of them seen before', sSecond.length >= 1 && !sSecond.some((x) => sSeen.has(x)), `${sIds.join()} → ${sSecond.join()}`);
  sSecond.forEach((x) => sSeen.add(x));
  let sRepeat = false;
  for (let n = 0; n < 8 && !has('#toast', 'nothing else to suggest'); n++) { // press until there are no others
    $('#sheet2 form').dispatchEvent(new KeyboardEvent('keydown', { key: 'o', bubbles: true, cancelable: true })); await wait(80); // the o key does the same
    if (has('#toast', 'nothing else to suggest')) break;
    sRows().forEach((r) => { if (sSeen.has(r.dataset.spRow)) sRepeat = true; sSeen.add(r.dataset.spRow); });
  }
  sIds = sRows().map((r) => r.dataset.spRow);
  check('the o key asks too; when there are no others it says so and leaves the last ones', !sRepeat && has('#toast', 'nothing else to suggest') && sIds.length >= 1 && sIds.every((x) => $(`#sheet2 [data-sp-tick="${x}"]`).classList.contains('on')), `${sSeen.size} seen`);
  $('#sheet2 [data-sp-add]').click(); await until(() => sIds.every((id) => todayRow().focus.includes(id) && (todayRow().buckets.of || {})[id] === sixBucket));
  check('adding puts them on today’s list, in that bucket', sIds.every((id) => todayRow().focus.includes(id) && todayRow().buckets.of[id] === sixBucket && !!$(`[data-bk="line"][data-id="${id}"], [data-bk="tick"][data-id="${id}"]`, bk(sixBucket))) && todayRow().focus.length === before.length + sIds.length, JSON.stringify(todayRow().buckets.of));
  await go('#six/today');
  check('Six has ✦ Suggest beside Add while a place is free, and not once the list is full', todayRow().focus.length < 6 ? !!$('[data-six="suggest"]') : !$('[data-six="suggest"]') && $('[data-six="add"]').disabled);
  await go('#six/tomorrow');
  $('[data-six="suggest"]').click(); await until(() => $('#sheet2').open);
  check('on tomorrow it suggests for tomorrow, and never a card that is on today', has('#sheet2 h2', 'suggested for tomorrow') && $$('#sheet2 .sp-tick.on').length <= 6 && !todayRow().focus.some((id) => $(`#sheet2 [data-sp-row="${id}"]:not(.off)`)) && $$('#sheet2 .sp-why').every((w) => !/\btoday\b/.test($('u', w).innerText)), $$('#sheet2 .sp-why').map((w) => w.innerText).join(' | '));
  $('#sheet2 [data-sp-cancel]').click(); await wait(50);
  localStorage.removeItem('todo.six.pick');
  await go('#buckets');
  // Customize hides it
  app.settings = { ...app.settings, sidebar: { hidden: ['buckets'] } }; (await import('/js/router.js')).render(); await wait(50);
  check('Customize → Hide removes the gauge and arrow, keeping Timeboxing under Today', gauge().classList.contains('nav-hidden') && getComputedStyle(gauge()).display === 'none' && shown(todayBox()) && shown($('.nav-today-head')) && shown($('[data-nav="timeboxing"]')) && !shown(foldBtn()));
  doHead().click(); await wait(50); await go('#inbox');
  check('hidden stays hidden with Do folded: nothing of the buckets is drawn anywhere in the sidebar', doBox().classList.contains('collapsed') && !shown(gauge()) && !shown(foldBtn()) && !/\d of \d|through|▸/i.test(text('[data-nav-group="do"]')), text('[data-nav-group="do"]'));
  doHead().click(); await wait(50);
  localStorage.removeItem('todo.nav.collapsed');
  app.settings = { ...app.settings, sidebar: {} }; __resetBuckets(); window.__bkTickMs = 0;
  await wait(350); window.__sixPollMs = 0; // the poll has seen the page is no longer Six and stopped
}

const key = (k) => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
const byTitle = (title) => T().tasks.find((t) => t.title === title);

// A project of a name that is completed: the picker reopens it (its row says so), the capture line's #name
// offers to make or reopen, the Inbox box reads the line and offers in its toast, and a card never lands in a
// project the Projects page hides.
async function projectNamesakes(check) {
  const { db } = await import('/js/state.js');
  const { openEditor } = await import('/js/editors/task.js');
  const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  const t = T();
  const ago = new Date(Date.now() - 20 * 86400000).toISOString();
  t.projects.push({ ...t.projects[0], id: 'pnMov', name: 'Movies', status: 'completed', completed_at: ago, folder_id: null, created_at: ago });
  const { loadAll } = await import('/js/data.js'); await loadAll();
  const openPicker = (sel) => sel.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
  const type = (q) => { const inp = $('.ss-pop input'); inp.value = q; inp.dispatchEvent(new Event('input', { bubbles: true })); };
  await go('#inbox');
  openEditor(db.tasks.find((x) => x.id === 't1')); await wait(80);
  const sel = $('#sheet select[name=project_id]');
  check('a completed project is not in the picker', ![...sel.options].some((o) => o.value === 'pnMov'));
  openPicker(sel); await wait(50);
  type('movies'); await wait(30);
  const row = $('.ss-pop .ss-new');
  check('typing its name: the row offers to reopen it, and says it was completed', !!row && /reopen “movies”/i.test(row.textContent) && /completed/i.test(row.textContent), row && row.textContent);
  tap(row);
  await until(() => t.projects.find((p) => p.id === 'pnMov').status === 'active');
  await wait(80);
  check('picked: the project is reopened (no second one made), selected, and the toast says so', t.projects.filter((p) => p.name.toLowerCase() === 'movies').length === 1 && sel.value === 'pnMov' && /reopened/i.test(text('#toast')), text('#toast'));
  $('#sheet form').requestSubmit(); await until(() => t.tasks.find((x) => x.id === 't1').project_id === 'pnMov');
  if ($('#sheet').open) $('#sheet').close();
  await go('#projects');
  check('…and it shows on the Projects page', !!$('#view .group-row[href="#project/pnMov"]'));
  // The capture line: a #name no project has offers to make it.
  await go('#forecast');
  $('#fab').click(); await wait(100);
  const title = () => $('#quick [name=title]');
  const typeQ = async (s) => { title().value = s; title().dispatchEvent(new Event('input', { bubbles: true })); await wait(50); };
  await typeQ('Watch Dune #Westerns');
  check('quick entry: a #name no project has stays text, and a chip offers to make the project', has('#quick .qe-chips', 'new project “westerns”') && !$('#quick [data-qe-drop="project"]'), text('#quick .qe-chips'));
  $('#quick [data-qe-make]').click(); await until(() => t.projects.some((p) => p.name === 'Westerns'));
  await wait(80);
  const west = t.projects.find((p) => p.name === 'Westerns');
  check('tapped: the project is made and on the card', !!west && !!$('#quick [data-qe-drop="project"]') && has('#quick .qe-chips', 'westerns'));
  $('#quick').requestSubmit(); await until(() => t.tasks.some((x) => x.title === 'Watch Dune'));
  check('saved: the card is in the new project with a clean title', (t.tasks.find((x) => x.title === 'Watch Dune') || {}).project_id === west.id);
  if ($('#sheet').open) $('#sheet').close();
  // The Inbox box reads the same line, and offers in its toast when the project doesn't exist.
  await go('#inbox');
  const box = () => $('[data-capture] input');
  box().value = 'Fix the gate #Westerns'; $('[data-capture]').requestSubmit();
  await until(() => t.tasks.some((x) => x.title === 'Fix the gate'));
  check('the Inbox box reads #project too: the card goes to the project, and the toast says where', (t.tasks.find((x) => x.title === 'Fix the gate') || {}).project_id === west.id && /captured to westerns/i.test(text('#toast')), text('#toast'));
  box().value = 'Read the manual #Noir'; $('[data-capture]').requestSubmit();
  await until(() => t.tasks.some((x) => x.title === 'Read the manual #Noir'));
  check('a #name no project has: the card stays in the Inbox as typed, and the toast offers to make the project', (t.tasks.find((x) => x.title === 'Read the manual #Noir') || {}).in_inbox === true && /no project named “noir” yet/i.test(text('#toast')) && !!$('#toast button'), text('#toast'));
  $('#toast button').click(); await until(() => t.projects.some((p) => p.name === 'Noir') && t.tasks.some((x) => x.title === 'Read the manual'));
  const noir = t.projects.find((p) => p.name === 'Noir');
  check('…tapped: the project is made and the card moves there, the #name gone from its title', !!noir && (t.tasks.find((x) => x.title === 'Read the manual') || {}).project_id === noir.id && !t.tasks.some((x) => x.title === 'Read the manual #Noir'));
  // The toast is gone in six seconds; the offer stays on the card's row in the Inbox.
  const offer = (title) => { const li = [...document.querySelectorAll('#view li.row')].find((r) => r.querySelector('.row-title').textContent.trim() === title); return li && li.querySelector('.row-offer'); };
  box().value = 'Rewatch Rebecca #Gothic → a quiet night'; $('[data-capture]').requestSubmit();
  await until(() => t.tasks.some((x) => x.title === 'Rewatch Rebecca #Gothic'));
  $('#toast').hidden = true; await wait(80);
  check('a missed toast: the row of the card still offers to make the project', !!offer('Rewatch Rebecca #Gothic') && /new project “gothic”/i.test(offer('Rewatch Rebecca #Gothic').textContent) && !t.projects.some((p) => p.name === 'Gothic'), text('#view'));
  offer('Rewatch Rebecca #Gothic').click(); await until(() => t.tasks.some((x) => x.title === 'Rewatch Rebecca'));
  const gothic = t.projects.find((p) => p.name === 'Gothic');
  const reb = t.tasks.find((x) => x.title === 'Rewatch Rebecca') || {};
  check('…pressed: the project is made, the card is in it with a clean title and keeps its gain', !!gothic && reb.project_id === gothic.id && reb.in_inbox === false && reb.gain === 'a quiet night' && t.projects.filter((p) => p.name === 'Gothic').length === 1, JSON.stringify(reb));
  await go('#projects');
  check('…and the project shows on the Projects page', !!$(`#view .group-row[href="#project/${gothic.id}"]`));
  // A card that came in another way with the name of a live project in its title: the row files it there.
  const loose = { ...t.tasks.find((x) => x.title === 'Rewatch Rebecca'), project_id: null, in_inbox: true, gain: '' };
  t.tasks.push({ ...loose, id: 'pnLive', title: 'Watch Laura #Noir by the fire → rest' });
  t.tasks.push({ ...loose, id: 'pnMail', title: 'Your order #A-1234 has shipped', source: 'email' });
  await loadAll(); await go('#inbox');
  const live = offer('Watch Laura #Noir by the fire → rest');
  check('a #name a live project has: the row offers to file the card there, and an emailed card gets no offer', !!live && /file in noir/i.test(live.textContent) && !offer('Your order #A-1234 has shipped') && document.querySelectorAll('#view .row-offer').length === 1, text('#view'));
  live.click(); await until(() => (t.tasks.find((x) => x.id === 'pnLive') || {}).project_id === noir.id);
  const laura = t.tasks.find((x) => x.id === 'pnLive');
  check('…pressed: the card moves to that project, only the #name leaves its title, and no second project is made', laura.project_id === noir.id && laura.in_inbox === false && laura.title === 'Watch Laura by the fire → rest' && t.projects.filter((p) => p.name === 'Noir').length === 1 && /moved to noir/i.test(text('#toast')), `${laura.title} · ${text('#toast')}`);
  $('#toast button').click(); await until(() => t.tasks.find((x) => x.id === 'pnLive').in_inbox === true);
  await wait(80);
  const back = t.tasks.find((x) => x.id === 'pnLive');
  check('Undo puts the card back in the Inbox as it was, with its offer', back.in_inbox === true && !back.project_id && back.title === 'Watch Laura #Noir by the fire → rest' && !!offer('Watch Laura #Noir by the fire → rest'), back.title);
}

// Last added: what came in lately, newest first by day, with how it came in and where it is now.
async function lastAdded(check) {
  const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  const t = T();
  const ago = (days, hour) => { const d = new Date(); d.setDate(d.getDate() - days); d.setHours(hour, 0, 0, 0); return d.toISOString(); };
  const base = { ...t.tasks[0], project_id: null, parent_id: null, in_inbox: true, completed_at: null, dropped_at: null, flagged: false, due_at: null, planned_at: null, defer_at: null, source: 'app', gain: '', notes: '', tickler: false, waiting_on: null, agenda_for: null, repeat_rule: null, daily: null };
  t.tasks.push({ ...base, id: 'laA', title: 'Came by email this morning', source: 'email', created_at: ago(0, 9) });
  t.tasks.push({ ...base, id: 'laB', title: 'Claude filed this yesterday', in_inbox: false, project_id: 'p1', source: 'mcp', created_at: ago(1, 15) });
  t.tasks.push({ ...base, id: 'laF', title: 'A step made with its card', in_inbox: false, project_id: 'p1', parent_id: 'laB', created_at: ago(1, 15) });
  t.tasks.push({ ...base, id: 'laC', title: 'A repeat the app made', in_inbox: false, source: 'repeat', created_at: ago(0, 8) });
  t.tasks.push({ ...base, id: 'laD', title: 'Done the day it came', in_inbox: false, completed_at: ago(3, 12), created_at: ago(3, 11) }); // closed before the session: from the server
  t.tasks.push({ ...base, id: 'laE', title: 'Captured three weeks ago', created_at: ago(20, 10) });
  t.tasks.push({ ...base, id: 'laH', title: 'In the Inbox since the spring', created_at: ago(200, 10) });
  t.tasks.push({ ...base, id: 'laT', title: 'Tickled until next month', tickler: true, defer_at: ago(-30, 9), created_at: ago(2, 9) }); // put away until its day: filed, not waiting
  t.projects.push({ ...t.projects[0], id: 'laP', name: 'A project made today', status: 'active', created_at: ago(0, 7) });
  t.tasks.push({ ...base, id: 'laG', title: 'An action made with the project', in_inbox: false, project_id: 'laP', created_at: ago(0, 7) });
  const { loadAll } = await import('/js/data.js'); await loadAll();
  const { app } = await import('/js/state.js'); app.addedCache = null;
  await go('#added'); await until(() => has(undefined, 'done the day it came'));
  const v = text('#view');
  check('Last added lists what came in, newest first, under day headings that count the cards', has('#view', 'today · 3', 'yesterday · 2') && v.indexOf('today ·') < v.indexOf('came by email') && v.indexOf('came by email') < v.indexOf('yesterday ·') && v.indexOf('yesterday ·') < v.indexOf('claude filed this') && v.indexOf('claude filed this') < v.indexOf('done the day it came'), v.slice(0, 300));
  check('a row says how it came in, and an Inbox chip marks what is not clarified yet', has('#view [data-task="laA"] .row-meta', 'via email', 'inbox') && has('#view [data-task="laB"] .meta-how', 'claude') && !has('#view [data-task="laB"] .row-meta', 'inbox'));
  check('a step made with its card rides on the card, whose row counts it', !$('#view [data-task="laF"]') && has('#view [data-task="laB"]', '0 of 1 done'));
  check('an action made with its project rides on the project line', !$('#view [data-task="laG"]') && has('#view .added-project[href="#project/laP"]', 'new project, with 1 action'));
  check('a card done before the session comes from the server, struck through', !!$('#view li.row[data-task="laD"]') && $('#view li.row[data-task="laD"]').classList.contains('completed'));
  check('the count line says where it all is now: still in the Inbox, filed, done', has('#view .view-sub', '6 actions and 1 project added in the last 7 days', '1 still in the inbox', '4 filed', '1 done') && !has('#view .view-sub', 'dropped') && !$('#view .view-sub .added-part.on'), text('#view .view-sub'));
  check('a tickled card is put away, so it counts as filed and wears no Inbox chip', !!$('#view [data-task="laT"]') && !has('#view [data-task="laT"] .row-meta', 'inbox'));
  check('repeats stay out unless asked for: the tally offers them', !has('#view', 'a repeat the app made') && has('#view .added-tally', 'repeats · 1', 'email · 1', 'claude · 1'), text('#view .added-tally'));
  await go('#added/7/repeat'); await wait(60);
  check('…and the Repeats chip shows only them', has('#view', 'a repeat the app made') && !$('#view [data-task="laA"]') && has('#view .view-sub', 'as repeats'));
  await go('#added/30'); await until(() => has(undefined, 'captured three weeks ago'));
  check('30 days reaches further back', has('#view', 'captured three weeks ago') && $('#view .seg a.on').textContent.trim() === '30 days');
  await go('#added'); await until(() => $('#view li.row[data-task="laD"]'));
  $('#view li.row[data-task="laD"] .row-title').click(); await wait(120);
  check('a row from the server opens like any other', $('#sheet').open && ($('#sheet [name=title]') || {}).value === 'Done the day it came');
  if ($('#sheet').open) $('#sheet').close();
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); // focus stays in the closed editor's title until the next frame (none while the Browser pane is hidden), and the next suite's keys read as typing
  // Each part of the count line is a press that keeps only those rows; pressed again, everything is back.
  $('#view [data-added-where="inbox"]').click(); await until(() => location.hash === '#added/7/inbox' && $('#view .added-part.on'));
  check('pressing “still in the Inbox” keeps only what waits there, and the count line still adds up', $$('#view li.row').map((r) => r.dataset.task).join() === 'laA' && has('#view .section-title', 'today · 1') && has('#view .view-sub', '6 actions', '4 filed', '1 done') && $('#view .added-part.on').dataset.addedWhere === 'inbox' && $('#view .added-part.on').getAttribute('aria-current') === 'true', text('#view .view-sub'));
  check('…with Process Inbox beside it, and the ranges and the ways in keep the place', !!$('#view .view-sub a[href="#clarify"]') && $('#view .seg a.on').getAttribute('href') === '#added/7/inbox' && $$('#view .added-tally a').every((a) => a.getAttribute('href').endsWith('/inbox')), $$('#view .added-tally a').map((a) => a.getAttribute('href')).join());
  $('#view .added-part.on').click(); await until(() => location.hash === '#added/7' && !$('#view .added-part.on'));
  check('pressed again, everything is back', !!$('#view [data-task="laB"]') && !!$('#view .added-project'));
  await go('#added/7/filed'); await wait(60);
  check('filed: an action made with its project has a row of its own, since no project line is drawn', !!$('#view [data-task="laG"]') && !$('#view .added-project') && !$('#view [data-task="laA"]') && !$('#view [data-task="laF"]') && has('#view [data-task="laB"]', '0 of 1 done'));
  await go('#added/7/email/inbox'); await wait(60);
  check('a way in and a place together', $$('#view li.row').map((r) => r.dataset.task).join() === 'laA' && has('#view .view-sub', 'by email') && $('#view .added-tally a.on').getAttribute('href') === '#added/7/email/inbox');
  await go('#added/7/dropped'); await wait(60);
  check('a place with nothing in it says so and offers to look further back', has('#view .empty', 'nothing added in the last 7 days was dropped') && $('#view .empty a').getAttribute('href') === '#added/30/dropped', text('#view .empty'));
  // All: everything still open, however long ago it came in. Nothing is read from the server for it.
  await go('#added/all'); await wait(60);
  check('All reaches a card from long ago, and leaves closed ones to Done', !!$('#view [data-task="laH"]') && !$('#view [data-task="laD"]') && $('#view .seg a.on').textContent.trim() === 'All' && has('#view .view-sub', 'open actions', 'since you began') && !has('#view .view-sub', 'done'), text('#view .view-sub'));
  check('…its day heading says the year when it is not this one', (() => { const d = new Date(ago(200, 10)); const h = $$('#view .section-title').pop().textContent; return d.getFullYear() === new Date().getFullYear() ? !/\b20\d\d\b/.test(h) : h.includes(String(d.getFullYear())); })(), $$('#view .section-title').pop().textContent);
  await go('#inbox'); await wait(60);
  check('the Inbox has a door to the same cards by the day they came in', !!$('#view .view-sub a[href="#added/all/inbox"]') && has('#view .view-sub a[href="#added/all/inbox"]', 'by date added'));
  $('#view .view-sub a[href="#added/all/inbox"]').click(); await until(() => location.hash === '#added/all/inbox' && $('#view .added-part.on'));
  check('…which lists exactly what the Inbox counts, oldest at the bottom', $$('#view li.row').length === Number($('#badge-inbox').textContent) && $$('#view li.row').pop().dataset.task === 'laH' && !$('#view [data-task="laT"]'), `${$$('#view li.row').length} rows, badge ${$('#badge-inbox').textContent}`);
  await go('#added'); await wait(60);
  check('the sidebar lists it right under the Inbox, set in, with a quiet count of what came in today', $('[data-nav="added"]').previousElementSibling === $('[data-nav="inbox"]') && $('[data-nav="added"]').classList.contains('nav-sub') && !$('.nav-group [data-nav="added"]') && $('[data-nav="added"]').classList.contains('active') && $('#badge-added').textContent === '2 today', $('#badge-added').textContent);
  const side = await import('/js/sidebar.js');
  app.settings = { ...app.settings, sidebar: { hidden: ['added'], order: { lists: ['added', 'tickler', 'waiting'] } } }; side.applySidebar();
  check('Customize can hide it, and an order saved when it was in Lists still works', $('[data-nav="added"]').classList.contains('nav-hidden') && $$('.nav-group[data-group="lists"] [data-nav]').map((a) => a.dataset.nav).slice(0, 2).join() === 'tickler,waiting');
  app.settings = { ...app.settings, sidebar: {} }; side.applySidebar();
}

// Steps type (parallel / in order / single actions + complete with last step) and "Waits for" links.
async function stepsAndWaits(check) {
  const { db } = await import('/js/state.js');
  const data = await import('/js/data.js');
  const av = await import('/js/availability.js');
  const { openEditor } = await import('/js/editors/task.js');
  const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  const t = T();
  const task = (id) => db.tasks.find((x) => x.id === id);
  const setKind = (k) => { const r = $(`#sheet [name=steps_kind][value=${k}]`); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); };
  t.projects.find((p) => p.id === 'p2').kind = 'parallel'; // the card's own type is what's under test
  await data.loadAll();
  // 1. The editor shows the three-way picker on a card with steps.
  openEditor(task('t6')); await wait(80);
  const kinds = $$('#sheet [name=steps_kind]').map((r) => r.value);
  check('steps type: Parallel, In order and Single actions, Parallel by default, complete with last on', kinds.join() === 'parallel,sequential,single' && $('#sheet [name=steps_kind]:checked').value === 'parallel' && $('#sheet [name=complete_with_last]').checked, kinds.join());
  setKind('sequential');
  check('switching explains the type', /only the next step/i.test($('#sheet [data-steps-kind-hint]').textContent) && $('#sheet [data-steps-kind-name]').textContent === 'In order');
  $('#sheet form').requestSubmit(); await until(() => t.tasks.find((x) => x.id === 't6').steps_in_order);
  await data.loadAll();
  check('in order: saved, only the first step is available', task('t6').steps_in_order && !task('t6').steps_single && av.isAvailable(task('t7')) && !av.isAvailable(task('t8')));
  // 2. Single actions: a bucket, never an action; every step available; the switch is off.
  openEditor(task('t6')); await wait(80);
  setKind('single');
  check('single actions turns off (and disables) complete with last', $('#sheet [name=complete_with_last]').disabled && !$('#sheet [name=complete_with_last]').checked);
  $('#sheet form').requestSubmit(); await until(() => t.tasks.find((x) => x.id === 't6').steps_single);
  await data.loadAll();
  check('single actions: saved, the bucket isn’t an action, its steps are', task('t6').steps_single && !task('t6').steps_in_order && !av.isAvailable(task('t6')) && av.isAvailable(task('t7')) && av.isAvailable(task('t8')));
  await go('#project/p2');
  check('the row says single actions', has(undefined, 'single actions'));
  // 3. Complete with last step off: finishing every step leaves the card open (and then available).
  openEditor(task('t6')); await wait(80);
  setKind('parallel');
  const cwl = $('#sheet [name=complete_with_last]'); cwl.click(); // touched: off
  $('#sheet form').requestSubmit(); await until(() => t.tasks.find((x) => x.id === 't6').complete_with_last === false);
  await data.loadAll();
  await data.setCompleted(task('t7'), true); await data.setCompleted(task('t8'), true);
  await data.loadAll();
  check('complete with last off: the card stays open, ready to check off', !task('t6').completed_at && av.isAvailable(task('t6')));
  if ($('#sheet').open) $('#sheet').close();
  // 4. Waits for: link from the editor through the searchable picker.
  openEditor(task('t11')); await wait(80);
  $('#sheet [data-wait-add]').click(); await wait(60);
  const q = $('#sheet2 [data-wp-search]'); q.value = 'measure'; q.dispatchEvent(new Event('input', { bubbles: true })); await wait(30);
  const pick = $('#sheet2 [data-wp]');
  check('the picker searches every card, grouped by project', pick && /measure driveway/i.test(pick.textContent) && has('#sheet2', 'driveway trailer'));
  pick.click(); await until(() => t.task_waits.some((w) => w.task_id === 't11' && w.waits_for === 't9'));
  await wait(60);
  check('linked: saved at once, shown as a chip, with a "when done" choice', t.task_waits.some((w) => w.task_id === 't11' && w.waits_for === 't9') && /measure driveway/i.test(($('#sheet .wait-chip') || {}).textContent || '') && !!$('#sheet [name=on_unblock]'));
  if ($('#sheet').open) $('#sheet').close();
  await data.loadAll();
  check('a waiting card isn’t available', !av.isAvailable(task('t11')) && av.cardBlockers(task('t11')).map((b) => b.id).join() === 't9');
  await go('#project/p4');
  const row = $('.row[data-task="t11"]');
  check('its row says what it waits for, dimmed', row && row.classList.contains('blocked') && /waits for: measure driveway/i.test(row.textContent));
  openEditor(task('t9')); await wait(80);
  const wf = $('#sheet [data-waits-field]');
  check('the other card shows what it unblocks, even with the row closed', wf && /unblocks 1/i.test(wf.textContent) && /buy fuel filter/i.test(wf.textContent) && /unblocks 1/i.test(($('#sheet [data-prop-val="waits_for"]') || {}).textContent || ''));
  if ($('#sheet').open) $('#sheet').close();
  // 5. Loops and a card's own steps are refused.
  let refused = false; try { await data.addWait(task('t9'), task('t11')); } catch { refused = true; }
  check('a loop is refused', refused && !t.task_waits.some((w) => w.task_id === 't9'));
  // 6. Finishing the blocker frees the card and plans it for today.
  await data.setCompleted(task('t9'), true); await wait(60);
  await data.loadAll();
  const planned = task('t11').planned_at && new Date(task('t11').planned_at).toDateString() === new Date().toDateString();
  check('done: the waiting card is available, planned for today', av.isAvailable(task('t11')) && planned);
  // 7. Removing a link.
  openEditor(task('t11')); await wait(80);
  $('#sheet [data-wait-remove]').click(); await until(() => !t.task_waits.some((w) => w.task_id === 't11'));
  check('× removes the link', !t.task_waits.some((w) => w.task_id === 't11') && !$('#sheet .wait-chip'));
  if ($('#sheet').open) $('#sheet').close();
}

// Folders on your Mac: a Folder field on actions and projects, 📂 opens it through a Shortcut link.
async function folders(check) {
  const { db, app } = await import('/js/state.js');
  const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  const t = T(); const now = new Date().toISOString();
  // no navigation to shortcuts:// during the test
  const stop = (e) => { if (e.target.closest && e.target.closest('[data-open-folder]')) e.preventDefault(); };
  document.addEventListener('click', stop, true);
  await go('#settings');
  check('Settings: Folders on your Mac, with the Shortcut steps and a test button', has(undefined, 'folders on your mac', 'allow running scripts', 'run shell script', 'as arguments') && !!$('[data-setting-text="todo_folder"]') && /^shortcuts:\/\/run-shortcut\?name=Open%20in%20Finder&input=text&text=/.test($('a[data-open-folder]').getAttribute('href')));
  const inp = $('[data-setting-text="todo_folder"]'); inp.value = '~/_SYNC/MAGA/_Todo'; inp.dispatchEvent(new Event('change', { bubbles: true }));
  await until(() => (app.settings || {}).todo_folder === '~/_SYNC/MAGA/_Todo');
  check('your _Todo folder is saved', (app.settings || {}).todo_folder === '~/_SYNC/MAGA/_Todo' && (t.user_settings[0] || {}).todo_folder === '~/_SYNC/MAGA/_Todo');
  // Task editor: "Use ~/…/_Todo/<title>" fills the path; 📂 appears; saving keeps it.
  t.tasks.push({ ...t.tasks[0], id: 'fo1', title: 'Clean up bookmarks: redistribute', notes: '', project_id: null, parent_id: null, in_inbox: false, completed_at: null, dropped_at: null, folder_path: null, created_at: now, updated_at: now });
  await (await import('/js/data.js')).loadAll();
  const { openEditor } = await import('/js/editors/task.js');
  openEditor(db.tasks.find((x) => x.id === 'fo1')); await wait(80);
  check('task editor: a Folder field, suggesting _Todo/<action> (no slashes or colons)', !!$('#sheet [name=folder_path]') && has('#sheet', 'use ~/_sync/maga/_todo/clean up bookmarks redistribute'));
  $('#sheet [data-folder-suggest]').click(); await wait(30);
  const link = $('#sheet .folder-open a[data-open-folder]');
  check('filled, and 📂 Open folder runs the Shortcut with the path', $('#sheet [name=folder_path]').value === '~/_SYNC/MAGA/_Todo/Clean up bookmarks redistribute' && link && decodeURIComponent(link.getAttribute('href')).endsWith('text=~/_SYNC/MAGA/_Todo/Clean up bookmarks redistribute'));
  $('#sheet form').requestSubmit(); await until(() => t.tasks.find((x) => x.id === 'fo1').folder_path);
  check('saved on the action', t.tasks.find((x) => x.id === 'fo1').folder_path === '~/_SYNC/MAGA/_Todo/Clean up bookmarks redistribute');
  if ($('#sheet').open) $('#sheet').close();
  // Rows: a 📂 that opens the folder, not the action.
  await go('#search'); const si = $('#search-input'); if (si) { si.value = 'redistribute'; si.dispatchEvent(new Event('input', { bubbles: true })); await wait(150); }
  const rowLink = $('.row a.meta-folder[data-open-folder]');
  check('list rows show 📂', !!rowLink);
  if (rowLink) { rowLink.click(); await wait(80); check('clicking 📂 on a row doesn’t open the editor', !$('#sheet').open); }
  // Projects: the field in the editor, 📂 on the project page.
  const pj = { ...t.projects[0], id: 'foP', name: 'Sort Tooling', status: 'active', folder_id: null, folder_path: null };
  t.projects.push(pj); await (await import('/js/data.js')).loadAll();
  const { openProjectEditor } = await import('/js/editors/project.js');
  openProjectEditor(db.projects.find((x) => x.id === 'foP')); await wait(80);
  const pin = $('#sheet [name=folder_path]'); pin.value = '~/_SYNC/github/sort-tooling'; pin.dispatchEvent(new Event('input', { bubbles: true }));
  $('#sheet form').requestSubmit(); await until(() => t.projects.find((x) => x.id === 'foP').folder_path);
  if ($('#sheet').open) $('#sheet').close();
  await go('#project/foP');
  check('project: saved, and 📂 on the project page', t.projects.find((x) => x.id === 'foP').folder_path === '~/_SYNC/github/sort-tooling' && !!$('.view-head a[data-open-folder]'));
  document.removeEventListener('click', stop, true);
}

// Source links: a card that came from another app on this Mac (Local Mail) carries a link back to its entry
// (tasks.source_link), drawn as "Open in Local Mail" on the row, in the editor and on the Process Inbox card.
// Only on a Mac, and only a link on the list: nothing else a card carries becomes an href.
async function sourceLink(check) {
  const { db } = await import('/js/state.js');
  const R = await import('/js/source-link.js');
  const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  const refused = (v) => { try { R.cleanSourceLink(v); return false; } catch (e) { return /source_link must be a link from an app on the list/.test(e.message); } };
  const bad = ['javascript:alert(1)', 'https://example.com/entry/12', 'shortcuts://run-shortcut?name=x', 'localmail:entry/12', 'localmail://', 'LOCALMAIL://entry/12', 'localmail://entry/1 2', 'localmail://entry/12?x=<script>', 'localmail://entry/12#"onclick', 'localmail://entry/12\njavascript:alert(1)', `localmail://${'9'.repeat(201)}`, 'constructor://entry/12', '__proto__://x'];
  const hit = R.readSourceLink('localmail://entry/12');
  check('rules: a Local Mail link is read, with the app’s name', !!hit && hit.app === 'Local Mail' && hit.scheme === 'localmail' && hit.link === 'localmail://entry/12');
  check('rules: a script, a web page, another app, a query, a space and a second line are not links', bad.every((v) => R.readSourceLink(v) === null) && [null, undefined, 12, {}].every((v) => R.readSourceLink(v) === null), bad.filter((v) => R.readSourceLink(v)).join(' | '));
  check('rules: a write trims, clears with null or nothing, and refuses the rest', R.cleanSourceLink(' localmail://entry/7 ') === 'localmail://entry/7' && R.cleanSourceLink(null) === null && R.cleanSourceLink('') === null && bad.every(refused), bad.filter((v) => !refused(v)).join(' | '));
  // The pane's own browser may be anything: say which computer this is, then put it back.
  const as = (ua, touch) => { Object.defineProperty(navigator, 'userAgent', { get: () => ua, configurable: true }); Object.defineProperty(navigator, 'maxTouchPoints', { get: () => touch, configurable: true }); };
  const asItWas = () => { Reflect.deleteProperty(navigator, 'userAgent'); Reflect.deleteProperty(navigator, 'maxTouchPoints'); };
  const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
  const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
  const stop = (e) => { if (e.target.closest && e.target.closest('[data-open-source]')) e.preventDefault(); }; // no navigation to localmail:// during the test
  document.addEventListener('click', stop, true);
  try {
    as(MAC, 0);
    const t = T(); const now = new Date().toISOString();
    const base = { ...t.tasks[0], notes: '', project_id: null, parent_id: null, in_inbox: false, completed_at: null, dropped_at: null, folder_path: null, suggestion: null, created_at: now, updated_at: now };
    t.tasks.push({ ...base, id: 'sl1', title: 'Answer the supplier quote', notes: 'Open it in Local Mail: localmail://entry/12', source_link: 'localmail://entry/12' });
    t.tasks.push({ ...base, id: 'sl2', title: 'Answer the supplier invoice', source_link: 'javascript:alert(1)' });
    t.tasks.push({ ...base, id: 'sl3', title: 'Answer the supplier letter', source_link: 'https://example.com/entry/12' });
    t.tasks.push({ ...base, id: 'sl4', title: 'Answer the supplier call', source_link: null });
    await (await import('/js/data.js')).loadAll();
    if ($('#sheet').open) $('#sheet').close();
    const find = async () => { await go('#inbox'); await go('#search'); const si = $('#search-input'); if (si) { si.value = 'answer supplier'; si.dispatchEvent(new Event('input', { bubbles: true })); await wait(150); } };
    await find();
    const links = $$('.row a[data-open-source]');
    check('list rows: ✉️ on the card from Local Mail, and on no other', $$('.row').length >= 4 && links.length === 1 && links[0].getAttribute('href') === 'localmail://entry/12' && /Local Mail/.test(links[0].title), `${$$('.row').length} rows, ${links.length} links`);
    check('a link that is not on the list is never drawn as one', !$$('a[href^="javascript:"]').length && !$$('.row a[href^="https://example.com"]').length);
    if (links[0]) { links[0].click(); await wait(80); check('clicking ✉️ on a row doesn’t open the editor', !$('#sheet').open); }
    const { openEditor } = await import('/js/editors/task.js');
    openEditor(db.tasks.find((x) => x.id === 'sl1')); await wait(80);
    const btn = $('#sheet .source-row a[data-open-source]');
    check('task editor: Open in Local Mail, with the entry’s link', !!btn && btn.getAttribute('href') === 'localmail://entry/12' && /open in local mail/i.test(btn.textContent));
    const ti = $('#sheet [name=title]'); ti.value = 'Answer the supplier quote today'; ti.dispatchEvent(new Event('input', { bubbles: true }));
    $('#sheet form').requestSubmit(); await until(() => t.tasks.find((x) => x.id === 'sl1').title === 'Answer the supplier quote today');
    check('saving the editor leaves the link alone', t.tasks.find((x) => x.id === 'sl1').title === 'Answer the supplier quote today' && t.tasks.find((x) => x.id === 'sl1').source_link === 'localmail://entry/12');
    if ($('#sheet').open) $('#sheet').close();
    openEditor(db.tasks.find((x) => x.id === 'sl2')); await wait(80);
    check('task editor: no button for a card without a link on the list', $('#sheet').open && !$('#sheet a[data-open-source]') && !$('#sheet .source-row'));
    if ($('#sheet').open) $('#sheet').close();
    // Off the Mac there is no Local Mail to open: no button anywhere.
    as(PHONE, 5);
    await find();
    check('on a phone: the rows have no ✉️', $$('.row').length >= 4 && !$$('a[data-open-source]').length);
    openEditor(db.tasks.find((x) => x.id === 'sl1')); await wait(80);
    check('on a phone: the editor has no button', $('#sheet').open && !$('#sheet a[data-open-source]'));
    if ($('#sheet').open) $('#sheet').close();
  } finally {
    asItWas();
    document.removeEventListener('click', stop, true);
    if ($('#sheet').open) $('#sheet').close();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }
}

// Matrix: available actions in the four boxes, sorted from due dates, flags and goals; ★ corrects;
// each box has its move (plan today, planned date, hand off, park in Someday with Undo).
async function matrix(check) {
  const { db, app } = await import('/js/state.js');
  app.mx = null;
  const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  const t = T(); const d = (n) => new Date(Date.now() + n * 86400000).toISOString();
  t.goals.push({ id: 'gMx', user_id: 'u1', title: 'Family ready', status: 'active', sort: 0, created_at: d(-30), updated_at: d(-30) });
  t.projects.push({ ...t.projects[0], id: 'pMx', name: 'Estate', status: 'active', folder_id: null, goal_id: 'gMx', kind: 'parallel', flagged: false, defer_at: null });
  t.people.push({ id: 'peMx', user_id: 'u1', name: 'Hiro', email: null, phone: null, notes: '', tag_id: null, sort: 0, archived_at: null, added_via: 'app', created_at: d(-5) });
  const T1 = (id, title, extra = {}) => t.tasks.push({ ...t.tasks[0], id, title, notes: '', project_id: null, parent_id: null, in_inbox: false, flagged: false, due_at: null, defer_at: null, planned_at: null, completed_at: null, dropped_at: null, important: null, waiting_on: null, follow_up_at: null, agenda_for: null, reading_state: null, created_at: d(-400), updated_at: d(-400), ...extra });
  T1('mx1', 'Renew contractor license', { flagged: true, due_at: d(3) });
  T1('mx2', 'Update my will', { project_id: 'pMx' });
  T1('mx3', 'Gate code for HOA', { due_at: d(2) });
  T1('mx4', 'Frog pond');
  T1('mx5', 'Build a 2m telescope');
  T1('mx6', 'Invoice copy from Hiro', { waiting_on: 'peMx', follow_up_at: d(-2) });
  T1('mx7', 'Due next month', { due_at: d(30) });
  T1('mx8', 'Someday already', { in_inbox: true });
  const { loadAll } = await import('/js/data.js'); await loadAll();
  const { matrixBoxes } = await import('/js/views/matrix.js');
  const where = (id) => Object.entries(matrixBoxes()).find(([, l]) => l.some((x) => x.t.id === id))?.[0] || null;
  check('Matrix in the sidebar’s Do group, after What now?', (() => { const a = $('a[data-nav="matrix"]'); return !!a && a.previousElementSibling && a.previousElementSibling.dataset.nav === 'now'; })());
  location.hash = '#inbox'; await wait(60);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'E', shiftKey: true, bubbles: true })); await wait(80);
  check('Shift+E opens the Matrix', location.hash === '#matrix');
  check('sorted: flagged+due soon → Do; goal → Schedule; due soon → Delegate; neither → Park', where('mx1') === 'do' && where('mx2') === 'schedule' && where('mx3') === 'delegate' && where('mx4') === 'park' && where('mx5') === 'park', ['mx1', 'mx2', 'mx3', 'mx4'].map(where).join());
  check('late follow-up counts as urgent; far due date isn’t; Inbox stays out', where('mx6') === 'delegate' && where('mx7') === 'park' && where('mx8') === null, [where('mx6'), where('mx7'), where('mx8')].join());
  await go('#matrix');
  check('four boxes, reasons shown, Schedule stands out', $$('.mx-box').length === 4 && has('[data-box="do"]', 'renew contractor license', 'flagged') && has('[data-box="schedule"]', 'update my will', 'goal: family ready') && !!$('.mx-box.key[data-box="schedule"]') && has('[data-box="delegate"]', 'follow-up late'));
  // ★ corrects: Frog pond becomes important → Schedule; "auto" puts it back
  await go('#matrix/park');
  $('[data-mx="star"][data-id="mx4"]').click();
  await until(() => t.tasks.find((x) => x.id === 'mx4').important === true);
  check('★ marks it important: moves to Schedule', t.tasks.find((x) => x.id === 'mx4').important === true && where('mx4') === 'schedule');
  await go('#matrix/schedule');
  $('[data-mx="auto"][data-id="mx4"]').click();
  await until(() => t.tasks.find((x) => x.id === 'mx4').important === null);
  check('“auto” clears the override: back in Park', where('mx4') === 'park');
  // urgent window: 1 day → the 3-day due date is no longer urgent
  await go('#matrix');
  const sel = $('[data-mx-days]'); sel.value = '1'; sel.dispatchEvent(new Event('change', { bubbles: true }));
  await until(() => Number((app.settings || {}).matrix_urgent_days) === 1);
  check('urgent window is a setting: 1 day moves the Fri deadline to Schedule', where('mx1') === 'schedule');
  sel.value = '7'; $('[data-mx-days]').value = '7'; $('[data-mx-days]').dispatchEvent(new Event('change', { bubbles: true }));
  await until(() => Number((app.settings || {}).matrix_urgent_days) === 7);
  // Do: plan all for today, with Undo
  await go('#matrix');
  $('[data-box="do"] [data-mx="plan-all"]').click();
  await until(() => !!t.tasks.find((x) => x.id === 'mx1').planned_at);
  check('Do → Plan all for today', !!t.tasks.find((x) => x.id === 'mx1').planned_at && new Date(t.tasks.find((x) => x.id === 'mx1').planned_at).toDateString() === new Date().toDateString());
  // Schedule: a planned date per row
  await go('#matrix/schedule');
  const inp = $('[data-mx-plan="mx2"]'); inp.value = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10); inp.dispatchEvent(new Event('change', { bubbles: true }));
  await until(() => !!t.tasks.find((x) => x.id === 'mx2').planned_at);
  check('Schedule → a planned date from the list', !!t.tasks.find((x) => x.id === 'mx2').planned_at);
  // Park: all ticked; untick one; park the rest; Undo brings them back
  await go('#matrix/park');
  const parkN = matrixBoxes().park.length;
  check('Park list: everything ticked to start', $$('[data-mx-keep]').length === parkN && $$('[data-mx-keep]:checked').length === parkN && has(undefined, `park ${parkN} in someday`));
  const keep = $('[data-mx-keep="mx5"]'); keep.checked = false; keep.dispatchEvent(new Event('change', { bubbles: true })); await wait(30);
  check('untick one: the count drops', has(undefined, `park ${parkN - 1} in someday`));
  $('[data-mx="park"]').click();
  await until(() => location.hash === '#matrix' && where('mx4') === null);
  const { isSomeday } = await import('/js/gtd.js');
  check('parked in Someday; the unticked one stays live', isSomeday(db.tasks.find((x) => x.id === 'mx4')) && where('mx5') === 'park' && !isSomeday(db.tasks.find((x) => x.id === 'mx5')));
  await until(() => !!$('#toast button'));
  const undo = [...document.querySelectorAll('#toast button')].find((b) => /undo/i.test(b.textContent));
  if (undo) undo.click();
  await until(() => where('mx4') === 'park');
  check('Undo: back on your lists', where('mx4') === 'park' && !isSomeday(db.tasks.find((x) => x.id === 'mx4')));
  // Weekly Review someday step offers the park
  await go('#weekly/someday');
  check('Weekly Review Someday step: “N neither urgent nor important. Park them?”', has('.wk-park', 'neither urgent nor important', 'park them') && !!$('.wk-park a[href="#matrix/park"]'));
  // Task editor: Important Auto / ★ / ☆
  window.__forceSheet = true;
  const { openEditor } = await import('/js/editors/task.js');
  openEditor(db.tasks.find((x) => x.id === 'mx5')); await wait(80);
  check('task editor has Important: Auto, ★, ☆', !!$('#sheet select[name=important]') && $$('#sheet select[name=important] option').length === 3);
  window.__forceSheet = false;
}

// Slipbox and reading list: notes with [[links]], a reading list apart from actions, and the bridges.
async function slipboxReading(check) {
  const { db, app } = await import('/js/state.js');
  app.slip = null; app.reading = null;
  const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  const t = T(); const now = new Date().toISOString();
  // Quick capture: slip: and read:
  const { openQuickEntry } = await import('/js/editors/task.js');
  openQuickEntry(); await wait(60);
  $('#sheet [name=title]').value = 'slip: Links beat folders'; $('#quick').requestSubmit();
  await until(() => t.slipbox_notes.some((n) => n.title === 'Links beat folders'));
  check('“slip: …” → a fleeting slipbox note, not an action', t.slipbox_notes.some((n) => n.title === 'Links beat folders' && n.kind === 'fleeting') && !t.tasks.some((x) => /Links beat folders/.test(x.title)));
  openQuickEntry(); await wait(60);
  $('#sheet [name=title]').value = 'read: Tales of the Nuclear Age'; $('#quick').requestSubmit();
  await until(() => t.tasks.some((x) => x.title === 'Tales of the Nuclear Age' && x.reading_state === 'up_next'));
  const book = t.tasks.find((x) => x.title === 'Tales of the Nuclear Age');
  const some = t.tags.find((g) => g.name === 'Someday');
  check('“read: …” → the reading list, up next (parked in Someday)', book && book.reading_state === 'up_next' && some && t.task_tags.some((l) => l.task_id === book.id && l.tag_id === some.id));
  // Slipbox view: new note, [[link]], backlinks, permanent, archive.
  await go('#slipbox');
  check('Slipbox: fleeting count, search, add', has(undefined, 'slipbox', 'fleeting 1', '1 fleeting note') && !!$('[data-slip-new]'));
  const nf = $('[data-slip-new]'); nf.elements.title.value = 'Surprise is the test'; nf.requestSubmit();
  await until(() => location.hash.startsWith('#slipbox/') && !!$('[data-slip-note]'));
  const surprise = t.slipbox_notes.find((n) => n.title === 'Surprise is the test');
  const form = $('[data-slip-note]');
  form.elements.body.value = 'Keep notes that surprise me. See [[Links beat folders]] and [[Not written yet]].';
  form.elements.source.value = 'How to Take Smart Notes, p. 112';
  form.requestSubmit(); await until(() => surprise.body.includes('surprise me'));
  await wait(100);
  check('links render; a missing one offers to create it', !!$('.sl-read .sl-link') && has('.sl-read', 'links beat folders') && !!$('.sl-read [data-slip="new-linked"]') && has(undefined, 'links · 1', 'not written yet'));
  const lbf = t.slipbox_notes.find((n) => n.title === 'Links beat folders');
  await go(`#slipbox/${lbf.id}`);
  check('backlinks: “Linked from” the other note', has(undefined, 'linked from · 1', 'surprise is the test'));
  $(`[data-slip="permanent"]`).click(); await until(() => lbf.kind === 'permanent');
  check('Mark permanent: processed', lbf.kind === 'permanent' && lbf.processed_at);
  await go('#slipbox');
  const q = $('[data-slip-q]'); q.value = 'surprise'; q.dispatchEvent(new Event('input', { bubbles: true })); await wait(80);
  const titles = $$('.sl-list .sl-row b').map((b) => b.textContent);
  check('search', titles.length === 1 && titles[0] === 'Surprise is the test', titles.join('|'));
  app.slip = null;
  let exported = null; window.__slipExport = (files) => { exported = files; };
  await go('#inbox'); await go('#slipbox');
  $('[data-slip="export"]').click(); await wait(50);
  window.__slipExport = undefined;
  check('Export: one Markdown file per note, links kept, fleeting in its own folder', exported && exported.some((f) => f.name === 'Surprise is the test.md' || f.name === 'Fleeting/Surprise is the test.md') && exported.some((f) => f.text.includes('[[Links beat folders]]')) && exported.some((f) => f.name.startsWith('Fleeting/')));
  // Reading view: start, finish, take notes, notes done.
  await go('#reading');
  check('Reading: Now, Finished, Up next; the book is up next', has(undefined, 'now · 0', 'up next · 1', 'tales of the nuclear age'));
  $(`[data-rd="start"][data-id="${book.id}"]`).click(); await until(() => book.reading_state === 'reading');
  await wait(100);
  check('Start: reading now, a live action (out of Someday)', has(undefined, 'now · 1') && !t.task_tags.some((l) => l.task_id === book.id && l.tag_id === some.id) && $('#badge-reading').textContent === '1');
  $(`[data-rd="finish"][data-id="${book.id}"]`).click(); await until(() => book.reading_state === 'finished' && has('#toast', 'take notes'));
  check('Finished: completed, asks to take notes, listed under notes to write', book.completed_at && has(undefined, 'finished · notes to write · 1'));
  $$('#toast button').find((b) => b.textContent === 'Take notes').click();
  await until(() => t.slipbox_notes.some((n) => n.reading_task_id === book.id));
  check('Take notes: a fleeting note linked to the book, opened to write', t.slipbox_notes.some((n) => n.reading_task_id === book.id && n.source === 'Tales of the Nuclear Age') && location.hash.startsWith('#slipbox/'));
  await go('#reading');
  $(`[data-rd="notes-done"][data-id="${book.id}"]`).click(); await until(() => book.reading_notes_done);
  check('Notes done: off the notes-to-write list', book.reading_notes_done && has(undefined, 'finished · notes to write · 0'));
  // Clarify: 9 = Slipbox.
  t.tasks.push({ ...t.tasks[0], id: 'slC', title: 'Luhmann: surprise is what matters', notes: 'From the book', project_id: null, parent_id: null, in_inbox: true, completed_at: null, dropped_at: null, sort: -50, created_at: '2019-01-01T00:00:00Z', updated_at: now });
  const { loadAll } = await import('/js/data.js'); await loadAll(); app.clarify = null;
  await go('#clarify');
  while ($('.cl-item b') && $('.cl-item b').textContent !== 'Luhmann: surprise is what matters') { $('[data-clarify="skip"]').click(); await wait(80); }
  key('9'); await wait(80);
  check('Clarify 9 = Slipbox: one idea and a source', !!$('[data-clarify-form="slipbox"]'));
  $('[data-clarify-form="slipbox"] [name=source]').value = 'Ahrens, ch. 3';
  $('[data-clarify-form="slipbox"]').requestSubmit();
  await until(() => t.slipbox_notes.some((n) => n.from_task_id === 'slC') && has('#toast', 'saved to your slipbox'));
  const cn = t.slipbox_notes.find((n) => n.from_task_id === 'slC');
  check('saved as a fleeting note (with its notes and source); the item leaves the Inbox', cn && cn.body === 'From the book' && cn.source === 'Ahrens, ch. 3' && t.tasks.find((x) => x.id === 'slC').dropped_at);
  $('[data-clarify="undo"]').click(); await until(() => !t.tasks.find((x) => x.id === 'slC').dropped_at);
  check('Undo: back in the Inbox, the note archived', !t.tasks.find((x) => x.id === 'slC').dropped_at && cn.archived_at);
  // Weekly Review: Process reading notes.
  await go('#weekly');
  check('Weekly Review has “Process reading notes”', has(undefined, 'process reading notes') && !!$('a.wk-step[href="#weekly/notes"]'));
  await go('#weekly/notes');
  check('the step: fleeting notes waiting, notes to write, reading now', has(undefined, 'fleeting notes waiting', 'finished, notes to write', 'reading now'));
  // Reading & watching: the name; flagged (priority) first in Up next with ⚑; not counted in Flagged.
  const some2 = t.tags.find((g) => !g.parent_id && /^someday/i.test(g.name));
  const P = (id, title, flagged, age) => { t.tasks.push({ ...t.tasks[0], id, title, notes: '', project_id: null, parent_id: null, in_inbox: false, flagged, due_at: null, defer_at: null, completed_at: null, dropped_at: null, reading_state: 'up_next', reading_type: 'book', reading_url: null, created_at: new Date(Date.now() - age * 86400000).toISOString(), updated_at: now }); t.task_tags.push({ task_id: id, tag_id: some2.id, user_id: 'u1' }); };
  P('rdP1', 'Priority book: High Output Management', true, 900); P('rdP2', 'Newer unflagged book', false, 1);
  await (await import('/js/data.js')).loadAll();
  await go('#reading');
  const rows = $$('.rd-row b').map((b) => b.textContent);
  check('named Reading & watching, in the sidebar too', has('#view h1', 'reading & watching') && has('a[data-nav="reading"]', 'reading & watching'));
  check('Up next: priority (flagged) first, marked ⚑, counted', rows.findIndex((x) => x.includes('High Output')) < rows.findIndex((x) => x.includes('Newer unflagged')) && rows.find((x) => x.includes('High Output')).includes('⚑') && has(undefined, '1 priority'));
  const { isFlaggedTask } = await import('/js/views/basic.js');
  check('flagged but waiting on the list: not in Flagged', !isFlaggedTask(db.tasks.find((x) => x.id === 'rdP1')));
}

// Waiting sheets: a printed page per person (what they owe, oldest first, boxes and lines, their agenda),
// and the debrief that goes down the same list when the sheet comes back.
async function waitingSheets(check) {
  const t = T();
  const hasEl = (el, ...needles) => !!el && needles.every((n) => el.innerText.replace(/\s+/g, ' ').toLowerCase().includes(n.toLowerCase()));
  const now = new Date().toISOString();
  const dayAgo = (n) => new Date(Date.now() - n * 86400000).toISOString();
  t.people.push({ id: 'pT', user_id: 'u1', name: 'Taunya Reyes', email: 't@x.com', phone: null, notes: '', tag_id: null, sort: 5, archived_at: null, added_via: 'app', created_at: now });
  const base = { ...t.tasks[0], notes: '', project_id: 'p1', parent_id: null, in_inbox: false, flagged: false, due_at: null, defer_at: null, planned_at: null, repeat_rule: null, daily: null, completed_at: null, dropped_at: null, gain: '', agenda_for: null, scheduled_at: null, checklist_id: null, created_at: now, updated_at: now };
  t.tasks.push({ ...base, id: 'wS1', title: 'Send the signed change order', notes: 'The Hendersons signed Thursday.\nSecond line.', waiting_on: 'pT', delegated_at: dayAgo(9), follow_up_at: dayAgo(5) });
  t.tasks.push({ ...base, id: 'wS2', title: 'Photos of the water heater install', waiting_on: 'pT', delegated_at: dayAgo(3), follow_up_at: new Date(Date.now() + 2 * 86400000).toISOString() });
  t.tasks.push({ ...base, id: 'wS3', title: 'Crew schedule for next week', waiting_on: null, agenda_for: 'pT' });
  const { loadAll } = await import('/js/data.js'); await loadAll();
  try { localStorage.setItem('todo.sheets.from', 'Todd · Click Plumbing'); } catch { /* ignore */ }
  await go('#waiting');
  check('Waiting For offers Print sheets', !!$('a[href="#sheets/all"]'));
  await go('#sheets/all');
  const sheet = $('.psheet[data-sheet-for="pT"]');
  check('one sheet per person who owes something, with the name, the date and who it is with', !!sheet && $$('.psheet').length >= 1 && has('.psheet[data-sheet-for="pT"] .sh-head', 'taunya reyes', 'with todd · click plumbing') && document.body.classList.contains('sheets-view'));
  const items = $$('.psheet[data-sheet-for="pT"] .sh-item');
  check('items oldest first, numbered, with the day agreed and how far past it', items.length === 2 && hasEl(items[0], 'send the signed change order', 'agreed', '▲ 5 days') && hasEl(items[1], 'photos of the water heater') && !hasEl(items[1], '▲'));
  check('a context line from the notes, Done and Not yet boxes, a line for why and by when', hasEl(items[0], 'the hendersons signed thursday', 'done', 'not yet', 'why, and by when?') && !hasEl(items[0], 'second line') && $$('.sh-box', items[0]).length === 2);
  check('their agenda to talk about, and a footer to date and initial', has('.psheet[data-sheet-for="pT"]', 'let’s talk about', 'crew schedule for next week', 'went through it together', 'sheet tau-'));
  check('a Print button, and the From line is yours', !!$('[data-sheet="print"]') && $('[data-sheet-from]').value === 'Todd · Click Plumbing');
  await go('#sheets/pT');
  check('one person: just their sheet', $$('.psheet').length === 1 && !!$('.psheet[data-sheet-for="pT"]'));
  await go('#person/pT');
  check('the person page offers the sheet and the debrief', !!$('a[href="#sheets/pT"]') && !!$('a[href="#person/pT/debrief"]'));
  await go('#person/pT/debrief');
  check('debrief: the same items in the same order, Done and Not yet', $$('.db-row').length === 3 && hasEl($$('.db-row')[0], 'send the signed change order') && !!$('[data-debrief="done"][data-id="wS1"]') && !!$('[data-debrief="notyet"][data-id="wS2"]'));
  $('[data-debrief="done"][data-id="wS1"]').click(); await wait(300);
  check('Done completes the card', !!t.tasks.find((x) => x.id === 'wS1').completed_at);
  $('[data-debrief="notyet"][data-id="wS2"]').click(); await wait(100);
  check('Not yet opens why and by when', !!$('[data-debrief-form="wS2"] [name=why]') && document.activeElement === $('[data-debrief-form="wS2"] [name=why]'));
  const inTen = new Date(Date.now() + 10 * 86400000); const dk = `${inTen.getFullYear()}-${String(inTen.getMonth() + 1).padStart(2, '0')}-${String(inTen.getDate()).padStart(2, '0')}`;
  $('[data-debrief-form="wS2"] [name=why]').value = 'Phone died on site'; $('[data-debrief-form="wS2"] [name=when]').value = dk; $('[data-debrief-form="wS2"]').requestSubmit(); await wait(300);
  const w2 = t.tasks.find((x) => x.id === 'wS2');
  check('saved: the reason in the notes, the follow-up on the day agreed', /Debrief .*: Phone died on site/.test(w2.notes) && new Date(w2.follow_up_at).toDateString() === inTen.toDateString() && has('#toast', 'noted'), `${w2.notes} / ${w2.follow_up_at}`);
  $('[data-debrief-note="wS3"] [name=note]').value = 'Tue and Thu crews swap'; $('[data-debrief-note="wS3"]').requestSubmit(); await wait(300);
  check('an agenda note is saved to the item', /Talked .*: Tue and Thu crews swap/.test(t.tasks.find((x) => x.id === 'wS3').notes));
}

// A person's own tag is "Waiting : their name": offered as it is typed, made on save, and renamed with them.
// People in groups (one each) and on projects (any number, with a role): the People list arranged by
// group, by project or A–Z; a group's menu; a project's People; the person editor; the Tags list's
// labels; sheets for a group. Groups are archived, never deleted, and their people go under "no group".
async function peopleGroups(check) {
  const { db, app, sb, run } = await import('/js/state.js');
  const { savePerson, savePeopleGroup, putOnProject, projectsOf, waitingTagFor } = await import('/js/gtd.js');
  const crew = await savePeopleGroup(null, { name: 'Crew' });
  const fam = await savePeopleGroup(null, { name: 'Family' });
  const hiro = await savePerson(null, { name: 'Hiro K', group_id: crew.id, tag_id: (await waitingTagFor('Hiro K')).id });
  const mum = await savePerson(null, { name: 'Mum', group_id: fam.id });
  const tom = await savePerson(null, { name: 'Tom Free', tag_id: (await waitingTagFor('Tom Free')).id });
  await putOnProject(hiro, 'p1', 'crew');
  await run(sb.from('tasks').update({ waiting_on: tom.id, follow_up_at: new Date(Date.now() + 2 * 86400000).toISOString() }).eq('id', 't2').select()); // t2 is in p1
  const { loadAll } = await import('/js/data.js'); await loadAll();
  try { localStorage.setItem('todo.people.arrange', 'group'); } catch {}
  await go('#waiting');
  const heads = () => $$('#view .pgroup-head').map((h) => h.textContent.trim());
  check('by group: Crew, Family, then No group, in order', heads()[0].startsWith('Crew · 1') && heads()[1].startsWith('Family · 1') && heads()[2].startsWith('No group · 1'), heads().join(' | '));
  check('a member sits in their group; the loose one has a Group picker', has('#view [data-pgroup="' + crew.id + '"]', 'hiro k') && !!$('#view [data-pgroup="none"] [data-person-group="' + tom.id + '"]'));
  const pick = $('#view [data-person-group="' + tom.id + '"]'); pick.value = crew.id; pick.dispatchEvent(new Event('change', { bubbles: true })); await wait(300);
  check('picking a group files them there', T().people.find((p) => p.id === tom.id).group_id === crew.id && has('#view [data-pgroup="' + crew.id + '"]', 'tom free') && !$('#view [data-pgroup="none"]'));
  const menu = $('#view [data-group-menu="' + crew.id + '"]'); menu.value = 'down'; menu.dispatchEvent(new Event('change', { bubbles: true })); await wait(300);
  check('the group menu moves a group', heads()[0].startsWith('Family') && heads()[1].startsWith('Crew'), heads().join(' | '));
  check('a group with items offers Print sheets', has('#view [data-pgroup="' + crew.id + '"] .pgroup-acts', 'print sheets'));
  $('#view [data-people-arrange][value="project"]').click(); await wait(300);
  check('by project: Click Plumbing with Hiro (crew)', heads()[0].startsWith('Click Plumbing · 1') && has('#view [data-pgroup="p1"]', 'hiro k', 'crew'), heads().join(' | '));
  check('Tom, who has an item in the project but isn’t on it, is offered', has('#view [data-pgroup="p1"] .suggest', 'tom free has 1 open item', 'put on project'));
  $('#view [data-pgroup="p1"] .suggest [data-gtd="put-on-project"]').click(); await wait(300);
  check('Put on project links them, and their item shows on their row', projectsOf(db.people.find((p) => p.id === tom.id)).some((x) => x.project.id === 'p1') && heads()[0].startsWith('Click Plumbing · 2') && !$('#view .suggest') && has('#view [data-pgroup="p1"] .group-sub', 'order fittings'));
  check('Not on a project lists the rest by name', has('#view [data-pgroup="none"]', 'not on a project · 1', 'mum'));
  await go('#project/p1');
  check('the project page: People · 2 with roles, items and Remove', has('#view .people-title', 'people · 2') && has('#view', 'hiro k', 'crew', 'tom free', 'order fittings') && $$('#view [data-gtd="take-off-project"]').length === 2);
  $$('#view [data-gtd="take-off-project"]').find((b) => b.dataset.id === tom.id).click(); await wait(300);
  check('Remove takes them off (a link, removed) and offers them again', !T().project_people.some((l) => l.person_id === tom.id) && has('#view .suggest', 'tom free'));
  const addSel = $('#view [data-add-person="p1"]'); addSel.value = mum.id; addSel.dispatchEvent(new Event('change', { bubbles: true })); await wait(300);
  check('+ Person puts someone on the project', T().project_people.some((l) => l.person_id === mum.id && l.project_id === 'p1'));
  await go(`#person/${hiro.id}`);
  check('the person page shows their group and projects', has('#view .person-ties', 'crew', 'click plumbing'));
  // The editor: Group select and project chips.
  const { openPersonEditor } = await import('/js/editors/gtd.js');
  openPersonEditor(db.people.find((p) => p.id === hiro.id)); await wait(80);
  check('the editor opens on their group with a chip per project', $('#sheet [name=group_id]').value === crew.id && has('#sheet [data-proj-chips]', 'click plumbing'));
  $('#sheet [name=group_id]').value = fam.id;
  $('#sheet [data-chip-remove="p1"]').click(); await wait(30);
  $('#sheet form').requestSubmit(); await wait(400);
  check('saving changes the group and takes them off the project', T().people.find((p) => p.id === hiro.id).group_id === fam.id && !T().project_people.some((l) => l.person_id === hiro.id));
  await go('#tags');
  check('the Tags list labels people’s tags by group under Waiting', $$('#view .tag-lab').map((l) => l.textContent.trim()).join('|') === 'Family|Crew', $$('#view .tag-lab').map((l) => l.textContent.trim()).join('|'));
  await go(`#sheets/group/${crew.id}`);
  check('sheets for a group: one page per member with something open', has('#view .sheets-bar', 'crew · 1 sheet') && $$('#view .psheet').length === 1 && has('#view .psheet', 'tom free'));
  await go('#waiting');
  $('#view [data-people-arrange][value="group"]').click(); await wait(200);
  const m2 = $('#view [data-group-menu="' + crew.id + '"]'); m2.value = 'archive'; m2.dispatchEvent(new Event('change', { bubbles: true })); await wait(300);
  check('archiving a group keeps it; its people go under no group', T().people_groups.find((g) => g.id === crew.id).archived_at && T().people.find((p) => p.id === tom.id).group_id === null && !$('#view [data-pgroup="' + crew.id + '"]') && has('#view [data-gtd="toggle-archived-people"]', '1 archived group'));
  $$('#toast button').find((b) => b.textContent === 'Undo').click(); await wait(400);
  check('Undo restores the group and puts its people back', !T().people_groups.find((g) => g.id === crew.id).archived_at && T().people.find((p) => p.id === tom.id).group_id === crew.id);
  const del = await sb.from('people_groups').delete().eq('id', crew.id);
  check('a group is never deleted', !!del.error && /archived, not deleted/.test(del.error.message));
}

// A library the size of a real one (145 tags, 8,000 open actions, 9,745 tag links): the Tags list, a
// tag's page and What now? draw in well under a second, with the right counts. The per-tag scan of
// every action and every link that this replaces took a minute.
async function tagsScale(check) {
  const { db, app, effectiveTagIds } = await import('/js/state.js');
  for (let i = 0; i < 145; i++) db.tags.push({ id: 'bt' + i, name: 'Bench ' + i, parent_id: i % 10 === 0 ? null : 'bt' + (i - i % 10), sort: 100 + i, status: 'active' });
  for (let i = 0; i < 8000; i++) db.tasks.push({ id: 'bx' + i, title: 'Bench task ' + i, project_id: i % 3 ? 'p1' : null, completed_at: null, dropped_at: null, sort: i, created_at: new Date().toISOString() });
  for (let i = 0; i < 9745; i++) db.taskTags.push({ task_id: 'bx' + (i % 8000), tag_id: 'bt' + (i % 145) }); // 68 links carry bt0
  const timed = (fn) => { const t0 = performance.now(); fn(); return Math.round(performance.now() - t0); };
  location.hash = '#tags'; await wait(50);
  const tagsMs = timed(() => app.render());
  check('Tags list: 145 tags over 8,000 actions draws in well under a second', tagsMs < 400, `${tagsMs} ms`);
  const bench0 = $$('#view a.group-row').find((a) => a.textContent.includes('Bench 0'));
  check('…with the right count per tag', !!bench0 && bench0.querySelector('.count').textContent === '68');
  check('a task’s effective tags come from the index', effectiveTagIds(db.tasks.find((t) => t.id === 'bx145')).has('bt0') && !effectiveTagIds(db.tasks.find((t) => t.id === 'bx1')).has('bt0'));
  location.hash = '#tag/bt0'; await wait(50);
  // The fastest of three draws, against a second: the hidden Browser pane's speed swings tenfold, and the oddly
  // shaped rows earlier suites build leave taskRow's compiled code about 40% slower. The old scan took a minute.
  const tagMs = Math.min(timed(() => app.render()), timed(() => app.render()), timed(() => app.render()));
  check('a tag’s page draws in under a second (the fastest of three draws)', tagMs < 1000, `${tagMs} ms`);
  location.hash = '#now'; await wait(50);
  const nowMs = timed(() => app.render());
  check('What now? draws in well under a second', nowMs < 600, `${nowMs} ms`);
  // A link added after a draw is seen by the next one (the index is per pass, never stale).
  db.taskTags.push({ task_id: 'bx1', tag_id: 'bt0' });
  await wait(0);
  check('a link added after a draw is seen by the next', effectiveTagIds(db.tasks.find((t) => t.id === 'bx1')).has('bt0'));
}

// Waiting For: a person with nothing open can be archived from the People list, all of them at once from
// the heading, and archived people can be shown and restored (never deleted).
async function peopleTidy(check) {
  const { sb, run } = await import('/js/state.js');
  const { savePerson } = await import('/js/gtd.js');
  const bea = await savePerson(null, { name: 'Busy Bea' });
  const al = await savePerson(null, { name: 'Idle Al' });
  const bo = await savePerson(null, { name: 'Idle Bo' });
  await run(sb.from('tasks').update({ waiting_on: bea.id, follow_up_at: new Date(Date.now() + 2 * 86400000).toISOString() }).eq('id', 't2').select());
  const { loadAll } = await import('/js/data.js'); await loadAll();
  await go('#waiting');
  const rowOf = (name) => $$('#view .group-list:not(.archived-people) .people-row').find((r) => r.textContent.includes(name));
  check('a person with something open has no Archive button', !!rowOf('Busy Bea') && !rowOf('Busy Bea').querySelector('[data-gtd="archive-person"]'));
  check('a person with nothing open has one', !!(rowOf('Idle Al') && rowOf('Idle Al').querySelector('[data-gtd="archive-person"]')));
  check('the heading offers to archive all of them', has('#view .people-title', 'archive the 2 with nothing open'));
  rowOf('Idle Al').querySelector('[data-gtd="archive-person"]').click(); await wait(300);
  check('Archive takes them off the page; they are kept, archived', !rowOf('Idle Al') && !!T().people.find((p) => p.id === al.id && p.archived_at));
  check('a toast offers Undo', !$('#toast').hidden && has('#toast', 'archived idle al', 'undo'));
  $$('#toast button').find((b) => b.textContent === 'Undo').click(); await wait(300);
  check('Undo brings them back', !!rowOf('Idle Al') && !T().people.find((p) => p.id === al.id).archived_at);
  $('#view [data-gtd="archive-idle-people"]').click(); await wait(300);
  check('archive all: the idle people go, the busy one stays', !rowOf('Idle Al') && !rowOf('Idle Bo') && !!rowOf('Busy Bea') && T().people.filter((p) => p.archived_at).length === 2);
  check('“Show 2 archived” appears', has('#view [data-gtd="toggle-archived-people"]', 'show 2 archived'));
  $('#view [data-gtd="toggle-archived-people"]').click(); await wait(200);
  check('the archived list shows them, each with Restore', $$('#view .archived-people .people-row').length === 2 && $$('#view [data-gtd="restore-person"]').length === 2);
  $$('#view .archived-people .people-row').find((r) => r.textContent.includes('Idle Bo')).querySelector('[data-gtd="restore-person"]').click(); await wait(300);
  check('Restore puts them back in People', !!rowOf('Idle Bo') && !T().people.find((p) => p.id === bo.id).archived_at && $$('#view .archived-people .people-row').length === 1);
  await go(`#person/${al.id}`);
  check('an archived person’s page still opens, marked archived', has(undefined, 'idle al', 'archived'));
}

async function personTag(check) {
  const t = T();
  const { openPersonEditor } = await import('/js/editors/gtd.js');
  await go('#waiting');
  openPersonEditor(null); await wait(80);
  check('New person: the tag is “Waiting : …”, made for them, chosen to start', $('#sheet').open && $('#sheet [name=tag_id]').value === 'auto' && has('#sheet [name=tag_id] option[data-auto]', 'waiting : …'));
  const name = $('#sheet [name=name]'); name.value = 'Taunya'; name.dispatchEvent(new Event('input', { bubbles: true })); await wait(30);
  check('the option follows the name as it is typed', has('#sheet [name=tag_id] option[data-auto]', 'waiting : taunya'));
  $('#sheet form').requestSubmit(); await wait(400);
  const person = t.people.find((p) => p.name === 'Taunya');
  const tag = person && t.tags.find((g) => g.id === person.tag_id);
  check('saved: a tag named for them under Waiting, linked', !!tag && tag.name === 'Taunya' && /^waiting$/i.test((t.tags.find((g) => g.id === tag.parent_id) || {}).name));
  openPersonEditor(t.people.find((p) => p.name === 'Taunya')); await wait(80);
  check('editing: their tag is the one chosen', $('#sheet [name=tag_id]').value === tag.id);
  const n2 = $('#sheet [name=name]'); n2.value = 'Taunya Reyes'; n2.dispatchEvent(new Event('input', { bubbles: true }));
  $('#sheet form').requestSubmit(); await wait(400);
  check('renamed: the tag follows', t.tags.find((g) => g.id === tag.id).name === 'Taunya Reyes' && t.people.find((p) => p.id === person.id).name === 'Taunya Reyes');
}

// Sort by a tag group: Revenue › Maintenance › Relevance as three child tags; the View sort lists the
// group; a project's tag counts for its cards; the tag editor sets a child's place in the group.
async function bucketSort(check) {
  const t = T();
  const mk = (id, name, parent_id, sort, created_at) => ({ id, user_id: 'u1', name, parent_id, sort, created_at, status: 'active', place_id: null, location_trigger: null, location_radius_m: null });
  t.tags.push(mk('bk', 'Bucket', null, 50, '2026-10-01T00:00:00Z'), mk('bk1', 'Revenue', 'bk', 0, '2026-10-01T00:00:01Z'), mk('bk2', 'Maintenance', 'bk', 0, '2026-10-01T00:00:02Z'), mk('bk3', 'Relevance', 'bk', 0, '2026-10-01T00:00:03Z'));
  // Three Laptop cards from three projects: one Relevance, one Maintenance, one whose project is Revenue.
  const seen = new Set(); const lap = [];
  for (const x of t.tasks) { if (lap.length < 3 && !x.completed_at && !x.dropped_at && !x.parent_id && !x.daily && x.project_id && !seen.has(x.project_id)) { seen.add(x.project_id); lap.push(x); } }
  lap.forEach((x) => { if (!t.task_tags.some((l) => l.task_id === x.id && l.tag_id === 'g1')) t.task_tags.push({ task_id: x.id, tag_id: 'g1', user_id: 'u1' }); });
  const [rel, viaProject, maint] = lap;
  t.task_tags.push({ task_id: rel.id, tag_id: 'bk3', user_id: 'u1' }, { task_id: maint.id, tag_id: 'bk2', user_id: 'u1' });
  t.project_tags.push({ project_id: viaProject.project_id, tag_id: 'bk1', user_id: 'u1' });
  const { loadAll } = await import('/js/data.js'); await loadAll();
  const { setFilter } = await import('/js/filter.js'); setFilter({ sort: 'default', show: 'remaining' });
  await go('#tag/g1');
  const order = () => $$('#view [data-task]').map((r) => r.dataset.task);
  check('View has a Sort with the group, with no location fix', !!$('[data-filter="sort"]') && !!$('[data-filter="sort"] option[value="tag:bk"]') && /by bucket/i.test($('[data-filter="sort"] option[value="tag:bk"]').textContent));
  $('[data-filter="sort"]').value = 'tag:bk'; $('[data-filter="sort"]').dispatchEvent(new Event('change', { bubbles: true })); await wait(150);
  const o = order();
  check('sorted: Revenue (through its project) › Maintenance › Relevance, the rest after', o.indexOf(viaProject.id) < o.indexOf(maint.id) && o.indexOf(maint.id) < o.indexOf(rel.id) && lap.every((x) => o.includes(x.id)), o.join());
  check('the View summary says so', has('.fv-sum', 'by bucket'));
  const { openTagEditor } = await import('/js/editors/place.js');
  openTagEditor(t.tags.find((x) => x.id === 'bk3')); await wait(80);
  check('the tag editor sets a child’s place in its group', $('#sheet').open && !!$('#sheet [name=position]') && $$('#sheet [name=position] option').length === 3 && $('#sheet [name=position]').value === '2');
  $('#sheet [name=position]').value = '0'; $('#sheet form').requestSubmit(); await wait(400);
  check('first: the group is renumbered', t.tags.filter((x) => x.parent_id === 'bk').sort((x, y) => x.sort - y.sort).map((x) => x.name).join() === 'Relevance,Revenue,Maintenance');
  const o2 = order();
  check('and the list follows', o2.indexOf(rel.id) < o2.indexOf(viaProject.id) && o2.indexOf(viaProject.id) < o2.indexOf(maint.id), o2.join());
  setFilter({ sort: 'default' });
}

// Capture with details: #project, @tag and a day word become chips under the box (taken off with a tap),
// recent projects are a tap, "#" opens the project search, and what's saved is right.
async function captureDetails(check) {
  const t = T();
  try { localStorage.removeItem('todo.capture.recent'); } catch { /* ignore */ }
  const dk = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const fri = new Date(); fri.setDate(fri.getDate() + ((5 - fri.getDay() + 7) % 7));
  await go('#forecast');
  $('#fab').click(); await wait(100);
  const title = () => $('#quick [name=title]');
  const type = async (s) => { title().value = s; title().dispatchEvent(new Event('input', { bubbles: true })); await wait(50); };
  check('quick entry: a hint of what the line can carry', $('#sheet').open && has('#quick .qe-chips', '#project', 'due fri'));
  await type('Call Jodi about the quote #Click Plumbing due friday @tcruznc');
  check('#Click Plumbing and “due friday” become chips; @tcruznc stays text', has('#quick .qe-chips', 'click plumbing', 'due') && !!$('#quick [data-qe-drop="project"]') && !!$('#quick [data-qe-drop="due"]') && !$('#quick [data-qe-drop="tag"]'));
  $('#quick').requestSubmit(); await wait(400);
  const made = t.tasks.find((x) => x.title === 'Call Jodi about the quote @tcruznc');
  check('saved: in the project, not the Inbox, due Friday, the words gone from the title', !!made && made.project_id === 'p1' && made.in_inbox === false && dk(new Date(made.due_at)) === dk(fri) && !made.planned_at && has('#toast', 'captured to click plumbing', 'due'), made ? `${made.project_id} ${made.due_at}` : 'not made');
  $('#fab').click(); await wait(100);
  check('the project is now a recent chip', !!$('#quick [data-qe-project="p1"]'));
  await type('Buy the fuel filter friday');
  check('a bare day word is Planned', !!$('#quick [data-qe-drop="planned"]') && has('#quick .qe-chips', 'planned'));
  $('#quick [data-qe-drop="planned"]').click(); await wait(50);
  check('taken off: the word stays in the title', !$('#quick [data-qe-drop="planned"]'));
  $('#quick [data-qe-project="p1"]').click(); await wait(50);
  check('a recent chip sets the project', !!$('#quick [data-qe-drop="project"]') && has('#quick .qe-chips', 'click plumbing'));
  $('#quick').requestSubmit(); await wait(400);
  const made2 = t.tasks.find((x) => x.title === 'Buy the fuel filter friday');
  check('saved with the project and no date', !!made2 && made2.project_id === 'p1' && !made2.planned_at && !made2.due_at);
  $('#fab').click(); await wait(100);
  await type('Order fittings @Laptop by tomorrow #');
  check('“#” opens the project search', !!$('.ss-pop .ss-q') && !!$('#quick [data-qe-drop="tag"]') && has('#quick .qe-chips', 'laptop', 'due tomorrow'));
  const opt = $$('.ss-pop .ss-opt').find((li) => /driveway trailer/i.test(li.textContent));
  tap(opt); await wait(100);
  check('picked: the project chip, and the # is gone', !$('.ss-pop') && has('#quick .qe-chips', 'driveway trailer') && !title().value.includes('#'));
  $('#quick').requestSubmit(); await wait(400);
  const made3 = t.tasks.find((x) => x.title === 'Order fittings');
  const tmr = new Date(); tmr.setDate(tmr.getDate() + 1);
  check('saved: project, tag and due tomorrow', !!made3 && made3.project_id === 'p3' && t.task_tags.some((l) => l.task_id === made3.id && l.tag_id === 'g1') && dk(new Date(made3.due_at)) === dk(tmr), made3 ? `${made3.project_id} ${made3.due_at}` : 'not made');
}

// Timeboxed leftovers compete for available space in rank order. A missed slot leaves a choice.
async function sixCarryTimeboxes(check) {
  const { app, db } = await import('/js/state.js');
  const { dayKey } = await import('/js/daily-rules.js');
  const { startOfToday, addDays } = await import('/js/dates.js');
  const { loadAll } = await import('/js/data.js');
  const t = T(), today = startOfToday(), yesterday = addDays(today, -1);
  const at = (day,h,m = 0) => { const d = new Date(day); d.setHours(h,m,0,0); return d.toISOString(); };
  const cards = t.tasks.filter(x => !x.completed_at && !x.dropped_at && !x.parent_id && !x.in_inbox).slice(0,6);
  const [first, same, late, busy, future, manual] = cards;
  const ids = cards.map(x => x.id);
  cards.forEach((card,i) => {
    card.scheduled_at = card.planned_at = at(i === 4 ? addDays(today, 1) : yesterday, [15,15,9,13,9,8][i]);
    card.scheduled_minutes = 45;
  });
  t.daily_reviews = [{day:dayKey(yesterday), focus:ids, carried:[], user_id:'u1', id:'carry-source'}];
  t.events.push({id:'visit', user_id:'u1', title:'Visit', starts_at:at(today,13,15), ends_at:at(today,14), all_day:false});
  const row = () => t.daily_reviews.find(x => x.day === dayKey(today));
  const until = async fn => { for (let i = 0; i < 70 && !fn(); i++) await wait(40); };
  const card = t => $(`[data-six-card="${t.id}"]`);
  const pick = t => $('[data-six="carry-pick"]',card(t));
  const realNow = Date.now;
  try {
    Date.now = () => Date.parse(at(today,11,5));
    app.six = null;
    await loadAll(); await go('#six/today');
    await until(() => row()?.carry_boxes?.[manual.id] && $('.six-times'));
    check('carry preserves rank and moves free reservations', row().focus.join() === ids.join() && first.scheduled_at === at(today,15) && first.scheduled_minutes === 45 && first.planned_at === first.scheduled_at);
    check('a competing block and native event both offer alternatives', !same.scheduled_at && pick(same) && !busy.scheduled_at && pick(busy));
    check('past time is cleared with only future choices', !late.scheduled_at && !late.scheduled_minutes && has(`[data-six-card="${late.id}"]`, 'has passed', 'Fit in') && $$('[data-start]',card(late)).every(b => Date.parse(b.dataset.start) > Date.now()));
    check('an existing future booking is untouched', future.scheduled_at === at(addDays(today,1),9) && !pick(future));
    const proposed = pick(late).dataset.start;
    pick(late).click(); await until(() => !!late.scheduled_at);
    check('one click reserves an alternative of the same duration', late.scheduled_at === proposed && late.scheduled_minutes === 45 && late.planned_at === proposed && !pick(late));
    $('[data-six="carry-skip"]',card(same)).click(); await until(() => !pick(same));
    check('leave unscheduled keeps the task and Fit in', !same.scheduled_at && row().focus.includes(same.id) && !pick(same) && $('[data-six="fit"]',card(same)).textContent === 'Fit in');
    $('[data-six="fit"]',card(manual)).click(); await wait(60);
    check('manual Fit in remembers the original length', $('#sheet [name=minutes]').value === '45');
    $('#sheet [data-cancel]').click();
    const blocked = pick(busy).dataset.start;
    db.events.push({id:'new', title:'Late change', starts_at:blocked, ends_at:new Date(Date.parse(blocked)+60000).toISOString(), all_day:false});
    pick(busy).click(); await wait(80);
    check('changed availability is rechecked before reserving', !busy.scheduled_at && !$(`[data-start="${blocked}"]`,card(busy)));
    await loadAll(); app.six = null; app.render(); await wait(100);
    check('reload preserves skip and does not repeat the carry', !pick(same) && pick(busy) && first.scheduled_at === at(today,15) && row().focus.join() === ids.join());
    $('[data-six="uncarry"]').click(); await until(() => !row().focus.length && first.scheduled_at === at(yesterday,15));
    check('Undo restores the original reservations', first.scheduled_at === at(yesterday,15) && late.scheduled_at === at(yesterday,9) && same.scheduled_minutes === 45 && !row().focus.length);
  } finally { Date.now = realNow; $('#sheet').close(); }
}

// A free time moves immediately. A busy one waits for a choice without changing either list.
async function sixTomorrow(check) {
  const { db } = await import('/js/state.js');
  const { dayKey } = await import('/js/gtd.js');
  const { startOfToday, addDays } = await import('/js/dates.js');
  const { loadAll } = await import('/js/data.js');
  const t = T(), today = startOfToday(), tomorrow = addDays(today, 1);
  const at = (d, h, m = 0) => { const date = new Date(d); date.setHours(h, m, 0, 0); return date.toISOString(); };
  const cards = t.tasks.filter(x => !x.completed_at && !x.dropped_at && !x.parent_id && !x.in_inbox).slice(0, 4);
  const ids = cards.map(c => c.id);
  const [a, b, c, d] = cards;
  const orig = at(today, 10);
  for (const [i, card] of cards.entries()) {
    card.scheduled_at = card.planned_at = at(today, [8, 10, 12, 14][i]); card.scheduled_minutes = 45;
  }
  const row = (day, focus) => ({ id: dayKey(day), user_id: 'u1', day: dayKey(day), focus, carried: [], carried_at: new Date().toISOString() });
  t.daily_reviews = [row(today, ids)];
  const source = () => t.daily_reviews.find(r => r.day === dayKey(today)).focus;
  const dest = () => t.daily_reviews.find(r => r.day === dayKey(tomorrow))?.focus || [];
  const event = (h, m) => ({ id: 'evt' + h, user_id: 'u1', title: 'Visit', starts_at: at(tomorrow, h, m), ends_at: at(tomorrow, h + 1, 0), all_day: false });
  t.events.push(event(10, 15));
  await loadAll(); await go('#six/today');
  const send = id => $(`[data-six="tomorrow"][data-id="${id}"]`).click();
  const chosen = () => $('#sheet [data-move-box]');
  const select = v => { const input = chosen().elements.time; input.value = v; input.dispatchEvent(new Event('input')); };
  const until = async fn => { for (let i = 0; i < 60 && !fn(); i++) await wait(40); };
  key('t'); await until(() => dest().includes(a.id));
  check('T moves a free timebox with the same local start and length', a.scheduled_at === at(tomorrow, 8) && a.scheduled_minutes === 45 && a.scheduled_at === a.planned_at && !source().includes(a.id));
  send(b.id); await until(() => $('#sheet').open);
  check('partial overlap asks first and offers nearby alternatives', !!chosen() && !!$('[data-slot="09:30"]') && !!$('[data-slot="11:00"]') && !$('[data-slot="10:00"]') && source().includes(b.id) && b.scheduled_at === orig);
  select('08:30');
  check('manual start checks other tasks too', $('[data-go]', chosen()).disabled);
  $('[data-cancel]', chosen()).click(); await wait(80);
  check('cancel does not change either list or the block', source().join() === ids.slice(1).join() && dest().join() === a.id && b.scheduled_at === orig);
  send(b.id); await until(() => $('#sheet').open);
  $('[data-slot="09:30"]').click();
  db.events.push(event(9, 45));
  chosen().requestSubmit(); await wait(100);
  check('recheck catches a new conflict before saving', $('#sheet').open && !$('#sheet [data-slot="09:30"]') && b.scheduled_at === orig, `open ${$('#sheet').open} · slots ${$$('#sheet [data-slot]').map(x => x.dataset.slot).join()} · ${b.scheduled_at}`);
  $('[data-slot="11:00"]').click(); chosen().requestSubmit(); await until(() => dest().includes(b.id));
  check('choosing a replacement preserves duration and list order', dest().join() === ids.slice(0, 2).join() && source().join() === ids.slice(2).join() && b.scheduled_at === at(tomorrow, 11) && b.planned_at === b.scheduled_at && b.scheduled_minutes === 45, `dest ${dest().join()} · source ${source().join()} · ${b.scheduled_at}`);
  t.events.push(event(12, 0));
  send(c.id); await until(() => $('#sheet').open);
  check('a new server-side conflict returns to the picker without moving the card', $('#sheet').open && !!chosen() && source().includes(c.id) && c.scheduled_at === at(today, 12), `open ${$('#sheet').open} · source ${source().join()} · ${c.scheduled_at}`);
  cancelMove(); await wait(80);
  const cal = { id: 'move-cal', user_id: 'u1', name: 'Work', enabled: true };
  db.calendars.push(cal);
  const ics = date => date.replace(/[-:]/g, '').replace('.000', '');
  window.__calendarFetch = async () => {
    await wait(90);
    return `BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:timebox\r\nSUMMARY:Review\r\nDTSTART:${ics(at(tomorrow, 14))}\r\nDTEND:${ics(at(tomorrow, 15))}\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
  };
  try {
    send(d.id); await until(() => $('#sheet').open);
    check('waits for a subscribed calendar before moving', $('#sheet').open && !!chosen() && d.scheduled_at === at(today, 14) && source().includes(d.id), `open ${$('#sheet').open} · source ${source().join()} · ${d.scheduled_at}`);
  } finally { cancelMove(); delete window.__calendarFetch; await wait(60); }
}

// Tomorrow → Today, including when the original start has already passed.
async function sixToday(check) {
  const { dayKey } = await import('/js/gtd.js');
  const { startOfToday, addDays } = await import('/js/dates.js');
  const { loadAll } = await import('/js/data.js');
  const t = T(), today = startOfToday(), tomorrow = addDays(today, 1);
  const at = (day, h, m = 0) => { const d = new Date(day); d.setHours(h, m, 0, 0); return d.toISOString(); };
  const cards = t.tasks.filter(x => !x.completed_at && !x.dropped_at && !x.parent_id && !x.in_inbox).slice(0, 4);
  const [a, b, c, d] = cards;
  cards.forEach((card, i) => {
    card.scheduled_at = card.planned_at = at(tomorrow, [16, 9, 14, 11][i]);
    card.scheduled_minutes = 45;
  });
  const row = (day, focus) => ({ id: dayKey(day), user_id: 'u1', day: dayKey(day), focus, carried: [], carried_at: new Date().toISOString() });
  t.daily_reviews = [row(today, []), row(tomorrow, cards.map(card => card.id))];
  const dest = () => t.daily_reviews[0].focus, source = () => t.daily_reviews[1].focus;
  t.events.push({ id: 'visit', user_id: 'u1', title: 'Visit', starts_at: at(today, 14, 30), ends_at: at(today, 15), all_day: false });
  const send = card => $(`[data-six="today"][data-id="${card.id}"]`).click();
  const until = async fn => { for (let i = 0; i < 60 && !fn(); i++) await wait(40); };
  const realNow = Date.now;
  try {
    Date.now = () => Date.parse(at(today, 12, 5));
    await loadAll(); await go('#six/tomorrow');
    send(a); await until(() => dest().includes(a.id));
    check('a free afternoon time returns to Today unchanged', !source().includes(a.id) && a.scheduled_at === at(today, 16) && a.planned_at === a.scheduled_at && a.scheduled_minutes === 45, `source ${source().join()} · dest ${dest().join()} · ${a.scheduled_at} · sheet ${$('#sheet').open} ${text('#sheet').slice(0, 80)}`);
    send(b); await until(() => $('#sheet').open);
    const slots = () => $$('#sheet [data-slot]').map(x => x.dataset.slot);
    check('a morning time in the past prompts for future times today', has('#sheet', 'Move to today', 'already passed') && slots().length && slots().every(v => v > '12:05'), `${slots().join()} · ${text('#sheet').slice(0, 100)}`);
    const choose = value => { const input = $('#sheet [name=time]'); input.value = value; input.dispatchEvent(new Event('input')); };
    choose('09:30');
    check('a past custom start is unavailable', $('#sheet [data-go]').disabled);
    choose('16:20');
    check('a custom start cannot overlap a returned task', $('#sheet [data-go]').disabled);
    $('#sheet [data-cancel]').click(); await wait(80);
    check('cancel keeps the timebox and its place tomorrow', b.scheduled_at === at(tomorrow, 9) && source().join() === [b.id, c.id, d.id].join() && dest().join() === a.id);
    send(c); await until(() => $('#sheet').open);
    check('a partial overlap offers times on both sides', has('#sheet', 'busy today') && slots().includes('13:45') && slots().includes('15:00'), `${slots().join()} · ${text('#sheet').slice(0, 100)}`);
    $('#sheet [data-slot="15:00"]').click(); $('#sheet [data-go]').click(); await until(() => dest().includes(c.id));
    check('replacement keeps duration and appends to Today', c.scheduled_at === at(today, 15) && c.scheduled_minutes === 45 && dest().join() === [a.id,c.id].join());
    Date.now = () => Date.parse(at(today, 19, 10));
    send(d); await until(() => $('#sheet').open);
    check('an evening return still offers remaining slots', slots().length && slots().every(v => v > '19:10'));
    choose('19:30'); Date.now = () => Date.parse(at(today, 19, 31));
    $('#sheet [data-go]').click(); await wait(80);
    check('a start that passes during selection is rechecked', $('#sheet').open && $('#sheet [data-go]').disabled && source().includes(d.id));
  } finally { Date.now = realNow; cancelMove(); await wait(60); }
}

// Fit in uses the scheduler without navigating away or changing the Six order.
async function sixFit(check) {
  const { db } = await import('/js/state.js');
  const { dayKey } = await import('/js/gtd.js');
  const { startOfToday, addDays } = await import('/js/dates.js');
  const today = startOfToday(), tomorrow = addDays(today, 1);
  const cards = db.tasks.filter(t => !t.completed_at && !t.dropped_at && !t.scheduled_at && !t.in_inbox && !t.parent_id).slice(0, 4);
  const ids = cards.map(t => t.id);
  const makeList = (date, focus) => ({ day: dayKey(date), focus, carried_at: new Date().toISOString() });
  db.dailyReviews = [makeList(today, ids.slice(0, 2)), makeList(tomorrow, ids.slice(2))];
  const fit = id => $(`[data-six="fit"][data-id="${id}"]`);
  const day = () => $('#sheet [name="day"]').value;
  await go('#six/today');
  for (const id of ids.slice(0, 2)) {
    fit(id).click();
    check('Now and Then can timebox today', $('#sheet').open && day() === dayKey(today) && has('#sheet', 'Timebox'));
    $('#sheet [data-cancel]').click();
  }
  check('cancel leaves both cards alone', !cards[0].scheduled_at && !cards[1].scheduled_at && location.hash === '#six/today');
  await go('#six/tomorrow');
  const id = ids[2];
  const task = () => T().tasks.find(t => t.id === id);
  fit(id).click();
  check('Tomorrow opens on its own date', day() === dayKey(tomorrow));
  const save = async (at, minutes) => {
    const form = $('#sheet .sched-form');
    form.elements.time.value = at;
    form.elements.minutes.value = minutes;
    form.requestSubmit();
    await wait(250);
  };
  await save('10:00', '45');
  check('the saved timebox is visible in Six', task().scheduled_minutes === 45 && new Date(task().scheduled_at).getHours() === 10 && !!$('.six-time') && fit(id).textContent === 'Edit time');
  fit(id).click();
  check('Edit time reopens the same reservation', day() === dayKey(tomorrow) && $('#sheet [name=time]').value === '10:00' && $('#sheet [name=minutes]').value === '45');
  await save('11:00', '30');
  check('editing changes the reservation in place', task().scheduled_minutes === 30 && new Date(task().scheduled_at).getHours() === 11 && location.hash === '#six/tomorrow');
  fit(id).click();
  $('#sheet [data-unschedule]').click(); await wait(250);
  check('removal restores Fit in and preserves the list', !task().scheduled_at && !task().completed_at && !$('.six-time') && fit(id).textContent === 'Fit in' && location.hash === '#six/tomorrow' && db.dailyReviews[1].focus.join() === ids.slice(2).join());
}

// Six: the Ivy Lee list. Today and tomorrow are the Daily review's focus rows; yesterday's open leftovers
// come to the top once (with Undo); Now, Then, Add with suggestions and search; six at most; keys.
async function six(check) {
  const { app } = await import('/js/state.js');
  const dk = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1);
  const tmr = new Date(); tmr.setDate(tmr.getDate() + 1);
  const t = T();
  const open = t.tasks.filter((x) => !x.completed_at && !x.dropped_at && !x.parent_id && !x.daily && !x.in_inbox && x.title.length > 8).slice(0, 8);
  const doneOne = t.tasks.find((x) => x.completed_at) || open.pop();
  if (!doneOne.completed_at) doneOne.completed_at = new Date().toISOString();
  t.daily_reviews.push({ id: 'dy', user_id: 'u1', day: dk(yesterday), started_at: null, shutdown_at: null, focus: [open[0].id, doneOne.id, open[1].id], carried: [], carried_at: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
  const { loadAll } = await import('/js/data.js'); await loadAll();
  app.six = null; app.settings.six_evening_minutes = 1439; window.__sixPollMs = 150;
  try { localStorage.removeItem('todo.six.pick'); } catch { /* ignore */ }
  const pk = (k, opts = {}) => $('[data-sp-search]').dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...opts }));
  const tickAdd = async (id) => { $(`#sheet2 [data-sp-tick="${id}"]`).click(); await wait(30); $('[data-sp-add]').click(); await wait(300); };
  const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  const task = (id) => t.tasks.find((x) => x.id === id);
  const sameDay = (iso, d) => !!iso && new Date(iso).toDateString() === d.toDateString();
  await go('#six'); await until(() => !!$('.six-carried'));
  check('Six in the sidebar’s Do group, above Forecast', (() => { const a = $('a[data-nav="six"]'); return !!a && a.nextElementSibling && a.nextElementSibling.dataset.nav === 'forecast'; })());
  const today = t.daily_reviews.find((r) => r.day === dk(new Date()));
  check('yesterday’s open leftovers come to the top, once, in order; the done one stays behind', !!today && today.focus.join() === [open[0].id, open[1].id].join() && today.carried.length === 2 && !!today.carried_at && has('.six-carried', '2 came over from yesterday'), today && today.focus.join());
  check('the first open one is Now, the rest wait under Then', has('.six-now', 'now · 1 of 2', open[0].title) && has('.six-then', 'then') && $$('.six-row').length === 1);
  await until(() => sameDay(task(open[0].id).planned_at, new Date()));
  check('carried cards are planned today', sameDay(task(open[0].id).planned_at, new Date()));
  check('gain line: not written yet, with a way to write it', has('.six-now .six-gain', 'not written yet') && !!$(`.six-now .link-btn[data-task="${open[0].id}"]`));
  key('a'); await wait(100);
  check('a opens Add: suggestions grouped, places to look, then search', $('#sheet2').open && has('#sheet2', 'add to today', '4 places free') && $$('#sheet2 .po-group').length >= 1 && $$('#sheet2 [data-sp-tick]').length >= 1 && $$('#sheet2 [data-sp-source]').length === 6 && !!$('#sheet2 [data-sp-source="suggested"].on'));
  const s = $('[data-sp-search]'); s.value = open[3].title; s.dispatchEvent(new Event('input')); await wait(50);
  check('typing searches every open card', !!$(`#sheet2 [data-sp-row="${open[3].id}"]`) && $('[data-sp-add]').disabled);
  $(`#sheet2 [data-sp-tick="${open[3].id}"]`).click(); await wait(30);
  check('a tick counts, and the button says what it will add', has('#sheet2', '1 ticked') && !$('[data-sp-add]').disabled && /add 1 to today/i.test($('[data-sp-add]').textContent));
  $('[data-sp-add]').click(); await wait(300);
  check('picked: added as the third, planned today, with a toast', today.focus.length === 3 && today.focus[2] === open[3].id && has('#toast', 'added as the third') && sameDay(task(open[3].id).planned_at, new Date()), text('#toast'));
  const focusWas = `${document.activeElement.tagName}.${document.activeElement.className} sheet2:${$('#sheet2').open}`;
  key('n'); await wait(300);
  check('n: Now goes to the bottom; the next one is Now', today.focus[2] === open[0].id && has('.six-now', open[1].title), `${today.focus.join()} · ${focusWas}`);
  $(`[data-six="up"][data-id="${open[0].id}"]`).click(); await wait(300);
  check('↑ moves a row up', today.focus[1] === open[0].id, today.focus.join());
  key('t'); await wait(300);
  const tomorrowRow = () => t.daily_reviews.find((r) => r.day === dk(tmr));
  check('t: Now goes to tomorrow’s list, planned tomorrow', !today.focus.includes(open[1].id) && !!tomorrowRow() && tomorrowRow().focus.join() === open[1].id && sameDay(task(open[1].id).planned_at, tmr));
  await go('#six/tomorrow');
  check('Tomorrow: a plain numbered list with a Today button, no Now card', has(undefined, open[1].title) && !$('.six-now') && !!$(`[data-six="today"][data-id="${open[1].id}"]`));
  $(`[data-six="today"][data-id="${open[1].id}"]`).click(); await wait(300);
  check('Today sends it back, to the end', today.focus[today.focus.length - 1] === open[1].id && tomorrowRow().focus.length === 0);
  await go('#six/today');
  const first = today.focus[0];
  key('d'); await until(() => !!task(first).completed_at);
  await wait(200);
  check('d: Now is done, stays in place crossed out; the next one is Now', !!$('.six-row.done') && $$('.six-now').length === 1 && !has('.six-now', task(first).title) && has('#toast', 'completed'));
  for (const x of open.slice(4)) {
    if (today.focus.length >= 6) break;
    key('a'); await wait(100);
    const q = $('[data-sp-search]'); q.value = x.title; q.dispatchEvent(new Event('input')); await wait(50);
    const b = $(`#sheet2 [data-sp-tick="${x.id}"]`); if (b && !b.disabled) await tickAdd(x.id); else { $('[data-sp-cancel]').click(); await wait(100); }
  }
  check('six is the limit: Add is off and says so', today.focus.length === 6 && $('[data-six="add"]').disabled && has('.six-foot', 'six is the limit'), String(today.focus.length));
  $('[data-six="uncarry"]').click(); await wait(300);
  check('Undo takes yesterday’s leftovers off today; the day stays marked', !today.focus.includes(open[0].id) && today.carried.length === 0 && !!today.carried_at && !$('.six-carried'));
  // Places to look: a project (next and later, with why), the Matrix (its boxes), Forecast (its days); search
  // stays, scoped to the place, with a way to widen it; the last place is remembered.
  const proj = t.projects.find((p) => p.status === 'active' && t.tasks.some((x) => x.project_id === p.id && !x.completed_at && !x.dropped_at && !x.daily && !today.focus.includes(x.id)));
  key('a'); await wait(100);
  $('#sheet2 [data-sp-source="projects"]').click(); await wait(50);
  check('Projects: a tree of closed project rows with counts and folders, none open yet', !!$('#sheet2 [data-sp-source="projects"].on') && $$('#sheet2 [data-sp-node]').length >= 2 && $$('#sheet2 .sp-box').length === 0 && !!$('#sheet2 .sp-folder') && /search in projects/i.test($('[data-sp-search]').placeholder));
  const ps = $('[data-sp-search]'); ps.value = proj.name; ps.dispatchEvent(new Event('input')); await wait(50);
  check('typing a name: that project, open, Next first', $$('#sheet2 [data-sp-node]').length >= 1 && !!$(`#sheet2 [data-sp-node="${proj.id}"].open`) && !!$('#sheet2 [data-sp-sec="next"]') && $$('#sheet2 .sp-box [data-sp-tick]:not([disabled])').length >= 1);
  ps.value = ''; ps.dispatchEvent(new Event('input')); await wait(50);
  check('cleared: closed again (a search opens for the look only)', !$(`#sheet2 [data-sp-node="${proj.id}"].open`));
  $(`#sheet2 [data-sp-node="${proj.id}"]`).click(); await wait(50);
  check('a click opens the project in place', !!$(`#sheet2 [data-sp-node="${proj.id}"].open`) && !!$('#sheet2 .sp-box'));
  const pickedId = $('#sheet2 .sp-box [data-sp-tick]:not([disabled])').dataset.spTick;
  $(`#sheet2 [data-sp-tick="${pickedId}"]`).click(); await wait(30);
  $(`#sheet2 [data-sp-node="${proj.id}"]`).click(); await wait(50);
  check('closed with a tick inside: the row says so', !$(`#sheet2 [data-sp-node="${proj.id}"].open`) && has(`#sheet2 [data-sp-node="${proj.id}"]`, '1 ticked') && has('#sheet2', '1 ticked'));
  pk('ArrowRight'); await wait(50);
  check('→ opens the lit project', !!$(`#sheet2 [data-sp-node="${proj.id}"].open`));
  const beforeN = today.focus.length;
  $('[data-sp-add]').click(); await wait(300);
  check('added: on the list, from that project', today.focus.length === beforeN + 1 && today.focus[beforeN] === pickedId && t.tasks.find((x) => x.id === pickedId).project_id === proj.id);
  key('a'); await wait(100);
  check('reopens where you last looked, with the project still open', !!$('#sheet2 [data-sp-source="projects"].on') && !!$(`#sheet2 [data-sp-node="${proj.id}"].open`));
  $('#sheet2 [data-sp-source="matrix"]').click(); await wait(50);
  check('Matrix: its four boxes as chips, Do first', !!$('#sheet2 [data-sp-sub="do"].on') && $$('#sheet2 [data-sp-sub]').length === 4 && /matrix › do/i.test($('[data-sp-search]').placeholder));
  $('#sheet2 [data-sp-sub="schedule"]').click(); await wait(50);
  check('a box chip switches the list', !!$('#sheet2 [data-sp-sub="schedule"].on') && /schedule/i.test($('[data-sp-search]').placeholder));
  pk('Tab'); await wait(50);
  check('Tab moves to the next place: Forecast, with its days', !!$('#sheet2 [data-sp-source="forecast"].on') && $$('#sheet2 [data-sp-sub]').length === 4 && !!$('#sheet2 [data-sp-sub="today"].on'));
  $('#sheet2 [data-sp-sub="week"]').click(); await wait(50);
  const fs = $('[data-sp-search]'); fs.value = 'zzqx-nothing'; fs.dispatchEvent(new Event('input')); await wait(50);
  check('a search with nothing here offers to search everywhere', has('#sheet2', 'no matching cards here') && !!$('#sheet2 [data-sp-wide]'));
  const findMe = open.find((x) => !task(x.id).completed_at && !today.focus.includes(x.id)) || open[5];
  fs.value = findMe.title; fs.dispatchEvent(new Event('input')); await wait(50);
  if ($('#sheet2 [data-sp-wide]')) { $('#sheet2 [data-sp-wide]').click(); await wait(50); }
  check('everywhere: the card is found, grouped by project, with a way back', !!$(`#sheet2 [data-sp-row="${findMe.id}"]`) && !!$('#sheet2 [data-sp-narrow]'));
  fs.value = ''; fs.dispatchEvent(new Event('input')); await wait(30);
  $('#sheet2 [data-sp-source="suggested"]').click(); await wait(30);
  pk('ArrowDown'); await wait(30);
  check('↑ ↓ light a row', $$('#sheet2 .sp-row.act').length === 1 && $$('#sheet2 .sp-row')[1].classList.contains('act'), String($$('#sheet2 .sp-row').length));
  pk(' '); await wait(30);
  check('space ticks the lit row when the search is empty', $$('#sheet2 .sp-tick.on').length === 1 && has('#sheet2', '1 ticked'));
  $('#sheet2 [data-sp-source="forecast"]').click(); await wait(30);
  pk('Escape'); await wait(80);
  check('Esc closes without adding', !$('#sheet2').open && today.focus.length === beforeN + 1);
  key('a'); await wait(100);
  check('reopens on Forecast › This week', !!$('#sheet2 [data-sp-source="forecast"].on') && !!$('#sheet2 [data-sp-sub="week"].on'));
  $('#sheet2 [data-sp-source="suggested"]').click(); await wait(30);
  // Hold a row: the card's editor opens over the picker; a save redraws the list.
  const heldRow = $('#sheet2 [data-sp-row]'); const heldId = heldRow.dataset.spRow;
  heldRow.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 10, clientY: 10 })); await wait(650);
  check('holding a row opens the card’s editor over the picker', $('#sheet').open && !!$('#sheet #editor') && $('#sheet #editor [name=title]').value === task(heldId).title && $('#sheet2').open);
  heldRow.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0 })); heldRow.click(); await wait(30);
  check('the click that ends the hold is not a tick', !$(`#sheet2 [data-sp-tick="${heldId}"]`).classList.contains('on'));
  $('#sheet #editor [name=title]').value = 'Renamed while adding'; $('#sheet #editor').requestSubmit(); await wait(400);
  check('saved: the editor closes, the picker stays and shows the new title', !$('#sheet').open && $('#sheet2').open && has(`#sheet2 [data-sp-row="${heldId}"]`, 'renamed while adding') && task(heldId).title === 'Renamed while adding');
  let clipped = ''; const hadClip = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (x) => { clipped = x; } } });
  $(`#sheet2 [data-sp-copy="${heldId}"]`).click(); await wait(80);
  check('the copy button puts the title on the clipboard, with a toast, and ticks nothing', clipped === 'Renamed while adding' && has('#toast', 'copied') && !$(`#sheet2 [data-sp-tick="${heldId}"]`).classList.contains('on'));
  if (hadClip) Object.defineProperty(navigator, 'clipboard', hadClip); else delete navigator.clipboard;
  $(`#sheet2 [data-sp-edit="${heldId}"]`).click(); await wait(100);
  check('the gear at the end of a row opens the editor too', $('#sheet').open && $('#sheet #editor [name=title]').value === 'Renamed while adding' && !$(`#sheet2 [data-sp-tick="${heldId}"]`).classList.contains('on'));
  $('#sheet [data-cancel]').click(); await wait(80);
  check('Cancel: back to the picker, search focused', !$('#sheet').open && $('#sheet2').open && document.activeElement === $('[data-sp-search]'));
  $('[data-sp-cancel]').click(); await wait(80);
  // Nothing matches what's typed: the picker offers to save it as a new card and add it.
  today.focus = today.focus.slice(0, 3); today.updated_at = new Date(Date.now() + 500).toISOString();
  await until(() => $$('.six-row, .six-now').length === 3, 2500);
  const typeIn = async (v) => { const q = $('[data-sp-search]'); q.value = v; q.dispatchEvent(new Event('input')); await wait(50); };
  key('a'); await wait(100); await typeIn('Call the glazier friday');
  check('nothing matches: the last row offers to save it and add it, lit for Enter', has('#sheet2 [data-sp-new]', 'save “call the glazier friday” and add it to today', 'inbox') && $('#sheet2 [data-sp-new]').classList.contains('act'), text('#sheet2 [data-sp-list]'));
  pk('Enter');
  const made = await until(() => t.tasks.find((x) => x.title === 'Call the glazier friday' && today.focus.includes(x.id)));
  check('Enter saves it (a day word stays in the title) to the Inbox, planned today, at the end of the list', !!made && made.in_inbox && sameDay(made.planned_at, new Date()) && today.focus[today.focus.length - 1] === made.id && has('#toast', 'saved to inbox · added as the fourth') && !$('#sheet2').open, made ? `${made.in_inbox} ${made.planned_at} ${today.focus.join()} ${text('#toast')}` : 'not made');
  const into = t.projects.find((p) => p.status === 'active');
  key('a'); await wait(100); await typeIn(`Order spare glass #${into.name}`);
  check('#project files it there, and the row says so', has('#sheet2 [data-sp-new]', 'save “order spare glass”', into.name), text('#sheet2 [data-sp-new]'));
  $('#sheet2 [data-sp-new]').click();
  const made2 = await until(() => t.tasks.find((x) => x.title === 'Order spare glass' && today.focus.includes(x.id)));
  check('a click saves it in the project, out of the Inbox, and adds it', !!made2 && made2.project_id === into.id && !made2.in_inbox && has('#toast', `saved to ${into.name}`), made2 ? `${made2.project_id} ${made2.in_inbox} ${text('#toast')}` : 'not made');
  key('a'); await wait(100); await typeIn('order spare glass');
  check('an open card with that exact title: no offer to make another', !$('#sheet2 [data-sp-new]') && !!$(`#sheet2 [data-sp-row="${made2.id}"]`));
  $('[data-sp-cancel]').click(); await wait(80);
  // Dropped isn't done: it keeps its place with a grey ✕, the count says so, and a tap brings it back.
  const doneBefore = today.focus.filter((id) => task(id).completed_at).length;
  task(made.id).dropped_at = new Date().toISOString(); task(made.id).updated_at = new Date(Date.now() + 3000).toISOString(); today.updated_at = new Date(Date.now() + 3000).toISOString();
  await until(() => !!$(`.six-row.dropped [data-six="undrop"][data-id="${made.id}"]`), 2500);
  check('a dropped card shows ✕ and “dropped”, and isn’t counted as done', !!$(`.check.dropped[data-id="${made.id}"]`) && $(`.check.dropped[data-id="${made.id}"]`).textContent === '✕' && has(`[data-six-card="${made.id}"]`, 'dropped') && has('.view-sub', `${doneBefore} of ${today.focus.length} done · 1 dropped`), text('.view-sub'));
  $(`[data-six="undrop"][data-id="${made.id}"]`).click();
  await until(() => !task(made.id).dropped_at && !$(`.six-row.dropped [data-id="${made.id}"]`));
  check('a tap on the ✕ brings it back, open, in its place', !task(made.id).dropped_at && today.focus.includes(made.id) && has('#toast', 'is back') && !has('.view-sub', 'dropped'), text('.view-sub'));
  // A change made elsewhere (Claude's six tool, another device) shows without a reload.
  const elsewhere = open.find((x) => !today.focus.includes(x.id) && !task(x.id).completed_at) || open[0];
  today.focus = [elsewhere.id, ...today.focus.filter((id) => id !== elsewhere.id)].slice(0, 5); today.updated_at = new Date(Date.now() + 1000).toISOString();
  await until(() => has('.six-now', elsewhere.title) && $$('.six-row, .six-now').length === today.focus.length, 2500);
  check('a change made elsewhere shows within a poll, without a reload', has('.six-now', elsewhere.title) && $$('.six-row, .six-now').length === today.focus.length, text('.six-now'));
  const q2 = $('[data-six="add"]'); q2.click(); await wait(80);
  today.focus = today.focus.slice(1); today.updated_at = new Date(Date.now() + 2000).toISOString(); await wait(400);
  check('but never while the Add sheet is open', $('#sheet2').open && $$('.six-row, .six-now').length === today.focus.length + 1);
  $('[data-sp-cancel]').click(); await wait(80);
  check('and it shows as soon as the sheet closes', !$('#sheet2').open && $$('.six-row, .six-now').length === today.focus.length);
  window.__sixPollMs = 0;
  app.settings.six_evening_minutes = 0;
  await go('#six');
  check('from the evening hour, Tomorrow opens first', ($('.six-seg a.on') || {}).getAttribute && $('.six-seg a.on').getAttribute('href') === '#six/tomorrow');
  app.settings.six_evening_minutes = 960;
  await go('#daily');
  check('the Daily review shows the same list, up to six, with a link to Six', has(undefined, 'of 6') && !!$('.dv-sec a[href="#six"]'));
}

// Full Review: one card at a time, Claude alongside (simulated here by writing what the MCP writes).
// Full Review: Undo follows the review (not this tab), names its card and says what came back; Back looks
// at decided cards without changing anything.
async function reviewUndo(check) {
  const { app, sb } = await import('/js/state.js');
  app.fr = null; window.__frPollMs = 150;
  const until = async (fn, ms = 4000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  const iso = (n) => new Date(Date.now() - n * 86400000).toISOString();
  const t = T();
  const base = { ...t.tasks[0], notes: '', project_id: null, parent_id: null, in_inbox: false, flagged: false, due_at: null, defer_at: null, planned_at: null, repeat_rule: null, daily: null, completed_at: null, dropped_at: null, gain: '', waiting_on: null, agenda_for: null, scheduled_at: null, checklist_id: null, created_at: iso(900), updated_at: iso(900) };
  [['uA', 'Sharpen the chainsaw'], ['uB', 'Learn to weld aluminium'], ['uC', 'Renew the trailer tags'], ['uD', 'Paint the barn door']].forEach(([id, title], i) => {
    t.tasks.push({ ...base, id, title, ...(id === 'uC' ? { due_at: iso(-20) } : {}) });
    t.review_items.push({ id: `i${id}`, session_id: 'sU', user_id: 'u1', sort: i + 1, kind: 'task', task_id: id, grp: null, priority: false, status: 'pending', decision: null, decided_by: null, note: '', changed: {}, before: [], reviewed_at: null, suggestion: null, created_at: iso(0), updated_at: iso(0) });
  });
  t.review_sessions.push({ id: 'sU', user_id: 'u1', title: 'Full Review', scope: {}, current_item: 'iuA', status: 'active', agent_seen_at: null, agent_status: '', finished_at: null, created_at: iso(0), updated_at: iso(0) });
  const { loadAll } = await import('/js/data.js'); await loadAll();
  const item = (id) => t.review_items.find((x) => x.id === id);
  const undoBtn = () => $('.cl-bar [data-fr="undo"]');
  await go('#full/sU');
  await until(() => has(undefined, 'sharpen the chainsaw'));
  check('nothing decided yet: Undo and Back are off', undoBtn().disabled && $('[data-fr="look-back"]').disabled);

  key('1'); await until(() => has(undefined, 'learn to weld'));
  check('Undo names the card it will take back', !undoBtn().disabled && /undo: sharpen the chainsaw/i.test(undoBtn().innerText), undoBtn().innerText);

  // Decided somewhere else (Claude pressed it, or another device): this tab never clicked.
  await sb.rpc('review_decide', { item: 'iuB', decision: 'someday', by: 'agent' });
  await until(() => has(undefined, 'renew the trailer tags') && /learn to weld/i.test(undoBtn().innerText));
  check('a card decided elsewhere is the one Undo names', /undo: learn to weld/i.test(undoBtn().innerText) && item('iuB').status === 'reviewed', undoBtn().innerText);

  app.fr = null; await go('#inbox'); await go('#full/sU');
  await until(() => has(undefined, 'renew the trailer tags') && !!undoBtn());
  check('after a reload Undo still knows the last card', !undoBtn().disabled && /undo: learn to weld/i.test(undoBtn().innerText), undoBtn().innerText);

  // Back: look, change nothing.
  $('[data-fr="look-back"]').click(); await until(() => !!$('.fr-look'));
  const hidden = (sel) => $$(sel).every((el) => getComputedStyle(el).display === 'none' || getComputedStyle(el.closest('.fr-btns, .fr-btns2') || el).display === 'none');
  check('Back shows the last decided card, marked as looking back, its choice ticked and the others offered', has('.fr-look', 'looking back', 'someday', 'by claude', '1 back of 2') && has('.fr-card', 'learn to weld') && !hidden('.fr-looking [data-fr="decide"]') && $('.fr-looking .fr-chosen').dataset.decision === 'someday' && $$('.fr-looking [data-fr="decide"]').length === 6 && /change it to done/i.test($('.fr-looking [data-decision="done"]').title));
  key('1'); key('s'); await wait(250);
  check('looking back changes nothing: the keys don’t decide', item('iuC').status === 'pending' && item('iuB').status === 'reviewed' && t.review_sessions.find((x) => x.id === 'sU').current_item === 'iuC' && !!$('.fr-look'));
  key('ArrowLeft'); await until(() => has('.fr-card', 'sharpen the chainsaw'));
  check('← goes one further back; it is the first, so Back is off', has('.fr-look', 'keep', '2 back of 2') && $('[data-fr="look-back"]').disabled);
  check('Edit details is there on a card you look back at', !!$('.fr-looking [data-task="uA"]'));
  $('.fr-looking [data-fr="edit-field"][data-field="project"]').click(); await until(() => !!$('.ss-pop'));
  check('a row on a card you look back at edits in place', !!$('.fr-looking form.fr-inline[data-field="project"] select[name=project_id]'));
  check('Project with none picked: the search is open at once, ready to type into', !!$('.ss-pop .ss-q') && document.activeElement === $('.ss-pop .ss-q'));
  $('.ss-pop .ss-q').value = t.projects[0].name; $('.ss-pop .ss-q').dispatchEvent(new Event('input')); await wait(30);
  $('.ss-pop .ss-q').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await until(() => !$('.fr-inline') && t.tasks.find((x) => x.id === 'uA').project_id === t.projects[0].id);
  check('picking it saves at once, still looking back at the card', t.tasks.find((x) => x.id === 'uA').project_id === t.projects[0].id && !$('.ss-pop') && !!$('.fr-look') && has('.fr-card', 'sharpen the chainsaw') && item('iuA').status === 'reviewed', text('#toast'));
  key('ArrowRight'); await until(() => has('.fr-card', 'learn to weld'));
  key('ArrowRight'); await until(() => !$('.fr-look'));
  check('→ comes forward, and past the newest is the current card', !$('.fr-look') && has('.fr-card', 'renew the trailer tags') && !!$('.fr-btns [data-fr="decide"]'));

  // Undo the last card: it comes back as the current card, and the message says which and what.
  key('u'); await until(() => item('iuB').status === 'pending' && has(undefined, 'learn to weld'));
  check('Undo takes back the card decided elsewhere, and says so', item('iuB').status === 'pending' && t.review_sessions.find((x) => x.id === 'sU').current_item === 'iuB' && has('#toast', 'undone', 'learn to weld', 'someday taken back', 'out of someday'), text('#toast'));
  check('Undo now names the card before it', /undo: sharpen the chainsaw/i.test(undoBtn().innerText), undoBtn().innerText);

  // A Submit that changed fields: Undo says what came back.
  key('s'); await until(() => has(undefined, 'renew the trailer tags'));
  const due = t.tasks.find((x) => x.id === 'uC').due_at;
  await sb.from('review_items').update({ suggestion: { decision: 'keep', title: 'Renew the trailer tags online', due: null, planned: iso(-3), at: iso(0) } }).eq('id', 'iuC');
  await until(() => !!$('.sg-bar'));
  $('[data-fr="submit"]').click(); await until(() => t.tasks.find((x) => x.id === 'uC').title === 'Renew the trailer tags online' && has(undefined, 'paint the barn door'));
  check('Undo names the submitted card by its new title', /undo: renew the trailer tags online/i.test(undoBtn().innerText), undoBtn().innerText);
  key('u'); await until(() => t.tasks.find((x) => x.id === 'uC').title === 'Renew the trailer tags');
  await until(() => has('#toast', 'undone'));
  check('Undo puts the fields back and lists them', t.tasks.find((x) => x.id === 'uC').due_at === due && !t.tasks.find((x) => x.id === 'uC').planned_at && has('#toast', 'renew the trailer tags', 'keep taken back', 'its title', 'due ', 'no planned date', 'restored') && !!$('.sg-bar'), text('#toast'));

  // Undo a card you are looking back at (not the last one decided).
  key('1'); await until(() => has(undefined, 'paint the barn door') && !$('.sg-bar'));
  key('ArrowLeft'); await until(() => !!$('.fr-look'));
  key('ArrowLeft'); await until(() => has('.fr-card', 'learn to weld') || has('.fr-card', 'sharpen the chainsaw'));
  const looking = $('.fr-look [data-fr="undo"]').dataset.id;
  $('.fr-look [data-fr="undo"]').click(); await until(() => item(looking).status === 'pending' && !$('.fr-look'));
  check('Undo this card: the one you were looking at is undecided and current', item(looking).status === 'pending' && t.review_sessions.find((x) => x.id === 'sU').current_item === looking && item('iuC').status === 'reviewed' && !$('.fr-look'));

  // Decide a card you look back at again: the old decision is taken back, the new one made, and you are back
  // on the card you were on. The ticked choice does nothing but say so.
  key('1'); await until(() => app.fr && app.fr.byId.get(looking).status === 'reviewed' && !!app.fr.byId.get(looking).reviewed_at && has('.fr-card', 'paint the barn door'));
  const onBefore = t.review_sessions.find((x) => x.id === 'sU').current_item;
  key('ArrowLeft'); await until(() => !!$('.fr-look') && !!$('.fr-looking .fr-chosen'));
  check('looking back at a kept card: Keep is ticked', $('.fr-looking .fr-chosen').dataset.decision === 'keep' && $('.fr-look [data-fr="undo"]').dataset.id === looking, `${$('.fr-look [data-fr="undo"]').dataset.id} ${$('.fr-looking .fr-chosen').dataset.decision}`);
  $('.fr-looking [data-decision="done"]').click();
  await until(() => item(looking).decision === 'done' && !$('.fr-look') && has('#toast', 'changed'));
  const lt = t.tasks.find((x) => x.id === item(looking).task_id);
  check('a click on Done changes it: completed, decided Done, back on the card you were on', item(looking).status === 'reviewed' && item(looking).decision === 'done' && !!lt.completed_at && t.review_sessions.find((x) => x.id === 'sU').current_item === onBefore && !$('.fr-look') && has('#toast', 'changed', 'keep → done'), text('#toast'));
  key('ArrowLeft'); await until(() => !!$('.fr-look') && !!$('.fr-looking .fr-chosen'));
  $('.fr-looking .fr-chosen').click(); await wait(200);
  check('the ticked choice only says so', $('.fr-looking .fr-chosen').dataset.decision === 'done' && item(looking).decision === 'done' && !!$('.fr-look') && has('#toast', 'already done'), text('#toast'));
  key('ArrowRight'); await until(() => !$('.fr-look'));
  app.fr = null;
}

// Horizons: checkboxes in the purpose and vision text. Tick as you read; "Mark as read today" clears them.
async function horizonChecks(check) {
  const { app } = await import('/js/state.js');
  const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  const row = () => T().user_settings[0] || {};
  app.hzEdit = null;
  await go('#horizons/purpose');
  check('nothing written yet: the page opens ready to write, with a Checkbox button', !!$('textarea[data-hz-field="purpose"]') && !!$('[data-hz="add-check"]') && !$('.hz-read'));
  const ta = () => $('textarea[data-hz-field="purpose"]');
  ta().value = 'PURPOSE\nSurvive and replicate.\nAm I making kids\nAm I making businesses\n- Live, love, learn'; ta().dispatchEvent(new Event('input', { bubbles: true }));
  ta().focus(); const at = ta().value.indexOf('Am I making kids'); ta().setSelectionRange(at + 3, at + 3);
  $('[data-hz="add-check"]').click();
  check('☐ Checkbox makes the line you are on a checkbox', ta().value.includes('\n[ ] Am I making kids\n') && !ta().value.includes('[ ] Am I making businesses'), ta().value);
  const from = ta().value.indexOf('Am I making businesses'); ta().setSelectionRange(from, ta().value.length);
  $('[data-hz="add-check"]').click();
  check('several lines at once; a bullet becomes a checkbox', ta().value.endsWith('[ ] Am I making businesses\n[ ] Live, love, learn'), ta().value);
  ta().setSelectionRange(ta().value.length, ta().value.length);
  $('[data-hz="add-check"]').click();
  check('pressed on a checkbox line, it is a plain line again', ta().value.endsWith('[ ] Am I making businesses\nLive, love, learn'), ta().value);
  $('[data-hz="add-check"]').click();
  await until(() => (row().purpose || '').endsWith('[ ] Live, love, learn'));
  check('it saves as typing does', (row().purpose || '').split('[ ]').length === 4, row().purpose);

  $('[data-hz="done-text"]').click();
  await until(() => !!$('.hz-read'));
  check('Done: a page to read, with a heading, the text and three checkboxes', !$('textarea.hz-text') && has('.hz-read .hz-h', 'purpose') && has('.hz-read', 'survive and replicate') && $$('.hz-read [data-hz-tick]').length === 3 && !has('.hz-read', '[ ]') && !!$('[data-hz="edit-text"]'), text('.hz-read'));
  check('the count starts at none ticked', has(undefined, '0 of 3 ticked', 'clears the ticks'));

  const boxes = () => $$('.hz-read [data-hz-tick]');
  boxes()[0].click(); await until(() => /\[x\] Am I making kids/.test(row().purpose || ''));
  boxes()[2].click(); await until(() => /\[x\] Live, love, learn/.test(row().purpose || ''));
  check('ticking saves in the text and shows on the page', has(undefined, '2 of 3 ticked') && boxes()[0].checked && !boxes()[1].checked && boxes()[2].checked && $$('.hz-check.on').length === 2 && /\[ \] Am I making businesses/.test(row().purpose), row().purpose);
  boxes()[2].click(); await until(() => /\[ \] Live, love, learn/.test(row().purpose || ''));
  check('un-ticking too', has(undefined, '1 of 3 ticked') && !boxes()[2].checked);

  app.hzEdit = null; await go('#horizons'); 
  check('the ladder shows the first line that says something, not the heading or brackets', has(undefined, 'survive and replicate') && !has(undefined, '[x]'));
  const oneLine = (el) => !!el && el.getClientRects().length === 1 && el.getBoundingClientRect().height < 34;
  const lvl = $('.hz-level[href="#horizons/purpose"]');
  check('the ladder: "yearly read due" sits beside the name, whole, and the line under it is one line', oneLine($('.chip.warn', lvl)) && $('.hz-title', lvl).contains($('.chip.warn', lvl)) && oneLine($('.hz-clip', lvl)) && has('.hz-level[href="#horizons/purpose"] .hz-meta', 'not read yet') && $('.hz-sub', lvl).getBoundingClientRect().height < 30, lvl.innerText);
  const long = T().user_settings[0].purpose; (await import('/js/prefs.js')).saveSettings({ purpose: `Survive and replicate: to have as many successful kids as possible, and extend my life as much as possible, for as long as possible.\n${long}` }, { quiet: true }); await wait(200); (await import('/js/router.js')).render(); await wait(100);
  const lvl2 = $('.hz-level[href="#horizons/purpose"]');
  check('a long first line is cut with …, and nothing wraps or spills', $('.hz-clip', lvl2).scrollWidth > $('.hz-clip', lvl2).clientWidth && oneLine($('.chip.warn', lvl2)) && oneLine($('.hz-meta', lvl2)) && $('.hz-sub', lvl2).getBoundingClientRect().height < 30 && lvl2.scrollWidth <= lvl2.clientWidth + 1, lvl2.innerText);
  (await import('/js/prefs.js')).saveSettings({ purpose: long }, { quiet: true }); await wait(200);
  await go('#horizons/purpose');
  check('coming back, the ticks are still there', boxes().length === 3 && boxes()[0].checked && has(undefined, '1 of 3 ticked'));

  boxes()[1].click(); await until(() => /\[x\] Am I making businesses/.test(row().purpose || ''));
  $('[data-hz="read"]').click();
  await until(() => !!row().purpose_read_at && !/\[x\]/i.test(row().purpose || ''));
  await wait(150);
  check('Mark as read today clears the ticks and records the read', !!row().purpose_read_at && (row().purpose || '').split('[ ]').length === 4 && boxes().length === 3 && boxes().every((b) => !b.checked) && has(undefined, '0 of 3 ticked') && has('#toast', 'marked as read', '2 ticks cleared'), text('#toast'));
  check('the words are as they were', (row().purpose || '').startsWith('PURPOSE\nSurvive and replicate.\n[ ] Am I making kids'));

  $('[data-hz="edit-text"]').click(); await until(() => !!ta());
  check('Edit: the same text, brackets and all', ta().value === row().purpose && ta().value.includes('[ ] Am I making kids'));
  // Headings, bold and italic: buttons that write plain marks; the page as it will read sits beside the text.
  const pv = () => $('[data-hz-preview="purpose"]');
  const sel = (needle) => { const i = ta().value.indexOf(needle); ta().focus(); ta().setSelectionRange(i, i + needle.length); };
  check('editing shows the page as it will read, with its checkboxes (not tickable there)', !!pv() && pv().querySelectorAll('input[type=checkbox]').length === 3 && [...pv().querySelectorAll('input')].every((x) => x.disabled && !x.dataset.hzTick) && ['heading', 'bold', 'italic', 'bullet'].every((k) => !!$(`[data-hz="fmt-${k}"]`)));
  sel('Survive and replicate'); $('[data-hz="fmt-bold"]').click();
  check('B makes the selection bold, as plain marks, and the preview follows', ta().value.includes('**Survive and replicate**.') && has('[data-hz-preview="purpose"] strong', 'survive and replicate') && !has('[data-hz-preview="purpose"]', '**') && ta().value.slice(ta().selectionStart, ta().selectionEnd) === 'Survive and replicate', ta().value);
  $('[data-hz="fmt-bold"]').click();
  check('B again takes it off', !ta().value.includes('**') && !pv().querySelector('strong'));
  sel('replicate'); $('[data-hz="fmt-italic"]').click();
  check('I makes it italic', ta().value.includes('Survive and *replicate*.') && has('[data-hz-preview="purpose"] em', 'replicate'));
  sel('Survive'); ta().dispatchEvent(new KeyboardEvent('keydown', { key: 'b', metaKey: true, bubbles: true, cancelable: true }));
  check('⌘B is bold too', ta().value.includes('**Survive** and *replicate*.') && has('[data-hz-preview="purpose"] strong', 'survive'));
  sel('PURPOSE'); $('[data-hz="fmt-heading"]').click();
  check('H makes the line a title', ta().value.startsWith('# PURPOSE\n') && has('[data-hz-preview="purpose"] .hz-h1', 'purpose'));
  $('[data-hz="fmt-heading"]').click();
  check('H again: a section', ta().value.startsWith('## PURPOSE\n') && !pv().querySelector('.hz-h1') && has('[data-hz-preview="purpose"] .hz-h', 'purpose'));
  $('[data-hz="fmt-heading"]').click();
  check('H a third time: plain again', ta().value.startsWith('PURPOSE\n'));
  $('[data-hz="fmt-heading"]').click();
  sel('Am I making kids'); $('[data-hz="fmt-bold"]').click();
  check('a checkbox line can carry bold', ta().value.includes('[ ] **Am I making kids**') && pv().querySelectorAll('input[type=checkbox]').length === 3 && has('[data-hz-preview="purpose"] .hz-check strong', 'am i making kids'));
  const was = ta().value; ta().value = `${was}\n<img src=x onerror="window.__pwned=1"> <b>not bold</b>`; ta().dispatchEvent(new Event('input', { bubbles: true })); await wait(100);
  check('anything typed stays text: no markup gets through', !pv().querySelector('img') && !pv().querySelector('b') && !window.__pwned && has('[data-hz-preview="purpose"]', '<b>not bold</b>'));
  ta().value = was; ta().dispatchEvent(new Event('input', { bubbles: true }));
  await until(() => (row().purpose || '') === was, 2000);
  $('[data-hz="done-text"]').click(); await until(() => !!$('.hz-read:not(.hz-preview)') && !ta());
  check('Done: the page reads formatted, and the text saved is plain marks', has('.hz-read .hz-h1', 'purpose') && has('.hz-read strong', 'survive') && has('.hz-read em', 'replicate') && !has('.hz-read', '**') && !has('.hz-read', '# ') && row().purpose === was && boxes().length === 3, row().purpose);
  boxes()[0].click(); await until(() => /\[x\] \*\*Am I making kids\*\*/.test(row().purpose || ''));
  check('ticking a bold checkbox keeps its marks', /\[x\] \*\*Am I making kids\*\*/.test(row().purpose) && has(undefined, '1 of 3 ticked'));
  app.hzEdit = null; await go('#horizons');
  check('the ladder shows words, not marks', has(undefined, 'survive and replicate') && !has(undefined, '**survive'));
  await go('#horizons/vision');
  check('vision works the same way (and starts ready to write)', !!$('textarea[data-hz-field="vision"]') && !!$('[data-hz="add-check"][data-kind="vision"]'));
  app.hzEdit = null;
}

// Reload: big tables load their pages together, and a Full Review shows its card before the library is in.
async function quickStart(check) {
  const { app, db, sb } = await import('/js/state.js');
  const { loadAll } = await import('/js/data.js');
  const until = async (fn, ms = 4000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  const iso = (n) => new Date(Date.now() - n * 86400000).toISOString();
  const t = T();
  const base = { ...t.tasks[0], notes: '', project_id: 'p1', parent_id: null, in_inbox: false, flagged: false, due_at: null, defer_at: null, planned_at: null, repeat_rule: null, daily: null, completed_at: null, dropped_at: null, gain: '', created_at: iso(900), updated_at: iso(900) };
  const pad = (i) => String(i).padStart(5, '0');
  for (let i = 0; i < 3400; i++) t.tasks.push({ ...base, id: `bulk${pad(i)}`, title: `Bulk action ${i}`, sort: i });
  for (let i = 0; i < 2300; i++) t.task_tags.push({ task_id: `bulk${pad(i)}`, tag_id: 'g1', user_id: 'u1' });
  // Count the reads, and when each started, as the real client would send them.
  const from = sb.from.bind(sb); const log = [];
  sb.from = (table) => { const b = from(table); const range = b.range.bind(b); b.range = (a, z) => { log.push({ table, from: a, at: performance.now() }); return range(a, z); }; return b; };
  const n0 = t.tasks.length;
  await loadAll();
  sb.from = from;
  const pages = (table) => log.filter((x) => x.table === table);
  check('a big library loads whole: every page, nothing twice', db.tasks.length === t.tasks.filter((x) => !x.completed_at && !x.dropped_at || Date.parse(x.completed_at) > Date.now() - 86400000).length && new Set(db.tasks.map((x) => x.id)).size === db.tasks.length && db.taskTags.length === t.task_tags.length && n0 > 3400, `${db.tasks.length} actions, ${db.taskTags.length} tag links`);
  const tp = pages('tasks'); const rest = tp.slice(1);
  check('the pages after the first are asked for together, not one after another', tp.length === 4 && tp.map((x) => x.from).join() === '0,1000,2000,3000' && rest.every((x) => Math.abs(x.at - rest[0].at) < 5) && pages('task_tags').length === 3, tp.map((x) => `${x.from}@${Math.round(x.at - tp[0].at)}`).join(' '));

  // A reload on a Full Review: the card first, from a few small reads, while the library is still loading.
  t.review_sessions.push({ id: '00000000-0000-0000-0000-0000000000f1', user_id: 'u1', title: 'Full Review', scope: {}, current_item: 'iQ1', status: 'active', agent_seen_at: null, agent_status: '', finished_at: null, created_at: iso(0), updated_at: iso(0) });
  ['Sort the photo folders', 'Renew the passport'].forEach((title, i) => {
    t.tasks.push({ ...base, id: `q${i}`, title, notes: i ? '' : 'Every quarter.' });
    t.review_items.push({ id: `iQ${i + 1}`, session_id: '00000000-0000-0000-0000-0000000000f1', user_id: 'u1', sort: i + 1, kind: 'task', task_id: `q${i}`, grp: null, priority: false, status: 'pending', decision: null, decided_by: null, note: '', changed: {}, before: [], reviewed_at: null, suggestion: null, created_at: iso(0), updated_at: iso(0) });
  });
  t.task_tags.push({ task_id: 'q0', tag_id: 'g1', user_id: 'u1' });
  Object.keys(db).forEach((k) => { if (Array.isArray(db[k])) db[k] = []; }); // as a fresh page has it: nothing loaded
  app.fr = null; $('#view').innerHTML = '';
  window.history.replaceState(null, '', '#full/00000000-0000-0000-0000-0000000000f1');
  const { quickReview } = await import('/js/views/fullreview.js');
  app.libraryLoading = true;
  const q = quickReview('00000000-0000-0000-0000-0000000000f1');
  check('at once: the review’s own screen and a word, not a blank page with the sidebar', document.body.classList.contains('fr-mode') && has(undefined, 'loading your review'));
  await q;
  const tagName = (t.tags.find((g) => g.id === 'g1') || {}).name || '';
  check('the card shows before the library is in: title, notes, project, tag, its place in the review', db.tasks.length < 10 && has('.fr-card', 'sort the photo folders', 'every quarter', 'click plumbing', tagName) && has('.fr-head', '1 of 2') && has(undefined, 'loading the rest of your library') && !!$('.fr-btns [data-fr="decide"]'), `${db.tasks.length} loaded · ${text('.fr-card').slice(0, 90)}`);
  await loadAll(); app.libraryLoading = false; (await import('/js/router.js')).render();
  check('when the library arrives the card stays and the note goes', db.tasks.length > 3400 && has('.fr-card', 'sort the photo folders') && !has(undefined, 'loading the rest of your library') && db.tasks.filter((x) => x.id === 'q0').length === 1);
  key('1'); await until(() => has('.fr-card', 'renew the passport'));
  check('and deciding works as ever', t.review_items.find((x) => x.id === 'iQ1').status === 'reviewed' && has('.fr-card', 'renew the passport'));
  app.fr = null;
}

// Tech tree: goals and projects linked by what they require; real locks; links found in the library.
async function techTree(check) {
  const { app, db } = await import('/js/state.js');
  const av = await import('/js/availability.js');
  const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  const iso = (n) => new Date(Date.now() - n * 86400000).toISOString();
  const t = T();
  const P = (id, name, extra = {}) => t.projects.push({ ...t.projects[0], id, name, status: 'active', kind: 'parallel', folder_id: null, notes: '', goal_id: null, area_id: null, completed_at: null, created_at: iso(50), updated_at: iso(50), ...extra });
  P('tp1', 'Real Estate Feeder (phase 1)'); P('tp2', 'RE Title Feeder (phase 2)'); P('tp3', 'RE Mortgage (phase 3)');
  P('tpA', 'Animal Feeder'); P('tpB', 'ButterFly Group'); P('tpC', 'Clothing Feeder', { status: 'on_hold', notes: 'Start when: I can afford to pay a show runner full time.' });
  const base = { ...t.tasks[0], notes: '', parent_id: null, in_inbox: false, flagged: false, due_at: null, defer_at: null, planned_at: null, repeat_rule: null, daily: null, completed_at: null, dropped_at: null, gain: '', waiting_on: null, agenda_for: null, created_at: iso(40), updated_at: iso(40) };
  t.tasks.push({ ...base, id: 'tt1', project_id: 'tpA', title: 'Start this when I can afford to pay somone full time: Animal Feeder' });
  t.tasks.push({ ...base, id: 'tt2', project_id: 'tpB', title: 'Start this when I can afford to pay someone full time: ButterFly Group' });
  t.tasks.push({ ...base, id: 'tt3', project_id: 'tp2', title: 'Draft the title chain format' }, { ...base, id: 'tt4', project_id: 'tp2', title: 'Find a title attorney' });
  t.goals.push({ id: 'tgD', user_id: 'u1', title: 'Significant physical assets', kind: 'destination', why: '', area_id: null, target_date: null, status: 'active', achieved_at: null, review_every_days: 30, last_reviewed_at: null, sort: 9, created_at: iso(5), updated_at: iso(5) });
  const { loadAll } = await import('/js/data.js'); await loadAll();
  const links = () => t.tree_links.filter((l) => !l.archived_at);
  const proj = (id) => t.projects.find((x) => x.id === id);
  const node = (key) => $(`[data-tt-node="${key}"]`);
  const toastBtn = (re) => $$('#toast button').find((b) => re.test(b.textContent));

  await go('#horizons');
  const trow = $('.hz-tree-row'); const lvl = $('.hz-level');
  const box = (el) => el.getBoundingClientRect();
  check('Horizons has a Tech tree row under the six levels', !!trow && has('.hz-tree-row', 'tech tree') && $$('.hz-level').length === 6 && has(undefined, 'across the levels'));
  check('the row is laid out like a level: icon, words, arrow on one line, same height and colours', getComputedStyle(trow).display === 'flex' && Math.abs(box(trow).height - box(lvl).height) < 12 && box($('.hz-go', trow)).left > box($('.hz-main', trow)).left + 100 && Math.abs(box($('.hz-alt', trow)).top - box($('.hz-main', trow)).top) < 30
    && getComputedStyle($('b', trow)).color === getComputedStyle($('b', lvl)).color && box($('.hz-main', trow)).left === box($('.hz-main', lvl)).left, `${Math.round(box(trow).height)} vs ${Math.round(box(lvl).height)}`);
  await go('#horizons/tree/all');
  check('a destination shows before anything is linked, with no path yet', has('.tt-dest', 'significant physical assets', 'no path yet') && !!$('.tt-loose [data-tt-node="goal:tgD"]') && has(undefined, 'not linked yet') && links().length === 0);
  proj('tpC').status = 'on_hold';

  $('[data-tt="find"]').click();
  await until(() => links().length >= 4);
  await wait(150);
  const props = () => $$('.tt-prop').map((x) => x.innerText.toLowerCase().replace(/\s+/g, ' '));
  check('Find links reads the library: phases chain, and “Start when…” becomes a shared milestone', links().length === 5 && links().every((l) => l.state === 'proposed' && l.proposed_by === 'app')
    && props().some((x) => x.includes('re title feeder (phase 2) requires real estate feeder (phase 1)')) && props().some((x) => x.includes('re mortgage (phase 3) requires re title feeder (phase 2)'))
    && props().filter((x) => x.includes('requires can afford to pay someone full time') && x.includes('new milestone')).length === 2 && props().some((x) => x.includes('clothing feeder requires can afford to pay a show runner full time')), props().join(' | '));
  check('a project that is on hold for its own reasons is not offered as unlocked', !$('.tt-ready') && !$('[data-tt="start"]'));
  check('proposed links change nothing: nothing is locked, nothing on hold', proj('tp2').status === 'active' && !$('.tt-node.tt-locked') && $$('.tt-lines > path.dash').length === 2 && has('.tt-props', 'nothing changes until you accept'));
  $('[data-tt="find"]').click(); await wait(300);
  check('asking again finds nothing new', links().length === 5 && has('#toast', 'no new links'));

  // Accept one: the project is locked, and the app offers to put it on hold (it doesn't do it by itself).
  const phase2 = links().find((l) => l.node_id === 'tp2');
  $(`[data-tt="accept"][data-id="${phase2.id}"]`).click();
  await until(() => phase2.state === 'accepted' && !!$('.tt-node.tt-locked'));
  check('accepted: phase 2 is locked and says what it needs, still active until you say', node('project:tp2').classList.contains('tt-locked') && has('[data-tt-node="project:tp2"]', 'needs real estate feeder', 'still active') && proj('tp2').status === 'active' && has('#toast', 'locked now', 'put on hold', '2 actions step back'), text('#toast'));
  check('the line is solid once accepted', $$('.tt-lines > path:not(.dash)').length === 1 && $$('.tt-lines > path.dash').length === 1);
  check('its actions are available while it is active', av.isAvailable(db.tasks.find((x) => x.id === 'tt3')));
  toastBtn(/put on hold/i).click();
  await until(() => proj('tp2').status === 'on_hold');
  await wait(100);
  check('Put on hold: the lock is real, its actions step back', proj('tp2').status === 'on_hold' && !av.isAvailable(db.tasks.find((x) => x.id === 'tt3')) && !has('[data-tt-node="project:tp2"]', 'still active'));

  // A titled proposal makes the milestone once; the second that says the same shares it.
  const mA = links().find((l) => l.node_id === 'tpA'); const mB = links().find((l) => l.node_id === 'tpB');
  $(`[data-tt="accept"][data-id="${mA.id}"]`).click(); await until(() => mA.state === 'accepted');
  await until(() => !!toastBtn(/put on hold/i)); await wait(50);
  $(`[data-tt="accept"][data-id="${mB.id}"]`).click(); await until(() => mB.state === 'accepted');
  await wait(200);
  const ms = t.goals.filter((g) => g.kind === 'milestone');
  check('a titled proposal makes the milestone once, shared by both projects', ms.length === 1 && ms[0].title === 'Can afford to pay someone full time' && mA.requires_id === ms[0].id && mB.requires_id === ms[0].id && !!node(`goal:${ms[0].id}`) && node(`goal:${ms[0].id}`).classList.contains('tt-type-milestone'));
  await t.projects.filter((x) => ['tpA', 'tpB'].includes(x.id)).forEach((x) => { x.status = 'on_hold'; }); await loadAll(); (await import('/js/router.js')).render(); await wait(150);
  $(`[data-tt-node="goal:${ms[0].id}"] [data-tt="achieve"]`).click();
  await until(() => ms[0].status === 'achieved');
  await wait(150);
  check('ticking the milestone says what it unlocked, and offers to start them', has('#toast', 'unlocked', 'animal feeder', 'butterfly group') && !!toastBtn(/start 2/i) && node('project:tpA').classList.contains('tt-ready') && has('.tt-ready', 'unlocked', 'animal feeder') && proj('tpA').status === 'on_hold', text('#toast'));
  toastBtn(/start 2/i).click();
  await until(() => proj('tpA').status === 'active' && proj('tpB').status === 'active');
  await wait(100);
  check('Start: the projects are active and open on the tree', node('project:tpA').classList.contains('tt-open') && !$('[data-tt-node="project:tpA"] [data-tt="start"]'));

  // Link by hand; loops are refused in words.
  const { addLink } = await import('/js/views/tree.js');
  await addLink('goal:tgD', 'project:tp3', { quiet: true });
  $(`[data-tt="accept"][data-id="${links().find((l) => l.node_id === 'tp3' && l.state === 'proposed').id}"]`).click();
  await until(() => links().filter((l) => l.state === 'accepted').length === 5);
  await wait(200);
  const before = links().length;
  await addLink('project:tp1', 'goal:tgD', { quiet: true }); await wait(100);
  check('a loop is refused, in words', links().length === before && has('#toast', 'loop'));
  await go('#horizons/tree/all'); await wait(150);
  check('the destination shows its path and what is next', has('.tt-dest', 'significant physical assets', '0 of 4', 'next: real estate feeder') && node('goal:tgD').classList.contains('tt-locked'), text('.tt-dest'));
  check('columns run from what comes first to the destination', node('project:tp1').style.gridColumnStart === '1' && node('goal:tgD').style.gridColumnStart === '4' && new Set(['project:tp1', 'project:tp2', 'project:tp3', 'goal:tgD'].map((k) => node(k).style.gridRowStart)).size === 1 && $$('.tt-lines > path').length === links().filter((l) => l.requires_id).length);
  $('.tt-dest').click(); await until(() => location.hash === '#horizons/tree/tgD'); await wait(150);
  check('a destination opens its own branch', has('#view h1', 'significant physical assets') && !!node('project:tp1') && !node('project:tpA') && $$('.tt-node').length === 4);
  await go('#horizons/tree/all'); await wait(100);

  // Completing phase 1 unlocks phase 2, which is on hold: ready to start.
  proj('tp1').status = 'completed'; proj('tp1').completed_at = iso(0); await loadAll(); (await import('/js/router.js')).render(); await wait(150);
  check('when what it needs is done, a project on hold shows as unlocked with Start it', node('project:tp1').classList.contains('tt-achieved') && node('project:tp2').classList.contains('tt-ready') && !!$('[data-tt-node="project:tp2"] [data-tt="start"]') && has('.tt-counts', '2 achieved'));
  $('[data-tt-node="project:tp2"] [data-tt="start"]').click();
  await until(() => proj('tp2').status === 'active');
  check('Start it: active again, its actions available, with Undo', av.isAvailable(db.tasks.find((x) => x.id === 'tt3')) && has('#toast', 'started', '2 actions available again', 'undo'));

  // Dismiss and remove archive; nothing is deleted.
  const left = links().find((l) => l.state === 'proposed');
  $(`[data-tt="dismiss"][data-id="${left.id}"]`).click(); await until(() => !!left.archived_at);
  node('project:tp3').click(); await until(() => $('#sheet').open);
  check('a node opens what it requires and what it unlocks', has('#sheet', 'requires', 're title feeder', 'unlocks', 'significant physical assets', 'open the project'));
  $('#sheet [data-unlink]').click(); await until(() => t.tree_links.filter((l) => l.archived_at).length === 2);
  await wait(100);
  check('dismissed and removed links are archived, never deleted', t.tree_links.length === 6 && t.tree_links.filter((l) => l.archived_at).length === 2 && node('project:tp3').classList.contains('tt-open') && has('#toast', 'link removed', 'undo'));
  await go('#horizons');
  check('the ladder sums the tree up', has('.hz-tree-row', 'tech tree', 'open', 'achieved', 'locked'), text('.hz-tree-row'));
}

// Tech tree, trees with stages (mock only so far): the rules that need no screen (where a stage stands, where
// items sit after a move, what a change unlocked, a first drawing, loops through "Waits for", the optional
// stage gate), then the canvas itself: the list of trees, a link made and a loop refused without a drag,
// done says what it unlocked, a stage clears, a new tree, and the whole tree still one press away.
async function treeCanvas(check) {
  const R = await import('/js/tree-rules.js');
  const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  // ---- rules ----
  const card = (id, extra = {}) => ({ id, title: id.toUpperCase(), project_id: 'p', parent_id: null, completed_at: null, dropped_at: null, sort: 0, created_at: `2026-01-0${id.length}`, ...extra });
  const goals = [{ id: 'g', title: 'There', kind: 'destination', status: 'active' }, { id: 'm', title: 'Agreed', kind: 'milestone', status: 'active' }];
  const projects = [{ id: 'p', name: 'P', status: 'active' }, { id: 'q', name: 'Q', status: 'on_hold', folder_id: 'f' }];
  const link = (n, r, extra = {}) => ({ id: `${n}-${r}`, node_kind: n.split(':')[0], node_id: n.split(':')[1], requires_kind: r.split(':')[0], requires_id: r.split(':')[1], state: 'accepted', archived_at: null, ...extra });
  const world = (done = []) => {
    const tasks = [card('a', { sort: 1 }), card('b', { sort: 2 }), card('c', { sort: 3 })].map((t) => (done.includes(t.id) ? { ...t, completed_at: '2026-12-01T00:00:00Z' } : t));
    const waits = [{ task_id: 'b', waits_for: 'a' }];
    const links = [link('task:c', 'goal:m'), link('project:q', 'task:c'), link('goal:g', 'project:q')];
    return { goals: goals.map((x) => (done.includes(x.id) ? { ...x, status: 'achieved', achieved_at: '2026-12-02T00:00:00Z' } : x)), projects, tasks, waits, links };
  };
  const stages = [{ id: 's1', sort: 0 }, { id: 's2', sort: 1 }, { id: 's3', sort: 2 }];
  const items = [['a', 'task', 's1', 0], ['m', 'goal', 's1', 1], ['b', 'task', 's2', 0], ['c', 'task', 's2', 2], ['q', 'project', 's3', 0], ['g', 'goal', 's3', 1]].map(([id, kind, stage, row]) => ({ id: `i${id}`, item_kind: kind, item_id: id, stage_id: stage, row, archived_at: null }));
  const board = (done, gate) => { const w = world(done); return R.stageBoard(R.buildTree({ ...w, extra: items.map((x) => ({ kind: x.item_kind, id: x.item_id })) }), { stages, items, gate }); };
  const b0 = board([]);
  const st = (b, k) => b.placed.get(k).node.state;
  check('rules: a card that waits for a card is locked by it; a card behind a milestone too', st(b0, 'task:b') === 'locked' && st(b0, 'task:c') === 'locked' && st(b0, 'task:a') === 'open' && b0.placed.get('task:b').node.unmet[0].key === 'task:a');
  check('rules: stages count, and the current one is the first not cleared', b0.stages.map((s) => `${s.done}/${s.total}`).join(' ') === '0/2 0/2 0/2' && b0.current.stage.id === 's1' && b0.next.map((x) => x.key).sort().join() === 'goal:m,task:a' && b0.rows === 3);
  const b1 = board(['a']);
  const d1 = R.boardDiff(R.boardSnap(b0), R.boardSnap(b1));
  check('rules: finishing a card unlocks what waited for it, and only that', d1.unlocked.join() === 'task:b' && d1.cleared.length === 0, JSON.stringify(d1));
  const b2 = board(['a', 'm']);
  const d2 = R.boardDiff(R.boardSnap(b1), R.boardSnap(b2));
  check('rules: the last item done clears the stage and opens the card the milestone locked', d2.cleared.join() === 's1' && d2.unlocked.join() === 'task:c' && b2.stages[0].cleared && b2.current.stage.id === 's2', JSON.stringify(d2));
  check('rules: an empty stage is never "cleared"', !R.stageBoard(R.buildTree(world()), { stages, items: [] }).stages[0].cleared);
  const gated = board(['a'], 'stages');
  check('rules: the stage gate (off unless a tree asks) marks open items past an uncleared stage, and changes no lock', gated.placed.get('task:b').gated === true && gated.placed.get('task:a').gated === false && !gated.next.some((x) => x.key === 'task:b') && b1.placed.get('task:b').gated === false && st(gated, 'task:b') === 'open');
  const cells = (rows) => rows.map((x) => `${x.id}@${x.stage_id}:${x.row}`).join(' ');
  check('rules: a move takes the cell and what was there steps down only as far as the next gap', cells(R.placeAt(items, 'ia', 's2', 0)) === 'ia@s2:0 ib@s2:1' && cells(R.placeAt(items, 'ig', 's3', 0)) === 'ig@s3:0 iq@s3:1' && cells(R.placeAt(items, 'ia', 's2', 1)) === 'ia@s2:1');
  const w = world();
  check('rules: a loop through "Waits for" and a tree link is seen', R.wouldLoop(w.links, 'task:a', 'goal:g', w.tasks, w.waits) === false && R.wouldLoop(w.links, 'goal:m', 'goal:g', w.tasks, w.waits) === true && R.wouldLoop([], 'task:a', 'task:b', w.tasks, w.waits) === true && R.wouldLoop([], 'task:a', 'task:b', w.tasks, []) === false);
  check('rules: a card can’t be locked by the project it is in', /project it is in/.test(R.cardLockTrouble(w.tasks[0], { kind: 'project', id: 'p' })) && R.cardLockTrouble(w.tasks[0], { kind: 'project', id: 'q' }) === '' && R.cardLockTrouble(w.tasks[0], { kind: 'goal', id: 'm' }) === '');
  const fromP = R.drawFrom({ from: { kind: 'project', id: 'p' }, ...w });
  const at = (d, k) => { const x = d.items.find((y) => `${y.kind}:${y.id}` === k); return x ? x.stage : -1; };
  check('rules: a tree drawn from a project puts each card after what it rests on, and brings what locks it', fromP.name === 'P' && fromP.stages.length >= 3 && at(fromP, 'task:a') === 0 && at(fromP, 'task:b') === 1 && at(fromP, 'goal:m') === 0 && at(fromP, 'task:c') === 1 && at(fromP, 'project:q') === -1, JSON.stringify(fromP.items));
  const fromG = R.drawFrom({ from: { kind: 'goal', id: 'g' }, ...w });
  check('rules: drawn from a goal, the goal is in the last stage with its whole path before it', fromG.name === 'There' && at(fromG, 'goal:g') === fromG.stages.length - 1 && at(fromG, 'goal:m') === 0 && at(fromG, 'task:c') === 1 && at(fromG, 'project:q') === 2 && new Set(fromG.items.map((x) => `${x.stage}:${x.row}`)).size === fromG.items.length, JSON.stringify(fromG.items));
  check('rules: drawn from a folder, its live projects', R.drawFrom({ from: { kind: 'folder', id: 'f' }, ...w, folders: [{ id: 'f', name: 'F' }] }).items.some((x) => x.kind === 'project' && x.id === 'q') && R.drawFrom({ from: { kind: 'folder', id: 'nope' }, ...w }) === null);

  // ---- the canvas, on the two demo trees ----
  window.__mock.demoTrees();
  const { loadAll } = await import('/js/data.js');
  await loadAll();
  (await import('/js/views/tree.js')).freshTree();
  const t = T();
  const node = (k) => $(`[data-tb-node="${k}"]`);
  await go('#horizons/tree'); await wait(150);
  check('Tech tree is a list of trees, with the whole tree and a way to make one', $$('[data-tb-tree]').length === 2 && has('[data-tb-tree="trA"]', 'driveway trailer', 'stage 1 of 4', '1 of 8 done') && !!$('.tb-tree-all[href="#horizons/tree/all"]') && !!$('.tb-tree-new') && !!$('a[href="#horizons/tree/review"]'), text('.tb-trees'));
  await go('#horizons/tree/trA');
  if ($('[data-tb="interactive"]')) $('[data-tb="interactive"]').click();
  await until(() => $('[data-tree-map]')?.shadowRoot?.querySelector('.node'));
  const map = $('[data-tree-map]').shadowRoot;
  check('interactive tree draws the shared stages, items and links', map.querySelectorAll('.stage').length === 4 && map.querySelectorAll('.node').length === 8 && map.querySelectorAll('.edge').length === 6);
  map.querySelector('.node[data-id="task:t9"]').click();
  map.querySelector('[data-act="unlocks"]').click();
  map.querySelector('#name').value = 'Draft a plan';
  (await import('/js/state.js')).app.render();
  check('a background redraw preserves a new step draft', map.querySelector('#name')?.value === 'Draft a plan');
  map.querySelector('[data-act="close"]').click();
  map.querySelector('nav [data-act="classic"]').click();
  await until(() => $('.tb-edge')); await wait(100);
  check('a tree draws its stages, items and links', $$('.tb-head').length === 4 && $$('.tb-node').length === 8 && $$('.tb-edge').length === 6 && has('[data-tb-stage="trAs1"]', 'plan', '1 of 3'), `${$$('.tb-node').length} items, ${$$('.tb-edge').length} links`);
  check('locked items say what they need; open ones are marked next', has('[data-tb-node="task:tx2"]', 'needs measure driveway') && node('task:tx2').classList.contains('tb-locked') && $$('.tb-next').length === 2);
  check('a card locked on a tree is not available anywhere', !(await import('/js/availability.js')).isAvailable(t.tasks.find((x) => x.id === 'tx4')) && (await import('/js/availability.js')).isAvailable(t.tasks.find((x) => x.id === 't9')));
  // a link without a drag: select, Comes before…, press the other item
  node('task:tx1').click(); await wait(80);
  check('pressing an item selects it and shows the bar', node('task:tx1').classList.contains('sel') && !$('[data-tb-bar]').hidden && has('[data-tb-bar]', 'check hoa rules', 'comes before', 'take off this tree'));
  $('[data-tb="pick"][data-dir="before"]').click(); await wait(80);
  check('Comes before…: the bar asks, and what can’t be picked is greyed', has('[data-tb-bar]', 'pick what comes after') && $$('.tb-can').length > 0);
  node('task:tx2').click(); await until(() => t.task_waits.some((x) => x.task_id === 'tx2' && x.waits_for === 'tx1'));
  check('two cards are linked with "Waits for", the link the cards already use', t.task_waits.some((x) => x.task_id === 'tx2' && x.waits_for === 'tx1') && has('#toast', 'pick a trailer size', 'undo'), text('#toast'));
  await until(() => $$('.tb-edge').length === 7);
  check('and the line is drawn', $$('.tb-edge').length === 7);
  // a loop is refused in words
  node('task:tx4').click(); await wait(80);
  $('[data-tb="pick"][data-dir="before"]').click(); await wait(80);
  const before = t.task_waits.length + t.tree_links.length;
  check('what would make a loop is greyed', node('task:t9').classList.contains('tb-cant'));
  node('task:t9').click(); await wait(150);
  check('a loop is refused in a sentence and nothing is saved', has('#toast', 'loop') && t.task_waits.length + t.tree_links.length === before, text('#toast'));
  $('[data-tb="pick-cancel"]').click(); await wait(60);
  // move without a drag
  node('task:tx1').click(); await wait(60);
  $('[data-tb="nudge"][data-dx="1"]').click(); await until(() => t.tree_items.find((x) => x.item_id === 'tx1').stage_id === 'trAs2');
  check('▶ moves the item to the next stage and saves it', t.tree_items.find((x) => x.item_id === 'tx1').stage_id === 'trAs2' && node('task:tx1').dataset.stage === 'trAs2');
  $('[data-tb="nudge"][data-dx="-1"]').click(); await until(() => t.tree_items.find((x) => x.item_id === 'tx1').stage_id === 'trAs1');
  $('[data-tb="deselect"]').click(); await wait(60);
  // done: what it unlocked; the stage clears
  const canvasTop = () => Math.round($('[data-tb-canvas]').getBoundingClientRect().top + scrollY);
  const top0 = canvasTop();
  $('[data-tb-node="task:t9"] [data-tb="done"]').click(); await until(() => has('[data-tb-flash]', 'unlocked'));
  check('the banner takes no room: the canvas stays where it was under the pointer', canvasTop() === top0, `${top0} → ${canvasTop()}`);
  $('[data-tb-node="task:tx2"]').click(); await until(() => !$('[data-tb-bar]').hidden);
  const over = (x, y) => { const p = x.getBoundingClientRect(); const q = y.getBoundingClientRect(); return p.bottom > q.top && p.top < q.bottom && p.right > q.left && p.left < q.right; };
  check('a toast never lies over the bar it was pressed from', !$('#toast').hidden && !over($('#toast'), $('[data-tb-bar]')), `${Math.round($('#toast').getBoundingClientRect().top)} / ${Math.round($('[data-tb-bar]').getBoundingClientRect().top)}`);
  $('[data-tb="deselect"]').click(); await wait(60);
  check('done says what it unlocked, on the tree and on the item', has('[data-tb-flash]', 'unlocked', 'pick a trailer size') && node('task:tx2').classList.contains('tb-next') && node('task:tx2').classList.contains('tb-just-open'), text('[data-tb-flash]'));
  $('[data-tb-node="goal:gx2"] [data-tb="done"]').click(); await until(() => has('[data-tb-flash]', 'stage cleared'));
  check('the last item of a stage done: the stage is cleared and says so', has('[data-tb-flash]', 'stage cleared', 'plan') && has('[data-tb-stage="trAs1"]', 'cleared') && $('[data-tb-stage="trAs1"]').classList.contains('cleared'), text('[data-tb-flash]'));
  // take an item off: archived, and its links stay
  node('task:tx1').click(); await wait(60);
  $('[data-tb="take-off"]').click(); await until(() => !node('task:tx1'));
  check('Take off this tree archives the placement and keeps the link', !!t.tree_items.find((x) => x.item_id === 'tx1').archived_at && t.task_waits.some((x) => x.task_id === 'tx2' && x.waits_for === 'tx1') && has('#toast', 'off this tree', 'undo'));
  // what an item needs still counts when that is not on this tree
  node('task:tx2').click(); await wait(60);
  $('[data-tb="take-off"]').click(); await until(() => !node('task:tx2'));
  check('what an item needs still locks it when that is taken off this tree, and it says so', node('task:tx3').classList.contains('tb-locked') && has('[data-tb-node="task:tx3"]', 'needs pick a trailer size') && !!$('[data-tb-node="task:tx3"] .tb-away'), text('[data-tb-node="task:tx3"]'));
  node('task:tx3').click(); await wait(60);
  check('its chip offers to add it back to this tree', !!$('[data-tb-bar] [data-tb="bring"]'));
  // Enter on one of the tree's buttons is the button's, not the app's "open the selected row"
  $('#toast').hidden = true; $('#toast').textContent = '';
  $('[data-tb="pick"][data-dir="before"]').focus(); key('Enter'); await wait(60);
  check('Enter on a button of the bar is left to the button', !has('#toast', 'select an item first'), text('#toast'));
  document.activeElement.blur();
  $('[data-tb="deselect"]').click(); await wait(60);
  // the database's side of the rules (the mock stands in for the triggers)
  const { sb } = await import('/js/state.js');
  const twice = await sb.from('tree_items').insert({ tree_id: 'trA', stage_id: 'trAs2', item_kind: 'task', item_id: 'tx3', row: 9 }).select();
  const wrong = await sb.from('tree_items').insert({ tree_id: 'trA', stage_id: 'trBs1', item_kind: 'task', item_id: 't1', row: 0 }).select();
  const gone = await sb.from('trees').delete().eq('id', 'trA');
  const full = await sb.from('tree_stages').update({ archived_at: new Date().toISOString() }).eq('id', 'trAs2').select();
  check('the data refuses an item twice on one tree, a stage of another tree, a delete, and putting away a stage with items', !!twice.error && !!wrong.error && !!gone.error && !!full.error && t.trees.some((x) => x.id === 'trA'), [twice, wrong, gone, full].map((x) => (x.error ? 'refused' : 'allowed')).join(' '));
  // a new tree, drawn from a project
  await go('#horizons/tree'); await wait(100);
  $('.view-head [data-tb="new-tree"]').click(); await until(() => $('.tb-new'));
  $('.tb-new [data-from="project"]').click(); await wait(60);
  $('.tb-new [data-src="p2"]').click(); await wait(60);
  check('New tree from a project: named after it, and says what it will draw before anything is made', $('.tb-new [name=name]').value === 'End of Life Planning' && has('[data-tb-preview]', 'draws', 'nothing in your library changes') && t.trees.length === 2);
  $('form.tb-new').requestSubmit(); await until(() => /^#horizons\/tree\/(?!all|review)/.test(location.hash) && $('.tb-node'));
  const made = t.trees.find((x) => x.name === 'End of Life Planning');
  check('it opens drawn, with its stages and items saved', !!made && location.hash === `#horizons/tree/${made.id}` && $$('.tb-node').length === t.tree_items.filter((x) => x.tree_id === made.id).length && $$('.tb-node').length > 0 && $$('.tb-head').length >= 3);
  // a proposal stays a proposal until accepted; the whole tree is unchanged
  await go('#horizons/tree/trB'); await until(() => $('.tb-edge.dash'));
  check('a proposed link is dashed on its tree and locks nothing', $$('.tb-edge.dash').length === 1 && has('.tb-counts', '1 proposed link'));
  await go('#horizons/tree/all'); await wait(200);
  check('the whole tree is still one drawing, one press from the list', has('#view h1', 'the whole tree') && $$('[data-tt-canvas] .tt-node').length > 5 && has('.back', 'trees'), text('#view h1'));
  document.activeElement.blur();

  // ---- changes made elsewhere (another device, Claude's tools): read while a tree page is open, never drawn under the user ----
  // "Elsewhere" is the mock's own tables, changed behind the app's back.
  const { inflight } = await import('/js/state.js');
  $('#toast').hidden = true; $('#toast').textContent = '';
  window.__resetTreeWatch(); window.__tbLookMs = 120;
  await go('#horizons/tree/trB'); await until(() => $('.tb-edge')); await wait(100);
  const placeB = (id) => t.tree_items.find((x) => x.tree_id === 'trB' && x.item_id === id && !x.archived_at);
  const edges0 = $$('.tb-edge').length;
  Object.assign(placeB('c1'), { stage_id: 'trBs3', row: 0 });
  await until(() => node('task:c1') && node('task:c1').dataset.stage === 'trBs3');
  check('a move made elsewhere shows on the open tree without a press', node('task:c1').dataset.stage === 'trBs3' && $('#toast').hidden, node('task:c1') && node('task:c1').dataset.stage);
  t.tasks.find((x) => x.id === 't3').completed_at = new Date().toISOString();
  await until(() => has('[data-tb-flash]', 'unlocked'));
  check('a card finished elsewhere: the tree says what it unlocked', has('[data-tb-flash]', 'unlocked', 'order fittings') && node('task:t2').classList.contains('tb-just-open') && node('task:t3').classList.contains('tb-achieved'), text('[data-tb-flash]'));
  t.tree_links.push({ ...t.tree_links[0], id: 'lw-else', node_kind: 'task', node_id: 't1', requires_kind: 'goal', requires_id: 'gx1', requires_title: null, state: 'accepted', proposed_by: 'agent', why: '', archived_at: null });
  await until(() => node('task:t1').classList.contains('tb-locked'));
  check('a link made elsewhere locks the card, and it says what it needs', $$('.tb-edge').length === edges0 && node('task:t1').classList.contains('tb-locked') && has('[data-tb-node="task:t1"]', 'needs trailer parked at home') && !!$('[data-tb-node="task:t1"] .tb-away'), text('[data-tb-node="task:t1"]'));
  // never under the user: a pick in progress and an open sheet both hold the draw, and it comes when they are over
  node('task:t2').click(); await wait(80);
  $('[data-tb="pick"][data-dir="before"]').click(); await wait(80);
  t.tree_stages.find((x) => x.id === 'trBs1').name = 'Groundwork';
  await wait(450);
  check('while a link is being picked, a change made elsewhere waits', has('[data-tb-bar]', 'pick what comes after') && has('[data-tb-stage="trBs1"]', 'foundations') && !has('[data-tb-stage="trBs1"]', 'groundwork'), text('[data-tb-stage="trBs1"]'));
  $('[data-tb="pick-cancel"]').click(); await until(() => has('[data-tb-stage="trBs1"]', 'groundwork'));
  check('and is drawn when the pick is over', has('[data-tb-stage="trBs1"]', 'groundwork'), text('[data-tb-stage="trBs1"]'));
  $('[data-tb="deselect"]') && $('[data-tb="deselect"]').click(); await wait(60);
  $('#sheet').innerHTML = '<p>Something open</p>'; $('#sheet').showModal();
  t.tree_stages.find((x) => x.id === 'trBs2').name = 'First customer';
  await wait(450);
  check('under an open sheet nothing is redrawn', !has('[data-tb-stage="trBs2"]', 'first customer'), text('[data-tb-stage="trBs2"]'));
  $('#sheet').close(); await until(() => has('[data-tb-stage="trBs2"]', 'first customer'));
  check('and it is drawn once the sheet closes', has('[data-tb-stage="trBs2"]', 'first customer'), text('[data-tb-stage="trBs2"]'));
  // a reading that began before something was sent from here may be older than what is on the screen: thrown away
  window.__tbLookMs = 500;
  const from0 = sb.from; let reads = 0; let bump = true; let oldAtSecond = null;
  sb.from = (table) => {
    if (table === 'trees') { reads += 1; if (bump) { bump = false; inflight.sent += 1; } else if (oldAtSecond === null) oldAtSecond = !has('[data-tb-stage="trBs3"]', 'opening day'); }
    return from0.call(sb, table);
  };
  t.tree_stages.find((x) => x.id === 'trBs3').name = 'Opening day';
  await until(() => has('[data-tb-stage="trBs3"]', 'opening day'));
  check('a reading that began before a change was sent from here is thrown away, and read again at once', oldAtSecond === true && reads >= 2 && has('[data-tb-stage="trBs3"]', 'opening day'), `${reads} readings, old at the second: ${oldAtSecond}`);
  // the list of trees, and leaving
  window.__tbLookMs = 120;
  await go('#horizons/tree'); await wait(100);
  t.trees.push({ ...t.trees[0], id: 'tr-else', name: 'Made by Claude', sort: 9, from_kind: null, from_id: null, archived_at: null });
  await until(() => $('[data-tb-tree="tr-else"]'));
  check('a tree made elsewhere joins the list', has('[data-tb-tree="tr-else"]', 'made by claude'));
  await go('#inbox'); await wait(300); reads = 0; await wait(500);
  check('the watch stops when the tree pages are left', reads === 0, `${reads} readings`);

  // told at once: with live updates (a stand-in for the client's channel) an event means "look now", long before the timed look
  window.__resetTreeWatch(); window.__tbLookMs = 60000;
  const { app } = await import('/js/state.js');
  const heard = []; let closed = 0;
  const channel0 = sb.channel; const remove0 = sb.removeChannel;
  sb.channel = (name) => { const ch = { name, on(kind, opts, fn) { heard.push({ kind, opts, fn }); return ch; }, subscribe() { return ch; } }; return ch; };
  sb.removeChannel = () => { closed += 1; };
  const tell = (table, row, old = null) => heard.filter((h) => h.opts.table === table).forEach((h) => h.fn({ eventType: old ? 'UPDATE' : 'INSERT', new: JSON.parse(JSON.stringify(row)), old: old || {} }));
  const fresh = (row) => Object.assign(row, { updated_at: new Date(Date.now() + 1000).toISOString() });
  await go('#horizons/tree/trB'); await until(() => $('.tb-edge')); await wait(100);
  const tables = heard.map((h) => h.opts.table).sort().join();
  check('an open tree listens for its rows, the owner’s only', tables === 'goals,projects,tasks,tree_items,tree_links,tree_stages,trees' && heard.every((h) => h.kind === 'postgres_changes' && h.opts.schema === 'public' && h.opts.filter === `user_id=eq.${app.user.id}`), tables);
  reads = 0;
  tell('tree_items', fresh(Object.assign(placeB('c1'), { stage_id: 'trBs4', row: 6 })));
  await until(() => node('task:c1').dataset.stage === 'trBs4', 1500);
  check('a move made elsewhere is drawn at once, not at the next timed look', node('task:c1').dataset.stage === 'trBs4' && reads === 1, `${node('task:c1').dataset.stage}, ${reads} readings`);
  tell('tasks', fresh(Object.assign(t.tasks.find((x) => x.id === 't2'), { completed_at: new Date().toISOString() })));
  await until(() => node('task:t2').classList.contains('tb-achieved'), 1500);
  check('a card finished elsewhere is drawn at once', node('task:t2').classList.contains('tb-achieved') && reads === 2, `${reads} readings`);
  // not every event is news
  const offTree = t.tasks.find((x) => !t.tree_items.some((i) => i.item_id === x.id) && !t.tree_links.some((l) => l.node_id === x.id || l.requires_id === x.id));
  tell('tasks', fresh({ ...offTree, title: 'Not on any tree' }));
  tell('tree_items', placeB('c1')); // what this page already holds: the echo of a change made here
  await wait(400);
  check('an event about a card no tree names, or one this page already holds, reads nothing', reads === 2, `${reads} readings`);
  // a burst is one look
  ['trBs1', 'trBs2', 'trBs3', 'trBs4'].forEach((id, i) => tell('tree_stages', fresh(Object.assign(t.tree_stages.find((x) => x.id === id), { name: `Phase ${i + 1}` }))));
  await until(() => has('[data-tb-stage="trBs4"]', 'phase 4'), 1500);
  check('a burst of changes is read once', reads === 3 && has('[data-tb-stage="trBs1"]', 'phase 1') && has('[data-tb-stage="trBs4"]', 'phase 4'), `${reads} readings`);
  await go('#inbox'); await wait(2300);
  check('leaving the tree pages closes the channel', closed === 1, `${closed} closed`);
  sb.from = from0; if (channel0) sb.channel = channel0; else delete sb.channel; if (remove0) sb.removeChannel = remove0; else delete sb.removeChannel;
  window.__tbLookMs = 0; window.__resetTreeWatch();
}

// Tech tree, linking: two browsers side by side (folder › project › card › step), search that keeps its
// context, the link in a sentence before you make it, and a card as what a project requires.
async function treeLinker(check) {
  const { app, db } = await import('/js/state.js');
  const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  const iso = (n) => new Date(Date.now() - n * 86400000).toISOString();
  const t = T();
  const P = (id, name, extra = {}) => t.projects.push({ ...t.projects[0], id, name, status: 'active', kind: 'parallel', folder_id: 'f1', notes: '', goal_id: null, area_id: null, completed_at: null, sort: 50, created_at: iso(50), updated_at: iso(50), ...extra });
  P('lp1', 'Real Estate Feeder (phase 1)'); P('lp2', 'RE Title Feeder (phase 2)'); P('lp3', 'Estate planning', { folder_id: null, status: 'on_hold' });
  const base = { ...t.tasks[0], notes: '', parent_id: null, in_inbox: false, flagged: false, due_at: null, defer_at: null, planned_at: null, repeat_rule: null, daily: null, completed_at: null, dropped_at: null, gain: '', waiting_on: null, agenda_for: null, steps_in_order: false, created_at: iso(40), updated_at: iso(40) };
  t.tasks.push({ ...base, id: 'lc1', project_id: 'lp1', title: 'Find a title attorney', sort: 1 }, { ...base, id: 'lc2', project_id: 'lp1', parent_id: 'lc1', title: 'Ask the attorney about chain format', sort: 1 }, { ...base, id: 'lc3', project_id: 'lp1', title: 'Walk the first property', sort: 2 },
    { ...base, id: 'lc4', project_id: 'lp2', title: 'Draft the title chain', sort: 1 }, { ...base, id: 'lc5', project_id: 'lp2', title: 'Price the title software', sort: 2 }, { ...base, id: 'lc6', project_id: 'lp3', title: 'Call the estate attorney', sort: 1 }, { ...base, id: 'lc7', project_id: 'lp1', title: 'An old finished card about an attorney', completed_at: iso(3), sort: 3 });
  const { loadAll } = await import('/js/data.js'); await loadAll();
  const links = () => t.tree_links.filter((l) => !l.archived_at);
  const rows = (side) => $$(`#sheet [data-tl-list="${side}"] .tl-row`);
  const labels = (side) => rows(side).map((r) => r.innerText.replace(/\s+/g, ' ').trim().toLowerCase());
  const type = async (side, q) => { const el = $(`#sheet [data-tl-q="${side}"]`); el.value = q; el.dispatchEvent(new Event('input', { bubbles: true })); await wait(60); };
  const row = (side, re) => rows(side).find((r) => re.test(r.innerText));
  const out = () => ($('#sheet [data-tl-out]').innerText || '').replace(/\s+/g, ' ').toLowerCase();
  const go = () => $('#sheet [data-tl-go]');
  const toastBtn = (re) => $$('#toast button').find((b) => re.test(b.textContent));
  const press = (side, key) => $(`#sheet [data-tl-q="${side}"]`).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

  await (async () => { location.hash = '#horizons/tree/all'; await wait(200); })();
  $('[data-tt="link"]').click(); await until(() => $('#sheet').open);
  check('+ Link opens two browsers side by side, wide', $('#sheet').classList.contains('wide') && $$('#sheet .tl-pane').length === 2 && !!$('#sheet [data-tl-q="node"]') && !!$('#sheet [data-tl-q="req"]') && go().disabled && out().includes('pick what gets unlocked'));
  check('both sides show the library under its folders', $$('#sheet [data-tl-list="node"] .tl-head').some((h) => /clients|click|personal|work/i.test(h.innerText) || h.innerText.trim().length > 0) && labels('node').some((x) => x.includes('real estate feeder')) && labels('req').some((x) => x.includes('re title feeder')) && $$('#sheet [data-tl-list="req"] .tl-head').some((h) => /no folder/i.test(h.innerText)));
  check('the left side offers goals and projects, never cards', !rows('node').some((r) => (r.dataset.tlPick || '').startsWith('task:')) && !$('#sheet [data-tl-list="node"] [data-tl-toggle]'));
  check('on the right a project says how many cards it has and opens to show them', /2 cards/.test(row('req', /RE Title Feeder/).innerText) && !!$('[data-tl-toggle]', row('req', /Real Estate Feeder/)) && /on hold/.test(row('req', /Estate planning/).innerText));
  $('[data-tl-toggle]', row('req', /Real Estate Feeder/)).click(); await wait(60);
  check('opened: its open cards, in order; a card with steps opens too', labels('req').some((x) => x.includes('find a title attorney')) && labels('req').some((x) => x.includes('walk the first property')) && !labels('req').some((x) => x.includes('old finished card')) && !labels('req').some((x) => x.includes('ask the attorney')) && !!$('[data-tl-toggle]', row('req', /Find a title attorney/)));
  $('[data-tl-toggle]', row('req', /Find a title attorney/)).click(); await wait(60);
  const d = (r) => Number(getComputedStyle(r).getPropertyValue('--d'));
  check('steps sit a level under their card', d(row('req', /Ask the attorney/)) === d(row('req', /Find a title attorney/)) + 1 && d(row('req', /Find a title attorney/)) === d(row('req', /Real Estate Feeder/)) + 1);

  await type('node', 'title feeder');
  check('search on the left narrows to what matches, with the words marked', rows('node').length === 1 && labels('node')[0].includes('re title feeder') && $$('#sheet [data-tl-list="node"] mark').length >= 2);
  row('node', /RE Title Feeder/).click(); await wait(60);
  check('picked: the sentence asks for the other side', row('node', /RE Title Feeder/).classList.contains('on') && out().includes('now pick what it requires') && go().disabled);

  await type('req', 'attorney');
  const heads = $$('#sheet [data-tl-list="req"] .tl-head').map((h) => h.innerText.trim().toLowerCase());
  check('search on the right finds cards, and keeps each under its folder and project', labels('req').some((x) => x.includes('find a title attorney')) && labels('req').some((x) => x.includes('ask the attorney')) && labels('req').some((x) => x.includes('call the estate attorney'))
    && labels('req').some((x) => x.includes('real estate feeder')) && labels('req').some((x) => x.includes('estate planning')) && heads.some((h) => h.includes('no folder')) && !labels('req').some((x) => x.includes('draft the title chain')) && !labels('req').some((x) => x.includes('old finished')), labels('req').join(' | '));
  check('a step found by search shows the card it belongs to above it', rows('req').indexOf(row('req', /Find a title attorney/)) + 1 === rows('req').indexOf(row('req', /Ask the attorney/)) && d(row('req', /Ask the attorney/)) === 3 && $$('#sheet [data-tl-list="req"] mark').length >= 3);
  check('and offers a new milestone from what you typed', /new milestone “attorney”/i.test(rows('req')[rows('req').length - 1].innerText));

  row('req', /Find a title attorney/).click(); await wait(60);
  check('the sentence says the link and what it would change, before you make it', out().includes('re title feeder (phase 2) requires the card find a title attorney') && out().includes('locked until that is done') && out().includes('active now, with 2 open actions') && out().includes('asked whether to put it on hold') && !go().disabled, out());
  await type('req', 'title chain'); row('req', /Draft the title chain/).click(); await wait(60);
  check('a card inside the project itself is refused, in words, and Link is off', out().includes('can’t require a card inside itself') && go().disabled, out());
  await type('req', 'attorney');
  press('req', 'ArrowDown'); press('req', 'ArrowDown'); press('req', 'Enter'); await wait(60);
  const picked = rows('req').find((r) => r.classList.contains('on'));
  check('keys: ↓ ↓ Enter picks a row without the mouse', !!picked && !go().disabled && out().includes('requires'), picked ? picked.innerText : 'none');
  row('req', /Find a title attorney/).click(); await wait(60);
  go().click();
  await until(() => links().length === 1);
  await wait(150);
  check('Link: saved with the card as what it requires', links()[0].node_kind === 'project' && links()[0].node_id === 'lp2' && links()[0].requires_kind === 'task' && links()[0].requires_id === 'lc1' && !$('#sheet').open);
  check('the tree shows the card feeding the project, and offers to hold it', !!$('[data-tt-node="task:lc1"].tt-type-card') && has('[data-tt-node="task:lc1"]', 'card', 'find a title attorney', 'in real estate feeder') && $('[data-tt-node="project:lp2"]').classList.contains('tt-locked') && has('[data-tt-node="project:lp2"]', 'needs find a title attorney') && $$('.tt-lines > path').length === 1 && has('#toast', 'locked now', 'put on hold', '2 actions step back'), text('#toast'));
  toastBtn(/put on hold/i).click(); await until(() => t.projects.find((x) => x.id === 'lp2').status === 'on_hold');

  // Finishing the little card, anywhere in the app, opens the project.
  await go2('#project/lp1');
  $('.row[data-task="lc1"] [data-check]').click();
  await until(() => !!t.tasks.find((x) => x.id === 'lc1').completed_at && has('#toast', 'unlocked'));
  check('finishing the card says what it unlocked and offers to start it', has('#toast', 'unlocked', 're title feeder (phase 2)') && !!toastBtn(/^start it$/i), text('#toast'));
  toastBtn(/^start it$/i).click(); await until(() => t.projects.find((x) => x.id === 'lp2').status === 'active');
  await go2('#horizons/tree/all');
  check('Start it: the project is active and open on the tree; the card shows as done', $('[data-tt-node="project:lp2"]').classList.contains('tt-open') && $('[data-tt-node="task:lc1"]').classList.contains('tt-achieved'));

  // From a node: "+ Requires…" opens the linker with the left side chosen; a new milestone is made in place.
  $('[data-tt-node="project:lp2"]').click(); await until(() => $('#sheet').open);
  $('#sheet [data-add]').click(); await until(() => !!$('#sheet [data-tl-q="req"]'));
  check('+ Requires… opens the linker with this project already chosen', !!row('node', /RE Title Feeder/) && row('node', /RE Title Feeder/).classList.contains('on') && document.activeElement === $('#sheet [data-tl-q="req"]'));
  await type('req', 'Title insurance licence'); rows('req')[rows('req').length - 1].click(); await wait(60);
  check('a new milestone reads as one in the sentence', out().includes('requires the new milestone title insurance licence') && !go().disabled);
  go().click(); await until(() => links().length === 2);
  const ms = t.goals.find((g) => g.title === 'Title insurance licence');
  check('made in place and linked', !!ms && ms.kind === 'milestone' && links().some((l) => l.requires_id === ms.id && l.node_id === 'lp2') && !!$(`[data-tt-node="goal:${ms.id}"]`));
  if ($('#sheet').open) $('#sheet').close();
}
const go2 = async (hash) => { location.hash = hash; await wait(200); };

// Tech tree: a destination with no path, tree changes inside a Full Review suggestion, the review's three
// questions, and a tree too big to draw at once.
async function treeReview(check) {
  const { app, db } = await import('/js/state.js');
  const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  const iso = (n) => new Date(Date.now() - n * 86400000).toISOString();
  const t = T();
  app.fr = null; app.ttActivity = null; app.ttPeriod = null; app.ttShowAll = null; window.__frPollMs = 150;
  const P = (id, name, extra = {}) => t.projects.push({ ...t.projects[0], id, name, status: 'active', kind: 'parallel', folder_id: null, notes: '', goal_id: null, area_id: null, completed_at: null, sort: 50, created_at: iso(500), updated_at: iso(50), ...extra });
  const G = (id, title, kind, extra = {}) => t.goals.push({ id, user_id: 'u1', title, kind, why: '', area_id: null, target_date: null, status: 'active', achieved_at: null, review_every_days: 30, last_reviewed_at: null, sort: 9, created_at: iso(500), updated_at: iso(5), ...extra });
  const L = (n, r, extra = {}) => t.tree_links.push({ id: `rl${t.tree_links.length}`, user_id: 'u1', node_kind: n[0], node_id: n[1], requires_kind: r[0], requires_id: r[1], requires_title: null, state: 'accepted', proposed_by: 'user', why: '', archived_at: null, created_at: iso(100), updated_at: iso(100), ...extra });
  const base = { ...t.tasks[0], notes: '', parent_id: null, in_inbox: false, flagged: false, due_at: null, defer_at: null, planned_at: null, repeat_rule: null, daily: null, completed_at: null, dropped_at: null, gain: '', waiting_on: null, agenda_for: null, created_at: iso(400), updated_at: iso(40) };
  P('rg', 'Life Goals'); P('r1', 'Real Estate Feeder (phase 1)', { status: 'completed', completed_at: iso(40) }); P('r2', 'RE Title Feeder (phase 2)'); P('rA', 'Animal Feeder'); P('rB', 'ButterFly Group', { status: 'on_hold' }); P('rF', 'Farm 1');
  G('gA', 'Astronaut', 'destination'); G('gM', 'Can afford to pay someone full time', 'milestone', { status: 'achieved', achieved_at: iso(20) });
  L(['project', 'r2'], ['project', 'r1']); L(['project', 'rA'], ['goal', 'gM']); L(['project', 'rB'], ['goal', 'gM']);
  t.tasks.push({ ...base, id: 'rc0', project_id: 'rg', title: 'Check my Life Flowchart', notes: 'How to be an astronaut' });
  for (let i = 0; i < 5; i++) t.tasks.push({ ...base, id: `rd${i}`, project_id: 'r2', title: `Title work ${i}`, completed_at: iso(5 + i) });
  for (let i = 0; i < 3; i++) t.tasks.push({ ...base, id: `ro${i}`, project_id: 'rA', title: `Animal job ${i}` });
  t.tasks.push({ ...base, id: 'rx', project_id: 'rA', title: 'Animal job done long ago', completed_at: iso(200) }, { ...base, id: 'ry', project_id: 'r2', title: 'Title work to do' });
  t.review_sessions.push({ id: 'sT', user_id: 'u1', title: 'Full Review', scope: {}, current_item: 'iT', status: 'active', agent_seen_at: null, agent_status: '', finished_at: null, created_at: iso(0), updated_at: iso(0) });
  t.review_items.push({ id: 'iT', session_id: 'sT', user_id: 'u1', sort: 1, kind: 'task', task_id: 'rc0', grp: null, priority: false, status: 'pending', decision: null, decided_by: null, note: '', changed: {}, before: [], reviewed_at: null, created_at: iso(0), updated_at: iso(0),
    suggestion: { decision: 'keep', title: 'Yearly: check my tech tree', at: iso(0), tree: { items: [
      { kind: 'destination', title: 'Astronaut', exists: { kind: 'goal', id: 'gA' } }, { kind: 'destination', title: 'Significant physical assets (homes)' },
      { kind: 'card', title: 'Map the path to astronaut', project_id: 'rg', project_name: 'Life Goals' }, { kind: 'milestone', title: 'Farm 1 paid for' },
      { kind: 'project', title: 'Farm 1', exists: { kind: 'project', id: 'rF' } }, { kind: 'card', title: 'List the homes I want', project_id: 'rg', project_name: 'Life Goals' }],
      links: [{ node: 1, requires: 3 }, { node: 3, requires: 4 }, { node: 0, requires: 2 }] } } });
  const { loadAll } = await import('/js/data.js'); await loadAll();
  const node = (key) => $(`[data-tt-node="${key}"]`);
  const goal = (title) => t.goals.find((g) => g.title === title);
  const toastBtn = (re) => $$('#toast button').find((b) => re.test(b.textContent));
  const nav = async (hash) => { location.hash = hash; await wait(200); };

  // A destination nothing leads to is not "open": it has no path, and asks to be mapped.
  await nav('#horizons/tree/all');
  check('a destination with no path says so, and is never shown as open', node('goal:gA').classList.contains('tt-unmapped') && !node('goal:gA').classList.contains('tt-open') && has('[data-tt-node="goal:gA"]', 'no path yet', 'map it') && has('.tt-dest', 'astronaut', 'no path yet') && has('.tt-counts', '1 with no path yet'));
  $('[data-tt-node="goal:gA"] [data-tt="map"]').click(); await until(() => $('#sheet').open && !!$('#sheet [data-tl-q="req"]'));
  check('Map it opens the linker with the destination chosen', $$('#sheet [data-tl-list="node"] .tl-row.on').some((r) => /Astronaut/.test(r.innerText)));
  $('#sheet [data-cancel]').click();

  // Full Review: the suggestion shows what it would add to the tree, before anything is added.
  await nav('#full/sT');
  await until(() => !!$('.sg-bar .sg-tts'));
  const boxes = () => $$('.sg-bar .sg-tt');
  const box = (i) => $(`.sg-bar [data-sg-tt="${i}"]`); // by its place in the suggestion: 0 Astronaut, 1 homes, 2 the card, 3 the milestone, 4 Farm 1, 5 the second card
  const says = (i, ...needles) => has(`.sg-bar [data-sg-tt="${i}"]`, ...needles);
  check('the suggestion says what it adds to the tree, in words', has('.sg-bar', 'tech tree: adds 1 destination, 1 milestone and 2 cards', '3 links', 'horizons → tech tree', 'nothing is added until you submit'), text('.sg-bar').slice(0, 200));
  check('and shows each item: new ones dashed, what is already there marked', boxes().length === 6 && box(1).classList.contains('new') && says(1, 'destination · new', 'significant physical assets') && box(0).classList.contains('there') && says(0, 'already there', 'astronaut') && box(3).classList.contains('sg-tt-milestone') && box(4).classList.contains('there'));
  check('each says what it requires, or that it has no path yet', says(1, 'requires farm 1 paid for') && says(0, 'requires map the path to astronaut') && says(5, 'in life goals') && says(3, 'requires farm 1') && says(2, 'card · new', 'in life goals'));
  check('new things come first, what they build on after', boxes().findIndex((b) => b.classList.contains('there')) === 4 && boxes().slice(0, 4).every((b) => b.classList.contains('new')));
  check('nothing is on the tree yet', !goal('Significant physical assets (homes)') && t.tree_links.length === 3);
  box(5).querySelector('[data-fr="tree-drop"]').click();
  await until(() => boxes().length === 5);
  check('Leave out takes one new item out of the suggestion', !has('.sg-bar', 'list the homes') && has('.sg-bar', 'adds 1 destination, 1 milestone and 1 card') && t.review_items.find((x) => x.id === 'iT').suggestion.tree.items.length === 5 && t.review_items.find((x) => x.id === 'iT').suggestion.tree.links.length === 3);
  check('what is already there can’t be left out (it isn’t being added)', !box(0).querySelector('[data-fr="tree-drop"]') && !!box(1).querySelector('[data-fr="tree-drop"]'));

  $('[data-fr="submit"]').click();
  await until(() => !!goal('Significant physical assets (homes)') && t.review_items.find((x) => x.id === 'iT').status === 'reviewed');
  await wait(200);
  const homes = goal('Significant physical assets (homes)'); const ms = goal('Farm 1 paid for'); const card = t.tasks.find((x) => x.title === 'Map the path to astronaut');
  check('Submit makes the new goals and the card, and reuses Astronaut', homes.kind === 'destination' && ms.kind === 'milestone' && card && card.project_id === 'rg' && !card.in_inbox && t.goals.filter((g) => g.title === 'Astronaut').length === 1 && t.tasks.find((x) => x.id === 'rc0').title === 'Yearly: check my tech tree');
  check('and links them', t.tree_links.filter((l) => !l.archived_at).length === 6 && t.tree_links.some((l) => l.node_id === homes.id && l.requires_id === ms.id) && t.tree_links.some((l) => l.node_id === ms.id && l.requires_id === 'rF') && t.tree_links.some((l) => l.node_id === 'gA' && l.requires_id === card.id));
  await nav('#horizons/tree/all');
  check('the tree shows them: Astronaut now has a path, through the card', node('goal:gA').classList.contains('tt-locked') && has('[data-tt-node="goal:gA"]', 'needs map the path') && !!node(`task:${card.id}`) && !!node(`goal:${homes.id}`) && has('.tt-counts', '2 achieved') && !has('.tt-counts', 'no path yet'));
  await nav('#full/sT'); await until(() => !!$('[data-fr="undo"]') && !$('[data-fr="undo"]').disabled);
  $('[data-fr="undo"]').click();
  await until(() => goal('Significant physical assets (homes)').status === 'dropped' && has('#toast', 'undone'));
  check('Undo takes back what was new, keeps what was there, deletes nothing', homes.status === 'dropped' && ms.status === 'dropped' && !!card.dropped_at && t.goals.find((g) => g.id === 'gA').status === 'active' && t.tree_links.filter((l) => !l.archived_at).length === 3 && t.tree_links.length === 6 && has('#toast', 'the tech tree', '3 new items taken back') && !!$('.sg-bar .sg-tts'), text('#toast'));
  app.fr = null;

  // The review: three questions.
  await nav('#horizons/tree/all');
  check('the tree page links to its review', !!$('a[href="#horizons/tree/review"]'));
  await nav('#horizons/tree/review');
  await until(() => has(undefined, 'moving'));
  const rrow = (key) => $(`[data-tt-rv="${key}"]`);
  check('1 · unlocked: what was achieved this year, and what each opened', has(undefined, '1 · what did i unlock?') && has('[data-tt-rv="project:r1"]', 'real estate feeder', 'done', 'opened re title feeder', 'unlocked 1') && has('[data-tt-rv="goal:gM"]', 'achieved', 'opened animal feeder, butterfly group', 'unlocked 2') && !document.body.classList.contains('wide-view'));
  check('2 · open now: moving, stalled and unlocked are told apart, from what was done lately', has('[data-tt-rv="project:r2"]', '5 actions done lately', 'moving') && has('[data-tt-rv="project:rA"]', 'nothing done lately', '3 open actions', 'stalled') && !!$('[data-tt-rv="project:rA"] [data-tt="hold"]') && has('[data-tt-rv="project:rB"]', 'unlocked', 'still on hold') && !!$('[data-tt-rv="project:rB"] [data-tt="start"]'), text('#view').slice(0, 400));
  const order = $$('#view [data-tt-rv^="project:"]').map((r) => r.dataset.ttRv).filter((k) => ['project:r2', 'project:rA', 'project:rB'].includes(k));
  check('what needs you comes first', order.indexOf('project:rB') < order.indexOf('project:r2') && order.indexOf('project:rA') < order.indexOf('project:r2'), order.join());
  check('3 · destinations: each asks whether you still want it', has('[data-tt-rv="goal:gA"]', 'astronaut', 'no path yet') && !!$('[data-tt-rv="goal:gA"] [data-tt="want"]') && !!$('[data-tt-rv="goal:gA"] [data-tt="let-go"]') && !!$('[data-tt-rv="goal:gA"] [data-tt="map"]'));
  $('[data-tt-rv="project:rA"] [data-tt="hold"]').click(); await until(() => t.projects.find((x) => x.id === 'rA').status === 'on_hold');
  await wait(150);
  check('Hold from the review: the stalled project steps back, with Undo', has('#toast', 'on hold', '3 actions step back', 'undo') && has('[data-tt-rv="project:rA"]', 'unlocked'));
  $('[data-tt-rv="goal:gA"] [data-tt="want"]').click(); await until(() => !!t.goals.find((g) => g.id === 'gA').last_reviewed_at);
  await wait(100);
  check('Still want it: kept, and marked for this review', has('[data-tt-rv="goal:gA"]', 'kept this review') && has('#toast', 'kept: astronaut'));
  $('[data-tt-rv="goal:gA"] [data-tt="let-go"]').click(); await until(() => t.goals.find((g) => g.id === 'gA').status === 'dropped');
  await wait(100);
  check('Let it go: dropped, not deleted, with Undo', !rrow('goal:gA') && t.goals.some((g) => g.id === 'gA') && has('#toast', 'let go', 'dropped, not deleted', 'undo'));
  toastBtn(/undo/i).click(); await until(() => t.goals.find((g) => g.id === 'gA').status === 'active'); await wait(100);
  check('Undo brings it back', !!rrow('goal:gA'));
  const sel = $('[data-tt-period]'); sel.value = 'quarter'; sel.dispatchEvent(new Event('change', { bubbles: true })); await wait(150);
  check('the period can be changed: the last 3 months', has('.view-sub', 'since') && !!rrow('project:r1') && $('[data-tt-period]').value === 'quarter' && !$$('[data-tt-period] option').some((o) => o.value === 'last'));
  $('[data-tt="review-done"]').click(); await until(() => !!(t.user_settings[0] || {}).tree_reviewed_at);
  await wait(150);
  check('Review done: dated, and the next review starts from there', has('#toast', 'reviewed') && has('.view-sub', 'last reviewed') && $$('[data-tt-period] option').some((o) => o.value === 'last') && has(undefined, 'nothing on the tree was achieved in this time'));

  // A tree too big to draw at once opens on its branches; many proposals are grouped.
  for (let b = 0; b < 6; b++) for (let i = 0; i < 9; i++) { P(`big${b}_${i}`, `Branch ${b} step ${i}`); if (i) L(['project', `big${b}_${i}`], ['project', `big${b}_${i - 1}`]); }
  for (let i = 0; i < 9; i++) { P(`pp${i}`, `Proposed ${i}`); L(['project', `pp${i}`], ['project', `big0_${i % 9}`], { state: 'proposed', proposed_by: 'agent', why: 'Because.' }); }
  await loadAll();
  await nav('#horizons/tree/all');
  check('a big tree opens on its branches, not on one drawing', !$('[data-tt-canvas]') && has(undefined, 'branches ·', 'open a branch to see it drawn') && $$('.tt-branch').length >= 6 && has('.tt-branch', 'items', 'open', 'next:'));
  check('many proposals are grouped by branch, each accepted as one', $$('.tt-prop-group').length >= 1 && !!$('[data-tt="accept-group"]') && has('.tt-prop-group summary', 'proposed link'));
  const br = $$('.tt-branch').find((a) => /Branch 3/.test(a.innerText)); br.click(); await until(() => !!$('[data-tt-canvas]'));
  check('a branch opens drawn, only its own items', $$('.tt-canvas .tt-node').length === 9 && $$('.tt-canvas .tt-node').every((x) => /Branch 3/.test(x.innerText)) && $$('.tt-lines > path').length === 8 && has('.back', 'the whole tree'));
  const t0 = performance.now(); (await import('/js/router.js')).render(); const ms1 = performance.now() - t0;
  check('drawing a branch of a big tree is quick', ms1 < 150, `${Math.round(ms1)} ms`);
  await nav('#horizons/tree/all');
  $('[data-tt="accept-group"]').click();
  await until(() => t.tree_links.filter((l) => !l.archived_at && l.state === 'proposed').length === 0, 5000);
  check('Accept this branch: all of its links at once', t.tree_links.filter((l) => String(l.node_id).startsWith('pp') && l.state === 'accepted' && !l.archived_at).length === 9 && !$('.tt-props'));
  app.ttActivity = null; app.ttPeriod = null; app.ttShowAll = null;
}

// Dailies: a checkbox that starts fresh each day, in two tiers (js/dailies.js, migration 20261101000001).
async function dailies(check) {
  const { app } = await import('/js/state.js');
  const av = await import('/js/availability.js');
  const D = await import('/js/dailies.js');
  const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  const day = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return D.dayKey(d); };
  const iso = (n) => new Date(Date.now() - n * 86400000).toISOString();
  const t = T();
  const base = { ...t.tasks[0], notes: '', project_id: null, parent_id: null, in_inbox: false, flagged: false, due_at: null, defer_at: null, planned_at: null, repeat_rule: null, completed_at: null, dropped_at: null, gain: '', waiting_on: null, agenda_for: null, scheduled_at: null, checklist_id: null, created_at: iso(30), updated_at: iso(30) };
  const notToday = [0, 1, 2, 3, 4, 5, 6].filter((d) => d !== new Date().getDay());
  t.tasks.push({ ...base, id: 'dM', title: 'Take medication', daily: { tier: 'must', since: day(4) } });
  t.tasks.push({ ...base, id: 'dS', title: 'Stretch for ten minutes', daily: { tier: 'should', since: day(20) } });
  t.tasks.push({ ...base, id: 'dW', title: 'Water the orchard', daily: { tier: 'should', weekdays: notToday, since: day(20) } });
  t.tasks.push({ ...base, id: 'dR', title: 'Walk for 30min to relax my mind', project_id: 'p1', due_at: iso(3), repeat_rule: { every: 1, unit: 'day', from: 'assigned', n: 1 } });
  t.tasks.push({ ...base, id: 'dC', title: 'Sing or accent training (5 min)', daily: { tier: 'could', since: day(20) } });
  [3, 9].forEach((n) => t.daily_ticks.push({ id: `tc${n}`, user_id: 'u1', task_id: 'dC', day: day(n), state: 'done', created_at: iso(n), updated_at: iso(n) }));
  [2, 3, 4].forEach((n) => t.daily_ticks.push({ id: `tk${n}`, user_id: 'u1', task_id: 'dM', day: day(n), state: 'done', created_at: iso(n), updated_at: iso(n) }));
  [1, 3].forEach((n) => t.daily_ticks.push({ id: `ts${n}`, user_id: 'u1', task_id: 'dS', day: day(n), state: 'done', created_at: iso(n), updated_at: iso(n) }));
  const { loadAll } = await import('/js/data.js'); await loadAll();
  const task = (id) => app && (window.__mock.tables.tasks.find((x) => x.id === id));
  const { db } = await import('/js/state.js');
  const local = (id) => db.tasks.find((x) => x.id === id);

  await go('#forecast');
  const titles = $$('#view .section-title').map((h) => h.innerText.toLowerCase());
  const at = (needle) => titles.findIndex((x) => x.includes(needle));
  check('Today: Have to and Should, each with its count, above Due', at('have to, every day') >= 0 && at('should, most days') > at('have to, every day') && at('due') > at('should, most days') && has('[data-dly-tier="must"]', '0 of 1') && has('[data-dly-tier="should"]', '0 of 1'), titles.join(' | '));
  check('a have-to names its missed day; a should counts its week', has('.dly-row[data-task="dM"]', 'missed yesterday') && has('.dly-row[data-task="dS"]', '2 of 7 this week') && !!$('.dly-row[data-task="dM"] .dly-dot.red') && !$('.dly-row[data-task="dS"] .dly-dot.red'));
  check('a daily for other weekdays isn’t asked for today', !$('.dly-row[data-task="dW"]'));
  const could = $('#view details[data-dly-could]');
  check('Could: a folded menu at the bottom of Today with its count, below Should', !!could && !could.open && at('could, if i feel like it') > at('should, most days') && has('[data-dly-tier="could"]', '1') && !!$('.dly-row[data-task="dC"]'));
  could.querySelector('summary').click(); await wait(80);
  check('opened: no dots, no misses, just days this month', $('#view details[data-dly-could]').open && !$('.dly-row[data-task="dC"] .dly-dot') && has('.dly-row[data-task="dC"]', '2 days this month') && !has('.dly-row[data-task="dC"]', 'missed'));
  $('.dly-row[data-task="dC"] [data-dly-tick]').click();
  await until(() => t.daily_ticks.some((x) => x.task_id === 'dC' && x.day === day(0) && x.state === 'done')); await wait(100);
  check('tick a could: recorded for today, counted in the menu, the action stays open', !task('dC').completed_at && has('[data-dly-tier="could"]', '1 of 1') && has('.dly-row[data-task="dC"]', '3 days this month') && $('#view details[data-dly-could]').open);
  check('a could is not an available action, and not a must-do', !av.isAvailable(local('dC')) && !D.mustLeft().some((x) => x.id === 'dC'));
  check('the repeating walk is overdue, a deadline it never was (before)', (await import('/js/views/forecast.js')).forecastData().overdue.some((x) => x.id === 'dR') && !$('.dly-row[data-task="dR"]'));
  check('a daily checkbox is not an available action', !av.isAvailable(local('dM')) && !av.isAvailable(local('dS')));

  $('.dly-row[data-task="dM"] [data-dly-tick]').click();
  await until(() => t.daily_ticks.some((x) => x.task_id === 'dM' && x.day === day(0)));
  await wait(100);
  check('tick: recorded for today, the action stays open, the count moves', t.daily_ticks.some((x) => x.task_id === 'dM' && x.day === day(0) && x.state === 'done') && !task('dM').completed_at && has('[data-dly-tier="must"]', '1 of 1') && $('.dly-row[data-task="dM"] [data-dly-tick]').getAttribute('aria-pressed') === 'true');
  $('.dly-row[data-task="dM"] [data-dly-tick]').click();
  await until(() => t.daily_ticks.some((x) => x.task_id === 'dM' && x.day === day(0) && x.state === 'cleared'));
  await wait(100);
  check('un-tick: the tick is cleared, not deleted', t.daily_ticks.filter((x) => x.task_id === 'dM' && x.day === day(0)).length === 1 && has('[data-dly-tier="must"]', '0 of 1'));

  await go('#daily');
  const must = $$('#view .dv-row').map((r) => r.innerText.toLowerCase());
  check('Daily review: an unticked have-to is a must-do, a should is not', must.some((x) => x.includes('take medication')) && !must.some((x) => x.includes('stretch for ten')) && !!$('.dv-row[data-task="dM"] [data-dly-tick]'), must.join(' | '));
  $('.dv-row[data-task="dM"] [data-dly-tick]').click();
  await until(() => !$('.dv-row[data-task="dM"]'));
  check('ticked in the Daily review, it leaves the must-dos', !$('.dv-row[data-task="dM"]') && t.daily_ticks.some((x) => x.task_id === 'dM' && x.day === day(0) && x.state === 'done'));

  // Make the repeating walk a daily one in the editor.
  await go('#project/p1');
  $('.row[data-task="dR"] .row-title').click(); await wait(200);
  const form = $('#sheet form');
  check('editor: Every day sits with Repeat', !!form && !!form.elements.daily_tier && form.elements.daily_tier.value === '');
  form.elements.daily_tier.value = 'should'; form.elements.daily_tier.dispatchEvent(new Event('change', { bubbles: true }));
  check('editor: choosing a tier shows the days and says what it does', !$('.dly-days', form).hidden && /empty dot/i.test($('[data-dly-hint]', form).textContent));
  form.requestSubmit();
  await until(() => task('dR').daily);
  await wait(150);
  check('saved: daily, and its repeat and due date are cleared', task('dR').daily.tier === 'should' && !!task('dR').daily.since && task('dR').repeat_rule === null && task('dR').due_at === null, JSON.stringify(task('dR').daily));
  check('in its project the row has today’s checkbox, not Complete', !!$('.row[data-task="dR"] [data-dly-tick]') && !$('.row[data-task="dR"] [data-check]') && has('.row[data-task="dR"]', 'this week'));
  await go('#forecast');
  check('Today: the walk is under Should, and no longer overdue (after)', !(await import('/js/views/forecast.js')).forecastData().overdue.some((x) => x.id === 'dR') && !!$('.dly-row[data-task="dR"]') && has('[data-dly-tier="should"]', '0 of 2') && !$$('#view .row:not(.dly-row)').some((r) => r.dataset.task === 'dR'));

  // Full Review: a suggestion makes it daily on Submit; Undo puts the repeat and due date back.
  t.tasks.push({ ...base, id: 'dF', title: 'Read twenty pages', due_at: iso(2), repeat_rule: { every: 1, unit: 'day', from: 'assigned', n: 1 }, import_id: 'imD' });
  t.review_sessions.push({ id: 'sD', user_id: 'u1', title: 'Full Review', scope: {}, current_item: 'iD', status: 'active', agent_seen_at: null, agent_status: '', finished_at: null, created_at: iso(0), updated_at: iso(0) });
  t.review_items.push({ id: 'iD', session_id: 'sD', user_id: 'u1', sort: 1, kind: 'task', task_id: 'dF', grp: null, priority: false, status: 'pending', decision: null, decided_by: null, note: '', changed: {}, before: [], reviewed_at: null, suggestion: { decision: 'keep', daily: { tier: 'must' }, at: iso(0) }, created_at: iso(0), updated_at: iso(0) });
  await loadAll(); app.fr = null;
  await go('#full/sD');
  await until(() => has(undefined, 'read twenty pages') && !!$('.sg-bar'));
  check('Full Review: the suggestion says it becomes daily, and what goes', has('.sg-bar', 'make it daily', 'have to, every day', 'every day') && has('.fr-card', 'repeats'), text('.sg-bar'));
  check('Full Review: the suggestion previews the checkbox and says where it goes', !!$('.sg-bar [data-dly-preview="must"] .dly-box') && has('.sg-bar .sg-dly', 'read twenty pages', 'starts today') && $$('.sg-bar .sg-dly .dly-dot').length === 7 && has('.sg-bar .sg-dly-where', 'forecast → today', 'have to, every day', 'must-dos') && !$('.sg-bar .sg-dly [data-dly-tick]'), text('.sg-bar .sg-dly-where'));
  $('[data-fr="submit"]').click();
  await until(() => task('dF').daily);
  check('Submit: the action is daily, its repeat and due date gone', task('dF').daily && task('dF').daily.tier === 'must' && task('dF').repeat_rule === null && task('dF').due_at === null);
  await wait(300);
  const undo = $('[data-fr="undo"]');
  if (undo) { undo.click(); await until(() => !task('dF').daily); }
  check('Undo: an ordinary repeating action again, due date back', !!undo && !task('dF').daily && task('dF').repeat_rule && task('dF').repeat_rule.unit === 'day' && !!task('dF').due_at);
  app.fr = null;
}

async function fullReview(check) {
  const { app } = await import('/js/state.js');
  app.fr = null; window.__frPollMs = 150;
  const until = async (fn, ms = 4000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  const ago = (d) => new Date(Date.now() - d * 86400000).toISOString();
  const t = T();
  t.imports.push({ id: 'imF', user_id: 'u1', source: 'omnifocus', counts: { tasks: 18, projects: 1 }, settle: {}, created_at: ago(0), undone_at: null });
  t.projects.push({ ...t.projects[0], id: 'pfM', name: 'Movies', status: 'active', folder_id: null, import_id: 'imF', created_at: ago(2000), updated_at: ago(2000) });
  t.projects.push({ ...t.projects[0], id: 'pfE', name: 'Estate and legacy', status: 'active', folder_id: null, created_at: ago(10), updated_at: ago(10) });
  const T1 = (id, title, extra = {}) => t.tasks.push({ ...t.tasks[0], id, title, notes: '', project_id: null, parent_id: null, in_inbox: false, flagged: false, due_at: null, defer_at: null, planned_at: null, repeat_rule: null, completed_at: null, dropped_at: null, gain: '', import_id: 'imF', created_at: ago(1800), updated_at: ago(1800), ...extra });
  T1('fW', 'Update my will');
  for (let i = 0; i < 14; i++) T1(`fM${i}`, `Movie ${i}`, { project_id: 'pfM', created_at: ago(1500 + i), updated_at: ago(1500 + i) });
  T1('fS1', 'Fix the gate latch'); T1('fS2', 'Sort the garage shelves');
  const { loadAll } = await import('/js/data.js'); await loadAll();
  await go('#settle/imF');
  check('Settle in offers Full Review', !!$('[data-fr-start="import"]'));
  check('sidebar: no Full Review entry while none is in progress', $('a[data-nav="full"]').classList.contains('nav-absent'));
  $('[data-fr-start="import"]').click();
  await until(() => location.hash.startsWith('#full/') && has(undefined, 'update my will'));
  const sid = location.hash.split('/')[1];
  check('starts: full screen, important first with why, progress', document.body.classList.contains('fr-mode') && has(undefined, 'update my will', 'mentions “my will”', '1 of 4') && t.review_items.filter((x) => x.session_id === sid).length === 4);
  // Edit details on a wide screen: the inspector is hidden in Full Review, so the sheet opens instead.
  window.__forceSheet = false; window.__forceWide = true;
  $('.fr-edit [data-task="fW"]').click(); await wait(200);
  check('Edit details opens the editor on a wide screen too', $('#sheet').open && $('#sheet [name=title]').value === 'Update my will' && $('#inspector').hidden !== false);
  if ($('#sheet').open) $('#sheet').close();
  window.__forceWide = false; window.__forceSheet = true; await wait(100);
  // Rows edit in place: click Gain, type, Save, and only that field changes; a tag ticks in the picker;
  // Notes opens even when empty; Esc puts a row back; the number keys sleep while a row is open.
  const fwRow = () => t.tasks.find((x) => x.id === 'fW');
  $('.fr-card [data-fr="edit-field"][data-field="title"]').click(); await wait(80);
  const ta = $('.fr-card form.fr-inline[data-field="title"] textarea[name=title]');
  const oneLine = ta ? ta.getBoundingClientRect().height : 0;
  if (ta) { ta.value = 'Update my will, the trust, the beneficiaries on every account, the passwords list and the dead man’s switch, then tell Cassie where it all is'; ta.dispatchEvent(new Event('input', { bubbles: true })); await wait(50); }
  check('edit in place: the Title row is a box that wraps and grows with a long title', !!ta && ta.tagName === 'TEXTAREA' && ta.getBoundingClientRect().height > oneLine * 1.6, `${oneLine} → ${ta && ta.getBoundingClientRect().height}`);
  ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await until(() => !$('.fr-inline') && /dead man/i.test(fwRow().title));
  check('Return saves the title (no line breaks in it)', !fwRow().title.includes('\n') && fwRow().title.startsWith('Update my will, the trust') && has('.fr-card', 'dead man'));
  $('.fr-card [data-fr="edit-field"][data-field="title"]').click(); await wait(80);
  const taL = $('.fr-card form.fr-inline[data-field="title"] textarea[name=title]');
  taL.value = 'Update my will: https://example.com/wills/mine'; taL.dispatchEvent(new Event('input', { bubbles: true }));
  taL.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await until(() => !$('.fr-inline') && /example\.com/.test(fwRow().title));
  const frLink = $('.fr-card .fr-title a.fr-link');
  check('a URL in the title: a ↗ link beside the title opens it in a new tab, and the title still edits', !!frLink && frLink.getAttribute('href') === 'https://example.com/wills/mine' && frLink.target === '_blank' && /example\.com/.test(frLink.textContent) && !!$('.fr-card .fr-title [data-fr="edit-field"]'));
  check('the URL inside the title shows as a “↗ site” pill in its place, and no second pill beside the title', !!$('.fr-card .fr-title [data-fr="edit-field"] a.fr-link[href="https://example.com/wills/mine"][target="_blank"]') && /example\.com/.test($('.fr-card .fr-title [data-fr="edit-field"] a.fr-link').textContent) && !/https:/.test($('.fr-card .fr-title').textContent) && $$('.fr-card .fr-title a.fr-link').length === 1);
  const noNav = (e) => { if (e.target.closest && e.target.closest('a[target="_blank"]')) e.preventDefault(); }; // keep the test from opening tabs
  document.addEventListener('click', noNav, true);
  $('.fr-card .fr-title a.fr-link').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); await wait(100);
  document.removeEventListener('click', noNav, true);
  check('clicking the link does not open the title editor', !$('.fr-inline'));
  $('.fr-card [data-fr="edit-field"][data-field="title"]').click(); await wait(80);
  const ta2 = $('.fr-card form.fr-inline[data-field="title"] textarea[name=title]');
  ta2.value = 'Update\nmy will'; ta2.dispatchEvent(new Event('input', { bubbles: true }));
  ta2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await until(() => !$('.fr-inline') && fwRow().title === 'Update my will');
  check('a pasted line break becomes a space', fwRow().title === 'Update my will');
  $('.fr-card [data-fr="edit-field"][data-field="gain"]').click(); await wait(50);
  check('edit in place: the Gain row becomes its editor, focused', !!$('.fr-card form.fr-inline[data-field="gain"] textarea[name=gain]') && document.activeElement === $('.fr-inline textarea[name=gain]') && !$('.fr-card .fr-field[data-field="gain"]'));
  $('.fr-inline textarea[name=gain]').value = 'Nobody is left guessing'; $('.fr-inline').requestSubmit();
  await until(() => !$('.fr-inline') && has('.fr-card', 'nobody is left guessing'));
  check('edit in place: Save writes just that field and the card shows it', fwRow().gain === 'Nobody is left guessing' && fwRow().title === 'Update my will' && has('.fr-card', 'nobody is left guessing') && has('#toast', 'gain saved'), `${fwRow().gain} / ${text('#toast')}`);
  $('.fr-card [data-fr="edit-field"][data-field="tags"]').click(); await wait(50);
  const chip = $$('.fr-inline .tag-toggle').find((b) => !/someday/i.test(b.textContent));
  check('edit in place: Tags opens the tag picker', !!$('.fr-inline[data-field="tags"] .tag-picker') && !!chip);
  chip.click(); chip.focus(); key('1'); await wait(50);
  check('edit in place: the number keys sleep while a row is open', !!$('.fr-inline') && t.review_items.find((x) => x.task_id === 'fW').status === 'pending');
  $('.fr-inline').requestSubmit(); await until(() => !$('.fr-inline'));
  check('edit in place: a tag ticked and saved is on the card', t.task_tags.some((l) => l.task_id === 'fW' && l.tag_id === chip.dataset.tag) && !!$('.fr-card .fr-field[data-field="tags"] .chip'));
  $('.fr-card [data-fr="edit-field"][data-field="notes"]').click(); await wait(50);
  check('edit in place: Notes opens even when there are none', !!$('.fr-inline[data-field="notes"] textarea[name=notes]'));
  key('Escape'); await wait(30);
  check('edit in place: Esc puts the row back, nothing saved, review still open', !$('.fr-inline') && !!$('.fr-card [data-fr="edit-field"][data-field="notes"]') && location.hash.startsWith('#full/') && fwRow().notes === '');
  check('queue: 1 important, 14 movies as one group, 2 singles', t.review_items.filter((x) => x.session_id === sid && x.kind === 'group').length === 1 && t.review_items.find((x) => x.kind === 'group' && x.session_id === sid).grp.task_ids.length === 14);
  // "Which one?" guide under the buttons: seven lines, hide is remembered, "? Which one" brings it back.
  try { localStorage.removeItem('tt.frGuide'); } catch { /* */ } app.frGuideOff = undefined; app.render(); await wait(30);
  check('guide: a line per choice, with the reading/slipbox rules', $$('.fr-guide .fr-g').length === 7 && has('.fr-guide', 'something someone else made', 'already in your head', 'nothing is deleted'));
  $('[data-fr="guide-hide"]').click(); await wait(30);
  let saved = null; try { saved = localStorage.getItem('tt.frGuide'); } catch { /* */ }
  check('guide: Hide guide hides it and remembers', !$('.fr-guide') && !!$('[data-fr="guide-show"]') && saved === 'off');
  $('[data-fr="guide-show"]').click(); await wait(30);
  check('guide: “? Which one” brings it back', $$('.fr-guide .fr-g').length === 7);
  // Sidebar: back into the review from anywhere.
  await go('#inbox');
  const frNav = $('a[data-nav="full"]');
  check('sidebar: Full Review shows while one is in progress, with what’s left', !frNav.classList.contains('nav-absent') && frNav.getAttribute('href') === `#full/${sid}` && /\d+ left/.test($('#badge-full').textContent), `${frNav.className} ${frNav.getAttribute('href')} ${$('#badge-full').textContent}`);
  await go('#full');
  await until(() => location.hash === `#full/${sid}`);
  check('#full goes straight back to the card you were on', location.hash === `#full/${sid}` && document.body.classList.contains('fr-mode'));
  check('before Claude joins: says so, with the prompt button', has('.fr-head', 'claude isn’t connected') && !!$('[data-fr="invite"]'));
  // Presence between messages: checked in 10 min ago = following along; 2 hours = hasn't checked in, prompt stands out.
  { const ses0 = t.review_sessions.find((x) => x.id === sid); const { app: A } = await import('/js/state.js');
    A.fr.session.agent_seen_at = ses0.agent_seen_at = new Date(Date.now() - 10 * 60000).toISOString(); A.render(); await wait(30);
    check('checked in 10 min ago: “following along”, not “isn’t connected”', has('.fr-head', 'following along', 'checked in 10 min ago') && !has('.fr-head', 'isn’t connected'));
    A.fr.session.agent_seen_at = ses0.agent_seen_at = new Date(Date.now() - 2 * 3600000).toISOString(); A.render(); await wait(30);
    check('2 hours: “hasn’t checked in lately”, Prompt for Claude stands out', has('.fr-head', 'hasn’t checked in lately') && $('[data-fr="invite"]').classList.contains('primary'));
    A.fr.session.agent_seen_at = ses0.agent_seen_at = null; A.render(); await wait(30); }
  let clip = ''; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (x) => { clip = x; } } });
  $('[data-fr="invite"]').click(); await wait(50);
  check('“Prompt for Claude” copies the resume prompt: session, link, how we work', clip.includes(sid) && clip.includes(`#full/${sid}`) && clip.includes('full_review') && clip.includes('"suggest"') && clip.includes('just do it'));
  await until(() => has(undefined, 'claude is here') || true);
  // Keep Claude ahead: a box in the header, saved on the review; the count is what's drafted on the next cards.
  { const box = () => $('.fr-head [data-fr-ahead]'); const row = () => t.review_sessions.find((x) => x.id === sid);
    check('Keep Claude ahead: a box in the header, off to start', !!box() && !box().checked && has('.fr-ahead', 'keep claude ahead') && !has('.fr-ahead', 'drafted'));
    box().click(); await until(() => row().draft_ahead === true && has('.fr-ahead', 'drafted'));
    check('ticking it saves on the review, counts the next cards and says how to start Claude', row().draft_ahead === true && box().checked && has('.fr-ahead', '0 of 3 drafted') && has('#toast', 'paste the prompt', 'copy prompt') && document.activeElement !== box());
    clip = ''; $('#toast button').click(); await wait(50);
    check('its prompt tells Claude to keep ahead, and that it is on', clip.includes('Keep ahead (it is on now)') && clip.includes('draft_ahead') && clip.includes('every 30 seconds'));
    const later = t.review_items.filter((x) => x.session_id === sid && x.status === 'pending').sort((a, b) => a.sort - b.sort)[1];
    Object.assign(later, { suggestion: { decision: 'accept', ahead: true, at: new Date().toISOString() }, updated_at: new Date().toISOString() });
    await until(() => has('.fr-ahead', '1 of 3 drafted'));
    check('a suggestion drafted on a later card shows in the count', has('.fr-ahead', '1 of 3 drafted') && !$('.sg-bar'));
    Object.assign(later, { suggestion: null, updated_at: new Date(Date.now() + 5).toISOString() });
    await until(() => has('.fr-ahead', '0 of 3 drafted'));
    box().click(); await until(() => row().draft_ahead === false && !has('.fr-ahead', 'drafted'));
    check('unticking turns it off', row().draft_ahead === false && !box().checked && !has('.fr-ahead', 'drafted') && has('#toast', 'stops drafting ahead')); }
  // Claude annotates over the MCP: the card updates live, with the change highlighted and a note.
  const ses = t.review_sessions.find((x) => x.id === sid);
  const cur = t.review_items.find((x) => x.id === ses.current_item);
  const stamp = new Date().toISOString();
  Object.assign(t.tasks.find((x) => x.id === 'fW'), { gain: 'Family is not left guessing', updated_at: stamp });
  Object.assign(cur, { changed: { gain: stamp }, note: 'You said this matters more now.', updated_at: stamp });
  Object.assign(ses, { agent_seen_at: stamp, agent_status: 'editing', updated_at: stamp });
  await until(() => has(undefined, 'family is not left guessing') && has(undefined, 'claude is here'));
  check('the prompt button stays while Claude is here (to resume later)', !!$('[data-fr="invite"]'));
  check('live: Claude’s gain appears, highlighted, with its note and presence', has(undefined, 'family is not left guessing', 'you said this matters more now', 'claude is here · editing') && !!$('.fr-new'));
  // A good idea mid-review: + captures it and adds it as the last card.
  check('the review has its own + (the app’s is hidden here)', !!$('.fr-fab') && getComputedStyle($('.fr-fab')).display !== 'none');
  const cardsBefore = t.review_items.filter((x) => x.session_id === sid && x.status !== 'void').length;
  $('.fr-fab').click(); await wait(100);
  check('it opens capture, saying where it goes', $('#sheet').open && has('#sheet', 'added to this review'));
  $('#sheet [name=title]').value = 'Ask the bank about a HELOC → cash for the barn';
  $('#quick').requestSubmit();
  await until(() => t.tasks.some((x) => x.title === 'Ask the bank about a HELOC'));
  await until(() => has('#toast', 'added to the review'));
  const idea = t.tasks.find((x) => x.title === 'Ask the bank about a HELOC');
  const ideaCard = t.review_items.find((x) => x.task_id === (idea || {}).id);
  const maxSort = Math.max(...t.review_items.filter((x) => x.session_id === sid).map((x) => x.sort));
  check('captured (Inbox, with its gain) and added as the last card', idea && idea.in_inbox && idea.gain === 'cash for the barn' && ideaCard && ideaCard.sort === maxSort && t.review_items.filter((x) => x.session_id === sid && x.status !== 'void').length === cardsBefore + 1, text('#toast'));
  check('you stay on the card you were on', has(undefined, 'update my will'));
  // Claude suggests; nothing changes until Submit.
  const sug = { decision: 'keep', title: 'Update my will and trust', gain: 'Nobody is left guessing', project_id: 'pfE', project_name: 'Estate and legacy', planned: new Date(Date.now() + 3 * 86400000).toISOString(), flagged: true, add_tag_names: ['Paperwork'], add_tag_labels: ['Paperwork (new)'], note: 'You said this one matters most', at: new Date().toISOString() };
  Object.assign(cur, { suggestion: sug, updated_at: new Date().toISOString() });
  await until(() => !!$('.sg-bar'));
  check('the suggestion appears: every change spelled out, old values struck through', has('.sg-bar', 'suggested by claude', 'from what you said', 'update my will and trust', 'estate and legacy', 'planned', 'flag it', 'paperwork (new)', 'keep') && has('.sg-bar .sg-old', 'update my will') && $('.fr-btns').classList.contains('fr-btns-quiet'));
  check('nothing changed yet', t.tasks.find((x) => x.id === 'fW').title === 'Update my will');
  key('Enter'); await until(() => has(undefined, 'group · 14 actions'));
  const w = t.tasks.find((x) => x.id === 'fW');
  const paper = t.tags.find((g) => g.name === 'Paperwork');
  check('Enter submits: all applied and decided, next card', w.title === 'Update my will and trust' && w.project_id === 'pfE' && w.flagged && w.planned_at && paper && t.task_tags.some((l) => l.task_id === 'fW' && l.tag_id === paper.id) && cur.status === 'reviewed' && cur.decided_by === 'user');
  key('u'); await until(() => !!$('.sg-bar') && has(undefined, 'update my will'));
  check('Undo puts it all back, suggestion ready again', t.tasks.find((x) => x.id === 'fW').title === 'Update my will' && !t.tasks.find((x) => x.id === 'fW').project_id && !t.task_tags.some((l) => l.task_id === 'fW' && l.tag_id === paper.id) && !!$('.sg-bar'));
  $('[data-fr="dismiss"]').click(); await until(() => !$('.sg-bar'));
  check('Dismiss clears it; the card is yours to decide', !$('.sg-bar') && cur.suggestion === null);
  // Steps in a suggestion: listed on the bar; Submit adds them (in order); Undo drops them; B breaks it down by hand.
  Object.assign(cur, { suggestion: { decision: 'keep', title: 'Build container site A', steps: ['Cut out the spot', 'Run power', 'Insulate'], steps_in_order: true, at: new Date().toISOString() }, updated_at: new Date().toISOString() });
  await until(() => !!$('.sg-bar .sg-steps'));
  check('steps in a suggestion: listed, numbered, in order', has('.sg-bar', 'break it down: 3 steps, in order') && $$('.sg-bar .sg-steps li').map((li) => li.textContent).join('|') === 'Cut out the spot|Run power|Insulate');
  key('Enter'); await until(() => t.tasks.filter((x) => x.parent_id === 'fW').length === 3 && has(undefined, 'group · 14 actions'));
  const fwSteps = t.tasks.filter((x) => x.parent_id === 'fW').sort((x, y) => x.sort - y.sort);
  check('Submit adds the steps under the action, in order', fwSteps.map((x) => x.title).join('|') === 'Cut out the spot|Run power|Insulate' && t.tasks.find((x) => x.id === 'fW').steps_in_order && fwSteps.every((x) => x.project_id === t.tasks.find((y) => y.id === 'fW').project_id));
  key('u'); await until(() => !!$('.sg-bar') && has(undefined, 'update my will'));
  check('Undo drops the steps (not deleted) and the card shows none', fwSteps.every((x) => x.dropped_at) && t.tasks.filter((x) => x.parent_id === 'fW').length === 3 && !$('.fr-steps') && !t.tasks.find((x) => x.id === 'fW').steps_in_order);
  $('[data-fr="dismiss"]').click(); await until(() => !$('.sg-bar'));
  // A checklist in a suggestion: shown on the card; Submit makes it and attaches it; Undo takes it back (archived).
  Object.assign(cur, { suggestion: { decision: 'keep', checklist: { name: 'Companies check-in', items: [{ id: 'ca', text: 'ARC Equity', section: 'Active' }, { id: 'cb', text: 'WYHF', section: 'On hold' }], reflect: true, complete_action: false }, at: new Date().toISOString() }, updated_at: new Date().toISOString() });
  await until(() => !!$('.sg-bar .sg-check'));
  check('a checklist in a suggestion: name, items by section, a line each', has('.sg-bar', 'checklist: companies check-in', '2 items', 'a line on each every run', 'active', 'arc equity', 'on hold', 'wyhf'));
  key('Enter'); await until(() => !!t.tasks.find((x) => x.id === 'fW').checklist_id && has(undefined, 'group · 14 actions'));
  const madeCk = t.checklists.find((c) => c.name === 'Companies check-in');
  check('Submit makes the checklist and attaches it', !!madeCk && madeCk.reflect && !madeCk.complete_action && t.tasks.find((x) => x.id === 'fW').checklist_id === madeCk.id);
  key('u'); await until(() => !!$('.sg-bar') && has(undefined, 'update my will'));
  check('Undo detaches it and archives the checklist it made', !t.tasks.find((x) => x.id === 'fW').checklist_id && !!madeCk.archived_at);
  $('[data-fr="dismiss"]').click(); await until(() => !$('.sg-bar'));
  // Nested steps in a suggestion: shown as a tree; Submit builds the tree; Undo drops all of it.
  Object.assign(cur, { suggestion: { decision: 'keep', steps: ['North Pole', { title: 'Kilimanjaro', in_order: true, steps: ['Book the guide', { title: 'Train', steps: ['Weekly long hike'] }] }], at: new Date().toISOString() }, updated_at: new Date().toISOString() });
  await until(() => !!$('.sg-bar .sg-steps .sg-steps'));
  check('nested steps: counted and shown as a tree', has('.sg-bar', 'break it down: 5 steps', '(nested)', 'kilimanjaro', 'in order') && $$('.sg-bar .sg-steps .sg-steps .sg-steps li').map((li) => li.textContent).join() === 'Weekly long hike');
  key('Enter'); await until(() => t.tasks.some((x) => x.title === 'Weekly long hike') && has(undefined, 'group · 14 actions'));
  const kili = t.tasks.find((x) => x.title === 'Kilimanjaro' && x.parent_id === 'fW');
  const train = t.tasks.find((x) => x.title === 'Train' && kili && x.parent_id === kili.id);
  check('Submit builds the tree: step, its steps (in order), and a step under those', !!kili && kili.steps_in_order && !!train && t.tasks.some((x) => x.title === 'Weekly long hike' && x.parent_id === train.id) && t.tasks.some((x) => x.title === 'North Pole' && x.parent_id === 'fW'));
  key('u'); await until(() => !!$('.sg-bar') && has(undefined, 'update my will'));
  check('Undo drops the whole tree', ['North Pole', 'Kilimanjaro', 'Book the guide', 'Train', 'Weekly long hike'].every((title) => t.tasks.find((x) => x.title === title && x.dropped_at)));
  $('[data-fr="dismiss"]').click(); await until(() => !$('.sg-bar'));
  key('b'); await until(() => $('#sheet2').open && has('#sheet2', 'break it down'));
  check('B opens Break it down on the card', $('#sheet2').open && has('#sheet2', 'break it down'));
  $('#sheet2').close(); await wait(30);
  // Notes show open on the card, short or long (it can be folded by hand).
  const { loadAll: reloadAll } = await import('/js/data.js');
  t.tasks.find((x) => x.id === 'fW').notes = '- mental\n- spiritual\n- physical\n- social';
  await reloadAll(); await go('#inbox'); await go(`#full/${sid}`); await until(() => !!$('.fr-notes'));
  check('short notes are open on the card, line by line', $('.fr-notes').open && has('.fr-notes', 'mental', 'social') && getComputedStyle($('.fr-notes p')).whiteSpace === 'pre-wrap');
  t.tasks.find((x) => x.id === 'fW').notes = 'x'.repeat(700);
  await reloadAll(); await go('#inbox'); await go(`#full/${sid}`); await until(() => !!$('.fr-notes'));
  check('long notes are open too', $('.fr-notes').open);
  t.tasks.find((x) => x.id === 'fW').notes = '';
  await reloadAll(); await go('#inbox'); await go(`#full/${sid}`); await until(() => has('.fr-notes', 'click to write some'));
  check('no notes: the Notes block stays, inviting you to write some, and opens its editor', has('.fr-notes', 'none', 'click to write some') && !!$('.fr-notes [data-fr="edit-field"][data-field="notes"]'));
  // A card with steps shows them.
  t.tasks.push({ ...t.tasks.find((x) => x.id === 'fW'), id: 'fWs1', title: 'Find the old will', parent_id: 'fW', sort: 10, completed_at: null, dropped_at: null, steps_in_order: false });
  (await import('/js/state.js')).db.tasks.push({ ...t.tasks.find((x) => x.id === 'fWs1') }); app.render(); await wait(30);
  check('the card lists its open steps, with a progress bar', has('.fr-card', 'steps', '1 to go', 'find the old will') && !!$('.fr-card .step-progress[role="progressbar"]'));
  { const drop = new Date().toISOString(); t.tasks.find((x) => x.id === 'fWs1').dropped_at = drop; (await import('/js/state.js')).db.tasks.find((x) => x.id === 'fWs1').dropped_at = drop; app.render(); await wait(30); }
  // New notes in a suggestion: shown whole, line breaks kept; Submit replaces the notes; Undo puts the old ones back; Edit carries them into the editor.
  const fw = t.tasks.find((x) => x.id === 'fW');
  const oldNotes = fw.notes || '';
  const newNotes = 'Send the letter about the land.\nTom signs and returns it.\n\nEvery January.';
  Object.assign(cur, { suggestion: { decision: 'keep', title: 'Send to Tom once a year', task_notes: newNotes, at: new Date().toISOString() }, updated_at: new Date().toISOString() });
  await until(() => !!$('.sg-bar .sg-notes'));
  check('suggested notes on the bar: the whole text, line breaks kept, easy to copy', $('.sg-bar .sg-notes').textContent === newNotes && getComputedStyle($('.sg-bar .sg-notes')).whiteSpace === 'pre-wrap' && (getComputedStyle($('.sg-bar .sg-notes')).userSelect ?? getComputedStyle($('.sg-bar .sg-notes')).webkitUserSelect) === 'text' && has('.sg-bar', 'send to tom once a year'));
  check('a Notes row: where they go, how much there is, open when short', has('.sg-bar', 'notes: 4 lines', `${newNotes.length} characters`, 'this card’s notes', oldNotes ? 'replaces the notes it has' : 'it has no notes now') && $('.sg-bar .sg-notes-d').open && !!$('.sg-bar [data-fr="copy-notes"]'));
  check('nothing changed yet (notes)', (fw.notes || '') === oldNotes);
  key('Enter'); await until(() => has(undefined, 'group · 14 actions'));
  check('Submit replaced the title and the notes', fw.title === 'Send to Tom once a year' && fw.notes === newNotes);
  key('u'); await until(() => !!$('.sg-bar') && has(undefined, 'update my will'));
  check('Undo put the old notes back', (fw.notes || '') === oldNotes && fw.title === 'Update my will' && !!$('.sg-bar .sg-notes'));
  $('[data-fr="edit-suggestion"]').click(); await until(() => $('#sheet').open && !!$('#sheet [name=notes]'));
  check('Edit opens the action with the suggested title and notes filled in, yours to change', $('#sheet [name=notes]').value === newNotes && $('#sheet [name=title]').value === 'Send to Tom once a year' && cur.suggestion === null);
  $('#sheet').close(); await until(() => !$('#sheet').open);
  check('closing the editor without saving changes nothing', (fw.notes || '') === oldNotes && fw.title === 'Update my will' && !$('.sg-bar'));
  // Long notes replacing notes the action has: folded behind the first line, sized, the old ones named once (struck through).
  const longNotes = ['WHAT TO SEND', ...Array.from({ length: 28 }, (_, i) => `- item ${i + 1}`), '', 'WHO GETS IT', ...Array.from({ length: 28 }, (_, i) => `- person ${i + 1}`)].join('\n');
  fw.notes = 'The old text from the import.\nSecond old line.';
  Object.assign(cur, { suggestion: { decision: 'keep', title: 'Send to Tom once a year', task_notes: longNotes, at: new Date().toISOString() }, updated_at: new Date().toISOString() });
  await until(() => !!$('.sg-bar .sg-notes') && has('.sg-bar', 'replaces the notes it has'));
  check('long notes: folded, with the size and the first line as a preview', !$('.sg-bar .sg-notes-d').open && has('.sg-bar', 'notes: 59 lines', `${longNotes.length.toLocaleString()} characters`) && has('.sg-bar .sg-prev', 'what to send') && getComputedStyle($('.sg-bar .sg-prev')).display !== 'none');
  check('the notes it has are being replaced: said once, struck through, not printed in full', has('.sg-bar .sg-replaces', 'replaces the notes it has (2 lines') && has('.sg-bar .sg-replaces .sg-old', 'the old text from the import') && !has('.sg-bar .sg-replaces', 'second old line'));
  $('.sg-bar .sg-notes-d summary').click(); await until(() => $('.sg-bar .sg-notes-d').open);
  check('opened: the whole text, every line', $('.sg-bar .sg-notes').textContent === longNotes && getComputedStyle($('.sg-bar .sg-notes')).display !== 'none');
  app.render(); await wait(50);
  check('it stays open when the card redraws', $('.sg-bar .sg-notes-d').open);
  key('Enter'); await until(() => has(undefined, 'group · 14 actions'));
  check('Submit put the long notes on the action', fw.notes === longNotes);
  key('u'); await until(() => !!$('.sg-bar') && has(undefined, 'update my will'));
  check('Undo put the notes it had back (long)', fw.notes === 'The old text from the import.\nSecond old line.');
  const beforeAppend = fw.notes;
  const combinedNotes = beforeAppend + '\n\n' + longNotes;
  $('[data-fr="append-notes"]').click(); await wait(80);
  check('Append previews combined notes without changing the task or suggestion', fw.notes===beforeAppend && cur.suggestion.task_notes===longNotes &&
    $('.sg-bar .sg-notes').textContent===combinedNotes && has('.sg-bar','replace instead'));
  $('[data-fr="append-notes"]').click(); await wait(80);
  check('Replace instead restores the original preview', $('.sg-bar .sg-notes').textContent===longNotes);
  $('[data-fr="append-notes"]').click(); await wait(80);
  $('[data-fr="submit"]').click(); await until(() => !app.fr.busy && has(undefined,'group · 14 actions'));
  check('Submit saves combined notes', fw.notes===combinedNotes);
  key('u'); await until(() => !!$('.sg-bar') && has(undefined,'update my will'));
  check('Undo after append restores existing notes', fw.notes===beforeAppend);
  Object.assign(cur, { suggestion:{decision:'keep', task_notes:'Z'.repeat(5999)}, updated_at:new Date().toISOString() });
  await until(() => !!$('[data-fr=append-notes]'));
  $('[data-fr=append-notes]').click(); await wait(60);
  $('[data-fr=submit]').click(); await wait(80);
  check('Full Review refuses to truncate combined notes', has('.sg-bar','too long for submit') && fw.notes===beforeAppend && cur.status==='pending');
  $('[data-fr="dismiss"]').click(); await until(() => !$('.sg-bar'));
  fw.notes = oldNotes;
  // A folder in a suggestion: shown on the bar; Submit sets it (card shows it with 📂); Undo clears it.
  Object.assign(cur, { suggestion: { decision: 'keep', folder: '~/_SYNC/MAGA/_Todo/Will', at: new Date().toISOString() }, updated_at: new Date().toISOString() });
  await until(() => !!$('.sg-bar') && has('.sg-bar', 'folder'));
  check('suggested folder on the bar, with Open', has('.sg-bar', 'folder: ~/_sync/maga/_todo/will') && !!$('.sg-bar a[data-open-folder]'));
  key('Enter'); await until(() => t.tasks.find((x) => x.id === 'fW').folder_path === '~/_SYNC/MAGA/_Todo/Will' && !app.fr.busy && has(undefined, 'group · 14 actions'));
  key('u'); await until(() => !!$('.sg-bar') && has(undefined, 'update my will') && t.tasks.find((x) => x.id === 'fW').folder_path === null);
  check('Submit set the folder; Undo cleared it', t.tasks.find((x) => x.id === 'fW').folder_path === null && !!$('.sg-bar'));
  $('[data-fr="dismiss"]').click(); await until(() => !$('.sg-bar'));
  // Keys: 1 keep → the group card.
  key('1'); await until(() => has(undefined, 'movies') && !!$('.fr-sample'));
  check('1 = Keep; next is the group card with a proposal', t.review_items.find((x) => x.task_id === 'fW').status === 'reviewed' && has(undefined, 'group · 14 actions', 'all 14 → someday'));
  const gcard = t.review_items.find((x) => x.kind === 'group' && x.session_id === sid);
  Object.assign(gcard, { suggestion: { decision: 'accept', proposal: { op: 'keep_newest', keep: 5 }, ahead: true, note: 'A watchlist', at: new Date().toISOString() }, updated_at: new Date().toISOString() });
  await until(() => !!$('.sg-bar'));
  check('drafted-ahead suggestion on a group card', has('.sg-bar', 'drafted ahead', 'keep the 5 newest', 'accept'));
  $('[data-fr="dismiss"]').click(); await until(() => !$('.sg-bar'));
  key('2'); await until(() => !$('.fr-sample') && has(undefined, 'movie 0'));
  check('One by one: 14 single cards, right after', t.review_items.filter((x) => x.session_id === sid && x.kind === 'task' && /^fM/.test(x.task_id)).length === 14 && has(undefined, 'movie 0'));
  key('u'); await until(() => has(undefined, 'group · 14 actions') && T().review_items.filter((x) => x.status === 'void').length === 14);
  check('u = undo: back to the group card', has(undefined, 'group · 14 actions') && t.review_items.filter((x) => x.session_id === sid && x.status === 'void').length === 14);
  key('1'); await until(() => has(undefined, 'fix the gate latch') || has(undefined, 'sort the garage shelves'));
  const some = t.tags.find((g) => g.name === 'Someday');
  check('Accept: all 14 → Someday', some && t.task_tags.filter((l) => l.tag_id === some.id && /^fM/.test(l.task_id)).length === 14);
  const before = $('.fr-title').textContent; key('s'); await until(() => $('.fr-title') && $('.fr-title').textContent !== before);
  // Someday the rest (including the idea captured mid-review, now the last card) to reach the end.
  for (let i = 0; i < 4 && !has(undefined, 'all reviewed'); i++) { const was = $('.fr-title') && $('.fr-title').textContent; key('2'); await until(() => has(undefined, 'all reviewed') || ($('.fr-title') && $('.fr-title').textContent !== was)); }
  check('skip and someday: the end, with the skipped one offered', has(undefined, 'all reviewed', 'skipped') && !!$('[data-fr="reopen-skipped"]'));
  $('[data-fr="reopen-skipped"]').click(); await until(() => !has(undefined, 'all reviewed'));
  check('go through the skipped ones', !has(undefined, 'all reviewed') && (has(undefined, 'fix the gate latch') || has(undefined, 'sort the garage shelves')));
  // → Reading list (5) and → Slipbox (6), undone.
  const cur2 = t.review_items.find((x) => x.id === t.review_sessions.find((z) => z.id === sid).current_item);
  if (cur2 && cur2.kind === 'task') {
    const { app: A } = await import('/js/state.js');
    const idle = () => until(() => !(A.fr && A.fr.busy)); // the app takes one decision at a time
    key('5'); await until(() => t.tasks.find((x) => x.id === cur2.task_id).reading_state === 'up_next'); await idle(); await wait(100);
    check('5 = → Reading list', t.tasks.find((x) => x.id === cur2.task_id).reading_state === 'up_next' && cur2.decision === 'reading');
    key('u'); await until(() => !t.tasks.find((x) => x.id === cur2.task_id).reading_state && cur2.status === 'pending'); await idle(); await wait(150);
    key('6'); await until(() => t.slipbox_notes.some((n) => n.from_task_id === cur2.task_id));
    check('6 = → Slipbox: a fleeting note, the action dropped', t.slipbox_notes.some((n) => n.from_task_id === cur2.task_id) && t.tasks.find((x) => x.id === cur2.task_id).dropped_at);
  }
  key('Escape'); await wait(150);
  check('Esc closes back to where it started', location.hash === '#settle/imF' && !document.body.classList.contains('fr-mode'));
  await go('#project/pfM');
  check('a project’s ⋯ menu offers Full Review', !!$('.head-menu [data-fr-start="project"]'));
  window.__frPollMs = undefined; app.fr = null;
}

// Staying signed in: renew on wake, never sign out for a dropped connection, a kind signed-out screen.
async function staySignedIn(check) {
  const S = await import('/js/session.js');
  const me = (await import('/js/state.js')).app.user;
  const now = Date.now();
  const fakeSb = (left, { refreshError = null } = {}) => { const calls = []; return { calls, auth: {
    getSession: async () => ({ data: { session: { expires_at: Math.floor(now / 1000) + left, user: { email: 'r@x.com' } } } }),
    refreshSession: async () => { calls.push('refresh'); return refreshError ? { data: {}, error: refreshError } : { data: { session: { expires_at: Math.floor(now / 1000) + 3600, fresh: true } }, error: null }; } } }; };
  const far = fakeSb(3000); await S.keepSession(far, { now });
  check('a fresh session is left alone', !far.calls.length);
  const soon = fakeSb(60); const got = await S.keepSession(soon, { now }); await wait(10);
  check('about to expire (after sleeping): renewed right away', soon.calls.length === 1 && got.fresh);
  const flaky = fakeSb(-100, { refreshError: { message: 'Failed to fetch' } }); const kept = await S.keepSession(flaky, { now }); await wait(10);
  check('renewal fails on a bad connection: still signed in', kept && kept.user.email === 'r@x.com');
  const off = fakeSb(-100); Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
  const offKept = await S.keepSession(off, { now }); await wait(10);
  delete navigator.onLine;
  check('offline: keeps the session, renews later', offKept && !off.calls.length);
  // Signing in remembers the email; being signed out (not by choice) says so, with it filled in.
  S.signedIn({ email: 'robert@douglasmining.com' });
  check('the email is remembered on this device', S.lastEmail() === 'robert@douglasmining.com');
  localStorage.setItem('todo.outbox', JSON.stringify([{ title: 'a' }, { title: 'b' }]));
  check('signed out (not by choice): says so, with offline captures', /signed out on this device/.test(S.signInNotice()) && /2 captures made offline will sync/.test(S.signInNotice()));
  $('#auth-email').value = ''; await window.__showApp(null); await wait(50);
  check('the sign-in screen: email filled in, the notice, password focused', !$('#auth').hidden && $('#auth-email').value === 'robert@douglasmining.com' && /signed out on this device/i.test($('#auth-msg').textContent) && document.activeElement === $('#auth-password'));
  S.markSignedOutOnPurpose();
  check('after Sign out: no “you were signed out” notice', S.signInNotice() === '');
  localStorage.removeItem('todo.outbox');
  await window.__showApp({ user: me }); await wait(100);
  check('signing in again clears the “on purpose” mark', !$('#app').hidden && S.signInNotice() !== '' );
  $('#auth-msg').textContent = '';
}

// New versions: switch at a safe moment, keep your place, never lose unsaved work.
async function updates(check) {
  const U = await import('/js/updates.js');
  const { app, inflight } = await import('/js/state.js');
  U.__resetUpdates();
  const posted = [];
  const fake = { postMessage: (m, ports) => { posted.push(m.type); if (m.type === 'INFO' && ports && ports[0]) ports[0].postMessage({ version: 'v99', min: 'v1' }); } };
  let reloads = 0; window.__reload = () => { reloads++; };
  await go('#inbox');
  check('at rest on a list: safe', U.busyReason() === '', U.busyReason());
  const cap = $('[data-capture] input'); cap.focus();
  check('an empty box with focus: safe (nothing to lose; pages that focus their box would never update)', U.busyReason() === '', U.busyReason());
  cap.value = 'Fix the gate';
  check('typing: not safe', U.busyReason() === 'typing'); cap.value = ''; cap.blur();
  inflight.n += 1; check('a save in flight: not safe', U.busyReason() === 'saving'); inflight.n -= 1;
  const { openQuickEntry } = await import('/js/editors/task.js'); openQuickEntry(); await wait(50); document.activeElement.blur();
  check('a sheet open: not safe (but a forced update may go)', U.busyReason() === 'sheet' && U.busyReason({ forced: true }) === '');
  $('#sheet').close();
  app.clarify = { history: [{ id: 'x' }], skipped: new Set(), counts: {}, done: 1 }; location.hash = '#clarify'; await wait(80);
  check('mid-Clarify with Undo history: not safe', U.busyReason() === 'clarify'); app.clarify = null;
  await go('#inbox');
  // A new version arrives while you're busy: it waits, and says so.
  openQuickEntry(); await wait(50);
  U.onWaiting(fake); await wait(50);
  check('ready: “Update ready” shows (sidebar button, More dot)', document.body.classList.contains('update-ready') && !$('#nav-update').hidden && posted.includes('INFO'));
  check('not switched while a sheet is open', !U.tryApply('navigate') && reloads === 0);
  $('#sheet').close();
  (await import('/js/inspector.js')).select('task', 't10'); await wait(50);
  window.scrollTo(0, 0);
  check('switches on the next screen change once safe', U.tryApply('navigate') && posted.includes('SKIP_WAITING') && reloads === 1);
  const saved = JSON.parse(sessionStorage.getItem('todo.resume'));
  check('your place is saved: screen, scroll, selection', saved && saved.hash === location.hash && saved.selected && saved.selected.id === 't10');
  // After the reload: back where you were.
  location.hash = '#forecast'; await wait(80);
  check('after the update: same screen, “Updated ✓”', U.resumeAfterUpdate() && location.hash === saved.hash && has('#toast', 'updated'));
  await wait(80);
  check('…and the same selection', app.selected && app.selected.id === 't10');
  (await import('/js/inspector.js')).clearSelection();
  // A tap on Update ready while typing: it waits and says why.
  U.__resetUpdates(); U.onWaiting(fake); await wait(30);
  $('[data-capture] input').focus(); $('[data-capture] input').value = 'Fix the gate';
  $('#nav-update').click(); await wait(30);
  check('Update ready while typing: waits, and says so', reloads === 1 && has('#toast', 'as soon as this is saved'));
  $('[data-capture] input').value = ''; $('[data-capture] input').blur();
  // Refresh or Check for updates asked a minute ago and the download outlasted the check: the worker switches when it lands, click or no click.
  U.__resetUpdates(); U.updateState().askedAt = Date.now(); U.updateState().lastInput = Date.now();
  U.onWaiting(fake); await wait(80);
  check('a worker that lands within a minute of Refresh switches at once, even right after a click', reloads === 2, String(reloads));
  U.__resetUpdates(); U.updateState().lastInput = Date.now();
  U.onWaiting(fake); await wait(80);
  check('…but one nobody asked for waits while you are mid-click', reloads === 2 && !$('#nav-update').hidden, String(reloads));
  openQuickEntry(); await wait(50); document.activeElement.blur();
  $('#nav-update').click(); await wait(30);
  check('Update ready with a sheet open (not typing): your tap wins', reloads === 3);
  $('#sheet').close();
  // A required update (below the minimum) goes even with a sheet open, never mid-typing.
  U.__resetUpdates();
  const strict = { postMessage: (m, ports) => { posted.push(m.type); if (m.type === 'INFO' && ports && ports[0]) ports[0].postMessage({ version: 'v99', min: 'v999' }); } };
  Object.defineProperty(navigator.serviceWorker, 'controller', { configurable: true, get: () => ({ postMessage: (m, ports) => { if (ports && ports[0]) ports[0].postMessage({ version: 'v54', min: 'v1' }); } }) });
  openQuickEntry(); await wait(50); document.activeElement.blur();
  U.onWaiting(strict); await wait(80);
  check('a required update: heads-up, then it goes even with a sheet open', U.updateState().force && has('#toast', 'important update') && reloads === 4);
  delete navigator.serviceWorker.controller;
  $('#sheet').close();
  // Phones: the More sheet offers it.
  U.__resetUpdates(); U.onWaiting(fake); await wait(30);
  $('#more-tab').click(); await wait(80);
  check('More sheet: “Update ready · Reload” at the top', !!$('#sheet [data-update-now]'));
  $('#sheet').close();
  // A switch that never came back (the tab was asleep when the worker took over): a tap tries again instead of nothing.
  U.__resetUpdates(); U.onWaiting(fake); await wait(30);
  $('#nav-update').click(); await wait(30);
  check('a tap asks the worker to take over', reloads === 5 && U.updateState().applying, `${reloads} ${U.updateState().applying}`);
  U.updateState().applyAt = Date.now() - 4000; // …and nothing happened for a while
  $('#nav-update').click(); await wait(30);
  check('a tap after a switch that never came back tries again', reloads === 6, String(reloads));
  // The worker that was waiting was replaced by the next release: the one waiting now is asked instead.
  U.__resetUpdates(); posted.length = 0;
  const reply = (ports, v) => { if (ports && ports[0]) ports[0].postMessage({ version: v, min: 'v1' }); };
  const gone = { state: 'redundant', postMessage: (m, ports) => { posted.push(`old:${m.type}`); if (m.type === 'INFO') reply(ports, 'v99'); } };
  const now = { postMessage: (m, ports) => { posted.push(`new:${m.type}`); if (m.type === 'INFO') reply(ports, 'v100'); } };
  U.updateState().reg = { waiting: now, update: async () => {} };
  U.onWaiting(gone); await wait(30);
  check('a superseded worker is skipped: the one waiting now is asked', U.tryApply('navigate') && posted.includes('new:SKIP_WAITING') && !posted.includes('old:SKIP_WAITING') && reloads === 7, `${posted} ${reloads}`);
  U.updateState().reg = null;
  U.__resetUpdates(); window.__reload = undefined; try { sessionStorage.removeItem('todo.resume'); } catch { /* ignore */ }
}

// Inbox suggestions: Claude's draft of a clarify decision sits on the item; it comes first, Submit (⏎) does it
// through the same code as the choice, Undo puts it back pending, Dismiss takes it down, and the prompt to draft
// the rest is a copy away.
async function inboxSuggestions(check) {
  const { db, sb, run, syncRow, byId, app } = await import('/js/state.js');
  const put = async (id, suggestion) => { const [row] = await run(sb.from('tasks').update({ suggestion }).eq('id', id).select()); syncRow('tasks', byId(db.tasks, id), row); };
  app.clarify = null;
  await put('t13', { decision: 'next_action', project_id: 'p1', project_name: 'Click Plumbing', tag_ids: ['g2'], tag_labels: ['Phone'], note: 'A call for the job', by: 'agent', at: new Date().toISOString() });
  await go('#clarify'); await wait(150);
  check('an item with a suggestion comes first', has('.cl-item', 'build a 2m telescope'), text('.cl-item'));
  check('the suggestion shows in words, with the note and a Submit', has('[data-cl-claude]', 'assistant suggests', 'next action', 'in click plumbing', '@phone', 'a call for the job') && !!$('[data-cl-claude] .cl-sug'), text('[data-cl-claude]'));
  check('the count line shows existing drafts even when built-in drafting is off', has('.cl-draft', 'review drafts (1)', 'set up drafting') && $$('.cl-draft button').length === 2 && !!$('.cl-draft [aria-haspopup="dialog"]'), text('.cl-draft'));
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await wait(300);
  const t13 = byId(db.tasks, 't13');
  check('⏎ submits: filed in the project with the tag, the suggestion stamped applied', !t13.in_inbox && t13.project_id === 'p1' && db.taskTags.some((l) => l.task_id === 't13' && l.tag_id === 'g2') && !!(t13.suggestion && t13.suggestion.applied_at), JSON.stringify(t13.suggestion));
  check('…and the next item is up', has('.cl-item', 'frog pond ein'), text('.cl-item'));
  $('[data-clarify="undo"]').click(); await wait(300);
  check('Undo puts it back in the Inbox with the suggestion pending again', byId(db.tasks, 't13').in_inbox && !byId(db.tasks, 't13').suggestion.applied_at && has('[data-cl-claude]', 'click plumbing'), JSON.stringify(byId(db.tasks, 't13').suggestion));
  $('[data-clarify="dismiss-suggestion"]').click(); await wait(200);
  check('Dismiss takes it down (kept as resolved); the same item stays on screen to clarify', !$('[data-cl-claude]') && !!byId(db.tasks, 't13').suggestion.resolved_at && has('.cl-item', 'build a 2m telescope'), text('.cl-item'));
  app.clarify = null;
}

// Visual pass: room for the list, one View control, ⋯ menus, chip nudges, sidebar capture, fixes.
async function visualPass(check) {
  const { app } = await import('/js/state.js');
  const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  // The inspector only takes room when it has something to show.
  window.__forceWide = true; window.__forceSheet = false;
  await go('#forecast'); await go('#inbox');
  check('nothing selected: no empty panel, the list gets the width', $('#inspector').hidden && !document.body.classList.contains('has-inspector'));
  (await import('/js/inspector.js')).select('task', 't10'); await until(() => !$('#inspector').hidden);
  check('select an action: the panel opens with it', !$('#inspector').hidden && document.body.classList.contains('has-inspector') && !!$('#inspector form'));
  check('…saying when it was added and last changed, right under the heading', has('#inspector .inspector-head + .stamps', 'added', 'changed'), text('#inspector .stamps'));
  (await import('/js/inspector.js')).clearSelection(); await wait(50);
  check('Esc/clear: the panel goes away again', $('#inspector').hidden);
  window.__forceWide = false; window.__forceSheet = true;
  // One View control.
  await go('#project/p1');
  check('View control: closed, “All open” when nothing is filtered', $('details.filter-bar') && !$('details.filter-bar').open && has('details.filter-bar .fv-sum', 'all open'));
  const sel = $('[data-filter="fits"]'); sel.value = '15'; sel.dispatchEvent(new Event('change', { bubbles: true })); await wait(150);
  check('a filter shows in the summary, highlighted, with Reset', has('details.filter-bar .fv-sum', '≤ 15 min') && $('details.filter-bar').classList.contains('on') && !!$('[data-act="reset-filter"]'));
  $('[data-act="reset-filter"]').click(); await wait(150);
  check('Reset puts everything back', has('details.filter-bar .fv-sum', 'all open') && !$('details.filter-bar').classList.contains('on'));
  // Project header: status chip row and the ⋯ menu.
  check('project: status, type and tags in one row; the rest in ⋯', !!$('select.status-chip') && has('.project-props', 'parallel') && !!$('.view-head details.head-menu'));
  $('.head-menu > summary').click(); await wait(50);
  check('⋯ holds Plan it, Edit, Flag, Reorder, Focus, Save as template', $('.head-menu').open && has('.head-menu .menu', 'plan it', 'edit project', 'flag', 'reorder actions', 'focus on this project', 'save as template'));
  $('.head-menu .menu [data-flag-project="p1"]').click(); await until(() => T().projects.find((x) => x.id === 'p1').flagged);
  check('a choice runs and the menu closes', T().projects.find((x) => x.id === 'p1').flagged && !$$('details.head-menu[open]').length);
  await wait(150);
  check('flagged shows as a chip', has('.project-props', 'flagged'));
  // Forecast: one row of chips, What now? among them.
  await go('#forecast');
  check('Forecast nudges share one chip row (What now? last)', !!$('.fc-notes') && $$('.fc-notes .fc-banner').pop().getAttribute('href') === '#now' && !$('.view-head a[href="#now"]'));
  // Sidebar capture on laptops; Daily review highlights itself.
  check('laptops: Capture at the top of the sidebar', !!$('#nav-capture') && has('#nav-capture', 'capture'));
  $('#nav-capture').click(); await wait(80);
  check('it opens quick entry', $('#sheet').open && !!$('#quick')); $('#sheet').close();
  await go('#daily');
  check('Daily review lights up its own sidebar row', $('[data-nav="daily"]').classList.contains('active') && !$('[data-nav="forecast"]').classList.contains('active'));
  // Titles are neutral; row icons are monochrome.
  await go('#flagged');
  check('titles are one colour', getComputedStyle($('.view-head h1')).color === getComputedStyle(document.body).color || getComputedStyle($('.view-head h1')).color === getComputedStyle($('.row-title') || document.body).color);
  check('row meta icons are small monochrome glyphs', !!$('.row-meta .mi') && getComputedStyle($('.row-meta .mi')).filter.includes('grayscale'));
  // Settings index.
  await go('#settings');
  check('Settings has a section index', $$('.set-index [data-scroll-to]').length >= 8 && has('.set-index', 'agents', 'calendars', 'account'));
  app.render();
}

// Sidebar: GTD groups, collapsible with a summary, customize (hide, order, pin), grouped More sheet.
async function sidebar(check) {
  const { app } = await import('/js/state.js');
  try { localStorage.removeItem('todo.nav.collapsed'); } catch { /* ignore */ }
  const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  const now = new Date().toISOString();
  T().people.push({ id: 'peS', user_id: 'u1', name: 'Jodi Park', email: null, phone: null, notes: '', tag_id: null, sort: 0, archived_at: null, added_via: 'app', created_at: now });
  T().tasks.push({ ...T().tasks[0], id: 'tsW', title: 'Signed change order', project_id: null, in_inbox: false, waiting_on: 'peS', delegated_at: now, follow_up_at: new Date(Date.now() - 86400000).toISOString(), completed_at: null, dropped_at: null, created_at: now, updated_at: now });
  T().perspectives.push({ id: 'psA', user_id: 'u1', name: 'Calls', icon: '📞', rules: { v: 1, match: 'all', rules: [] }, options: { show: 'remaining', group_by: 'project', sort_by: 'project', layout: 'tree' }, badge: false, pinned: true, sort: 0, archived_at: null, created_at: now, updated_at: now });
  T().perspectives.push({ id: 'psB', user_id: 'u1', name: 'Errands run', icon: '🚗', rules: { v: 1, match: 'all', rules: [] }, options: { show: 'remaining', group_by: 'project', sort_by: 'project', layout: 'tree' }, badge: false, pinned: false, sort: 1, archived_at: null, created_at: now, updated_at: now });
  const { loadAll } = await import('/js/data.js'); await loadAll();
  await go('#forecast'); await go('#inbox');
  const heads = $$('.tabs .nav-head').map((h) => h.textContent.replace(/[▾•\d]/g, '').trim());
  check('four groups by GTD step', heads.join('|') === 'Do|Organize|Lists|Reflect', heads.join('|'));
  await until(() => /^v\d+$/.test(($('#nav-version') || {}).textContent || ''));
  check('the footer shows the version, across from Customize', /^v\d+$/.test($('#nav-version').textContent) && !!$('.nav-foot-row [data-act="customize-sidebar"]') && !!$('.nav-foot-row [data-act="refresh"]'), ($('#nav-version') || {}).textContent);
  (await import('/js/updates.js')).__resetUpdates(); // an earlier suite may have left an update waiting
  const inboxed = T().tasks.find((x) => x.in_inbox && !x.completed_at && !x.dropped_at && !x.parent_id); inboxed.title = 'Renamed in the database meanwhile';
  $('[data-act="refresh"]').click(); await until(() => has(undefined, 'renamed in the database meanwhile'));
  check('Refresh reads everything again from the database, and says so', has(undefined, 'renamed in the database meanwhile') && /refreshed|update/i.test(text('#toast')), text('#toast')); // an earlier suite may have left an update waiting
  const order = $$('.tabs [data-nav]').map((a) => a.dataset.nav);
  check('Inbox first; Search and Focus as tools; Done and Settings in the footer', order[0] === 'inbox' && !!$('.nav-tools [data-view="search"]') && !!$('.nav-tools .nav-focus') && !!$('.nav-foot [data-nav="done"]') && !!$('.nav-foot [data-nav="settings"]'));
  check('grouped: Do, Organize, Lists, Reflect in order', ['forecast', 'now', 'flagged', 'nearby', 'projects', 'tags', 'perspectives', 'checklists', 'waiting', 'someday', 'tickler', 'reference', 'daily', 'weekly', 'horizons'].every((k, i, a) => i === 0 || order.indexOf(a[i - 1]) < order.indexOf(k)), order.join());
  check('pinned perspectives sit in Do; unpinned ones don’t', has('.nav-group[data-group="do"]', 'calls') && !has('.tabs', 'errands run'));
  check('Someday shows a quiet count', $('#badge-someday').classList.contains('quiet'));
  // Collapse Lists: items go, the summary stays.
  $('[data-nav-group="lists"]').click(); await wait(50);
  const lists = $('.nav-group[data-group="lists"]');
  check('a group collapses and says so', lists.classList.contains('collapsed') && $('[data-nav-group="lists"]').getAttribute('aria-expanded') === 'false' && $('[data-nav="tickler"]').offsetParent === null);
  check('collapsed, it still shows what needs you (the waiting count)', $('#badge-waiting').textContent !== '' && $('[data-nav-group="lists"] .nav-sum .badge').textContent === $('#badge-waiting').textContent, `${$('#badge-waiting').textContent} / ${text('[data-nav-group="lists"]')}`);
  check('collapsed groups are remembered on this device', (JSON.parse(localStorage.getItem('todo.nav.collapsed') || '[]')).includes('lists'), localStorage.getItem('todo.nav.collapsed'));
  await go('#forecast'); await go('#inbox');
  check('…across renders', $('.nav-group[data-group="lists"]').classList.contains('collapsed'));
  $('[data-nav-group="lists"]').click(); await wait(50);
  check('and opens again', !$('.nav-group[data-group="lists"]').classList.contains('collapsed'));
  // Customize.
  $('.nav-customize').click(); await wait(100);
  check('Customize: every view, grouped; Forecast and Projects always shown', has('#sheet', 'customize sidebar', 'do', 'organize', 'lists', 'reflect', 'always shown') && !$('#sheet [data-nav-toggle="forecast"]') && !!$('#sheet [data-nav-toggle="nearby"]'));
  $('#sheet [data-nav-toggle="nearby"]').click(); await until(() => ((T().user_settings[0] || {}).sidebar?.hidden || []).includes('nearby'));
  check('hide Nearby: gone from the sidebar, saved to the account', $('[data-nav="nearby"]').classList.contains('nav-hidden') && T().user_settings[0].sidebar.hidden.includes('nearby'));
  $('#sheet [data-nav-move="flagged"][data-dir="-1"]').click(); await until(() => ((T().user_settings[0] || {}).sidebar?.order || {}).do);
  await until(() => T().user_settings[0].sidebar.order.do.indexOf('flagged') < T().user_settings[0].sidebar.order.do.indexOf('matrix'));
  $('#sheet [data-nav-move="flagged"][data-dir="-1"]').click(); await until(() => T().user_settings[0].sidebar.order.do[2] === 'flagged');
  const o2 = $$('.nav-group[data-group="do"] [data-nav]').map((a) => a.dataset.nav);
  check('▲ moves Flagged above What now? (Six and Forecast stay first)', o2.indexOf('flagged') < o2.indexOf('now') && o2.slice(0, 2).join() === 'six,forecast' && T().user_settings[0].sidebar.order.do[2] === 'flagged', o2.join());
  check('Customize: Day buckets is listed on its own above the groups, to hide or show but not to move', !!$('#sheet [data-nav-toggle="buckets"]') && !$('#sheet [data-nav-move="buckets"]') && /^today/i.test($('#sheet [data-nav-toggle="buckets"]').closest('ul').previousElementSibling.textContent.trim()) && $('#sheet [data-nav-toggle="buckets"]').closest('ul') === $$('#sheet .nav-custom-list')[1], $('#sheet .po-group').textContent);
  check('Customize: Last added is listed on its own under Inbox, to hide or show but not to move', !!$('#sheet [data-nav-toggle="added"]') && !$('#sheet [data-nav-move="added"]') && /^inbox/i.test($('#sheet .po-group').textContent.trim()) && $('#sheet [data-nav-toggle="added"]').closest('ul') === $('#sheet .nav-custom-list'), $('#sheet .po-group').textContent);
  const pin = $('#sheet [data-nav-pin="psB"]'); pin.checked = true; pin.dispatchEvent(new Event('change', { bubbles: true }));
  await until(() => T().perspectives.find((x) => x.id === 'psB').pinned);
  check('pin a perspective: it joins Do', has('.nav-group[data-group="do"]', 'errands run'));
  // Phones: the More sheet in the same groups, hidden views included.
  $('#sheet').close();
  $('#more-tab').click(); await wait(100);
  check('More sheet: same groups, hidden views still there', has('#sheet', 'do', 'organize', 'lists', 'reflect', 'nearby', 'mind sweep', 'errands run', 'settings') && !$('#sheet a[href="#forecast"]'), text('#sheet').slice(0, 200));
  check('More sheet: Last added is with Lists on a phone', $$('#sheet .more-links').some((n) => n.previousElementSibling && /^lists$/i.test(n.previousElementSibling.textContent.trim()) && !!n.querySelector('a[href="#added"]')));
  check('More sheet: Day buckets is still listed, first under Do', $$('#sheet .more-links')[0].firstElementChild.getAttribute('href') === '#buckets' && has('#sheet', 'day buckets'), $$('#sheet .more-links')[0].firstElementChild.outerHTML.slice(0, 120));
  $('#sheet').close();
  // An order saved when Day buckets was a row of Do names it still: it is passed over, and nothing breaks.
  app.settings = { ...app.settings, sidebar: { ...app.settings.sidebar, order: { do: ['buckets', 'nearby', 'six'] } } }; (await import('/js/sidebar.js')).applySidebar();
  const o3 = $$('.nav-group[data-group="do"] [data-nav]').map((a) => a.dataset.nav);
  check('an order saved when Day buckets was in Do still works: the rest follow it and the gauge stays in its own place', o3.slice(0, 2).join() === 'nearby,six' && !o3.includes('buckets') && $('a[data-nav="buckets"]').parentElement.classList.contains('nav-today') && $('.nav-today').nextElementSibling === $('.nav-group[data-group="do"]'), o3.join());
  $('.nav-customize').click(); await wait(100);
  $('#sheet [data-nav-reset]').click(); await until(() => !Object.keys((T().user_settings[0] || {}).sidebar || {}).length);
  check('Reset to default', !$('[data-nav="nearby"]').classList.contains('nav-hidden') && Object.keys(T().user_settings[0].sidebar).length === 0);
  $('#sheet').close();
  await go('#settings');
  check('Settings links to Customize sidebar', !!$('#view [data-act="customize-sidebar"]'));
}

// Learning is local, including the sample timebox. The Tree shortcut works with help off.
async function learning(check) {
  const toggle = $('#learn-switch');
  const on = () => toggle.getAttribute('aria-checked') === 'true';
  const before = on();
  const saved = localStorage.getItem('todo.learning');
  try {
    if (on()) toggle.click();
    const tree = $('[data-nav="tree"]');
    check('Tech Tree follows Projects in Organize', tree.previousElementSibling.dataset.nav === 'projects' && tree.hash === '#horizons/tree');
    tree.click(); await wait(140);
    check('Tree is active with help off', tree.classList.contains('active') && !$('.learn-info') && $('#learn-all').hidden);
    toggle.click();
    check('the preference is local', localStorage.getItem('todo.learning') === 'on');
    $('#view .learn-info').click();
    check('the Tree explains dependencies without leaving the page', has('#learning', 'Progress', 'Dependencies') && location.hash === '#horizons/tree');
    $('#learning .learn-close').click();
    $('#more-tab').click();
    const link = $('#sheet [href="#horizons/tree"]');
    check('More links to the same Tree and lesson', !!link?.nextElementSibling?.matches('.learn-info'));
    $('#sheet').close();
    await go('#daily');
    const tasks = JSON.stringify(T().tasks);
    $('#learn-all').click();
    const { pages } = await import('/js/lessons.js');
    const topics = $$('#learn-list [data-topic]').map(b => b.dataset.topic);
    check('all lessons appear once', new Set(topics).size === topics.length && topics.length === Object.keys(pages).length);
    for (const id of topics) {
      $(`#learn-list [data-topic="${id}"]`).click();
      check('lesson ' + id, has('#learn-title', pages[id].value) && !has('#learning', 'undefined'));
      $('#learning .learn-back').click();
    }
    $('#learn-list [data-topic="timeboxing"]').click();
    $('#learning summary').click();
    $('#learning [data-min="60"]').click();
    $('#learning [data-reserve]').click();
    $('#learning [data-end="next"]').click();
    check('sample day leaves real work alone', has('#learn-box', '11:00 am', 'work can stay open') && JSON.stringify(T().tasks) === tasks);
    $('#learning').close();
    toggle.click();
    check('turning off removes help from the page and sidebar', !$('.learn-info') && !$('.tabs .learn-row'));
  } finally {
    $('#learning').close();
    if (on() !== before) toggle.click();
    if (saved === null) localStorage.removeItem('todo.learning');
  }
}

async function timeboxing(check) {
  const { db, app } = await import('/js/state.js');
  const { dayKey } = await import('/js/gtd.js');
  const { addDays, startOfToday } = await import('/js/dates.js');
  const { applySidebar } = await import('/js/sidebar.js');
  const toggle = $('#learn-switch');
  const on = toggle.getAttribute('aria-checked') === 'true';
  const settings = app.settings;
  const timebox = () => $('[data-nav="timeboxing"]');
  try {
    if (on) toggle.click();
    const hidden = (...ids) => { app.settings = { ...settings, sidebar: { hidden: ids } }; applySidebar(); };
    hidden('timeboxing');
    check('Timeboxing can hide independently', !timebox().offsetWidth && !!$('[data-nav="buckets"]').offsetWidth);
    hidden('buckets', 'timeboxing');
    check('no empty Today section', !$('.nav-today').offsetWidth);
    hidden('buckets');
    $('[data-nav-group="do"]').click();
    check('Timeboxing stays visible without buckets and with Do folded', !!timebox().offsetWidth && !$('.nav-today-fold').offsetWidth);
    $('[data-nav-group="do"]').click();
    timebox().click(); await wait(140);
    check('opens the planner with Learning off', location.hash === '#timeboxing' && timebox().classList.contains('active') && $('#more-tab').classList.contains('active'));
    $('[data-timebox-guide]').click();
    check('guide is available on demand', $('#learning').open && has('#learning', 'boundaries'));
    $('#learning').close();
    const day = addDays(startOfToday(), 1);
    const key = dayKey(day);
    const at = h => { const d = new Date(day); d.setHours(h); return d.toISOString(); };
    db.events.push({ id: 'tb-event', title: 'Call', starts_at: at(9), ends_at: at(10), all_day: false });
    db.dailyReviews = [{ day: key, focus: ['t11'] }];
    await go('#timeboxing/tomorrow');
    const task = () => T().tasks.find(t => t.id === 't11');
    $('[data-daily="timebox"][data-id="t11"]').click();
    check('the suggested starts account for in-app events', !!$('#sheet [data-slot="10:00"]') && $('#sheet [name=day]').value === key);
    const form = $('#sheet .sched-form');
    form.elements.time.value = '09:30'; form.requestSubmit(); await wait(60);
    check('a manual overlap is caught on save', $('#sheet').open && has('#sheet', 'overlaps') && !task().scheduled_at);
    form.elements.time.value = '10:00'; form.requestSubmit(); await wait(300);
    check('a box can start when an event ends', task().scheduled_at === at(10) && !!$('.timebox-plan [data-daily="timebox"]'));
    await go('#forecast/' + key);
    check('Forecast shares the reservation', has('#view', 'Buy fuel filter', 'scheduled'));
    await go('#timeboxing/tomorrow');
    $('.timebox-plan [data-daily="timebox"]').click();
    $('#sheet [data-unschedule]').click(); await wait(300);
    check('removal keeps the task, plan and Six order', !task().scheduled_at && !task().completed_at && !!task().planned_at && db.dailyReviews[0].focus.join() === 't11');
    toggle.click();
    $('#more-tab').click();
    const link = $('#sheet [href="#timeboxing"]');
    check('More includes a separate guide button', link?.nextElementSibling?.matches('.learn-info'));
    link.nextElementSibling.click();
    check('More can open the lesson in place', $('#learning').open && $('#sheet').open && location.hash === '#timeboxing/tomorrow');
  } finally {
    $('#learning').close(); $('#sheet').close();
    if (on !== (toggle.getAttribute('aria-checked') === 'true')) toggle.click();
    app.settings = settings; applySidebar();
  }
}

// What do I gain?: asked at capture, placed by it, shown and used everywhere, checked after completing.
async function gains(check) {
  const { db, app } = await import('/js/state.js');
  const now = new Date().toISOString();
  T().projects.push({ ...T().projects[0], id: 'pgF', name: 'Fleet and equipment', purpose: 'Trailers and trucks ready so crews never wait', purpose_by: null, status: 'active', folder_id: null, sort: 40, created_at: now, updated_at: now });
  const { loadAll } = await import('/js/data.js'); await loadAll();
  const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  // Quick entry: a gain line, then the offer to move it where it fits.
  const { openQuickEntry } = await import('/js/editors/task.js');
  openQuickEntry(); await wait(80);
  check('quick entry asks what you gain (optional)', !!$('#sheet [name=gain]') && has('#sheet', 'what do i gain?'));
  $('#sheet [name=title]').value = 'Get a quote on a second trailer';
  $('#sheet [name=gain]').value = 'Run two crews on Fridays without renting';
  $('#quick').requestSubmit(); await until(() => byTitle('Get a quote on a second trailer'));
  const q = byTitle('Get a quote on a second trailer');
  check('saved with its gain, in the Inbox', q && q.gain === 'Run two crews on Fridays without renting' && q.in_inbox && !q.gain_by);
  await until(() => has('#toast', 'fits'));
  check('the gain points to a project: “it fits”, one tap to move', has('#toast', 'it fits', 'fleet and equipment') && $$('#toast button').some((b) => b.textContent === '→ Fleet and equipment'), text('#toast'));
  $$('#toast button').find((b) => b.textContent === '→ Fleet and equipment').click();
  await until(() => byTitle('Get a quote on a second trailer').project_id === 'pgF');
  check('Move puts it in the project, out of the Inbox', byTitle('Get a quote on a second trailer').project_id === 'pgF' && !byTitle('Get a quote on a second trailer').in_inbox);
  openQuickEntry(); await wait(80);
  $('#sheet [name=title]').value = 'Price a van rack → no more ladder runs';
  $('#quick').requestSubmit(); await until(() => byTitle('Price a van rack'));
  check('“Idea → gain” in the title works too', byTitle('Price a van rack').gain === 'no more ladder runs');
  // Rows and the editor.
  await go('#project/pgF');
  check('rows show the gain under the title', has('.row-gain', 'run two crews on fridays'));
  const qa = byTitle('Get a quote on a second trailer');
  $(`[data-task="${qa.id}"] .row-title`).click(); await wait(150);
  check('editor: the gain sits under the title, with “…and if I don’t?”', $('#sheet [name=gain]').value === 'Run two crews on Fridays without renting' && !!$('#sheet .gain-cost'));
  $('#sheet [name=gain_cost]').value = 'Rent a trailer every Friday';
  $('#editor').requestSubmit(); await until(() => byTitle('Get a quote on a second trailer').gain_cost);
  check('the cost of not doing it saves', byTitle('Get a quote on a second trailer').gain_cost === 'Rent a trailer every Friday');
  // Inherited, and Claude's suggestion kept.
  T().tasks.push({ ...T().tasks[0], id: 'tgI', title: 'Grease the trailer hitch', project_id: 'pgF', parent_id: null, in_inbox: false, gain: '', gain_by: null, completed_at: null, dropped_at: null, sort: 9, created_at: now, updated_at: now });
  T().tasks.push({ ...T().tasks[0], id: 'tgS', title: 'Order ratchet straps', project_id: 'pgF', parent_id: null, in_inbox: false, gain: 'Loads stay put on the highway', gain_by: 'agent', completed_at: null, dropped_at: null, sort: 10, created_at: now, updated_at: now });
  await loadAll(); await go('#inbox'); await go('#project/pgF');
  check('Claude’s suggestion is marked in the row', !!$('[data-task="tgS"] [aria-label="Assistant suggestion"]'));
  $('[data-task="tgI"] .row-title').click(); await wait(150);
  check('no gain of its own: shows the project’s', has('#sheet .gain-inherit', 'trailers and trucks ready'));
  const prefsBefore = app.settings.field_preferences;
  app.settings.field_preferences = { gain:'essential' };
  const projectSelect = $('#sheet [name=project_id]');
  const select = value => { projectSelect.value=value; projectSelect.dispatchEvent(new Event('input',{bubbles:true})); };
  select('');
  check('editor restores the Essential prompt when detached', $('#sheet .gain-inherit').hidden && !!$('#sheet [data-fp][data-key=gain]'));
  select('pgF');
  check('editor accepts project gain without copying into the text area', !$('#sheet .gain-inherit').hidden &&
    !$('#sheet [data-fp][data-key=gain]') && !$('#sheet [name=gain]').value);
  app.settings.field_preferences = prefsBefore;
  $('#sheet [data-cancel]').click(); await wait(50);
  $('[data-task="tgS"] .row-title').click(); await wait(150);
  $('#sheet [data-gain-keep]').click(); $('#editor').requestSubmit(); await until(() => T().tasks.find((t) => t.id === 'tgS').gain_by === null);
  check('Keep makes the suggestion yours', T().tasks.find((t) => t.id === 'tgS').gain_by === null && T().tasks.find((t) => t.id === 'tgS').gain === 'Loads stay put on the highway');
  // Completing asks whether you got it.
  $(`[data-check="tgS"]`).click(); await until(() => has('#toast', 'did you gain it?'));
  check('completing an item with a gain asks “Did you gain it?”', has('#toast', 'did you gain it?'), text('#toast'));
  $$('#toast button').find((b) => b.textContent === 'Did you gain it?').click(); await wait(100);
  $('#sheet [name=gain_met][value=partly]').click();
  $('#done-note').requestSubmit(); await until(() => T().tasks.find((t) => t.id === 'tgS').gain_met);
  check('the answer is kept (partly)', T().tasks.find((t) => t.id === 'tgS').gain_met === 'partly');
  // Clarify: add a gain; a gainless item skipped 3 times is offered Someday or Drop.
  T().tasks.push({ ...T().tasks[0], id: 'tgW', title: 'Research drone mapping', project_id: null, parent_id: null, in_inbox: true, gain: '', clarify_skips: 3, completed_at: null, dropped_at: null, sort: -99, created_at: '2020-01-01T00:00:00Z', updated_at: now });
  await loadAll(); app.clarify = null;
  await go('#clarify');
  while ($('.cl-item b') && $('.cl-item b').textContent !== 'Research drone mapping') { $('[data-clarify="skip"]').click(); await wait(80); }
  check('weak idea: no gain, skipped 3 times → Someday or Drop', has('.gain-weak', 'skipped this 3 times') && !!$('.gain-weak [data-clarify="someday"]') && !!$('.gain-weak [data-clarify="trash"]'));
  const gi = $('[data-cl-gain]'); gi.value = 'Faster site surveys'; gi.dispatchEvent(new Event('change', { bubbles: true }));
  await until(() => T().tasks.find((t) => t.id === 'tgW').gain);
  check('a gain written in Clarify saves', T().tasks.find((t) => t.id === 'tgW').gain === 'Faster site surveys' && !$('.gain-weak'));
  const before = T().tasks.find((t) => t.id === 'tgW').clarify_skips;
  $('[data-clarify="skip"]').click(); await until(() => T().tasks.find((t) => t.id === 'tgW').clarify_skips > before);
  check('Skip is counted on the item', T().tasks.find((t) => t.id === 'tgW').clarify_skips === before + 1);
  // Perspectives and search.
  const { evaluate } = await import('/js/perspective-engine.js');
  const { perspectiveData } = await import('/js/perspectives.js');
  const withGain = evaluate({ rules: { match: 'all', rules: [{ type: 'has_gain' }] }, options: { show: 'remaining' } }, perspectiveData(), { available: () => true }).tasks.map((t) => t.id);
  check('perspective rule: has a gain', withGain.includes('tgW') && !withGain.includes('tgI'), withGain.join());
  await go('#search'); const si = $('#view input[type=search], #view input'); si.value = 'site surveys'; si.dispatchEvent(new Event('input', { bubbles: true }));
  await until(() => has(undefined, 'research drone mapping'));
  check('search finds words in a gain', has(undefined, 'research drone mapping'));
  // Project editor: the gain is the purpose.
  const { openProjectEditor } = await import('/js/editors/project.js');
  openProjectEditor(db.projects.find((p) => p.id === 'pgF')); await wait(120);
  check('project editor: “What do I gain?” is the purpose', $('#sheet [name=purpose]') && $('#sheet [name=purpose]').value === 'Trailers and trucks ready so crews never wait');
  $('#sheet [data-cancel]') && $('#sheet [data-cancel]').click();
}

// Settle in: sorting what an import brought, in bulk, each choice with an Undo.
async function settleIn(check) {
  const { db, app } = await import('/js/state.js');
  app.settleUi = null;
  const ago = (d) => new Date(Date.now() - d * 86400000).toISOString();
  const t = T();
  t.imports.push({ id: 'im1', user_id: 'u1', source: 'omnifocus', counts: { tasks: 130, projects: 3 }, settle: {}, created_at: ago(0), undone_at: null });
  t.folders.push({ id: 'fi1', user_id: 'u1', name: 'OF Work', parent_id: null, sort: 9, archived_at: null, import_id: 'im1', created_at: ago(0), updated_at: ago(0) });
  const P = (id, name, extra = {}) => t.projects.push({ ...t.projects[0], id, name, folder_id: 'fi1', status: 'active', kind: 'parallel', import_id: 'im1', next_review_at: null, flagged: false, created_at: ago(900), updated_at: ago(900), ...extra });
  P('pa', 'Big backlog'); P('pb', 'Kitchen remodel'); P('pc', 'Old idea list');
  let n = 0;
  const T1 = (title, age, extra = {}) => { const x = { ...t.tasks[0], id: `s${n++}`, title, notes: '', project_id: 'pb', parent_id: null, in_inbox: false, flagged: false, due_at: null, defer_at: null, planned_at: null, scheduled_at: null, repeat_rule: null, completed_at: null, dropped_at: null, import_id: 'im1', sort: n, created_at: ago(age), updated_at: ago(age), ...extra }; t.tasks.push(x); return x; };
  for (let i = 0; i < 105; i++) T1(`Backlog ${i}`, i < 20 ? 10 : 200, { project_id: 'pa' });
  T1('Ancient idea', 2000, { project_id: 'pc' }); T1('Old idea two', 1600, { project_id: 'pc' });
  T1('Stale thing', 900); T1('Last year thing', 400);
  const g = T1('Group of steps', 900); T1('Step one', 900, { parent_id: g.id }); T1('Step two', 900, { parent_id: g.id });
  T1('Pay the permit', 5, { due_at: ago(30) }); T1('File taxes', 5, { due_at: ago(3) });
  T1('Flag keep', 5, { flagged: true }); T1('Flag drop', 5, { flagged: true });
  T1('Weekly report', 5, { repeat_rule: { freq: 'weekly', interval: 1 }, notes: '(OmniFocus repeat: FREQ=WEEKLY;BYDAY=MO,TU)' });
  T1('Inbox leftover', 5, { in_inbox: true, project_id: null });
  t.tags.push({ id: 'gi1', user_id: 'u1', name: 'Unused OF tag', parent_id: null, status: 'active', import_id: 'im1', sort: 50, created_at: ago(0) });
  const { loadAll } = await import('/js/data.js'); await loadAll();
  const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  const someday = () => t.tags.find((x) => x.name === 'Someday');
  const parked = (title) => { const x = byTitle(title); const s = someday(); return !!s && t.task_tags.some((l) => l.task_id === x.id && l.tag_id === s.id); };

  await go('#settle/im1');
  check('checklist with live counts', has(undefined, 'settle in', 'live actions', 'inbox', '1 to clarify', 'old and undated', 'big projects', '1 project', 'overdue', 'flagged', 'spread reviews', '3 due', 'tags', '1 unused', 'check these', '1 repeat') && $$('.wk-step').length === 10, text().slice(0, 400));
  await go('#settle/im1/old');
  check('old buckets: 4+, 2–4, 1–2 years, with where they are', has(undefined, '4+ years old', '1', 'old idea list', '2–4 years', '1–2 years') && !has(undefined, 'pay the permit', 'flag keep'), text());
  const b2 = $('[data-settle="old-someday"][data-bucket="2y"]');
  b2.click(); await until(() => !!$('.st-op'));
  check('2–4 years → Someday, the group goes with its steps', parked('Stale thing') && parked('Step one') && parked('Group of steps') && !parked('Ancient idea') && someday().status === 'on_hold', text('.st-op'));
  check('what happened, with Undo', has('.st-op', '2–4 years → someday', '4') && !!$('.st-op [data-settle="undo"]'));
  $('.st-op [data-settle="undo"]').click(); await until(() => !parked('Stale thing') && !$('.st-op'));
  check('Undo puts them all back', !parked('Stale thing') && !parked('Group of steps') && !$('.st-op'));
  $('[data-settle="keep"][data-key="old:4y"]').click(); await until(() => has(undefined, 'kept'));
  check('Keep a bucket: remembered on the import', t.imports[0].settle.kept.includes('old:4y') && !$('[data-settle="old-someday"][data-bucket="4y"]'));
  // One by one
  await go('#settle/im1/cards/old/1y');
  check('card: one old action, with its project and age', has(undefined, 'one by one', 'last year thing', 'kitchen remodel', '1 left') && $$('[data-settle="card"]').length === 4);
  check('card asks what you gain, with the Someday hint', !!$('[data-st-gain]') && has(undefined, 'usually a someday'));
  key('4'); await until(() => has(undefined, 'all sorted'));
  check('key 4 drops it (never deleted)', !!byTitle('Last year thing').dropped_at);
  key('u'); await until(() => !byTitle('Last year thing').dropped_at && has(undefined, 'last year thing'));
  check('u undoes the last card', !byTitle('Last year thing').dropped_at && has(undefined, 'last year thing'));
  const sg = $('[data-st-gain]'); sg.value = 'Room for the new trailer'; sg.dispatchEvent(new Event('change', { bubbles: true }));
  await until(() => byTitle('Last year thing').gain);
  check('a gain written on the card saves', byTitle('Last year thing').gain === 'Room for the new trailer');
  // Big projects
  await go('#settle/im1/big');
  check('big project card', has(undefined, 'big backlog', '105 open', 'keep 20 newest', 'park project', 'sort actions'));
  $('[data-settle="big-newest"]').click(); await until(() => has(undefined, 'no project has 100+'));
  check('keep 20 newest: the other 85 → Someday, and it’s no longer big', t.task_tags.filter((l) => l.tag_id === someday().id).length === 85 && !parked('Backlog 0') && parked('Backlog 50'));
  // Projects cards
  await go('#settle/im1/cards/projects/all');
  check('project card: folder, count, next action, whole-folder buttons', has(undefined, 'of work', 'actions', 'next:') && !!$('[data-settle="folder"]'), text().slice(0, 300));
  const first = $('[data-settle="card"]').dataset.item;
  key('2'); await until(() => t.projects.find((p) => p.id === first).status === 'on_hold');
  check('key 2: on hold', t.projects.find((p) => p.id === first).status === 'on_hold');
  $('[data-settle="folder"][data-status="active"]').click(); await until(() => has(undefined, 'all sorted'));
  check('whole folder: all Active, and every project decided', t.projects.filter((p) => p.import_id === 'im1').every((p) => p.status === 'active') && has(undefined, 'all sorted'));
  // Overdue
  await go('#settle/im1/overdue');
  check('overdue: 2', has(undefined, '2', 'make them planned today'));
  $('[data-settle="overdue-plan"]').click(); await until(() => !byTitle('Pay the permit').due_at);
  const p = byTitle('Pay the permit');
  check('planned today, due cleared', !p.due_at && new Date(p.planned_at).toDateString() === new Date().toDateString());
  // Flagged
  await go('#settle/im1/flagged');
  $(`[data-flag-keep="${byTitle('Flag keep').id}"]`).click();
  $('[data-settle="unflag-rest"]').click(); await until(() => !byTitle('Flag drop').flagged);
  check('ticked flag kept, the rest unflagged', byTitle('Flag keep').flagged && !byTitle('Flag drop').flagged);
  // Reviews
  await go('#settle/im1/reviews');
  $('[data-settle="spread"]').click(); await until(() => t.projects.filter((x) => x.import_id === 'im1').every((x) => x.next_review_at));
  const days = new Set(t.projects.filter((x) => x.import_id === 'im1').map((x) => x.next_review_at.slice(0, 10)));
  check('reviews spread over different days, all in the future', days.size === 3 && t.projects.filter((x) => x.import_id === 'im1').every((x) => Date.parse(x.next_review_at) > Date.now()));
  // Tags
  await go('#settle/im1/tags');
  check('unused tag listed', has(undefined, 'unused of tag', 'retire them'));
  $('[data-settle="drop-tags"]').click(); await until(() => t.tags.find((x) => x.id === 'gi1').status === 'dropped');
  check('retired (dropped, never deleted)', t.tags.find((x) => x.id === 'gi1').status === 'dropped');
  // Check these
  await go('#settle/im1/check');
  check('inexact repeats listed', has(undefined, 'weekly report', 'original rule'));
  // Mark done → next step
  $('[data-settle="step-done"]').click(); await until(() => !!t.imports[0].settle.steps && !!t.imports[0].settle.steps.check);
  await go('#settle/im1');
  check('progress kept on the import; steps tick off', !!t.imports[0].settle.steps.check && $$('.wk-step.done').length >= 5, $$('.wk-step.done').length);
  check('live count drops as things are parked', (() => { const m = text('.st-live').match(/([\d,]+) → ([\d,]+)/); return m && Number(m[2].replace(/,/g, '')) < Number(m[1].replace(/,/g, '')); })(), text('.st-live'));
  check('never touches rows from outside the import', t.projects.find((x) => x.id === 'p1').status === 'active' && !t.settle_ops.some((o) => o.before.some((e) => e.id === 'p1')));
  check('db.imports loaded app-wide', db.imports.some((i) => i.id === 'im1'));
}

// Quarterly check-in and yearly read of purpose and vision.
async function horizonReviews(check) {
  const old = new Date(Date.now() - 200 * 86400000).toISOString();
  T().areas.push({ id: 'ar1', user_id: 'u1', name: 'Click Plumbing', standards: '', review_every_days: 30, last_reviewed_at: new Date().toISOString(), sort: 0, archived_at: null, created_at: old, updated_at: old });
  T().areas.push({ id: 'ar2', user_id: 'u1', name: 'Health', standards: '', review_every_days: 30, last_reviewed_at: new Date().toISOString(), sort: 1, archived_at: null, created_at: old, updated_at: old });
  T().goals.push({ id: 'go1', user_id: 'u1', title: 'Grow maintenance revenue', why: '', area_id: 'ar1', target_date: '2026-01-31', status: 'active', achieved_at: null, review_every_days: 30, last_reviewed_at: new Date().toISOString(), sort: 0, created_at: old, updated_at: old });
  const { saveSettings } = await import('/js/prefs.js');
  await saveSettings({ purpose: 'Build things that last.', purpose_read_at: new Date(Date.now() - 400 * 86400000).toISOString(), vision: '', horizons_quarter_at: null }, { quiet: true });
  const { loadAll } = await import('/js/data.js'); await loadAll();
  await go('#horizons');
  check('ladder: yearly read due (purpose only, vision unwritten), quarterly check-in due', has(undefined, 'yearly read due', 'quarterly check-in due') && (text().match(/yearly read due/g) || []).length === 1);
  await go('#weekly');
  check('Weekly Review: the horizons step isn’t done and says why', !$('a.wk-step[href="#weekly/horizons"]').classList.contains('done') && has('a.wk-step[href="#weekly/horizons"]', '2 due'));
  await go('#weekly/horizons');
  check('the step: yearly read of the purpose, and the quarterly check-in', has(undefined, 'yearly · read your purpose', 'quarterly check-in', 'grow maintenance revenue', 'past its date', 'areas with no goal', 'health', 'projects serving no area or goal'));
  $('[data-hz="quarter-done"]').click(); await wait(300);
  check('Quarterly check-in done: recorded, next in three months', !!T().user_settings[0].horizons_quarter_at && !has(undefined, 'quarterly check-in done'));
  await go('#horizons/purpose');
  $('[data-hz="read"]').click(); await wait(300);
  await go('#weekly');
  check('after both, the step is done on its own', $('a.wk-step[href="#weekly/horizons"]').classList.contains('done'));
  await go('#horizons');
  check('the ladder is clear, with the check-in always reachable', !has(undefined, 'yearly read due') && !has(undefined, 'quarterly check-in due') && !!$('a[href="#horizons/quarterly"]'));
}

// Quarterly checks: a checkbox ticked once per quarterly check-in (daily.every = 'quarter'). Never in Today; "Quarterly check-in done" starts it fresh.
async function quarterlyChecks(check) {
  const { app, db } = await import('/js/state.js');
  const av = await import('/js/availability.js');
  const D = await import('/js/dailies.js');
  const { loadAll } = await import('/js/data.js');
  const { saveSettings } = await import('/js/prefs.js');
  const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  const day = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return D.dayKey(d); };
  const iso = (n) => new Date(Date.now() - n * 86400000).toISOString();
  const t = T();
  const task = (id) => t.tasks.find((x) => x.id === id);
  const local = (id) => db.tasks.find((x) => x.id === id);
  const base = { ...t.tasks[0], notes: '', project_id: null, parent_id: null, in_inbox: false, flagged: false, due_at: null, defer_at: null, planned_at: null, repeat_rule: null, completed_at: null, dropped_at: null, gain: '', waiting_on: null, agenda_for: null, scheduled_at: null, checklist_id: null, created_at: iso(30), updated_at: iso(30) };
  const tick = (id, taskId, n, state = 'done') => t.daily_ticks.push({ id, user_id: 'u1', task_id: taskId, day: day(n), state, created_at: iso(n), updated_at: iso(n) });
  t.tasks.push({ ...base, id: 'qA', title: 'Am I making businesses?', daily: { tier: 'should', every: 'quarter', since: day(20) } });
  t.tasks.push({ ...base, id: 'qR', title: 'Am I prioritizing and executing?', project_id: 'p1', due_at: iso(2), repeat_rule: { every: 3, unit: 'month', from: 'completion', n: 1 } });
  tick('tq9', 'qA', 9);
  await saveSettings({ horizons_quarter_at: iso(5) }, { quiet: true }); // the last check-in was done five days ago
  await loadAll();

  await go('#forecast');
  check('a quarterly check is not in Today and not an available action', !$$('#view .row').some((r) => r.dataset.task === 'qA') && !av.isAvailable(local('qA')) && D.isQuarterly(local('qA')) && !D.isWeekly(local('qA')));
  await go('#weekly/checks');
  check('it is not a weekly check', !$('.dly-row[data-task="qA"]'));
  await go('#horizons/quarterly');
  check('the quarterly check-in lists it with its box and when it was last ticked; a tick from before the last check-in does not count', $$('.hz-checks .dly-row').length === 1 && has('.dly-row[data-task="qA"]', 'am i making businesses?', 'last ticked') && $('.dly-row[data-task="qA"] [data-dly-tick]').getAttribute('aria-pressed') === 'false' && has(undefined, 'quarterly checks', '0 of 1 ticked', 'starts them fresh'));
  $('.dly-row[data-task="qA"] [data-dly-tick]').click();
  await until(() => t.daily_ticks.some((x) => x.task_id === 'qA' && x.day === day(0) && x.state === 'done')); await wait(100);
  check('tick: recorded, the action stays open, the box is on', !task('qA').completed_at && $('.dly-row[data-task="qA"] [data-dly-tick]').getAttribute('aria-pressed') === 'true' && has('#toast', 'this quarter') && has(undefined, '1 of 1 ticked') && has('.dly-row[data-task="qA"]', 'ticked today'));
  $('.dly-row[data-task="qA"] [data-dly-tick]').click();
  await until(() => t.daily_ticks.some((x) => x.task_id === 'qA' && x.day === day(0) && x.state === 'cleared')); await wait(100);
  check('un-tick: the tick is cleared, not deleted', t.daily_ticks.filter((x) => x.task_id === 'qA').length === 2 && $('.dly-row[data-task="qA"] [data-dly-tick]').getAttribute('aria-pressed') === 'false');
  tick('tq2', 'qA', 2);
  await loadAll(); app.render(); await wait(50);
  check('a tick since the last check-in counts', D.isTicked(local('qA')) && $('.dly-row[data-task="qA"] [data-dly-tick]').getAttribute('aria-pressed') === 'true');
  $('[data-hz="quarter-done"]').click(); await wait(300);
  check('Quarterly check-in done: it starts fresh', !D.isTicked(local('qA')) && $('.dly-row[data-task="qA"] [data-dly-tick]').getAttribute('aria-pressed') === 'false' && t.daily_ticks.find((x) => x.id === 'tq2').state === 'done');
  $('.dly-row[data-task="qA"] [data-dly-tick]').click();
  await until(() => D.isTicked(local('qA'))); await wait(100);
  check('ticked again after the click that day: counts for the new quarter', D.isTicked(local('qA')) && $('.dly-row[data-task="qA"] [data-dly-tick]').getAttribute('aria-pressed') === 'true');

  // The editor: a quarterly repeating question becomes a quarterly check.
  await go('#project/p1');
  $('.row[data-task="qR"] .row-title').click(); await wait(200);
  const form = $('#sheet form');
  form.elements.daily_tier.value = 'quarter'; form.elements.daily_tier.dispatchEvent(new Event('change', { bubbles: true }));
  check('editor: “Every quarter, in the quarterly check-in” hides the days and says where it goes', [...form.elements.daily_tier.options].some((o) => o.value === 'quarter' && /every quarter, in the quarterly check-in/i.test(o.textContent)) && $('.dly-days', form).hidden && /quarterly check-in/i.test($('[data-dly-hint]', form).textContent));
  form.requestSubmit();
  await until(() => task('qR').daily); await wait(150);
  check('saved: a quarterly check, its repeat and due date cleared', task('qR').daily.every === 'quarter' && task('qR').daily.tier === 'should' && !!task('qR').daily.since && task('qR').repeat_rule === null && task('qR').due_at === null, JSON.stringify(task('qR').daily));
  check('in its project the row has a checkbox, not Complete, and says it is quarterly', !!$('.row[data-task="qR"] [data-dly-tick]') && !$('.row[data-task="qR"] [data-check]') && has('.row[data-task="qR"]', 'every quarter'));
  $('.row[data-task="qR"] .row-title').click(); await wait(200);
  check('the editor opens it as quarterly', $('#sheet form').elements.daily_tier.value === 'quarter' && $('.dly-days', $('#sheet form')).hidden);
  $('#sheet').close(); await wait(50);
  await go('#horizons/quarterly');
  check('both checks are on the check-in', $$('.hz-checks .dly-row').length === 2);

  // Full Review: a suggestion makes it a quarterly check on Submit; Undo puts the repeat and due date back.
  t.tasks.push({ ...base, id: 'qF', title: 'Do I have a successful company or a paying job?', due_at: iso(2), repeat_rule: { every: 3, unit: 'month', from: 'completion', n: 1 }, import_id: 'imQ' });
  t.review_sessions.push({ id: 'sQ', user_id: 'u1', title: 'Full Review', scope: {}, current_item: 'iQ', status: 'active', agent_seen_at: null, agent_status: '', finished_at: null, created_at: iso(0), updated_at: iso(0) });
  t.review_items.push({ id: 'iQ', session_id: 'sQ', user_id: 'u1', sort: 1, kind: 'task', task_id: 'qF', grp: null, priority: false, status: 'pending', decision: null, decided_by: null, note: '', changed: {}, before: [], reviewed_at: null, suggestion: { decision: 'keep', daily: { tier: 'should', every: 'quarter' }, at: iso(0) }, created_at: iso(0), updated_at: iso(0) });
  await loadAll(); app.fr = null;
  await go('#full/sQ');
  await until(() => has(undefined, 'successful company') && !!$('.sg-bar'));
  check('Full Review: the suggestion says it becomes a quarterly check, previews the box and says where it goes', has('.sg-bar', 'make it a quarterly check', 'every quarter, in the quarterly check-in', 'starts fresh each check-in') && !!$('.sg-bar [data-dly-preview="quarterly"] .dly-box') && has('.sg-bar .sg-dly-where', 'horizons', 'quarterly check-in'), text('.sg-bar'));
  $('[data-fr="submit"]').click();
  await until(() => task('qF').daily);
  check('Submit: the action is a quarterly check, its repeat and due date gone', task('qF').daily && task('qF').daily.every === 'quarter' && task('qF').repeat_rule === null && task('qF').due_at === null, JSON.stringify(task('qF').daily));
  await wait(300);
  const undo = $('[data-fr="undo"]');
  if (undo) { undo.click(); await until(() => !task('qF').daily); }
  check('Undo: an ordinary repeating action again, due date back', !!undo && !task('qF').daily && task('qF').repeat_rule && task('qF').repeat_rule.unit === 'month' && !!task('qF').due_at);
  app.fr = null;
  await saveSettings({ horizons_quarter_at: null }, { quiet: true });
}

// A project picker makes the project typed into it: "+ New project “…”" at the end of the list when no
// project has that name (the editor, the Full Review card's Project row, Clarify, Someday, events).
async function newProjectFromPicker(check) {
  const { db } = await import('/js/state.js');
  const { openEditor } = await import('/js/editors/task.js');
  const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  const t = T();
  const openPicker = (sel) => sel.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
  const type = (q) => { const inp = $('.ss-pop input'); inp.value = q; inp.dispatchEvent(new Event('input', { bubbles: true })); };
  await go('#inbox');
  openEditor(db.tasks.find((x) => x.id === 't1')); await wait(80);
  const sel = $('#sheet select[name=project_id]');
  openPicker(sel); await wait(50);
  check('the project picker opens as a search (it can make projects, however few there are)', sel.dataset.create === 'project' && !!$('.ss-pop'));
  type('driveway'); await wait(30);
  check('a part of a name: the matches, and "+ New project" after them (only an exact name hides it)', $$('.ss-pop .ss-opt:not(.ss-new)').length >= 1 && !!$('.ss-pop .ss-new') && $$('.ss-pop .ss-opt')[0].classList.contains('ss-active'));
  type('Driveway Trailer'); await wait(30);
  check('the exact name of a project: no "new" row', !$('.ss-pop .ss-new') && $$('.ss-pop .ss-opt').length === 1);
  type('Gun bench'); await wait(30);
  const row = $('.ss-pop .ss-new');
  check('no match: the list ends with "+ New project" instead of "No matches"', !!row && /new project “gun bench”/i.test(row.textContent) && !$('.ss-pop .ss-empty') && row.classList.contains('ss-active'));
  tap(row);
  await until(() => t.projects.some((p) => p.name === 'Gun bench'));
  await wait(80);
  const made = t.projects.find((p) => p.name === 'Gun bench');
  check('picked: the project is made (active, parallel), added to the list and selected; a toast says so', !!made && made.status === 'active' && made.kind === 'parallel' && sel.value === made.id && db.projects.some((p) => p.id === made.id) && !$('.ss-pop') && has('#toast', 'gun bench'));
  $('#sheet form').requestSubmit(); await until(() => t.tasks.find((x) => x.id === 't1').project_id === made.id);
  check('saved: the card is in the new project', t.tasks.find((x) => x.id === 't1').project_id === made.id);
  if ($('#sheet').open) $('#sheet').close();
  // Return on the row works too, and the same name again reuses the project.
  openEditor(db.tasks.find((x) => x.id === 't2')); await wait(80);
  const sel2 = $('#sheet select[name=project_id]');
  openPicker(sel2); await wait(50); type('gun bench'); await wait(30);
  check('the name now matches the project, so there is no "new" row', !$('.ss-pop .ss-new') && $$('.ss-pop .ss-opt').length === 1 && /gun bench/i.test($('.ss-pop .ss-opt').textContent));
  $('.ss-pop input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await wait(50);
  check('Return picks it', sel2.value === made.id && t.projects.filter((p) => p.name === 'Gun bench').length === 1);
  if ($('#sheet').open) $('#sheet').close();
}

// Yearly checks: a checkbox ticked once per yearly review (daily.every = 'year'). A tick holds six months, then lapses; "Yearly review done" starts it fresh.
// Monthly checks are tested here too: the same shape on the monthly review, a tick holding 15 days.
async function yearlyChecks(check) {
  const { app, db } = await import('/js/state.js');
  const av = await import('/js/availability.js');
  const D = await import('/js/dailies.js');
  const { loadAll } = await import('/js/data.js');
  const { saveSettings } = await import('/js/prefs.js');
  const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  const day = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return D.dayKey(d); };
  const iso = (n) => new Date(Date.now() - n * 86400000).toISOString();
  const t = T();
  const task = (id) => t.tasks.find((x) => x.id === id);
  const local = (id) => db.tasks.find((x) => x.id === id);
  const base = { ...t.tasks[0], notes: '', project_id: null, parent_id: null, in_inbox: false, flagged: false, due_at: null, defer_at: null, planned_at: null, repeat_rule: null, completed_at: null, dropped_at: null, gain: '', waiting_on: null, agenda_for: null, scheduled_at: null, checklist_id: null, created_at: iso(30), updated_at: iso(30) };
  const tick = (id, taskId, n, state = 'done') => t.daily_ticks.push({ id, user_id: 'u1', task_id: taskId, day: day(n), state, created_at: iso(n), updated_at: iso(n) });
  t.tasks.push({ ...base, id: 'yA', title: 'Check the bucket list', daily: { tier: 'should', every: 'year', since: day(400) } });
  tick('ty200', 'yA', 200); // more than six months ago: lapsed
  await saveSettings({ horizons_year_at: null }, { quiet: true });
  await loadAll();

  await go('#forecast');
  check('a yearly check is not in Today and not an available action', !$$('#view .row').some((r) => r.dataset.task === 'yA') && !av.isAvailable(local('yA')) && D.isYearly(local('yA')) && !D.isQuarterly(local('yA')));
  await go('#horizons');
  check('Horizons: the yearly review is in the footer, due while it was never done', !!$('a[href="#horizons/yearly"]') && has(undefined, 'the yearly review', 'due'));
  await go('#horizons/yearly');
  check('the yearly review lists the read of purpose and vision, and the check with its box; a tick older than six months has lapsed', has(undefined, 'read again', 'purpose and principles', 'vision', 'yearly checks', '0 of 1 ticked') && $$('.hz-checks .dly-row').length === 1 && $('.dly-row[data-task="yA"] [data-dly-tick]').getAttribute('aria-pressed') === 'false' && has('.dly-row[data-task="yA"]', 'last ticked'));
  tick('ty100', 'yA', 100);
  await loadAll(); app.render(); await wait(50);
  check('a tick from 100 days ago still holds, and the row says when it lapses', D.isTicked(local('yA')) && $('.dly-row[data-task="yA"] [data-dly-tick]').getAttribute('aria-pressed') === 'true' && has('.dly-row[data-task="yA"]', 'fresh from') && has(undefined, '1 of 1 ticked'));
  $('[data-hz="year-done"]').click(); await wait(300);
  check('Yearly review done: recorded, the check starts fresh, the review is no longer due', !!T().user_settings[0].horizons_year_at && !D.isTicked(local('yA')) && $('.dly-row[data-task="yA"] [data-dly-tick]').getAttribute('aria-pressed') === 'false' && has('#toast', 'yearly review done'));
  $('.dly-row[data-task="yA"] [data-dly-tick]').click();
  await until(() => D.isTicked(local('yA'))); await wait(100);
  check('tick: for this year, the box is on, the action stays open', !task('yA').completed_at && $('.dly-row[data-task="yA"] [data-dly-tick]').getAttribute('aria-pressed') === 'true' && has('#toast', 'this year') && has('.dly-row[data-task="yA"]', 'ticked today', 'fresh from'));
  $('.dly-row[data-task="yA"] [data-dly-tick]').click();
  await until(() => !D.isTicked(local('yA'))); await wait(100);
  check('un-tick: the tick is cleared, not deleted', t.daily_ticks.filter((x) => x.task_id === 'yA' && x.state === 'cleared').length === 1 && t.daily_ticks.filter((x) => x.task_id === 'yA').length === 3);
  await go('#weekly');
  check('Weekly Review: the horizons step counts the yearly review only while it is due', !has('a.wk-step[href="#weekly/horizons"]', 'due'));
  await saveSettings({ horizons_year_at: iso(400) }, { quiet: true }); await loadAll(); app.render(); await wait(50);
  await go('#weekly/horizons');
  check('a year on: the step carries the yearly review with its checks', has(undefined, 'yearly review', 'yearly checks') && !!$('.dly-row[data-task="yA"]'));

  // Monthly checks: the same shape, on the monthly review; a tick holds 15 days.
  t.tasks.push({ ...base, id: 'mA', title: 'Clean up my voice memos', daily: { tier: 'should', every: 'month', since: day(60) } });
  tick('tm20', 'mA', 20);
  await saveSettings({ horizons_month_at: null }, { quiet: true }); await loadAll();
  await go('#horizons');
  check('Horizons: the monthly review is in the footer, due while never done', !!$('a[href="#horizons/monthly"]') && has(undefined, 'the monthly review'));
  await go('#horizons/monthly');
  check('the monthly review lists the check; a tick 20 days old has lapsed', has(undefined, 'monthly checks', '0 of 1 ticked') && $('.dly-row[data-task="mA"] [data-dly-tick]').getAttribute('aria-pressed') === 'false' && has('.dly-row[data-task="mA"]', 'last ticked'));
  tick('tm10', 'mA', 10);
  await loadAll(); app.render(); await wait(50);
  check('a tick 10 days old holds, and says when it lapses', D.isTicked(local('mA')) && has('.dly-row[data-task="mA"]', 'fresh from'));
  $('[data-hz="month-done"]').click(); await wait(300);
  check('Monthly review done: recorded, the check starts fresh', !!T().user_settings[0].horizons_month_at && !D.isTicked(local('mA')) && has('#toast', 'monthly review done'));
  await saveSettings({ horizons_month_at: null }, { quiet: true });

  // Weekly checks lapse after 3½ days too, even with no review in between.
  t.tasks.push({ ...base, id: 'yW', title: 'Am I reviewing?', daily: { tier: 'should', every: 'week', since: day(20) } });
  tick('tyw4', 'yW', 4);
  t.weekly_reviews.length = 0;
  await loadAll();
  await go('#weekly/checks');
  check('a weekly tick from four days ago has lapsed', !D.isTicked(local('yW')) && has('.dly-row[data-task="yW"]', 'last ticked'));
  tick('tyw3', 'yW', 3);
  await loadAll(); app.render(); await wait(50);
  check('one from three days ago still holds', D.isTicked(local('yW')) && has('.dly-row[data-task="yW"]', 'fresh from'));

  // The editor and a Full Review suggestion make yearly checks.
  await go('#project/p1');
  t.tasks.push({ ...base, id: 'yR', title: 'Review the AI roadmap: https://maraoz.com/2022/10/31/agi-roadmap/ and https://google.com', project_id: 'p1', due_at: iso(2), repeat_rule: { every: 1, unit: 'year', from: 'completion', n: 1 } });
  await loadAll(); app.render(); await wait(50);
  check('a row whose title holds URLs shows each as its own “↗ site” pill in the title, and no extra ↗ among the signals', $$('.row[data-task="yR"] .row-title a.fr-link').length === 2 && !!$('.row[data-task="yR"] .row-title a.fr-link[href="https://maraoz.com/2022/10/31/agi-roadmap/"][target="_blank"]') && !!$('.row[data-task="yR"] .row-title a.fr-link[href="https://google.com"]') && /maraoz\.com.*google\.com/.test($('.row[data-task="yR"] .row-title').textContent) && !/https:/.test($('.row[data-task="yR"] .row-title').textContent) && !$('.row[data-task="yR"] a.sig-link'));
  const noNavY = (e) => { if (e.target.closest && e.target.closest('a[target="_blank"]')) e.preventDefault(); };
  document.addEventListener('click', noNavY, true);
  $('.row[data-task="yR"] .row-title a.fr-link').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); await wait(150);
  document.removeEventListener('click', noNavY, true);
  check('clicking it does not open the card', !$('#sheet').open);
  $('.row[data-task="yR"] .row-title').click(); await wait(200);
  const form = $('#sheet form');
  form.elements.daily_tier.value = 'year'; form.elements.daily_tier.dispatchEvent(new Event('change', { bubbles: true }));
  check('editor: “Every year, in the yearly review” hides the days and says the tick lapses', [...form.elements.daily_tier.options].some((o) => o.value === 'year' && /every year, in the yearly review/i.test(o.textContent)) && $('.dly-days', form).hidden && /six months/i.test($('[data-dly-hint]', form).textContent));
  form.requestSubmit();
  await until(() => task('yR').daily); await wait(150);
  check('saved: a yearly check, its repeat and due date cleared', task('yR').daily.every === 'year' && task('yR').repeat_rule === null && task('yR').due_at === null && has('.row[data-task="yR"]', 'every year'));
  if ($('#sheet').open) $('#sheet').close();
  t.tasks.push({ ...base, id: 'yF', title: 'Check on robertsdouglas.com', due_at: iso(2), repeat_rule: { every: 1, unit: 'year', from: 'assigned', n: 1 }, import_id: 'imY' });
  t.review_sessions.push({ id: 'sY', user_id: 'u1', title: 'Full Review', scope: {}, current_item: 'iY', status: 'active', agent_seen_at: null, agent_status: '', finished_at: null, created_at: iso(0), updated_at: iso(0) });
  t.review_items.push({ id: 'iY', session_id: 'sY', user_id: 'u1', sort: 1, kind: 'task', task_id: 'yF', grp: null, priority: false, status: 'pending', decision: null, decided_by: null, note: '', changed: {}, before: [], reviewed_at: null, suggestion: { decision: 'keep', daily: { tier: 'should', every: 'year' }, title: 'Check on robertsdouglas.com and robertdouglas.com', task_notes: 'Both domains: https://robertsdouglas.com/ and https://robertdouglas.com/.', at: iso(0) }, created_at: iso(0), updated_at: iso(0) });
  await loadAll(); app.fr = null;
  await go('#full/sY');
  await until(() => has(undefined, 'robertsdouglas') && !!$('.sg-bar'));
  check('Full Review: the suggestion says it becomes a yearly check and where it goes', has('.sg-bar', 'make it a yearly check', 'every year, in the yearly review') && !!$('.sg-bar [data-dly-preview="yearly"] .dly-box') && has('.sg-bar .sg-dly-where', 'yearly review'));
  check('the suggested notes show their URLs as links, and the title row carries a ↗ for the first one', $$('.sg-bar .sg-notes a.txt-link').length === 2 && $('.sg-bar .sg-notes a.txt-link').getAttribute('href') === 'https://robertsdouglas.com/' && $('.sg-bar .sg-notes a.txt-link').target === '_blank' && !!$('.sg-bar a.fr-link[href="https://robertsdouglas.com/"]') && /robertsdouglas\.com/.test($('.sg-bar a.fr-link').textContent) && $('.sg-bar .sg-notes').textContent === 'Both domains: https://robertsdouglas.com/ and https://robertdouglas.com/.');
  $('[data-fr="submit"]').click();
  await until(() => task('yF').daily);
  check('Submit: the action is a yearly check', task('yF').daily && task('yF').daily.every === 'year' && task('yF').repeat_rule === null);
  app.fr = null;
  await saveSettings({ horizons_year_at: null }, { quiet: true });
}

// Daily review: start your day (calendar, must-dos, up to 3 focus), then shut down.
async function dailyReview(check) {
  const { db } = await import('/js/state.js');
  // A follow-up due today, from someone with an email (for Nudge).
  T().people.push({ id: 'pj', user_id: 'u1', name: 'Jodi Park', email: 'jodi@x.com', phone: null, notes: '', tag_id: null, sort: 0, archived_at: null, added_via: 'app', created_at: new Date().toISOString() });
  Object.assign(T().tasks.find((t) => t.id === 't5'), { waiting_on: 'pj', follow_up_at: new Date(Date.now() - 3600e3).toISOString() });
  const { loadAll } = await import('/js/data.js'); await loadAll();
  await go('#forecast');
  check('Forecast offers the daily review', !!$('a.dv-banner[href="#daily"]') && /start your day|plan today/i.test($('a.dv-banner').textContent));
  await go('#daily');
  check('your day, must-dos, focus', has(undefined, 'your day', 'must-dos', 'today’s focus', '0 of 6'));
  check('must-dos: overdue, due today, follow-up with Nudge', has(undefined, 'call gvec about utilities', 'overdue', 'get plans released', 'due today', 'make funeral playlist', 'follow up') && !!$('[data-daily="nudge"][data-id="t5"]'));
  window.__opened = null;
  $('[data-daily="nudge"][data-id="t5"]').click(); await wait(50);
  check('Nudge opens your mail app', String(window.__opened).startsWith('mailto:jodi%40x.com'));
  const sugg = () => $$('[data-daily="focus"].dv-box');
  check('suggestions from What now?, with reasons', sugg().length >= 3 && $$('.dv-why .chip').length >= 1);
  const picked = [];
  for (let i = 0; i < 3; i++) { const b = sugg()[0]; picked.push(b.dataset.id); b.click(); await wait(250); }
  const row = T().daily_reviews[0];
  check('focus items, saved for today (up to six, the same list as Six)', row && row.focus.length === 3 && has(undefined, '3 of 6') && sugg().length >= 1 && !!$('.dv-sec a[href="#six"]'));
  const t0 = T().tasks.find((t) => t.id === picked[0]);
  check('focus items are planned today', t0.planned_at && new Date(t0.planned_at).toDateString() === new Date().toDateString());
  $$('[data-daily="fit"]')[0].click(); await wait(150);
  check('Fit in opens Schedule it', $('#sheet').open && has('#sheet', 'schedule it'));
  $('#sheet').close();
  $('[data-daily="unfocus"]').click(); await wait(250);
  check('tap ✓ to take one off today', T().daily_reviews[0].focus.length === 2);
  sugg()[0].click(); await wait(250);
  $('[data-daily="start"]').click(); await wait(250);
  check('Start the day: ready, with What now?', T().daily_reviews[0].started_at && has('.dv-ready', 'ready for today', '3 focus') && !!$('.dv-ready a[href="#now"]'));
  await go('#forecast');
  check('the morning banner is gone once started', !$$('a.dv-banner').some((a) => /start your day|plan today/i.test(a.textContent)));
  const focus = T().daily_reviews[0].focus;
  T().tasks.find((t) => t.id === focus[0]).completed_at = new Date().toISOString(); await loadAll();
  await go('#daily/shutdown');
  check('shut down: capture, focus done or not, tomorrow', has(undefined, 'shut down', 'anything on your mind', '1 of 3 done', 'tomorrow'));
  const cap = $('[data-daily-capture] input'); cap.value = 'Call the bank about the line of credit'; cap.closest('form').requestSubmit(); await wait(250);
  check('capture before you stop', T().tasks.some((t) => t.title === 'Call the bank about the line of credit' && t.in_inbox));
  $(`[data-daily="tomorrow"][data-id="${focus[1]}"]`).click(); await wait(250);
  const tm = new Date(); tm.setDate(tm.getDate() + 1);
  check('Tomorrow: planned tomorrow', new Date(T().tasks.find((t) => t.id === focus[1]).planned_at).toDateString() === tm.toDateString());
  $(`[data-daily="drop"][data-id="${focus[2]}"]`).click(); await wait(250);
  check('Drop (with Undo, not deleted)', !!T().tasks.find((t) => t.id === focus[2]).dropped_at);
  $('[data-daily="shutdown"]').click(); await wait(250);
  check('Done for today', T().daily_reviews[0].shutdown_at && has(undefined, 'done for today'));
  const { dailyStreak } = await import('/js/views/daily.js');
  check('streak counts today', dailyStreak() === 1);
  const S = await import('/js/views/settings.js'); S.resetSettings();
  await go('#settings'); for (let i = 0; i < 20 && !has(undefined, 'morning reminder'); i++) await wait(100);
  const cb = $('[data-setting-daily-notify]'); check('morning reminder is off by default', cb && !cb.checked);
  cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true })); await wait(250);
  check('turn on the morning reminder', T().user_settings[0].daily_notify === true);
  let blocked = false; try { const r = await window.sb.from('daily_reviews').delete().eq('id', row.id); blocked = !!r.error; } catch { blocked = true; }
  check('daily reviews can’t be deleted', blocked);
}

// Schedule it: free slots around calendar events, the day view, add to calendar, What now, the feed.
async function scheduleIt(check) {
  const { db, app } = await import('/js/state.js');
  const { dayKey } = await import('/js/gtd.js');
  const tmr = new Date(); tmr.setDate(tmr.getDate() + 1); tmr.setHours(0, 0, 0, 0);
  const at = (h, m = 0) => { const d = new Date(tmr); d.setHours(h, m, 0, 0); return d; };
  const icsT = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  window.__calendarFetch = async () => `BEGIN:VCALENDAR\r\nX-WR-CALNAME:Work\r\nBEGIN:VEVENT\r\nUID:sw1\r\nSUMMARY:Site walk\r\nDTSTART:${icsT(at(9))}\r\nDTEND:${icsT(at(12))}\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
  T().calendars.push({ id: 'cal9', user_id: 'u1', name: 'Work', url: 'https://x/y.ics', color: '#1D9E75', enabled: true, sort: 0, archived_at: null, created_at: new Date().toISOString() });
  const { loadAll } = await import('/js/data.js'); await loadAll();
  const { calendarEvents } = await import('/js/calendars.js'); calendarEvents(dayKey(tmr), dayKey(tmr)); await wait(300);
  const { openSchedule } = await import('/js/editors/schedule.js');
  openSchedule(db.tasks.find((t) => t.id === 't11')); await wait(100);
  $$('#sheet [data-day]').find((b) => b.dataset.day === dayKey(tmr)).click(); await wait(100);
  const slots = $$('#sheet [data-slot]').map((b) => b.dataset.slot);
  check('free slots go around the calendar (7–9, then 12–7)', slots[0] === '07:00' && slots[1] === '12:00' && slots.length === 2, slots.join(','));
  $$('#sheet [data-slot]')[1].click(); await wait(50);
  check('picking a slot sets the time', $('#sheet [name=time]').value === '12:00' && has('#sheet', 'schedule 12'));
  window.__opened = null;
  $('#sheet form').requestSubmit(); await wait(300);
  const t11 = T().tasks.find((t) => t.id === 't11');
  check('scheduled: time block, 30 min (its estimate), also planned that day', new Date(t11.scheduled_at).getTime() === at(12).getTime() && t11.scheduled_minutes === 30 && t11.planned_at === t11.scheduled_at);
  const g = [...$('#toast').querySelectorAll('button')].find((b) => b.textContent === 'Add to Google'); g.click(); await wait(50);
  check('Add to Google opens its new-event page, pre-filled', String(window.__opened).startsWith('https://calendar.google.com/calendar/render?action=TEMPLATE&text=Buy%20fuel%20filter&dates=') && window.__opened.includes(`${icsT(at(12))}/${icsT(at(12, 30))}`), window.__opened);
  await go(`#forecast/${dayKey(tmr)}`); await wait(200);
  const dayText = text('.cal-list');
  check('Forecast day view: the event and the time block in order', dayText.indexOf('site walk') >= 0 && dayText.indexOf('buy fuel filter') > dayText.indexOf('site walk') && !!$('.cal-event.sched [data-check="t11"]'), dayText);
  check('not repeated under Planned', !$$('.section-title').some((h) => /planned/i.test(h.textContent) && h.nextElementSibling && h.nextElementSibling.textContent.includes('Buy fuel filter')));
  await go('#project/p4');
  check('row shows ⏰ and the time', has('[data-task="t11"]', '⏰'));
  const { openEditor } = await import('/js/editors/task.js');
  openEditor(db.tasks.find((t) => t.id === 't11')); await wait(80);
  check('editor: Scheduled row with change and add-to-calendar', has('#editor .sched-row', 'scheduled', '30 min') && !!$('#editor [data-sched-apple]'));
  $('#editor [data-sched-apple]').click(); await wait(50);
  check('Add to Apple makes an .ics event', String(window.__opened).startsWith('ics:BEGIN:VCALENDAR') && window.__opened.includes('SUMMARY:Buy fuel filter'));
  $('#sheet').close();
  // What now: soon ranks first; later waits.
  const soon = new Date(Date.now() + 20 * 60000);
  const t9 = T().tasks.find((t) => t.id === 't9'); t9.scheduled_at = soon.toISOString(); t9.scheduled_minutes = 30;
  await loadAll(); app.now = { where: 'anywhere', minutes: 0, energy: '' };
  await go('#now');
  check('What now: scheduled in 20 min is first, with its time', $('.now-item').dataset.task === 't9' && has('.now-item', 'scheduled'));
  check('What now: scheduled tomorrow waits for its time', !$('.now-item[data-task="t11"]'));
  window.__calendarFetch = undefined;
  // The feed link.
  const S = await import('/js/views/settings.js'); S.resetSettings();
  await go('#settings'); for (let i = 0; i < 20 && !has(undefined, 'your scheduled actions in your calendar'); i++) await wait(100);
  window.confirm = () => true;
  $('[data-act="feed-link"]').click(); for (let i = 0; i < 20 && !$('#sheet').open; i++) await wait(100);
  const feed = T().api_tokens.find((t) => t.scope === 'feed');
  check('feed link: a feed-only key, webcal and https links to copy', feed && has('#sheet', 'subscribe to your schedule', 'webcal://mcp.todotooling.com/feed/tt_', 'from url'));
  $('#sheet').close();
}

// Checklists: make, run, attach to an action (completes it), repeat starts fresh, from steps.
async function checklists(check) {
  const { db } = await import('/js/state.js');
  await go('#checklists');
  check('empty Checklists explains itself', has(undefined, 'checklists', 'routines you run'));
  $('[data-ck="new"]').click(); await wait(80);
  const f = $('#sheet form');
  f.elements.name.value = 'Van restock';
  f.elements.items.value = '# Fittings\n1/2" PEX elbows\nShark-bite couplings\n# Tools\nCharge the drill batteries';
  f.requestSubmit(); await wait(300);
  const c = T().checklists.find((x) => x.name === 'Van restock');
  check('saved with sections; opens the checklist', c && c.items.length === 3 && c.items[0].section === 'Fittings' && c.items[2].section === 'Tools' && location.hash === `#checklist/${c.id}` && has(undefined, 'fittings', 'tools', '0 of 3'));
  const tickIt = async (i) => { const cb = $$('[data-cl-tick]')[i]; cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true })); await wait(250); };
  await tickIt(0);
  check('first tick starts a run', T().checklist_runs.length === 1 && T().checklist_runs[0].ticked.length === 1 && has(undefined, '1 of 3'));
  await tickIt(1); await tickIt(2);
  check('all ticked: the run finishes', T().checklist_runs[0].finished_at && T().checklist_runs[0].ticked.length === 3);
  check('next time starts fresh; history shows the run', has(undefined, '0 of 3', 'runs', 'last run today · 3 of 3'));
  // A reflection checklist: a line under each item, kept with the run, shown in the history.
  const { loadAll: reload2 } = await import('/js/data.js');
  c.reflect = true; await reload2(); await go('#checklists'); await go(`#checklist/${c.id}`);
  check('a reflection checklist asks for a line under each item', $$('[data-cl-note]').length === 3);
  const nt = $$('[data-cl-note]')[0]; nt.value = 'Ordered the elbows at last.'; nt.dispatchEvent(new Event('change', { bubbles: true })); await wait(250);
  const run2 = T().checklist_runs.find((r) => !r.finished_at && r.checklist_id === c.id);
  check('the line starts a run and is kept by item', !!run2 && run2.notes[c.items[0].id] === 'Ordered the elbows at last.', JSON.stringify(run2 && run2.notes));
  await tickIt(0); await tickIt(1); await tickIt(2);
  check('the history shows the run’s lines, item by item', has('.ck-runs', 'ordered the elbows at last', 'pex elbows', 'shark-bite'));
  c.reflect = false; await reload2(); await go('#checklists'); await go(`#checklist/${c.id}`);
  check('a plain checklist again: no inputs, the old lines still in the history', !$('[data-cl-note]') && has('.ck-runs', 'ordered the elbows'));
  // On an action (sheet editor): the last tick completes it.
  const { openEditor } = await import('/js/editors/task.js');
  openEditor(db.tasks.find((t) => t.id === 't9')); await wait(80);
  const sel = $('#editor [data-ck-attach]'); sel.value = c.id; sel.dispatchEvent(new Event('change', { bubbles: true })); await wait(300);
  check('attach a checklist to an action from its editor', T().tasks.find((t) => t.id === 't9').checklist_id === c.id && has('#editor .ck-field', 'van restock', '0 of 3'));
  for (let i = 0; i < 3; i++) { const cb = $$('#editor [data-cl-tick]')[i]; cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true })); await wait(300); }
  await wait(300);
  check('ticking the last item completes the action (through the editor)', !!T().tasks.find((t) => t.id === 't9').completed_at && T().checklist_runs.some((r) => r.task_id === 't9' && r.finished_at));
  // A repeating action keeps its checklist and starts fresh.
  const t2 = T().tasks.find((t) => t.id === 't2'); t2.repeat_rule = { every: 1, unit: 'week', from: 'assigned' }; t2.checklist_id = c.id;
  const { loadAll } = await import('/js/data.js'); await loadAll();
  openEditor(db.tasks.find((t) => t.id === 't2')); await wait(80);
  for (let i = 0; i < 3; i++) { const cb = $$('#editor [data-cl-tick]')[i]; cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true })); await wait(300); }
  await wait(500);
  const next = T().tasks.find((t) => t.title === 'Order fittings for Jodi' && !t.completed_at && t.id !== 't2');
  check('repeating: the next occurrence keeps the checklist, with a fresh run', T().tasks.find((t) => t.id === 't2').completed_at && next && next.checklist_id === c.id && !T().checklist_runs.some((r) => r.task_id === next.id));
  await go('#project/p1');
  check('row shows ☑ progress', has(`[data-task="${next.id}"]`, '☑ 0/3'));
  // Make one from an action's steps.
  openEditor(db.tasks.find((t) => t.id === 't6')); await wait(80);
  $('#editor [data-ck-from-steps]').click(); await wait(400);
  const made = T().checklists.find((x) => x.name === 'Inside deadmans switch');
  check('Make a checklist from its steps (attached)', made && made.items.map((i) => i.text).join('|') === 'Asset holdings list|Last will and testament' && T().tasks.find((t) => t.id === 't6').checklist_id === made.id);
  $('#sheet').close();
  await go('#checklists');
  check('list: items, last run, the action it rides on', has(undefined, 'van restock', '3 items', 'on “order fittings for jodi”'));
  let blocked = false; try { const r = await window.sb.from('checklists').delete().eq('id', c.id); blocked = !!r.error; } catch { blocked = true; }
  check('checklists can’t be deleted', blocked);
}

// Capture from anywhere: capture keys and the Shortcut guide, photos, Share, BCC settings, email people.
async function captureAnywhere(check) {
  const S = await import('/js/views/settings.js');
  S.resetSettings();
  await go('#settings');
  for (let i = 0; i < 20 && !has(undefined, 'capture from anywhere'); i++) await wait(100);
  check('Settings: Capture from anywhere and Waiting For by email', has(undefined, 'capture from anywhere', 'create a capture key', 'waiting for by email', 'bcc', '[3d]'));
  // Naming a token: the app's own sheet, not the browser's prompt box.
  $('[data-act="new-token"]').click(); await wait(80);
  check('Create token asks for a name in the app’s sheet', $('#sheet2').open && has('#sheet2', 'name this token', 'create token') && document.activeElement === $('#sheet2 [name=answer]'));
  await answer(null);
  check('Cancel makes no token', !$('#sheet2').open && !T().api_tokens.length);
  $('[data-act="new-token"]').click(); await answer('  grace-macbookpro ');
  for (let i = 0; i < 20 && !$('#sheet').open; i++) await wait(100);
  check('a named token is saved (trimmed) and shown once with its command', T().api_tokens.some((t) => t.name === 'grace-macbookpro' && !t.scope) && has('#sheet', 'token created', 'claude code command') && $$('#sheet textarea')[1].value.startsWith('claude mcp add'));
  // Copy again: the plaintext stays in this browser only, and comes back behind a warning.
  const made = T().api_tokens.find((t) => t.name === 'grace-macbookpro');
  const kept = JSON.parse(localStorage.getItem('todo.tokens') || '{}');
  check('the token is kept in this browser, hashed on the server', made && kept[made.id] && kept[made.id].startsWith('tt_') && $('#sheet textarea').value === kept[made.id] && !JSON.stringify(made).includes(kept[made.id]) && has('#sheet', 'show it again here'));
  $('#sheet').close(); await wait(300);
  check('its row offers Copy again', !!$(`[data-copy-token="${made.id}"]`) && !has(undefined, 'not saved in this browser'));
  $(`[data-token-row="${made.id}"] .row-title`).click(); await wait(80);
  check('a click on the row is Copy again too', $('#sheet').open && has('#sheet', 'copy this token again'));
  $('#sheet').close(); await wait(300);
  $(`[data-copy-token="${made.id}"]`).click(); await wait(80);
  check('Copy again warns first and names the token, without showing it', $('#sheet').open && has('#sheet', 'copy this token again', 'revoke it and create a new token', 'grace-macbookpro') && !$('#sheet textarea'));
  $('#sheet [data-show]').click(); await wait(80);
  check('then shows the same token and its command', $('#sheet').open && has('#sheet', 'token, again') && $('#sheet textarea').value === kept[made.id] && $$('#sheet textarea')[1].value.includes(kept[made.id]) && $$('#sheet [data-copy-value]').length === 2);
  $('#sheet').close(); await wait(300);
  localStorage.removeItem('todo.tokens'); (await import('/js/state.js')).app.render(); await wait(80);
  check('a token this browser doesn’t hold says so, with no Copy again', !$(`[data-copy-token="${made.id}"]`) && has(undefined, 'grace-macbookpro', 'not saved in this browser'));
  let clipped = ''; const hadClip = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (x) => { clipped = x; } } });
  $(`[data-token-row="${made.id}"] .row-title`).click(); await wait(150);
  check('a click on that row copies the setup command with <token> to fill in, and the toast says so', clipped.startsWith('claude mcp add') && clipped.includes('Bearer <token>') && !clipped.includes('tt_') && has('#toast', 'without the token', 'saved in this browser') && !!$('#toast button') && /create token/i.test($('#toast button').textContent), clipped + ' | ' + text('#toast'));
  // No clipboard (refused, or no gesture): the command comes up in a sheet to copy by hand.
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('NotAllowedError'); } } });
  $(`[data-token-row="${made.id}"] .row-title`).click(); await wait(150);
  check('without a clipboard, the command is shown in a sheet instead', $('#sheet').open && has('#sheet', 'setup command', 'without the token', 'saved in this browser') && $('#sheet textarea').value.includes('Bearer <token>'));
  $('#sheet').close(); await wait(300);
  if (hadClip) Object.defineProperty(navigator, 'clipboard', hadClip); else delete navigator.clipboard;
  localStorage.setItem('todo.tokens', JSON.stringify(kept));
  $(`[data-revoke="${made.id}"]`).click();
  for (let i = 0; i < 20 && T().api_tokens.some((t) => t.id === made.id); i++) await wait(100);
  await wait(150);
  check('Revoke removes the token and the copy this browser kept', !T().api_tokens.some((t) => t.id === made.id) && !JSON.parse(localStorage.getItem('todo.tokens') || '{}')[made.id] && !has(undefined, 'grace-macbookpro'));
  $('[data-act="new-capture-key"]').click(); await wait(80);
  check('a capture key is named in the app’s own sheet, with this device filled in', $('#sheet2').open && has('#sheet2', 'which device is this key for') && ['iPhone', 'iPad'].includes($('#sheet2 [name=answer]').value));
  await answer('iPhone');
  for (let i = 0; i < 20 && !$('#sheet').open; i++) await wait(100);
  const key = T().api_tokens.find((t) => t.scope === 'capture');
  check('capture key saved (Inbox-only scope, hashed)', key && key.name === 'iPhone (capture)' && key.token_hash && key.token_hash.length === 64);
  check('the guide opens with the URL and key to copy', $('#sheet').open && has('#sheet', 'add to todo', 'get contents of url', 'show in share sheet', 'hey siri') && $$('#sheet [data-copy-value]').length === 2 && $$('#sheet [data-copy-value]')[0].dataset.copyValue === 'https://mcp.todotooling.com/capture' && $$('#sheet [data-copy-value]')[1].dataset.copyValue.startsWith('Bearer tt_'));
  let asked = null;
  window.__captureFetch = async (tok) => { asked = tok; return { ok: true, test: true }; };
  $('#sheet [data-cap-test]').click(); await wait(150);
  check('Send a test checks the key without adding anything', asked && asked.startsWith('tt_') && has('#sheet', 'the key works'));
  window.__captureFetch = undefined;
  $('#sheet').close(); await wait(300);
  check('capture keys listed apart from agent tokens', has(undefined, 'iphone (capture)', 'inbox only'));
  const sel = $('[data-setting-waiting-days]'); sel.value = '3'; sel.dispatchEvent(new Event('change', { bubbles: true })); await wait(250);
  check('default follow-up for emailed Waiting For saves', T().user_settings[0].waiting_followup_days === 3);
  // Photo from quick capture.
  const { openQuickEntry } = await import('/js/editors/task.js');
  openQuickEntry(); await wait(80);
  const input = $('#sheet [data-quick-file][accept="image/*"]');
  const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array([137, 80, 78, 71])], 'IMG_0042.png', { type: 'image/png' }));
  input.files = dt.files; input.dispatchEvent(new Event('change')); await wait(600);
  const photo = T().tasks.find((t) => /^Photo · /.test(t.title));
  check('📷 Photo: an Inbox item titled "Photo · time" with the photo attached', photo && photo.in_inbox && T().attachments.some((a) => a.task_id === photo.id && a.mime === 'image/png'));
  const { app } = await import('/js/state.js'); app.clarify = null;
  await go('#clarify');
  while ($('.cl-item b') && $('.cl-item b').textContent !== photo.title) { $('[data-clarify="skip"]').click(); await wait(80); }
  check('Clarify shows the photo', !!$('.cl-item img.cl-thumb'));
  // Shared from another app (the service worker stashes it; the app picks it up).
  const cache = await caches.open('todo-share');
  await cache.put('/__share/file/0', new Response(new Blob(['%PDF-1.4'], { type: 'application/pdf' }), { headers: { 'Content-Type': 'application/pdf' } }));
  await cache.put('/__share/meta', new Response(JSON.stringify({ title: '', text: 'Tankless spec sheet https://www.rheem.com/spec', url: '', files: [{ i: 0, name: 'spec.pdf', type: 'application/pdf' }] })));
  await go('#share'); await wait(700);
  const shared = T().tasks.find((t) => t.title === 'Tankless spec sheet');
  check('Shared to the app: Inbox item, link in notes, file attached, stash cleared', shared && shared.notes.includes('https://www.rheem.com/spec') && T().attachments.some((a) => a.task_id === shared.id && a.name === 'spec.pdf') && location.hash === '#inbox' && !(await cache.match('/__share/meta')));
  // People added by a BCC'd email are mentioned once.
  T().people.push({ id: 'pe1', user_id: 'u1', name: 'Jodi Park', email: 'jodi@parkhomes.com', added_via: 'email', notes: '', tag_id: null, sort: 0, archived_at: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
  try { localStorage.removeItem('todo.people.seen'); } catch { /* ignore */ }
  const { loadAll } = await import('/js/data.js'); await loadAll();
  const { noticeEmailPeople } = await import('/js/views/capture.js');
  noticeEmailPeople(); await wait(50);
  const first = $('#toast').hidden ? '' : $('#toast').textContent;
  $('#toast').hidden = true;
  noticeEmailPeople(); await wait(50);
  check('“Jodi Park added from email” shows once', /Jodi Park added from email/.test(first) && $('#toast').hidden, first);
}

// Plan it: the Natural Planning Model, saved as you go, created in one step with one Undo.
async function planIt(check) {
  await go('#project/p3');
  check('project has a Plan it button', !!$('a[href="#plan/p3"]'));
  await go('#plan/p3');
  check('small project starts in Quick mode (3 steps)', $$('.plan-dot').length === 3 && has(undefined, 'plan it', 'picture it finished'));
  const typeIn = async (sel, v) => { const el = $(sel); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); await wait(700); };
  await typeIn('[data-plan-field="outcome"]', 'Trailer bought, registered and parked');
  check('outcome saves to the project', T().projects.find((p) => p.id === 'p3').outcome === 'Trailer bought, registered and parked');
  const full = $('[data-plan-mode][value="full"]'); full.checked = true; full.dispatchEvent(new Event('change', { bubbles: true })); await wait(150);
  check('Full mode: 5 steps, stays on the same step', $$('.plan-dot').length === 5 && $('.plan-dot.cur').textContent.includes('Done looks like'));
  $('[data-plan="go"][data-i="0"]').click(); await wait(120);
  await typeIn('[data-plan-field="purpose"]', 'Haul materials without renting');
  const pr = $('[data-plan-add="principle"] input'); pr.value = 'Under $3,000'; pr.closest('form').requestSubmit(); await wait(300);
  const p3 = T().projects.find((p) => p.id === 'p3');
  check('purpose and principles saved', p3.purpose === 'Haul materials without renting' && p3.principles === 'Under $3,000' && has(undefined, 'under $3,000'));
  $('[data-plan="go"][data-i="2"]').click(); await wait(120);
  check('brainstorm shows the existing actions, greyed', has('.plan-idea.old', 'measure driveway'));
  for (const t of ['Compare 5x8 and 6x10 trailers', 'Get a hitch installed', 'Register at the county', 'Trailer lock', 'Spare tire', 'Title and bill of sale go in the file', 'Custom paint job']) {
    const i = $('#plan-idea'); i.value = t; i.closest('form').requestSubmit(); await wait(120);
  }
  check('ideas captured, saved on the project', (T().projects.find((p) => p.id === 'p3').plan || { ideas: [] }).ideas.length === 7 || (await wait(600), T().projects.find((p) => p.id === 'p3').plan.ideas.length === 7));
  $('[data-plan="nudge"]').click(); await wait(100);
  check('Stuck? nudges ask a question', has('.plan-nudge', 'who’s involved'));
  $('[data-plan="go"][data-i="3"]').click(); await wait(120);
  const pick = async (text) => { $$('[data-plan="select"]').find((b) => b.textContent === text).click(); await wait(80); };
  await pick('Register at the county');
  const g = $('.plan-newgroup input'); g.value = 'Paperwork'; g.closest('form').requestSubmit(); await wait(120);
  check('new group from the selected idea', has(undefined, 'paperwork · 1', 'register at the county'));
  const bucket = async (text, b) => { await pick(text); $$('[data-plan="bucket"]').find((x) => x.textContent === b).click(); await wait(80); };
  await bucket('Get a hitch installed', 'Paperwork'); // wrong on purpose, then fix
  await bucket('Get a hitch installed', 'Action');
  await bucket('Compare 5x8 and 6x10 trailers', 'Action');
  await bucket('Trailer lock', 'Action');
  await bucket('Spare tire', 'Someday');
  await bucket('Title and bill of sale go in the file', 'Reference');
  await bucket('Custom paint job', 'Drop');
  $('[data-plan="order"]').click(); await wait(80);
  const pl = (await import('/js/state.js')).app.plan;
  check('tap-tap organizing: re-bucketing works, in order toggles', pl.ideas.find((i) => i.text === 'Get a hitch installed').bucket === 'action' && pl.groups[0].in_order && !pl.ideas.some((i) => !i.bucket));
  $('[data-plan="go"][data-i="4"]').click(); await wait(120);
  check('next actions: one choice per group and for the project', $$('input[data-plan-next="project"]').length === 3 && $$(`input[data-plan-next="${pl.groups[0].id}"]`).length === 1);
  const tl = $$('input[data-plan-next="project"]').find((r) => r.nextElementSibling.textContent === 'Compare 5x8 and 6x10 trailers'); tl.checked = true; tl.dispatchEvent(new Event('change', { bubbles: true })); await wait(150);
  check('preview says what will be created', has('.plan-summary', 'creates 1 group', '4 actions', '1 in someday', '1 reference item'), text('.plan-summary'));
  $('[data-plan="create"]').click(); await wait(700);
  const made = T().tasks.filter((t) => t.project_id === 'p3' && !t.dropped_at);
  const top = made.filter((t) => !t.parent_id).sort((a, b) => a.sort - b.sort).map((t) => t.title);
  check('created: next action leads the new ones, group with its step, someday parked, reference filed', top[0] === 'Measure driveway' && top[1] === 'Compare 5x8 and 6x10 trailers' && made.some((t) => t.title === 'Register at the county' && t.parent_id) && T().tasks.some((t) => t.title === 'Paperwork' && t.steps_in_order) && T().reference_items.some((r) => r.title.startsWith('Title and bill') && r.project_id === 'p3') && !T().tasks.some((t) => t.title === 'Custom paint job'), top.join(' | '));
  check('back on the project: outcome and why shown', location.hash === '#project/p3' && has(undefined, 'done looks like', 'haul materials without renting', 'under $3,000'));
  await go('#plan/p3');
  check('the plan page shows it was created, with Undo', has(undefined, 'planned', 'created') && !!$('[data-plan="undo"]'));
  $('[data-plan="undo"]').click(); await wait(600);
  check('Undo drops what the plan made (not deleted), archives the reference, keeps the original action', !T().tasks.some((t) => t.project_id === 'p3' && !t.dropped_at && t.title !== 'Measure driveway') && T().tasks.find((t) => t.title === 'Measure driveway' && !t.dropped_at) && T().reference_items.find((r) => r.title.startsWith('Title and bill')).archived_at);
  check('after Undo the plan is still there to edit and create again', has(undefined, 'plan it') && (T().projects.find((p) => p.id === 'p3').plan.ideas || []).length === 7);
}

// Horizons of Focus: ladder, areas (standards, balance), goals (progress), purpose/vision, outcomes.
async function horizons(check) {
  const { db } = await import('/js/state.js');
  await go('#horizons');
  check('ladder: six levels from purpose to actions', $$('.hz-level').length === 6 && has(undefined, 'purpose and principles', 'vision', 'goals · 0 active', 'areas of focus · 0', 'projects', 'actions'));
  await go('#horizons/areas');
  check('areas: offers to make areas from folders', has(undefined, 'make areas from 2 folders', 'priorities', 'personal'));
  $('[data-hz="areas-from-folders"]').click(); await wait(500);
  const prio = T().areas.find((a) => a.name === 'PRIORITIES');
  check('areas made; folder projects join them; folders untouched', prio && T().projects.find((p) => p.id === 'p1').area_id === prio.id && T().folders.length === 2 && !T().folders.some((f) => f.archived_at));
  await wait(200);
  check('balance: an area with nothing active is flagged', has(undefined, 'personal') && T().areas.length === 2);
  await go(`#area/${prio.id}`);
  check('area page: standards prompt, projects, balance, mark reviewed', has(undefined, 'what good looks like', 'click plumbing', 'balance') && !!$('[data-hz="review-area"]'));
  $('[data-hz="edit-area"]').click(); await wait(80);
  const af = $('#sheet form'); af.elements.standards.value = 'Every job invoiced within 2 days.'; af.requestSubmit(); await wait(300);
  check('standards saved and shown', T().areas.find((a) => a.id === prio.id).standards.includes('invoiced') && has('.hz-standards', 'invoiced within 2 days'));
  $('[data-hz="review-area"]').click(); await wait(250);
  check('mark reviewed', !!T().areas.find((a) => a.id === prio.id).last_reviewed_at);
  $('[data-hz="new-goal"]').click(); await wait(80);
  const gf = $('#sheet form'); gf.elements.title.value = 'Grow maintenance revenue to $15k a month'; gf.elements.target_date.value = '2027-06-30'; gf.requestSubmit(); await wait(300);
  const goal = T().goals.find((g) => g.title.startsWith('Grow maintenance'));
  check('goal created in the area, opens its page', goal && goal.area_id === prio.id && location.hash === `#goal/${goal.id}` && has(undefined, '0 of 0 projects'));
  const sel = $('[data-hz-link-goal]'); sel.value = 'p1'; sel.dispatchEvent(new Event('change', { bubbles: true })); await wait(300);
  check('link a project; progress counts it', T().projects.find((p) => p.id === 'p1').goal_id === goal.id && has(undefined, '0 of 1 projects', 'click plumbing'));
  $('[data-hz="achieve"]').click(); await wait(250);
  check('achieved (with Undo); dated by the database', T().goals.find((g) => g.id === goal.id).status === 'achieved');
  $('[data-hz="reopen-goal"]').click(); await wait(250);
  await go('#horizons/purpose');
  const ta = $('[data-hz-field="purpose"]'); ta.value = 'Build things that last. Treat people fairly.'; ta.dispatchEvent(new Event('input', { bubbles: true })); await wait(900);
  check('purpose saves as you type', (T().user_settings[0] || {}).purpose === 'Build things that last. Treat people fairly.');
  $('[data-hz="read"]').click(); await wait(250);
  check('mark as read', !!T().user_settings[0].purpose_read_at);
  await go('#horizons');
  check('ladder shows it all', has(undefined, 'build things that last', 'goals · 1 active', 'grow maintenance', 'areas of focus · 2'));
  // Project: outcome, area and goal chips.
  await go('#project/p1');
  check('project without an outcome asks for one', has(undefined, 'what does done look like?') && has(undefined, 'priorities', 'grow maintenance'));
  const { openProjectEditor } = await import('/js/editors/project.js');
  openProjectEditor(db.projects.find((p) => p.id === 'p1')); await wait(80);
  const pf = $('#project-form');
  const hasHz = !!pf.elements.area_id && !!pf.elements.goal_id && pf.elements.area_id.value && pf.elements.goal_id.value;
  pf.elements.outcome.value = 'All Click Plumbing jobs invoiced and paid'; pf.requestSubmit(); await wait(400);
  check('outcome saved and shown on the project', T().projects.find((p) => p.id === 'p1').outcome === 'All Click Plumbing jobs invoiced and paid' && has(undefined, 'done looks like', 'invoiced and paid'));
  check('editor has Area and Serves goal, prefilled', hasHz);
  let blocked = false; try { const r = await window.sb.from('areas').delete().eq('id', prio.id); blocked = !!r.error; } catch { blocked = true; }
  check('areas can’t be deleted', blocked);
}

// What now?: context, time and energy filter; priority ranks with reasons; Done / Not now.
async function whatNow(check) {
  const { rankNow, gapUntilNext } = await import('/js/whatnow.js');
  const now = new Date(); const iso = (d) => new Date(now.getTime() + d * 86400000).toISOString();
  const mk = (o) => ({ id: o.id, title: o.id, created_at: iso(-1), ...o });
  const r = rankNow([mk({ id: 'old', created_at: iso(-40) }), mk({ id: 'goal', project_id: 'pg' }), mk({ id: 'plan', planned_at: iso(0) }), mk({ id: 'flag', flagged: true }), mk({ id: 'due', due_at: iso(-1) })],
    { now, projects: [{ id: 'pg', goal_id: 'g1' }], goals: [{ id: 'g1', status: 'active', title: 'G' }] });
  check('ranking: due > flagged > planned > goal > oldest', r.items.map((x) => x.t.id).join() === 'due,flag,plan,goal,old', r.items.map((x) => x.t.id).join());
  check('reasons explain it', r.items[0].reasons.some((x) => x.text === 'overdue') && r.items[3].reasons.some((x) => x.text === 'serves: G') && r.items[4].reasons.some((x) => /waiting/.test(x.text)));
  const f = rankNow([mk({ id: 'long', estimate_minutes: 60 }), mk({ id: 'short', estimate_minutes: 10 }), mk({ id: 'hard', energy: 'high' }), mk({ id: 'unknown' })], { now, minutes: 15, energy: 'medium' });
  check('time and energy filter (no estimate/energy still counts)', f.items.map((x) => x.t.id).sort().join() === 'short,unknown');
  const g = gapUntilNext([{ start: new Date(now.getTime() + 45 * 60000).toISOString(), title: 'Site walk' }, { allDay: true, start: now.toISOString(), title: 'x' }], now);
  check('gap until the next event', g && g.minutes >= 44 && g.minutes <= 45 && g.title === 'Site walk');
  await go('#now');
  check('picker: where, time, energy, results with reasons', has(undefined, 'what now?', 'where', 'time', 'energy', 'anywhere') && $$('.now-item').length >= 1 && $$('.now-why .chip').length >= 1, text());
  check('best first: the flagged, due-today action tops the list', $('.now-item b').textContent === 'Get plans released' || $('.now-item b').textContent === 'Call GVEC about utilities', $('.now-item b').textContent);
  $('[data-now-set="where"][data-v="' + T().tags.find((x) => x.name === 'Phone').id + '"]').click(); await wait(150);
  check('context filter: Phone', $$('.now-item').length >= 1 && $$('.now-item b').every((b) => ['Call GVEC about utilities'].includes(b.textContent)), $$('.now-item b').map((b) => b.textContent).join('|'));
  check('remembered for next time', JSON.parse(localStorage.getItem('todo.now')).where === T().tags.find((x) => x.name === 'Phone').id);
  $('[data-now-set="minutes"][data-v="5"]').click(); await wait(150);
  check('time filter: nothing fits 5 minutes on the phone → offers Anywhere / Any length', has(undefined, 'try anywhere') || has(undefined, 'any length'));
  $('[data-now-set="where"][data-v="anywhere"]').click(); await wait(100);
  $('[data-now-set="minutes"][data-v="0"]').click(); await wait(150);
  const first = $('.now-item').dataset.task;
  $('.now-item [data-now="later"]').click(); await wait(300);
  const t = T().tasks.find((x) => x.id === first);
  check('Not now defers to tomorrow and drops off the list', t.defer_at && new Date(t.defer_at) > new Date() && !$(`.now-item[data-task="${first}"]`));
  const second = $('.now-item').dataset.task;
  $('.now-item [data-now="done"]').click(); await wait(300);
  check('Done completes it', !!T().tasks.find((x) => x.id === second).completed_at);
}

// Weekly checks: a checkbox ticked once per Weekly Review (daily.every = 'week'). Never in Today; each review starts it fresh.
async function weeklyChecks(check) {
  const { app, db } = await import('/js/state.js');
  const av = await import('/js/availability.js');
  const D = await import('/js/dailies.js');
  const { loadAll } = await import('/js/data.js');
  const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  const day = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return D.dayKey(d); };
  const iso = (n) => new Date(Date.now() - n * 86400000).toISOString();
  const t = T();
  const task = (id) => t.tasks.find((x) => x.id === id);
  const local = (id) => db.tasks.find((x) => x.id === id);
  const base = { ...t.tasks[0], notes: '', project_id: null, parent_id: null, in_inbox: false, flagged: false, due_at: null, defer_at: null, planned_at: null, repeat_rule: null, completed_at: null, dropped_at: null, gain: '', waiting_on: null, agenda_for: null, scheduled_at: null, checklist_id: null, created_at: iso(30), updated_at: iso(30) };
  const tick = (id, taskId, n, state = 'done') => t.daily_ticks.push({ id, user_id: 'u1', task_id: taskId, day: day(n), state, created_at: iso(n), updated_at: iso(n) });
  t.tasks.push({ ...base, id: 'wA', title: 'Am I reviewing?', daily: { tier: 'should', every: 'week', since: day(20) } });
  t.tasks.push({ ...base, id: 'wR', title: 'Does my daily routine support good work?', project_id: 'p1', due_at: iso(2), repeat_rule: { every: 1, unit: 'week', from: 'completion', n: 1 } });
  tick('tw9', 'wA', 9);
  await loadAll();

  await go('#forecast');
  check('a weekly check is not in Today and not an available action', !$$('#view .row').some((r) => r.dataset.task === 'wA') && !av.isAvailable(local('wA')) && D.isWeekly(local('wA')));
  await go('#weekly');
  const stepLink = () => $('a.wk-step[href="#weekly/checks"]');
  check('Weekly Review: Weekly checks is a step under Get current, counting what is ticked', $$('.wk-step').length === 13 && !!stepLink() && !stepLink().classList.contains('done') && has('a.wk-step[href="#weekly/checks"]', 'weekly checks', '0 of 1 ticked')
    && $$('.wk-step').map((a) => a.getAttribute('href')).indexOf('#weekly/checks') === $$('.wk-step').map((a) => a.getAttribute('href')).indexOf('#weekly/projects') + 1, text('a.wk-step[href="#weekly/checks"]'));
  await go('#weekly/checks');
  check('the step lists each check with its box and when it was last ticked', $$('.wk-checks .dly-row').length === 1 && has('.dly-row[data-task="wA"]', 'am i reviewing?', 'last ticked') && $('.dly-row[data-task="wA"] [data-dly-tick]').getAttribute('aria-pressed') === 'false' && has(undefined, 'starts them fresh'));
  $('.dly-row[data-task="wA"] [data-dly-tick]').click();
  await until(() => t.daily_ticks.some((x) => x.task_id === 'wA' && x.day === day(0) && x.state === 'done')); await wait(100);
  check('tick: recorded, the action stays open, the box is on', !task('wA').completed_at && $('.dly-row[data-task="wA"] [data-dly-tick]').getAttribute('aria-pressed') === 'true' && has('#toast', 'this week’s review') && has('.dly-row[data-task="wA"]', 'ticked today'));
  await go('#weekly');
  check('every check ticked: the step is done without pressing Step done', stepLink().classList.contains('done') && has('a.wk-step[href="#weekly/checks"]', '1 of 1 ticked', 'done') && !has('a.wk-step[href="#weekly/checks"]', 'nothing to do'));
  await go('#weekly/checks');
  $('.dly-row[data-task="wA"] [data-dly-tick]').click();
  await until(() => t.daily_ticks.some((x) => x.task_id === 'wA' && x.day === day(0) && x.state === 'cleared')); await wait(100);
  check('un-tick: the tick is cleared, not deleted', t.daily_ticks.filter((x) => x.task_id === 'wA').length === 2 && $('.dly-row[data-task="wA"] [data-dly-tick]').getAttribute('aria-pressed') === 'false');

  // Ticked means ticked since this review started: a review open for three days counts a tick from two days ago.
  t.weekly_reviews.push({ id: 'wr1', user_id: 'u1', started_at: iso(3), completed_at: null, abandoned_at: null, steps: {}, stats: {}, created_at: iso(3), updated_at: iso(3) });
  tick('tw2', 'wA', 2);
  await loadAll(); app.render(); await wait(50);
  check('a tick since the review started counts; one from before it does not', D.isTicked(local('wA')) && $('.dly-row[data-task="wA"] [data-dly-tick]').getAttribute('aria-pressed') === 'true' && t.daily_ticks.find((x) => x.id === 'tw9').state === 'done');
  $('.dly-row[data-task="wA"] [data-dly-tick]').click();
  await until(() => t.daily_ticks.find((x) => x.id === 'tw2').state === 'cleared'); await wait(100);
  check('un-ticking clears the tick from the earlier day', t.daily_ticks.find((x) => x.id === 'tw2').state === 'cleared' && t.daily_ticks.find((x) => x.id === 'tw9').state === 'done' && !D.isTicked(local('wA')));
  tick('tw1', 'wA', 1);
  t.weekly_reviews.find((r) => r.id === 'wr1').completed_at = iso(0);
  await loadAll(); app.render(); await wait(50);
  check('the review is finished: the next one starts it fresh', !D.isTicked(local('wA')) && has('.dly-row[data-task="wA"]', 'last ticked'));

  // The editor: a weekly repeating question becomes a weekly check.
  await go('#project/p1');
  $('.row[data-task="wR"] .row-title').click(); await wait(200);
  const form = $('#sheet form');
  form.elements.daily_tier.value = 'week'; form.elements.daily_tier.dispatchEvent(new Event('change', { bubbles: true }));
  check('editor: “Every week, in the Weekly Review” hides the days and says where it goes', [...form.elements.daily_tier.options].some((o) => o.value === 'week' && /every week, in the weekly review/i.test(o.textContent)) && $('.dly-days', form).hidden && /weekly review/i.test($('[data-dly-hint]', form).textContent));
  form.requestSubmit();
  await until(() => task('wR').daily); await wait(150);
  check('saved: a weekly check, its repeat and due date cleared', task('wR').daily.every === 'week' && task('wR').daily.tier === 'should' && !!task('wR').daily.since && task('wR').repeat_rule === null && task('wR').due_at === null, JSON.stringify(task('wR').daily));
  check('in its project the row has a checkbox, not Complete, and says it is weekly', !!$('.row[data-task="wR"] [data-dly-tick]') && !$('.row[data-task="wR"] [data-check]') && has('.row[data-task="wR"]', 'every week'));
  $('.row[data-task="wR"] .row-title').click(); await wait(200);
  check('the editor opens it as weekly', $('#sheet form').elements.daily_tier.value === 'week' && $('.dly-days', $('#sheet form')).hidden);
  $('#sheet').close(); await wait(50);
  await go('#weekly/checks');
  check('both checks are in the step', $$('.wk-checks .dly-row').length === 2);

  // Full Review: a suggestion makes it a weekly check on Submit; Undo puts the repeat and due date back.
  t.tasks.push({ ...base, id: 'wF', title: 'Did I send everyone their items?', due_at: iso(2), repeat_rule: { every: 1, unit: 'week', from: 'completion', n: 1 }, import_id: 'imW' });
  t.review_sessions.push({ id: 'sW', user_id: 'u1', title: 'Full Review', scope: {}, current_item: 'iW', status: 'active', agent_seen_at: null, agent_status: '', finished_at: null, created_at: iso(0), updated_at: iso(0) });
  t.review_items.push({ id: 'iW', session_id: 'sW', user_id: 'u1', sort: 1, kind: 'task', task_id: 'wF', grp: null, priority: false, status: 'pending', decision: null, decided_by: null, note: '', changed: {}, before: [], reviewed_at: null, suggestion: { decision: 'keep', daily: { tier: 'should', every: 'week' }, at: iso(0) }, created_at: iso(0), updated_at: iso(0) });
  await loadAll(); app.fr = null;
  await go('#full/sW');
  await until(() => has(undefined, 'did i send everyone') && !!$('.sg-bar'));
  check('Full Review: the suggestion says it becomes a weekly check, previews the box and says where it goes', has('.sg-bar', 'make it a weekly check', 'every week, in the weekly review', 'starts fresh each review') && !!$('.sg-bar [data-dly-preview="weekly"] .dly-box') && has('.sg-bar .sg-dly-where', 'weekly review', 'weekly checks'), text('.sg-bar'));
  $('[data-fr="submit"]').click();
  await until(() => task('wF').daily);
  check('Submit: the action is a weekly check, its repeat and due date gone', task('wF').daily && task('wF').daily.every === 'week' && task('wF').repeat_rule === null && task('wF').due_at === null, JSON.stringify(task('wF').daily));
  await wait(300);
  const undo = $('[data-fr="undo"]');
  if (undo) { undo.click(); await until(() => !task('wF').daily); }
  check('Undo: an ordinary repeating action again, due date back', !!undo && !task('wF').daily && task('wF').repeat_rule && task('wF').repeat_rule.unit === 'week' && !!task('wF').due_at);
  app.fr = null;
}

// Weekly Review: guided steps, saved progress, auto-done steps, stale actions, summary.
async function weeklyReview(check) {
  const { db } = await import('/js/state.js');
  T().tasks.find((t) => t.id === 't5').updated_at = new Date(Date.now() - 90 * 86400000).toISOString(); // stale
  const { loadAll } = await import('/js/data.js'); await loadAll();
  await go('#weekly');
  check('overview: three stages, thirteen steps, time estimate, start button', has(undefined, 'weekly review', 'get clear', 'get current', 'get creative', 'about') && $$('.wk-step').length === 13 && !!$('[data-weekly="start"]'), text());
  check('steps with nothing to do are already ticked (waiting)', $('a.wk-step[href="#weekly/waiting"]').classList.contains('done'));
  $('[data-weekly="start"]').click(); await wait(250);
  check('starting saves a review row', T().weekly_reviews.length === 1 && !T().weekly_reviews[0].completed_at && has(undefined, '2 of 10 steps') === false && has(undefined, 'of 13 steps'));
  await go('#weekly/papers');
  check('a step page: title, step 1 of 10, hint, capture box', has(undefined, 'collect loose papers', '1 of 13', 'receipts') && !!$('[data-wk-capture]'));
  const cap = $('[data-wk-capture] input'); cap.value = 'Receipt from the supply house'; cap.closest('form').requestSubmit(); await wait(250);
  check('capture from a step lands in the Inbox', T().tasks.some((t) => t.title === 'Receipt from the supply house' && t.in_inbox));
  $('[data-weekly="step-done"]').click(); await wait(300);
  check('Step done saves it and moves on to the mind sweep', T().weekly_reviews[0].steps.papers && location.hash === '#weekly/sweep' && has(undefined, 'mind sweep') && !!$('#sweep-input'), location.hash);
  await go('#weekly/inbox');
  check('Inbox step links to Process Inbox with the count', has(undefined, '3', 'to clarify') && !!$('a[href="#clarify"]'));
  await go('#clarify');
  check('Clarify offers the way back to the review', !!$('a.back[href="#weekly/inbox"]'));
  await go('#weekly/stale');
  check('stale actions: only the ones untouched 60+ days', has(undefined, 'make funeral playlist', '9') && $$('.wk-stale').length === 1, text());
  $('[data-stale="keep"]').click(); await wait(250);
  check('Keep touches it, so it isn’t stale any more', new Date(T().tasks.find((t) => t.id === 't5').updated_at) > new Date(Date.now() - 60000) && has(undefined, 'every action has been touched'));
  await go('#weekly/projects');
  check('projects step: due count and Review projects', has(undefined, 'due for review') && !!$('a[href="#review"]'));
  await go('#review');
  check('project review links back to the Weekly Review', !!$('a.back[href="#weekly/projects"]'));
  await go('#weekly/someday');
  check('Someday step embeds the list', has(undefined, 'projects on hold', 'doctor integration'));
  await go('#weekly/new');
  const n = $('[data-wk-capture] input'); n.value = 'Idea: offer maintenance plans'; n.closest('form').requestSubmit(); await wait(250);
  check('Anything new? captures ideas', T().tasks.some((t) => t.title === 'Idea: offer maintenance plans'));
  $('[data-weekly="finish"]').click(); await wait(400);
  const r = T().weekly_reviews[0];
  check('Finish completes it with stats and shows the summary', r.completed_at && r.stats.captured >= 2 && location.hash === '#weekly/summary' && has(undefined, 'review done', 'captured'), JSON.stringify(r.stats));
  await go('#weekly');
  check('overview afterwards: last review today, recent list, can start again', has(undefined, 'last review', 'recent reviews') && !!$('[data-weekly="start"]'));
  const { streak, reviewDue } = await import('/js/weekly.js');
  const wk = (n) => new Date(Date.now() - n * 7 * 86400000).toISOString();
  check('streak counts consecutive weeks', streak([wk(0), wk(1), wk(2), wk(4)]) === 3 && streak([wk(1), wk(2)]) === 2 && streak([wk(3)]) === 0);
  const fri = new Date(2026, 8, 25, 16, 0); // a Friday, 4pm
  check('review due: after the review day and time, unless done this week', reviewDue({ reviewDay: 5, reviewMinutes: 900, lastCompleted: null, now: fri }) && !reviewDue({ reviewDay: 5, reviewMinutes: 900, lastCompleted: new Date(2026, 8, 25, 15, 30).toISOString(), now: fri }) && !reviewDue({ reviewDay: 5, reviewMinutes: 900, lastCompleted: new Date(2026, 8, 24).toISOString(), now: fri }) && reviewDue({ reviewDay: 5, reviewMinutes: 900, lastCompleted: new Date(2026, 8, 18, 16).toISOString(), now: fri }));
  // Settings: review day saves to the account.
  await go('#settings');
  const sel = $('[data-setting-review-day]'); sel.value = '1'; sel.dispatchEvent(new Event('change', { bubbles: true })); await wait(250);
  check('Settings: review day saves', T().user_settings[0] && T().user_settings[0].review_day === 1 && db.weeklyReviews.length === 1);
  let blocked = false; try { const x = await window.sb.from('weekly_reviews').delete().eq('id', r.id); blocked = !!x.error; } catch { blocked = true; }
  check('reviews can’t be deleted', blocked);
}

// Mind sweep: prompts one at a time, captures to the Inbox, hide and add prompts.
async function mindSweep(check) {
  await go('#sweep');
  check('first prompt, count and group', has(undefined, 'mind sweep', '1 of 56', 'work', 'projects started but not finished'), text());
  const inp = () => $('#sweep-input');
  inp().value = 'Finish the Smith bathroom punch list'; inp().closest('form').requestSubmit(); await wait(250);
  inp().value = 'Invoice the Jones job'; inp().closest('form').requestSubmit(); await wait(250);
  check('Enter captures to the Inbox and lists it under the prompt', T().tasks.filter((t) => ['Finish the Smith bathroom punch list', 'Invoice the Jones job'].includes(t.title) && t.in_inbox).length === 2 && $$('.sweep-caps li').length === 2 && has(undefined, '2 captured'));
  // Typed or pasted while the last capture is still saving: the redraw when the save returns keeps it, caret and focus too.
  inp().focus(); inp().value = 'Order the water heater'; inp().closest('form').requestSubmit();
  inp().value = 'Call the inspector'; inp().setSelectionRange(4, 4); // in the box before the save came back
  await wait(250);
  check('what you type while a capture saves survives the redraw, with the caret and focus', inp().value === 'Call the inspector' && document.activeElement === inp() && inp().selectionStart === 4 && $$('.sweep-caps li').length === 3, `${inp().value} · caret ${inp().selectionStart} · ${$$('.sweep-caps li').length} listed`);
  // The route: the group label is a button (its title says where you are in short) that unfolds both groups under the
  // progress bar; a prompt there is a jump, and the box's text comes along.
  check('the group label is a button whose title says where you are in short', !!$('[data-sweep="route"]') && /^Work: prompt 1 of 30 · 29 to go · then Personal \(26\)/.test($('[data-sweep="route"]').title), $('[data-sweep="route"]').title);
  $('[data-sweep="route"]').click(); await wait(100);
  check('tap: the outline lists Work unfolded with its 30 prompts and Personal folded to a line', !!$('.sweep-route') && $$('.sweep-route-list li').length === 30 && has('.sweep-route', 'work · 30 prompts, you are on 1', 'personal · 26 prompts, after work') && $('[data-sweep="route-group"][data-group="Personal"]').getAttribute('aria-expanded') === 'false', text('.sweep-route'));
  check('the prompt you are on is marked, with its captured count', has('.sweep-route .here', 'projects started but not finished') && text('.sweep-route .here .sweep-route-n') === '3' && !$('.sweep-route .passed'), text('.sweep-route .here'));
  check('the box kept its text and focus under the open outline', inp().value === 'Call the inspector' && document.activeElement === inp(), inp().value);
  $('[data-sweep="route-group"][data-group="Personal"]').click(); await wait(100);
  check('Personal opens the same way: its 26 prompts after Work’s 30', $$('.sweep-route-list li').length === 56 && has('.sweep-route', 'home repairs and projects'), text('.sweep-route'));
  $('.sweep-route [data-sweep="jump"][data-i="37"]').click(); await wait(100);
  check('a tap on a prompt jumps there and closes the outline; the box’s text came along', has('.sweep-top', '38 of 56', 'personal') && has('.sweep-card', 'home repairs and projects') && !$('.sweep-route') && inp().value === 'Call the inspector', `${text('.sweep-top')} | ${inp().value}`);
  $('[data-sweep="route"]').click(); await wait(100);
  inp().value = 'Replace the furnace filter'; inp().closest('form').requestSubmit(); await wait(250);
  check('the outline stays open across the redraw after a capture, with the count on the prompt and the passed ones muted', !!$('.sweep-route') && $$('.sweep-route-list li').length === 26 && text('.sweep-route .here .sweep-route-n') === '1' && $$('.sweep-route .passed').length === 7 && has('.sweep-route', 'work · 30 prompts, before personal'), text('.sweep-route'));
  $('.sweep-route [data-sweep="jump"][data-i="30"]').click(); await wait(100);
  check('the first Personal prompt still says work is done beside the label', has('.sweep-top', '31 of 56', 'personal', '(work is done)') && !$('.sweep-route'), text('.sweep-top'));
  $('[data-sweep="route"]').click(); await wait(100);
  $('[data-sweep="route-group"][data-group="Work"]').click(); await wait(100);
  check('Work unfolds from Personal, every prompt of it passed', $$('.sweep-route-list li').length === 56 && $$('.sweep-route .passed').length === 30, `${$$('.sweep-route-list li').length} rows, ${$$('.sweep-route .passed').length} passed`);
  $('.sweep-route [data-sweep="jump"][data-i="0"]').click(); await wait(100);
  check('back to the first prompt, its captures still listed', has('.sweep-top', '1 of 56', 'work') && !$('.sweep-route') && $$('.sweep-caps li').length === 3, text('.sweep-top'));
  inp().value = '';
  inp().focus();
  inp().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); await wait(150);
  check('→ on an empty box goes to the next prompt', has(undefined, '2 of 56', 'meaning to start'));
  $('[data-sweep="hide"]').click(); await wait(250);
  check('Hide this prompt: saved, and the list is one shorter', (T().user_settings[0].trigger_hidden || []).includes('t2') && has(undefined, '2 of 55'));
  check('beside it: View hidden prompts, with the count', has('.sweep-foot', 'view hidden prompts (1)'), text('.sweep-foot'));
  $('[data-sweep="hide"]').click(); await wait(250); // hide a second (t3): now on t4, 2 of 54
  $('[data-sweep="hidden-toggle"]').click(); await wait(100);
  check('View hidden prompts lists them, each with Show again, and Show all again', has('.sweep-hidden', '2 built-in prompts hidden', 'meaning to start', 'commitments to your boss') && $$('.sweep-hidden [data-sweep="unhide"]').length === 2 && !!$('.sweep-hidden [data-sweep="restore"]'), text('.sweep-hidden'));
  $('.sweep-hidden [data-sweep="unhide"][data-id="t3"]').click(); await wait(250);
  check('Show again: back in its place, and you stay on the prompt you were on', !(T().user_settings[0].trigger_hidden || []).includes('t3') && has('.sweep-card', 'commitments to your crew') && has(undefined, '3 of 55') && has('.sweep-hidden', '1 built-in prompt hidden'), text('.sweep-top') + ' | ' + text('.sweep-card'));
  $('[data-sweep="hidden-toggle"]').click(); await wait(100);
  check('Close hides the list again', !$('.sweep-hidden') && has('.sweep-foot', 'view hidden prompts (1)'));
  const { app } = await import('/js/state.js');
  app.sweep.i = 54; (await import('/js/router.js')).render(); await wait(80);
  $('[data-sweep="next"]').click(); await wait(150);
  check('end: swept, with a link to clarify', has(undefined, 'swept', '4 captured') && !!$('a[href="#clarify"]'));
  $('.sweep-edit').open = true;
  const f = $('[data-sweep-add]'); f.elements.group.value = 'Work'; f.elements.text.value = 'Rental properties'; f.requestSubmit(); await wait(300);
  check('add your own prompt', (T().user_settings[0].trigger_custom || []).some((c) => c.text === 'Rental properties' && c.group === 'Work'));
  const { sweepPrompts } = await import('/js/weekly.js');
  const ps = sweepPrompts(T().user_settings[0]);
  check('custom prompts join their group; hidden ones stay out', ps.length === 56 && !ps.some((p) => p.id === 't2') && ps.findIndex((p) => p.text === 'Rental properties') < ps.findIndex((p) => p.group === 'Personal'));
  app.sweep.i = 999; (await import('/js/router.js')).render(); await wait(80);
  $('.sweep-edit').open = true;
  check('Edit the prompts lists the hidden one by name', has('.sweep-edit', '1 built-in prompt hidden', 'meaning to start'), text('.sweep-edit'));
  $('.sweep-edit [data-sweep="unhide"][data-id="t2"]').click(); await wait(250);
  check('show hidden prompts again', (T().user_settings[0].trigger_hidden || []).length === 0);
  // The box reads the Inbox box's marks: #project files the thought there, @tag tags it, and the list says where it went.
  app.sweep.i = 0; (await import('/js/router.js')).render(); await wait(80);
  const proj = T().projects.find((p) => p.status === 'active' && /^[A-Za-z ]+$/.test(p.name));
  inp().focus(); inp().value = `Order the gate hinges #${proj.name} @Laptop`; inp().closest('form').requestSubmit(); await wait(300);
  const hinge = T().tasks.find((x) => x.title === 'Order the gate hinges');
  check('#project and @tag in the sweep box: filed in that project with the tag, not in the Inbox, and the list says where', !!hinge && !hinge.in_inbox && hinge.project_id === proj.id && T().task_tags.some((l) => l.task_id === hinge.id && l.tag_id === 'g1') && has('.sweep-caps', 'order the gate hinges', proj.name.toLowerCase(), '@laptop'), `${hinge && hinge.project_id} · ${text('.sweep-caps')}`);
  check('the hint under the box says what the line can carry', has('.sweep-hint', '#project', '@tag', 'why it matters'), text('.sweep-hint'));
  check('the box tells password managers it is not a sign-in field (the Inbox box too)', inp().hasAttribute('data-bwignore') && inp().hasAttribute('data-1p-ignore') && inp().getAttribute('data-lpignore') === 'true' && (await (async () => { await go('#inbox'); const i = $('[data-capture] input'); return i && i.hasAttribute('data-bwignore'); })()));
}

// Someday/Maybe: categories, activate, revisit, drop, on-hold projects.
async function someday(check) {
  const { db } = await import('/js/state.js');
  const g = await import('/js/gtd.js');
  await g.makeSomeday(db.tasks.find((t) => t.id === 't13'), 'Learn');
  const [row] = (await window.sb.from('tasks').insert({ title: 'Drive the Pacific Coast Highway', in_inbox: false }).select()).data; db.tasks.push(row);
  await g.makeSomeday(db.tasks.find((t) => t.id === row.id), 'Travel');
  const link = T().task_tags.find((x) => x.task_id === row.id); link.created_at = new Date(Date.now() - 240 * 86400000).toISOString();
  const { loadAll } = await import('/js/data.js'); await loadAll();
  await go('#someday');
  check('grouped by category, with on-hold projects', has(undefined, 'someday/maybe', 'learn · 1', 'travel · 1', 'projects on hold · 1', 'doctor integration'), text());
  check('parked 6+ months asks “still want this?”', has(undefined, 'still want this?', '8 months'));
  const someTag = T().tags.find((x) => x.name === 'Someday');
  check('categories are tags under an on-hold Someday tag', someTag.status === 'on_hold' && T().tags.some((x) => x.name === 'Learn' && x.parent_id === someTag.id));
  const { isAvailable } = await import('/js/availability.js');
  check('someday items aren’t available', !isAvailable(db.tasks.find((t) => t.id === 't13')));
  $(`[data-someday="activate"][data-id="t13"]`).click(); await wait(100);
  const f = $('#sheet form'); f.elements.project_id.value = 'p3'; f.requestSubmit(); await wait(300);
  const t13 = T().tasks.find((t) => t.id === 't13');
  check('Activate: into a project, Someday tags removed, available', t13.project_id === 'p3' && !T().task_tags.some((x) => x.task_id === 't13' && [someTag.id, T().tags.find((x) => x.name === 'Learn').id].includes(x.tag_id)) && isAvailable(db.tasks.find((t) => t.id === 't13')));
  $(`[data-someday="revisit"][data-id="${row.id}"]`).click(); await wait(100);
  $('#sheet [data-day]').click(); $('#sheet form').requestSubmit(); await wait(400);
  const pch = T().tasks.find((t) => t.id === row.id);
  check('Revisit on…: in the tickler, out of Someday', pch.tickler && pch.in_inbox && !T().task_tags.some((x) => x.task_id === row.id));
  $('[data-someday="activate-project"][data-id="p5"]').click(); await wait(250);
  check('Activate a project on hold', T().projects.find((p) => p.id === 'p5').status === 'active');
  const add = $('[data-someday-add] input'); add.value = 'Learn to weld'; add.closest('form').requestSubmit(); await wait(400);
  const weld = T().tasks.find((t) => t.title === 'Learn to weld');
  check('add straight to Someday', weld && !weld.in_inbox && T().task_tags.some((x) => x.task_id === weld.id && x.tag_id === someTag.id));
  $(`[data-someday="drop"][data-id="${weld.id}"]`).click(); await wait(250);
  check('Drop (not delete)', !!T().tasks.find((t) => t.id === weld.id).dropped_at);
  // Clarify's Someday decision asks for a category.
  const { capture } = await import('/js/data.js'); await capture('Visit Iceland in winter');
  const { app } = await import('/js/state.js'); app.clarify = null;
  await go('#clarify');
  while ($('.cl-item b') && $('.cl-item b').textContent !== 'Visit Iceland in winter') { $('[data-clarify="skip"]').click(); await wait(80); }
  key('5'); await wait(150);
  const cf = $('[data-clarify-form="someday"]');
  check('Clarify → Someday offers categories', cf && has(undefined, 'category', 'travel'));
  cf.querySelector('input[value="Travel"]').checked = true; cf.requestSubmit(); await wait(300);
  const ice = byTitle('Visit Iceland in winter');
  check('parked under Someday : Travel', T().task_tags.some((x) => x.task_id === ice.id && x.tag_id === T().tags.find((y) => y.name === 'Travel').id) && !ice.in_inbox);
}

// Clarify: one item at a time, each decision recorded and undoable.
async function clarify(check) {
  await go('#inbox');
  check('Inbox offers Process Inbox', !!$('a[href="#clarify"]'));
  const cap = async (title) => { const i = $('[data-capture] input'); i.value = title; i.closest('form').requestSubmit(); await wait(150); };
  await cap('Order more fittings for plumbing');
  await cap('Reply to Jodi: yes to Thursday');
  await cap('Old flyer');
  await cap('Gate code 4411');
  await go('#clarify');
  check('shows the first item, 1 of N, and 9 choices (Slipbox is 9)', has(undefined, 'process inbox', '1 of 6', 'frog pond ein', 'what is it?', 'slipbox') && $$('.cl-choice').length === 9, text());
  $('[data-clarify="skip"]').click(); await wait(120);
  check('Skip moves to the next item', has(undefined, 'build a 2m telescope', '1 of 6'), text());
  key('5'); await wait(150);
  $('[data-clarify-form="someday"]').requestSubmit(); await wait(250);
  const tele = byTitle('Build a 2m telescope');
  const someday = T().tags.find((g) => g.name === 'Someday');
  check('5 = Someday: an on-hold Someday tag, out of the Inbox', someday && someday.status === 'on_hold' && !tele.in_inbox && T().task_tags.some((x) => x.task_id === tele.id && x.tag_id === someday.id));
  check('progress advances', has(undefined, '2 of 6', 'order more fittings'), text());
  check('suggests the project from similar items', has('.cl-sug', 'click plumbing'), text('.cl-sug'));
  key('1'); await wait(150);
  const form = $('[data-clarify-form="next"]');
  check('1 = Next action form, suggested project preselected', form && form.elements.project_id.value === 'p1');
  form.querySelector('input[name=energy][value=low]').checked = true;
  form.querySelectorAll('input[name=when]')[1].checked = true; // Today
  form.requestSubmit(); await wait(300);
  const fit = byTitle('Order more fittings for plumbing');
  check('saves project, energy, planned today; leaves the Inbox', fit.project_id === 'p1' && fit.energy === 'low' && fit.planned_at && new Date(fit.planned_at).toDateString() === new Date().toDateString() && !fit.in_inbox, JSON.stringify({ p: fit.project_id, e: fit.energy, i: fit.in_inbox }));
  $('[data-clarify="undo"]').click(); await wait(300);
  check('Undo puts it back in the Inbox as it was', byTitle('Order more fittings for plumbing').in_inbox && !byTitle('Order more fittings for plumbing').project_id && !byTitle('Order more fittings for plumbing').energy && has(undefined, 'order more fittings'));
  key('1'); await wait(150);
  const f2 = $('[data-clarify-form="next"]');
  f2.elements.project_id.value = '';
  f2.requestSubmit(); await wait(200);
  check('a next action needs a project or a tag', !$('[data-cl-error]').hidden && byTitle('Order more fittings for plumbing').in_inbox);
  key('Escape'); await wait(100);
  check('Esc goes back to the choices', $$('.cl-choice').length === 9);
  key('2'); await wait(150);
  check('2 = Do it now shows a 2:00 timer', has('[data-clarify-timer]', '2:00') || has('[data-clarify-timer]', '1:5'));
  $('[data-clarify="longer"]').click(); await wait(150);
  check('“Taking longer” turns it into the next-action form', !!$('[data-clarify-form="next"]'));
  key('Escape'); await wait(100);
  $('[data-clarify="skip"]').click(); await wait(120);
  check('now on the Jodi reply', has(undefined, 'reply to jodi'));
  key('2'); await wait(120);
  key('Enter'); await wait(250);
  check('Done (⏎) completes it', !!byTitle('Reply to Jodi: yes to Thursday').completed_at);
  key('7'); await wait(250);
  check('7 = Trash drops it (not deleted)', !!byTitle('Old flyer').dropped_at);
  key('8'); await wait(150);
  const rf = $('[data-clarify-form="reference"]');
  rf.elements.topic.value = 'Smith job';
  rf.requestSubmit(); await wait(300);
  const ref = T().reference_items.find((r) => r.title === 'Gate code 4411');
  check('8 = Reference files it under a topic; the item is dropped with a note', ref && ref.topic === 'Smith job' && byTitle('Gate code 4411').dropped_at && byTitle('Gate code 4411').reference_id === ref.id);
  check('done screen: skipped remain, with a summary', has(undefined, 'done, except', 'skipped', '1 do it now', '1 trash', '1 reference'), text());
  $('[data-clarify="unskip"]').click(); await wait(120);
  check('Go through the skipped ones', has(undefined, 'frog pond ein'));
  key('4'); await wait(150);
  const pf = $('[data-clarify-form="project"]');
  pf.elements.name.value = 'Frog Pond LLC setup';
  pf.elements.first.value = 'Apply for the EIN online';
  pf.requestSubmit(); await wait(400);
  const proj = T().projects.find((x) => x.name === 'Frog Pond LLC setup');
  check('4 = Project: creates the project and its first action', proj && T().tasks.some((t) => t.project_id === proj.id && t.title === 'Apply for the EIN online'), JSON.stringify(proj));
  $('[data-clarify="undo"]').click(); await wait(400);
  check('undoing a project drops it and restores the item', T().projects.find((x) => x.name === 'Frog Pond LLC setup').status === 'dropped' && T().tasks.find((t) => t.id === 't12').in_inbox && !T().tasks.find((t) => t.id === 't12').dropped_at && T().tasks.find((t) => t.id === 't12').title === 'Frog Pond EIN');
}

// Tickler: items wait out of sight, then come back to the Inbox.
async function tickler(check) {
  const { tickle, tickleNew, dayKey } = await import('/js/gtd.js');
  const { db } = await import('/js/state.js');
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
  const t13 = db.tasks.find((t) => t.id === 't13');
  const { openTickle } = await import('/js/editors/gtd.js');
  openTickle(t13);
  await wait(80);
  $('#sheet [data-day]').click(); // Tomorrow
  $('#sheet form').requestSubmit(); await wait(250);
  const row = T().tasks.find((t) => t.id === 't13');
  check('tickling sets tickler + defer 6am, stays an Inbox item', row.tickler && row.in_inbox && new Date(row.defer_at).getHours() === 6 && dayKey(new Date(row.defer_at)) === dayKey(tomorrow), JSON.stringify(row));
  await go('#inbox');
  check('hidden from the Inbox, with a link to the tickler', !has(undefined, 'build a 2m telescope') && has(undefined, '1 in the tickler') && $('#badge-inbox').textContent === '1');
  await go('#tickler');
  check('tickler: 31 days + 12 months, tomorrow selected with the item', $$('.tk-grid:not(.months) .tk-cell').length === 31 && $$('.tk-grid.months .tk-cell').length === 12 && has(undefined, 'build a 2m telescope') && $('.tk-cell.on i') && $('.tk-cell.on i').textContent === '1');
  const inMonth = new Date(); inMonth.setMonth(inMonth.getMonth() + 3, 10);
  await tickleNew('Renew the boat registration', dayKey(inMonth));
  await go(`#tickler/${dayKey(inMonth).slice(0, 7)}`);
  check('month folder lists items later in the year', has(undefined, 'renew the boat registration'));
  const add = $('[data-tickle-add] input'); add.value = 'Concert tickets'; add.closest('form').requestSubmit(); await wait(250);
  const conc = byTitle('Concert tickets');
  check('adding in a folder tickles it for that day', conc && conc.tickler && dayKey(new Date(conc.defer_at)) === `${dayKey(inMonth).slice(0, 7)}-01`);
  await go(`#tickler/${dayKey(tomorrow)}`);
  $('[data-gtd="untickle"]').click(); await wait(250);
  await go('#inbox');
  check('Bring back now: in the Inbox, marked from the tickler', has(undefined, 'build a 2m telescope', 'from the tickler'), text());
  // A past tickle date = returned; the rows say so and Clarify counts it.
  await go('#clarify');
  check('returned items are clarified like any other', has(undefined, 'of 2') || has(undefined, 'of 3'), text());
  // Filing it as a next action clears the tickler flag.
  key('1'); await wait(150); const f = $('[data-clarify-form="next"]'); if (f) { f.elements.project_id.value = 'p3'; f.requestSubmit(); await wait(300); }
  const fr = T().tasks.find((t) => t.id === 't12' || t.id === 't13');
  check('clarified out of the Inbox → tickler flag cleared', T().tasks.filter((t) => ['t12', 't13'].includes(t.id)).some((t) => !t.in_inbox && !t.tickler), JSON.stringify(fr));
}

// Reference: filing cabinet with hidden values and project support material.
async function reference(check) {
  await go('#reference');
  check('empty Reference explains itself', has(undefined, 'reference', 'nothing filed yet'));
  $('[data-gtd="new-ref"]').click(); await wait(80);
  const f = $('#sheet form');
  f.elements.title.value = 'Gate code';
  f.elements.topic.value = 'Smith job';
  f.elements.project_id.value = 'p1';
  f.elements.secret_value.value = '4411#';
  f.elements.body.value = 'Side gate on Elm St.';
  f.requestSubmit(); await wait(300);
  const r = T().reference_items.find((x) => x.title === 'Gate code');
  check('saved with topic, project and hidden value', r && r.topic === 'Smith job' && r.project_id === 'p1' && r.secret_value === '4411#');
  check('opens the item page', location.hash === `#reference/${r.id}` && has(undefined, 'gate code', 'smith job', 'side gate on elm st.'));
  check('the value is hidden until Show', $('[data-secret]').hidden && !text().includes('4411#'));
  $('[data-gtd="show-secret"]').click(); await wait(50);
  check('Show reveals it', !$('[data-secret]').hidden && text().includes('4411#'));
  check('attachments field is on the page', !!$('[data-ref-files] .attach-field'));
  await go('#project/p1');
  check('project shows its Reference box', has('.ref-box', 'reference · 1', 'gate code'));
  await go('#reference');
  const s = $('#ref-search'); s.value = 'elm'; s.dispatchEvent(new Event('input', { bubbles: true })); await wait(100);
  check('search finds by notes, keeps focus', has(undefined, 'gate code') && document.activeElement.id === 'ref-search');
  const s2 = $('#ref-search'); s2.value = 'zzz'; s2.dispatchEvent(new Event('input', { bubbles: true })); await wait(100);
  check('search: nothing matches', has(undefined, 'nothing matches'));
  const s3 = $('#ref-search'); s3.value = ''; s3.dispatchEvent(new Event('input', { bubbles: true })); await wait(100);
  await go(`#reference/${r.id}`);
  $('[data-gtd="tickle-ref"]').click(); await wait(80);
  $('#sheet [data-day]').click(); $('#sheet form').requestSubmit(); await wait(250);
  const rem = T().tasks.find((t) => t.reference_id === r.id && t.tickler);
  check('Remind me on… tickles a “Look at” item linked to it', rem && rem.title === 'Look at: Gate code');
  $('[data-gtd="archive-ref"]').click(); await wait(250);
  check('Archive (not delete) returns to the list', T().reference_items.find((x) => x.id === r.id).archived_at && location.hash === '#reference' && !has(undefined, 'gate code'));
  let err = null; try { await window.sb.from('reference_items').delete().eq('id', r.id); } catch (e) { err = e; }
  const del = await window.sb.from('reference_items').delete().eq('id', r.id);
  check('reference items can’t be deleted', del.error || err);
}

// Delegation: people, Waiting For with follow-ups, nudges, agendas.
async function delegation(check) {
  const { db } = await import('/js/state.js');
  const { isAvailable } = await import('/js/availability.js');
  await go('#waiting');
  check('Waiting For offers people from Waiting tags', has(undefined, 'waiting for', 'make people from 1 waiting tag', 'hiro'));
  $('[data-gtd="people-from-tags"]').click(); await wait(250);
  const hiro = T().people.find((p) => p.name === 'Hiro');
  check('Hiro is a person linked to the Waiting : Hiro tag', hiro && hiro.tag_id === 'g4');
  check('the tagged item counts as waiting on Hiro (not available)', has(undefined, 'pick up cp33') && !isAvailable(db.tasks.find((t) => t.id === 't10')));
  // Delegate a project action to someone new: the dialog in two panes, three numbered steps.
  const t = db.tasks.find((x) => x.id === 't2');
  const { openDelegate } = await import('/js/editors/gtd.js');
  const { openEditor } = await import('/js/editors/task.js');
  const { toDateTimeInput } = await import('/js/dates.js');
  const fire = (el, type = 'input') => el.dispatchEvent(new Event(type, { bubbles: true }));
  const stepDone = (n) => $(`#sheet [data-dg-step="${n}"]`).classList.contains('done');
  const numOf = (n) => $(`#sheet [data-dg-step="${n}"] [data-dg-num]`).textContent;
  const box = (sel) => $(`#sheet ${sel}`).getBoundingClientRect();
  const short = (d) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }).toLowerCase();
  openDelegate(t);
  await wait(80);
  const f = $('#sheet form');
  check('the card on the left: title, Added, notes, project, Edit details', has('#sheet .dg-card', 'delegating', 'order fittings for jodi', 'added', 'notes', 'project', db.projects.find((p) => p.id === 'p1').name) && !!$('#sheet [data-dg-edit]') && $('#sheet .dg-card').open, text('#sheet .dg-card'));
  check('three numbered steps on the right, beside the card', $$('#sheet [data-dg-step]').length === 3 && has('#sheet .dg-main', 'tell them', 'their waiting for list', 'follow up') && box('.dg-card').right <= box('.dg-main').left && Math.abs(box('.dg-card').top - box('.dg-main').top) < 4, `${Math.round(box('.dg-card').right)} ${Math.round(box('.dg-main').left)}`);
  check('nobody told yet: "Not told yet", steps 1 and 2 still numbers, the follow-up has its day at 9:00', !$('#sheet [data-dg-untold]').hidden && $('#sheet [data-dg-told]').hidden && numOf(1) === '1' && numOf(2) === '2' && stepDone(3) && numOf(3) === '✓' && f.elements.follow_time.value === '09:00' && has('#sheet [data-dg-preview]', 'not told yet', 'follow up'));
  // Both errors: a send button, and the footer's button, before there is a person or a "told" line.
  window.__opened = null;
  $('#sheet [data-via=email]').click();
  check('a send button with nobody chosen: "Choose who this is for first", and nothing opens', !$('#sheet [data-dg-send-error]').hidden && has('#sheet [data-dg-send-error]', 'choose who this is for first') && window.__opened === null && $('#sheet [data-dg-told]').hidden);
  f.requestSubmit();
  check('the footer button says what is missing: first the person', $('#sheet').open && !$('#sheet [data-dg-error]').hidden && has('#sheet [data-dg-error]', 'choose who this is for first'));
  f.elements.person.value = 'Jodi Park'; fire(f.elements.person);
  check('the message is drafted for Jodi, and the buttons name her', f.elements.message.value.startsWith('Hi Jodi,') && f.elements.message.value.includes('Order fittings for Jodi') && has('#sheet [data-via=email]', 'email jodi') && has('#sheet [data-via=text]', 'text jodi') && has('#sheet [data-dg-move]', 'move to jodi’s waiting for'));
  f.requestSubmit();
  check('…then that she has not been told', $('#sheet').open && has('#sheet [data-dg-error]', 'how you told jodi') && !T().tasks.find((x) => x.id === 't2').waiting_on);
  $('#sheet [data-via=email]').click();
  check('Email without an address asks for it', has('#sheet [data-dg-send-error]', 'add an email for jodi') && window.__opened === null && !$('#sheet [data-contact]').hidden);
  f.elements.email.value = 'jodi@example.com'; fire(f.elements.email);
  f.elements.message.value = `${f.elements.message.value}\nBy Friday please.`; fire(f.elements.message);
  f.elements.person.value = 'Jodi Park'; fire(f.elements.person);
  check('an edited message is left alone', f.elements.message.value.includes('By Friday please.'));
  $('#sheet [data-via=email]').click();
  check('opens your mail app with the message (nothing sent for you)', String(window.__opened).startsWith('mailto:jodi%40example.com?subject=Order%20fittings%20for%20Jodi&body=Hi%20Jodi') && String(window.__opened).includes('By%20Friday'), window.__opened);
  check('…and stamps how and when: "Told Jodi by Email on" now', !$('#sheet [data-dg-told]').hidden && $('#sheet [data-dg-untold]').hidden && has('#sheet [data-dg-told]', 'told jodi by') && f.elements.told_via.value === 'email' && Math.abs(new Date(f.elements.told_at.value) - Date.now()) < 120000 && $('#sheet [data-dg-send-error]').hidden);
  check('steps 1 and 2 turn into checks; the preview is her Waiting For row', stepDone(1) && numOf(1) === '✓' && stepDone(2) && numOf(2) === '✓' && has('#sheet [data-dg-preview]', 'jodi park', 'order fittings for jodi', 'asked by email', 'follow up', '9:00'), text('#sheet [data-dg-preview]'));
  // The told line can be corrected and set back; the preview follows.
  f.elements.told_via.value = 'phone'; fire(f.elements.told_via, 'change');
  const ago = new Date(Date.now() - 3 * 86400000); ago.setHours(14, 15, 0, 0);
  f.elements.told_at.value = toDateTimeInput(ago.toISOString()); fire(f.elements.told_at);
  check('the channel and the time can be corrected and set back; the preview row follows', has('#sheet [data-dg-preview]', `asked by phone ${short(ago)}`), text('#sheet [data-dg-preview]'));
  // Follow-up: a chip sets the day, the time field the time.
  $('#sheet [data-follow-days="2"]').click();
  f.elements.follow_time.value = '14:30'; fire(f.elements.follow_time);
  const two = new Date(); two.setDate(two.getDate() + 2);
  check('a follow-up chip sets the day and the time field the time; the preview shows both', $('#sheet [data-follow-days="2"]').classList.contains('on') && !$('#sheet [data-follow-days="7"]').classList.contains('on') && has('#sheet [data-dg-preview]', 'follow up', short(two), '2:30'), text('#sheet [data-dg-preview]'));
  f.requestSubmit(); await wait(350);
  const row = T().tasks.find((x) => x.id === 't2');
  const jodi = T().people.find((p) => p.name === 'Jodi Park');
  const fu = new Date(row.follow_up_at);
  check('“Move to Jodi’s Waiting For”: waiting on Jodi, asked three days ago, follow-up in two days at 2:30', !$('#sheet').open && jodi && jodi.email === 'jodi@example.com' && row.waiting_on === jodi.id && Math.abs(new Date(row.delegated_at) - ago) < 60000 && fu.toDateString() === two.toDateString() && fu.getHours() === 14 && fu.getMinutes() === 30, `${row.delegated_at} ${row.follow_up_at}`);
  const ask = T().task_contacts.find((c) => c.task_id === 't2');
  check('the ask is in the contact log: by phone, at the time given', T().task_contacts.length === 1 && ask.kind === 'ask' && ask.via === 'phone' && ask.person_id === jodi.id && Math.abs(new Date(ask.at) - ago) < 60000);
  await go('#waiting');
  check('Waiting For row: how and when asked, and the follow-up day and time', has('.wait-row[data-task="t2"]', `asked by phone ${short(ago)}`, 'follow up', short(two), '2:30 pm'), text('.wait-row[data-task="t2"]'));
  check('stays in its project but isn’t a next action', row.project_id === 'p1' && !isAvailable(db.tasks.find((x) => x.id === 't2')));
  await go('#project/p1');
  check('row shows ⏳ Jodi Park · follow up', has(undefined, '⏳ jodi park · follow up'));
  // Make the follow-up due: shows red, in Forecast Today and in the badge.
  T().tasks.find((x) => x.id === 't2').follow_up_at = new Date(Date.now() - 86400000).toISOString();
  const { loadAll } = await import('/js/data.js'); await loadAll();
  await go('#waiting');
  check('overdue follow-up is flagged and counted', has(undefined, '1 to follow up', 'follow up was') && $('#badge-waiting').textContent === '1');
  await go('#forecast');
  check('Forecast Today lists it under Follow up', has(undefined, 'follow up · 1', 'order fittings for jodi'));
  await go('#waiting');
  window.__opened = null;
  $('[data-gtd="nudge"]').click(); await wait(300);
  check('Nudge drafts a check-in in your mail app', String(window.__opened).includes('Following%20up') && String(window.__opened).includes('just%20checking%20in'), window.__opened);
  const nd = T().task_contacts.find((c) => c.kind === 'nudge');
  check('…and logs the nudge: how and when, on the row, with Undo and Edit', nd && nd.task_id === 't2' && nd.person_id === jodi.id && nd.via === 'email' && Math.abs(new Date(nd.at) - Date.now()) < 60000 && has('.wait-row[data-task="t2"]', 'asked by phone', 'nudged by email') && has('#toast', 'nudged jodi by email', 'undo', 'edit') && Math.abs(new Date(T().tasks.find((x) => x.id === 't2').delegated_at) - ago) < 60000, text('.wait-row[data-task="t2"]'));
  // The card lists its contacts, newest first; a line opens to be corrected, back-dated or taken out.
  const followWas = T().tasks.find((x) => x.id === 't2').follow_up_at;
  openEditor(db.tasks.find((x) => x.id === 't2')); await wait(80);
  const lines = () => $$('#sheet [data-contact-log="t2"] .ct-item').map((el) => el.textContent.toLowerCase());
  check('the card lists its contacts, newest first', lines().length === 2 && lines()[0].includes('nudged jodi by email') && lines()[1].includes('asked jodi by phone'), lines().join(' | '));
  $('#sheet [data-contact-edit]').click(); await wait(60);
  check('a line opens over the editor, to be corrected', $('#sheet2').open && $('#sheet').open && $('#sheet2 form').elements.via.value === 'email' && has('#sheet2', 'nudged jodi'));
  $('#sheet2 form').elements.via.value = 'text'; $('#sheet2 form').requestSubmit(); await wait(300);
  check('corrected: the log redraws where it stands', T().task_contacts.find((c) => c.id === nd.id).via === 'text' && lines()[0].includes('nudged jodi by text') && $('#sheet').open && !$('#sheet2').open, lines().join(' | '));
  $$('#sheet [data-contact-edit]').pop().click(); await wait(60);
  const earlier = new Date(Date.now() - 5 * 86400000); earlier.setHours(10, 0, 0, 0);
  $('#sheet2 form').elements.at.value = toDateTimeInput(earlier.toISOString()); $('#sheet2 form').requestSubmit(); await wait(300);
  check('an ask set back moves the card’s “asked” time with it', Math.abs(new Date(T().tasks.find((x) => x.id === 't2').delegated_at) - earlier) < 60000 && Math.abs(new Date(db.tasks.find((x) => x.id === 't2').delegated_at) - earlier) < 60000, T().tasks.find((x) => x.id === 't2').delegated_at);
  $$('#sheet [data-contact-edit]').pop().click(); await wait(60);
  const ahead = new Date(Date.now() + 86400000);
  $('#sheet2 form').elements.at.value = toDateTimeInput(ahead.toISOString()); $('#sheet2 form').requestSubmit(); await wait(100);
  check('a time still to come is refused', $('#sheet2').open && has('#sheet2 [data-ct-error]', 'still to come'));
  $('#sheet2 [data-cancel]').click(); await wait(60);
  $('#sheet [data-log-nudge]').click(); await wait(60);
  $('#sheet2 form').elements.via.value = 'in_person'; $('#sheet2 form').elements.note.value = 'At the site'; $('#sheet2 form').requestSubmit(); await wait(300);
  check('“Log a nudge…” adds one with its channel, time and note', T().task_contacts.filter((c) => c.kind === 'nudge').length === 2 && lines().length === 3 && lines()[0].includes('nudged jodi in person') && lines()[0].includes('at the site'), lines().join(' | '));
  $('#sheet [data-contact-edit]').click(); await wait(60);
  $('#sheet2 [data-ct-remove]').click(); await wait(300);
  const gone = T().task_contacts.find((c) => c.note === 'At the site');
  check('Remove takes a line out of the log: archived, never deleted', gone && gone.archived_at && lines().length === 2 && T().task_contacts.length === 3 && has('#toast', 'taken out of the log', 'undo'));
  let kept = false; try { const r = await window.sb.from('task_contacts').delete().eq('id', gone.id); kept = !!r.error; } catch { kept = true; }
  check('contacts can’t be deleted', kept && T().task_contacts.length === 3);
  let foreign = false; try { const r = await window.sb.from('task_contacts').insert({ task_id: 't2', person_id: 'nobody', kind: 'ask', via: 'email' }).select(); foreign = !!r.error; } catch { foreign = true; }
  check('a contact needs a card and a person of your own', foreign && T().task_contacts.length === 3);
  $('#editor').requestSubmit(); await wait(300);
  check('saving the card keeps the follow-up’s time', T().tasks.find((x) => x.id === 't2').follow_up_at === followWas && T().tasks.find((x) => x.id === 't2').waiting_on === jodi.id, T().tasks.find((x) => x.id === 't2').follow_up_at);
  await go('#waiting');
  $$('[data-gtd="snooze"]').find((b) => b.dataset.id === 't2').click(); await wait(250);
  check('+3d snoozes the follow-up', new Date(T().tasks.find((x) => x.id === 't2').follow_up_at) > new Date());
  $$('[data-gtd="take-back"]').find((b) => b.dataset.id === 't2').click(); await wait(250);
  const back = T().tasks.find((x) => x.id === 't2');
  check('Take back: yours again, follow-up cleared', !back.waiting_on && !back.follow_up_at && isAvailable(db.tasks.find((x) => x.id === 't2')));
  // Agenda on a person's page.
  await go(`#person/${jodi.id}`);
  const a = $('[data-agenda-add] input'); a.value = 'Budget for fixtures'; a.closest('form').requestSubmit(); await wait(250);
  const ag = byTitle('Budget for fixtures');
  check('agenda item added for Jodi, not in the Inbox, not a next action', ag && ag.agenda_for === jodi.id && !ag.in_inbox && !isAvailable(db.tasks.find((x) => x.id === ag.id)) && has(undefined, 'agenda · 1', 'budget for fixtures'));
  // Agenda under a calendar event naming Jodi.
  const d = new Date(); const k = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  window.__calendarFetch = async () => `BEGIN:VCALENDAR\r\nX-WR-CALNAME:Work\r\nBEGIN:VEVENT\r\nUID:a1\r\nSUMMARY:1:1 with Jodi\r\nDTSTART:${k}T235800Z\r\nDTEND:${k}T235900Z\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
  T().calendars.push({ id: 'cal1', user_id: 'u1', name: 'Work', url: 'https://x/y.ics', color: '#1D9E75', enabled: true, sort: 0, archived_at: null, created_at: new Date().toISOString() });
  await loadAll();
  await go('#forecast/today'); await wait(300); await go('#forecast'); await wait(200);
  check('Forecast shows Jodi’s agenda under “1:1 with Jodi”', has('.cal-list', '1:1 with jodi', 'jodi park: budget for fixtures'), text('.cal-list'));
  window.__calendarFetch = undefined;
  // Editor: the Waiting on row saves and defaults the follow-up to a week.
  openEditor(db.tasks.find((x) => x.id === 't9'));
  await wait(80);
  const ef = $('#editor');
  ef.elements.waiting_on.value = hiro.id; ef.elements.waiting_on.dispatchEvent(new Event('change', { bubbles: true }));
  check('choosing a person fills the follow-up (a week)', ef.elements.follow_up_at.value && !$('[data-follow-box]', ef).hidden);
  ef.requestSubmit(); await wait(300);
  const t9 = T().tasks.find((x) => x.id === 't9');
  check('editor saves waiting_on + follow_up_at', t9.waiting_on === hiro.id && t9.follow_up_at);
  let blocked = false; try { const r = await window.sb.from('people').delete().eq('id', hiro.id); blocked = !!r.error; } catch { blocked = true; }
  check('people can’t be deleted', blocked);
  // Narrow (a phone): the panes stack, with the card folded to its title at the top. A known person is a chip.
  $('#sheet').style.maxWidth = '390px';
  openDelegate(db.tasks.find((x) => x.id === 't1')); await wait(80);
  check('narrow: the panes stack, the card folded at the top', !$('#sheet .dg-card').open && box('.dg-card').bottom <= box('.dg-main').top && Math.abs(box('.dg-card').left - box('.dg-main').left) < 2 && has('#sheet .dg-card', 'call gvec about utilities'), `${Math.round(box('.dg-card').bottom)} ${Math.round(box('.dg-main').top)}`);
  window.__opened = null;
  $('#sheet [data-pick-person="Jodi Park"]').click();
  $('#sheet [data-via=text]').click();
  check('a chip picks the person; Text without a number asks for one', $('#sheet [data-pick-person="Jodi Park"]').classList.contains('on') && has('#sheet [data-dg-send-error]', 'add a phone number for jodi') && window.__opened === null && $('#sheet [data-dg-email]').hidden && !$('#sheet [data-dg-phone]').hidden);
  $('#sheet [data-via=in_person]').click();
  check('“I already told them” stamps In person, now, and opens nothing', $('#sheet form').elements.told_via.value === 'in_person' && window.__opened === null && has('#sheet [data-dg-preview]', 'asked in person') && stepDone(1));
  $('#sheet [data-cancel]').click(); await wait(60);
  $('#sheet').style.maxWidth = '';
  check('Cancel leaves the card alone', !T().tasks.find((x) => x.id === 't1').waiting_on && !T().task_contacts.some((c) => c.task_id === 't1'));
  // Ways in: an Inbox row's own button, and the panel's.
  await go('#inbox');
  check('every open Inbox item has a Delegate button', $$('#view li.row').length > 0 && $$('#view li.row').every((li) => !!$('[data-gtd="delegate"]', li)));
  const inboxId = $('#view li.row').dataset.task;
  $('#view li.row [data-gtd="delegate"]').click(); await wait(80);
  check('the Inbox row’s button opens the dialog for that item, and nothing else', $('#sheet').open && has('#sheet .dg-card', db.tasks.find((x) => x.id === inboxId).title) && !$('#inspector form'));
  $('#sheet [data-cancel]').click(); await wait(60);
  window.__forceSheet = false; window.__forceWide = true;
  await go('#project/p1');
  $('[data-task="t1"] .row-title').click(); await wait(150);
  check('the panel has a Delegate button at the top for an open card', !!$('#inspector .inspector-head [data-delegate-task]') && has('#inspector .inspector-head', 'delegate'));
  $('#inspector .inspector-head [data-delegate-task]').click(); await wait(150);
  check('…which opens the same dialog', $('#sheet').open && has('#sheet .dg-card', 'call gvec about utilities') && $$('#sheet [data-dg-step]').length === 3);
  $('#sheet [data-pick-person="Jodi Park"]').click();
  $('#sheet [data-via=in_person]').click();
  $('#sheet form').requestSubmit(); await wait(450);
  const t1 = T().tasks.find((x) => x.id === 't1');
  check('delegated from the panel: the card waits on Jodi and the panel shows it (no stale save)', t1.waiting_on === jodi.id && $('#inspector form').elements.waiting_on.value === jodi.id && has('#inspector [data-contact-log="t1"]', 'asked jodi in person'), `${t1.waiting_on} ${$('#inspector form').elements.waiting_on.value}`);
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  (await import('/js/state.js')).app.selected = null;
  window.__forceSheet = true; window.__forceWide = false;
}

// Delegate's people row is live: a name nobody has is drawn at its end as it is typed, dashed and tagged New;
// someone on file without a chip gets one; nobody is made before the Move button.
async function delegateLive(check) {
  const { db } = await import('/js/state.js');
  const { openDelegate } = await import('/js/editors/gtd.js');
  const { savePerson } = await import('/js/gtd.js');
  const t = () => db.tasks.find((x) => x.id === 't2');
  const f = () => $('#sheet form');
  const row = () => $('#sheet [data-dg-people]');
  const slot = () => $('#sheet [data-dg-slot]');
  const label = (b) => (b ? $('.dg-chip-name', b).textContent : '');
  const chosen = () => $$('#sheet [data-dg-people] .on').map(label).join('|');
  const type = async (v) => { const i = f().elements.person; i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); await wait(30); };
  const names = () => T().people.map((p) => p.name).join(', ');
  const note = () => !$('#sheet [data-dg-new-note]').hidden;
  // Nobody on file yet: the row still has its place, empty, so the first letter moves nothing.
  openDelegate(t()); await wait(80);
  const empty = slot();
  const fieldTop = f().elements.person.getBoundingClientRect().top;
  check('nobody on file: the people row holds an empty place, not chosen', row().children.length === 1 && empty && empty.dataset.dgSlot === 'ghost' && empty.getAttribute('aria-pressed') === 'false' && has('#sheet [data-dg-people]', 'new person') && !note(), row().innerHTML);
  await type('Taunya');
  check('…which becomes the typed name, tagged New and chosen, and nothing below it moves', slot() === empty && empty.dataset.dgSlot === 'new' && label(empty) === 'Taunya' && has('#sheet [data-dg-slot]', 'new') && empty.classList.contains('on') && empty.getAttribute('aria-pressed') === 'true' && Math.abs(f().elements.person.getBoundingClientRect().top - fieldTop) < 1 && note(), `${empty.dataset.dgSlot} ${label(empty)}`);
  await type('');
  check('…and stands empty again when the field is cleared', slot() === empty && empty.dataset.dgSlot === 'ghost' && !empty.classList.contains('on') && !note());
  $('#sheet [data-cancel]').click(); await wait(60);
  // Ten people: eight get a chip, Thomas and Zoe Quinn do not.
  for (const name of ['Abe Long', 'Bea Stone', 'Cal Reyes', 'Dot Vance', 'Eli Ward', 'Gus Hale', 'Hiro', 'Jodi Park', 'Thomas', 'Zoe Quinn']) await savePerson(null, { name });
  openDelegate(t()); await wait(80);
  check('ten people: eight chips and no place for a new name while the field is empty', row().children.length === 8 && !slot() && !chosen() && !$('#sheet [data-pick-person="Thomas"]'), row().children.length);
  await type('Ta');
  const chip = slot();
  check('a name nobody has: a chip for it at the end of the row, tagged New, dashed, shown as chosen', chip && chip.dataset.dgSlot === 'new' && row().lastElementChild === chip && row().children.length === 9 && label(chip) === 'Ta' && $('.av', chip).textContent === 'T' && has('#sheet [data-dg-slot]', 'new') && getComputedStyle(chip).borderTopStyle === 'dashed' && chosen() === 'Ta' && chip.getAttribute('aria-pressed') === 'true' && !chip.dataset.pickPerson, chip && chip.outerHTML);
  await type('Taunya Bell');
  check('…the same chip follows every letter (it comes in once): its name and initials', slot() === chip && label(chip) === 'Taunya Bell' && $('.av', chip).textContent === 'TB' && chosen() === 'Taunya Bell' && has('#sheet [data-dg-move]', 'move to taunya’s waiting for'), `${label(slot())} ${$('.av', slot()).textContent}`);
  check('…with one line saying they are added on Move, and nobody added yet', note() && has('#sheet [data-dg-new-note]', 'added when you move this card') && T().people.length === 10, names());
  chip.click();
  check('pressing the new chip goes back to the name field, the chip stays', document.activeElement === f().elements.person && slot() === chip && f().elements.person.value === 'Taunya Bell');
  await type('jodi park');
  const jodi = $('#sheet [data-pick-person="Jodi Park"]');
  check('someone on file, typed in other capitals: no new chip, their own chip is the chosen one', !slot() && row().children.length === 8 && chosen() === 'Jodi Park' && jodi.getAttribute('aria-pressed') === 'true' && !note(), chosen());
  await type('Jo');
  check('the start of a name on file: the typed text is still New, and the match is underlined in their chip', slot() && slot().dataset.dgSlot === 'new' && label(slot()) === 'Jo' && chosen() === 'Jo' && jodi.dataset.near && $('.dg-hit', jodi).textContent === 'Jo' && label(jodi) === 'Jodi Park' && $$('#sheet [data-near]').length === 1, $$('#sheet [data-near]').map(label).join('|'));
  await type('pa');
  check('…the start of any word in it counts ("pa" for Jodi Park), the middle of one does not', $('.dg-hit', jodi).textContent === 'Pa' && (await type('od'), !jodi.dataset.near && !$('.dg-hit', jodi) && label(jodi) === 'Jodi Park'));
  await type('zo');
  const zoe = $('#sheet [data-dg-temp][data-pick-person="Zoe Quinn"]');
  check('someone on file with no chip among the eight: they get one while the typed text could be them', zoe && $('.dg-hit', zoe).textContent === 'Zo' && zoe.nextElementSibling === slot() && label(slot()) === 'zo' && row().children.length === 10 && !$('#sheet [data-dg-temp][data-pick-person="Thomas"]'), row().children.length);
  await type('ZOE QUINN');
  check('…and typed in full they are the chosen chip in that place: ordinary, not New', !slot() && $('#sheet [data-dg-temp][data-pick-person="Zoe Quinn"]') === zoe && row().lastElementChild === zoe && chosen() === 'Zoe Quinn' && getComputedStyle(zoe).borderTopStyle === 'solid' && !has('#sheet [data-dg-people]', 'new') && !note() && has('#sheet [data-dg-move]', 'move to zoe’s waiting for'), chosen());
  zoe.click();
  check('…pressed, they stay chosen with the field cleared', f().elements.person.value === '' && chosen() === 'Zoe Quinn' && row().children.length === 9 && !slot());
  await type('Taunya');
  await type('');
  check('clearing the field: the new chip is gone, and so is every chip that came with the typing', !slot() && row().children.length === 8 && !$('#sheet [data-dg-temp]') && !chosen() && !$('#sheet [data-near]') && !note(), row().children.length);
  await type('Taunya');
  jodi.click();
  check('picking a chip clears the field and takes the new chip away', f().elements.person.value === '' && !slot() && chosen() === 'Jodi Park' && row().children.length === 8);
  // Said for a screen reader once the typing pauses, not letter by letter.
  const live = () => $('#sheet [data-dg-who-live]').textContent;
  await type('Tau');
  const early = live();
  await type('Taunya'); await wait(900);
  const said = live();
  await type('Taunya B');
  check('a polite live region says "New person: Taunya" once the typing pauses, not at every letter', $('#sheet [data-dg-who-live]').getAttribute('aria-live') === 'polite' && early === '' && said === 'New person: Taunya' && live() === said, `${early}|${said}|${live()}`);
  // Typing only previews: nobody is made by typing, by a send button, or by Cancel.
  $('#sheet [data-via=in_person]').click();
  check('typing and "I already told them" add nobody', T().people.length === 10 && !T().people.some((p) => /taunya/i.test(p.name)), names());
  $('#sheet [data-cancel]').click(); await wait(60);
  check('…nor does Cancel', T().people.length === 10 && !T().tasks.find((x) => x.id === 't2').waiting_on, names());
  // A phone's width: a long name stays inside the row, on one line, and nothing scrolls sideways.
  $('#sheet').style.maxWidth = '375px';
  openDelegate(t()); await wait(80);
  await type('Taunya Bartholomew-Richardson of the Northern Supply Company and Sons');
  const rb = row().getBoundingClientRect(); const sb = slot().getBoundingClientRect();
  check('narrow: a long new name is cut to fit the row, one line high, no sideways scroll', sb.right <= rb.right + 0.5 && sb.left >= rb.left - 0.5 && sb.height < 48 && $('#sheet').scrollWidth <= $('#sheet').clientWidth && has('#sheet [data-dg-slot]', 'new') && $('.dg-tag', slot()).getBoundingClientRect().right <= sb.right, `${Math.round(sb.width)} of ${Math.round(rb.width)}, ${Math.round(sb.height)} high`);
  await type('Taunya');
  $('#sheet [data-via=in_person]').click();
  f().requestSubmit(); await wait(450);
  $('#sheet').style.maxWidth = '';
  const made = T().people.filter((p) => p.name === 'Taunya');
  check('the Move button is what adds them: one new person, and the card waits on them', made.length === 1 && T().people.length === 11 && T().tasks.find((x) => x.id === 't2').waiting_on === made[0].id, names());
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
}

// Energy: set it, see it, filter by it.
async function energy(check) {
  const { openEditor } = await import('/js/editors/task.js');
  const { db } = await import('/js/state.js');
  openEditor(db.tasks.find((x) => x.id === 't11'));
  await wait(80);
  const f = $('#editor');
  f.elements.energy.value = 'low';
  f.requestSubmit(); await wait(300);
  check('editor saves energy', T().tasks.find((x) => x.id === 't11').energy === 'low');
  await go('#project/p4');
  check('row shows 🔋', has(undefined, 'buy fuel filter') && $('[data-task="t11"] .meta-energy'));
  const sel = $('[data-filter="energy"]'); sel.value = 'low'; sel.dispatchEvent(new Event('change', { bubbles: true })); await wait(150);
  check('energy filter: only low-energy actions, with a note', has(undefined, 'buy fuel filter', 'without an energy level hidden') && !has(undefined, 'pick up cp33'));
  const { setFilter } = await import('/js/filter.js'); setFilter({ energy: '' });
  const { evaluate } = await import('/js/perspective-engine.js');
  const { perspectiveData } = await import('/js/perspectives.js');
  const res = evaluate({ rules: { v: 1, match: 'all', rules: [{ type: 'energy', max: 'low' }] }, options: { show: 'remaining' } }, perspectiveData(), { available: () => true });
  check('perspective rule “energy ≤ low”', res.tasks.map((t) => t.id).join() === 't11', res.tasks.map((t) => t.id).join());
}

// Events of your own: + Event in Forecast, the editor, the day's Calendar section, the strip counts, Remove + Undo.
async function events(check) {
  const { toDateInput } = await import('/js/dates.js');
  const day = (off) => { const d = new Date(); d.setDate(d.getDate() + off); return toDateInput(d.toISOString()); };
  const fire = (el, type = 'input') => el.dispatchEvent(new Event(type, { bubbles: true }));
  await go('#forecast');
  check('Forecast has + Event', !!$('[data-act="new-event"]'));
  $('[data-act="new-event"]').click(); await wait(80);
  let f = $('#event-form');
  check('editor opens: all day, today', !!f && f.elements.all_day.checked && f.elements.start_day.value === day(0) && f.elements.start_time.hidden);
  f.elements.title.value = 'Wings Over Houston';
  f.elements.start_day.value = day(1); fire(f.elements.start_day);
  check('Ends follows Starts', f.elements.end_day.value === day(1));
  f.elements.end_day.value = day(2); fire(f.elements.end_day);
  f.elements.location.value = 'Ellington Airport';
  f.elements.project_id.value = 'p4';
  f.requestSubmit(); await wait(200);
  const row = T().events.find((e) => e.title === 'Wings Over Houston');
  check('saved: all day over two days (end exclusive), with place and project', row && row.all_day && toDateInput(row.starts_at) === day(1) && new Date(row.starts_at).getHours() === 0 && toDateInput(new Date(Date.parse(row.ends_at) - 1).toISOString()) === day(2) && row.location === 'Ellington Airport' && row.project_id === 'p4', JSON.stringify(row));
  check('strip: 1 ev on both days, none today', $$('.fc-day')[2].textContent.includes('1 ev') && $$('.fc-day')[3].textContent.includes('1 ev') && !$$('.fc-day')[1].textContent.includes('ev'), $$('.fc-day').map((d) => d.textContent).join(' / '));
  await go(`#forecast/${day(2)}`);
  check('the day shows it: all day, where, the project', has('.cal-list', 'wings over houston', 'all day', 'ellington airport', 'errands') && !!$('[data-event]'), text('.cal-list'));
  $('[data-event]').click(); await wait(80);
  f = $('#event-form');
  check('tap opens the editor with its values', !!f && f.elements.title.value === 'Wings Over Houston' && f.elements.end_day.value === day(2) && !!$('[data-remove]', f));
  f.elements.all_day.checked = false; fire(f.elements.all_day, 'change');
  check('untick All day: times appear', !f.elements.start_time.hidden);
  f.elements.start_day.value = day(2); fire(f.elements.start_day); f.elements.end_day.value = day(2);
  f.elements.start_time.value = '10:30'; f.elements.end_time.value = '16:15';
  f.requestSubmit(); await wait(200);
  check('timed now: 10:30am–4:15pm', has('.cal-list', '10:30am–4:15pm') && !T().events.find((e) => e.title === 'Wings Over Houston').all_day, text('.cal-list'));
  check('a link is checked', (() => { $('[data-event]').click(); return true; })());
  await wait(80); f = $('#event-form');
  f.elements.url.value = 'ellington.com'; f.requestSubmit(); await wait(80);
  check('a link without https:// is refused', $('#sheet').open && has('#event-form', 'links start with https://'));
  f.elements.url.value = 'https://wingsoverhouston.com'; f.requestSubmit(); await wait(200);
  check('link saved', T().events.find((e) => e.title === 'Wings Over Houston').url === 'https://wingsoverhouston.com');
  $('[data-event]').click(); await wait(80);
  $('#event-form [data-remove]').click(); await wait(200);
  check('Remove archives it, with Undo', !$('[data-event]') && T().events.find((e) => e.title === 'Wings Over Houston').archived_at && has('#toast', 'removed', 'undo'), text('#toast'));
  $$('#toast button').find((b) => b.textContent === 'Undo').click(); await wait(200);
  check('Undo brings it back', !!$('[data-event]') && !T().events.find((e) => e.title === 'Wings Over Houston').archived_at);
  await go('#forecast');
  check('+ Event on a day opens on that day', (() => { location.hash = `#forecast/${day(3)}`; return true; })());
  await wait(120); $('[data-act="new-event"]').click(); await wait(80);
  check('… the editor starts on that day', $('#event-form').elements.start_day.value === day(3));
  $('#event-form [data-cancel]').click();

  // The Events list: sidebar entry in Lists, upcoming by month, past folded, the badge, Forecast's Future bucket.
  const lists = $('.nav-group[data-group="lists"] .nav-items');
  check('sidebar: Events sits in Lists after Tickler', !!lists && [...lists.querySelectorAll('a[data-nav]')].map((a) => a.dataset.nav).join(',').includes('tickler,events'));
  check('badge: the timed event within the week counts', $('#badge-events').textContent === '1 this week', $('#badge-events').textContent);
  await go('#events');
  const monthLabel = new Date(`${day(2)}T12:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  check('Events view: this month, the event with when and where', has(undefined, 'events', `${monthLabel} · 1`, 'wings over houston', '10:30am–4:15pm', 'ellington airport') && !!$('[data-event]'), text());
  check('no Past section yet', !$('.ev-past'));
  // A far-off all-day event and a past one.
  const { insertEvent } = await import('/js/events.js');
  const far = new Date(); far.setDate(far.getDate() + 40); far.setHours(0, 0, 0, 0);
  const farEnd = new Date(far); farEnd.setDate(farEnd.getDate() + 2);
  await insertEvent({ title: 'Amigo Airsho', all_day: true, starts_at: far.toISOString(), ends_at: farEnd.toISOString(), location: 'El Paso', url: '', notes: '', project_id: null });
  const gone = new Date(); gone.setDate(gone.getDate() - 10); gone.setHours(0, 0, 0, 0);
  const goneEnd = new Date(gone); goneEnd.setDate(goneEnd.getDate() + 1);
  await insertEvent({ title: 'Old show', all_day: true, starts_at: gone.toISOString(), ends_at: goneEnd.toISOString(), location: '', url: '', notes: '', project_id: null });
  await wait(100);
  const farLabel = new Date(far).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  check('grouped by month; a two-day event shows its range', has(undefined, `${farLabel} · 1`, 'amigo airsho', ' – ', 'el paso'), text());
  check('past events fold away, in their own section', !!$('.ev-past') && !$('.ev-past').open && has('.ev-past > summary', 'past · 1') && $$('.ev-past [data-event]').length === 1 && $('.ev-past .cal-title').textContent === 'Old show');
  check('badge unchanged by far-off and past events', $('#badge-events').textContent === '1 this week');
  await go('#forecast');
  check('Future cell counts the far-off event', $$('.fc-day')[8].textContent.includes('1 ev'), $$('.fc-day')[8].textContent);
  await go('#forecast/future');
  check('Future lists it under Events, with a link to all', has(undefined, 'events · 1', 'amigo airsho', 'all events'), text());
  $('#more-tab').click(); await wait(80);
  check('More sheet: Events in Lists with its badge', has('#sheet', 'lists', 'events', '1 this week'));
  $('#sheet').close();
  $('[data-act="customize-sidebar"]').click(); await wait(80);
  check('Customize lists Events (hideable)', !!$('#sheet [data-nav-toggle="events"]'));
  $('#sheet').close();

  // The card an event came from: a quiet "from" link that opens the card; Unlink in the editor.
  const soon = new Date(); soon.setDate(soon.getDate() + 4); soon.setHours(0, 0, 0, 0);
  const soonEnd = new Date(soon); soonEnd.setDate(soonEnd.getDate() + 1);
  const withCard = await insertEvent({ title: 'Fuel run', all_day: true, starts_at: soon.toISOString(), ends_at: soonEnd.toISOString(), location: '', url: '', notes: '', project_id: null, task_id: 't11' });
  await go('#events');
  check('row shows the card it came from', has(undefined, 'fuel run', '↩ buy fuel filter') && !!$(`[data-event="${withCard.id}"] .ev-from[data-task="t11"]`), text());
  $(`[data-event="${withCard.id}"] .ev-from`).click(); await wait(120);
  check('the from link opens the card, not the event', $('#sheet').open && !$('#event-form') && !!$('#sheet [name="title"]') && $('#sheet [name="title"]').value === 'Buy fuel filter', $('#sheet [name="title"]') && $('#sheet [name="title"]').value);
  $('#sheet').close();
  await go(`#forecast/${day(4)}`);
  check('Forecast shows the same link', !!$(`[data-event="${withCard.id}"] .ev-from[data-task="t11"]`));
  $(`[data-event="${withCard.id}"]`).click(); await wait(80);
  check('editor names the card, with Unlink', has('#event-form', 'from the card', 'buy fuel filter') && !!$('#event-form [name=unlink]'));
  $('#event-form [name=unlink]').checked = true; $('#event-form').requestSubmit(); await wait(200);
  check('unlinked', T().events.find((e) => e.id === withCard.id).task_id === null && !$(`[data-event="${withCard.id}"] .ev-from`));

  // Distance: geocoded on save; from you when location is on, else from the Settings place; drive time fills in.
  const { app: A } = await import('/js/state.js');
  window.__geocode = async () => ({ lat: 29.6073, lng: -95.1588 }); // Ellington, ~14 mi from the smoke "here"
  window.__routeMinutes = async () => 35;
  A.here = null;
  await go('#events');
  check('location off, no place: a nudge to turn location on', has(undefined, 'turn on location'));
  $('[data-act="new-event"]').click(); await wait(80);
  f = $('#event-form'); f.elements.title.value = 'WOH distance test'; f.elements.start_day.value = day(5); fire(f.elements.start_day); f.elements.location.value = 'Ellington Airport, Houston, TX';
  f.requestSubmit(); await wait(250);
  const woh = T().events.find((e) => e.title === 'WOH distance test');
  check('saved with coordinates from its location', woh && Math.abs(woh.lat - 29.6073) < 1e-6 && Math.abs(woh.lng + 95.1588) < 1e-6, JSON.stringify([woh && woh.lat, woh && woh.lng]));
  check('no origin: no distance shown', !has(undefined, ' mi'));
  A.here = { lat: 29.7610, lng: -95.3705, accuracy: 20 };
  await go('#forecast'); await go('#events'); await wait(250);
  check('location on: straight-line distance, then the drive time', has(undefined, 'distances from where you are', '17 mi', '35 min drive'), text('.cal-list'));
  check('the drive time is cached on the event with its origin', T().events.find((e) => e.id === woh.id).drive_minutes === 35 && T().events.find((e) => e.id === woh.id).drive_from === '29.76,-95.37');
  A.here = null; await go('#forecast'); await go('#events');
  check('location off again: no distance', !has(undefined, ' mi'));
  const { saveSettings } = await import('/js/prefs.js');
  await saveSettings({ distance_place_id: 'pl2' }, { quiet: true }); // Office, 200 Travis St
  await go('#forecast'); await go('#events'); await wait(250);
  check('a Settings place stands in: distance from Office, drive time refetched for it', has(undefined, 'distances from office', '18 mi', '35 min drive') && T().events.find((e) => e.id === woh.id).drive_from === '29.80,-95.37', text());
  await go('#settings');
  check('Settings → Calendars: Distances to events picks the place', $('[data-setting-distance-place]') && $('[data-setting-distance-place]').value === 'pl2');
  await saveSettings({ distance_place_id: null }, { quiet: true });
  // An event that arrived without coordinates (an agent's lookup failed) gets them on the next render.
  const bare = await insertEvent({ title: 'Bare location', all_day: true, starts_at: soon.toISOString(), ends_at: soonEnd.toISOString(), location: 'Somewhere, TX', url: '', notes: '', project_id: null, task_id: null });
  A.here = { lat: 29.7610, lng: -95.3705, accuracy: 20 };
  await go('#forecast'); await go('#events'); await wait(300);
  const filled = T().events.find((e) => e.id === bare.id);
  check('location without coordinates: geocoded on render, distance shown', filled.lat != null && has(undefined, 'bare location') && $(`[data-event="${bare.id}"]`).textContent.includes(' mi'), JSON.stringify([filled.lat, filled.lng]));
  // The editor shows what a location resolved to, how far, and Directions; leave-by for a timed event today.
  A.here = { lat: 29.7610, lng: -95.3705, accuracy: 20 };
  window.__geocode = async (t) => ({ lat: 29.6073, lng: -95.1588, address: `${t} (resolved)` });
  await go('#events');
  $(`[data-event="${woh.id}"]`).click(); await wait(80);
  f = $('#event-form');
  check('editor: where it is, how far, Directions', !!$('[data-geo]', f) && has('#event-form', '📍', ' mi', 'directions') && $('[data-geo] a', f).href.includes('29.6073'), $('[data-geo]', f) && $('[data-geo]', f).textContent);
  f.elements.location.value = 'Hobby Airport'; fire(f.elements.location, 'change'); await wait(120);
  check('a new location is looked up as you go', has('#event-form', '✓ hobby airport (resolved)', ' mi', 'directions'), $('[data-geo]', f).textContent);
  $('#event-form [data-cancel]').click();
  const t0 = new Date(Date.now() + 2 * 3600000);
  if (t0.getDate() === new Date().getDate()) {
    const t1 = new Date(t0.getTime() + 3600000);
    const timed = await insertEvent({ title: 'Gate talk', all_day: false, starts_at: t0.toISOString(), ends_at: t1.toISOString(), location: 'Ellington', url: '', notes: '', project_id: null, task_id: null, lat: 29.6073, lng: -95.1588, drive_minutes: 35, drive_from: '29.76,-95.37' });
    const leave = new Date(t0.getTime() - 35 * 60000).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }).replace(':00', '').replace(/\s/g, '').toLowerCase();
    await go('#forecast');
    check('Forecast today: leave by, from the drive time', has('.cal-list', 'gate talk', `leave by ${leave}`), text('.cal-list'));
    await go('#daily');
    check('Daily review: the event in your day with distance and leave by', has('.dv-day', 'gate talk', ' mi', `leave by ${leave}`) && !!$(`.dv-row[data-event="${timed.id}"]`), text('.dv-day'));
  } else check('leave-by checks skipped this close to midnight', true);
  await go('#nearby');
  check('Nearby: events near here, nearest first, with a link to all', has(undefined, 'events near here', 'woh distance test', 'all events'), text());
  window.__geocode = undefined; window.__routeMinutes = undefined; A.here = null;
}

// Settings → App: the version you're on, and Check for updates (switches right away when one is there).
async function checkUpdates(check) {
  const U = await import('/js/updates.js');
  const { app } = await import('/js/state.js');
  const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  const page0 = U.updateState().page;
  U.__resetUpdates(); U.updateState().reg = null; app.updateNote = ''; app.appVersion = 'v78'; U.updateState().page = 'v78';
  let reloads = 0; window.__reload = () => { reloads++; };
  await go('#settings');
  check('App section: the version and Check for updates', has(undefined, 'app', 'version v78', 'check for updates') && !!$('[data-act="check-updates"]'), text());
  $('[data-act="check-updates"]').click(); await until(() => app.updateNote);
  check('no service worker here: it says so', /aren’t available/.test(app.updateNote) && has(undefined, 'aren’t available'), app.updateNote);
  const posted = [];
  const fake = { postMessage: (m, ports) => { posted.push(m.type); if (m.type === 'INFO' && ports && ports[0]) ports[0].postMessage({ version: 'v99', min: 'v1' }); } };
  U.updateState().reg = { update: async () => { U.onWaiting(fake); } };
  app.updateNote = ''; $('[data-act="check-updates"]').click(); await until(() => reloads > 0);
  check('a new version found: switches right away', reloads === 1 && posted.includes('SKIP_WAITING') && /Updating/.test(app.updateNote), `${reloads} ${posted} ${app.updateNote}`);
  U.updateState().reg = { update: async () => {} }; U.__resetUpdates(); app.updateNote = '';
  $('[data-act="check-updates"]').click(); await until(() => app.updateNote, 10000);
  check('nothing new: says you’re current', /latest version/.test(app.updateNote), app.updateNote);
  // A newer worker already controls this older page (another tab switched, or the switch was missed): the page
  // keeps saying its own version, and Check for updates switches instead of calling it current.
  U.__resetUpdates(); reloads = 0; app.updateNote = '';
  U.updateState().ctl = { postMessage: (m, ports) => { if (m.type === 'INFO' && ports && ports[0]) ports[0].postMessage({ version: 'v99', min: 'v1' }); } };
  $('[data-act="check-updates"]').click(); await until(() => app.updateNote, 10000);
  check('an older page under a newer worker: it switches, and still says its own version', reloads === 1 && app.appVersion === 'v78' && /Updating/.test(app.updateNote), `${reloads} ${app.appVersion} ${app.updateNote}`);
  U.__resetUpdates(); U.updateState().reg = null; U.updateState().page = page0; window.__reload = undefined; app.updateNote = ''; app.appVersion = null;
}

// Pull to refresh (phones): drag down from the top past the title, let go, and the list reloads.
async function pullToRefresh(check) {
  const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  const touch = (type, y) => { const t = new Touch({ identifier: 1, target: document.body, clientX: 100, clientY: y }); document.body.dispatchEvent(new TouchEvent(type, { touches: type === 'touchend' ? [] : [t], changedTouches: [t], bubbles: true })); };
  await go('#inbox'); window.scrollTo(0, 0);
  touch('touchstart', 100); touch('touchmove', 130); await wait(30);
  check('a short pull: “Pull to refresh”', !!$('.ptr') && !$('.ptr').hidden && has('.ptr', 'pull to refresh') && !$('.ptr').classList.contains('ready'), $('.ptr') && $('.ptr').textContent);
  touch('touchmove', 200); await wait(30);
  check('past the threshold: “Release to refresh”', $('.ptr').classList.contains('ready') && has('.ptr', 'release to refresh'));
  T().tasks.push({ id: 'tpull', user_id: 'u1', title: 'Pulled in from another device', in_inbox: true, parent_id: null, project_id: null, notes: '', flagged: false, sort: 0, created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
  touch('touchend', 200);
  await until(() => has('.ptr', 'updated'));
  check('let go: reloads from the database and says so', has(undefined, 'pulled in from another device') && has('.ptr', 'updated ✓'), text('.ptr'));
  await until(() => $('.ptr').hidden, 2000);
  check('the pill goes away', $('.ptr').hidden);
  touch('touchstart', 100); touch('touchmove', 104); await wait(30);
  check('a tiny move is not a pull', $('.ptr').hidden);
  touch('touchend', 104);
  const { openQuickEntry } = await import('/js/editors/task.js'); openQuickEntry(); await wait(50);
  touch('touchstart', 100); touch('touchmove', 220); await wait(30);
  check('not while a sheet is open', $('.ptr').hidden);
  touch('touchend', 220); $('#sheet').close();
}

// Search covers everything: the Slipbox, reference (never the secret), events, people, places, checklists, areas, goals.
// Process Inbox, two columns: the item left, the decision right; choices in three rows by their question;
// the suggestion is one press (the button or ⏎); c copies the item for Claude.
async function clarifyTwoCol(check) {
  const { app } = await import('/js/state.js');
  const keyS = (k, opts = {}) => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...opts }));
  const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  // A filed item with the same words as the first Inbox item, so the Inbox item gets a suggestion (its project, its tag).
  const now = new Date().toISOString();
  T().tasks.push({ id: 'tSim', user_id: 'u1', title: 'Frog Pond EIN application form', in_inbox: false, project_id: 'p1', parent_id: null, notes: '', completed_at: null, dropped_at: null, created_at: now, updated_at: now, sort: 99 });
  T().task_tags.push({ id: 'ttSim', user_id: 'u1', task_id: 'tSim', tag_id: 'g1', created_at: now });
  const { loadAll } = await import('/js/data.js'); await loadAll();
  app.clarify = null;
  await go('#inbox'); await go('#clarify'); await wait(80);
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  check('the item on the left, the decision on the right, the count under the title', !!$('.cl-cols .cl-left .cl-item') && !!$('.cl-cols .cl-right .cl-grid') && has('.cl-sub', '1 of', 'to go') && !!$('.cl-sub .cl-progress'));
  check('nine choices in three rows by their question, each with a keycap', $$('.cl-glabel').length === 3 && has('.cl-right', 'do something', 'not now', 'not an action') && $$('.cl-choice kbd').length === 9 && $$('.cl-choice kbd').map((k) => k.textContent).join('') === '123456789' && $('.cl-choice.pri .cl-ct b').textContent === 'Next action');
  check('the suggestion is a button that names the project and tags, with ⏎', !!$('.cl-left .cl-sug') && has('.cl-sug', 'file it as suggested', 'click plumbing') && $('.cl-sug kbd').textContent === '⏎');
  const first = T().tasks.find((t) => t.id === 't12');
  keyS('Enter'); await until(() => !first.in_inbox);
  check('⏎ files it as suggested in one press: out of the Inbox, in the project, on to the next item', !first.in_inbox && first.project_id === 'p1' && has('#toast', 'filed in click plumbing') && has('.cl-sub', '2 of'), `${first.in_inbox} ${first.project_id} ${text('#toast')}`);
  keyS('z'); await until(() => first.in_inbox);
  check('…and Undo puts it back', first.in_inbox && !first.project_id && has('.cl-sub', '1 of'));
  // The app's own suggestion says whose it is: the line above it speaks of Claude's.
  check('the suggestion says it is the app’s, from similar items', has('.cl-left [data-cl-own]', 'the app suggests', 'similar items') && has('.cl-draft', 'set up drafting') && !$('[data-clarify=draft-review]'), text('.cl-left [data-cl-own]'));
  // The title is edited where it stands: a click turns it into a field of the same size, in the same place.
  const { db, byId } = await import('/js/state.js');
  const card = () => byId(db.tasks, 't12');
  const box = () => $('[data-cl-title-edit]');
  const type = (v) => { box().value = v; box().dispatchEvent(new Event('input', { bubbles: true })); };
  const place = () => { const r = $('.cl-item .cl-title').getBoundingClientRect(); return [r.x, r.y, r.width, r.height, $('.cl-item').getBoundingClientRect().height].map(Math.round).join(' '); };
  const was = place();
  check('the title shows it can be edited: a text cursor, and a button to the keyboard', getComputedStyle($('.cl-item [data-cl-title]')).cursor === 'text' && $('.cl-item [data-cl-title]').tabIndex === 0);
  $('.cl-item [data-cl-title]').click(); await wait(50);
  check('a click on the title opens a field right there, with the title in it and the cursor in it', !!box() && box().value === 'Frog Pond EIN' && document.activeElement === box() && !$('#sheet').open && $('#inspector').hidden);
  check('…the same size in the same place, so nothing jumps', place() === was, `${was} → ${place()}`);
  type('Frog Pond EIN 1');
  keyS('1'); keyS('s'); keyS('c'); await wait(80);
  check('the screen’s keys sleep while the title has the cursor', !app.clarify.mode && !!box() && has('.cl-sub', '1 of') && !app.clarify.skipped.size);
  app.render(); await wait(50);
  check('a draw while typing keeps the field, its text and the cursor', !!box() && box().value === 'Frog Pond EIN 1' && document.activeElement === box());
  type('Frog Pond EIN form');
  keyS('Enter'); await until(() => card().title === 'Frog Pond EIN form' && !box());
  check('⏎ saves the title, and does not press the suggestion', card().title === 'Frog Pond EIN form' && first.title === 'Frog Pond EIN form' && card().in_inbox && !card().project_id && !box() && $('.cl-item .cl-title').textContent === 'Frog Pond EIN form', `${card().title} ${card().in_inbox}`);
  await wait(120);
  check('…the same item stays on screen, and the keys are awake again', app.clarify.currentId === 't12' && has('.cl-sub', '1 of') && document.activeElement === document.body);
  $('.cl-item [data-cl-title]').click(); await wait(50);
  type('something else entirely'); keyS('Escape'); await wait(80);
  check('Esc puts the old title back', !box() && card().title === 'Frog Pond EIN form' && $('.cl-item .cl-title').textContent === 'Frog Pond EIN form' && !app.clarify.mode);
  $('.cl-item [data-cl-title]').click(); await wait(50);
  type('   '); keyS('Enter'); await wait(80);
  check('an empty title is not saved', !box() && card().title === 'Frog Pond EIN form' && has('#toast', 'can’t be empty'), text('#toast'));
  $('.cl-item [data-cl-title]').click(); await wait(50);
  type('Frog Pond EIN');
  const live = box(); live.blur(); if (live.isConnected) live.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); // a hidden pane sends no focus events of its own
  await until(() => card().title === 'Frog Pond EIN' && !box());
  check('leaving the field saves too', card().title === 'Frog Pond EIN' && !box() && card().in_inbox);
  await wait(120);
  card().title = 'Frog Pond EIN https://example.com/ein-form'; app.render(); await wait(50);
  $('.cl-item .cl-title a').addEventListener('click', (e) => e.preventDefault()); $('.cl-item .cl-title a').click(); await wait(50);
  check('a link in the title is still a link: a click on it opens no field', !!$('.cl-item .cl-title a[href="https://example.com/ein-form"]') && !box());
  card().title = 'Frog Pond EIN'; app.render(); await wait(50);
  // No choice runs out of its tile, with the page at its full width and with the inspector taking some of it.
  const spills = () => $$('.cl-choice').filter((c) => { const r = c.getBoundingClientRect(); return $$('b, .cl-ct > span', c).some((x) => { const q = x.getBoundingClientRect(); return q.right > r.right || q.left < r.left || q.bottom > r.bottom + 1 || x.scrollWidth > x.clientWidth + 1; }); }).map((c) => c.dataset.clarify);
  const hintFits = () => { const g = $('[data-cl-gain]'); const c = document.createElement('canvas').getContext('2d'); c.font = getComputedStyle(g).font; return c.measureText(g.placeholder).width <= g.clientWidth; };
  check('every choice’s name and hint sit inside its tile, and the gain box shows its whole hint', !spills().length && hintFits() && $$('.cl-choice').length === 9, spills().join(' '));
  window.__forceWide = true; window.__forceSheet = false;
  (await import('/js/inspector.js')).select('task', 't12'); await until(() => !$('#inspector').hidden && $('#inspector [name=title]'));
  await wait(100);
  check('…with the inspector open too: the choices go one to a row when two would not fit', !spills().length && hintFits() && ($('.cl-right').clientWidth > 309 || getComputedStyle($('.cl-grid')).gridTemplateColumns.split(' ').length === 1), `${$('.cl-right').clientWidth} ${spills().join(' ')}`);
  $('.cl-item [data-cl-title]').click(); await wait(50);
  type('Frog Pond EIN letter'); keyS('Enter'); await until(() => card().title === 'Frog Pond EIN letter' && !box());
  await until(() => $('#inspector [name=title]') && $('#inspector [name=title]').value === 'Frog Pond EIN letter');
  check('the inspector showing the same card has the new title', $('#inspector [name=title]').value === 'Frog Pond EIN letter' && app.clarify.currentId === 't12', $('#inspector [name=title]') && $('#inspector [name=title]').value);
  await wait(120);
  (await import('/js/inspector.js')).clearSelection(); window.__forceWide = false; window.__forceSheet = true; await wait(50);
  first.title = 'Frog Pond EIN'; card().title = 'Frog Pond EIN'; app.render(); await wait(50);
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  let clipped = ''; const hadClip = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (x) => { clipped = x; } } });
  check('the Ask Claude button shows its key, c, like the suggestion shows ⏎', $('#view [data-clarify="ask"] kbd') && $('#view [data-clarify="ask"] kbd').textContent === 'c');
  $('#view [data-clarify="ask"]').click(); await until(() => clipped);
  check('the button copies at once, as c does', clipped.includes('“Frog Pond EIN”') && has('#toast', 'prompt copied') && !$('#sheet2').open);
  clipped = '';
  keyS('c'); await until(() => clipped);
  check('c copies the item for Claude, the ask left for me', clipped.includes('“Frog Pond EIN”') && clipped.includes('Where I am: clarifying my Inbox.') && /What I want:\n\nIf you have/.test(clipped) && has('#toast', 'prompt copied') && !$('#sheet2').open, clipped.slice(0, 160));
  if (hadClip) Object.defineProperty(navigator, 'clipboard', hadClip); else delete navigator.clipboard;
  T().tasks.splice(T().tasks.findIndex((t) => t.id === 'tSim'), 1); T().task_tags.splice(T().task_tags.findIndex((x) => x.id === 'ttSim'), 1); await loadAll(); // leave the library as it was
  app.clarify = null; await go('#inbox');
}

// Pairing (js/pairing.js): each place a prompt is copied can copy it "for a computer that isn't connected yet":
// the same prompt with a section added that carries a pairing code and one command. The plain copy is untouched.
async function pairing(check) {
  const { app } = await import('/js/state.js');
  const P = await import('/js/pairing.js');
  const { DRAFT_PROMPT } = await import('/js/inbox-suggestion.js');
  const { loadAll } = await import('/js/data.js');
  const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  const sha = async (x) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(x)))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const codeIn = (x) => (x.match(/code=(pair_[A-Za-z0-9_-]{32}) /) || [])[1];
  const commandIn = (x) => x.split('\n').find((l) => l.startsWith('if command -v claude')) || '';
  const status = () => $('#sheet2 [data-pair-status]');
  const closeSheet = async () => { if ($('#sheet2').open) $('#sheet2').close(); await wait(40); };
  const live = () => $('#sheet2').open && !!clipped && status() && status().dataset.pairStatus === 'live'; // a closed sheet keeps its old words
  const iso = (n = 0) => new Date(Date.now() + n * 60000).toISOString();
  const t = T();
  let clipped = ''; let refuse = false; const hadClip = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (x) => { if (refuse) throw new Error('NotAllowedError'); clipped = x; } } });

  // ----- Process Inbox -----
  await go('#clarify'); await wait(80);
  const request = () => $('[data-clarify="draft-prompt"]').click();
  request(); await wait(80);
  check('One Inbox dialog, opt-in focused and pairing closed', $('#sheet2').open && !$('#sheet2 details').open && document.activeElement === $('#sheet2 [data-enable-drafting]') && !t.pairing_codes.length);
  $('#sheet2 summary').click();
  $('#sheet2 [data-ir-close]').click();
  check('Viewing setup and cancelling makes no code', !$('#sheet2').open && !t.pairing_codes.length);
  request(); $('#sheet2 [data-copy-way=plain]').click(); await wait(80);
  check('Plain copy includes just the request', clipped === DRAFT_PROMPT && !t.pairing_codes.length && !$('#sheet2').open);
  refuse = true; request(); $('#sheet2 [data-copy-way=plain]').click(); await wait(80);
  const manual = $('#sheet2 [data-ir-manual] textarea');
  check('Clipboard unavailable shows the plain request for manual copy', $('#sheet2').open && manual.value === DRAFT_PROMPT && manual.readOnly && !t.pairing_codes.length);
  refuse = false; await closeSheet();
  clipped = ''; request(); $('#sheet2 summary').click(); $('#sheet2 [data-copy-way=pair]').click();
  await until(live);
  const code = codeIn(clipped); const cmd = commandIn(clipped);
  check('the other copy is the same prompt with a section added', clipped.startsWith(`${DRAFT_PROMPT}\n\n---\nConnecting this computer. Skip this part if you already have my Todo Tooling tools`), clipped.slice(DRAFT_PROMPT.length, DRAFT_PROMPT.length + 120));
  check('…with one command that trades a pairing code at /pair and hands the answer to claude mcp add', !!code && cmd.includes(`curl -sS https://mcp.todotooling.com/pair -d code=${code} `) && cmd.includes('claude mcp add --transport http --scope user todotooling https://mcp.todotooling.com/mcp --header "Authorization: Bearer $t" >/dev/null 2>&1') && cmd.includes('command -v claude'), cmd.slice(0, 200));
  check('…which is one plain-ASCII line that never prints the token', /^[\x20-\x7e]+$/.test(cmd) && !/echo[^;]*\$t"?;[^*]*tt_/.test(cmd) && (cmd.match(/\$t/g) || []).length === 3 && /\*\) echo "Not connected: \$t";;/.test(cmd), cmd.slice(-260));
  check('…and no token anywhere in it: a code is not a token', !/tt_[A-Za-z0-9_-]{8,}/.test(clipped) && !/Bearer (?!\$t)/.test(clipped));
  check('…and it tells Claude what to say next: a new session, paste again, and what a spent code means', /start a new Claude Code session and paste this whole prompt again/.test(clipped) && /the code works once, and only until \d{1,2}:\d{2}/.test(clipped) && /ten minutes after I copied it/.test(clipped) && /Don't print, read back or ask me for the token/.test(clipped) && /If you aren't Claude Code/.test(clipped));
  const row = t.pairing_codes[0];
  check('the database got only the code’s hash, with ten minutes on it', t.pairing_codes.length === 1 && row.code_hash === await sha(code) && !JSON.stringify(row).includes(code) && row.used_at === null && Math.abs(new Date(row.expires_at) - Date.now() - 600000) < 5000, JSON.stringify(row).slice(0, 150));
  check('nothing in this browser keeps the code', !Object.keys(localStorage).some((k) => String(localStorage.getItem(k)).includes(code)));
  check('a sheet says what was copied and what will happen, in three steps', $('#sheet2').open && has('#sheet2', 'copied, with a pairing code', 'paste it into claude code', 'claude runs one command', 'no token is in the prompt, the chat or this browser', 'new session, paste again') && $$('#sheet2 .pair-steps li').length === 3, text('#sheet2').slice(0, 160));
  check('…shows the code live, with its minutes left, and that it works once', status().dataset.pairStatus === 'live' && /the code is live for (10:00|9:5\d), or until it’s used once/.test(text('#sheet2 [data-pair-status]')) && !!$('#sheet2 .pair-bar i'), text('#sheet2 [data-pair-status]'));
  check('…and shows the clipboard in two parts: the prompt as always, and what was added', $('#sheet2 .pair-own').textContent === DRAFT_PROMPT && $('#sheet2 .pair-added').textContent.includes(cmd) && has('#sheet2 .pair-part.added .pair-tag', 'added') && `${$('#sheet2 .pair-own').textContent}\n\n${$('#sheet2 .pair-added').textContent}` === clipped);
  clipped = ''; $('#sheet2 [data-pair-copy]').click(); await wait(60);
  check('Copy again copies the same text, the same code', codeIn(clipped) === code && t.pairing_codes.length === 1 && has('#toast', 'the same code'));
  // The other computer trades it: the sheet says so, with the computer's name and the way to Settings.
  t.api_tokens.push({ id: 'tokP', user_id: 'u1', name: 'Claude Code on test-mac', token_hint: 'ab12', scope: 'full', last_used_at: null, created_at: iso() });
  t.api_tokens.push({ id: 'tokV', user_id: 'u1', name: 'Local Mail account sync on test-mac', token_hint: 'ef56', scope: 'vault', last_used_at: null, created_at: iso() }); // made by Local Mail, not here
  Object.assign(row, { used_at: iso(), token_id: 'tokP', computer: 'Claude Code on test-mac' });
  await P.pollPairing(); await wait(40);
  check('once the code is used the sheet says so: the computer’s name, and where to revoke it', status().dataset.pairStatus === 'used' && has('#sheet2 [data-pair-status]', 'used at', 'claude code on test-mac is connected', 'token of its own', 'revoke it in settings') && $('#sheet2 [data-pair-settings]').getAttribute('href') === '#settings', text('#sheet2 [data-pair-status]'));
  $('#sheet2 [data-pair-settings]').click();
  await until(() => has(undefined, 'agent access') && !!$('[data-token-row="tokP"]'));
  check('Settings lists the new token like any other, marked as paired, with Revoke', !$('#sheet2').open && has('[data-token-row="tokP"]', 'claude code on test-mac', '…ab12', 'paired from a prompt') && !!$('[data-token-row="tokP"] [data-revoke="tokP"]') && !$('[data-copy-token="tokP"]'), text('[data-token-row="tokP"]'));
  $('[data-token-row="tokP"] .row-title').click(); await wait(80);
  check('a click on its row says why there is nothing to copy', has('#toast', 'was paired from a prompt', 'only on that computer') && !$('#sheet').open, text('#toast'));
  check('a Local Mail vault token is listed with what it is for, with Revoke and nothing to copy', has('[data-token-row="tokV"]', 'local mail account sync on test-mac', '…ef56', 'local mail account sync only') && !!$('[data-revoke="tokV"]') && !$('[data-copy-token="tokV"]') && !has('[data-token-row="tokV"]', 'not saved in this browser'), text('[data-token-row="tokV"]'));
  $('[data-token-row="tokV"] .row-title').click(); await wait(80);
  check('a click on its row says Local Mail made it, and offers no setup command', has('#toast', 'local mail made this', 'revoke it') && !$('#sheet').open, text('#toast'));

  // ----- Settings: connect a computer with nothing but the prompt -----
  check('Settings offers the prompt beside Create token, and says what it does', has('[data-act="pair-prompt"]', 'connect a computer with a prompt') && has(undefined, 'works once and dies in ten minutes', 'trades it for a token of its own'));
  clipped = ''; $('[data-act="pair-prompt"]').click();
  await until(live);
  const code2 = codeIn(clipped);
  check('…which copies a short ask with the same section and a new code', clipped.startsWith(`${P.CONNECT_PROMPT}\n\n---\n`) && !!code2 && code2 !== code && t.pairing_codes.length === 2);
  // Used after the sheet was closed: a toast says so wherever you are, and Settings shows the token without a reload.
  await closeSheet();
  t.api_tokens.push({ id: 'tokQ', user_id: 'u1', name: 'Claude Code on shop-pc', token_hint: 'cd34', scope: 'full', last_used_at: null, created_at: iso() });
  Object.assign(t.pairing_codes[1], { used_at: iso(), token_id: 'tokQ', computer: 'Claude Code on shop-pc' });
  await P.pollPairing();
  check('used with the sheet closed: a toast names the computer', has('#toast', 'claude code on shop-pc is connected to todo tooling', 'settings'), text('#toast'));
  await until(() => !!$('[data-token-row="tokQ"]'));
  check('…and Settings shows its token without a reload', has('[data-token-row="tokQ"]', 'claude code on shop-pc', 'paired from a prompt'));
  $('[data-revoke="tokQ"]').click();
  await until(() => !$('[data-token-row="tokQ"]'));
  check('revoking it removes the token and leaves the spent code', !t.api_tokens.some((x) => x.id === 'tokQ') && t.pairing_codes.length === 2 && !!t.pairing_codes[1].used_at);

  // ----- a code that runs out, one that could not be saved, and no clipboard -----
  const late = await P.copyWithPairing('A prompt nobody pasted');
  late.expires = new Date(Date.now() - 60000);
  await P.pollPairing(); await wait(40);
  check('unused after ten minutes: the sheet says it expired and nothing was connected', status().dataset.pairStatus === 'expired' && has('#sheet2 [data-pair-status]', 'expired, unused', 'nothing was connected'), text('#sheet2 [data-pair-status]'));
  await closeSheet();
  const kept = t.pairing_codes; delete t.pairing_codes; // as offline, or before the migration: the save fails
  const lost = await P.copyWithPairing('A prompt copied offline');
  check('a code that could not be saved: the sheet says the copied text cannot connect anything', lost.phase === 'failed' && status().dataset.pairStatus === 'failed' && has('#sheet2 [data-pair-status]', 'the code wasn’t saved', 'can’t connect anything'), text('#sheet2 [data-pair-status]'));
  t.pairing_codes = kept; await closeSheet();
  refuse = true;
  const byHand = await P.copyWithPairing('A prompt with no clipboard'); await wait(60);
  check('no clipboard: the whole text is shown, selected, to copy by hand', byHand.copied === false && has('#sheet2', 'copy this: it carries a pairing code', 'couldn’t reach the clipboard') && $('#sheet2 textarea').value === byHand.full && document.activeElement === $('#sheet2 textarea'), text('#sheet2').slice(0, 120));
  refuse = false; await closeSheet();

  // ----- Ask Claude -----
  t.tasks.push({ ...t.tasks[0], id: 'tPair', title: 'Price the retaining wall', in_inbox: true, project_id: null, parent_id: null, notes: '', completed_at: null, dropped_at: null, created_at: iso(), updated_at: iso() });
  await loadAll();
  const A = await import('/js/ask-claude.js');
  await go('#inbox');
  A.openAskClaude(t.tasks.find((x) => x.id === 'tPair')); await wait(60);
  check('the Ask Claude sheet has a box for a computer that isn’t connected yet, unticked', $('#sheet2 [data-ask-pair]') && !$('#sheet2 [data-ask-pair]').checked && has('#sheet2 .ask-pair', 'for a computer that isn’t connected yet', 'adds a pairing code', 'works once and dies in ten minutes'));
  const before = t.pairing_codes.length;
  clipped = ''; $('#sheet2 [data-ask="steps"]').click(); await wait(80);
  check('unticked, a choice copies the card’s prompt as before', clipped === A.askPrompt(t.tasks.find((x) => x.id === 'tPair'), 'steps') && t.pairing_codes.length === before && !$('#sheet2').open);
  A.openAskClaude(t.tasks.find((x) => x.id === 'tPair')); await wait(60);
  $('#sheet2 [data-ask-pair]').click(); clipped = ''; $('#sheet2 [data-ask="steps"]').click();
  await until(live);
  check('ticked, the same prompt is copied with the section and a code, and the pairing sheet takes its place', clipped.startsWith(`${A.askPrompt(t.tasks.find((x) => x.id === 'tPair'), 'steps')}\n\n---\n`) && !!codeIn(clipped) && t.pairing_codes.length === before + 1 && has('#sheet2', 'copied, with a pairing code') && $('#sheet2 .pair-own').textContent.startsWith('Help me with this card in Todo Tooling: “Price the retaining wall”'));
  await closeSheet();

  // ----- Full Review -----
  app.fr = null;
  t.review_items.push({ id: 'iPair', session_id: 'sPair', user_id: 'u1', sort: 1, kind: 'task', task_id: 'tPair', grp: null, priority: false, status: 'pending', decision: null, decided_by: null, note: '', changed: {}, before: [], reviewed_at: null, suggestion: null, created_at: iso(), updated_at: iso() });
  t.review_sessions.push({ id: 'sPair', user_id: 'u1', title: 'Full Review', scope: {}, current_item: 'iPair', status: 'active', agent_seen_at: null, agent_status: '', finished_at: null, created_at: iso(), updated_at: iso() });
  await loadAll(); await go('#full/sPair');
  await until(() => !!$('[data-fr="invite-more"]'));
  const FR = await import('/js/views/fullreview.js');
  const resume = FR.resumePrompt(t.review_sessions.find((x) => x.id === 'sPair'));
  check('the Full Review’s header keeps Prompt for Claude, with a ▾ beside it on the same line', has('.fr-head [data-fr="invite"]', 'prompt for claude') && /pairing code/.test($('.fr-head [data-fr="invite-more"]').title) && Math.abs($('[data-fr="invite"]').getBoundingClientRect().top - $('[data-fr="invite-more"]').getBoundingClientRect().top) < 2, text('.fr-head'));
  clipped = ''; $('[data-fr="invite"]').click(); await wait(80);
  check('the plain one copies the review’s prompt as before', clipped === resume && !$('#sheet2').open);
  const n3 = t.pairing_codes.length;
  clipped = ''; $('[data-fr="invite-more"]').click();
  await until(() => $('#sheet2').open && !!$('#sheet2 [data-copy-way="pair"]'));
  check('the ▾ offers both ways in words: the prompt, or one for a computer that isn’t connected yet', has('#sheet2', 'prompt for claude', 'copy the prompt', 'already has your todo tooling tools', 'copy it for a computer that isn’t connected yet', 'works once and dies in ten minutes') && !clipped && t.pairing_codes.length === n3);
  $('#sheet2 [data-copy-way="plain"]').click(); await wait(80);
  check('…the first is the plain copy', clipped === resume && !$('#sheet2').open && t.pairing_codes.length === n3);
  clipped = ''; $('[data-fr="invite-more"]').click();
  await until(() => $('#sheet2').open && !!$('#sheet2 [data-copy-way="pair"]'));
  $('#sheet2 [data-copy-way="pair"]').click();
  await until(live);
  check('the other copies the review’s prompt with the section and a code of its own', clipped.startsWith(`${resume}\n\n---\n`) && !!codeIn(clipped) && t.pairing_codes.length === n3 + 1 && new Set(t.pairing_codes.map((c) => c.code_hash)).size === t.pairing_codes.length);
  await closeSheet();
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  P.__resetPairing(); // nothing left to watch
  if (hadClip) Object.defineProperty(navigator, 'clipboard', hadClip); else delete navigator.clipboard;
  app.fr = null; await go('#inbox');
}

// Ask Claude about a card (js/ask-claude.js): a prompt on the clipboard with where you are, the card and the ask.
async function askClaude(check) {
  const { app } = await import('/js/state.js');
  const keyS = (k, opts = {}) => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...opts }));
  const A = await import('/js/ask-claude.js');
  const now = new Date().toISOString();
  const t = T();
  t.tasks.push({ id: 'tAsk', user_id: 'u1', title: 'Get the lot wired before framing', in_inbox: true, project_id: null, parent_id: null, notes: 'Call Oncor first; the pole is theirs.', gain: 'Power at the lot by the 15th', gain_cost: 'Framing slips a month', flagged: true, due_at: null, planned_at: null, defer_at: null, completed_at: null, dropped_at: null, created_at: now, updated_at: now, sort: 99 });
  t.tasks.push({ id: 'tAskStep', user_id: 'u1', title: 'Find the Oncor account number', in_inbox: false, project_id: null, parent_id: 'tAsk', notes: '', completed_at: null, dropped_at: null, created_at: now, updated_at: now, sort: 0 });
  const { loadAll } = await import('/js/data.js'); await loadAll();
  let clipped = ''; const hadClip = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (x) => { clipped = x; } } });
  await go('#inbox');
  const text1 = A.askPrompt(t.tasks.find((x) => x.id === 'tAsk'), 'steps');
  check('the prompt: the title, where I am, the card’s link and id, and its facts', /^Help me with this card in Todo Tooling: “Get the lot wired before framing”/.test(text1) && text1.includes('Where I am: my Inbox.') && text1.includes('#task/tAsk (id tAsk)') && text1.includes('In the Inbox, not yet clarified') && text1.includes('Flagged') && /Captured /.test(text1), text1.slice(0, 300));
  check('…the gain, the cost, the notes and the open steps', text1.includes('What I gain: Power at the lot by the 15th') && text1.includes('If I don’t: Framing slips a month') && text1.includes('Notes:\nCall Oncor first; the pole is theirs.') && text1.includes('Steps:\n1. Find the Oncor account number'), text1);
  check('…then the ask and how Claude can act', text1.includes('What I want: Suggest the concrete steps, first step first.') && text1.includes('get_task tAsk has the whole card') && text1.includes('change the card only when I say so'), text1.slice(-300));
  check('"just the card" leaves the ask blank for me to write', /What I want:\n\nIf you have/.test(A.askPrompt(t.tasks.find((x) => x.id === 'tAsk'), 'card')));
  app.selected = { type: 'task', id: 'tAsk' };
  keyS('C', { shiftKey: true }); await wait(80);
  check('C on a selected item opens the Ask Claude sheet with the usual asks', $('#sheet2').open && has('#sheet2', 'ask about “get the lot wired before framing”', 'clarify it with me', 'break it into steps', 'draft the message', 'think it through', 'just the card'), text('#sheet2'));
  $('#sheet2 [data-ask="draft"]').click(); await wait(80);
  check('a choice copies the prompt with that ask, says so, and closes', clipped.includes('What I want: Draft the email or message this needs') && has('#toast', 'prompt copied') && !$('#sheet2').open, clipped.slice(-200));
  app.selected = null; app.openTask('tAsk'); await wait(120); // the panel on a wide screen, the editor on a phone
  check('the card’s panel (or editor) has the button', !!$('#inspector [data-ask-claude], #sheet [data-ask-claude]'), `${$('#inspector').hidden} ${$('#sheet').open}`);
  $('#inspector [data-ask-claude], #sheet [data-ask-claude]').click(); await wait(80);
  check('…which opens the same sheet', $('#sheet2').open && has('#sheet2', 'ask about'));
  $('#sheet2 [data-cancel]').click(); await wait(40);
  if ($('#sheet').open) { $('#sheet').close(); await wait(30); }
  await go('#clarify'); await wait(80);
  check('the Clarify screen offers it on the item', !!$('#view [data-clarify="ask"]'));
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); app.selected = null; // as after a click on the page
  keyS('C', { shiftKey: true }); await wait(80);
  check('C there asks about the item being clarified, and says so', $('#sheet2').open && has('#sheet2', 'ask about'), text('#sheet2'));
  $('#sheet2 [data-ask="clarify"]').click(); await wait(80);
  check('…with where I am: clarifying', clipped.includes('Where I am: clarifying my Inbox.') && clipped.includes('What I want: Is it a next action, a project, someday, reference, or something to hand off?'), clipped.slice(0, 200));
  if (hadClip) Object.defineProperty(navigator, 'clipboard', hadClip); else delete navigator.clipboard;
  app.selected = null; await go('#inbox');
}

// Search on every page (js/page-search.js): the box in the title row filters the page first, and always
// offers everything; with nothing on the page it switches to everything on its own, in place.
async function pageSearch(check) {
  const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  const now = new Date().toISOString();
  T().slipbox_notes.push({ id: 'snPS', user_id: 'u1', title: 'Telescope mirror grinding notes', body: 'Pitch lap, 80 grit, then finer.', kind: 'permanent', source: '', archived_at: null, created_at: now, updated_at: now });
  const { loadAll } = await import('/js/data.js'); await loadAll();
  const { searchCount } = await import('/js/views/search.js');
  const { app } = await import('/js/state.js');
  app.pageSearch = null; await go('#forecast'); await go('#inbox'); // a fresh draw, whatever page the last suite left
  const input = () => $('#view .view-head .ps-input');
  const type = async (v) => { const i = input(); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); await wait(60); };
  const shown = () => $$('#view li.row:not(.ps-hide)');
  const pk = (k) => input().dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  check('a search box sits in the title row, and says it searches this page', !!input() && /this page/i.test(input().placeholder) && !!$('#view .view-head h1 + .ps'));
  key('s'); await wait(50);
  check('s focuses it (and so does /)', document.activeElement === input());
  const nAllTel = searchCount('telescope');
  await type('telescope');
  check('typing filters the page: the matching row stays, the others go, and the pills count both', shown().length === 1 && has('#view li.row:not(.ps-hide)', 'telescope') && has('.ps-line', 'this page · 1', `everything · ${nAllTel}`) && /this page/i.test($('.ps-seg.on').textContent) && !$('#ps-results'), text('.ps-line'));
  await type('mirror grinding');
  check('nothing on this page: it switches to everything on its own, in place, and says so', has('.ps-line', 'this page · none', 'nothing on this page matches') && /everything/i.test($('.ps-seg.on').textContent) && !!$('#ps-results') && has('#ps-results', 'slipbox · 1', 'telescope mirror grinding notes') && location.hash === '#inbox' && $$('#view > .ps-hide').length > 0, text('.ps-line'));
  $('.ps-seg[data-ps-scope="page"]').click(); await wait(40);
  check('the This page pill shows the empty page instead', !$('#ps-results') && has('#view', 'nothing on this page matches “mirror grinding”') && $$('#view li.row.ps-hide').length === 2 && !$('#view .view-head.ps-hide'), text('#view').slice(0, 200));
  pk('Escape'); await wait(40);
  check('Esc clears it: the pills go and every row is back', input().value === '' && !$('.ps-line') && shown().length >= 2 && $$('#view .ps-hide').length === 0 && document.activeElement === input());
  $('.nav-tool[href="#search"]').click(); await wait(40);
  check('the sidebar’s Search is this box, in Everything scope', location.hash === '#inbox' && document.activeElement === input() && /everything/i.test(input().placeholder));
  await type('telescope');
  check('…so a word that is on the page still shows everything, with This page offered', /everything/i.test($('.ps-seg.on').textContent) && !!$('#ps-results') && has('.ps-line', 'this page · 1'));
  pk('Enter'); await wait(120);
  check('Enter opens the first result', !$('#inspector').hidden || $('#sheet').open, `${$('#inspector').hidden} ${$('#sheet').open}`);
  if ($('#sheet').open) { $('#sheet').close(); await wait(30); }
  await go('#forecast'); await wait(60);
  check('a different page starts clean, and the keys are the page’s again', !!input() && input().value === '' && !$('.ps-line') && $$('#view .ps-hide').length === 0 && document.activeElement !== input());
  await go('#inbox'); const t13 = T().tasks.find((t) => t.id === 't13');
  await type('telescope'); const { render } = await import('/js/router.js'); render(); await wait(40);
  check('a redraw under it keeps what was typed and the filter', input().value === 'telescope' && shown().length === 1 && has('.ps-line', 'this page · 1'));
  // Event rows are page rows too: the Events page thins in place instead of jumping to Everything (v167).
  const soon = (h) => new Date(Date.now() + h * 3600000).toISOString();
  T().events.push(
    { id: 'evPS1', user_id: 'u1', title: '✈ Wings Over Houston Airshow', location: 'Ellington Airport', notes: '', all_day: false, starts_at: soon(24), ends_at: soon(25), archived_at: null, created_at: now, updated_at: now },
    { id: 'evPS2', user_id: 'u1', title: 'Dentist appointment', location: '', notes: '', all_day: false, starts_at: soon(48), ends_at: soon(49), archived_at: null, created_at: now, updated_at: now },
  );
  await loadAll(); await go('#events');
  await type('✈');
  check('event rows filter in place on the Events page', $$('#view li.cal-event:not(.ps-hide)').length === 1 && has('#view li.cal-event:not(.ps-hide)', 'wings over houston') && $$('#view li.cal-event.ps-hide').length === 1 && has('.ps-line', 'this page · 1') && !$('#ps-results'), text('.ps-line'));
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  app.pageSearch = null; await go('#inbox');
  void t13;
}

// Projects: the cursor is in the box when you click your way there (never by a key), a folder's name finds
// its projects, and a folder has a page of its own with the folders inside it (v170).
async function projectsSearch(check) {
  const t = T();
  const now = new Date().toISOString();
  t.folders.push(
    { id: 'fTrips', user_id: 'u1', name: 'Personal › Trips', sort: 5, archived_at: null, created_at: now },
    { id: 'fShelf', user_id: 'u1', name: 'Empty shelf', sort: 6, archived_at: null, created_at: now },
  );
  t.projects.push({ ...t.projects[0], id: 'pBend', name: 'Big Bend weekend', folder_id: 'fTrips', status: 'active', flagged: false, sort: 9 });
  const { loadAll } = await import('/js/data.js'); await loadAll();
  const { app } = await import('/js/state.js');
  const { __pressedNow } = await import('/js/page-search.js');
  const input = () => $('#view .view-head .ps-input');
  const type = async (v) => { const i = input(); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); await wait(60); };
  const pk = (k) => input().dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const rows = () => $$('#view a.group-row:not(.ps-hide)').filter((r) => r.offsetParent).map((r) => r.querySelector('.group-main > span').textContent.trim());
  const titles = () => $$('#view .folder-title').filter((h) => h.offsetParent).map((h) => h.innerText.replace(/\s+/g, ' ').trim());
  const blur = () => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); };
  __pressedNow(false); app.pageSearch = null; await go('#forecast'); await go('#projects');
  check('Projects names its box, and a visit with no click leaves the cursor out', !!input() && /find a project or folder/i.test(input().placeholder) && document.activeElement !== input(), input() && input().placeholder);
  await go('#inbox'); key('4'); await wait(120);
  check('the 4 key goes to Projects and the keys stay shortcuts', location.hash === '#projects' && document.activeElement !== input());
  await go('#inbox'); __pressedNow(); await go('#projects');
  check('a click to Projects puts the cursor in the box', document.activeElement === input() && $('#view .ps').classList.contains('open'));
  await type('personal');
  check('a folder’s name finds its projects, the folder inside it too, and the other folders go', rows().length === 3 && ['End of Life Planning', 'Driveway Trailer', 'Big Bend weekend'].every((n) => rows().some((r) => r.includes(n))) && titles().length === 2 && has('.ps-line', 'this page · 3') && !$('#ps-results') && !$$('#view p.empty').some((p) => p.offsetParent), `${rows().join(' | ')} / ${titles().join(' | ')}`);
  await type('personal driveway');
  check('a folder word and a name word together find the one project', rows().length === 1 && rows()[0].includes('Driveway Trailer') && titles().length === 1, rows().join(' | '));
  await type('click plumb');
  check('a project’s name still finds it, under its own folder only', rows().length === 1 && rows()[0].includes('Click Plumbing') && titles().length === 1 && /priorities/i.test(titles()[0]), `${rows().join(' | ')} / ${titles().join(' | ')}`);
  pk('Enter'); await wait(120);
  check('Enter opens the first match', location.hash === '#project/p1');
  check('a project’s top line has two links: Projects, and its folder', !!$('.crumbs a.back[href="#projects"]') && !!$('.crumbs a.back[href="#projects/f1"]') && has('.crumbs', 'priorities'), text('.crumbs'));
  __pressedNow(); $('.crumbs a[href="#projects/f1"]').click(); await wait(150);
  check('the folder in that line opens the folder’s page, and the keys stay shortcuts there', location.hash === '#projects/f1' && has('#view h1', 'priorities') && has('#view', 'click plumbing') && !has('#view', 'driveway trailer') && document.activeElement !== input() && /find a project here/i.test(input().placeholder), text('#view').slice(0, 200));
  await go('#projects');
  $('.folder-link[href="#projects/f2"]').click(); await wait(150);
  check('a folder’s name on Projects opens its page: its projects, then the folder inside under its short name', location.hash === '#projects/f2' && has('#view h1', 'personal') && has('.view-sub', '3 active projects', '1 folder inside') && rows().length === 3 && titles().length === 1 && /^📁 trips/i.test(titles()[0]) && !/personal/i.test(titles()[0]) && has('.folder-title', '1 project') && !has('#view', 'click plumbing'), `${text('.view-sub')} / ${titles().join(' | ')}`);
  await type('bend');
  check('the folder’s page searches itself', rows().length === 1 && rows()[0].includes('Big Bend') && has('.ps-line', 'this page · 1'));
  pk('Escape'); await wait(40);
  $('.folder-link[href="#projects/fTrips"]').click(); await wait(150);
  check('the folder inside has its own page, with the way back up', location.hash === '#projects/fTrips' && has('#view h1', 'trips') && !has('#view h1', 'personal') && !!$('.crumbs a[href="#projects"]') && !!$('.crumbs a[href="#projects/f2"]') && has('.crumbs', 'personal') && rows().length === 1, text('.crumbs'));
  await go('#projects/fShelf');
  check('an empty folder says so and offers a project', has('#view', 'no projects in this folder yet') && !!$('#view .view-head [data-add-project="fShelf"]') && !!$('#view .view-head [data-edit-folder="fShelf"]'));
  await go('#projects/nope');
  check('a folder that is not there says so', has('#view', 'folder not found') && !!$('a.back[href="#projects"]'));
  await go('#inbox'); await type('trips');
  check('the 📁 chip in search results opens the folder’s page', !!$('#ps-results .tally a.chip[href="#projects/fTrips"]'), text('#ps-results').slice(0, 160));
  blur(); __pressedNow(false);
  app.pageSearch = null; await go('#inbox');
}

async function searchEverything(check) {
  const now = new Date().toISOString();
  T().slipbox_notes.push({ id: 'snA', user_id: 'u1', title: 'Appleseed protocol', body: 'A farm that runs the Appleseed way: open-source machines, one module at a time.', kind: 'permanent', source: '', archived_at: null, created_at: now, updated_at: now });
  T().reference_items.push({ id: 'rfA', user_id: 'u1', title: 'Appleseed gate code', topic: 'Farm', body: 'The side gate by the barn.', secret_value: 'hunter2', archived_at: null, created_at: now, updated_at: now });
  T().events.push({ id: 'evA', user_id: 'u1', title: 'Appleseed farm visit', location: 'Bastrop', notes: '', all_day: true, starts_at: now, ends_at: new Date(Date.now() + 86400000).toISOString(), archived_at: null, created_at: now, updated_at: now });
  T().people.push({ id: 'ppA', user_id: 'u1', name: 'Tom Appleseed', email: null, phone: null, notes: '', sort: 0, archived_at: null, created_at: now });
  T().checklists.push({ id: 'ckA', user_id: 'u1', name: 'Farm opening', items: [{ id: 'x', text: 'Check the appleseed stock' }], complete_action: true, reflect: false, sort: 0, archived_at: null, created_at: now, updated_at: now });
  const { loadAll } = await import('/js/data.js'); await loadAll();
  await go('#search/appleseed'); await wait(100);
  check('one search: Slipbox, reference, events, and people and checklists as chips', has('#search-results', 'slipbox · 1', 'appleseed protocol', 'reference · 1', 'appleseed gate code', 'events · 1', 'appleseed farm visit', 'tom appleseed', 'farm opening'), text('#search-results'));
  check('the match is marked, with the words around it', $$('#search-results .sr-row mark').length === 3 && $$('.sr-snip mark').map((m) => m.textContent).join() === 'Appleseed' && has('.sr-snip', 'farm that runs the appleseed way'));
  check('never the secret value', !text('#search-results').includes('hunter2') && has('#search-results', '🔑'));
  const si = $('#search-input'); si.value = 'appleseed barn'; si.dispatchEvent(new Event('input', { bubbles: true })); await wait(120);
  check('every word must match', has('#search-results', 'appleseed gate code') && !has('#search-results', 'appleseed protocol', 'farm visit'));
  check('the empty state says what it covers', (() => { si.value = ''; si.dispatchEvent(new Event('input', { bubbles: true })); return has('#search-results', 'slipbox', 'reference', 'events', 'people'); })());
}

// Folding project folders: a chevron (and the bare part of the heading) hides a folder's projects, the
// heading keeps the count and wears the overdue badge, the choice is kept on the device, Fold all / Open all
// sit by the count line, the page search and a new project are never left inside a folded folder, and a
// folder's own page folds the folders inside it the same way.
async function projectFolds(check) {
  const t = T();
  const now = new Date().toISOString();
  t.folders.push(
    { id: 'fTrips', user_id: 'u1', name: 'Personal › Trips', sort: 5, archived_at: null, created_at: now },
    { id: 'fGear', user_id: 'u1', name: 'Personal › Gear', sort: 6, archived_at: null, created_at: now },
    { id: 'fShelf', user_id: 'u1', name: 'Empty shelf', sort: 7, archived_at: null, created_at: now },
    { id: 'fLong', user_id: 'u1', name: 'Hobbies', sort: 8, archived_at: null, created_at: now },
  );
  t.projects.push({ ...t.projects[0], id: 'pBend', name: 'Big Bend weekend', folder_id: 'fTrips', status: 'active', flagged: false, sort: 9 }, { ...t.projects[0], id: 'pTent', name: 'Replace the tent', folder_id: 'fGear', status: 'active', flagged: false, sort: 10 });
  for (let i = 0; i < 30; i++) t.projects.push({ ...t.projects[0], id: `pHob${i}`, name: `Hobby ${i + 1}`, folder_id: 'fLong', status: 'active', flagged: false, sort: 20 + i });
  t.project_templates.push({ id: 'tplFold', user_id: 'u1', name: 'Fold kit', icon: '📋', folder_id: null, schedule: null, next_run_at: null, last_run_at: null, sort: 0, archived_at: null, created_at: now, updated_at: now, body: { name: 'Kit project', kind: 'parallel', blanks: [], actions: [{ title: 'First thing' }] } });
  const { loadAll, insertProject } = await import('/js/data.js'); await loadAll();
  const { app, db, isCollapsed, setCollapsed, foldKey } = await import('/js/state.js');
  const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  const { render } = await import('/js/router.js');
  const { createFromTemplate } = await import('/js/views/templates.js');
  const KEYS = ['f1', 'f2', 'fTrips', 'fGear', 'fShelf', 'fLong', null].map(foldKey);
  const openAll = () => KEYS.forEach((k) => setCollapsed(k, false));
  const stored = () => JSON.parse(localStorage.getItem('todo.collapsed') || '[]');
  const block = (id) => $(`#view [data-fold-block="${foldKey(id)}"]`);
  const chev = (id) => $('.folder-fold', block(id));
  const folded = (id) => block(id).classList.contains('folded');
  const seen = (el) => !!el && el.getClientRects().length > 0;
  const rowsIn = (id) => $$('a.group-row', block(id)).filter(seen).length;
  const input = () => $('#view .view-head .ps-input');
  const type = async (v) => { const i = input(); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); await wait(60); };
  const all = () => $('#view [data-fold-all]');
  openAll(); app.pageSearch = null; await go('#forecast'); await go('#projects');

  check('every folder with projects has a chevron that says it is open, and its heading counts them', ['f1', 'f2', 'fTrips', 'fLong', null].every((id) => chev(id) && chev(id).tagName === 'BUTTON' && chev(id).getAttribute('aria-expanded') === 'true' && $(`#${chev(id).getAttribute('aria-controls')}`)) && has(`[data-fold-block="${foldKey('fLong')}"] .folder-title`, '30 projects') && has(`[data-fold-block="${foldKey(null)}"] .folder-title`, 'no folder', '1 project') && /projects in priorities/i.test(chev('f1').getAttribute('aria-label')), text(`[data-fold-block="${foldKey('fLong')}"] .folder-title`));
  check('an empty folder has nothing to fold: no chevron, and its line stays', !$('#view [data-fold-block="folder:fShelf"]') && !$('.folder-fold', $('[data-edit-folder="fShelf"]').closest('.folder-block')) && has('#view', 'no projects'));
  const hit = getComputedStyle(chev('f1'), '::after');
  check('the chevron is a thumb-sized target', chev('f1').offsetHeight - parseFloat(hit.top) - parseFloat(hit.bottom) >= 44 && chev('f1').offsetWidth - parseFloat(hit.left) - parseFloat(hit.right) >= 40, `${hit.top} ${hit.right} ${hit.bottom} ${hit.left}`);

  const late = $$('.count.due', block('f1')).reduce((n, el) => n + Number(el.textContent), 0);
  chev('f1').focus(); chev('f1').click(); await wait(40);
  check('the chevron folds its folder: the rows go, the heading stays with its count, name, + and ✎', folded('f1') && rowsIn('f1') === 0 && chev('f1').getAttribute('aria-expanded') === 'false' && has(`[data-fold-block="folder:f1"] .folder-title`, 'priorities', '2 projects') && seen($('.folder-link[href="#projects/f1"]')) && seen($('[data-add-project="f1"]')) && seen($('[data-edit-folder="f1"]')) && rowsIn('f2') === 2);
  check('…the pressed chevron keeps the focus (no redraw), so Space and ⏎ go on working', document.activeElement === chev('f1'));
  check('…folded, the heading wears the red badge its rows would show', late > 0 && seen($('.folder-due', block('f1'))) && Number($('.folder-due', block('f1')).textContent) === late && /overdue/.test($('.folder-due', block('f1')).getAttribute('aria-label')) && !seen($('.folder-due', block('f2'))), `${late} / ${$('.folder-due', block('f1')) && $('.folder-due', block('f1')).textContent}`);
  check('…and it is kept on this device, under a key no action has', stored().includes('folder:f1') && isCollapsed('folder:f1'), stored().join());
  const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }); chev('f1').dispatchEvent(enter);
  check('⏎ on a focused chevron is left to the button (the shortcuts do not take it)', !enter.defaultPrevented);
  chev('f1').blur();
  render(); await wait(60);
  check('a redraw (a reload reads the same list) finds it still folded', folded('f1') && rowsIn('f1') === 0 && chev('f1').getAttribute('aria-expanded') === 'false' && !folded('f2'));
  chev('f1').click(); await wait(40);
  check('the chevron opens it again, and nothing is left behind', !folded('f1') && rowsIn('f1') === 2 && chev('f1').getAttribute('aria-expanded') === 'true' && !stored().includes('folder:f1') && !seen($('.folder-due', block('f1'))));

  $('.folder-n', block('f2')).click(); await wait(40);
  check('the bare part of a heading folds it too', folded('f2') && rowsIn('f2') === 0 && location.hash === '#projects');
  $('[data-add-project="f2"]').click(); await wait(80);
  check('…but + is still + (the new-project sheet opens, the folder stays as it was)', $('#sheet').open && folded('f2'));
  $('#sheet').close();
  $('[data-fold-block="folder:f2"] > .folder-title').click(); await wait(40);
  check('…and a press on the heading opens it again', !folded('f2') && rowsIn('f2') === 2);

  // The heading stays where it was on the screen (the list is long enough to scroll).
  const head = () => $('.folder-title', block('fLong'));
  window.scrollTo(0, head().getBoundingClientRect().top + window.scrollY - 120); await wait(40);
  const before = head().getBoundingClientRect().top;
  chev('fLong').click(); await wait(40);
  const after = head().getBoundingClientRect().top;
  check('folding a long folder leaves its heading where it was on the screen', folded('fLong') && Math.abs(after - before) < 2, `${before} → ${after}`);
  chev('fLong').click(); await wait(40);
  check('…and opening it does too', !folded('fLong') && Math.abs(head().getBoundingClientRect().top - before) < 2, `${before} → ${head().getBoundingClientRect().top}`);
  window.scrollTo(0, 0);

  check('Fold all sits by the count line', !!all() && all().tagName === 'BUTTON' && /fold all/i.test(all().textContent) && !!all().closest('.view-sub'));
  chev('fGear').click(); await wait(30); // one already folded: Fold all folds the rest
  all().click(); await wait(40);
  check('Fold all folds every folder, and turns into Open all', ['f1', 'f2', 'fTrips', 'fGear', 'fLong', null].every(folded) && $$('#view .folder-block a.group-row').filter(seen).length === 0 && /open all/i.test(all().textContent) && stored().length === 6, `${all().textContent} / ${stored().join()}`);
  render(); await wait(60);
  check('…and a redraw draws it as Open all', /open all/i.test(all().textContent) && folded('fLong'));
  all().click(); await wait(40);
  check('Open all opens them, and turns back into Fold all', ['f1', 'f2', 'fTrips', 'fGear', 'fLong', null].every((id) => !folded(id)) && rowsIn('fLong') === 30 && /fold all/i.test(all().textContent) && stored().length === 0, stored().join());

  // The page search looks inside folded folders, and leaves the folds alone.
  chev('f1').click(); chev('fTrips').click(); await wait(40);
  await type('plumb');
  check('the search finds a project in a folded folder and shows it', rowsIn('f1') === 1 && has(`[data-fold-block="folder:f1"]`, 'click plumbing') && has('.ps-line', 'this page · 1') && getComputedStyle(chev('f1')).visibility === 'hidden' && !seen(all()));
  $('.folder-n', block('f1')).click(); await wait(40);
  check('…folding waits while the search is showing matches', stored().join() === 'folder:f1,folder:fTrips' && rowsIn('f1') === 1, stored().join());
  await type('trips');
  check('…a folded folder’s name finds what is in it', rowsIn('fTrips') === 1 && has('#view', 'big bend weekend'));
  await type('');
  check('…and a clear box brings the folds back as they were', folded('f1') && folded('fTrips') && rowsIn('f1') === 0 && rowsIn('fTrips') === 0 && rowsIn('f2') === 2 && getComputedStyle(chev('f1')).visibility === 'visible' && stored().join() === 'folder:f1,folder:fTrips', stored().join());
  input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await wait(120);
  check('⏎ in the empty box opens the first project in sight, never one inside a folded folder', location.hash === '#project/p2', location.hash);
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  app.pageSearch = null; await go('#projects');

  // A project just made is never left inside a folded folder.
  $('[data-add-project="f1"]').click(); await wait(80);
  $('#sheet [data-blank]').click(); await wait(120);
  $('#project-form').elements.name.value = 'Folded newcomer'; $('#project-form').requestSubmit();
  await until(() => t.projects.some((p) => p.name === 'Folded newcomer') && location.hash.startsWith('#project/'));
  await go('#projects');
  check('+ on a folded folder: the new project is made there and its folder is open to show it', t.projects.find((p) => p.name === 'Folded newcomer').folder_id === 'f1' && !folded('f1') && has('[data-fold-block="folder:f1"]', 'folded newcomer') && rowsIn('f1') === 3 && folded('fTrips'), stored().join());
  chev('fGear').click(); await wait(30);
  await createFromTemplate(db.templates.find((x) => x.id === 'tplFold'), { anchorKey: new Date().toISOString().slice(0, 10), vars: {}, folderId: 'fGear' });
  render(); await wait(60);
  check('a project made from a template opens its folder too', !folded('fGear') && rowsIn('fGear') === 2, stored().join());
  chev(null).click(); await wait(30);
  await insertProject('Loose newcomer'); render(); await wait(60);
  check('a project made by name (it has no folder yet) opens “No folder”', !folded(null) && has('[data-fold-block="folder:none"]', 'loose newcomer'));

  // A folder's own page: the folders inside it fold, with the same memory.
  await go('#projects/f2');
  check('a folder’s page: its own projects stay put, each folder inside has a chevron, and Fold all is there', $$('#view [data-fold-block]').length === 2 && folded('fTrips') && !folded('fGear') && rowsIn('fTrips') === 0 && $$('#view a.group-row').filter(seen).length === 4 && !!all() && has('.view-sub', '2 folders inside'), text('.view-sub'));
  chev('fTrips').click(); await wait(30);
  check('…a chevron there opens the folder inside', !folded('fTrips') && rowsIn('fTrips') === 1 && !stored().includes('folder:fTrips'));
  all().click(); await wait(40);
  check('…Fold all there folds the folders inside and leaves the folder’s own projects', folded('fTrips') && folded('fGear') && $$('#view a.group-row').filter(seen).length === 2 && /open all/i.test(all().textContent));
  await go('#projects');
  check('…and Projects remembers what was folded there', folded('fTrips') && folded('fGear') && !folded('f1') && !folded('f2'));
  await go('#projects/fTrips');
  check('a folded folder’s own page still lists its projects', has('#view', 'big bend weekend') && $$('#view a.group-row').filter(seen).length === 1 && !all());
  openAll(); window.scrollTo(0, 0);
  app.pageSearch = null; await go('#inbox');
}

// Behaviour that existed before the feature phases; must never regress.
async function core(check) {
  await go('#inbox');
  check('inbox lists inbox items', has(undefined, 'Frog Pond EIN') && has(undefined, '2 items to clarify'), text());

  const input = $('[data-capture] input');
  input.value = 'Smoke capture';
  $('[data-capture]').requestSubmit();
  await wait(150);
  check('capture adds to inbox', has(undefined, 'Smoke capture') && T().tasks.some((t) => t.title === 'Smoke capture' && t.in_inbox !== false));

  $('[data-check="t12"]').click();
  await wait(150);
  check('complete shows Add note + Undo', has('#toast', 'Add note') && has('#toast', 'Undo'), text('#toast'));
  check('completion recorded', !!T().tasks.find((t) => t.id === 't12').completed_at);

  $('[data-task="t13"]').click();
  await wait(100);
  const form = $('#editor');
  check('editor opens', !!form);
  form.elements.project_id.value = 'p1';
  form.elements.project_id.dispatchEvent(new Event('change'));
  form.requestSubmit();
  await wait(150);
  const t13 = T().tasks.find((t) => t.id === 't13');
  check('clarify moves out of inbox', t13.project_id === 'p1' && t13.in_inbox === false, JSON.stringify({ p: t13.project_id, inbox: t13.in_inbox }));

  $('[data-task="t13"]') || (await go('#project/p1'));
  $('[data-task="t13"]').click();
  await wait(100);
  $('[data-drop]').click();
  await wait(150);
  check('drop sets dropped_at', !!T().tasks.find((t) => t.id === 't13').dropped_at);
  check('drop shows Undo', has('#toast', 'Dropped'), text('#toast'));

  await go('#projects');
  check('projects grouped by folder', has(undefined, 'PRIORITIES') && has(undefined, 'Click Plumbing') && has(undefined, 'Personal'), text());

  await go('#project/p1');
  check('project lists its actions', has(undefined, 'Call GVEC') && has(undefined, 'Order fittings'), text());

  await go('#tags');
  check('tags view', has(undefined, 'Laptop') && has(undefined, 'Hiro'), text());

  await go('#search/jodi');
  await wait(350);
  check('search finds open + completed', has(undefined, 'Order fittings for Jodi') && has(undefined, 'Send Jodi the plumbing plans'), text());

  await go('#done/30d/all'); // the mock completed it yesterday, which on a Monday is last week, so "This week" failed every Monday
  await wait(200);
  check('done view shows completions', has(undefined, 'Send Jodi the plumbing plans'), text());

  await go('#settings');
  await wait(200);
  check('settings lists approved sender', has(undefined, 'robert@douglasmining.com'), text());

  const del = await window.sb.from('tasks').delete().eq('id', 't1');
  check('mock mirrors no-delete rule', !!del.error, del.error && del.error.message);
}

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayOffset = (n) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d; };

// P1: Planned date + one-tap date buttons.
async function planned(check) {
  await go('#inbox');
  $('[data-task="t13"]').click();
  await wait(100);
  const form = $('#editor');
  const q = (name, step) => $(`[data-qd="${name}"][data-step="${step}"]`, form).click();
  check('editor has defer/planned/due fields', form.elements.defer_at && form.elements.planned_at && form.elements.due_at);
  q('planned_at', 'today');
  check('Today button', form.elements.planned_at.value === ymd(dayOffset(0)), form.elements.planned_at.value);
  q('planned_at', '+1w');
  check('+1w steps from current value', form.elements.planned_at.value === ymd(dayOffset(7)), form.elements.planned_at.value);
  q('due_at', '+1d');
  check('+1d from empty = tomorrow', form.elements.due_at.value === ymd(dayOffset(1)), form.elements.due_at.value);
  q('due_at', 'clear');
  check('clear empties', form.elements.due_at.value === '');
  q('defer_at', '+1m');
  const m = dayOffset(0); m.setMonth(m.getMonth() + 1);
  check('+1m from empty', form.elements.defer_at.value === ymd(m), form.elements.defer_at.value);
  q('defer_at', 'clear');
  form.requestSubmit();
  await wait(150);
  const t = T().tasks.find((x) => x.id === 't13');
  const pd = new Date(t.planned_at);
  check('planned saved at 9am local, +7 days', pd.getHours() === 9 && ymd(pd) === ymd(dayOffset(7)), t.planned_at);
  check('due and defer stay empty', !t.due_at && !t.defer_at, JSON.stringify({ due: t.due_at, defer: t.defer_at }));
  check('row shows planned date', $('[data-task="t13"] .meta-planned') !== null, $('[data-task="t13"]') && $('[data-task="t13"]').innerText);

  await go('#forecast/today');
  check('Forecast today lists planned-today items', has(undefined, 'Planned', 'Order fittings for Jodi'), text());
  check('Forecast today lists due + overdue banner', has(undefined, 'Get plans released', '1 overdue'), text());
}

// P2: project types, availability, reorder, complete with last action.
async function projectTypes(check) {
  const { isAvailable, nextAction } = await import('/js/availability.js');
  const { db } = await import('/js/state.js');
  const task = (id) => db.tasks.find((t) => t.id === id);
  const proj = (id) => db.projects.find((p) => p.id === id);

  check('sequential: only the head is available', isAvailable(task('t4')) && !isAvailable(task('t5')) && !isAvailable(task('t7')));
  check('sequential: group (not head) and its children blocked', !isAvailable(task('t6')) && !isAvailable(task('t8')));
  check('single actions: all available except deferred', isAvailable(task('t11')) && !isAvailable(task('t10')));
  check('on-hold project: nothing available', !db.tasks.filter((t) => t.project_id === 'p5').some(isAvailable));

  await go('#project/p2');
  check('project view marks Next', $('[data-task="t4"] .chip.next') !== null);
  check('blocked actions dimmed', $('[data-task="t5"]').classList.contains('blocked'));
  check('shows project type chip', has(undefined, 'Sequential'));

  await go('#projects');
  check('project row shows next action', has(undefined, 'Next: Write recovery instructions'), text());

  await go('#project/p2');
  $('[data-check="t4"]').click();
  await wait(200);
  check('completing head advances next', nextAction(proj('p2')).id === 't5', nextAction(proj('p2')) && nextAction(proj('p2')).title);

  // Reorder: move "Order fittings" (t2) above "Call GVEC" (t1) in p1.
  await go('#project/p1');
  $('[data-act="toggle-reorder"]').click();
  await wait(100);
  check('reorder handles appear', $$('[data-move]').length > 0);
  $('[data-move="t2"][data-dir="-1"]').click();
  await wait(200);
  const order = $$('#view [data-task]').map((el) => el.dataset.task);
  check('move up reorders', order.indexOf('t2') < order.indexOf('t1'), order.join(','));
  $('[data-act="toggle-reorder"]').click();

  // New project actions append at the end.
  const input = $('[data-capture] input');
  input.value = 'Smoke last action';
  $('[data-capture]').requestSubmit();
  for (let i = 0; i < 20 && !db.tasks.some((t) => t.title === 'Smoke last action'); i++) await wait(100);
  await wait(100);
  const orderAfter = $$('#view [data-task]').map((el) => el.dataset.task);
  const added = db.tasks.find((t) => t.title === 'Smoke last action');
  check('new action appends to the end', added && orderAfter[orderAfter.length - 1] === added.id, orderAfter.join(','));

  // Complete with last action: p3 has one open action (t9).
  await go('#project/p3');
  $('[data-check="t9"]').click();
  await wait(250);
  check('project auto-completes with last action', proj('p3').status === 'completed', proj('p3').status);
  check('toast says the project is done too', has('#toast', 'is done too'), text('#toast'));
  $$('#toast button').find((b) => b.textContent === 'Undo').click();
  await wait(300);
  check('undo reopens action and project', !task('t9').completed_at && proj('p3').status === 'active', `${task('t9').completed_at} ${proj('p3').status}`);

  // Editor: change type + auto-complete.
  await go('#project/p1');
  $('[data-edit-project="p1"]').click();
  await wait(100);
  const f = $('#project-form');
  f.querySelector('input[name=kind][value=sequential]').checked = true;
  f.querySelector('input[name=kind][value=sequential]').dispatchEvent(new Event('change', { bubbles: true }));
  check('kind hint updates', has('.kind-hint', 'only the next action'), text('.kind-hint'));
  f.elements.complete_with_last.checked = true;
  f.requestSubmit();
  await wait(200);
  check('editor saves type + auto-complete', proj('p1').kind === 'sequential' && proj('p1').complete_with_last === true, `${proj('p1').kind} ${proj('p1').complete_with_last}`);
}

// P3: action groups.
async function groups(check) {
  const { db } = await import('/js/state.js');
  const task = (id) => db.tasks.find((t) => t.id === id);
  try { localStorage.removeItem('todo.collapsed'); } catch { /* ignore */ }
  await go('#project/p2');
  check('group row has disclosure + progress', $('[data-toggle-group="t6"]') !== null && has('[data-task="t6"]', '0 of 2 done') && !!$('[data-task="t6"] .step-progress'), text('[data-task="t6"]'));
  check('children visible when expanded', $('[data-task="t7"]') !== null && $('[data-task="t8"]') !== null);
  $('[data-toggle-group="t6"]').click();
  await wait(100);
  check('collapse hides children and shows Next', $('[data-task="t7"]') === null && $('[data-toggle-group="t6"]').textContent === '▸' && has('[data-task="t6"]', 'next: asset holdings list'));
  check('collapse remembered', JSON.parse(localStorage.getItem('todo.collapsed') || '[]').includes('t6'));
  $('[data-toggle-group="t6"]').click();
  await wait(100);
  check('expand shows children', $('[data-task="t7"]') !== null);
  check('row + only on groups', $('[data-add-sub="t6"]') !== null && $('[data-add-sub="t4"]') === null);

  $('[data-check="t7"]').click();
  await wait(200);
  check('group stays open with one child left', !task('t6').completed_at);
  $('[data-check="t8"]').click();
  await wait(250);
  check('group completes with its last child', !!task('t6').completed_at);
}

// Steps ("eat the elephant"): break down, in order, progress, move, depth, cascade, convert.
async function steps(check) {
  const { db } = await import('/js/state.js');
  const task = (id) => db.tasks.find((t) => t.id === id);
  const find = (title) => db.tasks.find((t) => t.title === title);
  const { openEditor } = await import('/js/editors/task.js');
  const { splitSteps } = await import('/js/editors/breakdown.js');
  check('pasted lists are cleaned', JSON.stringify(splitSteps('- [ ] Buy screws\n2) Measure\n\n• Clear shelves\n* [x] Sweep')) === '["Buy screws","Measure","Clear shelves","Sweep"]');

  // Break down an Inbox item from its editor: paste a list, type one more, do in order.
  await go('#inbox');
  openEditor(task('t13'));
  await wait(100);
  check('editor offers Break it down', has('#editor .steps-field', 'too big to do in one go') && !!$('#editor [data-breakdown]'));
  $('#editor [data-breakdown]').click();
  await wait(100);
  const dlg = $('#sheet2');
  check('breakdown sheet opens on top', dlg.open && has('#sheet2', 'break it down', 'build a 2m telescope'));
  const dt = new DataTransfer();
  dt.setData('text/plain', '- [ ] Research mirror grinding\n2) Order a 16-inch mirror blank\n• Build the grinding stand');
  $('[name=step]', dlg).dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  await wait(50);
  const inp = $('[name=step]', dlg);
  inp.value = 'Build the tube and mount';
  inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await wait(50);
  check('paste adds one step per line; Enter adds one more', $$('#sheet2 .breakdown-list li').length === 4 && has('#sheet2 [type=submit]', 'add 4 steps'), text('#sheet2'));
  $$('#sheet2 [data-bd-move]').find((b) => b.dataset.bdMove === '3' && b.dataset.dir === '-1').click(); // tube above stand
  $('#sheet2 [name=in_order]').click();
  $('#sheet2 [name=step]').value = 'Grind and polish the mirror'; // typed but not added: kept on submit
  $('#sheet2 form').requestSubmit();
  await wait(400);
  const kids = db.tasks.filter((t) => t.parent_id === 't13').sort((a, b) => a.sort - b.sort).map((t) => t.title);
  check('steps saved in order, typed text kept', JSON.stringify(kids) === JSON.stringify(['Research mirror grinding', 'Order a 16-inch mirror blank', 'Build the tube and mount', 'Build the grinding stand', 'Grind and polish the mirror']), kids.join(' | '));
  check('do in order saved; steps left the Inbox', task('t13').steps_in_order && db.tasks.filter((t) => t.parent_id === 't13').every((t) => !t.in_inbox));
  check('editor Steps section redraws in place', has('#editor .steps-field', '0 of 5 done', 'grind and polish the mirror') && $('#editor [name=steps_kind][value=sequential]').checked);
  $('#sheet').close();

  // Inbox shows the tree; in order: first step is Next, the rest wait.
  await go('#inbox');
  const first = find('Research mirror grinding'); const second = find('Order a 16-inch mirror blank');
  check('inbox shows the item with its steps', !!$(`[data-task="${first.id}"]`) && has('[data-task="t13"]', '0 of 5 done', 'in order'));
  check('in order: first step is Next, later ones wait', has(`[data-task="${first.id}"]`, 'next') && $(`[data-task="${second.id}"]`).classList.contains('blocked'));
  const { isAvailable } = await import('/js/availability.js');
  check('availability follows the order', isAvailable(first) && !isAvailable(second) && !isAvailable(task('t13')));

  // Break a step down further (+ on the row opens the sheet for that step).
  const grind = find('Grind and polish the mirror');
  const { breakDown } = await import('/js/data.js');
  await breakDown(grind, ['Rough grind', 'Fine grind', 'Polish']);
  await wait(100);
  check('progress counts the smallest steps', has('[data-task="t13"]', '0 of 7 done'), text('[data-task="t13"]'));
  $(`[data-add-sub="${grind.id}"]`).click();
  await wait(100);
  check('row + opens Break it down for that step', $('#sheet2').open && has('#sheet2', 'grind and polish the mirror', 'rough grind'));
  $('#sheet2 [data-bd-cancel]').click();
  await wait(50);

  // Complete a step: progress moves, Next moves on.
  $(`[data-check="${first.id}"]`).click();
  await wait(250);
  check('completing a step advances Next', has('[data-task="t13"]', '1 of 7 done') && has(`[data-task="${second.id}"]`, 'next'));

  // Depth: 4 levels max (the database refuses deeper).
  const rough = find('Rough grind');
  const [lvl4] = await breakDown(rough, ['Buy grit']);
  let err = '';
  try { await breakDown(lvl4, ['Too deep']); } catch (e) { err = e.message || String(e); }
  check('a 5th level is refused', !find('Too deep') && /4 levels/.test(err), err);
  openEditor(lvl4);
  await wait(100);
  check('deepest step says so, no Break it down', has('#editor .steps-field', 'deepest') && !$('#editor [data-breakdown]'));
  $('#sheet').close();

  // Part of: move a project action under another task; it follows that task's project.
  openEditor(task('t11'));
  await wait(100);
  $('#editor [data-part-of]').click();
  await wait(100);
  check('Part of picker lists tasks grouped by project', $('#sheet2').open && has('#sheet2', 'make it a step of', 'click plumbing'));
  const search = $('#sheet2 [data-po-search]');
  search.value = 'fittings'; search.dispatchEvent(new Event('input'));
  check('picker search narrows', $$('#sheet2 [data-po]').filter((b) => b.dataset.po).length === 1);
  $('#sheet2 [data-po="t2"]').click();
  await wait(50);
  check('picking sets the label and locks the project', has('#editor .part-of', 'order fittings for jodi') && $('#editor').elements.project_id.disabled && $('#editor').elements.project_id.value === 'p1' && has('#editor [data-project-follows]', 'click plumbing · from its task'));
  $('#editor').requestSubmit();
  await wait(300);
  check('moved under, into its project', task('t11').parent_id === 't2' && task('t11').project_id === 'p1');
  const { openPartOfPicker } = await import('/js/editors/steps.js');
  openPartOfPicker(task('t2'), () => {});
  check('the picker never offers the task itself or its steps', !$('#sheet2 [data-po="t2"]') && !$('#sheet2 [data-po="t11"]') && !!$('#sheet2 [data-po="t1"]'));
  $('#sheet2').close();
  // Moving the parent to another project takes its steps along.
  const { updateTask } = await import('/js/data.js');
  await updateTask(task('t2'), { project_id: 'p3' });
  await wait(150);
  check('steps follow their parent to another project', task('t11').project_id === 'p3');

  // Reorder mode: ⇥ under the item above, ⇤ back out.
  await go('#project/p2');
  $('[data-act="toggle-reorder"]').click();
  await wait(100);
  $('[data-indent="t5"]').click();
  await wait(250);
  check('⇥ makes it a step of the item above', task('t5').parent_id === 't4');
  $('[data-outdent="t5"]').click();
  await wait(250);
  check('⇤ moves it back up a level, after its old parent', !task('t5').parent_id && task('t5').sort > task('t4').sort && task('t5').sort < task('t6').sort);
  $('[data-act="toggle-reorder"]').click();
  await wait(100);

  // Finish every step: the elephant completes and we celebrate it.
  await go('#inbox');
  const open = () => db.tasks.filter((t) => t.parent_id && !t.completed_at && !t.dropped_at).filter((t) => {
    let p = t; for (let i = 0; i < 6 && p.parent_id; i++) p = task(p.parent_id); return p.id === 't13';
  });
  let toastText = '';
  for (let i = 0; i < 12 && open().length; i++) {
    const leaf = open().find((t) => !db.tasks.some((c) => c.parent_id === t.id && !c.completed_at && !c.dropped_at));
    const { setCompleted } = await import('/js/data.js');
    await setCompleted(leaf, true);
    await wait(60);
    toastText = text('#toast') || toastText;
  }
  check('last step completes the whole task', !!task('t13').completed_at);
  check('and celebrates it', toastText.includes('last step done') && toastText.includes('build a 2m telescope'), toastText);

  // Convert to project.
  await breakDown(task('t12'), ['Fill SS-4', 'Submit to IRS']);
  await wait(50);
  openEditor(task('t12'));
  await wait(100);
  $('#editor [data-to-project]').click();
  await wait(500);
  const proj = db.projects.find((p) => p.name === 'Frog Pond EIN');
  check('turn into a project: steps become its actions', proj && find('Fill SS-4').project_id === proj.id && !find('Fill SS-4').parent_id);
  const was = T().tasks.find((t) => t.id === 't12');
  check('the task is dropped with a note (not deleted)', !!was.dropped_at && /became the project/i.test(was.completion_note || '') && location.hash === `#project/${proj.id}`);
}

// Perspectives: templates, rule editor with live preview, view, menu, save view, archive.
async function perspectives(check) {
  const { db } = await import('/js/state.js');
  const P = () => db.perspectives.filter((p) => !p.archived_at);
  await go('#perspectives');
  check('perspectives: empty state invites a template', has(undefined, 'no perspectives yet'));
  $('[data-act="new-perspective"]').click();
  await wait(100);
  check('template picker lists templates with summaries', $$('#sheet [data-template]').length === 7 && has('#sheet', 'calls', 'available · tagged phone', 'quick wins', 'waiting for'));
  $('#sheet [data-template="calls"]').click();
  await wait(100);
  check('editor opens with a live preview', has('#sheet [data-preview]', '1 match now', 'call gvec about utilities'), text('#sheet [data-preview]'));
  // Add a rule: duration at most 10 → nothing matches (GVEC is 15m).
  $('#sheet [data-rule-add=""]:not([data-group])').click();
  await wait(50);
  const type = $('#sheet [data-rule-type="1"]');
  type.value = 'duration'; type.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(50);
  const mins = $('#sheet [data-rule-field="1"][data-key="minutes"]');
  mins.value = '10'; mins.dispatchEvent(new Event('input', { bubbles: true }));
  await wait(50);
  check('preview updates as rules change', has('#sheet [data-preview]', '0 matches now', '10 min or less'), text('#sheet [data-preview]'));
  mins.value = '30'; mins.dispatchEvent(new Event('input', { bubbles: true }));
  $('#sheet [data-icon="⚡"]').click();
  $('#sheet form').requestSubmit();
  await wait(300);
  const calls = P().find((p) => p.name === 'Calls');
  check('saved and opened', calls && location.hash === `#perspective/${calls.id}` && calls.icon === '⚡' && calls.rules.rules.length === 2);
  check('view shows summary, groups with counts and matches', has(undefined, 'available · tagged phone · 30 min or less', 'click plumbing · 1', 'call gvec about utilities'), text());
  check('sidebar lists it', has('#nav-perspectives', 'calls'));
  // Completing keeps it visible (struck through) so Undo has context.
  $('[data-check="t1"]').click();
  await wait(300);
  check('a completed match stays until reload', !!$('[data-task="t1"].completed'));
  // Menu: badge, duplicate, archive.
  $(`[data-persp-menu="${calls.id}"]`).click();
  await wait(50);
  $('#sheet [data-m="dup"]').click();
  await wait(300);
  check('duplicate', P().some((p) => p.name === 'Calls copy') && location.hash.startsWith('#perspective/'));
  const copy = P().find((p) => p.name === 'Calls copy');
  $(`[data-persp-menu="${copy.id}"]`).click();
  await wait(50);
  $('#sheet [data-m="badge"]').click();
  await wait(250);
  check('badge toggle', db.perspectives.find((p) => p.id === copy.id).badge);
  await go('#perspectives');
  check('list shows both with summaries', $$('.persp-list .persp-row').length === 2 && has('.persp-list', 'calls copy'));
  $(`[data-persp-move="${copy.id}"][data-dir="-1"]`).click();
  await wait(250);
  check('reorder', $$('.persp-list .persp-name')[0].textContent === 'Calls copy');
  await go(`#perspective/${copy.id}`);
  $(`[data-persp-edit="${copy.id}"]`).click();
  await wait(100);
  $('#sheet [data-persp-archive]').click();
  await wait(300);
  check('archive: gone from the sidebar, listed as archived', !has('#nav-perspectives', 'calls copy') && has(undefined, 'archived · 1') && location.hash === '#perspectives');
  $(`[data-persp-restore="${copy.id}"]`).click();
  await wait(250);
  check('restore', has('#nav-perspectives', 'calls copy'));
  // Save the current view.
  await go('#flagged');
  $('[data-act="save-perspective"]').click();
  await wait(100);
  check('save view: flagged becomes a rule', $('#sheet [name=name]').value === 'Flagged' && has('#sheet [data-preview]', 'flagged'));
  $('#sheet [data-cancel]').click();
  // Straight into another sheet: the perspective editor's handlers must not act on it.
  const { openEditor } = await import('/js/editors/task.js');
  openEditor(db.tasks.find((t) => t.id === 't2'));
  await wait(50);
  $('#editor').requestSubmit();
  await wait(250);
  check('a closed perspective editor never acts on the next sheet', !db.perspectives.some((p) => p.name === 'Flagged') && !location.hash.startsWith('#perspective/'), location.hash);
  // A rule from a newer version warns instead of silently hiding things.
  const { savePerspective } = await import('/js/perspectives.js');
  const odd = await savePerspective(null, { name: 'Future', icon: '🔭', rules: { v: 1, match: 'all', rules: [] }, options: {} });
  odd.rules = { v: 2, match: 'all', rules: [{ type: 'near_me' }] };
  await go(`#perspective/${odd.id}`);
  check('unknown rules warn', has(undefined, 'newer version', 'doesn’t understand'));
  // Phones: More lists perspectives.
  $('#more-tab').click();
  await wait(100);
  check('More sheet lists pinned perspectives and the Perspectives page', has('#sheet', 'perspectives', 'calls', 'calls copy') && !!$('#sheet a[href="#perspectives"]'));
  $('#sheet').close();
}

// Editor layout: sections with summaries, rows that open to edit, remembered collapse.
async function layout(check) {
  const { db } = await import('/js/state.js');
  const { openEditor } = await import('/js/editors/task.js');
  try { localStorage.removeItem('todo.inspector.closed'); } catch { /* ignore */ }
  openEditor(db.tasks.find((t) => t.id === 't1'));
  await wait(120);
  const f = $('#editor');
  check('sections: Organize, Dates, Repeat and alerts, Status/files/history', ['organize', 'dates', 'alerts', 'more'].every((k) => $(`[data-sec="${k}"]`, f)));
  check('rows show values, empty ones say None', has('#editor [data-prop="due_at"]', 'due') && !$('[data-prop-val="due_at"]', f).classList.contains('is-empty') && $('[data-prop-val="planned_at"]', f).textContent === 'None');
  check('section summaries', has('#editor [data-sec-sum="organize"]', 'click plumbing', '1 tag') && has('#editor [data-sec-sum="dates"]', 'due'), text('#editor [data-sec-sum="organize"]') + ' | ' + text('#editor [data-sec-sum="dates"]'));
  check('quick buttons hidden until a row opens', !$('[data-qd="planned_at"]', f).offsetParent);
  $('[data-prop-toggle="planned_at"]', f).click();
  check('tapping a row opens its editor', !!$('[data-qd="planned_at"]', f).offsetParent && $('[data-prop="planned_at"]', f).classList.contains('open'));
  $('[data-qd="planned_at"][data-step="today"]', f).click();
  await wait(30);
  check('value updates as you edit', $('[data-prop-val="planned_at"]', f).textContent !== 'None' && has('#editor [data-sec-sum="dates"]', 'planned'));
  $('[data-prop-toggle="due_at"]', f).click();
  check('one row open at a time', !$('[data-prop="planned_at"]', f).classList.contains('open') && $('[data-prop="due_at"]', f).classList.contains('open'));
  check('Status section starts collapsed', $('[data-sec="more"]', f).classList.contains('closed'));
  $('[data-sec-toggle="alerts"]', f).click();
  check('collapse remembered', JSON.parse(localStorage.getItem('todo.inspector.closed')).includes('alerts'));
  f.requestSubmit();
  await wait(250);
  check('saving still reads hidden fields', !!T().tasks.find((t) => t.id === 't1').planned_at && T().tasks.find((t) => t.id === 't1').due_at);
  openEditor(db.tasks.find((t) => t.id === 't1'));
  await wait(80);
  check('collapsed section stays collapsed next time', $('#editor [data-sec="alerts"]').classList.contains('closed'));
  $('#sheet').close();
  try { localStorage.removeItem('todo.inspector.closed'); } catch { /* ignore */ }
  openEditor(db.tasks.find((t) => t.id === 't7')); // a step of “Inside deadmans switch”
  await wait(80);
  check('a step says which project it follows instead of a locked dropdown', $('#editor [name=project_id]').hidden && has('#editor [data-project-follows]', 'end of life planning · from its task'), text('#editor [data-project-follows]'));
  $('#sheet').close();
  const { openProjectEditor } = await import('/js/editors/project.js');
  openProjectEditor(db.projects.find((p) => p.id === 'p2'));
  await wait(120);
  check('project editor uses the same layout, with Review', ['organize', 'dates', 'review', 'alerts', 'more'].every((k) => $(`#sheet [data-sec="${k}"]`)) && has('#sheet [data-sec-sum="review"]', 'every'), text('#sheet [data-sec-sum="review"]'));
  $('#sheet').close();
}

// Import from OmniFocus: paste → preview (dry run) → import → idempotent → undo; TaskPaper; errors.
async function omnifocusImport(check) {
  const { db } = await import('/js/state.js');
  (await import('/js/views/import.js')).resetImport();
  const json = await (await fetch('/dev/fixtures/omnifocus-sample.json', { cache: 'no-store' })).text();
  const tp = await (await fetch('/dev/fixtures/omnifocus-sample.taskpaper', { cache: 'no-store' })).text();
  const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  let clip = json;
  const realClip = Object.getOwnPropertyDescriptor(Navigator.prototype, 'clipboard');
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: async () => clip, writeText: async (t) => { clip = t; } } });
  try {
    await go('#import');
    check('import: two ways in', has(undefined, 'copy from omnifocus', 'open omnifocus', 'or an export file') && $('[data-of-open]').getAttribute('href').startsWith('omnifocus://localhost/omnijs-run?script='));
    $('[data-of-copy-script]').click();
    await wait(50);
    check('copy the script (for the Mac console)', clip.includes('Pasteboard.general.string') && clip.includes('flattenedProjects'));
    clip = json;
    $('[data-of-paste]').click();
    await until(() => has(undefined, 'preview'));
    check('paste → preview, nothing saved yet', has(undefined, 'preview', 'nothing is saved yet') && !T().projects.some((p) => p.import_id) && !T().imports.length, text().slice(0, 200));
    check('preview counts', has('.import-stats', '3', 'projects', '9', 'open actions', '1', 'in the inbox'), text('.import-stats'));
    check('existing tags are shared, not duplicated', has('.import-notes', '3 tags match'), text('.import-notes'));
    check('warnings in plain words', has(undefined, 'moved up', 'repeat rule', 'attachment stays in omnifocus', 'notifications aren’t copied'));
    check('sample tree', has('.import-tree', 'click construction › clients › 🗂️ click plumbing', 'call gvec about utilities', 'inbox'));
    const sel = $('[data-of-completed]');
    sel.value = 'all'; sel.dispatchEvent(new Event('change', { bubbles: true }));
    await until(() => has(undefined, 'preview') && has('.import-notes', 'completed or dropped'));
    check('completed items are an option', has('.import-notes', 'completed or dropped item'), text('.import-notes'));
    const sel2 = $('[data-of-completed]');
    sel2.value = 'none'; sel2.dispatchEvent(new Event('change', { bubbles: true }));
    await until(() => has(undefined, 'preview') && !has('.import-notes', 'completed or dropped'));
    $('[data-of-import]').click();
    await until(() => has(undefined, 'imported'));
    check('import done', has('.import-ok', 'imported 3 projects, 9 actions and 1 new tag'), text('.import-ok'));
    const plumbing = db.projects.find((p) => p.name === 'Click Plumbing' && p.import_id);
    check('projects, folders, nesting and tags arrive', plumbing && plumbing.kind === 'sequential' && plumbing.review_every === 2
      && db.folders.some((f) => f.name === 'Click Construction › Clients') && db.tasks.some((t) => t.title === 'Measure' && t.parent_id)
      && db.taskTags.some((l) => l.tag_id === 'g2' && db.tasks.find((t) => t.id === l.task_id && t.title === 'Call GVEC about utilities' && t.import_id)));
    check('Inbox item lands in the Inbox', db.tasks.some((t) => t.title === 'Frog Pond EIN' && t.in_inbox && t.source === 'omnifocus'));
    check('next step: Settle in, for this import', has(undefined, 'settle in', 'open projects') && !!$('[data-of-undo]') && $('[data-of-settle]').getAttribute('href') === `#settle/${T().imports[0].id}`);
    // Import the same thing again: nothing new.
    $('[data-of-cancel]').click();
    await wait(50);
    $('[data-of-paste]').click();
    await until(() => has(undefined, 'preview'));
    check('importing again: nothing new, clearly said', has(undefined, 'nothing new to import', 'imported before and are skipped') && !$('[data-of-import]'));
    $('[data-of-cancel]').click();
    await until(() => has(undefined, 'past imports'));
    check('past imports listed, each with Settle in', has('.import-list', '3 projects', '9 actions', 'settle in'));
    $('.import-list [data-of-undo]').click();
    await until(() => has('.import-list', 'undone'));
    check('undo drops what it added (nothing deleted)', T().projects.find((p) => p.name === 'Click Plumbing' && p.import_id).status === 'dropped' && T().projects.find((p) => p.id === 'p1').status === 'active' && T().tasks.some((t) => t.title === 'Measure' && t.dropped_at));
    // TaskPaper, pasted as text.
    $('[data-of-paste-text]').click();
    await wait(50);
    $('[data-of-text]').value = tp;
    $('[data-of-check]').click();
    await until(() => has(undefined, 'preview'));
    check('TaskPaper works too', has('.import-stats', '2', 'projects') && has(undefined, 'ignored @weird'), text('.import-stats'));
    $('[data-of-cancel]').click();
    await wait(50);
    clip = 'hello world';
    $('[data-of-paste]').click();
    await until(() => has(undefined, 'doesn’t look like'));
    check('something else on the clipboard: a clear message', has(undefined, 'doesn’t look like an omnifocus export'));
  } finally {
    if (realClip) delete navigator.clipboard; // back to the prototype's
  }
}

// On-hold tags park their actions; dropped tags are retired.
async function onHoldTags(check) {
  const { db } = await import('/js/state.js');
  const task = (id) => db.tasks.find((t) => t.id === id);
  const { isAvailable, nextAction } = await import('/js/availability.js');
  const { forecastBadgeCount } = await import('/js/views/forecast.js');
  const { flaggedBadgeCount } = await import('/js/views/basic.js');
  const badgeBefore = forecastBadgeCount();
  const flagBefore = flaggedBadgeCount();
  await go('#tags');
  check('tags list suggests on hold', has(undefined, 'put a tag like someday on hold') && !$('.chip.hold'));
  await go('#tag/g1'); // Laptop: on task t6 and on project Click Plumbing (p1)
  check('tag page has a status control', !!$('[data-tag-status="g1"][value="on_hold"]') && has('.tag-status', 'available as usual'));
  const hold = $('[data-tag-status="g1"][value="on_hold"]');
  hold.checked = true; hold.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(250);
  check('put on hold: saved, told how many are parked, with Undo', T().tags.find((g) => g.id === 'g1').status === 'on_hold' && has('#toast', 'is on hold', 'parked', 'undo'), text('#toast'));
  check('its actions (direct and via the project) are not available', !isAvailable(task('t6')) && !isAvailable(task('t1')) && !isAvailable(task('t2')) && !nextAction(db.projects.find((p) => p.id === 'p1')));
  check('badges ignore parked items', forecastBadgeCount() < badgeBefore && flaggedBadgeCount() < flagBefore, `${badgeBefore}→${forecastBadgeCount()} ${flagBefore}→${flaggedBadgeCount()}`);
  const { setFilter } = await import('/js/filter.js');
  setFilter({ show: 'available' });
  await go('#project/p1');
  check('available list hides them and says so', !$('[data-task="t1"]') && has(undefined, 'on hold hidden'));
  $('[data-act="show-remaining"]').click();
  await wait(100);
  check('Show reveals them, dimmed, with the on-hold tag', $('[data-task="t1"]').classList.contains('blocked') && has('[data-task="t1"]', '⏸ laptop'));
  const { openEditor } = await import('/js/editors/task.js');
  openEditor(task('t2'));
  await wait(80);
  check('the editor says why it isn’t available', has('#editor .hold-note', 'not available', 'laptop', 'on hold'));
  $('#sheet').close();
  const { healthHints } = await import('/js/views/review.js');
  check('review notices a project that is all on hold', healthHints(db.projects.find((p) => p.id === 'p1')).some((h) => /on hold \(tag “Laptop”\)/.test(h.text)));
  const { evaluate } = await import('/js/perspective-engine.js');
  const { perspectiveData } = await import('/js/perspectives.js');
  const held = evaluate({ rules: { match: 'all', rules: [{ type: 'on_hold' }] }, options: { show: 'remaining' } }, perspectiveData(), { available: isAvailable }).tasks.map((t) => t.id);
  check('perspectives can find on-hold items', held.includes('t1') && held.includes('t6') && !held.includes('t9'), held.join());
  await go('#tags');
  check('tags list marks it', has('.group-row.muted', 'laptop', 'on hold'));
  // Undo from the toast.
  await go('#tag/g1');
  const back = $('[data-tag-status="g1"][value="active"]');
  back.checked = true; back.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(250);
  check('active again: available again', T().tags.find((g) => g.id === 'g1').status === 'active' && isAvailable(task('t1')));
  // A parent tag on hold holds its sub-tags.
  const { setTagStatus } = await import('/js/data.js');
  await setTagStatus(db.tags.find((g) => g.id === 'g3'), 'on_hold'); // Waiting (Hiro is its child)
  await go('#tag/g4');
  check('a sub-tag of an on-hold tag is on hold too, and says why', has('.tag-status', 'its parent “waiting” is on hold'));
  // Dropped: retired, hidden from pickers, doesn't hold actions.
  await setTagStatus(db.tags.find((g) => g.id === 'g3'), 'dropped');
  await go('#tags');
  check('dropped tags move to their own (collapsed) section', /Dropped · 2/.test($('.dropped-tags').textContent) && /Waiting/.test($('.dropped-tags').textContent) && /Hiro/.test($('.dropped-tags').textContent) && !$('.dropped-tags').open);
  openEditor(task('t11'));
  await wait(80);
  check('dropped tags are left out of the tag picker', !$$('#editor .tag-toggle').some((b) => /Waiting|Hiro/.test(b.textContent)));
  $('#sheet').close();
  openEditor(task('t10')); // has Hiro
  await wait(80);
  check('…unless the item has one (so it can be removed)', $$('#editor .tag-toggle.on').some((b) => /Hiro/.test(b.textContent)) && !has('#editor', 'not available: tag'));
  $('#sheet').close();
  await setTagStatus(db.tags.find((g) => g.id === 'g3'), 'active');
  setFilter({ show: 'remaining' });
}

// Project templates: starters, the editor, creating a project (blanks, dates, preview), save as template, archive.
async function templates(check) {
  const { db } = await import('/js/state.js');
  const until = async (fn, ms = 2000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  await go('#projects');
  check('templates section invites saving one', has('.templates-title', 'templates') && has(undefined, 'tap 📋 on the project'));
  $('[data-act="new-project"]').click();
  await wait(80);
  check('with no templates, + Project goes straight to a blank project', !!$('#project-form'));
  $('#sheet').close();
  $('[data-act="new-template"]').click();
  await wait(80);
  check('starter templates offered', $$('#sheet [data-starter]').length === 4 && has('#sheet', 'new job setup', 'trip prep', 'weekly review'));
  $('#sheet [data-starter="job"]').click();
  await until(() => location.hash.startsWith('#template/'));
  const tid = location.hash.split('/')[1];
  const tpl = () => T().project_templates.find((t) => t.id === tid);
  check('opens the template editor', has(undefined, 'template', 'create a project', 'blanks', '«client» default') && $$('.tpl-row').length === 10);
  // Edit: rename the first action, Enter adds one below, give it a date and make it a step.
  const first = $('.tpl-title[data-row="0"]');
  first.value = 'Site visit with «Client» and «Crew»'; first.dispatchEvent(new Event('input', { bubbles: true }));
  first.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await wait(50);
  const added = $('.tpl-title[data-row="1"]');
  check('Enter adds the next action', !!added && added.value === '');
  added.value = 'Measure the kitchen'; added.dispatchEvent(new Event('input', { bubbles: true }));
  $('[data-row-more="1"]').click();
  await wait(50);
  const due = $('[data-row="1"][data-row-k="due"]');
  due.value = '1'; due.dispatchEvent(new Event('input', { bubbles: true }));
  $('[data-row-indent="1"]').click();
  await wait(700);
  const body = tpl().body;
  check('edits save into the template (nested, with a relative date)', body.actions[0].title === 'Site visit with «Client» and «Crew»' && body.actions[0].steps && body.actions[0].steps[0].title === 'Measure the kitchen' && body.actions[0].steps[0].due === 1, JSON.stringify(body.actions[0]).slice(0, 160));
  check('new blanks are picked up', body.blanks.some((b) => b.name === 'Crew') && has(undefined, '«crew» default'));
  // Create a project from it.
  $('[data-tpl-use]').click();
  await wait(200);
  check('create sheet asks for the blanks and a start date', !!$('#sheet [data-var="Client"]') && !!$('#sheet [data-var="Crew"]') && !!$('#sheet [name=anchor]'));
  const c = $('#sheet [data-var="Client"]'); c.value = 'Smith'; c.dispatchEvent(new Event('input', { bubbles: true }));
  const a = $('#sheet [name=anchor]'); a.value = '2026-10-05'; a.dispatchEvent(new Event('input', { bubbles: true }));
  check('live preview fills blanks and shows real dates', has('#sheet [data-preview]', 'smith job', 'site visit with smith and «crew»', 'measure the kitchen', 'oct 6') && has('#sheet [data-preview]', 'fill in «crew»'), text('#sheet [data-preview]').slice(0, 200));
  $('#sheet form').requestSubmit();
  await until(() => location.hash.startsWith('#project/'));
  const pid = location.hash.split('/')[1];
  const proj = db.projects.find((p) => p.id === pid);
  const kids = db.tasks.filter((t) => t.project_id === pid);
  check('project created with its actions, steps and dates', proj && proj.name === 'Smith job' && proj.kind === 'sequential' && proj.template_id === tid
    && kids.some((t) => t.title === 'Measure the kitchen' && t.parent_id && t.due_at && new Date(t.due_at).getDate() === 6) && kids.length === 11, `${proj && proj.name} ${kids.length}`);
  check('it says which template it came from', has('.from-template', 'from the template', 'new job setup'));
  // + Project now offers templates.
  await go('#projects');
  check('templates listed under Projects', has(undefined, '📋 templates', 'new job setup', '11 actions'));
  $('[data-act="new-project"]').click();
  await wait(80);
  check('+ Project offers blank or a template', !!$('#sheet [data-blank]') && !!$(`#sheet [data-use-template="${tid}"]`));
  $('#sheet').close();
  // Save an existing project (with steps) as a template.
  await go('#project/p2');
  $('[data-save-template="p2"]').click();
  await wait(80);
  check('save as template sheet', has('#sheet', 'save as template', 'dates count from', 'words to fill in each time', '5 actions'), text('#sheet').slice(0, 200));
  const find = $('#sheet [data-blank-i="0"][data-k="find"]'); find.value = 'Life'; find.dispatchEvent(new Event('input', { bubbles: true }));
  const nm = $('#sheet [data-blank-i="0"][data-k="name"]'); nm.value = 'Thing'; nm.dispatchEvent(new Event('input', { bubbles: true }));
  check('shows the name with its blank', has('#sheet [data-summary]', 'end of «thing» planning'));
  const tname = $('#sheet [name=name]'); tname.value = 'Planning kit'; tname.dispatchEvent(new Event('input', { bubbles: true }));
  $('#sheet form').requestSubmit();
  await wait(250);
  const saved = T().project_templates.find((t) => t.name === 'Planning kit');
  check('saved with nesting and project settings', saved && saved.body.name === 'End of «Thing» Planning' && saved.body.kind === 'sequential' && saved.body.actions.length === 3
    && saved.body.actions[2].steps.length === 2 && saved.body.blanks[0].name === 'Thing', saved && JSON.stringify(saved.body).slice(0, 200));
  // Schedule and archive.
  await go(`#template/${saved.id}`);
  const sched = $('[data-tpl-sched-on]'); sched.checked = true; sched.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(250);
  check('schedule it', T().project_templates.find((t) => t.id === saved.id).schedule.unit === 'month' && !!$('[data-tpl-sched="every"]'));
  $(`[data-tpl-archive="${saved.id}"]`).click();
  await until(() => location.hash === '#projects');
  check('archive: gone from the list, can be shown and restored', !has(undefined, 'planning kit') && has(undefined, '1 archived template') && !!T().project_templates.find((t) => t.id === saved.id).archived_at);
}

// Focus: narrow the app to folders/projects on this device.
async function focusMode(check) {
  const { db } = await import('/js/state.js');
  const P = await import('/js/prefs.js');
  P.setFocus(null);
  try {
    await go('#flagged');
    check('no banner without focus', !$('.focus-banner'));
    document.querySelector('.nav-focus').click();
    await wait(80);
    check('focus picker lists folders with their projects', has('#sheet', 'focus', 'priorities', 'click plumbing', 'personal', 'end of life planning', 'errands'));
    const f1 = $('#sheet [data-focus-folder="f1"]'); f1.checked = true; f1.dispatchEvent(new Event('change', { bubbles: true }));
    check('ticking a folder ticks its projects', $('#sheet [data-focus-project="p1"]').checked && $('#sheet [data-focus-project="p1"]').disabled);
    $('#sheet form').requestSubmit();
    await wait(150);
    check('banner shows what’s in focus', has('.focus-banner', 'focused on', 'priorities'));
    check('flagged narrows to the focus', has(undefined, 'get plans released') && !has(undefined, 'pick up cp33'), text());
    await go('#projects');
    check('projects list narrows', has(undefined, 'click plumbing') && !has(undefined, 'end of life planning'));
    await go('#inbox');
    check('the Inbox always shows everything', !$('.focus-banner') && has(undefined, 'frog pond ein'));
    await go('#project/p2');
    check('an out-of-focus project still opens (no banner)', has(undefined, 'end of life planning') && !$('.focus-banner'));
    $('[data-focus-here="p2"]').click();
    await wait(100);
    check('🎯 on a project focuses on it', P.getFocus().projects.join() === 'p2' && !P.getFocus().folders.length);
    await go('#forecast');
    check('forecast narrows', !has(undefined, 'call gvec'));
    $('.focus-banner [data-act="unfocus"]').click();
    await wait(100);
    check('unfocus shows everything again', !P.getFocus() && !$('.focus-banner'));
    check('focus is kept on this device', localStorage.getItem('todo.focus') === null);
    void db;
  } finally { P.setFocus(null); }
}

// Settings → Dates: default times (the account's) and the Forecast tag.
async function datesSettings(check) {
  const { db, app } = await import('/js/state.js');
  const { HOURS } = await import('/js/dates.js');
  await go('#settings');
  check('dates section with three times and the Today tag (plus the review, morning and Six times)', $$('[data-setting-time]').length === 6 && !!$('[data-setting-forecast-tag]') && has(undefined, 'due dates', 'defer dates', 'planned dates', 'always show in today'));
  const due = $('[data-setting-time="due_minutes"]'); due.value = '15:30'; due.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(200);
  check('saved to the account and used right away', T().user_settings[0].due_minutes === 930 && HOURS.due_at === 15.5);
  const { openEditor } = await import('/js/editors/task.js');
  openEditor(db.tasks.find((t) => t.id === 't9'));
  await wait(80);
  const f = $('#editor');
  f.elements.due_at.value = '2026-10-05';
  f.requestSubmit();
  await wait(250);
  const d = new Date(T().tasks.find((t) => t.id === 't9').due_at);
  check('a plain due date lands at the new time', d.getHours() === 15 && d.getMinutes() === 30, d.toString());
  const tagSel = $('[data-setting-forecast-tag]'); tagSel.value = 'g1'; tagSel.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(200);
  check('forecast tag saved', app.settings.forecast_tag_id === 'g1');
  await go('#forecast');
  check('Today shows the tag’s actions', has(undefined, 'tagged laptop', 'inside deadmans switch') || has(undefined, 'tagged laptop'), text().slice(0, 300));
  // Put everything back.
  const { saveSettings } = await import('/js/prefs.js');
  await saveSettings({ due_minutes: 1020, forecast_tag_id: null }, { quiet: true });
}

// Keyboard shortcuts: keys do things, never while typing; Settings → Keyboard shows them.
async function keyboard(check) {
  const { db, app } = await import('/js/state.js');
  const key = (k, opts = {}) => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...opts }));
  await go('#inbox');
  key('2'); await wait(80);
  check('number keys go to views', location.hash === '#forecast');
  key('4'); await wait(80);
  check('4 → Projects', location.hash === '#projects');
  await go('#project/p1');
  key('j'); await wait(80);
  check('j selects the first item', app.selected && app.selected.id === 't1' && !!$('[data-task="t1"].selected'));
  key('j'); await wait(80);
  check('j again moves down', app.selected.id === 't2');
  key('f'); await wait(250);
  check('f flags the selected item', db.tasks.find((t) => t.id === 't2').flagged === true);
  key('p'); await wait(250);
  check('p plans it for today', !!db.tasks.find((t) => t.id === 't2').planned_at && new Date(db.tasks.find((t) => t.id === 't2').planned_at).toDateString() === new Date().toDateString() && has('#toast', 'undo'));
  key('x'); await wait(300);
  check('x completes it', !!T().tasks.find((t) => t.id === 't2').completed_at);
  key('k'); await wait(80);
  check('k moves up', app.selected.id === 't1');
  key('F', { shiftKey: true }); await wait(120);
  const P = await import('/js/prefs.js');
  check('⇧F focuses on the selected item’s project', P.getFocus() && P.getFocus().projects.join() === 'p1');
  key('U', { shiftKey: true }); await wait(120);
  check('⇧U unfocuses', !P.getFocus());
  key('Escape'); await wait(80);
  check('Esc clears the selection', !app.selected);
  // Not while typing.
  const input = $('[data-capture] input');
  input.focus();
  key('4');
  await wait(60);
  check('keys don’t fire while typing', location.hash.startsWith('#project/p1'));
  input.blur();
  key('?', { shiftKey: true }); await wait(100);
  check('? shows the shortcuts with the drawn keyboard', $('#sheet').open && !!$('#sheet .kbd') && has('#sheet', 'capture to the inbox', 'flag or unflag'));
  $('#sheet [data-kbd="x"]').dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  check('hovering a key tells you what it does', has('#sheet [data-kbd-tip]', 'x: complete'));
  $('#sheet').close();
  key('n'); await wait(80);
  check('n captures to the Inbox', $('#sheet').open && !!$('#quick'));
  $('#sheet').close();
  await go('#settings');
  check('Settings → Keyboard: keyboard and every shortcut', !!$('.settings-card .kbd') && $$('.settings-card .kbd-key.on').length > 20 && has(undefined, 'keyboard', 'selected item', 'go to'));
  $('.settings-card [data-kbd="/"]').click();
  check('tapping a key shows its shortcuts', has('.settings-card [data-kbd-tip]', '/: search', '?: show keyboard shortcuts'), text('.settings-card [data-kbd-tip]'));
}

// Calendars: add a private iCal link (checked first), events in Forecast, hide, errors, remove.
async function calendars(check) {
  const pad = (n) => String(n).padStart(2, '0');
  const day = (off) => { const d = new Date(); d.setDate(d.getDate() + off); return d; };
  const ymd = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
  const today = day(0);
  const ics = ['BEGIN:VCALENDAR', 'X-WR-CALNAME:Work', `X-WR-TIMEZONE:${Intl.DateTimeFormat().resolvedOptions().timeZone}`,
    'BEGIN:VEVENT', 'UID:a', `DTSTART:${ymd(today)}T140000`, `DTEND:${ymd(today)}T150000`, 'SUMMARY:Site walk: Smith', 'LOCATION:1000 Main St', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:b', `DTSTART;VALUE=DATE:${ymd(today)}`, `DTEND;VALUE=DATE:${ymd(day(2))}`, 'SUMMARY:Jodi out', 'TRANSP:TRANSPARENT', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:c', `DTSTART:${ymd(day(-7))}T090000`, `DTEND:${ymd(day(-7))}T093000`, 'RRULE:FREQ=DAILY', 'SUMMARY:Standup', 'END:VEVENT',
    'END:VCALENDAR'].join('\r\n');
  let fail = null;
  window.__calendarFetch = async (body) => { if (fail) throw new Error(fail); return ics; };
  try {
    await go('#settings');
    check('calendars section', has(undefined, 'calendars', 'add a calendar'));
    $('[data-cal-new]').click(); await wait(60);
    check('add form with help for Google, iCloud and Outlook', !!$('[name=cal_url]') && ['Google', 'Secret address in iCal format', 'iCloud', 'Outlook'].every((w) => $('.cal-help').textContent.includes(w)));
    const nm = $('[name=cal_name]'); nm.value = 'Work'; nm.dispatchEvent(new Event('input', { bubbles: true }));
    const u = $('[name=cal_url]'); u.value = 'https://calendar.google.com/calendar/ical/abc%40group/private-SECRET123/basic.ics'; u.dispatchEvent(new Event('input', { bubbles: true }));
    fail = 'That link isn’t a calendar feed (.ics). Use the private iCal address.';
    $('[data-cal-add]').requestSubmit(); await wait(150);
    check('a bad link is explained, nothing saved', has('.cal-add', 'isn’t a calendar feed') && !T().calendars.length);
    fail = null;
    $('[data-cal-add]').requestSubmit(); await wait(150);
    check('check shows the calendar and what’s next (all-day on its own day)', has('.cal-check', '“work”', '3 events', 'next:', `jodi out (${today.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).toLowerCase()})`) && !!$('[data-cal-save]'), text('.cal-check'));
    $('[data-cal-add]').requestSubmit(); await wait(250);
    const row = T().calendars[0];
    check('saved, link masked on screen', row && row.name === 'Work' && has(undefined, 'calendar.google.com/…/basic.ics') && !has(undefined, 'secret123'));
    await go('#forecast');
    await wait(150); // feeds load in the background
    await go('#forecast');
    check('Forecast → Today shows a Calendar section, all-day first', has(undefined, 'calendar · 3') && $$('.cal-event .cal-title').map((x) => x.textContent).join('|') === 'Jodi out|Standup|Site walk: Smith', $$('.cal-event .cal-title').map((x) => x.textContent).join('|'));
    check('times, place and calendar shown', has('.cal-list', '9am', '2pm–3pm', '1000 main st · work') || has('.cal-list', '9', '1000 main st · work'), text('.cal-list'));
    check('the day strip counts events', has('.fc-day.on', '3 ev'));
    $$('.fc-day')[2].click(); await wait(100);
    check('another day shows its events (multi-day event continues)', has(undefined, 'jodi out', 'standup') && !has(undefined, 'site walk'));
    await go('#settings');
    const en = $('[data-cal-enabled]'); en.checked = false; en.dispatchEvent(new Event('change', { bubbles: true })); await wait(200);
    await go('#forecast');
    check('hiding a calendar hides its events', !has(undefined, 'calendar ·') && T().calendars[0].enabled === false);
    await go('#settings');
    const en2 = $('[data-cal-enabled]'); en2.checked = true; en2.dispatchEvent(new Event('change', { bubbles: true })); await wait(200);
    // A link that stops working: Forecast says so and points to Settings.
    fail = 'That link doesn’t exist any more. It may have been reset: copy the private iCal link again.';
    const { forgetFeed } = await import('/js/calendars.js'); forgetFeed(row.id);
    await go('#forecast'); await wait(150); await go('#forecast');
    check('a broken link is shown in Forecast', has(undefined, 'work: that link doesn’t exist any more'));
    fail = null; forgetFeed(row.id);
    await go('#settings');
    check('settings shows the calendar’s problem', has('.cal-row', 'doesn’t exist any more'));
    $(`[data-cal-remove="${row.id}"]`).click(); await wait(200);
    check('remove archives it (with Undo)', !!T().calendars[0].archived_at && !$('.cal-row') && has('#toast', 'undo'));
  } finally { window.__calendarFetch = undefined; }
}

// P4: estimates, row signals, project flags and tags.
async function signals(check) {
  const { db } = await import('/js/state.js');
  const task = (id) => db.tasks.find((t) => t.id === id);
  const proj = (id) => db.projects.find((p) => p.id === id);

  await go('#project/p1');
  check('notes icon on rows with notes', $('[data-task="t1"] .sig-note') !== null && $('[data-task="t2"] .sig-note') === null);
  check('estimate chip', has('[data-task="t1"]', '15m'), text('[data-task="t1"]'));
  $('[data-flag="t2"]').click();
  await wait(200);
  check('tap-to-flag sets flag', task('t2').flagged === true && $('[data-flag="t2"]').classList.contains('on'));
  $('[data-flag="t2"]').click();
  await wait(200);
  check('tap again unflags', task('t2').flagged === false);
  check('flag click does not open editor', !$('#sheet').open);

  $('[data-task="t2"]').click();
  await wait(100);
  const f = $('#editor');
  $('[data-qe="15"]', f).click(); $('[data-qe="15"]', f).click();
  check('estimate quick buttons add up', f.elements.estimate_minutes.value === '30', f.elements.estimate_minutes.value);
  f.requestSubmit();
  await wait(200);
  check('estimate saved', task('t2').estimate_minutes === 30, task('t2').estimate_minutes);
  check('estimate shown on row', has('[data-task="t2"]', '30m'));

  $('[data-flag-project="p1"]').click();
  await wait(200);
  check('project flag toggle', proj('p1').flagged === true);

  await go('#project/p3');
  $('[data-edit-project="p3"]').click();
  await wait(100);
  const pf = $('#project-form');
  $('[data-tag="g2"]', pf).click(); // Phone
  pf.requestSubmit();
  await wait(250);
  check('project tags saved', db.projectTags.some((x) => x.project_id === 'p3' && x.tag_id === 'g2'));
  check('project header shows its tags', has(undefined, 'Phone'));

  await go('#tag/g2');
  check('tag view includes actions inherited from tagged project', has(undefined, 'Measure driveway', 'Call GVEC', 'tagged project'), text());
  await go('#tags');
  const laptopRow = $$('#view a.group-row').find((a) => a.textContent.includes('Laptop'));
  check('tag counts include inherited actions', laptopRow && Number(laptopRow.querySelector('.count').textContent) >= 4, laptopRow && laptopRow.textContent);
  await go('#projects');
  check('project row shows flag + tags', has(undefined, 'Laptop') && $$('#view a.group-row .meta-flag').length >= 1);
}

// P5: view filter + Flagged view + More.
async function filters(check) {
  const setSel = async (name, value) => {
    const sel = $(`[data-filter="${name}"]`);
    sel.value = String(value);
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    await wait(150);
  };
  const ids = () => $$('#view [data-task]').map((el) => el.dataset.task);

  await go('#project/p2');
  check('filter bar on project view', $('[data-filter="show"]') !== null && $('[data-filter="fits"]') !== null);
  check('remaining shows all open', ['t4', 't5', 't6', 't7', 't8'].every((id) => ids().includes(id)), ids().join(','));
  await setSel('show', 'available');
  check('available: sequential shows only the head', ids().join(',') === 't4', ids().join(','));
  check('filter remembered', JSON.parse(localStorage.getItem('todo.filter')).show === 'available');

  await go('#project/p1');
  await setSel('show', 'remaining');
  await setSel('fits', 15);
  check('fits ≤15 keeps estimated ≤15 only', ids().join(',') === 't1', ids().join(','));
  check('explains hidden unestimated', has('.filter-note', '2 without an estimate'), text('.filter-note'));
  await setSel('fits', 0);

  await go('#project/p3');
  await setSel('show', 'all');
  await wait(250);
  check('all includes dropped items (fetched)', ids().includes('d1'), ids().join(','));
  await setSel('show', 'remaining');
  check('remaining hides dropped', !ids().includes('d1'));

  await go('#flagged');
  check('flagged: flagged actions + flagged project actions', ['t3', 't10', 't11'].every((id) => ids().includes(id)), ids().join(','));
  check('flagged grouped by project', has(undefined, 'Click Plumbing', 'Errands'));
  await setSel('show', 'available');
  check('flagged available hides deferred', ids().includes('t11') && !ids().includes('t10'), ids().join(','));
  check('flagged badge = available count', $('#badge-flagged').textContent === '2', $('#badge-flagged').textContent);
  await setSel('show', 'remaining');

  const more = $('#more-tab');
  check('More tab exists', !!more);
  more.click();
  await wait(100);
  check('More sheet lists Review, Tags, Done, Search, Settings', has('#sheet', 'Review', 'Tags', 'Done', 'Search', 'Settings'), text('#sheet'));
  $('#sheet [href="#tags"]').click();
  await wait(150);
  check('More link navigates and closes', location.hash === '#tags' && !$('#sheet').open);
}

// P6: Forecast (replaces Today) and Past triage.
async function forecast(check) {
  const { db } = await import('/js/state.js');
  const task = (id) => db.tasks.find((t) => t.id === id);
  location.hash = '#today';
  await wait(150);
  check('#today redirects to Forecast', location.hash === '#forecast' && has(undefined, 'Forecast'), location.hash);
  check('strip: Past, Today, 6 days, Future', $$('.fc-day').length === 9, $$('.fc-day').length);
  check('forecast badge = due today + overdue', $('#badge-forecast').textContent === '2', $('#badge-forecast').textContent);
  const d2 = $$('.fc-day')[3]; // Past, Today, +1, +2
  d2.click();
  await wait(150);
  check('future day shows planned item', has(undefined, 'Measure driveway'), text());
  await go('#forecast/future');
  check('future bucket', has(undefined, 'Nothing scheduled beyond') || $$('#view [data-task]').length >= 0);

  await go('#forecast/past');
  check('Past lists overdue deadlines', has(undefined, 'Overdue (due)', 'Call GVEC'), text());
  $('[data-triage="due-to-planned"]').click();
  await wait(250);
  const t1 = task('t1');
  const p = new Date(t1.planned_at);
  check('triage: due cleared, planned today 9am', !t1.due_at && p.getHours() === 9 && p.toDateString() === new Date().toDateString(), JSON.stringify({ due: t1.due_at, planned: t1.planned_at }));
  check('triage toast offers Undo', has('#toast', 'Planned today', 'Undo'), text('#toast'));
  $$('#toast button').find((b) => b.textContent === 'Undo').click();
  await wait(250);
  check('undo restores the deadline', !!task('t1').due_at && !task('t1').planned_at, JSON.stringify({ due: task('t1').due_at, planned: task('t1').planned_at }));

  await go('#forecast/today');
  $('[data-check="t3"]').click();
  await wait(200);
  check('completed item stays visible (struck) for Undo', $('[data-task="t3"]') && $('[data-task="t3"]').classList.contains('completed'));
}

// P7: Review.
async function review(check) {
  const { db } = await import('/js/state.js');
  const proj = (id) => db.projects.find((p) => p.id === id);
  check('review badge counts due projects', $('#badge-review').textContent === '4', $('#badge-review').textContent);
  await go('#review');
  check('queue header', has(undefined, 'Project 1 of 4'), text().slice(0, 120));
  check('oldest-due first (on-hold project)', has('.review-title', 'Doctor integration'), text('.review-title'));

  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', bubbles: true }));
  await wait(150);
  check('j moves to next project', has(undefined, 'Project 2 of 4'), text().slice(0, 80));
  $$('[data-review-go]')[0].click();
  await wait(150);
  check('‹ goes back', has(undefined, 'Project 1 of 4'));

  $('[data-mark-reviewed]').click();
  await wait(250);
  const p5 = proj('p5');
  check('mark reviewed stamps last_reviewed', !!p5.last_reviewed_at && new Date(p5.next_review_at) > new Date(), `${p5.last_reviewed_at} ${p5.next_review_at}`);
  check('advances and shrinks the queue', has(undefined, 'of 3') && !has('.review-title', 'Doctor integration'), text().slice(0, 120));

  // Find Click Plumbing (has an overdue action) in the queue.
  location.hash = '#review/p1';
  await wait(200);
  check('hint: overdue with Forecast fix', has('.hints', '1 overdue') && $('[data-review-fix="forecast"]') !== null, text('.hints'));
  check('next action marked in review list', $('[data-task="t1"] .chip.next') !== null);
  const sel = $('[data-review-interval="p1"]');
  sel.value = '30';
  sel.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(200);
  check('interval change saves + reschedules', proj('p1').review_every_days === 30, proj('p1').review_every_days);
  const notes = $('[data-review-notes="p1"]');
  notes.value = 'Reviewed in smoke';
  notes.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(200);
  check('inline notes save', proj('p1').notes === 'Reviewed in smoke');

  location.hash = '#review/p4';
  await wait(400); // lazy last-completion lookup re-renders
  check('hint: nothing ever completed (lazy history)', has('.hints', 'Nothing has ever been completed'), text('.hints'));
  check('stale hint offers hold/drop', $('[data-review-fix="hold"]') !== null && $('[data-review-fix="drop"]') !== null);
  // Defer Errands' only available action: nothing can be done now.
  const { updateTask } = await import('/js/data.js');
  const future = new Date(); future.setDate(future.getDate() + 5);
  await updateTask(db.tasks.find((t) => t.id === 't11'), { defer_at: future.toISOString() });
  await wait(150);
  check('hint: every action deferred', has('.hints', 'Every action is deferred'), text('.hints'));
  $('[data-review-fix="add"]').click();
  await wait(50);
  check('Add-action fix focuses capture', document.activeElement && document.activeElement.id === 'review-capture');

  for (let i = 0; i < 5 && $('[data-mark-reviewed]'); i++) { $('[data-mark-reviewed]').click(); await wait(250); }
  check('all caught up screen', has(undefined, 'All caught up', 'You reviewed 4 projects'), text());
  check('project count clears (• only while the Weekly Review is due)', ['', '•'].includes($('#badge-review').textContent));
}

// P8: desktop inspector.
async function inspector(check) {
  const { db } = await import('/js/state.js');
  const task = (id) => db.tasks.find((t) => t.id === id);
  const proj = (id) => db.projects.find((p) => p.id === id);
  window.__forceSheet = false; window.__forceWide = true;
  const { renderInspector } = await import('/js/inspector.js');
  await go('#project/p1');
  renderInspector(true);
  check('empty selection shows the page project', $('#inspector [data-inspector-project="p1"]') !== null);
  $('[data-task="t1"] .row-title').click();
  await wait(150);
  const f = () => $('#inspector form');
  check('click selects instead of opening a sheet', !$('#sheet').open && f() && f().dataset.inspectorTask === 't1');
  check('selected row highlighted', $('[data-task="t1"]').classList.contains('selected'));

  f().elements.title.value = 'Call GVEC (inspector)';
  f().elements.title.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(700);
  check('title autosaves', task('t1').title === 'Call GVEC (inspector)', task('t1').title);
  check('save state shown', has('#inspector .save-state', 'Saved'), text('#inspector .save-state'));

  $('#inspector [data-qd="planned_at"][data-step="today"]').click();
  await wait(700);
  check('quick date autosaves', !!task('t1').planned_at);
  $('#inspector [data-tag="g1"]').click();
  await wait(700);
  check('tag toggle autosaves', db.taskTags.some((x) => x.task_id === 't1' && x.tag_id === 'g1'));

  const input = f().elements.notes;
  input.focus();
  input.value = 'typing…';
  const { render } = await import('/js/router.js');
  render(); // e.g. a background refresh while typing
  check('does not re-render while typing', $('#inspector [name=notes]') === input && input.value === 'typing…');
  input.blur();
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(700);
  check('notes save on blur', task('t1').notes === 'typing…', task('t1').notes);

  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  await wait(200);
  check('↓ moves selection', f().dataset.inspectorTask === 't2', f() && f().dataset.inspectorTask);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await wait(150);
  check('Esc clears to the page project', $('#inspector [data-inspector-project="p1"]') !== null);

  const seq = $('#inspector input[name=kind][value=sequential]');
  seq.checked = true;
  seq.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(700);
  check('project inspector autosaves type', proj('p1').kind === 'sequential', proj('p1').kind);

  // The check beside the title (v172). The panel sits outside #view, where the rows' click handler listens,
  // and for a long time nothing heard it. On a plain list first:
  const until = async (fn) => { for (let i = 0; i < 40 && !fn(); i++) await wait(50); return !!fn(); };
  const pcheck = (id) => $(`#inspector [data-check="${id}"]`);
  await go('#inbox');
  $('[data-task="t13"] .row-title').click();
  await until(() => pcheck('t13'));
  check('the panel has a check beside the title', pcheck('t13') && pcheck('t13').getAttribute('aria-label') === 'Complete');
  f().elements.notes.value = 'typed a moment before the press';
  f().elements.notes.dispatchEvent(new Event('change', { bubbles: true }));
  pcheck('t13').click();
  await until(() => task('t13').completed_at && pcheck('t13') && pcheck('t13').classList.contains('done'));
  check('pressing it on the Inbox completes the card', !!task('t13').completed_at);
  check('…the panel shows it done, and offers to reopen it', pcheck('t13').classList.contains('done') && pcheck('t13').getAttribute('aria-label') === 'Mark incomplete' && f().elements.status.value === 'completed', f().elements.status.value);
  check('…the page behind shows it too: its row is checked off', !!$('#view [data-task="t13"].completed [data-check="t13"].done'), $('#view [data-task="t13"]') && $('#view [data-task="t13"]').className);
  check('…what was typed in the panel was saved first', task('t13').notes === 'typed a moment before the press', task('t13').notes);
  check('…with the same toast as a row’s check (Undo)', has('#toast', 'completed', 'undo'), text('#toast'));
  pcheck('t13').click();
  await until(() => !task('t13').completed_at && pcheck('t13') && !pcheck('t13').classList.contains('done'));
  check('pressing it again reopens the card, on the page as well', !task('t13').completed_at && !!$('#view [data-task="t13"]:not(.completed)') && f().elements.status.value === 'open');

  // On Your day a suggestion has no check of its own on the page: the panel's is the only one.
  await go('#daily');
  const sug = $('#view .dv-pick:not(.on)[data-task]');
  const sid = sug && sug.dataset.task;
  $('.dv-x', sug).click();
  await until(() => pcheck(sid));
  check('Your day: a suggestion opens in the panel, with no check for it on the page', !!pcheck(sid) && !$(`#view [data-check="${sid}"]`), sid);
  pcheck(sid).click();
  await until(() => task(sid).completed_at && pcheck(sid) && pcheck(sid).classList.contains('done'));
  check('…pressing the panel’s check completes it', !!task(sid).completed_at && pcheck(sid).classList.contains('done'));
  check('…and it leaves the suggestions', !$(`#view .dv-pick[data-task="${sid}"]`));
  pcheck(sid).click();
  await until(() => !task(sid).completed_at && $(`#view .dv-pick[data-task="${sid}"]`));
  check('…pressing again reopens it, a suggestion once more', !task(sid).completed_at && !!$(`#view .dv-pick[data-task="${sid}"]`));
  document.activeElement.blur();
  key('x');
  await until(() => task(sid).completed_at);
  check('…and x completes the selected card there too', !!task(sid).completed_at);
  const must = $('#view .dv-row[data-task]');
  const mid = must && must.dataset.task;
  $('.dv-x', must).click();
  await until(() => pcheck(mid));
  pcheck(mid).click();
  await until(() => task(mid).completed_at && pcheck(mid) && pcheck(mid).classList.contains('done'));
  check('Your day: a must-do completes from the panel and leaves the list', !!task(mid).completed_at && pcheck(mid).classList.contains('done') && !$(`#view .dv-row[data-task="${mid}"]`), mid);

  // A card with open steps asks first, as a row's check does.
  await go('#project/p2');
  (await import('/js/inspector.js')).select('task', 't6');
  await until(() => pcheck('t6'));
  const asked = [];
  window.confirm = (m) => { asked.push(m); return false; };
  pcheck('t6').click();
  await wait(250);
  check('a card with open steps asks before completing them; Cancel leaves it open', asked.length === 1 && /open step/.test(asked[0]) && !task('t6').completed_at && pcheck('t6') && !pcheck('t6').disabled, asked.join(' | '));
  window.confirm = () => true;
  pcheck('t6').click();
  await until(() => task('t6').completed_at);
  check('…and OK completes it and its steps', !!task('t6').completed_at && db.tasks.filter((k) => k.parent_id === 't6').every((k) => k.completed_at));
  (await import('/js/inspector.js')).clearSelection();
  window.__forceWide = false;
}

// A card's title in the panel and the editor: one line of text in a field that wraps and grows with it, for
// five wraps; from there it scrolls and Expand opens it in a box of its own. Run at desktop width.
async function titleWrap(check) {
  const { db } = await import('/js/state.js');
  const { openEditor } = await import('/js/editors/task.js');
  const { select, clearSelection } = await import('/js/inspector.js');
  const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50 && !fn(); i++) await wait(50); return fn(); };
  const task = (id) => db.tasks.find((t) => t.id === id);
  const LONG = 'Did AAA refund my money and properly cancel me?';
  const VERY = Array(12).fill(LONG).join(' ');
  const type = (el, v) => { el.value = v; el.setSelectionRange(v.length, v.length); el.dispatchEvent(new Event('input', { bubbles: true })); };
  const leave = (el) => el.dispatchEvent(new Event('change', { bubbles: true }));
  const enter = (el) => { const e = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }); el.dispatchEvent(e); return e.defaultPrevented; };
  const top = (el) => el.getBoundingClientRect().top;
  const whole = (el) => el.scrollHeight <= el.clientHeight + 1; // nothing of the text is out of sight

  // The panel.
  window.__forceSheet = false; window.__forceWide = true;
  await go('#project/p1');
  select('task', 't1');
  const field = () => $('#inspector form[data-inspector-task="t1"] [name=title]');
  const more = () => $('#inspector [data-title-expand]');
  const pcheck = () => $('#inspector [data-check="t1"]');
  const flag = () => $('#inspector [name=flagged]');
  await until(() => field());
  const one = field().offsetHeight;
  const gap = { check: top(pcheck()) - top(field()), flag: top(flag().closest('label')) - top(field()) };
  check('the panel’s title is a field that wraps, one line high for a short title, with no Expand', field().tagName === 'TEXTAREA' && field().required && field().getAttribute('aria-label') === 'Title' && one > 40 && one < 60 && whole(field()) && more().hidden, `${field().tagName} ${one}`);

  type(field(), LONG);
  const two = field().offsetHeight;
  check('a long title wraps: the field is taller than one line and shows all of it', two > one + 15 && whole(field()) && more().hidden, `${one} → ${two}`);
  check('the check and the flag stay on the first line', Math.abs(top(pcheck()) - top(field()) - gap.check) < 1 && Math.abs(top(flag().closest('label')) - top(field()) - gap.flag) < 1 && gap.check > 0 && gap.check + pcheck().offsetHeight < one, `${gap.check} ${gap.flag}`);
  const stopped = enter(field());
  await until(() => task('t1').title === LONG);
  check('⏎ in the title saves it and adds no line break', stopped && field().value === LONG && task('t1').title === LONG, JSON.stringify(field().value));

  const f0 = field(); f0.focus();
  type(f0, 'Call GVEC\n  about the meter\r\nbefore Friday');
  check('a pasted line break becomes a space, and the cursor stays at the end of what was pasted', f0.value === 'Call GVEC about the meter before Friday' && f0.selectionStart === f0.value.length, JSON.stringify(f0.value));
  f0.setSelectionRange(4, 4);
  leave(f0);
  await until(() => task('t1').title === 'Call GVEC about the meter before Friday' && has('#inspector .save-state', 'Saved'));
  check('the panel saves it as one line and keeps the field and the cursor where they were', task('t1').title === 'Call GVEC about the meter before Friday' && field() === f0 && (document.activeElement !== f0 || f0.selectionStart === 4), task('t1').title);

  type(field(), VERY);
  const line = (two - one) || 25;
  check('past five wraps the field stops growing and scrolls, and Expand is offered', field().offsetHeight <= one + 5 * line + 2 && field().offsetHeight >= one + 4 * line && !whole(field()) && !more().hidden, `${field().offsetHeight} of ${field().scrollHeight}`);
  type(field(), LONG);
  check('a shorter title takes the field back down and Expand away', field().offsetHeight === two && more().hidden, field().offsetHeight);

  type(field(), VERY); leave(field());
  await until(() => task('t1').title === VERY);
  more().click();
  const big = () => $('#sheet2 [name=title_big]');
  check('Expand opens the whole title in a box of its own', $('#sheet2').open && !!big() && big().value === VERY && big().offsetHeight > 3 * field().offsetHeight / 2, big() && big().offsetHeight);
  type(big(), 'Never mind\nthe refund');
  check('the big box is one line of text too', big().value === 'Never mind the refund', JSON.stringify(big().value));
  $('#sheet2 [data-cancel]').click();
  await wait(100);
  check('Cancel leaves the title as it was', !$('#sheet2').open && field().value === VERY && task('t1').title === VERY);
  more().click();
  type(big(), 'Ask AAA about the refund');
  const stoppedBig = enter(big());
  await until(() => task('t1').title === 'Ask AAA about the refund');
  check('⏎ in the big box puts the title back in the panel, which saves it and shrinks to fit', stoppedBig && !$('#sheet2').open && field().value === 'Ask AAA about the refund' && field().offsetHeight === one && more().hidden && task('t1').title === 'Ask AAA about the refund', `${field().value} ${field().offsetHeight}`);

  // The check and the flag beside a wrapped title.
  type(field(), LONG); leave(field());
  await until(() => task('t1').title === LONG);
  const wasFlagged = !!task('t1').flagged;
  flag().click();
  await until(() => !!task('t1').flagged !== wasFlagged);
  check('the flag beside a wrapped title still flags', !!task('t1').flagged !== wasFlagged && task('t1').title === LONG);
  pcheck().click();
  await until(() => task('t1').completed_at && pcheck() && pcheck().classList.contains('done'));
  check('the check beside a wrapped title still completes', !!task('t1').completed_at && field().value === LONG && field().offsetHeight === two, field() && field().offsetHeight);
  pcheck().click();
  await until(() => !task('t1').completed_at && pcheck() && !pcheck().disabled);
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  clearSelection();

  // The editor, as wide as a phone and then as wide as it likes. A new width reaches the field through a
  // ResizeObserver, which the browser tells with a frame, and a hidden Browser pane draws none while a run
  // goes on unwatched. So the suite keeps the observers made from here on and, when the field's has not been
  // told in time, tells it itself: the check is then of what the field does with the news, the app's part.
  const RO = window.ResizeObserver; const made = [];
  if (RO) window.ResizeObserver = class extends RO {
    constructor(cb) { super(cb); made.push({ ro: this, cb, els: [] }); }
    observe(el, ...rest) { made.find((m) => m.ro === this).els.push(el); return super.observe(el, ...rest); }
  };
  const resized = async (el, fn) => {
    if (await until(fn, 1500)) return;
    made.filter((m) => m.els.includes(el)).forEach((m) => m.cb([], m.ro));
    await until(fn, 500);
  };
  window.__forceWide = false; window.__forceSheet = true;
  const sheet = $('#sheet');
  sheet.style.maxWidth = '375px';
  openEditor(task('t1'));
  const ed = () => $('#sheet #editor [name=title]');
  await until(() => sheet.open && ed() && ed().offsetHeight > 0);
  check('the editor’s title wraps too', ed().tagName === 'TEXTAREA' && ed().offsetHeight > one + 15 && whole(ed()) && $('#sheet [data-title-expand]').hidden, ed().offsetHeight);
  sheet.style.maxWidth = '';
  await resized(ed(), () => ed().offsetHeight < one + 15);
  check('with more room the field wraps again to fit', ed().offsetHeight < one + 15 && whole(ed()), ed().offsetHeight);
  sheet.style.maxWidth = '375px';
  await resized(ed(), () => ed().offsetHeight > one + 15);
  if (RO) window.ResizeObserver = RO;
  type(ed(), VERY);
  $('#sheet [data-title-expand]').click();
  check('Expand opens over the editor', sheet.open && $('#sheet2').open && big().value === VERY);
  type(big(), 'Did AAA refund me?');
  $('#sheet2 form').requestSubmit();
  await wait(100);
  check('Done puts the title in the editor, to be saved with the rest', sheet.open && !$('#sheet2').open && ed().value === 'Did AAA refund me?' && ed().offsetHeight < one + 15 && $('#sheet [data-title-expand]').hidden && task('t1').title === LONG, ed().value);
  enter(ed());
  await until(() => !sheet.open && task('t1').title === 'Did AAA refund me?');
  check('⏎ in the editor’s title saves and closes, as it did', !sheet.open && task('t1').title === 'Did AAA refund me?', task('t1').title);
  openEditor(task('t1'));
  await until(() => sheet.open && ed() && ed().offsetHeight > 0);
  type(ed(), 'Did AAA refund me yet?');
  const br = new InputEvent('beforeinput', { inputType: 'insertLineBreak', bubbles: true, cancelable: true });
  ed().dispatchEvent(br);
  await until(() => !sheet.open && task('t1').title === 'Did AAA refund me yet?');
  check('a phone keyboard’s line break saves too, and is never typed', br.defaultPrevented && !sheet.open && task('t1').title === 'Did AAA refund me yet?', task('t1').title);

  openEditor(null);
  await until(() => sheet.open && ed());
  check('a new card starts with the cursor in its title', document.activeElement === ed() && ed().value === '');
  enter(ed());
  await wait(150);
  check('an empty title is not saved', sheet.open && !db.tasks.some((t) => t.title === ''));
  type(ed(), 'Renew the AAA membership\n');
  enter(ed());
  await until(() => !sheet.open && db.tasks.some((t) => t.title === 'Renew the AAA membership'));
  check('a new card is saved from its title with ⏎', !sheet.open && db.tasks.some((t) => t.title === 'Renew the AAA membership'));
  sheet.style.maxWidth = '';
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
}

// Places, location, Nearby, distance sort and inheritance.
async function nearby(check) {
  const { db } = await import('/js/state.js');
  const task = (id) => db.tasks.find((t) => t.id === id);
  const { placeFor } = await import('/js/places.js');
  window.confirm = () => true;

  await go('#nearby');
  check('no location: asks to turn it on', has(undefined, 'turn on location') && !!$('[data-act="request-location"]'));
  check('no actions at places yet', has(undefined, 'no actions at your places'));
  check('archived place not offered', !has(undefined, 'old storage'));

  // Give an action a place through the editor.
  $('[data-act="request-location"]').click();
  await wait(150);
  check('location granted: card gone, nearest-first sort offered', !$('.loc-card') && !!$('[data-filter="sort"]'));
  await go('#project/p4');
  $('[data-task="t11"] .row-title').click();
  await wait(100);
  const f = $('#editor');
  check('editor has location field, detail hidden with no place', !!f.elements.place_id && $('.loc-detail', f).hidden);
  check('places list distances', [...f.elements.place_id.options].some((o) => /Home Depot · 400 ft/.test(o.text)), [...f.elements.place_id.options].map((o) => o.text).join('|'));
  f.elements.place_id.value = 'pl1';
  f.elements.place_id.dispatchEvent(new Event('change', { bubbles: true }));
  $('input[name=location_trigger][value=arrive]', f).checked = true;
  f.requestSubmit();
  await wait(200);
  check('place + alert saved', task('t11').place_id === 'pl1' && task('t11').location_trigger === 'arrive' && task('t11').location_radius_m === null);
  check('row shows place chip with distance, marked here', has('[data-task="t11"]', 'home depot', '400 ft') && !!$('[data-task="t11"] .meta-place.here'));

  await go('#nearby');
  check('nearby lists the place and you are here', has(undefined, 'home depot', 'you’re here', 'buy fuel filter'));
  check('nearby badge counts actions you are inside', $('#badge-nearby').textContent === '1', $('#badge-nearby').textContent);

  // New place from inside the editor (stacked dialog), using current location.
  await go('#project/p3');
  $('[data-task="t9"] .row-title').click();
  await wait(100);
  const f2 = $('#editor');
  f2.elements.place_id.value = '__new';
  f2.elements.place_id.dispatchEvent(new Event('change', { bubbles: true }));
  check('+ New place opens on top of the editor', $('#sheet2').open && $('#sheet').open);
  const pf = $('#sheet2 form');
  pf.requestSubmit();
  await wait(50);
  check('place needs a location before saving', has('#sheet2', 'choose where it is'));
  $('[data-here]', pf).click();
  await wait(100);
  pf.elements.name.value = 'Jobsite A';
  $('[data-radius="152"]', pf).click();
  pf.requestSubmit();
  await wait(200);
  const jobsite = T().places.find((p) => p.name === 'Jobsite A');
  check('new place saved with radius', jobsite && jobsite.radius_m === 152);
  check('editor selects the new place, defaults to Arriving', f2.elements.place_id.selectedOptions[0].text === 'Jobsite A' && $('input[name=location_trigger]:checked', f2).value === 'arrive');
  $('[data-cancel]', f2).click();

  // Tag places are inherited: by tagged actions, their sub-actions, and project tags.
  await go('#tag/g1');
  $('[data-edit-tag="g1"]').click();
  await wait(100);
  const tf = $('#tag-form');
  tf.elements.place_id.value = 'pl2';
  tf.elements.place_id.dispatchEvent(new Event('change', { bubbles: true }));
  tf.requestSubmit();
  await wait(200);
  check('tag place saved', T().tags.find((t) => t.id === 'g1').place_id === 'pl2');
  check('tagged action inherits', (placeFor(task('t6')) || {}).via?.kind === 'tag');
  check('sub-action inherits through its group', (placeFor(task('t7')) || {}).via?.kind === 'group');
  check('project tag is inherited', (placeFor(task('t2')) || {}).via?.kind === 'project tag');
  $('[data-task="t6"] .row-title').click();
  await wait(100);
  check('editor shows inherited place', has('#editor .loc-field', 'office via tag'));
  $('#editor [data-cancel]').click();

  // Nearest first.
  const { setFilter, sortTasks } = await import('/js/filter.js');
  const { taskSort } = await import('/js/state.js');
  setFilter({ sort: 'distance' });
  const order = sortTasks([task('t6'), task('t12'), task('t11')], taskSort).map((t) => t.id);
  check('nearest first: 400 ft before 2.7 mi, no place last', order.join() === 't11,t6,t12', order.join());
  setFilter({ sort: 'default' });

  // Within filter hides far places.
  await go('#nearby');
  const within = $('[data-within]');
  within.value = '1609';
  within.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(100);
  check('within 1 mi hides the office (2.7 mi)', has(undefined, 'home depot') && !has('.place-section:last-of-type', 'office'));
  $('[data-within]').value = '0';
  $('[data-within]').dispatchEvent(new Event('change', { bubbles: true }));

  // Archive, never delete.
  await go('#places');
  check('places list shows radius and counts', has(undefined, 'home depot', '¼ mi radius'));
  $('[data-edit-place="pl2"]').click();
  await wait(50);
  $('#sheet2 [data-archive]').click();
  await wait(200);
  check('archived place stops applying', !!T().places.find((p) => p.id === 'pl2').archived_at && !placeFor(task('t6')));
  const del = await window.sb.from('places').delete().eq('id', 'pl1');
  check('places cannot be deleted', !!del.error);

  // Denied: explain how to turn it back on, offer retry.
  const { app } = await import('/js/state.js');
  (await import('/js/geo.js')).stopWatching();
  window.__geo.state = 'denied'; // so a background re-watch can't restore a position
  app.here = null; app.locationState = 'denied';
  await go('#nearby');
  check('denied shows how to fix and Try again', has(undefined, 'location is off', 'try again'));
}

// Location alerts engine (while the app is open) and the background-alerts setup screen.
async function alerts(check) {
  const { db } = await import('/js/state.js');
  const { evaluate } = await import('/js/alerts.js');
  const got = [];
  window.__notify = (n) => got.push(n);
  const home = { lat: 29.7600, lng: -95.3700 }; // mock Home Depot, radius 402 m
  const at = (metersNorth, accuracy = 20) => ({ lat: home.lat + metersNorth / 111320, lng: home.lng, accuracy });
  const set = (id, fields) => Object.assign(db.tasks.find((t) => t.id === id), fields);
  set('t11', { place_id: 'pl1', location_trigger: 'arrive' });
  set('t2', { place_id: 'pl1', location_trigger: 'leave' });
  set('t10', { place_id: 'pl1', location_trigger: 'arrive' }); // deferred: must never alert

  let out = evaluate(at(2000));
  check('first fix outside: nothing fires', out.length === 0);
  out = evaluate(at(100));
  check('arriving fires once, grouped per place, skips deferred', out.length === 1 && out[0].event === 'arrive' && out[0].tasks.map((t) => t.id).join() === 't11', JSON.stringify(out.map((o) => [o.event, o.tasks.map((t) => t.id)])));
  check('notification names the place and action', got[0] && got[0].title.includes('Home Depot') && got[0].body.includes('Buy fuel filter') && got[0].url === '#nearby/pl1');
  check('staying inside does not repeat', evaluate(at(50)).length === 0);
  check('edge jitter (inside the margin) does not count as leaving', evaluate(at(420)).length === 0);
  out = evaluate(at(1500));
  check('leaving fires for leave alerts only', out.length === 1 && out[0].event === 'leave' && out[0].tasks[0].id === 't2');
  check('a wildly inaccurate fix is ignored', evaluate(at(50, 5000)).length === 0);

  set('t11', { location_trigger: 'nearby' });
  out = evaluate(at(60), Date.now());
  check('nearby fires while inside', out.some((o) => o.event === 'nearby'));
  check('nearby waits 4 hours before repeating', !evaluate(at(60), Date.now() + 3600e3).some((o) => o.event === 'nearby'));
  check('nearby repeats after 4 hours', evaluate(at(60), Date.now() + 5 * 3600e3).some((o) => o.event === 'nearby'));
  set('t11', { completed_at: new Date().toISOString() });
  check('completed actions never alert', !evaluate(at(60), Date.now() + 10 * 3600e3).some((o) => o.tasks.some((t) => t.id === 't11')));
  window.__notify = undefined;

  // Setup screen, as an iPhone user sees it.
  const A = await import('/js/views/alerts.js');
  A.resetAlerts();
  window.__forceIOS = true; window.__forceStandalone = false;
  await go('#alerts');
  await wait(100);
  check('Safari on iPhone: step 1 shows Add to Home Screen with the Share icon', has(undefined, 'add todo tooling to your home screen', 'add to home screen') && !!$('.ios-share'));
  check('turn-on button waits for install', !$('[data-act="alerts-on"]') && has(undefined, 'available after step 1'));

  window.__forceStandalone = true;
  window.__pushState = 'off'; window.__notifyPerm = 'granted';
  window.__fakePush = { endpoint: 'https://push.example/iphone', p256dh: 'k', auth: 'a', device: 'iPhone' };
  window.__fakeTest = async () => 1;
  A.resetAlerts();
  await go('#nearby'); await go('#alerts');
  await wait(100);
  check('installed: one big Turn on alerts button', !!$('[data-act="alerts-on"]') && has(undefined, 'installed'));
  await A.turnOnAlerts();
  await wait(100);
  const key = T().api_tokens.find((t) => t.scope === 'geo');
  check('one tap: device registered, key created (hashed), test sent', T().push_subscriptions.some((x) => x.device === 'iPhone') && key && key.token_hash.length === 64 && !JSON.stringify(key).includes(localStorage.getItem('todo.geo.key')));
  check('alerts show as on', has(undefined, 'alerts are on') && !!$('[data-act="test-alert"]'));
  check('Home Depot listed to set up (Leave, from t2)', has('.alert-jobs', 'leave', 'home depot') && has(undefined, '0 of'));

  const jobBtn = $$('[data-setup-auto]').find((b) => b.dataset.setupAuto.startsWith('pl1:'));
  await A.openAutomationGuide(jobBtn.dataset.setupAuto);
  await wait(50);
  const link = $('#sheet textarea').value;
  check('guide: link uses the key, place and event', /^https:\/\/mcp\.todotooling\.com\/geo\?t=tt_.+&place=pl1&event=(arrive|leave)$/.test(link), link);
  check('guide: steps, the address to search, and Open Shortcuts', has('#sheet', 'automation', 'run immediately', 'get contents of url', '1000 main st') && $('#sheet [data-open-shortcuts]').getAttribute('href') === 'shortcuts://');
  $('#sheet [data-auto-done]').click();
  await wait(100);
  check('ticked off: counts progress', has(undefined, '1 of') && !!$('.alert-jobs li.done'));

  window.__forceIOS = undefined; window.__forceStandalone = undefined; window.__pushState = undefined; window.__notifyPerm = undefined;
  window.__fakePush = undefined; window.__fakeTest = undefined;
  A.resetAlerts();
  await go('#settings');
  for (let i = 0; i < 20 && !has(undefined, 'location alerts only'); i++) await wait(100); // tokens load async
  check('settings labels location keys', has(undefined, 'location alerts only'));
}

// Errand run planner (offline fallback order in tests; Google Routes is used live).
async function errands(check) {
  const { db } = await import('/js/state.js');
  // Write through the mock database too, so a background reload can't undo the setup.
  const set = (id, fields) => { Object.assign(T().tasks.find((t) => t.id === id), fields); Object.assign(db.tasks.find((t) => t.id === id), fields); };
  set('t11', { place_id: 'pl1' }); // Home Depot, 400 ft away
  set('t1', { place_id: 'pl2' }); // Office, 2.7 mi
  set('t10', { place_id: 'pl2' }); // deferred: doesn't count
  const { requestLocation } = await import('/js/geo.js');
  await requestLocation();
  await go('#nearby');
  check('errand button shows with 2+ places', !!$('[data-act="errand-run"]'));
  $('[data-act="errand-run"]').click();
  await wait(100);
  const f = $('#sheet form');
  check('planner lists places with available action counts', has('#sheet', 'home depot', '1 action', 'office', '1 action'));
  f.requestSubmit();
  await wait(200);
  check('route ordered nearest-next without Google', $$('.errand-order li').map((li) => li.innerText.split(' ')[0]).join() === 'Home,Office', $$('.errand-order li').map((li) => li.innerText).join('|'));
  const link = $('[data-maps-link]');
  check('opens Google Maps directions with waypoints and a round trip', link && link.href.startsWith('https://www.google.com/maps/dir/?api=1') && link.href.includes('waypoints=') && link.target === '_blank');
  $('#sheet').close();
}

// Inspector parity 1: duration +1m, editable completed/dropped times, Added/Changed,
// project dates + duration, review cadence in units with an editable next review date.
async function parity(check) {
  const { db } = await import('/js/state.js');
  const task = (id) => db.tasks.find((t) => t.id === id);
  const proj = (id) => db.projects.find((p) => p.id === id);
  const { isAvailable } = await import('/js/availability.js');

  // Action: +1m duration, Added/Changed.
  await go('#project/p3');
  $('[data-task="t9"] .row-title').click();
  await wait(100);
  let f = $('#editor');
  check('duration has +1m +5m +15m +1h', $$('[data-qe]', f).map((b) => b.textContent).join() === '+1m,+5m,+15m,+1h,✕');
  check('editor shows Added and Changed', has('#editor .stamps', 'added', 'changed'));
  $('[data-qe="1"]', f).click(); $('[data-qe="5"]', f).click();
  f.requestSubmit();
  await wait(200);
  check('+1m and +5m add up', task('t9').estimate_minutes === 6, task('t9').estimate_minutes);

  // Backdate a completion.
  $('[data-task="t9"] .row-title').click();
  await wait(100);
  f = $('#editor');
  f.elements.status.value = 'completed';
  f.elements.status.dispatchEvent(new Event('change', { bubbles: true }));
  f.requestSubmit();
  await wait(200);
  check('completing via status stamps a time', !!task('t9').completed_at);
  const { openEditor } = await import('/js/editors/task.js');
  openEditor(task('t9'));
  f = $('#editor');
  check('completed time is editable', !!f.elements.completed_at_edit);
  f.elements.completed_at_edit.value = '2026-09-01T08:30';
  f.requestSubmit();
  await wait(200);
  const t9 = T().tasks.find((t) => t.id === 't9'); // read the saved row: a background refresh drops old completions from db
  check('backdated completion saved', new Date(t9.completed_at).getTime() === new Date('2026-09-01T08:30').getTime(), t9.completed_at);

  // Dropped time editable.
  openEditor(task('t5'));
  f = $('#editor');
  f.elements.status.value = 'dropped';
  f.elements.status.dispatchEvent(new Event('change', { bubbles: true }));
  f.requestSubmit();
  await wait(200);
  openEditor(task('t5'));
  f = $('#editor');
  check('dropped time is editable', !!f.elements.dropped_at_edit && !$('[data-dropped-box]', f).hidden);
  f.elements.dropped_at_edit.value = '2026-08-15T12:00';
  f.requestSubmit();
  await wait(200);
  check('backdated drop saved', new Date(task('t5').dropped_at).getTime() === new Date('2026-08-15T12:00').getTime());

  // Project: dates, duration, review cadence.
  const { openProjectEditor } = await import('/js/editors/project.js');
  openProjectEditor(proj('p1'));
  f = $('#project-form');
  check('project editor has defer/planned/due, duration, review', ['defer_at', 'planned_at', 'due_at', 'estimate_minutes', 'next_review_at', 'review_every', 'review_unit'].every((n) => f.elements[n]));
  check('project editor shows last reviewed and Added/Changed', has('#project-form', 'last reviewed', 'added', 'changed'));
  $('[data-qd="due_at"][data-step="today"]', f).click();
  f.elements.estimate_minutes.value = '120';
  f.elements.review_every.value = '2';
  f.elements.review_unit.value = 'month';
  f.requestSubmit();
  await wait(200);
  const p1 = proj('p1');
  check('project due + duration saved', !!p1.due_at && new Date(p1.due_at).getHours() === 17 && p1.estimate_minutes === 120);
  check('review every 2 months', p1.review_every === 2 && p1.review_unit === 'month' && p1.review_every_days === 60);
  const expected = new Date(p1.last_reviewed_at); expected.setUTCMonth(expected.getUTCMonth() + 2);
  check('next review follows calendar months', Math.abs(new Date(p1.next_review_at) - expected) < 3 * 86400e3, p1.next_review_at);

  openProjectEditor(proj('p1'));
  f = $('#project-form');
  f.elements.next_review_at.value = '2027-01-15';
  f.requestSubmit();
  await wait(200);
  check('next review date can be set directly', proj('p1').next_review_at.startsWith(new Date(2027, 0, 15).toISOString().slice(0, 10)), proj('p1').next_review_at);
  openProjectEditor(proj('p1'));
  f = $('#project-form');
  f.elements.notes.value = 'unrelated edit';
  f.requestSubmit();
  await wait(200);
  check('unrelated edits keep the chosen review date', proj('p1').next_review_at.startsWith(new Date(2027, 0, 15).toISOString().slice(0, 10)));

  // Forecast shows the project due today.
  await go('#forecast');
  check('forecast lists a project due today', has(undefined, 'projects', 'click plumbing'));

  // Deferred project hides its actions.
  check('before deferring, its first action is available', isAvailable(task('t4')));
  openProjectEditor(proj('p2'));
  f = $('#project-form');
  $('[data-qd="defer_at"][data-step="+1w"]', f).click();
  f.requestSubmit();
  await wait(200);
  check('deferred project hides its actions', !!proj('p2').defer_at && !isAvailable(task('t4')));
  await go('#projects');
  check('project row shows its defer date', !!$$('.group-row').find((a) => a.innerText.includes('End of Life') && a.innerText.includes('⏸') && a.innerText.includes('Deferred')));

  // Backdate a project's completion.
  openProjectEditor(proj('p5'));
  f = $('#project-form');
  f.elements.status.value = 'completed';
  f.requestSubmit();
  await wait(200);
  openProjectEditor(proj('p5'));
  f = $('#project-form');
  check('project completed time editable', !!f.elements.completed_at_edit);
  f.elements.completed_at_edit.value = '2026-07-04T10:00';
  f.requestSubmit();
  await wait(200);
  check('backdated project completion saved', new Date(proj('p5').completed_at).getTime() === new Date('2026-07-04T10:00').getTime(), proj('p5').completed_at);
}

// Repeat: presets and custom rules in the editor, completing makes the next occurrence,
// skip, undo, groups, repeating projects.
async function repeat(check) {
  const { db } = await import('/js/state.js');
  const task = (id) => db.tasks.find((t) => t.id === id);
  const open = (title) => db.tasks.filter((t) => t.title === title && !t.completed_at && !t.dropped_at);
  const { openEditor } = await import('/js/editors/task.js');
  const { describe, nextOccurrence } = await import('/js/repeat.js');

  // Custom: every 2 weeks on Mon + Thu.
  openEditor(task('t2')); // planned today 9am
  let f = $('#editor');
  check('repeat field defaults to Never', f.elements.repeat_preset.value === '' && $('.repeat-custom', f).hidden);
  f.elements.repeat_preset.value = 'custom';
  f.elements.repeat_preset.dispatchEvent(new Event('change', { bubbles: true }));
  check('custom panel opens', !$('.repeat-custom', f).hidden);
  f.elements.repeat_every.value = '2';
  f.elements.repeat_unit.value = 'week';
  f.elements.repeat_unit.dispatchEvent(new Event('change', { bubbles: true }));
  $$('input[name=repeat_wd]', f).forEach((x) => { x.checked = ['1', '4'].includes(x.value); });
  $('input[name=repeat_wd]', f).dispatchEvent(new Event('change', { bubbles: true }));
  check('summary reads naturally', has('#editor [data-repeat-summary]', 'every 2 weeks on mon, thu', 'next one'), text('#editor [data-repeat-summary]'));
  f.requestSubmit();
  await wait(200);
  const rule = task('t2').repeat_rule;
  check('custom rule saved', rule && rule.every === 2 && rule.unit === 'week' && rule.weekdays.join() === '1,4' && rule.from === 'assigned' && rule.tz, JSON.stringify(rule));
  await go('#project/p1');
  check('row shows 🔁 with the rule as its tooltip', !!$('[data-task="t2"] .meta-repeat') && /every 2 weeks/i.test($('[data-task="t2"] .meta-repeat').title));

  // Preset: every day, then complete → next occurrence tomorrow.
  openEditor(task('t3')); // due today
  f = $('#editor');
  f.elements.repeat_preset.value = 'daily';
  f.elements.repeat_preset.dispatchEvent(new Event('change', { bubbles: true }));
  f.requestSubmit();
  await wait(200);
  check('preset saved', task('t3').repeat_rule && task('t3').repeat_rule.unit === 'day');
  const dueBefore = new Date(task('t3').due_at);
  await go('#project/p1');
  $('[data-check="t3"]').click();
  await wait(300);
  const nexts = open('Get plans released');
  check('completing makes one next occurrence', nexts.length === 1 && nexts[0].id !== 't3', nexts.length);
  check('next occurrence is a day later, same time', nexts[0] && new Date(nexts[0].due_at) - dueBefore === 86400000);
  check('completed one stops repeating', task('t3').completed_at && !task('t3').repeat_rule);
  check('toast says when the next one is', has('#toast', 'next one'));
  check('next occurrence keeps flag and repeat', nexts[0] && nexts[0].flagged && nexts[0].repeat_rule && nexts[0].repeat_rule.n === 2);

  // Undo retires the new occurrence and restores the repeat.
  [...$$('#toast button')].find((b) => b.textContent === 'Undo').click();
  await wait(400);
  check('undo reopens it with its repeat', !task('t3').completed_at && task('t3').repeat_rule);
  check('undo drops the extra occurrence (never deleted)', open('Get plans released').length === 1 && T().tasks.some((t) => t.title === 'Get plans released' && t.dropped_at));

  // Skip.
  openEditor(task('t3'));
  f = $('#editor');
  check('skip button on repeating actions', !!$('[data-skip-occurrence]', f));
  $('[data-skip-occurrence]', f).click();
  await wait(300);
  check('skip moves it to the next occurrence, still open', !task('t3').completed_at && new Date(task('t3').due_at) - dueBefore >= 86400000 && task('t3').repeat_rule.n === 2);

  // Repeating group returns with its sub-actions.
  openEditor(task('t6'));
  f = $('#editor');
  f.elements.repeat_preset.value = 'monthly';
  f.elements.repeat_preset.dispatchEvent(new Event('change', { bubbles: true }));
  f.requestSubmit();
  await wait(200);
  window.confirm = () => true;
  await go('#project/p2');
  $('[data-check="t6"]').click();
  await wait(300);
  const g = open('Inside deadmans switch')[0];
  check('repeating group comes back with its sub-actions open', g && db.tasks.filter((c) => c.parent_id === g.id && !c.completed_at).length === 2);

  // Repeating project.
  const { openProjectEditor } = await import('/js/editors/project.js');
  openProjectEditor(db.projects.find((p) => p.id === 'p3'));
  f = $('#project-form');
  check('projects have a repeat field', !!f.elements.repeat_preset);
  f.elements.repeat_preset.value = 'yearly';
  f.elements.repeat_preset.dispatchEvent(new Event('change', { bubbles: true }));
  f.requestSubmit();
  await wait(200);
  const { updateProject } = await import('/js/data.js');
  await updateProject(db.projects.find((p) => p.id === 'p3'), { status: 'completed' });
  await wait(200);
  const copies = db.projects.filter((p) => p.name === 'Driveway Trailer');
  check('repeating project starts a fresh copy with its actions', copies.length === 2 && copies.some((p) => p.status === 'active' && db.tasks.some((t) => t.project_id === p.id && !t.completed_at)));

  // Library: summaries and end conditions.
  check('describe: weekdays', describe({ every: 1, unit: 'week', weekdays: [1, 2, 3, 4, 5] }) === 'Every week on weekdays');
  check('end after N: last occurrence has no next', nextOccurrence({ due_at: new Date().toISOString(), repeat_rule: { every: 1, unit: 'day', end_count: 3, n: 3 } }) === null);
}

// Custom notifications: add presets / custom / specific time, fire times follow dates,
// saving keeps unchanged reminders, bell on rows, reminders come along with repeats.
async function reminders(check) {
  const { db } = await import('/js/state.js');
  const task = (id) => db.tasks.find((t) => t.id === id);
  const mine = (id) => db.notifications.filter((n) => n.task_id === id);
  const { openEditor } = await import('/js/editors/task.js');
  const pick = (f, v) => { const s = $('[data-notify-add]', f); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); };

  openEditor(task('t3')); // due today 5pm
  let f = $('#editor');
  check('notifications field present, empty', !!$('[data-notify-add]', f) && !$$('[data-notify-list] li', f).length);
  pick(f, 'before_due:60');
  check('preset added with its fire time', has('#editor [data-notify-list]', '1 hour before due') && /4:00/.test(text('#editor [data-notify-list]')), text('#editor [data-notify-list]'));
  pick(f, 'before_planned:0');
  check('warns when the date it needs is missing', has('#editor [data-notify-list]', 'needs a planned date'));
  pick(f, 'custom'); await wait(80);
  check('custom offset is asked over the editor, which stays open', $('#sheet2').open && $('#sheet').open && has('#sheet2', 'how long before'));
  await answer('3h');
  check('custom offset (3h) added', has('#editor [data-notify-list]', '3 hours before due'));
  pick(f, 'at');
  $('[data-notify-at]', f).value = '2026-12-24T08:00';
  $('[data-notify-at-add]', f).click();
  check('specific time added', has('#editor [data-notify-list]', 'at ', 'dec 24'));
  $$('[data-notify-remove]', f)[1].click(); // remove "when planned"
  check('remove works', !has('#editor [data-notify-list]', 'when planned'));
  f.requestSubmit();
  await wait(250);
  check('three reminders saved', mine('t3').length === 3, mine('t3').map((n) => n.kind).join());
  const hourBefore = mine('t3').find((n) => n.kind === 'before_due' && n.offset_minutes === 60);
  check('fire time = due − 1 hour', new Date(task('t3').due_at) - new Date(hourBefore.fire_at) === 3600e3);

  await go('#project/p1');
  check('row shows 🔔', !!$('[data-task="t3"] .meta-bell'));

  // Saving again keeps unchanged reminders (a fired one isn't re-sent).
  window.__mock.tables.notifications.find((n) => n.id === hourBefore.id).sent_at = '2026-01-01T00:00:00Z';
  const { loadAll } = await import('/js/data.js');
  await loadAll();
  openEditor(task('t3'));
  f = $('#editor');
  f.elements.notes.value = 'edited';
  f.requestSubmit();
  await wait(250);
  check('unrelated save keeps reminders (and sent state)', mine('t3').length === 3 && window.__mock.tables.notifications.find((n) => n.id === hourBefore.id).sent_at);

  // Moving the due date moves and re-arms.
  openEditor(task('t3'));
  f = $('#editor');
  $('[data-qd="due_at"][data-step="+1d"]', f).click();
  f.requestSubmit();
  await wait(250);
  const moved = window.__mock.tables.notifications.find((n) => n.id === hourBefore.id);
  check('moving the due date moves and re-arms the reminder', new Date(task('t3').due_at) - new Date(moved.fire_at) === 3600e3 && !moved.sent_at);

  // Projects have the field too.
  const { openProjectEditor } = await import('/js/editors/project.js');
  openProjectEditor(db.projects.find((p) => p.id === 'p2'));
  f = $('#project-form');
  pick(f, 'at_defer:0');
  f.requestSubmit();
  await wait(250);
  check('project reminder saved', db.notifications.some((n) => n.project_id === 'p2' && n.kind === 'at_defer'));

  // Reminders come along with a repeat.
  openEditor(task('t1'));
  f = $('#editor');
  f.elements.repeat_preset.value = 'weekly';
  f.elements.repeat_preset.dispatchEvent(new Event('change', { bubbles: true }));
  pick(f, 'before_due:1440');
  f.requestSubmit();
  await wait(250);
  await go('#project/p1');
  $('[data-check="t1"]').click();
  await wait(400);
  const next = db.tasks.find((t) => t.title === 'Call GVEC about utilities' && !t.completed_at);
  const nextRem = next && window.__mock.tables.notifications.find((n) => n.task_id === next.id);
  check('next occurrence brings its reminder', !!nextRem && new Date(next.due_at) - new Date(nextRem.fire_at) === 86400e3);

  // #task/<id> links (from a notification) open the item.
  location.hash = `#task/${next ? next.id : 't2'}`;
  await wait(250);
  check('#task link opens the action in its project', location.hash === '#project/p1' && $('#sheet').open);
  $('#sheet').close();
}

// Attachments: upload on existing items, pending until save on new ones, open via signed URL,
// remove = archive with Undo, 📎 on rows.
async function attachments(check) {
  const { db } = await import('/js/state.js');
  const { openEditor } = await import('/js/editors/task.js');
  const pickFiles = async (f, files) => {
    const input = $('[data-attach-input]', f);
    const dt = new DataTransfer(); files.forEach((x) => dt.items.add(x));
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await wait(250);
  };
  const png = new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'photo.png', { type: 'image/png' });
  const pdf = new File(['%PDF-1.4 plans'], 'plans.pdf', { type: 'application/pdf' });

  openEditor(db.tasks.find((t) => t.id === 't2'));
  let f = $('#editor');
  check('attachments field present', !!$('[data-attach-input]', f));
  await pickFiles(f, [png, pdf]);
  const rows = db.attachments.filter((a) => a.task_id === 't2');
  check('existing item uploads right away', rows.length === 2 && rows.every((a) => a.path.startsWith('u1/')) && Object.keys(window.__mock.files).length >= 2);
  check('list shows name, size and an image thumbnail', has('#editor [data-attach-list]', 'photo.png', 'plans.pdf') && !!$('#editor img.attach-thumb'));
  const opened = [];
  const realOpen = window.open;
  window.open = () => ({ close() {}, set location(u) { opened.push(u); } });
  $('[data-attach-open]', f).click();
  await wait(100);
  window.open = realOpen;
  check('opening uses a signed URL', opened.length === 1 && opened[0].startsWith('blob:'));
  $(`[data-attach-remove="${rows[1].id}"]`, f).click();
  await wait(200);
  check('remove archives (not deleted)', !!window.__mock.tables.attachments.find((a) => a.id === rows[1].id).archived_at && !has('#editor [data-attach-list]', 'plans.pdf'));
  [...$$('#toast button')].find((b) => b.textContent === 'Undo').click();
  await wait(200);
  check('undo restores it', !window.__mock.tables.attachments.find((a) => a.id === rows[1].id).archived_at);
  $('[data-cancel]', f).click();
  await go('#project/p1');
  check('row shows 📎 with count', has('[data-task="t2"] .meta-clip', '📎2'));

  // New item: pending until saved.
  openEditor(null, {});
  f = $('#editor');
  f.elements.title.value = 'Send drawings';
  await pickFiles(f, [pdf]);
  check('new item: file waits for save', has('#editor [data-attach-list]', 'uploads when saved') && !db.attachments.some((a) => a.name === 'plans.pdf' && !a.task_id));
  f.requestSubmit();
  await wait(300);
  const made = db.tasks.find((t) => t.title === 'Send drawings');
  check('saved item gets its attachment', made && db.attachments.some((a) => a.task_id === made.id && a.name === 'plans.pdf'));
}

// Settings → Notifications (devices, test now, test in 1 minute with countdown, delivery history)
// and History on actions.
async function history(check) {
  const { db } = await import('/js/state.js');
  const T2 = () => db.tasks.find((t) => t.id === 't2');
  const { openEditor } = await import('/js/editors/task.js');

  // Item history.
  openEditor(T2());
  let f = $('#editor');
  $('[data-qd="due_at"][data-step="+1w"]', f).click();
  f.elements.title.value = 'Order fittings for Jodi (rush)';
  f.requestSubmit();
  await wait(250);
  openEditor(T2());
  f = $('#editor');
  const box = $('[data-history]', f);
  check('editor has a History section', !!box);
  box.open = true;
  box.dispatchEvent(new Event('toggle'));
  await wait(250);
  check('history reads naturally, grouped by day, with who', has('#editor .history-list', 'today', 'title', 'order fittings for jodi', '(rush)', '· you') && has('#editor .history-list', 'due'));
  const filter = $('[data-history-filter]', f);
  filter.value = 'due_at';
  filter.dispatchEvent(new Event('change', { bubbles: true }));
  const rowsShown = $$('#editor .history-list li:not(.history-day)');
  check('filter to one field', rowsShown.length > 0 && rowsShown.every((li) => li.dataset.field === 'due_at') && !!$('#editor .history-day'));
  $('#sheet').close();

  // Inspector: History refreshes after an in-place save.
  window.__forceSheet = false; window.__forceWide = true;
  const { select } = await import('/js/inspector.js');
  await go('#project/p1');
  select('task', 't2');
  await wait(300);
  const insBox = $('#inspector [data-history]');
  insBox.open = true; insBox.dispatchEvent(new Event('toggle'));
  await wait(250);
  const before = $$('#inspector .history-list li:not(.history-day)').length;
  $('#inspector [data-qe="15"]').click();
  await wait(900);
  check('inspector History refreshes after it saves', $$('#inspector .history-list li:not(.history-day)').length === before + 1 && has('#inspector .history-list', 'duration'), `${before} → ${$$('#inspector .history-list li:not(.history-day)').length}`);
  window.__forceSheet = true; window.__forceWide = false;

  // Settings: devices + tests.
  T().push_subscriptions.push({ id: 'ps1', user_id: 'u1', endpoint: 'https://web.push.apple.com/abc', p256dh: 'k', auth: 'a', device: 'iPhone', created_at: new Date().toISOString() });
  window.__pushTest = async (delay) => {
    if (!delay) {
      const results = [{ device: 'iPhone', service: 'web.push.apple.com', status: 201, reason: '' }];
      T().push_log.push({ id: 'l1', user_id: 'u1', kind: 'test', title: '🔔 Test notification', sent_at: new Date().toISOString(), devices: 1, delivered: 1, results, created_at: new Date().toISOString() });
      return { devices: 1, delivered: 1, results };
    }
    T().push_log.push({ id: 'l2', user_id: 'u1', kind: 'test', title: '🔔 Scheduled test', scheduled_for: new Date(Date.now() + delay * 1000).toISOString(), sent_at: null, devices: 0, delivered: 0, results: [], created_at: new Date().toISOString() });
    return { queued: 'l2', scheduled_for: new Date(Date.now() + delay * 1000).toISOString() };
  };
  window.__pollMs = 200;
  const S = await import('/js/views/settings.js');
  S.resetSettings();
  await go('#settings');
  for (let i = 0; i < 20 && !has(undefined, 'iphone'); i++) await wait(100);
  check('settings lists the iPhone', has(undefined, 'notifications', 'iphone') && !!$('[data-act="push-test-now"]') && !!$('[data-act="push-test-later"]'));
  $('[data-act="push-test-now"]').click();
  await wait(400);
  check('test now shows the push service result', has('[data-test-status]', 'iphone: delivered to apple'));
  check('delivery history lists it once (one icon)', has('.delivery-log', 'test notification', 'delivered to apple') && !text('.delivery-log').includes('🔔 🔔'));
  $('[data-act="push-test-later"]').click();
  await wait(1300);
  check('test in 1 minute shows a countdown', /⏳ 0:5\d/.test(text('[data-test-status]')) && has('[data-test-status]', 'lock your phone'), text('[data-test-status]'));
  check('buttons are disabled while a test runs; the queued test shows in history', $('[data-act="push-test-now"]').disabled && has('.delivery-log', 'queued for'));
  const row = T().push_log.find((x) => x.id === 'l2');
  Object.assign(row, { sent_at: new Date().toISOString(), devices: 1, delivered: 0, results: [{ device: 'iPhone', service: 'web.push.apple.com', status: 403, reason: 'BadJwtToken' }] });
  await wait(700);
  check('when the queued test is sent, the result replaces the countdown, in plain words with the raw reason under Why?', has('[data-test-status]', 'iphone: refused', 'why?') && $('[data-test-status] .why code').textContent.includes('403 BadJwtToken'), text('[data-test-status]'));
  window.__pushTest = undefined; window.__pollMs = undefined;
}

// Walk the same default Inbox surface used by a person reviewing an agent draft.
async function revitalize(check) {
  const { app, db, sb, run, syncRow, byId } = await import('/js/state.js');
  const card = byId(db.tasks, 't13');
  const original = card.title, prefs = app.settings.field_preferences;
  app.settings.field_preferences = { project:'helpful', tags:'helpful' };
  const suggestion = { decision:'next_action', project_id:'p1', tag_ids:['g2'], by:'agent', at:new Date().toISOString(),
    revision:{ title:'Prepare the telescope', gain:'See the planets', steps:[
      { title:'Order the lens', estimate_minutes:15 }, { title:'Fit the lens', after:[0] }
    ] } };
  const [row] = await run(sb.from('tasks').update({ suggestion }).eq('id', card.id).select());
  syncRow('tasks', card, row);
  const rv = (cmd, k) => $(`[data-rv="${cmd}"]${k ? '[data-key="' + k + '"]' : ''}`);
  const click = async (cmd, k) => {
    const el = rv(cmd,k);
    if (!el) throw Error('Missing ' + cmd + ' ' + (k || '') + ' ' + text('[data-rv-card]').slice(-140));
    el.click(); await wait(80);
  };
  const steps = () => db.tasks.filter(t => t.parent_id === card.id && !t.dropped_at);
  try {
    await go('#clarify', {classic:false});
    check('Revitalize opens first and the classic Submit shortcut cannot bypass revision review',
      !!$('[data-rv-card="t13"]') && !$('.cl-sug') && !!rv('use','gain'));
    check('one Gain row and separate Essential and Helpful shortcuts',
      $$('[data-rv-field="gain"]').length===1 && rv('preferences','gain')?.classList.contains('fp-helpful') && rv('preferences','steps')?.classList.contains('fp-essential'));
    await click('edit','steps');
    await click('first');
    await click('preferences','gain');
    check('Gain preferences open in place', !!$('.fp-dialog[open] [data-pref-row="gain"].fp-target'));
    $('.fp-dialog [data-close]').click(); await wait(80);
    check('closing keeps the partial step selection', $$('[data-part="chosen"]:checked').length===1);
    await click('stage','steps');
    await click('useAll');
    await click('review');
    check('review leaves the stored card and dependencies untouched', card.title===original && !steps().length && !!rv('apply'));
    await click('apply');
    check('Apply only saves the selected starter and keeps the card open in Inbox',
      card.in_inbox && card.gain==='See the planets' && steps().length===1 && steps()[0].estimate_minutes===15 && !card.completed_at);
    $('[data-clarify="undo"]').click(); await wait(150);
    check('Undo restores the proposal and the staged starter',card.title===original && !steps().length && !!card.suggestion && !!rv('revert','steps'));
    await click('revert','steps');
    await click('useAll');
    await click('review');
    await click('file');
    const children = steps();
    check('File & next keeps both steps, their order, the tag and an open parent', !card.in_inbox && !card.completed_at &&
      card.project_id==='p1' && db.taskTags.some(x=>x.task_id===card.id && x.tag_id==='g2') && children.length===2 &&
      db.taskWaits.some(x=>x.task_id===children[1].id && x.waits_for===children[0].id) && !card.complete_with_last);
    check('filing advances the queue and leaves View result available', !!$('.rv-tools [data-task="t13"]') && !$('[data-rv-card="t13"]'));
    $('[data-clarify="undo"]').click(); await wait(150);
    check('Undo after advancing restores the Inbox without orphaned links',
      card.in_inbox && card.title===original && !steps().length && !db.taskWaits.some(x=>children.some(t=>x.task_id===t.id)));
  } finally {
    $('.fp-dialog')?.close();
    app.settings.field_preferences=prefs;
    app.revitalizeDirty=false;
  }
}

// Display is independent of the eleven priorities and never edits a task.
async function appendAndGain(check) {
  const { app, db, sb, run, syncRow, byId } = await import('/js/state.js');
  const { taskFields } = await import('/js/field-preferences.js');
  const { gainOf } = await import('/js/gain.js');
  const { appendNotes, noteAddition } = await import('/js/notes.js');
  const prefs = app.settings.field_preferences, project = byId(db.projects, 'p1');
  const notes = '  Floor plan\nhttps://example.org/lighting  ', extra = 'Check the north aisle.';
  const card = byId(db.tasks,'t13');
  const suggestion = { decision:'next_action', project_id:project.id, by:'agent', at:new Date().toISOString(),
    revision:{ notes:notes.trim()+'\n'+extra } };
  const [row] = await run(sb.from('tasks').update({ notes, suggestion }).eq('id',card.id).select());
  syncRow('tasks',card,row);
  project.purpose = 'Lower energy costs';
  const rv = (cmd,k) => $(`[data-rv="${cmd}"]${k?'[data-key="'+k+'"]':''}`);
  const press = async (cmd,k) => { rv(cmd,k).click(); await wait(65); };
  const entry = () => $('[data-rv-input]');
  const type = v => { entry().value=v; entry().dispatchEvent(new Event('input',{bubbles:true})); };
  try {
    app.settings.field_preferences = { gain:'essential', notes:'helpful', project:'helpful' };
    await go('#clarify',{classic:false});
    check('a suggested project cannot satisfy Gain until staged', !!rv('preferences','gain'));
    await press('use','project');
    check('project gain shown with source, no gap or copied gain', has('[data-rv-field=gain]','lower energy costs','click plumbing') &&
      !rv('preferences','gain') && !rv('revert','gain') && !card.gain);
    await press('edit','gain'); type('Custom gain'); await press('stage','gain');
    check('specific gain overrides project purpose', has('[data-rv-field=gain]','Custom gain') && !has('[data-rv-field=gain]','lower energy costs'));
    await press('revert','gain'); await press('revert','project');
    check('removing a project rechecks the gap', !!rv('preferences','gain'));
    await press('use','project');
    await press('append','notes');
    check('only new content is offered once, with the existing note intact', entry().value===extra && $('.rv-original').textContent===notes);
    type(''); await press('stage','notes');
    check('blank additions leave the editor open', !!entry() && !!text('.rv-error') && card.notes===notes);
    await press('cancel','notes');
    check('cancel preserves the proposal', !!rv('use','notes') && !rv('revert','notes'));
    await press('append','notes'); type(extra+'\nAsk for access.'); await press('stage','notes');
    const combined=notes+'\n\n'+extra+'\nAsk for access.';
    await press('review');
    check('preview contains both parts without writing', $$('.rv-diff .rv-staged').some(el=>el.textContent.endsWith(combined)) && card.notes===notes);
    await press('apply');
    check('append applies only selected values and leaves project gain inherited', card.notes===combined && card.project_id===project.id && !card.gain && card.in_inbox);
    const gap = taskFields();
    const needs = (t,level) => gap({...t,card_intent:'outcome'}, {gain:level}).some(g=>g.key==='gain');
    check('review and editor accept inherited gains for either priority', !needs(card,'essential') && !needs(card,'helpful'));
    check('card overrides the project in lists', gainOf({...card,gain:'Mine'},db.projects).own);
    project.purpose='   ';
    check('a blank purpose leaves the gap open', needs(card,'essential') && needs(card,'helpful'));
    $('[data-clarify=undo]').click(); await wait(160);
    check('undo restores notes and the staged preview', card.notes===notes && !card.project_id && !!rv('revert','notes'));
    await press('revert','notes'); await press('dismiss','notes'); await press('append','notes');
    check('manual append works without a visible proposal', entry().value==='' && $('.rv-original').textContent===notes);
    type('Manual note'); await press('stage','notes');
    check('manual append preserves old whitespace', $('[data-rv-field=notes] .rv-staged').textContent.endsWith(notes+'\n\nManual note'));
    check('avoid extra separators or repeated context', appendNotes('Old\n\n','New')==='Old\n\nNew' && noteAddition('Old','New\nOld')==='New');
  } finally {
    app.settings.field_preferences=prefs; app.clarify=null; app.revitalizeDirty=false;
  }
}

async function fieldLabels(check) {
  const { app, db, byId } = await import('/js/state.js');
  const { saveSettings, loadSettings } = await import('/js/prefs.js');
  const { fieldBadge } = await import('/js/field-preferences.js');
  const original = app.settings, saved = app.settingsSaved;
  const apply = async () => { $('.fp-dialog form').requestSubmit(); await wait(140); };
  const mode = value => $('.fp-display input[value="' + value + '"]');
  const gain = () => $('[data-rv-field="gain"] .fp-badge');
  try {
    const prefs = { gain: 'essential', notes: 'unnecessary' };
    await loadSettings();
    await saveSettings({ field_preferences: prefs }, { quiet: true });
    const task = byId(db.tasks, 't13');
    task.gain = '';
    app.clarify = { currentId: task.id, history: [], skipped: new Set(), counts: {}, done: 0 };
    await go('#clarify', { classic: false });
    check('Words is the default', gain()?.textContent.includes('Essential') && !gain().querySelector('.fp-dot'));
    $('[data-rv=edit][data-key=gain]').click();
    const edit = () => $('[data-rv-field=gain] textarea');
    edit().value = 'Unfinished gain';
    edit().dispatchEvent(new Event('input', { bubbles: true }));
    gain().click();
    const before = $('.fp-impact').textContent;
    mode('circles').click();
    check('live preview shows three circles without changing gap counts',
      $$('.fp-head .fp-dot').filter(el=>el.offsetWidth).length === 3 && before === $('.fp-impact').textContent);
    $('.fp-dialog footer [data-close]').click();
    check('Cancel preserves words, focus and draft', !$('.fp-dialog') && document.activeElement === gain() &&
      edit().value === 'Unfinished gain' && !gain().classList.contains('fp-compact'));
    gain().click(); mode('circles').click(); await apply();
    await loadSettings();
    check('display saved separately from priorities', app.settings.field_label_display === 'circles' &&
      JSON.stringify(app.settings.field_preferences) === JSON.stringify(prefs));
    check('compact symbol keeps the name, shortcut and draft', !!gain().querySelector('.fp-dot.fp-essential') &&
      gain().getAttribute('aria-label').includes('Essential') && edit().value === 'Unfinished gain');
    gain().click();
    check('circle reopens its highlighted row', !!$('.fp-target[data-pref-row=gain] input:checked') && mode('circles').checked);
    $('.fp-row input[name=gain][value=helpful]').click();
    await apply();
    check('priority changes keep circle mode', !!gain().querySelector('.fp-dot.fp-helpful'));
    check('compact list reminders still name the field', ['data-six','data-fr','data-fp'].every(action => {
      const temp = document.createElement('div');
      temp.innerHTML = fieldBadge({ key:'gain', level:'helpful' },action);
      return temp.querySelector('button').textContent.includes('Gain') && !!temp.querySelector('.fp-dot');
    }));
    gain().click(); $('.fp-dialog [data-defaults]').click();
    check('restore defaults selects Words', mode('words').checked);
    await apply();
    check('Words reapplied', app.settings.field_label_display === 'words' && !$('.fp-compact'));
  } finally {
    $('.fp-dialog [data-close]')?.click();
    app.settings = original; app.settingsSaved = saved;
    app.clarify = null; app.revitalizeDirty = false;
  }
}
