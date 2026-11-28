import { Link, type Href } from 'expo-router';
import { ArrowRight, Gem } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { AccountSummary } from '@/features/account/account-summary';
import { LearnerProgress } from '@/features/progress/learner-progress';
import { APP_ROUTES } from '@/navigation/routes';

export function HomeScreen() {
  const { t } = useTranslation('mobile');

  return (
    <Screen edges={['top']} contentClassName="gap-3.5">
      <View className="flex-row items-start justify-between gap-4">
        <View className="flex-1">
          <Text className="text-[11px] font-bold tracking-[2px] text-primary">{t('home.eyebrow')}</Text>
          <Text className="mt-1.5 max-w-[300px] text-[38px] font-bold leading-[42px] tracking-tight text-foreground">
            {t('home.title')}
          </Text>
        </View>
        <View className="items-end gap-1">
          <Link href={APP_ROUTES.notifications} asChild>
            <Pressable accessibilityRole="link" className="min-h-12 justify-center">
              <Text className="font-bold text-primary">{t('notifications.title')}</Text>
            </Pressable>
          </Link>
          <View className="flex-row items-center gap-1.5 rounded-full bg-secondary px-3 py-2.5">
            <Icon icon={Gem} tone="primary" size={16} />
            <Text className="font-medium text-secondary-foreground">240</Text>
          </View>
        </View>
      </View>

      <AccountSummary />

      <View className="mt-4 flex-row items-end justify-between">
        <View>
          <Text className="text-xs font-semibold text-muted-foreground">{t('home.level')}</Text>
          <Text className="text-xl font-bold text-foreground">{t('home.levelName')}</Text>
        </View>
        <Text className="font-semibold text-warning">82%</Text>
      </View>
      <View className="h-1.5 overflow-hidden rounded-full bg-muted">
        <View className="h-1.5 w-[82%] rounded-full bg-primary" />
      </View>

      <Link href={APP_ROUTES.lesson} asChild>
        <Pressable className="mt-3 rounded-lg bg-primary p-6 shadow-sm active:opacity-90">
          <Text className="text-[10px] font-bold tracking-[1.4px] text-primary-foreground opacity-70">{t('home.continueEyebrow')}</Text>
          <Text className="mt-2 text-[27px] font-bold text-primary-foreground">{t('home.continueTitle')}</Text>
          <Text className="mt-2 text-primary-foreground opacity-80">{t('home.continueMeta')}</Text>
          <View className="mt-6 flex-row items-center gap-1.5">
            <Text className="font-medium text-primary-foreground">{t('home.continueAction')}</Text>
            <Icon icon={ArrowRight} tone="primaryForeground" size={18} />
          </View>
        </Pressable>
      </Link>

      <Text className="mt-3 text-[15px] font-semibold text-foreground">{t('home.today')}</Text>
      <View className="flex-row flex-wrap gap-3">
        <SummaryCard label={t('home.vocabulary')} value="18" note={t('home.wordsDue')} />
        <SummaryCard label={t('home.studyTime')} value="25m" note={t('home.activities')} />
      </View>

      <LearnerProgress summary />

      {__DEV__ ? (
        <Card variant="subtle" className="gap-2">
          <Text variant="eyebrow">{t('home.devTools')}</Text>
          <View className="flex-row flex-wrap gap-2">
            <Link href={APP_ROUTES.dev.uiKit} asChild>
              <Button variant="outline" size="sm">{t('ui.galleryTitle')}</Button>
            </Link>
            <Link href={APP_ROUTES.dev.mediaLab as Href} asChild>
              <Button variant="outline" size="sm">{t('home.mediaLab')}</Button>
            </Link>
          </View>
        </Card>
      ) : null}

      <View className="flex-row flex-wrap justify-between gap-x-4 pt-4">
        <Link href={APP_ROUTES.progress} asChild>
          <Pressable accessibilityRole="link" className="min-h-12 justify-center"><Text className="font-bold text-primary">{t('home.progress')}</Text></Pressable>
        </Link>
        <Link href={APP_ROUTES.settings} asChild>
          <Pressable accessibilityRole="link" className="min-h-12 justify-center"><Text className="font-bold text-primary">{t('home.settings')}</Text></Pressable>
        </Link>
      </View>
    </Screen>
  );
}

function SummaryCard({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <Card className="min-w-[140px] flex-1 p-[18px]">
      <Text className="text-muted-foreground">{label}</Text>
      <Text className="my-1 text-3xl font-semibold text-primary">{value}</Text>
      <Text className="text-muted-foreground">{note}</Text>
    </Card>
  );
}
