import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import { usePathname, useRouter, useSegments } from 'expo-router';
import { ArrowLeft, Plus } from 'lucide-react-native';
import { type PropsWithChildren, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, View } from 'react-native';
import { queryKeys } from '@/api/query-keys';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Sheet } from '@/components/ui/sheet';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import { LexiconEntryBody } from '@/features/lexicon/lexicon-entry-screen';
import { LexiconSearchContent } from '@/features/lexicon/lexicon-search-screen';
import { isMissionClaimable, type Mission } from '@/features/progress/gamification-api';
import { QuickMissionsSheet } from '@/features/progress/quick-missions-sheet';
import { defaultPosition, dockPreferenceKey, studyToolsPlacement, type DockPosition } from './study-tools';
import { StudyToolsDock } from './study-tools-dock';
import { tutorLastConversationKey, visibleTutorContext, type AskAiContext } from './tutor-api';
import { TutorHistoryContent } from './tutor-history-screen';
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
  const [lookupEntry, setLookupEntry] = useState<{ entryId: string; surface?: string } | null>(null);
  const [chatView, setChatView] = useState<'thread' | 'history'>('thread');
  const [missionsOpen, setMissionsOpen] = useState(false);
  const [dockPosition, setDockPosition] = useState<DockPosition>(defaultPosition);
  const [dockExpanded, setDockExpanded] = useState(false);
  const dockEdited = useRef(false);
  const [dockHydrated, setDockHydrated] = useState(false);
  const [lastConversationId, setLastConversationId] = useState<string>();
  const placement = owner ? studyToolsPlacement(segments) : null;
  useEffect(() => {
    if (!owner) {
      setLastConversationId(undefined);
      return;
    }
    let current = true;
    void AsyncStorage.getItem(tutorLastConversationKey(owner))
      .then((value) => {
        if (current) setLastConversationId(value?.trim() || undefined);
      })
      .catch(() => {
        if (current) setLastConversationId(undefined);
      });
    return () => { current = false; };
  }, [owner]);
  const rememberConversation = useCallback((id: string) => {
    if (!owner) return;
    setLastConversationId(id);
    void AsyncStorage.setItem(tutorLastConversationKey(owner), id).catch(() => undefined);
  }, [owner]);
  const clearRememberedConversation = useCallback(() => {
    setLastConversationId(undefined);
    if (!owner) return;
    void AsyncStorage.removeItem(tutorLastConversationKey(owner)).catch(() => undefined);
  }, [owner]);
  const missionsQuery = useQuery<Mission[]>({
    enabled: false,
    queryKey: queryKeys.gamification.missions(),
    queryFn: async () => [],
  });
  const claimableCount = useMemo(() => {
    const rows = Array.isArray(missionsQuery.data) ? missionsQuery.data : [];
    const now = Date.now();
    return rows.filter((item) => isMissionClaimable(item, now)).length;
  }, [missionsQuery.data]);
  const active = sheet && sheet.owner === owner && sheet.origin === origin ? sheet : null;
  useEffect(() => {
    if (sheet && !active) setSheet(null);
  }, [active, sheet]);
  useEffect(() => {
    setMissionsOpen(false);
  }, [origin, owner]);

  const handleDockHydrate = useCallback((value: DockPosition) => {
    setDockHydrated(true);
    if (!dockEdited.current) setDockPosition(value);
  }, []);

  const handleDockMove = useCallback((value: DockPosition) => {
    dockEdited.current = true;
    setDockHydrated(true);
    setDockPosition(value);
    // Device preference only. No learner identity, path, search, prompt or session is persisted.
    void AsyncStorage.setItem(dockPreferenceKey, JSON.stringify({ side: value.side, fraction: value.fraction }))
      .catch(() => undefined);
  }, []);

  const open = useCallback((context?: AskAiContext) => {
    if (!owner) return;
    setLookupEntry(null);
    setChatView('thread');
    setSheet({ key: ++counter.current, kind: 'ask', owner, origin, context: visibleTutorContext(context) });
  }, [origin, owner]);
  const tools = useMemo(() => owner && placement ? {
    onAsk: () => open(),
    onLookup: () => {
      setLookupEntry(null);
      setChatView('thread');
      setSheet({ key: ++counter.current, kind: 'lookup', owner, origin });
    },
  } : undefined, [open, origin, owner, placement]);
  const launcher = useMemo(() => owner ? {
    open, headerTools: placement === 'header' ? tools : undefined,
  } : undefined, [open, owner, placement, tools]);
  const close = () => {
    Keyboard.dismiss();
    setSheet(null);
  };
  const sheetTitle = active?.kind === 'lookup'
    ? t('lexicon.title')
    : chatView === 'history'
      ? t('chat.history')
      : t('chat.tutor');

  return <TutorLauncherContext.Provider value={launcher}>
    {children}
    {placement === 'dock' && tools ? (
      <StudyToolsDock
        inTabs={segments[1] === '(tabs)'}
        position={dockPosition}
        expanded={dockExpanded}
        onExpandedChange={setDockExpanded}
        onPositionChange={handleDockMove}
        onHydrate={handleDockHydrate}
        shouldHydrate={!dockHydrated && !dockEdited.current}
        onMissions={() => setMissionsOpen(true)}
        claimableCount={claimableCount}
        {...tools}
      />
    ) : null}
    <QuickMissionsSheet open={missionsOpen} onClose={() => setMissionsOpen(false)} />
    <Sheet open={Boolean(active)} title={sheetTitle}
      closeLabel={t('common:actions.close')} onClose={close} scrollable={false}
      heightPercent={active?.kind === 'lookup' ? 88 : 90} contentClassName="min-h-0 flex-1">
      {active?.kind === 'lookup' ? (
        <>
          <View style={{ flex: 1, display: lookupEntry ? 'none' : 'flex' }}>
            <LexiconSearchContent
              key={active.key}
              compact
              learnerId={active.owner}
              onOpen={(route) => {
                const entryId = typeof route.params?.entryId === 'string' ? route.params.entryId : '';
                if (entryId) {
                  Keyboard.dismiss();
                  setLookupEntry({
                    entryId,
                    surface: typeof route.params?.surface === 'string' ? route.params.surface : undefined,
                  });
                } else {
                  close();
                  router.push(route);
                }
              }}
            />
          </View>
          {lookupEntry ? (
            <View className="min-h-0 flex-1 gap-2">
              <View className="flex-row items-center justify-between border-b border-border/50 pb-1">
                <Button
                  variant="ghost"
                  size="sm"
                  className="min-h-10 px-1"
                  leftIcon={<Icon icon={ArrowLeft} size="inline" tone="primary" accessible={false} />}
                  onPress={() => setLookupEntry(null)}
                >
                  {t('lexicon.back')}
                </Button>
              </View>
              <LexiconEntryBody
                target={{ entryId: lookupEntry.entryId }}
                surface={lookupEntry.surface}
                onSearchAgain={() => setLookupEntry(null)}
              />
            </View>
          ) : null}
        </>
      ) : active ? (
        <>
          <View style={{ flex: 1, display: chatView === 'history' ? 'none' : 'flex' }}>
            <TutorThread
              key={active.key}
              initialId={active.context ? undefined : lastConversationId}
              studyContext={active.context}
              onConversationStart={active.context ? undefined : rememberConversation}
              onNewConversation={active.context ? undefined : clearRememberedConversation}
              onMissingInitial={active.context ? undefined : clearRememberedConversation}
              onOpenHistory={() => {
                Keyboard.dismiss();
                setChatView('history');
              }}
            />
          </View>
          {chatView === 'history' ? (
            <View className="min-h-0 flex-1 gap-2">
              <View className="flex-row items-center justify-between gap-2 border-b border-border/50 pb-1">
                <Button
                  variant="ghost"
                  size="sm"
                  className="min-h-10 px-1"
                  leftIcon={<Icon icon={ArrowLeft} size="inline" tone="primary" accessible={false} />}
                  onPress={() => setChatView('thread')}
                >
                  {t('chat.tutor')}
                </Button>
                <Button
                  size="sm"
                  variant="soft"
                  className="min-h-10"
                  leftIcon={<Icon icon={Plus} size="inline" tone="primary" accessible={false} />}
                  onPress={() => {
                    clearRememberedConversation();
                    setChatView('thread');
                    setSheet((previous) => (previous ? { ...previous, key: ++counter.current, context: undefined } : null));
                  }}
                >
                  {t('chat.newConversation')}
                </Button>
              </View>
              <TutorHistoryContent
                onSelectConversation={(id) => {
                  rememberConversation(id);
                  setChatView('thread');
                  setSheet((previous) => (previous ? { ...previous, key: ++counter.current, context: undefined } : null));
                }}
              />
            </View>
          ) : null}
        </>
      ) : null}
    </Sheet>
  </TutorLauncherContext.Provider>;
}
