import { type AcceptanceForm, RETURN_ROUTES } from '@cod/shared';
import { type Browser, chromium, type Locator, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ACCEPTANCE_TEXTS,
  acceptanceCard,
  acceptanceDialog,
  chooseAction,
  quotedAfter,
  requotedAfter,
  shootAcceptance,
  showIn,
} from './acceptance-fixtures';
import { carriersApi, removeAccountsNamed } from './carriers-fixtures';
import { DASHBOARD_URL } from './dashboard-pages';
import { loginAsDemoOwner, setDisplayLanguage } from './dashboard-session';
import { type PlacedOrder, storeAndVariant } from './dispatch-fixtures';
import { dispatchedOrders, parcelEnds } from './returns-fixtures';

const runId = `${Date.now().toString(36)}l`;
const ORIGIN = new URL(DASHBOARD_URL).origin;
const EN = ACCEPTANCE_TEXTS.en;
const SCREEN = { language: 'en', device: 'desktop' } as const;

describe('what a buyer kept, when the network fails', () => {
  let browser: Browser;
  let page: Page;
  let dialog: Locator;
  let orders: readonly PlacedOrder[];

  const orderAt = (index: number): string => orders[index]?.id ?? '';
  const saveButton = () => dialog.getByRole('button', { name: EN.save, exact: true });
  const lowered = async (quoted = quotedAfter): Promise<void> => {
    const less = dialog.getByRole('button', { name: EN.less, exact: true });
    await dialog.getByLabel(EN.cash).fill(await quoted(page, EN.from, () => less.click()));
  };
  const loseFirstAnswer = async (id: string) => {
    const seen = { bodies: [] as unknown[], reads: 0 };
    await page.route(new RegExp(`/orders/${id}/acceptance(/undo)?$`), async (route) => {
      if (route.request().method() === 'GET') {
        seen.reads += 1;
        return route.fallback();
      }
      seen.bodies.push(route.request().postDataJSON());
      if (seen.bodies.length > 1) return route.fallback();
      await route.fetch();
      return route.abort('connectionreset');
    });
    return seen;
  };
  const sentTwiceAlike = async (submit: Locator, seen: Awaited<ReturnType<typeof loseFirstAnswer>>) => {
    const { reads } = seen;
    await submit.click();
    await dialog.getByRole('alert').getByText('Something went wrong. Try again.').waitFor();
    await submit.click();
    await dialog.waitFor({ state: 'detached' });
    expect(seen.bodies).toHaveLength(2);
    expect(seen.bodies[1]).toEqual(seen.bodies[0]);
    expect(seen.reads).toBe(reads);
    await page.unrouteAll({ behavior: 'wait' });
  };

  beforeAll(async () => {
    browser = await chromium.launch();
    const setup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(setup, DASHBOARD_URL);
    const { variantId } = await storeAndVariant(setup, `${ORIGIN}/admin-api`);
    const items = [{ variantId, quantity: 3 }];
    const buyers = [0, 1, 2].map((index) => ({ name: `Lost ${String(index)} ${runId}`, items }));
    orders = await dispatchedOrders(browser, setup, `Lost ${runId}`, buyers);
    for (const order of orders) await parcelEnds(setup, order, 'deliver');
    await setup.context().close();
  }, 180_000);

  afterAll(async () => {
    const cleanup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(cleanup, DASHBOARD_URL);
    await setDisplayLanguage(cleanup, 'en');
    await removeAccountsNamed(cleanup, runId);
    await browser.close();
  });

  beforeEach(async () => {
    page = await (await browser.newContext()).newPage();
    dialog = acceptanceDialog(page);
    await loginAsDemoOwner(page, DASHBOARD_URL);
    await showIn(page, SCREEN);
  });

  afterEach(async () => {
    await page.unrouteAll({ behavior: 'wait' });
    await page.context().close();
  });

  it('sends the same record, correction and undo again, and the server answers what stands', async () => {
    const id = orderAt(0);
    const recorded = await loseFirstAnswer(id);
    await chooseAction(page, id, EN.record);
    await lowered();
    await sentTwiceAlike(saveButton(), recorded);
    await acceptanceCard(page).waitFor();

    const corrected = await loseFirstAnswer(id);
    await chooseAction(page, id, EN.menu);
    await lowered(requotedAfter);
    await dialog.getByLabel(EN.reason).fill('Counted again');
    await sentTwiceAlike(saveButton(), corrected);

    const undone = await loseFirstAnswer(id);
    await chooseAction(page, id, EN.menu);
    await dialog.getByRole('button', { name: EN.took, exact: true }).click();
    await dialog.getByLabel(EN.reason).fill('The courier was wrong');
    await sentTwiceAlike(dialog.getByRole('button', { name: EN.took, exact: true }), undone);
    await acceptanceCard(page).waitFor({ state: 'detached' });
  });

  it('shows on the page what was saved when the dialog is closed after a lost answer', async () => {
    const id = orderAt(1);
    await loseFirstAnswer(id);
    await chooseAction(page, id, EN.record);
    await lowered();
    await saveButton().click();
    await dialog.getByRole('alert').getByText('Something went wrong. Try again.').waitFor();
    await shootAcceptance(page, 'answer-lost', SCREEN);
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();

    await acceptanceCard(page).waitFor();
    expect(await acceptanceCard(page).isVisible()).toBe(true);
  });

  it("never saves over a colleague's change after a reconnect", async () => {
    const id = orderAt(2);
    await chooseAction(page, id, EN.record);
    await lowered();
    const route = `${ORIGIN}${RETURN_ROUTES.acceptance.replace(':id', id)}`;
    const { units } = await carriersApi<AcceptanceForm>(page, route);
    const kept = units.map(({ itemId, componentId }) => ({ itemId, componentId, quantity: 1 }));
    await carriersApi(page, route, 'PUT', { kept, cash: 700, seen: null });
    await page.context().setOffline(true);
    await page.context().setOffline(false);
    await page.waitForLoadState('networkidle');
    await saveButton().click();

    await dialog.getByRole('alert').getByText('Someone changed this order in the meantime.').waitFor();
    expect(await carriersApi<AcceptanceForm>(page, route)).toMatchObject({ cash: 700 });
  });
});
