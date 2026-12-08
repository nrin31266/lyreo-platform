import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Skeleton } from '@/components/ui/skeleton';

export function GrammarListSkeleton({ rows = 4 }: { rows?: number }) {
  const { t } = useTranslation('mobile');

  return (
    <View
      className="pt-2"
      accessibilityLabel={t('grammar.loading')}
      accessibilityRole="progressbar"
    >
      <View className="overflow-hidden rounded-[20px] border border-border/50 bg-surface">
        {Array.from({ length: rows }, (_, idx) => (
          <View
            key={idx}
            className={`flex-row items-center gap-3 px-3.5 py-3 ${idx < rows - 1 ? 'border-b border-border/40' : ''}`}
          >
            <Skeleton className="h-10 w-10 rounded-xl" />
            <View className="flex-1 gap-1.5">
              <Skeleton className="h-4 w-3/5 rounded-md" />
              <Skeleton className="h-3 w-4/5 rounded-md" />
            </View>
            <Skeleton className="h-5 w-10 rounded-full" />
          </View>
        ))}
      </View>
    </View>
  );
}
