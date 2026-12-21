import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { i18n } from '@/i18n';
import { Component } from './index';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/auth/gate', () => ({ useLearner: () => ({
  api: { request },
  me: { id: 'learner', displayName: 'An' },
  profile: { displayName: 'An', goal: 'WORK', currentLevel: 'B1', dailyMinutes: 15 },
}) }));

beforeEach(async () => {
  await i18n.changeLanguage('en');
  request.mockImplementation(async (path: string) => {
    if (path === '/api/v1/curriculum/continue') return { hasNext: true, pathName: 'Work path', sectionTitle: 'Basics', contentType: 'LESSON', contentTitle: 'At the station', completedRequiredItems: 1, totalRequiredItems: 4 };
    if (path === '/api/v1/analytics/overview') return { hasHistory: true, today: { studySeconds: 300 }, week: { activeDays: 2, lessonCount: 1 } };
    if (path === '/api/v1/vocabulary/collections') return [{ id: 'default', dueCount: 3 }];
    throw new Error(path);
  });
  localStorage.clear();
});

it('shows continue learning, real due count and the personal time box', async () => {
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><Component /></MemoryRouter></QueryClientProvider>);
  expect(await screen.findByRole('heading', { name: 'At the station' })).toBeVisible();
  expect(screen.getByText('3 words due')).toBeVisible();
  expect(screen.getByRole('button', { name: '15 min' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('link', { name: 'Continue' })).toHaveAttribute('href', '/lessons');
});
