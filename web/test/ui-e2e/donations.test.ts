import { expect, test } from '@playwright/test';
import { DonationFixture } from '../../../backend/test/support/donation-fixture';
import { donate, enterCard, freshForm, ready } from './donation-page';

test.beforeEach(() =>
  DonationFixture.clearAll(process.env.TEST_DATABASE_URL ?? ''),
);

test('a successful card donation shows confirmation and resets the form', async ({
  page,
}) => {
  await ready(page);
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: 'Loading secure donation form' }),
  ).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Donation amount' }).fill('1.01');
  await enterCard(page, '4242424242424242');
  await page.getByRole('textbox', { name: 'Donation amount' }).press('Enter');
  await expect(
    page.getByRole('status').filter({ hasText: 'Your donation succeeded' }),
  ).toHaveText('Thank you. Your donation succeeded.');
  await freshForm(page);
});

test('a declined card donation shows failure and resets the form', async ({
  page,
}) => {
  await ready(page);
  await donate(page, '4000000000000002');
  await expect(page.getByRole('alert')).toHaveText(
    'Your card was declined. Please try another card.',
  );
  await freshForm(page);
});
