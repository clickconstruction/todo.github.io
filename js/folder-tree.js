// Folders inside folders. Folders are flat rows; a nested one says so in its name ("Jobs › OPHA", which is
// what the OmniFocus import writes for a folder inside a folder). These read that name: the folder a folder
// sits in, the folders inside one, and the name to show on a parent's page. No imports, so tests can use it.
export const SEP = ' › ';

const parts = (name) => String(name || '').split(SEP);

// The nearest folder above this one that exists (live before archived), or null at the top level.
// "Jobs › OPHA › Board" with no "Jobs › OPHA" folder sits in "Jobs".
export function parentFolder(folders, f) {
  const p = parts(f.name);
  for (let i = p.length - 1; i > 0; i--) {
    const name = p.slice(0, i).join(SEP);
    const same = folders.filter((x) => x.id !== f.id && x.name === name);
    if (same.length) return same.find((x) => !x.archived_at) || same[0];
  }
  return null;
}

// Every folder above this one, the top one first.
export function foldersAbove(folders, f) {
  const up = [];
  for (let x = parentFolder(folders, f), i = 0; x && i < 8; x = parentFolder(folders, x), i++) up.unshift(x);
  return up;
}

// Every folder inside this one, at any depth.
export const foldersInside = (folders, f) => folders.filter((x) => x.id !== f.id && x.name.startsWith(f.name + SEP));

// A folder's name as its parent's page shows it: "Jobs › OPHA" is "OPHA" on the page for Jobs.
export const nameUnder = (parent, f) => (parent && f.name.startsWith(parent.name + SEP) ? f.name.slice(parent.name.length + SEP.length) : f.name);
