import { randomUUID } from 'node:crypto';
import { LOCATION_ROUTES, type LocationView } from '@cod/shared';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import { TransactionalConnection } from '@vendure/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { untilSessionsWaitOnALock } from '../../../order-intake/tests/integration/deadlock-kit';
import { LocationBook } from '../../application/locations/location-book.service';
import { LOCATIONS_PER_STORE_MAX } from '../../domain/constants';
import { InventoryElsewhereEntity } from '../../infrastructure/locations/inventory-elsewhere.entity';
import { InventoryLocationEntity } from '../../infrastructure/locations/inventory-location.entity';
import { DEPOT } from '../fakes/location-world';
import { stockApiKit } from './stock-api-kit';
import { stockKit, stockSuite } from './stock-kit';

const suite = stockSuite(1010);
const kit = dispatchKit(suite);
const stock = stockApiKit(kit);
const { newId, a, b, storeOf, inTransaction, rowsOf } = stockKit(suite, kit);

const ANY_STATEMENT = '';
const refusedWith = (code: string) => ({ driverError: { code } });

describe('stock locations', { timeout: TEST_TIMEOUT_MS }, () => {
  const book = () => suite.app.get(LocationBook);
  const locationsOf = async (business: BusinessFixture, store: StoreFixture = storeOf(business)) =>
    rowsOf(InventoryLocationEntity).find(await kit.api().scopeOf(business), { where: { storeId: store.id } });
  const restOf = async (business: BusinessFixture, store?: StoreFixture): Promise<string> => {
    const rest = (await locationsOf(business, store)).find(({ holdsRest }) => holdsRest);
    if (rest === undefined) throw new Error('the store has no location that holds the rest');
    return rest.id;
  };
  const defaultsOf = async (business: BusinessFixture): Promise<string[]> =>
    (await locationsOf(business)).filter(({ isDefault }) => isDefault).map(({ id }) => id);
  const put = (variantId: string, locationId: string, units: number): Promise<void> =>
    inTransaction(a(), (scope) => book().change({ scope, storeId: storeOf(a()).id }, variantId, locationId, units));
  const aCountedItem = async (title: string, quantity = 10) => {
    const { variantId } = await stock.productOf(title);
    const { id: itemId } = await stock.counted({ variantId, quantity });
    return { variantId, itemId };
  };
  const aCountedProduct = async (title: string): Promise<string> => (await aCountedItem(title)).variantId;
  const placesOf = async (variantId: string) => {
    const scope = await kit.api().scopeOf(a());
    return (await book().atPlace({ scope, storeId: storeOf(a()).id }, [variantId])).get(variantId);
  };

  const inTurn = async (requests: readonly (() => Promise<unknown>)[]): Promise<PromiseSettledResult<unknown>[]> => {
    const holder = suite.app.get(TransactionalConnection).rawConnection.createQueryRunner();
    await holder.connect();
    await holder.startTransaction();
    try {
      await holder.query('SELECT id FROM inventory_location WHERE "storeId" = $1 ORDER BY id FOR UPDATE', [
        storeOf(a()).id,
      ]);
      const running: Promise<unknown>[] = [];
      for (const request of requests) {
        running.push(request());
        await untilSessionsWaitOnALock(suite.app, ANY_STATEMENT, running.length);
      }
      await holder.commitTransaction();
      return await Promise.allSettled(running);
    } finally {
      if (holder.isTransactionActive) await holder.rollbackTransaction();
      await holder.release();
    }
  };

  beforeAll(async () => {
    await stock.asOwnerOf(a());
  });

  it('a new store has one location that is default and holds the rest', async () => {
    for (const business of [a(), b()]) {
      for (const store of business.stores) {
        const [named] = await kit.api().sql<{ name: string }>('SELECT name FROM store WHERE id = $1', [store.id]);
        const first = { name: named?.name, kind: 'warehouse', isDefault: true, holdsRest: true };
        expect(await locationsOf(business, store)).toMatchObject([{ ...first, shipsFromHere: true, isOpen: true }]);
      }
    }
  });

  it('the default follows its flag when renamed, translated or duplicated', async () => {
    const first = await restOf(a());
    const [{ name } = { name: '' }] = await locationsOf(a());
    await stock.editLocation(first, { name: 'المخزن الرئيسي' });
    await stock.located({ name });

    const found = await inTransaction(a(), (scope) => book().defaultOf({ scope, storeId: storeOf(a()).id }));

    expect(found).toMatchObject({ id: first, name: 'المخزن الرئيسي' });
  });

  it('making another the default unmakes the old one in one step', async () => {
    const depot = await stock.located();

    expect((await stock.makeDefault(depot)).status).toBe(204);
    expect(await defaultsOf(a())).toEqual([depot]);

    await stock.makeDefault(await restOf(a()));
  });

  it('two new defaults at once leave the last one alone, without a deadlock', async () => {
    const [one, other] = [await stock.located(), await stock.located()];

    const answers = await inTurn([() => stock.makeDefault(one), () => stock.makeDefault(other)]);

    expect(answers).toMatchObject([{ value: { status: 204 } }, { value: { status: 204 } }]);
    expect(await defaultsOf(a())).toEqual([other]);
    await stock.makeDefault(await restOf(a()));
  });

  it('a reader waiting behind a new default reads that one', async () => {
    const depot = await stock.located();
    const readDefault = () =>
      inTransaction(a(), (scope) => book().defaultOf({ scope, storeId: storeOf(a()).id })).then(({ id }) => id);

    const [, read] = await inTurn([() => stock.makeDefault(depot), readDefault]);

    expect(read).toMatchObject({ value: depot });
    await stock.makeDefault(await restOf(a()));
  });

  it('a location sent twice under one key is made once, and another body is refused', async () => {
    const [key, body] = [randomUUID(), { ...DEPOT, name: 'Sent twice' }];

    const [first, again] = [await stock.addLocation(body, key), await stock.addLocation(body, key)];
    const other = await stock.addLocation({ ...body, name: 'Another' }, key);

    expect([first.status, again.status, other.status]).toEqual([201, 201, 422]);
    expect(again.body).toEqual(first.body);
    expect((await locationsOf(a())).filter(({ name }) => name === body.name)).toHaveLength(1);
  });

  it('a location without a key is refused, and nothing is made', async () => {
    const before = await locationsOf(a());

    const answer = await kit.api().rest('POST', LOCATION_ROUTES.all, DEPOT, {});

    expect([answer.status, answer.body['code']]).toEqual([400, 'inventory.idempotency-key-required']);
    expect(await locationsOf(a())).toEqual(before);
  });

  describe('the database refuses', () => {
    const plain = { name: 'Plain', kind: 'shop', holdsRest: false, isDefault: false, shipsFromHere: true } as const;
    const insert = async (change: object): Promise<void> =>
      rowsOf(InventoryLocationEntity).insert(await kit.api().scopeOf(a()), {
        ...{ id: newId(), storeId: storeOf(a()).id, isOpen: true, ...plain },
        ...change,
      });

    it.each([
      ['a second default', { isDefault: true }, '23505'],
      ['a second location that holds the rest', { holdsRest: true }, '23505'],
      ['a closed default', { isDefault: true, isOpen: false, closedAt: new Date() }, '23514'],
      ['a default that does not ship', { isDefault: true, shipsFromHere: false }, '23514'],
      ['a closed location that holds the rest', { holdsRest: true, isOpen: false, closedAt: new Date() }, '23514'],
      ['an open location with a closing time', { closedAt: new Date() }, '23514'],
      ['a closed location without one', { isOpen: false }, '23514'],
      ['a kind nobody knows', { kind: 'van' }, '23514'],
      ['a location of no store', { storeId: null }, '23514'],
    ])('%s', async (_case, change, code) => {
      await expect(insert(change)).rejects.toMatchObject(refusedWith(code));
    });

    it('units at the rest location, at a closed one, and at one of another store or business', async () => {
      const variantId = await aCountedProduct('Nowhere to go');
      const closed = await stock.located();
      await stock.closeLocation(closed);
      const places = [await restOf(a()), closed, await restOf(a(), a().stores[1]), await restOf(b())];

      for (const locationId of places) {
        const row = { id: newId(), storeId: storeOf(a()).id, variantId, locationId, quantity: 1 };
        const written = rowsOf(InventoryElsewhereEntity).insert(await kit.api().scopeOf(a()), row);
        await expect(written).rejects.toMatchObject(refusedWith('23503'));
      }
    });

    it("another business's product at a location, and a quantity of 0", async () => {
      const [variantId, locationId] = [await aCountedProduct('No units'), await stock.located()];
      const insertUnits = async (change: object): Promise<void> =>
        rowsOf(InventoryElsewhereEntity).insert(await kit.api().scopeOf(a()), {
          ...{ id: newId(), storeId: storeOf(a()).id, variantId, locationId, quantity: 1 },
          ...change,
        });

      const ofB = insertUnits({ variantId: kit.variantId(storeOf(b())) });
      await expect(ofB).rejects.toMatchObject(refusedWith('23503'));
      await expect(insertUnits({ quantity: 0 })).rejects.toMatchObject(refusedWith('23514'));
    });

    it('to close a location that holds units', async () => {
      const [variantId, locationId] = [await aCountedProduct('Still there'), await stock.located()];
      await put(variantId, locationId, 1);

      const closing = rowsOf(InventoryLocationEntity).update(
        await kit.api().scopeOf(a()),
        { id: locationId },
        { isOpen: false, closedAt: new Date() },
      );

      await expect(closing).rejects.toMatchObject(refusedWith('23503'));
    });
  });

  describe('the units of each location', () => {
    it('add up to what is on hand', async () => {
      const [variantId, depot] = [await aCountedProduct('Split'), await stock.located()];
      await put(variantId, depot, 4);
      await put(variantId, depot, 2);

      expect(await placesOf(variantId)).toEqual(
        new Map([
          [await restOf(a()), 4],
          [depot, 6],
        ]),
      );
    });

    it('are forgotten when counting stops, so a new count is all at the rest location', async () => {
      const [{ variantId, itemId }, depot] = [await aCountedItem('Stopped'), await stock.located()];
      const other = await aCountedProduct('Still counted');
      await put(variantId, depot, 10);
      await put(other, depot, 4);

      expect((await stock.stop(itemId)).status).toBe(204);
      await stock.counted({ variantId, quantity: 3 });

      expect(await placesOf(variantId)).toEqual(new Map([[await restOf(a()), 3]]));
      expect((await placesOf(other))?.get(depot)).toBe(4);
    });

    it.each(['the units', 'the close'] as const)('and a close take turns, %s first', async (first) => {
      const [variantId, depot] = [await aCountedProduct(`Turns: ${first}`), await stock.located()];
      const turns = [() => put(variantId, depot, 1), () => stock.closeLocation(depot)];

      const settled = await inTurn(first === 'the units' ? turns : [...turns].reverse());

      expect(settled).toMatchObject(
        first === 'the units'
          ? [{ status: 'fulfilled' }, { value: { status: 409, body: { code: 'inventory.location-holds-stock' } } }]
          : [{ value: { status: 204 } }, { status: 'rejected', reason: { code: 'inventory.location-closed' } }],
      );
    });

    it("are not changed at another business's location", async () => {
      const variantId = await aCountedProduct('Not theirs');

      await expect(put(variantId, await restOf(b()), 1)).rejects.toMatchObject({
        code: 'inventory.location-not-found',
      });
    });
  });

  it('shows a store its own locations only', async () => {
    const { body } = await stock.locations();
    const seen = (body['locations'] as LocationView[]).map(({ id }) => id);

    expect(seen.sort()).toEqual((await locationsOf(a())).map(({ id }) => id).sort());
  });

  it('two new locations at once never pass the most a store may have', async () => {
    const missing = LOCATIONS_PER_STORE_MAX - 1 - (await locationsOf(a())).length;
    for (let made = 0; made < missing; made += 1) await stock.located();

    const answers = await inTurn([() => stock.addLocation(DEPOT), () => stock.addLocation(DEPOT)]);

    expect(answers).toMatchObject([
      { value: { status: 201 } },
      { value: { status: 409, body: { code: 'inventory.too-many-locations' } } },
    ]);
    expect(await locationsOf(a())).toHaveLength(LOCATIONS_PER_STORE_MAX);
  });
});
