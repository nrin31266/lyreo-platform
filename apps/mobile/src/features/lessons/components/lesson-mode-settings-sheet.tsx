import type { LucideIcon } from 'lucide-react-native';
import {
  BookOpenText,
  Captions,
  FileText,
  HelpCircle,
  Highlighter,
  Languages,
  LayoutGrid,
  ListVideo,
  RotateCcw,
  Split,
  Type,
} from 'lucide-react-native';
import { memo, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Sheet } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import type { DisplayTiming } from '@/features/preferences/api';
import { cn } from '@/lib/utils';
import {
  type DictationModeSettings,
  type ShadowingModeSettings,
  type WatchModeSettings,
  useLessonModeSettings,
} from '../lesson-mode-settings-store';
import type { DictationHintLevel, LessonActivityType } from '../types';

const TIMINGS: readonly DisplayTiming[] = ['OFF', 'TAP_TO_SHOW', 'AFTER_ATTEMPT', 'ALWAYS'];
const HINT_LEVELS: readonly DictationHintLevel[] = ['NONE', 'EASY', 'MEDIUM'];

function SettingToggleRow({
  icon,
  label,
  description,
  value,
  onChange,
  hasBorderTop = false,
}: {
  icon: LucideIcon;
  label: string;
  description?: string;
  value: boolean;
  onChange: (next: boolean) => void;
  hasBorderTop?: boolean;
}) {
  return (
    <View
      className={cn(
        'min-h-[50px] flex-row items-center gap-3 px-3.5 py-2.5',
        hasBorderTop && 'border-t border-border/45',
      )}
    >
      <Icon icon={icon} size={18} tone="muted" accessible={false} />
      <View className="min-w-0 flex-1 gap-0.5">
        <Text numberOfLines={2} className="text-sm font-medium text-foreground">
          {label}
        </Text>
        {description ? (
          <Text variant="micro" numberOfLines={2} className="text-muted-foreground">
            {description}
          </Text>
        ) : null}
      </View>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label} />
    </View>
  );
}

function InlinePillSelector<T extends string>({
  label,
  value,
  options,
  onChange,
  hasBorderTop = false,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (next: T) => void;
  hasBorderTop?: boolean;
}) {
  return (
    <View className={cn('gap-2 px-3.5 py-2.5', hasBorderTop && 'border-t border-border/45')}>
      <Text className="text-xs font-semibold text-muted-foreground">{label}</Text>
      <View className="flex-row items-center rounded-lg bg-muted p-1">
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => onChange(option.value)}
              className={cn(
                'min-h-8 flex-1 items-center justify-center rounded-md px-1.5 py-1 active:opacity-80',
                selected && 'bg-surface',
              )}
            >
              <Text
                numberOfLines={1}
                className={cn(
                  'text-[11px]',
                  selected ? 'font-bold text-primary' : 'font-medium text-muted-foreground',
                )}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function SectionGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="gap-1.5">
      <Text variant="caption" className="px-0.5 font-semibold text-muted-foreground">
        {title}
      </Text>
      <View className="overflow-hidden rounded-xl border border-border/80 bg-surface">
        {children}
      </View>
    </View>
  );
}

function WatchSettingsBody({
  settings,
  isYouTube,
  patch,
}: {
  settings: WatchModeSettings;
  isYouTube: boolean;
  patch: (next: Partial<WatchModeSettings>) => void;
}) {
  const { t } = useTranslation('mobile');
  return (
    <View className="gap-4 pb-2">
      <SectionGroup title={t('lessons.settings.sections.playback')}>
        <SettingToggleRow
          icon={ListVideo}
          label={t('lessons.watch.continuousPlayback')}
          description={t('lessons.settings.watch.autoNextDesc')}
          value={settings.autoNext}
          onChange={(next) => patch({ autoNext: next })}
        />
        <SettingToggleRow
          icon={Highlighter}
          label={t('lessons.display.karaoke')}
          description={t('lessons.settings.watch.karaokeDesc')}
          value={settings.karaokeHighlighting}
          onChange={(next) => patch({ karaokeHighlighting: next })}
          hasBorderTop
        />
        {isYouTube ? (
          <SettingToggleRow
            icon={Captions}
            label={t('lessons.settings.watch.videoSubtitleOverlay')}
            description={t('lessons.settings.watch.videoSubtitleOverlayDesc')}
            value={settings.videoSubtitleOverlay}
            onChange={(next) => patch({ videoSubtitleOverlay: next })}
            hasBorderTop
          />
        ) : null}
      </SectionGroup>

      <SectionGroup title={t('lessons.settings.sections.transcriptDisplay')}>
        <SettingToggleRow
          icon={Languages}
          label={t('lessons.display.translation')}
          value={settings.showTranslation}
          onChange={(next) => patch({ showTranslation: next })}
        />
        <SettingToggleRow
          icon={Type}
          label={t('lessons.display.ipa')}
          value={settings.showIpa}
          onChange={(next) => patch({ showIpa: next })}
          hasBorderTop
        />
        <SettingToggleRow
          icon={Split}
          label={t('lessons.display.thoughtGroups')}
          description={t('lessons.display.thoughtGroupsDesc')}
          value={settings.thoughtGroups}
          onChange={(next) => patch({ thoughtGroups: next })}
          hasBorderTop
        />
        <SettingToggleRow
          icon={BookOpenText}
          label={t('lessons.settings.watch.showNotes')}
          description={t('lessons.settings.watch.showNotesDesc')}
          value={settings.showNotes}
          onChange={(next) => patch({ showNotes: next })}
          hasBorderTop
        />
        <InlinePillSelector<'lookup' | 'seek'>
          label={t('lessons.settings.watch.tapWordAction')}
          value={settings.tapWordAction}
          options={[
            { value: 'lookup', label: t('lessons.settings.watch.tapLookup') },
            { value: 'seek', label: t('lessons.settings.watch.tapSeek') },
          ]}
          onChange={(next) => patch({ tapWordAction: next })}
          hasBorderTop
        />
      </SectionGroup>
    </View>
  );
}

function DictationSettingsBody({
  settings,
  patch,
}: {
  settings: DictationModeSettings;
  patch: (next: Partial<DictationModeSettings>) => void;
}) {
  const { t } = useTranslation('mobile');
  const timingOptions = TIMINGS.map((timing) => ({
    value: timing,
    label: t(`lessons.display.timings.${timing}`),
  }));

  return (
    <View className="gap-4 pb-2">
      <SectionGroup title={t('lessons.settings.sections.dictationAssist')}>
        <InlinePillSelector<DictationHintLevel>
          label={t('lessons.dictation.hintLevel')}
          value={settings.hintLevel}
          options={HINT_LEVELS.map((level) => ({
            value: level,
            label: t(`lessons.dictation.hints.${level}`),
          }))}
          onChange={(next) => patch({ hintLevel: next })}
        />
        <SettingToggleRow
          icon={LayoutGrid}
          label={t('lessons.dictation.wordPoolToggle')}
          description={t('lessons.settings.dictation.wordPoolDesc')}
          value={settings.wordPool}
          onChange={(next) => patch({ wordPool: next })}
          hasBorderTop
        />
        <SettingToggleRow
          icon={HelpCircle}
          label={t('lessons.dictation.properNounToggle')}
          value={settings.properNounHints}
          onChange={(next) => patch({ properNounHints: next })}
          hasBorderTop
        />
        <SettingToggleRow
          icon={RotateCcw}
          label={t('lessons.settings.dictation.autoReplayOnCheck')}
          description={t('lessons.settings.dictation.autoReplayOnCheckDesc')}
          value={settings.autoReplayOnCheck}
          onChange={(next) => patch({ autoReplayOnCheck: next })}
          hasBorderTop
        />
        <SettingToggleRow
          icon={Highlighter}
          label={t('lessons.settings.dictation.karaokeAnswer')}
          value={settings.karaokeHighlighting}
          onChange={(next) => patch({ karaokeHighlighting: next })}
          hasBorderTop
        />
      </SectionGroup>

      <SectionGroup title={t('lessons.settings.sections.contextLayers')}>
        <InlinePillSelector<DisplayTiming>
          label={t('lessons.display.translation')}
          value={settings.translation}
          options={timingOptions}
          onChange={(next) => patch({ translation: next })}
        />
        <InlinePillSelector<DisplayTiming>
          label={t('lessons.display.ipa')}
          value={settings.sentenceIpa}
          options={timingOptions}
          onChange={(next) => patch({ sentenceIpa: next })}
          hasBorderTop
        />
        <InlinePillSelector<DisplayTiming>
          label={t('lessons.display.vocabulary')}
          value={settings.vocabularyNotes}
          options={timingOptions}
          onChange={(next) => patch({ vocabularyNotes: next })}
          hasBorderTop
        />
        <InlinePillSelector<DisplayTiming>
          label={t('lessons.display.grammar')}
          value={settings.grammarNotes}
          options={timingOptions}
          onChange={(next) => patch({ grammarNotes: next })}
          hasBorderTop
        />
      </SectionGroup>
    </View>
  );
}

function ShadowingSettingsBody({
  settings,
  patch,
}: {
  settings: ShadowingModeSettings;
  patch: (next: Partial<ShadowingModeSettings>) => void;
}) {
  const { t } = useTranslation('mobile');

  return (
    <View className="gap-4 pb-2">
      <SectionGroup title={t('lessons.settings.sections.recordingStudio')}>
        <InlinePillSelector<'tap' | 'hold'>
          label={t('lessons.settings.shadowing.recordingTrigger')}
          value={settings.recordingMode}
          options={[
            { value: 'tap', label: t('media.modeTap') },
            { value: 'hold', label: t('media.modeHold') },
          ]}
          onChange={(next) => patch({ recordingMode: next })}
        />
        <SettingToggleRow
          icon={Highlighter}
          label={t('lessons.display.karaoke')}
          description={t('lessons.settings.shadowing.karaokeDesc')}
          value={settings.karaokeHighlighting}
          onChange={(next) => patch({ karaokeHighlighting: next })}
          hasBorderTop
        />
        <SettingToggleRow
          icon={Split}
          label={t('lessons.display.thoughtGroups')}
          description={t('lessons.display.thoughtGroupsDesc')}
          value={settings.thoughtGroups}
          onChange={(next) => patch({ thoughtGroups: next })}
          hasBorderTop
        />
        <SettingToggleRow
          icon={Type}
          label={t('lessons.display.ipa')}
          value={settings.showIpa}
          onChange={(next) => patch({ showIpa: next })}
          hasBorderTop
        />
        <SettingToggleRow
          icon={Languages}
          label={t('lessons.display.translation')}
          value={settings.showTranslation}
          onChange={(next) => patch({ showTranslation: next })}
          hasBorderTop
        />
      </SectionGroup>

      <SectionGroup title={t('lessons.settings.sections.studyNotes')}>
        <SettingToggleRow
          icon={BookOpenText}
          label={t('lessons.display.vocabulary')}
          value={settings.showVocabularyNotes}
          onChange={(next) => patch({ showVocabularyNotes: next })}
        />
        <SettingToggleRow
          icon={FileText}
          label={t('lessons.display.grammar')}
          value={settings.showGrammarNotes}
          onChange={(next) => patch({ showGrammarNotes: next })}
          hasBorderTop
        />
      </SectionGroup>
    </View>
  );
}

export const LessonModeSettingsSheet = memo(function LessonModeSettingsSheet({
  open,
  mode,
  isYouTube = false,
  onClose,
}: {
  open: boolean;
  mode: LessonActivityType;
  isYouTube?: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation(['mobile', 'common']);
  const watch = useLessonModeSettings('WATCH');
  const dictation = useLessonModeSettings('DICTATION');
  const shadowing = useLessonModeSettings('SHADOWING');

  const handleReset = () => {
    if (mode === 'WATCH') watch.resetSettings();
    else if (mode === 'DICTATION') dictation.resetSettings();
    else shadowing.resetSettings();
  };

  const title = t(`lessons.settings.titles.${mode}`);

  const footer = (
    <View className="flex-row gap-2">
      <Button variant="outline" className="flex-1" onPress={handleReset}>
        <Text numberOfLines={1} className="px-0.5 text-sm font-semibold text-foreground">
          {t('lessons.filters.filterReset')}
        </Text>
      </Button>
      <Button className="flex-1" onPress={onClose}>
        <Text numberOfLines={1} className="px-0.5 text-sm font-semibold text-primary-foreground">
          {t('lessons.settings.done')}
        </Text>
      </Button>
    </View>
  );

  return (
    <Sheet
      open={open}
      onClose={onClose}
      scrollable={false}
      title={title}
      closeLabel={t('common:actions.close')}
      footer={footer}
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        style={{ maxHeight: 430 }}
        keyboardShouldPersistTaps="handled"
      >
        <Text variant="micro" className="pb-2.5 text-muted-foreground">
          {t(`lessons.settings.subtitles.${mode}`)}
        </Text>
        {mode === 'WATCH' ? (
          <WatchSettingsBody settings={watch.settings} isYouTube={isYouTube} patch={watch.patchSettings} />
        ) : mode === 'DICTATION' ? (
          <DictationSettingsBody settings={dictation.settings} patch={dictation.patchSettings} />
        ) : (
          <ShadowingSettingsBody settings={shadowing.settings} patch={shadowing.patchSettings} />
        )}
      </ScrollView>
    </Sheet>
  );
});
