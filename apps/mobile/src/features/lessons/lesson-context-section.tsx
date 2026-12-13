import type { TFunction } from 'i18next';
import { Eye } from 'lucide-react-native';
import { memo, useMemo } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { formatTimeMs } from '@/media/types';
import { shouldShowContext } from './lesson-logic';
import type { LessonAnnotation, LessonSentence, StudyDisplayPreferences } from './types';

function normalizedDifferent(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  return a.trim().toLowerCase() !== b.trim().toLowerCase();
}

const IGNORED_RAW_ENUMS = new Set([
  'LEXICAL',
  'GRAMMAR',
  'VOCABULARY',
  'WORD',
  'GENERAL',
  'NOTE',
  'NORMAL',
  'LOW',
  'MEDIUM',
]);

const KNOWN_FRIENDLY_TAGS = new Set([
  'PHRASAL_VERB',
  'IDIOM',
  'COLLOCATION',
  'EXPRESSION',
  'SLANG',
  'USAGE',
  'PRONUNCIATION',
  'CULTURE',
  'CULTURAL',
  'TIP',
  'LEARNING_TIP',
  'HIGH',
  'CORE',
  'KEY',
]);

function isRawEnumToken(value: string): boolean {
  return /^[A-Z][A-Z0-9_]+$/.test(value);
}

/**
 * Translates backend annotation enums/kinds into natural learner copy and
 * hides raw internal enum codes so tokens like `LEXICAL` or `GRAMMAR` never leak to UI.
 */
export function localizeAnnotationTag(
  raw: string | null | undefined,
  t: TFunction<'mobile'>,
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const upper = trimmed.toUpperCase();
  if (IGNORED_RAW_ENUMS.has(upper)) return null;
  if (KNOWN_FRIENDLY_TAGS.has(upper)) {
    return t(`lessons.context.tags.${upper}` as 'lessons.context.tags.USAGE');
  }
  if (isRawEnumToken(trimmed)) return null;
  return trimmed;
}

function resolveGrammarHeading(
  annotation: LessonAnnotation,
  t: TFunction<'mobile'>,
): { heading: string; showSurfaceLead: boolean } {
  const rawLabel = annotation.label?.trim() ?? '';
  const surface = annotation.surface?.trim() ?? '';
  const labelIsRaw = !rawLabel || isRawEnumToken(rawLabel);

  if (labelIsRaw) {
    return {
      heading: surface || t('lessons.context.grammarShort'),
      showSurfaceLead: false,
    };
  }
  const showSurfaceLead = Boolean(surface && normalizedDifferent(surface, rawLabel));
  return {
    heading: rawLabel,
    showSurfaceLead,
  };
}

function EditorialFootnoteItems({
  sentence,
  onAnnotation,
}: {
  sentence: LessonSentence;
  onAnnotation: (annotation: LessonAnnotation) => void;
}) {
  const { t } = useTranslation('mobile');

  return (
    <>
      {sentence.vocabulary.map((annotation, index) => {
        const displayTerm = annotation.surface || annotation.label;
        const showCanonical = normalizedDifferent(annotation.canonicalForm, displayTerm);
        const tag = normalizedDifferent(annotation.label, displayTerm)
          ? localizeAnnotationTag(annotation.label, t)
          : localizeAnnotationTag(annotation.importance, t);
        const explanation = annotation.explanation?.trim() || t('lessons.context.tapToLookup');

        return (
          <Pressable
            key={`v-${annotation.tokenStart}-${index}-${displayTerm}`}
            accessibilityRole="button"
            accessibilityLabel={displayTerm}
            onPress={() => onAnnotation(annotation)}
            className="py-0.5 active:opacity-70"
          >
            <Text className="text-[12px] leading-[17px] text-muted-foreground">
              <Text className="text-[12px] font-semibold leading-[17px] text-foreground">
                {displayTerm}
              </Text>
              {showCanonical ? (
                <Text className="text-[12px] font-medium leading-[17px] text-primary">
                  {` → ${annotation.canonicalForm}`}
                </Text>
              ) : null}
              {tag ? (
                <Text className="text-[11px] font-medium leading-[17px] text-primary">
                  {` (${tag})`}
                </Text>
              ) : null}
              {` — ${explanation}`}
            </Text>
          </Pressable>
        );
      })}

      {sentence.grammar.map((annotation, index) => {
        const { heading, showSurfaceLead } = resolveGrammarHeading(annotation, t);
        const explanation = annotation.explanation?.trim();
        const grammarPrefix = !showSurfaceLead && (!annotation.label || isRawEnumToken(annotation.label.trim()))
          ? `${t('lessons.context.grammarShort')} · `
          : '';

        return (
          <Text
            key={`g-${annotation.tokenStart}-${index}`}
            className="py-0.5 text-[12px] leading-[17px] text-muted-foreground"
          >
            {grammarPrefix ? (
              <Text className="text-[11px] font-semibold leading-[17px] text-accent">
                {grammarPrefix}
              </Text>
            ) : null}
            {showSurfaceLead ? (
              <Text className="text-[12px] font-semibold leading-[17px] text-accent">
                {`${annotation.surface} · `}
              </Text>
            ) : null}
            <Text className="text-[12px] font-semibold leading-[17px] text-foreground">
              {heading}
            </Text>
            {explanation ? ` — ${explanation}` : null}
          </Text>
        );
      })}

      {sentence.notes.map((note, index) => {
        const noteTag = localizeAnnotationTag(note.kind, t);
        return (
          <Text
            key={`n-${note.tokenStart}-${index}`}
            className="py-0.5 text-[12px] leading-[17px] text-muted-foreground"
          >
            {noteTag ? (
              <Text className="text-[11px] font-semibold leading-[17px] text-foreground">
                {`${noteTag} · `}
              </Text>
            ) : null}
            {note.text}
          </Text>
        );
      })}
    </>
  );
}

/**
 * Mode 1A compact editorial footnote strip shown directly below Watch transcript sentences.
 * Uses a quiet 1px left hairline and single flowing `term — explanation` lines.
 */
export const InlineSentenceFootnotes = memo(function InlineSentenceFootnotes({
  sentence,
  onAnnotation,
}: {
  sentence: LessonSentence;
  onAnnotation: (annotation: LessonAnnotation) => void;
}) {
  const hasNotes =
    sentence.vocabulary.length > 0
    || sentence.grammar.length > 0
    || sentence.notes.length > 0;
  if (!hasNotes) return null;

  return (
    <View className="mt-1.5 gap-0.5 border-l border-border/70 pl-2.5">
      <EditorialFootnoteItems sentence={sentence} onAnnotation={onAnnotation} />
    </View>
  );
});

/**
 * Scrollable notes overview used inside Watch mode's Notes bottom sheet.
 * Skips empty-sentence placeholders whenever the lesson has notes and localizes all labels cleanly.
 */
export const LessonStudyNotesSheetContent = memo(function LessonStudyNotesSheetContent({
  activeSentence,
  sentences,
  onAnnotation,
}: {
  activeSentence: LessonSentence | null;
  sentences: readonly LessonSentence[];
  onAnnotation: (sentence: LessonSentence, annotation: LessonAnnotation) => void;
}) {
  const { t } = useTranslation('mobile');

  const notedSentences = useMemo(
    () =>
      sentences.filter(
        (item) => item.vocabulary.length > 0 || item.grammar.length > 0 || item.notes.length > 0,
      ),
    [sentences],
  );

  const totalNotes = useMemo(
    () =>
      notedSentences.reduce(
        (sum, item) => sum + item.vocabulary.length + item.grammar.length + item.notes.length,
        0,
      ),
    [notedSentences],
  );

  const orderedSentences = useMemo(() => {
    if (!activeSentence) return notedSentences;
    const activeMatch = notedSentences.find((item) => item.id === activeSentence.id);
    if (!activeMatch) return notedSentences;
    return [activeMatch, ...notedSentences.filter((item) => item.id !== activeSentence.id)];
  }, [activeSentence, notedSentences]);

  if (notedSentences.length === 0) {
    return (
      <View className="py-6">
        <Text className="text-center text-[13px] text-muted-foreground">
          {t('lessons.context.studyNotesEmpty')}
        </Text>
      </View>
    );
  }

  return (
    <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 420 }} contentContainerClassName="pb-4">
      <Text variant="micro" numeric className="pb-2 text-muted-foreground">
        {t('lessons.context.lessonNotesCount', { count: totalNotes })}
      </Text>

      {orderedSentences.map((item, idx) => {
        const isCurrent = item.id === activeSentence?.id;
        return (
          <View
            key={item.id}
            className={cn('gap-1.5 py-2.5', idx > 0 && 'border-t border-border/45')}
          >
            <View className="flex-row items-baseline gap-2">
              {item.audioStartMs != null ? (
                <Text
                  variant="micro"
                  numeric
                  className={cn(
                    'w-10 shrink-0 font-semibold',
                    isCurrent ? 'text-primary' : 'text-muted-foreground',
                  )}
                >
                  {formatTimeMs(item.audioStartMs)}
                </Text>
              ) : null}
              <Text className="flex-1 text-[13px] font-medium leading-[19px] text-foreground">
                {item.text}
              </Text>
            </View>

            <View className="gap-0.5 pl-12">
              <EditorialFootnoteItems
                sentence={item}
                onAnnotation={(annotation) => onAnnotation(item, annotation)}
              />
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
});

export const ContextSection = memo(function ContextSection({
  sentence,
  display,
  tapped,
  attemptedOverride,
  hideTranslation = false,
  onReveal,
  onAnnotation,
}: {
  sentence: LessonSentence;
  display: StudyDisplayPreferences;
  tapped: Set<string>;
  attemptedOverride?: boolean;
  hideTranslation?: boolean;
  onReveal: (key: string) => void;
  onAnnotation: (annotation: LessonAnnotation) => void;
}) {
  const { t } = useTranslation('mobile');
  const attempted = attemptedOverride ?? sentence.attempted;

  const layers = [
    {
      key: 'translation',
      label: t('lessons.context.translation'),
      timing: hideTranslation ? ('OFF' as const) : display.translation,
      value: sentence.translation,
    },
    {
      key: 'ipa',
      label: t('lessons.context.ipa'),
      timing: display.sentenceIpa,
      value: sentence.ipa,
    },
  ] as const;

  const vocabCount = sentence.vocabulary.length;
  const grammarCount = sentence.grammar.length + sentence.notes.length;

  const showVocab = vocabCount > 0 && display.vocabularyNotes !== 'OFF'
    && shouldShowContext(display.vocabularyNotes, { attempted, tapped: tapped.has('vocabulary') });
  const showVocabTap = vocabCount > 0 && !showVocab && display.vocabularyNotes === 'TAP_TO_SHOW';

  const showGrammar = grammarCount > 0 && display.grammarNotes !== 'OFF'
    && shouldShowContext(display.grammarNotes, { attempted, tapped: tapped.has('grammar') });
  const showGrammarTap = grammarCount > 0 && !showGrammar && display.grammarNotes === 'TAP_TO_SHOW';

  const visibleLayers = layers.filter((layer) => {
    if (!layer.value || layer.timing === 'OFF') return false;
    return shouldShowContext(layer.timing, { attempted, tapped: tapped.has(layer.key) });
  });
  const tapLayers = layers.filter((layer) => {
    if (!layer.value || layer.timing !== 'TAP_TO_SHOW') return false;
    return !shouldShowContext(layer.timing, { attempted, tapped: tapped.has(layer.key) });
  });

  const hasNotesPanel = showVocab || showGrammar;
  const hasVisiblePanel = visibleLayers.length > 0 || hasNotesPanel;

  return (
    <View className="gap-2">
      {hasVisiblePanel ? (
        <View className="rounded-xl border border-border/60 bg-surface px-3 py-2">
          {visibleLayers.map((layer, index) => (
            <View
              key={layer.key}
              className={cn('gap-0.5 py-1.5', index > 0 && 'border-t border-border/40')}
            >
              <Text className="px-0.5 text-[11px] font-semibold tracking-wide text-muted-foreground">
                {layer.label}
              </Text>
              <Text className="text-[13px] leading-[19px] text-foreground/90">{layer.value}</Text>
            </View>
          ))}

          {showVocab ? (
            <View className={cn('gap-0.5', visibleLayers.length > 0 && 'border-t border-border/40 pt-1.5')}>
              {showGrammar ? (
                <Text className="px-0.5 pt-0.5 text-[11px] font-semibold text-muted-foreground">
                  {t('lessons.context.vocabShort')}
                </Text>
              ) : null}
              <EditorialFootnoteItems
                sentence={{ ...sentence, grammar: [], notes: [] }}
                onAnnotation={onAnnotation}
              />
            </View>
          ) : null}

          {showGrammar ? (
            <View
              className={cn(
                'gap-0.5',
                (visibleLayers.length > 0 || showVocab) && 'mt-1.5 border-t border-border/40 pt-1.5',
              )}
            >
              {showVocab ? (
                <Text className="px-0.5 pt-0.5 text-[11px] font-semibold text-muted-foreground">
                  {t('lessons.context.grammarShort')}
                </Text>
              ) : null}
              <EditorialFootnoteItems
                sentence={{ ...sentence, vocabulary: [] }}
                onAnnotation={onAnnotation}
              />
            </View>
          ) : null}
        </View>
      ) : null}

      {tapLayers.map((layer) => (
        <Button
          key={layer.key}
          variant="ghost"
          size="sm"
          leftIcon={<Icon icon={Eye} size={15} />}
          onPress={() => onReveal(layer.key)}
        >
          {t('lessons.context.reveal', { layer: layer.label })}
        </Button>
      ))}

      {showVocabTap ? (
        <Button
          variant="ghost"
          size="sm"
          leftIcon={<Icon icon={Eye} size={15} />}
          onPress={() => onReveal('vocabulary')}
        >
          {t('lessons.context.reveal', { layer: t('lessons.context.vocabulary') })}
        </Button>
      ) : null}

      {showGrammarTap ? (
        <Button
          variant="ghost"
          size="sm"
          leftIcon={<Icon icon={Eye} size={15} />}
          onPress={() => onReveal('grammar')}
        >
          {t('lessons.context.reveal', { layer: t('lessons.context.grammar') })}
        </Button>
      ) : null}
    </View>
  );
});
