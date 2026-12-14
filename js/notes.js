// A revision can contain the whole previous note. Don't add that text twice.
// Retain the original string exactly, even its indentation and trailing lines.
export function noteAddition(previous, proposal) {
  const old = previous.trim(), text = proposal.trim();
  if (!old) return text;
  if (text === old) return '';
  if (text.startsWith(old) && /^[ \t]*\r?\n/.test(text.slice(old.length))) return text.slice(old.length).trim();
  if (text.endsWith(old) && /\n[ \t]*$/.test(text.slice(0, -old.length))) return text.slice(0, -old.length).trim();
  return text;
}

export function appendNotes(previous, addition) {
  const text = addition.trim();
  if (!text) return previous;
  const separator = !previous.trim() || /\n\r?\n$/.test(previous) ? '' : previous.endsWith('\n') ? '\n' : '\n\n';
  return previous + separator + text;
}
