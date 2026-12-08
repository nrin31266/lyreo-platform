import {
  BookCheck,
  CheckCircle2,
  Headphones,
  HelpCircle,
  Keyboard,
  ListChecks,
  Shuffle,
  Sparkles,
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
    tone: 'accent',
    bgClass: 'bg-accent-subtle',
  },
  CHOOSE_MEANING: {
    mode: 'CHOOSE_MEANING',
    icon: ListChecks,
    tone: 'info',
    bgClass: 'bg-info-subtle',
  },
  CHOOSE_WORD: {
    mode: 'CHOOSE_WORD',
    icon: CheckCircle2,
    tone: 'success',
    bgClass: 'bg-success-subtle',
  },
  LETTER_SCRAMBLE: {
    mode: 'LETTER_SCRAMBLE',
    icon: Sparkles,
    tone: 'warning',
    bgClass: 'bg-warning-subtle',
  },
  MISSING_LETTERS: {
    mode: 'MISSING_LETTERS',
    icon: Type,
    tone: 'primary',
    bgClass: 'bg-primary-subtle',
  },
  LISTEN_WRITE: {
    mode: 'LISTEN_WRITE',
    icon: Headphones,
    tone: 'info',
    bgClass: 'bg-info-subtle',
  },
  CONTEXT_CLOZE: {
    mode: 'CONTEXT_CLOZE',
    icon: Keyboard,
    tone: 'success',
    bgClass: 'bg-success-subtle',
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
