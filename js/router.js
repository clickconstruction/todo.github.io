// Hash router: #view/arg/arg… → view function; also updates tab state and badges.
import { db, app, $, isOpen, esc } from './state.js';
import { viewInbox, viewTags, viewTag, viewFlagged, flaggedBadgeCount } from './views/basic.js';
import { viewForecast, forecastBadgeCount } from './views/forecast.js';
import { viewReview, reviewDueCount } from './views/review.js';
import { renderInspector } from './inspector.js';
import { viewProjects, viewProject } from './views/projects.js';
import { viewSearch } from './views/search.js';
import { mountPageSearch } from './page-search.js';
import { viewDone } from './views/done.js';
import { viewSettings } from './views/settings.js';
import { viewNearby, viewPlaces, mountNearbyMap } from './views/nearby.js';
import { viewAlerts } from './views/alerts.js';
import { hereNowCount } from './places.js';
import { viewPerspective, viewPerspectives, perspectiveNav } from './views/perspective.js';
import { viewImport } from './views/import.js';
import { viewTemplate } from './views/templates.js';
import { isTickled } from './gtd.js';
import { viewTickler, viewReference, viewWaiting, viewPerson, waitingBadgeCount, mountReferenceFiles } from './views/gtd.js';
import { viewClarify, mountClarify } from './views/clarify.js';
import { viewWeekly, isWeeklyDue, openReview } from './views/weekly.js';
import { viewSweep, mountSweep } from './views/sweep.js';
import { viewSomeday } from './views/someday.js';
import { viewHorizons, viewArea, viewGoal } from './views/horizons.js';
import { drawTree } from './views/tree.js';
import { viewNow } from './views/now.js';
import { viewPlan, mountPlan } from './views/plan.js';
import { viewShare, mountShare } from './views/capture.js';
import { viewChecklists, viewChecklist } from './views/checklists.js';
import { viewDaily, viewTimeboxing } from './views/daily.js';
import { viewSix } from './views/six.js';
import { viewBuckets } from './views/buckets.js';
import { viewShelf, drawShelfNav } from './views/shelf.js';
import { beginDraw, endDraw, gaugeHtml, hasBuckets, ensureCarry, syncRecordSoon, ensureTicker, ensureWatch } from './buckets.js';
import { viewSheets, viewDebrief } from './views/sheets.js';
import { viewSettle } from './views/settle.js';
import { viewSlipbox } from './views/slipbox.js';
import { viewReading } from './views/reading.js';
import { viewMatrix } from './views/matrix.js';
import { viewEvents, eventsThisWeekCount, refreshEventDrives } from './views/events.js';
import { viewFullReview, stopListening, reviewNav } from './views/fullreview.js';
import { viewAdded, addedTodayCount } from './views/added.js';
import { withFocus, getFocus, focusLabel, focusedProjectIds } from './prefs.js';
import { mountLearning } from './learning.js';
import { applySidebar } from './sidebar.js';
import { somedayCount } from './views/someday.js';
import { rowFor } from './views/daily.js';
import { bigDue } from './views/horizons.js';

const UNFOCUSED = new Set(['inbox', 'search', 'settings', 'import', 'alerts', 'places', 'template', 'done', 'clarify', 'tickler', 'reference', 'person', 'weekly', 'sweep', 'someday', 'horizons', 'area', 'goal', 'share', 'checklists', 'checklist', 'daily', 'settle', 'full', 'slipbox', 'reading', 'matrix', 'events', 'six', 'sheets', 'added', 'buckets', 'timeboxing', 'shelf']);
const VIEWS = {
  search: viewSearch, inbox: viewInbox, forecast: viewForecast, projects: viewProjects, project: viewProject,
  tags: viewTags, tag: viewTag, settings: viewSettings, done: viewDone, flagged: viewFlagged, review: viewReview,
  nearby: viewNearby, places: viewPlaces, alerts: viewAlerts, perspective: viewPerspective, perspectives: viewPerspectives, import: viewImport, template: viewTemplate,
  clarify: viewClarify, tickler: viewTickler, reference: viewReference, waiting: viewWaiting, person: (id, sub) => (sub === 'debrief' ? viewDebrief(id) : viewPerson(id)), sheets: viewSheets,
  weekly: viewWeekly, sweep: viewSweep, someday: viewSomeday,
  horizons: viewHorizons, area: viewArea, goal: viewGoal, now: viewNow, plan: viewPlan, share: viewShare, checklists: viewChecklists, checklist: viewChecklist, daily: viewDaily, timeboxing: viewTimeboxing, six: viewSix, buckets: viewBuckets, shelf: viewShelf, settle: viewSettle, full: viewFullReview, slipbox: viewSlipbox, reading: viewReading, matrix: viewMatrix, events: viewEvents, added: viewAdded,
};
// Work that needs the rendered DOM (the Nearby map is mounted into its slot).
const AFTER = { horizons: (sub, id) => sub === 'tree' && id !== 'review' && drawTree(), events: refreshEventDrives, forecast: refreshEventDrives, share: mountShare, plan: mountPlan, nearby: mountNearbyMap, clarify: mountClarify, sweep: mountSweep, weekly: (step) => step === 'sweep' && mountSweep(), reference: (id) => id && mountReferenceFiles(id) };
// Detail views highlight their parent tab.
const TAB_FOR = { project: 'projects', tag: 'tags', places: 'nearby', alerts: 'nearby', import: 'settings', template: 'projects', clarify: 'inbox', person: 'waiting', review: 'weekly', sweep: 'inbox', area: 'horizons', goal: 'horizons', plan: 'projects', checklist: 'checklists', settle: 'settings' };

export const noFill = (i) => { i.setAttribute('data-bwignore', ''); i.setAttribute('data-1p-ignore', ''); i.setAttribute('data-lpignore', 'true'); };

export function render() {
  if (location.hash === '#today') { history.replaceState(null, '', '#forecast'); } // old links
  // #task/<id> (from a notification): show the action in its list and open it.
  const taskLink = location.hash.match(/^#task\/([^/]+)$/);
  if (taskLink) {
    const t = db.tasks.find((x) => x.id === taskLink[1]);
    history.replaceState(null, '', t && t.project_id ? `#project/${t.project_id}` : '#inbox');
    if (t && app.openTask) setTimeout(() => app.openTask(t.id), 0);
  }
  const [view, ...args] = (location.hash.slice(1) || 'inbox').split('/');
  // Focus narrows most views; the Inbox, Search and settings-like pages always show everything.
  // A project outside the focus still opens (e.g. from a link), without the banner.
  const ids = focusedProjectIds();
  const focused = !!ids && !UNFOCUSED.has(view) && !(view === 'project' && !ids.has(args[0]));
  beginDraw(); // the day's buckets, looked at once: the page, the phone's strip and the sidebar's gauge all read it
  const html = focused ? withFocus(() => (VIEWS[view] || viewInbox)(...args)) : (VIEWS[view] || viewInbox)(...args);
  const banner = focused ? `<div class="focus-banner" role="status"><span>🎯 Focused on <b>${esc(focusLabel())}</b></span>
    <span><button class="link-btn" data-act="focus">Change</button><button class="link-btn" data-act="unfocus">Unfocus</button></span></div>` : '';
  // Keep the map's inspector, drag and unsaved plan mounted across same-tree refreshes.
  const map = $('#view > [data-tree-map]');
  if (!map || !html.startsWith('<div data-tree-map=') || map.dataset.treeMap !== args[1] || map.dataset.user !== app.user.id) {
    $('#view').innerHTML = banner + html;
  }
  // No capture box is a sign-in field: password managers take a lone text box in a form for a username (one offered
  // the saved login in the mind sweep), and each reads its own attribute to leave a field alone.
  $('#view').querySelectorAll('form.capture input[type="text"]').forEach(noFill);
  document.body.classList.toggle('fr-mode', view === 'full'); // Full Review: one card, nothing else
  document.body.classList.toggle('sheets-view', view === 'sheets'); // printing: the sheets and nothing else
  document.body.classList.toggle('wide-view', (view === 'horizons' && args[0] === 'tree' && args[1] !== 'review') || view === 'shelf'); // the tech tree and the shelf run wide
  if (view !== 'full') stopListening();
  document.body.classList.toggle('is-focused', !!getFocus());
  if (AFTER[view]) AFTER[view](...args);
  const tab = view === 'horizons' && args[0] === 'tree' ? 'tree' : TAB_FOR[view] || view;
  document.querySelectorAll('.tabs a').forEach((a) => a.classList.toggle('active', a.dataset.view === tab));
  const inboxCount = db.tasks.filter((t) => t.in_inbox && !t.parent_id && isOpen(t) && !isTickled(t)).length;
  const dueCount = ids ? withFocus(forecastBadgeCount) : forecastBadgeCount(); // due today + overdue (in focus)
  $('#badge-inbox').textContent = inboxCount || '';
  $('#badge-forecast').textContent = dueCount || '';
  $('#badge-flagged').textContent = (ids ? withFocus(flaggedBadgeCount) : flaggedBadgeCount()) || '';
  $('#badge-review').textContent = (ids ? withFocus(reviewDueCount) : reviewDueCount()) || (isWeeklyDue() || openReview() ? '•' : '');
  $('#badge-nearby').textContent = hereNowCount() || '';
  $('#badge-waiting').textContent = waitingBadgeCount() || '';
  $('#badge-someday').textContent = somedayCount() || ''; // quiet: a size, not a to-do
  const reading = db.tasks.filter((t) => t.reading_state === 'reading' && isOpen(t)).length;
  const fleeting = (db.slipbox || []).filter((n) => n.kind === 'fleeting' && !n.archived_at).length;
  if ($('#badge-reading')) $('#badge-reading').textContent = reading || '';
  if ($('#badge-slipbox')) $('#badge-slipbox').textContent = fleeting ? `${fleeting} new` : '';
  const addedN = addedTodayCount();
  if ($('#badge-added')) $('#badge-added').textContent = addedN ? `${addedN} today` : ''; // quiet: what came in, not a to-do
  const evWeek = eventsThisWeekCount();
  if ($('#badge-events')) $('#badge-events').textContent = evWeek ? `${evWeek} this week` : ''; // quiet: what's coming, not a to-do
  const fr = reviewNav(); const frLink = $('a[data-nav="full"]');
  if (frLink) { frLink.classList.toggle('nav-absent', !fr.show); frLink.setAttribute('href', fr.href); $('#badge-full').textContent = fr.badge; }
  const today = rowFor();
  $('#badge-daily').textContent = today && today.started_at ? '' : '•';
  const big = bigDue();
  $('#badge-horizons').textContent = big.yearly.length || big.quarterly ? '•' : '';
  // Views that live under "More" on phones light up the More tab.
  $('#more-tab').classList.toggle('active', ['tags', 'tag', 'done', 'settings', 'search', 'review', 'nearby', 'places', 'alerts', 'perspective', 'perspectives', 'import', 'waiting', 'person', 'tickler', 'reference', 'weekly', 'someday', 'horizons', 'area', 'goal', 'now', 'checklists', 'checklist', 'settle', 'daily', 'slipbox', 'reading', 'matrix', 'events', 'six', 'added', 'buckets', 'timeboxing', 'shelf'].includes(view));
  const nav = $('#nav-perspectives');
  if (nav) nav.innerHTML = ids ? withFocus(() => perspectiveNav(view === 'perspective' ? args[0] : null)) : perspectiveNav(view === 'perspective' ? args[0] : null);
  // The day's buckets in the sidebar: a small stepped gauge (a plain link until there are buckets).
  const gauge = $('a[data-nav="buckets"]');
  if (gauge) { gauge.innerHTML = gaugeHtml(); gauge.classList.toggle('nav-gauge', hasBuckets()); }
  drawShelfNav(); // the Shelf's row: a count per shelf and what is gathering dust
  endDraw();
  if (app.user && !app.libraryLoading) { ensureCarry(); syncRecordSoon(); ensureTicker(); ensureWatch(); }
  applySidebar();
  renderInspector();
  if ('setAppBadge' in navigator) (inboxCount + dueCount ? navigator.setAppBadge(inboxCount + dueCount) : navigator.clearAppBadge()).catch(() => {});
  mountLearning(view, args);
  mountPageSearch(); // the search box in the title row, with what was typed before this draw
}

app.render = render;
