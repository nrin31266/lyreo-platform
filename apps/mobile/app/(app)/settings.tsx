import { useNetInfo } from '@react-native-community/netinfo';
import { useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { useRef, useState } from 'react';
import { Database, Headphones, RotateCcw, Timer } from 'lucide-react-native';
import { Linking, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { BackButton } from '@/components/navigation/back-button';
import { ErrorState } from '@/components/states/error-state';
import { LoadingState } from '@/components/states/loading-state';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Divider } from '@/components/ui/divider';
import { Icon } from '@/components/ui/icon';
import { ListItem } from '@/components/ui/list-item';
import { ListSection } from '@/components/ui/list-section';
import { RadioGroup } from '@/components/ui/radio-group';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { useToast } from '@/components/ui/toast';
import { defaultLearnerPreferences, type LearnerPreferences } from '@/features/preferences/api';
import { useLearnerPreferences } from '@/features/preferences/use-learner-preferences';
import { purgeAudioCache } from '@/media/audio-cache';
import { APP_ROUTES } from '@/navigation/routes';

type AudioField = 'preferredAccent' | 'defaultPlaybackSpeed';
type DataAction = 'clearCache' | 'resetDisplay';

const accents = ['US', 'UK'] as const;
const playbackSpeeds = [0.75, 1, 1.25, 1.5];
const { preferredAccent: _accent, defaultPlaybackSpeed: _speed, ...displayDefaults } = defaultLearnerPreferences;

function formatSpeed(speed: number) {
  return `${Number.isInteger(speed) ? speed.toFixed(1) : speed}×`;
}

export default function SettingsScreen() {
  const { t } = useTranslation(['mobile', 'common']);
  const { showToast } = useToast();
  const cache = useQueryClient();
  const { isConnected, isInternetReachable } = useNetInfo();
  const offline = isConnected === false || isInternetReachable === false;
  const { preferences, isFallback, isError, refetch, updatePreferences } = useLearnerPreferences();
  const [picker, setPicker] = useState<{ field: AudioField; open: boolean }>({ field: 'preferredAccent', open: false });
  const [confirmation, setConfirmation] = useState<{ action: DataAction; open: boolean }>({ action: 'clearCache', open: false });
  const [attributionOpen, setAttributionOpen] = useState(false);
  const working = useRef(false);
  const [dataActionPending, setDataActionPending] = useState(false);
  const loadFailed = isError || offline;
  const canEdit = !isFallback && !isError && !offline;
  const accentLabel = accents.find(accent => accent === preferences.preferredAccent);
  const accentPicker = picker.field === 'preferredAccent';
  const pickerLabel = t(`settings.${picker.field}`);
  const pickerValue = accentPicker ? preferences.preferredAccent : String(preferences.defaultPlaybackSpeed);
  const pickerOptions = accentPicker
    ? accents.map(value => ({ value, label: t(`settings.accents.${value}`), disabled: !canEdit }))
    : playbackSpeeds.map(speed => ({ value: String(speed), label: formatSpeed(speed), disabled: !canEdit }));

  async function saveAudioPreference(value: string) {
    closePicker();
    if (!canEdit || value === pickerValue) return;
    const patch: Partial<LearnerPreferences> = accentPicker
      ? { preferredAccent: value }
      : { defaultPlaybackSpeed: Number(value) };
    try {
      await updatePreferences(patch);
    } catch (error) {
      if (error instanceof ApiError && error.kind === 'aborted') return;
      showToast({ message: t('settings.saveFailed'), tone: 'error' });
    }
  }

  function closePicker() {
    setPicker(previous => ({ ...previous, open: false }));
  }

  function closeConfirmation() {
    setConfirmation(previous => ({ ...previous, open: false }));
  }

  async function runDataAction() {
    const { action } = confirmation;
    closeConfirmation();
    if (working.current || (action === 'resetDisplay' && !canEdit)) return;
    working.current = true;

    setDataActionPending(true);
    try {
      if (action === 'clearCache') {
        const warmMedia = { queryKey: queryKeys.mediaWarmup() };
        await cache.cancelQueries(warmMedia);
        cache.removeQueries(warmMedia);
        const results = await Promise.allSettled([purgeAudioCache(), Image.clearDiskCache(), Image.clearMemoryCache()]);
        if (results.some(result => result.status === 'rejected' || result.value === false)) {
          showToast({ message: t('settings.clearCacheFailed'), tone: 'error' });
          return;
        }
      } else {
        await updatePreferences(displayDefaults);
      }
      showToast({ message: t(`settings.${action}Success`), tone: 'success' });
    } catch (error) {
      if (error instanceof ApiError && error.kind === 'aborted') return;
      showToast({ message: t(`settings.${action}Failed`), tone: 'error' });
    } finally {
      working.current = false;
      setDataActionPending(false);
    }
  }

  function audioPickerRow(field: AudioField, label: string) {
    return (
      <ListItem
        title={t(`settings.${field}`)}
        left={<Icon icon={field === 'preferredAccent' ? Headphones : Timer} tone="primary" />}
        right={<RowValue>{label}</RowValue>}
        disabled={!canEdit}
        showChevron
        onPress={() => setPicker({ field, open: true })}
      />
    );
  }

  return (
    <Screen contentWidth="reading">
      <BackButton label={t('settings.back')} fallbackHref={APP_ROUTES.profile} />
      <ScreenHeader title={t('settings.title')} />

      {loadFailed ? (
        <ErrorState message={t(offline ? 'settings.offline' : 'settings.loadFailed')} onRetry={offline ? undefined : () => void refetch()} />
      ) : null}
      {isFallback && !loadFailed ? <LoadingState /> : null}
      {!isFallback ? (
        <ListSection title={t('settings.audioPlayback')}>
          {audioPickerRow('preferredAccent', accentLabel ? t(`settings.accents.${accentLabel}`) : preferences.preferredAccent)}
          <Divider className="mx-4" />
          {audioPickerRow('defaultPlaybackSpeed', formatSpeed(preferences.defaultPlaybackSpeed))}
        </ListSection>
      ) : null}

      <ListSection title={t('settings.storageData')}>
        <ListItem
          title={t('settings.clearCache')}
          left={<Icon icon={Database} tone="muted" />}
          disabled={dataActionPending}
          showChevron
          onPress={() => setConfirmation({ action: 'clearCache', open: true })}
        />
        <Divider className="mx-4" />
        <ListItem
          title={t('settings.resetDisplay')}
          left={<Icon icon={RotateCcw} tone="muted" />}
          subtitle={t('settings.resetDisplayHint')}
          disabled={!canEdit || dataActionPending}
          showChevron
          onPress={() => setConfirmation({ action: 'resetDisplay', open: true })}
        />
      </ListSection>

      <ListSection title={t('settings.about')}>
        <ListItem title={t('settings.appVersion')} right={<RowValue>{Constants.expoConfig?.version ?? '–'}</RowValue>} />
        <Divider className="mx-4" />
        <ListItem
          title={t('settings.dataSources')}
          showChevron
          onPress={() => setAttributionOpen(true)}
        />
      </ListSection>

      <Sheet
        open={attributionOpen}
        onClose={() => setAttributionOpen(false)}
        title={t('settings.dataSourcesTitle')}
        closeLabel={t('common:actions.close')}
      >
        <View className="gap-3 pb-4">
          <Text variant="caption" selectable className="leading-5 text-muted-foreground">
            {t('settings.dataSourcesBody')}
          </Text>
          <View className="flex-row flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              onPress={() => void Linking.openURL('https://creativecommons.org/licenses/by-sa/4.0/').catch(() => undefined)}
            >
              CC BY-SA 4.0
            </Button>
            <Button
              size="sm"
              variant="outline"
              onPress={() => void Linking.openURL('https://kaikki.org/').catch(() => undefined)}
            >
              Kaikki.org
            </Button>
          </View>
        </View>
      </Sheet>

      <Sheet open={picker.open} onClose={closePicker} title={pickerLabel} closeLabel={t('common:actions.close')}>
        <RadioGroup
          value={pickerValue}
          options={pickerOptions}
          accessibilityLabel={pickerLabel}
          onValueChange={value => void saveAudioPreference(value)}
        />
      </Sheet>

      <Dialog
        open={confirmation.open}
        onClose={closeConfirmation}
        title={t(`settings.${confirmation.action}`)}
        footer={(
          <View className="flex-row gap-2">
            <Button className="flex-1" variant="outline" onPress={closeConfirmation}>
              {t('common:actions.cancel')}
            </Button>
            <Button
              className="flex-1"
              variant="destructive"
              disabled={dataActionPending || (confirmation.action === 'resetDisplay' && !canEdit)}
              onPress={() => void runDataAction()}
            >
              {t(`settings.${confirmation.action}Confirm`)}
            </Button>
          </View>
        )}
      >
        <Text>{t(`settings.${confirmation.action}Message`)}</Text>
      </Dialog>
    </Screen>
  );
}

function RowValue({ children }: { children: string }) {
  return (
    <Text variant="caption" className="max-w-[45%] shrink text-right text-muted-foreground">
      {children}
    </Text>
  );
}
