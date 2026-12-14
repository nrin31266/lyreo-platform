import {
  BookOpenText, Check, ChevronDown, ChevronRight, CirclePlay, ClipboardCheck,
  CornerDownRight, Layers, ListChecks, Lock, SpellCheck,
} from 'lucide-react-native';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import type { CurriculumItem, PathDetail } from './curriculum-api';
import { canLaunchCurriculumItem } from './curriculum-launcher';

const typeIcons = {
  LESSON: BookOpenText,
  VOCABULARY_REVIEW: Layers,
  GRAMMAR_PRACTICE: SpellCheck,
  TOEIC_DRILL: ListChecks,
  TOEIC_TEST: ClipboardCheck,
};

export function pathStages(path: PathDetail, nextId: string | undefined, expanded: Record<string, boolean>) {
  return path.sections.filter(section => section.items.length > 0).map((section, index) => {
    const required = section.items.filter(item => item.required);
    const completed = required.filter(item => item.progressStatus === 'COMPLETED').length;
    const current = section.items.some(item => item.id === nextId);
    // Keep the learner's choice. A fresh active path opens at the next stage;
    // a preview shows its full outline without pretending to know unlocks.
    const open = expanded[section.id] ?? (!nextId || current);
    return {
      key: section.id, title: section.title, number: index + 1, current, open,
      required: required.length, completed, optional: section.items.length - required.length,
      data: open ? section.items : [],
    };
  });
}

type Stage = ReturnType<typeof pathStages>[number];

export function StageHeader({ stage, enrolled, onToggle }: {
  stage: Stage; enrolled: boolean; onToggle: (id: string) => void;
}) {
  const { t } = useTranslation('mobile');
  const count = [
    t('curriculum.stage', { number: stage.number }),
    stage.required > 0 ? enrolled
      ? t('curriculum.progress', { completed: stage.completed, total: stage.required })
      : t('curriculum.requiredCount', { count: stage.required }) : null,
    stage.optional > 0 ? t('curriculum.optionalCount', { count: stage.optional }) : null,
  ].filter(Boolean).join(' · ');
  return (
    <AnimatedPressable className="min-h-12 flex-row items-center gap-3 border-t border-border py-3"
      accessibilityRole="button" accessibilityState={{ expanded: stage.open }}
      accessibilityLabel={`${stage.title}. ${count}`} onPress={() => onToggle(stage.key)}>
      <View className="min-w-0 flex-1 gap-1">
        <Text variant="h3" className={stage.current ? 'text-primary' : undefined}>{stage.title}</Text>
        <Text variant="caption" numeric>{count}</Text>
      </View>
      <Icon icon={stage.open ? ChevronDown : ChevronRight} tone="muted" />
    </AnimatedPressable>
  );
}

type NodeState = 'preview' | 'locked' | 'done' | 'ready' | 'practice' | 'waiting';

export function nodeState(path: PathDetail, item: CurriculumItem): NodeState {
  if (path.locked) return 'locked';
  // Core returns LOCKED placeholders for the whole tree before enrollment.
  if (!path.enrollmentStatus) return 'preview';
  if (item.progressStatus === 'COMPLETED') return 'done';
  if (!canLaunchCurriculumItem(path, item)) return 'waiting';
  return path.enrollmentStatus === 'COMPLETED' ? 'practice' : 'ready';
}

export const CurriculumNode = memo(function CurriculumNode({ item, state, current, first, last, busy, onLaunch }: {
  item: CurriculumItem;
  state: NodeState;
  current: boolean;
  first: boolean;
  last: boolean;
  busy: 'idle' | 'launching' | 'blocked';
  onLaunch: (id: string) => void;
}) {
  const { t } = useTranslation('mobile');
  const actionable = state === 'ready' || state === 'practice';
  const enabled = actionable && busy === 'idle';
  const locked = state === 'locked' || state === 'waiting';
  const done = state === 'done';
  const type = item.config.activityType
    ? t(`lessons.activities.${item.config.activityType}`) : t(`curriculum.types.${item.contentType}`);
  const status = busy === 'launching' ? t('curriculum.opening')
    : state === 'practice' ? t('curriculum.extraPractice') : state === 'waiting' ? t('curriculum.sequenceLock')
    : state === 'preview' || state === 'locked' ? null : t(`curriculum.itemStatus.${item.progressStatus}`);
  const details = [
    item.contentTitle ? type : null,
    t(item.required ? 'curriculum.required' : 'curriculum.optional'),
    status,
  ].filter(Boolean).join(' · ');
  return (
    <AnimatedPressable
      accessibilityRole={actionable ? 'button' : 'text'}
      accessibilityLabel={`${item.contentTitle || type}. ${details}`}
      accessibilityState={{ disabled: !enabled, selected: current, busy: busy === 'launching' }}
      disabled={!enabled}
      onPress={() => onLaunch(item.id)}
      className="min-h-16 flex-row items-center"
    >
      <View className="w-8 self-stretch items-center">
        <View className={cn('w-px flex-1', !first && 'bg-border')} />
        <Icon icon={!item.required ? CornerDownRight : done ? Check : locked ? Lock : typeIcons[item.contentType]}
          tone={done ? 'success' : current ? 'primary' : 'muted'} />
        <View className={cn('w-px flex-1', !last && 'bg-border')} />
      </View>
      <View className={cn('min-w-0 flex-1 flex-row items-center gap-2 rounded-md px-2 py-2.5',
        current && 'bg-primary-subtle', !item.required && 'ml-3')}>
        <View className="min-w-0 flex-1 gap-1">
          <Text className={cn('font-semibold', locked && 'text-muted-foreground',
            current && 'text-primary-subtle-foreground')}>{item.contentTitle || type}</Text>
          <Text variant="caption" className={current ? 'text-primary-subtle-foreground' : done ? 'text-success' : undefined}>
            {details}
          </Text>
        </View>
        {actionable ? <Icon icon={current ? CirclePlay : ChevronRight} tone="primary" /> : null}
      </View>
    </AnimatedPressable>
  );
});
