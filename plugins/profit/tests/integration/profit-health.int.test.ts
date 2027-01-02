import type { BusinessFixture } from '@cod/testing';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DECEMBER, profitKit } from './profit-kit';

const kit = profitKit(1004);
const { a, b, askReport, askHealth, health, placed, store } = kit;
const DAY = '2026-12-10T12:00:00Z';
const DELIVERED = `status = 'Delivered', "dispatchedAt" = "createdAt", "deliveredAt" = '${DAY}'`;

async function unitsMissing(business: BusinessFixture, units: number, more = ''): Promise<void> {
  const orderId = await placed(business, { unitCost: 900, set: `${DELIVERED}${more}` });
  const scope = [business.businessId, business.stores[0].id, orderId];
  await kit.sql(
    `INSERT INTO return_record (id, "businessId", "storeId", "codOrderId", kind, state, "openedAt", "createdAt",
         "processedAt", "processedById")
       VALUES ($3, $1, $2, $3, 'after-delivery', 'processed', '${DAY}', '${DAY}', '${DAY}', 1)`,
    scope,
  );
  await kit.sql(
    `INSERT INTO goods_back (id, "businessId", "storeId", "codOrderId", "variantId", "returnId", "missingQty", "missingSince")
       SELECT $3::bigint, $1::bigint, $2::bigint, $3::bigint, MIN(id), $3::bigint, $4::int, '${DAY}'::timestamptz FROM product_variant`,
    [...scope, units],
  );
}

async function refundOwed(business: BusinessFixture, amount: number, dueAt = DAY): Promise<void> {
  const id = await placed(business, { at: '2026-10-01T10:00:00Z' });
  const scope = [business.businessId, business.stores[0].id, id];
  await kit.sql(
    `INSERT INTO finance_due ("businessId", "storeId", id, kind, "codOrderId", "dueAt", "createdAt")
       VALUES ($1, $2, $3, 'buyer-refund', $3, $4, now())`,
    [...scope, dueAt],
  );
  await kit.sql(
    `INSERT INTO finance_due_entry ("businessId", "storeId", id, "dueId", sequence, kind, amount, "occurredAt", "createdAt")
       VALUES ($1, $2, $3, $3, 1, 'proposal', $4, now(), now())`,
    [...scope, amount],
  );
}

beforeAll(async () => {
  await store().asOwner(a());
  await unitsMissing(a(), 2);
  await unitsMissing(a(), 1);
  await unitsMissing(a(), 2, `, "lostAt" = '${DAY}'`);
  await refundOwed(a(), 500);
  await refundOwed(a(), 0);
  await refundOwed(a(), 700, '2026-11-10T12:00:00Z');
});
beforeEach(async () => {
  await store().asOwner(a());
});

describe('what is missing from a profit', () => {
  it('names the units nobody settled and the refunds still owed of the range', async () => {
    expect(await health()).toEqual({
      items: [
        { key: 'missing-units', count: 3 },
        { key: 'refunds-owed', count: 1 },
      ],
      missingCount: 2,
    });
    expect((await health({ from: '2026-11-01', to: '2026-11-30' })).items).toEqual([{ key: 'refunds-owed', count: 1 }]);
  });

  it('counts a product sold without a buy price once, however often it was sold', async () => {
    const set = `status = 'Delivered', "deliveredAt" = '2026-07-10T12:00:00Z'`;
    await placed(a(), { at: '2026-07-01T10:00:00Z', set });
    await placed(a(), { at: '2026-07-01T10:00:00Z', set });

    expect((await health({ from: '2026-07-01', to: '2026-07-31' })).items).toEqual([{ key: 'buy-prices', count: 1 }]);
  });

  it('is asked for one store, and the other one misses nothing', async () => {
    const [first, second] = a().stores;

    expect((await health({ ...DECEMBER, storeId: first.id })).missingCount).toBe(2);
    expect(await health({ ...DECEMBER, storeId: second.id })).toEqual({ items: [], missingCount: 0 });
  });

  it('leaves the refunds out for who may not see them, in the count of the report too', async () => {
    await store().signInAsMember(a(), ['finance.profit.view']);

    const [listed, told] = [await askHealth(), await askReport()];

    expect(listed.body).toEqual({ items: [{ key: 'missing-units', count: 3 }], missingCount: 1 });
    expect(listed.text).not.toContain('refunds-owed');
    expect(told.body).toMatchObject({ missingCount: 1 });
  });

  it("holds nothing of another business's", async () => {
    await store().asOwner(b());

    expect(await health()).toEqual({ items: [], missingCount: 0 });
  });
});
