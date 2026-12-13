import { ApiError } from '@/api/errors';
import type { AssessmentFeedback, AssessmentGroup } from '@/features/assessment/assessment-types';
import type { FeatureAccess } from '@/features/entitlement/entitlement-model';
import type { AskAiContext } from '@/features/chat/ask-ai-trigger';
import { reviewExcerpt } from '@/features/chat/study-excerpt';
import { parseToeicPassage, type PassageNode } from './toeic-html-parser';
import type { ToeicCatalogItem } from './toeic-types';

export const TOEIC_PARTS = [1, 2, 3, 4, 5, 6, 7] as const;

export function toeicPartKey(part: number) {
  return `toeic.parts.${TOEIC_PARTS.find((candidate) => candidate === part) ?? 1}` as const;
}

export function toeicModeKey(mode: string) {
  if (mode === 'FULL_TEST') return 'toeic.fullTest';
  if (mode === 'STUDY') return 'toeic.studyMode';
  return 'toeic.drill';
}

export function toeicMinutes(item: ToeicCatalogItem) {
  return Math.round(((item.listeningDurationSeconds ?? 0) + (item.readingDurationSeconds ?? 0)) / 60)
    || (item.type === 'FULL_TEST' ? 120 : 0);
}

export function isToeicCatalogLocked(item: ToeicCatalogItem) {
  return item.locked;
}

export function toeicCatalogAccess(item: ToeicCatalogItem): FeatureAccess {
  const reason = item.lockReason === 'QUOTA_EXCEEDED' || item.lockReason === 'FEATURE_UNAVAILABLE'
    ? item.lockReason : 'FEATURE_GRANT_REQUIRED';
  return {
    featureKey: item.requiredFeatureKey ?? 'toeic.full-access',
    granted: !item.locked, tier: 'FREE', limitType: null, limit: null,
    used: null, remaining: null, resetAt: null, lockReason: item.locked ? reason : null,
  };
}

export function toeicErrorKey(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === 'SESSION_EXPIRED' || error.status === 410) return 'toeic.expired';
    if (error.code === 'STALE_REVISION') return 'toeic.stale';
    if (error.kind === 'network' || error.kind === 'timeout') return 'toeic.offline';
    if (error.kind === 'rateLimited') return 'toeic.rateLimited';
  }
  return 'toeic.loadError';
}

// Only called on a Tutor press. Reuse the passage renderer’s allowlist rather
// than forwarding HTML, media URLs, or script/style contents to the model.
function readingEvidence(question: AssessmentFeedback, documents: string[]) {
  function plainText(nodes: PassageNode[]): string {
    return nodes.map(node => node.kind === 'element' ? plainText(node.children)
      : node.kind === 'text' ? node.text : String(node.number)).join(' ');
  }

  // Reserve room for each document in a multi-passage set. For a cloze,
  // include the sentence around this gap even when it is near the end.
  const perDocument = Math.floor(720 / Math.max(1, documents.length));
  return documents.map(html => {
    const text = plainText(parseToeicPassage(html)).replace(/\s+/g, ' ').trim();
    const marker = question.part === 6 ? text.indexOf('(' + (question.gapNumber ?? question.number) + ')') : -1;
    const start = Math.max(0, Math.min(marker - Math.floor(perDocument / 2), text.length - perDocument));
    return text.slice(start, start + perDocument);
  }).join('\n');
}

export function buildToeicAskAiContext(question: AssessmentFeedback, group: AssessmentGroup | undefined, title: string): AskAiContext {
  return {
    sourceType: 'toeic_question',
    sourceId: question.itemId,
    title,
    excerpt: reviewExcerpt(question, question.part >= 6 && group?.documents.length
      ? readingEvidence(question, group.documents) : group?.transcriptEn),
    promptHint: question.explanationVi ?? undefined,
    metadata: { part: question.part, number: question.number, selected: question.answer ?? undefined, correct: question.correctAnswer ?? undefined },
  };
}

export type ToeicCatalogAccessFilter = 'all' | 'free' | 'plus' | 'open';
export type ToeicCatalogYearFilter = number | 'other' | null;

export type ToeicCatalogSection = {
  key: string;
  year: number | null;
  titleKey: 'toeic.yearGroup' | 'toeic.fullTest' | 'toeic.drill' | 'toeic.otherTests';
  items: ToeicCatalogItem[];
};

export type ToeicCatalogRowEntry =
  | {
      kind: 'section';
      key: string;
      year: number | null;
      titleKey: ToeicCatalogSection['titleKey'];
      count: number;
      collapsed: boolean;
    }
  | {
      kind: 'item';
      key: string;
      item: ToeicCatalogItem;
      isFirst: boolean;
      isLast: boolean;
      hideYear: boolean;
    };

export function groupToeicCatalog(
  items: readonly ToeicCatalogItem[],
  options: {
    openIds: ReadonlySet<string>;
    access: ToeicCatalogAccessFilter;
    year: ToeicCatalogYearFilter;
    collapsedSections: ReadonlySet<string>;
  },
): {
  availableYears: number[];
  hasUnclassifiedYear: boolean;
  sections: ToeicCatalogSection[];
  rows: ToeicCatalogRowEntry[];
  filteredCount: number;
} {
  const yearSet = new Set<number>();
  let hasUnclassifiedYear = false;
  for (const item of items) {
    if (item.year != null) yearSet.add(item.year);
    else hasUnclassifiedYear = true;
  }
  const availableYears = [...yearSet].sort((a, b) => b - a);

  const filtered = items.filter((item) => {
    if (options.access === 'free' && item.accessMode !== 'PUBLIC') return false;
    if (options.access === 'plus' && item.accessMode !== 'FEATURE') return false;
    if (options.access === 'open' && !options.openIds.has(item.id)) return false;
    if (options.year === 'other' && item.year != null) return false;
    if (typeof options.year === 'number' && item.year !== options.year) return false;
    return true;
  });

  const byYear = new Map<number, ToeicCatalogItem[]>();
  const unclassified: ToeicCatalogItem[] = [];
  for (const item of filtered) {
    if (item.year != null) {
      const bucket = byYear.get(item.year);
      if (bucket) bucket.push(item);
      else byYear.set(item.year, [item]);
    } else {
      unclassified.push(item);
    }
  }

  const sections: ToeicCatalogSection[] = [];
  for (const yr of [...byYear.keys()].sort((a, b) => b - a)) {
    sections.push({
      key: `year-${yr}`,
      year: yr,
      titleKey: 'toeic.yearGroup',
      items: byYear.get(yr)!,
    });
  }

  if (unclassified.length > 0) {
    const full = unclassified.filter((item) => item.type === 'FULL_TEST');
    const drill = unclassified.filter((item) => item.type === 'DRILL');
    if (full.length > 0 && drill.length > 0) {
      sections.push({ key: 'other-full', year: null, titleKey: 'toeic.fullTest', items: full });
      sections.push({ key: 'other-drill', year: null, titleKey: 'toeic.drill', items: drill });
    } else {
      sections.push({ key: 'other', year: null, titleKey: 'toeic.otherTests', items: unclassified });
    }
  }

  const rows: ToeicCatalogRowEntry[] = [];
  for (const section of sections) {
    const collapsed = options.collapsedSections.has(section.key);
    rows.push({
      kind: 'section',
      key: section.key,
      year: section.year,
      titleKey: section.titleKey,
      count: section.items.length,
      collapsed,
    });
    if (!collapsed) {
      section.items.forEach((item, index) => {
        rows.push({
          kind: 'item',
          key: item.id,
          item,
          isFirst: index === 0,
          isLast: index === section.items.length - 1,
          hideYear: section.year != null,
        });
      });
    }
  }

  return {
    availableYears,
    hasUnclassifiedYear,
    sections,
    rows,
    filteredCount: filtered.length,
  };
}
