import type { ApiClient } from '@/api/client';
export type ShadowingConstraints = { maxDurationSeconds: number; maxUploadBytes: number; expiresAt?: string; [key: string]: unknown };
export type ShadowingAccepted = { attemptId: string; status: string };
export type ShadowingView = { attemptId: string; status: string; overallScore?: number; serverScore?: number; expiresAt?: string; words?: Array<{ surface: string; score: number; ipa?: string }>; [key: string]: unknown };
export const constraintsPath = (l: string, a: string, s: string, r: number) => `/api/v1/lessons/${l}/activities/${a}/shadowing/sentences/${s}/constraints?revision=${r}`;
export const submitPath = (l: string, a: string, s: string, r: number) => `/api/v1/lessons/${l}/activities/${a}/shadowing/sentences/${s}/attempts?revision=${r}`;
export function submitShadowing(client: ApiClient, path: string, file: File, key: string, signal?: AbortSignal) { const form = new FormData(); form.append('audio', file, file.name || 'shadowing.webm'); return client.upload<ShadowingAccepted>(path, form, { idempotencyKey: key, signal, timeoutMs: 60000 }); }
export const pollShadowing = (client: ApiClient, id: string, signal?: AbortSignal) => client.request<ShadowingView>(`/api/v1/shadowing-attempts/${id}`, { signal });
export const cancelShadowing = (client: ApiClient, id: string) => client.request<void>(`/api/v1/shadowing-attempts/${id}/cancel`, { method: 'POST' });
