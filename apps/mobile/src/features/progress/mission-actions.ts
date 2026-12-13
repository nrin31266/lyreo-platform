import { APP_ROUTES } from '@/navigation/routes';
import { isMissionClaimable, isMissionCurrent, missionPeriods, type Mission } from './gamification-api';

// MissionView describes a metric, not a particular exercise. Never invent an activity ID.
export function missionAction(metric: string) {
  switch (metric) {
    case 'LESSON_COMPLETED':
      return { label: 'rewards.goLessons', href: APP_ROUTES.tabs.learn } as const;
    case 'SHADOWING_SENTENCE':
      return { label: 'rewards.goShadowing', href: {
        pathname: APP_ROUTES.tabs.learn, params: { activity: 'SHADOWING' },
      } } as const;
    case 'VOCABULARY_REVIEW':
      return { label: 'rewards.goVocabulary', href: APP_ROUTES.tabs.vocabulary } as const;
    case 'GRAMMAR_ANSWER':
      return { label: 'rewards.goGrammar', href: {
        pathname: APP_ROUTES.tabs.practice, params: { domain: 'grammar' },
      } } as const;
    case 'TOEIC_DRILL_COMPLETED':
      return { label: 'rewards.goToeic', href: {
        pathname: APP_ROUTES.tabs.practice, params: { domain: 'toeic' },
      } } as const;
    default:
      return null;
  }
}

export function groupMissions(rows: readonly Mission[], now = Date.now()) {
  const ready: Mission[] = [];
  const claimed: Mission[] = [];
  const active: Mission[] = [];
  for (const mission of rows) {
    if (!isMissionCurrent(mission, now)) continue;
    if (mission.claimed) claimed.push(mission);
    else if (isMissionClaimable(mission, now)) ready.push(mission);
    else active.push(mission);
  }
  return {
    expired: rows.length !== ready.length + claimed.length + active.length,
    groups: [
      { key: 'ready', items: ready } as const,
      ...missionPeriods.map(key => ({ key, items: active.filter(item => item.recurrence === key) })),
      { key: 'claimed', items: claimed } as const,
    ].filter(group => group.items.length > 0),
  };
}
