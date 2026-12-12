import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { BackButton } from '@/components/navigation/back-button';
import { ErrorState } from '@/components/states/error-state';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Text } from '@/components/ui/text';
import { APP_ROUTES, parseVocabularyId } from '@/navigation/routes';
import { deleteTutorConversation, getTutorConversation, renameTutorConversation } from './tutor-api';
import { TutorThread } from './tutor-thread';

export function TutorConversationScreen() {
  const { conversationId } = useLocalSearchParams<{ conversationId: string }>();
  const id = parseVocabularyId(conversationId);
  const isNew = conversationId === 'new';
  const { t } = useTranslation(['mobile', 'common']);
  const router = useRouter();
  const client = useApiClient();
  const cache = useQueryClient();
  const [action, setAction] = useState<'rename' | 'delete' | null>(null);
  const [title, setTitle] = useState('');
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
      if (updated) {
        cache.setQueryData(queryKeys.chat.conversation(id!), (previous: typeof details.data) =>
          previous ? { ...previous, conversation: updated } : previous);
      } else {
        cache.removeQueries({ queryKey: queryKeys.chat.conversation(id!), exact: true });
        router.dismissTo(APP_ROUTES.tutor);
      }
      setAction(null);
      await cache.invalidateQueries({ queryKey: queryKeys.chat.conversations() });
    },
  });
  const close = () => { if (!mutate.isPending) setAction(null); };

  return <Screen contentWidth="reading" keyboardAware>
    <BackButton label={t('chat.history')} fallbackHref={APP_ROUTES.tutor} />
    <ScreenHeader title={details.data?.conversation.title ?? t(isNew ? 'chat.newConversation' : 'chat.tutor')} />
    {id || isNew ? <>
      {details.data ? <View className="flex-row flex-wrap gap-2">
        <Button size="sm" variant="outline" onPress={() => {
          mutate.reset();
          setTitle(details.data.conversation.title);
          setAction('rename');
        }}>{t('chat.rename')}</Button>
        <Button size="sm" variant="ghost" onPress={() => {
          mutate.reset();
          setAction('delete');
        }}>{t('chat.delete')}</Button>
      </View> : null}
      <TutorThread key={conversationId} initialId={id ?? undefined} />
    </> : <ErrorState message={t('chat.unavailable')} />}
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
          maxLength={120} editable={!mutate.isPending} /> : <Text>{t('chat.deleteHelp')}</Text>}
        {mutate.isError ? <Text variant="caption" accessibilityLiveRegion="polite" className="text-destructive">{t('chat.updateFailed')}</Text> : null}
      </View>
    </Dialog>
  </Screen>;
}
