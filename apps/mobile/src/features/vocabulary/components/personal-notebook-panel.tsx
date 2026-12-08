import { ArrowUpRight, ChevronRight, Layers, MoreVertical, Pencil, Plus, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Sheet } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { ErrorState } from '@/components/states/error-state';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { useEntitlements } from '@/features/entitlement/use-entitlements';
import { cn } from '@/lib/utils';
import { buildVocabularyCollectionRoute, buildVocabularyDueRoute } from '@/navigation/routes';
import { resolveCollectionPreset } from '../collection-presets';
import {
  useDeleteCollection,
  useVocabularyCollections,
  useVocabularyDueSummary,
} from '../collections-queries';
import type { VocabularyCollection } from '../collections-types';
import { CollectionFormSheet } from './collection-form-sheet';

export function PersonalNotebookPanel() {
  const { t } = useTranslation('mobile');
  const router = useRouter();
  const collectionsQuery = useVocabularyCollections();
  const dueSummary = useVocabularyDueSummary();
  const entitlements = useEntitlements();
  const deleteMutation = useDeleteCollection();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<VocabularyCollection | null>(null);
  const [menuTarget, setMenuTarget] = useState<VocabularyCollection | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<VocabularyCollection | null>(null);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const collections = collectionsQuery.data ?? [];
  const totalDue = dueSummary.data?.total ?? 0;
  const savedQuota = entitlements.getFeature('vocabulary.saved-cards');
  const quotaUsed = savedQuota?.used ?? null;
  const quotaLimit = savedQuota?.limit ?? null;
  const showQuota = quotaUsed !== null && quotaLimit !== null && quotaLimit > 0;
  const quotaRatio = showQuota ? Math.min(1, quotaUsed / quotaLimit) : 0;
  const nearLimit = showQuota && quotaRatio >= 0.85;

  const handleDelete = async () => {
    if (!confirmDelete) return;
    const target = confirmDelete;
    setConfirmDelete(null);
    setActionError(null);
    try {
      await deleteMutation.mutateAsync(target.id);
    } catch {
      setActionError(t('vocabularyCollections.errors.load'));
    }
  };

  return (
    <View className="gap-3.5 pb-6">
      {/* Unified Focal Due SRS + Quota Card */}
      <View className="gap-3 rounded-lg border border-border/70 bg-surface p-3.5">
        <View className="flex-row items-center gap-3">
          <View className="h-11 w-11 items-center justify-center rounded-md bg-primary-subtle">
            <Icon icon={Layers} size="control" tone="primary" />
          </View>
          <View className="min-w-0 flex-1 gap-0.5">
            <Text variant="caption" className="font-medium text-muted-foreground">
              {t('vocabularyCollections.dueHeroTitle')}
            </Text>
            <Text variant="h2" numeric className="font-bold text-foreground">
              {totalDue > 0
                ? t('vocabularyCollections.dueHeroCount', { count: totalDue })
                : t('vocabularyCollections.dueHeroCaughtUp')}
            </Text>
          </View>
        </View>
        {totalDue > 0 ? (
          <Button
            leftIcon={<Icon icon={Layers} size="inline" tone="primaryForeground" />}
            onPress={() => router.push(buildVocabularyDueRoute())}
          >
            {t('vocabularyCollections.dueHeroCta')}
          </Button>
        ) : null}

        {showQuota ? (
          <View className="gap-2 border-t border-border/40 pt-3">
            <View className="flex-row items-center justify-between gap-2">
              <Text variant="caption" className="font-medium text-muted-foreground">
                {t('vocabularyCollections.quotaLabel')}
              </Text>
              <Text variant="caption" numeric className={cn('font-semibold', nearLimit ? 'text-warning' : 'text-foreground')}>
                {t('vocabularyCollections.quotaCount', { used: quotaUsed, limit: quotaLimit })}
              </Text>
            </View>
            <ProgressBar
              value={Math.round(quotaRatio * 100)}
              tone={quotaRatio >= 1 ? 'destructive' : nearLimit ? 'warning' : 'primary'}
              accessibilityLabel={t('vocabularyCollections.quotaLabel')}
            />
            {nearLimit ? (
              <View className="flex-row items-center justify-between gap-2 pt-0.5">
                <Text variant="caption" className="flex-1 text-muted-foreground">
                  {t('vocabularyCollections.quotaNearLimit')}
                </Text>
                <Button
                  size="sm"
                  variant="outline"
                  leftIcon={<Icon icon={ArrowUpRight} size="inline" tone="primary" />}
                  onPress={() => setUpgradeOpen(true)}
                >
                  {t('vocabularyCollections.upgradeCta')}
                </Button>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>

      {/* Collections Header */}
      <View className="flex-row items-center justify-between gap-2 pt-1">
        <Text variant="h3" accessibilityRole="header">
          {t('vocabularyCollections.collectionsTitle')}
        </Text>
        <Button
          size="sm"
          variant="outline"
          leftIcon={<Icon icon={Plus} size="inline" tone="primary" />}
          onPress={() => {
            setEditing(null);
            setFormOpen(true);
          }}
        >
          {t('vocabularyCollections.createCollection')}
        </Button>
      </View>

      {actionError ? <AlertBanner tone="error" message={actionError} /> : null}

      {collectionsQuery.isPending ? (
        <View className="overflow-hidden rounded-lg border border-border/70 bg-surface">
          {[0, 1, 2].map((idx) => (
            <View
              key={idx}
              className={cn(
                'flex-row items-center gap-3 px-3.5 py-2.5',
                idx < 2 && 'border-b border-border/40',
              )}
            >
              <Skeleton className="h-11 w-11 rounded-md" />
              <View className="flex-1 gap-1.5">
                <Skeleton className="h-4 w-1/2 rounded-sm" />
                <Skeleton className="h-3 w-2/3 rounded-sm" />
              </View>
            </View>
          ))}
        </View>
      ) : collectionsQuery.isError ? (
        <ErrorState
          message={t('vocabularyCollections.errors.load')}
          onRetry={() => void collectionsQuery.refetch()}
        />
      ) : (
        <View className="overflow-hidden rounded-lg border border-border/70 bg-surface">
          {collections.map((col, index) => {
            const preset = resolveCollectionPreset(col.coverPreset);
            const isLast = index === collections.length - 1;
            return (
              <Pressable
                key={col.id}
                accessibilityRole="button"
                className={cn(
                  'flex-row items-center gap-3 px-3.5 py-2.5 active:opacity-75',
                  !isLast && 'border-b border-border/40',
                )}
                onPress={() => router.push(buildVocabularyCollectionRoute(col.id))}
                accessibilityLabel={`${col.name}. ${col.dueCount > 0 ? t('vocabularyCollections.collectionMeta', { total: col.itemCount, due: col.dueCount }) : t('vocabularyCollections.collectionMetaNoDue', { total: col.itemCount })}`}
              >
                <View className={cn('h-11 w-11 items-center justify-center rounded-md', preset.bgClass)}>
                  <Icon icon={preset.icon} size="control" tone={preset.tone} />
                </View>
                <View className="min-w-0 flex-1 gap-0.5">
                  <View className="flex-row flex-wrap items-center gap-1.5">
                    <Text variant="body" className="shrink font-semibold">
                      {col.name}
                    </Text>
                    {col.isDefault ? <Badge label={t('savedVocabulary.defaultBadge')} tone="outline" /> : null}
                  </View>
                  <Text variant="caption" numeric className="text-muted-foreground">
                    {col.dueCount > 0
                      ? t('vocabularyCollections.collectionMeta', { total: col.itemCount, due: col.dueCount })
                      : t('vocabularyCollections.collectionMetaNoDue', { total: col.itemCount })}
                  </Text>
                </View>
                {!col.isDefault ? (
                  <IconButton
                    accessibilityLabel={t('vocabularyCollections.editCollection')}
                    icon={<Icon icon={MoreVertical} size="inline" tone="muted" />}
                    onPress={(event) => {
                      event.stopPropagation?.();
                      setMenuTarget(col);
                    }}
                  />
                ) : (
                  <Icon icon={ChevronRight} size="inline" tone="muted" />
                )}
              </Pressable>
            );
          })}
        </View>
      )}

      {/* Collection Actions Sheet */}
      <Sheet
        open={menuTarget !== null}
        onClose={() => setMenuTarget(null)}
        title={menuTarget?.name}
        closeLabel={t('savedVocabulary.cancel')}
      >
        <View className="pb-4">
          <View className="overflow-hidden rounded-lg border border-border/70 bg-surface">
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                const target = menuTarget;
                setMenuTarget(null);
                if (target) {
                  setEditing(target);
                  setFormOpen(true);
                }
              }}
              className="min-h-12 flex-row items-center gap-3 border-b border-border/50 px-3.5 py-2.5 active:opacity-80"
            >
              <View className="h-9 w-9 shrink-0 items-center justify-center rounded-md bg-muted">
                <Icon icon={Pencil} size="inline" tone="foreground" />
              </View>
              <Text className="flex-1 font-medium text-foreground">
                {t('vocabularyCollections.editCollection')}
              </Text>
              <Icon icon={ChevronRight} size="inline" tone="muted" />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                const target = menuTarget;
                setMenuTarget(null);
                if (target) setConfirmDelete(target);
              }}
              className="min-h-12 flex-row items-center gap-3 px-3.5 py-2.5 active:opacity-80"
            >
              <View className="h-9 w-9 shrink-0 items-center justify-center rounded-md bg-destructive-subtle">
                <Icon icon={Trash2} size="inline" tone="destructive" />
              </View>
              <Text className="flex-1 font-medium text-destructive">
                {t('vocabularyCollections.deleteCollection')}
              </Text>
            </Pressable>
          </View>
        </View>
      </Sheet>

      <CollectionFormSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        editing={editing}
      />

      <Dialog
        open={confirmDelete !== null}
        onClose={() => setConfirmDelete(null)}
        title={t('vocabularyCollections.deleteTitle', { name: confirmDelete?.name ?? '' })}
        footer={
          <View className="gap-2">
            <Button variant="destructive" loading={deleteMutation.isPending} onPress={() => void handleDelete()}>
              {t('vocabularyCollections.confirmDelete')}
            </Button>
            <Button variant="outline" onPress={() => setConfirmDelete(null)}>
              {t('savedVocabulary.cancel')}
            </Button>
          </View>
        }
      >
        <Text>{t('vocabularyCollections.deleteBody')}</Text>
      </Dialog>

      <UpgradePromptSheet
        open={upgradeOpen}
        onClose={() => setUpgradeOpen(false)}
        featureAccess={savedQuota}
      />
    </View>
  );
}
