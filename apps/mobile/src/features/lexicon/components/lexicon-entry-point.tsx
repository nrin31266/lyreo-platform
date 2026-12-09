import { useRouter } from 'expo-router';
import { ArrowUpRight, BookOpen, Search } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { buildLexiconSearchRoute } from '@/navigation/routes';

export function LexiconEntryPoint({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation('mobile');
  const router = useRouter();
  if (compact) {
    return (
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel={t('lexicon.open')}
        onPress={() => router.push(buildLexiconSearchRoute())}
        className="h-11 flex-row items-center gap-2.5 rounded-full border border-border/70 bg-surface px-3.5"
      >
        <Icon icon={Search} tone="muted" size="inline" />
        <Text className="min-w-0 flex-1 text-muted-foreground" numberOfLines={1}>
          {t('lexicon.title')}
        </Text>
      </AnimatedPressable>
    );
  }
  return (
    <Card padding="lg" className="gap-4 border-primary/20 bg-primary-subtle" onPress={() => router.push(buildLexiconSearchRoute())} accessibilityLabel={t('lexicon.open')}>
      <View className="flex-row items-center justify-between">
        <View className="h-12 w-12 items-center justify-center rounded-lg bg-surface">
          <Icon icon={BookOpen} tone="primary" size="navigation" />
        </View>
        <Icon icon={ArrowUpRight} tone="primary" />
      </View>
      <View className="gap-1">
        <Text variant="h2">{t('lexicon.title')}</Text>
        <Text className="text-muted-foreground">{t('lexicon.entryPointDescription')}</Text>
      </View>
    </Card>
  );
}
