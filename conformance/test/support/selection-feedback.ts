import type { Page } from 'playwright';

/** Capture the presentation signal without requiring a physical actuator. */
export async function recordSelectionFeedback(page: Page) {
  await page.evaluate(() => {
    Object.assign(window, {
      floatViewFeedback: {
        postMessage(signal: string) {
          document.body.dataset.feedback = (document.body.dataset.feedback ?? '') + signal;
        },
      },
    });
  });
  return () => page.locator('body').getAttribute('data-feedback');
}
