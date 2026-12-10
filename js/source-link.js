// Source links: a card can carry a link back to the entry it came from in another app on the owner's Mac
// (tasks.source_link). The first is Local Mail, the Mac app, whose cards arrive through the MCP's capture
// with "localmail://entry/<number>"; the app draws it as an "Open in Local Mail" button. The link carries
// only the entry's number.
// Only a scheme on this list is kept or drawn, so a card can never carry a javascript: or web link here.
// The database refuses the rest too (tasks_source_link_allowed, migration 20261120000001): keep SCHEMES and
// SHAPE in step with that pattern. No imports: the app and the Worker share this file.
export const SCHEMES = {
  localmail: { app: 'Local Mail', icon: '✉️' },
};
const SHAPE = /^([a-z]+):\/\/[A-Za-z0-9._~/-]{1,200}$/;

// → { link, scheme, app, icon } for a link on the list, else null.
export function readSourceLink(value) {
  const link = typeof value === 'string' ? value : '';
  const m = link.match(SHAPE);
  const known = m && Object.prototype.hasOwnProperty.call(SCHEMES, m[1]) ? SCHEMES[m[1]] : null;
  return known ? { link, scheme: m[1], ...known } : null;
}

// What to save for a value someone passed: null clears, a link on the list is kept, anything else is refused.
export function cleanSourceLink(value) {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  const hit = readSourceLink(String(value).trim());
  if (!hit) throw new Error(`source_link must be a link from an app on the list (${Object.keys(SCHEMES).map((s) => `${s}://…`).join(', ')}), e.g. localmail://entry/12`);
  return hit.link;
}
