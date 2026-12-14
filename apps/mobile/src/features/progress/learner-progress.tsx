import { weaknessMessageKey } from '@lyreo/i18n';
import { ChevronRight } from 'lucide-react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useCoreResource } from '@/api/use-core-resource';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { LoadingState } from '@/components/states/loading-state';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { ProgressBar } from '@/components/ui/progress-bar';
import { SectionHeader } from '@/components/ui/section-header';
import { Text } from '@/components/ui/text';
import { useSafeThemeColors } from '@/components/ui/use-safe-theme';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { formatCompactStudySeconds } from '@/features/study-time/study-window';
import { resolveWeaknessAction, supportsWeaknessAction, type LearnerWeakness } from './weakness-action-router';

type ActivityWindow = {
  activeDays: number;
  studySeconds?: number;
  lessonCount: number;
  vocabularyReviewCount: number;
  grammarAnswerCount: number;
  toeicQuestionCount: number;
};

type Overview = {
  hasHistory: boolean;
  weaknesses: LearnerWeakness[];
  today?: ActivityWindow;
  week: ActivityWindow;
  skills: { skillCode: string; score: number; sampleCount: number }[];
};

const skillLabels = {
  GENERAL: 'progress.general',
  LISTENING: 'progress.listening',
  SPEAKING: 'progress.speaking',
  VOCABULARY: 'progress.vocabulary',
  GRAMMAR: 'progress.grammar',
  TOEIC_LISTENING: 'progress.toeicListening',
  TOEIC_READING: 'progress.toeicReading',
} as const;

const isScore = (value: number) => Number.isFinite(value) && value >= 0 && value <= 100;
const isCount = (value: number) => Number.isSafeInteger(value) && value >= 0;

const INITIAL_WEAKNESSES = 3;
const WEAKNESS_PAGE = 5;

const activityMetrics = [
  ['lessonCount', 'progress.activityLessons'],
  ['vocabularyReviewCount', 'progress.activityVocabulary'],
  ['grammarAnswerCount', 'progress.activityGrammar'],
  ['toeicQuestionCount', 'progress.activityToeic'],
] as const;

export function LearnerProgress({ summary = false }: { summary?: boolean }) {
  const { t, i18n } = useTranslation(['mobile', 'common']);
  const colors = useSafeThemeColors();
  const client = useApiClient();
  const router = useRouter();
  const { resource, reload } = useCoreResource<Overview>('/api/v1/analytics/overview');
  const activeRequest = useRef<AbortController | null>(null);
  const [launching, setLaunching] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(INITIAL_WEAKNESSES);
  const [failure, setFailure] = useState<{ key: string; error: unknown } | null>(null);
  const forbidden = failure?.error instanceof ApiError && failure.error.kind === 'forbidden' ? failure.error : null;
  const language = i18n.resolvedLanguage;
  const percent = useMemo(
    () => new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 0 }),
    [language],
  );
  const number = useMemo(() => new Intl.NumberFormat(language), [language]);
  useFocusEffect(useCallback(() => {
    setLaunching(null);
    return () => {
      activeRequest.current?.abort();
      activeRequest.current = null;
    };
  }, []));

  async function openWeakness(item: LearnerWeakness, key: string) {
    if (activeRequest.current) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    setLaunching(key);
    setFailure(null);
    try {
      const route = await resolveWeaknessAction(client, item, controller.signal);
      if (controller.signal.aborted) return;
      if (route) router.push(route);
      else setFailure({ key, error: null });
    } catch (error) {
      if (!controller.signal.aborted) setFailure({ key, error });
    } finally {
      if (activeRequest.current === controller) {
        activeRequest.current = null;
        setLaunching(null);
      }
    }
  }

  if (resource.status === 'loading') return <LoadingState />;
  if (resource.status === 'error') return <ErrorState onRetry={reload} />;

  const { data } = resource;
  // Core returns all entries, already ranked by severity. A long word history
  // must not mount hundreds of controls or bury the other skills on first paint.
  const weaknesses = data.weaknesses.slice(0, summary ? INITIAL_WEAKNESSES : visibleCount);
  const remaining = data.weaknesses.length - weaknesses.length;

  return (
    <>
      {resource.error ? <ErrorState onRetry={reload} /> : null}
      {!summary ? data.hasHistory ? <ActivitySection today={data.today} week={data.week} />
        : <EmptyState title={t('progress.noActivity')} message={t('progress.noActivityHelp')} /> : null}
      {!summary ? <SkillScores skills={data.skills} percent={percent} number={number} /> : null}
      {weaknesses.length === 0 ? (
        summary || data.hasHistory ? <EmptyState title={t('common:weakness.title')} message={t('common:weakness.empty')} /> : null
      ) : (
        <>
          <SectionHeader title={t('common:weakness.title')} count={summary ? undefined : data.weaknesses.length} />
          <Card padding="sm" className="rounded-2xl border-border/70 bg-surface py-0">
            {weaknesses.map((item, index) => {
              const key = `${item.weaknessType}:${item.weaknessKey}`;
              const label = (language?.startsWith('vi') ? item.label : item.labelEn || item.label)?.trim();
              const title = label && label !== item.weaknessKey ? label : t(
                `common:${weaknessMessageKey(item.weaknessType, item.weaknessKey)}`,
                { part: item.weaknessKey },
              );
              const validSeverity = isScore(item.severity);
              const tone = item.severity >= 50 ? 'destructive' : 'warning';
              const actionable = supportsWeaknessAction(item.weaknessType);
              const rowBody = (
                <>
                  <View className="min-w-0 flex-1 gap-1.5">
                    <View className="flex-row items-center justify-between gap-2">
                      <Text className="min-w-0 flex-1 font-semibold" numberOfLines={1}>{title}</Text>
                      {validSeverity ? (
                        <Text
                          variant="caption"
                          numeric
                          className={tone === 'destructive' ? 'font-semibold text-destructive' : 'font-semibold text-warning'}
                        >
                          {percent.format(item.severity / 100)}
                        </Text>
                      ) : null}
                    </View>
                    {validSeverity ? <ProgressBar className="h-1" value={item.severity} tone={tone} accessibilityLabel={title} /> : null}
                    <Text variant="caption" numeric>
                      {isCount(item.sampleCount)
                        ? t('common:weakness.samples', { count: item.sampleCount })
                        : t('progress.noData')}
                    </Text>
                    {failure?.key === key && !forbidden ? (
                      <Text variant="caption" accessibilityLiveRegion="polite" className="text-destructive">
                        {t(failure.error === null ? 'progress.practiceUnavailable' : 'progress.practiceFailed')}
                      </Text>
                    ) : null}
                  </View>
                  {launching === key ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                  ) : actionable ? (
                    <Icon icon={ChevronRight} size="inline" tone="muted" accessible={false} />
                  ) : null}
                </>
              );

              return actionable ? (
                <AnimatedPressable
                  key={key}
                  disabled={Boolean(launching)}
                  accessibilityRole="button"
                  accessibilityLabel={t('progress.practiceNamedSkill', { skill: title })}
                  onPress={() => void openWeakness(item, key)}
                  className={index
                    ? 'flex-row items-center gap-3 border-t border-border py-3 active:opacity-80'
                    : 'flex-row items-center gap-3 py-3 active:opacity-80'}
                >
                  {rowBody}
                </AnimatedPressable>
              ) : (
                <View
                  key={key}
                  className={index
                    ? 'flex-row items-center gap-3 border-t border-border py-3'
                    : 'flex-row items-center gap-3 py-3'}
                >
                  {rowBody}
                </View>
              );
            })}
            {!summary && data.weaknesses.length > INITIAL_WEAKNESSES ? (
              <View className="flex-row flex-wrap items-center justify-between gap-1 border-t border-border pt-1">
                {remaining > 0 ? <Button variant="ghost" size="sm" labelClassName="text-primary"
                  disabled={Boolean(launching)} onPress={() => setVisibleCount(count => count + WEAKNESS_PAGE)}>
                  {t('progress.moreWeaknesses', { amount: Math.min(remaining, WEAKNESS_PAGE) })}
                </Button> : null}
                {visibleCount > INITIAL_WEAKNESSES ? <Button variant="ghost" size="sm" disabled={Boolean(launching)}
                  onPress={() => { setVisibleCount(INITIAL_WEAKNESSES); setFailure(null); }}>
                  {t('progress.collapseWeaknesses')}
                </Button> : null}
              </View>
            ) : null}
          </Card>
        </>
      )}
      {forbidden ? <UpgradePromptSheet open error={forbidden} onClose={() => setFailure(null)} /> : null}
    </>
  );
}

function SkillScores({ skills, percent, number }: {
  skills: Overview['skills']; percent: Intl.NumberFormat; number: Intl.NumberFormat;
}) {
  const { t } = useTranslation('mobile');
  const metrics = new Map(skills?.map(skill => [skill.skillCode, skill]));
  return <>
    <SectionHeader title={t('progress.skills')} />
    <Card padding="sm" className="rounded-2xl border-border/70 bg-surface py-0">
      {Object.entries(skillLabels).map(([code, key], index) => {
        const skill = metrics.get(code);
        const samples = skill && isCount(skill.sampleCount) ? skill.sampleCount : null;
        // Core records WATCH as a fixed 100 on completion, not an assessed skill score.
        const watch = code === 'GENERAL';
        const score = !watch && samples && skill && isScore(skill.score) ? skill.score : null;
        const label = t(key);
        return <View key={code} className={index ? 'gap-1.5 border-t border-border py-3' : 'gap-1.5 py-3'}>
          <View className="flex-row flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
            <Text className="min-w-[112px] flex-1 font-medium">{label}</Text>
            <Text variant="caption" numeric>{samples
              ? t(watch ? 'progress.watchSamples' : 'progress.skillSamples', { samples: number.format(samples) })
              : t(!skill || samples === 0 ? 'progress.noSkillSamples' : 'progress.noData')}</Text>
          </View>
          {score != null ? <View className="flex-row items-center gap-3">
            <ProgressBar className="h-1.5 flex-1" value={score} accessibilityLabel={label} />
            <Text numeric className="min-w-12 text-right font-semibold text-primary">{percent.format(score / 100)}</Text>
          </View> : samples && !watch ? <Text variant="caption">{t('progress.noData')}</Text> : null}
        </View>;
      })}
    </Card>
  </>;
}

function ActivitySection({ today, week }: { today?: ActivityWindow; week: ActivityWindow }) {
  const { t, i18n } = useTranslation('mobile');
  const number = useMemo(() => new Intl.NumberFormat(i18n.resolvedLanguage), [i18n.resolvedLanguage]);
  const periods = today ? [{ label: t('progress.today'), data: today }, { label: t('progress.week'), data: week }]
    : [{ label: t('progress.week'), data: week }];
  const rows = [...activityMetrics, ['activeDays', 'progress.activeDaysLabel'] as const];
  const hasStudyTime = periods.some(({ data }) => typeof data.studySeconds === 'number' && Number.isFinite(data.studySeconds));

  return <>
    <SectionHeader title={t('progress.activity')} />
    <Card padding="sm" className="overflow-hidden rounded-2xl border-border/70 bg-surface py-0">
      <View className="flex-row items-center gap-2 py-3" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View className="min-w-0 flex-[2]" />
        {periods.map(({ label }) => <Text key={label} variant="caption" className="flex-1 text-right font-semibold text-foreground">{label}</Text>)}
      </View>
      {hasStudyTime ? (
        <View
          accessible
          accessibilityLabel={[
            t('progress.studyTimeLabel'),
            ...periods.map(({ label: period, data }) => `${period}: ${formatCompactStudySeconds(data.studySeconds)}`),
          ].join(', ')}
          className="flex-row items-center gap-2 border-t border-border/70 py-2.5"
        >
          <Text variant="caption" className="min-w-0 flex-[2] text-foreground">{t('progress.studyTimeLabel')}</Text>
          {periods.map(({ label, data }) => (
            <Text key={label} numeric className="flex-1 text-right font-semibold text-primary">
              {data.studySeconds != null ? formatCompactStudySeconds(data.studySeconds) : '–'}
            </Text>
          ))}
        </View>
      ) : null}
      {rows.filter(([field]) => periods.some(({ data }) => isCount(data[field]))).map(([field, key]) => {
        const label = t(key);
        const values = periods.map(({ label: period, data }) => ({ period, value: isCount(data[field]) ? number.format(data[field]) : null }));
        return <View key={field} accessible accessibilityLabel={[label, ...values.map(({ period, value }) => `${period}: ${value ?? t('progress.noData')}`)].join(', ')}
          className="flex-row items-center gap-2 border-t border-border/70 py-2.5">
          <Text variant="caption" className="min-w-0 flex-[2] text-foreground">{label}</Text>
          {values.map(({ period, value }) => <Text key={period} numeric className="flex-1 text-right font-semibold">{value ?? '–'}</Text>)}
        </View>;
      })}
    </Card>
  </>;
}
