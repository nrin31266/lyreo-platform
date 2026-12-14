import { useRouter } from 'expo-router';
import { ScrollView } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useQueryOnline } from '@/api/use-query-online';
import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
import { APP_ROUTES } from '@/navigation/routes';
import { spacing } from '@/theme';
import { MissionList } from './mission-list';

export function QuickMissionsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation(['mobile', 'common']);
  const online = useQueryOnline();
  const router = useRouter();

  return (
    <Sheet
      open={open}
      onClose={onClose}
      scrollable={false}
      heightPercent={86}
      contentClassName="min-h-0 flex-1"
      title={t('rewards.missions')}
      closeLabel={t('common:actions.close')}
      footer={(
        <Button
          variant="outline"
          size="default"
          onPress={() => {
            onClose();
            router.push({ pathname: APP_ROUTES.progress, params: { view: 'rewards' } });
          }}
        >
          {t('home.seeRewards')}
        </Button>
      )}
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        className="min-h-0 flex-1"
        contentContainerStyle={{ paddingBottom: spacing.md }}
        keyboardShouldPersistTaps="handled"
      >
        <MissionList online={online} onNavigate={onClose} />
      </ScrollView>
    </Sheet>
  );
}
