import { weaknessMessageKey } from '@lyreo/i18n';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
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
  const [launchError, setLaunchError] = useState<unknown>(null);
  const forbidden = launchError instanceof ApiError && launchError.kind === 'forbidden' ? launchError : null;
  const language = i18n.resolvedLanguage;
  const percent = useMemo(
    () => new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 0 }),
    [language],
  );
  const number = useMemo(() => new Intl.NumberFormat(language), [language]);
  useEffect(() => () => activeRequest.current?.abort(), []);

  async function openWeakness(item: LearnerWeakness, key: string) {
    if (activeRequest.current) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    setLaunching(key);
    setLaunchError(null);
    try {
      const route = await resolveWeaknessAction(client, item, controller.signal);
      if (route && !controller.signal.aborted) router.push(route);
    } catch (error) {
      if (!controller.signal.aborted) setLaunchError(error);
    } finally {
      activeRequest.current = null;
      if (!controller.signal.aborted) setLaunching(null);
    }
  }

  if (resource.status === 'loading') return <LoadingState />;
  if (resource.status === 'error') return <ErrorState onRetry={reload} />;

  const { data } = resource;
  const weaknesses = summary ? data.weaknesses.slice(0, 3) : data.weaknesses;
  const skills = new Map(data.skills?.map((skill) => [skill.skillCode, skill]));
  return (
    <>
      {resource.error ? <ErrorState onRetry={reload} /> : null}
      {!summary ? (
        <>
          {data.hasHistory ? (
            <>
              {data.today ? <ActivitySection title={t('progress.today')} window={data.today} /> : null}
              <ActivitySection title={t('progress.week')} window={data.week} />
            </>
          ) : <EmptyState title={t('progress.noActivity')} message={t('progress.noActivityHelp')} />}
          <SectionHeader title={t('progress.skills')} />
          <Card className="gap-2.5">
            {Object.entries(skillLabels).map(([skillCode, key]) => {
              const skill = skills.get(skillCode);
              const noSample = !skill || skill.sampleCount === 0;
              return <View key={skillCode} className="gap-1 border-b border-border py-2">
                <View className="flex-row items-start justify-between gap-3">
                  <Text variant="body" className="flex-1">{t(key)}</Text>
                  {noSample ? null : <Text variant="body" className="font-semibold" numeric>{percent.format(skill.score / 100)}</Text>}
                </View>
                {noSample ? <Text variant="caption">{t('progress.noSkillSamples')}</Text>
                  : Number.isFinite(skill.sampleCount) ? <Text variant="caption" numeric>{t('progress.skillSamples', { samples: number.format(skill.sampleCount) })}</Text> : null}
              </View>;
            })}
          </Card>
        </>
      ) : null}
      {weaknesses.length === 0 ? (
        <EmptyState title={t('common:weakness.title')} message={t('common:weakness.empty')} />
      ) : (
        <>
          <SectionHeader title={t('common:weakness.title')} />
          <Card padding={summary ? 'sm' : 'md'} className="gap-3">
            {!summary ? <Text variant="caption">{t('common:weakness.help')}</Text> : null}
            {Boolean(launchError) && !forbidden ? <Text variant="caption" accessibilityLiveRegion="polite"
              className="text-destructive">{t('progress.practiceFailed')}</Text> : null}
            {weaknesses.map((item) => {
              const key = `${item.weaknessType}:${item.weaknessKey}`;
              const label = language?.startsWith('vi') ? item.label : item.labelEn ?? item.label;
              const title = label && label !== item.weaknessKey ? label : t(
                `common:${weaknessMessageKey(item.weaknessType, item.weaknessKey)}`,
                { part: item.weaknessKey },
              );
              const tone = item.severity >= 50 ? 'destructive' : 'warning';
              return (
                <View key={key} className="gap-1.5">
                  <View className="flex-row flex-wrap items-start justify-between gap-x-2 gap-y-1">
                    <View className="min-w-[120px] flex-1 gap-0.5">
                      <Text variant={summary ? 'body' : 'h3'} className="font-semibold">{title}</Text>
                      <Text variant="micro" numeric>{t('common:weakness.samples', { count: item.sampleCount })}</Text>
                    </View>
                    <Badge tone={tone} label={t('progress.weaknessSeverity', { severity: percent.format(item.severity / 100) })} />
                  </View>
                  <ProgressBar className="h-1" value={item.severity} tone={tone} accessibilityLabel={title} />
                  {supportsWeaknessAction(item.weaknessType) ? <Button size="sm" variant="outline" className="self-start"
                    disabled={Boolean(launching)} loading={launching === key} onPress={() => void openWeakness(item, key)}>
                    {t('progress.practiceWeakness')}
                  </Button> : null}
                </View>
              );
            })}
          </Card>
        </>
      )}
      {forbidden ? <UpgradePromptSheet open error={forbidden} onClose={() => setLaunchError(null)} /> : null}
    </>
  );
}

function ActivitySection({ title, window }: { title: string; window: ActivityWindow }) {
  const { t, i18n } = useTranslation('mobile');
  const number = new Intl.NumberFormat(i18n.resolvedLanguage);
  return <>
    <SectionHeader title={title} />
    <Card className="gap-2.5">
      <Text variant="caption" numeric>{t('progress.activeDays', { count: window.activeDays })}</Text>
      {activityMetrics.map(([field, label]) => Number.isFinite(window[field]) ? (
        <View key={field} className="flex-row justify-between gap-3">
          <Text variant="caption" className="flex-1">{t(label)}</Text>
          <Text variant="body" numeric>{number.format(window[field])}</Text>
        </View>
      ) : null)}
    </Card>
  </>;
}
