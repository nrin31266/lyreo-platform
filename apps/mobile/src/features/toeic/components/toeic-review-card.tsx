import { useRouter } from 'expo-router';
import { BookOpen, Check, Flag } from 'lucide-react-native';
import { memo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Text } from '@/components/ui/text';
import type { AssessmentFeedback, AssessmentGroup } from '@/features/assessment/assessment-types';
import { AskAiTrigger, type AskAiContext } from '@/features/chat/ask-ai-trigger';
import { GrammarStemText } from '@/features/grammar/components/grammar-stem-text';
import { SaveWordButton } from '@/features/vocabulary/save-word-button';
import { formatStudyText } from '@/lib/format-study-text';
import { buildLexiconSearchRoute } from '@/navigation/routes';
import { buildToeicAskAiContext } from '../toeic-presentation';
import { uniqueMedia } from '../toeic-session-model';
import { ToeicImageViewer } from './toeic-image-viewer';

export function toeicFeedbackStatus(question: AssessmentFeedback) {
  return question.correct ? 'correct' : question.answer ? 'wrong' : 'skipped';
}

export function toeicAnswerLabel(question: AssessmentFeedback) {
  return question.correct ? `${question.correctAnswer ?? '—'} ✓`
    : `${question.answer ?? '—'} → ${question.correctAnswer ?? '—'}`;
}

function vocabularyEntries(note: string) {
  const seen = new Set<string>();
  return note.split(/\r?\n|;/).flatMap((line) => {
    const match = /^\s*[-•]?\s*([^:=–]{1,80}?)\s*(?:[:=]|\s[–—-]\s)\s*(.+)$/.exec(line);
    if (!match?.[1] || !match[2]) return [];
    const term = match[1].trim();
    if (!term || term.split(/\s+/).length > 8) return [];
    const key = term.toLowerCase();
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ term, meaningVi: match[2].trim() }];
  });
}

export const ToeicReviewCard = memo(function ToeicReviewCard({ question, group, sessionId, title, reviewed, flagged, reviewReady, onToggle, onAskAi }: {
  question: AssessmentFeedback; group?: AssessmentGroup; sessionId: string; title: string;
  reviewed: boolean; flagged: boolean; reviewReady: boolean; onToggle: (id: string) => void;
  onAskAi?: (context: AskAiContext) => void;
}) {
  const { t } = useTranslation('mobile');
  const router = useRouter();
  const [translationsOpen, setTranslationsOpen] = useState(false);
  const status = toeicFeedbackStatus(question);
  const { content } = question;
  const translations = [...new Set([content.combinedTranslationVi, question.translationVi ?? content.translationVi, content.answerTranslationVi]
    .map((line) => formatStudyText(line)).filter((line): line is string => Boolean(line)))];
  const explanation = formatStudyText(question.explanationVi ?? content.explanationVi) || null;
  const note = [content.vocabularyNote, group?.vocabularyNoteVi]
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part))
    .join('\n') || null;
  const words = note ? vocabularyEntries(note) : [];
  const images = uniqueMedia([...(question.part <= 4 ? group?.media ?? [] : []), ...(content.media ?? [])])
    .filter((asset) => asset.role === 'image');
  const correctText = content.options.find(({ key }) => question.correctAnswer === key)?.text;

  return <View className="gap-4 py-4">
    <View className="flex-row flex-wrap items-center gap-2">
      <Text variant="h3" numeric>{t('toeic.question', { number: question.number })}</Text>
      <Badge label={t(`toeic.${status}`)} tone={status === 'correct' ? 'success' : status === 'wrong' ? 'destructive' : 'warning'} />
      {flagged && <Icon icon={Flag} tone="warning" accessibilityLabel={t('toeic.flagged')} />}
      <Button size="sm" className="ml-auto min-h-12" variant={reviewed ? 'soft' : 'ghost'} disabled={!reviewReady}
        leftIcon={<Icon icon={Check} size="inline" tone={reviewed ? 'primary' : 'muted'} />}
        accessibilityState={{ selected: reviewed }} onPress={() => onToggle(question.id)}>
        {t(reviewed ? 'toeic.reviewed' : 'toeic.markReviewed')}
      </Button>
    </View>
    {images.map(({ assetId }) => <ToeicImageViewer key={assetId} sessionId={sessionId} assetId={assetId} />)}
    {content.title ? <GrammarStemText text={content.title} filledText={question.part === 5 ? correctText : undefined} mode="review" /> : null}
    <View className="gap-1.5">
      {content.options.map(({ key, text }) => {
        const correct = key === question.correctAnswer;
        const wrong = key === question.answer && !correct;
        return <View key={key} className={`flex-row items-start gap-3 rounded-md px-3 py-2.5 ${correct
          ? 'bg-success-subtle' : wrong ? 'bg-destructive-subtle' : 'border-b border-border'}`}>
          <Text variant="subtitle">{key} {correct ? '✓' : wrong ? '×' : ''}</Text>
          {text ? <Text selectable className="flex-1">{text}</Text> : null}
        </View>;
      })}
    </View>
    {explanation ? <View className="gap-2 border-t border-border pt-3">
      <Text variant="subtitle">{t('toeic.explanation')}</Text>
      <Text selectable>{explanation}</Text>
    </View> : null}
    {translations.length > 0 && <View className="items-start gap-2 border-t border-border pt-2">
      <Button variant="ghost" size="sm" accessibilityState={{ expanded: translationsOpen }} onPress={() => setTranslationsOpen(!translationsOpen)}>
        {t('toeic.translations')}
      </Button>
      {translationsOpen && translations.map((line) => <Text key={line} selectable>{line}</Text>)}
    </View>}
    {note && <View className="gap-2 border-t border-border pt-3">
      <Text variant="subtitle">{t('toeic.vocabulary')}</Text>
      {words.length < note.split(/\r?\n|;/).filter((line) => line.trim()).length && <Text selectable>{note}</Text>}
      {words.map(({ term, meaningVi }, index) => <View key={`${term}:${index}`} className="flex-row flex-wrap items-center gap-1">
        <View className="min-w-28 flex-1">
          <Text selectable className="font-medium">{term}</Text>
          <Text selectable variant="caption">{meaningVi}</Text>
        </View>
        <IconButton accessibilityLabel={`${t('toeic.dictionary')} · ${term}`}
          icon={<Icon icon={BookOpen} tone="muted" />} onPress={() => router.push(buildLexiconSearchRoute(term))} />
        <SaveWordButton item={{ term, meaningVi, sourceContextType: 'TOEIC', sourceContextId: question.itemId }} />
      </View>)}
      {!words.length && note.trim().split(/\s+/).length <= 5 && <View className="flex-row flex-wrap gap-2">
        <Button size="sm" variant="ghost" onPress={() => router.push(buildLexiconSearchRoute(note.trim()))}>{t('toeic.dictionary')}</Button>
        <SaveWordButton item={{ term: note.trim(), sourceContextType: 'TOEIC', sourceContextId: question.itemId }} />
      </View>}
    </View>}
    {onAskAi && <AskAiTrigger className="self-start" context={buildToeicAskAiContext(question, group, title)} onPress={onAskAi} />}
  </View>;
});
