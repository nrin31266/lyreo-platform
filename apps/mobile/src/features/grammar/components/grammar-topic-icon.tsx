import {
  Award,
  BarChart3,
  BookOpenCheck,
  BookOpenText,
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
import { Icon, type IconTone } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

type TileToneSpec = {
  bg: string;
  fg: string;
  icon: IconTone;
};

const TONE_CLASSES: Readonly<Record<'primary' | 'info' | 'success' | 'accent' | 'warning' | 'destructive', TileToneSpec>> = {
  primary: { bg: 'bg-primary-subtle', fg: 'text-primary-subtle-foreground', icon: 'primary' },
  info: { bg: 'bg-info-subtle', fg: 'text-info-subtle-foreground', icon: 'info' },
  success: { bg: 'bg-success-subtle', fg: 'text-success-subtle-foreground', icon: 'success' },
  accent: { bg: 'bg-accent-subtle', fg: 'text-accent-subtle-foreground', icon: 'accent' },
  warning: { bg: 'bg-warning-subtle', fg: 'text-warning-subtle-foreground', icon: 'warning' },
  destructive: { bg: 'bg-destructive-subtle', fg: 'text-destructive-subtle-foreground', icon: 'destructive' },
};

const TOPIC_SPEC_MAP: Readonly<
  Record<string, { icon: LucideIcon; tone: keyof typeof TONE_CLASSES }>
> = {
  BookOpen: { icon: BookOpenText, tone: 'primary' },
  FileText: { icon: FileText, tone: 'info' },
  Clock: { icon: Clock, tone: 'info' },
  RefreshCw: { icon: RefreshCw, tone: 'success' },
  Palette: { icon: Palette, tone: 'accent' },
  Zap: { icon: Zap, tone: 'warning' },
  User: { icon: User, tone: 'info' },
  BarChart: { icon: BarChart3, tone: 'primary' },
  BarChart3: { icon: BarChart3, tone: 'primary' },
  Link: { icon: Link, tone: 'success' },
  GitBranch: { icon: GitBranch, tone: 'accent' },
  PenTool: { icon: PenTool, tone: 'success' },
  Shuffle: { icon: Shuffle, tone: 'primary' },
  Award: { icon: Award, tone: 'accent' },
};

const DIFFICULTY_TILE_TONES: Readonly<Record<number, keyof typeof TONE_CLASSES>> = {
  1: 'success',
  2: 'info',
  3: 'primary',
  4: 'warning',
  5: 'destructive',
};

function LockCornerBadge() {
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      className="absolute -bottom-1 -right-1 h-5 w-5 items-center justify-center rounded-full border-2 border-background bg-warning-subtle"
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
 * Multi-tone educational tile for grammar topics (Ocean Blue, Sky, Emerald, Amber, Orange).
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
  const mapped = iconName ? TOPIC_SPEC_MAP[iconName] : undefined;
  const IconComp = mapped?.icon ?? (accent ? Award : BookOpenCheck);
  const toneSpec = TONE_CLASSES[mapped?.tone ?? (accent ? 'accent' : 'primary')];

  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      className={cn(
        'relative h-10 w-10 shrink-0 items-center justify-center rounded-md',
        toneSpec.bg,
      )}
    >
      <View className={locked ? 'opacity-70' : undefined}>
        <Icon
          icon={IconComp}
          size="control"
          tone={toneSpec.icon}
          accessible={false}
          importantForAccessibility="no"
        />
      </View>
      {locked ? <LockCornerBadge /> : null}
    </View>
  );
}

/**
 * Numbered lesson tile for grammar subtopics, tinted by difficulty level for quick scanning.
 */
export function GrammarSubtopicTile({
  index,
  difficultyLevel,
  locked = false,
}: {
  index: number;
  difficultyLevel?: number | null;
  locked?: boolean;
}) {
  const toneKey =
    (typeof difficultyLevel === 'number' && DIFFICULTY_TILE_TONES[difficultyLevel]) || 'primary';
  const toneSpec = TONE_CLASSES[toneKey];
  const label = String(index + 1).padStart(2, '0');

  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      className={cn(
        'relative h-10 w-10 shrink-0 items-center justify-center rounded-md',
        toneSpec.bg,
      )}
    >
      <Text
        variant="subtitle"
        numeric
        className={cn('font-bold', toneSpec.fg, locked && 'opacity-70')}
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
  const toneSpec = TONE_CLASSES.accent;

  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      className={cn(
        'relative h-10 w-10 shrink-0 items-center justify-center rounded-md',
        toneSpec.bg,
      )}
    >
      {year ? (
        <Text
          variant="caption"
          numeric
          className={cn('font-bold', toneSpec.fg, locked && 'opacity-70')}
        >
          {year}
        </Text>
      ) : (
        <View className={locked ? 'opacity-70' : undefined}>
          <Icon
            icon={FileText}
            size="control"
            tone={toneSpec.icon}
            accessible={false}
            importantForAccessibility="no"
          />
        </View>
      )}
      {locked ? <LockCornerBadge /> : null}
    </View>
  );
}
