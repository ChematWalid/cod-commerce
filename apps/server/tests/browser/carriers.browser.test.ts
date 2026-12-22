import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { removeAccountsNamed } from './carriers-fixtures';
import { DASHBOARD_URL } from './dashboard-pages';
import { loginAsDemoOwner, setDisplayLanguage } from './dashboard-session';
import { addActiveMember, uniqueEmail } from './team-fixtures';

const runId = Date.now().toString(36);
/** The name `addActiveMember` gives the member it adds. */
const COURIER_NAME = 'Samir Haddad';

/** Connects a Private Courier called `name` through the catalogue and the form. */
async function connectCourier(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'Add delivery agent' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Private Courier' }).click();
  await dialog.getByRole('combobox', { name: 'Assigned employee' }).click();
  await page.getByRole('option', { name: COURIER_NAME }).first().click();
  await dialog.getByRole('textbox', { name: 'Account name (optional)' }).fill(name);
  await dialog.getByRole('button', { name: 'Connect' }).click();
  await dialog.waitFor({ state: 'hidden' });
}

describe('carriers tab', () => {
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    browser = await chromium.launch();
    const setup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(setup, DASHBOARD_URL);
    await addActiveMember(browser, setup, uniqueEmail('courier'));
    await setup.context().close();
  });

  afterAll(async () => {
    await browser.close();
  });

  beforeEach(async () => {
    page = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(page, DASHBOARD_URL);
    await setDisplayLanguage(page, 'en');
    await page.goto(`${DASHBOARD_URL}/delivery`, { waitUntil: 'domcontentloaded' });
  });

  afterEach(async () => {
    await removeAccountsNamed(page, runId);
    await page.context().close();
  });

  it('connects two private couriers told apart by their account names', async () => {
    const names = [`North ${runId}`, `South ${runId}`];

    for (const name of names) await connectCourier(page, name);

    await expect.poll(() => page.getByText(/Private Courier.{0,2}connected/).count()).toBeGreaterThan(0);
    for (const name of names) {
      const row = page.getByRole('row').filter({ hasText: name });
      await expect.poll(() => row.innerText()).toContain(COURIER_NAME);
    }
  });

  it('shows the coming-soon systems without letting them be picked', async () => {
    await page.getByRole('button', { name: 'Add delivery agent' }).click();
    const soon = page.getByRole('dialog').getByRole('button', { name: /^Yalidine Express/ });

    await soon.click({ force: true });

    await expect(soon.getAttribute('aria-disabled')).resolves.toBe('true');
    await expect(page.getByRole('dialog').getByRole('textbox').count()).resolves.toBe(0);
  });
});
