import { useRouter } from 'expo-router';
import { type PropsWithChildren, useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Sheet } from '@/components/ui/sheet';
import { APP_ROUTES } from '@/navigation/routes';
import type { AskAiContext } from './tutor-api';
import { TutorLauncherContext } from './tutor-launcher';
import { TutorThread } from './tutor-thread';

export function TutorProvider({ children }: PropsWithChildren) {
  const { t } = useTranslation(['mobile', 'common']);
  const router = useRouter();
  const counter = useRef(0);
  const [sheet, setSheet] = useState<{ key: number; context: AskAiContext } | null>(null);
  const open = useCallback((context: AskAiContext) => {
    setSheet({ key: ++counter.current, context });
  }, []);
  const close = () => setSheet(null);

  return <TutorLauncherContext.Provider value={open}>
    {children}
    <Sheet open={Boolean(sheet)} title={t('chat.tutor')} closeLabel={t('common:actions.close')} onClose={close}
      scrollable={false} className="h-[82%]" contentClassName="min-h-0 flex-1">
      {sheet ? <TutorThread key={sheet.key} studyContext={sheet.context} onOpenHistory={() => {
          close();
          router.push(APP_ROUTES.tutor);
      }} /> : null}
    </Sheet>
  </TutorLauncherContext.Provider>;
}
