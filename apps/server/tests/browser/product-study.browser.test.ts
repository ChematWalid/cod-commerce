import { ACCOUNT_MENU_TEST_ID, SHELL_FORBIDDEN_TEST_ID } from '@cod/plugin-merchant-shell';
import { SIMULATOR_PAGE_TEST_ID } from '@cod/plugin-simulator';
import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DASHBOARD_URL } from './dashboard-pages';
import { loginAsDemoOwner, loginAsOwner, setDisplayLanguage } from './dashboard-session';
import { addStudyViewer, createStudy, loginAsStudyViewer, removeStudiesNamed } from './product-study-fixtures';
import { uniqueEmail } from './team-fixtures';

const runId = Date.now().toString(36);
const STUDY_URL = `${DASHBOARD_URL}/finance/study`;
const NO_STUDY_PERMISSION_EMAIL = 'orders@demo.example.test';
const STUDY_LIST_API = /\/simulations(\?.*)?$/;
const UNANSWERED_WAIT_MS = 45_000;
const UNANSWERED_TEST_TIMEOUT_MS = 120_000;
const SAVED = `Saved ${runId}`;
const everyStoreViewer = uniqueEmail('study-viewer');
const oneStoreViewer = uniqueEmail('study-one-store');

const rows = (page: Page) => page.getByTestId('simulator-study-row');
const rowOf = (page: Page, name: string) =>
  rows(page).filter({ has: page.getByRole('heading', { name, exact: true }) });
const results = (page: Page) => page.getByTestId('simulator-results');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const field = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });

const VALUES = {
  'Buy price': '1000',
  'Sale price': '3000',
  'Packaging per confirmed order': '50',
  'Delivery fee difference (buyer pays minus carrier charges)': '0',
  'Ad budget per day': '20',
  'Ad cost per order': '2',
  'Price of 1 US dollar': '250',
  'Confirmation rate': '60',
  'Delivery rate': '70',
  'Fixed costs and staff per day': '1000',
};

async function fillValues(page: Page): Promise<void> {
  for (const [label, value] of Object.entries(VALUES)) await field(page, label).fill(value);
}

async function openStudies(page: Page): Promise<void> {
  await page.getByTestId(ACCOUNT_MENU_TEST_ID).waitFor();
  await setDisplayLanguage(page, 'en');
  await page.goto(STUDY_URL, { waitUntil: 'domcontentloaded' });
  await page.getByTestId(SIMULATOR_PAGE_TEST_ID).waitFor();
}

describe('product study', () => {
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    browser = await chromium.launch();
    const setup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(setup, DASHBOARD_URL);
    await createStudy(setup, SAVED);
    await addStudyViewer(browser, setup, everyStoreViewer, 'every-store');
    await addStudyViewer(browser, setup, oneStoreViewer, 'first-store');
    await setup.context().close();
  }, 300_000);

  afterAll(async () => {
    const cleanup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(cleanup, DASHBOARD_URL);
    await removeStudiesNamed(cleanup, runId);
    await browser.close();
  });

  beforeEach(async () => {
    page = await (await browser.newContext()).newPage();
  });

  afterEach(async () => {
    await page.unrouteAll({ behavior: 'wait' });
    await page.context().close();
  });

  it('prefills a new study, works out the results as the values are typed and saves it', async () => {
    const name = `Shirt ${runId}`;
    await loginAsDemoOwner(page, DASHBOARD_URL);
    await openStudies(page);
    await button(page, 'New study').click();
    await expect(field(page, 'Return fee per returned parcel').inputValue()).resolves.toBe('200');
    await expect(field(page, 'Cash on delivery fee per delivered parcel').inputValue()).resolves.toBe('0');
    await expect.poll(() => results(page).innerText()).toContain('Fill in every field');

    await field(page, 'Study name').fill(name);
    await fillValues(page);
    await expect.poll(() => results(page).innerText()).toMatch(/1\D?740/);
    await field(page, 'Sale price').fill('4000');
    await expect.poll(() => results(page).innerText()).toMatch(/5\D?940/);
    await button(page, 'Save').click();
    await page.getByText('Study saved').first().waitFor();
    await button(page, 'Back to the studies').click();

    await expect.poll(() => rowOf(page, name).innerText()).toMatch(/5\D?940/);
  });

  it(
    'saves one study, with the last values, when the answer to the first save never came',
    async () => {
      const name = `Unanswered ${runId}`;
      await loginAsDemoOwner(page, DASHBOARD_URL);
      await openStudies(page);
      await button(page, 'New study').click();
      await fillValues(page);
      await field(page, 'Study name').fill(name);
      await page.route(STUDY_LIST_API, async (route) => {
        if (route.request().method() !== 'POST') return route.continue();
        await route.fetch();
        return undefined;
      });

      await button(page, 'Save').click();
      await page.getByText('nothing is saved twice').waitFor({ timeout: UNANSWERED_WAIT_MS });
      await expect(field(page, 'Study name').inputValue()).resolves.toBe(name);
      await page.unroute(STUDY_LIST_API);
      await field(page, 'Sale price').fill('4000');
      await button(page, 'Save').click();
      await page.getByText('Study saved').first().waitFor();
      await button(page, 'Back to the studies').click();

      await expect.poll(() => rowOf(page, name).innerText()).toMatch(/5\D?940/);
      await expect(rowOf(page, name).count()).resolves.toBe(1);
    },
    UNANSWERED_TEST_TIMEOUT_MS,
  );

  it('duplicates a study and deletes the copy only after the dialog is confirmed', async () => {
    const copy = `Copy of ${SAVED}`;
    await loginAsDemoOwner(page, DASHBOARD_URL);
    await openStudies(page);
    await rowOf(page, SAVED).getByRole('button', { name: 'Duplicate' }).click();
    await rowOf(page, copy).waitFor();

    const dialog = page.getByRole('alertdialog');
    await rowOf(page, copy).getByRole('button', { name: 'Delete' }).click();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await dialog.waitFor({ state: 'hidden' });
    await rowOf(page, copy).waitFor();
    await expect(rowOf(page, copy).count()).resolves.toBe(1);
    await rowOf(page, copy).getByRole('button', { name: 'Delete' }).click();
    await dialog.getByRole('button', { name: 'Delete' }).click();

    await dialog.waitFor({ state: 'hidden' });
    await rowOf(page, SAVED).waitFor();
    await rowOf(page, copy).waitFor({ state: 'detached' });
    await expect(rowOf(page, SAVED).count()).resolves.toBe(1);
  });

  it('hides saving, duplicating and deleting from a member who may only view', async () => {
    await loginAsStudyViewer(page, everyStoreViewer);
    await openStudies(page);
    await rowOf(page, SAVED).waitFor();

    for (const name of ['New study', 'Duplicate', 'Delete']) {
      await expect(button(page, name).count()).resolves.toBe(0);
    }
    await rowOf(page, SAVED).getByRole('button', { name: 'Open' }).click();
    await field(page, 'Study name').waitFor();
    await expect(button(page, 'Save').count()).resolves.toBe(0);
  });

  it('tells a member who may view on one store only that every store is needed, in both languages', async () => {
    await loginAsStudyViewer(page, oneStoreViewer);
    await openStudies(page);

    await page.getByText('You need this permission on every store of the business.').waitFor();
    await expect(rows(page).count()).resolves.toBe(0);
    await setDisplayLanguage(page, 'ar');
    await expect.poll(() => page.getByTestId(SIMULATOR_PAGE_TEST_ID).innerText()).toMatch(/[\u0621-\u064a]/);
    await expect(rows(page).count()).resolves.toBe(0);
    await setDisplayLanguage(page, 'en');
  });

  it('refuses the page to a member without the view permission', async () => {
    await loginAsOwner(page, DASHBOARD_URL, NO_STUDY_PERMISSION_EMAIL);
    await page.goto(STUDY_URL, { waitUntil: 'domcontentloaded' });

    await page.getByTestId(SHELL_FORBIDDEN_TEST_ID).locator('*').first().waitFor();
    await expect(page.getByTestId(SIMULATOR_PAGE_TEST_ID).count()).resolves.toBe(0);
  });
});
