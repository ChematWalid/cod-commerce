import { FINANCE_WALLETS_PAGE_TEST_ID } from '@cod/plugin-finance';
import { SHELL_FORBIDDEN_TEST_ID } from '@cod/plugin-merchant-shell';
import { type Browser, chromium, type Locator, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { removeAccountsNamed } from './carriers-fixtures';
import { DASHBOARD_URL, SCREENSHOT_DIR } from './dashboard-pages';
import { loginAsDemoOwner, loginAsOwner, setDisplayLanguage } from './dashboard-session';
import type { PricedOrder } from './dispatch-fixtures';
import {
  dispatchedOrders,
  openAfterDelivery,
  parcelEnds,
  parcelIsLost,
  processElsewhere,
  returnIdOf,
} from './returns-fixtures';
import { addActiveMember, loginAsInvitee, SELECTED_CHANNEL_KEY, uniqueEmail } from './team-fixtures';

const runId = Date.now().toString(36);
const COURIER = `Courier ${runId}`;
const FINANCE_BLIND_EMAIL = 'settingsview@demo.example.test';
const TRACKER_EMAIL = uniqueEmail('tracker');
const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 375, height: 812 };
const BALANCE_COLUMN = 1;
const ROW_TIMEOUT_MS = 10_000;
const WORKER_WAIT = { timeout: 60_000, interval: 1_000 };
const PICTURES = [
  { name: 'wallets', address: 'wallets', testId: 'finance-wallet' },
  { name: 'ledger', address: 'wallets', testId: 'finance-ledger-row' },
  { name: 'carrier-cash', address: 'carrier-cash', testId: 'finance-carrier' },
  { name: 'payouts', address: 'carrier-cash', testId: 'finance-payout' },
  { name: 'to-give-back', address: 'to-give-back&refunds=settled', testId: 'finance-refund' },
  { name: 'lost-parcels', address: 'lost-parcels', testId: 'finance-compensation' },
] as const;
const PICTURES_TIMEOUT_MS = 240_000;
const expectedCash = (orders: readonly PricedOrder[]) =>
  new RegExp(`Expected\\s*${orders.reduce((cash, { total }) => cash + total, 0).toLocaleString('en')}`);
const LANGUAGES = ['en', 'ar'] as const;
const TRACKING_WORDS = {
  en: { payout: 'Payment', withdrawn: 'Withdrawn', any: 'All', refused: 'You do not have permission for this.' },
  ar: { payout: 'الدفع', withdrawn: 'مسحوب', any: 'الكل', refused: 'ليس لديك إذن لهذا.' },
} as const;

const shown = (page: Page, testId: string) => page.getByTestId(testId).filter({ visible: true });
const dialogOf = (page: Page) => page.getByTestId('finance-dialog');

async function openTab(page: Page, address: string): Promise<void> {
  await page.goto(`${DASHBOARD_URL}/finance/wallets?tab=${address}`, { waitUntil: 'domcontentloaded' });
  await page.getByTestId(FINANCE_WALLETS_PAGE_TEST_ID).getByRole('tab', { selected: true }).first().waitFor();
}

async function openTabUntil(page: Page, address: string, row: Locator): Promise<void> {
  await vi.waitFor(async () => {
    await openTab(page, address);
    await row.waitFor({ timeout: ROW_TIMEOUT_MS });
  }, WORKER_WAIT);
}

const toTheTopOf = (row: Locator): Promise<void> =>
  row.first().evaluate((element) => {
    (element.closest('section') ?? element).scrollIntoView({ block: 'start', behavior: 'instant' });
  });

async function isOnPhoneScreen(part: Locator): Promise<boolean> {
  const box = await part.boundingBox();
  if (box === null) return false;
  const { x, y, width, height } = box;
  return x >= 0 && y >= 0 && x + width <= PHONE.width && y + height <= PHONE.height;
}

async function overflowsAfterShots(page: Page, name: string, row?: Locator): Promise<boolean> {
  let overflows = false;
  for (const [size, viewport] of Object.entries({ desktop: DESKTOP, phone: PHONE })) {
    await page.setViewportSize(viewport);
    const isTooWide = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    overflows = overflows || isTooWide;
    if (row !== undefined) await toTheTopOf(row);
    await page.screenshot({ animations: 'disabled', path: `${SCREENSHOT_DIR}/wallets-${name}-${size}.png` });
  }
  await page.setViewportSize(DESKTOP);
  return overflows;
}

async function onTheStoreOf(owner: Page, member: Page): Promise<void> {
  const token = await owner.evaluate((key) => localStorage.getItem(key), SELECTED_CHANNEL_KEY);
  await member.evaluate(
    ([key, selected]) => {
      localStorage.setItem(key, selected);
    },
    [SELECTED_CHANNEL_KEY, token ?? ''] as const,
  );
}

describe('the wallets page', () => {
  let browser: Browser;
  let page: Page;
  let kept: PricedOrder;
  let sentBack: PricedOrder;

  beforeAll(async () => {
    browser = await chromium.launch();
    const setup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(setup, DASHBOARD_URL);
    const placed = await dispatchedOrders(browser, setup, COURIER, [
      `Amina ${runId}`,
      `Karim ${runId}`,
      `Lina ${runId}`,
    ]);
    const [first, second, lost] = placed as [PricedOrder, PricedOrder, PricedOrder];
    [kept, sentBack] = [first, second];
    await parcelIsLost(setup, lost);
    await parcelEnds(setup, kept, 'deliver');
    await parcelEnds(setup, sentBack, 'deliver');
    await openAfterDelivery(setup, sentBack);
    await processElsewhere(setup, await returnIdOf(setup, sentBack));
    await addActiveMember(browser, setup, TRACKER_EMAIL, 'order-tracker');
    await setup.context().close();
  }, 300_000);

  afterAll(async () => {
    const cleanup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(cleanup, DASHBOARD_URL);
    await removeAccountsNamed(cleanup, runId);
    await browser.close();
  });

  beforeEach(async () => {
    page = await (await browser.newContext({ viewport: DESKTOP })).newPage();
    await loginAsDemoOwner(page, DASHBOARD_URL);
    await setDisplayLanguage(page, 'en');
  });

  afterEach(async () => {
    await page.context().close();
  });

  it('adds cash to a wallet, lists it with who added it, and gives the focus back to its button', async () => {
    await openTab(page, 'wallets');
    const add = page.getByRole('button', { name: 'Add cash', exact: true });

    await add.click();
    await dialogOf(page).getByRole('button', { name: 'Add cash', exact: true }).click();
    await dialogOf(page).getByText('Enter an amount.').waitFor();
    await dialogOf(page).getByLabel('Amount', { exact: true }).fill('50000');
    await dialogOf(page).getByLabel('Note (optional)').fill(`Starting cash ${runId}`);
    await dialogOf(page).getByRole('button', { name: 'Add cash', exact: true }).click();
    await dialogOf(page).waitFor({ state: 'detached' });
    const entry = shown(page, 'finance-ledger-row').filter({ hasText: `Starting cash ${runId}` });
    await entry.waitFor();

    await expect.poll(() => entry.innerText()).toMatch(/In\s*50.000/);
    expect(await entry.innerText()).toContain('By ');
    await expect.poll(() => add.evaluate((button) => button === document.activeElement)).toBe(true);
  });

  it('collects what the courier holds, and tracking then lists its orders as withdrawn', async () => {
    const courier = shown(page, 'finance-carrier').filter({ hasText: COURIER });
    await openTabUntil(page, 'carrier-cash', courier.filter({ hasText: 'Owes you' }));

    await courier.getByRole('button', { name: 'Record collection' }).click();
    await expect.poll(() => dialogOf(page).innerText()).toMatch(expectedCash([kept, sentBack]));
    expect(await overflowsAfterShots(page, 'collection')).toBe(false);
    await dialogOf(page)
      .getByRole('button', { name: /^Record .*\d/ })
      .click();
    await dialogOf(page).waitFor({ state: 'detached' });
    await page.getByText(new RegExp(`Collection from .*${COURIER}.* recorded`)).waitFor();
    const balance = courier.getByRole('cell').nth(BALANCE_COLUMN);
    await expect.poll(() => balance.innerText()).toBe('Nothing owed');

    await page.goto(`${DASHBOARD_URL}/tracking?view=all&payout=withdrawn`, { waitUntil: 'domcontentloaded' });
    for (const { orderNumber } of [kept, sentBack]) {
      await shown(page, 'tracking-row').filter({ hasText: orderNumber }).waitFor();
    }
  });

  it('pays a refund, which then leaves the list of those to pay', async () => {
    const refund = shown(page, 'finance-refund').filter({ hasText: sentBack.orderNumber });
    await openTabUntil(page, 'to-give-back', refund);

    await refund.getByRole('button', { name: /^Pay/ }).click();
    await dialogOf(page).getByRole('button', { name: 'Record payment' }).click();
    await dialogOf(page).waitFor({ state: 'detached' });
    await refund.waitFor({ state: 'detached' });
    await page.getByRole('tab', { name: 'Settled' }).click();

    await refund.waitFor();
    expect(page.url()).toContain('refunds=settled');
  });

  it.each(LANGUAGES)(
    'fits a phone and a desktop on every tab, with something in each (%s)',
    async (language) => {
      await setDisplayLanguage(page, language);

      const overflows: boolean[] = [];
      for (const { name, address, testId } of PICTURES) {
        const row = shown(page, testId).first();
        await openTabUntil(page, address, row);
        await expect.poll(() => page.locator('[aria-busy="true"]').count()).toBe(0);
        overflows.push(await overflowsAfterShots(page, `${name}-${language}`, row));
      }

      expect(overflows).not.toContain(true);
      await setDisplayLanguage(page, 'en');
    },
    PICTURES_TIMEOUT_MS,
  );

  it.each(LANGUAGES)('opens a phone at the tab of its address, with that tab in view (%s)', async (language) => {
    await setDisplayLanguage(page, language);
    await page.setViewportSize(PHONE);

    await openTab(page, 'lost-parcels');
    const tab = page.getByTestId(FINANCE_WALLETS_PAGE_TEST_ID).getByRole('tab', { selected: true }).first();
    await shown(page, 'finance-compensation').first().waitFor();

    await expect.poll(() => isOnPhoneScreen(tab)).toBe(true);
    await page.screenshot({
      animations: 'disabled',
      path: `${SCREENSHOT_DIR}/wallets-opened-at-tab-${language}-phone.png`,
    });
    await setDisplayLanguage(page, 'en');
  });

  it.each(LANGUAGES)(
    'refuses a saved tracking link about payouts to a member who may not see them, and lets them clear it (%s)',
    async (language) => {
      const words = TRACKING_WORDS[language];
      const member = await (await browser.newContext({ viewport: DESKTOP })).newPage();
      await loginAsInvitee(member, TRACKER_EMAIL);
      await setDisplayLanguage(member, language);
      await onTheStoreOf(page, member);
      const link = new URLSearchParams({ view: 'all', q: kept.orderNumber, payout: 'withdrawn' }).toString();
      const filter = member.getByRole('combobox', { name: words.payout, exact: true });
      const refusal = member.getByRole('alert').filter({ hasText: words.refused });

      await member.goto(`${DASHBOARD_URL}/tracking?${link}`, { waitUntil: 'domcontentloaded' });
      await refusal.waitFor();
      expect(await filter.innerText()).toContain(words.withdrawn);
      expect(await overflowsAfterShots(member, `tracking-refused-${language}`)).toBe(false);
      await filter.click();
      await member.getByRole('option', { name: words.any, exact: true }).click();
      await shown(member, 'tracking-row').filter({ hasText: kept.orderNumber }).waitFor();

      expect(await refusal.count()).toBe(0);
      expect(await filter.count()).toBe(0);
      expect(member.url()).not.toContain('payout=');
      expect(await overflowsAfterShots(member, `tracking-cleared-${language}`)).toBe(false);
      await member.context().close();
    },
  );

  it('is closed to a member with no finance permission', async () => {
    const member = await (await browser.newContext()).newPage();
    await loginAsOwner(member, DASHBOARD_URL, FINANCE_BLIND_EMAIL);

    await member.goto(`${DASHBOARD_URL}/finance/wallets`, { waitUntil: 'domcontentloaded' });
    await member.getByTestId(SHELL_FORBIDDEN_TEST_ID).locator('*').first().waitFor();

    expect(await member.getByTestId(FINANCE_WALLETS_PAGE_TEST_ID).count()).toBe(0);
    await member.context().close();
  });
});
