import { FlashList } from '@shopify/flash-list';
import { LayoutGrid, SlidersHorizontal } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionFooter } from '@/components/ui/action-footer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Icon } from '@/components/ui/icon';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import type { AssessmentFeedback, AssessmentGroup, AssessmentSessionView } from '@/features/assessment/assessment-types';
import { formatStudyText } from '@/lib/format-study-text';
import { cn } from '@/lib/utils';
import { toeicPartKey } from '../toeic-presentation';
import { splitTranscript, type buildToeicReviewModel } from '../toeic-session-model';
import { ToeicAudioBar } from './toeic-audio-bar';
import type { ToeicHtmlPassage } from './toeic-html-passage';
import { ToeicQuestionNavigatorSheet } from './toeic-question-navigator-sheet';
import { ToeicPassageDocuments, usePassageControls } from './toeic-reading-group-step';
import { ToeicReviewCard, toeicAnswerLabel, toeicFeedbackStatus } from './toeic-review-card';

export type ReviewFilter = 'all' | 'missed' | 'wrong' | 'skipped' | 'correct' | 'flagged' | 'unreviewed';
export type ReviewFocus = { filter: ReviewFilter; part?: number; id?: string };
type ReviewModel = ReturnType<typeof buildToeicReviewModel>;
const FILTERS = ['all', 'missed', 'wrong', 'skipped', 'correct', 'flagged', 'unreviewed'] as const;
const questionKey = (question: AssessmentFeedback) => question.id;
const questionType = (question: AssessmentFeedback) => question.part;

type WordToken = {
  id: number;
  raw: string;
  clean: string;
  leading: string;
  trailing: string;
  isBlank: boolean;
  isWord: boolean;
};

function tokenizeTranscript(english: string): WordToken[] {
  const words = english.split(/\s+/).filter(Boolean);
  let blankCount = 0;
  return words.map((raw, idx) => {
    const speaker = /^[WM]-[A-Za-z]{1,4}:$/.test(raw);
    const match = /^([^A-Za-z0-9']*)([A-Za-z][A-Za-z'-]{1,})([^A-Za-z0-9']*)$/.exec(raw);
    const clean = match?.[2] ?? '';
    const isWord = !speaker && clean.length >= 4;
    const isBlank = isWord && idx % 4 === 2 && blankCount < 12;
    if (isBlank) blankCount += 1;
    return {
      id: idx,
      raw,
      clean,
      leading: match?.[1] ?? '',
      trailing: match?.[3] ?? '',
      isBlank,
      isWord,
    };
  });
}

function SpeakerText({ text, caption = false }: { text: string; caption?: boolean }) {
  const match = /^([WM]-[A-Za-z]{1,4}:|\([A-D]\))\s*(.*)$/.exec(text);
  if (!match) {
    return (
      <Text selectable variant={caption ? 'caption' : 'body'} className={caption ? 'text-muted-foreground' : 'leading-6'}>
        {text}
      </Text>
    );
  }
  return (
    <Text selectable variant={caption ? 'caption' : 'body'} className={caption ? 'text-muted-foreground' : 'leading-6'}>
      <Text className="font-semibold text-primary">{match[1]}</Text>
      {` ${match[2]}`}
    </Text>
  );
}

function Transcript({ english, vietnamese, autoOpen, onAutoOpenChange }: {
  english?: string | null; vietnamese?: string | null; autoOpen: boolean; onAutoOpenChange: () => void;
}) {
  const { t } = useTranslation('mobile');
  const [override, setOverride] = useState<boolean>();
  const [studyMode, setStudyMode] = useState<'read' | 'dictation' | 'wordFlip'>('read');
  const [language, setLanguage] = useState<'en' | 'vi' | 'both'>('en');
  const [dictationInputs, setDictationInputs] = useState<Record<number, string>>({});
  const [dictationChecked, setDictationChecked] = useState(false);
  const [dictationRevealed, setDictationRevealed] = useState(false);
  const [flippedIds, setFlippedIds] = useState<Set<number>>(() => new Set());
  const open = override ?? autoOpen;

  const tokens = useMemo(() => (english ? tokenizeTranscript(english) : []), [english]);
  const blankTokens = useMemo(() => tokens.filter((tk) => tk.isBlank), [tokens]);
  const enLines = useMemo(() => (english ? splitTranscript(english) : []), [english]);
  const viLines = useMemo(() => (vietnamese ? splitTranscript(vietnamese) : []), [vietnamese]);

  if (!english && !vietnamese) return null;

  const dictationCorrectCount = blankTokens.filter(
    (tk) => (dictationInputs[tk.id] ?? '').trim().toLowerCase() === tk.clean.toLowerCase(),
  ).length;

  return <View className="gap-2.5 border-b border-border py-2.5">
    <View className="flex-row flex-wrap gap-2">
      <Button variant="ghost" size="sm" accessibilityState={{ expanded: open }} onPress={() => setOverride(!open)}>
        {t('toeic.transcript')}
      </Button>
      <Chip label={t('toeic.autoTranscript')} selected={autoOpen} onPress={() => { setOverride(undefined); onAutoOpenChange(); }} />
    </View>
    {open && <>
      {english && (
        <SegmentedControl
          value={studyMode}
          onValueChange={setStudyMode}
          options={[
            { value: 'read', label: t('toeic.transcriptRead') },
            { value: 'dictation', label: t('toeic.transcriptDictation') },
            { value: 'wordFlip', label: t('toeic.transcriptWordFlip') },
          ]}
        />
      )}

      {studyMode === 'read' || !english ? (
        <View className="gap-2">
          {english && vietnamese && (
            <SegmentedControl
              value={language}
              onValueChange={setLanguage}
              options={[
                { value: 'en', label: 'EN' },
                { value: 'vi', label: 'VI' },
                { value: 'both', label: t('toeic.bilingual') },
              ]}
            />
          )}
          {language === 'both' && english && vietnamese ? (
            <View className="gap-2.5">
              {enLines.map((enLine, idx) => (
                <View key={idx} className="gap-1 rounded-lg bg-muted/40 p-2.5">
                  <SpeakerText text={enLine} />
                  {viLines[idx] ? <SpeakerText text={viLines[idx]!} caption /> : null}
                </View>
              ))}
              {viLines.length > enLines.length ? viLines.slice(enLines.length).map((extraVi, extraIdx) => (
                <View key={`vi-extra-${extraIdx}`} className="rounded-lg bg-muted/40 p-2.5">
                  <SpeakerText text={extraVi} caption />
                </View>
              )) : null}
            </View>
          ) : (
            <View className="gap-1.5">
              {english && (language !== 'vi' || !vietnamese)
                ? enLines.map((line, i) => <SpeakerText key={i} text={line} />)
                : null}
              {vietnamese && (language !== 'en' || !english)
                ? viLines.map((line, i) => <SpeakerText key={`vi-${i}`} text={line} caption={!english} />)
                : null}
            </View>
          )}
        </View>
      ) : studyMode === 'dictation' ? (
        <View className="gap-3 rounded-xl bg-muted/40 p-3">
          <View className="flex-row flex-wrap items-center gap-x-1.5 gap-y-2">
            {tokens.map((tk) => {
              if (!tk.isBlank) {
                return (
                  <Text key={tk.id} variant="body" className="text-foreground">
                    {tk.raw}
                  </Text>
                );
              }
              const entered = (dictationInputs[tk.id] ?? '').trim();
              const isMatch = entered.toLowerCase() === tk.clean.toLowerCase();
              return (
                <View key={tk.id} className="flex-row items-center">
                  {tk.leading ? <Text>{tk.leading}</Text> : null}
                  <TextInput
                    value={dictationRevealed ? tk.clean : (dictationInputs[tk.id] ?? '')}
                    editable={!dictationRevealed}
                    autoCapitalize="none"
                    autoCorrect={false}
                    accessibilityLabel={tk.clean}
                    placeholder="____"
                    onChangeText={(value) => {
                      setDictationChecked(false);
                      setDictationInputs((prev) => ({ ...prev, [tk.id]: value }));
                    }}
                    className={cn(
                      'min-w-16 rounded-md border px-2 py-1 text-sm text-foreground',
                      dictationChecked || dictationRevealed
                        ? isMatch || dictationRevealed
                          ? 'border-success bg-success-subtle text-success-subtle-foreground'
                          : 'border-destructive bg-destructive-subtle text-destructive-subtle-foreground'
                        : 'border-border bg-surface',
                    )}
                  />
                  {tk.trailing ? <Text>{tk.trailing}</Text> : null}
                </View>
              );
            })}
          </View>
          <View className="flex-row flex-wrap items-center gap-2">
            <Button size="xs" onPress={() => setDictationChecked(true)}>
              {t('toeic.dictationCheck')}
            </Button>
            <Button size="xs" variant="outline" onPress={() => setDictationRevealed((v) => !v)}>
              {t('toeic.dictationReveal')}
            </Button>
            <Button
              size="xs"
              variant="ghost"
              onPress={() => {
                setDictationInputs({});
                setDictationChecked(false);
                setDictationRevealed(false);
              }}
            >
              {t('toeic.dictationReset')}
            </Button>
            {dictationChecked && blankTokens.length > 0 ? (
              <Badge
                tone={dictationCorrectCount === blankTokens.length ? 'success' : 'primary'}
                label={t('toeic.dictationScore', { correct: dictationCorrectCount, total: blankTokens.length })}
              />
            ) : null}
          </View>
        </View>
      ) : (
        <View className="gap-3 rounded-xl bg-muted/40 p-3">
          <Text variant="caption" className="text-muted-foreground">
            {t('toeic.wordFlipHint')}
          </Text>
          <View className="flex-row flex-wrap items-center gap-x-1.5 gap-y-2">
            {tokens.map((tk) => {
              if (!tk.isWord) {
                return (
                  <Text key={tk.id} variant="body" className="text-foreground">
                    {tk.raw}
                  </Text>
                );
              }
              const revealed = flippedIds.has(tk.id);
              return (
                <Pressable
                  key={tk.id}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: revealed }}
                  onPress={() =>
                    setFlippedIds((prev) => {
                      const next = new Set(prev);
                      if (next.has(tk.id)) next.delete(tk.id);
                      else next.add(tk.id);
                      return next;
                    })
                  }
                  className={cn(
                    'rounded-md px-2 py-0.5 active:opacity-80',
                    revealed ? 'bg-primary-subtle' : 'bg-muted',
                  )}
                >
                  <Text
                    variant="body"
                    className={revealed ? 'font-semibold text-primary' : 'text-muted-foreground'}
                  >
                    {revealed ? tk.raw : `${tk.leading}••••${tk.trailing}`}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <View className="flex-row flex-wrap gap-2">
            <Button
              size="xs"
              variant="outline"
              onPress={() => setFlippedIds(new Set(tokens.filter((tk) => tk.isWord).map((tk) => tk.id)))}
            >
              {t('toeic.wordFlipRevealAll')}
            </Button>
            <Button size="xs" variant="ghost" onPress={() => setFlippedIds(new Set())}>
              {t('toeic.wordFlipHideAll')}
            </Button>
          </View>
        </View>
      )}
    </>}
  </View>;
}

function Evidence({ group, items, sessionId, onQuestion }: {
  group: AssessmentGroup; items: AssessmentFeedback[]; sessionId: string; onQuestion: (id: string) => void;
}) {
  const { t } = useTranslation(['mobile', 'common']);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'en' | 'vi'>('en');
  const tools = usePassageControls();
  const { width } = useWindowDimensions();
  const gaps: NonNullable<React.ComponentProps<typeof ToeicHtmlPassage>['gaps']> = {};
  for (const question of items) {
    if (question.gapNumber != null) gaps[question.gapNumber] = {
      label: `[${question.gapNumber} · ${toeicAnswerLabel(question)}]`,
      tone: question.correct ? 'correct' : 'wrong',
      onPress: () => { setOpen(false); onQuestion(question.id); },
    };
  }
  const passage = <ToeicPassageDocuments group={group} sessionId={sessionId} tools={tools} gaps={gaps} />;
  const translation = group.translationVi ? <Text selectable>{formatStudyText(group.translationVi)}</Text> : null;
  const split = width >= 768 && Boolean(translation);
  return <>
    <Button size="sm" variant="outline" onPress={() => setOpen(true)}>{t('toeic.evidence')}</Button>
    <Sheet open={open} onClose={() => setOpen(false)} title={t('toeic.evidence')}
      closeLabel={t('common:actions.close')} className={split ? 'max-w-[1000px]' : undefined}>
      {split ? <View className="flex-row gap-4">
        <View className="flex-1 border-r border-border pr-4">{passage}</View><View className="flex-1 pt-2">{translation}</View>
      </View> : <View className="gap-3 pb-3">
        {translation && <SegmentedControl value={tab} onValueChange={setTab}
          options={[{ value: 'en', label: t('toeic.passage') }, { value: 'vi', label: t('toeic.translation') }]} />}
        {tab === 'en' || !translation ? passage : translation}
      </View>}
    </Sheet>
  </>;
}

export function ToeicFocusedReview({ focus, setFocus, model, session, flags, reviewed, reviewReady, onToggle, autoTranscript, onAutoTranscript }: {
  focus: ReviewFocus;
  setFocus: (focus: ReviewFocus) => void;
  model: ReviewModel;
  session: AssessmentSessionView;
  flags: ReadonlySet<string>;
  reviewed: ReadonlySet<string>;
  reviewReady: boolean;
  onToggle: (id: string) => void;
  autoTranscript: boolean;
  onAutoTranscript: () => void;
}) {
  const { t } = useTranslation(['mobile', 'common']);
  const insets = useSafeAreaInsets();
  const [view, setView] = useState<'focus' | 'list'>('focus');
  const [navigator, setNavigator] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);

  const matchesFilter = useCallback(
    (question: AssessmentFeedback, statusFilter: ReviewFilter) => {
      switch (statusFilter) {
        case 'all': return true;
        case 'missed': return !question.correct;
        case 'flagged': return flags.has(question.id);
        case 'unreviewed': return !reviewed.has(question.id);
        default: return toeicFeedbackStatus(question) === statusFilter;
      }
    },
    [flags, reviewed],
  );

  const filtered = useMemo(
    () => model.questions.filter((question) => {
      if (focus.part && focus.part !== question.part) return false;
      return matchesFilter(question, focus.filter);
    }),
    [focus.filter, focus.part, matchesFilter, model.questions],
  );

  const statusCounts = useMemo(() => {
    const counts: Record<ReviewFilter, number> = {
      all: 0,
      missed: 0,
      wrong: 0,
      skipped: 0,
      correct: 0,
      flagged: 0,
      unreviewed: 0,
    };
    for (const q of model.questions) {
      if (focus.part && focus.part !== q.part) continue;
      counts.all += 1;
      if (!q.correct) counts.missed += 1;
      if (flags.has(q.id)) counts.flagged += 1;
      if (!reviewed.has(q.id)) counts.unreviewed += 1;
      const st = toeicFeedbackStatus(q);
      if (st === 'wrong') counts.wrong += 1;
      else if (st === 'skipped') counts.skipped += 1;
      else if (st === 'correct') counts.correct += 1;
    }
    return counts;
  }, [flags, focus.part, model.questions, reviewed]);

  const activeFilterCount = (focus.filter !== 'all' ? 1 : 0) + (focus.part ? 1 : 0);
  const filterButtonLabel = focus.part
    ? `${focus.filter !== 'all' ? t(`toeic.${focus.filter}`) : t('toeic.filter')} · P${focus.part}`
    : focus.filter !== 'all'
      ? t(`toeic.${focus.filter}`)
      : t('toeic.filter');

  const answers = useMemo(() => Object.fromEntries(model.questions.flatMap((question) =>
    question.answer ? [[question.id, question.answer]] : [])), [model.questions]);
  const index = Math.max(0, filtered.findIndex((question) => question.id === focus.id));
  const question = filtered[index];
  const group = question?.groupId ? model.groups.get(question.groupId) : undefined;
  const jump = useCallback((id: string) => {
    setFocus({ ...focus, id });
    setView('focus');
  }, [focus, setFocus]);
  const renderItem = useCallback(({ item }: { item: AssessmentFeedback }) => <Button variant="ghost" size="sm"
    className="min-h-12 justify-start rounded-none border-b border-border" onPress={() => jump(item.id)}>
    {`${t('toeic.question', { number: item.number })} · ${toeicAnswerLabel(item)}${reviewed.has(item.id) ? ` · ${t('toeic.reviewed')}` : ''}`}
  </Button>, [jump, reviewed, t]);

  const audio = group?.media.find((asset) => asset.role === 'audio') ?? question?.content.media?.find((asset) => asset.role === 'audio');
  const missed = model.questions.filter((item) => !item.correct);
  const filteredCount = missed.filter((item) => reviewed.has(item.id)).length;

  return <>
    <View className="flex-row items-center gap-2">
      <View className="min-w-0 flex-1">
        <SegmentedControl value={view} onValueChange={setView}
          options={[{ value: 'focus', label: t('toeic.reviewFocus') }, { value: 'list', label: t('toeic.reviewList') }]} />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('toeic.reviewFilterTitle')}
        accessibilityState={{ expanded: filterOpen }}
        onPress={() => setFilterOpen(true)}
        className={cn(
          'min-h-11 shrink-0 flex-row items-center gap-1.5 rounded-full border px-3 py-1.5 active:opacity-80',
          activeFilterCount > 0
            ? 'border-primary bg-primary-subtle'
            : 'border-border bg-surface',
        )}
      >
        <Icon
          icon={SlidersHorizontal}
          size={15}
          tone={activeFilterCount > 0 ? 'primary' : 'muted'}
          accessible={false}
        />
        <Text
          variant="caption"
          numberOfLines={1}
          className={cn('px-0.5 font-semibold', activeFilterCount > 0 ? 'text-primary' : 'text-foreground')}
        >
          {filterButtonLabel}
        </Text>
      </Pressable>
    </View>
    {missed.length > 0 && <Text variant="caption" numeric className="self-end py-0.5 text-muted-foreground">{t('toeic.reviewedProgress', { reviewed: filteredCount, total: missed.length })}</Text>}
    {view === 'list' ? <View className="min-h-0 flex-1"><FlashList data={filtered} keyExtractor={questionKey} getItemType={questionType} renderItem={renderItem}
      ListEmptyComponent={<Text className="py-4">{t('toeic.noQuestions')}</Text>} /></View>
      : question ? <>
        {question.part <= 4 && audio && <ToeicAudioBar key={audio.assetId} sessionId={session.id} assetId={audio.assetId} variant="study" />}
        {question.part >= 6 && group && <Evidence key={group.id} group={group}
          items={model.questions.filter((item) => item.groupId === group.id)} sessionId={session.id}
          onQuestion={(id) => filtered.some((item) => item.id === id)
            ? jump(id) : setFocus({ filter: 'all', part: question.part, id })} />}
        <ScrollView key={question.id} className="min-h-0 flex-1" showsVerticalScrollIndicator={false} contentContainerClassName="pb-4" automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
          {question.part <= 4 && <Transcript english={group?.transcriptEn ?? question.content.transcriptEn}
            vietnamese={group?.translationVi ?? question.content.combinedTranslationVi} autoOpen={autoTranscript} onAutoOpenChange={onAutoTranscript} />}
          <ToeicReviewCard question={question} group={group} sessionId={session.id} title={session.title}
            reviewed={reviewed.has(question.id)} flagged={flags.has(question.id)} reviewReady={reviewReady} onToggle={onToggle} />
        </ScrollView>
        <ActionFooter>
          <View className="flex-row flex-wrap items-center justify-between gap-2">
            <Button size="sm" variant="ghost" className="min-h-12" disabled={index === 0} onPress={() => jump(filtered[index - 1]!.id)}>{t('toeic.prev')}</Button>
            <Button size="sm" variant="ghost" className="min-h-12" accessibilityLabel={t('toeic.navigator')}
              leftIcon={<Icon icon={LayoutGrid} size="inline" tone="muted" />} onPress={() => setNavigator(true)}>
              {`${index + 1}/${filtered.length} · P${question.part}`}
            </Button>
            <Button size="sm" className="min-h-12" disabled={index >= filtered.length - 1} onPress={() => jump(filtered[index + 1]!.id)}>{t('toeic.next')}</Button>
          </View>
        </ActionFooter>
      </> : <Text className="py-4">{t('toeic.noQuestions')}</Text>}
    <ToeicQuestionNavigatorSheet open={navigator} onClose={() => setNavigator(false)} questions={filtered}
      answers={answers} flags={flags} currentId={question?.id} onJump={jump} />
    <Sheet
      open={filterOpen}
      onClose={() => setFilterOpen(false)}
      title={t('toeic.reviewFilterTitle')}
      closeLabel={t('common:actions.close')}
    >
      <View className="gap-4" style={{ paddingBottom: Math.max(insets.bottom, 16) }}>
        <View className="gap-2">
          <Text variant="subtitle">{t('toeic.filterStatus')}</Text>
          <View className="flex-row flex-wrap gap-2">
            {FILTERS.map((value) => (
              <Chip
                key={value}
                label={`${t(`toeic.${value}`)} (${statusCounts[value]})`}
                selected={focus.filter === value}
                onPress={() => setFocus({ ...focus, id: undefined, filter: value })}
              />
            ))}
          </View>
        </View>
        {model.byPart.size > 1 ? (
          <View className="gap-2">
            <Text variant="subtitle">{t('toeic.filterParts')}</Text>
            <View className="flex-row flex-wrap gap-2">
              <Chip
                label={t('toeic.allParts')}
                selected={!focus.part}
                onPress={() => setFocus({ ...focus, part: undefined, id: undefined })}
              />
              {[...model.byPart.keys()].map((part) => (
                <Chip
                  key={part}
                  label={`Part ${part} (${model.byPart.get(part)?.length ?? 0})`}
                  selected={focus.part === part}
                  onPress={() => setFocus({ ...focus, part, id: undefined })}
                />
              ))}
            </View>
          </View>
        ) : null}
        <View className="flex-row items-center gap-2 pt-1">
          {activeFilterCount > 0 ? (
            <Button
              variant="outline"
              className="flex-1"
              onPress={() => setFocus({ filter: 'all', part: undefined, id: undefined })}
            >
              {t('toeic.resetReviewFilter')}
            </Button>
          ) : null}
          <Button className="flex-1" onPress={() => setFilterOpen(false)}>
            {t('toeic.applyFilterCount', { count: filtered.length })}
          </Button>
        </View>
      </View>
    </Sheet>
  </>;
}
