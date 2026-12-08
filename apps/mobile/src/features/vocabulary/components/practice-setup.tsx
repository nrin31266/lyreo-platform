import { Check } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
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

  const [selectedModes, setSelectedModes] = useState<StandardPracticeMode[]>(() =>
    input.modes?.length ? input.modes : [...STANDARD_PRACTICE_MODES],
  );

  const availability = value?.modeAvailability;
  const eligibleModes = availability
    ? STANDARD_PRACTICE_MODES.filter((m) => (availability[m] ?? 0) > 0)
    : [...STANDARD_PRACTICE_MODES];

  const available = availability
    ? input.mode === 'MIXED'
      ? availability.MIXED ?? 0
      : availability[input.mode] ?? 0
    : input.limit;

  const maximum = Math.max(0, Math.min(100, available));
  const minRequired = input.entryIds?.length ?? 1;
  const missingSlice =
    input.scope.type === 'UNIT' &&
    Boolean(input.entryIds?.some((id) => !unit.data?.entries.some((e) => e.id === id)));

  const [countText, setCountText] = useState(String(Math.min(input.limit, maximum || input.limit)));

  useEffect(() => {
    if (!value) return;
    const bounded = Math.max(minRequired, Math.min(input.limit, maximum || input.limit));
    setCountText(String(bounded));
    if (input.mode === 'MIXED' && !input.modes?.length && eligibleModes.length > 0) {
      setSelectedModes(eligibleModes);
    }
  }, [Boolean(value), input.limit, input.mode, input.modes, maximum, minRequired]);

  if (query.isError) return <StudyFailure error={query.error} onRetry={() => void query.refetch()} />;
  if (access.blocked || (input.scope.type === 'PACK' && pack.data?.pack.locked)) {
    return <StudyAccessBlocked access={access} />;
  }
  if (!value) return <StudyLoading />;

  const title =
    input.scope.type === 'UNIT'
      ? unit.data!.title
      : packTitle(pack.data!.pack, i18n.language);

  const draft = /^\d{1,3}$/.test(countText) ? Number(countText) : 0;
  const validCount = draft >= minRequired && draft <= maximum;
  const activeModes =
    input.mode === 'MIXED'
      ? selectedModes.filter((m) => eligibleModes.includes(m))
      : [];
  const validModes = input.mode !== 'MIXED' || activeModes.length > 0;
  const presets = [...new Set([5, 10, 15, 20, maximum].filter((n) => n >= minRequired && n <= maximum))];

  const meta = PRACTICE_MODE_META[input.mode];

  return (
    <View className="gap-4 pb-6">
      <View className="flex-row items-center gap-3 rounded-2xl border border-border bg-surface p-4">
        <View className={cn('h-12 w-12 items-center justify-center rounded-xl', meta.bgClass)}>
          <Icon icon={meta.icon} size="control" tone={meta.tone} />
        </View>
        <View className="min-w-0 flex-1 gap-0.5">
          <Text variant="h2" accessibilityRole="header">
            {t(`vocabularyStudy.modes.${input.mode}`)}
          </Text>
          <Text variant="caption" className="text-muted-foreground">
            {title} · {t('vocabularyStudy.questionCount', { count: available })}
          </Text>
        </View>
        <Mascot mood="thinking" size="sm" />
      </View>

      <Text variant="caption" className="text-muted-foreground">
        {t(`vocabularyPractice.modeDescriptions.${input.mode}`)}
      </Text>

      {input.entryIds ? (
        <AlertBanner
          tone="info"
          message={t('vocabularyPractice.targetSlice', { count: input.entryIds.length })}
        />
      ) : null}

      {missingSlice || (input.entryIds && maximum < input.entryIds.length) ? (
        <AlertBanner tone="error" message={t('vocabularyPractice.errors.incompleteSlice')} />
      ) : maximum === 0 ? (
        <AlertBanner tone="warning" message={t('vocabularyStudy.noEligibleQuestions')} />
      ) : (
        <>
          <View className="gap-2">
            <Text variant="subtitle">{t('vocabularyPractice.questionCountLabel')}</Text>
            <View className="flex-row flex-wrap gap-2">
              {presets.map((n) => (
                <Button
                  key={n}
                  size="sm"
                  variant={draft === n ? 'secondary' : 'outline'}
                  className="min-h-11"
                  onPress={() => setCountText(String(n))}
                >
                  {n === maximum ? `${t('vocabularyHub.presetAll')} (${n})` : String(n)}
                </Button>
              ))}
            </View>
            <Input
              keyboardType="number-pad"
              returnKeyType="done"
              maxLength={3}
              value={countText}
              onChangeText={setCountText}
              error={!validCount ? t('vocabularyPractice.questionCountError', { max: maximum }) : undefined}
              helperText={t('vocabularyPractice.questionCountHelp', { max: maximum })}
            />
          </View>

          {input.mode === 'MIXED' ? (
            <View className="gap-2">
              <Text variant="subtitle">{t('vocabularyPractice.customizeModes')}</Text>
              <Text variant="caption" className="text-muted-foreground">
                {t('vocabularyPractice.customizeModesHelp')}
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {eligibleModes.map((m) => {
                  const chosen = activeModes.includes(m);
                  const modeMeta = PRACTICE_MODE_META[m];
                  return (
                    <Pressable
                      key={m}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: chosen }}
                      onPress={() => {
                        setSelectedModes((prev) =>
                          prev.includes(m)
                            ? prev.filter((item) => item !== m)
                            : [...prev, m],
                        );
                      }}
                      className={cn(
                        'min-h-11 flex-row items-center gap-1.5 rounded-xl border px-3 py-2 active:opacity-80',
                        chosen ? 'border-primary bg-primary-subtle' : 'border-border bg-surface',
                      )}
                    >
                      <Icon
                        icon={chosen ? Check : modeMeta.icon}
                        size="inline"
                        tone={chosen ? 'primary' : 'muted'}
                      />
                      <Text
                        variant="caption"
                        className={cn('font-semibold', chosen ? 'text-primary-subtle-foreground' : 'text-foreground')}
                      >
                        {t(`vocabularyStudy.modes.${m}`)}
                      </Text>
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
          ) : null}

          <Button
            disabled={disabled || !validCount || !validModes}
            onPress={() => {
              const chosenModes =
                input.mode === 'MIXED' && activeModes.length < eligibleModes.length
                  ? activeModes
                  : undefined;
              onStart({
                ...input,
                limit: draft,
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
