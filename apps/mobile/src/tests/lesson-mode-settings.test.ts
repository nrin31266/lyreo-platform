import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_DICTATION_SETTINGS,
  DEFAULT_SHADOWING_SETTINGS,
  DEFAULT_WATCH_SETTINGS,
  LESSON_MODE_SETTINGS_STORAGE_KEY,
  clearLessonModeSettings,
  createDefaultAllModeSettings,
  loadLessonModeSettings,
  mergeModeSettings,
  resetModeSettings,
  saveLessonModeSettings,
  toStudyDisplayPreferences,
} from '../features/lessons/lesson-mode-settings-store';

test('lesson-mode-settings provides distinct defaults per mode and isolates edits', async () => {
  await clearLessonModeSettings();

  const defaults = createDefaultAllModeSettings();
  assert.equal(defaults.WATCH.autoNext, true);
  assert.equal(defaults.WATCH.karaokeHighlighting, true);
  assert.equal(defaults.WATCH.thoughtGroups, false);
  assert.equal(defaults.WATCH.showNotes, true);
  assert.equal(defaults.DICTATION.wordPool, false);
  assert.equal(defaults.DICTATION.hintLevel, 'NONE');
  assert.equal(defaults.DICTATION.translation, 'AFTER_ATTEMPT');
  assert.equal(defaults.SHADOWING.recordingMode, 'tap');
  assert.equal(defaults.SHADOWING.showIpa, true);
  assert.equal(defaults.SHADOWING.thoughtGroups, true);
  assert.equal(defaults.SHADOWING.showTranslation, true);
  assert.equal(defaults.SHADOWING.showVocabularyNotes, true);
  assert.equal(defaults.SHADOWING.showGrammarNotes, true);

  // Updating WATCH leaves DICTATION and SHADOWING untouched.
  const afterWatch = await saveLessonModeSettings('WATCH', { autoNext: false, showIpa: true, showNotes: false });
  assert.equal(afterWatch.WATCH.autoNext, false);
  assert.equal(afterWatch.WATCH.showIpa, true);
  assert.equal(afterWatch.WATCH.showNotes, false);
  assert.deepEqual(afterWatch.DICTATION, DEFAULT_DICTATION_SETTINGS);
  assert.deepEqual(afterWatch.SHADOWING, DEFAULT_SHADOWING_SETTINGS);

  // Updating SHADOWING recordingMode does not affect WATCH or DICTATION.
  const afterShadowing = await saveLessonModeSettings('SHADOWING', {
    recordingMode: 'hold',
    showIpa: false,
    showTranslation: false,
  });
  assert.equal(afterShadowing.SHADOWING.recordingMode, 'hold');
  assert.equal(afterShadowing.SHADOWING.showIpa, false);
  assert.equal(afterShadowing.SHADOWING.showTranslation, false);
  assert.equal(afterShadowing.WATCH.autoNext, false);

  // Resetting a single mode restores only that mode's defaults.
  const afterResetWatch = await resetModeSettings('WATCH');
  assert.deepEqual(afterResetWatch.WATCH, DEFAULT_WATCH_SETTINGS);
  assert.equal(afterResetWatch.SHADOWING.recordingMode, 'hold');

  // Mapping to StudyDisplayPreferences respects mode semantics.
  const dictationDisplay = toStudyDisplayPreferences('DICTATION', afterResetWatch.DICTATION);
  assert.equal(dictationDisplay.thoughtGroups, false);
  assert.equal(dictationDisplay.translation, 'AFTER_ATTEMPT');
  const shadowingDisplay = toStudyDisplayPreferences('SHADOWING', {
    ...DEFAULT_SHADOWING_SETTINGS,
    showIpa: true,
    showVocabularyNotes: true,
    showGrammarNotes: false,
  });
  assert.equal(shadowingDisplay.sentenceIpa, 'OFF');
  assert.equal(shadowingDisplay.translation, 'OFF');
  assert.equal(shadowingDisplay.vocabularyNotes, 'ALWAYS');
  assert.equal(shadowingDisplay.grammarNotes, 'OFF');
  assert.equal(shadowingDisplay.thoughtGroups, true);

  // Sanitizes corrupted payloads and migrates legacy Shadowing timing strings gracefully.
  const sanitized = mergeModeSettings({
    WATCH: { autoNext: 'yes', tapWordAction: 'seek', showNotes: false },
    DICTATION: { hintLevel: 'INVALID', wordPool: true },
    SHADOWING: {
      recordingMode: 'hold',
      translation: 'OFF',
      vocabularyNotes: 'TAP_TO_SHOW',
      grammarNotes: 'OFF',
    },
  });
  assert.equal(sanitized.WATCH.autoNext, true);
  assert.equal(sanitized.WATCH.tapWordAction, 'seek');
  assert.equal(sanitized.WATCH.showNotes, false);
  assert.equal(sanitized.DICTATION.hintLevel, 'NONE');
  assert.equal(sanitized.DICTATION.wordPool, true);
  assert.equal(sanitized.SHADOWING.recordingMode, 'hold');
  assert.equal(sanitized.SHADOWING.showTranslation, false);
  assert.equal(sanitized.SHADOWING.showVocabularyNotes, true);
  assert.equal(sanitized.SHADOWING.showGrammarNotes, false);

  assert.equal(LESSON_MODE_SETTINGS_STORAGE_KEY, 'lyreo:lesson-mode-settings:v1');
  const loaded = await loadLessonModeSettings();
  assert.ok(loaded.WATCH && loaded.DICTATION && loaded.SHADOWING);
});
