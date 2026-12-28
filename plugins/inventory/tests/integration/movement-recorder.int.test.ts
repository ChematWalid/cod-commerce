import { ReturnsPlugin } from '@cod/plugin-returns';
import { RequestTenantScope, type TenantEntity, TenantRepositoryFactory, TenantTransaction } from '@cod/plugin-tenancy';
import { type TenantScope, toBusinessId } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import type { ObjectType } from 'typeorm';
import { beforeAll, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, dispatchSuite } from '../../../carriers/tests/integration/dispatch-kit';
import { MovementRecorder } from '../../application/movement-recorder.service';
import type { MovementDraft } from '../../domain/ports/movement-recorder.port';
import { INVENTORY_MOVEMENT_SCHEMA, InventoryPlugin } from '../../index';
import { GoodsBackEntity } from '../../infrastructure/goods-back.entity';
import { GoodsOutEntity } from '../../infrastructure/goods-out.entity';
import { InventoryEventKeyEntity } from '../../infrastructure/inventory-event-key.entity';
import { InventoryItemEntity } from '../../infrastructure/inventory-item.entity';
import { InventoryMovementEntity } from '../../infrastructure/inventory-movement.entity';

const suite = dispatchSuite(1014, {
  after: [ReturnsPlugin, InventoryPlugin],
  partitionedSchemas: [INVENTORY_MOVEMENT_SCHEMA],
});
const kit = dispatchKit(suite);

describe('the stock journal and its tables', { timeout: TEST_TIMEOUT_MS }, () => {
  let nextId = 1_000;
  const newId = (): string => String((nextId += 1));
  const a = (): BusinessFixture => suite.fixtures.a;
  const b = (): BusinessFixture => suite.fixtures.b;
  const storeOf = (business: BusinessFixture) => business.stores[0];

  const inTransaction = async <T>(business: BusinessFixture, work: (scope: TenantScope) => Promise<T>): Promise<T> => {
    const { ctx } = await kit.api().scopeOf(business);
    const businessId = toBusinessId(business.businessId);
    return suite.app
      .get(TenantTransaction)
      .run(ctx, { businessId }, (tx) => work(new RequestTenantScope(tx, businessId)));
  };
  const rowsOf = <T extends TenantEntity>(entity: ObjectType<T>) => suite.app.get(TenantRepositoryFactory).for(entity);

  const startItem = async (business: BusinessFixture): Promise<void> => {
    const store = storeOf(business);
    const variantId = kit.variantId(store);
    const [variant] = await kit
      .api()
      .sql<{ productId: number }>('SELECT "productId" FROM product_variant WHERE id = $1', [variantId]);
    await rowsOf(InventoryItemEntity).insert(await kit.api().scopeOf(business), {
      id: newId(),
      storeId: store.id,
      variantId,
      productId: String(variant?.productId),
      countedSinceMovementId: '0',
    });
  };

  beforeAll(async () => {
    await startItem(a());
    await startItem(b());
  });

  const draftFor = (business: BusinessFixture, change: Partial<MovementDraft> = {}): MovementDraft => ({
    item: { storeId: storeOf(business).id, variantId: kit.variantId(storeOf(business)), name: 'Kaftan', sku: 'KAF-1' },
    bucket: 'shelf',
    direction: 'in',
    quantity: 4,
    reason: 'received',
    unitCost: 900,
    links: {},
    actorId: 1,
    ...change,
  });
  const record = (scope: TenantScope, draft: MovementDraft) => suite.app.get(MovementRecorder).record(scope, draft);

  const stateOf = async (business: BusinessFixture) => {
    const scope = await kit.api().scopeOf(business);
    const [item] = await rowsOf(InventoryItemEntity).find(scope);
    const journal = await rowsOf(InventoryMovementEntity).find(scope, { order: { recordedAt: 'ASC', id: 'ASC' } });
    const events = await kit.api().sql<{ payload: Record<string, unknown> }>(
      `SELECT payload FROM outbox_event WHERE topic = 'stock.movement_recorded' AND "businessId" = $1
         ORDER BY "createdAt", id`,
      [business.businessId],
    );
    const { onHand } = await kit.stockIn(storeOf(business));
    return { onHand, damaged: item?.damagedQty, journal, events: events.map(({ payload }) => payload) };
  };

  it('writes the level, the journal row and one event together', async () => {
    const before = await stateOf(a());

    await inTransaction(a(), (scope) => record(scope, draftFor(a())));

    const after = await stateOf(a());
    const movement = after.journal.at(-1);
    expect(after.onHand).toBe(before.onHand + 4);
    expect(after.journal).toHaveLength(before.journal.length + 1);
    expect(after.events).toHaveLength(before.events.length + 1);
    expect(movement).toMatchObject({
      reason: 'received',
      bucket: 'shelf',
      quantity: 4,
      unitCost: 900,
      itemSku: 'KAF-1',
    });
    expect(after.events.at(-1)).toMatchObject({
      movementId: movement?.id,
      itemId: kit.variantId(),
      itemName: 'Kaftan',
      recordedAt: movement?.recordedAt.toISOString(),
    });
  });

  it('counts damaged units on the item, not on the shelf', async () => {
    const before = await stateOf(a());

    await inTransaction(a(), (scope) =>
      record(scope, draftFor(a(), { reason: 'damaged', bucket: 'damaged', quantity: 2 })),
    );

    const after = await stateOf(a());
    expect([after.onHand, after.damaged]).toEqual([before.onHand, (before.damaged ?? 0) + 2]);
  });

  it('leaves none of the three when the caller rolls back', async () => {
    const before = await stateOf(a());

    const rolledBack = inTransaction(a(), async (scope) => {
      await record(scope, draftFor(a()));
      throw new Error('the caller failed');
    });

    await expect(rolledBack).rejects.toThrow('the caller failed');
    expect(await stateOf(a())).toEqual(before);
  });

  it("refuses a movement of another business's variant and writes nothing", async () => {
    const before = [await stateOf(a()), await stateOf(b())];

    const foreign = inTransaction(b(), (scope) => record(scope, draftFor(a())));

    await expect(foreign).rejects.toMatchObject({ code: 'inventory.item-not-found' });
    expect([await stateOf(a()), await stateOf(b())]).toEqual(before);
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
    const goodsOutOf = async (business: BusinessFixture, variantId = kit.variantId(storeOf(business))) => {
      const { codOrderId } = await kit.confirmed(storeOf(business));
      return { id: newId(), storeId: storeOf(business).id, codOrderId, variantId, countedSinceMovementId: '0' };
    };

    it("refuse goods out on another business's variant or order", async () => {
      const scopeOfA = await kit.api().scopeOf(a());
      const foreignVariant = await goodsOutOf(a(), kit.variantId(storeOf(b())));
      const foreignOrder = { ...(await goodsOutOf(b())), storeId: storeOf(a()).id, variantId: kit.variantId() };

      for (const row of [foreignVariant, foreignOrder]) {
        await expect(rowsOf(GoodsOutEntity).insert(scopeOfA, row)).rejects.toMatchObject(foreignKeyRefusal);
      }
    });

    it("refuse goods out with another business's parcel or carrier account", async () => {
      const scopeOfB = await kit.api().scopeOf(b());
      const accountId = await kit.account('finds');
      const parcelId = await kit.parcel(await kit.confirmed(), accountId);

      for (const link of [{ parcelId }, { carrierAccountId: accountId }]) {
        const row = { ...(await goodsOutOf(b())), ...link };
        await expect(rowsOf(GoodsOutEntity).insert(scopeOfB, row)).rejects.toMatchObject(foreignKeyRefusal);
      }
    });

    it("refuse goods back on another business's return", async () => {
      const scopeOfB = await kit.api().scopeOf(b());
      const out = await goodsOutOf(b());
      await rowsOf(GoodsOutEntity).insert(scopeOfB, out);
      const returnId = await aReturnOf(a(), (await kit.confirmed()).codOrderId);
      const { storeId, codOrderId, variantId } = out;

      const row = { id: newId(), storeId, codOrderId, variantId, returnId };

      await expect(rowsOf(GoodsBackEntity).insert(scopeOfB, row)).rejects.toMatchObject(foreignKeyRefusal);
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
      await rowsOf(GoodsOutEntity).insert(scope, { ...line, id: newId(), countedSinceMovementId: '0' });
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
      await inTransaction(a(), (tx) => record(tx, draftFor(a())));
    };

    it.each<[string, ObjectType<TenantEntity>]>([
      ['inventory_item', InventoryItemEntity],
      ['goods_out', GoodsOutEntity],
      ['goods_back', GoodsBackEntity],
      ['inventory_event_key', InventoryEventKeyEntity],
      ['inventory_movement', InventoryMovementEntity],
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
