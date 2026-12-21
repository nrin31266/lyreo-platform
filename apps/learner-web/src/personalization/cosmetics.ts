import { useLayoutEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ApiClient } from '@/api/client';

export type Theme = 'DEFAULT' | 'OCEAN' | 'MATCHA' | 'MIDNIGHT' | 'SAKURA';
export type Decoration = 'NONE' | 'MATCHA' | 'MIDNIGHT' | 'SAKURA' | 'TET' | 'MID_AUTUMN' | 'WINTER';
export type Sound = 'OFF' | 'CHIME' | 'BELL';
export type Appearance = { theme: Theme; frame: Decoration; banner: Decoration; sticker: Decoration; title: Decoration; sound: Sound };
export type Favorite = { id: string; name: string; appearance: Appearance };
export type Cosmetic = Appearance & { oceanOwned: boolean; oceanRentalExpiresAt: string | null;
  oceanTrialExpiresAt: string | null; trialQuantity: number;
  trialHistory: { usedAt: string; expiresAt: string }[]; favorites: Favorite[];
};
export const cosmeticKey = (learnerId: string) => ['cosmetics', learnerId];
export function oceanAvailable(state: Cosmetic | undefined, now: number) {
  return !!state && (state.oceanOwned || Date.parse(state.oceanRentalExpiresAt ?? '') > now || Date.parse(state.oceanTrialExpiresAt ?? '') > now);
}
export function useCosmetics(api: ApiClient | null, learnerId: string | null) {
  return useQuery({ queryKey: cosmeticKey(learnerId ?? ''), enabled: !!api && !!learnerId,
    queryFn: ({ signal }) => api!.request<Cosmetic>('/api/v1/gamification/cosmetics', { signal }),
    staleTime: 0 });
}
export function useCosmeticTheme(api: ApiClient | null, learnerId: string | null) {
  const { data } = useCosmetics(api, learnerId);
  useLayoutEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const theme = data?.theme === 'OCEAN' && !oceanAvailable(data, Date.now()) ? 'DEFAULT' : data?.theme;
      if (learnerId && theme && theme !== 'DEFAULT') root.dataset.cosmetic = theme.toLowerCase();
      else delete root.dataset.cosmetic;
      for (const field of ['frame', 'banner', 'sticker', 'title', 'sound'] as const) {
        if (data?.[field] && data[field] !== 'NONE' && data[field] !== 'OFF') root.setAttribute(`data-cosmetic-${field}`, data[field].toLowerCase());
        else root.removeAttribute(`data-cosmetic-${field}`);
      }
    };
    apply();
    const expiry = Math.max(Date.parse(data?.oceanRentalExpiresAt ?? '') || 0, Date.parse(data?.oceanTrialExpiresAt ?? '') || 0);
    const timer = !data?.oceanOwned && expiry > Date.now() ? window.setTimeout(apply, expiry - Date.now() + 10) : undefined;
    window.addEventListener('focus', apply);
    return () => {
      window.removeEventListener('focus', apply);
      window.clearTimeout(timer);
      delete root.dataset.cosmetic;
      for (const field of ['frame', 'banner', 'sticker', 'title', 'sound']) root.removeAttribute(`data-cosmetic-${field}`);
    };
  }, [learnerId, data]);
}

export function CosmeticThemeSync({ api, learnerId }: { api: ApiClient; learnerId: string }) {
  useCosmeticTheme(api, learnerId);
  return null;
}
