import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { StudySessionHeader } from '@/components/study/study-session-header';
import { ActionFooter } from '@/components/ui/action-footer';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Dialog } from '@/components/ui/dialog';
import { Screen } from '@/components/ui/screen';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Text } from '@/components/ui/text';
import { getMobileEnv } from '@/config/env';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import { discardAssessmentSession } from '@/features/assessment/assessment-api';
import { clearAssessmentDraft } from '@/features/assessment/assessment-draft-store';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { CurriculumStudyBanner } from '@/features/curriculum/curriculum-study';
import { APP_ROUTES, buildCurriculumPathRoute } from '@/navigation/routes';
import { buildToeicSessionRoute, type ToeicDetailRoute, type ToeicSessionLaunch } from '@/navigation/toeic-route';
import { ToeicAccessBadge, ToeicResumeBanner } from './components/toeic-hub-tab';
import { ToeicPartPresetBar, ToeicPartSection } from './components/toeic-part-picker';
import { ToeicDetailSkeleton } from './components/toeic-skeleton';
import { isToeicCatalogLocked, toeicErrorKey, toeicCatalogAccess, toeicMinutes } from './toeic-presentation';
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
  const fallback = route.curriculumContext
    ? buildCurriculumPathRoute(route.curriculumContext.pathId) : APP_ROUTES.tabs.practice;
  return (
    <Screen scroll={false} edges={detail.data ? ['top'] : ['top', 'bottom']} contentWidth="reading">
      <StudySessionHeader
        backLabel={t('settings.back')}
        onBack={() => (router.canGoBack() ? router.back() : router.replace(fallback))}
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
  const requiredParts = context?.config?.parts ?? [];
  const requiredCount = context?.config?.questionCount ?? 1;
  const open = useOpenToeicSessions(item.id);
  const { refetch: refetchOpen } = open;
  const didMountRef = useRef(false);
  const focusCycle = useRef(0);
  useFocusEffect(
    useCallback(() => {
      if (didMountRef.current) void refetchOpen({ cancelRefetch: false });
      didMountRef.current = true;
      return () => { focusCycle.current += 1; };
    }, [refetchOpen]),
  );

  const [mode, setMode] = useState<ToeicSessionMode>(() => {
    if (context?.contentType === 'TOEIC_TEST') return 'FULL_TEST';
    return context?.contentType === 'TOEIC_DRILL' || !fullAvailable ? 'DRILL' : 'FULL_TEST';
  });
  const [parts, setParts] = useState<number[]>(() => requiredParts.length ? requiredParts : item.parts.map((part) => part.part));
  const [minutes, setMinutes] = useState<number>();
  const [paywall, setPaywall] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [startGuardOpen, setStartGuardOpen] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [discardError, setDiscardError] = useState<unknown>(null);

  const selectedCount = item.parts.filter(({ part }) => parts.includes(part)).reduce((sum, part) => sum + part.questionCount, 0);
  const listeningCount = item.parts.filter(({ part }) => part <= 4).reduce((sum, part) => sum + part.questionCount, 0);
  const listeningDuration = item.listeningDurationSeconds ?? LISTENING_SECONDS;
  const readingDuration = item.readingDurationSeconds ?? READING_SECONDS;
  const suggestedDrillMinutes = Math.max(5, Math.min(120, Math.round(selectedCount * 0.65 / 5) * 5 || 15));
  const invalid = mode === 'FULL_TEST'
    ? !fullAvailable || item.questionCount < requiredCount
      || requiredParts.some(part => !item.parts.some(value => value.part === part && value.questionCount > 0))
    : selectedCount < requiredCount || requiredParts.some((part) => !parts.includes(part));
  const resume = open.data?.items.find((session) =>
    (!session.expiresAt || Date.parse(session.expiresAt) > Date.now())
    && (!context || (context.contentType === 'TOEIC_TEST' && session.mode === 'FULL_TEST')));

  const openSession = (launch: ToeicSessionLaunch) => {
    const href = buildToeicSessionRoute(launch);
    // The timer still starts only after explicit confirmation, never from a path tap.
    if (context) router.replace(href);
    else router.push(href);
  };

  const openNewSession = () => {
    const common = { testId: item.id, title: item.title, curriculumContext: context };
    openSession(mode === 'FULL_TEST'
      ? { ...common, kind: 'CREATE_FULL_TEST', listeningDurationSeconds: listeningDuration, readingDurationSeconds: readingDuration }
      : {
        ...common,
        kind: 'CREATE_DRILL',
        parts: [...parts].sort((a, b) => a - b),
        timedMinutes: minutes,
        practiceStyle: minutes ? 'DRILL' : 'STUDY',
      });
  };

  const discardResume = async () => {
    if (!resume || discarding) return false;
    setDiscarding(true);
    setDiscardError(null);
    try {
      await discardAssessmentSession(client, resume.id);
      await clearAssessmentDraft(resolveBaseUrl(), learnerId, resume.id).catch(() => undefined);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.assessment.sessions('toeic') }),
        queryClient.invalidateQueries({ queryKey: queryKeys.toeic.all() }),
      ]);
      return true;
    } catch (failure) {
      setDiscardError(failure);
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
    openNewSession();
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
        {context ? <CurriculumStudyBanner context={context} /> : null}
        {discardError ? (
          <AlertBanner tone="error" message={t(toeicErrorKey(discardError), { seconds: 30 })} />
        ) : null}
        {resume ? (
          <ToeicResumeBanner
            session={resume}
            titleOverride={t('toeic.inProgressBanner')}
            discarding={discarding}
            onDiscard={() => setConfirmDiscard(true)}
            onResume={() => openSession({
              kind: 'RESUME', sessionId: resume.id, curriculumContext: context,
            })}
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
          <ToeicPartPresetBar
            availableParts={item.parts}
            selectedParts={parts}
            requiredParts={requiredParts}
            onSelectParts={setParts}
          />
        ) : null}
        {[true, false].map((listening) => {
          const rows = item.parts.filter((part) => (part.part <= 4) === listening);
          const headerRight = mode === 'FULL_TEST'
            ? t('toeic.metadata', {
                count: listening ? listeningCount : item.questionCount - listeningCount,
                minutes: Math.round((listening ? listeningDuration : readingDuration) / 60),
              })
            : undefined;
          return (
            <ToeicPartSection
              key={String(listening)}
              listening={listening}
              rows={rows}
              mode={mode}
              selectedParts={parts}
              requiredParts={requiredParts}
              headerRight={headerRight}
              onTogglePart={(part) =>
                setParts((previous) =>
                  previous.includes(part) ? previous.filter((value) => value !== part) : [...previous, part],
                )
              }
            />
          );
        })}
        {!item.parts.length ? <EmptyState title={t('toeic.noQuestions')} /> : null}
        {mode === 'FULL_TEST' ? <Text variant="caption">{t('toeic.scale')}</Text> : null}
        {mode === 'DRILL' ? (
          <View className="gap-2">
            <Text variant="subtitle">{t('toeic.drillTimer')}</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerClassName="items-center gap-2 pr-2"
            >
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
            </ScrollView>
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
                openSession({ kind: 'RESUME', sessionId: resume.id, curriculumContext: context });
              }}
            >
              {t('assessment.continueExisting')}
            </Button>
            <Button
              variant="outline"
              loading={discarding}
              onPress={() => {
                const started = focusCycle.current;
                void discardResume().then((ok) => {
                  setStartGuardOpen(false);
                  if (ok && started === focusCycle.current) openNewSession();
                });
              }}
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
