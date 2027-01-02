import { randomUUID } from 'node:crypto';
import {
  IDEMPOTENCY_KEY_HEADER,
  INVENTORY_ROUTES as R,
  LOCATION_ROUTES as L,
  PACKAGING_ROUTES as P,
  type StockCountQuestion,
  type StockCountView,
  type StockItemView,
} from '@cod/shared';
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

export interface MadeProduct {
  readonly productId: string;
  readonly variantId: string;
  readonly idOf: (...optionValues: string[]) => string;
}

export function stockApiKit(kit: ReturnType<typeof dispatchKit>) {
  const rest = (
    method: 'GET' | 'POST' | 'PATCH',
    path: string,
    body: unknown = method === 'GET' ? undefined : {},
    headers: Readonly<Record<string, string>> = {},
  ): Promise<RestAnswer> => kit.api().rest(method, path, body, headers);
  const once = (path: string, body: unknown, key: string = randomUUID()): Promise<RestAnswer> =>
    rest('POST', path, body, { [IDEMPOTENCY_KEY_HEADER]: key });

  const calls = {
    batch: (inventories: Rows, key?: string, more: object = {}) => once(R.batch, { inventories, ...more }, key),
    add: (id: string, body: object, key?: string) => once(pathOf(R.add, id), body, key),
    correctEntry: (id: string, body: object, key?: string) => once(pathOf(R.correctEntry, id), body, key),
    adjust: (id: string, body: object, key?: string) => once(pathOf(R.adjust, id), body, key),
    moveToOption: (id: string, body: object, key?: string) => once(pathOf(R.moveToOption, id), body, key),
    countOf: (id: string, { locationId }: { readonly locationId?: string } = {}) =>
      rest('GET', `${pathOf(R.count, id)}${locationId === undefined ? '' : `?locationId=${locationId}`}`),
    edit: (id: string, body: object) => rest('PATCH', pathOf(R.one, id), body),
    stop: (id: string) => rest('POST', pathOf(R.stopCounting, id)),
    locations: () => rest('GET', L.all),
    addLocation: (body: object, key?: string) => once(L.all, body, key),
    editLocation: (id: string, body: object) => rest('PATCH', pathOf(L.one, id), body),
    makeDefault: (id: string) => rest('POST', pathOf(L.makeDefault, id)),
    closeLocation: (id: string) => rest('POST', pathOf(L.close, id)),
    reopenLocation: (id: string) => rest('POST', pathOf(L.reopen, id)),
    transfer: (body: object, key?: string) => once(L.transfer, body, key),
    settleMissing: (id: string, body: object, key?: string) => once(pathOf(R.settleMissing, id), body, key),
    fillCosts: (body: object, key?: string) => once(R.fillOrderCosts, body, key),
    packagings: () => rest('GET', P.all),
    addPackaging: (body: object, key?: string) => once(P.all, body, key),
    editPackaging: (id: string, body: object) => rest('PATCH', pathOf(P.one, id), body),
    adjustPackaging: (id: string, body: object, key?: string) => once(pathOf(P.adjust, id), body, key),
    consolidate: (toLocationId: string) => rest('POST', L.consolidate, { toLocationId }),
  };

  const counted = async (row: Rows[number]): Promise<StockItemView> => {
    const answer = await calls.batch([row]);
    expect(answer.status, answer.text).toBe(200);
    const [item] = answer.body['items'] as StockItemView[];
    if (item === undefined) throw new Error('the batch answered no item');
    return item;
  };

  const questionsOf = async (...of: Parameters<typeof calls.countOf>): Promise<readonly StockCountQuestion[]> => {
    const answer = await calls.countOf(...of);
    expect(answer.status, answer.text).toBe(200);
    return (answer.body as unknown as StockCountView).questions;
  };

  const located = async (change: object = {}): Promise<string> => {
    const depot = { name: 'Depot', kind: 'warehouse', wilayaCode: '16', address: null, shipsFromHere: true };
    const answer = await calls.addLocation({ ...depot, ...change });
    expect(answer.status, answer.text).toBe(201);
    return String(answer.body['id']);
  };

  const packaged = async (change: object = {}): Promise<string> => {
    const answer = await calls.addPackaging({ name: 'Small box', price: 50, quantity: 10, ...change });
    expect(answer.status, answer.text).toBe(201);
    return String(answer.body['id']);
  };

  const productOf = async (title: string, more: object = {}): Promise<MadeProduct> => {
    const answer = await rest('POST', '/catalog/products', { title, status: 'active', price: 2500, ...more });
    expect(answer.status, answer.text).toBe(201);
    const product = answer.body['product'] as { id: string; variants: { id: string; optionValues: string[] }[] };
    const idOf = (...values: string[]): string => {
      const made = product.variants.find(({ optionValues }) => optionValues.join() === values.join());
      if (made === undefined) throw new Error(`${title} has no option ${values.join()}`);
      return made.id;
    };
    return { productId: product.id, variantId: product.variants[0]?.id ?? '', idOf };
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
      keys: await of('inventory_event_key', 'id'),
      locations: await of('inventory_location', 'id'),
      elsewhere: await of('inventory_elsewhere', 'id'),
      counts: await of('shelf_count', 'id'),
      placed: await of('movement_place', 'id'),
      origins: await of('parcel_origin', 'id'),
      returned: await of('goods_back_place', 'id'),
      goodsBack: await of('goods_back', 'id'),
      settled: await of('missing_settlement', 'id'),
      packagings: await of('packaging', 'id'),
      packagedProducts: await of('packaging_product', 'id'),
      packagingUses: await of('packaging_use', 'id'),
      events: await kit
        .api()
        .sql('SELECT id, topic, payload FROM outbox_event WHERE "businessId" = $1 ORDER BY id', [businessId]),
      levels: await kit.api().sql('SELECT * FROM stock_level ORDER BY id'),
    };
  };

  const asOwnerOf = (business: BusinessFixture, store: StoreFixture = business.stores[0]): Promise<void> =>
    kit.api().team.signIn(business.owner, store);

  return {
    ...{ ...calls, counted, questionsOf, located, packaged, productOf },
    ...{ journalOf, eventsOf, activityOf, writtenIn, asOwnerOf },
  };
}
