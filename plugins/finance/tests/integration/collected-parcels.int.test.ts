import { CatalogPacksPlugin } from '@cod/plugin-catalog-packs';
import {
  INVENTORY_MOVEMENT_SCHEMA,
  InventoryPlugin,
  MOVEMENT_PLACES_ADD_UP_SQL,
  STORE_FIRST_LOCATION_SQL,
} from '@cod/plugin-inventory';
import { ReturnsPlugin } from '@cod/plugin-returns';
import { PARCEL_EVENT_SCHEMA, TrackingPlugin } from '@cod/plugin-tracking';
import {
  type CarrierCashSummaryView,
  type CollectionView,
  FINANCE_ROUTES as R,
  type HeldOrdersView,
  TRACKING_ROUTES,
} from '@cod/shared';
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, dispatchSuite, fakes } from '../../../carriers/tests/integration/dispatch-kit';
import { fileRowsOf } from '../../../order-ops/tests/integration/order-export-kit';
import { correctEndKit } from '../../../tracking/tests/integration/correct-end-kit';
import { FinancePlugin, WALLET_TRANSACTION_SCHEMA } from '../../index';

const suite = dispatchSuite(955, {
  after: [TrackingPlugin, ReturnsPlugin, CatalogPacksPlugin, InventoryPlugin, FinancePlugin],
  partitionedSchemas: [PARCEL_EVENT_SCHEMA, INVENTORY_MOVEMENT_SCHEMA, WALLET_TRANSACTION_SCHEMA],
  statementsBeforeStores: [...STORE_FIRST_LOCATION_SQL, ...MOVEMENT_PLACES_ADD_UP_SQL],
});
const dispatching = dispatchKit(suite);
const kit = { ...dispatching, ...correctEndKit(suite, dispatching) };

const heldBy = async (carrierId: string) => {
  const answer = await kit.api().rest('GET', R.cashSummary);
  expect(answer.status, answer.text).toBe(200);
  const { carriers } = answer.body as unknown as CarrierCashSummaryView;
  return carriers.find(({ carrierAccountId }) => carrierAccountId === carrierId)?.held;
};
const collected = async (carrierId: string): Promise<CollectionView> => {
  const held = await kit.api().rest('GET', R.heldOrders.replace(':agentId', carrierId));
  const { heldKey } = held.body as unknown as HeldOrdersView;
  const body = { deliveryAgentId: carrierId, walletId: null, heldKey, idempotencyKey: randomUUID() };
  const answer = await kit.api().rest('POST', R.collections, body);
  expect(answer.status, answer.text).toBe(201);
  return answer.body as unknown as CollectionView;
};

describe('the cash of parcels a carrier really carried', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(() => {
    Object.assign(fakes.neither.capabilities, { manualStatus: true });
  });

  it('is held once a lost parcel was not lost and is delivered, is collected, and the export says so', async () => {
    const made = await kit.ended('staff', 'lost');
    const { codOrderId, storeId } = made.order;
    const carrierId = String((await kit.orderRowOf(made.order))['carrierAccountId']);
    const whileLost = await heldBy(carrierId);
    expect((await kit.correct(made, 'on_the_way')).status).toBe(201);
    const onTheWay = await heldBy(carrierId);
    expect((await kit.api().rest('POST', pathOf(TRACKING_ROUTES.deliver, codOrderId), {})).status).toBe(201);
    const { total, endId } = await kit.orderRowOf(made.order);

    const collection = await collected(carrierId);

    expect([whileLost, onTheWay]).toEqual([undefined, undefined]);
    expect(collection).toMatchObject({ orderCount: 1, coveredAmount: Number(total) });
    expect(
      await kit
        .api()
        .sql('SELECT "endId"::text AS "endId" FROM carrier_collection_order WHERE "codOrderId" = $1', [codOrderId]),
    ).toEqual([{ endId: String(endId) }]);
    const exported = await kit.api().rest('POST', TRACKING_ROUTES.export, {
      ...{ storeId, scope: 'page', format: 'csv', template: 'cash-reconciliation', query: { ids: [codOrderId] } },
    });
    expect(exported.status, exported.text).toBe(200);
    const [, row] = await fileRowsOf(suite.app, String(exported.body['downloadUrl']), 'csv');
    expect(row?.at(-1)).toBe('paid');
  });
});
