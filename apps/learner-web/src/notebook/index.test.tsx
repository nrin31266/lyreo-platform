import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { HttpError } from '@/api/client';
import { i18n } from '@/i18n';
import { Component } from './index';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/auth/gate', () => ({ useLearner: () => ({ api: { request }, me: { id: 'learner' } }) }));
afterEach(() => { cleanup(); request.mockReset(); });

it('autosaves plain text, retains the local draft on a conflict and saves a separate copy', async () => {
  const writes: { path: string; expectedVersion: number; body: string }[] = [];
  request.mockImplementation(async (path: string, options: RequestInit) => {
    if (options.method !== 'PUT') return [];
    writes.push({ path, ...JSON.parse(String(options.body)) });
    if (writes.length === 2) throw new HttpError(409, 'STATE_CONFLICT');
  });
  render(<I18nextProvider i18n={i18n}><MemoryRouter><QueryClientProvider client={new QueryClient()}>
    <Component />
  </QueryClientProvider></MemoryRouter></I18nextProvider>);
  fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Draft' } });
  fireEvent.change(screen.getByLabelText('Your own text'), { target: { value: '<img src=x>' } });
  expect(screen.queryByRole('img')).toBeNull();
  await waitFor(() => expect(writes).toHaveLength(1), { timeout: 3000 });
  expect(writes[0]).toMatchObject({ expectedVersion: 0, body: '<img src=x>' });
  await screen.findByText('Saved');
  fireEvent.change(screen.getByLabelText('Your own text'), { target: { value: 'Local' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Save a copy' }));
  await waitFor(() => expect(writes).toHaveLength(3));
  expect(writes[1]).toMatchObject({ expectedVersion: 1, path: writes[0].path });
  expect(writes[2]).toMatchObject({ expectedVersion: 0, body: 'Local' });
  expect(writes[2].path).not.toBe(writes[0].path);
});
