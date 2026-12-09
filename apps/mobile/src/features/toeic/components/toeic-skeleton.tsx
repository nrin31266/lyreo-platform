import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Skeleton } from '@/components/ui/skeleton';

/** Placeholder layout matching TOEIC Hub / Collection test cards while catalog data loads. */
export function ToeicCatalogSkeleton({
  cards = 3,
  showFilters = true,
}: {
  cards?: number;
  showFilters?: boolean;
}) {
  const { t } = useTranslation('mobile');

  return (
    <View
      className="gap-3 pt-1"
      accessibilityLabel={t('toeic.catalog')}
      accessibilityRole="progressbar"
    >
      {showFilters ? (
        <View className="flex-row items-center gap-2 border-b border-border/50 pb-2">
          <Skeleton className="h-6 w-16 rounded-full" />
          <Skeleton className="h-6 w-20 rounded-full" />
          <Skeleton className="h-6 w-20 rounded-full" />
        </View>
      ) : null}
      {Array.from({ length: cards }, (_, idx) => (
        <View
          key={idx}
          className="gap-3 rounded-lg border border-border/70 bg-surface p-4"
        >
          <View className="flex-row items-center justify-between gap-2">
            <View className="flex-1 flex-row items-center gap-2">
              <Skeleton className="h-5 w-12 rounded-md" />
              <Skeleton className="h-5 w-2/5 rounded-sm" />
            </View>
            <Skeleton className="h-5 w-12 rounded-full" />
          </View>
          <View className="flex-row items-center gap-3">
            <Skeleton className="h-3.5 w-24 rounded-sm" />
            <Skeleton className="h-3.5 w-16 rounded-sm" />
          </View>
          <View className="flex-row gap-2 pt-0.5">
            <Skeleton className="h-9 flex-1 rounded-md" />
            <Skeleton className="h-9 flex-1 rounded-md" />
          </View>
        </View>
      ))}
    </View>
  );
}

/** Placeholder layout matching TOEIC test detail screen (overview card, mode toggle, and part rows). */
export function ToeicDetailSkeleton() {
  const { t } = useTranslation('mobile');

  return (
    <View
      className="gap-4 pt-2"
      accessibilityLabel={t('toeic.catalog')}
      accessibilityRole="progressbar"
    >
      <View className="gap-2.5 rounded-lg border border-border/70 bg-surface p-4">
        <View className="flex-row items-center justify-between gap-2">
          <Skeleton className="h-6 w-1/2 rounded-sm" />
          <Skeleton className="h-5 w-14 rounded-full" />
        </View>
        <Skeleton className="h-4 w-2/3 rounded-sm" />
      </View>

      <Skeleton className="h-10 w-full rounded-lg" />

      <View className="overflow-hidden rounded-lg border border-border/70 bg-surface">
        {Array.from({ length: 4 }, (_, idx) => (
          <View
            key={idx}
            className={`flex-row items-center justify-between gap-3 px-3.5 py-3 ${idx < 3 ? 'border-b border-border/40' : ''}`}
          >
            <View className="flex-row items-center gap-2.5">
              <Skeleton className="h-5 w-5 rounded-sm" />
              <Skeleton className="h-4 w-36 rounded-sm" />
            </View>
            <Skeleton className="h-4 w-12 rounded-sm" />
          </View>
        ))}
      </View>
    </View>
  );
}
