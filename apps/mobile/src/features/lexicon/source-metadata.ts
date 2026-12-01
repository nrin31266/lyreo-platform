export function sourceLabelKey(source: unknown) {
  if (source === 'viwiktionary') return 'lexicon.sourceVi' as const;
  if (source === 'enwiktionary') return 'lexicon.sourceEn' as const;
  if (source === 'wiktionary-wiktextract-raw') return 'lexicon.sourceWiktextract' as const;
  return null;
}

export type SourceMetadataField = { path: string[]; value: string };
export function parseSourceMetadata(raw: string | null): { fields: SourceMetadataField[]; invalid: boolean } {
  if (!raw) return { fields: [], invalid: false };
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || Array.isArray(value) || typeof value !== 'object') return { fields: [], invalid: true };
    const fields: SourceMetadataField[] = [];
    const visit = (node: unknown, path: string[]) => {
      if (node === null) return;
      if (typeof node === 'string' || typeof node === 'number' || typeof node === 'boolean') {
        fields.push({ path, value: String(node) });
      } else if (Array.isArray(node)) node.forEach((child, index) => visit(child, [...path, String(index + 1)]));
      else if (typeof node === 'object') Object.entries(node).forEach(([key, child]) => visit(child, [...path, key]));
    };
    visit(value, []);
    return { fields, invalid: false };
  } catch { return { fields: [], invalid: true }; }
}
