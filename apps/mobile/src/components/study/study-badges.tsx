import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Crown, Lock, SignalHigh, SignalLow, SignalMedium } from 'lucide-react-native';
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

export function AccessBadge({
  plan,
  locked = false,
  className,
}: {
  plan: 'FREE' | 'PLUS';
  locked?: boolean;
  className?: string;
}) {
  const { t } = useTranslation('mobile');
  if (plan === 'PLUS') {
    return (
      <Badge
        tone="plus"
        label={t('lessons.plus')}
        icon={<Icon icon={locked ? Lock : Crown} size={11} tone="warning" accessible={false} />}
        className={className}
      />
    );
  }
  if (locked) {
    return (
      <Badge
        tone="warning"
        accessibilityLabel={t('grammar.lockedLabel')}
        icon={<Icon icon={Lock} size={11} tone="warning" accessible={false} />}
        className={className}
      />
    );
  }
  return <Badge tone="outline" label={t('tabs.planFree')} className={className} />;
}

export function LockBadge({ label, className }: { label?: string; className?: string }) {
  return (
    <Badge
      tone="warning"
      label={label}
      icon={<Icon icon={Lock} size={11} tone="warning" accessible={false} />}
      className={className}
    />
  );
}

export function PartOfSpeechBadge({ pos, className }: { pos?: string | readonly string[] | null; className?: string }) {
  const { t } = useTranslation('mobile');
  const labels = partOfSpeechLabels(t, typeof pos === 'string' ? [pos] : pos ?? []);
  return labels.length ? <Badge label={labels.join(' · ')} tone="neutral" className={className} /> : null;
}

export function CefrBadge({ level, className }: { level?: string | null; className?: string }) {
  const normalized = level?.trim().toUpperCase();
  return normalized ? <Badge label={normalized} tone="primary" className={className} /> : null;
}

const difficultyTones = {
  BEGINNER: { tone: 'success', icon: SignalLow },
  INTERMEDIATE: { tone: 'warning', icon: SignalMedium },
  ADVANCED: { tone: 'destructive', icon: SignalHigh },
} as const;

export function DifficultyBadge({ difficulty, className }: { difficulty: keyof typeof difficultyTones; className?: string }) {
  const { t } = useTranslation('mobile');
  const { tone, icon } = difficultyTones[difficulty];
  return (
    <Badge
      label={t(`onboarding.difficulties.${difficulty}`)}
      tone={tone}
      icon={<Icon icon={icon} tone={tone} size={11} accessible={false} />}
      className={className}
    />
  );
}

export function PartOfSpeechList({ values }: { values: readonly string[] }) {
  const { t } = useTranslation('mobile');
  const labels = partOfSpeechLabels(t, values);
  return labels.length ? <Text variant="caption">{labels.join(' · ')}</Text> : null;
}
