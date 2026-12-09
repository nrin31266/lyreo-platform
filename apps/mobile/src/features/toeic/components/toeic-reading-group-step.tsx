import { Columns2, Eraser, FileText, Highlighter, ListChecks, PanelTopOpen, Rows2 } from 'lucide-react-native';
import { type Dispatch, type SetStateAction, useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { useSafeThemeColors } from '@/components/ui/use-safe-theme';
import type { AssessmentGroupView } from '@/features/assessment/assessment-types';
import { layout } from '@/theme/primitives';
import { handleHighlightTokenTap, type HighlightSpan } from '../toeic-highlight';
import type { ToeicStep } from '../toeic-types';
import { ToeicHtmlPassage } from './toeic-html-passage';
import { ToeicImageViewer } from './toeic-image-viewer';
import { ToeicQuestionList, ToeicScrollableQuestions, type ToeicQuestionControls } from './toeic-question';

type GapMarkers = NonNullable<React.ComponentProps<typeof ToeicHtmlPassage>['gaps']>;
export const PASSAGE_FONT_SIZES = [12, 14, 16, 19, 22] as const;
export const DEFAULT_PASSAGE_FONT_STEP = 1;

export function usePassageControls(
  externalFontStep?: number,
  onExternalFontStepChange?: Dispatch<SetStateAction<number>>,
) {
  const [documentIndex, setDocumentIndex] = useState(0);
  const [internalFontStep, setInternalFontStep] = useState(DEFAULT_PASSAGE_FONT_STEP);
  const fontStep = externalFontStep ?? internalFontStep;
  const setFontStep = onExternalFontStepChange ?? setInternalFontStep;
  return { documentIndex, setDocumentIndex, fontStep, setFontStep };
}

export function ToeicPassageDocuments({
  group,
  sessionId,
  tools,
  gaps,
  flex = false,
  highlightsByDoc,
  onHighlightsChange,
}: {
  group: AssessmentGroupView;
  sessionId: string;
  tools: ReturnType<typeof usePassageControls>;
  gaps?: GapMarkers;
  flex?: boolean;
  highlightsByDoc?: Record<string, HighlightSpan[]>;
  onHighlightsChange?: (docKey: string, nextSpans: HighlightSpan[]) => void;
}) {
  const { t } = useTranslation('mobile');
  const colors = useSafeThemeColors();
  const { fontScale } = useWindowDimensions();
  const largeText = fontScale >= layout.largeTextScale;
  const { documentIndex, setDocumentIndex, fontStep, setFontStep } = tools;
  const fontSize = PASSAGE_FONT_SIZES[fontStep] ?? PASSAGE_FONT_SIZES[DEFAULT_PASSAGE_FONT_STEP];
  const images = group.media.filter(({ role }) => role === 'image');

  const [highlightActive, setHighlightActive] = useState(false);
  const [highlightAnchor, setHighlightAnchor] = useState<number | null>(null);
  const [localHighlights, setLocalHighlights] = useState<Record<string, HighlightSpan[]>>({});
  const effectiveHighlightsMap = highlightsByDoc ?? localHighlights;

  const docKeyFor = useCallback((idx: number) => `${group.id}:${idx}`, [group.id]);
  const currentDocKey = docKeyFor(documentIndex);
  const currentHighlights = effectiveHighlightsMap[currentDocKey] ?? [];

  const updateDocHighlights = useCallback(
    (docKey: string, nextSpans: HighlightSpan[]) => {
      if (onHighlightsChange) {
        onHighlightsChange(docKey, nextSpans);
      } else {
        setLocalHighlights((prev) => ({ ...prev, [docKey]: nextSpans }));
      }
    },
    [onHighlightsChange],
  );

  const handleTokenPress = useCallback(
    (docKey: string, tokenIndex: number) => {
      const existing = effectiveHighlightsMap[docKey] ?? [];
      const result = handleHighlightTokenTap(
        { spans: existing, anchor: highlightActive ? highlightAnchor : null },
        tokenIndex,
      );
      updateDocHighlights(docKey, result.spans);
      if (highlightActive) {
        setHighlightAnchor(result.anchor);
      }
    },
    [effectiveHighlightsMap, highlightActive, highlightAnchor, updateDocHighlights],
  );

  const useDirectFlexWebView = flex && images.length === 0;

  const renderDocumentBody = (html: string, idx: number, directFlex = false) => {
    const key = docKeyFor(idx);
    const spans = effectiveHighlightsMap[key];
    return (
      <>
        {html ? (
          <ToeicHtmlPassage
            html={html}
            part={group.part}
            fontSize={fontSize}
            gaps={gaps}
            highlightActive={highlightActive && idx === documentIndex}
            highlights={spans}
            highlightAnchor={idx === documentIndex ? highlightAnchor : null}
            onTokenPress={(tokenIndex) => handleTokenPress(key, tokenIndex)}
            onHighlightsChange={(nextSpans) => {
              setHighlightAnchor(null);
              updateDocHighlights(key, nextSpans);
            }}
            flex={directFlex}
          />
        ) : null}
        {images.map(({ assetId }) =>
          <ToeicImageViewer key={assetId} sessionId={sessionId} assetId={assetId} />)}
      </>
    );
  };

  const activeHtml = group.documents[documentIndex] ?? '';
  const floatToolsOverSingleDoc = flex && group.documents.length <= 1;

  const toolsCluster = (
    <View className="flex-row items-center gap-1.5">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('toeic.highlightToggle')}
        accessibilityState={{ selected: highlightActive }}
        onPress={() => {
          setHighlightActive((prev) => !prev);
          setHighlightAnchor(null);
        }}
        className="min-h-9 flex-row items-center gap-1 rounded-full border px-2.5"
        style={{
          borderColor: highlightActive ? colors.warning : colors.border,
          backgroundColor: highlightActive ? colors.warningSubtle : colors.surface,
        }}
      >
        <Icon icon={Highlighter} size={14} tone={highlightActive ? 'warning' : 'muted'} accessible={false} />
        {currentHighlights.length > 0 ? (
          <Text variant="micro" numeric className="font-bold text-foreground">
            {currentHighlights.length}
          </Text>
        ) : null}
      </Pressable>
      {currentHighlights.length > 0 ? (
        <IconButton
          accessibilityLabel={t('toeic.highlightClear')}
          variant="outline"
          size="sm"
          className="h-9 w-9 rounded-full bg-surface"
          icon={<Icon icon={Eraser} size={14} tone="muted" />}
          onPress={() => {
            setHighlightAnchor(null);
            updateDocHighlights(currentDocKey, []);
          }}
        />
      ) : null}
      <View className="flex-row items-center rounded-full border border-border bg-surface px-1">
        <Button variant="ghost" size="sm" className="min-h-9 min-w-9 px-1.5" hitSlop={4}
          accessibilityLabel={t('toeic.fontSmaller')}
          disabled={fontStep === 0} onPress={() => setFontStep((value) => Math.max(0, value - 1))}>A−</Button>
        <Text
          variant="micro"
          numeric
          accessibilityLabel={t('toeic.fontScaleStatus', { step: fontStep + 1, total: PASSAGE_FONT_SIZES.length })}
          className="min-w-7 text-center font-semibold text-muted-foreground"
        >
          {`${fontStep + 1}/${PASSAGE_FONT_SIZES.length}`}
        </Text>
        <Button variant="ghost" size="sm" className="min-h-9 min-w-9 px-1.5" hitSlop={4}
          accessibilityLabel={t('toeic.fontLarger')}
          disabled={fontStep === PASSAGE_FONT_SIZES.length - 1}
          onPress={() => setFontStep((value) => Math.min(PASSAGE_FONT_SIZES.length - 1, value + 1))}>A+</Button>
      </View>
    </View>
  );

  return <View className={flex ? 'min-h-0 flex-1 gap-1.5' : 'gap-1.5'}>
    {!floatToolsOverSingleDoc ? (
      <View className={largeText ? 'gap-1.5' : 'flex-row flex-wrap items-center justify-between gap-x-1.5 gap-y-1'}>
        {group.documents.length > 1 && <ScrollView horizontal showsHorizontalScrollIndicator={false}
          className={largeText ? undefined : 'min-w-28 flex-1'} contentContainerClassName="items-center gap-1.5">
          {group.documents.map((_html, index) => <Chip key={index}
            label={t('toeic.document', { number: index + 1 })} selected={index === documentIndex}
            onPress={() => {
              setHighlightAnchor(null);
              setDocumentIndex(index);
            }} />)}
        </ScrollView>}
        <View className="ml-auto">{toolsCluster}</View>
      </View>
    ) : null}
    {flex ? (
      group.documents.length > 1 ? (
        <View className="relative min-h-0 flex-1">
          {group.documents.map((html, index) => {
            const active = index === documentIndex;
            return (
              <View
                key={index}
                pointerEvents={active ? 'auto' : 'none'}
                accessibilityElementsHidden={!active}
                importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
                style={[StyleSheet.absoluteFill, { opacity: active ? 1 : 0, zIndex: active ? 1 : 0 }]}
              >
                {useDirectFlexWebView ? (
                  <View className="min-h-0 flex-1">
                    {renderDocumentBody(html, index, true)}
                  </View>
                ) : (
                  <ScrollView className="min-h-0 flex-1" contentContainerClassName="gap-3 pb-4" nestedScrollEnabled showsVerticalScrollIndicator={active}>
                    {renderDocumentBody(html, index, false)}
                  </ScrollView>
                )}
              </View>
            );
          })}
        </View>
      ) : useDirectFlexWebView ? (
        <View className="relative min-h-0 flex-1">
          {renderDocumentBody(activeHtml, documentIndex, true)}
          <View pointerEvents="box-none" className="absolute bottom-2 right-2 z-10" style={{ elevation: 4 }}>
            {toolsCluster}
          </View>
        </View>
      ) : (
        <View className="relative min-h-0 flex-1">
          <ScrollView className="min-h-0 flex-1" contentContainerClassName="gap-3 pb-14" nestedScrollEnabled>
            {renderDocumentBody(activeHtml, documentIndex, false)}
          </ScrollView>
          <View pointerEvents="box-none" className="absolute bottom-2 right-2 z-10" style={{ elevation: 4 }}>
            {toolsCluster}
          </View>
        </View>
      )
    ) : <View className="gap-3 pb-4">{renderDocumentBody(activeHtml, documentIndex, false)}</View>}
  </View>;
}

export function ToeicReadingGroupStep({
  step,
  controls,
  showQuestions,
  onShowQuestions,
  onJump,
  fontStep,
  onFontStepChange,
  highlightsByDoc,
  onHighlightsChange,
}: {
  step: ToeicStep & { group: AssessmentGroupView };
  controls: ToeicQuestionControls;
  showQuestions: boolean;
  onShowQuestions: (visible: boolean) => void;
  onJump: (id: string) => void;
  fontStep?: number;
  onFontStepChange?: Dispatch<SetStateAction<number>>;
  highlightsByDoc?: Record<string, HighlightSpan[]>;
  onHighlightsChange?: (docKey: string, nextSpans: HighlightSpan[]) => void;
}) {
  const { t } = useTranslation(['mobile', 'common']);
  const { width, fontScale } = useWindowDimensions();
  const [peek, setPeek] = useState<'passage' | 'questions'>();
  const [portraitSplit, setPortraitSplit] = useState(false);
  const tools = usePassageControls(fontStep, onFontStepChange);
  const answered = step.questions.filter((question) => Boolean(controls.answers[question.id])).length;
  const count = { answered, total: step.questions.length };
  const questionsLabel = t('toeic.questions', count);
  const first = step.questions[0]?.number;
  const last = step.questions.at(-1)?.number;
  const questionRange = first !== last ? t('toeic.questionRange', { first, last }) : undefined;
  const passageLabel = step.group.documents.length > 1
    ? t('toeic.passages', { count: step.group.documents.length }) : t('toeic.passage');
  const gaps = useMemo(() => {
    const map: GapMarkers = {};
    for (const question of step.questions) {
      if (question.gapNumber == null) continue;
      const selected = controls.answers[question.id];
      map[question.gapNumber] = {
        label: `[${question.gapNumber}${selected ? ` · ${selected}` : ''}]`,
        tone: selected || controls.currentId === question.id ? 'selected' : undefined,
        onPress: () => { setPeek(undefined); onJump(question.id); },
      };
    }
    return map;
  }, [controls.answers, controls.currentId, onJump, step.questions]);
  const documents = { group: step.group, sessionId: controls.sessionId, tools, gaps, highlightsByDoc, onHighlightsChange };
  const sharedImageIds = step.group.media.filter(({ role }) => role === 'image').map(({ assetId }) => assetId);

  if (width >= 768 && fontScale < layout.largeTextScale) {
    return <View className="flex-1 flex-row gap-4">
      <View className="flex-[55] border-r border-border pr-4">
        <ToeicPassageDocuments {...documents} flex />
      </View>
      <View className="flex-[45]">
        <ToeicScrollableQuestions questions={step.questions} controls={controls} sharedImageIds={sharedImageIds} compact />
      </View>
    </View>;
  }

  return <>
    <View className="flex-row items-center gap-1.5">
      <View className="flex-1">
        {!portraitSplit ? (
          <SegmentedControl value={showQuestions ? 'questions' : 'passage'}
            options={[{ value: 'passage', label: passageLabel }, { value: 'questions', label: questionsLabel }]}
            onValueChange={(value) => onShowQuestions(value === 'questions')} />
        ) : (
          <Text variant="caption" className="font-semibold text-foreground">
            {`${passageLabel} · ${questionsLabel}`}
          </Text>
        )}
      </View>
      <IconButton
        accessibilityLabel={t(portraitSplit ? 'toeic.tabView' : 'toeic.splitPane')}
        accessibilityState={{ selected: portraitSplit }}
        variant={portraitSplit ? 'outline' : 'ghost'}
        icon={<Icon icon={portraitSplit ? Rows2 : Columns2} tone={portraitSplit ? 'primary' : 'muted'} />}
        onPress={() => setPortraitSplit((value) => !value)}
      />
      {!portraitSplit ? (
        <IconButton accessibilityLabel={showQuestions ? t('toeic.peekPassage') : t('toeic.peekQuestions', count)}
          icon={<Icon icon={PanelTopOpen} tone="muted" />} onPress={() => setPeek(showQuestions ? 'passage' : 'questions')} />
      ) : null}
    </View>
    {portraitSplit ? (
      <View className="min-h-0 flex-1 gap-2">
        <View className="min-h-0 flex-[45] border-b border-border pb-2">
          <ToeicPassageDocuments {...documents} flex />
        </View>
        <View className="min-h-0 flex-[55]">
          {questionRange && <Text variant="caption" numeric className="pb-1">{questionRange}</Text>}
          <ToeicScrollableQuestions
            questions={step.questions}
            controls={controls}
            sharedImageIds={sharedImageIds}
            active
            compact
          />
        </View>
      </View>
    ) : (
    <>
    <View className="relative min-h-0 flex-1">
      <View
        pointerEvents={showQuestions ? 'none' : 'auto'}
        accessibilityElementsHidden={showQuestions}
        importantForAccessibility={showQuestions ? 'no-hide-descendants' : 'auto'}
        style={[StyleSheet.absoluteFill, { opacity: showQuestions ? 0 : 1, zIndex: showQuestions ? 0 : 1 }]}
      >
        <ToeicPassageDocuments {...documents} flex />
      </View>
      <View
        pointerEvents={showQuestions ? 'auto' : 'none'}
        accessibilityElementsHidden={!showQuestions}
        importantForAccessibility={!showQuestions ? 'no-hide-descendants' : 'auto'}
        style={[
          StyleSheet.absoluteFill,
          {
            opacity: showQuestions ? 1 : 0,
            zIndex: showQuestions ? 1 : 0,
            display: peek === 'questions' && !showQuestions ? 'none' : 'flex',
          },
        ]}
      >
        {questionRange && <Text variant="caption" numeric className="pb-1">{questionRange}</Text>}
        <ToeicScrollableQuestions
          questions={step.questions}
          controls={controls}
          sharedImageIds={sharedImageIds}
          active={showQuestions}
          compact
        />
      </View>
    </View>
    <View className="flex-row items-center gap-1.5 border-t border-border pt-1.5">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} className="min-w-0 flex-1"
        contentContainerClassName="items-center gap-1 pr-1">
        {step.questions.map((question) => {
          const active = controls.currentId === question.id;
          const selected = controls.answers[question.id];
          return (
            <Pressable
              key={question.id}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${t('toeic.question', { number: question.number })}${selected ? ` · ${selected}` : ''}`}
              onPress={() => onJump(question.id)}
              className={`min-h-8 flex-row items-center justify-center rounded-full border px-2 ${
                active ? 'border-primary bg-primary-subtle'
                  : selected ? 'border-success/40 bg-success-subtle'
                    : 'border-border bg-surface'
              }`}
            >
              <Text variant="micro" numeric className={`font-semibold ${
                active ? 'text-primary'
                  : selected ? 'text-success-subtle-foreground'
                    : 'text-foreground'
              }`}>
                {selected ? `${question.number}·${selected}` : String(question.number)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={showQuestions ? passageLabel : questionsLabel}
        onPress={() => onShowQuestions(!showQuestions)}
        className="min-h-9 shrink-0 flex-row items-center gap-1 rounded-full border border-primary/30 bg-primary-subtle px-2.5"
      >
        <Icon icon={showQuestions ? FileText : ListChecks} size={14} tone="primary" />
        <Text variant="micro" className="font-semibold text-primary">
          {showQuestions ? t('toeic.passage') : t('toeic.questions', count)}
        </Text>
      </Pressable>
    </View>
    </>
    )}
    <Sheet open={peek !== undefined} onClose={() => setPeek(undefined)}
      title={peek === 'questions' ? questionsLabel : passageLabel} closeLabel={t('common:actions.close')}>
      {peek === 'questions' ? <ToeicQuestionList questions={step.questions} controls={controls} sharedImageIds={sharedImageIds} compact />
        : <ToeicPassageDocuments {...documents} />}
    </Sheet>
  </>;
}
