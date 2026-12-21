import { HttpError, type ApiClient } from '@/api/client';
import type { LexiconEntry, LexiconSense } from '@/lexicon/types';

export type Context = { sentence: string; translationVi?: string };
export const endpoint = '/api/v1/vocabulary/saved-items';
export type Cards = Map<string, string | null>;
type Row = {
  target: { type: 'LEXICON_SENSE'; lexiconSenseId: string };
  saved: boolean;
  cardId: string | null;
};

export function saveInput(entry: LexiconEntry, sense: LexiconSense, context?: Context) {
  const example = sense.examples.find(item => typeof item.text === 'string' && item.text.trim());
  const sentence = context?.sentence.trim()
    ? context.sentence : typeof example?.text === 'string' ? example.text : undefined;
  const translation = context?.sentence.trim()
    ? context.translationVi : typeof example?.translation === 'string' ? example.translation : undefined;
  // Never infer a recording or IPA from the first headword-level pronunciation.
  const input = {
    headwordId: entry.headwordId,
    lexiconSenseId: sense.id,
    term: entry.canonicalForm,
    partOfSpeech: sense.partOfSpeech,
    meaningVi: sense.translationVi || undefined,
    definitionEn: sense.definitionEn || undefined,
    contextSentence: sentence,
    contextTranslationVi: translation || undefined,
    sourceContextType: 'LEXICON',
    sourceContextId: entry.id,
  };
  if (input.term.length > 200 || input.partOfSpeech.length > 64
    || [input.meaningVi, input.definitionEn, sentence, translation].some(value => value && value.length > 1000)) return null;
  return input;
}

export async function readCards(api: ApiClient, ids: string[], signal: AbortSignal) {
  const cards: Cards = new Map();
  async function read(batch: string[]) {
    const targets = batch.map(lexiconSenseId => ({ type: 'LEXICON_SENSE', lexiconSenseId }));
    const result = await api.request<{ statuses: Row[] }>(endpoint + '/status', {
      method: 'POST', signal, body: JSON.stringify({ targets }),
    });
    if (!Array.isArray(result?.statuses) || result.statuses.length !== batch.length) throw new HttpError(502);
    for (const [index, row] of result.statuses.entries()) {
      if (row?.target?.type !== 'LEXICON_SENSE' || row.target.lexiconSenseId !== batch[index]
        || typeof row.saved !== 'boolean'
        || (row.saved ? typeof row.cardId !== 'string' || !row.cardId.trim() : row.cardId != null)) {
        throw new HttpError(502, 'INVALID_RESPONSE');
      }
      cards.set(batch[index], row.cardId ?? null);
    }
  }
  // Core caps each batch at 100. Bound parallel reads on entries with many senses.
  for (let i = 0; i < ids.length; i += 200) {
    await Promise.all([read(ids.slice(i, i + 100)), i + 100 < ids.length && read(ids.slice(i + 100, i + 200))]);
  }
  return cards;
}
