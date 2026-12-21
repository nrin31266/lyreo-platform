import { fireEvent, within } from '@testing-library/react-native';
import { mockPush, mockReplace, renderToeic } from './toeic-test-harness';
import { ToeicHubTab } from '../components/toeic-hub-tab';
import { ToeicCatalogDetailScreen } from '../toeic-catalog-detail-screen';
import { ToeicCollectionScreen } from '../toeic-collection-screen';
import type { ToeicCatalogItem } from '../toeic-types';
import { catalog, sessionId, testId } from './toeic-fixtures';

it('shows the 1-level TOEIC hub with collection chips, stats, dual buttons, ToeicModeSheet, and draft resume/discard', async () => {
  const expiresAt = new Date(Date.now() + 120_000).toISOString();
  const freeItem: ToeicCatalogItem = {
    ...catalog,
    id: '10000000-0000-4000-8000-000000000029',
    title: 'ETS 2024 Free Mini',
    year: 2024,
    accessMode: 'PUBLIC',
    locked: false,
    requiredFeatureKey: null,
    attemptCount: 2,
    bestTotalScaledScore: 840,
  };
  const plus2024: ToeicCatalogItem = {
    ...catalog,
    id: '10000000-0000-4000-8000-000000000030',
    title: 'ETS 2024 Plus Test',
    year: 2024,
    accessMode: 'FEATURE',
    locked: true,
    lockReason: 'FEATURE_GRANT_REQUIRED',
  };
  const all = [
    { ...catalog, attemptCount: 1, bestAccuracyPercent: 78 },
    freeItem,
    plus2024,
  ];
  let openDrafts = [{ id: sessionId, catalogId: testId, title: 'Open draft', mode: 'DRILL', expiresAt }];

  const request = jest.fn(async (path: string, init?: RequestInit): Promise<unknown> => {
    if (path === `/api/v1/assessment-sessions/${sessionId}` && init?.method === 'DELETE') {
      openDrafts = [];
      return undefined;
    }
    if (path === '/api/v1/toeic/catalog/filters') {
      return {
        years: [2026, 2024],
        collections: [
          { year: 2026, testCount: 1, freeCount: 0, plusCount: 1 },
          { year: 2024, testCount: 2, freeCount: 1, plusCount: 1 },
        ],
      };
    }
    if (path.startsWith('/api/v1/toeic/catalog/page')) {
      const qs = path.split('?')[1] ?? '';
      const params = new URLSearchParams(qs);
      const year = params.get('year') ? Number(params.get('year')) : null;
      const accessMode = params.get('accessMode');
      const items = all.filter((item) => (!year || item.year === year) && (!accessMode || item.accessMode === accessMode));
      return { items, page: 0, hasMore: false };
    }
    if (path === `/api/v1/toeic/catalog/${freeItem.id}`) return freeItem;
    if (path.startsWith('/api/v1/assessment-sessions?domain=toeic&status=OPEN')) return { items: openDrafts };
    throw new Error(path);
  });

  const screen = await renderToeic(<ToeicHubTab quickPart5={null} />, request);
  expect(await screen.findByText('TOEIC sample test')).toBeTruthy();
  expect(screen.getByText('ETS 2024 Free Mini')).toBeTruthy();
  expect(screen.getByText('840/990')).toBeTruthy();
  expect(screen.getByRole('tab', { name: /2024/ })).toBeTruthy();

  // Resume open draft from banner
  expect(await screen.findByText('Open draft')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Resume test' }));
  expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({ params: { kind: 'RESUME', sessionId } }));

  // Discard open draft
  await fireEvent.press(screen.getByLabelText('Discard draft'));
  expect(await screen.findByText('Discard draft session?')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Discard' }));
  await screen.findByText('750');
  expect(request).toHaveBeenCalledWith(
    `/api/v1/assessment-sessions/${sessionId}`,
    expect.objectContaining({ method: 'DELETE' }),
  );

  // Filter by 2024 collection underline tab
  mockPush.mockClear();
  await fireEvent.press(screen.getByRole('tab', { name: /2024/ }));
  expect(await screen.findByText('ETS 2024 Free Mini')).toBeTruthy();
  expect(screen.queryByText('TOEIC sample test')).toBeNull();

  // 1-tap Mock test on unlocked test
  const freeCardButtons = screen.getAllByText('Mock test');
  await fireEvent.press(freeCardButtons[0]!);
  expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({
    params: expect.objectContaining({ testId: freeItem.id, kind: 'CREATE_FULL_TEST' }),
  }));

  // 1-tap Practice opens ToeicModeSheet with Untimed (STUDY) default & optional timer
  mockPush.mockClear();
  const practiceButtons = screen.getAllByText('Drill parts');
  await fireEvent.press(practiceButtons[0]!);
  const sheet = await screen.findByLabelText('ETS 2024 Free Mini');
  expect(within(sheet).getByText('Untimed')).toBeTruthy();
  await fireEvent.press(within(sheet).getByText('Start drill'));
  expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({
    params: expect.objectContaining({
      testId: freeItem.id,
      kind: 'CREATE_DRILL',
      practiceStyle: 'STUDY',
    }),
  }));

  // Tapping locked test action shows Paywall
  mockPush.mockClear();
  await fireEvent.press(screen.getAllByText('Mock test')[1]!);
  expect(await screen.findByText('Unlock Lyreo Plus')).toBeTruthy();
  expect(mockPush).not.toHaveBeenCalled();

  await screen.unmount();
});

it('opens locked part breakdown and paywall, and starts a Plus multi-part STUDY or DRILL on detail screen', async () => {
  const request = jest.fn(async (path: string): Promise<ToeicCatalogItem | { items: [] }> => path.endsWith(testId)
    ? { ...catalog, locked: true, lockReason: 'FEATURE_GRANT_REQUIRED' } : { items: [] });
  const locked = await renderToeic(<ToeicCatalogDetailScreen route={{ testId }} />, request);
  expect(await locked.findByText('Part 2 · Question–response')).toBeTruthy();
  await fireEvent.press(locked.getByText('Start full test'));
  expect(await locked.findByText('Unlock Lyreo Plus')).toBeTruthy();
  expect(mockPush).not.toHaveBeenCalled();
  await locked.unmount();

  request.mockImplementation(async (path) => path.endsWith(testId) ? catalog : { items: [] });
  const plus = await renderToeic(<ToeicCatalogDetailScreen route={{ testId }} />, request);
  await fireEvent.press(await plus.findByText('Part drill'));
  expect(plus.getByText('Untimed')).toBeTruthy();
  await fireEvent.press(plus.getByText('Start drill'));
  expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({
    params: expect.objectContaining({ testId, kind: 'CREATE_DRILL', parts: '[2,5]', practiceStyle: 'STUDY' }),
  }));
});

it('supports ToeicCollectionScreen standalone filtering route', async () => {
  const freeItem: ToeicCatalogItem = {
    ...catalog,
    id: '10000000-0000-4000-8000-000000000029',
    title: 'ETS 2024 Free Mini',
    year: 2024,
    accessMode: 'PUBLIC',
    requiredFeatureKey: null,
  };
  const plus2024: ToeicCatalogItem = {
    ...catalog,
    id: '10000000-0000-4000-8000-000000000030',
    title: 'ETS 2024 Plus Test',
    year: 2024,
    accessMode: 'FEATURE',
  };
  const request = jest.fn(async (path: string) => {
    if (path.startsWith('/api/v1/toeic/catalog/page')) {
      const params = new URLSearchParams(path.split('?')[1] ?? '');
      const accessMode = params.get('accessMode');
      const items = [freeItem, plus2024].filter((item) => !accessMode || item.accessMode === accessMode);
      return { items, page: 0, hasMore: false };
    }
    throw new Error(path);
  });

  const collectionScreen = await renderToeic(<ToeicCollectionScreen route={{ year: 2024 }} />, request);
  expect(await collectionScreen.findByText('ETS 2024 Free Mini')).toBeTruthy();
  expect(collectionScreen.getByText('ETS 2024 Plus Test')).toBeTruthy();

  await fireEvent.press(collectionScreen.getByRole('button', { name: 'Free' }));
  expect(await collectionScreen.findByText('ETS 2024 Free Mini')).toBeTruthy();
  expect(collectionScreen.queryByText('ETS 2024 Plus Test')).toBeNull();

  await fireEvent.press(collectionScreen.getByText('ETS 2024 Free Mini'));
  expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({
    pathname: '/(app)/toeic-test',
    params: { testId: freeItem.id },
  }));
  await collectionScreen.unmount();
});

it('guards against duplicate OPEN sessions on TOEIC detail and renders FULL_TEST part rows cleanly', async () => {
  const expiresAt = new Date(Date.now() + 7200_000).toISOString();
  const request = jest.fn(async (path: string, init?: RequestInit) => {
    if (path === `/api/v1/assessment-sessions/${sessionId}` && init?.method === 'DELETE') return undefined;
    if (path.endsWith(testId)) return catalog;
    if (path.startsWith('/api/v1/assessment-sessions?domain=toeic&status=OPEN')) {
      return {
        items: [{ id: sessionId, catalogId: testId, title: catalog.title, mode: 'FULL_TEST', createdAt: new Date().toISOString(), expiresAt }],
      };
    }
    throw new Error(path);
  });

  const detail = await renderToeic(<ToeicCatalogDetailScreen route={{ testId }} />, request);
  expect(await detail.findByText('Part 2 · Question–response')).toBeTruthy();
  expect(detail.getByText('P2')).toBeTruthy();
  expect(detail.getByText('P5')).toBeTruthy();
  expect(await detail.findByText('Test in progress')).toBeTruthy();

  await fireEvent.press(detail.getByText('Start full test'));
  expect(await detail.findByText('You have a draft in progress')).toBeTruthy();
  expect(mockPush).not.toHaveBeenCalled();

  await fireEvent.press(detail.getByRole('button', { name: 'Discard & start new' }));
  for (let i = 0; i < 20 && mockPush.mock.calls.length === 0; i++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  expect(request).toHaveBeenCalledWith(
    `/api/v1/assessment-sessions/${sessionId}`,
    expect.objectContaining({ method: 'DELETE' }),
  );
  expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({
    params: expect.objectContaining({ testId, kind: 'CREATE_FULL_TEST' }),
  }));
  await detail.unmount();
});

it('shows the assigned full test and waits for an explicit start before replacing path setup', async () => {
  const curriculumContext = {
    pathId: '10000000-0000-4000-8000-000000000101', itemId: '10000000-0000-4000-8000-000000000102',
    sectionTitle: 'Exam preparation', contentType: 'TOEIC_TEST' as const, config: { parts: [2, 5] },
  };
  const request = jest.fn(async (path: string) => path.endsWith(testId) ? catalog : { items: [] });
  const detail = await renderToeic(<ToeicCatalogDetailScreen route={{ testId, curriculumContext }} />, request);
  expect(await detail.findByText('Exam preparation')).toBeTruthy();
  expect(detail.queryByText('Part drill')).toBeNull();
  expect(mockReplace).not.toHaveBeenCalled();
  await fireEvent.press(detail.getByText('Start full test'));
  expect(mockReplace).toHaveBeenCalledWith(expect.objectContaining({
    params: expect.objectContaining({ testId, kind: 'CREATE_FULL_TEST', curriculumContext: JSON.stringify(curriculumContext) }),
  }));
  expect(mockPush).not.toHaveBeenCalled();
  await detail.unmount();
});
