import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ErrorState } from '@/components/states/error-state';
import { StudySessionHeader } from '@/components/study/study-session-header';
import { Screen } from '@/components/ui/screen';
import { GrammarSessionScreen } from '@/features/grammar/grammar-session-screen';
import { leaveGrammar, parseGrammarQuizLaunch } from '@/navigation/grammar-route';

export default function GrammarSessionRouteScreen() {
  const { t } = useTranslation('mobile');
  const router = useRouter();
  const params = useLocalSearchParams();
  const launch = parseGrammarQuizLaunch(params);

  if (!launch) {
    return (
      <Screen edges={['top', 'bottom']} contentWidth="reading">
        <StudySessionHeader backLabel={t('settings.back')} onBack={() => leaveGrammar(router)} />
        <ErrorState message={t('grammar.errors.invalidRoute')} />
      </Screen>
    );
  }

  return <GrammarSessionScreen key={JSON.stringify(launch)} launch={launch} />;
}
