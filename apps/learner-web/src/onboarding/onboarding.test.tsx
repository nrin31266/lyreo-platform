import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { i18n } from '@/i18n';
import { Onboarding, type OnboardingInput } from './index';

beforeEach(async () => { await i18n.changeLanguage('en'); });
afterEach(cleanup);

function setup(onSave = vi.fn<(input: OnboardingInput) => Promise<void>>().mockResolvedValue()) {
  let navigate!: ReturnType<typeof useNavigate>;
  function Page() {
    navigate = useNavigate();
    return <Onboarding onSave={onSave} />;
  }
  render(<MemoryRouter><Page /></MemoryRouter>);
  const user = userEvent.setup();
  const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
  const radio = (name: RegExp) => screen.getByRole<HTMLInputElement>('radio', { name });
  const click = (name: string) => user.click(button(name));
  return { user, click, radio, button, navigate, onSave };
}

it('retains answers through browser and form navigation, then submits once', async () => {
  const { user, click, radio, button, navigate, onSave } = setup();
  expect(button('Continue').disabled).toBe(true);
  await user.click(radio(/TOEIC/));
  await click('750');
  await click('Continue');
  expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
  await user.click(radio(/B2/));
  await click('Continue');
  expect(screen.getByLabelText<HTMLInputElement>('Minutes per day').value).toBe('10');
  await click('20');
  expect(screen.getByText('140 minutes a week')).toBeTruthy();
  await click('Back');
  expect(radio(/B2/).checked).toBe(true);
  await act(() => navigate(-1));
  expect(radio(/TOEIC/).checked).toBe(true);
  expect(screen.getByLabelText<HTMLInputElement>('Target TOEIC score').value).toBe('750');
  await click('Continue');
  await click('Continue');
  expect(onSave).not.toHaveBeenCalled();
  await user.dblClick(button('Save and start'));
  expect(onSave).toHaveBeenCalledTimes(1);
  expect(onSave).toHaveBeenCalledWith({ goal: 'TOEIC', currentLevel: 'B2', toeicTargetScore: 750, dailyMinutes: 20 });
  expect(button('Saving…').disabled).toBe(true);
});

it('rejects malformed targets, bounds minutes and omits the previous TOEIC score after a change', async () => {
  const { user, click, radio, button, onSave } = setup();
  await user.click(radio(/TOEIC/));
  const score = screen.getByLabelText('Target TOEIC score');
  for (const text of ['9', '991', '601', '6e2', '7.5']) {
    await user.clear(score);
    await user.type(score, text);
    expect(button('Continue').disabled).toBe(true);
  }
  await user.clear(score);
  await user.type(score, '988');
  await click('Decrease target score');
  expect((score as HTMLInputElement).value).toBe('985');
  await click('Increase target score');
  expect(button('Increase target score').disabled).toBe(true);
  await click('Continue');
  await user.click(radio(/not sure/));
  await click('Continue');
  await click('Change goal');
  await user.click(radio(/work/));
  await click('Continue');
  await click('Continue');
  const minutes = screen.getByLabelText('Minutes per day');
  for (const text of ['4', '1.5', '241', '60s']) {
    await user.clear(minutes);
    await user.type(minutes, text);
    expect(button('Save and start').disabled).toBe(true);
  }
  await user.clear(minutes);
  await user.type(minutes, '240');
  await user.keyboard('{Enter}');
  expect(onSave).toHaveBeenCalledWith({ goal: 'WORK', currentLevel: 'UNKNOWN', toeicTargetScore: null, dailyMinutes: 240 });
});

it('keeps the plan on failure, hides server details and retries the same payload in Vietnamese', async () => {
  await i18n.changeLanguage('vi');
  const { user, click, radio, onSave } = setup();
  onSave.mockRejectedValueOnce(new Error('private backend error'));
  await user.click(radio(/Giao tiếp/));
  await click('Tiếp tục');
  await user.click(radio(/A1/));
  await click('Tiếp tục');
  await click('Lưu và bắt đầu');
  expect(screen.getByRole('alert').textContent).toContain('Chưa thể xác nhận');
  expect(document.body.textContent).not.toContain('private backend error');
  await click('Thử lại');
  expect(onSave).toHaveBeenCalledTimes(2);
  expect(onSave.mock.calls[1]).toEqual(onSave.mock.calls[0]);
});
