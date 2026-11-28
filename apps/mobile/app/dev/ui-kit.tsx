import { Redirect } from 'expo-router';
import { Sparkles } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { Divider } from '@/components/ui/divider';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { ListItem } from '@/components/ui/list-item';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Screen } from '@/components/ui/screen';
import { Sheet } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';

export default function UiKitGalleryStub() {
  const { t } = useTranslation();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [value, setValue] = useState('');

  if (!__DEV__) {
    return <Redirect href="/" />;
  }

  return (
    <Screen>
      <Text variant="display">{t('ui.galleryTitle')}</Text>
      <Card>
        <Badge label="Wave 1" tone="primary" />
        <Divider className="my-3" />
        <View className="flex-row items-center gap-2">
          <Chip label="Light" selected />
          <IconButton
            accessibilityLabel="Sparkles"
            icon={<Icon icon={Sparkles} tone="accent" />}
            onPress={() => setSheetOpen(true)}
          />
        </View>
        <Input value={value} onChangeText={setValue} placeholder="Be Vietnam Pro" />
        <ProgressBar value={65} />
        <Skeleton className="w-1/2" />
        <ListItem title="UI Kit" showChevron onPress={() => setSheetOpen(true)} />
        <Button onPress={() => setSheetOpen(true)}>{t('ui.galleryTitle')}</Button>
      </Card>
      <Sheet open={sheetOpen} onClose={() => setSheetOpen(false)} title={t('ui.galleryTitle')}>
        <Text>{t('ui.galleryTitle')}</Text>
      </Sheet>
    </Screen>
  );
}
