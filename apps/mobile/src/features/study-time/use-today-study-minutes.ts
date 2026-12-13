import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState } from 'react-native';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import { readPracticeMinutes, subscribePracticeTime } from './practice-store';
import { localMidnight } from './study-window';

// null = not measured here; 0 = some measured practice, less than one full minute.
// This device's calendar is intentionally independent from Core's UTC rewards day.
export function useTodayStudyMinutes(): number | null {
  const gate = useOptionalLearnerGate();
  const owner = gate?.status === 'ready' && gate.onboarded ? gate.me.id : undefined;
  const [result, setResult] = useState<{ owner: string; day: number; minutes: number | null }>();
  useFocusEffect(useCallback(() => {
    if (!owner) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let request = 0;
    function stop() {
      request += 1;
      clearTimeout(timer);
    }
    function refresh() {
      stop();
      if (!owner || AppState.currentState !== 'active') return;
      const id = request;
      const now = Date.now();
      const day = localMidnight(now);
      timer = setTimeout(refresh, localMidnight(now, 1) - now + 10);
      void readPracticeMinutes(owner, day).then(minutes => {
        if (id === request) setResult({ owner, day, minutes });
      });
    }
    refresh();
    const listener = AppState.addEventListener('change', state => state === 'active' ? refresh() : stop());
    const unsubscribe = subscribePracticeTime(refresh);
    return () => { stop(); listener.remove(); unsubscribe(); };
  }, [owner]));
  return result && result.owner === owner && result.day === localMidnight() ? result.minutes : null;
}
