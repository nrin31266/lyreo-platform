import { Play } from 'lucide-react-native';
import { useCallback, useRef } from 'react';
import { View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { buildVocabularyGuessRoute } from '@/navigation/vocabulary-guess-route';
import { buildVocabularyPracticeRoute } from '@/navigation/vocabulary-practice-route';
import { listPracticeSessions } from '../study-practice-api';
import { formatSessionTimeLeft } from '../study-practice-helpers';
import { PRACTICE_MODE_META } from './practice-mode-meta';

export function PracticeResumeBanner({
  packId,
  unitId,
}: {
  packId?: string;
  unitId?: string;
}) {
  const { t } = useTranslation('mobile');
  const router = useRouter();
  const client = useApiClient();

  const query = useQuery({
    queryKey: queryKeys.vocabulary.sessionList({
      ...(packId ? { packId } : {}),
      ...(unitId ? { unitId } : {}),
      status: 'OPEN',
      page: 0,
      size: 3,
    }),
    queryFn: ({ signal }) =>
      listPracticeSessions(
        client,
        {
          ...(packId ? { packId } : {}),
          ...(unitId ? { unitId } : {}),
          status: 'OPEN',
          page: 0,
          size: 3,
        },
        signal,
      ),
    retry: false,
    staleTime: 15_000,
    refetchOnMount: true,
  });

  const { refetch } = query;
  const didMountRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!didMountRef.current) {
        didMountRef.current = true;
        return;
      }
      void refetch();
    }, [refetch]),
  );

  const items = Array.isArray(query.data?.items) ? query.data.items : [];
  const openSession = items.find(
    (s) => s.status === 'OPEN' && Date.parse(s.expiresAt) > Date.now(),
  );
  if (!openSession) return null;

  const meta = PRACTICE_MODE_META[openSession.mode] ?? PRACTICE_MODE_META.MIXED;
  const timeInfo = formatSessionTimeLeft(openSession.expiresAt);
  const timeText =
    timeInfo.kind === 'hours'
      ? t('vocabularyPractice.timeLeftHours', { hours: timeInfo.value })
      : timeInfo.kind === 'minutes'
        ? t('vocabularyPractice.timeLeftMinutes', { minutes: timeInfo.value })
        : t('vocabularyPractice.timeExpired');

  const resume = () => {
    if (openSession.mode === 'GUESS_WORD') {
      router.push(
        buildVocabularyGuessRoute({
          kind: 'RESUME',
          sessionId: openSession.id,
          ...(openSession.unitId ? { unitId: openSession.unitId } : {}),
        }),
      );
      return;
    }
    router.push(
      buildVocabularyPracticeRoute({
        kind: 'RESUME',
        sessionId: openSession.id,
        ...(openSession.unitId ? { unitId: openSession.unitId } : {}),
      }),
    );
  };

  return (
    <Card
      padding="sm"
      className="flex-row items-center gap-3 rounded-[20px] border-primary/20 bg-primary-subtle"
      onPress={resume}
    >
      <View className="h-11 w-11 items-center justify-center rounded-xl bg-surface-elevated">
        <Icon icon={meta.icon} size="control" tone={meta.tone} />
      </View>
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className="font-bold text-primary-subtle-foreground" numberOfLines={1}>
          {t('vocabularyPractice.resumeBannerTitle', {
            mode: t(`vocabularyStudy.modes.${openSession.mode}`),
          })}
        </Text>
        <Text variant="caption" className="text-primary-subtle-foreground/80" numberOfLines={1}>
          {openSession.unitTitle ? `${openSession.unitTitle} · ` : ''}
          {t('vocabularyPractice.historyQuestions', { count: openSession.questionCount })}
          {' · '}
          {timeText}
        </Text>
      </View>
      <Button
        size="sm"
        leftIcon={<Icon icon={Play} size="inline" tone="primaryForeground" />}
        onPress={resume}
      >
        {t('vocabularyPractice.resumeBannerCta')}
      </Button>
    </Card>
  );
}
