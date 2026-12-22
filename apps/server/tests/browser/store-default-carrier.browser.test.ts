import { STORE_CARRIER_TEST_ID, STORE_NAME_TEST_ID, STORE_SAVE_TEST_ID } from '@cod/plugin-merchant-shell';
import { CARRIER_ROUTES, type CarrierAccountDetails } from '@cod/shared';
import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { carriersApi, removeAccountsNamed } from './carriers-fixtures';
import { DASHBOARD_URL } from './dashboard-pages';
import { loginAsDemoOwner, setDisplayLanguage } from './dashboard-session';
import {
  adminApi,
  archiveStore,
  byTestId,
  chooseStore,
  createDisposableStore,
  expectSwitcherOn,
} from './store-switcher-fixtures';
import { addActiveMember, uniqueEmail } from './team-fixtures';

const runId = Date.now().toString(36);
const STORE_DEFAULT_CARRIER = 'query ($id: String!) { store(id: $id) { defaultCarrierId } }';

/** Picks `name` in the store card's Default carrier select, saves, reloads and answers what the select then shows. */
async function saveCarrier(page: Page, name: string): Promise<void> {
  await byTestId(page, STORE_CARRIER_TEST_ID).click();
  await page.getByRole('option', { name }).click();
  await byTestId(page, STORE_SAVE_TEST_ID).click();
  await expect.poll(() => byTestId(page, STORE_SAVE_TEST_ID).isDisabled()).toBe(true);
  await page.reload();
  await byTestId(page, STORE_NAME_TEST_ID).waitFor();
}

const storedDefault = async (page: Page, id: string): Promise<string | null> =>
  (await adminApi<{ store: { defaultCarrierId: string | null } }>(page, STORE_DEFAULT_CARRIER, { id })).store
    .defaultCarrierId;

describe('store settings: default carrier (issue 207)', () => {
  let browser: Browser;
  let page: Page;
  const disposable: string[] = [];

  beforeAll(async () => {
    browser = await chromium.launch();
  });

  afterAll(async () => {
    const cleanup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(cleanup, DASHBOARD_URL);
    await removeAccountsNamed(cleanup, runId);
    for (const id of disposable) await archiveStore(cleanup, id);
    await browser.close();
  });

  beforeEach(async () => {
    page = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(page, DASHBOARD_URL);
    await setDisplayLanguage(page, 'en');
  });

  afterEach(async () => {
    await page.context().close();
  });

  /** A new private courier account, assigned to a member added for it. */
  async function createCourier(name: string): Promise<string> {
    const email = uniqueEmail('carrier');
    await addActiveMember(browser, page, email);
    const { teamMembers } = await adminApi<{ teamMembers: { items: { administratorId: string }[] } }>(
      page,
      'query ($input: TeamMembersInput) { teamMembers(input: $input) { items { administratorId } } }',
      { input: { search: email } },
    );
    const account = await carriersApi<CarrierAccountDetails>(page, CARRIER_ROUTES.accounts, 'POST', {
      system: 'private-courier',
      name,
      autoValidate: false,
      writeOpeningNote: false,
      openingAllowed: true,
      fields: { member: teamMembers.items[0]?.administratorId ?? '' },
    });
    return account.id;
  }

  it('chooses, keeps after a reload, and clears the default carrier', async () => {
    const subdomain = `dc${runId}`;
    const store = await createDisposableStore(page, { name: `Carrier ${runId}`, subdomain, language: 'ar' });
    disposable.push(store.id);
    await page.goto(`${DASHBOARD_URL}/home`, { waitUntil: 'domcontentloaded' });
    await chooseStore(page, subdomain);
    await expectSwitcherOn(page, subdomain);
    const name = `Courier ${runId}`;
    const carrierId = await createCourier(name);
    await page.goto(`${DASHBOARD_URL}/settings`, { waitUntil: 'domcontentloaded' });
    await byTestId(page, STORE_NAME_TEST_ID).waitFor();

    await saveCarrier(page, name);

    await expect.poll(() => byTestId(page, STORE_CARRIER_TEST_ID).innerText()).toBe(name);
    await expect(storedDefault(page, store.id)).resolves.toBe(carrierId);

    await saveCarrier(page, 'No default carrier');

    await expect.poll(() => byTestId(page, STORE_CARRIER_TEST_ID).innerText()).toBe('No default carrier');
    await expect(storedDefault(page, store.id)).resolves.toBeNull();
  });
});
