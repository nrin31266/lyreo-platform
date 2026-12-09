import { CheckCircle2, Circle } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Mascot } from '@/components/ui/mascot';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import type { PracticeStartInput } from '@/navigation/vocabulary-practice-route';
import { getVocabularyPack, getVocabularyUnit } from '../study-api';
import { packTitle } from '../study-presentation';
import { STANDARD_PRACTICE_MODES, type StandardPracticeMode } from '../study-types';
import { useStudyAccess } from '../use-study-access';
import { PRACTICE_MODE_META } from './practice-mode-meta';
import { StudyAccessBlocked, StudyFailure, StudyLoading } from './study-shared';

export function PracticeSetup({
  input,
  disabled,
  onStart,
}: {
  input: PracticeStartInput;
  disabled: boolean;
  onStart: (finalInput: PracticeStartInput) => void;
}) {
  const { t, i18n } = useTranslation('mobile');
  const client = useApiClient();
  const { width } = useWindowDimensions();
  const twoColumn = width >= 540;

  const unit = useQuery({
    queryKey: queryKeys.vocabulary.unit(input.scope.id),
    enabled: input.scope.type === 'UNIT',
    queryFn: ({ signal }) => getVocabularyUnit(client, input.scope.id, signal),
    retry: false,
  });
  const pack = useQuery({
    queryKey: queryKeys.vocabulary.pack(input.scope.id),
    enabled: input.scope.type === 'PACK',
    queryFn: ({ signal }) => getVocabularyPack(client, input.scope.id, signal),
    retry: false,
  });

  const value = input.scope.type === 'UNIT' ? unit.data : pack.data;
  const query = input.scope.type === 'UNIT' ? unit : pack;
  const access = useStudyAccess(input.scope.type === 'UNIT' ? unit.data : pack.data?.pack);

  const initialModes: StandardPracticeMode[] = input.modes?.length
    ? input.modes
    : input.mode !== 'MIXED'
      ? [input.mode]
      : [...STANDARD_PRACTICE_MODES];

  const [selectedModes, setSelectedModes] = useState<StandardPracticeMode[]>(initialModes);

  const availability = value?.modeAvailability;
  const eligibleModes = availability
    ? STANDARD_PRACTICE_MODES.filter((m) => (availability[m] ?? 0) > 0)
    : [...STANDARD_PRACTICE_MODES];

  const activeModes = selectedModes.filter((m) => eligibleModes.includes(m));
  const available = availability
    ? activeModes.length === 1
      ? availability[activeModes[0]] ?? 0
      : availability.MIXED ?? 0
    : input.limit;

  const maximum = Math.max(0, Math.min(100, available));
  const minRequired = input.entryIds?.length ?? 1;
  const missingSlice =
    input.scope.type === 'UNIT' &&
    Boolean(input.entryIds?.some((id) => !unit.data?.entries.some((e) => e.id === id)));

  const [selectedCount, setSelectedCount] = useState<number>(() =>
    Math.max(minRequired, Math.min(input.limit, maximum || input.limit)),
  );

  useEffect(() => {
    if (!value) return;
    if (input.mode === 'MIXED' && !input.modes?.length && eligibleModes.length > 0) {
      setSelectedModes(eligibleModes);
    }
    const maxVal = Math.max(1, Math.min(100, value.modeAvailability?.MIXED ?? input.limit));
    setSelectedCount(Math.max(minRequired, Math.min(input.limit, maxVal)));
  }, [Boolean(value), input.limit, input.mode, input.modes, minRequired]);

  useEffect(() => {
    if (maximum > 0) {
      setSelectedCount((prev) => Math.max(minRequired, Math.min(prev, maximum)));
    }
  }, [maximum, minRequired]);

  if (query.isError) return <StudyFailure error={query.error} onRetry={() => void query.refetch()} />;
  if (access.blocked || (input.scope.type === 'PACK' && pack.data?.pack.locked)) {
    return <StudyAccessBlocked access={access} />;
  }
  if (!value) return <StudyLoading />;

  const title =
    input.scope.type === 'UNIT'
      ? unit.data!.title
      : packTitle(pack.data!.pack, i18n.language);

  const validCount = selectedCount >= minRequired && selectedCount <= maximum;
  const validModes = activeModes.length > 0;
  const presets = [...new Set([10, 15, 20, maximum].filter((n) => n >= minRequired && n <= maximum))];
  if (presets.length === 0 && maximum > 0) {
    presets.push(maximum);
  }

  return (
    <View className="gap-4 pb-6">
      <View className="flex-row items-center gap-3 rounded-xl border border-border/70 bg-surface p-4">
        <View className="min-w-0 flex-1 gap-0.5">
          <Text variant="h2" accessibilityRole="header">
            {t('vocabularyPractice.title')}
          </Text>
          <Text variant="caption" className="text-muted-foreground">
            {title} · {t('vocabularyStudy.questionCount', { count: maximum })}
          </Text>
        </View>
        <Mascot mood="thinking" size="sm" />
      </View>

      {input.entryIds ? (
        <AlertBanner
          tone="info"
          message={t('vocabularyPractice.targetSlice', { count: input.entryIds.length })}
        />
      ) : null}

      {missingSlice || (input.entryIds && maximum < input.entryIds.length) ? (
        <AlertBanner tone="error" message={t('vocabularyPractice.errors.incompleteSlice')} />
      ) : maximum === 0 && validModes ? (
        <AlertBanner tone="warning" message={t('vocabularyStudy.noEligibleQuestions')} />
      ) : (
        <>
          <View className="gap-2">
            <Text variant="subtitle">{t('vocabularyPractice.customizeModes')}</Text>
            <View className={twoColumn ? 'flex-row flex-wrap gap-2' : 'gap-2'}>
              {STANDARD_PRACTICE_MODES.map((m) => {
                const count = availability?.[m] ?? 0;
                const isEligible = !availability || count > 0;
                const chosen = activeModes.includes(m);
                const modeMeta = PRACTICE_MODE_META[m];
                return (
                  <Pressable
                    key={m}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: chosen, disabled: !isEligible }}
                    disabled={!isEligible}
                    onPress={() => {
                      setSelectedModes((prev) =>
                        prev.includes(m)
                          ? prev.filter((item) => item !== m)
                          : [...prev, m],
                      );
                    }}
                    style={twoColumn ? { width: '48.5%' } : undefined}
                    className={cn(
                      'min-h-[60px] flex-row items-center gap-3 rounded-xl border px-3 py-2.5 active:opacity-85',
                      !isEligible
                        ? 'border-border/50 bg-muted/40 opacity-50'
                        : chosen
                          ? 'border-primary bg-primary-subtle/50'
                          : 'border-border/70 bg-surface',
                    )}
                  >
                    <View className={cn('h-9 w-9 shrink-0 items-center justify-center rounded-lg', modeMeta.bgClass)}>
                      <Icon icon={modeMeta.icon} size="inline" tone={modeMeta.tone} accessible={false} />
                    </View>
                    <View className="min-w-0 flex-1 gap-0.5">
                      <Text numberOfLines={1} className="text-sm font-bold text-foreground">
                        {t(`vocabularyStudy.modes.${m}`)}
                      </Text>
                      <Text variant="caption" numberOfLines={1} className="text-muted-foreground">
                        {isEligible
                          ? t(`vocabularyPractice.modeDescriptions.${m}`)
                          : t('vocabularyStudy.noEligibleQuestions')}
                      </Text>
                    </View>
                    <Icon
                      icon={chosen ? CheckCircle2 : Circle}
                      size={20}
                      tone={chosen ? 'primary' : 'muted'}
                      accessible={false}
                    />
                  </Pressable>
                );
              })}
            </View>
            {!validModes ? (
              <Text variant="caption" className="text-destructive">
                {t('vocabularyPractice.modesMinError')}
              </Text>
            ) : null}
          </View>

          <View className="gap-2">
            <Text variant="subtitle">{t('vocabularyPractice.questionCountLabel')}</Text>
            <View className="flex-row flex-wrap gap-2">
              {presets.map((n) => {
                const isSelected = selectedCount === n;
                return (
                  <Pressable
                    key={n}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    onPress={() => setSelectedCount(n)}
                    className={cn(
                      'min-h-10 items-center justify-center rounded-full border px-4 py-1.5 active:opacity-80',
                      isSelected ? 'border-primary bg-primary-subtle' : 'border-border bg-surface',
                    )}
                  >
                    <Text
                      variant="caption"
                      numeric
                      numberOfLines={1}
                      className={cn('px-0.5 font-semibold', isSelected ? 'text-primary' : 'text-foreground')}
                    >
                      {n === maximum ? `${t('vocabularyHub.presetAll')} (${n})` : String(n)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <Button
            disabled={disabled || !validCount || !validModes || maximum === 0}
            onPress={() => {
              const singleMode = activeModes.length === 1 ? activeModes[0] : 'MIXED';
              const chosenModes =
                singleMode === 'MIXED' && activeModes.length < eligibleModes.length
                  ? activeModes
                  : undefined;
              onStart({
                ...input,
                mode: singleMode,
                limit: selectedCount,
                ...(chosenModes ? { modes: chosenModes } : { modes: undefined }),
              });
            }}
          >
            {t('vocabularyPractice.start')}
          </Button>
        </>
      )}
    </View>
  );
}
