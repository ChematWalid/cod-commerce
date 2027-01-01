import { TenantRepositoryFactory } from '@cod/plugin-tenancy';
import type { TwoBusinesses } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { projectionKit } from '../../../order-intake/tests/integration/cod-order-projection-kit';
import { ReturnRecordItemEntity } from '../../infrastructure/return-record-item.entity';
import { ReturnRecordLineEntity } from '../../infrastructure/return-record-line.entity';
import { ReturnRecordEntity } from '../../infrastructure/return-record.entity';
import { returnsSuite } from './returns-kit';

const AT = new Date('2026-12-23T10:00:00.000Z');
const UNIQUE = '23505';
const CHECK = '23514';
const FOREIGN_KEY = '23503';

/** Columns of a row, without the relations its foreign keys are declared by. */
type RowChange<Entity> = Partial<Omit<Entity, 'order' | 'exchangeOrder' | 'record'>>;

/** The Postgres code `work` was refused with; undefined when it was not. */
const refusalOf = (work: Promise<unknown>): Promise<unknown> =>
  work.then(
    () => undefined,
    (error: unknown) => (error as { code?: unknown }).code,
  );

/** What the database itself refuses, whatever the services do (P5.S3, D5300, D5301). */
describe('the return tables', () => {
  const suite = returnsSuite(983);
  let fixtures: TwoBusinesses;
  let kit: ReturnType<typeof projectionKit>;
  let nextId = 100;
  const newId = (): string => String((nextId += 1));
  beforeAll(() => {
    fixtures = suite.fixtures;
    kit = projectionKit(suite.app, 983_000);
  });

  const tables = () => {
    const repositories = suite.app.get(TenantRepositoryFactory);
    return {
      records: repositories.for(ReturnRecordEntity),
      items: repositories.for(ReturnRecordItemEntity),
      lines: repositories.for(ReturnRecordLineEntity),
    };
  };

  const anOrder = async (business = fixtures.a, store = business.stores[0]): Promise<string> =>
    (await kit.seedOrder(business, store)).id;

  /** An open return of `codOrderId`, changed by `change`. */
  const insertRecord = async (
    codOrderId: string,
    change: RowChange<ReturnRecordEntity> = {},
    business = fixtures.a,
  ): Promise<string> => {
    const id = newId();
    await tables().records.insert(await kit.scopeOf(business), {
      id,
      storeId: business.stores[0].id,
      codOrderId,
      kind: 'after-delivery',
      state: 'open',
      openedAt: AT,
      createdAt: AT,
      ...change,
    });
    return id;
  };
  const aRecord = async (): Promise<string> => insertRecord(await anOrder());

  const processed = { state: 'processed', processedAt: AT, processedById: 42 } as const;
  const planned = (exchangeOrderId: string) =>
    ({ kind: 'exchange', state: 'planned', openedAt: null, exchangeOrderId }) as const;

  it('holds one return in progress per order, beside any number of finished ones', async () => {
    const order = await anOrder();

    const outcomes = [
      await refusalOf(insertRecord(order, processed)),
      await refusalOf(insertRecord(order, processed)),
      await refusalOf(insertRecord(order, { ...planned(await anOrder()), state: 'void' })),
      await refusalOf(insertRecord(order, planned(await anOrder()))),
      await refusalOf(insertRecord(order)),
      await refusalOf(insertRecord(order, planned(await anOrder()))),
    ];

    expect(outcomes).toEqual([...Array<undefined>(4).fill(undefined), UNIQUE, UNIQUE]);
  });

  it('opens one undelivered return per order, beside those staff cancelled', async () => {
    const order = await anOrder();
    const undelivered = { ...processed, kind: 'undelivered' } as const;

    const outcomes = [
      await refusalOf(insertRecord(order, { kind: 'undelivered', state: 'void' })),
      await refusalOf(insertRecord(order, undelivered)),
      await refusalOf(insertRecord(order, undelivered)),
      await refusalOf(insertRecord(order, { kind: 'undelivered', state: 'void' })),
    ];
    expect(outcomes).toEqual([undefined, undefined, UNIQUE, undefined]);
  });

  it('holds a new return beside one that was reversed, which keeps who processed it', async () => {
    const [order, exchange] = [await anOrder(), await anOrder()];
    const reversed = { ...processed, state: 'reversed' } as const;

    const outcomes = [
      await refusalOf(insertRecord(order, { ...reversed, kind: 'undelivered' })),
      await refusalOf(insertRecord(order, { ...processed, kind: 'undelivered' })),
      await refusalOf(insertRecord(order, { ...reversed, kind: 'exchange', exchangeOrderId: exchange })),
      await refusalOf(insertRecord(order, planned(exchange))),
      await refusalOf(insertRecord(order, { ...reversed, processedById: null })),
      await refusalOf(insertRecord(order, { ...reversed, processedAt: null })),
    ];

    expect(outcomes).toEqual([...Array<undefined>(4).fill(undefined), CHECK, CHECK]);
  });

  it('plans one return per exchange, whatever became of it', async () => {
    const exchange = await anOrder();

    const outcomes = [
      await refusalOf(insertRecord(await anOrder(), { ...planned(exchange), state: 'void' })),
      await refusalOf(insertRecord(await anOrder(), planned(exchange))),
    ];

    expect(outcomes).toEqual([undefined, UNIQUE]);
  });

  it('names another order exactly on an exchange', async () => {
    const [order, exchange] = [await anOrder(), await anOrder()];

    const outcomes = [
      await refusalOf(insertRecord(order, { kind: 'exchange' })),
      await refusalOf(insertRecord(order, { exchangeOrderId: exchange })),
      await refusalOf(insertRecord(order, planned(order))),
      await refusalOf(insertRecord(order, { ...planned(exchange), openedAt: AT })),
    ];

    expect(outcomes).toEqual(Array(4).fill(CHECK));
  });

  it.each<[string, RowChange<ReturnRecordEntity>, string | undefined]>([
    ['void', { state: 'void' }, undefined],
    ['planned', {}, undefined],
    ['open', { state: 'open', openedAt: AT }, undefined],
    ['processed', { ...processed, openedAt: AT }, CHECK],
    ['reversed', { ...processed, state: 'reversed', openedAt: AT }, CHECK],
  ])('marks a conflict on an exchange that brought nothing back yet: %s (R19, D6134)', async (_state, row, refusal) => {
    const conflicted = { ...planned(await anOrder()), ...row, conflictAt: AT };

    expect(await refusalOf(insertRecord(await anOrder(), conflicted))).toBe(refusal);
  });

  it("refuses an exchange order of another store, another business or nobody's", async () => {
    const { a, b } = fixtures;
    const order = await anOrder();

    const outcomes = [
      await refusalOf(insertRecord(order, planned(await anOrder(a, a.stores[1])))),
      await refusalOf(insertRecord(order, planned(await anOrder(b)))),
      await refusalOf(insertRecord(order, planned(newId()))),
    ];

    expect(outcomes).toEqual(Array(3).fill(FOREIGN_KEY));
  });

  it('gives up an open return and keeps when it was opened', async () => {
    const id = await aRecord();
    const scope = await kit.scopeOf(fixtures.a);

    const changed = await tables().records.update(scope, { id }, { state: 'void' });
    expect(changed).toBe(1);
    expect(await tables().records.findOne(scope, { id })).toMatchObject({
      state: 'void',
      openedAt: AT,
      processedAt: null,
    });
  });

  it.each<[string, RowChange<ReturnRecordEntity>]>([
    ['no store', { storeId: null }],
    ['an unknown kind', { kind: 'lost' as never }],
    ['an unknown state', { state: 'done' as never }],
    ['an open return never opened', { openedAt: null }],
    ['a processed return never opened', { ...processed, openedAt: null }],
    ['a processed return without its time', { ...processed, processedAt: null }],
    ['a processed return without who did it', { ...processed, processedById: null }],
    ['an open return already processed', { processedAt: AT }],
    ['a void return that was processed', { state: 'void', processedAt: AT }],
    ['a planned return that is no exchange', { state: 'planned', openedAt: null }],
    ['a conflict on a void return that is no exchange', { state: 'void', conflictAt: AT }],
  ])('refuses %s', async (_label, change) => {
    expect(await refusalOf(insertRecord(await anOrder(), change))).toBe(CHECK);
  });

  it("refuses a return of another store's, another business's or an unknown order", async () => {
    const { a, b } = fixtures;

    const outcomes = [
      await refusalOf(insertRecord(await anOrder(a, a.stores[1]))),
      await refusalOf(insertRecord(await anOrder(b))),
      await refusalOf(insertRecord(newId())),
    ];

    expect(outcomes).toEqual(Array(3).fill(FOREIGN_KEY));
  });

  it('expects each order line, and each product of a pack, once per return and at least one unit of it', async () => {
    const scope = await kit.scopeOf(fixtures.a);
    const [first, second] = fixtures.a.stores;
    const returnId = await aRecord();
    const plain = { itemId: '5', componentId: null, productId: null, variantId: '7', quantity: 2 };
    const item = { storeId: first.id, returnId, ...plain };
    const insert = (change: RowChange<ReturnRecordItemEntity>): Promise<unknown> =>
      refusalOf(tables().items.insert(scope, { ...item, id: newId(), ...change }));

    const outcomes = [
      await insert({}),
      await insert({}),
      await insert({ itemId: '6' }),
      await insert({ itemId: '8', quantity: 0 }),
      await insert({ itemId: '8', refusedQuantity: 3 }),
      await insert({ itemId: '8', storeId: null }),
      await insert({ itemId: '8', storeId: second.id }),
      await insert({ itemId: '9', componentId: '91' }),
      await insert({ itemId: '9', componentId: '92' }),
      await insert({ itemId: '9', componentId: '91' }),
    ];

    expect(outcomes).toEqual([
      ...[undefined, UNIQUE, undefined, CHECK, CHECK, CHECK, FOREIGN_KEY],
      ...[undefined, undefined, UNIQUE],
    ]);
    const kept = await tables().items.find(scope, { where: { returnId }, order: { id: 'ASC' } });
    expect(kept).toMatchObject([
      item,
      { ...item, itemId: '6' },
      { ...item, itemId: '9', componentId: '91' },
      { ...item, itemId: '9', componentId: '92' },
    ]);
  });

  it('keeps one result per variant, never a negative quantity', async () => {
    const scope = await kit.scopeOf(fixtures.a);
    const [first, second] = fixtures.a.stores;
    const returnId = await aRecord();
    const units = { restockQty: 2, damagedQty: 1, missingQty: 0 };
    const line = { storeId: first.id, returnId, productId: '3', variantId: '7', ...units };
    const insert = (change: RowChange<ReturnRecordLineEntity>): Promise<unknown> =>
      refusalOf(tables().lines.insert(scope, { ...line, id: newId(), ...change }));

    const outcomes = [
      await insert({}),
      await insert({}),
      await insert({ variantId: '8', restockQty: -1 }),
      await insert({ variantId: '8', damagedQty: -1 }),
      await insert({ variantId: '8', missingQty: -1 }),
      await insert({ variantId: '8', storeId: null }),
      await insert({ variantId: '8', storeId: second.id }),
    ];

    expect(outcomes).toEqual([undefined, UNIQUE, ...Array<string>(4).fill(CHECK), FOREIGN_KEY]);
    expect(await tables().lines.find(scope, { where: { returnId } })).toMatchObject([line]);
    expect(await tables().lines.find(await kit.scopeOf(fixtures.b))).toEqual([]);
  });

  it('goes with its order, and its items name an order line without a foreign key', async () => {
    const scope = await kit.scopeOf(fixtures.a);
    const order = await anOrder();
    const returnId = await insertRecord(order);
    const [orderLine] = await kit.sql<{ id: string }>('SELECT id FROM cod_order_item WHERE "codOrderId" = $1', [order]);
    await tables().items.insert(scope, {
      id: newId(),
      storeId: fixtures.a.stores[0].id,
      returnId,
      itemId: orderLine?.id ?? '',
      variantId: '7',
      quantity: 1,
    });

    await kit.sql('DELETE FROM cod_order_item WHERE "codOrderId" = $1', [order]);
    const withoutLine = await tables().items.count(scope, { returnId });
    await kit.sql('DELETE FROM cod_order WHERE id = $1', [order]);

    expect(withoutLine).toBe(1);
    expect(await tables().records.count(scope, { id: returnId })).toBe(0);
    expect(await tables().items.count(scope, { returnId })).toBe(0);
  });
});
