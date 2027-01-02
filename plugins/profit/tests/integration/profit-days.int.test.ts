import { beforeEach, describe, expect, it } from 'vitest';
import { DELIVERY, GOODS, groupIn, profitKit } from './profit-kit';

const kit = profitKit(1006);
const { a, cameBack, counted, editPrice, firstVariant, placed, report, store } = kit;

const [PAID, COST] = [GOODS + DELIVERY, 2 * 2_000];
const NEVER_DELIVERED = `status = 'Shipped', "deliveredAt" = NULL`;
const delivered = (at: string, placedAt: string) =>
  placed(a(), {
    ...{ at: placedAt, unitCost: 2_000 },
    set: `status = 'Delivered', "confirmedAt" = "createdAt", "dispatchedAt" = "createdAt", "deliveredAt" = '${at}'`,
  });
const netOf = async (from: string, to = from): Promise<number> => (await report({ from, to })).netProfit.amount;

beforeEach(async () => {
  await store().asOwner(a());
});

describe('the days an amount counts on', () => {
  it('are those of the business: half past eleven at night in UTC is the next day, once', async () => {
    await delivered('2025-12-31T23:30:00Z', '2025-12-20T10:00:00Z');

    expect([await netOf('2025-12-31'), await netOf('2026-01-01'), await netOf('2025-12-31', '2026-01-01')]).toEqual([
      0,
      PAID - COST,
      PAID - COST,
    ]);
  });

  it('are the day of the delivery: one that never was is gone from its month, and no other month moves', async () => {
    const wrong = await delivered('2026-02-10T10:00:00Z', '2026-02-01T10:00:00Z');
    await delivered('2026-03-10T10:00:00Z', '2026-03-01T10:00:00Z');
    const months = async () => [await netOf('2026-02-01', '2026-02-28'), await netOf('2026-03-01', '2026-03-31')];
    const before = await months();

    await kit.sql(`UPDATE cod_order SET ${NEVER_DELIVERED} WHERE id = $1`, [wrong]);

    expect([before, await months()]).toEqual([
      [PAID - COST, PAID - COST],
      [0, PAID - COST],
    ]);
  });

  it('are the day goods came back: the cost returns in the next month, and the sale stays in its own', async () => {
    const sold = await delivered('2026-06-20T10:00:00Z', '2026-06-01T10:00:00Z');
    await cameBack(sold, { at: '2026-07-05T10:00:00Z', restocked: 2 });

    const [june, july] = [
      await report({ from: '2026-06-01', to: '2026-06-30' }),
      await report({ from: '2026-07-01', to: '2026-07-31' }),
    ];

    expect([june.netProfit.amount, july.netProfit.amount]).toEqual([PAID - COST, COST]);
    expect(groupIn(july, 'goods')?.amount).toBe(COST);
  });

  it('keep the price the goods left with when the product is bought dearer later', async () => {
    await delivered('2026-08-10T10:00:00Z', '2026-08-01T10:00:00Z');
    const itemId = await counted(await firstVariant(), 2_000);
    const before = await netOf('2026-08-01', '2026-08-31');

    await editPrice(itemId, 3_500);

    expect([before, await netOf('2026-08-01', '2026-08-31')]).toEqual([PAID - COST, PAID - COST]);
  });
});
