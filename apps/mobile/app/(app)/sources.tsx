import { useTranslation } from 'react-i18next';
import { Linking, View } from 'react-native';
import { BackButton } from '@/components/navigation/back-button';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { StudyAttribution } from '@/features/vocabulary/components/study-shared';
import { APP_ROUTES } from '@/navigation/routes';

const projects = [
  { title: 'Wiktionary · Kaikki / Wiktextract', url: 'https://kaikki.org/dictionary/', note: 'lexicon' },
  { title: 'Animoon · The Met Open Access · DiceBear', url: 'https://github.com/nrin31266/lyreo-platform/blob/main/packages/learner-avatars/SOURCE.md', note: 'avatars' },
  { title: 'Be Vietnam Pro · Raleway · Lucide', url: 'https://github.com/nrin31266/lyreo-platform/blob/main/docs/SOURCES.md', note: 'fonts' },
] as const;

export default function SourcesScreen() {
  const { t } = useTranslation('mobile');
  return (
    <Screen contentWidth="reading">
      <BackButton label={t('settings.back')} fallbackHref={APP_ROUTES.profile} />
      <ScreenHeader title={t('vocabularyStudy.attribution')} />
      <StudyAttribution value={{
        attribution: 'Word Atlas contributors — CC BY 4.0',
        sourceUrl: 'https://github.com/designfuchen/word-atlas',
        licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
        changes: t('vocabularyStudy.sourceChanges'),
        licenseText: null,
      }} />
      {projects.map(project => (
        <View key={project.note} className="gap-2 border-t border-border pt-3">
          <Text accessibilityRole="header" variant="h3">{project.title}</Text>
          <Text variant="caption">{t(`vocabularyStudy.sourceNotes.${project.note}`)}</Text>
          <Button variant="outline" size="sm" className="min-h-12 self-start"
            onPress={() => void Linking.openURL(project.url).catch(() => undefined)}>
            {t('vocabularyStudy.source')}
          </Button>
        </View>
      ))}
    </Screen>
  );
}
