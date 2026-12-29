import type { TenantEntity } from '@cod/plugin-tenancy';
import type { BusinessFixture } from '@cod/testing';
import type { ObjectType } from 'typeorm';
import { beforeAll, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { GoodsBackEntity } from '../../infrastructure/goods-back.entity';
import { GoodsOutEntity } from '../../infrastructure/goods-out.entity';
import { InventoryEventKeyEntity } from '../../infrastructure/inventory-event-key.entity';
import { InventoryItemEntity } from '../../infrastructure/inventory-item.entity';
import { InventoryMovementEntity } from '../../infrastructure/inventory-movement.entity';
import { InventoryElsewhereEntity } from '../../infrastructure/locations/inventory-elsewhere.entity';
import { InventoryLocationEntity } from '../../infrastructure/locations/inventory-location.entity';
import { ShelfCountEntity } from '../../infrastructure/locations/shelf-count.entity';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { stockKit, stockSuite } from './stock-kit';

const suite = stockSuite(1015);
const kit = dispatchKit(suite);
const { newId, a, b, storeOf, inTransaction, rowsOf, startItem, draftFor, record } = stockKit(suite, kit);

describe('the inventory tables', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(async () => {
    await startItem(a());
    await startItem(b());
  });

  const aReturnOf = async (business: BusinessFixture, codOrderId: string): Promise<string> => {
    const id = newId();
    await kit.api().sql(
      `INSERT INTO return_record (id, "businessId", "storeId", "codOrderId", kind, state, "openedAt", "createdAt")
       VALUES ($1, $2, $3, $4, 'after-delivery', 'open', now(), now())`,
      [id, business.businessId, storeOf(business).id, codOrderId],
    );
    return id;
  };

  describe('its constraints', () => {
    const foreignKeyRefusal = { driverError: { code: '23503' } };
    const goodsOutOf = async (business: BusinessFixture) => {
      const store = storeOf(business);
      const { codOrderId } = await kit.confirmed(store);
      const variantId = kit.variantId(store);
      return { id: newId(), storeId: store.id, codOrderId, variantId, isCounted: true, countedVariantId: variantId };
    };

    it("refuse goods out of another business's order", async () => {
      const scopeOfA = await kit.api().scopeOf(a());
      const ofA = { storeId: storeOf(a()).id, variantId: kit.variantId(), countedVariantId: kit.variantId() };
      const foreignOrder = { ...(await goodsOutOf(b())), ...ofA };

      await expect(rowsOf(GoodsOutEntity).insert(scopeOfA, foreignOrder)).rejects.toMatchObject(foreignKeyRefusal);
    });

    it("refuse counted goods out of another business's item, and counted goods without an item", async () => {
      const variantId = kit.variantId(storeOf(b()));
      const uncounted = { ...(await goodsOutOf(a())), variantId };
      const insert = async (row: object) => rowsOf(GoodsOutEntity).insert(await kit.api().scopeOf(a()), row);

      await expect(insert({ ...uncounted, countedVariantId: variantId })).rejects.toMatchObject(foreignKeyRefusal);
      await expect(insert({ ...uncounted, countedVariantId: null })).rejects.toMatchObject({
        driverError: { code: '23514' },
      });
    });

    it("refuse a second item on a variant, another business's too, both ways", async () => {
      for (const [taker, owner] of [
        [a(), b()],
        [b(), a()],
      ] as const) {
        const row = {
          id: newId(),
          storeId: storeOf(taker).id,
          variantId: kit.variantId(storeOf(owner)),
        };
        const taken = rowsOf(InventoryItemEntity).insert(await kit.api().scopeOf(taker), row);
        await expect(taken).rejects.toMatchObject({ driverError: { code: '23505' } });
      }
    });

    it("refuse goods out with the parcel of another business's order, or of another order", async () => {
      const parcelId = await kit.parcel(await kit.confirmed(), await kit.account('finds'));

      for (const business of [a(), b()]) {
        const row = { ...(await goodsOutOf(business)), parcelId };
        const linked = rowsOf(GoodsOutEntity).insert(await kit.api().scopeOf(business), row);
        await expect(linked).rejects.toMatchObject(foreignKeyRefusal);
      }
    });

    it("refuse goods back on the return of another business's order, or of another order", async () => {
      const returnId = await aReturnOf(a(), (await kit.confirmed()).codOrderId);

      for (const business of [a(), b()]) {
        const scope = await kit.api().scopeOf(business);
        const out = await goodsOutOf(business);
        await rowsOf(GoodsOutEntity).insert(scope, out);
        const { storeId, codOrderId, variantId } = out;
        const row = { id: newId(), storeId, codOrderId, variantId, returnId };
        await expect(rowsOf(GoodsBackEntity).insert(scope, row)).rejects.toMatchObject(foreignKeyRefusal);
      }
    });

    it.each([
      ['more on the shelf than was restocked', { restockedQty: 1, shelfMoved: 2 }],
      ['more off the shelf than came back otherwise', { restockedQty: 2, damagedQty: 1, shelfMoved: -2 }],
      ['more damaged than the return says', { damagedQty: 1, damagedMoved: 2 }],
      ['damaged units taken away', { damagedQty: 1, damagedMoved: -1 }],
    ])('refuse goods back that moved %s', async (_case, figures) => {
      const scope = await kit.api().scopeOf(a());
      const out = await goodsOutOf(a());
      await rowsOf(GoodsOutEntity).insert(scope, out);
      const { storeId, codOrderId, variantId } = out;
      const row = { id: newId(), storeId, codOrderId, variantId, returnId: await aReturnOf(a(), codOrderId) };

      await expect(rowsOf(GoodsBackEntity).insert(scope, { ...row, ...figures })).rejects.toMatchObject({
        driverError: { code: '23514' },
      });
    });

    it.each([
      ['a negative price', { unitCost: -1 }],
      ['a negative earlier price', { previousUnitCost: -1 }],
      ['a reason nobody knows', { reason: 'gone' as 'received' }],
      ['goods paid for that nobody received', { isAlreadyPaid: true, unitCost: 900, reason: 'correction' as const }],
      ['goods paid for without a price', { isAlreadyPaid: true }],
    ])('refuse a journal row with %s', async (_case, change) => {
      const { storeId, variantId, name: itemName, sku: itemSku } = draftFor(a()).item;
      const row = { id: newId(), recordedAt: new Date(), storeId, variantId, productId: '1', itemName, itemSku };
      const values = { bucket: 'shelf', direction: 'in', quantity: 1, reason: 'received' } as const;

      const written = rowsOf(InventoryMovementEntity).insert(await kit.api().scopeOf(a()), {
        ...row,
        ...values,
        ...change,
      });

      await expect(written).rejects.toMatchObject({ driverError: { code: '23514' } });
    });

    it('take an event once per business', async () => {
      const [scopeOfA, scopeOfB] = [await kit.api().scopeOf(a()), await kit.api().scopeOf(b())];
      const keyIn = (business: BusinessFixture) => ({
        id: newId(),
        storeId: storeOf(business).id,
        eventKey: 'return:1',
        receivedAt: new Date(),
      });
      const keys = rowsOf(InventoryEventKeyEntity);

      await keys.insert(scopeOfA, keyIn(a()));
      await keys.insert(scopeOfB, keyIn(b()));

      await expect(keys.insert(scopeOfA, keyIn(a()))).rejects.toMatchObject({ driverError: { code: '23505' } });
    });

    it('refuse damaged units below zero', async () => {
      const below = rowsOf(InventoryItemEntity).update(await kit.api().scopeOf(a()), {}, { damagedQty: -1 });

      await expect(below).rejects.toMatchObject({ driverError: { code: '23514' } });
    });
  });

  describe('two businesses', () => {
    const seeded = async (): Promise<void> => {
      const scope = await kit.api().scopeOf(a());
      const storeId = storeOf(a()).id;
      const { codOrderId } = await kit.confirmed();
      const line = { storeId, codOrderId, variantId: kit.variantId() };
      await rowsOf(GoodsOutEntity).insert(scope, {
        ...line,
        id: newId(),
        isCounted: true,
        countedVariantId: line.variantId,
      });
      await rowsOf(GoodsBackEntity).insert(scope, {
        ...line,
        id: newId(),
        returnId: await aReturnOf(a(), codOrderId),
      });
      await rowsOf(InventoryEventKeyEntity).insert(scope, {
        id: newId(),
        storeId,
        eventKey: `return:${newId()}`,
        receivedAt: new Date(),
      });
      const locationId = newId();
      await rowsOf(InventoryLocationEntity).insert(scope, {
        ...{ id: locationId, storeId, name: 'Depot', kind: 'warehouse' },
        ...{ holdsRest: false, isDefault: false, shipsFromHere: true, isOpen: true },
      });
      await rowsOf(InventoryElsewhereEntity).insert(scope, {
        ...{ id: newId(), storeId, variantId: line.variantId, locationId, quantity: 1 },
      });
      await rowsOf(ShelfCountEntity).insert(scope, { id: newId(), storeId, variantId: line.variantId, locationId });
      await inTransaction(a(), (tx) => record(tx, draftFor(a())));
    };

    it.each<[string, ObjectType<TenantEntity>]>([
      ['inventory_item', InventoryItemEntity],
      ['goods_out', GoodsOutEntity],
      ['goods_back', GoodsBackEntity],
      ['inventory_event_key', InventoryEventKeyEntity],
      ['inventory_movement', InventoryMovementEntity],
      ['inventory_location', InventoryLocationEntity],
      ['inventory_elsewhere', InventoryElsewhereEntity],
      ['shelf_count', ShelfCountEntity],
    ])("business B reads and changes nothing of A's %s", async (_table, entity) => {
      await seeded();
      const rows = rowsOf(entity);
      const [scopeOfA, scopeOfB] = [await kit.api().scopeOf(a()), await kit.api().scopeOf(b())];
      const ofA = { storeId: storeOf(a()).id };
      const before = await rows.find(scopeOfA);

      const seen = await rows.find(scopeOfB, { where: ofA });
      const changed = await rows.update(scopeOfB, ofA, { storeId: storeOf(b()).id });
      const deleted = await rows.delete(scopeOfB, ofA);

      expect(before.length).toBeGreaterThan(0);
      expect([seen, changed, deleted]).toEqual([[], 0, 0]);
      expect(await rows.find(scopeOfA)).toEqual(before);
    });
  });
});
