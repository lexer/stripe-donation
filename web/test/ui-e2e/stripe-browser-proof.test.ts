import { expect, test } from '@playwright/test';

test('real hosted card fields complete a sandbox payment', async ({ page }) => {
  await page.goto('/test/tooling/stripe-proof.html');
  const payment = page
    .frameLocator('#payment-element iframe[title="Secure payment input frame"]')
    .last();
  await payment.getByLabel('Card number').fill('4242424242424242');
  await payment.getByLabel('Expiration date').fill('12/34');
  await payment.getByLabel('Security code').fill('123');
  const postalCode = payment.getByLabel('ZIP code');
  if (await postalCode.isVisible()) await postalCode.fill('94103');
  await page.getByRole('button', { name: 'Donate $1.00' }).click();
  await expect(page.getByRole('status')).toHaveText('Donation succeeded');
});
