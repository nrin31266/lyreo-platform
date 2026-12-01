import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Accordion } from '@/components/ui/accordion';
import { Text } from '@/components/ui/text';

export function LexiconAttribution({ licenseText, sourceMetadataJson }: { licenseText: string | null; sourceMetadataJson: string | null }) {
  const { t } = useTranslation('mobile');
  return (
    <Accordion title={t('lexicon.attribution')}>
      <View className="gap-3 pt-1">
        <Text selectable variant="caption">{licenseText || t('lexicon.noLicense')}</Text>
        {sourceMetadataJson ? <Text selectable variant="caption">{sourceMetadataJson}</Text> : null}
      </View>
    </Accordion>
  );
}
