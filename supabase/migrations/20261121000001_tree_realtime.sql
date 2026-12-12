-- Trees: told at once. The app's tree pages listen for changes to the rows they draw from, so a move on
-- another device or a card Claude finished shows on an open tree without waiting for the next timed look
-- (js/views/tree-canvas.js, listen). Realtime sends a table's changes only when the table is in its
-- publication; each listener still gets only the rows its own RLS lets it read, and the app asks for the
-- owner's rows. None of these tables has a delete path (forbid_delete), so no delete is ever told.
-- task_waits stays out: its rows are deleted outright, and a delete is told to every listener.
do $$
declare t text;
begin
  foreach t in array array['trees', 'tree_stages', 'tree_items', 'tree_links', 'goals', 'projects', 'tasks'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
