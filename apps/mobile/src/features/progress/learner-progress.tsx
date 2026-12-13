import { weaknessMessageKey } from '@lyreo/i18n';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useCoreResource } from '@/api/use-core-resource';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { LoadingState } from '@/components/states/loading-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ProgressBar } from '@/components/ui/progress-bar';
import { SectionHeader } from '@/components/ui/section-header';
import { Text } from '@/components/ui/text';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { resolveWeaknessAction, supportsWeaknessAction, type LearnerWeakness } from './weakness-action-router';

type ActivityWindow = {
  activeDays: number;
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
      if (route && !controller.signal.aborted) router.push(route);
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
  const skills = new Map(data.skills?.map((skill) => [skill.skillCode, skill]));
  return (
    <>
      {resource.error ? <ErrorState onRetry={reload} /> : null}
      {!summary ? data.hasHistory ? <ActivitySection today={data.today} week={data.week} />
        : <EmptyState title={t('progress.noActivity')} message={t('progress.noActivityHelp')} /> : null}
      {weaknesses.length === 0 ? (
        summary || data.hasHistory ? <EmptyState title={t('common:weakness.title')} message={t('common:weakness.empty')} /> : null
      ) : (
        <>
          <SectionHeader title={t('common:weakness.title')} count={summary ? undefined : data.weaknesses.length} />
          <Card padding={summary ? 'sm' : 'md'} className="gap-3">
            {weaknesses.map((item, index) => {
              const key = `${item.weaknessType}:${item.weaknessKey}`;
              const label = language?.startsWith('vi') ? item.label : item.labelEn ?? item.label;
              const title = label && label !== item.weaknessKey ? label : t(
                `common:${weaknessMessageKey(item.weaknessType, item.weaknessKey)}`,
                { part: item.weaknessKey },
              );
              const tone = item.severity >= 50 ? 'destructive' : 'warning';
              return (
                <View key={key} className={index ? 'gap-2 border-t border-border pt-3' : 'gap-2'}>
                  <View className="flex-row flex-wrap items-start justify-between gap-x-2 gap-y-1">
                    <View className="min-w-[120px] flex-1 gap-0.5">
                      <Text variant={summary ? 'body' : 'h3'} className="font-semibold">{title}</Text>
                      <Text variant="micro" numeric>{t('common:weakness.samples', { count: item.sampleCount })}</Text>
                    </View>
                    <Badge tone={tone} label={t('progress.weaknessSeverity', { severity: percent.format(item.severity / 100) })} />
                  </View>
                  <ProgressBar className="h-1" value={item.severity} tone={tone} accessibilityLabel={title} />
                  {failure?.key === key && !forbidden ? <Text variant="caption" accessibilityLiveRegion="polite"
                    className="text-destructive">{t('progress.practiceFailed')}</Text> : null}
                  {supportsWeaknessAction(item.weaknessType) ? <Button size="sm" variant="soft" className="min-h-12 self-start"
                    accessibilityLabel={t('progress.practiceNamedSkill', { skill: title })}
                    disabled={Boolean(launching)} loading={launching === key} onPress={() => void openWeakness(item, key)}>
                    {t('progress.practiceWeakness')}
                  </Button> : null}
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
      {!summary ? <>
        <SectionHeader title={t('progress.skills')} />
        <Card className="py-1">
          {Object.entries(skillLabels).map(([skillCode, key], index) => {
            const skill = skills.get(skillCode);
            const hasSample = Boolean(skill && Number.isFinite(skill.sampleCount) && skill.sampleCount > 0);
            return <View key={skillCode} className={index ? 'flex-row items-center gap-3 border-t border-border py-2' : 'flex-row items-center gap-3 py-2'}>
              <View className="min-w-0 flex-1">
                <Text variant="body">{t(key)}</Text>
                <Text variant="caption" numeric>
                  {skill && hasSample ? t('progress.skillSamples', { samples: number.format(skill.sampleCount) }) : t('progress.noSkillSamples')}
                </Text>
              </View>
              {skill && hasSample ? <Text numeric className="font-semibold text-primary">{percent.format(skill.score / 100)}</Text> : null}
            </View>;
          })}
        </Card>
      </> : null}
      {forbidden ? <UpgradePromptSheet open error={forbidden} onClose={() => setFailure(null)} /> : null}
    </>
  );
}

function ActivitySection({ today, week }: { today?: ActivityWindow; week: ActivityWindow }) {
  const { t, i18n } = useTranslation('mobile');
  const number = new Intl.NumberFormat(i18n.resolvedLanguage);
  const periods = today ? [{ label: t('progress.today'), data: today }, { label: t('progress.week'), data: week }]
    : [{ label: t('progress.week'), data: week }];
  const rows = [...activityMetrics, ['activeDays', 'progress.activeDaysLabel'] as const];
  return <>
    <SectionHeader title={t('progress.activity')} />
    <Card padding="sm" className="overflow-hidden py-0">
      <View className="flex-row items-center gap-2 py-3" importantForAccessibility="no-hide-descendants">
        <Text variant="caption" className="min-w-0 flex-[2]">UTC</Text>
        {periods.map(({ label }) => <Text key={label} variant="caption" className="flex-1 text-right font-semibold text-foreground">{label}</Text>)}
      </View>
      {rows.filter(([field]) => periods.some(({ data }) => Number.isFinite(data[field]))).map(([field, key]) => {
        const label = t(key);
        const values = periods.map(({ label: period, data }) => ({ period, value: Number.isFinite(data[field]) ? number.format(data[field]) : null }));
        return <View key={field} accessible accessibilityLabel={[label, ...values.map(({ period, value }) => `${period}: ${value ?? t('progress.noData')}`)].join(', ')}
          className="flex-row items-center gap-2 border-t border-border py-2">
          <Text variant="caption" className="min-w-0 flex-[2] text-foreground">{label}</Text>
          {values.map(({ period, value }) => <Text key={period} numeric className="flex-1 text-right font-semibold">{value ?? '–'}</Text>)}
        </View>;
      })}
    </Card>
  </>;
}
