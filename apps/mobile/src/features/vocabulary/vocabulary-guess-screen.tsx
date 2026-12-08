import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Keyboard, Pressable, View, useWindowDimensions } from 'react-native';
import { KeyboardAwareScrollView, type KeyboardAwareScrollViewRef } from 'react-native-keyboard-controller';
import { useFocusEffect, useNavigation, useRouter, type Href } from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ChevronDown, LayoutGrid } from 'lucide-react-native';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Screen } from '@/components/ui/screen';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { StudyProgress } from '@/components/study/study-progress';
import { StudySessionHeader } from '@/components/study/study-session-header';
import { cn } from '@/lib/utils';
import { APP_ROUTES, buildVocabularyFlashcardRoute, buildVocabularyPackRoute, buildVocabularyUnitRoute } from '@/navigation/routes';
import { buildVocabularyGuessRoute, type GuessLaunch } from '@/navigation/vocabulary-guess-route';
import { buildVocabularyModeRoute } from '@/navigation/vocabulary-practice-route';
import { useRetryCooldown } from '@/features/lexicon/use-retry-cooldown';
import { useGuessSession } from './use-guess-session';
import { guessErrorKey } from './guess-presentation';
import { getVocabularyPack } from './study-api';
import type { PracticeMode } from './study-types';
import { useStudyAccess } from './use-study-access';
import { GuessCurriculumStatus } from './components/guess-curriculum-status';
import { GuessQuestion } from './components/guess-question';
import { GuessSetup } from './components/guess-setup';
import { GuessSummary } from './components/guess-summary';
import { StudyLoading } from './components/study-shared';
import { SwitchModeSheet } from './components/switch-mode-sheet';

export function VocabularyGuessScreen({ launch }: { launch: GuessLaunch }) {
  const { t } = useTranslation('mobile'), router = useRouter(), navigation = useNavigation(), engine = useGuessSession(launch), client = useApiClient();
  const { fontScale } = useWindowDimensions();
  const { session, pending, record, busy, ready, error } = engine;
  const [index, setIndex] = useState(0), [confirm, setConfirm] = useState<'GIVE_UP' | 'SUBMIT' | 'LEAVE' | null>(null), [allowLeave, setAllowLeave] = useState(false);
  const [requestingHint, setRequestingHint] = useState(false);
  const [gridOpen, setGridOpen] = useState(false);
  const [modeSheetOpen, setModeSheetOpen] = useState(false);
  const [pendingModeRoute, setPendingModeRoute] = useState<Href | null>(null);
  // Ephemeral playback intent, never reconstructed from GET, a remount or recovery storage.
  const pronunciationIntents = useRef(new Set<string>());
  useFocusEffect(useCallback(() => {
    const listener = AppState.addEventListener('change', state => { if (state !== 'active') pronunciationIntents.current.clear(); });
    return () => { pronunciationIntents.current.clear(); listener.remove(); };
  }, []));
  const intendPronunciation = (id: string) => { if (session && mediaAuthorized) pronunciationIntents.current.add(`${session.id}:${id}`); };
  const claimPronunciation = (id: string) => pronunciationIntents.current.delete(`${session?.id}:${id}`);
  const leaveAction = useRef<(() => void) | null>(null), scroll = useRef<KeyboardAwareScrollViewRef>(null);
  const [now, setNow] = useState(Date.now()), cooldown = useRetryCooldown(error);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  useEffect(() => { setIndex(session?.questions.findIndex(q => !q.checked) === -1 ? 0 : Math.max(0, session?.questions.findIndex(q => !q.checked) ?? 0)); }, [session?.id]);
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
  const mediaAllowed = mediaAuthorized && !confirm && !busy && !pending;
  const retrySeconds = Math.max(cooldown, Math.ceil(((pending?.retryAt ?? 0) - now) / 1000));
  const disabled = busy || !ready || Boolean(pending || error || expired);
  const unfinished = session?.status === 'OPEN' || Boolean(pending);
  const scope = launch.kind === 'CREATE' ? launch.input.scope : session?.unitId ? { type: 'UNIT' as const, id: session.unitId } : session ? { type: 'PACK' as const, id: session.packId } : null;
  const fallback = scope ? scope.type === 'UNIT' ? buildVocabularyUnitRoute(scope.id) : buildVocabularyPackRoute(scope.id) : APP_ROUTES.tabs.vocabulary;
  const back = () => { if (router.canGoBack()) router.back(); else router.replace(fallback); };
  usePreventRemove(Boolean(unfinished && !allowLeave), ({ data }) => { Keyboard.dismiss(); leaveAction.current = () => navigation.dispatch(data.action); setConfirm('LEAVE'); });
  useEffect(() => {
    if (!allowLeave) return;
    if (pendingModeRoute) {
      const target = pendingModeRoute;
      setPendingModeRoute(null);
      router.replace(target);
      return;
    }
    leaveAction.current?.();
  }, [allowLeave, pendingModeRoute, router]);
  const next = (value: number) => {
    if (disabled || !session || value < 0 || value >= session.questions.length) return;
    pronunciationIntents.current.clear(); Keyboard.dismiss(); setIndex(value); scroll.current?.scrollTo({ y: 0, animated: false });
    AccessibilityInfo.announceForAccessibility(t('guessWord.questionProgress', { current: value + 1, total: session.questions.length }));
  };
  const newSession = () => {
    pronunciationIntents.current.clear();
    if (launch.kind === 'CREATE') engine.newSession();
    else if (session) router.replace(buildVocabularyGuessRoute({ kind: 'CREATE', input: {
      scope: session.unitId ? { type: 'UNIT', id: session.unitId } : { type: 'PACK', id: session.packId },
      limit: session.questions.length, ...(launch.curriculumContext?.config?.entryIds ? { entryIds: launch.curriculumContext.config.entryIds } : {}),
    }, ...(launch.curriculumContext ? { curriculumContext: launch.curriculumContext } : {}) }));
  };
  const navigateToMode = (targetRoute: Href) => {
    pronunciationIntents.current.clear();
    Keyboard.dismiss();
    engine.suspend();
    if (unfinished && !allowLeave) {
      setPendingModeRoute(targetRoute);
      setAllowLeave(true);
      return;
    }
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
  const handleSelectPracticeMode = (mode: PracticeMode, custom = false) => {
    if (!scope || mode === 'GUESS_WORD') return;
    const availCount = pack.data?.modeAvailability?.[mode];
    const limit = availCount && availCount > 0 ? Math.min(15, availCount) : 15;
    const targetRoute = buildVocabularyModeRoute({
      scope,
      mode,
      limit,
      autoStart: !custom,
    }) as unknown as Href;
    navigateToMode(targetRoute);
  };
  const oldCreate = pending?.kind === 'START' && !record?.sessionId && now - pending.createdAt >= 86400000;
  const resumeAvailable = !session && !pending && record?.sessionId && launch.kind === 'CREATE'
    && record.launch?.scope.type === launch.input.scope.type && record.launch.scope.id === launch.input.scope.id;
  const unanswered = session?.questions.filter(item => !item.checked).length ?? 0;

  return <Screen scroll={false} contentWidth="reading" contentClassName="gap-3">
    <StudySessionHeader
      backLabel={t('lexicon.back')}
      title={session?.unitTitle ?? undefined}
      onBack={back}
      rightAction={
        <View className="flex-row items-center gap-1">
          {scope ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('vocabularyHub.switchModeTitle')}
              onPress={() => setModeSheetOpen(true)}
              className="min-h-10 flex-row items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-1 active:opacity-80"
            >
              <Text variant="caption" className="font-semibold text-primary">
                {t('guessWord.title')}
              </Text>
              <Icon icon={ChevronDown} size="inline" tone="primary" />
            </Pressable>
          ) : null}
          {q && session && session.status === 'OPEN' && !expired ? (
            <IconButton
              accessibilityLabel={t('vocabularyPractice.openGrid')}
              icon={<Icon icon={LayoutGrid} size="inline" tone="foreground" />}
              onPress={() => setGridOpen(true)}
            />
          ) : null}
        </View>
      }
    />
    <KeyboardAwareScrollView ref={scroll} bottomOffset={fontScale >= 1.5 ? 200 : 124} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 24 }}>
      {error ? <AlertBanner tone="error" message={t(guessErrorKey(error))} /> : null}
      {pending ? <View className="gap-2"><AlertBanner message={t(pending.blocked ? 'guessWord.rejectedPending' : 'guessWord.pending')} />
        <Button className="min-h-12" labelClassName="shrink" loading={busy} disabled={!pending.blocked && !oldCreate && retrySeconds > 0}
          onPress={() => void (oldCreate ? engine.abandon() : pending.blocked ? engine.acknowledge() : engine.recover())}>
          {t(oldCreate ? 'guessWord.abandonOldCreate' : pending.blocked ? 'guessWord.acknowledge' : retrySeconds > 0 ? 'lexicon.retryIn' : 'guessWord.recover', { seconds: retrySeconds })}</Button>
      </View> : error || !ready ? <Button variant="outline" loading={busy} className="min-h-12" labelClassName="shrink" disabled={retrySeconds > 0} onPress={() => void engine.refresh()}>{t('guessWord.reload')}</Button> : null}
      {expired ? <AlertBanner tone="warning" message={t('guessWord.errors.expired')} /> : null}
      {session?.status === 'SUBMITTED' ? <>
        {launch.curriculumContext ? <GuessCurriculumStatus context={launch.curriculumContext} session={session} /> : null}
        <GuessSummary session={session} onNew={newSession} onBack={() => router.dismissTo(fallback)} audioAllowed={mediaAllowed} />
      </> : q && session ? <>
        <StudyProgress current={index + 1} total={session.questions.length}
          label={t('guessWord.questionProgress', { current: index + 1, total: session.questions.length })} />
        <GuessQuestion key={`${session.id}:${q.id}`} question={q} feedback={feedback} answer={session.answers[q.id]} disabled={disabled} audioAllowed={mediaAllowed} imageAllowed={mediaAuthorized} claimAutoplay={claimPronunciation}
          inputEditable={ready && !expired && (!pending || requestingHint || pending.kind === 'HINT')}
          onHint={() => { setRequestingHint(true); void engine.hint(q.id).finally(() => setRequestingHint(false)); }} onCheck={answer => { intendPronunciation(q.id); void engine.check(q.id, answer); }} onGiveUp={() => { Keyboard.dismiss(); setConfirm('GIVE_UP'); }} />
        <View className="gap-2">
          <View className={fontScale >= 1.5 ? 'gap-2' : 'flex-row gap-2'}>
            {index > 0 ? <Button variant="outline" className="min-h-12 flex-1" disabled={disabled} onPress={() => next(index - 1)}>{t('guessWord.previous')}</Button> : null}
            {index + 1 < session.questions.length ? <Button className="min-h-12 flex-1" disabled={disabled || !q.checked} onPress={() => next(index + 1)}>{t('guessWord.next')}</Button> : null}
          </View>
          <Button variant="outline" labelClassName="shrink" className="min-h-12" disabled={disabled} onPress={() => { Keyboard.dismiss(); if (unanswered) setConfirm('SUBMIT'); else void engine.submit(); }}>{t('guessWord.submit')}</Button>
          {expired && !pending ? <Button variant="outline" onPress={newSession}>{t('guessWord.newSession')}</Button> : null}
        </View>
      </> : busy ? <StudyLoading /> : launch.kind === 'CREATE' ? <>
        {resumeAvailable ? <Button variant="outline" labelClassName="shrink" disabled={busy || !ready} onPress={() => void engine.resumeLast()}>{t('guessWord.resumeLast')}</Button> : null}
        <GuessSetup input={launch.input} disabled={busy || !ready || Boolean(pending || error)} onStart={limit => { Keyboard.dismiss(); void engine.start(limit); }} />
      </> : !error ? <Text>{t('guessWord.errors.notFound')}</Text> : null}
    </KeyboardAwareScrollView>
    {modeSheetOpen ? (
      <SwitchModeSheet
        open={modeSheetOpen}
        onClose={() => setModeSheetOpen(false)}
        currentMode="GUESS_WORD"
        availability={pack.data?.modeAvailability ?? null}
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
        <View className="flex-row flex-wrap gap-2 pb-4">
          {session.questions.map((item, idx) => {
            const fb = session.checkedFeedback.find((entry) => entry.questionId === item.id);
            const active = idx === index;
            const itemCorrect = fb?.correct === true;
            const itemWrong = item.checked && !itemCorrect;
            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={t('guessWord.questionProgress', { current: idx + 1, total: session.questions.length })}
                onPress={() => {
                  setGridOpen(false);
                  next(idx);
                }}
                className={cn(
                  'h-11 w-11 items-center justify-center rounded-xl border',
                  active
                    ? 'border-primary bg-primary-subtle'
                    : itemCorrect
                      ? 'border-success/40 bg-success-subtle'
                      : itemWrong
                        ? 'border-warning/40 bg-warning-subtle'
                        : 'border-border bg-surface-subtle',
                )}
              >
                <Text
                  numeric
                  className={cn(
                    'font-bold',
                    active
                      ? 'text-primary'
                      : itemCorrect
                        ? 'text-success-subtle-foreground'
                        : itemWrong
                          ? 'text-warning-subtle-foreground'
                          : 'text-foreground',
                  )}
                >
                  {idx + 1}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Sheet>
    ) : null}
    <Dialog open={confirm !== null} onClose={() => setConfirm(null)} title={t(confirm === 'GIVE_UP' ? 'guessWord.giveUpConfirm' : confirm === 'SUBMIT' ? 'guessWord.submitConfirm' : 'guessWord.leaveConfirm')}
      footer={<View className="gap-2"><Button labelClassName="shrink" disabled={confirm !== 'LEAVE' && disabled} onPress={() => {
        const action = confirm; setConfirm(null);
        if (action === 'LEAVE') { engine.suspend(); setAllowLeave(true); }
        else if (action === 'GIVE_UP' && q) { intendPronunciation(q.id); void engine.giveUp(q.id); }
        else if (action === 'SUBMIT') void engine.submit();
      }}>{t(confirm === 'LEAVE' ? 'guessWord.leave' : confirm === 'GIVE_UP' ? 'guessWord.giveUp' : 'guessWord.submit')}</Button>
        <Button variant="outline" onPress={() => setConfirm(null)}>{t('guessWord.cancel')}</Button></View>}>
      <Text>{t(confirm === 'GIVE_UP' ? 'guessWord.giveUpHelp' : confirm === 'SUBMIT' ? 'guessWord.unansweredConfirm' : 'guessWord.leaveHelp', { count: unanswered })}</Text>
    </Dialog>
  </Screen>;
}
