import { ApiError } from '@/api/errors';
import type { AssessmentFeedback } from '@/features/assessment/assessment-types';
import type { AskAiContext } from '@/features/chat/ask-ai-trigger';
import type { FeatureAccess } from '@/features/entitlement/entitlement-model';
import type { GrammarCatalogItem, GrammarDifficultyLevel } from './grammar-types';

const BASE_QUESTION_COUNT_PRESETS = [5, 10, 20, 30, 50] as const;

export function grammarTitle(
  item: Pick<GrammarCatalogItem, 'title' | 'titleEn'>,
  locale: string,
): string {
  const vi = item.title?.trim() ?? '';
  const en = item.titleEn?.trim() ?? '';
  return locale.startsWith('vi') ? vi || en : en || vi;
}

export function grammarDescription(
  item: Pick<GrammarCatalogItem, 'description' | 'descriptionEn'>,
  locale: string,
): string | null {
  const vi = item.description?.trim() || null;
  const en = item.descriptionEn?.trim() || null;
  return locale.startsWith('vi') ? vi || en : en || vi;
}

export function difficultyLevelTitle(
  item: Pick<GrammarDifficultyLevel, 'nameVi' | 'nameEn'>,
  locale: string,
): string {
  return locale.startsWith('vi') ? item.nameVi || item.nameEn : item.nameEn || item.nameVi;
}

export function grammarQuestionCountPresets(availableCount: number): number[] {
  const maxAllowed = Math.min(50, Math.max(0, Math.floor(availableCount)));
  if (maxAllowed === 0) return [];
  const presets = BASE_QUESTION_COUNT_PRESETS.filter((count) => count <= maxAllowed);
  if (presets.length === 0 || !presets.includes(maxAllowed as (typeof BASE_QUESTION_COUNT_PRESETS)[number])) {
    return [...presets, maxAllowed].sort((a, b) => a - b);
  }
  return [...presets];
}

export function defaultGrammarQuestionCount(availableCount: number, preferred?: number): number {
  const presets = grammarQuestionCountPresets(availableCount);
  if (presets.length === 0) return 0;
  if (preferred !== undefined) {
    const capped = Math.min(50, Math.max(1, Math.round(preferred)));
    if (capped <= availableCount) return capped;
  }
  if (presets.includes(10)) return 10;
  return presets[presets.length - 1];
}

export function isGrammarCatalogLocked(
  item: Pick<GrammarCatalogItem, 'locked' | 'accessMode' | 'requiredFeatureKey'>,
  entitlements?: {
    isLoading: boolean;
    isError: boolean;
    getFeature: (key: string) => FeatureAccess | undefined;
  },
): boolean {
  if (item.locked) return true;
  if (item.accessMode !== 'FEATURE' || !entitlements) return false;
  if (entitlements.isLoading || entitlements.isError) return true;
  const feature = entitlements.getFeature(item.requiredFeatureKey ?? 'grammar.advanced');
  return !feature?.granted;
}

export function formatRemainingDraftWindow(expiresAt: string, nowMs = Date.now()): {
  expired: boolean;
  hours: number;
  minutes: number;
} {
  const target = Date.parse(expiresAt);
  if (Number.isNaN(target)) {
    return { expired: false, hours: 24, minutes: 0 };
  }
  const diffMs = target - nowMs;
  if (diffMs <= 0) {
    return { expired: true, hours: 0, minutes: 0 };
  }
  const totalMinutes = Math.ceil(diffMs / 60_000);
  return {
    expired: false,
    hours: Math.floor(totalMinutes / 60),
    minutes: totalMinutes % 60,
  };
}

export function grammarErrorKey(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 403) return 'grammar.errors.forbidden' as const;
    if (error.status === 404) return 'grammar.errors.notFound' as const;
    if (error.kind === 'rateLimited') return 'grammar.errors.rateLimited' as const;
    if (error.kind === 'network' || error.kind === 'timeout') return 'grammar.errors.network' as const;
    if (error.code === 'SESSION_EXPIRED') return 'assessment.errors.expired' as const;
  }
  return 'grammar.errors.load' as const;
}

export function buildGrammarAskAiContext(
  feedback: AssessmentFeedback,
  sessionTitle?: string,
): AskAiContext {
  const stem = feedback.content.title?.trim() ?? '';
  const optionsText = feedback.content.options
    .map((opt) => `${opt.key}. ${opt.text}`)
    .join(' | ');
  const excerpt = [stem, optionsText].filter(Boolean).join('\n');

  return {
    sourceType: 'grammar_question',
    sourceId: feedback.itemId,
    title: sessionTitle ?? stem,
    excerpt,
    metadata: {
      questionNumber: feedback.number,
      selectedOption: feedback.answer ?? undefined,
      correctOption: feedback.correctAnswer ?? undefined,
      difficultyLevel: feedback.content.difficultyLevel ?? undefined,
    },
  };
}
