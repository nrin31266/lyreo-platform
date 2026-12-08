import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Skeleton } from '@/components/ui/skeleton';

export function GrammarListSkeleton({ rows = 4 }: { rows?: number }) {
  const { t } = useTranslation('mobile');

  return (
    <View
      className="gap-2.5 pt-2"
      accessibilityLabel={t('grammar.loading')}
      accessibilityRole="progressbar"
    >
      {Array.from({ length: rows }, (_, idx) => (
        <View
          key={idx}
          className="flex-row items-center gap-3 rounded-2xl border border-border/60 bg-surface p-3.5"
        >
          <Skeleton className="h-11 w-11 rounded-xl" />
          <View className="flex-1 gap-2">
            <Skeleton className="h-4 w-3/5 rounded-md" />
            <Skeleton className="h-3 w-4/5 rounded-md" />
          </View>
          <Skeleton className="h-5 w-10 rounded-full" />
        </View>
      ))}
    </View>
  );
}
