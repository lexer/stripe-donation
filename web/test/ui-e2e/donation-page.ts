import { expect, type Page } from '@playwright/test';

export async function enterCard(page: Page, card = '4242424242424242') {
  const fields = page
    .frameLocator('#payment-element iframe[title="Secure payment input frame"]')
    .last();
  await fields.getByRole('textbox', { name: 'Card number' }).fill(card);
  await fields.getByRole('textbox', { name: 'Expiration date' }).fill('12/34');
  await fields.getByRole('textbox', { name: 'Security code' }).fill('123');
  const zip = fields.getByRole('textbox', { name: 'ZIP code' });
  const country = fields.getByRole('combobox', {
    name: 'Country',
    exact: true,
  });
  if (await country.isVisible()) await country.selectOption('US');
  if (await zip.isVisible()) await zip.fill('94103');
}

export async function ready(page: Page) {
  await page.goto('/');
  await expect(
    page.getByRole('button', { name: 'Donate', exact: true }),
  ).toBeEnabled();
}

export async function donate(
  page: Page,
  card = '4242424242424242',
  amount = '1.00',
) {
  await page.getByRole('textbox', { name: 'Donation amount' }).fill(amount);
  await enterCard(page, card);
  await page.getByRole('button', { name: 'Donate', exact: true }).click();
}

export async function freshForm(page: Page) {
  await expect(
    page.getByRole('textbox', { name: 'Donation amount' }),
  ).toHaveValue('');
  await expect(
    page.getByRole('button', { name: 'Donate', exact: true }),
  ).toBeEnabled();
  const fields = page
    .frameLocator('#payment-element iframe[title="Secure payment input frame"]')
    .last();
  await expect(
    fields.getByRole('textbox', { name: 'Card number' }),
  ).toHaveValue('');
}
