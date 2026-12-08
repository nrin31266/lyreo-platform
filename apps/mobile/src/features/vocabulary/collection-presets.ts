import {
  BookMarked,
  Briefcase,
  Compass,
  Heart,
  Sprout,
  Star,
  type LucideIcon,
} from 'lucide-react-native';
import type { IconTone } from '@/components/ui/icon';
import type { CollectionCoverPreset } from './collections-types';

export type PresetStyle = {
  key: CollectionCoverPreset;
  icon: LucideIcon;
  tone: IconTone;
  bgClass: string;
  textClass: string;
};

export const COLLECTION_PRESETS: readonly PresetStyle[] = [
  {
    key: 'BLUE_BOOK',
    icon: BookMarked,
    tone: 'primary',
    bgClass: 'bg-primary-subtle',
    textClass: 'text-primary-subtle-foreground',
  },
  {
    key: 'AMBER_STAR',
    icon: Star,
    tone: 'accent',
    bgClass: 'bg-accent-subtle',
    textClass: 'text-accent-subtle-foreground',
  },
  {
    key: 'EMERALD_LEAF',
    icon: Sprout,
    tone: 'success',
    bgClass: 'bg-success-subtle',
    textClass: 'text-success-subtle-foreground',
  },
  {
    key: 'SKY_GLOBE',
    icon: Compass,
    tone: 'info',
    bgClass: 'bg-info-subtle',
    textClass: 'text-info-subtle-foreground',
  },
  {
    key: 'ORANGE_FLAME',
    icon: Briefcase,
    tone: 'warning',
    bgClass: 'bg-warning-subtle',
    textClass: 'text-warning-subtle-foreground',
  },
  {
    key: 'RED_HEART',
    icon: Heart,
    tone: 'destructive',
    bgClass: 'bg-destructive-subtle',
    textClass: 'text-destructive-subtle-foreground',
  },
] as const;

export function resolveCollectionPreset(raw?: string | null): PresetStyle {
  return COLLECTION_PRESETS.find((preset) => preset.key === raw) ?? COLLECTION_PRESETS[0];
}
