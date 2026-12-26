import { test, expect } from '@playwright/test';

test.describe('Offline Behaviour', () => {
  test('app loads and shows content when offline', async ({ page, context }) => {
    // First visit to cache
    await page.goto('./');
    await page.getByRole('button', { name: 'Get Started' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();

    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.reload();
    // Go offline
    await context.setOffline(true);
    await page.reload();
    await page.getByRole('button', { name: 'Use home plan' }).click();
    await page.getByRole('button', { name: 'Show Pull-Up demo' }).click();
    const demo = page.getByRole('dialog').getByRole('img');
    await expect.poll(() => demo.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBe(360);
    await page.getByRole('button', { name: 'Done' }).click();

    // Navigate within the app
    await page.getByRole('link', { name: 'Workout' }).click();
    await expect(page).toHaveURL('./workout');

    await page.getByRole('link', { name: 'History' }).click();
    await expect(page).toHaveURL('./history');

    // Restore online
    await context.setOffline(false);
  });

  test('IndexedDB is available for data storage', async ({ page }) => {
    await page.goto('./');
    await page.getByRole('button', { name: 'Get Started' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();

    const idbAvailable = await page.evaluate(() => {
      return typeof indexedDB !== 'undefined';
    });
    expect(idbAvailable).toBe(true);
  });
});
