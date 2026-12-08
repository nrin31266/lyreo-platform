import { weaknessMessageKey } from '@lyreo/i18n';
import { useMemo } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useCoreResource } from '@/api/use-core-resource';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { LoadingState } from '@/components/states/loading-state';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { ProgressBar } from '@/components/ui/progress-bar';
import { SectionHeader } from '@/components/ui/section-header';
import { Text } from '@/components/ui/text';

type Weakness = {
  weaknessType: string;
  weaknessKey: string;
  severity: number;
  sampleCount: number;
  label?: string | null;
  labelEn?: string | null;
};

type Overview = {
  hasHistory: boolean;
  weaknesses: Weakness[];
  week: { activeDays: number };
  skills: { skillCode: string; score: number }[];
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

export function LearnerProgress({ summary = false }: { summary?: boolean }) {
  const { t, i18n } = useTranslation(['mobile', 'common']);
  const { resource, reload } = useCoreResource<Overview>('/api/v1/analytics/overview');
  const language = i18n.resolvedLanguage;
  const percent = useMemo(
    () => new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 0 }),
    [language],
  );

  if (resource.status === 'loading') return <LoadingState />;
  if (resource.status === 'error') return <ErrorState onRetry={reload} />;

  const { data } = resource;
  const weaknesses = summary ? data.weaknesses.slice(0, 3) : data.weaknesses;
  return (
    <>
      {!summary && data.hasHistory ? (
        <>
          <SectionHeader title={t('progress.week')} />
          <Card className="gap-2.5">
            <Text variant="caption" numeric>{t('progress.activeDays', { count: data.week.activeDays })}</Text>
            {data.skills.map(({ skillCode, score }) => {
              const key = skillLabels[skillCode as keyof typeof skillLabels];
              return key ? (
                <View key={skillCode} className="flex-row justify-between gap-3">
                  <Text variant="body" className="flex-1">{t(key)}</Text>
                  <Text variant="body" className="font-semibold" numeric>{percent.format(score / 100)}</Text>
                </View>
              ) : null;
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
            {weaknesses.map((item) => {
              const label = language?.startsWith('vi') ? item.label : item.labelEn ?? item.label;
              const title = label && label !== item.weaknessKey ? label : t(
                `common:${weaknessMessageKey(item.weaknessType, item.weaknessKey)}`,
                { part: item.weaknessKey },
              );
              const tone = item.severity >= 50 ? 'destructive' : 'warning';
              return (
                <View key={`${item.weaknessType}:${item.weaknessKey}`} className="gap-1.5">
                  <View className="flex-row flex-wrap items-start justify-between gap-x-2 gap-y-1">
                    <View className="min-w-[120px] flex-1 gap-0.5">
                      <Text variant={summary ? 'body' : 'h3'} className="font-semibold">{title}</Text>
                      <Text variant="micro" numeric>{t('common:weakness.samples', { count: item.sampleCount })}</Text>
                    </View>
                    <Badge tone={tone} label={t('progress.weaknessSeverity', { severity: percent.format(item.severity / 100) })} />
                  </View>
                  <ProgressBar className="h-1" value={item.severity} tone={tone} accessibilityLabel={title} />
                </View>
              );
            })}
          </Card>
        </>
      )}
    </>
  );
}
