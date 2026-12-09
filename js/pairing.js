// Pairing: copy a prompt "for a computer that isn't connected yet". The prompts the app copies (Process
// Inbox, the Full Review, Ask Claude) assume the Claude that gets them has the Todo Tooling tools. This adds
// a section for the one that doesn't: a single shell command carrying a pairing code, which that computer's
// Claude Code runs to trade the code for a token of its own (the Worker's POST /pair, mcp/src/pair.js) and
// hand it straight to `claude mcp add`. No token is ever in the prompt, the chat or this browser.
//   * The code is made here (pair_ + 24 random bytes) and only its SHA-256 hash is saved (pairing_codes).
//     The database gives it ten minutes; the first trade spends it. Spent or expired, it is never deleted.
//   * The clipboard is written before anything is awaited (Safari only allows it inside the press), so the
//     sheet says whether the code was saved: text copied while offline carries a code nobody knows.
//   * The sheet shows what is on the clipboard and watches the code: live with its minutes left, then
//     "used" with the name of the computer it connected, or "expired". The watch goes on after the sheet
//     closes, so a toast says when the other computer connects, and Settings lists the new token.
import { sb, $, esc, toast } from './state.js';

export const MCP_URL = 'https://mcp.todotooling.com/mcp';
export const PAIR_URL = 'https://mcp.todotooling.com/pair';
export const PAIR_MINUTES = 10;
const POLL_MS = 4000;

const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const newPairingCode = () => `pair_${b64url(crypto.getRandomValues(new Uint8Array(24)))}`; // 192 bits, 32 characters
const sha256Hex = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const clock = (d) => new Date(d).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

// The one command. Plain ASCII, one line, and nothing in it prints the token: the answer of /pair goes into
// a shell variable and from there into `claude mcp add`, whose own output (it echoes the header) is thrown
// away. It looks for the claude command before it spends the code, and replaces an older "todotooling" entry.
export const pairingCommand = (code) => `if command -v claude >/dev/null 2>&1; then t=$(curl -sS ${PAIR_URL} -d code=${code} --data-urlencode "name=Claude Code on $(hostname -s 2>/dev/null || echo this computer)" 2>&1); case "$t" in tt_*) claude mcp remove --scope user todotooling >/dev/null 2>&1; if claude mcp add --transport http --scope user todotooling ${MCP_URL} --header "Authorization: Bearer $t" >/dev/null 2>&1; then echo "Todo Tooling is connected on this computer. Start a new Claude Code session to use it."; else echo "A token was made, but Claude Code could not save it. Revoke the newest token in Todo Tooling Settings, then copy a fresh prompt."; fi;; *) echo "Not connected: $t";; esac; else echo "Not connected: there is no claude command on this computer. The pairing code was not used."; fi`;

// The section a prompt gains: what to do when Claude has no Todo Tooling tools, in words Claude can check
// against the command itself.
export const pairingSection = (code, expires) => `---
Connecting this computer. Skip this part if you already have my Todo Tooling tools (list_inbox, full_review, get_task and the rest).

If you don't have them, this computer isn't connected to Todo Tooling yet, and I'm asking you to connect it. I copied this prompt from the Todo Tooling app, which made the single-use pairing code inside the command below. If you are Claude Code, run this one command in a shell (bash or zsh), exactly as written:

${pairingCommand(code)}

What it does: it sends the code to mcp.todotooling.com, gets back an access token made for this computer alone, and saves it in Claude Code's own settings as the MCP server "todotooling" (user scope, in place of an older entry of that name). The token is never shown: the command prints one line saying whether it worked. Don't print, read back or ask me for the token.

When it says connected, tell me to start a new Claude Code session and paste this whole prompt again. Don't count on the tools appearing in this session: a session loads them when it starts. If it says the code was used or has expired, ask me to copy a fresh prompt from the app: the code works once, and only until ${clock(expires)} (ten minutes after I copied it). If you aren't Claude Code (the Claude desktop and web chat can't run a command), say so and ask me to paste this into Claude Code instead.`;

// The prompt Settings copies: nothing but the connection, and a way to see that it worked.
export const CONNECT_PROMPT = 'Connect this computer’s Claude Code to my Todo Tooling. If you already have the Todo Tooling tools, call list_inbox and tell me how many items are waiting in my Inbox, so I know the connection works.';

// ---------- the codes made in this tab, watched until they are used or run out ----------
const live = new Map(); // id → the code's state
let timer = null;
let shown = null; // the state the open sheet is showing
const listeners = [];
export const onPaired = (fn) => { listeners.push(fn); }; // Settings reloads its token list

export const __resetPairing = () => { live.clear(); clearInterval(timer); timer = null; shown = null; }; // for the smoke suite

export async function pollPairing() {
  if (!live.size) { clearInterval(timer); timer = null; return; }
  if (document.hidden) return; // nobody is looking; the next visible tick catches up
  let rows;
  try { const res = await sb.from('pairing_codes').select('id,used_at,computer,expires_at').in('id', [...live.keys()]); if (res.error) return; rows = res.data || []; } catch { return; }
  for (const row of rows) {
    const st = live.get(row.id);
    if (!st || !row.used_at) continue;
    Object.assign(st, { phase: 'used', usedAt: row.used_at, computer: row.computer || 'A computer' });
    live.delete(st.id);
    listeners.forEach((fn) => { try { fn(st); } catch { /* a listener's trouble is its own */ } });
    if (!draw(st)) toast(`✓ ${st.computer} is connected to Todo Tooling`, { label: 'Settings', run: () => { location.hash = '#settings'; } });
  }
  // Read after the last moment it could have been used, and still unused: it ran out.
  for (const st of [...live.values()]) if (Date.now() > st.expires.getTime() + POLL_MS) { st.phase = 'expired'; live.delete(st.id); draw(st); }
  if (!live.size) { clearInterval(timer); timer = null; }
}

// ---------- the sheet ----------
const left = (st) => { const s = Math.max(0, Math.round((st.expires.getTime() - Date.now()) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
function statusHtml(st) {
  if (st.phase === 'making') return '<span class="pair-dot"></span><span>Saving the code…</span>';
  if (st.phase === 'failed') return `<span class="pair-dot bad"></span><span><b>The code wasn’t saved</b>, so what was copied can’t connect anything${st.error ? ` (${esc(st.error)})` : ''}. Try again when you’re online.</span>`;
  if (st.phase === 'used') return `<span class="pair-dot ok">✓</span><span><b>Used at ${esc(clock(st.usedAt))}.</b> ${esc(st.computer)} is connected, with a token of its own. <a href="#settings" data-pair-settings>See or revoke it in Settings</a></span>`;
  if (st.phase === 'expired') return '<span class="pair-dot"></span><span><b>Expired, unused.</b> Nothing was connected. Copy a new one when you’re at the other computer.</span>';
  const pct = Math.max(0, Math.min(100, ((st.expires.getTime() - Date.now()) / (PAIR_MINUTES * 60000)) * 100));
  return `<span class="pair-dot live"></span><span><b>The code is live</b> for <b data-pair-left>${left(st)}</b>, or until it’s used once.</span><i class="pair-bar" aria-hidden="true"><i style="width:${pct.toFixed(1)}%"></i></i>`;
}
// Redraw the status where it stands; false when the sheet isn't showing this code.
function draw(st) {
  const dlg = $('#sheet2');
  const box = dlg && dlg.open && shown === st ? $('[data-pair-status]', dlg) : null;
  if (!box) return false;
  box.dataset.pairStatus = st.phase;
  box.innerHTML = statusHtml(st);
  const h = $('h2', dlg);
  if (h) h.textContent = st.copied === false ? 'Copy this: it carries a pairing code' : 'Copied, with a pairing code';
  // No clipboard (refused, or no press behind it): the whole text in a field, selected, to copy by hand.
  const clip = $('[data-pair-clip]', dlg);
  if (clip && st.copied === false && !$('textarea', clip)) {
    clip.innerHTML = `<b class="pair-clip-head">Couldn’t reach the clipboard: copy this by hand</b><textarea readonly rows="8" aria-label="The prompt to copy">${esc(st.full)}</textarea>`;
    const ta = $('textarea', clip); ta.focus(); ta.select();
  }
  const s = $('[data-pair-settings]', dlg);
  if (s) s.onclick = () => dlg.close();
  return true;
}
function openPairSheet(st) {
  const dlg = $('#sheet2');
  shown = st;
  dlg.innerHTML = `<form method="dialog" class="pair-sheet" data-pair-sheet>
    <h2>Copied, with a pairing code</h2>
    <p class="hint">For a computer whose Claude Code has no Todo Tooling tools yet. The prompt is the same, with one part added that connects it first.</p>
    <ol class="pair-steps">
      <li><b>Paste it into Claude Code</b><span>on the computer you want to connect.</span></li>
      <li><b>Claude runs one command</b><span>The code becomes a token for that computer alone, saved in Claude Code. No token is in the prompt, the chat or this browser.</span></li>
      <li><b>New session, paste again</b><span>Claude Code loads its tools when a session starts.</span></li>
    </ol>
    <div class="pair-status" data-pair-status="${st.phase}" role="status" aria-live="polite">${statusHtml(st)}</div>
    <div class="pair-clip" data-pair-clip><b class="pair-clip-head">On your clipboard</b>
      <div class="pair-part"><span class="pair-tag">Your prompt, as always</span><pre class="pair-own">${esc(st.text)}</pre></div>
      <div class="pair-part added"><span class="pair-tag">＋ Added: how a computer with no tools connects itself</span><pre class="pair-added" tabindex="0">${esc(st.section)}</pre></div>
    </div>
    <div class="actions"><div class="right"><button type="button" class="btn" data-pair-copy>Copy again</button><button class="btn primary">Done</button></div></div>
  </form>`;
  $('[data-pair-copy]', dlg).onclick = async () => { try { await navigator.clipboard.writeText(st.full); toast('Copied again: the same code'); } catch { st.copied = false; draw(st); } };
  const tick = setInterval(() => {
    if (!dlg.open || shown !== st) { clearInterval(tick); return; }
    if (st.phase !== 'live') return;
    const el = $('[data-pair-left]', dlg); const bar = $('.pair-bar i', dlg);
    if (el) el.textContent = left(st);
    if (bar) bar.style.width = `${Math.max(0, ((st.expires.getTime() - Date.now()) / (PAIR_MINUTES * 60000)) * 100).toFixed(1)}%`;
  }, 1000);
  if (!dlg.open) dlg.showModal();
  draw(st);
  const done = $('.btn.primary', dlg); if (done) done.focus();
}

// The two ways to copy one prompt, as a sheet: for a place with no room for both buttons (the Full Review's
// header). `copyPlain` is that place's own copy, untouched.
export function openCopyChoice(title, text, copyPlain) {
  const dlg = $('#sheet2');
  dlg.innerHTML = `<form method="dialog" class="ask-claude"><h2>${esc(title)}</h2>
    <div class="ask-list">
      <button type="button" class="ask-choice" data-copy-way="plain"><b>Copy the prompt</b><span>For a Claude that already has your Todo Tooling tools.</span></button>
      <button type="button" class="ask-choice" data-copy-way="pair"><b>Copy it for a computer that isn’t connected yet</b><span>Adds a pairing code, so Claude Code there connects itself first. The code works once and dies in ten minutes.</span></button>
    </div>
    <div class="actions"><div class="right"><button type="button" class="btn" data-cancel>Cancel</button></div></div></form>`;
  $('[data-cancel]', dlg).onclick = () => dlg.close();
  $('[data-copy-way="plain"]', dlg).onclick = () => { dlg.close(); copyPlain(); };
  $('[data-copy-way="pair"]', dlg).onclick = () => { copyWithPairing(text); };
  if (!dlg.open) dlg.showModal();
  $('[data-copy-way="plain"]', dlg).focus();
}

// Copy `text` with the pairing section added, save the code, and show the sheet. Resolves with the code's
// state once the save has answered ({ phase: 'live' | 'failed', full, code, … }).
export function copyWithPairing(text) {
  const code = newPairingCode();
  const expires = new Date(Date.now() + PAIR_MINUTES * 60000);
  const section = pairingSection(code, expires);
  const st = { id: null, code, expires, text, section, full: `${text}\n\n${section}`, phase: 'making', copied: null };
  let wrote;
  try { wrote = navigator.clipboard.writeText(st.full); } catch (e) { wrote = Promise.reject(e); }
  Promise.resolve(wrote).then(() => { st.copied = true; }, () => { st.copied = false; }).then(() => draw(st));
  openPairSheet(st);
  return (async () => {
    try {
      const res = await sb.from('pairing_codes').insert({ code_hash: await sha256Hex(code) }).select();
      if (res.error) throw res.error;
      const row = res.data && res.data[0];
      if (!row || !row.id) throw new Error('offline');
      Object.assign(st, { id: row.id, phase: 'live', expires: row.expires_at ? new Date(row.expires_at) : expires });
      live.set(st.id, st);
      if (!timer) timer = setInterval(pollPairing, POLL_MS);
    } catch (e) { Object.assign(st, { phase: 'failed', error: (e && e.message) || '' }); }
    draw(st);
    return st;
  })();
}
