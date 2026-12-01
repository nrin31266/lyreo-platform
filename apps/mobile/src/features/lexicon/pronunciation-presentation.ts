import { ApiError } from '@/api/errors';
import { protectedPronunciationEndpoint } from './presentation';
import type { LexiconEntry } from './types';

export function pronunciationChoices(entry: LexiconEntry) {
  const all = entry.pronunciationVariants.flatMap(variant => variant.recordings.map(recording => ({ variant, recording })));
  const quick = ['UK', 'US', 'AU'].flatMap(region => {
    const candidates = all.filter(({ recording, variant }) => variant.form === entry.canonicalForm && recording.regions.includes(region) && protectedPronunciationEndpoint(entry.id, recording));
    // Stable sorting keeps source order for equal evidence. IPA belongs only to this variant/recording.
    candidates.sort((a, b) => Number(Boolean(b.variant.notation)) - Number(Boolean(a.variant.notation)));
    return candidates.length ? [{ ...candidates[0], region }] : [];
  });
  const selected = new Set(quick.map(choice => choice.recording.id));
  const seen = new Set<string>();
  const additional = all.filter(({ recording }) => {
    if (selected.has(recording.id) || seen.has(recording.id)) return false;
    seen.add(recording.id);
    return true;
  });
  return { quick, additional, notationOnly: entry.pronunciationVariants.filter(variant => !variant.recordings.length) };
}

export function pronunciationErrorKey(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 404) return 'lexicon.audioMissing' as const;
    if (error.code === 'AUDIO_CACHE_NOT_CONFIGURED') return 'lexicon.audioConfiguration' as const;
    if (error.code === 'AUDIO_PREPARATION_BUSY') return 'lexicon.audioBusy' as const;
    if (error.status === 429 || error.code === 'AUDIO_SOURCE_BUSY') return 'lexicon.audioLimited' as const;
    if (error.kind === 'network' || error.kind === 'timeout' || error.code === 'AUDIO_SOURCE_TIMEOUT' || error.code === 'AUDIO_SOURCE_UNAVAILABLE') return 'lexicon.audioNetwork' as const;
    if (error.code === 'AUDIO_SOURCE_NOT_FOUND') return 'lexicon.audioMissing' as const;
    if (error.code?.startsWith('AUDIO_')) return 'lexicon.audioSystem' as const;
  }
  return 'lexicon.audioError' as const;
}
