import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, useNavigate } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { SplitPane } from './split-pane';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  sessionStorage.clear();
});

function Example({ id = 'study' }: { id?: string }) {
  const navigate = useNavigate();
  return (
    <>
      <SplitPane id={id} label="Transcript width" first="Transcript" second="Notes" initialPercent={45} />
      <Link to="/next">Next</Link>
      <button onClick={() => void navigate(-1)}>Back</button>
    </>
  );
}

function separator() {
  return screen.getByRole('separator', { name: 'Transcript width' });
}

function width() {
  return Number(separator().getAttribute('aria-valuenow'));
}

it('exposes the primary panel, keyboard bounds and reset', async () => {
  const user = userEvent.setup();
  render(<MemoryRouter><Example /></MemoryRouter>);
  expect(separator().getAttribute('aria-controls')).toBe(screen.getByText('Transcript').id);
  expect(separator().getAttribute('aria-orientation')).toBe('vertical');
  await user.tab();
  expect(document.activeElement).toBe(separator());
  await user.keyboard('{ArrowRight}');
  expect(width()).toBe(50);
  await user.keyboard('{Home}{ArrowLeft}');
  expect(width()).toBe(30);
  await user.keyboard('{End}{ArrowRight}');
  expect(width()).toBe(70);
  await user.dblClick(separator());
  expect(width()).toBe(45);
});

it('remembers per-pane defaults and restores untouched entries on Back', async () => {
  const user = userEvent.setup();
  const view = render(<MemoryRouter><Example /></MemoryRouter>);
  await user.click(screen.getByRole('link'));
  await user.click(separator());
  await user.keyboard('{ArrowLeft}');
  expect(width()).toBe(40);
  await user.click(screen.getByRole('button', { name: 'Back' }));
  expect(width()).toBe(45);
  await user.click(screen.getByRole('link'));
  expect(width()).toBe(40);
  view.unmount();
  render(<MemoryRouter initialEntries={[{ pathname: '/new', key: 'new' }]}><Example /></MemoryRouter>);
  expect(width()).toBe(40);
  cleanup();
  render(<MemoryRouter><Example id="other" /></MemoryRouter>);
  expect(width()).toBe(45);
});

it('tracks only the captured pointer and measures movement against usable width', () => {
  render(<MemoryRouter><Example /></MemoryRouter>);
  const handle = separator();
  const capture = vi.fn();
  Object.defineProperty(handle, 'setPointerCapture', { value: capture });
  Object.defineProperty(handle, 'offsetWidth', { value: 44 });
  Object.defineProperty(handle.parentElement, 'clientWidth', { value: 844 });
  function pointer(type: string, clientX: number, pointerId = 7) {
    const event = new MouseEvent(type, { bubbles: true, clientX });
    Object.defineProperty(event, 'pointerId', { value: pointerId });
    fireEvent(handle, event);
  }
  pointer('pointerdown', 390);
  expect(capture).toHaveBeenCalledWith(7);
  pointer('pointermove', 470, 9);
  expect(width()).toBe(45);
  pointer('pointermove', 470);
  expect(width()).toBe(55);
  pointer('pointermove', 900);
  expect(width()).toBe(70);
  pointer('lostpointercapture', 900);
  pointer('pointermove', 390);
  expect(width()).toBe(70);
});

it('continues to resize when storage is blocked', () => {
  const denied = () => { throw new DOMException('Blocked', 'SecurityError'); };
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(denied);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(denied);
  render(<MemoryRouter><Example /></MemoryRouter>);
  fireEvent.keyDown(separator(), { key: 'ArrowRight' });
  expect(width()).toBe(50);
});
