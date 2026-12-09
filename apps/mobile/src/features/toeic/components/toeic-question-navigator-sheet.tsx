import { FlashList } from '@shopify/flash-list';
import { memo, useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import { QuestionGridCell } from '@/components/study/question-grid';
import { Chip } from '@/components/ui/chip';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { toeicPartKey } from '../toeic-presentation';

export type NavigatorQuestion = { id: string; part: number; number: number };
type Filter = 'all' | 'unanswered' | 'flagged';
type Row = { key: string; part: number; questions?: NavigatorQuestion[] };
const rowKey = (item: Row) => item.key;
const rowType = (item: Row) => item.questions ? 'questions' : 'header';

export const ToeicQuestionNavigatorSheet = memo(function ToeicQuestionNavigatorSheet({
  open, onClose, questions, answers, flags, currentId, onJump,
}: {
  open: boolean; onClose: () => void; questions: NavigatorQuestion[]; answers: Record<string, string>;
  flags: ReadonlySet<string>; currentId?: string; onJump: (id: string) => void;
}) {
  const { t } = useTranslation(['mobile', 'common']);
  const { width, height } = useWindowDimensions();
  const [status, setStatus] = useState<Filter>('all');
  const [part, setPart] = useState(0);
  const grouped = useMemo(() => {
    const parts = new Map<number, NavigatorQuestion[]>();
    for (const question of questions) {
      const entries = parts.get(question.part);
      if (entries) entries.push(question);
      else parts.set(question.part, [question]);
    }
    return parts;
  }, [questions]);
  const answered = questions.filter((question) => Boolean(answers[question.id])).length;
  const flagged = questions.filter((question) => flags.has(question.id)).length;
  const columns = Math.max(3, Math.min(8, Math.floor((width - 56) / 56)));
  const rows = useMemo(() => {
    const result: Row[] = [];
    for (const [number, items] of grouped) {
      if (part && part !== number) continue;
      const filtered = items.filter((item) => status === 'all' || (status === 'unanswered' ? !answers[item.id] : flags.has(item.id)));
      if (!filtered.length) continue;
      result.push({ key: `part-${number}`, part: number });
      for (let index = 0; index < filtered.length; index += columns) {
        result.push({ key: `${number}-${index}`, part: number, questions: filtered.slice(index, index + columns) });
      }
    }
    return result;
  }, [answers, columns, flags, grouped, part, status]);

  const handleSelectQuestion = useCallback((id: string) => {
    onClose();
    onJump(id);
  }, [onClose, onJump]);

  const renderItem = useCallback(({ item }: { item: Row }) => !item.questions
    ? <Text className="pb-2 pt-3 font-medium text-muted-foreground" variant="caption">{t(toeicPartKey(item.part))}</Text>
    : <View className="flex-row gap-2 pb-2">
      {item.questions.map((question) => {
        const selected = Boolean(answers[question.id]);
        const marked = flags.has(question.id);
        return (
          <QuestionGridCell
            key={question.id}
            selected={question.id === currentId}
            onPress={handleSelectQuestion}
            className="flex-1 px-1"
            question={{
              id: question.id,
              number: String(question.number),
              answered: selected,
              flagged: marked,
              accessibilityLabel: `${t('toeic.question', { number: question.number })}${marked ? ` · ${t('toeic.flagged')}` : ''}`,
              accessibilityHint: t(selected ? 'toeic.answered' : 'toeic.unanswered'),
            }}
          />
        );
      })}
      {item.questions.length < columns ? Array.from({ length: columns - item.questions.length }, (_v, padIndex) => (
        <View key={`pad-${padIndex}`} className="min-w-12 flex-1" />
      )) : null}
    </View>, [answers, columns, currentId, flags, handleSelectQuestion, t]);

  return <Sheet open={open} onClose={onClose} title={t('toeic.navigator')} closeLabel={t('common:actions.close')}>
    <View className="gap-3">
      <View className="flex-row flex-wrap items-center justify-between gap-2 rounded-md bg-muted px-3 py-2">
        <Text variant="caption" numeric className="font-medium text-foreground">
          {t('toeic.answeredProgress', { answered, total: questions.length })}
        </Text>
        <Text variant="caption" numeric className="text-muted-foreground">
          {t('toeic.confirmCounts', { unanswered: questions.length - answered, flagged })}
        </Text>
      </View>
      <View className="flex-row flex-wrap gap-1.5">
        {(['all', 'unanswered', 'flagged'] as const).map((value) => <Chip key={value} label={t(`toeic.${value}`)}
          selected={status === value} onPress={() => setStatus(value)} />)}
      </View>
      {grouped.size > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-1.5">
          <Chip label={t('toeic.allParts')} selected={!part} onPress={() => setPart(0)} />
          {[...grouped].map(([number, items]) => <Chip key={number} selected={part === number} onPress={() => setPart(number)}
            label={`P${number} · ${items.filter((question) => answers[question.id]).length}/${items.length}`} />)}
        </ScrollView>
      ) : null}
      <View style={{ height: Math.min(420, Math.round(height * 0.48)) }}>
        <FlashList data={rows} renderItem={renderItem} keyExtractor={rowKey} getItemType={rowType} nestedScrollEnabled
          ListEmptyComponent={<Text className="py-4">{t('toeic.noQuestions')}</Text>} />
      </View>
    </View>
  </Sheet>;
});
