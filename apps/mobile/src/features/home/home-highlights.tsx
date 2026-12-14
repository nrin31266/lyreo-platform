import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useIsFocused, useRouter } from 'expo-router';
import { ArrowUpRight, Bell, ChevronDown, ChevronRight, ChevronUp, Gift, Target } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { AppState, Platform, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Button } from '@/components/ui/button';
import { Mascot } from '@/components/ui/mascot';
import { Icon } from '@/components/ui/icon';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { useUnreadNotifications } from '@/features/notifications/use-unread-notifications';
import { getMissions, isMissionClaimable } from '@/features/progress/gamification-api';
import { primaryMeaning } from '@/features/vocabulary/study-presentation';
import { useStudyAccess } from '@/features/vocabulary/use-study-access';
import { useVocabularyUnit } from '@/features/vocabulary/study-queries';
import type { StudyEntry, StudyPackDetail } from '@/features/vocabulary/study-types';
import { APP_ROUTES, buildVocabularyEntryRoute } from '@/navigation/routes';
import { getSemanticTheme } from '@/theme';
import { dailyEntry, dailyUnit, DAY_MS, nextMission } from './home-model';

// One timer only while Home is visible; timers can be suspended on mobile.
export function useHomeDay() {
  const focused = useIsFocused();
  const cache = useQueryClient();
  const [day, setDay] = useState(() => Math.floor(Date.now() / DAY_MS));
  const currentDay = useRef(day);
  useEffect(() => {
    if (!focused) return;
    let timer: ReturnType<typeof setTimeout>;
    const sync = () => {
      clearTimeout(timer);
      const now = Date.now();
      const today = Math.floor(now / DAY_MS);
      if (today !== currentDay.current) {
        // A resumed timer and the AppState event may run before React commits.
        currentDay.current = today;
        setDay(today);
        // A new UTC day also changes the streak, rolling week and due queue.
        for (const queryKey of [queryKeys.gamification.missions(), queryKeys.gamification.summary(),
          queryKeys.analytics.overview(), queryKeys.vocabulary.dueList({ page: 0, size: 1 })]) {
          void cache.invalidateQueries({ queryKey }, { cancelRefetch: false });
        }
      }
      timer = setTimeout(sync, DAY_MS - now % DAY_MS + 100);
    };
    if (AppState.currentState !== 'background' && AppState.currentState !== 'inactive') sync();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') sync();
      else clearTimeout(timer);
    });
    return () => { clearTimeout(timer); subscription.remove(); };
  }, [cache, focused]);
  return day;
}

// The red/white pair keeps a 6.47:1 ratio on both app themes.
const badge = getSemanticTheme('light');

export function HomeInbox() {
  const { t } = useTranslation('mobile');
  const router = useRouter();
  const inbox = useUnreadNotifications();
  const count = inbox.isError ? undefined : inbox.data?.unreadCount;
  const label = count == null ? t('home.notifications') : `${t('home.notifications')}, ${t(count ? 'home.unread' : 'home.noUnread', { count })}`;
  return (
    <AnimatedPressable accessibilityRole="button" accessibilityLabel={label}
      className="relative h-12 w-12 items-center justify-center"
      onPress={() => router.navigate(APP_ROUTES.tabs.notifications)}>
      <Icon icon={Bell} size={24} />
      {count != null && count > 0 ? (
        <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
          className="absolute right-0 top-0 min-h-[22px] min-w-[22px] items-center justify-center rounded-full border-2 border-background px-1"
          style={{ backgroundColor: badge.destructive }}>
          <Text variant="caption" className="font-semibold" style={{ color: badge.destructiveForeground }}
            maxFontSizeMultiplier={1.1} numeric>{count > 99 ? '99+' : count}</Text>
        </View>
      ) : null}
    </AnimatedPressable>
  );
}

export function HomeMissions({ onPress }: { onPress?: () => void } = {}) {
  const { t } = useTranslation('mobile');
  const client = useApiClient();
  const focused = useIsFocused();
  const router = useRouter();
  const query = useQuery({ subscribed: focused, queryKey: queryKeys.gamification.missions(),
    queryFn: ({ signal }) => getMissions(client, signal) });
  if (query.isLoading) return <Skeleton className="h-20 w-full rounded-2xl" />;
  const now = Date.now();
  const missions = query.isError || query.isPaused ? [] : (query.data ?? []);
  const mission = nextMission(missions, now);
  const claimCount = missions.filter((item) => isMissionClaimable(item, now)).length;
  const claim = claimCount > 0 || (!!mission && isMissionClaimable(mission, now));
  const detail = query.isError || query.isPaused ? t('home.missionsUnavailable')
    : mission ? mission.title : missions.length ? t('home.seeMissions') : t('rewards.noMissions');
  return (
    <AnimatedPressable accessibilityRole="button" accessibilityHint={t('home.seeMissions')}
      onPress={() => {
        if (onPress) {
          onPress();
        } else {
          router.push({ pathname: APP_ROUTES.progress, params: { view: 'rewards' } });
        }
      }}
      className={claim
        ? 'min-h-14 flex-row items-center gap-3 rounded-2xl border border-primary/40 bg-primary-subtle/35 px-3.5 py-3'
        : 'min-h-14 flex-row items-center gap-3 rounded-2xl border border-border/70 bg-surface px-3.5 py-3'}>
      <View className={claim
        ? 'h-9 w-9 items-center justify-center rounded-xl bg-primary-subtle'
        : 'h-9 w-9 items-center justify-center rounded-xl bg-muted'}>
        <Icon icon={claim ? Gift : Target} size={20} tone={claim ? 'primary' : 'foreground'} />
      </View>
      <View className="min-w-0 flex-1 gap-0.5">
        <View className="flex-row flex-wrap items-center justify-between gap-x-2">
          <Text className="font-semibold">{t('rewards.missions')}</Text>
          {claimCount > 0 ? (
            <Text variant="eyebrow" className="text-primary" numeric>
              {t('rewards.ready', { count: claimCount })}
            </Text>
          ) : mission ? (
            <Text variant="eyebrow" className={claim ? 'text-accent' : 'text-muted-foreground'} numeric>
              {claim ? t('home.readyReward') : t('rewards.targetProgress', { progress: mission.progress, target: mission.target })}
            </Text>
          ) : null}
        </View>
        <Text variant="caption" numberOfLines={2}>{detail}</Text>
      </View>
      <Icon icon={ChevronRight} size="inline" tone="muted" />
    </AnimatedPressable>
  );
}

export function DailyWord({ pack, day }: { pack?: StudyPackDetail; day: number }) {
  const { t } = useTranslation(['mobile', 'common']);
  const pick = dailyUnit(pack?.units ?? [], day);
  const focused = useIsFocused();
  const query = useVocabularyUnit(pick?.unit.id ?? null, pack?.pack.accessMode === 'PUBLIC' ? 'preview' : 'study');
  const access = useStudyAccess(query.data, { subscribed: focused });
  if (!pick || !pack) return null;
  if (query.isLoading) return <Skeleton className="h-36 w-full" />;
  if (query.isError || query.isPaused) return <View className="gap-1">
    <Text variant="caption">{t('home.wordUnavailable')}</Text>
    <Button variant="outline" onPress={() => void query.refetch()}>{t('common:actions.retry')}</Button>
  </View>;
  const unit = query.data;
  if (!unit || unit.id !== pick.unit.id || unit.packId !== pack.pack.id) return null;
  if (unit.accessMode !== pack.pack.accessMode || unit.requiredFeatureKey !== pack.pack.requiredFeatureKey) return null;
  if (access.blocked) return null;
  const entry = dailyEntry(unit.entries, pick.round);
  return entry ? <WordCard key={`${day}:${entry.id}`} entry={entry} unitId={unit.id} /> : null;
}

function WordCard({ entry, unitId }: { entry: StudyEntry; unitId: string }) {
  const { t, i18n } = useTranslation('mobile');
  const router = useRouter();
  const [revealed, setRevealed] = useState(false);
  const { fontScale } = useWindowDimensions();
  const content = entry.content;
  const sense = content.senses.find(item => item.meaningVi?.trim() || item.definitionEn?.trim());
  const pronunciation = [sense?.pos, content.ipaUs || content.ipaUk].filter(Boolean).join(' · ');
  const stack = fontScale >= 1.3;
  return (
    <View className="gap-2 overflow-hidden rounded-2xl border border-border/70 bg-accent-subtle px-4 pt-4 dark:bg-surface-elevated">
      <View className={stack ? 'gap-2' : 'flex-row items-start gap-2'}>
        <View className={stack ? 'gap-1' : 'min-w-0 flex-1 gap-1'}>
          <Text variant="eyebrow" className="text-accent-subtle-foreground"
            accessibilityRole="header">{t('home.todayWord')}</Text>
          <Text className="text-foreground" style={{
            fontFamily: Platform.select({ ios: 'Georgia', default: 'serif' }),
            fontSize: entry.term.length > 14 ? 28 : 38, lineHeight: 46, fontStyle: 'italic',
          }}>{entry.term}</Text>
          {pronunciation ? <Text className="text-sm text-accent-subtle-foreground">{pronunciation}</Text> : null}
        </View>
        {fontScale < 1.15 && entry.term.length <= 9 ? (
          <View className="mr-1 rotate-6 items-center justify-center border border-dashed border-accent p-1">
            <Mascot mood="writing" size="md" />
          </View>
        ) : null}
      </View>
      {revealed ? <View accessibilityLiveRegion="polite" className="gap-1 py-1">
        <Text className="font-semibold">{primaryMeaning(sense, i18n.resolvedLanguage ?? 'vi')}</Text>
        {content.examples?.[0] ? <Text className="text-sm">{content.examples[0]}</Text> : null}
      </View> : null}
      <View className={stack ? 'border-t border-accent/30' : 'flex-row flex-wrap items-center justify-between gap-x-2 border-t border-accent/30'}>
        <Button variant="ghost" className="justify-start px-0" accessibilityState={{ expanded: revealed }}
          rightIcon={<Icon icon={revealed ? ChevronUp : ChevronDown} size="inline" />}
          onPress={() => setRevealed(value => !value)}>{t(revealed ? 'home.hideMeaning' : 'home.reveal')}</Button>
        <Button variant="ghost" className="justify-start px-0" labelClassName="text-accent-subtle-foreground"
          rightIcon={<Icon icon={ArrowUpRight} size="inline" tone="accent" />}
          onPress={() => router.push(buildVocabularyEntryRoute(unitId, entry.id))}>{t('home.openWord')}</Button>
      </View>
    </View>
  );
}
