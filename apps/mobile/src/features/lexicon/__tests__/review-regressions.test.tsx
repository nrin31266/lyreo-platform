import { fireEvent, render, renderHook, act } from '@testing-library/react-native';
import { SearchInput } from '@/components/ui/search-input';
import { ApiError } from '@/api/errors';
import { useRetryCooldown } from '../use-retry-cooldown';
import { LexiconAttribution } from '../components/lexicon-attribution';
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/providers/AppThemeProvider', () => ({ useAppTheme: () => ({ colors: {} }), useOptionalAppTheme: () => ({ colors: {} }) }));

it('keeps clear usable alongside the spinner while loading', async () => {
  const change = jest.fn();
  const screen = await render(<SearchInput value="hello" loading clearLabel="Clear search" onChangeText={change} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Clear search' }));
  expect(change).toHaveBeenCalledWith('');
  await screen.unmount();
});
it('never counts down an hour for a missing recording but respects temporary retry delays', async () => {
  jest.useFakeTimers();
  const missing = new ApiError({ kind: 'notFound', status: 404, retryAfterSeconds: 3600 });
  const busy = new ApiError({ kind: 'server', status: 503, retryAfterSeconds: 2 });
  const hook = await renderHook<number, { error: ApiError }>(({ error }) => useRetryCooldown(error), { initialProps: { error: missing } });
  expect(hook.result.current).toBe(0);
  await hook.rerender({ error: busy });
  expect(hook.result.current).toBe(2);
  await act(async () => { jest.advanceTimersByTime(2100); });
  expect(hook.result.current).toBe(0);
  await hook.unmount();
  jest.useRealTimers();
});

it('honors a restored review deadline and stops ticking when it expires', async () => {
  jest.useFakeTimers();
  try {
    const retryAt = Date.now() + 3000;
    const start = jest.spyOn(global, 'setInterval');
    const stop = jest.spyOn(global, 'clearInterval');
    const hook = await renderHook(() => useRetryCooldown(null, retryAt));
    expect(hook.result.current).toBe(3);
    await act(async () => { jest.advanceTimersByTime(3000); });
    expect(hook.result.current).toBe(0);
    expect(stop).toHaveBeenCalledWith(start.mock.results[0].value);
    await hook.unmount();
  } finally {
    jest.restoreAllMocks();
    jest.useRealTimers();
  }
});

it('keeps complete source metadata readable through nested native disclosures', async () => {
  const raw = JSON.stringify({ upstream_dump_date: '2026-09-02', files: [{ path: 'source.gz', size_bytes: 23 }] });
  const view = await render(<LexiconAttribution licenseText="Full source license" sourceMetadataJson={raw} sources={['viwiktionary', 'enwiktionary']} />);
  await fireEvent.press(view.getByRole('button', { name: 'lexicon.attribution' }));
  expect(view.getByText('Full source license')).toBeTruthy();
  expect(view.getByText('lexicon.sourceVi')).toBeTruthy();
  expect(view.queryByText(raw)).toBeNull();
  await fireEvent.press(view.getByRole('button', { name: 'lexicon.sourceDetails' }));
  expect(view.getByText('2026-09-02')).toBeTruthy();
  expect(view.getByText('source.gz')).toBeTruthy();
  await fireEvent.press(view.getByRole('button', { name: 'lexicon.sourceDetails' }));
  expect(view.queryByText('source.gz')).toBeNull();
  await fireEvent.press(view.getByRole('button', { name: 'lexicon.attribution' }));
  expect(view.queryByText('Full source license')).toBeNull();
  await view.unmount();
});
