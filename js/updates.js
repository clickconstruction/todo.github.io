// New versions, without interrupting. The service worker downloads a new version in the background and
// waits; this module switches to it at the first safe moment:
//   1. the app goes into the background (nobody sees the reload),
//   2. you change screens (the page is changing anyway),
//   3. a minute with nothing happening.
// Safe = no sheet or editor open, not typing, no unsaved panel edits, no database call in flight, and
// nothing in memory a reload would lose (a running import, a Clarify session's Undo, Settle in cards).
// Afterwards you're back on the same screen, scroll position and selection, with "Updated ✓".
// If it's never safe, "Update ready · Reload" stays in the sidebar (and on the phone's More button).
// A release can set a minimum version (sw.js MIN_VERSION): older pages switch at the next moment that is
// merely not mid-typing, after a short heads-up.
import { app, $, toast, inflight } from './state.js';

const CHECK_EVERY = 30 * 60000; // quietly ask for a new version
const NAV_CHECK_GAP = 5 * 60000; // on screen changes, at most this often
const IDLE = 60000; // a minute with nothing happening
const ASKED_FOR = 60000; // after Refresh or Check for updates, a worker that lands within this long is switched to at once
const RESUME_KEY = 'todo.resume';
const num = (v) => Number(String(v || '').replace(/^v/, '')) || 0;

// page: the version this page runs (the worker that served it, asked at load), which a newer worker taking
// over later doesn't change; ctl: a stand-in worker for tests.
const U = { reg: null, waiting: null, force: false, applying: false, applyAt: 0, watch: null, lastCheck: 0, askedAt: 0, lastInput: Date.now(), controllerChanged: false, hadController: false, page: null, ctl: null };
export const updateState = () => U;

// ---------- is it safe right now? ----------
// Typing = a field with focus and something in it. An empty box with focus loses nothing to a reload, and pages
// that focus their box after every draw (the mind sweep, Process Inbox) would otherwise never take an update,
// not even from Refresh, which redraws the page before it looks (v166).
const typing = () => {
  const el = document.activeElement;
  if (!el || el === document.body) return false;
  if (!el.getClientRects().length) return false; // focus left behind in a closed sheet
  if (el.isContentEditable) return !!el.textContent.trim();
  if (!/INPUT|TEXTAREA|SELECT/.test(el.tagName)) return false;
  if (['checkbox', 'radio', 'button', 'submit'].includes(el.type)) return false;
  return el.tagName === 'SELECT' || el.value !== '';
};
const sheetOpen = () => ['#sheet', '#sheet2', '#learning', '.fp-dialog', '.rv-info'].some((s) => { const d = $(s); return d && d.open; });
const panelDirty = () => { const st = $('#inspector .save-state'); return !!st && /Editing|Saving/.test(st.textContent); };
function inMemoryWork() {
  const h = location.hash;
  if (app.revitalizeDirty) return 'clarify';
  if (h.startsWith('#clarify') && app.clarify && app.clarify.history && app.clarify.history.length) return 'clarify';
  if (/^#settle\/[^/]+\/cards\//.test(h) && app.settleUi && app.settleUi.cardUndo && app.settleUi.cardUndo.length) return 'settle';
  if (U.importBusy && U.importBusy()) return 'import';
  return '';
}
// → '' when safe, otherwise why not (for tests and the console).
export function busyReason({ forced = false } = {}) {
  if (typing() || document.querySelector('[data-tree-map]')?.mapBusy?.()) return 'typing';
  if (panelDirty()) return 'unsaved';
  if (inflight.n > 0) return 'saving';
  if (U.importBusy && U.importBusy()) return 'import'; // never, not even forced
  if (forced) return '';
  if (sheetOpen()) return 'sheet';
  return inMemoryWork();
}

// ---------- switching ----------
function saveContext() {
  const s = app.selected;
  try { sessionStorage.setItem(RESUME_KEY, JSON.stringify({ hash: location.hash, y: window.scrollY, selected: s || null, at: Date.now() })); } catch { /* private mode */ }
}
export function tryApply(reason = 'manual') {
  // A switch that was started but never came back (the tab was asleep when the worker took over, or the
  // worker it asked was replaced by the next release while it waited): your tap tries again rather than
  // being swallowed, and the watchdog below sorts it out on its own after a few seconds.
  if (U.applying && reason === 'manual' && Date.now() - U.applyAt > 3000) U.applying = false;
  if (U.applying) return false;
  if (U.waiting && U.waiting.state === 'redundant') U.waiting = (U.reg && U.reg.waiting) || null; // superseded while it waited
  if (!U.waiting && !U.controllerChanged) return false;
  // Your tap on "Update ready" counts like a forced update: only typing, unsaved edits or a save in flight wait.
  const blocked = busyReason({ forced: U.force || reason === 'manual' });
  if (blocked) { if (reason === 'manual') toast(blocked === 'import' ? 'Updating after the import finishes' : 'Updating as soon as this is saved'); return false; }
  U.applying = true; U.applyAt = Date.now();
  U.reason = reason;
  saveContext();
  if (U.controllerChanged || !U.waiting) { window.__reload ? window.__reload() : location.reload(); return true; } // another tab already switched
  U.waiting.postMessage({ type: 'SKIP_WAITING' }); // → controllerchange → reload
  if (window.__reload) { window.__reload(); return true; } // tests
  watchdog();
  return true;
}
// SKIP_WAITING went out but no controllerchange followed. Either the new worker did take over while this
// page couldn't see it (reload now), or the worker asked never activated (it had been replaced): start over
// with whatever is waiting now, and take the button down if nothing is.
function watchdog() {
  clearTimeout(U.watch);
  U.watch = setTimeout(async () => {
    if (!U.applying) return;
    const cur = await ask(controller());
    if (cur && cur.version && U.page && cur.version !== U.page) { location.reload(); return; }
    U.applying = false;
    U.waiting = (U.reg && U.reg.waiting) || null;
    if (!U.waiting && !U.controllerChanged) hideReady();
  }, 6000);
}

// Back on the same screen after an update: scroll, selection, and a quiet note.
export function resumeAfterUpdate() {
  let r = null;
  try { r = JSON.parse(sessionStorage.getItem(RESUME_KEY) || 'null'); sessionStorage.removeItem(RESUME_KEY); } catch { r = null; }
  if (!r || Date.now() - r.at > 2 * 60000) return false;
  if (r.hash && r.hash !== location.hash) location.hash = r.hash;
  requestAnimationFrame(() => {
    window.scrollTo(0, r.y || 0);
    if (r.selected) import('./inspector.js').then(({ select }) => select(r.selected.type, r.selected.id)).catch(() => {});
  });
  toast('Updated ✓');
  return true;
}

// ---------- "Update ready" (when it's never safe) ----------
function showReady() {
  document.body.classList.add('update-ready');
  const b = $('#nav-update');
  if (b) b.hidden = false;
}
function hideReady() {
  document.body.classList.remove('update-ready');
  const b = $('#nav-update');
  if (b) b.hidden = true;
}
// What version is a worker? ({ version, min } from sw.js, or null)
const ask = (w) => new Promise((res) => { if (!w) return res(null); try { const ch = new MessageChannel(); ch.port1.onmessage = (e) => res(e.data); w.postMessage({ type: 'INFO' }, [ch.port2]); setTimeout(() => res(null), 3000); } catch { res(null); } });
const controller = () => U.ctl || (navigator.serviceWorker && navigator.serviceWorker.controller) || null;
// A worker newer than this page controls it (another tab switched, or the switch was missed): the page is
// stale and switches when it is safe, as after a controllerchange. It must never say it is that version.
function noticeStale(cur) {
  if (!cur || !cur.version || !U.page || cur.version === U.page || U.controllerChanged) return false;
  U.controllerChanged = true;
  showReady();
  return true;
}

export function onWaiting(worker) {
  U.waiting = worker;
  showReady();
  // Must this page switch soon? (the new version's minimum vs the version running now)
  Promise.all([ask(worker), ask(controller())]).then(([next, cur]) => {
    if (next && (U.page || cur) && num(U.page || cur.version) < num(next.min)) {
      U.force = true;
      toast('An important update is ready: switching in a moment');
    }
    // The user asked (Refresh, Check for updates) within the last minute: the download outlasted the check, and the
    // switch they asked for follows now. Otherwise not while they're mid-click.
    const asked = Date.now() - U.askedAt < ASKED_FOR;
    if (U.force || asked || Date.now() - U.lastInput > 15000) tryApply(U.force ? 'forced' : asked ? 'manual' : 'ready');
  });
}

function check() {
  U.lastCheck = Date.now();
  ask(controller()).then(noticeStale);
  if (U.reg) U.reg.update().catch(() => {});
}

// Settings → App → Check for updates: ask right now and, if a new version is there, switch right away.
// → { version, result: 'updated' | 'waiting' | 'installing' | 'up_to_date' | 'unavailable' }
export async function checkNow() {
  const cur = await ask(controller());
  const version = U.page || app.appVersion || (cur && cur.version) || null; // what this page runs, not the worker
  noticeStale(cur);
  const apply = () => ({ version, result: tryApply('manual') ? 'updated' : 'waiting' });
  if (U.waiting || U.controllerChanged) return apply();
  if (!U.reg) return { version, result: 'unavailable' };
  U.lastCheck = Date.now(); U.askedAt = Date.now();
  try { await U.reg.update(); } catch { return { version, result: 'unavailable' }; }
  // A new worker installs in the background; give it a few seconds to reach "waiting". A slow download that
  // outlasts the wait still switches when it lands (onWaiting, within ASKED_FOR): 'installing' says so.
  const found = await new Promise((res) => { const t0 = Date.now(); const tick = () => { if (U.waiting) return res(true); if (Date.now() - t0 > 8000) return res(false); setTimeout(tick, 150); }; tick(); });
  if (found) return apply();
  return { version, result: U.reg.installing ? 'installing' : 'up_to_date' };
}

// The version in the sidebar footer: what the worker says it is; with no worker (localhost, a first
// visit) the version sw.js carries.
export function showVersion() {
  const el = $('#nav-version');
  if (el) el.textContent = app.appVersion || '';
}
async function readVersionFromFile() {
  try { const m = /const VERSION = '([^']+)'/.exec(await (await fetch('sw.js', { cache: 'no-store' })).text()); if (m && !app.appVersion) { U.page = U.page || m[1]; app.appVersion = m[1]; showVersion(); } } catch { /* offline: no version to show */ }
}
// ---------- wiring ----------
export function initUpdates({ importBusy } = {}) {
  U.importBusy = importBusy;
  const b = $('#nav-update');
  if (b) b.onclick = () => tryApply('manual');
  ['keydown', 'pointerdown', 'wheel', 'touchstart', 'input'].forEach((ev) => document.addEventListener(ev, () => { U.lastInput = Date.now(); }, { passive: true, capture: true }));
  // 1. into the background
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') tryApply('hidden');
    else if (Date.now() - U.lastCheck > 60000) check();
  });
  // 2. a screen change
  window.addEventListener('hashchange', () => {
    if (!tryApply('navigate') && Date.now() - U.lastCheck > NAV_CHECK_GAP) check();
  });
  // 3. a quiet minute (and the regular check); forced updates retry sooner
  setInterval(() => {
    if (U.force) tryApply('forced');
    else if (Date.now() - U.lastInput > IDLE) tryApply('idle');
    if (Date.now() - U.lastCheck > CHECK_EVERY) check();
  }, 10000);

  const isLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (!('serviceWorker' in navigator) || isLocal) { readVersionFromFile(); return; }
  U.hadController = !!navigator.serviceWorker.controller;
  ask(controller()).then((i) => { if (i && i.version) { U.page = i.version; app.appVersion = i.version; showVersion(); } else readVersionFromFile(); }); // shown in Settings → App and the sidebar
  navigator.serviceWorker.register('sw.js').then((reg) => {
    U.reg = reg;
    U.lastCheck = Date.now();
    if (reg.waiting && navigator.serviceWorker.controller) onWaiting(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      if (!w) return;
      w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) onWaiting(w); });
    });
  }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!U.hadController) return; // first install: nothing stale to replace
    if (U.applying) { location.reload(); return; }
    // Another tab switched (or an old worker skipped waiting): this page is now stale; switch when safe.
    U.controllerChanged = true;
    showReady();
    if (Date.now() - U.lastInput > 15000) tryApply('ready');
  });
}

// Tests only: start over (dev/smoke.js).
export function __resetUpdates() {
  clearTimeout(U.watch);
  Object.assign(U, { waiting: null, force: false, applying: false, applyAt: 0, watch: null, askedAt: 0, controllerChanged: false, reason: null, lastInput: Date.now(), ctl: null });
  hideReady();
}
