export function vocabularyNoteEntries(note: string) {
  const seen = new Set<string>();
  return note.split(/\r?\n|;/).flatMap((line) => {
    const match = /^\s*[-•]?\s*([^:=–]{1,80}?)\s*(?:[:=]|\s[–—-]\s)\s*(.+)$/.exec(line);
    if (!match?.[1] || !match[2]) return [];
    const term = match[1].trim();
    if (!term || term.split(/\s+/).length > 8) return [];
    const key = term.toLowerCase();
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ term, meaningVi: match[2].trim() }];
  });
}
