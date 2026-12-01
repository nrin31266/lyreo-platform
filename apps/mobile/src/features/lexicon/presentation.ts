import { ApiError } from '@/api/errors';
import type { LexiconEntryTarget } from '@/navigation/routes';
import type { LexiconEntry, LexiconSense, ReadingMode } from './types';

export function firstRouteParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? (value.length === 1 ? value[0] : undefined) : value;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseLexiconTarget(params: {
  entryId?: string | string[];
  headwordId?: string | string[];
}): LexiconEntryTarget | null {
  if (params.entryId !== undefined && params.headwordId !== undefined) return null;
  const entryId = firstRouteParam(params.entryId);
  const headwordId = firstRouteParam(params.headwordId);
  if (entryId && UUID.test(entryId)) return { entryId };
  if (headwordId && UUID.test(headwordId)) return { headwordId };
  return null;
}

export function senseDefinition(sense: LexiconSense, mode: ReadingMode): string | null {
  return (mode === 'en-vi' ? sense.translationVi : sense.definitionEn)?.trim() || null;
}

export function availableReadingModes(entry: LexiconEntry): ReadingMode[] {
  return entry.readingModes.filter(mode => entry.senses.some(sense => senseDefinition(sense, mode)));
}

export function preferredReadingMode(entry: LexiconEntry, locale: string, senseId?: string): ReadingMode {
  const preferred = locale.toLowerCase().startsWith('vi') ? 'en-vi' : 'en-en';
  const modes = availableReadingModes(entry);
  const requested = entry.senses.find(sense => sense.id === senseId);
  if (requested) {
    const readable = modes.filter(mode => senseDefinition(requested, mode));
    if (readable.length) return readable.includes(preferred) ? preferred : readable[0];
  }
  return modes.includes(preferred) ? preferred : modes[0] ?? preferred;
}

export function senseGroups(entry: LexiconEntry, mode: ReadingMode) {
  return entry.items.map(item => ({
    item,
    senses: entry.senses.filter(sense => sense.itemId === item.id && senseDefinition(sense, mode)),
  })).filter(group => group.senses.length > 0);
}

export function readableExamples(sense: LexiconSense) {
  return sense.examples.flatMap(example => typeof example.text === 'string' && example.text.trim()
    ? [{ text: example.text, translation: typeof example.translation === 'string' ? example.translation : null }]
    : []);
}

export function lexiconErrorKey(error: unknown, saving = false) {
  if (error instanceof ApiError) {
    if (error.kind === 'rateLimited') return 'lexicon.errors.rateLimited' as const;
    if (error.kind === 'network' || error.kind === 'timeout') return 'lexicon.errors.network' as const;
    if (error.kind === 'notFound') return 'lexicon.errors.notFound' as const;
    if (error.kind === 'validation') return 'lexicon.errors.validation' as const;
  }
  return saving ? 'lexicon.errors.save' as const : 'lexicon.errors.load' as const;
}

// Only a relative endpoint for this entry/recording may reach the authenticated media engine.
export function protectedPronunciationEndpoint(entryId: string, recording: { id: string; audioEndpoint: string | null }) {
  const expected = `/api/v1/lexicon/${entryId}/pronunciations/${recording.id}/audio`;
  return recording.audioEndpoint === expected ? expected : null;
}

/** Preserve source metadata, but use HTTPS when opening trusted public attribution pages. No bearer downloader. */
export function recordingAttributionLink(value: string): string | null {
  try {
    const link = new URL(value);
    if (!['http:', 'https:'].includes(link.protocol) || link.username || link.password || link.port || link.hash
      || !['commons.wikimedia.org', 'creativecommons.org', 'www.gnu.org'].includes(link.hostname)) return null;
    link.protocol = 'https:';
    return link.toString();
  } catch { return null; }
}
