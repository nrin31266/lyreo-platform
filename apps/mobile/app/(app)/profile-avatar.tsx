import { onlineManager, useMutation } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useNavigation, useRouter } from 'expo-router';
import { Camera, Check, ImagePlus } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { useQueryOnline } from '@/api/use-query-online';
import { BackButton } from '@/components/navigation/back-button';
import { ErrorState } from '@/components/states/error-state';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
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
import { layout } from '@/theme';

type Selection = { type: 'PRESET'; value: string | null } | { type: 'PHOTO'; uri: string };
const groups = {
  animals: (id: string) => !id.includes('_') || id === 'RED_PANDA',
  flowers: (id: string) => id.startsWith('FLOWER_'),
  portraits: (id: string) => id.startsWith('PEEP_'),
  comics: (id: string) => id.startsWith('COMIC_'),
};
const groupsWithPresets = (Object.keys(groups) as (keyof typeof groups)[]).map(group => ({
  group, presets: [...learnerAvatarPresets].filter(([id]) => groups[group](id)),
}));

export default function ProfileAvatarScreen() {
  const { t } = useTranslation(['mobile', 'common']);
  const router = useRouter();
  const navigation = useNavigation();
  const gate = useOptionalLearnerGate();
  const profile = gate?.status === 'ready' ? gate.profile.profile : null;
  const name = profile?.displayName || (gate?.status === 'ready' ? gate.me.displayName || gate.me.email : '') || '';
  const client = useApiClient();
  const online = useQueryOnline();
  const { width, height, fontScale } = useWindowDimensions();
  // Keep the editor usable when a large header would leave no room to scroll the grid.
  const scrollAll = height < 600 || fontScale >= layout.largeTextScale;
  const compact = width < layout.formWidth;
  const portrait = compact ? 40 : 48;
  const [selection, setSelection] = useState<Selection | null>(null);
  const [picking, setPicking] = useState(false);
  const [pickerError, setPickerError] = useState<'cameraDenied' | 'photoFailed' | null>(null);
  const working = useRef(false);
  const save = useMutation({
    networkMode: 'always',
    mutationFn: async (next: Selection) => {
      if (!onlineManager.isOnline()) throw new ApiError({ kind: 'network' });
      if (next.type === 'PRESET') return updateLearnerProfile(client, { avatarPreset: next.value });
      return withAvatarJpeg(next.uri, file => {
        // The editor may have closed while native code decoded the photo.
        // Do not start an upload against a later session.
        if (!navigation.isFocused()) throw new Error('Avatar editor closed');
        if (!onlineManager.isOnline()) throw new ApiError({ kind: 'network' });
        return uploadLearnerAvatar(client, file);
      });
    },
    onSuccess: profile => {
      gate?.markOnboarded(profile);
      if (navigation.isFocused()) router.dismissTo(APP_ROUTES.profile);
    },
  });

  async function pick(camera: boolean) {
    if (working.current) return;
    working.current = true;
    setPicking(true);
    setPickerError(null);
    save.reset();
    try {
      if (camera) {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setPickerError('cameraDenied');
          return;
        }
      }
      if (!navigation.isFocused()) return;
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: false, exif: false, base64: false };
      const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled || !navigation.isFocused()) return;
      const uri = result.assets[0]?.uri;
      if (!uri) { setPickerError('photoFailed'); return; }
      setSelection({ type: 'PHOTO', uri });
    } catch {
      setPickerError('photoFailed');
    } finally {
      working.current = false;
      setPicking(false);
    }
  }

  function select(next: Selection) {
    if (working.current) return;
    setPickerError(null);
    save.reset();
    const unchanged = next.type === 'PRESET' && !profile?.avatarUrl && next.value === profile?.avatarPreset;
    setSelection(unchanged ? null : next);
  }

  async function submit() {
    if (!online || !selection || working.current) return;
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

  const GridContainer = scrollAll ? View : ScrollView;
  return <Screen scroll={scrollAll} contentWidth="reading" contentClassName="gap-3 pb-3">
    <BackButton label={t('tabs.profileTitle')} fallbackHref={APP_ROUTES.profile} />
    <ScreenHeader title={t('profile.changeAvatar')} />
    {profile ? <>
      <View className="flex-row items-center gap-3 border-b border-border pb-3">
        {selection?.type === 'PHOTO' ? <Image source={{ uri: selection.uri }} accessibilityLabel={t('profile.photoPreview')}
          style={{ width: 56, height: 56, borderRadius: 28 }} contentFit="cover" cachePolicy="none" />
          : <Avatar name={name} preset={previewPreset} uri={previewUri} size="lg" />}
        <View className="min-w-0 flex-1 gap-1">
          <Text className="font-semibold" accessibilityLiveRegion="polite">
            {t(selection ? 'profile.photoPreview' : 'profile.currentAvatar')}
          </Text>
          <Text variant="caption">{t(selection?.type === 'PHOTO' ? 'profile.photoCrop' : 'profile.chooseAvatarHint')}</Text>
        </View>
      </View>
      <GridContainer className={scrollAll ? undefined : "min-h-0 flex-1"}>
        <View className="gap-4 pb-2">
          <View className="flex-row flex-wrap gap-2">
            <Button variant="outline" className="min-w-[132px] flex-1 px-2" disabled={disabled} onPress={() => void pick(false)}
              leftIcon={<Icon icon={ImagePlus} size="inline" tone="primary" />}>{t('profile.choosePhoto')}</Button>
            <Button variant="outline" className="min-w-[132px] flex-1 px-2" disabled={disabled} onPress={() => void pick(true)}
              leftIcon={<Icon icon={Camera} size="inline" tone="primary" />}>{t('profile.takePhoto')}</Button>
          </View>
          {pickerError === 'cameraDenied' ? <Button size="sm" variant="soft" onPress={() => {
            void Linking.openSettings().catch(() => setPickerError('cameraDenied'));
          }}>{t('profile.openSettings')}</Button> : null}
          <Button size="sm" variant="ghost" className="min-h-11 self-start" accessibilityState={{ selected: !previewUri && !previewPreset }} disabled={disabled}
            onPress={() => select({ type: 'PRESET', value: null })}>{t('profile.useInitials')}</Button>
          {groupsWithPresets.map(({ group, presets }) => <View key={group} className="gap-2">
            <SectionHeader title={t(`profile.avatarGroups.${group}`)} />
            <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup" accessibilityLabel={t(`profile.avatarGroups.${group}`)}>
              {presets.map(([id, asset], index) => {
                const selected = id === previewPreset && !previewUri;
                return <Pressable key={id} accessibilityRole="radio" disabled={disabled}
                  accessibilityLabel={t('profile.presetChoice', { group: t(`profile.avatarGroups.${group}`), index: index + 1 })}
                  accessibilityState={{ checked: selected, disabled }} onPress={() => select({ type: 'PRESET', value: id })}
                  className={cn('rounded-full border-2 p-0.5', selected ? 'border-primary' : 'border-transparent')}>
                  <Image source={asset} style={{ width: portrait, height: portrait, borderRadius: portrait / 2 }} importantForAccessibility="no" />
                  {selected ? <View pointerEvents="none" className="absolute bottom-0 right-0 rounded-full bg-primary p-0.5">
                    <Icon icon={Check} size="inline" tone="primaryForeground" />
                  </View> : null}
                </Pressable>;
              })}
            </View>
          </View>)}
        </View>
      </GridContainer>
      {(pickerError || error) ? <Text variant="caption" className="text-destructive" accessibilityLiveRegion="polite">
        {t(`profile.${pickerError ?? avatarError}`)}
      </Text> : null}
      {!online ? <Text variant="caption" accessibilityLiveRegion="polite">{t('profile.offline')}</Text> : null}
      <Button loading={save.isPending} disabled={!online || !selection || picking} onPress={() => void submit()}>
        {t('common:actions.save')}
      </Button>
    </> : <ErrorState />}
  </Screen>;
}
