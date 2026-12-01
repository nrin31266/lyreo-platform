import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Accordion } from '@/components/ui/accordion';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import type { LexiconEntry } from '../types';

export function LexiconFormsSection({ entry }: { entry: LexiconEntry }) {
  const { t } = useTranslation('mobile');
  const [limit, setLimit] = useState(20);
  if (!entry.forms.length) return null;
  return <Accordion title={t('lexicon.forms', { count: entry.forms.length })}>
    <View className="gap-3 pt-1">
      {entry.forms.slice(0, limit).map(form => <View key={form.id} className="gap-0.5">
        <Text selectable className="font-semibold">{form.form}</Text>
        {form.tags.length ? <Text variant="caption">{form.tags.join(' · ')}</Text> : null}
      </View>)}
      {limit < entry.forms.length ? <Button variant="outline" className="min-h-12" onPress={() => setLimit(value => value + 20)}>{t('lexicon.moreForms', { count: entry.forms.length - limit })}</Button> : null}
    </View>
  </Accordion>;
}
