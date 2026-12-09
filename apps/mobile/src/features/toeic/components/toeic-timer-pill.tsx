import * as Haptics from 'expo-haptics';
import { Clock3 } from 'lucide-react-native';
import { memo, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, Pressable } from 'react-native';
import { Dialog } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { computeWallClockSnapshot, type ToeicWallClockRecord } from '../toeic-wall-clock';

export const ToeicTimerPill = memo(function ToeicTimerPill({ state, expiresAt, onTimeUp, onExpired }: {
  state: ToeicWallClockRecord;
  expiresAt: number;
  onTimeUp: () => void;
  onExpired: () => void;
}) {
  const { t } = useTranslation('mobile');
  const [now, setNow] = useState(Date.now);
  const [details, setDetails] = useState(false);
  const previousRemaining = useRef<number | null>(null);
  const notified = useRef(false);
  const clock = computeWallClockSnapshot(state, expiresAt, now);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const id = setInterval(tick, 1000);
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active') tick();
    });
    return () => { clearInterval(id); subscription.remove(); };
  }, []);

  useEffect(() => {
    if (clock.isSessionExpired) {
      onExpired();
    } else if (clock.isTimeUp && !notified.current) {
      notified.current = true;
      onTimeUp();
    }
    const remaining = clock.remainingMs;
    const previous = previousRemaining.current;
    if (remaining !== null && previous !== null
      && [600_000, 120_000, 60_000].some((threshold) => remaining <= threshold && previous > threshold)) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
    }
    previousRemaining.current = remaining;
  }, [clock.isSessionExpired, clock.isTimeUp, clock.remainingMs, onExpired, onTimeUp]);

  const isUntimed = state.mode === 'DRILL_UNTIMED' || state.totalDurationSeconds === null;
  const label = isUntimed ? t('toeic.untimed') : clock.formatted;

  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={isUntimed ? label : `${t('toeic.timer')} ${clock.formatted}`}
      onPress={() => setDetails(true)} className={`min-h-11 flex-row items-center gap-1.5 rounded-pill px-3 ${clock.urgency === 'critical'
        ? 'bg-destructive-subtle' : clock.urgency === 'warning' ? 'bg-warning-subtle' : 'bg-surface'}`}>
      <Icon icon={Clock3} size="inline" tone={clock.urgency === 'critical' ? 'destructive' : 'muted'} />
      <Text numeric={!isUntimed} variant={isUntimed ? 'caption' : 'subtitle'} className={clock.urgency === 'critical' ? 'text-destructive' : isUntimed ? 'font-semibold text-muted-foreground' : undefined}>{label}</Text>
    </Pressable>
    <Dialog open={details} title={t('toeic.timer')} onClose={() => setDetails(false)}>
      {state.mode === 'FULL_TEST' ? <Text>{t('toeic.timerInfo', {
        total: (state.totalDurationSeconds ?? 0) / 60,
        listening: (state.listeningRefSeconds ?? 0) / 60,
        reading: (state.readingRefSeconds ?? 0) / 60,
      })}</Text> : <Text>{state.totalDurationSeconds === null ? t('toeic.untimed') : t('toeic.minutes', { count: state.totalDurationSeconds / 60 })}</Text>}
      {clock.clampedBySessionExpiry && <Text className="pt-2 text-warning">{t('toeic.timerClamped')}</Text>}
    </Dialog>
  </>;
});
