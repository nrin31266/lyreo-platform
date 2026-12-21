import { DisplayProvider } from './pages/display-preferences';
import { ThemeProvider } from './theme';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import './i18n';
import './styles/main.css';
import { routes } from './app';
import { startSession } from './auth/session';
import { retryRead } from './api/errors';

const entry = new URL(window.location.href);
if (['/auth/callback', '/auth/logout'].includes(entry.pathname)) history.replaceState(null, '', '/');
const router = createBrowserRouter(routes);
const client = new QueryClient({ defaultOptions: {
  queries: { retry: retryRead, networkMode: 'always', refetchOnReconnect: true },
  mutations: { retry: false, networkMode: 'always' },
} });
startSession(entry, path => router.navigate(path, { replace: true }), () => client.clear());
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <ThemeProvider><DisplayProvider><RouterProvider router={router} /></DisplayProvider></ThemeProvider>
    </QueryClientProvider>
  </StrictMode>,
);
