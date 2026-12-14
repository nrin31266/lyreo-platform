import { ArrowUpRight } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Linking } from 'react-native';
import { BackButton } from '@/components/navigation/back-button';
import { Icon } from '@/components/ui/icon';
import { ListItem } from '@/components/ui/list-item';
import { ListSection } from '@/components/ui/list-section';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { APP_ROUTES } from '@/navigation/routes';

const sources = [
  { title: 'Word Atlas · CC BY 4.0', subtitleKey: 'vocabularyStudy.sourceChanges', url: 'https://github.com/designfuchen/word-atlas' },
  { title: 'Wiktionary · Kaikki / Wiktextract', subtitleKey: 'vocabularyStudy.sourceNotes.lexicon', url: 'https://kaikki.org/dictionary/' },
  { title: 'Animoon · The Met · DiceBear', subtitleKey: 'vocabularyStudy.sourceNotes.avatars', url: 'https://github.com/nrin31266/lyreo-platform/blob/main/packages/learner-avatars/SOURCE.md' },
  { title: 'Be Vietnam Pro · Raleway · Lucide', subtitleKey: 'vocabularyStudy.sourceNotes.fonts', url: 'https://github.com/nrin31266/lyreo-platform/blob/main/docs/SOURCES.md' },
] as const;

export default function SourcesScreen() {
  const { t } = useTranslation('mobile');
  return (
    <Screen contentWidth="reading">
      <BackButton label={t('settings.back')} fallbackHref={APP_ROUTES.profile} />
      <ScreenHeader title={t('vocabularyStudy.attribution')} />
      <ListSection>
        {sources.map((item, index) => (
          <ListItem
            key={item.title}
            title={item.title}
            subtitle={t(item.subtitleKey)}
            className={index > 0 ? 'border-t border-border/60' : undefined}
            right={<Icon icon={ArrowUpRight} size="inline" tone="muted" />}
            onPress={() => void Linking.openURL(item.url).catch(() => undefined)}
          />
        ))}
      </ListSection>
    </Screen>
  );
}
