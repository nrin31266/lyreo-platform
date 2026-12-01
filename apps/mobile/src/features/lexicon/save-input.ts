import type { SaveVocabularyItemInput } from '@/features/vocabulary/use-save-vocabulary';
import { readableExamples } from './presentation';
import type { LexiconEntry, LexiconSense } from './types';

export function buildLexiconSaveInput(entry: LexiconEntry, sense: LexiconSense): {
  input: SaveVocabularyItemInput;
  tooLong: boolean;
} {
  const example = readableExamples(sense)[0];
  const input: SaveVocabularyItemInput = {
    headwordId: entry.headwordId,
    lexiconSenseId: sense.id,
    term: entry.canonicalForm,
    partOfSpeech: sense.partOfSpeech,
    ...(sense.translationVi ? { meaningVi: sense.translationVi } : {}),
    ...(sense.definitionEn ? { definitionEn: sense.definitionEn } : {}),
    ...(example ? { contextSentence: example.text } : {}),
    ...(example?.translation ? { contextTranslationVi: example.translation } : {}),
    sourceContextType: 'LEXICON',
    sourceContextId: entry.id,
  };
  // Pronunciation groups may have no verified sense scope. Do not attach a guessed IPA/asset.
  const limits = { term: 200, partOfSpeech: 64, meaningVi: 1000, definitionEn: 1000, contextSentence: 1000, contextTranslationVi: 1000 } as const;
  const tooLong = Object.entries(limits).some(([field, max]) => {
    const value = input[field as keyof typeof limits];
    return typeof value === 'string' && value.length > max;
  });
  return { input, tooLong };
}
