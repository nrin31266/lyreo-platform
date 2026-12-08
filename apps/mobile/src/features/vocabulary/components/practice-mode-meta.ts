import {
  ArrowLeftRight,
  BookCheck,
  CheckCircle2,
  Headphones,
  HelpCircle,
  Keyboard,
  ListChecks,
  Shuffle,
  Type,
  type LucideIcon,
} from 'lucide-react-native';
import type { IconTone } from '@/components/ui/icon';
import type { PracticeMode } from '../study-types';

export type PracticeModeMeta = {
  mode: PracticeMode;
  icon: LucideIcon;
  tone: IconTone;
  bgClass: string;
};

export const PRACTICE_MODE_META: Record<PracticeMode, PracticeModeMeta> = {
  MIXED: {
    mode: 'MIXED',
    icon: Shuffle,
    tone: 'primary',
    bgClass: 'bg-primary-subtle',
  },
  GUESS_WORD: {
    mode: 'GUESS_WORD',
    icon: HelpCircle,
    tone: 'foreground',
    bgClass: 'bg-surface-subtle',
  },
  CHOOSE_MEANING: {
    mode: 'CHOOSE_MEANING',
    icon: ListChecks,
    tone: 'foreground',
    bgClass: 'bg-surface-subtle',
  },
  CHOOSE_WORD: {
    mode: 'CHOOSE_WORD',
    icon: CheckCircle2,
    tone: 'foreground',
    bgClass: 'bg-surface-subtle',
  },
  LETTER_SCRAMBLE: {
    mode: 'LETTER_SCRAMBLE',
    icon: ArrowLeftRight,
    tone: 'foreground',
    bgClass: 'bg-surface-subtle',
  },
  MISSING_LETTERS: {
    mode: 'MISSING_LETTERS',
    icon: Type,
    tone: 'foreground',
    bgClass: 'bg-surface-subtle',
  },
  LISTEN_WRITE: {
    mode: 'LISTEN_WRITE',
    icon: Headphones,
    tone: 'foreground',
    bgClass: 'bg-surface-subtle',
  },
  CONTEXT_CLOZE: {
    mode: 'CONTEXT_CLOZE',
    icon: Keyboard,
    tone: 'foreground',
    bgClass: 'bg-surface-subtle',
  },
};

export const ORDERED_PRACTICE_MODES: readonly PracticeMode[] = [
  'MIXED',
  'GUESS_WORD',
  'CHOOSE_MEANING',
  'CHOOSE_WORD',
  'LETTER_SCRAMBLE',
  'MISSING_LETTERS',
  'LISTEN_WRITE',
  'CONTEXT_CLOZE',
] as const;

export const FLASHCARD_MODE_ICON = BookCheck;
