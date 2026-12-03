import { useRouter } from 'expo-router';
import { ArrowUpRight, BookOpen } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { buildLexiconSearchRoute } from '@/navigation/routes';

export function LexiconEntryPoint({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation('mobile');
  const router = useRouter();
  if (compact) return <Card padding="sm" className="min-h-12 flex-row items-center gap-3 border-primary/20 bg-primary-subtle" onPress={() => router.push(buildLexiconSearchRoute())} accessibilityLabel={t('lexicon.open')}>
    <Icon icon={BookOpen} tone="primary" size={22} /><Text className="min-w-0 flex-1 font-semibold">{t('lexicon.title')}</Text><Icon icon={ArrowUpRight} tone="primary" size={20} />
  </Card>;
  return (
    <Card padding="lg" className="gap-4 border-primary/20 bg-primary-subtle" onPress={() => router.push(buildLexiconSearchRoute())} accessibilityLabel={t('lexicon.open')}>
      <View className="flex-row items-center justify-between">
        <View className="h-12 w-12 items-center justify-center rounded-lg bg-surface">
          <Icon icon={BookOpen} tone="primary" size={24} />
        </View>
        <Icon icon={ArrowUpRight} tone="primary" size={22} />
      </View>
      <View className="gap-1">
        <Text variant="h2">{t('lexicon.title')}</Text>
        <Text className="text-muted-foreground">{t('lexicon.entryPointDescription')}</Text>
      </View>
    </Card>
  );
}
