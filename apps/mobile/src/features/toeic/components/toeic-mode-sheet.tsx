import { useRouter } from 'expo-router';
import { Square, SquareCheck } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Icon } from '@/components/ui/icon';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { buildToeicDetailRoute, buildToeicSessionRoute } from '@/navigation/toeic-route';
import { TOEIC_PARTS, toeicPartKey } from '../toeic-presentation';
import { useToeicCatalogDetail } from '../toeic-queries';
import type { ToeicCatalogItem } from '../toeic-types';

const DEFAULT_PART_MINUTES: Record<number, number> = {
  1: 5,
  2: 10,
  3: 15,
  4: 15,
  5: 15,
  6: 10,
  7: 50,
};

function computeSuggestedMinutes(
  parts: readonly number[],
  breakdown: ToeicCatalogItem['parts'] | undefined,
): number {
  if (!parts.length) return 15;
  if (breakdown?.length) {
    let seconds = 0;
    for (const part of parts) {
      const info = breakdown.find((entry) => entry.part === part);
      const qCount = info?.questionCount ?? 0;
      seconds += part <= 4 ? qCount * 27 : qCount * 45;
    }
    if (seconds > 0) {
      return Math.max(5, Math.min(120, Math.round(seconds / 300) * 5));
    }
  }
  const sum = parts.reduce((acc, part) => acc + (DEFAULT_PART_MINUTES[part] ?? 15), 0);
  return Math.max(5, Math.min(120, sum));
}

export function ToeicModeSheet({
  item,
  onClose,
}: {
  item: ToeicCatalogItem | null;
  onClose: () => void;
}) {
  const { t } = useTranslation(['mobile', 'common']);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const detail = useToeicCatalogDetail(item?.id ?? '', { enabled: Boolean(item?.id) });
  const resolved = detail.data ?? item;

  const availableParts = useMemo(
    () => (resolved?.parts.length ? resolved.parts.map((p) => p.part) : [...TOEIC_PARTS]),
    [resolved?.parts],
  );
  const [selectedParts, setSelectedParts] = useState<number[]>(() => availableParts);
  const [minutes, setMinutes] = useState<number | undefined>(undefined);
  const initializedForItemRef = useRef<string | null>(null);

  useEffect(() => {
    if (!item?.id) return;
    if (initializedForItemRef.current !== item.id) {
      initializedForItemRef.current = item.id;
      const initial = resolved?.parts.length ? resolved.parts.map((p) => p.part) : [...TOEIC_PARTS];
      setSelectedParts(initial);
      setMinutes(undefined);
      return;
    }
    if (resolved?.parts.length) {
      const validSet = new Set(resolved.parts.map((p) => p.part));
      setSelectedParts((prev) => {
        const filtered = prev.filter((p) => validSet.has(p));
        return filtered.length ? filtered : [...validSet];
      });
    }
  }, [item?.id, resolved?.parts]);

  const suggested = useMemo(
    () => computeSuggestedMinutes(selectedParts, resolved?.parts),
    [resolved?.parts, selectedParts],
  );

  const timerChoices = useMemo(() => {
    const base = [15, 30, 45, 60];
    if (!base.includes(suggested)) {
      base.unshift(suggested);
    }
    return [undefined, ...base];
  }, [suggested]);

  const handleStart = () => {
    if (!item || !selectedParts.length) return;
    const sorted = [...selectedParts].sort((a, b) => a - b);
    onClose();
    router.push(
      buildToeicSessionRoute({
        kind: 'CREATE_DRILL',
        testId: item.id,
        title: item.title,
        parts: sorted,
        timedMinutes: minutes,
        practiceStyle: minutes ? 'DRILL' : 'STUDY',
      }),
    );
  };

  return (
    <Sheet
      open={Boolean(item)}
      onClose={onClose}
      title={item?.title ?? t('toeic.modeSheetTitle')}
      closeLabel={t('common:actions.close')}
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerClassName="gap-4"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 20) }}
        keyboardShouldPersistTaps="handled"
      >
        <View className="gap-2">
          <Text variant="subtitle">{t('toeic.chooseParts')}</Text>
          <View className="flex-row flex-wrap gap-1.5">
            {([
              [t('toeic.listening'), (part: number) => part <= 4],
              [t('toeic.reading'), (part: number) => part >= 5],
              ['Part 5', (part: number) => part === 5],
              [t('toeic.all'), () => true],
            ] as const).map(([label, matches]) => {
              const matched = availableParts.filter(matches);
              if (!matched.length) return null;
              return (
                <Chip
                  key={label}
                  label={label}
                  onPress={() => setSelectedParts(matched)}
                />
              );
            })}
          </View>

          <View className="overflow-hidden rounded-xl border border-border/70 bg-surface">
            {availableParts.map((part, idx) => {
              const info = resolved?.parts.find((p) => p.part === part);
              const checked = selectedParts.includes(part);
              const isLast = idx === availableParts.length - 1;
              return (
                <Pressable
                  key={part}
                  accessibilityRole="checkbox"
                  accessibilityLabel={t(toeicPartKey(part))}
                  accessibilityState={{ checked }}
                  onPress={() =>
                    setSelectedParts((prev) =>
                      checked ? prev.filter((p) => p !== part) : [...prev, part],
                    )
                  }
                  className={cn(
                    'min-h-12 flex-row items-center gap-3 px-3.5 py-2.5 active:opacity-80',
                    !isLast && 'border-b border-border/40',
                  )}
                >
                  <Icon icon={checked ? SquareCheck : Square} tone={checked ? 'primary' : 'muted'} />
                  <View className="min-w-0 flex-1">
                    <Text variant="body" className="font-medium text-foreground">
                      {t(toeicPartKey(part))}
                    </Text>
                  </View>
                  {info ? (
                    <Text variant="caption" numeric className="text-muted-foreground">
                      {t('toeic.questionCount', { count: info.questionCount })}
                    </Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </View>

        <View className="gap-2">
          <Text variant="subtitle">{t('toeic.drillTimer')}</Text>
          <View className="flex-row flex-wrap gap-1.5">
            {timerChoices.map((duration) => (
              <Chip
                key={duration ?? 'off'}
                selected={minutes === duration}
                label={
                  duration === undefined
                    ? t('toeic.untimed')
                    : duration === suggested
                      ? t('toeic.suggestedTimer', { minutes: duration })
                      : t('toeic.minutes', { count: duration })
                }
                onPress={() => setMinutes(duration)}
              />
            ))}
          </View>
          <Text variant="caption" className="text-muted-foreground">
            {t('toeic.timerDefaultSuggestedHint', { minutes: suggested })}
          </Text>
        </View>

        <View className="gap-2 pt-1">
          <Button disabled={!selectedParts.length} onPress={handleStart}>
            {t('toeic.start')}
          </Button>
          {item ? (
            <Button
              variant="ghost"
              size="sm"
              onPress={() => {
                onClose();
                router.push(buildToeicDetailRoute({ testId: item.id }));
              }}
            >
              {t('toeic.viewDetails')}
            </Button>
          ) : null}
        </View>
      </ScrollView>
    </Sheet>
  );
}
