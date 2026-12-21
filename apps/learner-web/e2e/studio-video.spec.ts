import { expect, test } from '@playwright/test';
import { button, isolatedAccounts, signIn } from './isolated';

test.use({ screenshot: 'off', video: 'off', trace: 'off' });
isolatedAccounts();

const lesson = '/lessons/81000000-0000-4000-8000-000000000006';
const watch = '/activities/84000000-0000-4000-8000-000000000061';

test('Watch keeps YouTube controls exposed and seeks in clip time', async ({ page }) => {
  // Keep Core and the app player real. Only the external iframe clock is controlled.
  await page.addInitScript(() => {
    if (location.origin !== 'http://localhost:4174' || window !== window.top) return;
    type Options = ConstructorParameters<NonNullable<Window['YT']>['Player']>[1];
    class Player {
      frame = document.createElement('iframe');
      events: Options['events'];
      constructor(target: HTMLElement, options: Options) {
        this.events = options.events;
        this.frame.title = options.videoId;
        this.frame.width = options.width;
        this.frame.height = options.height;
        this.frame.dataset.controls = String(options.playerVars.controls);
        target.replaceWith(this.frame);
        queueMicrotask(() => this.events.onReady());
      }
      cueVideoById({ startSeconds, endSeconds }: { startSeconds: number; endSeconds?: number }) {
        this.frame.dataset.start = String(startSeconds);
        this.frame.dataset.end = String(endSeconds);
        this.frame.dataset.time = String(startSeconds);
        this.events.onStateChange({ data: 5 });
      }
      playVideo() { this.events.onStateChange({ data: 1 }); }
      pauseVideo() { this.events.onStateChange({ data: 2 }); }
      seekTo(seconds: number) { this.frame.dataset.time = String(seconds); }
      getCurrentTime() { return Number(this.frame.dataset.time); }
      getDuration() { return 90; }
      getPlaybackRate() { return 1; }
      getAvailablePlaybackRates() { return [1]; }
      setPlaybackRate() { this.events.onPlaybackRateChange(); }
      destroy() { this.frame.remove(); }
    }
    window.YT = { Player };
  });
  await page.goto(lesson + watch);
  await signIn(page, process.env.LEARNER_QA_EMAIL!);

  const frame = page.locator('iframe[title="QAclip00006"]');
  const position = page.getByRole('slider', { name: 'Position', exact: true });
  await expect(frame).toHaveAttribute('data-controls', '1');
  await expect(frame).toHaveAttribute('data-start', '1.2');
  await expect(frame).toHaveAttribute('data-end', '31.2');
  await expect(position).toHaveAttribute('max', '30000');
  await frame.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(frame).toBeInViewport({ ratio: 0.51 });
  await button(page, 'Play').click();
  await expect(button(page, 'Pause')).toBeVisible();
  await expect(position).toHaveValue('0');
  await frame.evaluate(node => { node.dataset.time = '2.2'; });
  await expect(position).toHaveValue('1000');

  await page.locator('#main').focus();
  await page.keyboard.press('ArrowRight');
  await expect(frame).toHaveAttribute('data-time', '4.2');
  await expect(position).toHaveValue('3000');
  await expect.poll(() => frame.evaluate(node => {
    const box = node.getBoundingClientRect();
    // Sample the picture and the native control strip, including both lower corners.
    return [0.5, 0.9].every(y => [0.08, 0.5, 0.92].every(x =>
      document.elementFromPoint(box.left + x * box.width, box.top + y * box.height) === node));
  })).toBe(true);
  await page.keyboard.press('ArrowLeft');
  await expect(frame).toHaveAttribute('data-time', '1.2');
  await expect(position).toHaveValue('0');
});
