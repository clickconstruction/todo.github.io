// Suggestions for a day's six cards, each with its reason as one short sentence: what to do about the
// card (the action) and the fact that says so, the two parts a reader should see first. No imports: the
// app (js/six-picker.js) and the Worker (mcp/src/six.js) share it, so both say the same thing.
//
//   suggestSix(tasks, { projects, goals, now, day, today, dayOf, timeOf, limit, perReason, taken })
//     tasks    cards that could be picked (open, available, not in the Inbox, not on the day already)
//     day      the list's day ('YYYY-MM-DD'); today the real day; dayOf(iso) → the local day of a time
//     timeOf   (iso) → '2:30 PM' in the user's time zone
//     taken    { reason: n } already chosen (cards kept while others are asked for), so two per reason still holds
//     → [{ t, kind, score, why: [{ text, u }], action, fact, sentence }], best first
//
// The ranking is What now?'s (js/whatnow.js): a set time, then due, flagged, planned, a goal, a gain,
// age. A list of six overdue cards is no day, so no more than `perReason` (2) come for the same reason
// while another reason has a card to offer.
const DAY = 86400000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ms = (key) => Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10)));
// Days from one day to another (positive when `to` is later).
export const daysBetween = (from, to) => Math.round((ms(to) - ms(from)) / DAY);
const dateWord = (key, today) => `${MONTHS[Number(key.slice(5, 7)) - 1]} ${Number(key.slice(8, 10))}${key.slice(0, 4) === today.slice(0, 4) ? '' : `, ${key.slice(0, 4)}`}`;
// A day in words, seen from today: "4 days ago", "yesterday", "today", "tomorrow", "Thursday", "Nov 3".
export function dayWords(key, today) {
  const n = daysBetween(today, key);
  if (n === 0) return 'today';
  if (n === -1) return 'yesterday';
  if (n === 1) return 'tomorrow';
  if (n < 0 && n >= -13) return `${-n} days ago`;
  if (n > 1 && n <= 6) return WEEKDAYS[new Date(ms(key)).getUTCDay()];
  return dateWord(key, today);
}
const waited = (days) => (days >= 60 ? `${Math.round(days / 30)} months` : `${Math.round(days / 7)} weeks`);
const cut = (s, n = 70) => { const x = String(s || '').replace(/\s+/g, ' ').trim(); return x.length > n ? `${x.slice(0, n - 1).trimEnd()}…` : x; };
const u = (text) => ({ text, u: true });
const p = (text) => ({ text });

export const whyText = (parts) => (parts || []).map((x) => x.text).join('');

// One card's reasons, the strongest first, and its score.
export function whyFor(t, { projects = [], goals = [], now = new Date(), day, today = day, dayOf = (iso) => new Date(iso).toISOString().slice(0, 10), timeOf = (iso) => new Date(iso).toISOString().slice(11, 16), projectById, liveGoals } = {}) {
  const P = projectById || new Map(projects.map((x) => [x.id, x]));
  const G = liveGoals || new Map(goals.filter((g) => !g.status || g.status === 'active').map((g) => [g.id, g]));
  const which = day === today ? 'today' : daysBetween(today, day) === 1 ? 'tomorrow' : 'that day';
  const project = P.get(t.project_id) || null;
  const found = [];
  let score = 0;
  const add = (kind, pts, parts) => { score += pts; found.push({ kind, parts }); };

  if (t.scheduled_at && dayOf(t.scheduled_at) === day) add('sched', 2000, [u('Keep the time'), p(' you set: '), u(`${timeOf(t.scheduled_at)} ${which}`), p('.')]);
  const dueDay = t.due_at ? dayOf(t.due_at) : null;
  if (dueDay && dueDay <= day) {
    const late = daysBetween(dueDay, today); // against the real day: that is the fact
    const verb = late > 0 ? ': it was due ' : ': it is due ';
    add('due', 1000 + Math.max(0, 60 - Math.max(0, late)), [u(late > 30 ? 'Finish it or re-date it' : `Finish it ${which}`), p(verb), u(dayWords(dueDay, today)), p('.')]);
  }
  if (t.flagged) add('flag', 500, [u(`Do it ${which}`), p(': you '), u('flagged it'), p(' as important now.')]);
  else if (project && project.flagged) add('flag', 500, [u(`Do it ${which}`), p(': its project '), u(`${cut(project.name, 40)} is flagged`), p('.')]);
  const planDay = t.planned_at && !t.scheduled_at ? dayOf(t.planned_at) : null;
  if (planDay && planDay <= day) {
    add('planned', 300, planDay === day ? [u('Do it as planned'), p(': you planned it for '), u(which), p('.')] : [u('Do it or re-plan it'), p(': its planned day was '), u(dayWords(planDay, today)), p('.')]);
  }
  if (dueDay && dueDay > day && daysBetween(day, dueDay) <= 3) add('soon', 200, [u(`Start it ${which}`), p(': it is due '), u(dayWords(dueDay, today)), p('.')]);
  const goal = project ? G.get(project.goal_id) : null;
  if (goal) add('goal', 150, [u('Take one step'), p(' toward your goal: '), u(cut(goal.title, 60)), p('.')]);
  if (t.gain) add('gain', 120, [u(`Do it ${which}`), p(' for the gain you named: '), u(cut(t.gain)), p('.')]);
  else if (project && project.purpose) score += 40;
  const age = Math.max(0, Math.floor((new Date(now) - new Date(t.created_at || now)) / DAY));
  score += Math.min(age, 100);
  if (age >= 14) add('age', 0, [u('Do it or let it go'), p(': it has waited '), u(waited(age)), p('.')]);
  if (!found.length) add('ready', 0, [u('Pick it up'), p(': it is '), u('ready to do now'), p('.')]);

  const why = found[0].parts;
  const marked = why.filter((x) => x.u);
  return { t, kind: found[0].kind, score, why, action: marked[0].text, fact: marked[marked.length - 1].text, sentence: whyText(why), reasons: found };
}

export function suggestSix(tasks, opts = {}) {
  const { projects = [], goals = [], limit = 6, perReason = 2, taken = {} } = opts;
  const shared = { ...opts, projectById: new Map(projects.map((x) => [x.id, x])), liveGoals: new Map(goals.filter((g) => !g.status || g.status === 'active').map((g) => [g.id, g])) };
  const ranked = tasks.map((t) => whyFor(t, shared))
    .sort((a, b) => (b.score - a.score) || ((a.t.estimate_minutes || 999) - (b.t.estimate_minutes || 999)) || String(a.t.created_at).localeCompare(String(b.t.created_at)));
  const n = Math.max(0, Math.min(limit, ranked.length));
  const picks = [];
  const count = { ...taken };
  for (const r of ranked) { // the best of each reason first, two at most
    if (picks.length >= n) break;
    if ((count[r.kind] || 0) >= perReason) continue;
    count[r.kind] = (count[r.kind] || 0) + 1;
    picks.push(r);
  }
  for (const r of ranked) { // places still free: the next best, whatever the reason
    if (picks.length >= n) break;
    if (!picks.includes(r)) picks.push(r);
  }
  return picks.sort((a, b) => b.score - a.score);
}
