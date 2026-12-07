import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { SignalHigh, SignalLow, SignalMedium } from 'lucide-react-native';
import { Badge } from '@/components/ui/badge';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';

const posAliases: Readonly<Record<string, string>> = {
  n: 'noun',
  v: 'verb',
  'giới': 'preposition',
  'giới từ': 'preposition',
  int: 'interjection',
  interj: 'interjection',
  phr: 'phrase',
  phrv: 'phrasalVerb',
  phrasalverb: 'phrasalVerb',
  'phr v': 'phrasalVerb',
  'phrasal-verb': 'phrasalVerb',
  'phrasal verb': 'phrasalVerb',
  aux: 'auxiliary',
};

export function partOfSpeechLabel(t: TFunction<'mobile'>, pos: string, fallback?: string) {
  const normalized = pos.trim().toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ');
  const key = Object.hasOwn(posAliases, normalized) ? posAliases[normalized] : normalized;
  return t(`lexicon.pos.${key}`, { defaultValue: fallback || pos });
}

export function partOfSpeechLabels(t: TFunction<'mobile'>, values: readonly string[]) {
  return [...new Set(values.filter(value => value.trim()).map(value => partOfSpeechLabel(t, value)))];
}

export function PartOfSpeechBadge({ pos, className }: { pos?: string | readonly string[] | null; className?: string }) {
  const { t } = useTranslation('mobile');
  const labels = partOfSpeechLabels(t, typeof pos === 'string' ? [pos] : pos ?? []);
  return labels.length ? <Badge label={labels.join(' · ')} className={className} /> : null;
}

export function CefrBadge({ level }: { level?: string | null }) {
  return level?.trim() ? <Badge label={level} tone="primary" /> : null;
}

const difficultyTones = {
  BEGINNER: { tone: 'success', icon: SignalLow, border: 'border-success/50' },
  INTERMEDIATE: { tone: 'info', icon: SignalMedium, border: 'border-info/50' },
  ADVANCED: { tone: 'warning', icon: SignalHigh, border: 'border-warning/50' },
} as const;

export function DifficultyBadge({ difficulty }: { difficulty: keyof typeof difficultyTones }) {
  const { t } = useTranslation('mobile');
  const { tone, icon, border } = difficultyTones[difficulty];
  return <Badge
    label={t(`onboarding.difficulties.${difficulty}`)}
    tone={tone}
    className={`border ${border}`}
    icon={<Icon icon={icon} tone={tone} size="inline" />}
  />;
}

export function PartOfSpeechList({ values }: { values: readonly string[] }) {
  const { t } = useTranslation('mobile');
  const labels = partOfSpeechLabels(t, values);
  return labels.length ? <Text variant="caption">{labels.join(' · ')}</Text> : null;
}
