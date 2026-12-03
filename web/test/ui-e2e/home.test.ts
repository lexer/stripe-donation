import { expect, test } from '@playwright/test';

test('shows the Hello World page', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Hello, world!',
  );
});

test('sets the Hello World browser tab title', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Hello World');
});
