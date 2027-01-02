import { describe, expect, it } from 'vitest';
import { BEFORE, BUSINESS, FROM, STORE, together } from '../../../finance/tests/fakes/money-rows';
import { financeKit } from '../../../finance/tests/integration/finance-kit';
import { type GivenRows, overRows } from '../../../order-intake/tests/integration/given-rows-kit';
import { CHANGE_COUNT_SQL } from '../../infrastructure/profit-changes.sql';
import { A, B, given, line, order, rent } from '../fakes/view-cases';
import { figuresKit } from './view-figures-kit';

const kit = financeKit(1019);
const { products, report } = figuresKit(kit.sql);

const [BOUGHT_AT, CORRECTED_IN_RANGE, CORRECTED_LATER] = [
  '2026-12-10T10:00:00.000Z',
  '2026-12-20T10:00:00.000Z',
  '2027-01-05T10:00:00.000Z',
];
const OF_ITEM = { businessId: BUSINESS, storeId: STORE, productId: A, variantId: A, unitCost: 400 };

const movement = (row: object) => ({ ...OF_ITEM, bucket: 'shelf', ...row });
const walletEntry = (type: string, amount: number, occurredAt: string) => ({
  ...{ businessId: BUSINESS, storeId: STORE, type, amount, currency: 'DZD', occurredAt, recordedAt: occurredAt },
});

const bought: GivenRows = {
  inventory_movement: [movement({ reason: 'received', direction: 'in', quantity: 100, recordedAt: BOUGHT_AT })],
  wallet_transaction: [walletEntry('stock-purchase', -40_000, BOUGHT_AT)],
};
const correctedAt = (recordedAt: string, moved: object): GivenRows => ({
  inventory_movement: [movement({ reason: 'entry_corrected', correctedUnits: -90, recordedAt, ...moved })],
  wallet_transaction: [walletEntry('stock-purchase-correction', 36_000, recordedAt)],
});

const sold = given([order([line(A, 2_000), line(B, 1_000)], { costs: { [A]: 400, [B]: 100 } })], {}, rent(300));

const read = async (rows: GivenRows) => {
  const [changes] = await overRows(kit.sql)<{ changes: number }>(
    CHANGE_COUNT_SQL,
    [BUSINESS, FROM, BEFORE, null, true],
    rows,
  );
  return {
    ...{ changes: changes?.changes, report: await report(rows) },
    ...{ products: await products(rows), spread: await products(rows, true) },
  };
};

describe('a stock purchase that was corrected (issue 893)', () => {
  it.each([
    ['in the same range', CORRECTED_IN_RANGE, { direction: 'out', quantity: 90 }],
    ['after the range ended', CORRECTED_LATER, { direction: 'out', quantity: 90 }],
    ['after the range ended and a count since', CORRECTED_LATER, { direction: 'none', quantity: 0 }],
  ])('%s changes no profit, no product and is no change to tell', async (_case, at, moved) => {
    const before = await read(sold);

    expect(await read(together(sold, bought))).toEqual(before);
    expect(await read(together(sold, bought, correctedAt(at, moved)))).toEqual(before);
    expect(before.changes).toBe(0);
  });

  it('would be seen if it were read as a loss', async () => {
    const lost = {
      inventory_movement: [movement({ reason: 'theft_or_loss', direction: 'out', quantity: 1, recordedAt: BOUGHT_AT })],
    };

    expect((await read(together(sold, lost))).report.profit).toBe((await read(sold)).report.profit - 400);
  });
});
