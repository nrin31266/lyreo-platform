import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, View } from 'react-native';
import { ChoiceRow } from '@/components/study/choice-row';
import { FlipCard } from '@/components/study/flip-card';
import { QuestionGrid } from '@/components/study/question-grid';
import { CefrBadge, DifficultyBadge, PartOfSpeechBadge } from '@/components/study/study-badges';
import { StudyPassage } from '@/components/study/study-passage';
import { StudyProgress } from '@/components/study/study-progress';
import { TranscriptCue } from '@/components/study/transcript-cue';
import { WordBank } from '@/components/study/word-bank';
import { DifficultyLevelBadge, DifficultyStrengthBars } from '@/features/assessment/components/difficulty-level-badge';
import { Divider } from '@/components/ui/divider';
import { Button } from '@/components/ui/button';
import { Mascot } from '@/components/ui/mascot';
import { SectionHeader } from '@/components/ui/section-header';
import { Text } from '@/components/ui/text';
import { PlanBadge } from '@/features/entitlement/plan-badge';

const questionNumbers = ['1', '2', '3', '4'];
const choices = [['A', 'grab'], ['B', 'make'], ['C', 'bring']];
const wordLabels = ['would', 'you', 'like', 'to', 'grab'];
const vocabularyTags = ['n', 'v', 'adj', 'adv', 'prep', 'pron', 'conj', 'det', 'num', 'int', 'phr', 'phr. v.'];

export function StudyPatternsPreview() {
  const { t } = useTranslation('mobile');
  const [question, setQuestion] = useState('2');
  const [activeCue, setActiveCue] = useState('00:08');
  const [answer, setAnswer] = useState('');
  const [selectedWords, setSelectedWords] = useState<string[]>([]);
  const [flipped, setFlipped] = useState(false);

  return (
    <View className="gap-4">
      <View className="flex-row items-start gap-2">
        <View className="min-w-0 flex-1 gap-1">
          <SectionHeader title={t('ui.studyPatterns.title')} />
          <Text variant="caption">{t('ui.studyPatterns.description')}</Text>
        </View>
        <Mascot mood="coffee-study" size="sm" />
      </View>
      <StudyProgress current={Number(question)} total={4} label={t('guessWord.questionProgress', { current: question, total: 4 })}
        compactLabel={t('vocabularyStudy.progressShort', { completed: question, total: 4 })} />
      <StudyPassage title={t('ui.studyPatterns.prompt')} passage="Would you like to ___ a cup of coffee after work?" />
      <View className="gap-2" accessibilityRole="radiogroup">
        {choices.map(([marker, word]) => (
          <ChoiceRow key={marker} label={word} marker={marker} selected={answer === marker} onPress={() => setAnswer(marker)} />
        ))}
      </View>
      <QuestionGrid
        title={t('ui.studyPatterns.questions')}
        currentId={question}
        questions={questionNumbers.map((number) => ({
          id: number,
          number,
          answered: number === '1',
          flagged: number === '3',
          accessibilityLabel: t(number === '1' ? 'ui.studyPatterns.answered' : number === '3' ? 'ui.studyPatterns.flagged' : 'ui.studyPatterns.question', { number }),
        }))}
        onQuestionPress={setQuestion}
      />
      <Divider />
      <WordBank
        title={t('ui.studyPatterns.wordBank')}
        words={wordLabels.map((word) => ({ id: word, label: word, selected: selectedWords.includes(word) }))}
        onWordPress={(word) => setSelectedWords((current) => current.includes(word) ? current.filter((item) => item !== word) : [...current, word])}
      />
      <Divider />
      <View className="gap-2">
        <SectionHeader title={t('ui.studyPatterns.labels')} />
        <View className="flex-row flex-wrap items-center gap-2">
          {vocabularyTags.map(pos => <PartOfSpeechBadge key={pos} pos={pos} />)}
        </View>
        <View className="flex-row flex-wrap items-center gap-2">
          <CefrBadge level="B1" />
          <DifficultyBadge difficulty="BEGINNER" />
          <DifficultyBadge difficulty="INTERMEDIATE" />
          <DifficultyBadge difficulty="ADVANCED" />
        </View>
        <View className="flex-row flex-wrap items-center gap-2">
          <PlanBadge plan="FREE" />
          <PlanBadge plan="PLUS" />
          <DifficultyStrengthBars level={3} />
          <DifficultyLevelBadge level={3} showBars={false} />
        </View>
      </View>
      <Divider />
      <View className="gap-2">
        <SectionHeader title={t('ui.studyPatterns.flashcard')} />
        <FlipCard
          flipped={flipped}
          onFlip={() => setFlipped(value => !value)}
          front={<Pressable className="flex-1 items-center justify-center px-4" accessibilityRole="button"
            accessibilityLabel={`on time. ${t('vocabularyFlashcards.flip')}`} onPress={() => setFlipped(true)}>
            <Text variant="display" className="text-center">on time</Text>
          </Pressable>}
          back={<ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" overScrollMode="never" contentContainerClassName="grow">
            <Pressable accessible={false} className="flex-1 justify-center gap-2 p-4" onPress={() => setFlipped(false)}>
              <Text variant="caption">/ɒn taɪm/</Text>
              <PartOfSpeechBadge pos="phr" />
              <Text variant="h2">{t('ui.studyPatterns.flashcardMeaning')}</Text>
              <Text>The class started on time.</Text>
            </Pressable>
          </ScrollView>}
        />
        <Button variant="ghost" size="sm" className="min-h-12 self-center" onPress={() => setFlipped(value => !value)}>
          {t(flipped ? 'vocabularyFlashcards.showFront' : 'vocabularyFlashcards.flip')}
        </Button>
      </View>
      <Divider />
      <View className="gap-2">
        <SectionHeader title={t('ui.studyPatterns.transcript')} />
        <TranscriptCue timestamp="00:08" line="Would you like to grab a cup of coffee after work?"
          translation={t('lesson.sampleMeaning')} active={activeCue === '00:08'} onPress={() => setActiveCue('00:08')} />
        <TranscriptCue timestamp="00:14" line="That sounds great. Meet me at the usual place."
          active={activeCue === '00:14'} onPress={() => setActiveCue('00:14')} />
      </View>
    </View>
  );
}
