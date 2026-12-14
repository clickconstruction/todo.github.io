// One owner-scoped RPC per turn. Keep the original plan for apply. Previews make no library changes.
const key = { type: 'string', pattern: '^[A-Za-z][A-Za-z0-9_-]{0,47}$' };
const uuid = { type: 'string', format: 'uuid' };
const stage = { type: 'string', minLength: 1, maxLength: 80 };
const plan = {
  type: 'object',
  required: ['items'],
  additionalProperties: false,
  properties: {
    name: { type: 'string', maxLength: 120, description: 'New tree name. Supply either name or tree_id.' },
    tree_id: { ...uuid, description: 'Existing tree ID from trees list. Existing stage names can be used directly.' },
    stages: { type: 'array', maxItems: 24, items: stage, description: 'Only new stage names, in order.' },
    items: {
      type: 'array',
      minItems: 1,
      maxItems: 80,
      items: {
        type: 'object',
        required: ['key'],
        additionalProperties: false,
        properties: {
          key: { ...key, description: 'Unique short name used for references in this plan.' },
          kind: { type: 'string', enum: ['card', 'project', 'milestone', 'goal', 'destination'], default: 'card' },
          id: {
            ...uuid,
            description: 'Reuse an existing library item by ID and kind. Omit title, description and project.',
          },
          title: { type: 'string', minLength: 1, maxLength: 300, description: 'Name of a new item.' },
          description: { type: 'string', maxLength: 5000 },
          stage: { ...stage, description: 'Stage name. Omit only for items already placed here.' },
          project: { ...key, description: 'New cards only. Key of a project in the plan. Otherwise goes to Inbox.' },
          requires: {
            type: 'array',
            uniqueItems: true,
            maxItems: 79,
            items: key,
            description: 'Prerequisite keys. Independent peers have no link.',
          },
        },
      },
    },
  },
};
const idPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const previewPattern = new RegExp('^' + idPattern.source.slice(1, -1) + '[.][0-9a-f]{64}$');
const approved = { type: 'boolean', description: 'True only after the user explicitly approves this change.' };
const schema = (properties, required) => ({ type: 'object', additionalProperties: false, properties, required });
const check = (ok, message) => {
  if (!ok) throw new Error(message);
};
function object(value, fields) {
  check(
    value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).every((k) => Object.hasOwn(fields, k)),
    'Expected an object with only these fields: ' + Object.keys(fields).join(', '),
  );
}
function validate(p) {
  object(p, plan.properties);
  check('name' in p !== 'tree_id' in p, 'Supply either name for a new tree or tree_id to extend one.');
  if ('tree_id' in p) check(typeof p.tree_id === 'string' && idPattern.test(p.tree_id), 'Use a tree ID from trees list.');
  else check(typeof p.name === 'string' && p.name.trim() && p.name.length <= 120, 'Name the tree.');
  check(
    !('stages' in p) ||
      (Array.isArray(p.stages) &&
        p.stages.length <= 24 &&
        p.stages.every((s) => typeof s === 'string' && s.trim() && s.length <= 80)),
    'Supply up to 24 stage names.',
  );
  check(Array.isArray(p.items) && p.items.length > 0 && p.items.length <= 80, 'Supply 1–80 items.');
  const keys = new Set();
  for (const item of p.items) {
    const fields = plan.properties.items.items.properties;
    object(item, fields);
    for (const k of Object.keys(item)) if (k !== 'requires') check(typeof item[k] === 'string', 'Use text for ' + k + '.');
    check(
      item.key && new RegExp(key.pattern).test(item.key) && !keys.has(item.key),
      'Each key must be unique and start with a letter.',
    );
    keys.add(item.key);
    check(!('kind' in item) || fields.kind.enum.includes(item.kind), 'Unknown item kind.');
    if ('id' in item)
      check(
        idPattern.test(item.id) && !('title' in item || 'description' in item || 'project' in item),
        'Existing items use ID and kind without text edits.',
      );
    else check(item.title?.trim() && item.stage?.trim(), 'New items need a title and stage.');
    if ('requires' in item)
      check(
        Array.isArray(item.requires) && item.requires.length < 80 && item.requires.every((k) => typeof k === 'string'),
        'requires must list prerequisite keys.',
      );
  }
  for (const n of p.items)
    for (const ref of n.requires || []) check(keys.has(ref) && ref !== n.key, 'Invalid prerequisite for ' + n.key);
}

// Generate diagram identifiers ourselves. User labels cannot inject Mermaid syntax or HTML.
function diagram(preview) {
  const safe = (s) =>
    String(s)
      .replace(/[^\p{L}\p{N} .,_-]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 90) || 'Item';
  const ids = new Map(preview.items.map((n, i) => [n.key, 'n' + i]));
  const lines = ['flowchart LR'];
  preview.stages.forEach((s, i) => {
    const group = preview.items.filter((n) => n.stage === s.name);
    if (!group.length && !s.create) return;
    lines.push(`  subgraph s${i}["${safe(s.name)}"]`);
    for (const n of group) lines.push(`    ${ids.get(n.key)}["${safe(n.title)} (${n.kind})"]`);
    lines.push('  end');
  });
  for (const l of preview.links) lines.push(`  ${ids.get(l.from)} --> ${ids.get(l.to)}`);
  return lines.join('\n');
}
export function treeChangeTools() {
  return [
    {
      name: 'preview_tree',
      description:
        'Brainstorm a new Tech Tree or extend an existing one. Dry run with no saved items. Show the Mermaid diagram, descriptions, existing items, Inbox cards and new requirements to the user. Keep the exact plan and preview_id for apply_tree. Re-preview after edits. Example plan: {"name":"Bakery","stages":["Test","Launch"],"items":[{"key":"taste","stage":"Test","title":"Taste test"},{"key":"sale","stage":"Launch","title":"First sale","kind":"destination","requires":["taste"]}]}',
      inputSchema: schema({ plan }, ['plan']),
      async run(api, args) {
        object(args, { plan });
        validate(args.plan);
        const result = await api.q('rpc/mcp_tree_plan', {
          method: 'POST',
          body: { p_owner: api.userId, p_plan: args.plan },
        });
        return {
          ...result,
          mermaid: diagram(result),
          saved: false,
          note: 'Links affect every tree. No project is put on hold. Show the preview and ask before applying.',
        };
      },
    },
    {
      name: 'apply_tree',
      description:
        'Only after approval of preview_tree, send its preview_id and the identical plan. Adds all items, placements and dependencies atomically. Safe to retry the same preview. Save the returned change_id for undo.',
      inputSchema: schema({ plan, preview_id: { type: 'string' }, approved }, ['plan', 'preview_id', 'approved']),
      async run(api, args) {
        object(args, { plan, preview_id: true, approved });
        check(args.approved === true, 'Ask for approval of the preview first.');
        check(
          typeof args.preview_id === 'string' && previewPattern.test(args.preview_id),
          'Use the preview_id returned by preview_tree.',
        );
        validate(args.plan);
        const result = await api.q('rpc/mcp_tree_plan', {
          method: 'POST',
          body: { p_owner: api.userId, p_plan: args.plan, p_preview: args.preview_id },
        });
        return { ...result, url: 'https://todotooling.com/#horizons/tree/' + result.tree_id };
      },
    },
    {
      name: 'undo_tree_changes',
      description:
        'Without arguments, list the last ten active batches for this user. With a specific change_id and explicit approval, undo only that batch. New items are dropped and new placements archived. Reused items remain. If newer work conflicts, the entire undo is cancelled.',
      inputSchema: schema({ change_id: uuid, approved }, []),
      async run(api, args) {
        object(args, { change_id: uuid, approved });
        if (!Object.keys(args).length) {
          const rows = await api.q(
            `tree_changes?${api.u}&undone_at=is.null&select=id,created_at,result:receipt->result&order=created_at.desc&limit=10`,
          );
          return {
            recent: rows.map(({ id, created_at, result }) => ({
              change_id: id,
              created_at,
              tree: result.tree,
              tree_id: result.tree_id,
              created: result.created,
            })),
          };
        }
        check(
          args.approved === true && typeof args.change_id === 'string' && idPattern.test(args.change_id),
          'Confirm a specific change_id before undoing.',
        );
        return api.q('rpc/mcp_tree_undo', { method: 'POST', body: { p_owner: api.userId, p_change: args.change_id } });
      },
    },
  ];
}
