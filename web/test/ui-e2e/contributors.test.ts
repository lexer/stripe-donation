import { expect, test } from '@playwright/test';

test('shows the contributors seeded into the test database', async ({
  page,
}) => {
  await page.goto('/contributors');
  await expect(
    page.getByRole('heading', { name: 'Contributors' }),
  ).toBeVisible();
  await expect(page.getByRole('listitem')).toHaveText([
    'Iris Testwell',
    'Theo Fixture',
  ]);
});
