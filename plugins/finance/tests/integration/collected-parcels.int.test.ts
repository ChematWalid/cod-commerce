import { CatalogPacksPlugin } from '@cod/plugin-catalog-packs';
import {
  INVENTORY_MOVEMENT_SCHEMA,
  InventoryPlugin,
  MOVEMENT_PLACES_ADD_UP_SQL,
  STORE_FIRST_LOCATION_SQL,
} from '@cod/plugin-inventory';
import type { OutboxDelivery } from '@cod/plugin-platform-outbox';
import { ReturnsPlugin } from '@cod/plugin-returns';
import { PARCEL_EVENT_SCHEMA, TrackingPlugin } from '@cod/plugin-tracking';
import { RequestTenantScope, requestContextOf, TenantTransaction } from '@cod/plugin-tenancy';
import {
  type CarrierCashSummaryView,
  collectedCashSql,
  type CollectionView,
  FINANCE_ROUTES as R,
  type HeldOrdersView,
  type OutboxTopic,
  parcelEndCorrectedPayloadSchema,
  parcelStatusChangedPayloadSchema,
  TRACKING_ROUTES,
} from '@cod/shared';
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, dispatchSuite, fakes } from '../../../carriers/tests/integration/dispatch-kit';
import { fileRowsOf } from '../../../order-ops/tests/integration/order-export-kit';
import { acceptanceKit } from '../../../returns/tests/integration/acceptance-kit';
import { correctEndKit } from '../../../tracking/tests/integration/correct-end-kit';
import { ReturnFeeConsumer } from '../../infrastructure/charges/return-fee.consumer';
import { EndCorrectedConsumer } from '../../infrastructure/collections/end-corrected.consumer';
import { LostParcelConsumer } from '../../infrastructure/dues/lost-parcel.consumer';
import { FinancePlugin, WALLET_TRANSACTION_SCHEMA } from '../../index';

const suite = dispatchSuite(955, {
  after: [TrackingPlugin, ReturnsPlugin, CatalogPacksPlugin, InventoryPlugin, FinancePlugin],
  partitionedSchemas: [PARCEL_EVENT_SCHEMA, INVENTORY_MOVEMENT_SCHEMA, WALLET_TRANSACTION_SCHEMA],
  statementsBeforeStores: [...STORE_FIRST_LOCATION_SQL, ...MOVEMENT_PLACES_ADD_UP_SQL],
});
const dispatching = dispatchKit(suite);
const kit = { ...dispatching, ...correctEndKit(suite, dispatching), ...acceptanceKit(dispatching) };

const heldBy = async (carrierId: string) => {
  const answer = await kit.api().rest('GET', R.cashSummary);
  expect(answer.status, answer.text).toBe(200);
  const { carriers } = answer.body as unknown as CarrierCashSummaryView;
  return carriers.find(({ carrierAccountId }) => carrierAccountId === carrierId)?.held;
};
const collected = async (carrierId: string): Promise<CollectionView> => {
  const held = await kit.api().rest('GET', R.heldOrders.replace(':agentId', carrierId));
  const { heldKey } = held.body as unknown as HeldOrdersView;
  const note = 'not into a wallet';
  const body = { deliveryAgentId: carrierId, walletId: null, heldKey, note, idempotencyKey: randomUUID() };
  const answer = await kit.api().rest('POST', R.collections, body);
  expect(answer.status, answer.text).toBe(201);
  return answer.body as unknown as CollectionView;
};

type Consumer = typeof ReturnFeeConsumer | typeof EndCorrectedConsumer | typeof LostParcelConsumer;
const heardBy = async (consumer: Consumer, topic: OutboxTopic, payload: OutboxDelivery['payload']): Promise<void> => {
  const scope = await kit.api().scopeOf(suite.fixtures.a);
  const ctx = requestContextOf(scope);
  if (ctx === undefined) throw new Error('the business has no context');
  const { businessId } = scope;
  const event = { outboxId: '1', createdAt: new Date().toISOString(), businessId, storeId: null, aggregateId: '1' };
  await suite.app
    .get(TenantTransaction)
    .run(ctx, scope, (tx) =>
      suite.app
        .get<ReturnFeeConsumer | EndCorrectedConsumer | LostParcelConsumer>(consumer)
        .handle(
          { ...event, topic, payload, consumer: 'finance', idempotencyKey: '1:finance', attempt: 1 },
          new RequestTenantScope(tx, businessId),
        ),
    );
};
const chargesOf = (carrierId: string) =>
  kit
    .api()
    .sql(`SELECT kind, amount::int, "occurredAt" FROM carrier_charge_entry WHERE "carrierAccountId" = $1 ORDER BY id`, [
      carrierId,
    ]);
type Made = Awaited<ReturnType<typeof kit.ended>>;
const correctionOf = async (made: Made) =>
  parcelEndCorrectedPayloadSchema.parse((await kit.topicsOf(made, 'parcel.end_corrected'))[0]);
const carrierOf = async (made: Made): Promise<string> => String((await kit.orderRowOf(made.order))['carrierAccountId']);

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

  it('is held and spent no more once the delivery was wrong, and owed back when it was collected', async () => {
    const made = await kit.ended('staff', 'delivered');
    const carrierId = await carrierOf(made);
    const { coveredAmount } = await collected(carrierId);
    expect((await kit.correct(made, 'on_the_way')).status).toBe(201);
    const corrected = await correctionOf(made);

    await heardBy(EndCorrectedConsumer, 'parcel.end_corrected', corrected);

    const [order] = await kit
      .api()
      .sql(`SELECT ${collectedCashSql('sold')}::int AS cash, "payoutState" FROM cod_order sold WHERE id = $1`, [
        made.order.codOrderId,
      ]);
    expect(await heldBy(carrierId)).toBe('0');
    expect(order).toEqual({ cash: 0, payoutState: null });
    expect(await chargesOf(carrierId)).toMatchObject([{ kind: 'payout-owed-back', amount: coveredAmount }]);
  });

  it('comes with one fee when the parcel is returned, told with its end or without, reversed once corrected', async () => {
    const made = await kit.ended('staff', 'returned');
    const carrierId = await carrierOf(made);
    const moves = await kit.topicsOf(made, 'parcel.status_changed');
    const returned = parcelStatusChangedPayloadSchema.parse(moves.find(({ to }) => to === 'returned'));
    for (const endId of [null, returned.endId]) {
      await heardBy(ReturnFeeConsumer, 'parcel.status_changed', { ...returned, endId });
    }
    const charged = await chargesOf(carrierId);
    expect((await kit.correct(made, 'on_the_way')).status).toBe(201);
    const corrected = await correctionOf(made);

    await heardBy(EndCorrectedConsumer, 'parcel.end_corrected', corrected);
    await heardBy(ReturnFeeConsumer, 'parcel.status_changed', { ...returned, endId: null });

    const occurredAt = new Date(returned.at);
    expect(charged).toEqual([{ kind: 'return-fee', amount: 200, occurredAt }]);
    expect(await chargesOf(carrierId)).toEqual([...charged, { kind: 'fee-reversed', amount: -200, occurredAt }]);
  });

  it('is none while a parcel is lost: not on the road, not held, no fee, one compensation; found and returned, one fee', async () => {
    const made = await kit.ended('staff', 'lost');
    const { codOrderId } = made.order;
    const carrierId = await carrierOf(made);
    const lost = parcelStatusChangedPayloadSchema.parse((await kit.topicsOf(made, 'parcel.status_changed')).at(-1));
    const feesAndCompensations = async (topic: OutboxTopic, payload: OutboxDelivery['payload']) => {
      for (const consumer of [ReturnFeeConsumer, LostParcelConsumer, LostParcelConsumer]) {
        await heardBy(consumer, topic, payload);
      }
    };
    const compensations = () =>
      kit.api().sql(
        `SELECT due."endId"::text, due."carrierAccountId"::text, array_remove(array_agg(entry.kind), NULL) AS entries
           FROM finance_due due LEFT JOIN finance_due_entry entry ON entry."dueId" = due.id
           WHERE due."codOrderId" = $1 GROUP BY due.id`,
        [codOrderId],
      );
    await feesAndCompensations('parcel.status_changed', { ...lost, endId: null });
    await feesAndCompensations('parcel.status_changed', lost);
    const { status, tracking } = await kit.standingOf(made);
    const whileLost = [await heldBy(carrierId), await chargesOf(carrierId), await compensations()];
    expect((await kit.correct(made, 'returned')).status).toBe(201);
    const corrected = await correctionOf(made);
    const returned = parcelStatusChangedPayloadSchema.parse((await kit.topicsOf(made, 'parcel.status_changed')).at(-1));

    await feesAndCompensations('parcel.status_changed', returned);
    await heardBy(LostParcelConsumer, 'parcel.end_corrected', corrected);
    await heardBy(EndCorrectedConsumer, 'parcel.end_corrected', corrected);

    const compensation = { endId: lost.endId, carrierAccountId: carrierId };
    expect([lost.to, returned.to]).toEqual(['lost', 'returned']);
    expect([status, tracking]).toEqual(['Returned', 'lost']);
    expect(await kit.topicsOf(made, 'order.returned')).not.toEqual([]);
    expect(whileLost).toEqual([undefined, [], [{ ...compensation, entries: [] }]]);
    expect(await chargesOf(carrierId)).toMatchObject([{ kind: 'return-fee', amount: 200 }]);
    expect(await compensations()).toEqual([{ ...compensation, entries: ['reversed'] }]);
  });

  it('is the cash a returned parcel brought, owed back once it was delivered after all, and then the full price', async () => {
    const made = await kit.ended('staff', 'returned');
    const { codOrderId } = made.order;
    const carrierId = await carrierOf(made);
    await kit.accepted(codOrderId, { kept: [], cash: 500 });
    const { coveredAmount } = await collected(carrierId);
    expect((await kit.correct(made, 'delivered')).status).toBe(201);
    const stillCovered = await heldBy(carrierId);
    const corrected = await correctionOf(made);

    for (let told = 0; told < 2; told += 1) {
      await heardBy(EndCorrectedConsumer, 'parcel.end_corrected', corrected);
    }

    const stored = await kit.storedOf(codOrderId);
    expect([coveredAmount, stillCovered]).toEqual([500, '0']);
    expect(stored).toMatchObject({ status: 'Delivered', returnedCash: null, cash: stored?.total });
    expect(await heldBy(carrierId)).toBe(String(stored?.total));
    expect(await chargesOf(carrierId)).toMatchObject([{ kind: 'payout-owed-back', amount: 500 }]);
  });
});
