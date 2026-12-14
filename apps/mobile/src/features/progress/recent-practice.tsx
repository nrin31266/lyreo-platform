import { useQuery } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import { Award, Layers, SpellCheck } from 'lucide-react-native';
import { useMemo } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { Icon } from '@/components/ui/icon';
import { ListItem } from '@/components/ui/list-item';
import { ListSection } from '@/components/ui/list-section';
import { SectionHeader } from '@/components/ui/section-header';
import { Skeleton } from '@/components/ui/skeleton';
import { useAssessmentSessions } from '@/features/assessment/assessment-queries';
import { listPracticeSessions } from '@/features/vocabulary/study-practice-api';
import { buildGrammarQuizRoute } from '@/navigation/grammar-route';
import { APP_ROUTES } from '@/navigation/routes';
import { buildToeicSessionRoute } from '@/navigation/toeic-route';
import { buildVocabularyGuessRoute } from '@/navigation/vocabulary-guess-route';
import { buildVocabularyPracticeRoute } from '@/navigation/vocabulary-practice-route';

const status = 'SUBMITTED' as const;
const size = 4;
type RecentEntry = { id: string; label: string; caption: string; href: Href };

export function RecentPractice() {
  const { t, i18n } = useTranslation('mobile');
  const router = useRouter();
  const client = useApiClient();
  const grammar = useAssessmentSessions({ domain: 'grammar', status, size });
  const toeic = useAssessmentSessions({ domain: 'toeic', status, size });
  const vocabulary = useQuery({
    queryKey: queryKeys.vocabulary.sessionList({ status, size }),
    queryFn: ({ signal }) => listPracticeSessions(client, { status, size }, signal),
    refetchOnMount: 'always',
  });
  const date = useMemo(() => new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'medium' }), [i18n.resolvedLanguage]);
  const caption = (submitted: string | null, created: string, correct?: number | null, total?: number | null) => {
    const timestamp = Date.parse(submitted ?? created);
    const time = Number.isFinite(timestamp) ? date.format(timestamp) : t('progress.noData');
    return correct != null && total != null && Number.isSafeInteger(correct) && Number.isSafeInteger(total)
      && total > 0 && correct >= 0 && correct <= total
      ? t('progress.sessionResult', { time, correct, total }) : time;
  };
  const sections = [
    {
      key: 'vocabulary', title: t('progress.vocabulary'), query: vocabulary, history: APP_ROUTES.vocabulary.history,
      items: vocabulary.data?.items.map((item): RecentEntry => ({
        id: item.id,
        label: item.unitTitle ?? t('progress.vocabulary'),
        caption: caption(item.submittedAt, item.createdAt, item.correctCount, item.totalCount),
        href: item.mode === 'GUESS_WORD'
          ? buildVocabularyGuessRoute({ kind: 'RESUME', sessionId: item.id, unitId: item.unitId ?? undefined })
          : buildVocabularyPracticeRoute({ kind: 'RESUME', sessionId: item.id, unitId: item.unitId ?? undefined }),
      })),
    },
    {
      key: 'grammar', title: t('progress.grammar'), query: grammar, history: APP_ROUTES.grammar.history,
      items: grammar.data?.items.map((item): RecentEntry => ({
        id: item.id,
        label: item.title,
        caption: caption(item.submittedAt, item.createdAt, item.result?.correct, item.result?.total),
        href: buildGrammarQuizRoute({ kind: 'RESUME', sessionId: item.id }),
      })),
    },
    {
      key: 'toeic', title: 'TOEIC', query: toeic, history: APP_ROUTES.toeic.history,
      items: toeic.data?.items.map((item): RecentEntry => ({
        id: item.id,
        label: item.title,
        caption: caption(item.submittedAt, item.createdAt, item.result?.correct, item.result?.total),
        href: buildToeicSessionRoute({ kind: 'RESUME', sessionId: item.id }),
      })),
    },
  ];
  const hasHistory = sections.some((section) => section.items?.length);
  if (!hasHistory && sections.every(({ query }) => query.isSuccess)) {
    return <EmptyState title={t('progress.noRecentPractice')} message={t('progress.noRecentPracticeHelp')} />;
  }
  return <>
    <SectionHeader title={t('progress.recentPractice')} />
    {sections.map(({ key, title, history, query, items }) => query.isSuccess && !items?.length ? null : (
      <ListSection key={key} title={title}>
        {query.isPending ? <Skeleton className="m-3 h-12" /> : null}
        {query.isError ? <ErrorState onRetry={() => void query.refetch()} /> : null}
        {items?.map((item, index) => (
          <ListItem
            key={item.id}
            title={item.label}
            subtitle={item.caption}
            left={(
              <View className="h-9 w-9 items-center justify-center rounded-xl bg-primary-subtle">
                <Icon
                  icon={key === 'vocabulary' ? Layers : key === 'grammar' ? SpellCheck : Award}
                  size={18}
                  tone="primary"
                />
              </View>
            )}
            className={index ? 'border-t border-border/70' : undefined}
            showChevron
            onPress={() => router.push(item.href)}
          />
        ))}
        <ListItem
          title={t('progress.seeHistory')}
          className="border-t border-border/70"
          showChevron
          onPress={() => router.push(history)}
        />
      </ListSection>
    ))}
  </>;
}
