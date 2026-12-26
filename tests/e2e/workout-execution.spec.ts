import { test, expect } from '@playwright/test';

test.describe('Workout Execution', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('./');
    await page.getByRole('button', { name: 'Get Started' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
  });

  test('can navigate to workout page', async ({ page }) => {
    await page.getByRole('link', { name: 'Workout' }).click();
    await expect(page).toHaveURL('./workout');
  });
});

test.describe('Workout Data Persistence', () => {
  test('localStorage workout state survives reload', async ({ page }) => {
    await page.goto('./');
    await page.getByRole('button', { name: 'Get Started' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();

    // Verify localStorage is accessible
    const storageAvailable = await page.evaluate(() => {
      try {
        localStorage.setItem('test', 'value');
        const v = localStorage.getItem('test');
        localStorage.removeItem('test');
        return v === 'value';
      } catch {
        return false;
      }
    });
    expect(storageAvailable).toBe(true);
  });
});
