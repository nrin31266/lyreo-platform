import { Play, Trash2 } from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Text } from '@/components/ui/text';
import { getMobileEnv } from '@/config/env';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import { buildVocabularyGuessRoute } from '@/navigation/vocabulary-guess-route';
import { buildVocabularyPracticeRoute } from '@/navigation/vocabulary-practice-route';
import { getPracticeCoordinator } from '../practice-session-store';
import { discardPracticeSession, listPracticeSessions } from '../study-practice-api';
import { clearPracticeDraft } from '../study-practice-draft-store';
import { formatSessionTimeLeft } from '../study-practice-helpers';
import { studyErrorKey } from '../study-presentation';
import { PRACTICE_MODE_META } from './practice-mode-meta';

function resolveBaseUrl(): string {
  try {
    return getMobileEnv().coreApiUrl;
  } catch {
    return 'default';
  }
}

export function PracticeResumeBanner({
  packId,
  unitId,
}: {
  packId?: string;
  unitId?: string;
}) {
  const { t } = useTranslation(['mobile', 'common']);
  const router = useRouter();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const gate = useOptionalLearnerGate();
  const learnerId = gate?.status === 'ready' ? gate.me.id : 'anonymous';
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [discardError, setDiscardError] = useState<unknown>(null);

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

  const { refetch, dataUpdatedAt } = query;
  const didMountRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!didMountRef.current) {
        didMountRef.current = true;
        return;
      }
      if (Date.now() - dataUpdatedAt > 15_000) {
        void refetch();
      }
    }, [dataUpdatedAt, refetch]),
  );

  const items = Array.isArray(query.data?.items) ? query.data.items : [];
  const openSession = items.find(
    (s) =>
      s.status === 'OPEN'
      && Date.parse(s.expiresAt) > Date.now()
      && (!unitId || s.unitId === unitId),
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

  const confirmDiscardSession = async () => {
    if (discarding) return;
    setDiscarding(true);
    setDiscardError(null);
    try {
      await discardPracticeSession(client, openSession.id);
      await clearPracticeDraft(learnerId, resolveBaseUrl(), openSession.id).catch(() => undefined);
      if (openSession.mode === 'GUESS_WORD' && gate?.status === 'ready') {
        await getPracticeCoordinator(gate.me.id, resolveBaseUrl(), client)
          .clearSessionId(openSession.id)
          .catch(() => undefined);
      }
      setConfirmDiscard(false);
      await queryClient.invalidateQueries({ queryKey: queryKeys.vocabulary.sessions() });
    } catch (failure) {
      setDiscardError(failure);
      setConfirmDiscard(false);
    } finally {
      setDiscarding(false);
    }
  };

  return (
    <>
      {discardError ? (
        <AlertBanner tone="error" message={t(studyErrorKey(discardError))} />
      ) : null}
      <Card
        padding="sm"
        className="flex-row items-center gap-2.5 rounded-xl border-primary/20 bg-primary-subtle"
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            openSession.unitTitle
              ? `${t('vocabularyPractice.resumeBannerTitle', { mode: t(`vocabularyStudy.modes.${openSession.mode}`) })}: ${openSession.unitTitle}`
              : t('vocabularyPractice.resumeBannerTitle', { mode: t(`vocabularyStudy.modes.${openSession.mode}`) })
          }
          onPress={resume}
          className="min-w-0 flex-1 flex-row items-center gap-2.5 active:opacity-80"
        >
          <View className="h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface-elevated">
            <Icon icon={meta.icon} size="control" tone={meta.tone} />
          </View>
          <View className="min-w-0 flex-1 gap-0.5">
            <Text className="text-sm font-bold leading-5 text-primary-subtle-foreground" numberOfLines={2}>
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
        </Pressable>
        <View className="shrink-0 flex-row items-center gap-1">
          <IconButton
            size="sm"
            variant="ghost"
            disabled={discarding}
            accessibilityLabel={t('assessment.discardSession')}
            icon={<Icon icon={Trash2} size="inline" tone="muted" />}
            onPress={() => setConfirmDiscard(true)}
          />
          <Button
            size="sm"
            shape="pill"
            labelClassName="shrink-0"
            disabled={discarding}
            leftIcon={<Icon icon={Play} size="inline" tone="primaryForeground" />}
            onPress={resume}
          >
            {t('vocabularyPractice.resumeBannerCta')}
          </Button>
        </View>
      </Card>

      <Dialog
        open={confirmDiscard}
        onClose={() => setConfirmDiscard(false)}
        title={t('assessment.discardConfirmTitle')}
        footer={
          <View className="flex-row gap-2 pt-2">
            <Button
              variant="outline"
              className="flex-1"
              disabled={discarding}
              onPress={() => setConfirmDiscard(false)}
            >
              {t('common:actions.cancel')}
            </Button>
            <Button
              className="flex-1"
              loading={discarding}
              onPress={() => void confirmDiscardSession()}
            >
              {t('assessment.discardConfirmCta')}
            </Button>
          </View>
        }
      >
        <Text className="leading-6 text-muted-foreground">
          {t('assessment.discardConfirmBody')}
        </Text>
      </Dialog>
    </>
  );
}
