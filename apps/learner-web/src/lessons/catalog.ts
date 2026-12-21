import type { LessonCategory } from './types';

export const levelOptions = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
export const sourceOptions = ['AUDIO_TEXT', 'AUDIO', 'TEXT', 'YOUTUBE'] as const;
export const activityOptions = ['WATCH', 'DICTATION', 'SHADOWING'] as const;
export const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
export const filterKeys = ['cefr', 'sourceType', 'categoryId', 'channelId', 'activity'] as const;
export type Filter = typeof filterKeys[number];
const keys = [...filterKeys, 'q', 'page', 'view', 'tab'] as const;
type CatalogKey = typeof keys[number];
export type Update = Partial<Record<CatalogKey, string>>;

export function categoryName(value: LessonCategory, language: string) {
  return value.translations?.[language.split('-')[0]]?.trim() || value.name;
}

export function parseCatalog(params: URLSearchParams) {
  const normalized = new URLSearchParams();
  for (const key of keys) {
    const values = params.getAll(key);
    if (values.length > 1) return null;
    const value = values[0]?.trim();
    if (value) normalized.set(key, value);
  }
  for (const [key, options] of Object.entries({
    cefr: levelOptions, sourceType: sourceOptions, activity: activityOptions, view: ['grid','list'], tab: ['explore','mine'],
  })) {
    const value = normalized.get(key);
    if (value && !(options as readonly string[]).includes(value)) return null;
  }
  const category = normalized.get('categoryId');
  const page = normalized.get('page') ?? '1';
  if ((category && !uuid.test(category)) || !/^[1-9]\d{0,5}$/.test(page) || Number(page) > 100001 ||
      (normalized.get('q')?.length ?? 0) > 200 || (normalized.get('channelId')?.length ?? 0) > 128) return null;
  const filters = new URLSearchParams();
  for (const key of filterKeys) {
    const value = normalized.get(key);
    if (value) filters.set(key, value);
  }
  const query = new URLSearchParams(filters);
  const term = normalized.get('q') ?? '';
  if (term) query.set('q', term);
  return {
    params: normalized, filters, term, page: Number(page) - 1, query: query.toString(),
    mine: normalized.get('tab') === 'mine', list: normalized.get('view') === 'list',
  };
}

export type Catalog = NonNullable<ReturnType<typeof parseCatalog>>;

export function updateCatalog(current: Catalog, patch: Update) {
  const next = new URLSearchParams(current.params);
  if ([...filterKeys, 'q' as const].some(key => key in patch)) next.delete('page');
  for (const [key, value] of Object.entries(patch)) {
    if (value) next.set(key, value);
    else next.delete(key);
  }
  return next;
}

export function loadFavorite(key: string) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? parseCatalog(new URLSearchParams(raw))?.filters.toString() ?? '' : '';
  } catch { return ''; }
}
