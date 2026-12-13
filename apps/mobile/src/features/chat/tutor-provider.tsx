import { usePathname, useRouter, useSegments } from 'expo-router';
import { type PropsWithChildren, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard } from 'react-native';
import { Sheet } from '@/components/ui/sheet';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import { LexiconSearchContent } from '@/features/lexicon/lexicon-search-screen';
import { APP_ROUTES } from '@/navigation/routes';
import { studyToolsPlacement } from './study-tools';
import { StudyToolsDock } from './study-tools-dock';
import { visibleTutorContext, type AskAiContext } from './tutor-api';
import { TutorLauncherContext } from './tutor-launcher';
import { TutorThread } from './tutor-thread';

type OpenTool = {
  key: number;
  owner: string;
  origin: string;
  kind: 'ask' | 'lookup';
  context?: AskAiContext;
};

export function TutorProvider({ children }: PropsWithChildren) {
  const { t } = useTranslation(['mobile', 'common']);
  const router = useRouter();
  const gate = useOptionalLearnerGate();
  const segments: readonly string[] = useSegments();
  const origin = usePathname();
  const owner = gate?.status === 'ready' && gate.onboarded ? gate.me.id : undefined;
  const counter = useRef(0);
  const [sheet, setSheet] = useState<OpenTool | null>(null);
  const placement = owner ? studyToolsPlacement(segments) : null;
  const active = sheet && sheet.owner === owner && sheet.origin === origin ? sheet : null;
  useEffect(() => {
    if (sheet && !active) setSheet(null);
  }, [active, sheet]);

  const open = useCallback((context?: AskAiContext) => {
    if (!owner) return;
    setSheet({ key: ++counter.current, kind: 'ask', owner, origin, context: visibleTutorContext(context) });
  }, [origin, owner]);
  const tools = useMemo(() => owner && placement ? {
    onAsk: () => open(),
    onLookup: () => setSheet({ key: ++counter.current, kind: 'lookup', owner, origin }),
  } : undefined, [open, origin, owner, placement]);
  const launcher = useMemo(() => owner ? {
    open, headerTools: placement === 'header' ? tools : undefined,
  } : undefined, [open, owner, placement, tools]);
  const close = () => {
    Keyboard.dismiss();
    setSheet(null);
  };

  return <TutorLauncherContext.Provider value={launcher}>
    {children}
    {placement === 'dock' && tools ? (
      <StudyToolsDock routeKey={origin} inTabs={segments[1] === '(tabs)'} {...tools} />
    ) : null}
    <Sheet open={Boolean(active)} title={t(active?.kind === 'lookup' ? 'lexicon.title' : 'chat.tutor')}
      closeLabel={t('common:actions.close')} onClose={close} scrollable={false}
      className={active?.kind === 'lookup' ? 'h-[70%]' : 'h-[82%]'} contentClassName="min-h-0 flex-1">
      {active?.kind === 'lookup' ? (
        <LexiconSearchContent key={active.key} compact learnerId={active.owner} onOpen={route => {
          close();
          router.push(route);
        }} />
      ) : active ? (
        <TutorThread key={active.key} studyContext={active.context} onOpenHistory={() => {
          close();
          router.push(APP_ROUTES.tutor);
        }} />
      ) : null}
    </Sheet>
  </TutorLauncherContext.Provider>;
}
