import { useFocusEffect, useRouter } from 'expo-router';
import { Square, SquareCheck } from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { StudySessionHeader } from '@/components/study/study-session-header';
import { ActionFooter } from '@/components/ui/action-footer';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Dialog } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Text } from '@/components/ui/text';
import { getMobileEnv } from '@/config/env';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import { discardAssessmentSession } from '@/features/assessment/assessment-api';
import { clearAssessmentDraft } from '@/features/assessment/assessment-draft-store';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { ToeicDetailSkeleton } from './components/toeic-skeleton';
import { cn } from '@/lib/utils';
import { APP_ROUTES } from '@/navigation/routes';
import { buildToeicSessionRoute, type ToeicDetailRoute } from '@/navigation/toeic-route';
import { ToeicAccessBadge, ToeicResumeBanner } from './components/toeic-hub-tab';
import { isToeicCatalogLocked, toeicErrorKey, toeicCatalogAccess, toeicMinutes, toeicPartKey } from './toeic-presentation';
import { useOpenToeicSessions, useToeicCatalogDetail } from './toeic-queries';
import type { ToeicCatalogItem, ToeicSessionMode } from './toeic-types';
import { LISTENING_SECONDS, READING_SECONDS } from './toeic-wall-clock';

function resolveBaseUrl(): string {
  try {
    return getMobileEnv().coreApiUrl;
  } catch {
    return 'default';
  }
}

export function ToeicCatalogDetailScreen({ route }: { route: ToeicDetailRoute }) {
  const { t } = useTranslation('mobile');
  const router = useRouter();
  const detail = useToeicCatalogDetail(route.testId);
  return (
    <Screen scroll={false} edges={detail.data ? ['top'] : ['top', 'bottom']} contentWidth="reading">
      <StudySessionHeader
        backLabel={t('settings.back')}
        onBack={() => (router.canGoBack() ? router.back() : router.replace(APP_ROUTES.tabs.practice))}
        title={t('toeic.catalog')}
      />
      {detail.data ? (
        <ToeicTestSetup key={route.testId} item={detail.data} route={route} />
      ) : detail.isPending ? (
        <ToeicDetailSkeleton />
      ) : (
        <ErrorState
          message={t(toeicErrorKey(detail.error), { seconds: 30 })}
          onRetry={() => void detail.refetch()}
        />
      )}
    </Screen>
  );
}

function ToeicTestSetup({ item, route }: { item: ToeicCatalogItem; route: ToeicDetailRoute }) {
  const { t } = useTranslation(['mobile', 'common']);
  const router = useRouter();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const gate = useOptionalLearnerGate();
  const learnerId = gate?.status === 'ready' ? gate.me.id : 'anonymous';
  const context = route.curriculumContext;
  const fullAvailable = item.type === 'FULL_TEST';
  const requiredParts = context?.contentType === 'TOEIC_DRILL' ? context.config?.parts ?? [] : [];
  const requiredCount = context?.config?.questionCount ?? 1;
  const open = useOpenToeicSessions(item.id);
  const { refetch: refetchOpen } = open;
  const didMountRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!didMountRef.current) {
        didMountRef.current = true;
        return;
      }
      void refetchOpen();
    }, [refetchOpen]),
  );

  const [mode, setMode] = useState<ToeicSessionMode>(context?.contentType === 'TOEIC_DRILL' || !fullAvailable ? 'DRILL' : 'FULL_TEST');
  const [parts, setParts] = useState<number[]>(() => requiredParts.length ? requiredParts : item.parts.map((part) => part.part));
  const [minutes, setMinutes] = useState<number>();
  const [paywall, setPaywall] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [startGuardOpen, setStartGuardOpen] = useState(false);
  const [discarding, setDiscarding] = useState(false);

  const selectedCount = item.parts.filter(({ part }) => parts.includes(part)).reduce((sum, part) => sum + part.questionCount, 0);
  const listeningCount = item.parts.filter(({ part }) => part <= 4).reduce((sum, part) => sum + part.questionCount, 0);
  const listeningDuration = item.listeningDurationSeconds ?? LISTENING_SECONDS;
  const readingDuration = item.readingDurationSeconds ?? READING_SECONDS;
  const suggestedDrillMinutes = Math.max(5, Math.min(120, Math.round(selectedCount * 0.65 / 5) * 5 || 15));
  const invalid = mode === 'FULL_TEST'
    ? !fullAvailable || item.questionCount < requiredCount
    : selectedCount < requiredCount || requiredParts.some((part) => !parts.includes(part));
  const resume = open.data?.items.find((session) => !session.expiresAt || Date.parse(session.expiresAt) > Date.now());

  const pushCreateSession = () => {
    const common = { testId: item.id, title: item.title, curriculumContext: context };
    router.push(buildToeicSessionRoute(mode === 'FULL_TEST'
      ? { ...common, kind: 'CREATE_FULL_TEST', listeningDurationSeconds: listeningDuration, readingDurationSeconds: readingDuration }
      : {
        ...common,
        kind: 'CREATE_DRILL',
        parts: [...parts].sort((a, b) => a - b),
        timedMinutes: minutes,
        practiceStyle: minutes ? 'DRILL' : 'STUDY',
      }));
  };

  const discardResume = async () => {
    if (!resume || discarding) return false;
    setDiscarding(true);
    try {
      await discardAssessmentSession(client, resume.id);
      await clearAssessmentDraft(resolveBaseUrl(), learnerId, resume.id).catch(() => undefined);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.assessment.sessions('toeic') }),
        queryClient.invalidateQueries({ queryKey: queryKeys.toeic.all() }),
      ]);
      return true;
    } catch {
      return false;
    } finally {
      setDiscarding(false);
    }
  };

  const start = () => {
    if (isToeicCatalogLocked(item)) {
      setPaywall(true);
      return;
    }
    if (resume) {
      setStartGuardOpen(true);
      return;
    }
    pushCreateSession();
  };

  return (
    <>
      <ScrollView className="min-h-0 flex-1" showsVerticalScrollIndicator={false} contentContainerClassName="gap-4 pb-6" keyboardShouldPersistTaps="handled">
        <View className="gap-2 py-2">
          <Text variant="h1" accessibilityRole="header">{item.title}</Text>
          <View className="flex-row flex-wrap items-center gap-2">
            <ToeicAccessBadge item={item} />
            <Text variant="caption" numeric>
              {[
                item.year,
                toeicMinutes(item) > 0
                  ? t('toeic.metadata', { count: item.questionCount, minutes: toeicMinutes(item) })
                  : t('toeic.questionCount', { count: item.questionCount }),
              ].filter(Boolean).join(' · ')}
            </Text>
          </View>
        </View>
        {context ? (
          <Text className="rounded-md bg-primary-subtle p-3 text-primary">{context.sectionTitle ?? t('toeic.curriculum')}</Text>
        ) : null}
        {resume ? (
          <ToeicResumeBanner
            session={resume}
            titleOverride={t('toeic.inProgressBanner')}
            discarding={discarding}
            onDiscard={() => setConfirmDiscard(true)}
            onResume={() => router.push(buildToeicSessionRoute({
              kind: 'RESUME', sessionId: resume.id, curriculumContext: context,
            }))}
          />
        ) : null}
        {!context && fullAvailable ? (
          <SegmentedControl
            value={mode}
            onValueChange={setMode}
            accessibilityLabel={t('toeic.chooseMode')}
            options={[{ value: 'DRILL', label: t('toeic.drill') }, { value: 'FULL_TEST', label: t('toeic.fullTest') }]}
          />
        ) : null}
        {mode === 'DRILL' ? (
          <View className="gap-2">
            <Text variant="h3">{t('toeic.chooseParts')}</Text>
            <View className="flex-row flex-wrap gap-2">
              {([
                [t('toeic.listening'), (part: number) => part <= 4],
                [t('toeic.reading'), (part: number) => part >= 5],
                ['Part 5', (part: number) => part === 5],
                [t('toeic.all'), () => true],
              ] as const).map(([label, matches]) => {
                const selected = item.parts.map(({ part }) => part).filter(matches);
                return selected.length ? (
                  <Chip key={label} label={label} onPress={() => setParts([...new Set([...requiredParts, ...selected])])} />
                ) : null;
              })}
            </View>
          </View>
        ) : null}
        {[true, false].map((listening) => {
          const rows = item.parts.filter((part) => (part.part <= 4) === listening);
          if (!rows.length) return null;
          return (
            <View key={String(listening)} className="gap-2">
              <View className="flex-row flex-wrap items-baseline justify-between gap-x-2">
                <Text variant="h3">{t(listening ? 'toeic.listening' : 'toeic.reading')}</Text>
                {mode === 'FULL_TEST' ? (
                  <Text variant="caption" numeric>
                    {t('toeic.metadata', {
                      count: listening ? listeningCount : item.questionCount - listeningCount,
                      minutes: Math.round((listening ? listeningDuration : readingDuration) / 60),
                    })}
                  </Text>
                ) : null}
              </View>
              <View className="overflow-hidden rounded-lg border border-border/70 bg-surface">
                {rows.map(({ part, questionCount, groupCount }, rowIndex) => {
                  const selected = parts.includes(part);
                  const isLast = rowIndex === rows.length - 1;
                  const caption = groupCount
                    ? t('toeic.partCount', { count: questionCount, groups: groupCount })
                    : t('toeic.questionCount', { count: questionCount });
                  const rowContent = (
                    <>
                      {mode === 'DRILL' ? (
                        <Icon icon={selected ? SquareCheck : Square} tone={selected ? 'primary' : 'muted'} />
                      ) : null}
                      <View className="h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted">
                        <Text variant="caption" numeric className="font-bold text-foreground">
                          {`P${part}`}
                        </Text>
                      </View>
                      <View className="min-w-0 flex-1 gap-0.5">
                        <Text variant="body" className="font-semibold text-foreground" numberOfLines={2}>
                          {t(toeicPartKey(part))}
                        </Text>
                        <Text variant="caption" numeric className="text-muted-foreground">
                          {caption}
                        </Text>
                      </View>
                    </>
                  );
                  return mode === 'DRILL' ? (
                    <Pressable
                      key={part}
                      accessibilityRole="checkbox"
                      accessibilityLabel={t(toeicPartKey(part))}
                      accessibilityState={{ checked: selected, disabled: requiredParts.includes(part) }}
                      disabled={requiredParts.includes(part)}
                      className={cn(
                        'min-h-14 flex-row items-center gap-3 px-3.5 py-3 active:opacity-80',
                        !isLast && 'border-b border-border/40',
                      )}
                      onPress={() => setParts((previous) => selected ? previous.filter((value) => value !== part) : [...previous, part])}
                    >
                      {rowContent}
                    </Pressable>
                  ) : (
                    <View
                      key={part}
                      className={cn(
                        'min-h-14 flex-row items-center gap-3 px-3.5 py-3',
                        !isLast && 'border-b border-border/40',
                      )}
                    >
                      {rowContent}
                    </View>
                  );
                })}
              </View>
            </View>
          );
        })}
        {!item.parts.length ? <EmptyState title={t('toeic.noQuestions')} /> : null}
        {mode === 'FULL_TEST' ? <Text variant="caption">{t('toeic.scale')}</Text> : null}
        {mode === 'DRILL' ? (
          <View className="gap-2">
            <Text variant="subtitle">{t('toeic.drillTimer')}</Text>
            <View className="flex-row flex-wrap gap-2">
              {[undefined, suggestedDrillMinutes, 15, 30, 45, 60, 90, 120]
                .filter((val, idx, arr) => arr.indexOf(val) === idx)
                .map((duration) => (
                <Chip
                  key={duration ?? 'off'}
                  selected={minutes === duration}
                  label={
                    duration === undefined
                      ? t('toeic.untimed')
                      : duration === suggestedDrillMinutes
                        ? t('toeic.suggestedTimer', { minutes: duration })
                        : t('toeic.minutes', { count: duration })
                  }
                  onPress={() => setMinutes(duration)}
                />
              ))}
            </View>
            <Text variant="caption" className="text-muted-foreground">
              {t('toeic.timerDefaultSuggestedHint', { minutes: suggestedDrillMinutes })}
            </Text>
          </View>
        ) : null}
      </ScrollView>
      <ActionFooter>
        <Button disabled={invalid} onPress={start}>
          {t(mode === 'FULL_TEST' ? 'toeic.startFull' : 'toeic.start')}
        </Button>
      </ActionFooter>
      <UpgradePromptSheet open={paywall} onClose={() => setPaywall(false)} featureAccess={toeicCatalogAccess(item)} featureLabel={item.title} />

      <Dialog
        open={confirmDiscard}
        onClose={() => setConfirmDiscard(false)}
        title={t('assessment.discardConfirmTitle')}
        footer={
          <View className="flex-row gap-2 pt-2">
            <Button variant="outline" className="flex-1" disabled={discarding} onPress={() => setConfirmDiscard(false)}>
              {t('common:actions.cancel')}
            </Button>
            <Button
              className="flex-1"
              loading={discarding}
              onPress={() => void discardResume().then((ok) => {
                if (ok) setConfirmDiscard(false);
              })}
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

      <Dialog
        open={startGuardOpen}
        onClose={() => setStartGuardOpen(false)}
        title={t('assessment.openSessionExistsTitle')}
        footer={
          <View className="gap-2 pt-2">
            <Button
              disabled={discarding}
              onPress={() => {
                if (!resume) return;
                setStartGuardOpen(false);
                router.push(buildToeicSessionRoute({
                  kind: 'RESUME',
                  sessionId: resume.id,
                  curriculumContext: context,
                }));
              }}
            >
              {t('assessment.continueExisting')}
            </Button>
            <Button
              variant="outline"
              loading={discarding}
              onPress={() => void discardResume().then((ok) => {
                setStartGuardOpen(false);
                if (ok) pushCreateSession();
              })}
            >
              {t('assessment.discardAndStartNew')}
            </Button>
          </View>
        }
      >
        <Text className="leading-6 text-muted-foreground">
          {t('assessment.openSessionExistsBody')}
        </Text>
      </Dialog>
    </>
  );
}
