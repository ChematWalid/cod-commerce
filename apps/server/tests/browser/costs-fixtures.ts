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

async function chooseFirstProduct(page: Page): Promise<string> {
  await dialogOf(page).getByRole('button', { name: 'Only for one product', exact: true }).click();
  const first = dialogOf(page).getByRole('list', { name: 'Products', exact: true }).getByRole('button').first();
  const [title = ''] = (await first.innerText()).split(' · ');
  await dialogOf(page).getByRole('searchbox', { name: 'Search for a product' }).fill(title);
  await dialogOf(page)
    .getByRole('list', { name: 'Products', exact: true })
    .getByRole('button', { name: title })
    .first()
    .click();
  await dialogOf(page).getByText('Only for', { exact: false }).filter({ hasText: title }).first().waitFor();
  return title;
}

async function fillRent(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'Add a cost', exact: true }).click();
  await choose(page, 'What it is for', 'Rent');
  await dialogOf(page).getByRole('textbox', { name: 'Name' }).fill(name);
  await dialogOf(page).getByLabel('Amount', { exact: true }).fill('20000');
  await choose(page, 'How often', 'Every month');
  await choose(page, 'Paid from', 'Not from a wallet');
  await dialogOf(page).getByText('1 payment is recorded now.').waitFor();
}

export async function addRent(page: Page, name: string): Promise<void> {
  await fillRent(page, name);
  await press(page, 'Add a cost');
}

export async function addRentOfProduct(page: Page, name: string): Promise<string> {
  await fillRent(page, name);
  const product = await chooseFirstProduct(page);
  await press(page, 'Add a cost');
  return product;
}

export async function correctRent(page: Page, name: string): Promise<void> {
  await costIn(page, 'finance-cost-entry', name)
    .getByRole('button', { name: /^Correct/ })
    .click();
  await dialogOf(page).getByLabel('It really was').fill('18000');
  await dialogOf(page).getByRole('textbox', { name: /^Note/ }).fill('The landlord gave 2000 back');
  await press(page, 'Save');
}
