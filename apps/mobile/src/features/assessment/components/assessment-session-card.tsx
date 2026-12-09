import { ChevronRight, Clock, History } from 'lucide-react-native';
import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Badge } from '@/components/ui/badge';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import type { AssessmentSessionHistory } from '../assessment-types';

const dateFormatters = new Map<string, Intl.DateTimeFormat>();
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

function formatSessionDate(iso: string, language: string): string {
  const key = language || 'vi';
  let formatter = dateFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(key, {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
    dateFormatters.set(key, formatter);
  }
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : formatter.format(date);
}

export function resolveSessionRemainingWindow(
  session: Pick<AssessmentSessionHistory, 'createdAt' | 'expiresAt'>,
  nowMs = Date.now(),
): { expired: boolean; hours: number; minutes: number } {
  const explicit = session.expiresAt ? Date.parse(session.expiresAt) : Number.NaN;
  const created = Date.parse(session.createdAt);
  const target = !Number.isNaN(explicit)
    ? explicit
    : !Number.isNaN(created)
      ? created + TWENTY_FOUR_HOURS_MS
      : Number.NaN;
  if (Number.isNaN(target)) {
    return { expired: false, hours: 24, minutes: 0 };
  }
  const diffMs = target - nowMs;
  if (diffMs <= 0) {
    return { expired: true, hours: 0, minutes: 0 };
  }
  const totalMinutes = Math.ceil(diffMs / 60_000);
  return {
    expired: false,
    hours: Math.floor(totalMinutes / 60),
    minutes: totalMinutes % 60,
  };
}

type AssessmentSessionCardProps = {
  session: AssessmentSessionHistory;
  onPress: (session: AssessmentSessionHistory) => void;
};

export const AssessmentSessionCard = memo(function AssessmentSessionCard({
  session,
  onPress,
}: AssessmentSessionCardProps) {
  const { t, i18n } = useTranslation('mobile');

  const dateText = useMemo(
    () => formatSessionDate(session.submittedAt ?? session.createdAt, i18n.language),
    [i18n.language, session.createdAt, session.submittedAt],
  );

  const remainingText = useMemo(() => {
    if (session.status !== 'OPEN') return null;
    const window = resolveSessionRemainingWindow(session);
    if (window.expired) return null;
    return window.hours > 0
      ? t('grammar.remainingTimeHoursMinutes', { hours: window.hours, minutes: window.minutes })
      : t('grammar.remainingTimeMinutes', { minutes: Math.max(1, window.minutes) });
  }, [session, t]);

  const statusMeta = useMemo(() => {
    if (session.status === 'OPEN') {
      return {
        tone: 'primary' as const,
        label: t('assessment.status.OPEN'),
        icon: Clock,
        iconTone: 'primary' as const,
      };
    }
    if (session.status === 'EXPIRED') {
      return {
        tone: 'warning' as const,
        label: t('assessment.status.EXPIRED'),
        icon: History,
        iconTone: 'warning' as const,
      };
    }
    return {
      tone: 'success' as const,
      label: t('assessment.status.SUBMITTED'),
      icon: History,
      iconTone: 'success' as const,
    };
  }, [session.status, t]);

  const result = session.result;

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={`${session.title}. ${statusMeta.label}`}
      onPress={() => onPress(session)}
      className="min-h-14 flex-row items-center gap-3 border-b border-border/70 px-1 py-3.5 active:opacity-75"
    >
      <View className="min-w-0 flex-1 gap-1.5">
        <Text variant="body" className="font-semibold text-foreground" numberOfLines={2}>
          {session.title}
        </Text>
        <View className="flex-row flex-wrap items-center gap-2">
          {session.mode === 'FULL_TEST' || session.mode === 'DRILL' || session.mode === 'STUDY' ? (
            <Badge
              tone="outline"
              label={t(
                session.mode === 'FULL_TEST'
                  ? 'toeic.fullTest'
                  : session.mode === 'STUDY'
                    ? 'toeic.studyMode'
                    : 'toeic.drill',
              )}
            />
          ) : null}
          <Badge
            tone={statusMeta.tone}
            label={statusMeta.label}
            icon={
              <Icon
                icon={statusMeta.icon}
                size="inline"
                tone={statusMeta.iconTone}
                accessible={false}
                importantForAccessibility="no"
              />
            }
          />
          {remainingText ? (
            <Text variant="caption" numeric className="font-medium text-primary">
              {remainingText}
            </Text>
          ) : null}
          {result ? (
            <Text variant="caption" numeric className="font-semibold text-foreground">
              {(session.mode === 'FULL_TEST' || session.mode === 'DRILL') && result.totalScaledScore != null
                ? `${result.totalScaledScore}/990 · ${result.correct}/${result.total}`
                : t('assessment.scoreInline', {
                    correct: result.correct,
                    total: result.total,
                    accuracy: result.accuracyPercent,
                  })}
            </Text>
          ) : null}
          {dateText ? (
            <Text variant="caption" numeric>
              {dateText}
            </Text>
          ) : null}
        </View>
      </View>

      <Icon
        icon={ChevronRight}
        size="inline"
        tone="muted"
        accessible={false}
        importantForAccessibility="no"
      />
    </AnimatedPressable>
  );
});
