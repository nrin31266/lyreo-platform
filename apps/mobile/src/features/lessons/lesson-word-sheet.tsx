import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { ErrorState } from '@/components/states/error-state';
import { LoadingState } from '@/components/states/loading-state';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { SaveWordButton } from '@/features/vocabulary/save-word-button';
import { savedTargetKey } from '@/features/vocabulary/saved-vocabulary-api';
import { useSavedVocabularyStatus } from '@/features/vocabulary/use-saved-vocabulary-status';
import type { LessonAnnotation, LessonSentence } from './types';

export type LessonWordSelection = {
  sentence: LessonSentence;
  term: string;
  annotation?: LessonAnnotation;
};

type LexiconDetail = {
  headwordId: string;
  canonicalForm: string;
  licenseText: string | null;
  senses: {
    id: string;
    partOfSpeech: string | null;
    definitionEn: string | null;
    translationVi: string | null;
  }[];
};

export function LessonWordSheet({ selection, lessonId, revision, onClose }: {
  selection: LessonWordSelection;
  lessonId: string;
  revision: number;
  onClose: () => void;
}) {
  const { t } = useTranslation(['mobile', 'common']);
  const client = useApiClient();
  const { sentence, annotation } = selection;
  const term = selection.term
    .trim()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
    .slice(0, 120)
    || selection.term.trim().slice(0, 120);
  const headwordId = annotation?.headwordId;
  const search = useQuery({
    queryKey: [...queryKeys.lexicon.search(term), 'lesson'],
    enabled: !headwordId && Boolean(term),
    queryFn: ({ signal }) => client.request<{ results: { entryId: string }[] }>(
      `/api/v1/lexicon/search?q=${encodeURIComponent(term)}&limit=1`, { signal },
    ),
  });
  const entryId = search.data?.results[0]?.entryId;
  const detail = useQuery({
    queryKey: headwordId ? queryKeys.lexicon.byHeadword(headwordId) : queryKeys.lexicon.entry(entryId ?? ''),
    enabled: Boolean(headwordId || entryId),
    queryFn: ({ signal }) => client.request<LexiconDetail>(headwordId
      ? `/api/v1/lexicon/by-headword/${encodeURIComponent(headwordId)}`
      : `/api/v1/lexicon/${encodeURIComponent(entryId!)}`, { signal }),
  });
  const entry = detail.data;
  const saved = useSavedVocabularyStatus(entry?.senses.map(sense => ({
    type: 'LEXICON_SENSE' as const, lexiconSenseId: sense.id,
  })) ?? [], 15_000);
  const failure = search.error ?? detail.error;
  const missing = failure instanceof ApiError && failure.kind === 'notFound';
  const context = {
    contextSentence: sentence.expectedText ?? sentence.text,
    contextTranslationVi: sentence.translation ?? undefined,
    sourceContextType: 'LESSON',
    sourceContextId: lessonId,
    sourceEntryId: sentence.id,
    sourceRevision: revision,
  };

  return (
    <Sheet open onClose={onClose} title={entry?.canonicalForm ?? term} closeLabel={t('common:actions.close')}>
      <View className="gap-3 pb-3">
        {annotation?.explanation ? <Text>{annotation.explanation}</Text> : null}
        {search.isLoading || detail.isLoading ? <LoadingState label={t('lessons.lookup.loading')} /> : null}
        {failure && !missing ? (
          <ErrorState message={t('lessons.lookup.failed')} onRetry={() => {
            if (search.error) void search.refetch();
            else void detail.refetch();
          }} />
        ) : null}
        {missing || (search.isSuccess && !entryId) ? <Text variant="caption">{t('lessons.lookup.empty')}</Text> : null}
        {saved.isError ? <Text variant="caption">{t('lexicon.savedStateUnknown')}</Text> : null}
        {entry?.senses.map((sense) => (
          <View className="gap-1.5" key={sense.id}>
            {sense.partOfSpeech ? <Text variant="caption">{sense.partOfSpeech}</Text> : null}
            {sense.translationVi ? <Text>{sense.translationVi}</Text> : null}
            {sense.definitionEn ? <Text>{sense.definitionEn}</Text> : null}
            <SaveWordButton
              controlled={!saved.isError}
              disabled={saved.isLoading}
              saved={saved.savedLexiconSenseIds.has(sense.id)}
              cardId={saved.cardIdByTargetKey.get(savedTargetKey({ type: 'LEXICON_SENSE', lexiconSenseId: sense.id }))}
              item={{
                ...context,
                headwordId: entry.headwordId,
                term: entry.canonicalForm,
                lexiconSenseId: sense.id,
                partOfSpeech: sense.partOfSpeech ?? undefined,
                meaningVi: sense.translationVi ?? undefined,
                definitionEn: sense.definitionEn ?? undefined,
              }}
            />
          </View>
        ))}
        {annotation && !entry?.senses.length && !search.isLoading && !detail.isLoading && (!failure || missing) ? (
          <SaveWordButton item={{ ...context, term, headwordId: entry?.headwordId, meaningVi: annotation.explanation }} />
        ) : null}
      </View>
    </Sheet>
  );
}
