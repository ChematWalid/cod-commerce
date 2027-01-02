import type { Locator, Page } from 'playwright-core';

export const dialogOf = (page: Page) => page.getByTestId('finance-dialog');
export const costIn = (page: Page, testId: string, name: string): Locator =>
  page.getByTestId(testId).filter({ visible: true }).filter({ hasText: name });

async function choose(page: Page, field: string, option: string): Promise<void> {
  await dialogOf(page).getByRole('combobox', { name: field, exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

export async function press(page: Page, button: string): Promise<void> {
  await dialogOf(page).getByRole('button', { name: button, exact: true }).click();
  await dialogOf(page).waitFor({ state: 'detached' });
}

export async function addRent(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'Add a cost', exact: true }).click();
  await choose(page, 'What it is for', 'Rent');
  await dialogOf(page).getByRole('textbox', { name: 'Name' }).fill(name);
  await dialogOf(page).getByLabel('Amount', { exact: true }).fill('20000');
  await choose(page, 'How often', 'Every month');
  await choose(page, 'Paid from', 'Not from a wallet');
  await dialogOf(page).getByText('1 payment is recorded now.').waitFor();
  await press(page, 'Add a cost');
}

export async function correctRent(page: Page, name: string): Promise<void> {
  await costIn(page, 'finance-cost-entry', name)
    .getByRole('button', { name: /^Correct/ })
    .click();
  await dialogOf(page).getByLabel('It really was').fill('18000');
  await dialogOf(page).getByRole('textbox', { name: /^Note/ }).fill('The landlord gave 2000 back');
  await press(page, 'Save');
}
