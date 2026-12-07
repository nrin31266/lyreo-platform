import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Mascot } from '@/components/ui/mascot';
import { Text } from '@/components/ui/text';
import type { GuessStartInput } from '../practice-types';
import { getVocabularyPack, getVocabularyUnit } from '../study-api';
import { packTitle } from '../study-presentation';
import { useStudyAccess } from '../use-study-access';
import { StudyAccessBlocked, StudyAttribution, StudyFailure, StudyLoading } from './study-shared';

export function GuessSetup({ input, disabled, onStart }: { input: GuessStartInput; disabled: boolean; onStart: (limit: number) => void }) {
  const { t, i18n } = useTranslation('mobile'), client = useApiClient();
  const unit = useQuery({ queryKey: queryKeys.vocabulary.unit(input.scope.id), enabled: input.scope.type === 'UNIT',
    queryFn: ({ signal }) => getVocabularyUnit(client, input.scope.id, signal), retry: false, refetchOnMount: 'always' });
  const pack = useQuery({ queryKey: queryKeys.vocabulary.pack(input.scope.id), enabled: input.scope.type === 'PACK',
    queryFn: ({ signal }) => getVocabularyPack(client, input.scope.id, signal), retry: false, refetchOnMount: 'always' });
  const value = input.scope.type === 'UNIT' ? unit.data : pack.data, query = input.scope.type === 'UNIT' ? unit : pack;
  const access = useStudyAccess(input.scope.type === 'UNIT' ? unit.data : pack.data?.pack);
  const available = value?.modeAvailability.GUESS_WORD ?? 0;
  const maximum = Math.min(100, available, input.entryIds?.length ?? 100);
  const missing = input.scope.type === 'UNIT' && input.entryIds?.some(id => !unit.data?.entries.some(entry => entry.id === id));
  const [text, setText] = useState(String(Math.min(input.limit, maximum || input.limit)));
  const [confirmed, setConfirmed] = useState<number | null>(null);
  useEffect(() => { if (value) { const count = Math.min(input.limit, maximum); setText(String(count)); setConfirmed(count); } }, [Boolean(value), maximum, input.limit]);
  const draft = /^\d{1,3}$/.test(text) ? Number(text) : 0;
  const valid = draft >= 1 && draft <= maximum && (!input.entryIds || draft >= input.entryIds.length);
  const confirm = () => { if (valid) setConfirmed(draft); };
  if (query.isError) return <StudyFailure error={query.error} onRetry={() => void query.refetch()} />;
  if (access.blocked || (input.scope.type === 'PACK' && pack.data?.pack.locked)) return <StudyAccessBlocked access={access} />;
  if (!value) return <StudyLoading />;
  const title = input.scope.type === 'UNIT' ? unit.data!.title : packTitle(pack.data!.pack, i18n.language);
  return <View className="gap-3">
    <View className="flex-row items-center gap-3"><Text variant="h2" accessibilityRole="header" className="flex-1">{t('guessWord.title')}</Text><Mascot mood="thinking" size="sm" /></View>
    <View className="gap-1"><Text variant="h2">{title}</Text><Text variant="caption">{t('guessWord.available', { count: available })}</Text></View>
    <Text variant="caption">{t('guessWord.howTo')}</Text>
    {input.entryIds ? <Text variant="caption">{t('guessWord.targetSlice', { count: input.entryIds.length })}</Text> : null}
    {missing || (input.entryIds && maximum < input.entryIds.length) ? <Text accessibilityRole="alert">{t('guessWord.errors.incomplete')}</Text> : available === 0 ? <Text>{t('vocabularyStudy.noEligibleQuestions')}</Text> : <>
      <Input label={t('guessWord.limit')} keyboardType="number-pad" returnKeyType="done" maxLength={3} value={text}
        onChangeText={setText} onBlur={confirm} onSubmitEditing={confirm} error={!valid ? t('guessWord.limitError', { max: maximum }) : undefined}
        helperText={t('guessWord.limitHelp', { max: maximum })} />
      <View className="flex-row flex-wrap gap-2">{[...new Set([5, 10, 20, maximum].filter(n => n > 0 && n <= maximum && (!input.entryIds || n >= input.entryIds.length)))].map(n =>
        <Button key={n} variant={draft === n ? 'secondary' : 'outline'} className="min-h-12" onPress={() => { setText(String(n)); setConfirmed(n); }}>{String(n)}</Button>)}</View>
      <Button className="min-h-12" labelClassName="shrink" disabled={disabled || !valid} onPress={() => { setConfirmed(draft); onStart(valid ? draft : confirmed!); }}>{t('guessWord.start')}</Button>
    </>}
    <StudyAttribution value={value.attribution} />
  </View>;
}
