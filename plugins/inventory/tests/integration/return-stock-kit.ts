import { type CorrectedParcelEnd, TRACKING_ROUTES } from '@cod/shared';
import { expect } from 'vitest';
import { pathOf, type RestAnswer } from '../../../carriers/tests/integration/carriers-kit';
import type { ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { takeoverKit } from '../../../carriers/tests/integration/parcel-takeover-kit';
import type { IntakeSuite } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { consumerKit } from '../../../returns/tests/integration/consumer-kit';
import { processKit } from '../../../returns/tests/integration/process-kit';
import { returnsKit } from '../../../returns/tests/integration/returns-kit';
import { ReverseReturnService } from '../../application/reverse-return.service';
import type { orderStockKit } from './order-stock-kit';
import { stockKit } from './stock-kit';

export interface Arrived {
  readonly arrived: number;
  readonly damaged?: number;
  readonly locationId?: string;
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
  const { moveOrder } = consumerKit(suite, dispatching);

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

  const askToProcess = async (
    { codOrderId }: ConfirmedOrder,
    returnId: string,
    { arrived, damaged = 0, ...at }: Arrived,
  ): Promise<RestAnswer> => {
    const goods = await processing.goodsOf(codOrderId);
    const products = [{ ...goods, totalQuantity: arrived, damageQuantity: damaged }];
    return processing.processReturn(returnId, { products, ...at });
  };
  const process = async (order: ConfirmedOrder, returnId: string, arrived: Arrived) => {
    const answer = await askToProcess(order, returnId, arrived);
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

  const undoReturn = ({ codOrderId, storeId }: ConfirmedOrder, returnId: string): Promise<void> =>
    inTransaction(kit.a(), (scope) =>
      suite.app
        .get(ReverseReturnService)
        .apply(scope, [{ returnId, codOrderId, storeId, endId: null, at: new Date() }]),
    );
  const askToCorrect = async (order: ConfirmedOrder, to: CorrectedParcelEnd, body: object = {}) => {
    const { endId } = await dispatching.orderRowOf(order);
    const path = pathOf(TRACKING_ROUTES.correctEnd, order.codOrderId);
    return dispatching.api().rest('POST', path, { endId: String(endId), to, ...body });
  };
  const correctEnd = async (order: ConfirmedOrder, to: CorrectedParcelEnd, body: object = {}): Promise<void> => {
    await dispatching.api().asOwner(kit.a());
    const answer = await askToCorrect(order, to, body);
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
    ...{ markLost: returns.markLost, returnsOf: returns.returnsOf, askToCorrect, correctEnd, undoReturn },
    ...{ processAll: processing.processAll, processedEventsOf: processing.processedEventsOf, askToProcess, process },
    ...{ moveOrder, sent, sentAndHeard, cameBack, plannedFor, takenOver },
    ...{ opened, cancelFulfilment, goodsBackOf, damagedOf, atCarrier, returnMovesOf },
  };
}
