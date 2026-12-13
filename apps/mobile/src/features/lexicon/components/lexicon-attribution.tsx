import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Text } from '@/components/ui/text';
import { parseSourceMetadata, sourceLabelKey } from '../source-metadata';
import { PronunciationDisclosure } from './pronunciation-disclosure';

export function LexiconAttribution({ licenseText, sourceMetadataJson, sources = [] }: { licenseText: string | null; sourceMetadataJson: string | null; sources?: string[] }) {
  const { t } = useTranslation('mobile');
  const metadata = useMemo(() => parseSourceMetadata(sourceMetadataJson), [sourceMetadataJson]);
  const labels = [...new Set(sources.map(sourceLabelKey).filter(label => label !== null))];
  const fieldLabel = (path: string[]) => path.map(key => {
    if (key === 'upstream_dump_date') return t('lexicon.sourceDumpDate');
    if (key === 'auxiliary_vi_dump_date') return t('lexicon.sourceViDumpDate');
    return key.replaceAll('_', ' ');
  }).join(' › ');
  return (
    <PronunciationDisclosure title={t('lexicon.attribution')}>
      <View className="gap-3 pt-1">
        {labels.map(label => <Text key={label} variant="caption" className="font-semibold">{t(label)}</Text>)}
        <Text selectable variant="caption">{licenseText || t('lexicon.noLicense')}</Text>
        {metadata.invalid ? <Text variant="caption">{t('lexicon.sourceMetadataUnavailable')}</Text> : null}
        {metadata.fields.length ? <PronunciationDisclosure title={t('lexicon.sourceDetails')}>
          <View className="gap-2">{metadata.fields.map((field, index) => <View key={index} className="gap-0.5">
            <Text variant="caption" className="font-semibold">{fieldLabel(field.path)}</Text>
            <Text selectable variant="caption">{sourceLabelKey(field.value) ? t(sourceLabelKey(field.value)!) : field.value}</Text>
          </View>)}</View>
        </PronunciationDisclosure> : null}
      </View>
    </PronunciationDisclosure>
  );
}
