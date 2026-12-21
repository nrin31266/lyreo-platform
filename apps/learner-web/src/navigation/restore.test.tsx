import { StrictMode } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Outlet, useNavigate, useRoutes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { RestoreNavigation } from './restore';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function setup() {
  vi.stubGlobal('scrollY', 0);
  const scroll = vi.fn(({ top }: ScrollToOptions) => vi.stubGlobal('scrollY', top));
  vi.stubGlobal('scrollTo', scroll);
  let navigate!: ReturnType<typeof useNavigate>;
  function TestApp() {
    navigate = useNavigate();
    return useRoutes([{
      element: <><RestoreNavigation /><main id="main" tabIndex={-1}><Outlet /></main></>,
      children: [
        { index: true, element: <div data-scroll-key="list" role="region">
          <Link to="/item" data-focus-key="item:1">Item</Link>
          <input aria-label="Filter" id="filter" />
        </div> },
        { path: 'item', element: <section><Link id="home" to="/">Home</Link></section> },
      ],
    }]);
  }
  const view = render(<StrictMode><MemoryRouter><TestApp /></MemoryRouter></StrictMode>);
  return { navigate, scroll, view };
}

it('restores keyboard focus and both scroll axes per history entry, including repeated paths', async () => {
  const user = userEvent.setup();
  const { navigate, scroll } = setup();
  const region = screen.getByRole('region');
  region.scrollTop = 120;
  region.scrollLeft = 12;
  vi.stubGlobal('scrollY', 460);
  await user.tab();
  await user.keyboard('{Enter}');
  expect(document.activeElement).toBe(screen.getByRole('main'));
  expect(scroll).toHaveBeenCalledWith({ left: 0, top: 0, behavior: 'instant' });
  await user.click(screen.getByText('Home'));
  expect(screen.getByRole('region').scrollTop).toBe(0);
  screen.getByRole('region').scrollTop = 64;
  screen.getByLabelText('Filter').focus();

  await act(() => navigate(-1));
  expect(document.activeElement).toBe(screen.getByText('Home'));
  await act(() => navigate(-1));
  expect(document.activeElement).toBe(screen.getByText('Item'));
  expect(screen.getByRole('region').scrollTop).toBe(120);
  expect(screen.getByRole('region').scrollLeft).toBe(12);
  expect(window.scrollY).toBe(460);
  await act(() => navigate(2));
  expect(document.activeElement).toBe(screen.getByLabelText('Filter'));
  expect(screen.getByRole('region').scrollTop).toBe(64);
  expect(window.scrollY).toBe(0);
});

it('keeps filter focus during search updates, stores no input and restores native history on unmount', async () => {
  const original = history.scrollRestoration;
  const write = vi.spyOn(Storage.prototype, 'setItem');
  const { navigate, view } = setup();
  expect(history.scrollRestoration).toBe('manual');
  const input = screen.getByLabelText<HTMLInputElement>('Filter');
  await userEvent.setup().type(input, 'private');
  await act(() => navigate('/?open=1', { replace: true }));
  expect(document.activeElement).toBe(input);
  await act(() => navigate('/item'));
  await act(() => navigate(-1));
  expect(document.activeElement).toBe(screen.getByLabelText('Filter'));
  expect(screen.getByLabelText<HTMLInputElement>('Filter').value).toBe('');
  expect(write).not.toHaveBeenCalled();
  view.unmount();
  expect(history.scrollRestoration).toBe(original);
});

it('falls back to main when the original control is unavailable', async () => {
  const { navigate } = setup();
  const input = screen.getByLabelText('Filter');
  input.dataset.focusKey = 'removed';
  input.focus();
  await act(() => navigate('/item'));
  await act(() => navigate(-1));
  expect(document.activeElement).toBe(screen.getByRole('main'));
});

it('opens a focusable fragment without animation and tolerates malformed fragments', async () => {
  const { navigate } = setup();
  const input = screen.getByLabelText('Filter');
  input.scrollIntoView = vi.fn();
  await act(() => navigate('/#%66ilter'));
  expect(document.activeElement).toBe(input);
  expect(input.scrollIntoView).toHaveBeenCalledWith({ behavior: 'instant' });
  await act(() => navigate('/#%XX'));
  expect(document.activeElement).toBe(screen.getByRole('main'));
});
