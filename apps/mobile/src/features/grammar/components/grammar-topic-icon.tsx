import {
  Award,
  BarChart3,
  BookOpen,
  BookOpenCheck,
  Clock,
  FileText,
  GitBranch,
  Link,
  Lock,
  type LucideIcon,
  Palette,
  PenTool,
  RefreshCw,
  Shuffle,
  User,
  Zap,
} from 'lucide-react-native';
import { View } from 'react-native';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

const TOPIC_ICON_MAP: Readonly<Record<string, LucideIcon>> = {
  BookOpen,
  FileText,
  Clock,
  RefreshCw,
  Palette,
  Zap,
  User,
  BarChart: BarChart3,
  BarChart3,
  Link,
  GitBranch,
  PenTool,
  Shuffle,
  Award,
};

function LockCornerBadge() {
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      className="absolute -bottom-1 -right-1 h-5 w-5 items-center justify-center rounded-full border-2 border-background bg-surface-subtle"
    >
      <Icon
        icon={Lock}
        size={11}
        tone="warning"
        accessible={false}
        importantForAccessibility="no"
      />
    </View>
  );
}

/**
 * Calm two-tone topic tile: neutral slate for core grammar, soft primary tint for practice/exam sections.
 */
export function GrammarTopicIcon({
  iconName,
  accent = false,
  locked = false,
}: {
  iconName?: string | null;
  accent?: boolean;
  locked?: boolean;
}) {
  const IconComp = (iconName ? TOPIC_ICON_MAP[iconName] : undefined) ?? (accent ? Award : BookOpenCheck);

  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      className={cn(
        'relative h-10 w-10 shrink-0 items-center justify-center rounded-xl',
        accent ? 'bg-primary-subtle' : 'bg-surface-subtle',
      )}
    >
      <View className={locked ? 'opacity-65' : undefined}>
        <Icon
          icon={IconComp}
          size="control"
          tone={accent ? 'primary' : 'foreground'}
          accessible={false}
          importantForAccessibility="no"
        />
      </View>
      {locked ? <LockCornerBadge /> : null}
    </View>
  );
}

/**
 * Numbered lesson tile for grammar subtopics with quiet neutral surface framing.
 */
export function GrammarSubtopicTile({
  index,
  locked = false,
}: {
  index: number;
  difficultyLevel?: number | null;
  locked?: boolean;
}) {
  const label = String(index + 1).padStart(2, '0');

  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      className="relative h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-subtle"
    >
      <Text
        variant="subtitle"
        numeric
        className={cn('font-bold text-foreground', locked && 'opacity-65')}
      >
        {label}
      </Text>
      {locked ? <LockCornerBadge /> : null}
    </View>
  );
}

/**
 * Year-stamped exam tile for curated TOEIC / grammar banks.
 */
export function GrammarBankTile({
  year,
  locked = false,
}: {
  year?: number | null;
  locked?: boolean;
}) {
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      className="relative h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-subtle"
    >
      {year ? (
        <Text
          variant="caption"
          numeric
          className={cn('font-bold text-primary-subtle-foreground', locked && 'opacity-65')}
        >
          {year}
        </Text>
      ) : (
        <View className={locked ? 'opacity-65' : undefined}>
          <Icon
            icon={FileText}
            size="control"
            tone="primary"
            accessible={false}
            importantForAccessibility="no"
          />
        </View>
      )}
      {locked ? <LockCornerBadge /> : null}
    </View>
  );
}
