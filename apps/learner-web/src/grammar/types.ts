export type GrammarCatalogItem = { id: string; kind: string; title: string; titleEn: string | null; description: string | null; questionCount: number; locked: boolean; lockReason: string | null };
export type GrammarCatalogPage = { items: GrammarCatalogItem[]; total: number; page: number; size: number; hasMore: boolean };
export type AssessmentOption = { key: string; text: string };
export type AssessmentQuestion = { id: string; itemId: string; number: number; text: string | null; options: AssessmentOption[] };
export type AssessmentSessionView = { id: string; revision: number; status: string; mode: string; title: string; questions: AssessmentQuestion[]; answers: Record<string, string>; result: unknown };
export type AssessmentFeedback = { correct: boolean; correctAnswer: string | null; explanationVi: string | null; translationVi: string | null };
export type AssessmentCheckResponse = { revision: number; feedback: AssessmentFeedback };
