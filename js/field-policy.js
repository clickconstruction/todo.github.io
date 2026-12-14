// Shared by the app and the MCP worker. Personal priorities never override action requirements.
export const FIELD_DEFAULTS = Object.freeze({
  title: 'essential', gain: 'helpful', notes: 'unnecessary', steps: 'essential',
  project: 'unnecessary', tags: 'unnecessary', duration: 'helpful', planned: 'unnecessary',
  due: 'unnecessary', person: 'unnecessary', follow: 'helpful',
});
export const FIELD_LABELS = Object.freeze({
  title: 'Title', gain: 'Gain', notes: 'Notes', steps: 'Steps', project: 'Project', tags: 'Tags',
  duration: 'Duration', planned: 'Planned', due: 'Due', person: 'Waiting on', follow: 'Follow up',
});
export const FIELD_LEVELS = Object.freeze({ essential: 'Essential', helpful: 'Helpful', unnecessary: 'Unnecessary' });

export function normalizeFieldPreferences(input) {
  const prefs = { ...FIELD_DEFAULTS };
  for (const key of Object.keys(prefs)) {
    const v = input?.[key];
    if (typeof v === 'string' && Object.hasOwn(FIELD_LEVELS, v)) prefs[key] = v;
  }
  return prefs;
}

export const taskIntent = (task, hasSteps = false) =>
  task.card_intent || (task.waiting_on ? 'delegate' : hasSteps ? 'outcome' : 'single');

const filled = (value) => Array.isArray(value) ? value.length > 0 : typeof value === 'string' ? !!value.trim() : !!value;

// For steps, pass the available next actions (or a boolean indicating availability).
export function fieldGaps(card, kind, preferences = FIELD_DEFAULTS) {
  const gaps = [];
  const relevant = { gain: kind === 'outcome', duration: kind === 'timebox',
    follow: kind === 'delegate' || !!card.person, person: kind === 'delegate' };
  for (const key of Object.keys(FIELD_DEFAULTS)) {
    if (card.skip?.includes(key) || filled(card[key]) || (key === 'steps' && kind !== 'outcome')) continue;
    const level = preferences[key];
    if (level === 'essential' || (level === 'helpful' && relevant[key] !== false)) gaps.push({ key, level });
  }
  return gaps;
}
