import { useCallback, useEffect, useState } from 'react';
import { registerPurgeHandler } from '@/api/purge-registry';
import type { DisplayTiming } from '@/features/preferences/api';
import type { DictationHintLevel, LessonActivityType, StudyDisplayPreferences } from './types';

export const LESSON_MODE_SETTINGS_STORAGE_KEY = 'lyreo:lesson-mode-settings:v1';

type StorageDriver = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
};

const memoryFallback = new Map<string, string>();

function resolveStorage(): StorageDriver {
  try {
    // Lazy-load so Node logic tests (tsx --test) and unmocked Jest runs work cleanly.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('@react-native-async-storage/async-storage') as {
      default?: StorageDriver;
    } & Partial<StorageDriver>;
    const candidate = mod.default ?? mod;
    if (
      typeof candidate?.getItem === 'function'
      && typeof candidate?.setItem === 'function'
      && typeof candidate?.removeItem === 'function'
    ) {
      return candidate as StorageDriver;
    }
  } catch {
    // Fallback to in-memory storage when native AsyncStorage is unavailable.
  }
  return {
    async getItem(key) {
      return memoryFallback.get(key) ?? null;
    },
    async setItem(key, value) {
      memoryFallback.set(key, value);
    },
    async removeItem(key) {
      memoryFallback.delete(key);
    },
  };
}

export type WatchModeSettings = {
  autoNext: boolean;
  karaokeHighlighting: boolean;
  videoSubtitleOverlay: boolean;
  showTranslation: boolean;
  showIpa: boolean;
  thoughtGroups: boolean;
  showNotes: boolean;
  tapWordAction: 'lookup' | 'seek';
};

export type DictationModeSettings = {
  hintLevel: DictationHintLevel;
  wordPool: boolean;
  properNounHints: boolean;
  autoReplayOnCheck: boolean;
  karaokeHighlighting: boolean;
  translation: DisplayTiming;
  sentenceIpa: DisplayTiming;
  vocabularyNotes: DisplayTiming;
  grammarNotes: DisplayTiming;
};

export type ShadowingModeSettings = {
  recordingMode: 'tap' | 'hold';
  karaokeHighlighting: boolean;
  thoughtGroups: boolean;
  showIpa: boolean;
  showTranslation: boolean;
  showVocabularyNotes: boolean;
  showGrammarNotes: boolean;
};

export type AllLessonModeSettings = {
  WATCH: WatchModeSettings;
  DICTATION: DictationModeSettings;
  SHADOWING: ShadowingModeSettings;
};

export const DEFAULT_WATCH_SETTINGS: WatchModeSettings = {
  autoNext: true,
  karaokeHighlighting: true,
  videoSubtitleOverlay: true,
  showTranslation: true,
  showIpa: false,
  thoughtGroups: false,
  showNotes: true,
  tapWordAction: 'lookup',
};

export const DEFAULT_DICTATION_SETTINGS: DictationModeSettings = {
  hintLevel: 'NONE',
  wordPool: false,
  properNounHints: true,
  autoReplayOnCheck: false,
  karaokeHighlighting: true,
  translation: 'AFTER_ATTEMPT',
  sentenceIpa: 'OFF',
  vocabularyNotes: 'AFTER_ATTEMPT',
  grammarNotes: 'AFTER_ATTEMPT',
};

export const DEFAULT_SHADOWING_SETTINGS: ShadowingModeSettings = {
  recordingMode: 'tap',
  karaokeHighlighting: true,
  thoughtGroups: true,
  showIpa: true,
  showTranslation: true,
  showVocabularyNotes: true,
  showGrammarNotes: true,
};

export function createDefaultAllModeSettings(): AllLessonModeSettings {
  return {
    WATCH: { ...DEFAULT_WATCH_SETTINGS },
    DICTATION: { ...DEFAULT_DICTATION_SETTINGS },
    SHADOWING: { ...DEFAULT_SHADOWING_SETTINGS },
  };
}

const VALID_TIMINGS = new Set<DisplayTiming>(['OFF', 'TAP_TO_SHOW', 'AFTER_ATTEMPT', 'ALWAYS']);
const VALID_HINTS = new Set<DictationHintLevel>(['NONE', 'EASY', 'MEDIUM']);

function asBool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function asTiming(value: unknown, fallback: DisplayTiming): DisplayTiming {
  return typeof value === 'string' && VALID_TIMINGS.has(value as DisplayTiming)
    ? (value as DisplayTiming)
    : fallback;
}

export function mergeModeSettings(raw: unknown): AllLessonModeSettings {
  const defaults = createDefaultAllModeSettings();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Record<string, unknown>;
  const w = obj.WATCH && typeof obj.WATCH === 'object' ? (obj.WATCH as Record<string, unknown>) : {};
  const d = obj.DICTATION && typeof obj.DICTATION === 'object' ? (obj.DICTATION as Record<string, unknown>) : {};
  const s = obj.SHADOWING && typeof obj.SHADOWING === 'object' ? (obj.SHADOWING as Record<string, unknown>) : {};

  return {
    WATCH: {
      autoNext: asBool(w.autoNext, DEFAULT_WATCH_SETTINGS.autoNext),
      karaokeHighlighting: asBool(w.karaokeHighlighting, DEFAULT_WATCH_SETTINGS.karaokeHighlighting),
      videoSubtitleOverlay: asBool(w.videoSubtitleOverlay, DEFAULT_WATCH_SETTINGS.videoSubtitleOverlay),
      showTranslation: asBool(w.showTranslation, DEFAULT_WATCH_SETTINGS.showTranslation),
      showIpa: asBool(w.showIpa, DEFAULT_WATCH_SETTINGS.showIpa),
      thoughtGroups: asBool(w.thoughtGroups, DEFAULT_WATCH_SETTINGS.thoughtGroups),
      showNotes: asBool(w.showNotes, DEFAULT_WATCH_SETTINGS.showNotes),
      tapWordAction: w.tapWordAction === 'seek' ? 'seek' : 'lookup',
    },
    DICTATION: {
      hintLevel: typeof d.hintLevel === 'string' && VALID_HINTS.has(d.hintLevel as DictationHintLevel)
        ? (d.hintLevel as DictationHintLevel)
        : DEFAULT_DICTATION_SETTINGS.hintLevel,
      wordPool: asBool(d.wordPool, DEFAULT_DICTATION_SETTINGS.wordPool),
      properNounHints: asBool(d.properNounHints, DEFAULT_DICTATION_SETTINGS.properNounHints),
      autoReplayOnCheck: asBool(d.autoReplayOnCheck, DEFAULT_DICTATION_SETTINGS.autoReplayOnCheck),
      karaokeHighlighting: asBool(d.karaokeHighlighting, DEFAULT_DICTATION_SETTINGS.karaokeHighlighting),
      translation: asTiming(d.translation, DEFAULT_DICTATION_SETTINGS.translation),
      sentenceIpa: asTiming(d.sentenceIpa, DEFAULT_DICTATION_SETTINGS.sentenceIpa),
      vocabularyNotes: asTiming(d.vocabularyNotes, DEFAULT_DICTATION_SETTINGS.vocabularyNotes),
      grammarNotes: asTiming(d.grammarNotes, DEFAULT_DICTATION_SETTINGS.grammarNotes),
    },
    SHADOWING: {
      recordingMode: s.recordingMode === 'hold' ? 'hold' : 'tap',
      karaokeHighlighting: asBool(s.karaokeHighlighting, DEFAULT_SHADOWING_SETTINGS.karaokeHighlighting),
      thoughtGroups: asBool(s.thoughtGroups, DEFAULT_SHADOWING_SETTINGS.thoughtGroups),
      showIpa: asBool(s.showIpa, DEFAULT_SHADOWING_SETTINGS.showIpa),
      showTranslation: typeof s.showTranslation === 'boolean'
        ? s.showTranslation
        : s.translation === 'OFF'
          ? false
          : DEFAULT_SHADOWING_SETTINGS.showTranslation,
      showVocabularyNotes: typeof s.showVocabularyNotes === 'boolean'
        ? s.showVocabularyNotes
        : s.vocabularyNotes === 'OFF'
          ? false
          : DEFAULT_SHADOWING_SETTINGS.showVocabularyNotes,
      showGrammarNotes: typeof s.showGrammarNotes === 'boolean'
        ? s.showGrammarNotes
        : s.grammarNotes === 'OFF'
          ? false
          : DEFAULT_SHADOWING_SETTINGS.showGrammarNotes,
    },
  };
}

let cachedSettings: AllLessonModeSettings = createDefaultAllModeSettings();
let hydrated = false;
let hydrationPromise: Promise<AllLessonModeSettings> | null = null;
const listeners = new Set<(snapshot: AllLessonModeSettings) => void>();

function notifyListeners(snapshot: AllLessonModeSettings) {
  for (const listener of listeners) {
    try {
      listener(snapshot);
    } catch {
      // Keep remaining subscribers isolated.
    }
  }
}

export async function loadLessonModeSettings(force = false): Promise<AllLessonModeSettings> {
  if (hydrated && !force) return cachedSettings;
  if (hydrationPromise && !force) return hydrationPromise;
  hydrationPromise = (async () => {
    try {
      const raw = await resolveStorage().getItem(LESSON_MODE_SETTINGS_STORAGE_KEY);
      if (raw) {
        cachedSettings = mergeModeSettings(JSON.parse(raw));
      } else {
        cachedSettings = createDefaultAllModeSettings();
      }
    } catch {
      cachedSettings = createDefaultAllModeSettings();
    }
    hydrated = true;
    notifyListeners(cachedSettings);
    return cachedSettings;
  })().finally(() => {
    hydrationPromise = null;
  });
  return hydrationPromise;
}

export async function saveLessonModeSettings<M extends LessonActivityType>(
  mode: M,
  patch: Partial<AllLessonModeSettings[M]>,
): Promise<AllLessonModeSettings> {
  const next: AllLessonModeSettings = {
    ...cachedSettings,
    [mode]: {
      ...cachedSettings[mode],
      ...patch,
    },
  };
  cachedSettings = next;
  hydrated = true;
  notifyListeners(next);
  try {
    await resolveStorage().setItem(LESSON_MODE_SETTINGS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Best-effort persistence; in-memory state remains authoritative for session.
  }
  return next;
}

export async function resetModeSettings(mode: LessonActivityType): Promise<AllLessonModeSettings> {
  const defaults = createDefaultAllModeSettings();
  return saveLessonModeSettings(mode, defaults[mode]);
}

export async function clearLessonModeSettings(): Promise<void> {
  cachedSettings = createDefaultAllModeSettings();
  hydrated = false;
  hydrationPromise = null;
  notifyListeners(cachedSettings);
  try {
    await resolveStorage().removeItem(LESSON_MODE_SETTINGS_STORAGE_KEY);
  } catch {
    // Safe no-op during purge.
  }
}

registerPurgeHandler('lesson-mode-settings', clearLessonModeSettings);

export function toStudyDisplayPreferences(
  mode: 'DICTATION' | 'SHADOWING',
  settings: AllLessonModeSettings[typeof mode],
): StudyDisplayPreferences {
  if (mode === 'DICTATION') {
    const d = settings as DictationModeSettings;
    return {
      thoughtGroups: false,
      karaokeHighlighting: d.karaokeHighlighting,
      translation: d.translation,
      sentenceIpa: d.sentenceIpa,
      vocabularyNotes: d.vocabularyNotes,
      grammarNotes: d.grammarNotes,
    };
  }
  const s = settings as ShadowingModeSettings;
  return {
    thoughtGroups: s.thoughtGroups,
    karaokeHighlighting: s.karaokeHighlighting,
    // Shadowing renders IPA & translation inline in the top prompt panel directly via settings.showIpa / settings.showTranslation.
    translation: 'OFF',
    sentenceIpa: 'OFF',
    vocabularyNotes: s.showVocabularyNotes ? 'ALWAYS' : 'OFF',
    grammarNotes: s.showGrammarNotes ? 'ALWAYS' : 'OFF',
  };
}

export function useLessonModeSettings<M extends LessonActivityType>(mode: M): {
  settings: AllLessonModeSettings[M];
  allSettings: AllLessonModeSettings;
  loaded: boolean;
  patchSettings: (patch: Partial<AllLessonModeSettings[M]>) => void;
  resetSettings: () => void;
} {
  const [snapshot, setSnapshot] = useState<AllLessonModeSettings>(() => cachedSettings);
  const [loaded, setLoaded] = useState<boolean>(hydrated);

  useEffect(() => {
    listeners.add(setSnapshot);
    if (!hydrated) {
      void loadLessonModeSettings().then((resolved) => {
        setSnapshot(resolved);
        setLoaded(true);
      });
    } else {
      setSnapshot(cachedSettings);
      setLoaded(true);
    }
    return () => {
      listeners.delete(setSnapshot);
    };
  }, []);

  const patchSettings = useCallback(
    (patch: Partial<AllLessonModeSettings[M]>) => {
      void saveLessonModeSettings(mode, patch);
    },
    [mode],
  );

  const resetSettings = useCallback(() => {
    void resetModeSettings(mode);
  }, [mode]);

  return {
    settings: snapshot[mode],
    allSettings: snapshot,
    loaded,
    patchSettings,
    resetSettings,
  };
}
