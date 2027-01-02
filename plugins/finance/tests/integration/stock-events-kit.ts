import type { OutboxDelivery } from '@cod/plugin-platform-outbox';
import type { TenantScope } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import type { Type } from '@nestjs/common';
import { expect } from 'vitest';
import { MOVEMENT } from '../fakes/stock-movement';
import type { FinanceKit } from './finance-kit';

export interface Merchant {
  readonly business: BusinessFixture;
  readonly businessId: string;
  readonly storeId: string;
  readonly itemId: string;
}

export interface StockEntryRow {
  readonly id: string;
  readonly type: string;
  readonly amount: string;
  readonly walletId: string;
  readonly groupId: string | null;
  readonly storeId: string;
  readonly itemName: string;
  readonly quantity: number;
  readonly occurredAt: Date;
  readonly isDefault: boolean;
}

interface StockListener {
  handle(delivery: OutboxDelivery, scope: TenantScope): Promise<void>;
}

type Kit = Pick<FinanceKit, 'app' | 'newId' | 'sql' | 'inTransaction' | 'storeKit' | 'twoBusinesses'>;

export function stockEventsKit({ app, newId, sql, inTransaction, storeKit, twoBusinesses }: Kit) {
  const merchantOf = async (business: BusinessFixture): Promise<Merchant> => {
    const { businessId, stores } = business;
    const store = storeKit();
    await store.asOwner(business);
    const answer = await store.rest('POST', '/catalog/products', { title: 'Kaftan', status: 'active', price: 2500 });
    expect(answer.status, answer.text).toBe(201);
    const { product } = answer.body as { product: { variants: [{ id: string }] } };
    const [storeId, itemId] = [stores[0].id, product.variants[0].id];
    await sql('INSERT INTO inventory_item ("businessId", "storeId", id, "variantId") VALUES ($1, $2, $3, $4)', [
      ...[businessId, storeId, newId(), itemId],
    ]);
    return { business, businessId, storeId, itemId };
  };
  const twoMerchants = async (): Promise<readonly [Merchant, Merchant]> => {
    const { a, b } = await twoBusinesses();
    return [await merchantOf(a), await merchantOf(b)];
  };
  const newMerchant = async (): Promise<Merchant> => merchantOf((await twoBusinesses()).a);

  const listenerOf = (Consumer: Type<StockListener>, consumer: string) => {
    const deliveryOf = ({ businessId, storeId, itemId }: Merchant, change: object = {}): OutboxDelivery => {
      const outboxId = newId();
      const payload = { ...MOVEMENT, storeId, itemId, movementId: newId(), ...change };
      return {
        ...{ outboxId, createdAt: new Date().toISOString(), businessId, storeId, aggregateId: itemId, attempt: 1 },
        ...{ topic: 'stock.movement_recorded', payload },
        ...{ consumer, idempotencyKey: `${outboxId}:${consumer}` },
      };
    };
    const handling = (delivery: OutboxDelivery) => (tx: TenantScope) => app().get(Consumer).handle(delivery, tx);
    const hear = (delivery: OutboxDelivery): Promise<void> => inTransaction(delivery.businessId, handling(delivery));
    return { deliveryOf, handling, hear };
  };

  const entriesIn = ({ businessId }: Merchant) =>
    sql<StockEntryRow>(
      `SELECT entry.id::text, entry.type, entry.amount::text, entry."walletId"::text, entry."groupId"::text,
              entry."storeId"::text, entry."itemName", entry.quantity, entry."occurredAt", wallet."isDefault"
         FROM wallet_transaction entry JOIN wallet ON wallet.id = entry."walletId"
         WHERE entry."businessId" = $1 ORDER BY entry.id`,
      [businessId],
    );

  return { twoMerchants, newMerchant, listenerOf, entriesIn };
}
