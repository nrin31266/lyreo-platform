import { ApiError } from '@/api/errors';
import type { SaveVocabularyItemInput } from './use-save-vocabulary';
import type { EntryAudioSlot, EntryMediaSlot, StudyEntry, StudyPack, StudySense, StudyUnit } from './study-types';

export function packTitle(pack: Pick<StudyPack, 'titleEn' | 'titleVi'>, locale: string) {
  return locale.startsWith('vi') ? pack.titleVi?.trim() || pack.titleEn : pack.titleEn || pack.titleVi || '';
}
export function unitLevelBadge({ title, level }: Pick<StudyUnit, 'title' | 'level'>) {
  return title === level || title.startsWith(`${level} · `) ? undefined : level;
}
export function primaryMeaning(sense: StudySense | undefined, locale: string) {
  return locale.startsWith('vi') ? sense?.meaningVi || sense?.definitionEn || '' : sense?.definitionEn || sense?.meaningVi || '';
}
export function protectedEntryMedia(entry: StudyEntry, slot: EntryMediaSlot): string | null {
  const asset = entry[`${slot}Id`];
  const expected = asset ? `/api/v1/vocabulary/entries/${entry.id}/media/${asset}` : null;
  return expected && entry[`${slot}Url`] === expected ? expected : null;
}
export function vocabularyAudioCacheKey(entry: StudyEntry, slot: EntryAudioSlot) {
  return `vocabulary:${entry.id}:${entry.revision}:${entry[`${slot}Id`]}`;
}
export function protectedPackCover(pack: StudyPack): string | null {
  const expected = `/api/v1/vocabulary/packs/${pack.id}/cover`;
  return pack.coverImageId && pack.coverUrl === expected ? expected : null;
}
export function publicAttributionUrl(raw: string | null): string | null {
  try {
    const url = new URL(raw ?? '');
    return url.protocol === 'https:' && !url.username && !url.password && !url.port
      && ['github.com', 'creativecommons.org'].includes(url.hostname) ? url.toString() : null;
  } catch { return null; }
}
export function studyErrorKey(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 403) return 'vocabularyStudy.errors.access' as const;
    if (error.status === 404) return 'vocabularyStudy.errors.notFound' as const;
    if (error.kind === 'network' || error.kind === 'timeout') return 'vocabularyStudy.errors.network' as const;
    if (error.kind === 'rateLimited') return 'vocabularyStudy.errors.rateLimited' as const;
  }
  return 'vocabularyStudy.errors.load' as const;
}
export function entrySaveInput(entry: StudyEntry, unitId: string, senseIndex: number): SaveVocabularyItemInput {
  const sense = entry.content.senses[senseIndex];
  if (!sense) throw new Error('Select an existing entry sense');
  return {
    sourceEntryId: entry.id, senseIndex, sourceRevision: entry.revision,
    sourceContextType: 'VOCABULARY', sourceContextId: unitId, term: entry.term, partOfSpeech: sense.pos,
    ...(sense.meaningVi ? { meaningVi: sense.meaningVi } : {}),
    ...(sense.definitionEn ? { definitionEn: sense.definitionEn } : {}),
    ...(entry.content.examples[0] ? { contextSentence: entry.content.examples[0] } : {}),
    ...(entry.content.examplesVi?.[0] ? { contextTranslationVi: entry.content.examplesVi[0] } : {}),
  };
}

export function revealAudioAssetId(entryId: string, url?: string | null): string | null {
  const prefix = `/api/v1/vocabulary/entries/${entryId}/media/`;
  const id = url?.startsWith(prefix) ? url.slice(prefix.length) : '';
  return /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ? id : null;
}
