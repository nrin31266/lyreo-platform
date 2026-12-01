export type LexiconEntryType = 'WORD' | 'PHRASE' | 'PHRASAL_VERB' | 'IDIOM' | 'COLLOCATION';
export type LexiconMatchType = 'EXACT_HEADWORD' | 'EXACT_FORM' | 'PREFIX_HEADWORD' | 'PREFIX_FORM';
export type ReadingMode = 'en-vi' | 'en-en';

export type LexiconSearchHit = {
  entryId: string;
  headword: string;
  entryType: LexiconEntryType;
  partsOfSpeech: string[];
  matchType: LexiconMatchType;
  matchedText: string;
};

export type LexiconSearchResponse = {
  results: LexiconSearchHit[];
  hasMore: boolean;
  sourceMetadataJson: string | null;
  licenseText: string | null;
};

export type LexiconItem = {
  id: string;
  partOfSpeech: string;
  posTitle: string;
  etymologyNumber: number | null;
  etymologyText: string | null;
  orderIndex: number;
};

export type LexiconSense = {
  id: string;
  itemId: string;
  position: number;
  partOfSpeech: string;
  definitionEn: string | null;
  translationVi: string | null;
  translationStatus: string;
  rawGlosses: string[];
  examples: Record<string, unknown>[];
  tags: string[];
  matchedQualifier: string | null;
  definitions: Record<string, string>;
  sourceContext: Record<string, unknown>;
};

export type LexiconRecording = {
  id: string;
  itemId: string | null;
  accent: string | null;
  ipa: string | null;
  audioFile: string | null;
  audioUrl: string | null;
  sourceUrl: string | null;
  tags: string[];
  assetId: string | null;
  audioEndpoint: string | null;
  pronunciationContext: Record<string, unknown>;
  regions: string[];
};

export type LexiconPlayback = {
  audioEndpoint: string;
  audioVersion: string;
  attribution: null | {
    title: string;
    author: string;
    credit: string;
    licenseName: string;
    licenseUrl: string;
    sourcePage: string;
    sourceRevision: string;
    modified: boolean;
  };
};

export type LexiconPronunciationVariant = {
  id: string;
  form: string;
  notation: string | null;
  notationSystem: string | null;
  usage: string | null;
  scopeStatus: string;
  partOfSpeech: string | null;
  regions: string[];
  recordings: LexiconRecording[];
};

export type LexiconEntry = {
  id: string;
  headwordId: string;
  canonicalForm: string;
  normalizedForm: string;
  type: LexiconEntryType;
  language: string;
  readingModes: ReadingMode[];
  sourceMetadataJson: string | null;
  licenseText: string | null;
  items: LexiconItem[];
  forms: { id: string; itemId: string; form: string; normalizedForm: string; tags: string[] }[];
  senses: LexiconSense[];
  pronunciations: LexiconRecording[];
  pronunciationVariants: LexiconPronunciationVariant[];
  translations: {
    id: string;
    itemId: string | null;
    senseId: string | null;
    wordVi: string;
    source: string;
    sourceScope: string;
    sourceSenseQualifier: string | null;
    linkStatus: string;
    unlinkedReason: string | null;
    tags: string[];
    sourcePos: string | null;
  }[];
};
