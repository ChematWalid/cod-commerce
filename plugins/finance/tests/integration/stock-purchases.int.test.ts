import type { OutboxDelivery } from '@cod/plugin-platform-outbox';
import type { TenantScope } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import { describe, expect, it } from 'vitest';
import {
  FINANCE_STOCK_PURCHASE_CONSUMER,
  StockPurchaseConsumer,
} from '../../infrastructure/wallets/stock-purchase.consumer';
import { MOVEMENT } from '../fakes/stock-movement';
import { financeKit, heldTransaction, untilWaiting } from './finance-kit';

const kit = financeKit(947);
const { app, newId, sql, wallets, inTransaction } = kit;
const newBusiness = async (): Promise<BusinessFixture> => (await kit.twoBusinesses()).a;

const deliveryOf = ({ businessId, stores }: BusinessFixture, change: object = {}): OutboxDelivery => {
  const storeId = stores[0].id;
  const outboxId = newId();
  return {
    ...{ outboxId, createdAt: new Date().toISOString(), businessId, storeId, aggregateId: '42', attempt: 1 },
    ...{ topic: 'stock.movement_recorded', payload: { ...MOVEMENT, storeId, movementId: newId(), ...change } },
    ...{ consumer: FINANCE_STOCK_PURCHASE_CONSUMER, idempotencyKey: `${outboxId}:${FINANCE_STOCK_PURCHASE_CONSUMER}` },
  };
};
const handling = (delivery: OutboxDelivery) => (tx: TenantScope) =>
  app().get(StockPurchaseConsumer).handle(delivery, tx);
const hear = (delivery: OutboxDelivery): Promise<void> => inTransaction(delivery.businessId, handling(delivery));
const entriesIn = ({ businessId }: BusinessFixture) =>
  sql<Record<string, unknown>>(
    `SELECT entry.type, entry.amount::text, entry."storeId"::text, entry."itemName", entry.quantity, entry."occurredAt",
            wallet."isDefault"
       FROM wallet_transaction entry JOIN wallet ON wallet.id = entry."walletId"
       WHERE entry."businessId" = $1 ORDER BY entry.id`,
    [businessId],
  );

describe('stock received', () => {
  it('leaves the default wallet at its price, and leaves out what has none', async () => {
    const business = await newBusiness();

    await hear(deliveryOf(business, { quantity: 10, unitCost: 400 }));
    await hear(deliveryOf(business, { quantity: 2, unitCost: 500, itemName: 'Scarf' }));
    await hear(deliveryOf(business, { quantity: 3, unitCost: null }));
    await hear(deliveryOf(business, { quantity: 3, unitCost: 0 }));

    const bought = {
      type: 'stock-purchase',
      storeId: business.stores[0].id,
      isDefault: true,
      occurredAt: new Date(MOVEMENT.recordedAt),
    };
    expect(await entriesIn(business)).toEqual([
      { ...bought, amount: '-4000', itemName: 'Kaftan', quantity: 10 },
      { ...bought, amount: '-1000', itemName: 'Scarf', quantity: 2 },
    ]);
  });

  it.each(['correction', 'stock_count', 'price_change', 'a reason of a later version'])(
    'is not what "%s" says: no entry and no wallet',
    async (reason) => {
      const business = await newBusiness();

      await hear(deliveryOf(business, { reason }));

      expect(await entriesIn(business)).toEqual([]);
      expect(await sql('SELECT id FROM wallet WHERE "businessId" = $1', [business.businessId])).toEqual([]);
    },
  );

  it('is one entry when it is told again, one after the other and at the same time', async () => {
    const business = await newBusiness();
    const delivery = deliveryOf(business);
    const first = await heldTransaction(kit, business.businessId, handling(delivery));
    const second = hear(delivery);
    await untilWaiting(kit);
    await first.commit();
    await second;
    await hear(delivery);

    expect(await entriesIn(business)).toHaveLength(1);
  });

  it('is written by the second worker when the first rolls back', async () => {
    const business = await newBusiness();
    const delivery = deliveryOf(business);
    const first = await heldTransaction(kit, business.businessId, handling(delivery));
    const second = hear(delivery);
    await untilWaiting(kit);
    await first.rollBack();
    await second;

    expect(await entriesIn(business)).toHaveLength(1);
  });

  it('shares the default wallet a member makes at the same moment', async () => {
    const business = await newBusiness();
    const member = await heldTransaction(kit, business.businessId, (tx) => wallets().ensureDefault(tx));
    const heard = hear(deliveryOf(business));
    await untilWaiting(kit);
    await member.commit();
    await heard;

    expect(await entriesIn(business)).toHaveLength(1);
    expect(await sql('SELECT id::text FROM wallet WHERE "businessId" = $1', [business.businessId])).toEqual([
      { id: member.result.id },
    ]);
  });

  it('that comes first makes the wallet a waiting member then finds', async () => {
    const business = await newBusiness();
    const heard = await heldTransaction(kit, business.businessId, handling(deliveryOf(business)));
    const member = inTransaction(business.businessId, (tx) => wallets().ensureDefault(tx));
    await untilWaiting(kit);
    await heard.commit();

    expect(await sql('SELECT id::text FROM wallet WHERE "businessId" = $1', [business.businessId])).toEqual([
      { id: (await member).id },
    ]);
  });

  it("in another business's store fails and writes nothing in either", async () => {
    const { a, b } = await kit.twoBusinesses();

    await expect(hear(deliveryOf(a, { storeId: b.stores[0].id }))).rejects.toMatchObject({
      code: 'finance.store-not-found',
    });

    const written = await sql(
      `SELECT id FROM finance_key WHERE "businessId" = ANY($1::bigint[])
         UNION ALL SELECT id FROM wallet WHERE "businessId" = ANY($1::bigint[])
         UNION ALL SELECT id FROM wallet_transaction WHERE "businessId" = ANY($1::bigint[])`,
      [[a.businessId, b.businessId]],
    );
    expect(written).toEqual([]);
  });

  it('is still booked when its store was archived since', async () => {
    const business = await newBusiness();
    await sql(`UPDATE store SET status = 'archived', "archivedAt" = now() WHERE id = $1`, [business.stores[0].id]);

    await hear(deliveryOf(business));

    expect(await entriesIn(business)).toHaveLength(1);
  });

  it('at a cost that cannot be counted exactly fails, and can still be handled later', async () => {
    const business = await newBusiness();
    const delivery = deliveryOf(business, { quantity: 2 ** 31 - 1, unitCost: 2 ** 31 - 1 });

    await expect(hear(delivery)).rejects.toMatchObject({ code: 'finance.invalid-amount' });

    expect(await sql('SELECT id FROM finance_key WHERE "businessId" = $1', [business.businessId])).toEqual([]);
  });
});
