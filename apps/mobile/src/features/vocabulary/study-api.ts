import type { ApiClient } from '@/api/client';
import type { StudyPack, StudyPackDetail, StudyUnitDetail } from './study-types';

export const getVocabularyPacks = (client: ApiClient, signal?: AbortSignal) => client.request<StudyPack[]>('/api/v1/vocabulary/packs', { signal });
export const getVocabularyPack = (client: ApiClient, id: string, signal?: AbortSignal) => client.request<StudyPackDetail>(`/api/v1/vocabulary/packs/${encodeURIComponent(id)}`, { signal });
export const getVocabularyUnit = (client: ApiClient, id: string, signal?: AbortSignal) => client.request<StudyUnitDetail>(`/api/v1/vocabulary/units/${encodeURIComponent(id)}`, { signal });
