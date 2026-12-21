import { expect, test } from '@playwright/test';
import { button, signIn } from './isolated';

test.describe('vocabulary study and practice', () => {
  test.describe.configure({ mode: 'serial' });
  test('studies a real pack and submits a Guess Word answer', async ({ page }) => {
    await page.goto('/vocabulary');
    await signIn(page, process.env.LEARNER_QA_EMAIL!);
    await page.waitForURL(/\/vocabulary/);

    await expect(page.getByRole('heading', { name: 'Vocabulary packs' })).toBeVisible();
    await page.getByRole('button').filter({ hasText: 'Everyday Basics' }).click();
    await expect(page.getByRole('heading', { name: 'Everyday Basics' })).toBeVisible();
    await page.getByRole('button', { name: /Unit 1: A2/ }).click();
    await expect(page.getByRole('heading', { name: 'A2 · Demo Core' })).toBeVisible();
    await button(page, 'Study flashcards').click();
    await expect(page.getByRole('button', { name: 'Show answer' })).toBeVisible();
    await page.getByRole('button', { name: 'Show answer' }).click();
    await expect(page.getByRole('button', { name: 'Good' })).toBeVisible();
    await page.getByRole('button', { name: 'Good' }).click();
    await expect(page.getByText(/2\/\d+/)).toBeVisible();

    await page.goto('/vocabulary/practice?unit=50000000-0000-0000-0000-000000000221');
    await expect(page.getByRole('heading', { name: 'Vocabulary practice' })).toBeVisible();
    await button(page, 'Start practice').click();
    const answer = page.getByRole('textbox', { name: 'Answer' });
    await answer.fill('schedule');
    await answer.press('Enter');
    await expect(page.getByRole('status')).toContainText(/Correct|Try again/);
  });

  test('opens the personal collection and due queue on a narrow phone viewport', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/vocabulary/collections');
    await signIn(page, process.env.LEARNER_QA_EMAIL!);
    await page.waitForURL(/\/vocabulary\/collections/);
    await expect(page.getByRole('heading', { name: 'My vocabulary collections' })).toBeVisible();
    await expect(page.getByRole('button').filter({ hasText: /Saved|Đã lưu/ }).first()).toBeVisible();
  });
});
