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

interface Merchant {
  readonly businessId: string;
  readonly storeId: string;
  readonly itemId: string;
}

async function merchantOf(business: BusinessFixture): Promise<Merchant> {
  const { businessId, stores } = business;
  const store = kit.storeKit();
  await store.asOwner(business);
  const answer = await store.rest('POST', '/catalog/products', { title: 'Kaftan', status: 'active', price: 2500 });
  expect(answer.status, answer.text).toBe(201);
  const { product } = answer.body as { product: { variants: [{ id: string }] } };
  const [storeId, itemId] = [stores[0].id, product.variants[0].id];
  await sql('INSERT INTO inventory_item ("businessId", "storeId", id, "variantId") VALUES ($1, $2, $3, $4)', [
    ...[businessId, storeId, newId(), itemId],
  ]);
  return { businessId, storeId, itemId };
}
const twoMerchants = async (): Promise<readonly [Merchant, Merchant]> => {
  const { a, b } = await kit.twoBusinesses();
  return [await merchantOf(a), await merchantOf(b)];
};
const newMerchant = async (): Promise<Merchant> => merchantOf((await kit.twoBusinesses()).a);

const deliveryOf = ({ businessId, storeId, itemId }: Merchant, change: object = {}): OutboxDelivery => {
  const outboxId = newId();
  return {
    ...{ outboxId, createdAt: new Date().toISOString(), businessId, storeId, aggregateId: itemId, attempt: 1 },
    ...{ topic: 'stock.movement_recorded', payload: { ...MOVEMENT, storeId, itemId, movementId: newId(), ...change } },
    ...{ consumer: FINANCE_STOCK_PURCHASE_CONSUMER, idempotencyKey: `${outboxId}:${FINANCE_STOCK_PURCHASE_CONSUMER}` },
  };
};
const handling = (delivery: OutboxDelivery) => (tx: TenantScope) =>
  app().get(StockPurchaseConsumer).handle(delivery, tx);
const hear = (delivery: OutboxDelivery): Promise<void> => inTransaction(delivery.businessId, handling(delivery));
const entriesIn = ({ businessId }: Merchant) =>
  sql<Record<string, unknown>>(
    `SELECT entry.type, entry.amount::text, entry."storeId"::text, entry."itemName", entry.quantity, entry."occurredAt",
            wallet."isDefault"
       FROM wallet_transaction entry JOIN wallet ON wallet.id = entry."walletId"
       WHERE entry."businessId" = $1 ORDER BY entry.id`,
    [businessId],
  );

describe('stock received', () => {
  it('leaves the default wallet at its price, and leaves out what has none', async () => {
    const business = await newMerchant();

    await hear(deliveryOf(business, { quantity: 10, unitCost: 400 }));
    await hear(deliveryOf(business, { quantity: 2, unitCost: 500, itemName: 'Scarf' }));
    await hear(deliveryOf(business, { quantity: 3, unitCost: null }));
    await hear(deliveryOf(business, { quantity: 3, unitCost: 0 }));

    const bought = {
      type: 'stock-purchase',
      storeId: business.storeId,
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
      const business = await newMerchant();

      await hear(deliveryOf(business, { reason }));

      expect(await entriesIn(business)).toEqual([]);
      expect(await sql('SELECT id FROM wallet WHERE "businessId" = $1', [business.businessId])).toEqual([]);
    },
  );

  it('leaves every wallet alone for goods already paid, also when it is told again', async () => {
    const business = await newMerchant();
    const delivery = deliveryOf(business, { isAlreadyPaid: true });

    await hear(delivery);
    await hear(delivery);

    expect(await entriesIn(business)).toEqual([]);
    expect(await sql('SELECT id FROM wallet WHERE "businessId" = $1', [business.businessId])).toEqual([]);
  });

  it('is one entry when it is told again, one after the other and at the same time', async () => {
    const business = await newMerchant();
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
    const business = await newMerchant();
    const delivery = deliveryOf(business);
    const first = await heldTransaction(kit, business.businessId, handling(delivery));
    const second = hear(delivery);
    await untilWaiting(kit);
    await first.rollBack();
    await second;

    expect(await entriesIn(business)).toHaveLength(1);
  });

  it('shares the default wallet a member makes at the same moment', async () => {
    const business = await newMerchant();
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
    const business = await newMerchant();
    const heard = await heldTransaction(kit, business.businessId, handling(deliveryOf(business)));
    const member = inTransaction(business.businessId, (tx) => wallets().ensureDefault(tx));
    await untilWaiting(kit);
    await heard.commit();

    expect(await sql('SELECT id::text FROM wallet WHERE "businessId" = $1', [business.businessId])).toEqual([
      { id: (await member).id },
    ]);
  });

  it.each([
    ['store', ({ storeId }: Merchant) => ({ storeId }), 'finance.store-not-found'],
    ['item', ({ itemId }: Merchant) => ({ itemId }), 'finance.item-not-found'],
  ])("that names another business's %s fails and writes nothing in either", async (_named, theirs, code) => {
    const [a, b] = await twoMerchants();

    await expect(hear(deliveryOf(a, theirs(b)))).rejects.toMatchObject({ code });

    const written = await sql(
      `SELECT id FROM finance_key WHERE "businessId" = ANY($1::bigint[])
         UNION ALL SELECT id FROM wallet WHERE "businessId" = ANY($1::bigint[])
         UNION ALL SELECT id FROM wallet_transaction WHERE "businessId" = ANY($1::bigint[])`,
      [[a.businessId, b.businessId]],
    );
    expect(written).toEqual([]);
  });

  it('is still booked when its store was archived and its item deleted since', async () => {
    const business = await newMerchant();
    await sql(`UPDATE store SET status = 'archived', "archivedAt" = now() WHERE id = $1`, [business.storeId]);
    await sql('UPDATE product_variant SET "deletedAt" = now() WHERE id = $1', [business.itemId]);

    await hear(deliveryOf(business));

    expect(await entriesIn(business)).toHaveLength(1);
  });

  it('at a cost that cannot be counted exactly fails, and can still be handled later', async () => {
    const business = await newMerchant();
    const delivery = deliveryOf(business, { quantity: 2 ** 31 - 1, unitCost: 2 ** 31 - 1 });

    await expect(hear(delivery)).rejects.toMatchObject({ code: 'finance.invalid-amount' });

    expect(await sql('SELECT id FROM finance_key WHERE "businessId" = $1', [business.businessId])).toEqual([]);
  });
});
