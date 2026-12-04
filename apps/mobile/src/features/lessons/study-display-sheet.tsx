import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Sheet } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import type { DisplayTiming } from '@/features/preferences/api';
import type { StudyDisplayPreferences } from './types';

const TIMINGS: DisplayTiming[] = ['OFF', 'TAP_TO_SHOW', 'AFTER_ATTEMPT', 'ALWAYS'];

function ToggleRow({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  return (
    <View className="flex-row items-center justify-between gap-3">
      <Text className="min-w-0 flex-1 font-semibold">{label}</Text>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label} />
    </View>
  );
}

function TimingRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: DisplayTiming;
  onChange: (value: DisplayTiming) => void;
}) {
  const { t } = useTranslation('mobile');
  return (
    <View className="gap-2">
      <Text className="font-semibold">{label}</Text>
      <SegmentedControl
        accessibilityLabel={label}
        value={value}
        options={TIMINGS.map((timing) => ({ value: timing, label: t(`lessons.display.timings.${timing}`) }))}
        onValueChange={onChange}
      />
    </View>
  );
}

export function StudyDisplaySheet({
  open,
  value,
  saving,
  saveDisabled,
  saveFailed,
  children,
  onChange,
  onSaveDefault,
  onClose,
}: {
  open: boolean;
  value: StudyDisplayPreferences;
  saving: boolean;
  saveDisabled: boolean;
  saveFailed: boolean;
  children?: ReactNode;
  onChange: (value: StudyDisplayPreferences) => void;
  onSaveDefault: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation(['mobile', 'common']);
  const patch = <K extends keyof StudyDisplayPreferences>(key: K, next: StudyDisplayPreferences[K]) => {
    onChange({ ...value, [key]: next });
  };

  return (
    <Sheet open={open} onClose={onClose} title={t('mobile:lessons.display.title')} closeLabel={t('common:actions.close')}>
      <View className="gap-4 pb-3">
        <Text variant="caption">{t('mobile:lessons.display.sessionNote')}</Text>
        {children}
        <ToggleRow label={t('mobile:lessons.display.thoughtGroups')} value={value.thoughtGroups} onChange={(next) => patch('thoughtGroups', next)} />
        <ToggleRow label={t('mobile:lessons.display.karaoke')} value={value.karaokeHighlighting} onChange={(next) => patch('karaokeHighlighting', next)} />
        <TimingRow label={t('mobile:lessons.display.translation')} value={value.translation} onChange={(next) => patch('translation', next)} />
        <TimingRow label={t('mobile:lessons.display.ipa')} value={value.sentenceIpa} onChange={(next) => patch('sentenceIpa', next)} />
        <TimingRow label={t('mobile:lessons.display.vocabulary')} value={value.vocabularyNotes} onChange={(next) => patch('vocabularyNotes', next)} />
        <TimingRow label={t('mobile:lessons.display.grammar')} value={value.grammarNotes} onChange={(next) => patch('grammarNotes', next)} />
        {saveFailed ? <Text accessibilityRole="alert" className="text-destructive">{t('mobile:lessons.display.saveFailed')}</Text> : null}
        <Button variant="outline" loading={saving} disabled={saveDisabled} onPress={onSaveDefault}>
          {t('mobile:lessons.display.saveDefault')}
        </Button>
      </View>
    </Sheet>
  );
}
