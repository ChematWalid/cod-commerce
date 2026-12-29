import { CatalogPacksPlugin } from '@cod/plugin-catalog-packs';
import { ReturnsPlugin } from '@cod/plugin-returns';
import { PARCEL_EVENT_SCHEMA, TrackingPlugin } from '@cod/plugin-tracking';
import { RequestTenantScope, type TenantEntity, TenantRepositoryFactory, TenantTransaction } from '@cod/plugin-tenancy';
import { type TenantScope, toBusinessId } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import type { ObjectType } from 'typeorm';
import { type dispatchKit, dispatchSuite } from '../../../carriers/tests/integration/dispatch-kit';
import type { IntakeSuite } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { MovementRecorder } from '../../application/movement-recorder.service';
import type { MovementDraft } from '../../domain/ports/movement-recorder.port';
import {
  INVENTORY_MOVEMENT_SCHEMA,
  InventoryPlugin,
  MOVEMENT_PLACES_ADD_UP_SQL,
  STORE_FIRST_LOCATION_SQL,
} from '../../index';
import { InventoryItemEntity } from '../../infrastructure/inventory-item.entity';
import { InventoryMovementEntity } from '../../infrastructure/inventory-movement.entity';

export const stockSuite = (snowflakeWorkerId: number): IntakeSuite =>
  dispatchSuite(snowflakeWorkerId, {
    after: [TrackingPlugin, ReturnsPlugin, CatalogPacksPlugin, InventoryPlugin],
    partitionedSchemas: [PARCEL_EVENT_SCHEMA, INVENTORY_MOVEMENT_SCHEMA],
    statementsBeforeStores: [...STORE_FIRST_LOCATION_SQL, ...MOVEMENT_PLACES_ADD_UP_SQL],
  });

export function stockKit(suite: IntakeSuite, kit: ReturnType<typeof dispatchKit>) {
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

  const setCounted = (variantId: string, isCounted: boolean) =>
    kit
      .api()
      .sql('UPDATE product_variant SET "trackInventory" = $2 WHERE id = $1', [variantId, isCounted ? 'TRUE' : 'FALSE']);

  const startItem = async (business: BusinessFixture): Promise<void> => {
    const store = storeOf(business);
    const variantId = kit.variantId(store);
    await setCounted(variantId, true);
    await rowsOf(InventoryItemEntity).insert(await kit.api().scopeOf(business), {
      id: newId(),
      storeId: store.id,
      variantId,
    });
  };

  const draftFor = (business: BusinessFixture, change: Partial<MovementDraft> = {}): MovementDraft => ({
    item: { storeId: storeOf(business).id, variantId: kit.variantId(storeOf(business)), name: 'Kaftan', sku: 'KAF-1' },
    bucket: 'shelf',
    direction: 'in',
    quantity: 4,
    reason: 'received',
    unitCost: 900,
    links: { locationId: storeOf(business).id },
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

  return { newId, a, b, storeOf, inTransaction, rowsOf, setCounted, startItem, draftFor, record, stateOf };
}
