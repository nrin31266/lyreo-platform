import { Image } from 'expo-image';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  FolderOpen,
  Headphones,
  Play,
  Tv,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ErrorState } from '@/components/states/error-state';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { SearchInput } from '@/components/ui/search-input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import type { LessonCatalogFilters } from '../api';
import type { LessonCategoryFilter, LessonChannelFilter } from '../types';

const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;

type FormatValue = 'ALL' | 'AUDIO_TEXT' | 'YOUTUBE';
type PickerView = 'main' | 'category' | 'channel';

type PickerRow =
  | { kind: 'all'; key: string }
  | { kind: 'category'; key: string; item: LessonCategoryFilter; label: string }
  | { kind: 'channel'; key: string; item: LessonChannelFilter; label: string };

export function localizedCategoryName(category: LessonCategoryFilter, language: string): string {
  const shortLang = language.split('-')[0];
  return category.translations[language] ?? (shortLang ? category.translations[shortLang] : undefined) ?? category.name;
}

function ChannelAvatar({ uri }: { uri: string | null }) {
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const failed = uri != null && failedUri === uri;

  if (uri && !failed) {
    return (
      <Image
        source={{ uri }}
        contentFit="cover"
        cachePolicy="memory-disk"
        recyclingKey={uri}
        onError={() => setFailedUri(uri)}
        style={{ width: 28, height: 28, borderRadius: 14 }}
      />
    );
  }

  return (
    <View className="h-7 w-7 items-center justify-center rounded-full bg-destructive/10">
      <Icon icon={Tv} size={14} tone="destructive" accessible={false} />
    </View>
  );
}

export function LessonFilterSheet({
  open,
  draft,
  categories,
  categoriesError,
  onRetryCategories,
  channels,
  channelsError,
  onRetryChannels,
  onChangeDraft,
  onReset,
  onApply,
  onClose,
}: {
  open: boolean;
  draft: LessonCatalogFilters;
  categories: readonly LessonCategoryFilter[];
  categoriesError: boolean;
  onRetryCategories: () => void;
  channels: readonly LessonChannelFilter[];
  channelsError: boolean;
  onRetryChannels: () => void;
  onChangeDraft: (updater: (prev: LessonCatalogFilters) => LessonCatalogFilters) => void;
  onReset: () => void;
  onApply: () => void;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation(['mobile', 'common']);
  const { fontScale } = useWindowDimensions();
  const [pickerView, setPickerView] = useState<PickerView>('main');
  const [pickerQuery, setPickerQuery] = useState('');

  useEffect(() => {
    if (open) {
      setPickerView('main');
      setPickerQuery('');
    }
  }, [open]);

  const formatValue: FormatValue =
    draft.sourceType === 'YOUTUBE'
      ? 'YOUTUBE'
      : draft.sourceType === 'AUDIO_TEXT'
        ? 'AUDIO_TEXT'
        : 'ALL';

  const handleFormatChange = useCallback(
    (next: FormatValue) => {
      onChangeDraft((prev) => ({
        ...prev,
        sourceType: next === 'ALL' ? undefined : next,
        ...(next === 'AUDIO_TEXT' ? { channelId: undefined } : {}),
      }));
    },
    [onChangeDraft],
  );

  const selectedCategoryLabel = useMemo(() => {
    if (!draft.categoryId) return t('lessons.filters.all');
    const found = categories.find((item) => item.id === draft.categoryId);
    return found ? localizedCategoryName(found, i18n.language) : draft.categoryId;
  }, [categories, draft.categoryId, i18n.language, t]);

  const selectedChannel = useMemo(
    () => (draft.channelId ? channels.find((item) => item.channelId === draft.channelId) ?? null : null),
    [channels, draft.channelId],
  );
  const selectedChannelLabel = selectedChannel?.title ?? draft.channelId ?? t('lessons.filters.all');

  const draftCount = [draft.sourceType, draft.cefr, draft.categoryId, draft.channelId].filter(Boolean).length;
  const showCategoryRow = categories.length > 0 || categoriesError || Boolean(draft.categoryId);
  const showChannelRow = draft.sourceType !== 'AUDIO_TEXT' && (channels.length > 0 || channelsError || Boolean(draft.channelId));

  const pickerRows = useMemo<PickerRow[]>(() => {
    const q = pickerQuery.trim().toLowerCase();
    const rows: PickerRow[] = [];
    if (!q) rows.push({ kind: 'all', key: '__all__' });

    if (pickerView === 'category') {
      for (const item of categories) {
        const label = localizedCategoryName(item, i18n.language);
        if (!q || label.toLowerCase().includes(q) || item.name.toLowerCase().includes(q)) {
          rows.push({ kind: 'category', key: item.id, item, label });
        }
      }
    } else if (pickerView === 'channel') {
      for (const item of channels) {
        if (!q || item.title.toLowerCase().includes(q) || item.channelId.toLowerCase().includes(q)) {
          rows.push({ kind: 'channel', key: item.channelId, item, label: item.title });
        }
      }
    }
    return rows;
  }, [categories, channels, i18n.language, pickerQuery, pickerView]);

  const cefrCells = (
    <View className="flex-row items-center rounded-md bg-muted p-1">
      {(['', ...CEFR_LEVELS] as const).map((level) => {
        const selected = (draft.cefr ?? '') === level;
        const label = level || t('lessons.filters.all');
        return (
          <Pressable
            key={level || 'all'}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onChangeDraft((prev) => ({
              ...prev,
              cefr: level ? (prev.cefr === level ? undefined : level) : undefined,
            }))}
            className={cn(
              'min-h-9 items-center justify-center rounded-sm px-2 py-1 active:opacity-80',
              fontScale >= 1.35 ? 'min-w-[44px]' : 'flex-1',
              selected ? 'bg-surface' : undefined,
            )}
          >
            <Text
              numberOfLines={1}
              className={cn(
                'text-xs',
                selected ? 'font-bold text-primary' : 'font-medium text-muted-foreground',
              )}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );

  const footer = pickerView === 'main' ? (
    <View className="flex-row gap-2">
      <Button
        variant="outline"
        className="flex-1"
        disabled={draftCount === 0}
        onPress={onReset}
      >
        <Text numberOfLines={1} className="px-0.5 text-sm font-semibold text-foreground">
          {t('lessons.filters.filterReset')}
        </Text>
      </Button>
      <Button className="flex-1" onPress={onApply}>
        <Text numberOfLines={1} className="px-0.5 text-sm font-semibold text-primary-foreground">
          {draftCount > 0
            ? t('lessons.filters.applyCount', { count: draftCount })
            : t('lessons.filters.filterApply')}
        </Text>
      </Button>
    </View>
  ) : undefined;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      scrollable={false}
      closeLabel={t('common:actions.close')}
      title={
        pickerView === 'category'
          ? t('lessons.filters.selectCategory')
          : pickerView === 'channel'
            ? t('lessons.filters.selectChannel')
            : t('lessons.filters.filterSheetTitle')
      }
      footer={footer}
    >
      {pickerView === 'main' ? (
        <View className="gap-4 pb-1">
          <View className="gap-1.5">
            <Text variant="caption" className="font-semibold text-muted-foreground">
              {t('lessons.filters.formatLabel')}
            </Text>
            <SegmentedControl<FormatValue>
              accessibilityLabel={t('lessons.filters.formatLabel')}
              value={formatValue}
              onValueChange={handleFormatChange}
              options={[
                { value: 'ALL', label: t('lessons.filters.all') },
                {
                  value: 'AUDIO_TEXT',
                  label: t('lessons.filters.formatAudioStory'),
                  icon: (
                    <Icon
                      icon={Headphones}
                      size="inline"
                      tone={formatValue === 'AUDIO_TEXT' ? 'primary' : 'muted'}
                      accessible={false}
                    />
                  ),
                },
                {
                  value: 'YOUTUBE',
                  label: t('lessons.filters.formatYoutube'),
                  icon: (
                    <Icon
                      icon={Play}
                      size="inline"
                      tone={formatValue === 'YOUTUBE' ? 'primary' : 'muted'}
                      accessible={false}
                    />
                  ),
                },
              ]}
            />
          </View>

          <View className="gap-1.5">
            <Text variant="caption" className="font-semibold text-muted-foreground">
              {t('lessons.filters.level')}
            </Text>
            {fontScale >= 1.35 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {cefrCells}
              </ScrollView>
            ) : (
              cefrCells
            )}
          </View>

          {showCategoryRow || showChannelRow ? (
            <View className="overflow-hidden rounded-xl border border-border/80 bg-surface">
              {showCategoryRow ? (
                categoriesError && categories.length === 0 ? (
                  <View className="p-2">
                    <ErrorState message={t('lessons.categoriesFailed')} onRetry={onRetryCategories} />
                  </View>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('lessons.filters.category')}
                    onPress={() => {
                      setPickerQuery('');
                      setPickerView('category');
                    }}
                    className={cn(
                      'min-h-[52px] flex-row items-center gap-3 px-3.5 py-2.5 active:bg-muted/60',
                      showChannelRow && 'border-b border-border/50',
                    )}
                  >
                    <View className="h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-subtle">
                      <Icon icon={FolderOpen} size="inline" tone="primary" accessible={false} />
                    </View>
                    <Text className="min-w-0 flex-1 font-medium text-foreground">
                      {t('lessons.filters.category')}
                    </Text>
                    <Text
                      variant="caption"
                      numberOfLines={1}
                      className={cn(
                        'max-w-[44%]',
                        draft.categoryId ? 'font-semibold text-primary' : 'text-muted-foreground',
                      )}
                    >
                      {selectedCategoryLabel}
                    </Text>
                    <Icon icon={ChevronRight} size="inline" tone="muted" accessible={false} />
                  </Pressable>
                )
              ) : null}

              {showChannelRow ? (
                channelsError && channels.length === 0 ? (
                  <View className="p-2">
                    <ErrorState message={t('lessons.filters.channelsFailed')} onRetry={onRetryChannels} />
                  </View>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('lessons.filters.channel')}
                    onPress={() => {
                      setPickerQuery('');
                      setPickerView('channel');
                    }}
                    className="min-h-[52px] flex-row items-center gap-3 px-3.5 py-2.5 active:bg-muted/60"
                  >
                    <View className="h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-destructive/10">
                      <Icon icon={Tv} size="inline" tone="destructive" accessible={false} />
                    </View>
                    <Text className="min-w-0 flex-1 font-medium text-foreground">
                      {t('lessons.filters.channel')}
                    </Text>
                    <Text
                      variant="caption"
                      numberOfLines={1}
                      className={cn(
                        'max-w-[44%]',
                        draft.channelId ? 'font-semibold text-primary' : 'text-muted-foreground',
                      )}
                    >
                      {selectedChannelLabel}
                    </Text>
                    <Icon icon={ChevronRight} size="inline" tone="muted" accessible={false} />
                  </Pressable>
                )
              ) : null}
            </View>
          ) : null}
        </View>
      ) : (
        <View className="gap-2.5 pb-1">
          <View className="flex-row items-center gap-2">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('lessons.filters.backToFilters')}
              onPress={() => {
                setPickerQuery('');
                setPickerView('main');
              }}
              className="min-h-10 flex-row items-center gap-1 rounded-full bg-muted px-3 py-1.5 active:opacity-80"
            >
              <Icon icon={ArrowLeft} size="inline" tone="foreground" accessible={false} />
              <Text variant="caption" className="font-semibold text-foreground">
                {t('lessons.filters.backToFilters')}
              </Text>
            </Pressable>
          </View>

          <SearchInput
            value={pickerQuery}
            onChangeText={setPickerQuery}
            maxLength={120}
            placeholder={t(
              pickerView === 'category'
                ? 'lessons.filters.searchCategoryPlaceholder'
                : 'lessons.filters.searchChannelPlaceholder',
            )}
            clearLabel={t('lessons.clearSearch')}
          />

          <FlatList
            data={pickerRows}
            keyExtractor={(row) => row.key}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            style={{ maxHeight: 320 }}
            className="overflow-hidden rounded-xl border border-border/80 bg-surface"
            ListEmptyComponent={
              <View className="items-center py-8">
                <Text variant="caption" className="text-muted-foreground">
                  {t('lessons.filters.noFilterMatches')}
                </Text>
              </View>
            }
            renderItem={({ item: row, index }) => {
              const isAll = row.kind === 'all';
              const isSelected =
                pickerView === 'category'
                  ? isAll
                    ? !draft.categoryId
                    : row.kind === 'category' && draft.categoryId === row.item.id
                  : isAll
                    ? !draft.channelId
                    : row.kind === 'channel' && draft.channelId === row.item.channelId;

              const handleSelect = () => {
                if (pickerView === 'category') {
                  onChangeDraft((prev) => ({
                    ...prev,
                    categoryId: row.kind === 'category' ? row.item.id : undefined,
                  }));
                } else {
                  onChangeDraft((prev) => ({
                    ...prev,
                    channelId: row.kind === 'channel' ? row.item.channelId : undefined,
                  }));
                }
                setPickerQuery('');
                setPickerView('main');
              };

              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  onPress={handleSelect}
                  className={cn(
                    'min-h-12 flex-row items-center gap-3 px-3.5 py-2.5 active:bg-muted/60',
                    index > 0 && 'border-t border-border/45',
                    isSelected && 'bg-primary-subtle/50',
                  )}
                >
                  {row.kind === 'channel' ? <ChannelAvatar uri={row.item.avatarUrl} /> : null}
                  <Text
                    numberOfLines={1}
                    className={cn(
                      'min-w-0 flex-1 text-sm',
                      isSelected ? 'font-semibold text-primary' : 'font-medium text-foreground',
                    )}
                  >
                    {isAll ? t('lessons.filters.all') : row.label}
                  </Text>
                  {!isAll ? (
                    <View className="rounded-full bg-muted px-2 py-0.5">
                      <Text variant="micro" numeric className="font-semibold text-muted-foreground">
                        {row.item.lessonCount}
                      </Text>
                    </View>
                  ) : null}
                  {isSelected ? (
                    <Icon icon={Check} size="inline" tone="primary" accessible={false} />
                  ) : null}
                </Pressable>
              );
            }}
          />
        </View>
      )}
    </Sheet>
  );
}
