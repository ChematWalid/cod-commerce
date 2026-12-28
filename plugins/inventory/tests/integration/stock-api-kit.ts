import { INVENTORY_ROUTES as R, type StockItemView } from '@cod/shared';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import { expect } from 'vitest';
import { pathOf, type RestAnswer } from '../../../carriers/tests/integration/carriers-kit';
import type { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';

type Rows = readonly ({ readonly variantId: string } & Record<string, unknown>)[];

export interface JournalRow {
  readonly reason: string;
  readonly bucket: string;
  readonly direction: string;
  readonly quantity: number;
  readonly unitCost: number | null;
  readonly previousUnitCost: number | null;
  readonly note: string | null;
}

export function stockApiKit(kit: ReturnType<typeof dispatchKit>) {
  const rest = (method: 'POST' | 'PATCH', path: string, body: unknown = {}): Promise<RestAnswer> =>
    kit.api().rest(method, path, body);

  const calls = {
    batch: (inventories: Rows) => rest('POST', R.batch, { inventories }),
    add: (id: string, body: object) => rest('POST', pathOf(R.add, id), body),
    adjust: (id: string, body: object) => rest('POST', pathOf(R.adjust, id), body),
    edit: (id: string, body: object) => rest('PATCH', pathOf(R.one, id), body),
    stop: (id: string) => rest('POST', pathOf(R.stopCounting, id)),
  };

  const counted = async (row: Rows[number]): Promise<StockItemView> => {
    const answer = await calls.batch([row]);
    expect(answer.status, answer.text).toBe(200);
    const [item] = answer.body['items'] as StockItemView[];
    if (item === undefined) throw new Error('the batch answered no item');
    return item;
  };

  const productOf = async (title: string, more: object = {}): Promise<{ productId: string; variantId: string }> => {
    const answer = await rest('POST', '/catalog/products', { title, status: 'active', price: 2500, ...more });
    expect(answer.status, answer.text).toBe(201);
    const product = answer.body['product'] as { id: string; variants: { id: string }[] };
    return { productId: product.id, variantId: product.variants[0]?.id ?? '' };
  };

  const journalOf = (variantId: string): Promise<JournalRow[]> =>
    kit.api().sql<JournalRow>(
      `SELECT reason, bucket, direction, quantity, "unitCost", "previousUnitCost", note FROM inventory_movement
         WHERE "variantId" = $1 ORDER BY "recordedAt", id`,
      [variantId],
    );
  const eventsOf = async (variantId: string): Promise<string[]> => {
    const rows = await kit.api().sql<{ reason: string }>(
      `SELECT payload->>'reason' AS reason FROM outbox_event WHERE topic = 'stock.movement_recorded'
         AND "aggregateId" = $1 ORDER BY "createdAt", id`,
      [variantId],
    );
    return rows.map(({ reason }) => reason);
  };
  const activityOf = (variantId: string) =>
    kit.api().sql<{ action: string; storeId: string; diff: Record<string, unknown> }>(
      `SELECT action, "storeId"::text AS "storeId", diff FROM activity_log WHERE "entityType" = 'stock-item'
         AND "entityId" = $1 ORDER BY "createdAt", id`,
      [variantId],
    );
  const writtenIn = async ({ businessId }: BusinessFixture): Promise<unknown> => {
    const of = (table: string, order: string) =>
      kit.api().sql(`SELECT * FROM ${table} WHERE "businessId" = $1 ORDER BY ${order}`, [businessId]);
    return {
      items: await of('inventory_item', 'id'),
      journal: await of('inventory_movement', '"recordedAt", id'),
      activity: await of('activity_log', '"createdAt", id'),
      levels: await kit.api().sql('SELECT * FROM stock_level ORDER BY id'),
    };
  };

  const asOwnerOf = (business: BusinessFixture, store: StoreFixture = business.stores[0]): Promise<void> =>
    kit.api().team.signIn(business.owner, store);

  return { ...calls, counted, productOf, journalOf, eventsOf, activityOf, writtenIn, asOwnerOf };
}
