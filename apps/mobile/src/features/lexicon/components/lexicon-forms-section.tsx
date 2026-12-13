import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { PronunciationDisclosure } from './pronunciation-disclosure';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import type { LexiconEntry } from '../types';

export function LexiconFormsSection({ entry }: { entry: LexiconEntry }) {
  const { t } = useTranslation('mobile');
  const [limit, setLimit] = useState(20);
  if (!entry.forms.length) return null;
  return <PronunciationDisclosure title={t('lexicon.forms', { count: entry.forms.length })}>
    <View className="gap-3 pt-1">
      <View className="gap-2">
        {entry.forms.slice(0, limit).map(form => (
          <View key={form.id} className="flex-row flex-wrap items-baseline gap-x-3">
            <Text selectable className="shrink text-sm font-semibold">{form.form}</Text>
            {form.tags.length ? <Text variant="caption" className="shrink">{form.tags.join(' · ')}</Text> : null}
          </View>
        ))}
      </View>
      {limit < entry.forms.length ? <Button variant="ghost" size="sm" className="min-h-11 self-start px-1" onPress={() => setLimit(value => value + 20)}>{t('lexicon.moreForms', { count: entry.forms.length - limit })}</Button> : null}
    </View>
  </PronunciationDisclosure>;
}
