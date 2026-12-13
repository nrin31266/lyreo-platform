import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Keyboard, Pressable, View, useWindowDimensions } from 'react-native';
import { KeyboardAwareScrollView, type KeyboardAwareScrollViewRef } from 'react-native-keyboard-controller';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ChevronDown, LayoutGrid, SlidersHorizontal } from 'lucide-react-native';
import { usePracticeActivity } from '@/features/study-time/use-practice-activity';
import { useApiClient } from '@/api/api-provider';
import { generateIdempotencyKey } from '@/api/client';
import { queryKeys } from '@/api/query-keys';
import { ActionFooter } from '@/components/ui/action-footer';
import { QuestionGrid } from '@/components/study/question-grid';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Screen } from '@/components/ui/screen';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { StudyProgress } from '@/components/study/study-progress';
import { StudySessionHeader } from '@/components/study/study-session-header';
import { APP_ROUTES, buildCurriculumPathRoute, buildVocabularyFlashcardRoute, buildVocabularyPackRoute, buildVocabularyUnitRoute } from '@/navigation/routes';
import { buildVocabularyGuessRoute, type GuessLaunch } from '@/navigation/vocabulary-guess-route';
import { buildVocabularyModeRoute, buildVocabularyPracticeRoute } from '@/navigation/vocabulary-practice-route';
import { useRetryCooldown } from '@/features/lexicon/use-retry-cooldown';
import { submitQuickFlashcardReview } from './flashcard-api';
import { invalidateFlashcardProgress } from './flashcard-invalidation';
import type { FlashcardRating } from './flashcard-types';
import { useGuessSession } from './use-guess-session';
import { guessErrorKey } from './guess-presentation';
import { getVocabularyPack, getVocabularyUnit } from './study-api';
import { switchPracticeSessionMode } from './study-practice-api';
import { studyErrorKey } from './study-presentation';
import type { PracticeMode } from './study-types';
import { useStudyAccess } from './use-study-access';
import { GuessCurriculumStatus } from './components/guess-curriculum-status';
import { CurriculumStudyBanner } from '@/features/curriculum/curriculum-study';
import { GuessQuestion } from './components/guess-question';
import { GuessSetup } from './components/guess-setup';
import { GuessSummary } from './components/guess-summary';
import { SrsRatingBar } from './components/srs-rating-bar';
import { StudyLoading } from './components/study-shared';
import { SwitchModeSheet } from './components/switch-mode-sheet';

export function VocabularyGuessScreen({ launch }: { launch: GuessLaunch }) {
  const { t } = useTranslation('mobile'), router = useRouter(), engine = useGuessSession(launch), client = useApiClient(), queryClient = useQueryClient();
  const { fontScale } = useWindowDimensions();
  const { session, pending, record, busy, ready, error } = engine;
  const [index, setIndex] = useState(0), [confirmSubmit, setConfirmSubmit] = useState(false);
  const [requestingHint, setRequestingHint] = useState(false);
  const [gridOpen, setGridOpen] = useState(false);
  const [modeSheetOpen, setModeSheetOpen] = useState(false);
  const [switchingMode, setSwitchingMode] = useState(false);
  const [switchModeError, setSwitchModeError] = useState<unknown>(null);
  const [ratedIds, setRatedIds] = useState<Record<string, FlashcardRating | 'MASTERED' | 'SKIPPED'>>({});
  const [ratingBusy, setRatingBusy] = useState(false);
  const [ratingError, setRatingError] = useState<unknown>(null);
  // Ephemeral playback intent, never reconstructed from GET, a remount or recovery storage.
  const pronunciationIntents = useRef(new Set<string>());
  useFocusEffect(useCallback(() => {
    const listener = AppState.addEventListener('change', state => { if (state !== 'active') pronunciationIntents.current.clear(); });
    return () => { pronunciationIntents.current.clear(); listener.remove(); };
  }, []));
  const intendPronunciation = (id: string) => { if (session && (mediaAuthorized || pack.isPending)) pronunciationIntents.current.add(`${session.id}:${id}`); };
  const claimPronunciation = (id: string) => pronunciationIntents.current.delete(`${session?.id}:${id}`);
  const scroll = useRef<KeyboardAwareScrollViewRef>(null);
  const didAutoStartRef = useRef(false);
  const [now, setNow] = useState(Date.now()), cooldown = useRetryCooldown(error);
  useEffect(() => {
    const update = () => setNow(Date.now());
    update();
    const listener = AppState.addEventListener('change', (state) => { if (state === 'active') update(); });
    const deadlines = [session?.status === 'OPEN' ? Date.parse(session.expiresAt) : null,
      pending?.kind === 'START' ? pending.createdAt + 86_400_000 : null]
      .filter((at): at is number => at != null && at > Date.now());
    const timers = deadlines.map((at) => setTimeout(update, at - Date.now()));
    const retryAt = pending?.retryAt ?? 0;
    const countdown = retryAt > Date.now() ? setInterval(() => {
      update();
      if (Date.now() >= retryAt) clearInterval(countdown);
    }, 1000) : undefined;
    return () => { listener.remove(); timers.forEach(clearTimeout); clearInterval(countdown); };
  }, [session?.expiresAt, session?.status, pending?.kind, pending?.retryAt, pending?.createdAt]);
  useEffect(() => {
    setIndex(session?.questions.findIndex(q => !q.checked) === -1 ? 0 : Math.max(0, session?.questions.findIndex(q => !q.checked) ?? 0));
    setRatedIds({});
    setRatingError(null);
  }, [session?.id]);
  useEffect(() => {
    if (session?.status !== 'SUBMITTED') return;
    const frame = requestAnimationFrame(() => scroll.current?.scrollTo({ y: 0, animated: false }));
    AccessibilityInfo.announceForAccessibility(t('guessWord.summary'));
    return () => cancelAnimationFrame(frame);
  }, [session?.id, session?.status]);
  const q = session?.questions[index], feedback = session?.checkedFeedback.find(f => f.questionId === q?.id);
  useEffect(() => {
    if (q && !q.checked && q.latestAttemptId) pronunciationIntents.current.delete(`${session?.id}:${q.id}`);
  }, [session?.id, q?.id, q?.latestAttemptId, q?.checked]);
  const expired = session?.status === 'EXPIRED' || Boolean(session && Date.parse(session.expiresAt) <= now && session.status !== 'SUBMITTED');
  const pack = useQuery({ queryKey: queryKeys.vocabulary.pack(session?.packId ?? ''), enabled: Boolean(session),
    queryFn: ({ signal }) => getVocabularyPack(client, session!.packId, signal), retry: false, staleTime: 0, refetchOnMount: 'always' });
  const access = useStudyAccess(pack.data?.pack);
  const mediaAuthorized = Boolean(pack.data && !pack.isError && !pack.data.pack.locked && !access.blocked);
  useEffect(() => { if (!mediaAuthorized && !pack.isPending) pronunciationIntents.current.clear(); }, [mediaAuthorized, pack.isPending]);
  const practiced = usePracticeActivity(
    session?.status === 'OPEN' && ready && !expired && !busy && !pending && !access.blocked ? session.id : undefined,
  );
  const mediaAllowed = mediaAuthorized && !confirmSubmit && !busy && !pending;
  const retrySeconds = Math.max(cooldown, Math.ceil(((pending?.retryAt ?? 0) - now) / 1000));
  const disabled = busy || !ready || Boolean(pending || error || expired);
  const scope = launch.kind === 'CREATE' ? launch.input.scope : session?.unitId ? { type: 'UNIT' as const, id: session.unitId } : session ? { type: 'PACK' as const, id: session.packId } : null;
  const unitId = scope?.type === 'UNIT' ? scope.id : null;
  const unit = useQuery({
    queryKey: queryKeys.vocabulary.unit(unitId ?? ''),
    queryFn: ({ signal }) => getVocabularyUnit(client, unitId!, signal),
    enabled: Boolean(unitId && modeSheetOpen),
    staleTime: 5 * 60_000,
  });
  const availability = unitId ? unit.data?.modeAvailability : pack.data?.modeAvailability;
  const fallback = scope ? scope.type === 'UNIT' ? buildVocabularyUnitRoute(scope.id) : buildVocabularyPackRoute(scope.id) : APP_ROUTES.tabs.vocabulary;
  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace(launch.curriculumContext ? buildCurriculumPathRoute(launch.curriculumContext.pathId) : fallback);
  };
  const returnToContent = () => {
    if (launch.curriculumContext && !router.canGoBack()) router.replace(buildCurriculumPathRoute(launch.curriculumContext.pathId));
    else router.dismissTo(fallback);
  };

  const next = (value: number) => {
    if (disabled || !session || value < 0 || value >= session.questions.length) return;
    pronunciationIntents.current.clear(); Keyboard.dismiss(); setIndex(value); scroll.current?.scrollTo({ y: 0, animated: false });
    AccessibilityInfo.announceForAccessibility(t('guessWord.questionProgress', { current: value + 1, total: session.questions.length }));
  };

  const handleSrsAction = async (kind: FlashcardRating | 'MASTERED' | 'SKIPPED') => {
    if (!q || !session || ratingBusy) return;
    setRatingError(null);
    if (kind !== 'SKIPPED') {
      setRatingBusy(true);
      try {
        const mastered = kind === 'MASTERED';
        await submitQuickFlashcardReview(
          client,
          {
            entryId: q.entryId,
            rating: mastered ? 'EASY' : kind,
            ...(mastered ? { mastered: true } : {}),
          },
          generateIdempotencyKey(),
        );
        setRatedIds((prev) => ({ ...prev, [q.id]: kind }));
        void invalidateFlashcardProgress(queryClient, session.packId, session.unitId).catch(() => undefined);
      } catch (failure) {
        setRatingError(failure);
        return;
      } finally {
        setRatingBusy(false);
      }
    } else {
      setRatedIds((prev) => ({ ...prev, [q.id]: kind }));
    }
    if (index + 1 < session.questions.length) {
      next(index + 1);
    }
  };

  const newSession = () => {
    pronunciationIntents.current.clear();
    if (launch.kind === 'CREATE') engine.newSession();
    else if (session) router.replace(buildVocabularyGuessRoute({ kind: 'CREATE', input: {
      scope: session.unitId ? { type: 'UNIT', id: session.unitId } : { type: 'PACK', id: session.packId },
      limit: Math.max(session.questions.length, launch.curriculumContext?.config?.entryIds?.length ?? 0),
      ...(launch.curriculumContext?.config?.entryIds ? { entryIds: launch.curriculumContext.config.entryIds } : {}),
    }, ...(launch.curriculumContext ? { curriculumContext: launch.curriculumContext } : {}) }));
  };
  const navigateToMode = (targetRoute: Href) => {
    pronunciationIntents.current.clear();
    Keyboard.dismiss();
    engine.suspend();
    router.replace(targetRoute);
  };
  const handleSelectFlashcards = () => {
    if (!scope) return;
    const targetRoute = buildVocabularyFlashcardRoute({
      ...(scope.type === 'UNIT' ? { unitId: scope.id } : { packId: scope.id }),
      scope: 'DUE_AND_NEW',
      limit: 30,
      autoStart: true,
    }) as unknown as Href;
    navigateToMode(targetRoute);
  };
  const executeGuessModeSwitch = async (mode: PracticeMode, limit: number) => {
    if (!session || switchingMode) return;
    setSwitchModeError(null);
    setSwitchingMode(true);
    try {
      const updated = await switchPracticeSessionMode(
        client,
        session.id,
        { mode, limit, revision: session.revision },
        generateIdempotencyKey(),
      );
      await engine.clearSessionId(session.id).catch(() => undefined);
      void queryClient.invalidateQueries({ queryKey: queryKeys.vocabulary.sessions() }).catch(() => undefined);
      const targetRoute = buildVocabularyPracticeRoute({
        kind: 'RESUME',
        sessionId: updated.id,
        ...(updated.unitId ? { unitId: updated.unitId } : {}),
        ...(launch.curriculumContext ? { curriculumContext: launch.curriculumContext } : {}),
      }) as unknown as Href;
      navigateToMode(targetRoute);
    } catch (failure) {
      setSwitchModeError(failure);
    } finally {
      setSwitchingMode(false);
    }
  };

  const handleSelectPracticeMode = (mode: PracticeMode, custom = false) => {
    if (!scope || mode === 'GUESS_WORD') return;
    const availCount = availability?.[mode];
    const limit = Math.max(launch.curriculumContext?.config?.entryIds?.length ?? 0,
      availCount && availCount > 0 ? Math.min(15, availCount) : 15);
    if (!custom && session && session.status === 'OPEN' && !expired && !pending && ready) {
      void executeGuessModeSwitch(mode, limit);
      return;
    }
    const targetRoute = buildVocabularyModeRoute({
      scope,
      mode,
      limit,
      autoStart: !custom,
      curriculumContext: launch.curriculumContext,
    }) as unknown as Href;
    navigateToMode(targetRoute);
  };
  const oldCreate = pending?.kind === 'START' && !record?.sessionId && now - pending.createdAt >= 86400000;
  const resumeAvailable = !session && !pending && record?.sessionId && launch.kind === 'CREATE'
    && record.launch?.scope.type === launch.input.scope.type && record.launch.scope.id === launch.input.scope.id;
  const waitingAutoStart = Boolean(
    launch.kind === 'CREATE' && launch.input.autoStart && !didAutoStartRef.current && !session && !pending && !error,
  );
  useEffect(() => {
    if (
      launch.kind !== 'CREATE'
      || !launch.input.autoStart
      || didAutoStartRef.current
      || !ready
      || busy
      || session
      || pending
      || error
    ) {
      return;
    }
    didAutoStartRef.current = true;
    void engine.start(launch.input.limit);
  }, [busy, engine, error, launch, pending, ready, session]);
  const unanswered = session?.questions.filter(item => !item.checked).length ?? 0;
  const atLastQuestion = index + 1 === session?.questions.length;
  const requestSubmit = () => {
    Keyboard.dismiss();
    if (unanswered) setConfirmSubmit(true);
    else void engine.submit();
  };

  return <Screen scroll={false} edges={q && session?.status === 'OPEN' && !expired ? ['top'] : ['top', 'bottom']} contentWidth="reading" contentClassName="gap-3">
    <StudySessionHeader
      backLabel={t('lexicon.back')}
      title={session?.unitTitle ?? undefined}
      onBack={back}
      rightAction={scope || (session?.status === 'OPEN' && !expired && !pending) ? (
        <View className="flex-row items-center gap-1">
          {scope ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('vocabularyHub.switchModeTitle')}
              accessibilityState={{ disabled: switchingMode || busy || Boolean(pending) }}
              disabled={switchingMode || busy || Boolean(pending)}
              onPress={() => setModeSheetOpen(true)}
              className="min-h-10 flex-row items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-1 active:opacity-80 disabled:opacity-50"
            >
              <Text variant="caption" className="font-semibold text-primary">
                {t('guessWord.title')}
              </Text>
              <Icon icon={ChevronDown} size="inline" tone="primary" />
            </Pressable>
          ) : null}
          {session?.status === 'OPEN' && !expired && !pending ? (
            <IconButton
              accessibilityLabel={t('vocabularyHub.setupTitle')}
              icon={<Icon icon={SlidersHorizontal} size="inline" tone="muted" />}
              onPress={newSession}
            />
          ) : null}
        </View>
      ) : undefined}
    />
    <KeyboardAwareScrollView ref={scroll} bottomOffset={fontScale >= 1.5 ? 200 : 124} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 24 }}>
      {error ? <AlertBanner tone="error" message={t(guessErrorKey(error))} /> : null}
      {switchModeError ? <AlertBanner tone="error" message={t(studyErrorKey(switchModeError))} /> : null}
      {pending ? <View className="gap-2"><AlertBanner message={t(pending.blocked ? 'guessWord.rejectedPending' : 'guessWord.pending')} />
        <Button className="min-h-12" labelClassName="shrink" loading={busy} disabled={!pending.blocked && !oldCreate && retrySeconds > 0}
          onPress={() => void (oldCreate ? engine.abandon() : pending.blocked ? engine.acknowledge() : engine.recover())}>
          {t(oldCreate ? 'guessWord.abandonOldCreate' : pending.blocked ? 'guessWord.acknowledge' : retrySeconds > 0 ? 'lexicon.retryIn' : 'guessWord.recover', { seconds: retrySeconds })}</Button>
      </View> : error || !ready ? <Button variant="outline" loading={busy} className="min-h-12" labelClassName="shrink" disabled={retrySeconds > 0} onPress={() => void engine.refresh()}>{t('guessWord.reload')}</Button> : null}
      {expired ? <AlertBanner tone="warning" message={t('guessWord.errors.expired')} /> : null}
      {session?.status === 'SUBMITTED' ? <>
        {launch.curriculumContext ? <GuessCurriculumStatus context={launch.curriculumContext} session={session} /> : null}
        <GuessSummary session={session} onNew={newSession} onBack={returnToContent} audioAllowed={mediaAllowed} />
      </> : q && session ? <>
        {launch.curriculumContext ? <CurriculumStudyBanner context={launch.curriculumContext} /> : null}
        <StudyProgress current={index + 1} total={session.questions.length}
          label={t('guessWord.questionProgress', { current: index + 1, total: session.questions.length })} />
        <GuessQuestion key={`${session.id}:${q.id}`} question={q} feedback={feedback} answer={session.answers[q.id]} disabled={disabled} audioAllowed={mediaAllowed} imageAllowed={mediaAuthorized} claimAutoplay={claimPronunciation}
          inputEditable={ready && !expired && (!pending || requestingHint || pending.kind === 'HINT')}
          onHint={() => { setRequestingHint(true); void engine.hint(q.id).finally(() => setRequestingHint(false)); }}
          onPractice={practiced}
          onCheck={answer => { practiced(); intendPronunciation(q.id); void engine.check(q.id, answer); }}
          onGiveUp={() => { Keyboard.dismiss(); intendPronunciation(q.id); void engine.giveUp(q.id); }} />
        {q.checked && feedback ? (
          <Card padding="sm" className="gap-2 rounded-xl border-border/70 bg-surface">
            {ratingError ? <AlertBanner tone="error" message={t(studyErrorKey(ratingError))} /> : null}
            {ratedIds[q.id] ? (
              <Text variant="caption" className="text-center font-medium text-success">
                {t('vocabularyFlashcards.srsRatingRecorded')}
              </Text>
            ) : (
              <SrsRatingBar
                disabled={ratingBusy || disabled}
                onRate={(rating) => void handleSrsAction(rating)}
                onSkip={() => void handleSrsAction('SKIPPED')}
                onMarkMastered={() => void handleSrsAction('MASTERED')}
              />
            )}
          </Card>
        ) : null}
        {expired && !pending ? <Button variant="outline" onPress={newSession}>{t('guessWord.newSession')}</Button> : null}
      </> : busy || waitingAutoStart ? <StudyLoading variant="card" /> : launch.kind === 'CREATE' ? <>
        {resumeAvailable ? <Button variant="outline" labelClassName="shrink" disabled={busy || !ready} onPress={() => void engine.resumeLast()}>{t('guessWord.resumeLast')}</Button> : null}
        <GuessSetup input={launch.input} disabled={busy || !ready || Boolean(pending || error)} onStart={limit => { Keyboard.dismiss(); void engine.start(limit); }} />
      </> : !error ? <Text>{t('guessWord.errors.notFound')}</Text> : null}
    </KeyboardAwareScrollView>
    {q && session?.status === 'OPEN' && !expired ? <ActionFooter keyboardAware>
      <View className="flex-row flex-wrap items-center justify-between gap-1.5">
        <Button variant="ghost" size="sm" className="min-h-12" disabled={disabled || index === 0}
          onPress={() => next(index - 1)}>{t('guessWord.previous')}</Button>
        <Button variant="ghost" size="sm" className="min-h-12" accessibilityLabel={t('vocabularyPractice.openGrid')}
          leftIcon={<Icon icon={LayoutGrid} size="inline" tone="muted" />} onPress={() => setGridOpen(true)}>
          {`${index + 1}/${session.questions.length}`}
        </Button>
        {atLastQuestion
          ? <Button size="sm" className="min-h-12" disabled={disabled} onPress={requestSubmit}>{t('guessWord.submit')}</Button>
          : <Button size="sm" className="min-h-12" disabled={disabled} onPress={() => next(index + 1)}>{t('guessWord.next')}</Button>}
      </View>
    </ActionFooter> : null}
    {modeSheetOpen ? (
      <SwitchModeSheet
        open={modeSheetOpen}
        onClose={() => setModeSheetOpen(false)}
        currentMode="GUESS_WORD"
        availability={availability ?? null}
        onSelectFlashcards={scope ? handleSelectFlashcards : undefined}
        onSelectPracticeMode={(mode) => handleSelectPracticeMode(mode)}
        onCustomize={scope ? () => handleSelectPracticeMode('MIXED', true) : undefined}
      />
    ) : null}
    {q && session && gridOpen ? (
      <Sheet
        open={gridOpen}
        onClose={() => setGridOpen(false)}
        title={t('vocabularyPractice.questionList')}
        closeLabel={t('guessWord.cancel')}
      >
        <QuestionGrid title={t('vocabularyPractice.questionList')} currentId={q.id}
          questions={session.questions.map((item, idx) => {
            const fb = session.checkedFeedback.find((entry) => entry.questionId === item.id);
            return {
              id: item.id, number: String(idx + 1), answered: item.checked,
              status: fb?.correct ? 'correct' : item.checked ? 'wrong' : undefined,
              accessibilityLabel: t('guessWord.questionProgress', { current: idx + 1, total: session.questions.length }),
            };
          })}
          onQuestionPress={(id) => {
            setGridOpen(false);
            next(session.questions.findIndex((item) => item.id === id));
          }} />
        {!atLastQuestion && <Button variant="ghost" disabled={disabled} onPress={() => {
          setGridOpen(false);
          requestSubmit();
        }}>{t('guessWord.submit')}</Button>}
      </Sheet>
    ) : null}
    <Dialog open={confirmSubmit} onClose={() => setConfirmSubmit(false)} title={t('guessWord.submitConfirm')}
      footer={<View className="gap-2"><Button labelClassName="shrink" disabled={disabled} onPress={() => {
        setConfirmSubmit(false);
        void engine.submit();
      }}>{t('guessWord.submit')}</Button>
        <Button variant="outline" onPress={() => setConfirmSubmit(false)}>{t('guessWord.cancel')}</Button></View>}>
      <Text>{t('guessWord.unansweredConfirm', { count: unanswered })}</Text>
    </Dialog>
  </Screen>;
}
