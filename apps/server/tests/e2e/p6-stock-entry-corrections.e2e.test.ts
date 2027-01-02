import {
  BUSINESS_TIME_ZONE,
  dayOf,
  daysAfter,
  FINANCE_ROUTES,
  INVENTORY_ROUTES,
  type Pnl,
  PROFIT_ROUTES,
  type WalletsView,
} from '@cod/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { keyed } from '../isolation/inventory-operations';
import { untilHolds } from '../isolation/poll';
import { restAs, type SpamBusiness, spamSuite } from '../isolation/spam-world';
import { E2E_PORTS } from './support/ports';

const BOOT_TIMEOUT_MS = 300_000;
const HEARD_WITHIN_MS = 60_000;
const TEST_TIMEOUT_MS = 3 * HEARD_WITHIN_MS;

describe('a stock entry of 100 units at 400 DZD, corrected to the 10 that came', () => {
  const world = spamSuite('p6-stock-entry-corrections', E2E_PORTS.p6StockEntryCorrections);
  let a: SpamBusiness;
  let b: SpamBusiness;

  beforeAll(async () => {
    ({ a, b } = await world.init());
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await world.destroy();
  });

  const asked = async <T>(business: SpamBusiness, request: Parameters<typeof restAs>[3]): Promise<T> => {
    const answer = await restAs(world, business.owner, business.stores[0], request);
    expect(answer.status, JSON.stringify(answer.body)).toBe(200);
    return answer.body as T;
  };
  const cashOf = async (business: SpamBusiness): Promise<string> => {
    const { wallets } = await asked<WalletsView>(business, { method: 'GET', path: FINANCE_ROUTES.wallets });
    return String(wallets.find(({ isDefault }) => isDefault)?.balance);
  };
  const untilCashIs = (balance: string): Promise<string> =>
    untilHolds(
      `cash of ${balance}`,
      async () => ((await cashOf(a)) === balance ? balance : undefined),
      HEARD_WITHIN_MS,
      () => cashOf(a),
    );
  const profitLines = async () => {
    const today = dayOf(new Date(), BUSINESS_TIME_ZONE);
    const days = new URLSearchParams({ from: daysAfter(today, -1), to: daysAfter(today, 1) });
    const report = await asked<Pnl>(a, { method: 'GET', path: `${PROFIT_ROUTES.report}?${days.toString()}` });
    return report.groups.flatMap(({ parts }) => parts);
  };
  const entryOf = async (variantId: string) => {
    const [entry] = await world.sql<{ id: string; recordedAt: Date }>(
      `SELECT id::text AS id, "recordedAt" FROM inventory_movement WHERE "variantId" = $1 AND reason = 'received'`,
      [variantId],
    );
    if (entry === undefined) throw new Error(`variant ${variantId} has no stock entry`);
    return entry;
  };

  it(
    'leaves Cash 4,000 lower and not 40,000, and profit as it was',
    async () => {
      const { variantId } = a.stores[0];
      const inventories = [{ variantId, quantity: 100, price: 400 }];
      await asked(a, { method: 'POST', path: INVENTORY_ROUTES.batch, body: { inventories }, ...keyed() });
      await untilCashIs('-40000');
      const { id, recordedAt } = await entryOf(variantId);

      const corrected = await asked(a, {
        method: 'POST',
        path: INVENTORY_ROUTES.correctEntry.replace(':id', id),
        body: { recordedAt: recordedAt.toISOString(), units: 10 },
        ...keyed(),
      });
      await untilCashIs('-4000');

      expect(corrected).toEqual({ units: 10 });
      expect(await cashOf(b)).toBe('0');
      const lines = await profitLines();
      expect(lines.map(({ line }) => line)).toEqual(expect.arrayContaining(['goods-cost', 'stock-lost']));
      expect(lines.filter(({ amount }) => amount !== 0)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );
});
