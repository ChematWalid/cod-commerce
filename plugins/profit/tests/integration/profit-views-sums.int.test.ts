import { describe, expect, it } from 'vitest';
import { STORE } from '../../../finance/tests/fakes/money-rows';
import { financeKit } from '../../../finance/tests/integration/finance-kit';
import { OTHER_STORE } from '../../../inventory/tests/fakes/order-goods-rows';
import { type GivenRows, sameNumbers } from '../../../order-intake/tests/integration/given-rows-kit';
import { PRODUCTS, viewsWorld } from '../fakes/views-world';
import { FIGURES, figuresKit, sumIn } from './view-figures-kit';

const kit = financeKit(1016);
const HISTORIES = 200;
const TIMEOUT_MS = 300_000;
const SCOPES = [null, STORE, OTHER_STORE];

async function gapsIn(rows: GivenRows, storeId: string | null): Promise<string[]> {
  const views = figuresKit(kit.sql, storeId);
  const report = await views.report(rows);
  const products = await views.products(rows);
  const spread = await views.products(rows, true);
  const gaps = Object.entries({ plain: products, spread }).flatMap(([view, rowsOfView]) =>
    (['profit', 'collected'] as const)
      .filter((figure) => sumIn(rowsOfView, figure) !== report[figure])
      .map((figure) => `${String(storeId)}: ${view}, ${figure}`),
  );
  for (const productId of PRODUCTS.map(String)) {
    const own = products.filter(({ key }) => key === productId);
    const parts = { wilayas: await views.wilayas(rows, productId), ads: await views.ads(rows, productId) };
    for (const [view, rowsOfView] of Object.entries(parts)) {
      const wrong = FIGURES.filter((figure) => sumIn(rowsOfView, figure) !== sumIn(own, figure));
      gaps.push(...wrong.map((figure) => `${String(storeId)}: ${view} of ${productId}, ${figure}`));
    }
  }
  return gaps;
}

describe('the views of the profit', { timeout: TIMEOUT_MS }, () => {
  it('add up, over random histories: products to the net profit and to what was collected, wilayas and ads to their product', async () => {
    const upTo = sameNumbers(6_407);
    const gaps: string[] = [];
    for (let history = 0; history < HISTORIES; history += 1) {
      const rows = viewsWorld(upTo);
      const storeId = SCOPES[history % SCOPES.length] ?? null;
      gaps.push(...(await gapsIn(rows, storeId)).map((gap) => `${String(history)}, ${gap}`));
    }

    expect(gaps).toEqual([]);
  });
});
