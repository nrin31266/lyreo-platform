import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { i18n } from '@/i18n';
import { Component } from './index';
const request = vi.hoisted(() => vi.fn());
vi.mock('@/auth/gate', () => ({ useLearner: () => ({ api: { request } }) }));
beforeEach(async () => { await i18n.changeLanguage('en'); request.mockClear(); request.mockImplementation(async (path: string) => {
  if (path.includes('/summary')) return { level: 2, xp: 120, xpIntoCurrentLevel: 20, xpToNextLevel: 80, xpPerLevel: 100, diamondBalance: 7, currentStreak: 3, longestStreak: 4, studiedToday: true, maxLevelReached: false };
  if (path.includes('/missions')) return [{ missionId: 'm', title: 'Study today', recurrence: 'DAILY', target: 2, progress: 2, completed: true, claimed: false, xpReward: 10, diamondReward: 2, periodKey: '2026-12-21', periodEndsAt: null }];
  if (path.includes('/achievements')) return [{ achievementId: 'a', title: 'First step', description: 'Start learning', target: 1, progress: 1, unlocked: true, xpReward: 5, diamondReward: 2 }];
  if (path.includes('/ledger')) return { balance: 7, items: [] };
  throw new Error(path);
}); });
it('renders server verified level, mission claim and achievement', async () => { render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><Component /></MemoryRouter></QueryClientProvider>); expect(await screen.findByRole('heading', { name: 'Your learning rewards' })).toBeVisible(); await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(4)); await vi.waitFor(() => expect(screen.getByText('Study today')).toBeVisible()); expect(screen.getByRole('button', { name: 'Claim reward' })).toBeEnabled(); expect(screen.getByText('First step')).toBeVisible(); });
