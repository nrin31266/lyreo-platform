import { useMutation } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { BackButton } from '@/components/navigation/back-button';
import { ErrorState } from '@/components/states/error-state';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { learnerAvatarPresets } from '@/components/ui/learner-avatar-presets';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { SectionHeader } from '@/components/ui/section-header';
import { Text } from '@/components/ui/text';
import { updateLearnerProfile, uploadLearnerAvatar } from '@/features/account/api';
import { AvatarPhotoTooLarge, withAvatarJpeg } from '@/features/account/avatar-photo';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import { cn } from '@/lib/utils';
import { APP_ROUTES } from '@/navigation/routes';

type Selection = { type: 'PRESET'; value: string | null } | { type: 'PHOTO'; uri: string };
const groups = {
  animals: (id: string) => !id.includes('_') || id === 'RED_PANDA',
  flowers: (id: string) => id.startsWith('FLOWER_'),
  portraits: (id: string) => id.startsWith('PEEP_'),
  comics: (id: string) => id.startsWith('COMIC_'),
};
const groupNames = Object.keys(groups) as (keyof typeof groups)[];

export default function ProfileAvatarScreen() {
  const { t } = useTranslation(['mobile', 'common']);
  const router = useRouter();
  const gate = useOptionalLearnerGate();
  const profile = gate?.status === 'ready' ? gate.profile.profile : null;
  const name = profile?.displayName || (gate?.status === 'ready' ? gate.me.displayName || gate.me.email : '') || '';
  const client = useApiClient();
  const [selection, setSelection] = useState<Selection | null>(null);
  const [picking, setPicking] = useState(false);
  const [pickerError, setPickerError] = useState<'cameraDenied' | 'photoFailed' | null>(null);
  const working = useRef(false);
  const save = useMutation({
    mutationFn: (next: Selection) => next.type === 'PRESET'
      ? updateLearnerProfile(client, { avatarPreset: next.value })
      : withAvatarJpeg(next.uri, file => uploadLearnerAvatar(client, file)),
    onSuccess: profile => {
      gate?.markOnboarded(profile);
      router.dismissTo(APP_ROUTES.profile);
    },
  });

  async function pick(camera: boolean) {
    if (working.current) return;
    working.current = true;
    setPicking(true);
    setPickerError(null);
    save.reset();
    try {
      if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
        setPickerError('cameraDenied');
        return;
      }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: false };
      const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (!result.canceled) setSelection({ type: 'PHOTO', uri: result.assets[0].uri });
    } catch {
      setPickerError('photoFailed');
    } finally {
      working.current = false;
      setPicking(false);
    }
  }

  function select(next: Selection) {
    setPickerError(null);
    save.reset();
    setSelection(next);
  }

  async function submit() {
    if (!selection || working.current) return;
    working.current = true;
    try {
      await save.mutateAsync(selection);
    } catch {
      // Preserve the selected photo or preset so the learner can retry.
    } finally {
      working.current = false;
    }
  }

  const error = save.error;
  const avatarError = error instanceof AvatarPhotoTooLarge || (error instanceof ApiError && error.status === 413) ? 'photoTooLarge'
    : error instanceof ApiError && error.status === 400 && selection?.type === 'PHOTO' ? 'photoRejected' : 'saveFailed';
  const disabled = picking || save.isPending;
  const previewPreset = selection?.type === 'PRESET' ? selection.value : profile?.avatarPreset;
  const previewUri = selection?.type === 'PHOTO' ? selection.uri : selection ? null : profile?.avatarUrl;

  return <Screen contentWidth="reading">
    <BackButton label={t('tabs.profileTitle')} fallbackHref={APP_ROUTES.profile} />
    <ScreenHeader title={t('profile.changeAvatar')} />
    {profile ? <>
      <View className="flex-row flex-wrap items-center gap-3">
        {selection?.type === 'PHOTO' ? <Image source={{ uri: selection.uri }} accessibilityLabel={t('profile.photoPreview')}
          style={{ width: 56, height: 56, borderRadius: 28 }} cachePolicy="none" /> : <Avatar name={name} preset={previewPreset} uri={previewUri} size="lg" />}
        <View className="min-w-0 flex-1 flex-row flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={disabled} onPress={() => void pick(false)}>{t('profile.choosePhoto')}</Button>
          <Button size="sm" variant="outline" disabled={disabled} onPress={() => void pick(true)}>{t('profile.takePhoto')}</Button>
        </View>
      </View>
      {(pickerError || error) ? <Text variant="caption" className="text-destructive" accessibilityLiveRegion="polite">
        {t(`profile.${pickerError ?? avatarError}`)}
      </Text> : null}
      <Button loading={save.isPending} disabled={!selection || picking} onPress={() => void submit()}>{t('common:actions.save')}</Button>
      <Button size="sm" variant="ghost" className="self-start" disabled={disabled}
        onPress={() => select({ type: 'PRESET', value: null })}>{t('profile.useInitials')}</Button>
      {groupNames.map(group => <View key={group} className="gap-2">
        <SectionHeader title={t(`profile.avatarGroups.${group}`)} />
        <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
          {[...learnerAvatarPresets].filter(([id]) => groups[group](id)).map(([id, asset], index) => {
            const selected = id === previewPreset && selection?.type !== 'PHOTO';
            return <Pressable key={id} accessibilityRole="radio" disabled={disabled}
              accessibilityLabel={t('profile.presetChoice', { group: t(`profile.avatarGroups.${group}`), index: index + 1 })}
              accessibilityState={{ checked: selected, disabled }} onPress={() => select({ type: 'PRESET', value: id })}
              className={cn('rounded-full border-2 p-0.5', selected ? 'border-primary' : 'border-transparent')}>
              <Image source={asset} style={{ width: 48, height: 48, borderRadius: 24 }} importantForAccessibility="no" />
            </Pressable>;
          })}
        </View>
      </View>)}
    </> : <ErrorState />}
  </Screen>;
}
