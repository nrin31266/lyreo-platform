import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ErrorState } from '@/components/states/error-state';
import { StudySessionHeader } from '@/components/study/study-session-header';
import { Screen } from '@/components/ui/screen';
import { GrammarCatalogDetailScreen } from '@/features/grammar/grammar-catalog-detail-screen';
import { leaveGrammar, parseGrammarCatalogParams } from '@/navigation/grammar-route';

export default function GrammarCatalogRouteScreen() {
  const { t } = useTranslation('mobile');
  const router = useRouter();
  const params = useLocalSearchParams();
  const route = parseGrammarCatalogParams(params);

  if (!route) {
    return (
      <Screen edges={['top', 'bottom']} contentWidth="reading">
        <StudySessionHeader backLabel={t('settings.back')} onBack={() => leaveGrammar(router)} />
        <ErrorState message={t('grammar.errors.invalidRoute')} />
      </Screen>
    );
  }

  return <GrammarCatalogDetailScreen route={route} />;
}
