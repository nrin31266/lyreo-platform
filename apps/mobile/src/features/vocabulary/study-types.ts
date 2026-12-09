export const STANDARD_PRACTICE_MODES = ['CHOOSE_MEANING', 'CHOOSE_WORD', 'LETTER_SCRAMBLE', 'MISSING_LETTERS', 'LISTEN_WRITE', 'CONTEXT_CLOZE'] as const;
export type StandardPracticeMode = typeof STANDARD_PRACTICE_MODES[number];
export const PRACTICE_MODES = ['GUESS_WORD', ...STANDARD_PRACTICE_MODES, 'MIXED'] as const;
export type PracticeMode = typeof PRACTICE_MODES[number];
export type ModeAvailability = Record<PracticeMode, number>;
export type StudyPack = {
  id: string; titleEn: string; titleVi: string | null; unitCount: number; entryCount: number; completedEntries: number;
  accessMode: 'PUBLIC' | 'FEATURE'; requiredFeatureKey: string | null; locked: boolean; lockReason: string | null;
  coverImageId: string | null; coverUrl: string | null;
};
export type StudyUnit = { id: string; position: number; level: string; title: string; entryCount: number; completedEntries: number; revision: number };
export type CatalogAttribution = { sourceUrl: string | null; licenseUrl: string | null; attribution: string | null; changes: string | null; licenseText: string | null };
export type StudyPackDetail = { pack: StudyPack; units: StudyUnit[]; modeAvailability: ModeAvailability; attribution: CatalogAttribution | null };
export type StudySense = { pos: string; definitionEn: string | null; meaningVi: string | null };
export type StudyContent = {
  ipaUk: string | null; ipaUs: string | null; senses: StudySense[]; examples: string[]; examplesVi: (string | null)[] | null;
  collocations: string[]; collocationsVi: (string | null)[] | null; family: string[]; synonyms: string[]; antonyms: string[];
  needsReview: boolean | null; contextNotes: { pos: string | null; meaningVi: string | null; sourceGroupIds?: string[] }[] | null;
};
export type StudyEntry = {
  id: string; position: number; term: string; revision: number; content: StudyContent; progressStatus: string;
  imageId: string | null; ukAudioId: string | null; usAudioId: string | null; exampleAudioId: string | null; secondExampleAudioId: string | null;
  imageUrl: string | null; ukAudioUrl: string | null; usAudioUrl: string | null; exampleAudioUrl: string | null; secondExampleAudioUrl: string | null;
};
export type StudyUnitDetail = StudyUnit & { packId: string; modeAvailability: ModeAvailability; entries: StudyEntry[]; attribution: CatalogAttribution | null; accessMode: 'PUBLIC' | 'FEATURE'; requiredFeatureKey: string | null };
export type EntryMediaSlot = 'image' | 'ukAudio' | 'usAudio' | 'exampleAudio' | 'secondExampleAudio';
export type EntryAudioSlot = Exclude<EntryMediaSlot, 'image'>;

export type VocabularyStudyScope = { unitId: string; packId?: string } | { packId: string; unitId?: never };
export type VocabularyPracticeLaunch = VocabularyStudyScope & { mode: PracticeMode; modes?: Exclude<PracticeMode, 'MIXED'>[]; entryIds?: string[]; limit?: number; curriculumContext?: import('@/navigation/routes').CurriculumContext };
export type VocabularyFlashcardLaunch = VocabularyStudyScope & { scope: 'DUE_AND_NEW' | 'ALL'; limit: number; autoStart?: boolean };
