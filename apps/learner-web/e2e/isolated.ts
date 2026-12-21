import { expect, test, type Page } from '@playwright/test';

export const issuer = 'http://localhost:18081';
export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

export async function signIn(page: Page, email: string, reload = false) {
  const current = new URL(page.url());
  if (current.origin !== issuer) {
    const returnTo = current.pathname === '/login' ? '' : '?returnTo=' + encodeURIComponent(current.pathname + current.search + current.hash);
    await page.goto('/login' + returnTo);
  }
  const form = page.locator('#kc-form-login');
  await expect(form).toBeVisible();
  if (reload) { await page.reload(); await expect(form).toBeVisible(); }
  const target = new URL(page.url());
  expect(target.origin).toBe(issuer);
  expect(target.searchParams.get('response_type')).toBe('code');
  expect(target.searchParams.get('code_challenge_method')).toBe('S256');
  expect(target.searchParams.has('code_challenge')).toBe(true);
  expect(await form.evaluate(node => new URL((node as HTMLFormElement).action).origin)).toBe(issuer);
  await page.locator('#username').fill(email);
  await page.locator('#password').fill(process.env.LEARNER_QA_PASSWORD!);
  await page.locator('#kc-login').press('Enter');
}

export function isolatedAccounts() {
  test.skip(process.env.LEARNER_AUTH_E2E !== 'isolated', 'Disposable local realm only');
  test.beforeEach(async ({ context, baseURL }) => {
    test.setTimeout(60000);
    const app = new URL(baseURL!).origin;
    expect(app).toBe('http://localhost:4174');
    await context.route('**/*', route =>
      [app, issuer].includes(new URL(route.request().url()).origin) ? route.continue() : route.abort());
  });
}
