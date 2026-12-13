import { useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Pencil, Trash2 } from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { BackButton } from '@/components/navigation/back-button';
import { ErrorState } from '@/components/states/error-state';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { APP_ROUTES, parseVocabularyId } from '@/navigation/routes';
import { deleteTutorConversation, getTutorConversation, renameTutorConversation } from './tutor-api';
import { TutorThread } from './tutor-thread';

export function TutorConversationScreen() {
  const { conversationId } = useLocalSearchParams<{ conversationId: string }>();
  const initialId = parseVocabularyId(conversationId);
  const [createdId, setCreatedId] = useState<string>();
  const id = initialId ?? (conversationId === 'new' ? createdId : undefined);
  const isNew = conversationId === 'new';
  const { t } = useTranslation(['mobile', 'common']);
  const router = useRouter();
  const focused = useRef(false);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    return () => { focused.current = false; };
  }, []));
  const client = useApiClient();
  const cache = useQueryClient();
  const [action, setAction] = useState<'rename' | 'delete' | null>(null);
  const [title, setTitle] = useState('');
  const sending = useIsMutating({ mutationKey: queryKeys.chat.conversation(id ?? 'new') }) > 0;
  const details = useQuery({
    queryKey: queryKeys.chat.conversation(id ?? 'new'),
    queryFn: ({ signal }) => getTutorConversation(client, id!, signal),
    enabled: Boolean(id),
  });
  const mutate = useMutation({
    mutationFn: async (requested: 'rename' | 'delete') => {
      if (requested === 'rename') return renameTutorConversation(client, id!, title);
      await deleteTutorConversation(client, id!);
      return null;
    },
    onSuccess: async (updated) => {
      // A detail refresh started before this edit must not restore the old title.
      await cache.cancelQueries({ queryKey: queryKeys.chat.conversation(id!), exact: true });
      if (updated) {
        cache.setQueryData(queryKeys.chat.conversation(id!), (previous: typeof details.data) =>
          previous ? { ...previous, conversation: updated } : previous);
      } else {
        cache.removeQueries({ queryKey: queryKeys.chat.conversation(id!), exact: true });
        if (focused.current) router.dismissTo(APP_ROUTES.tutor);
      }
      setAction(null);
      await cache.invalidateQueries({ queryKey: queryKeys.chat.conversations() });
    },
  });
  const close = () => { if (!mutate.isPending) setAction(null); };
  const heading = details.data?.conversation.title ?? t(isNew ? 'chat.newConversation' : 'chat.tutor');

  return <Screen contentWidth="reading" scroll={false}>
    <KeyboardAvoidingView behavior="padding" automaticOffset className="min-h-0 flex-1 gap-2">
      <View className="flex-row items-center gap-1">
        <BackButton className="mr-auto shrink" label={t('chat.history')} fallbackHref={APP_ROUTES.tutor} />
        {details.data ? <>
          <IconButton icon={<Icon icon={Pencil} tone="muted" />} accessibilityLabel={t('chat.rename')}
            disabled={sending || mutate.isPending} onPress={() => {
              mutate.reset();
              setTitle(details.data.conversation.title);
              setAction('rename');
            }} />
          <IconButton icon={<Icon icon={Trash2} tone="muted" />} accessibilityLabel={t('chat.delete')}
            disabled={sending || mutate.isPending} onPress={() => {
              mutate.reset();
              setAction('delete');
            }} />
        </> : null}
      </View>
      <Text variant="h2" className="pb-1" accessibilityRole="header" accessibilityLabel={heading} numberOfLines={2}>{heading}</Text>
      {id || isNew ? (
        <TutorThread key={conversationId} initialId={initialId ?? undefined} onConversationStart={setCreatedId} />
      ) : <ErrorState message={t('chat.unavailable')} />}
    </KeyboardAvoidingView>
    <Dialog open={Boolean(action)} title={t(action === 'rename' ? 'chat.rename' : 'chat.deleteConfirm')} onClose={close}
      footer={action ? <View className="flex-row flex-wrap gap-2">
        <Button variant="outline" disabled={mutate.isPending} onPress={close}>{t('common:actions.cancel')}</Button>
        <Button variant={action === 'delete' ? 'destructive' : 'default'} loading={mutate.isPending}
          disabled={action === 'rename' && !title.trim()} onPress={() => mutate.mutate(action)}>
          {t(action === 'rename' ? 'common:actions.save' : 'chat.delete')}
        </Button>
      </View> : undefined}>
      <View className="gap-3">
        {action === 'rename' ? <Input label={t('chat.conversationTitle')} value={title} onChangeText={setTitle}
          maxLength={120} editable={!mutate.isPending} /> : <View className="gap-2">
            <Text className="font-semibold">{heading}</Text>
            <Text>{t('chat.deleteHelp')}</Text>
          </View>}
        {mutate.isError ? <Text variant="caption" accessibilityLiveRegion="polite" className="text-destructive">{t('chat.updateFailed')}</Text> : null}
      </View>
    </Dialog>
  </Screen>;
}
