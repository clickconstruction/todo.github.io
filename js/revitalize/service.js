// Commit the reviewed card, tags, steps and dependencies together. The RPC returns
// the saved rows so an interrupted follow-up read can never cause a second apply.
import { app, db, sb, run, byId } from '../state.js';
import { afterTaskWrite } from '../data.js';

async function commit(name, args) {
  const user = app.user?.id;
  const result = await run(sb.rpc(name, args));
  if (user !== app.user?.id) throw new Error('The signed-in account changed. Refresh to see the current Inbox.');
  const { task, steps, tag_ids, waits } = result;
  for (const row of [task, ...steps]) {
    const existing = byId(db.tasks, row.id);
    if (existing) Object.assign(existing, row);
    else db.tasks.push(row);
  }
  db.taskTags = db.taskTags.filter(link => link.task_id !== task.id)
    .concat(tag_ids.map(tag_id => ({ task_id: task.id, tag_id })));
  // Replace only links on the new steps, including when realtime got here first.
  const created = new Set(steps.map(step => step.id));
  db.taskWaits = (db.taskWaits || []).filter(link => !created.has(link.task_id)).concat(waits);
  // Database triggers also move existing descendants with a change of project.
  // A failed refresh is reported by run(), but the transaction already succeeded.
  try { await afterTaskWrite(task); } catch (error) { console.warn('Card saved. Could not refresh related tasks.', error.message); }
  return result;
}

export function applyRevitalize(task, patch, file) {
  if (Object.hasOwn(patch, 'tag_ids')) {
    const expected = db.taskTags.filter(link => link.task_id === task.id).map(link => link.tag_id);
    patch = { expected_tag_ids: expected, ...patch };
  }
  return commit('revitalize_card', {
    p_id: task.id, p_updated_at: task.updated_at, p_patch: patch, p_file: !!file,
  });
}

export function undoRevitalize(undoId) {
  return commit('revitalize_undo', { p_undo_id: undoId });
}
