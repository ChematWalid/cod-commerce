import type { OutboxDelivery } from '@cod/plugin-platform-outbox';
import type { TenantScope } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  FINANCE_STOCK_PURCHASE_CONSUMER,
  StockPurchaseConsumer,
} from '../../infrastructure/wallets/stock-purchase.consumer';
import { MOVEMENT } from '../fakes/stock-movement';
import { A, financeKit, heldTransaction, untilWaiting } from './finance-kit';

const kit = financeKit(947);
const { app, newId, sql, wallets, inTransaction } = kit;

const deliveryOf = (businessId: string, change: object): OutboxDelivery => {
  const outboxId = newId();
  return {
    ...{ outboxId, createdAt: new Date().toISOString(), businessId, storeId: '5', aggregateId: '42', attempt: 1 },
    ...{ topic: 'stock.movement_recorded', payload: { ...MOVEMENT, movementId: newId(), ...change } },
    ...{ consumer: FINANCE_STOCK_PURCHASE_CONSUMER, idempotencyKey: `${outboxId}:${FINANCE_STOCK_PURCHASE_CONSUMER}` },
  };
};
const handling = (delivery: OutboxDelivery) => (tx: TenantScope) =>
  app().get(StockPurchaseConsumer).handle(delivery, tx);
const hear = (delivery: OutboxDelivery): Promise<void> => inTransaction(delivery.businessId, handling(delivery));
const entriesIn = (businessId: string) =>
  sql<Record<string, unknown>>(
    `SELECT entry.type, entry.amount::text, entry."storeId"::text, entry."itemName", entry.quantity, entry."occurredAt",
            wallet."isDefault"
       FROM wallet_transaction entry JOIN wallet ON wallet.id = entry."walletId"
       WHERE entry."businessId" = $1 ORDER BY entry.id`,
    [businessId],
  );

describe('stock received', () => {
  it('leaves the default wallet at its price, and leaves out what has none', async () => {
    const business = newId();

    await hear(deliveryOf(business, { quantity: 10, unitCost: 400 }));
    await hear(deliveryOf(business, { quantity: 2, unitCost: 500, itemName: 'Scarf' }));
    await hear(deliveryOf(business, { quantity: 3, unitCost: null }));
    await hear(deliveryOf(business, { quantity: 3, unitCost: 0 }));

    const bought = { type: 'stock-purchase', storeId: '5', isDefault: true, occurredAt: new Date(MOVEMENT.recordedAt) };
    expect(await entriesIn(business)).toEqual([
      { ...bought, amount: '-4000', itemName: 'Kaftan', quantity: 10 },
      { ...bought, amount: '-1000', itemName: 'Scarf', quantity: 2 },
    ]);
  });

  it.each(['correction', 'stock_count', 'price_change', 'a reason of a later version'])(
    'is not what "%s" says: no entry and no wallet',
    async (reason) => {
      const business = newId();

      await hear(deliveryOf(business, { reason }));

      expect(await entriesIn(business)).toEqual([]);
      expect(await sql('SELECT id FROM wallet WHERE "businessId" = $1', [business])).toEqual([]);
    },
  );

  it('is one entry when it is told again, one after the other and at the same time', async () => {
    const business = newId();
    const delivery = deliveryOf(business, {});
    const first = await heldTransaction(kit, business, handling(delivery));
    const second = hear(delivery);
    await untilWaiting(kit);
    await first.commit();
    await second;
    await hear(delivery);

    expect(await entriesIn(business)).toHaveLength(1);
  });

  it('is written by the second worker when the first rolls back', async () => {
    const business = newId();
    const delivery = deliveryOf(business, {});
    const first = await heldTransaction(kit, business, handling(delivery));
    const second = hear(delivery);
    await untilWaiting(kit);
    await first.rollBack();
    await second;

    expect(await entriesIn(business)).toHaveLength(1);
  });

  it('shares the default wallet a member makes at the same moment', async () => {
    const business = newId();
    const member = await heldTransaction(kit, business, (tx) => wallets().ensureDefault(tx));
    const heard = hear(deliveryOf(business, {}));
    await untilWaiting(kit);
    await member.commit();
    await heard;

    expect(await entriesIn(business)).toHaveLength(1);
    expect(await sql('SELECT id::text FROM wallet WHERE "businessId" = $1', [business])).toEqual([
      { id: member.result.id },
    ]);
  });

  it('that comes first makes the wallet a waiting member then finds', async () => {
    const business = newId();
    const heard = await heldTransaction(kit, business, handling(deliveryOf(business, {})));
    const member = inTransaction(business, (tx) => wallets().ensureDefault(tx));
    await untilWaiting(kit);
    await heard.commit();

    expect(await sql('SELECT id::text FROM wallet WHERE "businessId" = $1', [business])).toEqual([
      { id: (await member).id },
    ]);
  });

  it('at a cost that cannot be counted exactly fails, and can still be handled later', async () => {
    const delivery = deliveryOf(A, { quantity: 2 ** 31 - 1, unitCost: 2 ** 31 - 1 });

    await expect(hear(delivery)).rejects.toMatchObject({ code: 'finance.invalid-amount' });

    expect(await sql('SELECT id FROM finance_key WHERE "businessId" = $1', [A])).toEqual([]);
  });
});
