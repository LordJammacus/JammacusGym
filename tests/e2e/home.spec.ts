import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Get Started' }).click();
  await page.getByRole('button', { name: 'LB', exact: true }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Use home plan' }).click();
  await expect(page.getByRole('heading', { name: 'A · Pull-ups & bench' })).toBeVisible();
});

test('empty sessions stay out of History', async ({ page }) => {
  await page.getByRole('button', { name: 'Start Workout' }).click();
  await page.getByLabel('Reps', { exact: true }).fill('0');
  await expect(page.getByRole('button', { name: 'Complete Set' })).toBeDisabled();
  await page.getByRole('button', { name: 'Options' }).click();
  await page.getByRole('button', { name: 'Abandon workout' }).click();
  await page.getByRole('button', { name: 'Abandon', exact: true }).click();
  await page.getByRole('link', { name: 'History' }).click();
  await expect(page.getByText(/Log your first rep/)).toBeVisible();
});

test('shows the demo, logs bodyweight, resumes, and advances the rotation', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Start Workout').click();
  await button('Show Pull-Up demo').click();
  const demo = page.getByRole('dialog').getByRole('img');
  await expect.poll(() => demo.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBe(360);
  await button('Done').click();
  await button('Warm-up').click();
  await button('Log warm-up set').click();
  await expect(page.getByText(/Set 1 of 3/)).toBeVisible();
  await button('Complete Set').click();
  await expect(page.getByText(/Set 2 of 3/)).toBeVisible();
  await button('Skip rest').click();
  await button('Options').click();
  await button('Finish later').click();
  await expect(page.getByText(/2 sets · 8 reps/)).toBeVisible();
  await button('Finish remaining').click();
  await expect(page.getByText(/Set 2 of 3/)).toBeVisible();
  await button('Next exercise').click();
  await button('Next exercise').click();
  await page.getByLabel('Weight', { exact: true }).fill('75');
  await expect(button('Complete Set')).toBeDisabled();
  await page.getByLabel('Weight', { exact: true }).fill('45');
  await button('Complete Set').click();
  await button('Finish').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Finish' }).click();
  await button('Done').click();
  await page.getByRole('link', { name: 'Today', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'B · Incline & arms' })).toBeVisible();
  await expect(page.getByText('45lb × 6')).toBeVisible();
  await expect(page.getByText('4 reps', { exact: true })).toBeVisible();
});
