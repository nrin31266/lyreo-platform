import { PortalHost } from '@rn-primitives/portal';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { cancelRegisteredRevisionQueues } from '@/api/purge-registry';
import { createMobileQueryClient } from '@/api/query-client';
import { queryKeys } from '@/api/query-keys';
import { useCoreResource } from '@/api/use-core-resource';
import { AskAiTrigger, type AskAiContext } from '@/features/chat/ask-ai-trigger';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { useEntitlements } from '@/features/entitlement/use-entitlements';
import { defaultLearnerPreferences, type LearnerPreferences } from '@/features/preferences/api';
import { useLearnerPreferences } from '@/features/preferences/use-learner-preferences';
import { SaveWordButton } from '@/features/vocabulary/save-word-button';
import { Text } from '@/components/ui/text';

let focusCallback: (() => void | (() => void)) | null = null;

jest.mock('@/providers/AppThemeProvider', () => ({
  useAppTheme: () => ({ colors: {} }),
  useOptionalAppTheme: () => ({ colors: {} }),
}));
jest.mock('lucide-react-native', () => ({
  ArrowUpRight: () => null,
  Bookmark: () => null,
  BookmarkCheck: () => null,
  Check: () => null,
  Crown: () => null,
  Lock: () => null,
  MessageCircleQuestion: () => null,
  ShieldAlert: () => null,
  X: () => null,
}));
jest.mock('@/api/api-provider', () => ({
  useApiClient: jest.fn(),
}));
jest.mock('expo-router', () => ({
  useFocusEffect: (cb: () => void | (() => void)) => {
    focusCallback = cb;
  },
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
    i18n: { resolvedLanguage: 'en' },
  }),
}));

const mockedUseApiClient = jest.mocked(useApiClient);

function TestHarness({
  queryClient,
  children,
}: PropsWithChildren<{ queryClient: ReturnType<typeof createMobileQueryClient> }>) {
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 44, bottom: 34, left: 0, right: 0 },
      }}
    >
      <QueryClientProvider client={queryClient}>
        {children}
        <PortalHost />
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

const activeClients: Array<ReturnType<typeof createMobileQueryClient>> = [];

function createTestQueryClient() {
  const client = createMobileQueryClient();
  client.setDefaultOptions({
    queries: { retry: false, gcTime: 0 },
    mutations: { retry: false, gcTime: 0 },
  });
  activeClients.push(client);
  return client;
}

beforeEach(() => {
  jest.clearAllMocks();
  focusCallback = null;
});

afterEach(() => {
  for (const client of activeClients.splice(0)) {
    client.clear();
  }
});

it('useLearnerPreferences provides default fallback and updates query cache on save', async () => {
  let resolveGet!: (value: unknown) => void;
  const request = jest.fn((path: string, init?: RequestInit) => {
    if (init?.method === 'PUT') {
      return Promise.resolve({
        ...defaultLearnerPreferences,
        preferredAccent: 'UK',
      });
    }
    if (path === '/api/v1/learner/preferences') {
      return new Promise((resolve) => {
        resolveGet = resolve;
      });
    }
    return Promise.resolve({});
  });
  mockedUseApiClient.mockReturnValue({ request: request as never });
  const queryClient = createTestQueryClient();

  function Probe() {
    const { preferences, isFallback, updatePreferences } = useLearnerPreferences();
    return (
      <>
        <Text testID="accent">{preferences.preferredAccent}</Text>
        <Text testID="fallback">{String(isFallback)}</Text>
        <Text testID="save" onPress={() => void updatePreferences({ preferredAccent: 'UK' })}>
          save
        </Text>
      </>
    );
  }

  const view = await render(
    <TestHarness queryClient={queryClient}>
      <Probe />
    </TestHarness>,
  );

  expect(view.getByTestId('accent').props.children).toBe('US');
  expect(view.getByTestId('fallback').props.children).toBe('true');

  await act(async () => {
    resolveGet({ ...defaultLearnerPreferences, preferredAccent: 'AU' });
  });

  await waitFor(() => {
    expect(view.getByTestId('accent').props.children).toBe('AU');
    expect(view.getByTestId('fallback').props.children).toBe('false');
  });

  await fireEvent.press(view.getByTestId('save'));
  await waitFor(() => {
    expect(view.getByTestId('accent').props.children).toBe('UK');
  });
  await view.unmount();
  queryClient.clear();
});

it('serializes preference edits and rolls back only the failed edit', async () => {
  const original = { ...defaultLearnerPreferences, preferredAccent: 'AU', defaultPlaybackSpeed: 1.25 };
  const saves: Array<{
    body: LearnerPreferences;
    resolve: (value: LearnerPreferences) => void;
    reject: (error: unknown) => void;
  }> = [];
  const request = jest.fn((_path: string, init?: RequestInit) => {
    if (init?.method !== 'PUT') return Promise.resolve(original);
    return new Promise<LearnerPreferences>((resolve, reject) => {
      saves.push({ body: JSON.parse(String(init.body)) as LearnerPreferences, resolve, reject });
    });
  });
  mockedUseApiClient.mockReturnValue({ request: request as never });
  const queryClient = createTestQueryClient();
  const key = queryKeys.learner.preferences();
  const failed = jest.fn();
  let write!: ReturnType<typeof useLearnerPreferences>['updatePreferences'];

  function Probe() {
    write = useLearnerPreferences().updatePreferences;
    return null;
  }

  const view = await render(<TestHarness queryClient={queryClient}><Probe /></TestHarness>);
  await waitFor(() => expect(queryClient.getQueryData(key)).toEqual(original));

  await act(async () => {
    void write({ thoughtGroups: false }).catch(failed);
    void write({ translation: 'ALWAYS' });
    void write({ thoughtGroups: true });
  });
  expect(queryClient.getQueryData(key)).toEqual({ ...original, translation: 'ALWAYS' });
  expect(saves.map(save => save.body)).toEqual([{ ...original, thoughtGroups: false }]);

  const error = new ApiError({ kind: 'server' });
  await act(async () => saves[0].reject(error));
  expect(failed).toHaveBeenCalledWith(error);
  expect(saves[1].body).toEqual({ ...original, translation: 'ALWAYS' });
  expect(queryClient.getQueryData(key)).toEqual({ ...original, translation: 'ALWAYS' });

  const savedTranslation = { ...saves[1].body, defaultPlaybackSpeed: 1.5 };
  await act(async () => saves[1].resolve(savedTranslation));
  expect(saves[2].body).toEqual({ ...savedTranslation, thoughtGroups: true });
  await act(async () => saves[2].resolve(saves[2].body));
  expect(queryClient.getQueryData(key)).toEqual(savedTranslation);
  await view.unmount();
});

it('cancels preference writes during session purge and discards late responses', async () => {
  let finish!: (value: LearnerPreferences) => void;
  let signal: AbortSignal | null | undefined;
  const request = jest.fn((_path: string, init?: RequestInit) => {
    if (init?.method !== 'PUT') return Promise.resolve(defaultLearnerPreferences);
    signal = init.signal;
    return new Promise<LearnerPreferences>(resolve => { finish = resolve; });
  });
  mockedUseApiClient.mockReturnValue({ request: request as never });
  const queryClient = createTestQueryClient();
  const key = queryKeys.learner.preferences();
  const rejectedWrite = jest.fn();
  let write!: ReturnType<typeof useLearnerPreferences>['updatePreferences'];

  function Probe() {
    write = useLearnerPreferences().updatePreferences;
    return null;
  }

  const view = await render(<TestHarness queryClient={queryClient}><Probe /></TestHarness>);
  await waitFor(() => expect(queryClient.getQueryData(key)).toEqual(defaultLearnerPreferences));
  await act(async () => {
    void write({ thoughtGroups: false }).catch(rejectedWrite);
    void write({ translation: 'ALWAYS' }).catch(rejectedWrite);
  });
  expect(request).toHaveBeenCalledTimes(2);

  await view.unmount();
  await act(async () => {
    cancelRegisteredRevisionQueues();
    queryClient.clear();
    finish({ ...defaultLearnerPreferences, thoughtGroups: false });
  });
  expect(signal?.aborted).toBe(true);
  expect(rejectedWrite).toHaveBeenCalledTimes(2);
  expect(request).toHaveBeenCalledTimes(2);
  expect(queryClient.getQueryData(key)).toBeUndefined();
});

it('useEntitlements and UpgradePromptSheet handle lockReasons, 403 error codes, usage, and UTC resetAt', async () => {
  const request = jest.fn().mockResolvedValue({
    learnerId: 'u-1',
    tier: 'FREE',
    validUntil: null,
    entitlements: [
      {
        featureKey: 'speech.shadowing',
        granted: false,
        tier: 'FREE',
        limitType: 'PERIOD_USAGE',
        limit: 5,
        used: 5,
        remaining: 0,
        resetAt: '2026-11-26T00:00:00Z',
        lockReason: 'QUOTA_EXCEEDED',
      },
      {
        featureKey: 'lesson.plus-lessons',
        granted: false,
        tier: 'FREE',
        limitType: 'GRANT',
        limit: null,
        used: null,
        remaining: null,
        resetAt: null,
        lockReason: 'FEATURE_GRANT_REQUIRED',
      },
    ],
  });
  mockedUseApiClient.mockReturnValue({ request });
  const queryClient = createTestQueryClient();

  function EntitlementView() {
    const { tier, getFeature, isGranted } = useEntitlements();
    return (
      <>
        <Text testID="tier">{tier}</Text>
        <Text testID="granted">{String(isGranted('speech.shadowing'))}</Text>
        <UpgradePromptSheet
          open
          onClose={jest.fn()}
          featureAccess={getFeature('speech.shadowing')}
        />
      </>
    );
  }

  const view = await render(
    <TestHarness queryClient={queryClient}>
      <EntitlementView />
    </TestHarness>,
  );

  await waitFor(() => {
    expect(view.getByTestId('tier', { includeHiddenElements: true }).props.children).toBe('FREE');
    expect(view.getByText('entitlement.quotaTitle')).toBeTruthy();
    expect(view.getByText('entitlement.usageCount:{"used":5,"limit":5}')).toBeTruthy();
    expect(view.getByText(/UTC/)).toBeTruthy();
  });

  await view.rerender(
    <TestHarness queryClient={queryClient}>
      <UpgradePromptSheet
        open
        onClose={jest.fn()}
        error={new ApiError({ kind: 'forbidden', status: 403, code: 'ACCESS_DENIED' })}
      />
    </TestHarness>,
  );
  expect(view.getByText('entitlement.accessDeniedTitle')).toBeTruthy();

  await view.rerender(
    <TestHarness queryClient={queryClient}>
      <UpgradePromptSheet
        open
        onClose={jest.fn()}
        error={new ApiError({ kind: 'forbidden', status: 403, code: 'FEATURE_ENTITLEMENT_REQUIRED', featureKey: 'toeic.full-access' })}
      />
    </TestHarness>,
  );
  expect(view.getByText('entitlement.upgradeTitle')).toBeTruthy();

  await view.unmount();
  queryClient.clear();
});

it('SaveWordButton saves with Idempotency-Key, invalidates queries, opens UpgradePromptSheet on 403, and supports collection picker', async () => {
  const queryClient = createTestQueryClient();
  const invalidateSpy = jest.spyOn(queryClient, 'invalidateQueries');

  const request = jest.fn()
    .mockResolvedValueOnce({
      id: 'card-1',
      learnerId: 'u-1',
      headwordId: null,
      dedupKey: 'k1',
      term: 'resilient',
      partOfSpeech: 'adjective',
      meaningVi: 'kiên cường',
      definitionEn: null,
      ipa: null,
      contextSentence: null,
      contextTranslationVi: null,
      sourceContextType: 'LESSON',
      sourceContextId: null,
      sourceEntryId: null,
      senseIndex: null,
      sourceRevision: null,
      audioAssetId: null,
      imageAssetId: null,
      nextReviewAt: null,
      stability: 0,
      difficulty: 0,
      lapseCount: 0,
      reviewCount: 0,
      collectionIds: [],
    })
    .mockRejectedValueOnce(new ApiError({
      kind: 'forbidden',
      status: 403,
      code: 'QUOTA_EXCEEDED',
      featureKey: 'vocabulary.saved-cards',
      limitType: 'CAPACITY',
      limit: 100,
      remaining: 0,
    }));

  mockedUseApiClient.mockReturnValue({ request });

  const view = await render(
    <TestHarness queryClient={queryClient}>
      <SaveWordButton item={{ term: 'resilient', meaningVi: 'kiên cường' }} />
    </TestHarness>,
  );

  await fireEvent.press(view.getByRole('button', { name: 'savedVocabulary.save' }));

  await waitFor(() => {
    expect(request).toHaveBeenCalledWith(
      '/api/v1/vocabulary/saved-items',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'Idempotency-Key': expect.any(String),
        }),
      }),
    );
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.vocabulary.due() });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.entitlements.all() });
    expect(view.getByRole('button', { name: 'savedVocabulary.saved' })).toBeTruthy();
  });

  // Second instance hits 403 QUOTA_EXCEEDED and opens UpgradePromptSheet.
  await view.rerender(
    <TestHarness queryClient={queryClient}>
      <SaveWordButton key="second-word" item={{ term: 'ephemeral' }} />
    </TestHarness>,
  );
  await fireEvent.press(view.getByRole('button', { name: 'savedVocabulary.save' }));
  await waitFor(() => {
    expect(view.getByText('entitlement.quotaTitle')).toBeTruthy();
    expect(view.getByText('entitlement.usageCount:{"used":100,"limit":100}')).toBeTruthy();
  });

  // Optional collection picker hook delegates cleanly.
  const onOpenCollectionPicker = jest.fn();
  await view.rerender(
    <TestHarness queryClient={queryClient}>
      <SaveWordButton
        key="third-word"
        item={{ term: 'coherent' }}
        onOpenCollectionPicker={onOpenCollectionPicker}
      />
    </TestHarness>,
  );
  await fireEvent.press(view.getByRole('button', { name: 'savedVocabulary.save' }));
  expect(onOpenCollectionPicker).toHaveBeenCalledWith(
    { term: 'coherent' },
    expect.any(Function),
  );

  await view.unmount();
  queryClient.clear();
});

it('AskAiTrigger passes typed context and useCoreResource keeps prior data on focus reload', async () => {
  const onAskAi = jest.fn();
  const context: AskAiContext = {
    sourceType: 'lesson_sentence',
    sourceId: 'sent-1',
    title: 'Shadowing sentence 1',
    learnerLevel: 'B1',
  };

  let callCount = 0;
  let resolveSecond!: (val: { label: string }) => void;
  const request = jest.fn(() => {
    callCount += 1;
    if (callCount === 1) return Promise.resolve({ label: 'Initial' });
    if (callCount === 2) {
      return new Promise((resolve) => {
        resolveSecond = resolve;
      });
    }
    return Promise.reject(new ApiError({ kind: 'network' }));
  });
  mockedUseApiClient.mockReturnValue({ request: request as never });

  function ResourceProbe() {
    const { resource, reload } = useCoreResource<{ label: string }>('/api/v1/test');
    return (
      <>
        <Text testID="status">{resource.status}</Text>
        <Text testID="data">{resource.status === 'ready' ? resource.data.label : 'none'}</Text>
        <Text testID="error">{'error' in resource && resource.error ? resource.error.kind : 'none'}</Text>
        <Text testID="reload" onPress={reload}>reload</Text>
        <AskAiTrigger context={context} onPress={onAskAi} />
      </>
    );
  }

  const queryClient = createTestQueryClient();
  const view = await render(
    <TestHarness queryClient={queryClient}>
      <ResourceProbe />
    </TestHarness>,
  );

  // Run initial focus effect.
  await act(async () => {
    focusCallback?.();
  });
  await waitFor(() => {
    expect(view.getByTestId('status').props.children).toBe('ready');
    expect(view.getByTestId('data').props.children).toBe('Initial');
  });

  // Trigger focus reload: keeps 'ready' + 'Initial' without flashing 'loading'.
  await act(async () => {
    focusCallback?.();
  });
  expect(view.getByTestId('status').props.children).toBe('ready');
  expect(view.getByTestId('data').props.children).toBe('Initial');

  await act(async () => {
    resolveSecond({ label: 'Updated' });
  });
  await waitFor(() => {
    expect(view.getByTestId('data').props.children).toBe('Updated');
  });

  // Third focus reload fails: retains 'Updated' and attaches ApiError.
  await act(async () => {
    focusCallback?.();
  });
  await waitFor(() => {
    expect(view.getByTestId('status').props.children).toBe('ready');
    expect(view.getByTestId('data').props.children).toBe('Updated');
    expect(view.getByTestId('error').props.children).toBe('network');
  });

  await fireEvent.press(view.getByRole('button', { name: 'chat.askAi' }));
  expect(onAskAi).toHaveBeenCalledWith(context);

  await view.unmount();
  queryClient.clear();
});
