import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { i18n } from '@/i18n';
import { LookupLayout, useLookup } from './layer';

vi.mock('./search', () => ({ Search: ({ initialTerm }: { initialTerm: string }) =>
  <input type="search" defaultValue={initialTerm} /> }));

function Studio() {
  const open = useLookup();
  return <>
    <audio data-testid="player" />
    <button data-lookup="sentence" onClick={() => open({ term: 'Speak', context: { sentence: 'Speak clearly' } })}>
      Speak clearly
    </button>
  </>;
}

beforeEach(async () => {
  await i18n.changeLanguage('en');
  render(<MemoryRouter><Routes>
    <Route element={<Outlet context={{ me: { id: 'learner' } }} />}>
      <Route element={<LookupLayout />}><Route index element={<Studio />} /></Route>
    </Route>
  </Routes></MemoryRouter>);
});
afterEach(cleanup);

it('resizes pinned lookup without replacing playback and clears the panel on hide', async () => {
  const user = userEvent.setup();
  const player = screen.getByTestId('player');
  await user.click(screen.getByText('Speak clearly'));
  await screen.findByDisplayValue('Speak');
  await user.click(screen.getByText('Pin beside page'));
  const panel = screen.getByRole('complementary');
  expect(document.activeElement).toBe(screen.getByRole('searchbox'));
  fireEvent.change(screen.getByLabelText('Lookup width'), { target: { value: '45' } });
  fireEvent.change(screen.getByLabelText('Lookup height'), { target: { value: '60' } });
  expect(panel.parentElement?.style.getPropertyValue('--lookup-columns')).toContain('45fr');
  expect(panel.parentElement?.style.getPropertyValue('--lookup-height')).toBe('60dvh');
  expect(screen.getByTestId('player')).toBe(player);
  fireEvent(document, new CustomEvent('lyreo:hide-context'));
  expect(screen.queryByRole('complementary')).toBeNull();
  expect(screen.queryByDisplayValue('Speak')).toBeNull();
  expect(screen.getByTestId('player')).toBe(player);
});

it('dismisses a selected phrase when the transcript becomes hidden', () => {
  const range = document.createRange();
  range.selectNodeContents(screen.getByText('Speak clearly'));
  window.getSelection()?.removeAllRanges();
  window.getSelection()?.addRange(range);
  fireEvent(document, new Event('selectionchange'));
  expect(screen.getByText(/Look up .*Speak clearly/)).toBeTruthy();
  fireEvent(document, new CustomEvent('lyreo:hide-context'));
  expect(screen.queryByText(/Look up .*Speak clearly/)).toBeNull();
  expect(window.getSelection()?.toString()).toBe('');
});
