import type { OutboxDelivery } from '@cod/plugin-platform-outbox';
import { type CorrectedParcelEnd, TRACKING_ROUTES } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import { beforeAll, expect, vi } from 'vitest';
import { pathOf } from '../../../carriers/tests/integration/carriers-kit';
import type { ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { takeoverKit } from '../../../carriers/tests/integration/parcel-takeover-kit';
import type { IntakeSuite } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { consumerKit } from '../../../returns/tests/integration/consumer-kit';
import { processKit } from '../../../returns/tests/integration/process-kit';
import { returnsKit } from '../../../returns/tests/integration/returns-kit';
import type { RETURN_EVENT_TOPICS } from '../../domain/constants';
import { INVENTORY_RETURNS_CONSUMER, ReturnEventsConsumer } from '../../infrastructure/return-events.consumer';
import type { orderStockKit } from './order-stock-kit';
import { stockKit } from './stock-kit';

type ReturnTopic = (typeof RETURN_EVENT_TOPICS)[number];

export interface Arrived {
  readonly arrived: number;
  readonly damaged?: number;
}

export function returnStockKit(
  suite: IntakeSuite,
  dispatching: ReturnType<typeof dispatchKit>,
  kit: ReturnType<typeof orderStockKit>,
) {
  const { inTransaction } = stockKit(suite, dispatching);
  const returns = returnsKit(suite, dispatching);
  const processing = processKit(dispatching);
  const { takenOver } = takeoverKit(suite, dispatching);
  consumerKit(suite, dispatching);
  let handle: ReturnEventsConsumer['handle'];
  let deliveries = 0;

  beforeAll(() => {
    const consumer = suite.app.get(ReturnEventsConsumer);
    handle = consumer.handle.bind(consumer);
    vi.spyOn(consumer, 'handle').mockResolvedValue();
  });

  const sent = async (variantId: string, quantity: number) => {
    const order = await kit.ordered(variantId, quantity);
    const parcelId = await kit.handed(order);
    return { order, parcelId };
  };
  const sentAndHeard = async (variantId: string, quantity: number) => {
    const goods = await sent(variantId, quantity);
    await kit.consume(goods.order);
    return goods;
  };

  const process = async ({ codOrderId }: ConfirmedOrder, returnId: string, { arrived, damaged = 0 }: Arrived) => {
    const goods = await processing.goodsOf(codOrderId);
    const products = [{ ...goods, totalQuantity: arrived, damageQuantity: damaged }];
    const answer = await processing.processReturn(returnId, { products });
    expect(answer.status, answer.text).toBe(200);
  };
  const opened = async ({ codOrderId }: ConfirmedOrder, quantity: number): Promise<string> =>
    returns.opened(codOrderId, { itemId: await returns.lineOf(codOrderId), quantity });
  const cameBack = async (order: ConfirmedOrder, quantity: number, arrived: Arrived): Promise<string> => {
    const returnId = await opened(order, quantity);
    await process(order, returnId, arrived);
    return returnId;
  };

  const plannedFor = async (original: ConfirmedOrder, exchange: ConfirmedOrder, quantity: number): Promise<string> => {
    const itemId = await returns.lineOf(original.codOrderId);
    await returns.planned(original, exchange, [{ itemId, quantity }]);
    return (await returns.returnsOf(original.codOrderId))[0]?.id ?? '';
  };
  const cancelFulfilment = (order: ConfirmedOrder): Promise<void> => returns.moveFulfilment(order, 'Cancelled');

  const tell = (
    payload: OutboxDelivery['payload'],
    business: BusinessFixture = kit.a(),
    topic: ReturnTopic = 'return.processed',
  ): Promise<void> => {
    const outboxId = String((deliveries += 1));
    const delivery: OutboxDelivery = {
      outboxId,
      createdAt: new Date().toISOString(),
      businessId: business.businessId,
      storeId: null,
      topic,
      aggregateId: null,
      payload,
      consumer: INVENTORY_RETURNS_CONSUMER,
      idempotencyKey: `${outboxId}:${INVENTORY_RETURNS_CONSUMER}`,
      attempt: 1,
    };
    return inTransaction(business, (scope) => handle(delivery, scope));
  };
  const toldOf = async ({ codOrderId }: ConfirmedOrder) =>
    (await processing.rawEventsOf(codOrderId)) as OutboxDelivery['payload'][];
  const hearReturns = async (order: ConfirmedOrder, business?: BusinessFixture): Promise<void> => {
    for (const payload of await toldOf(order)) await tell(payload, business);
  };

  const hearReversals = async ({ codOrderId }: ConfirmedOrder, business?: BusinessFixture): Promise<void> => {
    const told = await kit.sql<{ payload: OutboxDelivery['payload'] }>(
      `SELECT payload FROM outbox_event WHERE topic = 'return.reversed' AND "aggregateId" = $1 ORDER BY id`,
      [codOrderId],
    );
    for (const { payload } of told) await tell(payload, business, 'return.reversed');
  };
  /** Says how the order's parcel really ended, as the owner of A. */
  const correctEnd = async (order: ConfirmedOrder, to: CorrectedParcelEnd, body: object = {}): Promise<void> => {
    await dispatching.api().asOwner(kit.a());
    const { endId } = await dispatching.orderRowOf(order);
    const path = pathOf(TRACKING_ROUTES.correctEnd, order.codOrderId);
    const answer = await dispatching.api().rest('POST', path, { endId: String(endId), to, ...body });
    expect(answer.status, answer.text).toBe(201);
  };

  const goodsBackOf = ({ codOrderId }: ConfirmedOrder) =>
    kit.sql<Record<string, unknown>>(
      `SELECT "returnId"::text AS "returnId", "restockedQty", "damagedQty", "missingQty",
         "missingSince" IS NOT NULL AS "isMissing",
         "shelfMoved", "damagedMoved"
       FROM goods_back WHERE "codOrderId" = $1 ORDER BY "returnId"`,
      [codOrderId],
    );
  const damagedOf = async (variantId: string): Promise<number | undefined> =>
    (
      await kit.sql<{ damagedQty: number }>('SELECT "damagedQty" FROM inventory_item WHERE "variantId" = $1', [
        variantId,
      ])
    )[0]?.damagedQty;
  const atCarrier = async (): Promise<number> => (await kit.totalsOf()).atCarrier.units;
  const returnMovesOf = async (order: ConfirmedOrder) =>
    (await kit.historyOf(order))
      .filter(({ reason }) => reason.startsWith('return_'))
      .map(({ reason, direction, quantity }) => [reason, direction, quantity]);

  return {
    ...{ markLost: returns.markLost, correctEnd, hearReversals },
    ...{ sent, sentAndHeard, process, cameBack, plannedFor, takenOver, tell, toldOf, hearReturns },
    ...{ opened, cancelFulfilment, goodsBackOf, damagedOf, atCarrier, returnMovesOf },
  };
}
