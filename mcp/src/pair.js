// Pairing: POST /pair trades a pairing code for an agent token, once. The code comes from a prompt the
// app copied "for a computer that isn't connected yet" (js/pairing.js); the computer's Claude runs one
// shell command that sends it here and hands the answer straight to `claude mcp add`, so no token is ever
// in a prompt or a chat.
//   form (curl -d):  code=pair_…&name=Claude Code on my-mac   → the token as plain text, or the reason in words
//   JSON:            { code, name? }                           → { token, name } or { error }
// The token is minted here, as the app mints one (tt_ + 32 random bytes), and only its hash goes to the
// database: rpc/pairing_redeem checks the code and writes the api_tokens row in one transaction. No
// Authorization header is involved: the code is the whole credential, 192 random bits that last ten
// minutes, and anything that isn't shaped like one is refused before the database is asked. PAIR_LIMIT
// (a rate-limit binding in wrangler.toml) also holds one address to ten tries a minute.

export const PAIR_CODE = /^pair_[A-Za-z0-9_-]{32}$/;
const FRESH = 'Copy a fresh prompt from Todo Tooling and paste that.';
const WHY = {
  unknown: [404, `Todo Tooling does not know this pairing code. ${FRESH}`],
  used: [410, `This pairing code was already used: a code connects one computer, once. ${FRESH}`],
  expired: [410, `This pairing code has expired: it lasts ten minutes. ${FRESH}`],
};
const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const cleanName = (s) => String(s || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 80);

export async function handlePair(request, env, { rest, sha256Hex, json, text }) {
  const type = (request.headers.get('Content-Type') || '').toLowerCase();
  const asJson = type.includes('application/json') || (request.headers.get('Accept') || '').includes('application/json');
  const quiet = { 'Cache-Control': 'no-store' };
  const refuse = (status, words) => (asJson ? json({ error: words }, status, quiet) : text(`${words}\n`, status, quiet));
  if (request.method !== 'POST') return refuse(405, 'POST only: send the pairing code in the body, never in the address.');
  if (env.PAIR_LIMIT) {
    const { success } = await env.PAIR_LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') || 'unknown' });
    if (!success) return refuse(429, 'Too many tries from this address. Wait a minute, then try again.');
  }
  let fields = {};
  try {
    const raw = await request.text();
    if (raw.length > 2000) return refuse(413, 'That is too long to be a pairing code.');
    fields = type.includes('application/json') ? (JSON.parse(raw) || {}) : Object.fromEntries(new URLSearchParams(raw));
  } catch { return refuse(400, 'Could not read that. Send code=pair_… as a form, or {"code": "pair_…"} as JSON.'); }
  const code = String(fields.code || '').trim();
  if (!PAIR_CODE.test(code)) return refuse(400, `That is not a pairing code. ${FRESH}`);

  const token = `tt_${b64url(crypto.getRandomValues(new Uint8Array(32)))}`;
  const name = cleanName(fields.name) || `Paired ${new Date().toLocaleDateString('en-US', { timeZone: env.TIMEZONE || 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric' })}`;
  const out = await rest('rpc/pairing_redeem', { method: 'POST', body: { p_code_hash: await sha256Hex(code), p_token_hash: await sha256Hex(token), p_token_hint: token.slice(-4), p_name: name } });
  if (!out || !out.ok) { const [status, words] = WHY[out && out.why] || WHY.unknown; return refuse(status, words); }
  return asJson ? json({ token, name: out.name }, 200, quiet) : text(`${token}\n`, 200, quiet);
}
