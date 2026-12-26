import { test, expect } from '@playwright/test';

test.describe('Data Persistence', () => {
  test('settings persist across page reload', async ({ page }) => {
    await page.goto('./');
    await page.getByRole('button', { name: 'Get Started' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();

    // Navigate to settings via More hub
    await page.getByRole('button', { name: 'More' }).click();
    await expect(page).toHaveURL('./more');
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page).toHaveURL('./settings');

    // Change units to lb
    await page.getByRole('button', { name: 'Pounds (lb)' }).click();

    // Reload page
    await page.reload();

    // Verify lb is still selected
    const lbButton = page.getByRole('button', { name: 'Pounds (lb)' });
    await expect(lbButton).toBeVisible();
    const classes = await lbButton.getAttribute('class');
    expect(classes).toContain('bg-brand');
  });

  test('onboarding only shows once', async ({ page }) => {
    await page.goto('./');
    await page.getByRole('button', { name: 'Get Started' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();

    // Reload
    await page.reload();

    // Onboarding should not appear again
    const getStartedAgain = page.getByRole('button', { name: 'Get Started' });
    await expect(getStartedAgain).not.toBeVisible();
  });
});
