// Inbox, Today, Tags and Tag views.
import { db, esc, byId, isOpen, visible, taskSort, sortedTags, tagLabel, effectiveTagIds, tagStatus } from '../state.js';
import { livePeople, liveGroups, groupOf } from '../gtd.js';
import { isTickled, ticklerItems } from '../gtd.js';
import { taskList, treeList } from '../rows.js';
import { flattenTree, descendants } from '../tree.js';
import { filterBar, applyFilter, closedFor, withClosed, filterNote, sortTasks } from '../filter.js';
import { isAvailable } from '../availability.js';
import { activePlace } from '../places.js';
import { alertsNudge } from './alerts.js';
import { hashOffer } from '../capture-line.js';

// A #name left in an Inbox card's title, as a button on its row: file the card in the project of that name,
// or make that project (reopen it, when a completed one has the name) and file it there. js/main.js presses it.
function hashChip(t) {
  const o = hashOffer(t);
  if (!o) return '';
  const label = o.project ? `🗂️ File in ${esc(o.project.name)}` : o.completed ? `↻ Reopen “${esc(o.completed.name)}”` : `＋ New project “${esc(o.name)}”`;
  const title = o.project ? 'Move this card to that project and take the #name out of its title' : o.completed ? 'Reopen the completed project of that name and file this card in it' : 'Make this project and file this card in it';
  return `<button type="button" class="row-offer" data-hash-file="${t.id}" title="${title}">${label}</button>`;
}

// An Inbox item's own way to hand it off: opens the Delegate dialog (the word folds away on a phone).
const delegateButton = (t) => (t.in_inbox && isOpen(t) ? `<button type="button" class="btn small row-delegate" data-gtd="delegate" data-id="${t.id}" title="Delegate: hand this to someone and track it in Waiting For" aria-label="Delegate ${esc(t.title)}"><span aria-hidden="true">⏳</span><span class="row-delegate-word">Delegate</span></button>` : '');

export function viewInbox() {
  // Tickled items wait (hidden) until their day, then come back marked 📆.
  const items = db.tasks.filter((t) => t.in_inbox && !t.parent_id && visible(t) && !isTickled(t)).sort(taskSort);
  const open = items.filter(isOpen).length;
  const waitingInTickler = ticklerItems().length;
  // Inbox items can be broken into steps before they're clarified: show them as a tree.
  const withSteps = items.flatMap((t) => [t, ...descendants(t).filter(visible)]);
  return `${alertsNudge()}<div class="view-head"><h1 class="inbox">Inbox</h1>${open ? '<a class="btn small primary" href="#clarify">Process Inbox</a>' : ''}</div>
    <p class="view-sub">${open} item${open === 1 ? '' : 's'} to clarify${waitingInTickler ? ` · <a href="#tickler">${waitingInTickler} in the tickler</a>` : ''}${open ? ' · <a href="#added/all/inbox" title="These cards under the day each came in, oldest at the bottom">By date added</a>' : ''} · <a href="#sweep">Mind sweep</a></p>
    <form class="capture" data-capture><input type="text" name="title" placeholder="Capture anything…" autocomplete="off" enterkeyhint="done"><button class="btn primary">Add</button></form>
    ${treeList(flattenTree(withSteps), { lead: hashChip, extra: delegateButton }) || '<p class="empty">Inbox zero. Nice.</p>'}`;
}

export function viewTags() {
  // One pass over the open actions counts every tag (an action's own tags and its project's), rather
  // than a scan of every action for each tag: with 145 tags and 8,000 actions that took a minute.
  const counts = new Map();
  db.tasks.forEach((t) => { if (!isOpen(t)) return; effectiveTagIds(t).forEach((id) => counts.set(id, (counts.get(id) || 0) + 1)); });
  const row = (tag) => {
    const n = counts.get(tag.id) || 0;
    const st = tagStatus(tag);
    return `<a class="group-row ${tag.parent_id ? 'tag-child' : ''} ${st !== 'active' ? 'muted' : ''}" href="#tag/${tag.id}"><span>🏷️ ${esc(tag.name)}${st === 'on_hold' ? ' <span class="chip hold">⏸ on hold</span>' : ''}</span><span class="count">${n || ''}</span></a>`;
  };
  // Under a tag that holds people's own tags (Waiting), the people are arranged by their group on Waiting
  // For, with a small label per group. The tags themselves are unchanged.
  const personByTag = new Map(livePeople().filter((p) => p.tag_id).map((p) => [p.tag_id, p]));
  const groups = liveGroups();
  const all = sortedTags();
  const rows = all.filter((t) => !t.parent_id).map((root) => {
    const kids = all.filter((t) => t.parent_id === root.id);
    if (!groups.length || !kids.some((t) => personByTag.has(t.id))) return [root, ...kids].map(row).join('');
    const lab = (name) => `<div class="tag-lab">${esc(name)}</div>`;
    const loose = kids.filter((t) => personByTag.has(t.id) && !groupOf(personByTag.get(t.id)));
    const other = kids.filter((t) => !personByTag.has(t.id));
    return row(root) + groups.map((g) => { const l = kids.filter((t) => personByTag.has(t.id) && personByTag.get(t.id).group_id === g.id); return l.length ? lab(g.name) + l.map(row).join('') : ''; }).join('') + (loose.length ? lab('No group') + loose.map(row).join('') : '') + other.map(row).join('');
  }).join('');
  const dropped = sortedTags({ dropped: true }).filter((t) => tagStatus(t) === 'dropped');
  const held = sortedTags().filter((t) => t.status === 'on_hold').length;
  return `<div class="view-head"><h1 class="tags">Tags</h1><button class="btn small primary" data-act="new-tag">+ Tag</button></div>
    <p class="view-sub">Contexts, people and waiting-fors. A task can have several.${held ? ' Actions with an on-hold tag are parked: not available until the tag is active again.' : ' Put a tag like Someday on hold to park all its actions at once.'}</p>
    ${rows || '<p class="empty">No tags yet. Try Laptop, Phone, Errands, or Waiting : Person.</p>'}
    ${dropped.length ? `<details class="dropped-tags"><summary class="section-title">Dropped · ${dropped.length}</summary>${dropped.map(row).join('')}</details>` : ''}`;
}

// Active / On hold / Dropped, with what each means.
const TAG_STATUSES = [['active', 'Active', 'Its actions are available as usual.'], ['on_hold', 'On hold', 'Its actions are parked: not available anywhere until it’s active again.'], ['dropped', 'Dropped', 'Retired: hidden from tag pickers and the Tags list. It stays on old actions and doesn’t hold them.']];
const tagStatusHtml = (tag) => {
  const own = tag.status || 'active';
  const inherited = tagStatus(tag) !== own && tagStatus(tag) !== 'active' ? byId(db.tags, tag.parent_id) : null;
  return `<div class="tag-status"><div class="segmented" role="radiogroup" aria-label="Tag status">
      ${TAG_STATUSES.map(([v, l]) => `<label><input type="radio" name="tag_status" value="${v}" data-tag-status="${tag.id}" ${own === v ? 'checked' : ''}><span>${v === 'on_hold' ? '⏸ ' : ''}${l}</span></label>`).join('')}
    </div><p class="hint">${esc(TAG_STATUSES.find(([v]) => v === own)[2])}${inherited ? ` Its parent “${esc(inherited.name)}” is ${tagStatus(tag) === 'on_hold' ? 'on hold' : 'dropped'}, so this one is too.` : ''}</p></div>`;
};

export function viewTag(id) {
  const tag = byId(db.tags, id);
  if (!tag) return '<a class="back" href="#tags">‹ Tags</a><p class="empty">Tag not found.</p>';
  const ids = new Set([tag.id, ...db.tags.filter((t) => t.parent_id === tag.id).map((t) => t.id)]);
  const projects = db.projects.filter((p) => ['active', 'on_hold'].includes(p.status) && db.projectTags.some((x) => x.project_id === p.id && ids.has(x.tag_id)));
  const tagged = (t) => [...effectiveTagIds(t)].some((x) => ids.has(x));
  const local = db.tasks.filter(tagged);
  const directIds = db.taskTags.filter((x) => ids.has(x.tag_id)).map((x) => x.task_id);
  const taggedProjectIds = db.projectTags.filter((x) => ids.has(x.tag_id)).map((x) => x.project_id);
  const conds = [directIds.length && `id.in.(${directIds.slice(0, 300).join(',')})`, taggedProjectIds.length && `project_id.in.(${taggedProjectIds.join(',')})`].filter(Boolean);
  const closed = conds.length ? closedFor(`tag:${id}`, (q) => q.or(conds.join(','))) : [];
  const tasks = sortTasks(applyFilter(withClosed(local, closed)), taskSort);
  return `<a class="back" href="#tags">‹ Tags</a>
    <div class="view-head"><h1 class="tags">${esc(tagLabel(tag))}${tagStatus(tag) === 'on_hold' ? ' <span class="chip hold">⏸ on hold</span>' : ''}</h1><button class="btn small" data-edit-tag="${tag.id}">${activePlace(tag.place_id) ? `📍 ${esc(activePlace(tag.place_id).name)}` : 'Edit'}</button></div>
    ${tagStatusHtml(tag)}
    ${filterBar()}${filterNote(local)}
    <p class="view-sub">${local.filter(isOpen).length} open${projects.length ? ` · includes actions from ${projects.map((p) => `<a href="#project/${p.id}">${esc(p.name)}</a>`).join(', ')} (tagged project)` : ''}</p>
    ${taskList(tasks) || (local.some(isOpen) ? '<p class="empty">Nothing matches this filter.</p>' : '<p class="empty">Nothing tagged here.</p>')}`;
}

// Flagged: flagged actions plus every action in a flagged project, grouped by project.
// Flagged items waiting on Reading & watching (up next) are priorities there, not here.
export const isFlaggedTask = (t) => t.reading_state !== 'up_next' && (t.flagged || !!(t.project_id && (byId(db.projects, t.project_id) || {}).flagged));
export const flaggedBadgeCount = () => db.tasks.filter((t) => isFlaggedTask(t) && isAvailable(t)).length;

export function viewFlagged() {
  const local = db.tasks.filter(isFlaggedTask);
  const flaggedProjects = db.projects.filter((p) => p.flagged).map((p) => p.id);
  const closed = closedFor('flagged', (q) => q.or(['flagged.is.true', flaggedProjects.length && `project_id.in.(${flaggedProjects.join(',')})`].filter(Boolean).join(',')));
  const tasks = sortTasks(applyFilter(withClosed(local, closed)), taskSort);
  const groups = new Map();
  tasks.forEach((t) => { const k = t.project_id || ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); });
  const sections = [...groups.entries()].sort(([a], [b]) => (!a) - (!b) || ((byId(db.projects, a) || {}).name || '').localeCompare((byId(db.projects, b) || {}).name || ''))
    .map(([pid, list]) => {
      const p = pid && byId(db.projects, pid);
      const title = p ? `<a href="#project/${p.id}">${p.flagged ? '⚑ ' : ''}${esc(p.name)}</a>` : 'No project';
      return `<h2 class="section-title">${title} · ${list.length}</h2>${taskList(list, { showProject: false })}`;
    }).join('');
  return `<div class="view-head"><h1 class="flagged">Flagged</h1></div>
    ${filterBar()}${filterNote(local)}
    <p class="view-sub">${local.filter(isOpen).length} open · flag an action, or a whole project, to bring it here</p>
    ${sections || (local.some(isOpen) ? '<p class="empty">Nothing matches this filter.</p>' : '<p class="empty">Nothing flagged. Tap ⚑ on anything that matters now.</p>')}`;
}
