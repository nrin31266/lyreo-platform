import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { HomeTopBar } from '@/components/navigation/home-top-bar';
import { TabBarItem, tabItems } from '@/components/navigation/modern-tab-bar';
import { Card } from '@/components/ui/card';
import { SectionHeader } from '@/components/ui/section-header';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { ProgressSummary } from '@/features/progress/progress-summary';

export function NavigationPreview() {
  const { t } = useTranslation('mobile');
  const [plan, setPlan] = useState<'free' | 'plus'>('plus');
  const [unread, setUnread] = useState(true);
  const [activeStreak, setActiveStreak] = useState(true);
  const [selectedTab, setSelectedTab] = useState<(typeof tabItems)[number]['name']>('index');

  return (
    <>
      <Card className="gap-3">
        <SectionHeader title={t('ui.homeBarPreview')} />
        <View className="rounded-lg bg-background px-3 py-2">
          <HomeTopBar learningContext="TOEIC · B1" avatar={{ name: 'Gia Huy', preset: 'RED_PANDA', plus: plan === 'plus' }} />
        </View>
        <SegmentedControl
          accessibilityLabel={t('ui.avatarTitle')}
          value={plan}
          onValueChange={setPlan}
          options={[
            { value: 'free', label: t('tabs.planFree') },
            { value: 'plus', label: t('entitlement.badges.plus') },
          ]}
        />
      </Card>
      <Card className="gap-3">
        <SectionHeader title={t('ui.tabBarPreview')} />
        <View role="tablist" className="flex-row rounded-full border border-border bg-surface p-1">
          {tabItems.map(({ name, icon, label }) => {
            const hasUnread = name === 'notifications' && unread;
            return (
              <TabBarItem
                key={name}
                icon={icon}
                label={t(label)}
                selected={selectedTab === name}
                unread={hasUnread}
                accessibilityLabel={hasUnread ? t('notifications.unreadLabel', { count: 2 }) : undefined}
                onPress={() => setSelectedTab(name)}
              />
            );
          })}
        </View>
        <View className="min-h-12 flex-row items-center justify-between gap-2">
          <Text className="flex-1">{t('ui.unreadPreview')}</Text>
          <Switch accessibilityLabel={t('ui.unreadPreview')} value={unread} onValueChange={setUnread} />
        </View>
      </Card>
      <View className="gap-2">
        <SectionHeader title={t('ui.progressSummaryPreview')} />
        <ProgressSummary summary={{ currentStreak: activeStreak ? 7 : 0, diamondBalance: 125, level: 4 }} />
        <View className="min-h-12 flex-row items-center justify-between gap-2">
          <Text className="flex-1">{t('ui.activeStreakPreview')}</Text>
          <Switch accessibilityLabel={t('ui.activeStreakPreview')} value={activeStreak} onValueChange={setActiveStreak} />
        </View>
      </View>
    </>
  );
}
