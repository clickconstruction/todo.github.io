// A capture box with no chips reads its line as the quick entry does (js/capture-grammar.js): #project, @tag,
// due fri, plan fri, "→ gain"; not a bare day word, since there are no chips here to show what was read. A #name
// no project has stays in the title, and the toast offers to make that project (or to reopen a completed one of
// that name); the card then moves there with a clean title. The Inbox box and a project's own box (js/main.js)
// and the mind sweep's box (js/views/sweep.js) all go through here, so they read the same marks.
// The toast is gone in six seconds, so the offer also stays on the card's row in the Inbox (hashOffer, fileByHash):
// a #name left in a title is a button that makes the project, or files the card in the project of that name.
import { db, app, byId, toast, tagLabel, sortedTags } from './state.js';
import { capture, setLinks, projectNamed, insertProject, updateTask } from './data.js';
import { atDefaultTime } from './dates.js';
import { parseCapture, hashProject, dayLabel } from './capture-grammar.js';

const liveProjects = () => db.projects.filter((p) => p.status === 'active' || p.status === 'on_hold');
// What a line says, before anything is saved: {title, project?, tags, due?, planned?, gain?, unknownProject?, chips}.
export const readLine = (line) => parseCapture(line, { projects: liveProjects(), tags: sortedTags().map((g) => ({ id: g.id, name: g.name, label: tagLabel(g) })), bareDay: false });

export async function captureLine(line, extra = {}) {
  const a = readLine(line);
  if (!a.title) return null;
  const at = (day, key) => atDefaultTime(new Date(`${day}T12:00:00`), key).toISOString();
  const row = await capture(a.title, { ...extra, ...(a.gain ? { gain: a.gain } : {}), ...(!extra.project_id && a.project ? { project_id: a.project.id, in_inbox: false } : {}), ...(a.due ? { due_at: at(a.due, 'due_at') } : {}), ...(a.planned ? { planned_at: at(a.planned, 'planned_at') } : {}) });
  if (!row) return null;
  if (a.tags.length) { await setLinks('task_tags', 'taskTags', 'task_id', row.id, a.tags.map((x) => x.id)); app.render(); }
  const project = row.project_id && byId(db.projects, row.project_id);
  const when = [a.due && `due ${dayLabel(a.due)}`, a.planned && `planned ${dayLabel(a.planned)}`].filter(Boolean).join(' · ');
  const where = project ? `Captured to ${project.name}` : 'Captured to Inbox';
  if (a.unknownProject && !project) {
    const name = a.unknownProject;
    const { completed } = projectNamed(name);
    toast(`${where} · no project named “${name}” yet`, { label: completed ? `Reopen ${completed.name}` : `Make ${name}`, run: () => fileByHash(byId(db.tasks, row.id) || row) });
  } else if (a.chips.length) toast(`${where}${when ? ` · ${when}` : ''}`);
  return row;
}

// What the #name in an Inbox card's title offers: { project } when a live project has that name (file it there),
// { name, completed } when none has (make it, or reopen the completed one of that name), null when there is no
// #name. Emailed cards are left alone: a subject's "#A-1234" is an order number, not a project.
export function hashOffer(t) {
  if (!t || !t.in_inbox || t.completed_at || t.dropped_at || t.source === 'email' || !String(t.title || '').includes('#')) return null;
  const a = hashProject(t.title, liveProjects());
  if (a.project) return { project: a.project };
  return a.unknownProject ? { name: a.unknownProject, completed: projectNamed(a.unknownProject).completed } : null;
}

// Take the offer: the project is made (or reopened) when it has to be, and the card moves there with the #name
// out of its title. Undo puts the card back in the Inbox as it was; a project that was made stays.
export async function fileByHash(t) {
  const offer = hashOffer(t);
  if (!offer) return null;
  const p = offer.project || await insertProject(offer.name);
  if (!p) return null;
  const before = { project_id: t.project_id || null, in_inbox: true, title: t.title };
  const clean = hashProject(t.title, [p]).title; // the name is a project now, so it leaves the title
  await updateTask(byId(db.tasks, t.id) || t, { project_id: p.id, in_inbox: false, title: clean || t.title });
  toast(`Moved to ${p.name}`, { label: 'Undo', run: () => { const now = byId(db.tasks, t.id); if (now) updateTask(now, before); } });
  return p;
}
