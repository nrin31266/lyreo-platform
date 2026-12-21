import { useTranslation } from 'react-i18next';
import type { ApiClient } from '@/api/client';
import { useCosmetics, type Decoration } from './cosmetics';

export const decorationIcon: Record<Decoration, string> = {
  NONE: '', MATCHA: '🍃', MIDNIGHT: '✦', SAKURA: '🌸', TET: '🏮', MID_AUTUMN: '🌙', WINTER: '❄',
};
export function ProfileDecoration({ api, learnerId }: { api: ApiClient; learnerId: string }) {
  const { data } = useCosmetics(api, learnerId);
  const { t } = useTranslation();
  if (!data) return null;
  return <span className="ml-1 inline-flex gap-1 text-xs">
    {data.sticker !== 'NONE' && <span aria-hidden="true">{decorationIcon[data.sticker]}</span>}
    {data.title !== 'NONE' && <span>{t(`personalization.decorationTitles.${data.title}`)}</span>}
  </span>;
}
